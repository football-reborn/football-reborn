// The match as the season plays it (WM-68, WM-69, WM-158, WM-159, WM-178, WM-179; runtime-design §9.8): the chain of
// chain.ts plays it, finishMatch reads its result, and settleMatch writes what it leaves on the clones. A result depends
// only on its context, and only settleMatch writes the world.
import { clonesOfClub } from './club-index.ts'
import { ageOf } from './ageing.ts'
import { CATEGORY_SLICE, clampByte } from './attrs.ts'
import {
  advanceMatch, bestBench, callChange, changeStream, coverGoal, coverOf, ev, halfRating, lapseCalled, lean, makeCalled, matchKey, nextForm, openMatch, playMinute, setCaptain,
  slotTerms, startMinute, substitute, team, tick, withStream,
  zoneOf, type MatchContext, type MatchEvent, type MatchState, type MatchSub, type StopCause,
} from './chain.ts'
import { refereeOf, resistanceZ } from './clone.ts'
import { WM18, WM31, WM32, WM69, WM157, WM160, WM161, WM179, WM191, WM195, WM240, WM254 } from './constants.ts'
import { playFamiliarity } from './familiarity.ts'
import { pressingLoad } from './fatigue.ts'
import { matchExperience } from './development.ts'
import { applyMatchLoad, injuryConditionMult } from './fatigue.ts'
import type { CloneId, Season } from './ids.ts'
import { FIRST_CUP, FRIENDLY, cardKey, carryPlaces, isSuspended } from './lineup.ts'
import { clamp } from './math.ts'
import { learnedAfter, learnsAt, proficiencyValue } from './positions.ts'
import { matchPopularitySteps } from './club-popularity.ts'
import { afterMatch } from './popularity.ts'
import { stream, type Rng } from './rng.ts'
import { clubStrength, teamPhases } from './strength.ts'
import { NEUTRAL_FIT, goalMultipliers, injuryMultiplier } from './tactics.ts'
import type { Clone, Competition, FormationId, LeagueMeans, MatchClone, MatchResult, Slot, Tactics, World } from './types.ts'

/** §6.3: the stream of a match's kick-off: the tempo, then each starter's ε, home lineup order then away; `fixture` is the match key (matchKey). */
export const openStream = (seed: string, season: Season, fixture: number): Rng => stream(seed, 'match', season, fixture, 0)
/** §6.3: the stream of one minute of a match by its key (matchKey); `plus` numbers the added minutes of a half, 0 in normal time. */
export const minuteStream = (seed: string, season: Season, fixture: number, minute: number, plus: number): Rng =>
  stream(seed, 'match', season, fixture, minute, plus)
const SIDES = ['home', 'away'] as const
const yellowLimit = (k: Competition) => (k < FIRST_CUP ? WM179.league : WM179.cup)

/** WM-29/WM-30 × WM-31 × WM-80: injury probability of a clone at its current condition. */
export function injuryProbability(world: World, clone: Clone, base: number): number {
  const ageMult = 1 + WM31.perYear * Math.max(0, ageOf(clone, world.season) - WM31.ageFrom)
  return base * ageMult * clamp(1 - WM31.perZ * resistanceZ(clone.potential), WM31.min, WM31.max) * injuryConditionMult(clone.condition)
}

/**
 * WM-33, WM-191: a clone is out for `matchdays`; an injury of 26 matchdays or more also lowers the potential of its 10
 * physical sub-attributes by 3% for good, at any age, each value rounded to a whole number.
 */
export function injure(clone: Clone, matchdays: number): void {
  clone.injuredFor = matchdays
  if (matchdays < WM191.fromMatchdays) return
  const [from, to] = CATEGORY_SLICE.physical
  for (let k = from; k < to; k++) clone.potential[k] = clampByte(Math.round(clone.potential[k] * (1 - WM191.step)))
}

/** WM-32: one uniform against the table in order, then a whole number uniform within the range. */
export function injuryDuration(rng: Rng): number {
  let u = rng.next()
  for (const band of WM32.durations) {
    if (u < band.p) return rng.int(band.from, band.to)
    u -= band.p
  }
  const last = WM32.durations[WM32.durations.length - 1]
  return rng.int(last.from, last.to)
}

/** §6.3, WM-178: an injury's length, from stream(seed, 'match-injury', season, key, cloneId), the key the match's (matchKey). */
export const matchInjuryLength = (seed: string, season: Season, fixture: number, cloneId: CloneId): number =>
  injuryDuration(stream(seed, 'match-injury', season, fixture, cloneId))

const results = new WeakMap<MatchState, MatchResult>()

/**
 * The result of a match: normal time is played out if the match has not reached it, every clone still on the pitch
 * leaves at the final minute, and the observer, when the context has one, sees the match once.
 */
export function finishMatch(m: MatchState): MatchResult {
  const done = results.get(m)
  if (done) return done
  if (m.part || m.minute < 90 || m.plus < m.pending) advanceMatch(m, 90)
  lapseCalled(m)   // WM-161: a change still called at full time is never made
  for (const S of m.sides) for (const a of S.apps) if (a.to < 0) { a.to = m.minute; a.offAt = m.elapsed }
  const { ctx } = m
  const r: MatchResult = {
    fixture: ctx.fixture.index,
    homeGoals: m.sides[0].goals,
    awayGoals: m.sides[1].goals,
    scorers: m.goals.map((g) => ({ side: SIDES[g.side], cloneId: g.cloneId, ...(g.penalty ? { penalty: true as const } : {}), ...(g.ownBy !== undefined ? { ownBy: g.ownBy } : {}) })),
    goalMinutes: m.goals.map((g) => ({ minute: g.minute, plus: g.plus })),
    injuries: m.injured.map(({ side, cloneId, minute, plus }) => ({
      side: SIDES[side], cloneId, matchdays: matchInjuryLength(ctx.seed, ctx.season, matchKey(ctx.competition, ctx.fixture.index), cloneId), minute, plus,
    })),
    ratings: { home: m.sides[0].apps.map((a) => halfRating(a.rating)), away: m.sides[1].apps.map((a) => halfRating(a.rating)) },
    lineups: { home: ctx.home.lineup, away: ctx.away.lineup },
    substitutions: m.subs.map((x) => ({ side: SIDES[x.side], outId: x.outId, inId: x.inId, minute: x.minute, plus: x.plus })),
    cards: m.cards.map((c) => ({ side: SIDES[c.side], cloneId: c.cloneId, kind: c.kind, minute: c.minute, plus: c.plus })),
    added: [m.added[0], m.added[1]],
    shootout: m.shootout,
  }
  const referee = refereeOf(ctx.world, ctx.season, ctx.competition, ctx.fixture.index)
  if (referee) r.referee = referee
  results.set(m, r)
  ctx.observer?.(m)
  return r
}

/** A whole match, result only: runtime-design §9.8's path with no stops. */
export const playMatch = (ctx: MatchContext): MatchResult => finishMatch(openMatch(ctx))

/**
 * What a finished match leaves on the world: each clone that played loses condition by its regular minutes (WM-159),
 * adds them to an outfield slot below level 3 it played (WM-193), counts the match if it is among its first at a new club (WM-195),
 * updates its form (WM-158) and last ratings (WM-160), adds its goals and, as a starter, its start, rating and result
 * (WM-68), and gains experience by every minute on the pitch, added and extra minutes included, plus 15 for each clone
 * on the pitch at the end of a tie settled on penalties (WM-69, DEC-56), into `xp`, measured against `means`, by default
 * the strength means of the match's division. Then the clubs serve their suspensions in the competition and this match's
 * cards count (WM-179), and the injured take their lengths (WM-178); each club's adaptation to its manager rises by 13, at most
 * 255 (WM-240). A friendly adds no statistic, counts no card and leaves the adaptation (WM-216, WM-217, WM-240). Every match, a
 * friendly included, raises each club's familiarity with the formation it kicked off in and may lower each other formation it stores
 * by 1 (WM-254). A league or cup match also adds each club's WM-104 popularity step to its popularityDue, held until
 * the matchday's close; a friendly adds none.
 */
export function settleMatch(world: World, m: MatchState, xp: Map<CloneId, number> = new Map(),
  means: LeagueMeans | null = world.seasonState.divisions[m.ctx.competition]?.leagueMeans ?? null): MatchResult {
  const r = finishMatch(m)
  const { ctx } = m, d = ctx.derived, friendly = ctx.competition === FRIENDLY
  if (!means) throw new Error('call startSeason before settling a match')   // WM-69: the strength means of the match's division
  const strength = [ctx.home, ctx.away].map((side) => clubStrength(teamPhases(world, d, side.lineup), means))
  m.sides.forEach((S, s) => {
    const result = Math.sign(S.goals - m.sides[1 - s].goals)
    for (const a of S.apps) {
      const c = world.clones[a.id], rating = halfRating(a.rating)
      const minutes = a.offAt - a.onAt + (m.shootout && S.xi[a.i] === a ? WM69.shootout : 0)
      xp.set(a.id, (xp.get(a.id) ?? 0) + (matchExperience(rating, strength[s], strength[1 - s], result) * minutes) / WM69.minutes)
      applyMatchLoad(c, d.clones.get(a.id)!.load, (s ? ctx.away : ctx.home).tactics.pressing, a.to - a.from)   // WM-78: the side's pressing
      if (a.to > a.from && learnsAt(c, a.slot)) {   // WM-193: the value rises by a whole step or stays
        const v = learnedAfter(c, a.slot, a.to - a.from)
        if (v > proficiencyValue(c, a.slot)) c.learned[a.slot] = v
      }
      if (c.clubMatches !== null && c.clubMatches < WM195.matches) c.clubMatches++   // WM-195
      c.form = nextForm(c.form, a.eps)
      if (!friendly) {   // WM-243: the clubs' popularity as it stands
        const own = world.clubs[S.clubId]?.popularity ?? 0, opp = world.clubs[m.sides[1 - s].clubId]?.popularity ?? 0
        c.popularity = afterMatch(c.popularity, rating, a.goals, own, opp)
      }
      c.lastRatings.push(rating)
      if (c.lastRatings.length > WM160.lastRatings) c.lastRatings.shift()
      if (ctx.competition >= FIRST_CUP) continue   // WM-131, WM-216: cups and friendlies add no league statistic
      c.seasonStats.goals += a.goals
      c.careerStats.goals += a.goals
      if (!a.starter) continue
      const st = c.seasonStats
      st.starts++
      st.ratingHalves += rating * 2
      if (result > 0) st.won++
      else if (result === 0) st.drawn++
      else st.lost++
      c.careerStats.starts++
    }
  })
  if (!friendly) {   // WM-104: the clubs' steps held until the matchday's close, after its money
    const [homeStep, awayStep] = matchPopularitySteps(strength[0], strength[1], r.homeGoals, r.awayGoals, ctx.neutral)
    const home = world.clubs[m.sides[0].clubId], away = world.clubs[m.sides[1].clubId]
    home.popularityDue = (home.popularityDue ?? 0) + homeStep
    away.popularityDue = (away.popularityDue ?? 0) + awayStep
  }
  if (!friendly) countCards(world, m)
  if (!friendly) for (const S of m.sides) {   // WM-240 
    const club = world.clubs[S.clubId]
    club.adaptation = Math.min(WM240.max, club.adaptation + WM240.perMatch)
  }
  // WM-254: every match, a friendly included, raises each club's familiarity with the formation it kicked off in and
  // may lower each other formation it stores by 1
  for (const [s, side] of [ctx.home, ctx.away].entries()) {
    playFamiliarity(world, m.sides[s].clubId, side.lineup.formation, side.familiarityGain ?? WM254.unknown, ctx.season, matchKey(ctx.competition, ctx.fixture.index))
  }
  for (const { cloneId, matchdays } of r.injuries) injure(world.clones[cloneId], matchdays)
  return r
}

/** WM-179: the two clubs serve their suspensions in the match's competition, then the match's cards count. */
function countCards(world: World, m: MatchState): void {
  const k = cardKey(m.ctx.competition), clubs = m.sides.map((S) => S.clubId), held: Clone[] = []   // DEC-70: one league count
  for (const c of [...clonesOfClub(world, clubs[0]), ...clonesOfClub(world, clubs[1])]) {   // the two clubs' clones
    const count = c.cards[k]
    if (!count || (c.clubId !== clubs[0] && c.clubId !== clubs[1])) continue
    if (count.bans > 0) count.bans--   // the clubs serve their suspensions, then this match's cards count
    held.push(c)
  }
  for (const S of m.sides) for (const a of S.apps) {
    if (!a.off && !a.yc) continue
    const c = world.clones[a.id], count = (c.cards[k] ??= { yellows: 0, bans: 0 })
    held.push(c)
    if (a.off) count.bans += WM179.ban   // the two yellow cards of a sending-off enter no count
    else if (++count.yellows >= yellowLimit(k)) { count.yellows = 0; count.bans += WM179.ban }
  }
  for (const c of held) { const count = c.cards[k]; if (count && count.yellows === 0 && count.bans === 0) delete c.cards[k] }
}

// ── the followed match (WM-160, WM-161; runtime-design §9.8) ──────────────────────────────────
/** WM-160: a stop of the followed match, after an action or a minute, and its added minute; an injury stop `waits` for the user's choice. */
export interface MatchStop { minute: number; plus: number; cause: StopCause; cloneId: CloneId | null; waits: boolean }
/**
 * The match the user follows: its state with the record of its actions and events, the user's side, whether a level score after 90
 * minutes plays extra time (a cup tie, WM-157), the stop it is in, the slots of the user's side an injury left empty until the stop
 * fills them or play restarts with the side short, and the changes the user made at once at this stop.
 */
export interface FollowedMatch { m: MatchState; side: 0 | 1; extra: boolean; stop: MatchStop | null; short: { i: number; app: MatchClone }[]; made: MadeChange[] }
/**
 * WM-161: a change the user made at once at the stop, which he may take back until play restarts: the clone who left (`out`, or
 * the injured clone played short, `inn` null), his place, the substitute, and what the change moved, so that taking it back leaves the
 * match as it was before it. Its record (`events`) is written when play restarts.
 */
export interface MadeChange {
  out: MatchClone; i: number; inn: MatchClone | null; gone: boolean; bench: number; to: number; offAt: number; captain: boolean
  sub: MatchSub | null; stops: number[][]; counts: [string, number][]; events: MatchEvent[]
  slots: Slot[]   // WM-256: the side's slots before the change, which a goalkeeper coming on may swap
}

/** A match opened at kick-off becomes the user's followed match: it records its events and the user's injured clones wait for the stop. */
export function followMatch(m: MatchState, side: 0 | 1, extra: boolean): FollowedMatch {
  m.trace = []; m.user = side; m.sides[side].waits = true
  return { m, side, extra, stop: null, short: [], made: [] }
}

const level = (m: MatchState) => m.sides[0].goals === m.sides[1].goals
/** The last minute the followed match can reach: 90, or 120 in a cup tie (its added minutes are played within the minute). */
export const lastMinute = (f: FollowedMatch): number => (f.extra ? WM157.extraTo : 90)
/** The followed match is over: normal time and its added minutes played, with no extra time to follow, or extra time played. */
export const matchOver = (f: FollowedMatch): boolean => {
  const m = f.m
  return !m.part && (m.minute >= WM157.extraTo || (m.minute === 90 && m.plus >= m.pending && !(f.extra && level(m))))
}
/** Every minute of `toMinute` played, its added minutes included. */
export const reached = (m: MatchState, toMinute: number): boolean => m.minute > toMinute || (m.minute === toMinute && m.plus >= m.pending && !m.part)

function setStop(f: FollowedMatch, cause: StopCause, app: MatchClone | null, waits: boolean): MatchStop {
  const m = f.m
  f.stop = { minute: m.minute, plus: m.plus, cause, cloneId: app?.id ?? null, waits }
  ev(m, 'stop', f.side, app ? zoneOf(app.slot) : 7, app, null, { stop: cause })
  return f.stop
}
/** WM-161: a substitution can still bring a clone on: the changes made and called are fewer than 3, and a bench clone is in no call. */
const canBringOn = (f: FollowedMatch) => {
  const S = f.m.sides[f.side]
  return S.subs + S.called.length < WM161.max && S.bench.some((id) => !S.called.some((c) => c.inId === id))
}
/** an injury stop waits for its answer while a substitution can bring a clone on; otherwise the injured clone plays short at the restart. */
const waits = (f: FollowedMatch) => f.short.length > 0 && canBringOn(f)

/** WM-160: the stop after an action or a minute: an injury or sending-off of a user's clone, the end of the first half's added time, before extra time. */
function stopAfter(f: FollowedMatch): MatchStop | null {
  const m = f.m, S = m.sides[f.side]
  if (m.held.length) {
    const held = m.held.splice(0)
    for (const h of held) if (h.cause === 'injury' && S.xi[h.app.i] === null) f.short.push({ i: h.app.i, app: h.app })
    // with nobody to bring on the injured clone stays on the sheet until play restarts, so the user is told the side plays short
    return setStop(f, held[0].cause, held[0].app, waits(f))
  }
  // the interval is a stoppage of play, so the user's called changes are made at its stop and the sheet shows them made
  if (!m.part && m.minute === 45 && m.plus >= m.pending) { makeCalled(m, f.side); return setStop(f, 'half-time', null, false) }
  if (!m.part && f.extra && m.minute === 90 && m.plus >= m.pending && level(m)) { makeCalled(m, f.side); return setStop(f, 'before-extra-time', null, false) }
  return null
}

/**
 * WM-160: plays the followed match minute by minute, in advanceMatch's order, to the end of minute `toMinute` and its added minutes, or
 * to the end of the match; it stops right after the action (or the minute's start) where a user's clone is hurt or sent off, and at the
 * end of a minute for half-time and before extra time; the next call plays the rest of that minute first.
 */
export function advanceFollowed(f: FollowedMatch, toMinute: number): MatchStop | null {
  const m = f.m
  restart(f)
  f.stop = null
  if (m.part) {
    playMinute(m)
    const stop = stopAfter(f)
    if (stop) return stop
  }
  while (!matchOver(f) && !reached(m, toMinute)) {
    if (m.plus < m.pending) m.plus++
    else { m.minute++; m.plus = 0; m.pending = 0 }
    startMinute(m)
    playMinute(m)
    const stop = stopAfter(f)
    if (stop) return stop
  }
  return null
}

/**
 * play restarts after a stop: the changes made at it are recorded, in the order made and at the stop's minute, and can no longer
 * be taken back; an injured clone still on the sheet leaves his side a clone short (an advance is refused while his stop waits).
 */
function restart(f: FollowedMatch): void {
  recordMade(f)
  f.short = []
  coverGoal(f.m, f.side)   // WM-256: play never restarts with the keeper's slot on an empty place
}
const recordMade = (f: FollowedMatch) => { for (const c of f.made.splice(0)) f.m.trace?.push(...c.events) }

/** WM-160: the user's stop at the current minute. */
export const stopFollowed = (f: FollowedMatch): MatchStop => setStop(f, 'user', null, false)

/**
 * WM-161: why a substitution at the stop is refused, or null: a clone of the user's side on the pitch, or one an injury took off while the
 * stop waits, leaves for a bench clone not yet on the pitch within 3 changes; with `inId` null an injured clone's slot stays empty.
 * a change called and not yet made counts among the 3, and neither of its clones can be in another.
 */
export function substitutionProblem(f: FollowedMatch, outId: unknown, inId: unknown): 'not-in-a-stop' | 'substitution-invalid' | null {
  if (!f.stop) return 'not-in-a-stop'
  const S = f.m.sides[f.side]
  const short = f.short.some((x) => x.app.id === outId)
  if (inId === null) return short ? null : 'substitution-invalid'
  if (S.subs + S.called.length >= WM161.max || !S.bench.includes(inId as CloneId)) return 'substitution-invalid'
  if (S.called.some((c) => c.inId === inId || c.outId === outId)) return 'substitution-invalid'
  if (!short && !S.xi.some((a) => a !== null && a.id === outId)) return 'substitution-invalid'
  return null
}

/**
 * WM-161: the user's substitution at the stop (substitutionProblem first). At a stoppage of play (an injury, a sending-off, the
 * interval) it is made at once, from the next minute; at the user's own stop it is called and made at the next stoppage of play.
 */
export function substituteClone(f: FollowedMatch, outId: CloneId, inId: CloneId | null): void {
  const m = f.m, s = f.side, S = m.sides[s], k = f.short.findIndex((x) => x.app.id === outId)
  if (k >= 0) {
    const { i, app } = f.short.splice(k, 1)[0]
    if (inId === null) f.made.push({ out: app, i, inn: null, gone: true, bench: -1, to: app.to, offAt: app.offAt, captain: false, sub: null, stops: [], counts: [], events: [], slots: [...S.slots] })
    else makeNow(f, i, app, true, inId, () => substitute(m, s, i, inId, 'injury', S.slots[i], app))
  } else if (f.stop?.cause === 'user') callChange(m, s, S.xi.find((a) => a !== null && a.id === outId)!, inId!, null)
  else {
    const i = S.xi.findIndex((a) => a !== null && a.id === outId)
    makeNow(f, i, S.xi[i]!, false, inId!, () => substitute(m, s, i, inId, 'sub'))
  }
  if (f.stop) f.stop.waits = waits(f)
}

/**
 * a change made at once at the stop, kept with what it moves (the clone who leaves, the bench order, the captain, the half's
 * substitutions and the harness's counts) and its record, which waits for the restart. The substitute draws his ε from the change's
 * stream (§6.3), so the minutes after the stop draw as they would without it.
 */
function makeNow(f: FollowedMatch, i: number, out: MatchClone, gone: boolean, inId: CloneId, play: () => void): void {
  const m = f.m, S = m.sides[f.side], trace = m.trace!, mark = trace.length, subs = m.subs.length
  const was = { to: out.to, offAt: out.offAt, bench: S.bench.indexOf(inId), captain: !gone && S.cap === i, stops: m.stops.map((h) => [...h]), counts: { ...m.counts }, slots: [...S.slots] }
  withStream(m, changeStream(m, inId), play)
  f.made.push({
    out, i, inn: S.xi[i], gone, bench: was.bench, to: was.to, offAt: was.offAt, captain: was.captain, sub: m.subs[subs] ?? null,
    stops: m.stops.map((h, k) => h.map((x, j) => x - was.stops[k][j])),
    counts: Object.entries(m.counts).flatMap(([key, n]) => (n !== (was.counts[key] ?? 0) ? [[key, n - (was.counts[key] ?? 0)] as [string, number]] : [])),
    events: trace.splice(mark), slots: was.slots,
  })
}

/** the change of this stop that `cloneId` names, its substitute or the clone played short, while it can be taken back, or -1. */
const madeAt = (f: FollowedMatch, cloneId: unknown) =>
  f.made.findIndex((c) => (c.inn ?? c.out).id === cloneId && (c.inn === null || f.m.sides[f.side].xi.includes(c.inn)))
/** the changes of this stop the user can take back: a substitute still on the pitch, or a clone played short. */
export const takeable = (f: FollowedMatch): MadeChange[] => f.made.filter((c) => madeAt(f, (c.inn ?? c.out).id) >= 0)

/**
 * why taking back a change is refused, or null: at a stop, a change the user made at once there, named by its substitute while he is
 * on the pitch (a later change that took him off is taken back first), or by the injured clone he played short.
 */
export function takeBackProblem(f: FollowedMatch, cloneId: unknown): 'not-in-a-stop' | 'take-back-invalid' | null {
  if (!f.stop) return 'not-in-a-stop'
  return madeAt(f, cloneId) >= 0 ? null : 'take-back-invalid'
}
/**
 * WM-161: the user takes back a change made at once at this stop (takeBackProblem first), as play has not restarted: the clone who
 * left takes his place again with its slot, or the injured clone waits again for his answer; the substitute goes back to the bench in his
 * order, and the substitution is free. Nothing of the change is left: its record is dropped and the match plays on as if it was not made.
 */
export function takeBack(f: FollowedMatch, cloneId: CloneId): void {
  const m = f.m, S = m.sides[f.side], [c] = f.made.splice(madeAt(f, cloneId), 1)
  if (c.inn === null) f.short.push({ i: c.i, app: c.out })
  else {
    const i = S.xi.indexOf(c.inn), out = c.out
    S.apps.splice(S.apps.indexOf(c.inn), 1)
    if (c.sub) m.subs.splice(m.subs.indexOf(c.sub), 1)
    S.bench.splice(c.bench, 0, c.inn.id)
    S.subs--
    c.stops.forEach((h, k) => h.forEach((d, j) => { m.stops[k][j] -= d }))
    for (const [key, d] of c.counts) m.counts[key] -= d
    out.to = c.to; out.offAt = c.offAt
    // WM-256: a goalkeeper who came on took the keeper's slot from the outfield clone in goal, who takes it back
    c.slots.forEach((sl, p) => { if (p !== i && S.slots[p] !== sl) { S.slots[p] = sl; const a = S.xi[p]; if (a) { a.slot = sl; slotTerms(m, S, p, a.id, sl) } } })
    S.slots[i] = c.slots[i]
    if (c.gone) { S.xi[i] = null; S.men--; f.short.push({ i, app: out }); slotTerms(m, S, i, out.id, out.slot) }
    else { out.slot = S.slots[i]; S.xi[i] = out; slotTerms(m, S, i, out.id, out.slot) }
    const cv = coverOf(S.xi.map((a) => a !== null), S.slots)
    S.cover = cv.cover; S.steps = cv.steps
    if (c.captain) setCaptain(m, S, i)
    team(m, S); tick(m); lean(m)
  }
  f.stop!.waits = waits(f)
}

/** why withdrawing a change is refused, or null: at a stop, a change of the user's called and not yet made, named by its substitute. */
export function withdrawalProblem(f: FollowedMatch, inId: unknown): 'not-in-a-stop' | 'withdrawal-invalid' | null {
  if (!f.stop) return 'not-in-a-stop'
  return f.m.sides[f.side].called.some((c) => c.inId === inId) ? null : 'withdrawal-invalid'
}
/** the user withdraws a called change at a stop (withdrawalProblem first): the board comes down and the substitution is his again. */
export function withdrawChange(f: FollowedMatch, inId: CloneId): void {
  const m = f.m, S = m.sides[f.side], [c] = S.called.splice(S.called.findIndex((x) => x.inId === inId), 1)
  ev(m, 'withdrawn', f.side, 7, null, S.xi.find((a) => a !== null && a.id === c.outId) ?? null, { cloneId: c.inId })
}

/**
 * WM-160, WM-24: why a change of the user's formation and slots at the stop is refused, or null: a formation of WM-18 and, when
 * `slots` is given, the slot of each of the side's places, the formation's slots in any order; the keeper's slot on any place.
 */
export function matchLineupProblem(f: FollowedMatch, formation: unknown, slots: unknown): 'not-in-a-stop' | 'match-lineup-invalid' | null {
  if (!f.stop) return 'not-in-a-stop'
  if (typeof formation !== 'string' || !Object.hasOwn(WM18.formations, formation)) return 'match-lineup-invalid'
  if (slots === undefined) return null
  const S = f.m.sides[f.side], left: string[] = [...WM18.formations[formation as FormationId]]
  if (!Array.isArray(slots) || slots.length !== S.slots.length) return 'match-lineup-invalid'
  for (const slot of slots) {
    const k = left.indexOf(slot)
    if (k < 0) return 'match-lineup-invalid'
    left.splice(k, 1)
  }
  return null
}

/**
 * WM-160, WM-24: the user's formation and slots at the stop, from the next minute (matchLineupProblem first). Each clone keeps his
 * place, rating, condition and day; a place whose slot changes takes that slot's terms (slotTerms), then the side's covers (WM-151), its
 * team term (WM-152) and the lean follow, with no draw. Without `slots` the places are carried onto the formation by WM-24's rule.
 */
export function setMatchLineup(f: FollowedMatch, formation: FormationId, slots?: readonly Slot[]): void {
  const m = f.m, S = m.sides[f.side], to = WM18.formations[formation]
  const next = slots ? [...slots] : carryPlaces(S.slots, to).map((k) => to[k])
  S.formation = formation
  next.forEach((slot, i) => {
    if (slot === S.slots[i]) return
    S.slots[i] = slot
    const a = S.xi[i]
    if (a) { a.slot = slot; slotTerms(m, S, i, a.id, slot) }
  })
  const cv = coverOf(S.xi.map((a) => a !== null), S.slots)
  S.cover = cv.cover; S.steps = cv.steps
  team(m, S); tick(m); lean(m)
}

/**
 * WM-53, WM-160: the user's sliders at the stop, for this match only and from the next minute: the chain's terms (WM-206…WM-208), the goal
 * multipliers of both sides (WM-55, WM-56), the injury multiplier of the clones on the pitch and the pressing load of those who come on.
 * The condition clocks of the clones on the pitch and the load after the match keep the kick-off's pressing (WM-159, WM-78).
 */
export function setMatchTactics(f: FollowedMatch, tactics: Tactics): void {
  const m = f.m, S = m.sides[f.side], { home, away } = m.ctx, was = S.im
  S.tac = tactics; S.kP = pressingLoad(tactics.pressing); S.im = injuryMultiplier(tactics)
  S.mentAi = false   // WM-301: a user who sets his sliders plays his own level for the rest of the match
  const gm = goalMultipliers(m.sides[0].tac, home.fit ?? NEUTRAL_FIT, m.sides[1].tac, away.fit ?? NEUTRAL_FIT)
  m.sides[0].gm = gm.own; m.sides[1].gm = gm.opp
  for (const a of S.xi) if (a) { a.nc *= S.im / was; a.cm *= S.im / was }
}

/** The Result button: no more stops, the slots an injury left empty filled as an AI club fills them (WM-162), and the rest as result only. */
export function finishFollowed(f: FollowedMatch): void {
  const m = f.m
  recordMade(f)
  fillShort(f)
  // WM-160: End plays the rest as Result only does, so the user's manager makes WM-162's changes from here
  m.sides[f.side].waits = false; m.sides[f.side].autoSubs = true; m.user = -1; m.held = []; f.stop = null
  coverGoal(m, f.side)   // WM-256
}

/** The places an injury left short at a stop that waits, each filled by WM-162's rule, as the simulated match fills them. */
function fillShort(f: FollowedMatch): void {
  const m = f.m, s = f.side, S = m.sides[s]
  for (const { i, app } of f.short.splice(0)) {
    const id = S.subs < WM161.max ? bestBench(m, S, app.slot) : null
    if (id !== null) withStream(m, changeStream(m, id), () => substitute(m, s, i, id, 'injury', S.slots[i], app))
  }
}

/**
 * End's run to half-time. The rest of the first half is played as the simulated match plays it: a place an injury stop that
 * waits left short is filled, and every later injury of the user's replaced at once, by WM-162's rule, as finishFollowed fills them for
 * the rest of the match; nothing stops the run. The user's side is then his again, and the match stops at half-time (WM-160).
 */
export function finishHalf(f: FollowedMatch): MatchStop {
  const m = f.m, S = m.sides[f.side]
  recordMade(f)
  fillShort(f)
  S.waits = false; m.user = -1; m.held = []; f.stop = null
  const stop = advanceFollowed(f, 45)   // with no side followed nothing is held, so the run stops only at the end of the first half
  S.waits = true; m.user = f.side
  return stop ?? setStop(f, 'half-time', null, false)
}

/**
 * the sheet of a match for the followed match's screen: the formations and slots, every appearance, the bench at kick-off, the
 * clones suspended for this match and those its cards suspend for the next (WM-179), the added minutes and the score, shots and shots
 * on target.
 */
export interface MatchSheet {
  formations: [string, string]; slots: [Slot[], Slot[]]
  apps: { cloneId: CloneId; slot: Slot; i: number; from: number; to: number; starter: boolean; yellows: number; sentOff: boolean }[][]
  bench: [CloneId[], CloneId[]]; suspended: [CloneId[], CloneId[]]; suspendedNext: [CloneId[], CloneId[]]
  added: [number, number]; score: [number, number]; shots: [number, number]; onTarget: [number, number]
}
export function matchSheet(m: MatchState): MatchSheet {
  const { ctx } = m, { world } = ctx, k = ctx.competition, sides = [ctx.home, ctx.away]
  const two = <T>(fn: (s: 0 | 1) => T): [T, T] => [fn(0), fn(1)]
  return {
    formations: two((s) => m.sides[s].formation ?? sides[s].lineup.formation), slots: two((s) => [...m.sides[s].slots]),
    apps: m.sides.map((S) => S.apps.map((a) => ({ cloneId: a.id, slot: a.slot, i: a.i, from: a.from, to: a.to, starter: a.starter, yellows: a.yc, sentOff: a.off }))),
    bench: two((s) => [...sides[s].bench]),
    suspended: two((s) => clonesOfClub(world, m.sides[s].clubId).filter((c) => c.clubId === m.sides[s].clubId && isSuspended(c, k)).map((c) => c.id).sort((a, b) => a - b)),
    suspendedNext: two((s) => k === FRIENDLY ? [] : m.sides[s].apps.filter((a) => a.off || (a.yc > 0 && (world.clones[a.id].cards[cardKey(k)]?.yellows ?? 0) + 1 >= yellowLimit(k))).map((a) => a.id)),
    added: [m.added[0], m.added[1]], score: two((s) => m.sides[s].goals), shots: two((s) => m.sides[s].shots), onTarget: two((s) => m.sides[s].onTarget),
  }
}
