// Market value (WM-106, WM-107; runtime-design §6.3, §9.11): the hidden fundamental value V* and the shown market value M,
// which walks toward it after every matchday and window day on its own draw, one normal of stream(seed, 'value', season,
// step, cloneId) per clone, so no user command moves a draw. Steps follow the calendar of a season: summer window days
// 1–21, matchdays 1–19 as 22–40, winter window days 1–10 as 41–50, matchdays 20–38 as 51–69.
import { ageOf } from './ageing.ts'
import { draftScore } from './ai/draft.ts'
import { WM91, WM106, WM107 } from './constants.ts'
import type { Derived } from './derived.ts'
import type { CloneId } from './ids.ts'
import { clamp, exp, ln, pow } from './math.ts'
import { popularityFactor } from './popularity.ts'
import { roleFactor } from './positions.ts'
import { stream } from './rng.ts'
import type { World } from './types.ts'

const AGE: Readonly<Record<number, number>> = WM106.age

/** WM-106: 1.00 up to 27, the table from 28 to 33, 0.20 from 34. */
export const valueAgeMult = (age: number): number => (age <= WM106.ageTo ? 1 : age >= WM106.ageFrom ? WM106.ageFloor : AGE[age])

/**
 * WM-106: V* = min(99,900, max(80, 4,000 × (draftScore / 150)^7.25 × role × ageMult × form × contract × injury × pop)) k, unrounded; role the
 * factor of the main position's line; form from the league ratings of this season and the last, shrunk toward 6.1 by
 * 10 starts; contract 0.70 in its last season, 0.85 with two left, 1.00 with three or more and for a free agent; injury 0.8% less for
 * each matchday still to miss, at most 30%.
 */
export function fundamentalValue(world: World, d: Derived, cloneId: CloneId): number {
  const c = world.clones[cloneId]
  const { mean, prior, per, lo, hi } = WM106.form
  const r = ((c.seasonStats.ratingHalves + c.lastSeason.ratingHalves) / 2 + mean * prior) / (c.seasonStats.starts + c.lastSeason.starts + prior)
  const form = clamp(1 + per * (r - mean), lo, hi)
  const contract = c.contract ? WM106.contract[clamp(c.contract.untilSeason - world.season + 1, 1, 3) - 1] : 1
  const v = WM106.base * pow(draftScore(world, d, cloneId) / WM106.ref, WM106.exp) * roleFactor(c) * valueAgeMult(ageOf(c, world.season)) * form * contract
    * Math.max(WM106.injury.lo, 1 - WM106.injury.per * c.injuredFor)
    * popularityFactor(c.popularity)   // WM-244 
  return Math.min(WM106.max, Math.max(WM106.min, v))
}

/** WM-107: a new clone's market value, V* rounded to the k. */
export function openValue(world: World, d: Derived, cloneId: CloneId): void {
  world.clones[cloneId].marketValueK = Math.round(fundamentalValue(world, d, cloneId))
}

/** The value step after matchday `md` (WM-91: the winter window falls after matchday 19). */
export const matchdayStep = (md: number): number => WM91.summer + (md > WM91.winterAfterMatchday ? WM91.winter : 0) + md
/** The value step of a window day. */
export const windowStep = (kind: 'summer' | 'winter', day: number): number => (kind === 'summer' ? 0 : WM91.summer + WM91.winterAfterMatchday) + day

/** WM-107: every clone's ln M ← ln M + 0.1 × (ln V* − ln M) + 0.04 × N(0,1), rounded to the k, at least 8k and at most Cr 99.9M. */
export function valueStep(world: World, d: Derived, step: number): void {
  for (const c of Object.values(world.clones)) {
    const lnM = ln(c.marketValueK)
    const z = stream(world.seed, 'value', world.season, step, c.id).normal()
    const next = lnM + WM107.theta * (ln(fundamentalValue(world, d, c.id)) - lnM) + WM107.sigma * z
    c.marketValueK = Math.min(WM106.max, Math.max(WM107.min, Math.round(exp(next))))
  }
}
