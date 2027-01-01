// The match chain (WM-151…WM-184, WM-186, WM-187, WM-194…WM-196, WM-197, WM-204…WM-209 and WM-212; runtime-design §9.8), ported from `scripts/world-model-measure.ts` at a3117719:
// three contests a minute between the clones facing each other in the zone of the ball, with the same rules,
// constants and order of steps within a minute. The kick-off draws from stream(seed, 'match', season, key, 0), the key the
// match's competition × 380 + its fixture index (matchKey), and each minute, added minutes included, from its own stream
// (§6.3), so a change at a minute changes only what
// follows it. Nothing here writes the world: `settleMatch` (match.ts) does, once the match is over.
import { clonesOfClub } from './club-index.ts'
import { ageOf } from './ageing.ts'
import { aiMentality } from './ai/sliders.ts'
import { ATTR_INDEX } from './attrs.ts'
import { cloneZ, resistanceZ } from './clone.ts'
import {
  PRIORS, WM18, WM22, WM53, WM34, WM39, WM23, WM28, WM31, WM68, WM78, WM79, WM80, WM151, WM152, WM153, WM154, WM155, WM156, WM157, WM158,
  WM159, WM161, WM162, WM168, WM169, WM170, WM171, WM172, WM173, WM175, WM176, WM177, WM178, WM180, WM181, WM184, WM186, WM187, WM174,
  WM194, WM195, WM196, WM197, WM198, WM199, WM203, WM204, WM205, WM206, WM207, WM208, WM209, WM211, WM212, WM221, WM232, WM247,
  WM300, WM302, WM303, WM304, WM305, WM306,
} from './constants.ts'
import type { Derived } from './derived.ts'
import { conditionFactor, liveFactor, lnFresh, pressingLoad } from './fatigue.ts'
import type { CloneId, ClubId, Season } from './ids.ts'
import { benchProblemsOf, bestCaptains, bestTakers, fillLineup, isSuspended } from './lineup.ts'
import { clamp, exp, ln, pow, sqrt } from './math.ts'
import { SLOT_INDEX, classOf, slotLine, slotSide, type PlayClass } from './positions.ts'
export { classOf, type PlayClass } from './positions.ts'
import { stream, type Rng } from './rng.ts'
import { PHASES, slotValue } from './strength.ts'
import { NEUTRAL_FIT, goalMultipliers, injuryMultiplier, pressLost, type FitSet } from './tactics.ts'
import type {
  Clone, Competition, Fixture, FormationId, Lineup, MatchClone, PhaseRatings, Role, Slot, Tactics, Takers, World,
} from './types.ts'

// ── zones (WM-151) ────────────────────────────────────────────────────────────────────────────────
/** The other of a match's two sides. */
const other = (side: 0 | 1): 0 | 1 => (1 - side) as 0 | 1

/** The goalkeeper state; zones 0–14 are (line − 1) × 3 + lane, lines DF 1 … FW 5, lanes L 0, C 1, R 2. */
export const GKZ = WM151.zones
const LINES = ['DF', 'DM', 'MF', 'AM', 'FW'] as const
const LANES = ['L', 'C', 'R'] as const
export const ZLINE = [...Array.from({ length: GKZ }, (_, z) => Math.floor(z / 3) + 1), 0]
export const ZLANE = [...Array.from({ length: GKZ }, (_, z) => z % 3), 1]
/** WM-151: zone (line, lane) faces the opponent's (6 − line, opposite lane); the goalkeeper faces the goalkeeper. */
export const FACE = ZLINE.map((l, z) => (z === GKZ ? GKZ : (5 - l) * 3 + 2 - ZLANE[z]))
const ZONE_SLOT = Array.from({ length: GKZ }, (_, z) => `${LANES[ZLANE[z]]}${LINES[ZLINE[z] - 1]}`)
export const zoneOf = (slot: Slot): number => (slot === 'GK' ? GKZ : (slotLine(slot) - 1) * 3 + LANES.indexOf(slotSide(slot)))
/** The first zone of the AM line: from here a zone carries `beat` (WM-154). */
const FRONT = GKZ - WM154.front
const KICK_OFF_ZONE = zoneOf(WM157.zone as Slot)
const SHOT = ZONE_SLOT.map((s) => (WM155.chance as Record<string, number>)[s] ?? 0)
/** WM-155's `c` by zone, read once; exported so MAT-109 can give main's chances back. */
export const CONV = ZONE_SLOT.map((s) => (WM155.c as Record<string, number>)[s] ?? 0)
// WM-152: keep, its logit and the per-line restart rates, indexed by line 1–5 (index 0, the goalkeeper state, is unused).
const perLine = (xs: readonly number[]) => [0, ...xs]
const KEEP = perLine(WM152.keep)
const sigmoid = (x: number) => 1 / (1 + exp(-x))
const logit = (p: number) => ln(p / (1 - p))
const KEEP_LOGIT = KEEP.map((p) => (p ? logit(p) : 0))
const FOUL_A = perLine(WM168.a), FOUL_B = perLine(WM168.b), THROW_1 = perLine(WM174.t1), THROW_2 = perLine(WM174.t2)
const CORNER_1 = perLine(WM175.k1), CORNER_2 = perLine(WM175.k2), GOAL_KICK = perLine(WM175.g), OFFSIDE = perLine(WM176.o)
/** WM-152: the classes of the league means, by line: DF; DM and MF; AM and FW. */
const LINE_CLASS = [0, 0, 1, 1, 2, 2]
/** WM-68: the rating as stored and shown, in half-steps within 3.0–9.5 (DEC-48). */
export const halfRating = (r: number): number => clamp(Math.round(r * 2) / 2, WM68.min, WM68.max)
/** WM-158: a clone's form after a match in which it drew `eps`. */
export const nextForm = (form: number, eps: number): number => WM158.keep * (form + WM158.carry * eps)

/** WM-152: the probability that the side in control keeps the ball in a contest of line `l` (1–5). */
export function contestP(l: number, pair: number, to: number, tr: number, lfI: number, lfJ: number, edge: number): number {
  return sigmoid(KEEP_LOGIT[l] + WM152.gradient * (WM152.pair * pair + WM152.team * (to - tr) + lfI - lfJ + edge))
}
/** WM-198: the contest term of the side in control `behind` goals behind (negative when ahead), at most `max` goals either way. */
export const scoreTerm = (behind: number): number => WM198.score * clamp(behind, -WM198.max, WM198.max)
/**
 * WM-155, WM-156, WM-177, WM-199: the chance probability of a won contest in zone `zz`; long shots in the MF line. `det` is the
 * side's D of WM-156, read only when it is behind; `flair` the ln(flair / mean) of the clone in control, read only in the AM line;
 * `more` the clones the side has on the pitch beyond the other side's (WM-169's man down), read only when positive.
 */
export const chanceP = (zz: number, tempo: number, clock: number, behind: number, det = 0, flair = 0, more = 0): number =>
  manUp((ZLINE[zz] === 3 ? WM177.p : SHOT[zz]) * tempo * clock
    * (1 + WM156.trail * Math.min(WM156.maxBehind, Math.max(0, behind)) * clamp(1 + WM156.det * det, WM156.detMin, WM156.detMax))
    * Math.max(0, 1 - WM199.lead * Math.min(WM199.max, Math.max(0, -behind)))
    * (ZLINE[zz] === 4 ? exp(WM155.flair * flair) : 1), more)
/** WM-169: a chance probability `p` of a side with `more` clones on the pitch than the other, as 1 + manDown × more tries at p. */
export const manUp = (p: number, more: number): number =>
  more > 0 ? 1 - pow(1 - Math.min(1, p), 1 + WM169.manDown * more) : p
/** WM-155, WM-184: the goal probability of a chance in zone `zz`; `own` is the shooter's ln(attack phase / mean) or its heading term. */
export const goalP = (zz: number, own: number, lf: number, keeper: number, beat: number, lift = 0): number =>
  sigmoid(CONV[zz] + lift + (own + lf - keeper) + WM155.beat * beat)
/**
 * WM-168, WM-174, WM-175: the cumulative thresholds of a won contest in line `l`: a foul by the facing clone (with its
 * foulMult and, once booked, its hold), a throw-in (× its factor g, WM-174), a corner (× the mentality's cornerM, WM-300);
 * past them a chance or a move.
 */
export function wonRates(l: number, foulM: number, holdM: number | null, cornerM = 1, g = 1): [number, number, number] {
  const base = KEEP[l], pf = (FOUL_A[l] * WM168.scale * foulM * (holdM ?? 1)) / base
  const pt = pf + (THROW_1[l] * WM174.scale * g) / base
  return [pf, pt, pt + (CORNER_1[l] * WM175.kScale * cornerM) / base]
}
/**
 * WM-168, WM-174…WM-176: a lost contest: a foul by the clone in control, an offside, a throw-in, a corner, a goal kick; the
 * throw-in's rate also takes WM-174's factor of the contest's lane and its factor f of the contest (WM-174).
 */
export function lostRates(l: number, foulM: number, holdM: number | null, centre: boolean, f = 1): [number, number, number, number, number] {
  const q = 1 - KEEP[l], pf = (FOUL_B[l] * WM168.scale * foulM * (holdM ?? 1)) / q
  const po = pf + (OFFSIDE[l] * WM176.scale) / q
  const tw = (THROW_2[l] * WM174.scale * (centre ? WM174.centre : WM174.wide)[l - 1]) / q
  const cw = (CORNER_2[l] * WM175.kScale) / q, gw = (GOAL_KICK[l] * WM175.gScale) / q
  const pt = po + (f > 1 ? Math.min(tw * f, Math.max(tw, 1 - po - cw - gw)) : tw * f)
  const pk = pt + cw
  return [pf, po, pt, pk, pk + gw]
}

/** WM-151: the slots covering each zone (the nearest present outfield slots, ties shared) and the steps to them. */
export function coverOf(present: readonly boolean[], slots: readonly Slot[]): { cover: number[][]; steps: Uint8Array } {
  const cover: number[][] = [], steps = new Uint8Array(GKZ + 1)
  for (let z = 0; z < GKZ; z++) {
    let best = 99, list: number[] = []
    slots.forEach((sl, i) => {
      if (!present[i] || sl === 'GK') return
      const zs = zoneOf(sl), d = Math.abs(ZLINE[z] - ZLINE[zs]) + Math.abs(ZLANE[z] - ZLANE[zs])
      if (d < best) { best = d; list = [i] } else if (d === best) list.push(i)
    })
    cover[z] = list; steps[z] = best
  }
  cover[GKZ] = [gkPlace({ slots })]
  return { cover, steps }
}

/** WM-151's covers of a formation with its eleven on the pitch, read once a formation; the callers only read them. */
const FULL_COVER = new Map<FormationId, ReturnType<typeof coverOf>>()
function fullCover(formation: FormationId): ReturnType<typeof coverOf> {
  let cv = FULL_COVER.get(formation)
  if (!cv) {
    const slots = WM18.formations[formation] as readonly Slot[]
    FULL_COVER.set(formation, cv = coverOf(slots.map(() => true), slots))
  }
  return cv
}

/** WM-160: the place that holds the keeper's slot: place 0 from kick-off, any place once a swap at a stop moves it. */
export const gkPlace = (S: { readonly slots: readonly Slot[] }): number => S.slots.indexOf('GK')

// ── values of a clone in a slot (WM-152, WM-155, WM-28) ─────────────────────────────────────────────
const prof = (d: Derived, id: CloneId, slot: Slot) => d.clones.get(id)!.proficiency[SLOT_INDEX[slot]]
/** WM-152: on the ball, attack and midfield in the proportions of the slot's WM-22 weights, × proficiency. */
export function ballValue(d: Derived, id: CloneId, slot: Slot): number {
  const w = WM22.slots[slot], p = d.clones.get(id)!.phases, t = w[0] + w[1]
  return (t ? (w[0] * p.attack + w[1] * p.midfield) / t : p.midfield) * prof(d, id, slot)
}
/** WM-152: without the ball, defence and midfield; the goalkeeping phase where both weights are 0. */
export function markValue(d: Derived, id: CloneId, slot: Slot): number {
  const w = WM22.slots[slot], p = d.clones.get(id)!.phases, t = w[2] + w[1]
  return (t ? (w[2] * p.defence + w[1] * p.midfield) / t : p.goalkeeping) * prof(d, id, slot)
}
/** WM-155: the attack phase × proficiency. */
const finishValue = (d: Derived, id: CloneId, slot: Slot) => d.clones.get(id)!.phases.attack * prof(d, id, slot)
const SKILL = Object.entries(WM28.skill).map(([a, w]) => [ATTR_INDEX[a as keyof typeof ATTR_INDEX], w] as const)
/** WM-28: slotW × ((2 × finishing + offTheBall + heading) / 4 / 255)^power. */
export function scorerWeight(d: Derived, id: CloneId, slot: Slot): number {
  const cur = d.clones.get(id)!.current
  let q = 0
  for (const [k, w] of SKILL) q += w * cur[k]
  q = q / WM28.divisor / WM28.scale
  return WM28.slotWeights[slot] * pow(q, WM28.power)
}
const W442 = PHASES.map((_, i) => WM18.formations['4-4-2'].reduce((t, slot) => t + WM22.slots[slot][i], 0))
/** WM-22 on the clones on the pitch, before the match factor: the team term of WM-152; a phase with no weight is 1. */
export function pitchPhases(d: Derived, xi: readonly { id: CloneId; slot: Slot }[]): PhaseRatings {
  const out = { attack: 1, midfield: 1, defence: 1, goalkeeping: 1 }
  PHASES.forEach((phase, i) => {
    let s = 0, t = 0
    for (const { id, slot } of xi) {
      const w = WM22.slots[slot][i]
      if (w) { s += w * d.clones.get(id)!.phases[phase] * prof(d, id, slot); t += w }
    }
    if (t) out[phase] = (s / t) * pow(t / W442[i], WM22.lineExp)
  })
  return out
}
const offence = (p: PhaseRatings) => WM23.offence.attack * p.attack + WM23.offence.midfield * p.midfield
const resistance = (p: PhaseRatings) => WM23.resistance.defence * p.defence + WM23.resistance.goalkeeping * p.goalkeeping + WM23.resistance.midfield * p.midfield

/** WM-152, WM-155, WM-156, WM-170…WM-172, WM-177, WM-184, WM-194: the means of the lineups that play on the date. */
export interface ChainMeans {
  ball: [number, number, number]; mark: [number, number, number]; finish: number; keeper: number; offence: number; resistance: number
  composure: number; longShots: number; crossing: number; heading: number; bravery: number   // over the outfield clones
  decisions: number                                                          // over the outfield clones (WM-247)
  lnDetermination: number                                                    // the mean of ln(determination) over the outfield clones (WM-156)
  penaltySaving: number; distribution: number                                // over the clones in the GK slot (WM-171, WM-187)
  flair: number                                                              // over the AM zones of each lineup, the clones covering each (WM-155)
  reachAttack: [number, number, number]; reachDefence: [number, number, number]   // reactions + anticipation of the clones covering each FW zone and each DF zone, by lane (WM-197)
  keeperReactions: number                                                    // over the clones in the GK slot (WM-197)
  captain: number                                                            // the leadership of each lineup's captain at kick-off (WM-194)
  composites: Record<CompositeKey, { mean: [number, number, number]; sd: [number, number, number] }>   // WM-204: by the class of the slot, over the outfield clones
  shortPassing: number; longPassing: number; anticipation: number; dribbling: number; tackling: number   // WM-212: over the outfield clones
  pass: number; takeOn: number; oneOnOne: number                             // WM-302, WM-304: over the outfield clones
  keeperRound: number; keeperOneOnOne: number                                // WM-304: over the clones in the GK slot
}
/** WM-204: the composites. */
export type CompositeKey = keyof typeof WM204
const COMPOSITES = Object.keys(WM204) as CompositeKey[]
/** WM-204: a clone's composite, the mean of its current attributes in the composite. */
export function composite(d: Derived, id: CloneId, k: CompositeKey): number {
  const cur = d.clones.get(id)!.current, attrs = WM204[k]
  let t = 0
  for (const a of attrs) t += cur[ATTR_INDEX[a]]
  return t / attrs.length
}
const SET_ATTRS = ['composure', 'longShots', 'crossing', 'heading', 'bravery', 'decisions'] as const
/** WM-212: the attributes of the match's passes and take-ons, their means over the outfield clones. */
const STAT_ATTRS = ['shortPassing', 'longPassing', 'anticipation', 'dribbling', 'tackling'] as const

const slotsOf = (l: Lineup): readonly Slot[] => WM18.formations[l.formation]
const xiOf = (l: Lineup) => slotsOf(l).map((slot, i) => ({ id: l.starters[i], slot }))

const current = (d: Derived, id: CloneId, attr: keyof typeof ATTR_INDEX) => d.clones.get(id)!.current[ATTR_INDEX[attr]]
/** WM-300, WM-301: the level side s plays at this action: its sliders' mentality, or its manager's rule when `mentAi`. */
export function mentalityLevel(m: MatchState, s: 0 | 1): number {
  const S = m.sides[s], O = m.sides[1 - s]
  return S.mentAi ? aiMentality(S.tac.mentality, O.goals - S.goals, m.minute) : S.tac.mentality
}
/** WM-302: the chance a C1 loss in `line` starts a break, for the loser's step `dLoser`, pace ratio `v` and pass ratio `sRatio`. */
export function breakP(line: number, dLoser: number, v: number, sRatio: number): number {
  if (line <= 2) return 0
  const p = line === 3 ? WM302.p.MF : line === 4 ? WM302.p.AM : WM302.p.FW
  return Math.min(1, p * exp(WM300.conceded * dLoser) * pow(v, WM302.pace) * pow(sRatio, WM302.pass))
}
/** WM-303: the chance a break reaches a chance, from its start's pace ratio `v`. */
export function breakChanceP(v: number): number {
  return sigmoid(logit(WM303.chance) + ln(v))
}
/** WM-303: the goal probability of a break's shot, from the shooter's `fin`, his `live` factor and the keeper's term. */
export function breakShotP(fin: number, live: number, keeper: number): number {
  return sigmoid(WM303.c + fin + live - keeper)
}
/** WM-304: the chance an ordinary open FW chance is a one-on-one, from the defending side's step `dDefender`. */
export function oneOnOneP(dDefender: number): number {
  return WM304.share * exp(WM300.conceded * dDefender)
}
/** WM-304: the chance the forward goes round the keeper, from his take-on ratio `xRatio` and the keeper's round ratio `gRatio`. */
export function roundP(xRatio: number, gRatio: number): number {
  return Math.min(WM304.roundMax, WM304.round * sqrt(xRatio) * pow(gRatio, -0.5))
}
/** WM-304: the goal probability of a one-on-one shot, from the forward's finishing ratio `fRatio`, his `live` factor, the keeper's one-on-one ratio `kRatio` and `liveGk`. */
export function oneOnOneGoalP(fRatio: number, live: number, kRatio: number, liveGk: number): number {
  return sigmoid(WM304.c + ln(fRatio) + live - ln(kRatio) - liveGk)
}
/** WM-305: the empty-goal probability of a forward gone round the keeper, from his take-on ratio `xRatio` and the keeper's round ratio `gRatio`. */
export function emptyGoalP(xRatio: number, gRatio: number): number {
  return sigmoid(logit(WM305.goal) + WM305.size * ln(xRatio) - WM305.size * ln(gRatio))
}
/** WM-302: the places of the side's two most advanced outfield clones on the pitch, ties to the lower place. */
export function frontTwo(S: SideState): number[] {
  const xs: [number, number][] = []
  S.xi.forEach((a, i) => { if (a && S.slots[i] !== 'GK') xs.push([i, slotLine(S.slots[i])]) })
  xs.sort((x, y) => y[1] - x[1] || x[0] - y[0])
  return xs.slice(0, 2).map((x) => x[0])
}
/** WM-302: the pace ratio v of a break after `loser` loses the ball in `line`: the winner's front two pace over the loser's outfield clones under that line (all of them when none is). */
export function breakV(m: MatchState, loser: 0 | 1, line: number): number {
  const d = m.ctx.derived, W = m.sides[1 - loser], L = m.sides[loser]
  const pace = (S: SideState, i: number) => d.clones.get(S.xi[i]!.id)!.current[ATTR_INDEX.pace]
  const mean = (S: SideState, xs: readonly number[]) => (xs.length ? xs.reduce((t, i) => t + pace(S, i), 0) / xs.length : 0)
  const w = mean(W, frontTwo(W))
  let ls = L.xi.flatMap((a, i) => (a && L.slots[i] !== 'GK' && slotLine(L.slots[i]) < line ? [i] : []))
  if (!ls.length) ls = L.xi.flatMap((a, i) => (a && L.slots[i] !== 'GK' ? [i] : []))
  const l = mean(L, ls)
  return l > 0 ? w / l : 0
}
/** WM-194: the index in `ids` of the highest current leadership, ties to the lower clone id; null entries skipped, −1 with none. */
export function bestLeader(d: Derived, ids: readonly (CloneId | null)[]): number {
  let best = -1
  ids.forEach((id, i) => {
    if (id === null) return
    const v = current(d, id, 'leadership'), b = best < 0 ? -1 : current(d, ids[best]!, 'leadership')
    if (v > b || (v === b && id < ids[best]!)) best = i
  })
  return best
}
/** WM-194: the index of a lineup's captain at kick-off: the first of its listed captains among its starters, else its best leader. */
export const lineupCaptain = (d: Derived, l: Lineup): number => {
  const named = (l.captains ?? []).map((id) => l.starters.indexOf(id)).find((i) => i >= 0) ?? -1
  return named >= 0 ? named : bestLeader(d, l.starters)
}
/**
 * WM-194: the captain after `gone` left the pitch: the next captain of the side's list after him on the pitch, else the clone
 * on the pitch with the highest leadership.
 */
function nextCaptain(m: MatchState, S: SideState, gone: CloneId): number {
  for (const id of S.caps.slice(S.caps.indexOf(gone) + 1)) { const i = S.xi.findIndex((a) => a?.id === id); if (i >= 0) return i }
  return bestLeader(m.ctx.derived, S.xi.map((a) => a?.id ?? null))
}

/** WM-197: the mean reactions + anticipation of the clones `ids[i]` for each i in `cover`, the clones covering a zone. */
function reachOf(d: Derived, ids: readonly (CloneId | null)[], cover: readonly number[]): number {
  let t = 0
  for (const i of cover) t += current(d, ids[i]!, 'reactions') + current(d, ids[i]!, 'anticipation')
  return t / cover.length
}

/** The chain's means over `lineups`, the lineups that play (WM-152, the script's chainRef). */
export function chainMeans(d: Derived, lineups: readonly Lineup[]): ChainMeans {
  const on = [0, 0, 0], off = [0, 0, 0], n = [0, 0, 0], att = { composure: 0, longShots: 0, crossing: 0, heading: 0, bravery: 0, decisions: 0 }
  const st = { shortPassing: 0, longPassing: 0, anticipation: 0, dribbling: 0, tackling: 0 }
  const ctr = { pass: 0, takeOn: 0, oneOnOne: 0, keeperRound: 0, keeperOneOnOne: 0 }
  let fin = 0, nf = 0, gk = 0, saving = 0, dist = 0, outfield = 0, o = 0, r = 0, lnDet = 0, flair = 0, flairZones = 0, captain = 0
  const reachA = [0, 0, 0], reachD = [0, 0, 0]
  const cs = Object.fromEntries(COMPOSITES.map((c) => [c, { s: [0, 0, 0], q: [0, 0, 0] }])) as Record<CompositeKey, { s: number[]; q: number[] }>
  let keeperR = 0
  for (const l of lineups) {
    for (const { id, slot } of xiOf(l)) {
      const cur = d.clones.get(id)!.current
      if (slot === 'GK') {
        gk += markValue(d, id, slot); saving += cur[ATTR_INDEX.penaltySaving]; dist += cur[ATTR_INDEX.distribution]; keeperR += cur[ATTR_INDEX.reactions]
        ctr.keeperRound += (cur[ATTR_INDEX.oneOnOnes] + cur[ATTR_INDEX.sweeping]) / 2
        ctr.keeperOneOnOne += (cur[ATTR_INDEX.oneOnOnes] + cur[ATTR_INDEX.reactions] + cur[ATTR_INDEX.gkPositioning]) / 3
        continue
      }
      const k = LINE_CLASS[slotLine(slot)]
      on[k] += ballValue(d, id, slot); off[k] += markValue(d, id, slot); n[k]++
      for (const c of COMPOSITES) { const x = composite(d, id, c); cs[c].s[k] += x; cs[c].q[k] += x * x }
      const sw = scorerWeight(d, id, slot)
      fin += sw * finishValue(d, id, slot); nf += sw
      for (const a of SET_ATTRS) att[a] += cur[ATTR_INDEX[a]]
      for (const a of STAT_ATTRS) st[a] += cur[ATTR_INDEX[a]]
      ctr.pass += composite(d, id, 'pass')
      ctr.takeOn += (cur[ATTR_INDEX.dribbling] + cur[ATTR_INDEX.ballControl] + cur[ATTR_INDEX.pace]) / 3
      ctr.oneOnOne += (cur[ATTR_INDEX.finishing] + cur[ATTR_INDEX.composure]) / 2
      lnDet += ln(cur[ATTR_INDEX.determination])
      outfield++
    }
    const p = pitchPhases(d, xiOf(l))
    o += offence(p); r += resistance(p)
    const { cover } = fullCover(l.formation)
    for (let zz = FRONT; zz < FRONT + 3; zz++) {
      let f = 0
      for (const i of cover[zz]) f += current(d, l.starters[i], 'flair')
      flair += f / cover[zz].length; flairZones++
    }
    for (let lane = 0; lane < 3; lane++) { reachA[lane] += reachOf(d, l.starters, cover[12 + lane]); reachD[lane] += reachOf(d, l.starters, cover[lane]) }
    captain += current(d, l.starters[lineupCaptain(d, l)], 'leadership')
  }
  return {
    ball: on.map((x, i) => x / n[i]) as ChainMeans['ball'], mark: off.map((x, i) => x / n[i]) as ChainMeans['mark'],
    finish: fin / nf, keeper: gk / lineups.length, offence: o / lineups.length, resistance: r / lineups.length,
    composure: att.composure / outfield, longShots: att.longShots / outfield, crossing: att.crossing / outfield, heading: att.heading / outfield,
    bravery: att.bravery / outfield, decisions: att.decisions / outfield, lnDetermination: lnDet / outfield,
    penaltySaving: saving / lineups.length, distribution: dist / lineups.length,
    flair: flair / flairZones, captain: captain / lineups.length,
    reachAttack: reachA.map((x) => x / lineups.length) as ChainMeans['reachAttack'], reachDefence: reachD.map((x) => x / lineups.length) as ChainMeans['reachDefence'],
    keeperReactions: keeperR / lineups.length,
    composites: Object.fromEntries(COMPOSITES.map((c) => {
      const mean = cs[c].s.map((x, k) => x / n[k]), sd = cs[c].q.map((x, k) => sqrt(Math.max(0, x / n[k] - mean[k] * mean[k])))
      return [c, { mean, sd }]
    })) as ChainMeans['composites'],
    shortPassing: st.shortPassing / outfield, longPassing: st.longPassing / outfield, anticipation: st.anticipation / outfield,
    dribbling: st.dribbling / outfield, tackling: st.tackling / outfield,
    pass: ctr.pass / outfield, takeOn: ctr.takeOn / outfield, oneOnOne: ctr.oneOnOne / outfield,
    keeperRound: ctr.keeperRound / lineups.length, keeperOneOnOne: ctr.keeperOneOnOne / lineups.length,
  }
}

// ── the match ─────────────────────────────────────────────────────────────────────────────────────
export type { Takers } from './types.ts'
export interface MatchSide {
  lineup: Lineup
  bench: CloneId[]       // WM-180, named before the match (pickBench)
  tactics: Tactics       // WM-56: the goal and injury multipliers, the pressing load (WM-78) and the chain's terms (WM-206…WM-208)
  fit?: FitSet           // WM-54: the lineup's fit per slider, which the b and c terms of WM-55 read; 0 when absent
  ai: boolean            // the AI chose the side's lineup and sliders (WM-57); its changes draw from the minute's stream (WM-161)
  /** WM-301: the side plays its manager's rule of mentality; `ai` when absent. */
  aiMentality?: boolean
  /** WM-162's changes in full: an AI club, and the user's club in a match he does not follow; a side without them gets WM-162
   * for injuries only. `ai` when absent. */
  autoSubs?: boolean
  takers?: Takers
  coach?: number         // WM-229: the coach term every clone of the side reads in its live factor; 0 when absent
  cardMult?: number      // WM-234: the manager's discipline on WM-169's card probabilities; 1 when absent
  readMult?: number      // WM-234: the manager's reading on WM-232's lean gain; 1 when absent
  subFrom?: number       // WM-234: the minute of WM-162's first AI substitution; WM162.from when absent
  familiarityGain?: number   // WM-254: the rise of the club's familiarity with its kick-off formation after the match; WM254.unknown when absent
}
/**
 * §6.3: the number a match's streams are keyed by, its competition × 380 + its fixture index, so that the matches of two
 * divisions with one fixture index draw apart and division 0, the fixture's only one, keeps the fixture index as its key.
 */
export const matchKey = (competition: Competition, fixture: number): number => competition * WM34.matches + fixture
/** Counts kept for the harness (WM-163, WM-167, WM-182, WM-183, WM-186); a match calls it once, when it is finished. */
export type MatchObserver = (m: MatchState) => void
export interface MatchContext {
  seed: string; season: Season; fixture: Fixture; competition: Competition
  neutral: boolean; big: boolean   // WM-157 neutral venue; WM-158 semi-finals and finals of the cups
  home: MatchSide; away: MatchSide
  means: ChainMeans; derived: Derived; world: World
  observer?: MatchObserver
  /** The WM-25 inputs the harness measures beside the chain (WM-163): set only with an observer, never drawn from. */
  reference?: { home: PhaseRatings; away: PhaseRatings; offence: number; resistance: number }
}

export interface SideState {
  /** the formation the user set at a stop of his followed match; absent, the lineup's. */
  formation?: FormationId
  clubId: ClubId; slots: Slot[]; xi: (MatchClone | null)[]; apps: MatchClone[]; ai: boolean; mentAi: boolean; subs: number; bench: CloneId[]; takers?: Takers
  autoSubs: boolean           // WM-162 in full: MatchSide.autoSubs; End sets it on the user's followed side (WM-160)
  on: Float64Array; off: Float64Array; fin: Float64Array; sw: Float64Array; lf: Float64Array; E: Float64Array; beat: Float64Array
  gain: number                // WM-232: the side's lean gain, set with the lean (WM-154)
  fr: Float64Array   // WM-203: ln of each clone's freshness at this minute
  cover: number[][]; steps: Uint8Array
  goals: number; shots: number; onTarget: number; woodwork: number; held: number   // woodwork: misses off the post or the bar (WM-186)
  kP: number; gm: number; im: number   // WM-56: the pressing load (WM-78), the multiplier on the chance rate and on the injury probabilities
  men: number                 // WM-169: the clones on the pitch
  to: number; tr: number   // WM-152's team term: ln(O / Ō) and ln(Rs / R̄s) of the clones on the pitch
  cap: number; lead: number   // WM-194: the captain's index on the pitch, −1 with nobody; the lead every clone of the side reads
  caps: CloneId[]             // WM-194: the user's listed captains in order; empty for an AI club
  coach: number               // WM-229: the side's coach term, for the whole match
  cardMult: number; readMult: number; subFrom: number   // WM-234: the manager's discipline, reading and first substitution minute
  det: number                 // WM-156: D, the mean ln(determination) of the outfield clones on the pitch less the lineups' mean
  z: Record<CompositeKey, Float64Array>   // WM-204: each clone's composites as z within the class of its slot; 0 in goal
  zc: Record<CompositeKey, number[]>      // WM-204: by class, the z of the mean of the side's outfield starters at kick-off
  // WM-212: each clone's ln(attribute / the outfield mean) for short and long passing, anticipation, dribbling and tackling,
  // and his weight in the draw of a take-on's dribbler (his dribbling; 0 in goal)
  sp: Float64Array; lp: Float64Array; an: Float64Array; dr: Float64Array; tk: Float64Array; dw: Float64Array
  // Statistics, beside goals, shots, onTarget, woodwork and held: shots blocked by a wall, the other side's shots on target not
  // scored, corners won, fouls committed, yellow cards (a second one included) and sendings-off, offsides; passes and take-ons (WM-212)
  blocked: number; saves: number; corners: number; fouls: number; yellows: number; reds: number; offsides: number
  passes: number; passesOk: number; longPasses: number; longPassesOk: number; takeOns: number; takeOnsWon: number
  counters: number   // WM-302: the breaks the side has started, a statistic
  tac: Tactics      // the side's sliders in play: the context's, or those the user set at a stop (WM-160)
  waits: boolean    // the user's followed side, whose injured clones leave it short until the stop (WM-160, WM-161)
  called: MatchCall[]   // WM-161, WM-162: the changes called while the ball was in play, in order, until the next stoppage makes them
}
export interface MatchGoal { side: 0 | 1; cloneId: CloneId | null; ownBy?: CloneId; minute: number; plus: number; penalty?: true }   // penalty, scored from the spot; ownBy, an own goal's author, the clone of the other side who turned it in
export interface MatchCard { side: 0 | 1; cloneId: CloneId; kind: 'yellow' | 'second-yellow' | 'red'; minute: number; plus: number }
export interface MatchSub { side: 0 | 1; outId: CloneId; inId: CloneId; minute: number; plus: number }
/** a change called and not yet made; `slot` null: the slot of the place he leaves when it is made. */
export interface MatchCall { outId: CloneId; inId: CloneId; slot: Slot | null }
export interface MatchInjury { side: 0 | 1; cloneId: CloneId; minute: number; plus: number }
/** what an action of a followed match ends in. */
export type ActionEnd = 'keep' | 'lost' | 'distribute' | 'goal' | 'own-goal' | 'save' | 'wide' | 'blocked' | 'foul' | 'offside'
  | 'throw-in' | 'corner' | 'goal-kick' | 'recycled' | 'cleared'
/** an action's outcome, or an event between and during the actions of a followed match. */
export type MatchEventKind = ActionEnd | 'second-half' | 'extra-time' | 'extra-second' | 'added-time' | 'yellow' | 'second-yellow' | 'red'
  | 'error' | 'injury' | 'sub' | 'injury-sub' | 'short' | 'stop' | 'called' | 'withdrawn' | 'lapsed'   // a change called, one withdrawn, one never made
  | 'put-out'   // the ball put out at an injury while play runs
  | 'in-goal'   // WM-256: an outfield clone goes in goal for the keeper who left
  | 'places'   // WM-256: a goalkeeper who comes on takes the keeper's slot from the other clone's place; no line tells it, the page draws it
  | 'counter'   // WM-302: a break started
/** WM-305: the eleven outcomes of a forward who has gone round the goalkeeper. */
export type RoundedEnd = 'goal' | 'shot' | 'box-foul' | 'foul' | 'keeper' | 'goal-kick' | 'corner' | 'throw-in' | 'recovered' | 'attacker-foul' | 'keep'
export type ShotKind = 'open' | 'long' | 'header' | 'cross' | 'corner' | 'penalty' | 'free-kick'
/** WM-160: why a followed match stops. */
export type StopCause = 'injury' | 'sending-off' | 'half-time' | 'before-extra-time' | 'user' | 'before-kick-off'
/**
 * One action or event of a followed match, with ids, zones and match facts only, never an ability value. An action's
 * `place` is its place among the minute's actions from 0 (a shot off the woodwork splits its action, so a minute can hold more than 3);
 * an event's is the action it happens in or follows, −1 before the minute's first. Zones are in the frame of the event's side.
 */
export interface MatchEvent {
  minute: number; plus: number; act: boolean; place: number; kind: MatchEventKind
  side: 'home' | 'away'; zone: number
  cloneId: CloneId | null; otherId: CloneId | null   // the clone in control and the clone it contests; an event's clones
  toSide?: 'home' | 'away'; toZone?: number          // an action: the side with the ball and its zone at the end
  shooterId?: CloneId | null; makerId?: CloneId | null   // a shot's shooter and maker; the keeper on a save
  ownBy?: CloneId | null                                 // an own goal's author, a clone of the side that conceded it
  score?: [number, number]                           // an action: the score after it
  setPiece?: 'free-kick' | 'penalty' | 'corner' | 'goal-kick' | 'throw-in'; takerId?: CloneId | null
  freeKick?: 'shot' | 'cross' | 'pass'; delivery?: 'shot' | 'header' | 'cleared' | 'recycled'
  keeperId?: CloneId | null                          // a penalty's keeper
  // what follows a shot wide (WM-175); off the woodwork also WM-197's ball back in play and its other restarts; off the wall WM-170's
  restart?: 'goal-kick' | 'corner' | 'keeper' | 'rebound' | 'attack' | 'defend' | 'gather' | 'throw-in' | 'offside' | 'foul' | 'whistle'
  shot?: ShotKind; cause?: string                    // WM-209: why the ball was lost in play or went out off the side
  woodwork?: boolean; rebound?: boolean; afterWoodwork?: boolean   // WM-186; WM-197: a rebound struck at once, the restart after the woodwork
  ratings?: [CloneId, number][]                      // WM-68: the shown ratings that changed in the action
  stats?: [number[], number[]]                       // each side's STATS after the action
  penalty?: boolean                                  // a foul that gives a penalty
  injury?: 'contact' | 'foul' | 'non-contact'        // WM-178
  minutes?: number                                   // added-time: the half's added minutes
  freeKickZone?: number                              // an offside: the free kick's zone, in the other side's frame
  stop?: StopCause
  slide?: boolean                                    // a ball lost in a duel, or at a restart with no cause, is won by a slide
  mistake?: 'back' | 'box'                           // WM-247: the move was played as a mistake, back from the FW line or across the own box
  counter?: true                                     // WM-303: the action is a break
  oneOnOne?: 'shot' | 'round'                        // WM-304: the chance is a one-on-one, its shot or its round
  rounded?: RoundedEnd                               // WM-305: the outcome of going round the goalkeeper
  mentality?: [number, number]                       // WM-300: every action: the home and away levels in play at its start
}
const SIDE = ['home', 'away'] as const
export interface MatchState {
  ctx: MatchContext
  minute: number; plus: number; pending: number   // the minute, its added minute (0 in normal time), the added minutes due in this half
  elapsed: number                                 // minutes played, added minutes included (WM-69, DEC-56)
  ball: 0 | 1; zone: number; sides: [SideState, SideState]; edge: number; tempo: number
  rng: Rng                                        // the stream of the minute being played
  crng: Rng | null                                // WM-209: the minute's stream of the causes of a lost ball, opened at its first draw
  wrng: Rng | null                                // WM-210: the minute's stream of who is caught offside, throws in or takes a set piece by class, opened at its first draw
  srng: Rng | null                                // WM-212: the minute's stream of the passes and take-ons, opened at its first draw
  krng: Rng | null                                // WM-302: the minute's stream of the counter-attacks, opened at its first draw
  brk: { side: 0 | 1; zone: number; acts: number; v: number; winner: number } | null   // WM-302: a break started, to play as the side's next action
  ooPen?: { brk: boolean } | null                 // WM-305: the next penalty is the goalkeeper's box foul on a forward gone round him
  brkOo?: boolean                                 // WM-303: the one-on-one being played is from a break
  ci: number; cj: number                          // the clones of the action's contest, −1 with none (WM-212)
  log: number[]                                   // after each action its minute, its added minute and both sides' STATS, STAT_ROW numbers an action
  lastLoss: MatchClone | null; lossAge: number    // WM-68's error: the clone that lost the ball in the DF or DM line, actions since
  added: [number, number]; stops: [number[], number[]]   // WM-181: each half's added time; per half substitutions, cards, injuries, goals
  out: { side: 0 | 1; app: MatchClone; kind: 'injury' | 'red' }[]   // clones that leave at the end of the action
  pend: number                                    // the next action's set piece: 1 a free kick in the AM or FW line, 2 a penalty, 3 a corner, 4 a goal kick
  goals: MatchGoal[]; cards: MatchCard[]; subs: MatchSub[]; injured: MatchInjury[]
  counts: Record<string, number>                  // the match's events, for the harness
  acts: number                                    // the actions played (harness counts)
  koAct: number; koSide: 0 | 1                    // WM-157: the first action of the last kick-off and the side that took it; −1 after its first shot 
  thrown: number                                  // the side whose throw-in the next action plays, −1 with none (WM-176)
  passer: MatchClone | null; passCls: PlayClass   // the clone who moved the ball on the last action and his class then (harness counts)
  poss: number; possGk: number; gkRun: number     // the side of the possession, its keeper's spells, his actions in a row (harness counts)
  shootout: boolean                               // a tie settled on penalties (drawn), before settleMatch
  // the followed match only. Its actions and events (null on the result-only path, which records none and draws the same),
  // the action being recorded, the restart the next action plays, the shown ratings at the action's start, the next action's place.
  trace: MatchEvent[] | null; xa: MatchEvent | null; xr: { sp: 'free-kick' | 'throw-in'; t: MatchClone | null } | null
  xh: Map<MatchClone, number> | null; place: number
  user: -1 | 0 | 1                                // the side the user follows, −1 with none
  held: { cause: 'injury' | 'sending-off'; app: MatchClone }[]   // the user's clones hurt or sent off since the last stop (WM-160)
  // WM-160: how much of the current minute is played: 0 none or all of it, 1 its start (non-contact injuries, AI changes), 1 + k its start and k actions.
  part: number
  // WM-161: play stopped in the action just played: a goal, a foul, an offside, a throw-in, a corner, a shot wide or a goal kick,
  // or a clone hurt or sent off in it left; the called changes are made there, and the flag is cleared
  dead: boolean
  // play stopped and not yet restarted: set at a stoppage, cleared when the next action starts (a free kick in a deep line
  // leaves no set piece pending, so the ball counts as out until that action)
  restart: boolean
}

const cnt = (m: MatchState, k: string) => { m.counts[k] = (m.counts[k] ?? 0) + 1 }
const OUTFIELD = ['CB', 'FB', 'MF', 'FW'] as const
export type OutClass = (typeof OUTFIELD)[number]
/** WM-210: the minute's stream of who among the clones, so that drawing one moves no other draw of the match. */
const who = (m: MatchState): Rng => (m.wrng ??= stream(m.ctx.seed, 'who', m.ctx.season, matchKey(m.ctx.competition, m.ctx.fixture.index), m.minute, m.plus))
/** WM-302: the minute's stream of the counter-attacks, opened at its first draw. */
export const counterStream = (m: MatchState): Rng =>
  (m.krng ??= stream(m.ctx.seed, 'counter', m.ctx.season, matchKey(m.ctx.competition, m.ctx.fixture.index), m.minute, m.plus))
/**
 * WM-210: the indices of side S's outfield clones (index `skip` left out) of a class drawn at `shares`: over the classes with a clone on
 * the pitch with `present`, otherwise over the four, an empty list when the class drawn has none on the pitch.
 */
export function classDraw(m: MatchState, S: SideState, shares: Readonly<Record<OutClass, number>>, skip = -1, present = true): number[] {
  const by = OUTFIELD.map((c) => S.xi.flatMap((a, i) => (a && i !== skip && a.slot !== 'GK' && classOf(a) === c ? [i] : [])))
  const w = OUTFIELD.map((c, k) => (present && !by[k].length ? 0 : shares[c]))
  let u = who(m).next() * w.reduce((t, x) => t + x, 0), k = -1
  for (let c = 0; c < 4; c++) if (w[c] > 0) { k = c; if (u < w[c]) break; u -= w[c] }
  return k < 0 ? [] : by[k]
}
/** WM-210: one of the listed indices drawn evenly; −1 with none. */
const evenly = (m: MatchState, xs: readonly number[]): number => (xs.length > 1 ? xs[(who(m).next() * xs.length) | 0] : xs.length ? xs[0] : -1)
/** WM-176: the clone of side s caught offside, by class at Wyscout's shares and evenly within it, never i, the clone in control who passed. */
export const caughtOffside = (m: MatchState, s: 0 | 1, i: number): number => evenly(m, classDraw(m, m.sides[s], WM176.caught, i))
/** WM-174: the class shares of the thrower in line l (1–5): the DF line in the own third, DM and AM between two thirds, MF the middle, FW the attacking. */
export const throwShares = (l: number): Record<OutClass, number> => {
  const [a, b] = [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2]][l - 1], T = WM174.taker
  return { CB: (T[a].CB + T[b].CB) / 2, FB: (T[a].FB + T[b].FB) / 2, MF: (T[a].MF + T[b].MF) / 2, FW: (T[a].FW + T[b].FW) / 2 }
}
/**
 * WM-174: side t's thrower at zone z: a class drawn at the shares of z's line, then the clone of that class nearest z, two lanes
 * counting as far as four lines, ties evenly; with no clone of the class drawn on the pitch, the outfield clone nearest z.
 */
export function thrower(m: MatchState, t: 0 | 1, z: number): number {
  const S = m.sides[t]
  let xs = classDraw(m, S, throwShares(ZLINE[z]), -1, false)
  if (!xs.length) xs = S.xi.flatMap((a, i) => (a && a.slot !== 'GK' ? [i] : []))
  const far = (i: number) => { const y = zoneOf(S.slots[i]); return 2 * Math.abs(ZLANE[y] - ZLANE[z]) + Math.abs(ZLINE[y] - ZLINE[z]) }
  const d = Math.min(...xs.map(far))
  return evenly(m, xs.filter((i) => far(i) === d))
}

/** WM-157: side `side` kicks off in the CMF zone; the harness reads its first actions. */
export function kickOff(m: MatchState, side: 0 | 1) {
  m.ball = side; m.zone = KICK_OFF_ZONE; m.koAct = m.acts + 1; m.koSide = side; m.passer = null; m.brk = null; m.ooPen = null   // WM-302, WM-305: a kick-off ends a break and a penalty not taken
  cnt(m, 'kickOffs')
}
// WM-181: 0 substitution, 1 card, 2 injury, 3 goal, in the half of the minute; extra time counts none.
const addStop = (m: MatchState, k: number) => { if (m.minute <= 90) m.stops[m.minute <= 45 ? 0 : 1][k]++ }
const pot = (c: Clone, attr: keyof typeof ATTR_INDEX) => c.potential[ATTR_INDEX[attr]]
// An intangible's z on the clones' scale: the pack's mean and sd × the mean fidelity.
const z = (x: number, s: { mean: number; sd: number }) => cloneZ(x, s.mean, s.sd)
/** WM-168: foulMult from aggression and sportsmanship (DEC-48). */
export const foulMult = (c: Clone): number =>
  clamp(1 + WM168.foul.per * (z(pot(c, 'aggression'), WM168.foul.aggression) - z(pot(c, 'sportsmanship'), WM168.foul.sportsmanship)), WM168.foul.min, WM168.foul.max)
/** WM-168: a booked clone's hold from stability and tacticalDiscipline (DEC-49). */
export const holdMult = (c: Clone): number =>
  WM168.hold.mean * clamp(1 - WM168.hold.per * (z(pot(c, 'stability'), WM168.hold.stability) + z(pot(c, 'tacticalDiscipline'), WM168.hold.tacticalDiscipline)), WM168.hold.min, WM168.hold.max)
/** WM-31 resistMult, from the resistance score of injuryResistance and robustness. */
export const resistMult = (c: Clone): number => clamp(1 - WM31.perZ * resistanceZ(c.potential), WM31.min, WM31.max)
/** WM-178 flexMult: flexibility moves the non-contact draw. */
export const flexMult = (c: Clone): number => clamp(1 - WM178.flex.perZ * z(pot(c, 'flexibility'), WM178.flex), WM178.flex.min, WM178.flex.max)
/** WM-195: the dip of a clone's day in its first matches at a club after a signing; 0 at or above the clones' mean adaptability. */
export const adaptDip = (c: Clone): number => (c.clubMatches === null || c.clubMatches >= WM195.matches ? 0
  : WM195.dip * (1 - c.clubMatches / WM195.matches) * clamp(-z(pot(c, 'adaptability'), WM195), 0, WM195.max))
/** WM-31 ageMult. */
export const ageMult = (world: World, c: Clone): number => 1 + WM31.perYear * Math.max(0, ageOf(c, world.season) - WM31.ageFrom)

/** WM-204: by composite and class, the z of the mean of a lineup's outfield starters, the centre of its clones' z for the match. */
export function sideCentre(d: Derived, means: ChainMeans, l: Lineup): Record<CompositeKey, number[]> {
  const s = Object.fromEntries(COMPOSITES.map((c) => [c, [0, 0, 0]])) as Record<CompositeKey, number[]>, n = [0, 0, 0]
  for (const { id, slot } of xiOf(l)) {
    if (slot === 'GK') continue
    const k = LINE_CLASS[slotLine(slot)]
    n[k]++
    for (const c of COMPOSITES) s[c][k] += composite(d, id, c)
  }
  for (const c of COMPOSITES) {
    const cm = means.composites[c]
    s[c] = s[c].map((x, k) => (n[k] && cm.sd[k] > 0 ? (x / n[k] - cm.mean[k]) / cm.sd[k] : 0))
  }
  return s
}

/** WM-158, WM-159, WM-161, WM-195: a clone takes slot i of side s at this point of the match, drawing its ε from the current stream. */
/** WM-158: the spread of a clone's day ε, from its consistency. */
export const daySpread = (c: Clone): number => WM158.sd * clamp(1 - WM158.perZ * z(pot(c, 'consistency'), WM158.consistency), WM158.min, WM158.max)

/**
 * §6.3: a copy of a match between two minutes, which plays on as the match would: each minute reseeds its streams, so the copy
 * and the match draw the same numbers until something differs between them. The context is shared and read only.
 */
export function forkMatch(m: MatchState): MatchState {
  const { ctx, rng, crng, wrng, srng, krng, ...rest } = m
  return { ...structuredClone(rest), ctx, rng, crng, wrng, srng, krng } as MatchState
}

export function enter(m: MatchState, s: 0 | 1, i: number, id: CloneId, slot: Slot, starter: boolean): MatchClone {
  const { world, derived: d } = m.ctx, S = m.sides[s], c = world.clones[id], entry = d.clones.get(id)!
  const eps = daySpread(c) * m.rng.normal()
  const load = entry.load * S.kP
  const app: MatchClone = {
    id, slot, side: s, i, from: m.minute, to: -1, onAt: m.elapsed, offAt: -1, rating: WM68.base, goals: 0, starter,
    cond0: c.condition, perMin: (WM79.load * load) / WM159.minutes, drop: Math.min(WM78.maxDrop, WM78.drop * load), eps,
    day: c.form + eps + (m.ctx.big ? WM158.big * z(pot(c, 'bigGameTemperament'), WM158.bigGame) : 0) - adaptDip(c),
    yc: 0, off: false, role: c.role,
    nc: (WM178.noContact * WM178.base / WM178.minutes) * ageMult(world, c) * flexMult(c) * S.im, cm: resistMult(c) * S.im,   // WM-178: resistMult moves the contact injuries only; WM-56's sliderMult both
    foulMult: foulMult(c), holdMult: holdMult(c),
  }
  slotTerms(m, S, i, id, slot)
  S.xi[i] = app; S.apps.push(app)
  return app
}

/**
 * The terms of place i that follow its slot (WM-204, WM-212): ball, mark, finishing and passing values, the scorer's and dribbler's
 * weights and the composites' z. `enter` sets them for a clone who takes the pitch; a change of slots at a stop sets them again,
 * with no draw.
 */
export function slotTerms(m: MatchState, S: SideState, i: number, id: CloneId, slot: Slot) {
  const { derived: d, means } = m.ctx, entry = d.clones.get(id)!
  const k = LINE_CLASS[slotLine(slot) || 1]
  S.on[i] = ln(ballValue(d, id, slot) / means.ball[k])
  S.off[i] = ln(markValue(d, id, slot) / (slot === 'GK' ? means.keeper : means.mark[k]))
  S.fin[i] = ln(finishValue(d, id, slot) / means.finish)
  S.sw[i] = scorerWeight(d, id, slot)
  const cur = entry.current   // WM-212
  S.sp[i] = ln(cur[ATTR_INDEX.shortPassing] / means.shortPassing); S.lp[i] = ln(cur[ATTR_INDEX.longPassing] / means.longPassing)
  S.an[i] = ln(cur[ATTR_INDEX.anticipation] / means.anticipation); S.dr[i] = ln(cur[ATTR_INDEX.dribbling] / means.dribbling)
  S.tk[i] = ln(cur[ATTR_INDEX.tackling] / means.tackling); S.dw[i] = slot === 'GK' ? 0 : cur[ATTR_INDEX.dribbling]
  for (const c of COMPOSITES) {
    const cm = means.composites[c]
    S.z[c][i] = slot === 'GK' || !(cm.sd[k] > 0) ? 0 : (composite(d, id, c) - cm.mean[k]) / cm.sd[k] - S.zc[c][k]
  }
}

/** WM-152's team term, ln(O / Ō) + ln(Rs / R̄s), of a lineup's starters against the chain's means: a side's strength at kick-off. */
export function lineupTerm(d: Derived, means: ChainMeans, l: Lineup): number {
  const p = pitchPhases(d, xiOf(l))
  return ln(offence(p) / means.offence) + ln(resistance(p) / means.resistance)
}

/** WM-152's team term and WM-156's D of the clones on the pitch. */
export function team(m: MatchState, S: SideState) {
  const d = m.ctx.derived, p = pitchPhases(d, S.xi.flatMap((a) => (a ? [{ id: a.id, slot: a.slot }] : [])))
  S.to = ln(offence(p) / m.ctx.means.offence); S.tr = ln(resistance(p) / m.ctx.means.resistance)
  let sum = 0, n = 0
  for (const a of S.xi) if (a && a.slot !== 'GK') { sum += ln(current(d, a.id, 'determination')); n++ }
  S.det = n ? sum / n - m.ctx.means.lnDetermination : 0
}

/** WM-194: clone i of the side is its captain (−1 with nobody on the pitch), and every clone of the side reads its lead. */
export function setCaptain(m: MatchState, S: SideState, i: number) {
  S.cap = i
  S.lead = i >= 0 ? WM194.perLn * ln(current(m.ctx.derived, S.xi[i]!.id, 'leadership') / m.ctx.means.captain) : 0
}

/**
 * WM-232: a side's lean gain from its zones' lean weights `E` and advantages `adv` (WM-154): over the five lines DF…FW, the mean of
 * Σ (w − 1/3) × adv over the line's three zones, `w` the zone's share of the line's weight. A shift of a line's `adv` leaves it.
 */
export function leanGain(E: ArrayLike<number>, adv: ArrayLike<number>): number {
  let g = 0
  for (let z0 = 0; z0 < GKZ; z0 += 3) {
    const e = E[z0] + E[z0 + 1] + E[z0 + 2]
    for (let k = 0; k < 3; k++) g += (E[z0 + k] / e - 1 / 3) * adv[z0 + k]
  }
  return g / (GKZ / 3)
}

/** WM-232 at kick-off: a lineup's slot values against the chain's means, with no live factor. */
export interface KickOffSide {
  on: number[]; off: number[]; fin: number; gk: number; to: number; tr: number
  cv: { cover: number[][]; steps: Uint8Array }
}
export function sideValues(d: Derived, means: ChainMeans, l: Lineup): KickOffSide {
  const slots = WM18.formations[l.formation] as readonly Slot[]
  const on: number[] = [], off: number[] = []
  let sw = 0, fin = 0
  slots.forEach((slot, i) => {
    const id = l.starters[i], k = LINE_CLASS[slotLine(slot) || 1]
    on[i] = slot === 'GK' ? 0 : ln(ballValue(d, id, slot) / means.ball[k])
    off[i] = ln(markValue(d, id, slot) / (slot === 'GK' ? means.keeper : means.mark[k]))
    const w = slot === 'GK' ? 0 : scorerWeight(d, id, slot)
    if (w) { const e = d.clones.get(id)!; fin += w * ln(e.phases.attack * e.proficiency[SLOT_INDEX[slot]] / means.finish); sw += w }
  })
  const ph = pitchPhases(d, slots.map((slot, i) => ({ id: l.starters[i], slot })))
  return { on, off, fin: fin / sw, gk: off[0], to: ln(offence(ph) / means.offence), tr: ln(resistance(ph) / means.resistance), cv: fullCover(l.formation) }
}

/**
 * WM-154, WM-232: the two sides' zone weights `E`, advantages `adv` and lean gains at kick-off, with no live factor, from
 * their lineups against the chain's means: `home` is side 0 and `away` side 1. `awayValues` is the away side's `sideValues`, for a
 * caller that sets many lineups against one opponent.
 */
export function kickOffSides(d: Derived, means: ChainMeans, home: Lineup, away: Lineup, awayValues = sideValues(d, means, away)): { sides: KickOffSide[]; E: Float64Array[]; adv: Float64Array[]; gain: number[] } {
  const sides = [sideValues(d, means, home), awayValues]
  const avg = (v: number[], ix: number[]) => { let t = 0; for (const i of ix) t += v[i]; return t / ix.length }
  const E = [new Float64Array(GKZ), new Float64Array(GKZ)], adv = [new Float64Array(GKZ), new Float64Array(GKZ)], gain = [0, 0]
  for (let s = 0; s < 2; s++) {
    const S = sides[s], O = sides[1 - s]
    for (let z = 0; z < GKZ; z++) {
      const fz = FACE[z]
      adv[s][z] = avg(S.on, S.cv.cover[z]) - WM151.cover * S.cv.steps[z] - avg(O.off, O.cv.cover[fz]) + WM151.cover * O.cv.steps[fz]
      E[s][z] = exp(WM154.lean * adv[s][z])
    }
    gain[s] = leanGain(E[s], adv[s])
  }
  return { sides, E, adv, gain }
}

/** WM-154: each zone's lane weight and `beat`, from the side's `ball` against the facing clones' `mark`, covers and live factors included; the side's lean gain (WM-232). */
export function lean(m: MatchState) {
  for (let s = 0; s < 2; s++) {
    const S = m.sides[s], O = m.sides[1 - s]
    let front = 0
    for (let zz = 0; zz < GKZ; zz++) {
      const fz = FACE[zz]
      let a = 0, b = 0
      for (const i of S.cover[zz]) a += S.on[i] + S.lf[i]
      for (const j of O.cover[fz]) b += O.off[j] + O.lf[j]
      const adv = a / S.cover[zz].length - WM151.cover * S.steps[zz] - b / O.cover[fz].length + WM151.cover * O.steps[fz]
      S.E[zz] = exp(WM154.lean * adv); S.beat[zz] = adv
      if (zz >= FRONT) front += adv
    }
    S.gain = leanGain(S.E, S.beat) * S.readMult   // WM-234: the manager's reading
    front /= GKZ - FRONT
    for (let zz = FRONT; zz < GKZ; zz++) S.beat[zz] -= front
  }
}

/** WM-159: every clone's live factor at this minute (WM-80, WM-78, WM-158, WM-194, WM-229), and its freshness (WM-203). */
export function tick(m: MatchState) {
  for (const S of m.sides) for (let i = 0; i < S.xi.length; i++) {
    const a = S.xi[i]
    if (a) { S.lf[i] = liveFactor(a, m.minute, S.lead + S.coach); S.fr[i] = lnFresh(a, m.minute) }
  }
}

export const liveCondition = (m: MatchState, a: MatchClone): number => Math.max(0, a.cond0 - a.perMin * (m.minute - a.from))
const benchValue = (m: MatchState, id: CloneId, slot: Slot) => slotValue(m.ctx.derived, id, slot) * conditionFactor(m.ctx.world.clones[id].condition)
/**
 * WM-162: the bench clones that may take `slot`: any for a slot outside the DF line; for a defender's slot the defenders, or
 * with no defender on the bench the midfielders, never a forward.
 */
export function benchFor(m: MatchState, S: SideState, slot: Slot): CloneId[] {
  if (slotLine(slot) !== 1) return S.bench
  const of = (r: Role) => S.bench.filter((id) => m.ctx.world.clones[id].role === r)
  const ds = of('D')
  return ds.length ? ds : of('M')
}
/** WM-162: when level or behind, the bench clone with the highest WM-28 weight for the slot among those at `minValue` or more, ties to the lower id. */
export function dangerBench(m: MatchState, S: SideState, slot: Slot, minValue: number): CloneId | null {
  const d = m.ctx.derived
  let best: CloneId | null = null, bw = -1
  for (const id of benchFor(m, S, slot)) {
    if (slotValue(d, id, slot) * 100 < minValue) continue
    const w = scorerWeight(d, id, slot)
    if (w > bw || (w === bw && id < best!)) { bw = w; best = id }
  }
  return best
}
/** WM-162: a forward who comes on for a clone in a DM or MF slot takes the forward's slot of that lane; otherwise the slot stays. */
export const subSlot = (role: string, slot: Slot): Slot =>
  role === 'F' && LINE_CLASS[slotLine(slot)] === 1 ? (`${slotSide(slot)}FW` as Slot) : slot
/** WM-162: the bench clone with the best slot value at its condition, ties to the lower id. */
export function bestBench(m: MatchState, S: SideState, slot: Slot): CloneId | null {
  let best: CloneId | null = null, bv = -1
  for (const id of benchFor(m, S, slot)) { const v = benchValue(m, id, slot); if (v > bv || (v === bv && id < best!)) { bv = v; best = id } }
  return best
}

/**
 * WM-161: a clone of the bench takes slot i, or with `id` null the side plays short and recomputes its covers; when the
 * clone leaving is the captain, the clone on the pitch with the highest leadership takes over (WM-194).
 */
export function substitute(m: MatchState, s: 0 | 1, i: number, id: CloneId | null, kind: 'sub' | 'injury' | 'red', slot = m.sides[s].slots[i],
  gone: MatchClone | null = null) {
  const S = m.sides[s], out = S.xi[i] ?? gone!, empty = S.xi[i] === null   // `gone` left slot i empty at its injury; the stop fills it
  if (empty) S.men++
  else { out.to = m.minute; out.offAt = m.elapsed }
  if (id !== null) {
    S.bench.splice(S.bench.indexOf(id), 1)
    S.subs++
    if (kind === 'sub') addStop(m, 0)   // an injured clone that is replaced counts once, as an injury (WM-181)
    m.subs.push({ side: s, outId: out.id, inId: id, minute: m.minute, plus: m.plus })
    const inn = enter(m, s, i, id, slot, false)
    if (slotLine(slot) === 1) cnt(m, `subDf-${inn.role}`)   // harness counts: who comes on in a defender's slot
    if (m.trace) ev(m, kind === 'sub' ? 'sub' : 'injury-sub', s, zoneOf(slot), inn, out)
    if (slot !== S.slots[i] || empty) {   // WM-162: the clone coming on plays another slot, and the side's covers follow
      S.slots[i] = slot
      const cv = coverOf(S.xi.map((a) => a !== null), S.slots)
      S.cover = cv.cover; S.steps = cv.steps
    }
    const h = gkPlace(S)   // WM-256: a goalkeeper who comes on while an outfield clone is in goal takes the goal
    if (inn.role === 'P' && h !== i && S.xi[h] && S.xi[h]!.role !== 'P') {
      swapPlaces(m, S, i, h)
      if (m.trace) ev(m, 'places', s, zoneOf('GK'), inn, S.xi[h])
    }
  } else {
    S.xi[i] = null; S.men--
    if (m.trace && kind === 'injury') ev(m, 'short', s, zoneOf(out.slot), out, null)
    const cv = coverOf(S.xi.map((a) => a !== null), S.slots)
    S.cover = cv.cover; S.steps = cv.steps
  }
  if (i === S.cap) setCaptain(m, S, S.caps.length ? nextCaptain(m, S, out.id) : bestLeader(m.ctx.derived, S.xi.map((a) => a?.id ?? null)))
  team(m, S); tick(m); lean(m)
}

/** WM-256: places i and j swap their slots, each clone on them taking his new slot's terms, and the side's covers follow. */
function swapPlaces(m: MatchState, S: SideState, i: number, j: number) {
  const t = S.slots[i]; S.slots[i] = S.slots[j]; S.slots[j] = t
  for (const p of [i, j]) { const a = S.xi[p]; if (a) { a.slot = S.slots[p]; slotTerms(m, S, p, a.id, a.slot) } }
  const cv = coverOf(S.xi.map((a) => a !== null), S.slots)
  S.cover = cv.cover; S.steps = cv.steps
}
/**
 * WM-256: the place of the outfield clone on the pitch with the highest mark value in the keeper's slot (his goalkeeping phase × his
 * proficiency there), ties to the lower-rated, then the lower place; -1 with none.
 */
export function bestInGoal(m: MatchState, S: SideState): number {
  let best = -1, bv = -1, br = Infinity
  S.xi.forEach((a, i) => {
    if (!a || S.slots[i] === 'GK') return
    const v = markValue(m.ctx.derived, a.id, 'GK')
    if (v > bv || (v === bv && a.rating < br)) { best = i; bv = v; br = a.rating }
  })
  return best
}
/** WM-256: the place of the clone a bench goalkeeper comes on for: the lowest-rated of the line with the most clones, ties to the more forward line, then the lower place. */
export function keeperOffFor(S: SideState): number {
  const n = [0, 0, 0, 0, 0, 0]
  S.xi.forEach((a, i) => { if (a && S.slots[i] !== 'GK') n[slotLine(S.slots[i])]++ })
  let line = 0
  for (let l = 1; l < n.length; l++) if (n[l] > 0 && n[l] >= n[line]) line = l
  let best = -1, br = Infinity
  S.xi.forEach((a, i) => { if (a && S.slots[i] !== 'GK' && slotLine(S.slots[i]) === line && a.rating < br) { best = i; br = a.rating } })
  return best
}
/**
 * WM-256: a side whose keeper's place is empty fills it at once. When its manager makes its changes (not the user's followed side) and a
 * substitution is left, its bench goalkeeper with the best WM-162 value comes on for the clone of keeperOffFor, in the keeper's slot, and the
 * empty place takes that clone's slot; otherwise the outfield clone of bestInGoal moves into goal and the empty place takes his slot.
 */
export function coverGoal(m: MatchState, s: 0 | 1) {
  const S = m.sides[s], g = gkPlace(S)
  if (g < 0 || S.xi[g] !== null) return
  if (!S.waits && S.subs < WM161.max) {
    let k: CloneId | null = null, kv = -1
    for (const id of S.bench) {
      if (m.ctx.world.clones[id].role !== 'P') continue
      const v = benchValue(m, id, 'GK')
      if (v > kv || (v === kv && id < k!)) { kv = v; k = id }
    }
    const j = k === null ? -1 : keeperOffFor(S)
    if (j >= 0) {
      cnt(m, 'keeperOn'); S.slots[g] = S.slots[j]; substitute(m, s, j, k!, 'sub', 'GK')
      if (m.trace) ev(m, 'places', s, zoneOf('GK'), S.xi[j], S.apps.filter((a) => a.i === g).at(-1) ?? null)
      return
    }
  }
  const j = bestInGoal(m, S)
  if (j < 0) return
  cnt(m, 'inGoal')
  swapPlaces(m, S, g, j)
  if (m.trace) ev(m, 'in-goal', s, zoneOf('GK'), S.xi[j], S.apps.filter((a) => a.i === g).at(-1) ?? null)
  team(m, S); tick(m); lean(m)
}

/** WM-162: the rating by which the AI picks whom to replace, a defender's counting `defender` higher. */
export const subRating = (a: MatchClone): number => a.rating + (a.role === 'D' ? WM162.defender : 0)
/**
 * WM-162: from minute 65 (WM-234: its manager's minute), every 5 minutes, a side with `autoSubs` (an AI club, and the user's club in a
 * match he does not follow) replaces its lowest-rated tiring or poor outfield starter, defenders
 * counting higher; level or behind it brings on the clone with the highest WM-28 weight for the slot, and a forward who
 * comes on for a midfielder plays in a forward's slot.
 */
export function aiSubs(m: MatchState) {
  for (let s = 0 as 0 | 1; s < 2; s++) {
    const S = m.sides[s]
    if (!S.autoSubs || S.called.length || S.subs >= WM161.max || m.minute < S.subFrom) continue   // WM-234: his first change from 60, 65 or 70; none while one waits
    let worst = -1, wr = Infinity
    for (let i = 0; i < S.xi.length; i++) {
      const a = S.xi[i]
      if (!a || a.slot === 'GK' || !a.starter) continue
      const r = subRating(a)
      if (halfRating(r) > WM162.rating && liveCondition(m, a) >= WM162.condition) continue
      if (r < wr) { wr = r; worst = i }
    }
    if (worst < 0) continue
    const out = S.xi[worst]!, d = m.ctx.derived, minValue = WM162.minValuePct * slotValue(d, out.id, out.slot)
    const id = S.goals <= m.sides[1 - s].goals ? dangerBench(m, S, out.slot, minValue) : bestBench(m, S, out.slot)
    if (id !== null && slotValue(d, id, out.slot) * 100 >= minValue) callChange(m, s, out, id, subSlot(m.ctx.world.clones[id].role, out.slot))
  }
}

/** WM-161, WM-162: a change called while the ball is in play: the board goes up, and the next stoppage of play makes it. */
export function callChange(m: MatchState, s: 0 | 1, out: MatchClone, inId: CloneId, slot: Slot | null) {
  m.sides[s].called.push({ outId: out.id, inId, slot })
  if (m.trace) ev(m, 'called', s, zoneOf(out.slot), null, out, { cloneId: inId })
}
/**
 * WM-161, WM-162: at a stoppage of play each side's called changes are made in the order called, from the action after it; a
 * change whose clone has left the pitch, whose substitute has come on for an injured clone, or past WM-161's 3 lapses. The user's draw
 * their substitute's ε from the stream of a change (§6.3), the AI's from the minute's.
 */
export function makeCalled(m: MatchState, only?: 0 | 1) {
  for (let s = 0 as 0 | 1; s < 2; s++) {
    const S = m.sides[s]
    if ((only !== undefined && s !== only) || !S.called.length) continue
    for (const c of S.called.splice(0)) {
      const i = S.xi.findIndex((a) => a !== null && a.id === c.outId)
      if (i < 0 || S.subs >= WM161.max || !S.bench.includes(c.inId)) { lapsed(m, s, c); continue }
      const go = () => substitute(m, s, i, c.inId, 'sub', c.slot ?? S.slots[i])
      if (S.ai) go(); else withStream(m, changeStream(m, c.inId), go)
    }
  }
}
/** a called change never made: its clone left the pitch, its substitute came on for an injured clone, or the match ended. */
function lapsed(m: MatchState, s: 0 | 1, c: MatchCall) {
  if (m.trace) ev(m, 'lapsed', s, 7, null, m.sides[s].apps.find((a) => a.id === c.outId) ?? null, { cloneId: c.inId })
}
/** WM-161: at full time every change still called lapses. */
export function lapseCalled(m: MatchState) {
  for (let s = 0 as 0 | 1; s < 2; s++) for (const c of m.sides[s].called.splice(0)) lapsed(m, s, c)
}
/** after an action, and after the injuries that open a minute: at a stoppage of play the called changes are made. */
function stoppage(m: MatchState) { if (m.dead) { m.dead = false; m.restart = true; makeCalled(m) } }
/** §6.3: the stream a change of the user's draws from (a substitute's ε), so that no draw of the match's minutes moves. */
export const changeStream = (m: MatchState, cloneId: CloneId): Rng =>
  stream(m.ctx.seed, 'match-change', m.ctx.season, matchKey(m.ctx.competition, m.ctx.fixture.index), m.minute, m.plus, cloneId)
export function withStream(m: MatchState, rng: Rng, fn: () => void) { const was = m.rng; m.rng = rng; try { fn() } finally { m.rng = was } }

/** WM-178: the clone leaves at the end of the action, once. */
export function hurtLater(m: MatchState, s: 0 | 1, app: MatchClone, kind: string) {
  if (app.off || m.out.some((o) => o.app === app)) return
  cnt(m, kind); m.out.push({ side: s, app, kind: 'injury' })
  if (m.trace) ev(m, 'injury', s, zoneOf(app.slot), app, null, { injury: INJURY[kind as keyof typeof INJURY] })
}

/** WM-161, WM-169, WM-178: injured and sent-off clones leave; an injured clone is replaced from the bench while substitutions remain. */
/** a clone hurt while play runs: the side in possession puts the ball out at once, and the other side
 * restarts with a throw-in where the ball was. The injured clone's change and every change called are made at that stoppage. */
/** Whether the ball is in play: no stoppage since the last action began, and no kick-off, set piece or throw-in waiting to be taken. */
const inPlay = (m: MatchState): boolean => !m.dead && !m.restart && !m.pend && m.thrown < 0 && m.koAct !== m.acts + 1
function putOut(m: MatchState, app: MatchClone) {
  const p = m.ball, zz = m.zone === GKZ ? 1 : m.zone   // the keeper with the ball kicks it out from his own third
  cnt(m, 'putOut')
  if (m.trace) ev(m, 'put-out', p, zz, app, null)
  throwIn(m, other(p), zz, false)
}

export function leaveNow(m: MatchState) {
  while (m.out.length) {
    const { side, app, kind } = m.out.shift()!, S = m.sides[side]
    if (S.xi[app.i] !== app) continue
    if (kind === 'injury' && inPlay(m)) putOut(m, app)
    m.dead = true   // play stops for a clone hurt or sent off
    if (kind === 'red') { substitute(m, side, app.i, null, 'red'); coverGoal(m, side); continue }
    m.injured.push({ side, cloneId: app.id, minute: m.minute, plus: m.plus }); addStop(m, 2)
    if (side === m.user) m.held.push({ cause: 'injury', app })   // WM-160: the followed match stops after the action
    const id = S.subs < WM161.max && !S.waits ? bestBench(m, S, app.slot) : null   // the user's followed side plays short to the stop
    if (id === null && !S.waits && S.subs < WM161.max && S.bench.length) cnt(m, 'subNoneDf')   // no defender or midfielder for a defender's slot
    substitute(m, side, app.i, id, 'injury')
    coverGoal(m, side)   // WM-256
  }
}

/** WM-178: the non-contact injuries of the minute, at each clone's condition of that minute (WM-80). */
export function noContact(m: MatchState) {
  for (let s = 0 as 0 | 1; s < 2; s++) for (const a of m.sides[s].xi) {
    if (a && m.rng.next() < a.nc * (1 + WM80.injury * (1 - liveCondition(m, a) / 100))) hurtLater(m, s, a, 'injNoContact')
  }
}

/** WM-155: the goalkeeper's term against a shot; a side with nobody in goal plays on with −1.5, an outfield clone's value in goal. */
export const keeperTerm = (O: SideState): number => { const g = gkPlace(O); return O.xi[g] ? O.off[g] + O.lf[g] : WM155.noKeeper }
const attrTerm = (m: MatchState, a: MatchClone, attr: (typeof SET_ATTRS)[number] | 'penaltySaving' | 'distribution' | 'flair') =>
  ln(m.ctx.derived.clones.get(a.id)!.current[ATTR_INDEX[attr]] / m.ctx.means[attr])
/** WM-172, WM-184: a header's own term, its heading and half its bravery against the means of the lineups that play. */
export const headerTerm = (m: MatchState, a: MatchClone): number => attrTerm(m, a, 'heading') + WM172.bravery * attrTerm(m, a, 'bravery')

/** WM-28, WM-203: the weight of clone i of side S in the shooter's choice, its freshness included, × lane in the lane of the chance. */
export const shooterWeight = (S: SideState, i: number, lane: number): number =>
  S.sw[i] * exp(WM203.choice * S.fr[i]) * (ZLANE[zoneOf(S.slots[i])] === lane ? WM28.lane : 1)
/** WM-28: a shooter by the rule's weights over the clones on the pitch, × lane in the lane of the chance; `skip` leaves one out. */
export function pickShooter(m: MatchState, S: SideState, zz: number, skip = -1): number {
  let t = 0
  const lane = ZLANE[zz], n = S.sw.length, g = gkPlace(S)
  for (let i = 0; i < n; i++) if (S.xi[i] && i !== skip && i !== g) t += shooterWeight(S, i, lane)
  let u = m.rng.next() * t
  for (let i = 0; i < n; i++) {
    if (!S.xi[i] || i === skip || i === g) continue
    u -= shooterWeight(S, i, lane)
    if (u <= 0) return i
  }
  return S.cover[zz][0]
}

/** WM-172, WM-177: a clone by the weight of its class (WM-210) × (attr / 255)², × 1.5 in the lane of the chance when `lane` ≥ 0. */
export function pickBy(m: MatchState, S: SideState, roleW: Partial<Record<PlayClass, number>>, attr: 'heading' | 'longShots', skip: number, lane: number, scale: number): number {
  const d = m.ctx.derived, k = ATTR_INDEX[attr]
  const w = S.xi.map((a, i) => {
    if (!a || i === skip || a.slot === 'GK') return 0
    const q = d.clones.get(a.id)!.current[k] / scale
    return (roleW[classOf(a)] ?? 0) * q * q * (lane >= 0 && ZLANE[zoneOf(a.slot)] === lane ? WM177.lane : 1)
  })
  let u = m.rng.next() * w.reduce((t, x) => t + x, 0)
  for (let i = 0; i < w.length; i++) { if (!w[i]) continue; u -= w[i]; if (u <= 0) return i }
  return w.findIndex((x) => x > 0)
}

/** WM-173: the set pieces a taker is drawn for; direct and crossed free kicks share the user's free-kick list. */
export type TakerKind = keyof typeof WM173.attr
const LIST_OF: Record<TakerKind, keyof Takers> = { penalty: 'penalty', corner: 'corner', freeKickShot: 'freeKick', freeKickCross: 'freeKick' }
/** WM-173: of the listed indices of side S, the clone highest on the kind's attribute, ties to the lower id; −1 with none. */
export function bestOn(m: MatchState, S: SideState, xs: readonly number[], kind: TakerKind): number {
  const d = m.ctx.derived, k = ATTR_INDEX[WM173.attr[kind]]
  let best = -1, bv = -1
  for (const i of xs) {
    const a = S.xi[i]!, v = d.clones.get(a.id)!.current[k]
    if (v > bv || (v === bv && a.id < S.xi[best]!.id)) { bv = v; best = i }
  }
  return best
}
/**
 * WM-173: the first clone of the side's list on the pitch; else a class drawn at Wyscout's shares over the outfield classes on the
 * pitch (WM-210), and in it the clone highest on the kind's attribute, ties to the lower id.
 */
export function taker(m: MatchState, S: SideState, kind: TakerKind): number {
  const list = S.takers?.[LIST_OF[kind]]
  if (list) for (const id of list) { const i = S.xi.findIndex((a) => a?.id === id); if (i >= 0) return i }
  return bestOn(m, S, classDraw(m, S, WM173.share[kind]), kind)
}

/**
 * WM-28: the author of side s's own goal from zone zz, a clone of the side that concedes it, chosen with no draw: the
 * conceding side's clone contesting the ball when the chance came from open play (a header or a shot of play()) and he covers the facing zone, else the clone
 * covering that zone, else the first outfield clone on the pitch. The lane is the centre for a ball crossed into the middle.
 */
function ownAuthor(m: MatchState, s: 0 | 1, how: string, zz: number, open: boolean): MatchClone | null {
  const o = other(s), O = m.sides[o]
  const lane = how === 'header' || how === 'cross' || how === 'corner' ? 1 : ZLANE[zz]
  const zone = FACE[12 + lane]
  const contest = m.cj >= 0 ? O.xi[m.cj] : undefined
  if ((open || how === 'open') && contest && O.cover[zone].includes(m.cj)) return contest   // a chance of play(): its contested clone
  const c = covering(m, o, zone)
  if (c) return c
  const g = gkPlace(O)
  for (let i = 0; i < O.xi.length; i++) { const a = O.xi[i]; if (a && i !== g) return a }
  return null
}

// WM-155, WM-170…WM-172, WM-177, WM-184: the shot of clone k of side s with goal probability p; mk is the clone who made
// it, −1 for a penalty or a direct free kick; onT the share of misses on target; `open` marks a chance from open play.
// WM-170: of a direct free kick not scored, the wall blocks the share next to the goal's in the same draw, then the
// keeper saves and the rest misses. WM-186: the top share of the off-target range of the same draw hits the post or the bar,
// and WM-197 decides what follows.
export function finish(m: MatchState, s: 0 | 1, k: number, mk: number, zz: number, p: number, onT: number, how: string, open = how === 'open' || how === 'long') {
  const S = m.sides[s], O = m.sides[1 - s], keeper = O.xi[gkPlace(O)], shooter = S.xi[k]!, maker = mk >= 0 && mk !== k ? S.xi[mk] : null
  if (how !== 'penalty' && how !== 'free-kick') p = sigmoid(logit(p) + freshEdge(S, k, zz))   // WM-203
  if (!keeper) onT = 0   // WM-256: a save is resolved only with a clone in the keeper's slot
  S.shots++
  const u = m.rng.next(), xa = m.xa
  if (xa) { xa.shooterId = shooter.id; xa.makerId = maker?.id ?? null; xa.shot = how === 'rebound' ? 'open' : how as ShotKind }
  shooter.rating += WM68.shot
  if (maker) maker.rating += WM68.chance
  if (open && m.lastLoss && m.lossAge <= 1) {
    if (m.trace) ev(m, 'error', m.lastLoss.side, zoneOf(m.lastLoss.slot), m.lastLoss, null)
    m.lastLoss.rating -= WM68.error; m.lastLoss = null
  }
  if (m.koAct > 0 && s === m.koSide && m.acts - m.koAct <= 1) {   // a shot of the kicking side on its kick-off's first action or the next
    const out = how === 'long' || how === 'free-kick'
    if (m.acts === m.koAct) { cnt(m, 'kickOffShot1'); if (out) cnt(m, 'kickOffShot1Out') }
    cnt(m, 'kickOffShot2'); if (out) cnt(m, 'kickOffShot2Out')
    m.koAct = -1
  }
  if (u < p) {
    S.goals++; S.onTarget++
    const own = how !== 'penalty' && how !== 'free-kick' && m.rng.next() < WM28.ownGoalPct / 100
    const author = own ? ownAuthor(m, s, how, zz, open) : null
    if (xa) {
      if (own) { xa.shooterId = null; xa.makerId = (maker ?? shooter).id; xa.ownBy = author?.id ?? null }
      xa.kind = own ? 'own-goal' : 'goal'
    }
    m.goals.push({ side: s, cloneId: own ? null : shooter.id, ...(own && author ? { ownBy: author.id } : {}), minute: m.minute, plus: m.plus, ...(how === 'penalty' ? { penalty: true as const } : {}) }); addStop(m, 3)
    cnt(m, own ? 'goalsOwn' : `goals${shooter.role}`); cnt(m, `goals-${how}`)
    if (!own) { shooter.rating += WM68.goal + WM68.onTarget; shooter.goals++; if (maker) maker.rating += WM68.assist }
    for (const a of S.xi) if (a) a.rating += WM68.teamGoal
    for (const a of O.xi) if (a) { a.rating -= WM68.teamGoal; if (a.slot === 'GK' || slotLine(a.slot) === 1) a.rating -= WM68.conceded }
    kickOff(m, other(s)); m.dead = true   // play stops at a goal
    return
  }
  const wall = how === 'free-kick' ? WM170.wall : 0   // WM-170: the wall stands only at a direct free kick
  if (u < p + (1 - p) * wall) { S.blocked++; cnt(m, 'freeKickBlocked'); ends(m, 'blocked'); afterWall(m, s, zz); return }
  if (u < p + (1 - p) * (wall + onT)) {
    if (xa) { xa.kind = 'save'; xa.makerId = keeper?.id ?? null }
    S.onTarget++; O.saves++; shooter.rating += WM68.onTarget
    if (keeper) keeper.rating += WM68.save
    if (wall) cnt(m, 'freeKickSaved')
    m.ball = other(s); m.zone = GKZ
    return
  }
  if (xa) xa.kind = 'wide'
  if (u >= 1 - (1 - p) * (1 - wall - onT) * WM186.share) { S.woodwork++; cnt(m, 'woodwork'); if (xa) xa.woodwork = true; rebound(m, s, zz); return }   // WM-186: no draw of its own
  m.dead = true   // a shot wide stops play, for a goal kick or a corner
  if (m.rng.next() < WM175.missCorner) { if (xa) xa.restart = 'corner'; corner(m, s, ZLANE[zz]); return }   // WM-175: a corner, or the goalkeeper state
  m.ball = other(s); m.zone = GKZ
  if (xa) xa.restart = 'keeper'
  if (m.rng.next() < WM175.goalKick) { if (xa) xa.restart = 'goal-kick'; goalKickNext(m, m.ball) }   // WM-187: the next action is the goal kick
}

/**
 * WM-203: `finish` × (ln freshness of clone k of side S − the mean ln freshness of S's clones on the pitch weighted by their
 * weights in the shooter's choice for zone zz), so a shot's freshness term is zero on the mean of the side's shooters.
 */
export function freshEdge(S: SideState, k: number, zz: number): number {
  const lane = ZLANE[zz]
  let sw = 0, sf = 0
  for (let i = 0, g = gkPlace(S); i < S.xi.length; i++) if (S.xi[i] && i !== g) { const w = shooterWeight(S, i, lane); sw += w; sf += w * S.fr[i] }
  return WM203.finish * (S.fr[k] - (sw > 0 ? sf / sw : S.fr[k]))
}

/** WM-197: the cumulative thresholds of its draw, in the order of its shares. */
export const REBOUND = WM197.shares.map((_, i) => WM197.shares.slice(0, i + 1).reduce((t, x) => t + x, 0))
const [R_STRIKE, R_KEEP, R_DEFEND, R_GATHER] = WM197.shares
/** WM-197: on the logit, the shooting side's share of the balls back in play and the keeper's share of the rest, untilted. */
const REBOUND_SIDE = logit((R_STRIKE + R_KEEP) / REBOUND[3]), REBOUND_KEEPER = logit(R_GATHER / (R_DEFEND + R_GATHER))
/** The lane of a row of three shares, left, centre, right. */
const laneOf = (m: MatchState, row: readonly number[]) => { const v = m.rng.next(); return v < row[0] ? 0 : v < row[0] + row[1] ? 1 : 2 }
/** WM-197: ln of the mean reactions + anticipation of side S's clones covering zone z over the lineups' mean. */
const reach = (m: MatchState, S: SideState, z: number, mean: readonly number[]) => ln(reachOf(m.ctx.derived, S.xi.map((a) => a?.id ?? null), S.cover[z]) / mean[ZLANE[z]])

/**
 * WM-197: for side s's shot off the woodwork from zone zz, the shooting side's share of the balls back in play, tilted by the
 * reach of its clones covering its FW zone in the lane of the shot against the defending side's covering the facing zone, and
 * the keeper's share of the rest, tilted by his reactions (no tilt with nobody in goal). Each input less its mean over the
 * league's woodwork, so the league's shares stay the rule's.
 */
export function reboundOdds(m: MatchState, s: 0 | 1, zz: number): [number, number] {
  const S = m.sides[s], O = m.sides[1 - s], fz = 12 + ZLANE[zz], k = O.xi[gkPlace(O)], means = m.ctx.means
  const x = reach(m, S, fz, means.reachAttack) - reach(m, O, FACE[fz], means.reachDefence) - WM197.tilt.sideMean
  const y = k ? ln(current(m.ctx.derived, k.id, 'reactions') / means.keeperReactions) - WM197.tilt.keeperMean : 0
  return [sigmoid(REBOUND_SIDE + WM197.tilt.side * x), sigmoid(REBOUND_KEEPER + WM197.tilt.keeper * y)]
}

/**
 * WM-197: what follows side s's shot off the woodwork from zone zz, one draw over the shares of the Wyscout events. Back in
 * play, the draw's place in that range is split by reboundOdds: the shooting side strikes the rebound at once from a FW zone, or
 * has the ball there; the defending side has it in its DF line, or its keeper gathers it. Otherwise play stops, each restart in
 * the shooting side's FW zone in the lane of the shot: a throw-in, an offside, a foul between a clone of each side drawn as in a
 * contest, a whistle that leaves the defending side's goalkeeper state, a goal kick or a corner. A rebound struck at once that
 * hits the woodwork again comes back here.
 */
export function rebound(m: MatchState, s: 0 | 1, zz: number) {
  const w = m.rng.next(), d = other(s), fz = 12 + ZLANE[zz]
  if (w < REBOUND[3]) {
    cnt(m, 'reboundsIn')
    const [pa, pk] = reboundOdds(m, s, zz), u = w / REBOUND[3]
    if (u < pa) {
      const z = 12 + laneOf(m, WM197.attackLanes)   // the FW line
      if (u >= pa * R_STRIKE / (R_STRIKE + R_KEEP)) { follows(m, 'attack'); m.ball = s; m.zone = z; return }
      follows(m, 'rebound')
      if (m.xa) splitAct(m, s, z, true)
      const S = m.sides[s], k = pickShooter(m, S, z)
      cnt(m, 'reboundShots')
      finish(m, s, k, -1, z, sigmoid(logit(WM197.conv) + S.fin[k] + S.lf[k] - keeperTerm(m.sides[d])), WM197.onTarget, 'rebound')
      return
    }
    m.ball = d
    m.zone = (u - pa) / (1 - pa) < 1 - pk ? laneOf(m, WM197.defendLanes) : GKZ   // the DF line, 0–2, or the keeper's gather
    follows(m, m.zone === GKZ ? 'gather' : 'defend')
    return
  }
  // a throw-in, an offside or a foul after the woodwork is a part of its own in the record, the contest that ends in it,
  // on the side that has the ball and between the clones of the zone; a goal kick, a corner and a whistle are the shot's own end
  if (w < REBOUND[4]) { after(m, 'throw-in', s, fz); throwIn(m, d, fz, false); return }   // WM-174: off the shooting side's clone
  if (w < REBOUND[5]) { after(m, 'throw-in', d, FACE[fz]); throwIn(m, s, fz, true); return }
  if (w < REBOUND[6]) { after(m, 'offside', s, fz); offside(m, s, fz); return }          // WM-176
  if (w < REBOUND[8]) {                                      // WM-168: a clone of each side, drawn as in a contest
    const cz = m.sides[s].cover[fz], co = m.sides[d].cover[FACE[fz]]
    const i = cz.length === 1 ? cz[0] : cz[(m.rng.next() * cz.length) | 0], j = co.length === 1 ? co[0] : co[(m.rng.next() * co.length) | 0]
    const a = m.sides[s].xi[i]!, b = m.sides[d].xi[j]!
    if (w < REBOUND[7]) { after(m, 'foul', d, FACE[fz], b, a); foul(m, s, a, b, FACE[fz]) }   // the clone fouled has the ball
    else { after(m, 'foul', s, fz, a, b); foul(m, d, b, a, fz) }
    return
  }
  if (w >= REBOUND[10]) { follows(m, 'corner'); corner(m, s, ZLANE[zz]); return }
  m.ball = d; m.zone = GKZ                                   // a whistle: the defending side's goalkeeper state (Law 8)
  follows(m, w >= REBOUND[9] ? 'goal-kick' : 'whistle')
  if (w >= REBOUND[9]) goalKickNext(m, d)                    // WM-187: the next action is the goal kick
}

/** WM-170: the cumulative thresholds of the shares after the wall, drawn in proportion to their sum. */
export const AFTER_WALL = WM170.after.map((_, i, a) => a.slice(0, i + 1).reduce((t, x) => t + x, 0) / a.reduce((t, x) => t + x, 0))

/**
 * WM-170: what follows side s's direct free kick from zone zz blocked by the wall, one draw over the measured shares: the
 * shooting side plays on from the zone of the kick, takes a corner on the side of the kick or a throw-in on its own touchline
 * there (WM-174), or the defending side has the ball in the zone facing the kick.
 */
export function afterWall(m: MatchState, s: 0 | 1, zz: number) {
  const w = m.rng.next()
  if (w < AFTER_WALL[0]) { cnt(m, 'wallAttack'); follows(m, 'attack'); m.ball = s; m.zone = zz; return }
  if (w < AFTER_WALL[1]) { cnt(m, 'wallCorner'); follows(m, 'corner'); corner(m, s, ZLANE[zz]); return }
  if (w < AFTER_WALL[2]) { cnt(m, 'wallThrowIn'); follows(m, 'throw-in'); throwIn(m, s, zz, true); return }
  cnt(m, 'wallDefend'); follows(m, 'defend'); m.ball = other(s); m.zone = FACE[zz]
}

/** WM-175: a corner, a delivery of WM-172 from the FW zone on that side, either side from the centre. */
export function corner(m: MatchState, s: 0 | 1, lane: number) {
  cnt(m, 'corners'); m.sides[s].corners++; m.dead = true   // and at a corner
  m.ball = s; m.zone = 12 + (lane === 1 ? (m.rng.next() < 0.5 ? 0 : 2) : lane); m.pend = 3
  if (m.trace) { ends(m, 'corner'); ev(m, 'corner', s, m.zone, null, null) }
}

/** WM-174: z in the frame of the side that had the ball; the wide lane on the touchline of the zone; the thrower by `thrower`, his index returned. */
export function throwIn(m: MatchState, t: 0 | 1, zz: number, own: boolean): number {
  cnt(m, 'throwIns'); m.dead = true   // and at a throw-in
  const row = (own ? PRIORS.throwIn.own : PRIORS.throwIn.other)[ZLINE[zz] - 1], lane = own ? ZLANE[zz] : ZLANE[FACE[zz]]
  let u = m.rng.next(), nl = 0
  while (nl < 4 && u >= row[nl]) u -= row[nl++]
  m.ball = t; m.zone = nl * 3 + (lane === 1 ? (m.rng.next() < 0.5 ? 0 : 2) : lane)
  m.thrown = t   // WM-176: the next action of the side is never offside
  const k = thrower(m, t, m.zone)
  if (k >= 0) cnt(m, `throwIn${nl + 1}-${classOf(m.sides[t].xi[k]!)}`)
  if (m.trace) {
    const a = k >= 0 ? m.sides[t].xi[k] : null
    ends(m, 'throw-in'); ev(m, 'throw-in', t, m.zone, a, null); m.xr = { sp: 'throw-in', t: a }
  }
  return k
}

/** WM-169: a yellow card, a second yellow or a direct red, × the clone's foulMult (DEC-48). */
export function card(m: MatchState, s: 0 | 1, a: MatchClone, zone = zoneOf(a.slot)) {
  const f = a.foulMult * m.sides[s].cardMult, u = m.rng.next()   // WM-234: the manager's discipline
  if (u < WM169.red * f) { cnt(m, 'reds'); m.sides[s].reds++; addStop(m, 1); if (m.trace) ev(m, 'red', s, zone, a, null); sendOff(m, s, a, 'red'); return }
  if (u >= (WM169.red + (a.yc ? WM169.booked : WM169.yellow)) * f) return
  addStop(m, 1); m.sides[s].yellows++
  if (m.trace) ev(m, a.yc ? 'second-yellow' : 'yellow', s, zone, a, null)
  if (a.yc) { cnt(m, 'secondYellows'); m.sides[s].reds++; a.yc++; sendOff(m, s, a, 'second-yellow') }
  else { cnt(m, 'yellows'); a.yc = 1; m.cards.push({ side: s, cloneId: a.id, kind: 'yellow', minute: m.minute, plus: m.plus }) }
}

/** WM-68: the rating a sending-off at minute `minute` takes, more the earlier it comes; from 90' on and in extra time sentOff. */
export const sentOffMalus = (minute: number): number => WM68.sentOff + WM68.early * Math.max(0, WM159.minutes - minute) / WM159.minutes

/** WM-169: the clone leaves at the end of the action and is not replaced. */
export function sendOff(m: MatchState, s: 0 | 1, a: MatchClone, kind: 'red' | 'second-yellow') {
  a.off = true; a.rating -= sentOffMalus(m.minute)
  m.cards.push({ side: s, cloneId: a.id, kind, minute: m.minute, plus: m.plus })
  m.out = m.out.filter((o) => o.app !== a); m.out.push({ side: s, app: a, kind: 'red' })
  if (s === m.user) m.held.push({ cause: 'sending-off', app: a })   // WM-160: the followed match stops after the action
}

/** WM-168, WM-306: clone a of side fs fouls clone b; zv is the zone in the fouled side's frame. With `keeper` the foul is the goalkeeper's on a forward gone round him: no WM-171 draw, in the area always a penalty and outside it never, and WM-306's card. */
export function foul(m: MatchState, fs: 0 | 1, a: MatchClone, b: MatchClone, zv: number, keeper?: 'box' | 'out') {
  const vs = other(fs)
  cnt(m, 'fouls'); m.sides[fs].fouls++; m.dead = true   // play stops at a foul
  if (a.yc) cnt(m, 'bookedFouls')
  const e = m.trace ? (ends(m, 'foul'), ev(m, 'foul', fs, FACE[zv], a, b)) : null
  if (m.rng.next() < WM178.r * b.cm) hurtLater(m, vs, b, 'injFoul')   // WM-178
  const pen = keeper ? keeper === 'box' : ZLINE[zv] === 5 && m.rng.next() < (ZLANE[zv] === 1 ? WM171.cfw : WM171.wide) * WM171.scale   // WM-171, WM-306
  if (pen) { a.rating -= WM68.error; if (e) e.penalty = true }   // DEC-48: a foul that gives a penalty is an error
  if (keeper) keeperCard(m, fs, a, keeper === 'box', FACE[zv])
  else card(m, fs, a, FACE[zv])
  m.ball = vs; m.zone = zv
  if (pen) { m.pend = 2; return }
  cnt(m, 'freeKicks')
  if (ZLINE[zv] >= 4) m.pend = 1   // WM-170: in the AM and FW lines a shot, a cross or a pass; deeper, an ordinary action of that side
  else if (e) m.xr = { sp: 'free-kick', t: null }
}

/** WM-306: the goalkeeper's card on a forward gone round him, drawn at the box or outside shares with no foul factor and no discipline; a booked keeper's yellow is his second. */
export function keeperCard(m: MatchState, s: 0 | 1, a: MatchClone, box: boolean, zone: number) {
  const t = box ? WM306.box : WM306.out, u = m.rng.next()
  if (u < t.red) { cnt(m, 'reds'); m.sides[s].reds++; addStop(m, 1); if (m.trace) ev(m, 'red', s, zone, a, null); sendOff(m, s, a, 'red'); return }
  if (u >= t.red + t.yellow) return
  addStop(m, 1); m.sides[s].yellows++
  if (m.trace) ev(m, a.yc ? 'second-yellow' : 'yellow', s, zone, a, null)
  if (a.yc) { cnt(m, 'secondYellows'); m.sides[s].reds++; a.yc++; sendOff(m, s, a, 'second-yellow') }
  else { cnt(m, 'yellows'); a.yc = 1; m.cards.push({ side: s, cloneId: a.id, kind: 'yellow', minute: m.minute, plus: m.plus }) }
}

/** The mean of a clone's current attributes, listed by name. */
const attrMean = (d: Derived, id: CloneId, attrs: readonly (keyof typeof ATTR_INDEX)[]): number => {
  const cur = d.clones.get(id)!.current
  let t = 0
  for (const a of attrs) t += cur[ATTR_INDEX[a]]
  return t / attrs.length
}
/** WM-304: the one-on-one of clone k of side s in zone zz, mk its maker: the forward goes round the keeper or shoots, with the keeper's place filled. */
export function oneOnOne(m: MatchState, s: 0 | 1, k: number, mk: number, zz: number) {
  const S = m.sides[s], O = m.sides[1 - s], d = m.ctx.derived, means = m.ctx.means
  const g = gkPlace(O), keeper = O.xi[g]!, shooter = S.xi[k]!
  const xRatio = attrMean(d, shooter.id, ['dribbling', 'ballControl', 'pace']) / means.takeOn
  const gRatio = attrMean(d, keeper.id, ['oneOnOnes', 'sweeping']) / means.keeperRound
  const fRatio = attrMean(d, shooter.id, ['finishing', 'composure']) / means.oneOnOne
  const kRatio = attrMean(d, keeper.id, ['oneOnOnes', 'reactions', 'gkPositioning']) / means.keeperOneOnOne
  const live = S.lf[k], liveGk = O.lf[g]
  if (m.xa) m.xa.keeperId = keeper.id
  cnt(m, 'oneOnOnes')
  if (m.brkOo) cnt(m, 'oneOnOnesBreak')
  if (counterStream(m).next() < roundP(xRatio, gRatio)) {
    if (m.xa) m.xa.oneOnOne = 'round'
    rounded(m, s, k, mk, zz, xRatio, gRatio)
  } else {
    if (m.xa) m.xa.oneOnOne = 'shot'
    cnt(m, 'oneOnOneShots')
    if (m.brkOo) cnt(m, 'breakOneOnOneShots')
    const before = S.goals
    finish(m, s, k, mk, zz, oneOnOneGoalP(fRatio, live, kRatio, liveGk), WM304.onTarget, 'open')
    if (S.goals > before) { cnt(m, 'oneOnOneGoals'); if (m.brkOo) cnt(m, 'breakGoals') }
  }
}
/** WM-305: the forward gone round the keeper: the empty goal, else one of the ten rest outcomes, every draw from the counter stream except finish's own. */
export function rounded(m: MatchState, s: 0 | 1, k: number, mk: number, zz: number, xRatio: number, gRatio: number) {
  const S = m.sides[s], O = m.sides[1 - s], A = other(s)
  const keeper = O.xi[gkPlace(O)]!, forward = S.xi[k]!
  const p = emptyGoalP(xRatio, gRatio), u = counterStream(m).next()
  const end = (e: RoundedEnd) => {
    if (m.xa) m.xa.rounded = e
    cnt(m, 'rounds'); cnt(m, `rounded-${e}`)
    if (m.brkOo && (e === 'goal' || e === 'shot')) cnt(m, 'breakOneOnOneShots')
  }
  if (u < p) {
    end('goal')
    const before = S.goals
    finish(m, s, k, mk, zz, 1, 0, 'open')
    if (S.goals > before) { cnt(m, 'oneOnOneGoals'); if (m.brkOo) cnt(m, 'breakGoals') }
    return
  }
  const rest = WM305.rest
  const order: [RoundedEnd, number][] = [
    ['shot', rest.shot], ['box-foul', rest.boxFoul], ['foul', rest.foul], ['keeper', rest.keeper],
    ['goal-kick', rest.out[0]], ['corner', rest.out[1]], ['throw-in', rest.out[2]],
    ['recovered', rest.recovered], ['attacker-foul', rest.attackerFoul], ['keep', rest.keep],
  ]
  const total = order.reduce((t, [, w]) => t + w, 0)
  let w = ((u - p) / (1 - p)) * total, outcome: RoundedEnd = 'keep'
  for (const [name, weight] of order) { if (w < weight) { outcome = name; break } w -= weight }
  end(outcome)
  const lane = ZLANE[zz]
  if (outcome === 'shot') finish(m, s, k, mk, zz, 0, rest.saved, 'open')
  else if (outcome === 'box-foul') {
    withStream(m, counterStream(m), () => foul(m, A, keeper, forward, zz, 'box'))
    m.ooPen = { brk: m.brkOo === true }
  } else if (outcome === 'foul') withStream(m, counterStream(m), () => foul(m, A, keeper, forward, 9 + lane, 'out'))
  else if (outcome === 'keeper') { m.ball = A; m.zone = GKZ }
  else if (outcome === 'goal-kick') { m.ball = A; m.zone = GKZ; goalKickNext(m, A) }
  else if (outcome === 'corner') withStream(m, counterStream(m), () => corner(m, s, lane))
  else if (outcome === 'throw-in') withStream(m, counterStream(m), () => throwIn(m, A, zz, false))
  else if (outcome === 'recovered') { m.ball = A; m.zone = FACE[zz] }
  else if (outcome === 'attacker-foul') withStream(m, counterStream(m), () => foul(m, s, forward, keeper, FACE[zz]))
  else { m.ball = s; m.zone = zz }
}

/** WM-303: a break's action: its runner and defender, its chance with a one-on-one or the runner's shot, or the defender's lost, foul or kept outcome. */
export function playBreak(m: MatchState, brk: NonNullable<MatchState['brk']>) {
  const s = m.ball, S = m.sides[s], O = m.sides[1 - s], r = counterStream(m)
  const front = frontTwo(S)
  const runner = front.length > 1 ? front[(r.next() * front.length) | 0] : front[0]
  const lane = ZLANE[zoneOf(S.slots[runner])], fz = 12 + lane
  const cover = O.cover[FACE[fz]]
  const defender = cover.length > 1 ? cover[(r.next() * cover.length) | 0] : cover[0]
  m.ci = runner; m.cj = defender
  if (m.xa) { m.xa.counter = true; m.xa.cloneId = S.xi[runner]!.id; m.xa.otherId = O.xi[defender]!.id }
  cnt(m, 'breakActions')
  const maker = brk.winner >= 0 && S.xi[brk.winner] ? brk.winner : -1
  if (r.next() < breakChanceP(brk.v)) {
    m.zone = fz
    cnt(m, 'breakChances')
    const g = gkPlace(O)
    if (O.xi[g] && r.next() < WM303.oneOnOne) {
      m.brkOo = true
      try { oneOnOne(m, s, runner, maker, fz) } finally { m.brkOo = false }
    } else {
      cnt(m, 'breakShots')
      const before = S.goals
      finish(m, s, runner, maker, fz, breakShotP(S.fin[runner], S.lf[runner], keeperTerm(O)), WM303.onTarget, 'open')
      if (S.goals > before) cnt(m, 'breakGoals')
    }
    return
  }
  const u = r.next()
  if (u < WM303.lost) { cnt(m, 'breakLost'); m.ball = other(s); m.zone = FACE[fz] }
  else if (u < WM303.lost + WM303.foul) {
    cnt(m, 'breakFouls')
    withStream(m, counterStream(m), () => foul(m, other(s), O.xi[defender]!, S.xi[runner]!, 9 + lane))
  } else { cnt(m, 'breakKept'); m.ball = s; m.zone = 9 + lane }
}

/**
 * WM-176: the other side's free kick in its own DF, DM or MF line, in the lane facing the zone; side s's clone caught is drawn by
 * caughtOffside, never i, the clone in control (−1 after a shot off the woodwork). Returns the clone's index.
 */
export function offside(m: MatchState, s: 0 | 1, zz: number, i = -1): number {
  cnt(m, 'offsides'); cnt(m, 'freeKicks'); m.sides[s].offsides++; m.dead = true   // and at an offside
  let u = m.rng.next(), nl = 1
  while (nl < 3 && u >= WM176.line[nl - 1]) u -= WM176.line[nl++ - 1]
  m.ball = other(s); m.zone = (nl - 1) * 3 + ZLANE[FACE[zz]]
  const k = caughtOffside(m, s, i)
  if (k >= 0) cnt(m, `offside-${classOf(m.sides[s].xi[k]!)}`)
  if (m.trace) {
    ends(m, 'offside'); ev(m, 'offside', s, zz, k >= 0 ? m.sides[s].xi[k] : null, null, { freeKickZone: m.zone })
    m.xr = { sp: 'free-kick', t: null }
  }
  return k
}

/** WM-172: kind 0 a corner, 1 a crossed free kick, by the clone at t of the side with the ball. */
export function deliver(m: MatchState, kind: 0 | 1, t: number, zz: number) {
  const s = m.ball, S = m.sides[s], O = m.sides[1 - s], tk = S.xi[t]!
  if (m.rng.next() < sigmoid(logit(WM172.chance[kind]) + attrTerm(m, tk, 'crossing'))) {
    const header = m.rng.next() < WM172.header[kind]
    const k = header ? pickBy(m, S, WM172.role, 'heading', t, -1, WM172.scale) : pickShooter(m, S, zz, t), sh = S.xi[k]!
    if (m.xa) m.xa.delivery = header ? 'header' : 'shot'
    if (header) { cnt(m, 'headers'); cnt(m, `headers${sh.role}`); cnt(m, `headersSet-${classOf(sh)}`) }
    cnt(m, kind ? 'crossShots' : 'cornerShots')
    const own = header ? headerTerm(m, sh) : S.fin[k]
    finish(m, s, k, t, zz, sigmoid(logit(WM172.conv[kind]) + own + S.lf[k] - keeperTerm(O)), WM155.onTarget, header ? 'header' : kind ? 'cross' : 'corner')
    return
  }
  if (m.rng.next() < WM172.keep[kind]) { if (m.xa) { m.xa.delivery = 'recycled'; ends(m, 'recycled') } moveBall(m, S, zz); return }
  if (m.xa) { m.xa.delivery = 'cleared'; ends(m, 'cleared') }
  const lost = PRIORS.lostLine[5]
  let u = m.rng.next(), nl = 0
  while (nl < 5 && u >= lost[nl]) u -= lost[nl++]
  m.ball = other(s); m.zone = nl === 0 ? GKZ : (nl - 1) * 3 + ZLANE[FACE[zz]]
}

/** The pending set piece of the action; false when a free kick is played as a pass, an ordinary action. */
export function setPiece(m: MatchState, k: number): boolean {
  const s = m.ball, S = m.sides[s], O = m.sides[1 - s], zz = m.zone
  if (k === 2) {   // WM-171: the penalty taker against the goalkeeper alone
    const t = taker(m, S, 'penalty'), a = S.xi[t]!, g = gkPlace(O), keeper = O.xi[g]
    const oo = m.ooPen ?? null
    m.ooPen = null
    cnt(m, 'penalties'); cnt(m, `takerPenalty-${classOf(a)}`)
    if (m.xa) { m.xa.cloneId = m.xa.takerId = a.id; m.xa.keeperId = keeper?.id ?? null }
    const y = keeper ? attrTerm(m, keeper, 'penaltySaving') + O.lf[g] : WM155.noKeeper
    const before = S.goals
    finish(m, s, t, -1, zz, sigmoid(WM171.c + attrTerm(m, a, 'composure') + S.lf[t] - y), 0, 'penalty')
    if (oo && S.goals > before) { cnt(m, 'oneOnOneGoals'); if (oo.brk) cnt(m, 'breakGoals') }
    return true
  }
  if (k === 3) {
    const t = taker(m, S, 'corner'); cnt(m, `takerCorner-${classOf(S.xi[t]!)}`)
    if (m.xa) m.xa.cloneId = m.xa.takerId = S.xi[t]!.id
    deliver(m, 0, t, zz); return true
  }
  if (k === 4) { if (m.xa) m.xa.cloneId = m.xa.takerId = S.xi[gkPlace(S)]?.id ?? null; goalKick(m); return true }
  const fw = ZLINE[zz] === 5, u = m.rng.next(), rates = fw ? WM170.fw : WM170.am   // WM-170
  if (u < rates.shot) {
    const t = taker(m, S, 'freeKickShot')
    cnt(m, 'freeKickShots'); cnt(m, `takerFkShot-${classOf(S.xi[t]!)}`)
    if (m.xa) { m.xa.freeKick = 'shot'; m.xa.cloneId = m.xa.takerId = S.xi[t]!.id }
    finish(m, s, t, -1, zz, sigmoid(WM170.c + attrTerm(m, S.xi[t]!, 'longShots') + S.lf[t] - keeperTerm(O)), WM170.saved, 'free-kick')
    return true
  }
  if (u < rates.shot + rates.cross) {
    const t = taker(m, S, 'freeKickCross'); cnt(m, 'freeKickCrosses'); cnt(m, `takerFkCross-${classOf(S.xi[t]!)}`)
    if (m.xa) { m.xa.freeKick = 'cross'; m.xa.cloneId = m.xa.takerId = S.xi[t]!.id }
    deliver(m, 1, t, zz); return true
  }
  if (m.xa) m.xa.freeKick = 'pass'   // played as an ordinary action by the clone in control
  return false
}

/**
 * WM-196: the goalkeeper state. The side keeps the ball; the GK row's MF, AM and FW entries are × exp(1.9 × x), x the
 * keeper's WM-187 term, and the next line is drawn in proportion to the row: the GK entry keeps the state (DEC-67).
 */
export function keeperBall(m: MatchState, S: SideState) {
  const t = exp(WM196.tilt * distributionTerm(m, S)), lm = PRIORS.lineMove[0].map((p, l) => (l >= 3 ? p * t : p))
  let u = m.rng.next() * lm.reduce((a, b) => a + b, 0), nl = 0
  while (nl < 5 && u >= lm[nl]) u -= lm[nl++]
  const gk = S.xi[gkPlace(S)]
  if (m.xa) { m.xa.cloneId = gk?.id ?? null; if (nl) ends(m, 'distribute') }
  if (nl === 0) { m.zone = GKZ; return }
  if (gk) { m.passer = gk; m.passCls = 'GK' }   // harness counts: the keeper plays the ball on
  toLine(m, S, GKZ, nl)
}

/** WM-153: the next line's row of a ball kept in zone zz (0–14); the FW line has one for the centre and one for the wide zones. */
export const moveRow = (zz: number): readonly number[] =>
  ZLINE[zz] < 5 ? PRIORS.lineMove[ZLINE[zz]] : ZLANE[zz] === 1 ? PRIORS.fwMove.centre : PRIORS.fwMove.wide

/** WM-153: the line from the table; WM-154: the lane leans to the advantage. */
export function moveBall(m: MatchState, S: SideState, zz: number) {
  const lm = moveRow(zz)
  let u = m.rng.next(), nl = 0
  while (nl < 5 && u >= lm[nl]) u -= lm[nl++]
  if (nl === 0) { m.zone = GKZ; return }
  toLine(m, S, zz, nl)
}

/** WM-154: the lane of line nl (1–5), from the lane row of zone zz, leaning to the advantage; from a wide lane the far wide lane × `far` (WM-205, WM-206). */
function toLine(m: MatchState, S: SideState, zz: number, nl: number, far = 1) {
  const from = ZLANE[zz], am = PRIORS.laneMove[from], E = S.E
  const y = (nl - 1) * 3, a = am[0] * E[y] * (from === 2 ? far : 1), b = am[1] * E[y + 1], c = am[2] * E[y + 2] * (from === 0 ? far : 1)
  const v = m.rng.next() * (a + b + c)
  m.zone = y + (v < a ? 0 : v < a + b ? 1 : 2)
}

// ── where the clone in control plays the ball, and why a ball is lost ─────────────────────────
/** WM-204: the factor of a composite's z with size b, exp(b × z − b² / 2), whose mean over z ~ N(0, 1) is 1. */
export const factor = (b: number, z: number): number => (b === 0 ? 1 : exp(b * z - (b * b) / 2))
/** The tactics of side s (WM-53). */
const tacticsOf = (m: MatchState, s: number): Tactics => m.sides[s].tac
/** WM-206: the probability that the clone in control in line l (1–5) is under pressure, against a side at pressing step `step` whose facing clone has press composite z `w`. */
export const pressureP = (l: number, step: number, w: number): number => WM206.share[l - 1] * WM206.step[l - 1][step - 1] * factor(WM206.facing, w)
/**
 * WM-205…WM-208, WM-211: the weights of the next line (the goalkeeper state, DF … FW) of a ball the clone in control moves from line l,
 * with pass composite z `p`, under pressure or not, at the side's passing-style step and against the other side's pressing step; `back`
 * is WM-211's term of his class, which moves his moves back toward the DF line and leaves their total as it is; `row` is WM-153's row
 * of the ball's zone (moveRow).
 */
export function passWeights(l: number, p: number, pressed: boolean, style: number, press: number, back = 0, row: readonly number[] = PRIORS.lineMove[l]): number[] {
  const fu = factor(WM205.up, p), fs = factor(WM205.same, p), fd = factor(WM205.down, p)
  const away = exp(WM206.away * ((pressed ? 1 : 0) - WM206.share[l - 1])), k = style - 1
  const w = row.map((w, nl) => {
    const dl = nl - l
    const dir = dl >= 2 ? fu * WM207.up2[k] * WM208.up2[press - 1] : dl === 1 ? fu * WM207.up1[k] : dl === 0 ? fs * WM207.same[k] : fd * WM207.down[k]
    return w * dir * (Math.abs(dl) >= 2 ? away : 1)
  })
  if (back && l >= 2) {   // WM-211: the DF line's part of the moves back
    let t = 0
    for (let nl = 0; nl < l; nl++) t += w[nl]
    const lift = exp(back), r = t / (t + w[1] * (lift - 1))
    for (let nl = 0; nl < l; nl++) w[nl] *= (nl === 1 ? lift : 1) * r
  }
  return w
}
/** WM-211: the term of the class of clone i of side S on where his moves back go; 0 for a class the table leaves out. */
export const backTerm = (S: SideState, i: number): number => WM211.back[classOf(S.xi[i]!)] ?? 0
/** WM-205: the pass z D1 reads for clone i of side S, less the mean pass z of the clones in control of his slot's class; 0 in goal. */
export const passZ = (S: SideState, i: number): number =>
  S.slots[i] === 'GK' ? 0 : S.z.pass[i] - WM205.centre[LINE_CLASS[slotLine(S.slots[i])]]
/** WM-205, WM-206: the factor of the far wide lane of a ball moved from a wide lane by a clone with pass composite z `p`. */
export const farFactor = (l: number, p: number, pressed: boolean): number =>
  factor(WM205.far, p) * exp(WM206.far * ((pressed ? 1 : 0) - WM206.share[l - 1]))

/**
 * WM-153, WM-205…WM-208, WM-211: a contest won by clone i of side s against clone j, with no restart and no chance, moves the ball.
 * The clone in control is under pressure with WM-206's probability, then the line is drawn from passWeights with his class's term and
 * the lane from WM-154, the far wide lane tilted by farFactor. The move marks him for the harness counts.
 */
export function passBall(m: MatchState, s: 0 | 1, zz: number, i: number, j: number) {
  const S = m.sides[s], O = m.sides[1 - s], l = ZLINE[zz], p = passZ(S, i), press = tacticsOf(m, 1 - s).pressing
  const pressed = m.rng.next() < pressureP(l, press, O.z.press[j])
  const w = passWeights(l, p, pressed, tacticsOf(m, s).passingStyle, press, backTerm(S, i), moveRow(zz))
  let u = m.rng.next() * (w[0] + w[1] + w[2] + w[3] + w[4] + w[5]), nl = 0
  while (nl < 5 && u >= w[nl]) u -= w[nl++]
  if (pressed) cnt(m, `pressed${l}`)
  cnt(m, `pass${l}-${nl}`)
  m.passer = S.xi[i]; m.passCls = classOf(S.xi[i]!)   // the next action's clone in control receives it
  if (nl === 0) m.zone = GKZ
  else {
    const from = ZLANE[zz]
    toLine(m, S, zz, nl, from === 1 ? 1 : farFactor(l, p, pressed))
    if (from !== 1) { cnt(m, 'passWide'); if (ZLANE[m.zone] === 2 - from) cnt(m, 'passSwitch') }
  }
  if (m.xa) { const k = mistakeKind(zz, m.zone); if (k && mistakeDraw(m) < mistakeP(m, S.xi[i]!, k, pressed)) m.xa.mistake = k }   // WM-247
}
/** WM-247: the mistake a move from zone zz to zone `to` would be: back from the FW line into the own half, or across the own box from a wide DF zone to the far one; null for any other. */
export const mistakeKind = (zz: number, to: number): 'back' | 'box' | null =>
  ZLINE[zz] === 5 && ZLINE[to] <= 2 ? 'back' : ZLINE[zz] === 1 && ZLANE[zz] !== 1 && ZLINE[to] === 1 && ZLANE[to] === 2 - ZLANE[zz] ? 'box' : null
/** WM-247: the probability that clone a in control plays a move of kind k as a mistake, under pressure or not. */
export function mistakeP(m: MatchState, a: MatchClone, k: 'back' | 'box', pressed: boolean): number {
  const c = pressed ? WM247.pressed * exp(-WM247.composure * attrTerm(m, a, 'composure')) : 1
  return Math.min(1, WM247.base[k] * c * exp(-WM247.decisions * attrTerm(m, a, 'decisions')))
}
/** WM-247: the draw of the action's mistake, the first of a stream keyed by the match, the minute and the action's place, so no other draw moves (as the slide). */
const mistakeDraw = (m: MatchState): number =>
  stream(m.ctx.seed, 'mistake', m.ctx.season, matchKey(m.ctx.competition, m.ctx.fixture.index), m.minute, m.plus, m.xa!.place).next()

/** WM-209: the causes of a ball lost in play (C1) and of a ball out of play off the side (C2), in the order of their tables. */
export const CAUSES = { inPlay: Object.keys(WM209.inPlay), out: Object.keys(WM209.out) } as { inPlay: (keyof typeof WM209.inPlay)[]; out: (keyof typeof WM209.out)[] }
const PASS_KINDS: readonly string[] = ['ground', 'high', 'cross', 'header']
/** WM-209: a cause's sizes on the clone in control's pass (p) and carry (c) composites and the facing clone's defend (d) and intercept (i). */
const causeSize = (cause: string, out: boolean): { p?: number; c?: number; d?: number; i?: number } =>
  PASS_KINDS.includes(cause) ? (out ? WM209.passOut : WM209.taken) : WM209[cause as 'passDuel' | 'duel' | 'touch' | 'clearance']
/**
 * WM-208, WM-209: the weights of the causes in line l (1–5), out of play or in play, for the z of the clone in control's pass and carry
 * composites and of the facing clone's defend and intercept composites; a high ball × WM-208 at the other side's pressing step.
 * Out of play with a `row`, the throw-in takes C2 centre's or C2 wide's table.
 */
export function causeWeights(out: boolean, l: number, z: { p: number; c: number; d: number; i: number }, press: number, row?: 'centre' | 'wide'): number[] {
  const table: Record<string, readonly number[]> = out ? (row ? (row === 'centre' ? WM209.outCentre : WM209.outWide) : WM209.out) : WM209.inPlay
  return (out ? CAUSES.out : CAUSES.inPlay).map((cause) => {
    const b = causeSize(cause, out)
    return table[cause][l - 1] * factor(b.p ?? 0, z.p) * factor(b.c ?? 0, z.c) * factor(b.d ?? 0, z.d) * factor(b.i ?? 0, z.i)
      * (cause === 'high' ? WM208.high[press - 1] : 1)
  })
}
/**
 * WM-209: the cause of the ball that clone i of side s has just lost to clone j in line l, in play or out of play, drawn from the
 * minute's own stream, so that no other draw and no result moves; the harness counts it by line. A throw-in from the centre lane or
 * a wide lane takes C2 centre's or C2 wide's row.
 */
export function lossCause(m: MatchState, s: 0 | 1, l: number, i: number, j: number, out: boolean, row?: 'centre' | 'wide'): string {
  const S = m.sides[s], O = m.sides[1 - s]
  const w = causeWeights(out, l, { p: S.z.pass[i], c: S.z.carry[i], d: O.z.defend[j], i: O.z.intercept[j] }, tacticsOf(m, 1 - s).pressing, row)
  m.crng ??= stream(m.ctx.seed, 'cause', m.ctx.season, matchKey(m.ctx.competition, m.ctx.fixture.index), m.minute, m.plus)
  let u = m.crng.next() * w.reduce((t, x) => t + x, 0), k = 0
  while (k < w.length - 1 && u >= w[k]) u -= w[k++]
  const cause = (out ? CAUSES.out : CAUSES.inPlay)[k]
  cnt(m, `${out ? 'out' : 'lost'}${l}-${cause}`)
  if (m.xa) m.xa.cause = cause
  return cause
}
/**
 * WM-207, WM-55: the probability of keeping the ball in a contest whose probability is p, for a side at passing-style step `style`
 * against a side pressing at step `press`: the probability of losing it × the style's and the press's multipliers.
 */
export const styleKeep = (p: number, style: number, press: number = WM53.neutral): number => {
  const L = WM207.lost[style - 1] * pressLost(press)
  return L === 1 ? p : Math.max(0, 1 - (1 - p) * L)
}

/** WM-187: the keeper's distribution term, ln(distribution / mean), 0 with nobody in goal. */
export const distributionTerm = (m: MatchState, S: SideState): number => { const gk = S.xi[gkPlace(S)]; return gk ? attrTerm(m, gk, 'distribution') : 0 }
/** WM-187: the probability that a goal kick is long, for the keeper's term x. */
export const longKickP = (x: number): number => sigmoid(WM187.cLong + WM187.bLong * x)
/** WM-187: the probability that a team-mate receives a goal kick landing on line nl (1–5); x moves it on a long kick. */
export const kickWonP = (nl: number, x: number): number =>
  (nl >= 3 ? sigmoid(logit(WM187.won[nl - 1]) + WM187.cWon + WM187.bWon * x) : WM187.won[nl - 1])

/**
 * WM-187: the goal kick of the side with the ball. It is long with longKickP, and lands on the line drawn from that
 * row of the table, in the lane of WM-154 from the goalkeeper state; a team-mate receives it with kickWonP, otherwise the
 * other side has the ball in the zone facing the landing.
 */
export function goalKick(m: MatchState) {
  const s = m.ball, S = m.sides[s], x = distributionTerm(m, S), long = m.rng.next() < longKickP(x)
  const row = long ? WM187.long : WM187.short, top = row.length - 1
  let u = m.rng.next(), i = 0
  while (i < top && u >= row[i]) u -= row[i++]
  const nl = (long ? 3 : 1) + i
  toLine(m, S, GKZ, nl)
  const won = m.rng.next() < kickWonP(nl, x)
  cnt(m, long ? 'goalKicksLong' : 'goalKicksShort')
  if (won) { cnt(m, long ? 'goalKicksLongWon' : 'goalKicksShortWon'); return }
  m.ball = other(s); m.zone = FACE[m.zone]
}

/** WM-156, WM-157, WM-181: the clock factor of a minute and its added minute; extra time at 1. */
export const clockFactor = (minute: number, plus: number): number => (minute > 90 ? WM157.extraClock
  : plus ? WM156.added[minute === 45 ? 0 : 1] : WM156.clock[((minute - 1) / 15) | 0])

/**
 * WM-152, WM-198, WM-232: the contest of clone i of the side in control against clone j of the other side in the zone of the ball;
 * in the AM and FW lines `d` holds WM-232's matchup term, the side's lean gain less the other's. `shared` is the weight of
 * WM-152's shared balance half, the league level WM174.level taking the rest (WM-174); 1 keeps the contest as it is.
 */
export function contest(m: MatchState, i: number, j: number, shared = 1): number {
  const s = m.ball, S = m.sides[s], O = m.sides[1 - s], zz = m.zone, fz = FACE[zz]
  const pair = S.on[i] - WM151.cover * S.steps[zz] - O.off[j] + WM151.cover * O.steps[fz]
  const matchup = zz >= FRONT ? WM232.size * (S.gain - O.gain) : 0
  const to = shared === 1 ? S.to : S.to - (1 - shared) * ((S.to - S.tr + O.to - O.tr) / 2 - WM174.level)
  return contestP(ZLINE[zz], pair, to, O.tr, S.lf[i], O.lf[j], (s === 0 ? m.edge : -m.edge) + matchup + scoreTerm(O.goals - S.goals))
}

/** WM-152, WM-207, WM-55: the keep probability of the contest of clones i and j, with `shared` of WM-174's shared balance half. */
function keepP(m: MatchState, i: number, j: number, shared = 1): number {
  return styleKeep(contest(m, i, j, shared), tacticsOf(m, m.ball).passingStyle, tacticsOf(m, 1 - m.ball).pressing)
}

/**
 * WM-174: the factors a contest's throw-in rates take to leave WM-152's shared balance half out: a won contest's
 * × p₀ / p and a lost contest's × (1 − p₀) / (1 − p), with p the contest's keep probability and p₀ the same with the half
 * at weight WM174.shared and the league level WM174.level for the rest; [1, 1] when shared is 1.
 */
export function throwFactors(m: MatchState, i: number, j: number): [number, number] {
  if ((WM174.shared as number) === 1) return [1, 1]
  const p = keepP(m, i, j), p0 = keepP(m, i, j, WM174.shared)
  return [p0 / p, (1 - p0) / (1 - p)]
}

/** Harness counts: a possession is the actions of one side in a row; its keeper's spells are its runs of goalkeeper-state actions. */
function possession(m: MatchState, s: 0 | 1, gk: boolean) {
  if (s !== m.poss) {
    if (m.possGk) cnt(m, `gkPossession${Math.min(4, m.possGk)}`)
    m.poss = s; m.possGk = 0; m.gkRun = 0
  }
  if (!gk) { m.gkRun = 0; return }
  if (!m.gkRun++) { m.possGk++; cnt(m, 'gkSpells') } else cnt(m, `gkSpellAction${Math.min(5, m.gkRun)}`)
}

/**
 * WM-152, WM-153, WM-212: one contest, then a restart, a chance or a move, or the ball changes side; then the passes and take-ons of
 * the side that had the ball, from their own stream, and the statistics after the action in the match's log.
 */
export function action(m: MatchState) {
  const s = m.ball, zz = m.zone, S = m.sides[s], shots = S.shots
  if (m.trace) openAct(m)
  const brk = m.brk; m.brk = null
  const playBrk = brk && !m.restart && !m.pend && m.thrown < 0 && brk.side === m.ball && brk.zone === m.zone && brk.acts === m.acts ? brk : null
  m.ci = m.cj = -1; m.restart = false
  play(m, playBrk)
  playStats(m, s, zz, m.ci, m.cj, m.ball !== s && S.shots === shots)
  m.log.push(m.minute, m.plus, ...statValues(m.sides[0]), ...statValues(m.sides[1]))
  if (m.xa) { endPart(m, m.xa, m.ball, m.zone); m.xa = null }
}

// ── the followed match's record: no draw, no count, nothing the result-only path reads ─────────────
/** The shown rating of every clone that took the pitch, at the start of an action or a part of it. */
function halves(m: MatchState): Map<MatchClone, number> {
  const h = new Map<MatchClone, number>()
  for (const S of m.sides) for (const a of S.apps) h.set(a, halfRating(a.rating))
  return h
}
/** An event of the followed match, during or after the action being played (place −1 before the minute's first). */
export function ev(m: MatchState, kind: MatchEventKind, s: 0 | 1, zone: number, a: MatchClone | null, b: MatchClone | null,
  extra: Partial<MatchEvent> = {}): MatchEvent {
  const e: MatchEvent = { minute: m.minute, plus: m.plus, act: false, place: m.place - 1, kind, side: SIDE[s], zone, cloneId: a?.id ?? null, otherId: b?.id ?? null, ...extra }
  m.trace!.push(e)
  return e
}
const SET_PIECE = [undefined, 'free-kick', 'penalty', 'corner', 'goal-kick'] as const
/** The record of the action about to be played: its place, side and zone, and the set piece or restart it plays. */
function openAct(m: MatchState) {
  const x: MatchEvent = { minute: m.minute, plus: m.plus, act: true, place: m.place++, kind: '' as ActionEnd, side: SIDE[m.ball], zone: m.zone, cloneId: null, otherId: null }
  x.mentality = [mentalityLevel(m, 0), mentalityLevel(m, 1)]
  const r = m.xr
  if (m.pend) x.setPiece = SET_PIECE[m.pend]
  else if (r) { x.setPiece = r.sp; if (r.t && m.sides[r.t.side].xi[r.t.i] === r.t) x.takerId = r.t.id }
  m.xr = null; m.xa = x; m.xh = halves(m)
}
/** The end of an action or of a part of it: the side and zone it ends with, the score, the changed ratings and the statistics. */
function endPart(m: MatchState, x: MatchEvent, s: 0 | 1, zone: number) {
  if (!x.kind) x.kind = SIDE[s] === x.side ? 'keep' : 'lost'
  if (x.setPiece && x.takerId === undefined) x.takerId = x.cloneId
  x.toSide = SIDE[s]; x.toZone = zone
  x.score = [m.sides[0].goals, m.sides[1].goals]
  const ratings: [CloneId, number][] = []
  for (const S of m.sides) for (const a of S.apps) { const h = halfRating(a.rating); if (m.xh!.get(a) !== h) ratings.push([a.id, h]) }
  x.ratings = ratings
  x.stats = [statValues(m.sides[0]), statValues(m.sides[1])]
  if (x.kind === 'lost' && x.otherId !== null && (x.cause === undefined || x.cause === 'duel')) x.slide = slides(m, x, x.otherId)
  m.trace!.push(x)
}
/**
 * Whether the clone who wins a ball lost in a duel, or at a restart with no cause, wins it with a slide,
 * true with probability sliding / (sliding + tackling) of his. The draw is the first of a stream keyed by the match, the minute and the
 * part's place, so no other draw of the match moves; only the followed match's record draws it, and the view carries the yes or no alone (P3).
 */
function slides(m: MatchState, x: MatchEvent, id: CloneId): boolean {
  const cur = m.ctx.derived.clones.get(id)?.current
  if (!cur) return false
  const sl = cur[ATTR_INDEX.sliding], tk = cur[ATTR_INDEX.tackling]
  const key = matchKey(m.ctx.competition, m.ctx.fixture.index)
  return stream(m.ctx.seed, 'slide', m.ctx.season, key, x.minute, x.plus, x.place).next() < sl / Math.max(1, sl + tk)
}
/** WM-197: a shot off the woodwork ends its part of the action; the rebound struck at once, or the restart, is the next part. */
function splitAct(m: MatchState, s: 0 | 1, zone: number, rebound: boolean) {
  endPart(m, m.xa!, s, zone)
  m.xa = { minute: m.minute, plus: m.plus, act: true, place: m.place++, kind: '' as ActionEnd, side: SIDE[s], zone, cloneId: null, otherId: null,
    mentality: [mentalityLevel(m, 0), mentalityLevel(m, 1)],   // WM-300: the levels in play at the part's start, as openAct records them
    ...(rebound ? { rebound: true } : { afterWoodwork: true }) }
  m.xh = halves(m)
}
/** what follows a shot off the woodwork (WM-197) or the wall (WM-170), in the followed match's record alone. */
const follows = (m: MatchState, k: NonNullable<MatchEvent['restart']>) => { if (m.xa) m.xa.restart = k }
/** WM-197: the restart after the woodwork as a part of its own: side s has the ball in its zone, its clone a (by default one covering the zone, by the minute, with no draw) against b of the other side. */
function after(m: MatchState, k: 'throw-in' | 'offside' | 'foul', s: 0 | 1, zone: number, a = covering(m, s, zone), b = covering(m, other(s), FACE[zone])) {
  if (!m.xa) return
  follows(m, k); splitAct(m, s, zone, false)
  m.xa.cloneId = a?.id ?? null; m.xa.otherId = b?.id ?? null
}
const covering = (m: MatchState, s: 0 | 1, zone: number): MatchClone | null => { const S = m.sides[s], c = S.cover[zone]; return c.length ? S.xi[c[m.minute % c.length]] : null }
/** The action's outcome, unless an earlier step of it set one. */
const ends = (m: MatchState, k: ActionEnd) => { if (m.xa && !m.xa.kind) m.xa.kind = k }
const INJURY = { injContact: 'contact', injFoul: 'foul', injNoContact: 'non-contact' } as const
/** WM-187: the next action is side s's goal kick. */
function goalKickNext(m: MatchState, s: 0 | 1) {
  cnt(m, 'goalKicks'); m.pend = 4; m.dead = true   // and at a goal kick
  if (m.trace) { ends(m, 'goal-kick'); ev(m, 'goal-kick', s, GKZ, m.sides[s].xi[gkPlace(m.sides[s])], null) }
}

/** WM-152, WM-153, WM-302, WM-303: one contest, then a restart, a chance or a move, or the ball changes side; a break instead of the contest. */
function play(m: MatchState, brk: MatchState['brk'] = null) {
  const s = m.ball, S = m.sides[s], O = m.sides[1 - s], zz = m.zone, rng = m.rng
  S.held++; m.lossAge++; m.acts++
  const thrown = m.thrown === s, pp = m.passer?.side === s ? m.passer : null, pc = m.passCls
  m.thrown = -1; m.passer = null
  possession(m, s, zz === GKZ)
  if (brk) { playBreak(m, brk); return }
  if (m.pend) { const k = m.pend; m.pend = 0; if (setPiece(m, k)) return }
  if (zz === GKZ) { if (pp) cnt(m, `passTo-${pc}-GK`); keeperBall(m, S); return }   // WM-196
  const dS = mentalityLevel(m, s) - 3
  const cz = S.cover[zz], fz = FACE[zz], co = O.cover[fz]
  const i = cz.length === 1 ? cz[0] : cz[(rng.next() * cz.length) | 0], j = co.length === 1 ? co[0] : co[(rng.next() * co.length) | 0]
  m.ci = i; m.cj = j
  if (m.xa) { m.xa.cloneId = S.xi[i]!.id; m.xa.otherId = O.xi[j]!.id }
  const l = ZLINE[zz], base = KEEP[l]
  const a = S.xi[i]!, b = O.xi[j]!, won = rng.next() < keepP(m, i, j)   // WM-207, WM-55
  if (pp) cnt(m, `passTo-${pc}-${pp === a ? 'self' : classOf(a)}`)   // harness counts: who has the ball after a move
  if (rng.next() < WM178.q * a.cm) hurtLater(m, s, a, 'injContact')   // WM-178: each of the two clones of the contest
  if (rng.next() < WM178.q * b.cm) hurtLater(m, other(s), b, 'injContact')
  const [g, f] = throwFactors(m, i, j)
  let u = rng.next()
  if (won) {
    const gain = WM68.duel * (1 - base); a.rating += gain; b.rating -= gain
    const [pf, pt, pk] = wonRates(l, b.foulMult, b.yc ? b.holdMult : null, 1 + WM300.corner * dS, g)   // WM-300's corners, WM-174: the throw-in's factor
    if (u < pf) { foul(m, other(s), b, a, zz); return }   // WM-168: the facing clone fouls the clone in control
    if (u < pt) { throwIn(m, s, zz, true); return }               // WM-174
    if (u < pk) { corner(m, s, ZLANE[zz]); return }               // WM-175
    const sp = chanceP(zz, m.tempo * S.gm * (1 + WM300.own * dS), clockFactor(m.minute, m.plus), O.goals - S.goals, S.det, l === 4 ? attrTerm(m, a, 'flair') : 0, S.men - O.men)
      * (m.acts === m.koAct && s === m.koSide && zz === KICK_OFF_ZONE ? WM157.first : 1)   // WM-157: the kick-off's first action
    if (sp > 0 && rng.next() < sp) {
      if (l === 3) {   // WM-177: a long-range chance
        const k = pickBy(m, S, WM177.role, 'longShots', -1, ZLANE[zz], WM177.scale)
        cnt(m, 'longShots'); cnt(m, `longShots${S.xi[k]!.role}`)
        finish(m, s, k, i, zz, sigmoid(WM177.c + attrTerm(m, S.xi[k]!, 'longShots') + S.lf[k] - keeperTerm(O)), WM177.onTarget, 'long')
      } else if (ZLANE[zz] !== 1 && rng.next() < WM184.header * (1 + WM300.header * dS)) {   // WM-184: a cross from a wide lane ends in a header
        const k = pickShooter(m, S, zz, i), sh = S.xi[k]!
        cnt(m, 'headers'); cnt(m, 'headersOpen'); cnt(m, `headersOpen${sh.role}`)
        finish(m, s, k, i, zz, goalP(zz, headerTerm(m, sh), S.lf[k], keeperTerm(O), S.beat[zz], ZLINE[zz] === 5 ? WM184.lift : 0), WM155.onTarget, 'header', true)
      } else {   // WM-155
        const k = pickShooter(m, S, zz), g = gkPlace(O)
        if (ZLINE[zz] === 5 && O.xi[g] && counterStream(m).next() < oneOnOneP(mentalityLevel(m, other(s)) - 3)) oneOnOne(m, s, k, i, zz)
        else finish(m, s, k, i, zz, goalP(zz, S.fin[k], S.lf[k], keeperTerm(O), S.beat[zz]), WM155.onTarget, 'open')
      }
      return
    }
    passBall(m, s, zz, i, j)   // WM-205…WM-208, WM-211
  } else {
    const loss = WM68.duel * base; a.rating -= loss; b.rating += loss
    const centre = ZLANE[zz] === 1
    const [pf, po, pt, pk, pg] = lostRates(l, a.foulMult, a.yc ? a.holdMult : null, centre, f)   // WM-174: the throw-in's factor
    cnt(m, `laneLost${l}-${centre ? 'c' : 'w'}`)   // WM-174, WM-209: a lost contest by its lane
    if (u < pf) { foul(m, s, a, b, FACE[zz]); return }                      // WM-168: the clone in control fouls the facing clone
    if (u < po && thrown) { cnt(m, 'offsideAfterThrow'); u = Infinity }           // WM-176: no offside from a throw-in; the ball is lost in play
    if (u < po) { offside(m, s, zz, i); return }                            // WM-176
    if (u < pg) lossCause(m, s, l, i, j, true, u < pt ? (centre ? 'centre' : 'wide') : undefined)   // WM-209 (C2): the ball goes out off the side, a throw-in from C2 centre or C2 wide
    if (u < pt) { cnt(m, `laneOut${l}-${centre ? 'c' : 'w'}`); throwIn(m, other(s), zz, false); return }   // WM-174, WM-209: a throw-in by its lane
    if (u < pk) { corner(m, other(s), ZLANE[fz]); return }          // WM-175
    if (u < pg) { m.ball = other(s); m.zone = GKZ; goalKickNext(m, m.ball); return }   // WM-187: the next action is the goal kick
    lossCause(m, s, l, i, j, false)                                         // WM-209 (C1): the ball is lost in play
    m.ball = other(s)
    const lost = PRIORS.lostLine[l]   // WM-153: the facing lane, the line from the table
    let v = rng.next(), nl = 0
    while (nl < 5 && v >= lost[nl]) v -= lost[nl++]
    m.zone = nl === 0 ? GKZ : (nl - 1) * 3 + ZLANE[fz]
    if (l >= 3) {   // WM-302: a break may start
      const brkV = breakV(m, s, l)
      const sRatio = composite(m.ctx.derived, O.xi[j]!.id, 'pass') / m.ctx.means.pass
      if (counterStream(m).next() < breakP(l, mentalityLevel(m, s) - 3, brkV, sRatio)) {
        O.counters++; cnt(m, 'breaks')
        m.brk = { side: other(s), zone: m.zone, acts: m.acts, v: brkV, winner: j }
        if (m.trace) ev(m, 'counter', other(s), m.zone, O.xi[j], null)
      }
    }
    if (l <= 2) { m.lastLoss = a; m.lossAge = 0 }
  }
}

// ── the match's statistics ────────────────────────────────────────────────────────────────────
/** WM-212: the minute's stream of the passes and take-ons, so that drawing them moves no other draw of the match. */
const statsRng = (m: MatchState): Rng => (m.srng ??= stream(m.ctx.seed, 'stats', m.ctx.season, matchKey(m.ctx.competition, m.ctx.fixture.index), m.minute, m.plus))
const SHORT_LOGIT = logit(WM212.shortOk) + WM212.fit.short, LONG_LOGIT = logit(WM212.longOk) + WM212.fit.long
const TAKE_ON_LOGIT = logit(WM212.takeOnOk) + WM212.fit.takeOn
/** WM-212: the probability that a pass is completed, for the passer's ln(shortPassing or longPassing / mean) and the opponent's ln(anticipation / mean). */
export const passOkP = (long: boolean, own: number, opp: number): number => sigmoid((long ? LONG_LOGIT : SHORT_LOGIT) + own - opp)
/**
 * WM-212: the probability that a take-on is won, for the dribbler's ln(dribbling / mean) and the opponent's ln(tackling / mean), with
 * WM-221's term of the dribbler's side's team term.
 */
export const takeOnP = (own: number, opp: number, term = 0): number => sigmoid(TAKE_ON_LOGIT + WM221.takeOn * term + own - opp)
/** WM-221: the factor of a side's strength on WM-212's passes per minute of possession, for its WM-152 team term. */
export const passRateFactor = (term: number): number => WM221.scale * (1 + WM221.slope * Math.max(0, term))
/** WM-212: one of the listed indices drawn evenly from r; −1 with none. */
const evenlyBy = (r: Rng, xs: readonly number[]): number => (xs.length > 1 ? xs[(r.next() * xs.length) | 0] : xs.length ? xs[0] : -1)
/** WM-212: the dribbler of a take-on of side S, a clone on the pitch out of goal drawn in proportion to his dribbling; −1 with none. */
export function dribbler(r: Rng, S: SideState): number {
  let t = 0
  for (let i = 0; i < S.xi.length; i++) if (S.xi[i]) t += S.dw[i]
  if (!(t > 0)) return -1
  let u = r.next() * t, last = -1
  for (let i = 0; i < S.xi.length; i++) {
    if (!S.xi[i] || !S.dw[i]) continue
    last = i; u -= S.dw[i]
    if (u < 0) return i
  }
  return last
}

/**
 * WM-212: the passes and take-ons of side s on an action played from zone zz, drawn from the minute's stream of their own. The
 * passer is the contest's clone in control i and his opponent the facing clone j; with no contest, the keeper in the goalkeeper state
 * (no opponent) and otherwise clones covering the zone and the facing zone drawn evenly. Each take-on's dribbler is drawn in proportion
 * to his dribbling, his opponent evenly among the clones covering the zone facing his. On an action `lost`, the last pass or take-on
 * fails: a take-on with the share of take-ons among the action's events. The side's team term on the pitch sets WM-221's factor of its
 * passes and its term in each take-on.
 */
export function playStats(m: MatchState, s: 0 | 1, zz: number, i: number, j: number, lost: boolean) {
  const S = m.sides[s], O = m.sides[1 - s], r = statsRng(m)
  const term = S.to + S.tr
  const n = r.poisson((WM212.passes / WM153.actions) * WM207.passRate[tacticsOf(m, s).passingStyle - 1] * passRateFactor(term))
  const t = r.poisson(WM212.takeOns / WM153.actions)
  const lastTake = lost && n + t > 0 && (n === 0 || (t > 0 && r.next() < t / (n + t))), lastPass = lost && n > 0 && !lastTake
  if (n) {
    if (i < 0) {
      if (zz === GKZ) i = 0
      else { i = evenlyBy(r, S.cover[zz]); j = evenlyBy(r, O.cover[FACE[zz]]) }
    }
    const short = S.xi[i] ? S.sp[i] : 0, long = S.xi[i] ? S.lp[i] : 0, opp = j >= 0 && O.xi[j] ? O.an[j] : 0
    for (let k = 0; k < n; k++) {
      const isLong = r.next() < WM212.long
      S.passes++; if (isLong) S.longPasses++
      if (lastPass && k === n - 1) continue
      if (r.next() < passOkP(isLong, isLong ? long : short, opp)) { S.passesOk++; if (isLong) S.longPassesOk++ }
    }
  }
  for (let k = 0; k < t; k++) {
    const d = dribbler(r, S)
    if (d < 0) break
    const o = evenlyBy(r, O.cover[FACE[zoneOf(S.slots[d])]])
    S.takeOns++
    if (lastTake && k === t - 1) continue
    if (r.next() < takeOnP(S.dr[d], o >= 0 && O.xi[o] ? O.tk[o] : 0, term)) S.takeOnsWon++
  }
}

/** a side's statistics, in the order of the export. */
export const STATS = [
  'goals', 'shots', 'onTarget', 'offTarget', 'blocked', 'saves', 'woodwork', 'possession', 'passes', 'passesCompleted', 'longPasses',
  'longPassesCompleted', 'takeOns', 'takeOnsWon', 'corners', 'fouls', 'yellows', 'reds', 'offsides', 'counters',
] as const
export type StatKey = (typeof STATS)[number]
/** the numbers the log keeps an action: its minute, its added minute, the home side's STATS and the away side's. */
export const STAT_ROW = 2 + 2 * STATS.length
/** side S's statistics in STATS' order; possession is its actions with the ball, offTarget its shots neither on target nor blocked. */
const statValues = (S: SideState): number[] => [
  S.goals, S.shots, S.onTarget, S.shots - S.onTarget - S.blocked, S.blocked, S.saves, S.woodwork, S.held, S.passes, S.passesOk, S.longPasses,
  S.longPassesOk, S.takeOns, S.takeOnsWon, S.corners, S.fouls, S.yellows, S.reds, S.offsides, S.counters,
]
const record = (xs: readonly number[]): Record<StatKey, number> => Object.fromEntries(STATS.map((k, i) => [k, xs[i]])) as Record<StatKey, number>
/** side S's statistics now. */
export const sideStats = (S: SideState): Record<StatKey, number> => record(statValues(S))
/** the statistics after the match's action k (1 is the first; 0 the kick-off, all zero) and the minute it was played in. */
export function statsAfter(m: MatchState, k: number): { minute: number; plus: number; home: Record<StatKey, number>; away: Record<StatKey, number> } {
  if (k <= 0) { const zero = STATS.map(() => 0); return { minute: 0, plus: 0, home: record(zero), away: record(zero) } }
  const a = (k - 1) * STAT_ROW, h = a + 2, w = h + STATS.length
  if (a + STAT_ROW > m.log.length) throw new RangeError(`no action ${k}: ${m.log.length / STAT_ROW} played`)
  return { minute: m.log[a], plus: m.log[a + 1], home: record(m.log.slice(h, w)), away: record(m.log.slice(w, w + STATS.length)) }
}

/** WM-181: the added minutes of half h from its stoppages up to this minute (DEC-48). */
export function addedTime(stops: readonly number[], h: 0 | 1): number {
  const [s, k, i, g] = stops
  return Math.max(0, Math.round(WM181.b[h] + WM181.sub * s + WM181.card * k + WM181.injury * i + WM181.goal * g))
}

/**
 * Plays minute by minute up to minute `toMinute` and its added minute `toPlus` (all of a half's added time by default),
 * in the script's order within a minute: the kick-off of a half, live factors, the lean at its minutes, non-contact
 * injuries, AI substitutions at their minutes, three actions, and at 45' and 90' the half's added time (WM-157, WM-181).
 */
export function advanceMatch(m: MatchState, toMinute: number, toPlus = Infinity): void {
  while (m.part) playMinute(m)
  for (;;) {
    if (m.plus < m.pending && !(m.minute === toMinute && m.plus >= toPlus)) m.plus++
    else if (m.minute < toMinute) { m.minute++; m.plus = 0; m.pending = 0 }
    else break
    startMinute(m)
    do playMinute(m); while (m.part)
  }
}

/** The start of the minute on the clock: its own stream, the kick-off of a half, the live factors and the lean at its minutes. */
export function startMinute(m: MatchState): void {
  const t = m.minute
  m.elapsed++
  m.rng = stream(m.ctx.seed, 'match', m.ctx.season, matchKey(m.ctx.competition, m.ctx.fixture.index), t, m.plus)
  m.crng = null; m.wrng = null; m.srng = null; m.krng = null; m.place = 0
  if (!m.plus && (t === WM157.kickOffs[1] || t === WM157.kickOffs[2] || t === WM157.kickOffs[3])) {
    makeCalled(m)   // the interval is a stoppage of play
    kickOff(m, t === WM157.kickOffs[2] ? 0 : 1); m.pend = 0   // the away side kicks off at 46 and 106, the home side at 91
    if (m.trace) ev(m, t === WM157.kickOffs[1] ? 'second-half' : t === WM157.kickOffs[2] ? 'extra-time' : 'extra-second', m.ball, m.zone, null, null)
  }
  tick(m)
  if (!m.plus && (WM154.minutes as readonly number[]).includes(t)) lean(m)
}

/**
 * Plays the rest of the minute: non-contact injuries, AI substitutions at their minutes, three actions, and at 45' and 90' the added
 * time. In a followed match it plays only up to the user's injury or sending-off, and a later call plays on from there.
 */
export function playMinute(m: MatchState): void {
  const t = m.minute
  if (!m.part) {
    noContact(m); leaveNow(m); stoppage(m)
    m.part = 1
    if (m.held.length) return   // WM-160: a user's clone hurt at the minute's start stops the followed match before its first action
  }
  if (m.part === 1 && !m.plus && t >= WM162.earliest && (t - WM162.from) % WM162.every === 0) aiSubs(m)
  while (m.part <= WM153.actions) {
    action(m); leaveNow(m); stoppage(m)
    m.part++
    // WM-160: a user's clone hurt or sent off in the action stops the followed match right after it; the minute's other
    // actions are played at the restart, on the same stream
    if (m.held.length && m.part <= WM153.actions) return
  }
  m.part = 0
  if (!m.plus && (t === 45 || t === 90)) {
    const h = t === 45 ? 0 : 1; m.pending = m.added[h] = addedTime(m.stops[h], h)
    if (m.trace) ev(m, 'added-time', 0, KICK_OFF_ZONE, null, null, { minutes: m.pending })
  }
}

/** The kick-off: the tempo, then each side's starters in lineup order draw their ε; the captains, team terms, live factors and lean. */
export function openMatch(ctx: MatchContext): MatchState {
  const m: MatchState = {
    ctx, minute: 0, plus: 0, pending: 0, elapsed: 0, ball: 0, zone: KICK_OFF_ZONE, edge: ctx.neutral ? 0 : WM152.edge, tempo: 1,
    rng: stream(ctx.seed, 'match', ctx.season, matchKey(ctx.competition, ctx.fixture.index), 0), crng: null, wrng: null, srng: null, krng: null, brk: null, ooPen: null, brkOo: false, ci: -1, cj: -1, log: [],
    sides: [] as unknown as MatchState['sides'],
    lastLoss: null, lossAge: 9, added: [0, 0], stops: [[0, 0, 0, 0], [0, 0, 0, 0]], out: [], pend: 0,
    goals: [], cards: [], subs: [], injured: [], counts: {}, shootout: false,
    acts: 0, koAct: 1, koSide: 0, thrown: -1, passer: null, passCls: 'GK', poss: -1, possGk: 0, gkRun: 0,
    trace: null, xa: null, xr: null, xh: null, place: 0, user: -1, held: [], part: 0, dead: false, restart: false,
  }
  cnt(m, 'kickOffs')
  m.tempo = exp(WM156.tempo * m.rng.normal())
  const clubs = [ctx.fixture.homeId, ctx.fixture.awayId] as const
  const gm = goalMultipliers(ctx.home.tactics, ctx.home.fit ?? NEUTRAL_FIT, ctx.away.tactics, ctx.away.fit ?? NEUTRAL_FIT)   // WM-55, WM-56
  ;([ctx.home, ctx.away] as const).forEach((side, s) => {
    const slots = [...slotsOf(side.lineup)], n = slots.length, cv = coverOf(slots.map(() => true), slots)
    const S: SideState = {
      clubId: clubs[s], slots, xi: Array(n).fill(null), apps: [], ai: side.ai, mentAi: side.aiMentality ?? side.ai, autoSubs: side.autoSubs ?? side.ai, subs: 0, bench: [...side.bench], takers: side.takers,
      on: new Float64Array(n), off: new Float64Array(n), fin: new Float64Array(n), sw: new Float64Array(n), lf: new Float64Array(n), fr: new Float64Array(n),
      E: new Float64Array(GKZ + 1).fill(1), beat: new Float64Array(GKZ + 1), gain: 0, cover: cv.cover, steps: cv.steps,
      goals: 0, shots: 0, onTarget: 0, woodwork: 0, held: 0, men: n,
      kP: pressingLoad(side.tactics.pressing), gm: s ? gm.opp : gm.own, im: injuryMultiplier(side.tactics), to: 0, tr: 0, cap: -1, lead: 0, caps: [...(side.lineup.captains ?? [])], coach: side.coach ?? 0, cardMult: side.cardMult ?? 1, readMult: side.readMult ?? 1, subFrom: side.subFrom ?? WM162.from, det: 0,
      z: Object.fromEntries(COMPOSITES.map((c) => [c, new Float64Array(n)])) as SideState['z'],
      zc: sideCentre(ctx.derived, ctx.means, side.lineup),
      sp: new Float64Array(n), lp: new Float64Array(n), an: new Float64Array(n), dr: new Float64Array(n), tk: new Float64Array(n), dw: new Float64Array(n),
      blocked: 0, saves: 0, corners: 0, fouls: 0, yellows: 0, reds: 0, offsides: 0,
      passes: 0, passesOk: 0, longPasses: 0, longPassesOk: 0, takeOns: 0, takeOnsWon: 0, counters: 0, tac: side.tactics, waits: false, called: [],
    }
    m.sides[s] = S
    slots.forEach((slot, i) => enter(m, s as 0 | 1, i, side.lineup.starters[i], slot, true))
    setCaptain(m, S, lineupCaptain(ctx.derived, side.lineup))
    team(m, S)
  })
  tick(m); lean(m)
  return m
}

/** WM-180: the bench a lineup takes to the match: the user's named bench, else benchChoice's. */
export const benchOf = (world: World, d: Derived, clubId: ClubId, lineup: Lineup, competition: Competition): CloneId[] =>
  lineup.bench ? [...lineup.bench] : benchChoice(world, d, clubId, lineup, competition)
/** WM-173: the user's takers for a match side; AI clubs keep none. */
export const takersOf = (world: World, clubId: ClubId): { takers?: Takers } => {
  const t = world.clubs[clubId].takers
  return t ? { takers: { penalty: [...t.penalty], freeKick: [...t.freeKick], corner: [...t.corner] } } : {}
}

/** WM-180: `ids` by main position, from the goalkeeper forward; clones of one position keep their order. */
function byPosition(world: World, ids: readonly CloneId[]): CloneId[] {
  const at = (id: CloneId) => 100 * 'PDMF'.indexOf(world.clones[id].role) + SLOT_INDEX[world.clones[id].mainPosition]
  return [...ids].sort((a, b) => at(a) - at(b))
}
/** WM-180: the automatic bench, benchChoice's clones listed by position. */
export const pickBench = (world: World, d: Derived, clubId: ClubId, lineup: Lineup, competition: Competition): CloneId[] =>
  byPosition(world, benchChoice(world, d, clubId, lineup, competition))

/** WM-180 (DEC-48): a reserve goalkeeper, then the best D, M and F in a slot of the formation, then the 3 best others, by slot value × condition. */
function benchChoice(world: World, d: Derived, clubId: ClubId, lineup: Lineup, competition: Competition): CloneId[] {
  const used = new Set(lineup.starters), slots = slotsOf(lineup).filter((s) => s !== 'GK')
  const pool = clonesOfClub(world, clubId).filter((c) => c.clubId === clubId && ageOf(c, world.season) >= WM39.eligibleAge
    && c.injuredFor === 0 && !isSuspended(c, competition) && !used.has(c.id)).sort((a, b) => a.id - b.id)
  const out: CloneId[] = []
  const cond = (c: Clone) => conditionFactor(c.condition)
  const value = (c: Clone) => { let v = 0; for (const s of slots) v = Math.max(v, slotValue(d, c.id, s)); return v * cond(c) }
  const take = (ok: (c: Clone) => boolean, v: (c: Clone) => number) => {
    let best: Clone | null = null, bv = -1
    for (const c of pool) if (!out.includes(c.id) && ok(c)) { const x = v(c); if (x > bv) { bv = x; best = c } }
    if (best) out.push(best.id)
    return best !== null
  }
  take((c) => c.role === 'P', (c) => slotValue(d, c.id, 'GK') * cond(c))
  for (const r of ['D', 'M', 'F'] as const) take((c) => c.role === r, value)
  while (out.length < WM180.bench && take(() => true, value));
  return out
}

/**
 * WM-194: the user's captains by place from `places` (the club's stored places, or the held list when none is stored): each
 * place's clone when he starts; else the held captain at that place when he starts and has no own place; remaining places are
 * completed in bestCaptains' order. Never a duplicate, and a clone who stands in does not displace a captain who has his own
 * place and starts.
 */
export function captainSlots(d: Derived, places: readonly (CloneId | undefined)[], held: readonly CloneId[], starters: readonly CloneId[]): (CloneId | undefined)[] {
  const xi = new Set(starters), slots: (CloneId | undefined)[] = Array.from({ length: WM194.list }), used = new Set<CloneId>()
  for (let i = 0; i < WM194.list; i++) {
    const id = places[i]
    if (id !== undefined && xi.has(id) && !used.has(id)) { slots[i] = id; used.add(id) }
  }
  for (let i = 0; i < WM194.list; i++) {
    if (slots[i] !== undefined) continue
    const id = held[i]
    if (id === undefined || !xi.has(id) || used.has(id) || places.includes(id)) continue
    slots[i] = id; used.add(id)
  }
  for (const id of bestCaptains(d, starters)) {
    if (used.has(id)) continue
    const i = slots.indexOf(undefined)
    if (i < 0) break
    slots[i] = id; used.add(id)
  }
  return slots
}

/**
 * WM-24: the user's held lineup made full. A starter who cannot play gives his slot to fillLineup's choice; the bench keeps its
 * clones who can sit there and is completed in benchChoice's order to 7, a bench held by position staying so; the captains
 * follow WM-194's places, a captain left out of the eleven keeping his place.
 */
export function keptLineup(world: World, d: Derived, clubId: ClubId, held: Lineup, competition: Competition): Lineup {
  const lineup = fillLineup(world, d, clubId, held, competition, 'user')   // WM-39: the user's academy clones keep their places
  const xi = new Set(lineup.starters)
  const bench = (lineup.bench ?? []).filter((id) => !xi.has(id))
  const bad = new Set(benchProblemsOf(world, clubId, { ...lineup, bench }, competition, 'user'))
  const kept = bench.filter((_, i) => !bad.has(i))
  for (const id of benchChoice(world, d, clubId, { formation: lineup.formation, starters: lineup.starters }, competition)) {
    if (kept.length >= WM180.bench) break
    if (!kept.includes(id)) kept.push(id)
  }
  const had = (held.bench ?? []).filter((id) => world.clones[id])
  const inOrder = byPosition(world, had).every((id, i) => id === had[i])
  const places = (world.clubs[clubId].captainPlaces ?? held.captains ?? []).slice(0, WM194.list)
  const caps = captainSlots(d, places, held.captains ?? [], lineup.starters).filter((id): id is CloneId => id !== undefined)
  return { formation: lineup.formation, starters: lineup.starters, captains: caps, bench: inOrder ? byPosition(world, kept) : kept }
}

/**
 * WM-194: the user's captain places kept with the club while they differ from the lineup's captains: the previous places (or
 * the held captains) without clones no longer at the club, the place of such a clone going to who stands there now.
 */
export function keepCaptainPlaces(world: World, clubId: ClubId, held: Lineup, next: Lineup): void {
  const c = world.clubs[clubId], caps = next.captains ?? []
  const previous = c.captainPlaces ?? held.captains ?? []
  const places: CloneId[] = []
  for (let i = 0; i < WM194.list; i++) {
    const id = previous[i]
    const place = id !== undefined && world.clones[id]?.clubId === clubId ? id : caps[i]
    if (place !== undefined) places.push(place)
  }
  if (places.length > 0 && JSON.stringify(places) !== JSON.stringify(caps)) c.captainPlaces = places
  else delete c.captainPlaces
}

/** WM-173: each takers' list keeps its clones of the club and is completed in bestTakers' order to 3. */
export function keptTakers(world: World, d: Derived, clubId: ClubId, lineup: Lineup, had: Takers | undefined): Takers {
  const best = bestTakers(d, lineup)
  const out = {} as Takers
  for (const kind of ['penalty', 'freeKick', 'corner'] as const) {
    const list = (had?.[kind] ?? []).filter((id) => world.clones[id]?.clubId === clubId).slice(0, WM173.list)
    for (const id of best[kind]) if (list.length < WM173.list && !list.includes(id)) list.push(id)
    out[kind] = list
  }
  return out
}
