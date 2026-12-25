// The summer friendlies (WM-214…WM-219, DEC-69; runtime-design §5.3): every club of the world plays four in each summer
// window, on window days 5, 9, 13 and 17, each against a club of another league, drawn when the window opens. A friendly day plays
// as a matchday of its own on a competition of its own (FRIENDLY): the user plays his friendly on the match screen (open-match),
// simulates it (play-friendly) or leaves it to the day's advance, and every other friendly of the day is played with it. A day
// with no friendly gives every clone one matchday's recovery (WM-79). A one-league world draws none.
// once the user's friendly is played or simulated, each other friendly of the day can be watched (watch-friendly) until the day
// ends: it plays again from its kick-off on the day's world as it stood then, kept for that, so it gives the result the day wrote.
import { advanceMatch, benchOf, chainMeans, openMatch, playMinute, startMinute, takersOf, type MatchContext, type MatchSide, type MatchState } from './chain.ts'
import { withCoach, managersOf } from './coach.ts'
import { familiarityOf } from './familiarity.ts'
import { WM33, WM214 } from './constants.ts'
import { delegatedParts, managerChooses } from './delegation.ts'
import { reportMatch } from './manager-report.ts'
import { deriveClone } from './derived.ts'
import type { EngineEvent } from './events.ts'
import { recoverMatchday } from './fatigue.ts'
import { divisionOf } from './fixtures.ts'
import type { CloneId, ClubId } from './ids.ts'
import { FRIENDLY, openingLineups, ruleOf, validateLineup } from './lineup.ts'
import { matchOver, reached, settleMatch, type FollowedMatch } from './match.ts'
import { clearRecords, keepRecord, openRecorded } from './report.ts'
import { stream } from './rng.ts'
import type { FollowPoint } from './season.ts'
import { matchTactics } from './tactics.ts'
import type { Friendly, OpenMatch, Session, World } from './types.ts'

/** Draws of one friendly day before the engine gives up. */
const MAX_TRIES = 1000

/**
 * WM-218: every club's friendlies of the world's season, from stream(seed, 'friendly', season), day by day in WM-214's order. While
 * clubs are unpaired, the club taken is the lowest id of the league with the most unpaired clubs (ties to the lower league); its
 * opponent the club at place ⌊u × n⌋ of the n unpaired clubs of the other leagues it has not met in the window, in ascending id;
 * then the taken club is at home when int(0, 1) is 0. A day that leaves a club with no opponent is drawn again, the stream going
 * on. None when the world has fewer than two leagues or an odd number of clubs.
 */
export function drawFriendlies(world: World): Friendly[] {
  const leagueOf = new Map<ClubId, number>()
  world.leagues.forEach((l, i) => { for (const k of l.clubIds) leagueOf.set(k, i) })
  if (world.leagues.length < 2 || leagueOf.size % 2 !== 0) return []
  const rng = stream(world.seed, 'friendly', world.season)
  const met = new Set<string>()
  const pair = (a: ClubId, b: ClubId) => (a < b ? `${a}-${b}` : `${b}-${a}`)
  const out: Friendly[] = []
  for (const day of WM214.days) {
    for (let tries = 0; ; tries++) {
      if (tries === MAX_TRIES) throw new Error(`no friendly draw for window day ${day}`)
      const unpaired = world.leagues.map((l) => [...l.clubIds].sort((a, b) => a - b))
      const drawn: Friendly[] = []
      while (unpaired.some((l) => l.length)) {
        const L = unpaired.reduce((best, l, i) => (l.length > unpaired[best].length ? i : best), 0)
        const a = unpaired[L].shift()!
        const pool = unpaired.flatMap((l, i) => (i === L ? [] : l)).filter((b) => !met.has(pair(a, b))).sort((x, y) => x - y)
        if (!pool.length) break
        const b = pool[Math.floor(rng.next() * pool.length)]
        unpaired[leagueOf.get(b)!].splice(unpaired[leagueOf.get(b)!].indexOf(b), 1)
        drawn.push(rng.int(0, 1) === 0 ? { day, homeId: a, awayId: b, result: null } : { day, homeId: b, awayId: a, result: null })
      }
      if (drawn.length * 2 !== leagueOf.size) continue
      for (const f of drawn) met.add(pair(f.homeId, f.awayId))
      out.push(...drawn)
      break
    }
  }
  return out
}

/** WM-91, WM-214: day 1 of the summer window, the season's friendlies drawn when there are any. */
export function openSummerWindow(world: World): void {
  world.phase = { kind: 'summer-window', day: 1 }
  const friendlies = drawFriendlies(world)
  if (friendlies.length) world.seasonState.friendlies = friendlies
  else delete world.seasonState.friendlies
}

/** The user's friendly of today's summer-window day, while it is unplayed; otherwise null. */
export function todaysFriendly(world: World): Friendly | null {
  const phase = world.phase, user = world.userClubId
  if (phase.kind !== 'summer-window' || user === null) return null
  return world.seasonState.friendlies?.find((f) => f.day === phase.day && f.result === null && (f.homeId === user || f.awayId === user)) ?? null
}

/** Today's summer-window day holds friendlies not yet played. */
export function friendliesDue(world: World): boolean {
  const phase = world.phase
  return phase.kind === 'summer-window' && (world.seasonState.friendlies?.some((f) => f.day === phase.day && f.result === null) ?? false)
}

/**
 * WM-215, WM-218: the matches of today's friendlies, each a cup match on FRIENDLY whose fixture index is the friendly's place in the
 * season's list, to 90 minutes. Every club fields its WM-17 opening lineup on the world's clubs, the auto-pick a league match uses
 * (WM-24, WM-75's rest, its manager's formation), the user's club its stored lineup when that is valid for a friendly; the
 * strength means are those of the world's opening lineups, and the chain's means those of the lineups that play (WM-152).
 */
function friendlyMatches(session: Session, follow: boolean): { contexts: MatchContext[]; means: ReturnType<typeof openingLineups>['means'] } {
  const { world, derived: d } = session
  const st = world.seasonState, user = world.userClubId, day = world.phase.kind === 'summer-window' ? world.phase.day : 0
  const today = (st.friendlies ?? []).map((f, index) => ({ f, index })).filter(({ f }) => f.day === day && f.result === null)
  const managers = managersOf(world, session.pack)
  const { means, lineups, pick } = openingLineups(world, d, world.leagues.flatMap((l) => l.clubIds), FRIENDLY, managers)
  // WM-257: the parts the user leaves to his manager, chosen for his friendly against the means an AI club's formation reads
  if (user !== null && today.some(({ f }) => f.homeId === user || f.awayId === user)) {
    managerChooses(session, { competition: FRIENDLY, opponent: null, means: () => pick }, st.divisions[divisionOf(world, user)].sliderMeans)
    reportMatch(session)   // WM-259: the autopilot's manager picked the side for the user's friendly
  }
  const stored = user === null ? null : world.clubs[user].lineup
  if (user !== null && stored && validateLineup(world, user, stored, FRIENDLY, ruleOf(session)).length === 0) lineups[user] = stored
  const side = (k: ClubId): MatchSide => {
    const ai = k !== user || session.harness?.userAi === true   // WM-162, as in a matchday
    const delegated = k === user && delegatedParts(session).tactics   // WM-257: the user's tactics left to his manager
    // WM-54, WM-57: a summer friendly comes before the season's slider means, so its fit is 0 and an AI side plays neutral
    return {
      lineup: lineups[k], bench: benchOf(world, d, k, lineups[k], FRIENDLY), ai, autoSubs: ai || !follow,   // WM-229, WM-234: the coach's terms and style
      ...withCoach(managers(k), lineups[k].formation, matchTactics(d, k, lineups[k], st.divisions[divisionOf(world, k)].sliderMeans, ai, world.clubs[k].tactics, undefined, managers(k)?.style ?? null, delegated), world.clubs[k].adaptation, familiarityOf(world.clubs[k], lineups[k].formation)),   // WM-240, WM-254
      ...takersOf(world, k),   // WM-173
    }
  }
  const chain = chainMeans(d, today.flatMap(({ f }) => [lineups[f.homeId], lineups[f.awayId]]))
  const contexts = today.map(({ f, index }): MatchContext => ({
    seed: world.seed, season: world.season, fixture: { index, matchday: 0, homeId: f.homeId, awayId: f.awayId },
    competition: FRIENDLY, neutral: false, big: false, home: side(f.homeId), away: side(f.awayId), means: chain, derived: d, world,
  }))
  return { contexts, means }
}

/**
 * Today's friendlies as steps (as matchdaySteps): with `follow` it stops at the kick-off of the user's friendly, after the day's
 * other friendlies are played and before any result is written; resumed, it settles the day in fixture order. settleMatch leaves
 * ratings, form, condition, the values learned on slots and injuries, and no statistic or card (WM-216, WM-217); the experience waits
 * in friendlyXp for the next matchday (WM-219); then every injured clone's counter drops by one matchday, the day's own injuries
 * included, since a friendly day stands for the window days after it (WM-33), and every clone recovers once by WM-79, as
 * after a matchday. With `keep` (the user's open-match and play-friendly), the day's matches at kick-off are kept for the watch.
 */
export function* friendlyDaySteps(session: Session, follow: boolean, keep = false): Generator<FollowPoint, EngineEvent[], void> {
  const { world, derived: d } = session
  const st = world.seasonState, user = world.userClubId
  const { contexts, means } = friendlyMatches(session, follow)
  // the day's matches at kick-off, on a copy of the world and its derived values as they stand before any result is written
  if (keep && world.phase.kind === 'summer-window') session.watchable = { season: world.season, day: world.phase.day, contexts: structuredClone(contexts) }
  const pre = new Map<MatchContext, MatchState>()
  const u = follow ? contexts.findIndex((c) => c.fixture.homeId === user || c.fixture.awayId === user) : -1
  clearRecords(session)   // the date's records replace the last date's
  if (u >= 0) {
    for (const ctx of contexts) {
      const m = openRecorded(session, ctx)
      if (ctx !== contexts[u]) advanceMatch(m, 90)
      pre.set(ctx, m)
    }
    // the day's other friendlies are no round of the user's: the match screen shows none beside his 
    yield { m: pre.get(contexts[u])!, side: contexts[u].fixture.homeId === user ? 0 : 1, extra: false, others: [], events: [] }
  }
  const xp = new Map<CloneId, number>(Object.entries(st.friendlyXp ?? {}).map(([k, v]) => [Number(k) as CloneId, v]))
  const events: EngineEvent[] = []
  for (const ctx of contexts) {
    const m = pre.get(ctx) ?? openRecorded(session, ctx)   // the user's friendly records its events however it is played
    advanceMatch(m, 90)
    const f = st.friendlies![ctx.fixture.index]
    f.result = settleMatch(world, m, xp, means)
    keepRecord(session, m, f.result, 0)   // the user's friendly; another's report plays it again from the day's copy
    for (const S of m.sides) for (const a of S.apps) deriveClone(world, d, a.id)   // the values learned on slots, a long injury's potential
    if (user !== null && (f.homeId === user || f.awayId === user)) {
      events.push({ type: 'friendly-played', season: world.season, day: f.day, opponentId: f.homeId === user ? f.awayId : f.homeId, home: f.homeId === user })
    }
    for (const { cloneId, matchdays } of f.result.injuries) events.push({ type: 'injury', cloneId, clubId: world.clones[cloneId].clubId!, matchdays, cause: 'match' })
  }
  st.friendlyXp = Object.fromEntries(xp) as Record<CloneId, number>
  for (const c of Object.values(world.clones)) if (c.injuredFor > 0) c.injuredFor -= WM33.perMatchday   // WM-33: a friendly day heals as a matchday does
  recoverMatchday(world)
  return events
}

/** play-friendly and a friendly day passed by (decision 11): every friendly of today played to its result. */
export function playFriendlies(session: Session, keep = false): EngineEvent[] {
  const r = friendlyDaySteps(session, false, keep).next()
  if (!r.done) throw new Error('a friendly day played as result only stopped at a match')
  return r.value
}

/**
 * The end of a summer window day (WM-79, WM-214): today's friendlies played when still due; a day that held no friendly gives every
 * clone one matchday's recovery, since a friendly day recovers after its matches.
 */
export function endSummerDay(session: Session): EngineEvent[] {
  const { world } = session, phase = world.phase
  if (phase.kind !== 'summer-window') return []
  if (friendliesDue(world)) return playFriendlies(session)
  if (!world.seasonState.friendlies?.some((f) => f.day === phase.day)) recoverMatchday(world)
  return []
}

/**
 * whether the season's friendly `index` can be watched now: `open` when it is another club's friendly of today, played with the
 * day's kept matches, and no match is open; `after-own` while the user's own friendly of today is unplayed (his comes first); else null.
 */
export function watchState(session: Session, index: number): 'open' | 'after-own' | null {
  const { world } = session, phase = world.phase, user = world.userClubId
  const f = world.seasonState.friendlies?.[index]
  if (!f || user === null || phase.kind !== 'summer-window' || f.day !== phase.day || f.homeId === user || f.awayId === user) return null
  if (todaysFriendly(world)) return 'after-own'
  const kept = session.watchable
  if (f.result === null || session.match || !kept || kept.season !== world.season || kept.day !== phase.day) return null
  return kept.contexts.some((c) => c.fixture.index === index) ? 'open' : null
}

/**
 * friendly `index` opened at kick-off from the day's kept matches, to watch: it records its events, has no user's side, and its
 * steps play what is left to 90 minutes when it ends, writing nothing. The kept match stays as it was (the chain only reads it), so it
 * can be watched again.
 */
export function openWatch(session: Session, index: number): OpenMatch {
  const ctx = session.watchable!.contexts.find((c) => c.fixture.index === index)!
  const m = openMatch(ctx)
  m.trace = []
  const f: FollowedMatch = { m, side: 0, extra: false, stop: null, short: [], made: [] }
  return { steps: watchSteps(m), f, others: [], matchday: 0, watch: true }
}
function* watchSteps(m: MatchState): Generator<FollowPoint, EngineEvent[], void> {
  advanceMatch(m, 90)
  return []
}

/** the watched friendly played minute by minute in advanceMatch's order to the end of `toMinute` or of the match, with no stop. */
export function advanceWatched(f: FollowedMatch, toMinute: number): void {
  const m = f.m
  while (!matchOver(f) && !reached(m, toMinute)) {
    if (m.plus < m.pending) m.plus++
    else { m.minute++; m.plus = 0; m.pending = 0 }
    startMinute(m)
    playMinute(m)
  }
}
