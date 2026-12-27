// How a clone judges a move (WM-97): the parts of his score, the chance he joins and the wage he accepts.
import { ageOf } from '../ageing.ts'
import { WM18, WM34, WM91, WM96, WM97, WM109 } from '../constants.ts'
import { ambitionZ } from '../contracts.ts'
import type { Derived } from '../derived.ts'
import { divisionOf, divisionTier, matchdayOf } from '../fixtures.ts'
import type { ClubId } from '../ids.ts'
import { ownerOf } from '../loans.ts'
import { exp, ln, sqrt } from '../math.ts'
import { preContractCrowd } from '../pending.ts'
import { slotValue } from '../strength.ts'
import type { Clone, Negotiation, World } from '../types.ts'
import { wouldStart, type MarketDay } from './market.ts'

/** WM-97: the main reason of a clone's refusal, the part of his score that weighed most against the move. */
export type Refusal = 'place' | 'level' | 'wage' | 'stay'

const ageWeight = (age: number, w: { young: number; old: number; youngW: number; oldW: number }) => (age <= w.young ? w.youngW : age >= w.old ? w.oldW : 1)
/** WM-97: the level's age weight, linear between `WM97.levelAge.at` and `WM97.levelAge.w`, flat outside. */
const levelWeight = (age: number): number => {
  const { at, w } = WM97.levelAge
  if (age <= at[0]) return w[0]
  if (age >= at[at.length - 1]) return w[w.length - 1]
  for (let i = 1; i < at.length; i++) {
    if (age <= at[i]) return w[i - 1] + ((age - at[i - 1]) / (at[i] - at[i - 1])) * (w[i] - w[i - 1])
  }
  return w[w.length - 1]
}
/** WM-109: the age points of the buyer's age term, linear between `WM109.buyAge.at` and `WM109.buyAge.points`, flat outside. */
const buyAgePoint = (age: number): number => {
  const { at, points } = WM109.buyAge
  if (age <= at[0]) return points[0]
  if (age >= at[at.length - 1]) return points[points.length - 1]
  for (let i = 1; i < at.length; i++) {
    if (age <= at[i]) return points[i - 1] + ((age - at[i - 1]) / (at[i] - at[i - 1])) * (points[i] - points[i - 1])
  }
  return points[points.length - 1]
}
/**
 * WM-109: the age term a buyer stronger than a clone's club reads on his gain in needs (3) and (4): 0 for a free agent, a
 * buyer no stronger than his club (λ = ln O + ln Rs of the current lineups, day.level) or either club without a lineup; else the
 * age's `WM109.buyAge.points` × clamp((λ buyer − λ owner) / per, 0, 1). The constant is read at each call.
 */
export function buyAge(world: World, day: MarketDay, k: ClubId, x: Clone): number {
  const owner = ownerOf(x)
  if (owner === null || x.clubId === null) return 0
  const point = buyAgePoint(ageOf(x, world.season))
  if (point === 0) return 0
  const lk = day.level(k), lo = day.level(owner)
  if (lk === null || lo === null || lk <= lo) return 0
  const { per } = WM109.buyAge
  return point * Math.min(1, Math.max(0, (lk - lo) / per))
}
/** WM-97: a clone's place at club `k`, his own or a buyer's: a starter 2, a slot's bench cover 1, otherwise 0. */
export function placeAt(d: Derived, day: MarketDay, k: ClubId, c: Clone): number {
  if (c.clubId === k) return day.lineup(k)?.starters.includes(c.id) ? 2 : day.covers(k)?.has(c.id) ? 1 : 0
  const lineup = day.lineup(k)
  if (!lineup || wouldStart(d, c, lineup)) return 2
  const slots = WM18.formations[lineup.formation], cover = day.coverValues(k)!
  return slots.some((slot, i) => slotValue(d, c.id, slot) > cover[i]) ? 1 : 0
}

/**
 * WM-97: the wage term of an offer `wageK` for clone `c` against his present wage, clamped to ±WM97.wageCap; WM97.wageCap
 * when he has no paid contract.
 */
const wageTerm = (c: Clone, wageK: number): number =>
  c.contract && c.contract.wageK > 0 ? Math.min(WM97.wageCap, Math.max(-WM97.wageCap, ln(wageK / c.contract.wageK))) : WM97.wageCap

/** WM-97: the place part of a clone's score, for his place `there` at the club against `now` at his own, `amb` his ambition's weight. */
const placePart = (age: number, amb: number, there: number, now: number): number => amb * ageWeight(age, WM97.placeAge) * (there - now)

/**
 * WM-97: how idle clone `c` is, 0 to 1: clamp(1 − his starts share / `WM97.idle.share`, 0, 1), the share over the matchdays
 * played this season once `WM97.idle.fromMatchday` are (19 in the winter window; a matchday as `unsettled` counts it), else the
 * last season's over 38 when `world.season > 1`; 0 with nothing to read (season 1 before `fromMatchday`), for a free agent, for a
 * clone on loan and for one who joined this season.
 */
export function idleOf(world: World, c: Clone): number {
  if (c.clubId === null || c.loan !== undefined || c.joinedSeason === world.season) return 0
  const p = world.phase
  const now = p.kind === 'winter-window' ? WM91.winterAfterMatchday : matchdayOf(p) ?? 0
  const { share, fromMatchday } = WM97.idle
  const rate = now >= fromMatchday ? c.seasonStats.starts / now : world.season > 1 ? c.lastSeason.starts / WM34.matchdays : null
  return rate === null ? 0 : Math.min(1, Math.max(0, 1 - rate / share))
}

/**
 * WM-273: the place and past parts of moveParts at z = 0 for a clone at a club, without the level and the wage, which a
 * loan's chance does not read; his place at his owner counts × (1 − idle) when `ownerPlace` is not given (WM-97).
 */
export function loanParts(world: World, d: Derived, day: MarketDay, k: ClubId, c: Clone, ownerPlace?: number): { place: number; past: number } {
  const idle = idleOf(world, c)
  const now = ownerPlace ?? placeAt(d, day, ownerOf(c)!, c) * (1 - idle)
  return { place: placePart(ageOf(c, world.season), WM97.weight, placeAt(d, day, k, c), now), past: day.played(k, c) ? WM97.past : 0 }
}

/**
 * WM-97: the parts of clone `c`'s score of a move to club `k` that every club sees, with z(ambition) `z` (0 in a club's
 * view): place, level (popularity, the two lineups' λ and the two divisions' tiers), wage with the move's cost, and past, at a
 * club his legend played for. `ownerPlace`, when given, stands for his place at his own club (a loan reads 0 for a
 * clone on that club's loan list, WM-273). WM-92: his own club is his owner while he is on loan, and his place there is the
 * one he would take in its lineup.
 */
export function moveParts(world: World, d: Derived, day: MarketDay, k: ClubId, c: Clone, z: number, ownerPlace?: number): { place: number; level: number; wage: number; past: number } {
  const age = ageOf(c, world.season), amb = WM97.weight * Math.min(2, Math.max(0, 1 + z))
  const demandK = day.demand(c.id).wageK, past = day.played(k, c) ? WM97.past : 0
  if (c.clubId === null) {
    return { place: amb * ageWeight(age, WM97.placeAge) * placeAt(d, day, k, c), level: 0, wage: WM97.free, past }
  }
  const own = ownerOf(c)!, idle = idleOf(world, c)
  const now = ownerPlace ?? placeAt(d, day, own, c) * (1 - idle), there = placeAt(d, day, k, c)
  const pop = (world.clubs[k].popularity - world.clubs[own].popularity) / WM97.levelPer
  const lk = day.level(k), lc = day.level(own)
  const str = lk !== null && lc !== null ? (lk - lc) / WM97.strengthPer : 0
  const div = WM97.division * (divisionTier(world, divisionOf(world, own)) - divisionTier(world, divisionOf(world, k)))
  const wage = wageTerm(c, demandK), level = amb * levelWeight(age) * (pop + str + div)
  return {
    place: placePart(age, amb, there, now),
    level: level < 0 ? level * (1 - WM97.idle.level * idle) : level,
    wage: ageWeight(age, WM97.wageAge) * wage + WM97.move,
    past,
  }
}

/**
 * WM-97: the clone's score of the move in `n` with `wageK` agreed in place of his demand: S plus the age-weighted
 * change of the wage term from his demand to the agreed wage, so the wage a club agreed counts in his choice (WM-97).
 * WM-253: a pre-contract's falls with those the club has signed.
 */
export function agreedScore(world: World, n: Negotiation, wageK: number): number {
  const c = world.clones[n.cloneId], t = n.terms!
  return n.hidden.score! + ageWeight(ageOf(c, world.season), WM97.wageAge) * (wageTerm(c, wageK) - wageTerm(c, t.demandWageK))
    - (n.kind === 'pre-contract' ? preContractCrowd(world, n.buyerId) : 0)
}

/** The standard normal distribution function (Abramowitz and Stegun 7.1.26 on erf). */
export function phi(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2)
  const e = 1 - t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * exp(-(x * x) / 2)
  return x >= 0 ? (1 + e) / 2 : (1 - e) / 2
}

/**
 * WM-97, WM-109: the chance club `k` gives that clone `c` joins it, from what it sees: his score at the mean ambition with
 * no taste, against the spread of the ambition on place and level and of the two tastes.
 */
export function joinChance(world: World, d: Derived, day: MarketDay, k: ClubId, c: Clone, time = 0): number {
  const p = moveParts(world, d, day, k, c, 0)
  const amb = WM97.ambSd * (p.place + p.level)
  const sd = sqrt(WM97.tasteSeason * WM97.tasteSeason + WM97.tasteTalks * WM97.tasteTalks + amb * amb)
  return phi((p.place + p.level + p.wage + p.past + time - WM97.refuseBelow) / sd)   // `time`, a pre-contract's time term (WM-253)
}

/**
 * WM-97: clone `c`'s score of a move to club `k` with his own ambition and the two tastes (`season`, `talks`: standard normal
 * draws), and the main reason against it: the most negative of place, level, wage with the move's cost and the tastes ('stay',
 * also when none is negative); his past at the club is never one, and nothing shown names it.
 */
export function cloneScore(world: World, d: Derived, day: MarketDay, k: ClubId, c: Clone, season: number, talks: number): { score: number; reason: Refusal } {
  const p = moveParts(world, d, day, k, c, ambitionZ(c))
  const taste = WM97.tasteSeason * season + WM97.tasteTalks * talks
  let reason: Refusal = 'stay', worst = Math.min(0, taste)
  for (const [r, v] of [['place', p.place], ['level', p.level], ['wage', p.wage]] as const) if (v < worst) { worst = v; reason = r }
  return { score: p.place + p.level + p.wage + p.past + taste, reason }
}

/** WM-97: the clone's reservation wage at its preferred length, `u` the negotiation's uniform draw. */
export const reservationWage = (demandK: number, u: number): number => demandK * (WM97.rwLo + (WM97.rwHi - WM97.rwLo) * u)
/**
 * WM-97: the hidden floor factor on a clone's reservation wage from his age, his ambition and his place in a renewal: the cut
 * in percent is min(`ageMax`, `agePct` × max(0, age − `ageFrom` + 1)) plus `starterPct` for a starter, or `reservePct` for a
 * reserve aged `ageFrom` or more, halved when z(ambition) > `ambitious`; returns 1 − cut / 100.
 */
export function floorFactor(age: number, z: number, place: 'starter' | 'reserve' | null): number {
  const { ageFrom, agePct, ageMax, starterPct, reservePct, ambitious } = WM97.floor
  let cut = Math.min(ageMax, agePct * Math.max(0, age - ageFrom + 1))
  if (place === 'starter') cut += starterPct
  else if (place === 'reserve' && age >= ageFrom) cut += reservePct
  if (z > ambitious) cut *= 0.5
  return 1 - cut / 100
}
/**
 * WM-97: the reservation wage for an offered length: 5% more for each season off the preferred one, except when the preferred
 * length is `long.preferredMax` or less and the offer is longer, when each season beyond it takes `long.pct`% off, at most
 * `long.max`%.
 */
export const lengthReservation = (rw: number, years: number, preferred: number): number =>
  preferred <= WM97.long.preferredMax && years > preferred
    ? rw * (1 - Math.min(WM97.long.max, WM97.long.pct * (years - preferred)) / 100)
    : rw * (1 + (WM97.lengthPct / 100) * Math.abs(years - preferred))
/** WM-97: the clone's ask for an offered length, in whole k a matchday: `lengthReservation` of the demand, rounded, at least WM-96's minimum. */
export const lengthAsk = (demandK: number, years: number, preferred: number): number =>
  Math.max(WM96.min, Math.round(lengthReservation(demandK, years, preferred)))
/** WM-97: the whole floor of an offered length: the reservation rounded down to the k, at least `leastPct`% of the demand rounded up and WM-96's minimum. */
export const termsFloor = (rw: number, years: number, preferred: number, demandK: number, leastPct: number): number =>
  Math.max(Math.floor(lengthReservation(rw, years, preferred)), Math.ceil((leastPct / 100) * demandK), WM96.min)
/** WM-93, WM-97: a counter halves the gap between the last ask and the offer without going below the floor, rounded up to the k. */
export const halveGap = (ask: number, offer: number, floor: number): number => Math.ceil(Math.max(floor, ask - (ask - offer) / 2))
/** WM-110: an AI buyer's next offer, half the gap toward `target` rounded down to the k, never below its last offer. */
export const raiseOffer = (offer: number, target: number): number => Math.max(offer, Math.floor(offer + (target - offer) / 2))
