// The season loop (WM-17, WM-25, WM-30, WM-33, WM-68, WM-69, WM-74, WM-79, WM-123, WM-185; runtime-design §9.9, §19.1).
// Results live in SeasonState, one list per division; standings, scorers and fixtures are derived from it. Every
// division plays each matchday, each measured on its own clubs, and every clone keeps one condition and injury state.
import { accordStep } from './accord.ts'
import { ageOf } from './ageing.ts'
import { setObjectives, startReputation } from './board.ts'
import { fieldEleven } from './ai/transfers.ts'
import { clubIdsOf } from './club-index.ts'
import { fillUserLineup } from './commands.ts'
import { reportMatch, reporting } from './manager-report.ts'
import { advanceMatch, benchOf, chainMeans, takersOf, type MatchContext, type MatchSide, type MatchState } from './chain.ts'
import { withCoach, knownFormations, managersOf } from './coach.ts'
import { familiarityOf, familiarityReader, seedFamiliarity } from './familiarity.ts'
import { WM25, WM30, WM33, WM34, WM39, WM91, WM136 } from './constants.ts'
import { buildDerived } from './derived.ts'
import { applyDevelopment } from './development.ts'
import type { EngineEvent } from './events.ts'
import { cupDatesOf, cupDateSteps, cupMatchesOn, drawCupDate, openCups, payCupDate, type CupMatch } from './cups.ts'
import { delegatedParts } from './delegation.ts'
import { recoverHalfWeek, recoverMatchday, winterBreak } from './fatigue.ts'
import { applyDuePopularity } from './club-popularity.ts'
import { payMatchday } from './finance.ts'
import { divisionOf, divisionPositions, matchdayOf, schedule } from './fixtures.ts'
import type { CloneId, ClubId, Season } from './ids.ts'
import { bestLineup, formationLineups, lineupMeans, openingLineups } from './lineup.ts'
import { injure, injuryDuration, injuryProbability, settleMatch } from './match.ts'
import { newMoments } from './moments.ts'
import { capWaitingCounters } from './negotiation.ts'
import { opponentLineup } from './opponent.ts'
import type { PackIndex } from './pack-index.ts'
import { clearRecords, keepRecord, openRecorded } from './report.ts'
import { stream } from './rng.ts'
import { teamPhases } from './strength.ts'
import { matchTactics, sliderMeans } from './tactics.ts'
import { matchdayStep, valueStep } from './valuation.ts'
import type { Command, DivisionId, LeagueMeans, Lineup, SeasonState, Session, World } from './types.ts'

/**
 * A session on a world: Derived built from it, the journal that led to it (empty for a new world), its version the journal's length.
 * WM-254: a world saved by an older version holds no familiarity, and each of its clubs takes the values New Career gives under its manager.
 */
export function openSession(pack: PackIndex, world: World, journal: readonly Command[] = []): Session {
  const bare = clubIdsOf(world).filter((k) => world.clubs[k].familiarity === undefined)
  if (bare.length) seedFamiliarity(world, managersOf(world, pack), bare)
  const session: Session = { pack, world, derived: buildDerived(world), journal: [...journal], version: journal.length }
  if (world.phase.kind !== 'draft' && (world.boards === undefined || Object.keys(world.boards).length === 0)) setObjectives(session)   // WM-280: a save made before boards opens as the summer window would
  for (const c of Object.values(world.coaches ?? {})) if (c.reputation === undefined) c.reputation = startReputation(pack, c.dnaId)   // WM-284
  if (world.userManager && world.userManager.reputation === undefined) world.userManager.reputation = startReputation(pack, world.userManager.dnaId)
  return session
}

/** A season of the divisions' clubs (`divisions`, by DivisionId) with their WM-34 positions and no results; the strength means wait for startSeason. */
export const newSeasonState = (seed: string, season: Season, divisions: readonly (readonly ClubId[])[]): SeasonState => ({
  season,
  divisions: divisionPositions(seed, season, divisions).map((positions) => ({
    positions,
    results: Array.from({ length: WM34.matches }, () => null),
    leagueMeans: null,
    sliderMeans: null,
  })),
  trainingInjuries: [],
})

/** The next matchday to play, or null when the season's matches are all played; every division plays the same matchday. */
export function nextMatchday(world: World): number | null {
  const st = world.seasonState.divisions[0]
  const i = st.results.indexOf(null)
  return i < 0 ? null : schedule(st.positions)[i].matchday
}

/**
 * WM-17, WM-54: each division's strength means and slider means, of its clubs' matchday-1 auto-lineups, fixed for the season;
 * the four-league world opens its cups (WM-131).
 */
export function startSeason(session: Session): void {
  const { world, derived } = session
  const managers = managersOf(world, session.pack)
  world.seasonState.divisions.forEach((st, k) => {
    const { means, lineups } = openingLineups(world, derived, world.divisions[k].clubIds, k, managers)
    st.leagueMeans = means
    st.sliderMeans = sliderMeans(derived, Object.values(lineups))
  })
  openCups(world)
}

/**
 * WM-24/WM-75 auto-lineups of the 20 clubs of one division (division 0 by default), formations chosen against the
 * division's strength means; the lineups that play (a stored lineup, else the auto-lineup); and the WM-25 means of the
 * division's auto-lineups, which the harness measures the chain against (WM-163), their line-count term at WM25.lineExp.
 * The chain's own means come from the lineups that play (WM-152).
 */
export function matchdayLineups(session: Session, division: DivisionId = 0): { auto: Record<ClubId, Lineup>; play: Record<ClubId, Lineup>; means: LeagueMeans } {
  const { world, derived } = session
  const strengthMeans = world.seasonState.divisions[division].leagueMeans
  if (!strengthMeans) throw new Error('call startSeason before the first matchday')
  const clubs = [...world.divisions[division].clubIds].sort((a, b) => a - b)
  const managers = managersOf(world, session.pack)
  const auto: Record<ClubId, Lineup> = {}, play: Record<ClubId, Lineup> = {}
  const formations = new Map<ClubId, Lineup[]>()
  for (const k of clubs) {
    const lineups = formationLineups(world, derived, k, { rotation: true, competition: division, manager: managers(k) })
    formations.set(k, lineups)
    auto[k] = bestLineup(world, derived, lineups, strengthMeans, managers(k), familiarityReader(world, k))
    play[k] = world.clubs[k].lineup ?? auto[k]
  }
  // WM-255: with a next matchday, each AI club is chosen again against its fixture's opponent's first-pass auto-lineup
  const md = nextMatchday(world)
  if (md !== null && clubs.some((k) => knownFormations(managers(k)).length > 1)) {
    const first = { ...auto }
    const opponent = new Map<ClubId, ClubId>()
    for (const f of schedule(world.seasonState.divisions[division].positions)) {
      if (f.matchday === md) { opponent.set(f.homeId, f.awayId); opponent.set(f.awayId, f.homeId) }
    }
    const formationsOf = (k: ClubId) => formations.get(k)!
    const autoOf = (k: ClubId) => first[k]
    for (const k of clubs) {
      if (k !== world.userClubId || session.harness?.userAi === true) {
        auto[k] = opponentLineup(world, derived, k, opponent.get(k)!, strengthMeans, managers, formationsOf, autoOf)
        play[k] = world.clubs[k].lineup ?? auto[k]
      }
    }
  }
  return { auto, play, means: lineupMeans(world, derived, clubs.map((k) => auto[k]), WM25.lineExp) }
}

/**
 * One matchday in the §9.9 order: every club fields 11 (WM-185; the user's club has signed at its squad-short decision, or promotes academy clones), the
 * lineups and benches are named, every fixture of every division plays the chain, against the means of its own
 * division's lineups that play (WM-152), and is settled, then injuries count down, training injuries are drawn,
 * condition recovers, the clubs are paid (WM-87), every market value steps (WM-107) and the clones develop. A division's league matches are its competition (runtime-design §19.1).
 * In the four-league world the cup date after the matchday (WM-136) plays before the clones develop, its clubs'
 * clones recovering half a week before it and half after (WM-132), the others a week; the last matchday has two dates, the league
 * cups' finals and the continental finals (WM-264). WM-262: a cup date on which the user's club plays stops the matchday on
 * that day instead, and cupDaySteps plays it.
 */
export function playMatchday(session: Session): EngineEvent[] {
  return playOut(matchdaySteps(session, false)).events
}

/**
 * where a matchday stops for the match the user follows, at its kick-off. `others` are the date's other matches, played to
 * their end and settled with it; `events` those of the matchday before this point that the end of the user's last match returns.
 */
export interface FollowPoint { m: MatchState; side: 0 | 1; extra: boolean; others: MatchState[]; events: EngineEvent[] }

/** WM-262: how a matchday's or a cup day's steps end: their events, and the cup date the user's club stops on, null when the matchday is closed. */
export interface MatchdayEnd { events: EngineEvent[]; stop: number | null }

/** Runs a matchday's or a cup day's steps as result only: their first `next()` must be done (no followed match). */
export function playOut(steps: Generator<FollowPoint, MatchdayEnd, void>): MatchdayEnd {
  const r = steps.next()
  if (!r.done) throw new Error('a matchday played as result only stopped at a match')
  return r.value
}

/** What a matchday's Sunday leaves for its cup dates and its close: its matchday, experience, events and injuries. */
interface MatchdayOpen { md: number; xp: Map<CloneId, number>; events: EngineEvent[]; injuries: EngineEvent[] }

/** WM-262: the user's club, not under the harness that plays it (WM-114), plays a cup match on `date`. */
function stopsOn(session: Session, date: number): boolean {
  const { world } = session, user = world.userClubId
  if (user === null || session.harness?.userAi === true) return false
  return cupMatchesOn(world, date).some((x) => x.homeId === user || x.awayId === user)
}

/**
 * WM-262: the cup dates of a matchday, played one after the other until the user's club plays on one: then the matchday
 * stops on that day, with the day's events and injuries so far and the experience held for the close (enterCupDay). With no
 * stop the matchday closes after its dates.
 */
function* cupDates(session: Session, day: MatchdayOpen, dates: readonly number[], follow: boolean): Generator<FollowPoint, MatchdayEnd, void> {
  for (const date of dates) {
    if (!openCupDate(session.world, date).length) continue
    if (stopsOn(session, date)) return { events: enterCupDay(session, day, date), stop: date }
    yield* playDateSteps(session, day, date, follow)
  }
  delete session.world.seasonState.cupDay
  return { events: closeMatchday(session, day), stop: null }
}

/**
 * WM-262: enters the cup day of `date`: holds the experience for the close, sets the phase and rebuilds the derived data as a
 * reload does (openSession), so a saved day goes on as this one. Returns the events and injuries so far, emptied.
 */
function enterCupDay(session: Session, day: MatchdayOpen, date: number): EngineEvent[] {
  const { world } = session
  world.seasonState.cupDay = { xp: Object.fromEntries(day.xp) as Record<CloneId, number> }
  world.phase = { kind: 'cup-day', date }
  session.derived = buildDerived(world)
  return [...day.events.splice(0), ...day.injuries.splice(0)]
}

/**
 * playMatchday as steps (runtime-design §7.2): with `follow`, it stops at the kick-off of the user's league match, after
 * the date's other matches are played and before any result of the date is written; resumed, it settles the date in fixture order
 * and goes on. WM-262: a cup date on which the user's club plays returns the matchday stopped on that day (stop = date)
 * instead of playing it; with no such date it closes the matchday (stop = null). Without `follow` it never stops at a match.
 */
export function* matchdaySteps(session: Session, follow: boolean): Generator<FollowPoint, MatchdayEnd, void> {
  const day = yield* leagueSteps(session, follow)
  return yield* cupDates(session, day, cupDatesOf(day.md), follow)
}

/**
 * WM-262: a cup day's steps, from a world on that day: the date's matches, stopping at the user's cup match when `follow`,
 * then the later dates of the matchday and the close; stop is the later cup day the user's club stops on, else null. The records of
 * the matchday's earlier matches stay, so their reports open beside the cup match's.
 */
export function* cupDaySteps(session: Session, follow: boolean): Generator<FollowPoint, MatchdayEnd, void> {
  const { world } = session
  const phase = world.phase
  if (phase.kind !== 'cup-day') throw new Error('the world is not on a cup day')
  const md = matchdayOf(phase)
  if (md === null) throw new Error('the cup day belongs to no matchday')
  const cup = world.seasonState.cupDay
  if (!cup) throw new Error('the cup day holds no experience')
  const day: MatchdayOpen = {
    md,
    xp: new Map(Object.entries(cup.xp).map(([k, v]) => [Number(k) as CloneId, v])),
    events: [],
    injuries: [],
  }
  yield* playDateSteps(session, day, phase.date, follow)
  return yield* cupDates(session, day, cupDatesOf(md).filter((d) => d > phase.date), follow)
}

/**
 * The league's Sunday of a matchday, from every club fielding 11 (WM-185) to the injury countdown (WM-33) and the training injuries
 * (WM-30), stopping at the user's match when `follow`. Leaves the matchday's experience, events and injuries for the cup dates and
 * the close.
 */
function* leagueSteps(session: Session, follow: boolean): Generator<FollowPoint, MatchdayOpen, void> {
  const { world } = session
  const st = world.seasonState
  const md = nextMatchday(world)
  if (md === null) throw new Error('the season is over')
  const out = new Set<CloneId>(Object.values(world.clones).filter((c) => c.injuredFor > 0).map((c) => c.id))
  for (const k of clubIdsOf(world)) fieldEleven(session, k, divisionOf(world, k))
  // WM-24: the user's held eleven, bench, captains and takers full after WM-185's signings; a career holds one from the draft's
  // end (keepUserLineup), and a world that never ran a command plays the AI's pick as before
  if (world.userClubId !== null && world.clubs[world.userClubId].lineup) fillUserLineup(session)
  const d = session.derived
  const harness = session.harness
  const managers = managersOf(world, session.pack)
  const events: EngineEvent[] = []
  const contexts: MatchContext[] = []
  st.divisions.forEach((ds, division) => {
    const { play, means } = matchdayLineups(session, division)
    const fixtures = schedule(ds.positions).filter((f) => f.matchday === md)
    // WM-259: the autopilot's manager picked the side for the user's league match
    if (reporting(session) && delegatedParts(session).lineup && world.userClubId !== null && fixtures.some((f) => f.homeId === world.userClubId || f.awayId === world.userClubId)) reportMatch(session)
    const chain = chainMeans(d, fixtures.flatMap((f) => [play[f.homeId], play[f.awayId]]))
    const side = (k: ClubId): MatchSide => {
      const ai = k !== world.userClubId || harness?.userAi === true   // WM-57: the AI picks the sliders of every club but the user's (§8.2)
      const delegated = k === world.userClubId && delegatedParts(session).tactics   // WM-257: the user's tactics left to his manager
      return {
        // WM-160, WM-162: the user's manager makes the changes in a match he does not follow; in one he follows, only injuries'
        lineup: play[k], bench: benchOf(world, d, k, play[k], division), ai, autoSubs: ai || !follow,
        // WM-54, WM-57, WM-229, WM-234: the sliders, shifted by the manager's style, and the coach's terms
        ...withCoach(managers(k), play[k].formation, matchTactics(d, k, play[k], ds.sliderMeans, ai, world.clubs[k].tactics, harness?.tactics, managers(k)?.style ?? null, delegated), world.clubs[k].adaptation, familiarityOf(world.clubs[k], play[k].formation)),   // WM-240, WM-254
        ...takersOf(world, k),   // WM-173
      }
    }
    contexts.push(...fixtures.map((fixture): MatchContext => ({
      seed: world.seed, season: world.season, fixture, competition: division, neutral: false, big: false,
      home: side(fixture.homeId), away: side(fixture.awayId), means: chain, derived: d, world,
      ...(harness?.observer ? {
        observer: harness.observer,
        // WM-25: the reference reads the line-count term of WM-22 at WM25.lineExp, in the fielded lineups and the auto-lineups' means
        reference: { home: teamPhases(world, d, play[fixture.homeId], WM25.lineExp), away: teamPhases(world, d, play[fixture.awayId], WM25.lineExp), ...means },
      } : {}),
    })))
    events.push({ type: 'matchday-played', season: world.season, matchday: md, division, fixtures: fixtures.map((f) => f.index) })
  })
  const injuries: EngineEvent[] = []
  const xp = new Map<CloneId, number>(Object.entries(st.friendlyXp ?? {}).map(([k, v]) => [Number(k) as CloneId, v]))
  delete st.friendlyXp   // WM-219: the friendlies' experience converts with this matchday's
  const pre = new Map<MatchContext, MatchState>()
  const u = follow ? contexts.findIndex((c) => c.fixture.homeId === world.userClubId || c.fixture.awayId === world.userClubId) : -1
  clearRecords(session)   // the date's records replace the last date's
  if (u >= 0) {   // the other matches of the date are played first; no result is written before the user's match ends
    for (const ctx of contexts) {
      const m = openRecorded(session, ctx)
      if (ctx !== contexts[u]) advanceMatch(m, 90)
      pre.set(ctx, m)
    }
    const m = pre.get(contexts[u])!
    yield { m, side: contexts[u].fixture.homeId === world.userClubId ? 0 : 1, extra: false, others: contexts.filter((c) => c !== contexts[u]).map((c) => pre.get(c)!), events: [] }
  }
  for (const ctx of contexts) {
    const m = pre.get(ctx) ?? openRecorded(session, ctx)
    advanceMatch(m, 90)
    const r = settleMatch(world, m, xp)
    st.divisions[ctx.competition].results[ctx.fixture.index] = r
    keepRecord(session, m, r, md)
    for (const { cloneId, matchdays } of r.injuries) injuries.push({ type: 'injury', cloneId, clubId: world.clones[cloneId].clubId!, matchdays, cause: 'match' })
  }

  // WM-33 countdown for clones out at the start; WM-30 training draws for eligible, uninjured squad clones.
  for (const c of Object.values(world.clones)) {
    if (out.has(c.id)) { c.injuredFor -= WM33.perMatchday; continue }
    if (c.clubId === null || c.injuredFor > 0 || ageOf(c, world.season) < WM39.eligibleAge) continue
    const rng = stream(world.seed, 'training-injury', world.season, md, c.id)
    if (rng.next() < injuryProbability(world, c, WM30.base)) {
      injure(c, injuryDuration(rng))
      st.trainingInjuries.push({ matchday: md, cloneId: c.id, matchdays: c.injuredFor })
      injuries.push({ type: 'injury', cloneId: c.id, clubId: c.clubId, matchdays: c.injuredFor, cause: 'training' })
    }
  }
  return { md, xp, events, injuries }
}

/**
 * Draws the date's matches (WM-136) and recovers the clones before them: half a week for its clubs, a week for the others (WM-132). The
 * continental finals' date follows a week already recovered (WM-264).
 */
function openCupDate(world: World, date: number): CupMatch[] {
  const matches = drawCupDate(world, date)
  if (date === WM136.final) return matches
  if (matches.length) {
    const cupClubs = new Set(matches.flatMap((x) => [x.homeId, x.awayId]))
    recoverHalfWeek(world, cupClubs)
    recoverMatchday(world, cupClubs)
  } else recoverMatchday(world)
  return matches
}

/** The lineups that played a league matchday, by division, from the stored results' kick-off lineups (WM-152). */
function lineupsPlayed(world: World, md: number): Record<ClubId, Lineup>[] {
  return world.seasonState.divisions.map((ds) => {
    const played: Record<ClubId, Lineup> = {}
    for (const f of schedule(ds.positions).filter((f) => f.matchday === md)) {
      const r = ds.results[f.index]!
      played[f.homeId] = r.lineups.home
      played[f.awayId] = r.lineups.away
    }
    return played
  })
}

/**
 * Plays a cup date's matches through cupDateSteps, stopping at the user's match when `follow` and handing each stop the events and
 * injuries so far; unless it is the continental finals' date, its clubs recover the second half-week after it (WM-132, WM-264).
 */
function* playDateSteps(session: Session, day: MatchdayOpen, date: number, follow: boolean): Generator<FollowPoint, void, void> {
  const { world } = session
  const matches = cupMatchesOn(world, date)
  const cup = cupDateSteps(session, date, matches, lineupsPlayed(world, day.md), day.xp, follow)
  for (let r = cup.next(); ; r = cup.next()) {
    if (r.done) { day.injuries.push(...r.value); break }
    yield { ...r.value, events: [...day.events.splice(0), ...day.injuries.splice(0)] }
  }
  if (date !== WM136.final) recoverHalfWeek(world, new Set(matches.flatMap((x) => [x.homeId, x.awayId])))
}

/**
 * Closes a matchday after its cup dates: the league's money and attendance, each cup date's money, the Accord, values, injuries,
 * development, the winter break and the moments, in §9.9's order (WM-87, WM-107, WM-133, WM-241). WM-262: also after
 * a cup day's later dates, or from the cup day that holds the matchday open.
 */
function closeMatchday(session: Session, day: MatchdayOpen): EngineEvent[] {
  const { world, derived: d } = session
  const { md, xp, events, injuries } = day
  const gate = payMatchday(session, md).find((g) => g.homeId === world.userClubId)   // WM-87, WM-100…WM-102, WM-130
  if (gate) events.push({ type: 'attendance', fixture: gate.fixture, clubId: gate.homeId, attendance: gate.attendance, capacity: world.clubs[gate.homeId].capacity })
  for (const date of cupDatesOf(md)) {
    const matches = cupMatchesOn(world, date)
    if (matches.length) payCupDate(session, date, matches)   // WM-133, after the league matchday's money
  }
  applyDuePopularity(world)   // WM-104: the matchday's popularity steps, after its money
  events.push(...accordStep(session, md))   // WM-241: the Accord's sale orders, after the matchday's money
  valueStep(world, d, matchdayStep(md))   // WM-107, on the draftScore before the matchday's development
  capWaitingCounters(session)   // WM-93, WM-310
  events.push(...injuries)
  events.push(...applyDevelopment(session, xp))
  if (md === WM91.winterAfterMatchday) winterBreak(world)
  for (const moment of newMoments(world, md)) events.push({ type: 'moment', moment })   // those this matchday decided
  return events
}
