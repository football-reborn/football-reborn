// Validate/apply handler pairs (runtime-design §8.3, DEC-9). `validate` reads only and computes the
// plan; `apply` mutates and cannot fail on a valid plan. Every payload is checked again here, because
// the harness and the tests call the API without the worker's decoder.
import { checkChoice, chooseForcedSale } from './accord.ts'
import { ageOf } from './ageing.ts'
import { benchRound } from './bench.ts'
import { boardsAfterMatchday } from './board.ts'
import { chooseDraftPick } from './ai/draft.ts'
import { defaultAskingK, listingRefusal, loanListingRefusal } from './ai/market.ts'
import { aiUpkeep, emergencyChoice, emergencyFree, signAtDemand } from './ai/transfers.ts'
import { captainSlots, keepCaptainPlaces, keptLineup, keptTakers, pickBench } from './chain.ts'
import { phaseAfterMatchday, phaseAfterWindowDay, pendingDecisions, runAiDraft, seasonEnded } from './career.ts'
import { managersOf } from './coach.ts'
import { DELEGATION_PARTS, delegatedParts, managerChooses, type ManagerMatch } from './delegation.ts'
import { WM24, WM39, WM53, WM99, WM173, WM194 } from './constants.ts'
import { endLoanKeepsSquad, releaseKeepsSquad, userRelease } from './contracts.ts'
import { cupDayMatch, cupMeans, lineupCompetition } from './cups.ts'
import { fillMatchday } from './lineup-fills.ts'   // WM-24
import { draftStep, draftTurn, type DraftState } from './draft.ts'
import type { EngineEvent, RevealLevel } from './events.ts'
import { divisionOf, matchdayOf, schedule } from './fixtures.ts'
import { advanceWatched, endSummerDay, friendlyDaySteps, openWatch, playFriendlies, todaysFriendly, watchState } from './friendlies.ts'
import { acceptOffer, declineOffer, drawOffers, holdsOffer, openOffer } from './offers.ts'
import type { CloneId, ClubId } from './ids.ts'
import { FIRST_CUP, FORMATION_IDS, FRIENDLY, autoLineup, available, bestCaptains, bestTakers, carryLineup, formationLineup, isLineupPolicy, openingLineups, ruleOf, validateLineup } from './lineup.ts'
import { endLoanCostK, endLoanNow } from './loans.ts'
import { enterSummary, rollover, startYouthDraft, youthDraftAdvance, youthTurn } from './lifecycle.ts'
import { capWaitingCounters, checkNegotiationCommand, inTalks, matchdayTalks, openWindowTransfers, settlePlaces, windowDay } from './negotiation.ts'
import { openReport, reportLine } from './manager-report.ts'
import { cupDaySteps, matchdaySteps, nextMatchday, playOut, startSeason, type FollowPoint, type MatchdayEnd } from './season.ts'
import {
  advanceFollowed, finishFollowed, finishHalf, followMatch, lastMinute, matchLineupProblem, matchOver, reached, setMatchLineup, setMatchTactics, stopFollowed, substituteClone, substitutionProblem,
  takeBack, takeBackProblem, withdrawalProblem, withdrawChange,
} from './match.ts'
import { windowStep, valueStep } from './valuation.ts'
import { redrawSquad } from './world.ts'
import { appointUserManager, nextUserManager } from './user-manager.ts'
import type { Command, Delegation, DelegationPart, FormationId, Lineup, LineupFill, LineupPolicy, Phase, Rejection, Session, Slot, Tactics, Takers } from './types.ts'

type Plan = () => EngineEvent[]
type Validate = (session: Session, cmd: Record<string, unknown>) => Rejection | { plan: Plan }

const reject = (code: Rejection['code'], extra: Omit<Rejection, 'code'> = {}): Rejection => ({ code, ...extra })
const phaseChanged = (session: Session): EngineEvent => ({ type: 'phase-changed', phase: session.world.phase })
const SQUAD_PHASES: readonly Phase['kind'][] = ['summer-window', 'matchday', 'cup-day', 'winter-window']
// The commands that act for the user's club: without one they are rejected no-club before anything else (WM-135, §19.4).
const CLUB_COMMANDS: ReadonlySet<string> = new Set<Command['type']>([
  'draft-pick', 'auto-draft-pick', 'auto-complete-draft', 'redraw-squad', 'set-lineup', 'auto-pick-lineup', 'set-formation', 'set-tactics', 'play-friendly', 'play-cup-day',
  'draft-youth', 'auto-draft-youth', 'release-clone', 'end-loan', 'set-listed', 'set-loan-listed', 'set-not-for-sale', 'open-negotiation', 'counter', 'accept', 'walk-away',
  'settle-purchases', 'answer-wait',
  'open-match', 'advance-match', 'stop-match', 'substitute', 'withdraw-substitution', 'take-back-change', 'set-match-lineup', 'finish-match', 'finish-half', 'set-takers', 'sign-emergency',
  'auto-sign-emergency', 'choose-forced-sale', 'watch-friendly', 'delegate', 'simulation-start', 'simulation-end',
])
// the commands of an open followed match; with one open every other mutation is rejected match-open, set-tactics at a stop aside.
const MATCH_COMMANDS: ReadonlySet<string> = new Set<Command['type']>(['advance-match', 'stop-match', 'substitute', 'withdraw-substitution', 'take-back-change', 'set-match-lineup', 'finish-match', 'finish-half'])
// the commands a watched friendly takes, the minutes the page wants at its speed and the exit; the user's changes are rejected watch-only.
const WATCH_COMMANDS: ReadonlySet<string> = new Set<Command['type']>(['advance-match', 'finish-match'])
// The user's club, for the handlers of CLUB_COMMANDS.
const club = (session: Session): ClubId => session.world.userClubId!

// The user's draft turn, or the rejection: not in the draft phase, or another club on the clock.
function userTurn(session: Session): Rejection | ReturnType<typeof draftTurn> & object {
  const phase = session.world.phase
  if (phase.kind !== 'draft') return reject('wrong-phase')
  const t = draftTurn(session.world, phase.draft)
  if (!t) return reject('wrong-phase')
  return t.clubId === club(session) ? t : reject('not-your-turn')
}

/** DEC-37: the reveal's level for a legend of stature 6, 6.5 or 7, null below. */
export const revealLevel = (stature: number): RevealLevel | null => (stature >= 7 ? 3 : stature >= 6.5 ? 2 : stature >= 6 ? 1 : null)

// One user pick, then the AI picks to the next user turn or the end of the draft.
function pickPlan(session: Session, state: DraftState, cloneId: CloneId): Plan {
  return () => {
    const { world } = session
    const reveal = revealLevel(session.pack.dnaById.get(world.clones[cloneId].dnaId)?.statureScore ?? 0)
    const events: EngineEvent[] = [{ type: 'draft-picked', cloneId, clubId: club(session), round: state.cursor.round, pick: state.cursor.turn, reveal }]
    return runAiDraft(session, draftStep(world, state, () => cloneId), false, events)
  }
}

// the open followed match from where the matchday's steps stopped.
function openFollowed(session: Session, p: FollowPoint, matchday: number, steps: Generator<FollowPoint, EngineEvent[] | MatchdayEnd, void>): EngineEvent {
  session.match = { steps, f: followMatch(p.m, p.side, p.extra), others: p.others, matchday }
  return { type: 'match-opened', competition: p.m.ctx.competition, fixture: p.m.ctx.fixture.index }
}
// What play-matchday does after the matchday's matches: the talks' answers and the AI clubs' openings, the boards'
// update (WM-281, WM-282), the next phase and what entering it brings: the winter window's pending transfers first (WM-245),
// its job offers (WM-135), drawn beside any bench offer he holds, and its first bench round (WM-285), which asks the user only while
// he holds no offer.
function afterMatchday(session: Session, next: number, events: EngineEvent[]): EngineEvent[] {
  const after = phaseAfterMatchday(next)
  events.push(...matchdayTalks(session, next, after.kind === 'season-end'))
  events.push(...boardsAfterMatchday(session, next))
  session.world.phase = after
  if (session.world.phase.kind === 'winter-window') {
    events.push(...openWindowTransfers(session), ...drawOffers(session.world, 1, session.pack))
    events.push(...benchRound(session, 'w1', { user: !holdsOffer(session.world) }))
  }
  if (session.world.phase.kind === 'season-end') events.push(seasonEnded(session.world), ...enterSummary(session))
  events.push(phaseChanged(session))
  return events
}
// WM-262: the end of a matchday's or a cup day's steps: the talks and the next phase once the matchday is closed, else the cup day.
function finishSteps(session: Session, md: number, end: MatchdayEnd): EngineEvent[] {
  return end.stop === null ? afterMatchday(session, md, end.events) : [...end.events, phaseChanged(session)]
}
// the followed match is over; the matchday goes on to the user's cup day or to its end.
function endFollowed(session: Session): EngineEvent[] {
  const o = session.match!, m = o.f.m
  const events: EngineEvent[] = [{ type: 'match-ended', competition: m.ctx.competition, fixture: m.ctx.fixture.index }]
  session.ended = o   // the chronicle reads the last minute's events after the end
  const r = o.steps.next()
  if (!r.done) return [...events, ...r.value.events, openFollowed(session, r.value, o.matchday, o.steps)]
  session.match = undefined
  if (Array.isArray(r.value)) return [...events, ...r.value]   // a friendly ends its day's friendlies and leaves the window day as it is
  return finishSteps(session, o.matchday, { stop: r.value.stop, events: [...events, ...r.value.events] })
}
const isMinute = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0
const TACTIC_KEYS: (keyof Tactics)[] = ['tempo', 'width', 'pressing', 'lineHeight', 'passingStyle', 'mentality']
function tacticsOf(cmd: Record<string, unknown>): Tactics | null {
  const t = cmd.tactics as Partial<Record<keyof Tactics, unknown>> | null
  if (!t || typeof t !== 'object' || !TACTIC_KEYS.every((k) => isLevel(t[k]))) return null
  return Object.fromEntries(TACTIC_KEYS.map((k) => [k, t[k]])) as unknown as Tactics
}

const isLevel = (x: unknown): boolean => Number.isInteger(x) && (x as number) >= WM53.min && (x as number) <= WM53.max
const isLineupShape = (x: unknown): x is Lineup =>
  !!x && typeof x === 'object' && Array.isArray((x as Lineup).starters) && typeof (x as Lineup).formation === 'string'
  && ((x as Lineup).captains === undefined || Array.isArray((x as Lineup).captains))
  && ((x as Lineup).bench === undefined || Array.isArray((x as Lineup).bench))
// WM-194: the captains the user lists travel with the lineup; with none listed the key stays absent. WM-180: so does the bench.
const copyLineup = (l: Lineup): Lineup =>
  ({ formation: l.formation, starters: [...l.starters], ...(l.captains ? { captains: [...l.captains] } : {}), ...(l.bench ? { bench: [...l.bench] } : {}) })
/** WM-313: stores the user's lineup policy on the world as delegate's lineup part does: balanced clears it. */
function storeLineupPolicy(world: Session['world'], policy: LineupPolicy): void {
  if (policy === 'balanced') delete world.lineupPolicy
  else world.lineupPolicy = policy
}
/**
 * WM-24: the user's auto-pick, in `formation` when he holds one (it never changes the formation set on Tactics), else in the
 * formation WM-228 picks: the eleven and the WM-180 bench. With no lineup held (the end of the draft) it names the 3 best
 * leaders as captains (WM-194) and the takers' lists (WM-173); a later auto-pick takes the held captains and leaves the takers
 * alone (WM-194, WM-257). Under the harness (WM-114) the user's club is an AI club, which names its bench, captain and takers at
 * each kick-off, so none is stored.
 */
function userAutoPick(session: Session, rotation: boolean, formation: FormationId | null, policy?: LineupPolicy): Rejection | { apply: () => void } {
  const { world, derived } = session
  const k = club(session), competition = lineupCompetition(world, k)
  const fit = available(world, k, competition).length
  if (fit < WM24.size) return reject('lineup-invalid', { problems: [{ code: 'size', count: fit }] })
  const manager = managersOf(world, session.pack)(k)   // WM-233: the user's manager's formation by WM-228, his youth bonus by WM-230
  const lineup = formation
    ? formationLineup(world, derived, k, formation, { rotation, competition, manager, policy })
    : autoLineup(world, derived, k, strengthMeans(session), { rotation, competition, manager, policy })
  const ai = session.harness?.userAi === true, held = world.clubs[k].lineup
  if (!ai) {
    lineup.bench = pickBench(world, derived, k, lineup, competition)
    lineup.captains = held?.captains ? [...held.captains] : bestCaptains(derived, lineup.starters)
  }
  return { apply: () => { world.clubs[k].lineup = lineup; if (!ai && !held) world.clubs[k].takers = bestTakers(derived, lineup) } }
}
/**
 * WM-24: after every command the user's eleven, bench of 7, 3 captains and takers' lists are full (keptLineup, keptTakers);
 * with no eleven yet (the end of the draft) the auto-pick fills them. Under the harness (WM-114), outside the squad phases and during
 * a followed match nothing changes.
 */
export function keepUserLineup(session: Session): void {
  const k = session.world.userClubId
  if (k === null || session.harness?.userAi === true || session.match || !SQUAD_PHASES.includes(session.world.phase.kind)) return
  fillUserLineup(session)
}

/**
 * keepUserLineup's fill, also run by the matchday after WM-185's signings and promotions. Then the parts the user leaves to his manager
 * are chosen for his next match (WM-257): his division's next league match, or his friendly on a summer-window day whose friendly
 * is still to play, so the screen shows the choice and the kick-off plays it; WM-255's formation against the opponent at a league or
 * cup match, WM-228's at a friendly. WM-24: each slot a fill replaces for a starter who left, is injured or suspended is
 * recorded in the world's lineupFills for the next league matchday, unless the lineup is delegated.
 */
export function fillUserLineup(session: Session): void {
  const { world, derived: d } = session
  const k = world.userClubId
  if (k === null || session.harness?.userAi === true) return
  const held = world.clubs[k].lineup
  if (!held) {
    const picked = userAutoPick(session, false, null)
    if (!('code' in picked)) picked.apply()
  } else {
    const competition = lineupCompetition(world, k)
    const before = validateLineup(world, k, { formation: held.formation, starters: held.starters }, competition, 'user')
    const next = keptLineup(world, d, k, held, competition)
    if (!delegatedParts(session).lineup) {
      const matchday = fillMatchday(world)
      const added: LineupFill[] = []
      if (matchday !== null) {
        const bad = before.flatMap((p): { slotIndex: number; reason: LineupFill['reason'] }[] => {
          if (!('slotIndex' in p)) return []
          if (p.code === 'not-in-club') return [{ slotIndex: p.slotIndex, reason: 'left' }]
          return p.code === 'injured' || p.code === 'suspended' ? [{ slotIndex: p.slotIndex, reason: p.code }] : []
        }).sort((a, b) => a.slotIndex - b.slotIndex)
        for (const { slotIndex: i, reason } of bad) {
          if (next.starters[i] === held.starters[i]) continue
          added.push({ season: world.season, matchday, outId: held.starters[i], inId: next.starters[i], reason })
        }
      }
      if (added.length) {
        const xi = new Set(next.starters)
        const kept = (world.lineupFills ?? []).filter((f) => f.season === world.season && f.matchday === matchday && xi.has(f.inId))
        world.lineupFills = [...kept, ...added]
      }
    }
    if (JSON.stringify(next) !== JSON.stringify(held)) world.clubs[k].lineup = next
    // while a run's manager names the captains the user's places wait for its end, without the clones who left the club
    if (!delegatedParts(session).captains || world.clubs[k].captainPlaces?.some((id) => world.clones[id]?.clubId !== k)) keepCaptainPlaces(world, k, held, next)
    const had = world.clubs[k].takers, lists = keptTakers(world, d, k, next, had)
    if (JSON.stringify(lists) !== JSON.stringify(had)) world.clubs[k].takers = lists
  }
  const v = divisionOf(world, k)
  managerChooses(session, userManagerMatch(session), world.seasonState.divisions[v].sliderMeans)
}
// WM-257: a command that would change a part the user left to his manager is rejected delegated.
const delegated = (session: Session, part: DelegationPart): Rejection | null => (delegatedParts(session)[part] ? reject('delegated') : null)
/** WM-257: `x` keeps the held formation, eleven and bench and changes only the captains, which stay the user's with the lineup delegated. */
const captainsOnly = (held: Lineup | null | undefined, x: unknown): boolean => !!held && isLineupShape(x) && x.formation === held.formation
  && JSON.stringify(x.starters) === JSON.stringify(held.starters) && JSON.stringify(x.bench ?? null) === JSON.stringify(held.bench ?? null)
  && JSON.stringify(x.captains ?? null) !== JSON.stringify(held.captains ?? null)
const TAKER_LISTS = ['penalty', 'freeKick', 'corner'] as const
// WM-173: up to 3 distinct clones of the user's club in each list, a goalkeeper included; the first offending clone.
function takersOf(session: Session, cmd: Record<string, unknown>): Takers | { bad: CloneId | null } {
  const t = cmd.takers as Partial<Record<keyof Takers, unknown>> | null
  if (!t || typeof t !== 'object') return { bad: null }
  const out = {} as Takers
  for (const k of TAKER_LISTS) {
    const list = t[k]
    if (!Array.isArray(list) || list.length > WM173.list) return { bad: null }
    for (const [i, id] of list.entries()) {
      if (!Number.isSafeInteger(id)) return { bad: null }
      const c = Object.hasOwn(session.world.clones, id) ? session.world.clones[id] : undefined
      if (!c || c.clubId !== club(session) || list.indexOf(id) !== i) return { bad: id as CloneId }
    }
    out[k] = [...list] as CloneId[]
  }
  return out
}
// WM-185: the squad-short decision, while the user's club waits for a signing.
const squadShort = (session: Session) => pendingDecisions(session).find((d) => d.kind === 'squad-short')
// a command that moves
// the game on is rejected pending-decisions while a decision waits that has no rejection of its own (an offer, a negotiation on
// the user's turn, the pick of the next manager); lineup-invalid, squad-short and squad-illegal keep theirs. A contract
// that runs out is never a decision.
const OWN_CODE: ReadonlySet<string> = new Set(['lineup-invalid', 'squad-short', 'squad-illegal'])
// WM-259: under the autopilot the manager answers a negotiation reply and the Accord's sale order, so neither holds the game.
// WM-311: the purchases-over-budget and wait-request decisions do not hold it either; the step settles them.
const waiting = (session: Session): boolean => pendingDecisions(session).some((d) =>
  !OWN_CODE.has(d.kind) && !(session.autopilot === true && (d.kind === 'negotiation-reply' || d.kind === 'sale-order' || d.kind === 'purchases-over-budget' || d.kind === 'wait-request')))
// The guards play-matchday, play-cup-day and open-match share. WM-259: the autopilot's kick-off signs WM-185's choice and its
// manager picks the eleven (fieldEleven, managerChooses), so only the decisions it leaves waiting hold it.
function matchdayGuards(session: Session): Rejection | null {
  if (waiting(session)) return reject('pending-decisions')
  if (session.autopilot !== true) {
    if (squadShort(session)) return reject('squad-short')   // WM-185: a signing first
    const blocked = pendingDecisions(session).find((d) => d.kind === 'lineup-invalid')
    if (blocked) return reject('lineup-invalid', { problems: blocked.problems })
  }
  return null
}

// WM-17 strength means of the user's competition: the cup's on a cup day, else his division's, fixed at matchday 1; before it,
// the means the season will fix (the auto-pick's formation choice).
function strengthMeans(session: Session) {
  const { world } = session, k = club(session), competition = lineupCompetition(world, k)
  if (competition >= FIRST_CUP) return cupMeans(world, competition)
  return world.seasonState.divisions[competition].leagueMeans ?? openingLineups(world, session.derived, world.divisions[competition].clubIds, competition, managersOf(world, session.pack)).means
}

// WM-257: the match the user's manager chooses for: his friendly on a summer-window day whose friendly is still to play (the screens
// show the formation the friendly then kicks off in, while the eleven stays one his division's matches accept), his cup match on
// its day (WM-262), else his division's next league match; no opponent at a friendly or with no matchday left, where the choice is WM-228's.
function userManagerMatch(session: Session): ManagerMatch {
  const { world, derived: d } = session
  const k = club(session), v = divisionOf(world, k)
  if (todaysFriendly(world)) {
    return {
      competition: v, opponent: null,
      means: () => openingLineups(world, d, world.leagues.flatMap((l) => l.clubIds), FRIENDLY, managersOf(world, session.pack)).pick,
    }
  }
  const cup = cupDayMatch(world, k)
  if (cup) return { competition: cup.k, opponent: cup.homeId === k ? cup.awayId : cup.homeId, means: () => cupMeans(world, cup.k) }
  const md = nextMatchday(world)
  const fixture = md === null ? undefined : schedule(world.seasonState.divisions[v].positions).find((f) => f.matchday === md && (f.homeId === k || f.awayId === k))
  const opponent = fixture ? (fixture.homeId === k ? fixture.awayId : fixture.homeId) : null
  return { competition: v, opponent, means: () => strengthMeans(session) }
}

// The user's youth-draft turn, or the rejection: no youth draft in progress, or an AI club on the clock.
function userYouthTurn(session: Session): Rejection | { prospects: CloneId[] } {
  const phase = session.world.phase
  if (phase.kind !== 'season-end' || phase.stage.name !== 'youth-draft') return reject('wrong-phase')
  const t = youthTurn(session.world, phase.stage.draft)
  if (!t) return reject('wrong-phase')
  return t.clubId === club(session) ? { prospects: t.state.prospects } : reject('not-your-turn')
}

const HANDLERS: Record<Command['type'], Validate> = {
  'draft-pick'(session, cmd) {
    const t = userTurn(session)
    if ('code' in t) return t
    const cloneId = cmd.cloneId as CloneId
    if (!t.options.includes(cloneId)) return reject('not-in-round', { cloneId })   // a free clone of the round's role only (WM-16)
    return { plan: pickPlan(session, t.state, cloneId) }
  },

  'auto-draft-pick'(session) {
    const t = userTurn(session)
    if ('code' in t) return t
    return { plan: pickPlan(session, t.state, chooseDraftPick(session.world, session.derived, t.clubId, t.options)) }
  },

  'auto-complete-draft'(session) {
    const phase = session.world.phase
    if (phase.kind !== 'draft') return reject('wrong-phase')
    return { plan: () => runAiDraft(session, phase.draft, true) }
  },

  // WM-220: while the user is on the clock in the first round, before his first pick; his 18 drawn again, the AI's picks kept.
  'redraw-squad'(session) {
    const t = userTurn(session)
    if ('code' in t) return t
    if (t.round !== 0) return reject('wrong-phase')
    return {
      plan: () => {
        const { world } = session
        const redraws = ((world.phase.kind === 'draft' && world.phase.draft.redraws) || 0) + 1   // settle's state drops the count
        const cloneIds = redrawSquad(world, session.pack, session.derived, session.exPlayers?.get(club(session)) ?? [], redraws)
        world.phase = { kind: 'draft', draft: { ...t.state, redraws } }
        return [{ type: 'squad-redrawn', clubId: club(session), cloneIds }]
      },
    }
  },

  'set-lineup'(session, cmd) {
    if (!SQUAD_PHASES.includes(session.world.phase.kind)) return reject('wrong-phase')
    const left = delegated(session, 'lineup')
    if (left && (delegatedParts(session).captains || !captainsOnly(session.world.clubs[club(session)].lineup, cmd.lineup))) return left
    if (!isLineupShape(cmd.lineup)) return reject('lineup-invalid', { problems: [{ code: 'size', count: 0 }] })
    const lineup = copyLineup(cmd.lineup)
    const problems = validateLineup(session.world, club(session), lineup, lineupCompetition(session.world, club(session)), ruleOf(session))
    if (problems.length) return reject('lineup-invalid', { problems })
    return {
      plan: () => {
        const { world, derived } = session
        const k = club(session), c = world.clubs[k], held = c.lineup
        if (held && !delegatedParts(session).captains) {
          // WM-194: with the eleven unchanged, the captains chosen by the command take their places and the places left as
          // they were keep their stored clone; when the eleven changes the stored places stay, the incomer named standing in.
          const old = (c.captainPlaces ?? held.captains ?? []).slice(0, WM194.list)
          const eleven = new Set(held.starters)
          const sameEleven = held.starters.length === lineup.starters.length && lineup.starters.every((id) => eleven.has(id))
          const capsDiffer = JSON.stringify(lineup.captains ?? null) !== JSON.stringify(held.captains ?? null)
          const places: (CloneId | undefined)[] = Array.from({ length: WM194.list }, (_, i) => old[i])
          if (sameEleven && capsDiffer) {
            for (let i = 0; i < WM194.list; i++) {
              const next = lineup.captains?.[i]
              if ((next ?? null) !== (held.captains?.[i] ?? null)) places[i] = next
            }
            for (let i = 0; i < WM194.list; i++) {
              const id = lineup.captains?.[i]
              if (id === undefined) continue
              for (let j = 0; j < WM194.list; j++) if (j !== i && places[j] === id) places[j] = undefined
            }
          }
          const slots = captainSlots(derived, places, lineup.captains ?? [], lineup.starters)
          const stored: CloneId[] = []
          for (let i = 0; i < WM194.list; i++) {
            const id = places[i]
            const place = id !== undefined && world.clones[id]?.clubId === k ? id : slots[i]
            if (place !== undefined) stored.push(place)
          }
          if (stored.length > 0 && JSON.stringify(stored) !== JSON.stringify(lineup.captains ?? [])) c.captainPlaces = stored
          else delete c.captainPlaces
        }
        c.lineup = lineup
        return []
      },
    }
  },

  'auto-pick-lineup'(session, cmd) {
    if (typeof cmd.rotation !== 'boolean') return reject('invalid-command')
    const policy = cmd.policy
    if (policy !== undefined && !isLineupPolicy(policy)) return reject('invalid-command')
    if (!SQUAD_PHASES.includes(session.world.phase.kind)) return reject('wrong-phase')
    const picked = userAutoPick(session, cmd.rotation, session.world.clubs[club(session)].lineup?.formation ?? null, policy)
    if ('code' in picked) return picked
    return {
      plan: () => {
        picked.apply()
        if (policy !== undefined) storeLineupPolicy(session.world, policy)
        return []
      },
    }
  },

  // WM-24: the formation is set on Tactics; the eleven move onto its slots, nobody dropped, and the user swaps whom he wants
  'set-formation'(session, cmd) {
    if (!SQUAD_PHASES.includes(session.world.phase.kind)) return reject('wrong-phase')
    const left = delegated(session, 'tactics')
    if (left) return left
    if (!FORMATION_IDS.includes(cmd.formation as FormationId)) return reject('lineup-invalid', { problems: [{ code: 'formation', formation: String(cmd.formation) }] })
    const formation = cmd.formation as FormationId
    const held = session.world.clubs[club(session)].lineup
    if (!held) {   // no eleven set yet: the auto-pick fills the formation chosen
      const picked = userAutoPick(session, false, formation)
      if ('code' in picked) return picked
      return { plan: () => { picked.apply(); return [] } }
    }
    return { plan: () => { session.world.clubs[club(session)].lineup = carryLineup(held, formation); return [] } }
  },

  // WM-173: the user's three ordered lists of takers.
  'set-takers'(session, cmd) {
    if (!SQUAD_PHASES.includes(session.world.phase.kind)) return reject('wrong-phase')
    const left = delegated(session, 'captains')
    if (left) return left
    const takers = takersOf(session, cmd)
    if ('bad' in takers) return reject('takers-invalid', takers.bad === null ? {} : { cloneId: takers.bad })
    return { plan: () => { session.world.clubs[club(session)].takers = takers; return [] } }
  },

  // WM-185: a free agent of the missing role (of any role when none of it is free) signed at its demand, with no fee.
  'sign-emergency'(session, cmd) {
    const short = squadShort(session)
    if (!short) return reject('wrong-phase')
    const { world } = session
    const c = Number.isSafeInteger(cmd.cloneId) && Object.hasOwn(world.clones, cmd.cloneId as number) ? world.clones[cmd.cloneId as CloneId] : null
    if (!c || c.clubId !== null) return reject('not-a-free-agent', Number.isSafeInteger(cmd.cloneId) ? { cloneId: cmd.cloneId as CloneId } : {})
    const free = emergencyFree(world)   // WM-185, WM-245: not one in open talks or with a pending signing
    if (!free.includes(c)) return reject('not-a-free-agent', { cloneId: c.id })
    if (c.role !== short.role && free.some((x) => x.role === short.role)) return reject('not-missing-role', { cloneId: c.id })
    return { plan: () => { signAtDemand(world, session.derived, c, club(session), { arrival: true }); return [] } }
  },

  'auto-sign-emergency'(session) {
    const short = squadShort(session)
    if (!short) return reject('wrong-phase')
    const { world } = session
    const c = emergencyChoice(world, session.derived, club(session), short.role)!   // the decision is raised only with a free agent left
    return { plan: () => { signAtDemand(world, session.derived, c, club(session), { arrival: true }); return [] } }
  },

  'set-tactics'(session, cmd) {
    const open = session.match
    if (open) {   // WM-160: at a stop, for this match only
      if (!open.f.stop) return reject('not-in-a-stop')
      const tactics = tacticsOf(cmd)
      if (!tactics) return reject('invalid-tactics')
      return { plan: () => { setMatchTactics(open.f, tactics); return [] } }
    }
    if (!SQUAD_PHASES.includes(session.world.phase.kind)) return reject('wrong-phase')
    const left = delegated(session, 'tactics')
    if (left) return left
    const tactics = tacticsOf(cmd)
    if (!tactics) return reject('invalid-tactics')
    return { plan: () => { session.world.clubs[club(session)].tactics = tactics; return [] } }
  },

  // WM-257: a part of his club the user leaves to his manager, or takes back; in any phase with a club. Taken back, the part
  // stays as the manager last chose it. The world holds the parts switched on, and no field when none is. WM-313: the policy
  // comes with the lineup part switched on, is stored on the world (balanced clears it), and stays when the lineup is switched off.
  delegate(session, cmd) {
    const part = cmd.part as DelegationPart
    if (!DELEGATION_PARTS.includes(part) || typeof cmd.on !== 'boolean') return reject('invalid-command')
    const policy = cmd.policy
    if (policy !== undefined && (!isLineupPolicy(policy) || part !== 'lineup' || cmd.on !== true)) return reject('invalid-command')
    const on = cmd.on
    return {
      plan: () => {
        const { world } = session, next = { ...world.delegation }
        if (on) next[part] = true
        else delete next[part]
        if (Object.keys(next).length) world.delegation = next
        else delete world.delegation
        if (on && part === 'captains') delete world.clubs[club(session)].captainPlaces   // WM-194: the manager's captains replace the user's places
        if (policy !== undefined) storeLineupPolicy(world, policy)
        return []
      },
    }
  },

  // WM-259: a Simulate-to run leaves the chosen parts to the manager and keeps the user's own choices to give back at its end.
  'simulation-start'(session, cmd) {
    const list = cmd.parts
    if (!Array.isArray(list) || !list.every((p) => DELEGATION_PARTS.includes(p as DelegationPart)) || new Set(list).size !== list.length) return reject('invalid-command')
    const policy = cmd.policy
    if (policy !== undefined && !isLineupPolicy(policy)) return reject('invalid-command')
    if (session.world.simulation) return reject('invalid-command')
    const k = club(session)
    const held = session.world.clubs[k].lineup   // null: his club plays its automatic eleven, and there is none to give back
    const parts: Delegation = {}
    for (const p of list as DelegationPart[]) parts[p] = true
    return {
      plan: () => {
        const { world } = session, c = world.clubs[k]
        world.simulation = {
          clubId: k, parts,
          lineup: structuredClone(held),
          tactics: structuredClone(c.tactics),
          takers: structuredClone(c.takers ?? ({ penalty: [], freeKick: [], corner: [] } as Takers)),
          ...(policy !== undefined ? { policy } : {}),
        }
        if (list.length > 0) openReport(world)
        return []
      },
    }
  },

  'simulation-end'(session) {
    const sim = session.world.simulation
    if (!sim) return reject('invalid-command')
    return {
      plan: () => {
        const { world } = session
        delete world.simulation
        if (world.userClubId !== sim.clubId) return []
        const c = world.clubs[sim.clubId], d = world.delegation
        const give = (part: DelegationPart): boolean => sim.parts[part] === true && d?.[part] !== true
        const giveLineup = give('lineup'), giveCaptains = give('captains'), giveTactics = give('tactics')
        if (giveTactics) c.tactics = structuredClone(sim.tactics)
        if (giveCaptains) c.takers = structuredClone(sim.takers)
        if (!sim.lineup) return []
        const current = c.lineup ?? sim.lineup
        const source = giveLineup ? sim.lineup : current
        const formation = giveTactics ? sim.lineup.formation : current.formation
        const moved = source.formation !== formation ? carryLineup(source, formation) : copyLineup(source)
        const captains = giveCaptains ? sim.lineup.captains : current.captains
        c.lineup = {
          formation: moved.formation, starters: [...moved.starters],
          ...(captains ? { captains: [...captains] } : {}),
          ...(moved.bench ? { bench: [...moved.bench] } : {}),
        }
        return []
      },
    }
  },

  'play-matchday'(session) {
    const phase = session.world.phase
    if (phase.kind !== 'matchday') return reject('wrong-phase')
    const guard = matchdayGuards(session)
    if (guard) return guard
    return { plan: () => finishSteps(session, phase.next, playOut(matchdaySteps(session, false))) }
  },

  // WM-262: the day of the user's cup match, played to its end or the next cup day.
  'play-cup-day'(session) {
    const phase = session.world.phase
    if (phase.kind !== 'cup-day') return reject('wrong-phase')
    const guard = matchdayGuards(session)
    if (guard) return guard
    return { plan: () => finishSteps(session, matchdayOf(phase)!, playOut(cupDaySteps(session, false))) }
  },

  // Runtime-design §7.2: the date's other matches played, the user's at kick-off; nothing written until it ends.
  'open-match'(session) {
    const { world } = session, phase = world.phase
    if (phase.kind === 'summer-window') {   // WM-218: today's friendly of the user's, followed as a league match is
      if (!todaysFriendly(world)) return reject('wrong-phase')
      return {
        plan: () => {
          const steps = friendlyDaySteps(session, true, true), r = steps.next()   // the day's matches kept to watch
          return r.done ? r.value : [openFollowed(session, r.value, 0, steps)]
        },
      }
    }
    if (phase.kind !== 'matchday' && phase.kind !== 'cup-day') return reject('wrong-phase')
    const guard = matchdayGuards(session)
    if (guard) return guard
    if (phase.kind === 'cup-day') {
      if (!cupDayMatch(world, club(session))) return reject('wrong-phase')
      return {
        plan: () => {
          const md = matchdayOf(phase)!
          const steps = cupDaySteps(session, true), r = steps.next()
          if (r.done) return finishSteps(session, md, r.value)
          return [openFollowed(session, r.value, md, steps)]
        },
      }
    }
    const k = divisionOf(world, club(session))
    if (!schedule(world.seasonState.divisions[k].positions).some((f) => f.matchday === phase.next && (f.homeId === club(session) || f.awayId === club(session)))) return reject('wrong-phase')
    return {
      plan: () => {
        const md = matchdayOf(phase)!
        const steps = matchdaySteps(session, true), r = steps.next()
        if (r.done) return finishSteps(session, md, r.value)
        return [openFollowed(session, r.value, md, steps)]
      },
    }
  },

  'advance-match'(session, cmd) {
    const f = session.match!.f
    if (!isMinute(cmd.toMinute)) return reject('invalid-command')
    const to = cmd.toMinute
    if (reached(f.m, to)) return reject('minute-behind')
    if (to > lastMinute(f)) return reject('minute-past-end')
    if (f.stop?.waits) return reject('injury-waits')   // decision 5: an injury stop waits for a substitution or the choice to play short
    if (session.match!.watch) return { plan: () => { advanceWatched(f, to); return matchOver(f) ? endFollowed(session) : [] } }   // no stop
    return {
      plan: () => {
        const stop = advanceFollowed(f, to), m = f.m
        if (matchOver(f)) return endFollowed(session)
        return stop ? [{ type: 'match-stopped', competition: m.ctx.competition, fixture: m.ctx.fixture.index, minute: stop.minute, plus: stop.plus, cause: stop.cause, cloneId: stop.cloneId }] : []
      },
    }
  },

  'stop-match'(session) {
    const f = session.match!.f
    if (f.stop) return reject('already-stopped')
    return {
      plan: () => {
        const stop = stopFollowed(f), m = f.m
        return [{ type: 'match-stopped', competition: m.ctx.competition, fixture: m.ctx.fixture.index, minute: stop.minute, plus: stop.plus, cause: 'user', cloneId: null }]
      },
    }
  },

  substitute(session, cmd) {
    const f = session.match!.f
    if (!Number.isSafeInteger(cmd.outId) || !(cmd.inId === null || Number.isSafeInteger(cmd.inId))) return reject('invalid-command')
    const problem = substitutionProblem(f, cmd.outId, cmd.inId)
    if (problem) return reject(problem, { cloneId: (cmd.inId ?? cmd.outId) as CloneId })
    return { plan: () => { substituteClone(f, cmd.outId as CloneId, cmd.inId as CloneId | null); return [] } }
  },

  'withdraw-substitution'(session, cmd) {
    const f = session.match!.f
    if (!Number.isSafeInteger(cmd.inId)) return reject('invalid-command')
    const problem = withdrawalProblem(f, cmd.inId)
    if (problem) return reject(problem, { cloneId: cmd.inId as CloneId })
    return { plan: () => { withdrawChange(f, cmd.inId as CloneId); return [] } }
  },

  'take-back-change'(session, cmd) {   // a change made at once at this stop, until play restarts
    const f = session.match!.f
    if (!Number.isSafeInteger(cmd.cloneId)) return reject('invalid-command')
    const problem = takeBackProblem(f, cmd.cloneId)
    if (problem) return reject(problem, { cloneId: cmd.cloneId as CloneId })
    return { plan: () => { takeBack(f, cmd.cloneId as CloneId); return [] } }
  },

  'set-match-lineup'(session, cmd) {
    const f = session.match!.f
    const problem = matchLineupProblem(f, cmd.formation, cmd.slots)
    if (problem) return reject(problem)
    return { plan: () => { setMatchLineup(f, cmd.formation as FormationId, cmd.slots as Slot[] | undefined); return [] } }
  },

  'finish-match'(session) {
    const f = session.match!.f
    return { plan: () => { finishFollowed(f); return endFollowed(session) } }
  },

  'finish-half'(session) {   // End's "To half-time": the rest of the first half as the simulated match plays it, then its stop
    const f = session.match!.f   // a place an injury stop that waits left short is filled by WM-162's rule, as finish-match fills it
    if (reached(f.m, 45)) return reject('minute-behind')   // the first half is played
    return {
      plan: () => {
        const stop = finishHalf(f), m = f.m
        return [{ type: 'match-stopped', competition: m.ctx.competition, fixture: m.ctx.fixture.index, minute: stop.minute, plus: stop.plus, cause: stop.cause, cloneId: stop.cloneId }]
      },
    }
  },

  'advance-window-day'(session) {
    const phase = session.world.phase
    if (phase.kind !== 'summer-window' && phase.kind !== 'winter-window') return reject('wrong-phase')
    // GQ-9: every job offer and every negotiation waiting for the user answered first (WM-92); WM-233: and the pick of
    // the next manager after the user's retired 
    if (waiting(session)) return reject('pending-decisions')
    const illegal = pendingDecisions(session).find((d) => d.kind === 'squad-illegal')
    if (illegal && session.autopilot !== true) return reject('squad-illegal', { problems: illegal.problems })
    const next = phaseAfterWindowDay(phase)
    return {
      plan: () => {
        const events: EngineEvent[] = []
        // WM-259: the autopilot's manager runs WM-42's upkeep on the summer window's last day, and the day passes even if
        // a minimum is still unmet; each clone signed or released is a report line
        if (illegal && session.autopilot === true) {
          const up = aiUpkeep(session, club(session))
          for (const e of up) {
            if (e.type !== 'transfer-news') continue
            if (e.item.kind === 'upkeep') reportLine(session, { kind: 'squad-signing', cloneId: e.item.cloneId, wageK: e.item.wageK, years: e.item.years })
            else if (e.item.kind === 'release' || e.item.kind === 'discard') reportLine(session, { kind: 'released', cloneId: e.item.cloneId })
          }
          events.push(...up)
        }
        events.push(...endSummerDay(session))   // decision 11: a friendly day passed by is simulated; WM-79: a day with none recovers
        session.watchable = undefined   // the day's friendlies can be watched until it ends
        events.push(...windowDay(session))   // WM-91 (1): the open negotiations, oldest first; leaving the deadline day closes them
        valueStep(session.world, session.derived, windowStep(phase.kind === 'summer-window' ? 'summer' : 'winter', phase.day))   // WM-107
        capWaitingCounters(session)   // WM-93, WM-310
        if (next) {
          session.world.phase = next
          if (next.kind === 'summer-window' || next.kind === 'winter-window') {
            events.push(...benchRound(session, (next.kind === 'summer-window' ? 's' : 'w') + next.day, { user: true }))   // WM-285
          }
        } else {
          startSeason(session)   // WM-17: the strength means are fixed when matchday 1 starts
          session.world.phase = { kind: 'matchday', next: 1 }
        }
        return [...events, phaseChanged(session)]
      },
    }
  },

  'play-friendly'(session) {
    if (!todaysFriendly(session.world)) return reject('wrong-phase')   // WM-218: only today's friendly, once
    return { plan: () => playFriendlies(session, true) }   // the day's matches kept to watch
  },

  // another club's friendly of today watched from its kick-off, once the user's own is played; its end writes nothing
  'watch-friendly'(session, cmd) {
    if (!Number.isSafeInteger(cmd.index)) return reject('invalid-command')
    const state = watchState(session, cmd.index as number)
    if (state === 'after-own') return reject('own-friendly-first')
    if (state === null) return reject('not-watchable')
    return {
      plan: () => {
        const o = openWatch(session, cmd.index as number), m = o.f.m
        session.match = o
        return [{ type: 'match-opened', competition: m.ctx.competition, fixture: m.ctx.fixture.index }]
      },
    }
  },

  continue(session) {
    const phase = session.world.phase
    if (phase.kind !== 'season-end' || phase.stage.name !== 'summary') return reject('wrong-phase')
    if (waiting(session)) return reject('pending-decisions')
    return { plan: () => [...rollover(session), ...startYouthDraft(session), phaseChanged(session)] }
  },

  'draft-youth'(session, cmd) {
    const t = userYouthTurn(session)
    if ('code' in t) return t
    const cloneId = cmd.cloneId as CloneId
    if (!t.prospects.includes(cloneId)) return reject('not-a-prospect', Number.isInteger(cloneId) ? { cloneId } : {})
    return { plan: () => [...youthDraftAdvance(session, cloneId), phaseChanged(session)] }
  },

  'auto-draft-youth'(session) {
    const t = userYouthTurn(session)
    if ('code' in t) return t
    const cloneId = chooseDraftPick(session.world, session.derived, club(session), t.prospects)
    return {
      plan: () => {
        const events = [...youthDraftAdvance(session, cloneId), phaseChanged(session)]
        reportLine(session, { kind: 'youth', cloneId })   // WM-259
        return events
      },
    }
  },

  // GQ-2: on a window day, one of the user's clones, an eligible one only when the squad keeps 22 and its role's minimum.
  'release-clone'(session, cmd) {
    const { world } = session
    const phase = world.phase
    if (phase.kind !== 'summer-window' && phase.kind !== 'winter-window') return reject('wrong-phase')
    if (!Number.isInteger(cmd.cloneId)) return reject('invalid-command')
    const cloneId = cmd.cloneId as CloneId
    const c = Object.hasOwn(world.clones, cloneId) ? world.clones[cloneId] : null
    if (!c || c.clubId !== club(session)) return reject('release-not-allowed', { cloneId })
    if (c.loan) return reject('on-loan', { cloneId })   // WM-271: the borrower cannot release a loanee
    if (inTalks(world, cloneId)) return reject('release-not-allowed', { cloneId })   // a clone in a renewal is released after a walk-away
    if (ageOf(c, world.season) >= WM39.eligibleAge && !releaseKeepsSquad(world, c)) return reject('release-not-allowed', { cloneId })
    return { plan: () => [...userRelease(session, c, phase.kind === 'summer-window' ? 'summer' : 'winter', phase.day), ...settlePlaces(session, phase.day)] }
  },

  // WM-270, WM-87: the borrower ends a loan early, paying the owner the borrower's share for the league matchdays left.
  'end-loan'(session, cmd) {
    const { world } = session
    const phase = world.phase
    if (!SQUAD_PHASES.includes(phase.kind)) return reject('wrong-phase')
    if (!Number.isInteger(cmd.cloneId)) return reject('invalid-command')
    const cloneId = cmd.cloneId as CloneId
    const c = Object.hasOwn(world.clones, cloneId) ? world.clones[cloneId] : null
    if (!c) return reject('unknown-clone', { cloneId })
    if (!c.loan || c.clubId !== club(session)) return reject('not-on-loan-here', { cloneId })
    if (ageOf(c, world.season) >= WM39.eligibleAge && !endLoanKeepsSquad(world, c)) return reject('release-not-allowed', { cloneId })
    const costK = endLoanCostK(world, c)
    if (costK > 0 && costK > world.clubs[club(session)].finance.budgetK) return reject('insufficient-budget', { cloneId })
    return {
      plan: () => {
        const when = phase.kind === 'summer-window' ? 'summer' : phase.kind === 'winter-window' ? 'winter' : 'season'
        const day = phase.kind === 'summer-window' || phase.kind === 'winter-window' ? phase.day : matchdayOf(phase) ?? 0
        return [...endLoanNow(world, c, when, day), ...settlePlaces(session, day)]
      },
    }
  },

  // WM-95: the user's transfer list, in any phase with a club; a clone in talks takes and keeps its listing.
  // WM-310: askingK sets or changes the asking price while listed (absent keeps it, or gives his market value clamped
  // to WM-99's fee range when he has none), and unlisting clears it.
  'set-listed'(session, cmd) {
    const { world } = session
    if (!Number.isInteger(cmd.cloneId) || typeof cmd.listed !== 'boolean') return reject('invalid-command')
    const cloneId = cmd.cloneId as CloneId
    const c = Object.hasOwn(world.clones, cloneId) ? world.clones[cloneId] : null
    if (!c) return reject('unknown-clone', { cloneId })
    const refusal = listingRefusal(world, club(session), c)
    if (refusal) return reject(refusal, { cloneId })
    const asking = 'askingK' in cmd && cmd.askingK !== undefined ? cmd.askingK : undefined
    if (asking !== undefined && (!cmd.listed || !(Number.isInteger(asking) && (asking as number) >= WM99.fee.min && (asking as number) <= WM99.fee.max))) return reject('invalid-command')
    return {
      plan: () => {
        if (cmd.listed) {
          c.listed = true
          delete c.notForSale   // For sale takes the Not for sale mark off
          if (typeof asking === 'number') c.askingK = asking
          else if (c.askingK === undefined) c.askingK = defaultAskingK(c.marketValueK)
        } else {
          delete c.listed
          delete c.askingK
          delete c.listedWindows
        }
        return []
      },
    }
  },

  // WM-274: the user's loan list, in any phase with a club; a clone on loan takes no listing.
  'set-loan-listed'(session, cmd) {
    const { world } = session
    if (!Number.isInteger(cmd.cloneId) || typeof cmd.listed !== 'boolean') return reject('invalid-command')
    const cloneId = cmd.cloneId as CloneId
    const c = Object.hasOwn(world.clones, cloneId) ? world.clones[cloneId] : null
    if (!c) return reject('unknown-clone', { cloneId })
    const refusal = loanListingRefusal(world, club(session), c)
    if (refusal) return reject(refusal, { cloneId })
    return { plan: () => { if (cmd.listed) c.loanListed = true; else delete c.loanListed; return [] } }
  },

  // WM-95: the user's Not for sale mark, refused as set-listed is; it takes off For sale with its asking price.
  'set-not-for-sale'(session, cmd) {
    const { world } = session
    if (!Number.isInteger(cmd.cloneId) || typeof cmd.marked !== 'boolean') return reject('invalid-command')
    const cloneId = cmd.cloneId as CloneId
    const c = Object.hasOwn(world.clones, cloneId) ? world.clones[cloneId] : null
    if (!c) return reject('unknown-clone', { cloneId })
    const refusal = listingRefusal(world, club(session), c)
    if (refusal) return reject(refusal, { cloneId })
    return {
      plan: () => {
        if (cmd.marked) {
          c.notForSale = true
          delete c.listed
          delete c.askingK
          delete c.listedWindows
        } else delete c.notForSale
        return []
      },
    }
  },

  // the user's negotiations, checked in WM-99's order (negotiation.ts).
  'open-negotiation': checkNegotiationCommand,
  counter: checkNegotiationCommand,
  accept: checkNegotiationCommand,
  'walk-away': checkNegotiationCommand,
  'settle-purchases': checkNegotiationCommand,
  'answer-wait': checkNegotiationCommand,

  // WM-241: the clone the Accord sells for the user's club if its order runs out below the line
  'choose-forced-sale'(session, cmd) {
    const id = checkChoice(session, cmd.cloneId)
    if (typeof id === 'string') return reject(id, Number.isSafeInteger(cmd.cloneId) ? { cloneId: cmd.cloneId as CloneId } : {})
    return { plan: () => chooseForcedSale(session.world, id) }
  },

  // WM-233: the next manager while the pick after the user's retirement is pending
  'choose-coach'(session, cmd) {
    const m = nextUserManager(session.world, session.pack, cmd.coachId, cmd.firstName)
    if ('code' in m) return reject(m.code)
    return { plan: () => appointUserManager(session.world, m) }
  },

  // WM-134, WM-135: an open offer only; none is open while the user has a club.
  'accept-offer'(session, cmd) {
    const offer = openOffer(session.world, cmd.offerId)
    if (!offer) return reject('unknown-offer')
    return { plan: () => acceptOffer(session.world, offer) }
  },

  'decline-offer'(session, cmd) {
    const offer = openOffer(session.world, cmd.offerId)
    if (!offer) return reject('unknown-offer')
    return { plan: () => declineOffer(session.world, offer) }
  },
}

// WM-259: the commands that carry the autopilot mark.
const AUTOPILOT_COMMANDS: ReadonlySet<string> = new Set<Command['type']>(['play-matchday', 'play-cup-day', 'advance-window-day', 'auto-draft-youth'])

/** Validates a command against the session; a rejection or the plan that applies it. */
export function validateCommand(session: Session, cmd: unknown): Rejection | { plan: Plan } {
  if (!cmd || typeof cmd !== 'object') return reject('invalid-command')
  const type = (cmd as { type?: unknown }).type
  if (typeof type !== 'string' || !Object.hasOwn(HANDLERS, type)) return reject('invalid-command')
  const mark = (cmd as { autopilot?: unknown }).autopilot
  if (mark !== undefined) {
    if (!AUTOPILOT_COMMANDS.has(type) || (mark !== 'start' && mark !== 'on')) return reject('invalid-command')
    if (session.world.userClubId === null) return reject('no-club')
  }
  if (session.world.userClubId === null && CLUB_COMMANDS.has(type)) return reject('no-club')
  if (session.match) {
    if (!MATCH_COMMANDS.has(type) && type !== 'set-tactics') return reject('match-open')
    if (session.match.watch && !WATCH_COMMANDS.has(type)) return reject('watch-only')   // a watched friendly takes no change of the user's
  }
  else if (MATCH_COMMANDS.has(type)) return reject('no-open-match')
  return HANDLERS[type as Command['type']](session, cmd as Record<string, unknown>)
}
