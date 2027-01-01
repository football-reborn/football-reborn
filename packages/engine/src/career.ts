// The career calendar as a state machine (runtime-design §7): createCareer, the draft driven to the
// user's turns, the phase after each matchday or window day, the decisions the engine waits on, and
// simulate-to. Commands live in commands.ts; the engine never crosses a phase boundary on its own.
import { saleOrderDecisions } from './accord.ts'
import { ageOf } from './ageing.ts'
import { setObjectives } from './board.ts'
import { chooseDraftPick } from './ai/draft.ts'
import { emergencyNeed, marketBlocked } from './ai/transfers.ts'
import { managersOf } from './coach.ts'
import { seedFamiliarity } from './familiarity.ts'
import { WM34, WM39, WM41, WM91 } from './constants.ts'
import { draftStep, draftTurn, type DraftState } from './draft.ts'
import { youthTurn } from './lifecycle.ts'
import { negotiationReplies, purchaseWaitDecisions } from './negotiation.ts'
import type { EngineEvent } from './events.ts'
import { lineupCompetition } from './cups.ts'
import { fixtureList, matchdayOf, userDivision } from './fixtures.ts'
import { openSummerWindow, todaysFriendly } from './friendlies.ts'
import { offerDecisions } from './offers.ts'
import type { ClubId } from './ids.ts'
import { ruleOf, validateLineup } from './lineup.ts'
import { keptLineup } from './chain.ts'
import type { PackIndex } from './pack-index.ts'
import { stream } from './rng.ts'
import { openSession } from './season.ts'
import { assignShirts } from './shirts.ts'
import { emptyPress, publishIssue } from './press.ts'
import { userManagerFor } from './user-manager.ts'
import { standings } from './standings.ts'
import type { CareerError, CareerOptions, Command, Decision, Phase, Role, Session, SimulateTarget, SquadProblem, StopReason, World, WorldSize } from './types.ts'
import { drawCoaches, drawReferees, drawWorld, exPlayerCandidates, FULL_WORLD, heritagePct, openEconomy, openingElevens, readsOwnAreas, seedAcademy, seedFourLeagueWorld, seedWorld, type WorldShape } from './world.ts'

/**
 * WM-124, WM-125, WM-315: the four-league world a career on `seed` plays, the one New Career shows before the user chooses.
 * `redraws[l]` counts the Redraws of league l: above 0, that league alone draws from `stream(seed, 'world', l, redraws[l])`.
 * The shape carries the world's heritage weight (heritagePct) unless it is 100.
 */
export const careerWorld = (pack: PackIndex, seed: string, redraws: readonly number[] = [], size: WorldSize = FULL_WORLD): WorldShape => {
  const shape = drawWorld(pack, stream(seed, 'world'), (l) => (redraws[l] ?? 0) > 0 ? stream(seed, 'world', l, redraws[l]) : null, size)
  const pct = heritagePct(pack, size)
  return pct === 100 ? shape : { ...shape, heritagePct: pct }
}

/**
 * Season 1 (WM-12…WM-16, DEC-64): the pool, its clones, every club's 18 and the AI picks up to the user's first turn. With
 * `league` and `clubs` (the bank's clubs.json) the career plays the four-league world of careerWorld(pack, seed): the user's
 * club must be one of that league's 40, each club first takes its ex-players (WM-144), and the session keeps their candidates
 * for `redraw-squad`. Without them it plays the pack's 20-club fixture.
 */
export function createCareer(pack: PackIndex, opts: CareerOptions): Session | { error: CareerError } {
  let session: Session
  // WM-233: the user's manager, any coach of the pack, before the draws, which leave his DNA out
  const userManager = userManagerFor(pack, opts.seed, opts.coach, opts.firstName)
  if ('error' in userManager) return userManager
  const um = { userManager }
  if ('league' in opts) {
    const shape = careerWorld(pack, opts.seed, opts.redraws, opts.size)
    if (!Number.isInteger(opts.league) || opts.league < 0 || opts.league >= shape.leagues.length) return { error: 'unknown-league' }
    if (!shape.leagues[opts.league].clubIds.includes(opts.userClubId)) return { error: 'unknown-club' }
    const candidates = exPlayerCandidates(pack, opts.clubs)
    session = openSession(pack, seedFourLeagueWorld(pack, { seed: opts.seed, userClubId: opts.userClubId, shape, candidates, ...um }))
    session.exPlayers = candidates
  } else {
    if (!pack.league.clubIds.includes(opts.userClubId)) return { error: 'unknown-club' }
    session = openSession(pack, seedWorld(pack, { seed: opts.seed, userClubId: opts.userClubId, ...um }))
  }
  const phase = session.world.phase
  if (phase.kind !== 'draft') throw new Error('the world opens with the draft')
  runAiDraft(session, phase.draft, false)
  // the newspaper starts with the career: the draft issue, No. 0 (§12.9)
  session.world.press = emptyPress(session.world)
  publishIssue(session, { kind: 'draft', season: session.world.season })
  if (opts.almanac) session.world.almanac = { ...opts.almanac }   // the career's almanac, kept with the world
  if ('league' in opts && readsOwnAreas(pack.pack)) session.world.ownAreas = true   // WM-124: the career plays its almanac's own areas
  if (opts.boardKeepsUser) session.boardKeepsUser = true   // tests only; the session keeps it, the world and the save never do
  return session
}

/**
 * Draft picks by the AI rule from `state` until the user's club is on the clock (unless `throughUser`)
 * or the draft ends; the ended draft seeds the academy, draws the coach clones of a four-league world (WM-222), gives the shirt numbers, the elevens the AI
 * fields at matchday 1 first (WM-147, WM-17), and opens summer-window day 1 with every club's friendlies (§7.2, WM-214).
 */
export function runAiDraft(session: Session, state: DraftState, throughUser: boolean, events: EngineEvent[] = []): EngineEvent[] {
  const { world } = session
  for (let t = draftTurn(world, state); t; t = draftTurn(world, state)) {
    if (t.clubId === world.userClubId && !throughUser) {
      world.phase = { kind: 'draft', draft: t.state }
      return events
    }
    const cloneId = chooseDraftPick(world, session.derived, t.clubId, t.options)
    events.push({ type: 'draft-picked', cloneId, clubId: t.clubId, round: t.round, pick: t.state.cursor.turn, reveal: null })
    state = draftStep(world, t.state, () => cloneId)
  }
  seedAcademy(session.pack, world, session.derived)
  if (world.coaches) drawCoaches(session.pack, world)   // the coaches after the players
  drawReferees(session.pack, world)                     // WM-236: the referees after the coaches
  const managers = managersOf(world, session.pack)
  seedFamiliarity(world, managers)                      // WM-254: every club knows its manager's formations, before its first choice
  assignShirts(world, openingElevens(world, session.derived, managers))
  openEconomy(world, session.derived)
  openSummerWindow(world)
  setObjectives(session)
  events.push({ type: 'phase-changed', phase: world.phase })
  return events
}

/** WM-41 problems of a club's eligible squad: its size, then each role below its minimum. */
export function squadProblems(world: World, clubId: ClubId): SquadProblem[] {
  const squad = Object.values(world.clones).filter((c) => c.clubId === clubId && ageOf(c, world.season) >= WM39.eligibleAge)
  const out: SquadProblem[] = []
  if (squad.length < WM41.min || squad.length > WM41.max) out.push({ code: 'squad-size', count: squad.length })
  for (const role of Object.keys(WM41.roleMin) as Role[]) {
    const count = squad.filter((c) => c.role === role).length
    if (count < WM41.roleMin[role]) out.push({ code: 'role-minimum', role, count })
  }
  return out
}

/** The phase after a matchday: winter window after matchday 19, the summary after the last (WM-91). */
export function phaseAfterMatchday(matchday: number): Phase {
  if (matchday === WM91.winterAfterMatchday) return { kind: 'winter-window', day: 1 }
  if (matchday === WM34.matchdays) return { kind: 'season-end', stage: { name: 'summary' } }
  return { kind: 'matchday', next: matchday + 1 }
}

/** The phase after a window day; null on the last summer day, which starts the season (WM-91). */
export function phaseAfterWindowDay(phase: Extract<Phase, { kind: 'summer-window' | 'winter-window' }>): Phase | null {
  const last = phase.kind === 'summer-window' ? WM91.summer : WM91.winter
  if (phase.day < last) return { kind: phase.kind, day: phase.day + 1 }
  return phase.kind === 'summer-window' ? null : { kind: 'matchday', next: WM91.winterAfterMatchday + 1 }
}

/** The champion of the final table of the user's division (WM-35), the Liga Prima of the user's league without a club (WM-135). */
export const seasonEnded = (world: World): EngineEvent =>
  ({ type: 'season-ended', season: world.season, championId: standings(world, Infinity, userDivision(world))[0].clubId })

/**
 * The decisions the engine waits on, derived from state (§7.3). Low condition is never one (GQ-6). A user without a club
 * has one job-offer decision per open offer and no other (WM-135).
 */
export function pendingDecisions(session: Session): Decision[] {
  const { world } = session
  const phase = world.phase
  const user = world.userClubId
  // WM-233: after the user's manager retired, the season waits for his pick of the next
  const pick: Decision[] = world.retiredManager ? [{ kind: 'choose-coach' }] : []
  if (user === null) return [...pick, ...offerDecisions(world)]
  // WM-241: the Accord's sale order waits for the user's choice in every phase but the draft
  return [...pick, ...clubDecisions(session, user), ...(phase.kind === 'draft' ? [] : saleOrderDecisions(session))]
}

function clubDecisions(session: Session, user: ClubId): Decision[] {
  const { world } = session
  const phase = world.phase
  if (phase.kind === 'draft') {
    const t = draftTurn(world, phase.draft)
    return t && t.clubId === user ? [{ kind: 'draft-pick', round: t.round, role: t.role, pick: t.state.cursor.turn }] : []
  }
  if (phase.kind === 'matchday' || phase.kind === 'cup-day') {
    const competition = lineupCompetition(world, user), held = world.clubs[user].lineup
    // WM-185: short of 11 with a free agent to sign, the user signs; none when the harness plays the club (WM-114)
    const short = emergencyNeed(world, user, competition)
    const need = session.harness?.userAi ? null : short
    const out: Decision[] = need && !marketBlocked(world, user) ? [{ kind: 'squad-short', role: need.role, short: need.short }] : []
    // WM-24: the user's lineup is always full; it is judged as the fill leaves it, and a club short of 11 fields its eleven at
    // the matchday (WM-185), so only a lineup the fill cannot mend with 11 fit is a decision
    const lineup = held && !session.harness?.userAi ? keptLineup(world, session.derived, user, held, competition) : held
    const problems = lineup && !short ? validateLineup(world, user, lineup, competition, ruleOf(session)) : []
    if (problems.length) out.push({ kind: 'lineup-invalid', problems })
    // WM-98: a renewal on a matchday whose clone has countered waits for the user, as in a window (GQ-9)
    if (!session.harness?.userAi) out.push(...negotiationReplies(world, user), ...purchaseWaitDecisions(world, user))
    return out
  }
  if (phase.kind === 'summer-window' || phase.kind === 'winter-window') {
    // WM-92, GQ-9: each negotiation waiting for the user, oldest first; none when the harness plays the user's club (WM-114)
    const decisions = session.harness?.userAi ? [] : [...negotiationReplies(world, user), ...purchaseWaitDecisions(world, user)]
    const problems = phase.kind === 'summer-window' && phase.day === WM91.summer ? squadProblems(world, user) : []
    if (problems.length) decisions.push({ kind: 'squad-illegal', problems })
    return decisions
  }
  if (phase.kind === 'season-end' && phase.stage.name === 'youth-draft') {
    const t = youthTurn(world, phase.stage.draft)
    return t && t.clubId === user ? [{ kind: 'youth-pick', round: t.state.round, pick: t.state.pick }] : []
  }
  return []
}

/**
 * the next step plays a match of the user's club: on a matchday, his league fixture; on a cup day, his cup match of that day
 * (WM-262); on a summer window day, his friendly while it is unplayed (WM-214). Never without a club, and never under the harness
 * that plays his club (WM-114).
 */
export function userMatchNext(session: Session): boolean {
  const { world } = session
  const user = world.userClubId
  if (user === null || session.harness?.userAi) return false
  const phase = world.phase
  if (phase.kind === 'summer-window') return todaysFriendly(world) !== null
  if (phase.kind === 'cup-day') return true
  if (phase.kind !== 'matchday') return false
  return fixtureList(world, userDivision(world)).some((f) => f.matchday === phase.next && (f.homeId === user || f.awayId === user))
}

/**
 * Simulate-to (§7.4): the next primitive command toward `target`, or why it stops. A window phase is
 * the 'next-window' target, so simulate-to never walks through a window the user is in; the
 * 'window-end' target passes a window's days and stops when it has closed, and in any other phase is
 * reached at once. A league matchday is reached when it is the next to play or behind, so the walk passes the window days and
 * plays the matchdays before it, and the summary has every matchday of its season behind. Every target stops with
 * target-reached at the season-end summary, and only `continue` leads past it to the youth draft and the new season. WM-262: on a cup day a matchday
 * target at or before its matchday is reached, any other target plays the cup day.
 * `beforeMatch` makes Next decision stop before each match of the user's club (`'match'`) on every step, the first
 * included, so the run never plays one: from the Home before his match it applies no command. Only the worker host passes it; a
 * caller that passes nothing (the harness, the bench, `make balance`) plays through his matches.
 */
export function nextStep(session: Session, target: SimulateTarget, beforeMatch = false): Command | { stop: StopReason } {
  if (session.match) return { type: 'finish-match' }   // simulating from an open followed match plays it to the end as result only
  if (pendingDecisions(session).length) return { stop: 'decision' }
  if (target === 'next-decision' && beforeMatch && userMatchNext(session)) return { stop: 'match' }
  if (targetReached(session, target)) return { stop: 'target-reached' }
  const phase = session.world.phase
  switch (phase.kind) {
    case 'draft': return { stop: 'decision' }
    case 'summer-window':
    case 'winter-window': return { type: 'advance-window-day' }
    case 'matchday': return { type: 'play-matchday' }
    case 'cup-day': return { type: 'play-cup-day' }
    case 'season-end':
      if (phase.stage.name === 'summary') return { stop: 'target-reached' }
      return { stop: 'decision' }   // the youth draft stops only on the user's turn
  }
}

/** WM-259: whether the calendar has reached `target`: the target-reached test nextStep and autopilotStep share. */
export function targetReached(session: Session, target: SimulateTarget): boolean {
  const phase = session.world.phase
  if (phase.kind === 'season-end' && phase.stage.name === 'summary') return true
  if (target === 'window-end') return phase.kind !== 'summer-window' && phase.kind !== 'winter-window'
  if (target === 'next-window') return phase.kind === 'summer-window' || phase.kind === 'winter-window'
  if (typeof target === 'object') {
    if (phase.kind === 'matchday') return phase.next >= target.matchday
    if (phase.kind === 'cup-day') return matchdayOf(phase)! >= target.matchday
  }
  return false
}
