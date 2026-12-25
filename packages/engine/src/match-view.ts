// The followed match as the chronicle screen reads it (runtime-design §9.8, §10.1, WM-160): the minute, the score, the ball's
// side and zone, the events recorded since an index of the match's record, the names of every clone of the two match sheets, the
// goals of the date's other matches of the same competition up to this minute, and the stop with the user's clones. Ids, zones,
// match facts and shown ratings only (P3): no ability value, no hidden number, no percentage. Each action and event also carries
// every field of the chronicle prototype's export that the animated pitch draws, and the match sheet names each appearance's place.
// and the two clubs' real kits and each legend's look, which the pitch draws.
import type { RuntimeKit } from '@football-reborn/contract'

import { STATS, halfRating, liveCondition, type MatchEvent, type MatchState } from './chain.ts'
import { refereeOf } from './clone.ts'
import { takeable } from './match.ts'
import { WM18, WM161 } from './constants.ts'
import { FIRST_CUP } from './lineup.ts'
import { SLOTS, learnedLevel, proficiency } from './positions.ts'
import type { CloneId, ClubId, DnaId } from './ids.ts'
import type { MatchRecord } from './report.ts'
import type { FormationId, Level, MatchClone, OpenMatch, Session, Slot, Tactics } from './types.ts'
import { nameById, nameView, type CloneNameView, type ResultFixtureView, type ViewContext } from './views.ts'

/** A clone's shown match rating, 3.0–9.5 in half-steps (WM-68). */
export interface MatchRatingView { cloneId: number; rating: number }
/** One action or event of the followed match (chain.ts's MatchEvent with its ability-free fields; absent fields are null). */
export interface MatchEventView {
  minute: number; plus: number; act: boolean
  place: number                         // an action's place among the minute's actions from 0; an event's, the action it follows (−1 before the first)
  kind: string; side: 'home' | 'away'; zone: number
  cloneId: number | null; otherId: number | null; toSide: 'home' | 'away' | null; toZone: number | null
  shooterId: number | null; makerId: number | null; keeperId: number | null; takerId: number | null; ownBy: number | null
  setPiece: string | null; shot: string | null; freeKick: string | null; restart: string | null; injury: string | null; stop: string | null
  woodwork: boolean; penalty: boolean; minutes: number | null
  score: number[]                       // an action: the score after it, home then away; an event: empty
  ratings: MatchRatingView[]            // the shown ratings the action changed
  // a corner's or crossed free kick's delivery; why the ball was lost (WM-209); a rebound struck at once and the restart after the
  // woodwork (WM-197); each side's statistics after the action, home then away in `statKeys`' order (empty on an event); an offside's
  // free-kick zone in the other side's frame; a ball lost in a duel, or at a restart with no cause, won with a slide
  delivery: string | null; cause: string | null; rebound: boolean; afterWoodwork: boolean; stats: number[][]; freeKickZone: number | null; slide: boolean
  mistake: string | null                // WM-247: a move played as a mistake, 'back' or 'box'
  // a break's action, a one-on-one's kind, a rounded finish's outcome, and every action's home and away mentality levels in play
  counter: boolean; oneOnOne: string | null; rounded: string | null; mentality: number[]
}
/** one appearance of a side: the slot, its index in the side's slots, the minutes on and off (−1 while on), cards, the stronger foot. */
export interface MatchAppView {
  cloneId: number; slot: Slot; i: number; from: number; to: number; starter: boolean; yellows: number; sentOff: boolean; foot: 'right' | 'left' | 'both'
  look: MatchLookView | null   // his legend's look as the pack holds it, drawn under Legends; null when it holds none
  /** his condition (WM-159) at each minute from the one he came on to the view's, or to the one he left, rounded as the stop sheet's. */
  conditions: number[]
}
/** a side's formation, its slots in lineup order, and every clone that has taken the pitch, starters first. */
/** a real club's kit, as the pack holds it without its sources. */
export interface MatchKitView { shirt: string; pattern: string; patternColour: string | null; trim: string; shorts: string; socks: string; description: string }
/** a club's home and away kits (its first original's that has a home kit), null where the pack has none. */
export interface MatchKitsView { home: MatchKitView | null; away: MatchKitView | null }
/** a club's home and away kits from the pack, as the open match's view gives them. */
export interface ClubKitsView { kind: 'club-kits'; clubId: number; home: MatchKitView | null; away: MatchKitView | null }
/** a legend's look choices, each null where the pack has none. */
export interface MatchLookView { hairStyle: string | null; hairColour: string | null; beardStyle: string | null; beardColour: string | null; skinTone: string | null }
export interface MatchSideSheetView { formation: string; slots: Slot[]; formationSlots: Slot[]; apps: MatchAppView[] }
export interface MatchNameView { cloneId: number; name: CloneNameView | null }
export interface OtherGoalView { minute: number; plus: number; side: 'home' | 'away' }
/** A match of the date in the followed match's competition, with its goals up to the followed match's minute. */
export interface OtherMatchView { homeId: number; awayId: number; goals: OtherGoalView[] }
/** WM-160: one of the user's clones at a stop: the match rating (null before he plays), the condition now, the last 5 ratings' mean and direction. */
export interface StopCloneView {
  cloneId: number; name: CloneNameView | null; slot: Slot; place: 'pitch' | 'injured' | 'off' | 'bench'
  rating: number | null; condition: number; lastRatings: number[]; lastMean: number | null; trend: 'up' | 'down' | 'level' | null
  /** the place he holds on the pitch (or waits on, injured), null off and on the bench; his shirt; his level on each of the 17 slots. */
  slotIndex: number | null; shirt: number | null; proficiency: { slot: Slot; level: Level; learned: Level | null }[]
}
export interface MatchStopView {
  minute: number; plus: number; cause: string; cloneId: number | null; waits: boolean
  substitutionsLeft: number; tactics: Tactics; clones: StopCloneView[]
  /** the changes called at the user's own stops and not yet made, in order: the clone going off and the one coming on. */
  called: { outId: number; inId: number }[]
  /** the changes made at once at this stop that the user can take back until play restarts, in order: the clone who left and his
   * substitute, still on the pitch, or the injured clone played short (`inId` null). */
  made: { outId: number; inId: number | null }[]
  /** the user side's formation and the slot of each of its places, as set-match-lineup takes them. */
  formation: FormationId; slots: Slot[]
  /** WM-256: the clone of the user's side in the keeper's slot when he is no goalkeeper (an outfield clone gone in goal), else null. */
  inGoal: number | null
}
export interface MatchMinuteView {
  kind: 'match-state'
  competition: number; cup: boolean; fixture: number; matchday: number; homeId: number; awayId: number; userSide: 'home' | 'away'; extra: boolean
  watch: boolean   // another club's friendly watched: no Changes and no stop, the speeds and the exit only
  minute: number; plus: number; score: number[]; ball: 'home' | 'away'; zone: number; controlId: number | null
  lastMinute: number; added: number[]
  midMinute: boolean   // the match stopped inside `minute`: actions of it are still to play
  referee: CloneNameView | null   // WM-236: the match's referee; null in a world with none
  from: number; next: number; events: MatchEventView[]   // the record's events from index `from`; `next` is where the next read starts
  names: MatchNameView[]; others: OtherMatchView[]; stop: MatchStopView | null
  sheet: MatchSideSheetView[]   // home, away
  statKeys: string[]            // the statistics of each action's `stats`, in order (chain.ts STATS)
  kits: MatchKitsView[]         // home, away
}

/** a match's result in full (the report's summary and ratings) and its record from kick-off (its statistics and commentary). */
export interface MatchRecordView { kind: 'match-record'; competition: number; fixture: number; result: ResultFixtureView; record: MatchMinuteView }

const SIDE = ['home', 'away'] as const
const or = <T>(x: T | undefined): T | null => (x === undefined ? null : x)

export function matchEventView(e: MatchEvent): MatchEventView {
  return {
    minute: e.minute, plus: e.plus, act: e.act, kind: e.kind, side: e.side, zone: e.zone, cloneId: e.cloneId, otherId: e.otherId,
    toSide: or(e.toSide), toZone: or(e.toZone), shooterId: or(e.shooterId), makerId: or(e.makerId), keeperId: or(e.keeperId), takerId: or(e.takerId), ownBy: or(e.ownBy),
    setPiece: or(e.setPiece), shot: or(e.shot), freeKick: or(e.freeKick), restart: or(e.restart), injury: or(e.injury), stop: or(e.stop),
    woodwork: e.woodwork === true, penalty: e.penalty === true, minutes: or(e.minutes),
    score: e.score ? [e.score[0], e.score[1]] : [], ratings: (e.ratings ?? []).map(([cloneId, rating]) => ({ cloneId, rating })),
    place: e.place, delivery: or(e.delivery), cause: or(e.cause), rebound: e.rebound === true, afterWoodwork: e.afterWoodwork === true,
    stats: e.stats ? [[...e.stats[0]], [...e.stats[1]]] : [], freeKickZone: or(e.freeKickZone), slide: e.slide === true, mistake: or(e.mistake),
    counter: e.counter === true, oneOnOne: or(e.oneOnOne), rounded: or(e.rounded), mentality: e.mentality ? [...e.mentality] : [],
  }
}

/** a legend's look from the pack, null when it holds none. */
function lookView(ctx: ViewContext, dnaId: DnaId | null): MatchLookView | null {
  const l = dnaId === null ? undefined : ctx.pack.personById.get(dnaId)?.look
  return l ? { hairStyle: or(l.hairStyle), hairColour: or(l.hairColour), beardStyle: or(l.beardStyle), beardColour: or(l.beardColour), skinTone: or(l.skinTone) } : null
}
export const kitView = (k: RuntimeKit | undefined): MatchKitView | null =>
  (k ? { shirt: k.shirt, pattern: k.pattern, patternColour: or(k.patternColour), trim: k.trim, shorts: k.shorts, socks: k.socks, description: k.description } : null)
/** a club's home and away kits from the pack, null where the pack holds none. */
export function clubKits(ctx: ViewContext, clubId: ClubId): MatchKitsView {
  const c = ctx.pack.clubById.get(clubId)
  return { home: kitView(c?.homeKit), away: kitView(c?.awayKit) }
}
/** both sides' formation, slots and appearances as they stand, each with his stronger foot (and, his legend's look). */
function sheetView(ctx: ViewContext, m: MatchState): MatchSideSheetView[] {
  return m.sides.map((S, s) => {
    const formation = S.formation ?? (s === 0 ? m.ctx.home : m.ctx.away).lineup.formation
    return {
      formation, slots: [...S.slots], formationSlots: [...WM18.formations[formation]],
      apps: S.apps.map((a) => {
        const c = ctx.world.clones[a.id]
        const last = a.to >= 0 ? a.to : Math.max(a.from, m.minute), conditions: number[] = []
        for (let t = a.from; t <= last; t++) conditions.push(Math.round(Math.max(0, a.cond0 - a.perMin * (t - a.from))))   // as liveCondition at t
        return { cloneId: a.id, slot: a.slot, i: a.i, from: a.from, to: a.to, starter: a.starter, yellows: a.yc, sentOff: a.off, foot: c.foot, look: lookView(ctx, c.dnaId), conditions }
      }),
    }
  })
}

/** WM-236: the referee's name view, his person's known name as the DNA's (DEC-25: shown in the DNA view alone). */
const refereeName = (ctx: ViewContext, season: number, competition: number, fixture: number): CloneNameView | null => {
  const name = refereeOf(ctx.world, season, competition, fixture)
  return name ? nameView(ctx.pack, name, null) : null
}

const before = (a: { minute: number; plus: number }, b: { minute: number; plus: number }) => a.minute < b.minute || (a.minute === b.minute && a.plus <= b.plus)
const mean = (xs: readonly number[]): number | null => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null)
/** WM-160's direction: the last rating against the mean of the ones before it, level within half a point; null with fewer than 2. */
export function trendOf(xs: readonly number[]): 'up' | 'down' | 'level' | null {
  if (xs.length < 2) return null
  const d = xs[xs.length - 1] - mean(xs.slice(0, -1))!
  return d >= 0.5 ? 'up' : d <= -0.5 ? 'down' : 'level'
}

function stopView(ctx: ViewContext, session: Session): MatchStopView | null {
  const f = session.match!.f, m = f.m, S = m.sides[f.side]
  if (!f.stop) return null
  const clone = (id: CloneId, slot: Slot, place: StopCloneView['place'], a: MatchClone | null, slotIndex: number | null = null): StopCloneView => {
    const c = ctx.world.clones[id], last = c.lastRatings.map((r) => halfRating(r))
    const condition = a ? (place === 'pitch' ? liveCondition(m, a) : Math.max(0, a.cond0 - a.perMin * (a.to - a.from))) : c.condition
    return {
      cloneId: id, name: nameById(ctx, id), slot, place, rating: a ? halfRating(a.rating) : null, condition: Math.round(condition),
      lastRatings: last, lastMean: mean(last), trend: trendOf(last),
      slotIndex, shirt: c.shirt, proficiency: SLOTS.map((x) => ({ slot: x, level: proficiency(c, x), learned: learnedLevel(c, x) })),
    }
  }
  const short = new Set(f.short.map((x) => x.app)), keeperClone = S.xi[S.slots.indexOf('GK')] ?? null
  const formation = S.formation ?? (f.side === 0 ? m.ctx.home : m.ctx.away).lineup.formation
  const order = WM18.formations[formation] as readonly Slot[]
  const slotOrder = (c: StopCloneView) => { const k = order.indexOf(c.slot); return k < 0 ? order.length : k }
  const pitch = S.xi.flatMap((a, i) => (a ? [clone(a.id, a.slot, 'pitch', a, i)] : []))
  pitch.sort((x, y) => slotOrder(x) - slotOrder(y) || (x.slotIndex ?? 0) - (y.slotIndex ?? 0))   // in the formation's slot order, keeper first, ties by place
  const clones = [
    ...f.short.map((x) => clone(x.app.id, S.slots[x.i], 'injured', x.app, x.i)),   // an injured clone waiting for his answer leads
    ...pitch,
    ...S.apps.filter((a) => !short.has(a) && !S.xi.includes(a)).map((a) => clone(a.id, a.slot, 'off', a)),
    ...S.bench.map((id) => clone(id, ctx.world.clones[id].mainPosition, 'bench', null)),
  ]
  return {
    minute: f.stop.minute, plus: f.stop.plus, cause: f.stop.cause, cloneId: f.stop.cloneId, waits: f.stop.waits,
    substitutionsLeft: Math.max(0, WM161.max - S.subs - S.called.length), tactics: { ...S.tac }, clones,
    called: S.called.map((c) => ({ outId: c.outId as number, inId: c.inId as number })),
    made: takeable(f).map((c) => ({ outId: c.out.id as number, inId: c.inn?.id ?? null })),
    formation, slots: [...S.slots],
    inGoal: keeperClone && keeperClone.role !== 'P' ? keeperClone.id : null,
  }
}

/**
 * The `match-state` query: the open followed match from event index `from` (0 when absent or past the record); with `ended`, the
 * followed match that last ended, whose last minute the chronicle still has to show, with no stop.
 */
export function matchStateView(ctx: ViewContext, session: Session, from: number, ended = false): MatchMinuteView | null {
  const open = ended ? session.ended : session.match
  if (!open) return null
  return minuteView(ctx, open, from, ended ? null : stopView(ctx, session))
}

/** a match's whole record, from kick-off to its end, as the match report reads it (report.ts). */
export function recordView(ctx: ViewContext, r: MatchRecord): MatchMinuteView {
  return minuteView(ctx, { f: { m: r.m, side: r.side, extra: r.extra, stop: null, short: [], made: [] }, others: [], matchday: r.matchday }, 0, null)
}

function minuteView(ctx: ViewContext, open: Pick<OpenMatch, 'f' | 'others' | 'matchday' | 'watch'>, from: number, stop: MatchStopView | null): MatchMinuteView {
  const f = open.f, m: MatchState = f.m, trace = m.trace ?? [], { ctx: mc } = m
  const start = from >= 0 && from <= trace.length ? from : 0
  const lastAct = [...trace].reverse().find((e) => e.act)
  const ids = new Set<CloneId>()
  for (const S of m.sides) { for (const a of S.apps) ids.add(a.id); for (const id of S.bench) ids.add(id) }
  for (const side of [mc.home, mc.away]) for (const id of side.bench) ids.add(id)
  const now = { minute: m.minute, plus: m.plus }
  const others = open.others.filter((o) => o.ctx.competition === mc.competition).map((o) => ({
    homeId: o.ctx.fixture.homeId as number, awayId: o.ctx.fixture.awayId as number,
    goals: o.goals.filter((g) => before(g, now)).map((g) => ({ minute: g.minute, plus: g.plus, side: SIDE[g.side] })),
  }))
  return {
    kind: 'match-state', competition: mc.competition as number, cup: mc.competition >= FIRST_CUP, fixture: mc.fixture.index, matchday: open.matchday,
    homeId: mc.fixture.homeId as number, awayId: mc.fixture.awayId as number, userSide: SIDE[f.side], extra: f.extra, watch: open.watch === true,
    minute: m.minute, plus: m.plus, score: [m.sides[0].goals, m.sides[1].goals], ball: SIDE[m.ball], zone: m.zone, controlId: lastAct?.cloneId ?? null,
    lastMinute: f.extra ? 120 : 90, added: [m.added[0], m.added[1]], midMinute: m.part > 0,
    referee: refereeName(ctx, mc.season, mc.competition, mc.fixture.index),
    from: start, next: trace.length, events: trace.slice(start).map(matchEventView),
    names: [...ids].sort((a, b) => a - b).map((cloneId) => ({ cloneId, name: nameById(ctx, cloneId) })),
    others, stop, sheet: sheetView(ctx, m), statKeys: [...STATS],
    kits: [mc.fixture.homeId, mc.fixture.awayId].map((id) => clubKits(ctx, id)),
  }
}
