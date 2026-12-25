// What the player may see of a clone's ability (WM-1, WM-9): category stars of the current values. No projected peak
// exists (WM-11); the AI's draft score reads the current values against the average age curve (WM-10).
import { toStars } from '@football-reborn/contract'
import { CATEGORY_SLICE } from './attrs.ts'
import { WM10, WM11 } from './constants.ts'
import { ageFactor, type CurveShift } from './ageing.ts'
import type { Stars, VisibleCategory } from './types.ts'

export const VISIBLE_CATEGORIES: readonly VisibleCategory[] = ['technical', 'physical', 'mental', 'tactical', 'goalkeeping']

/** Exact mean of the category's ten values (engine-internal). */
export function categoryValue(values: ArrayLike<number>, category: VisibleCategory): number {
  const [lo, hi] = CATEGORY_SLICE[category]
  let s = 0
  for (let k = lo; k < hi; k++) s += values[k]
  return s / (hi - lo)
}

export const categoryStars = (current: Uint8Array, category: VisibleCategory): Stars => toStars(categoryValue(current, category))

/** Stars of the five visible categories; the Intangibles have none (WM-9). */
export function visibleStars(current: Uint8Array): Record<VisibleCategory, Stars> {
  return Object.fromEntries(VISIBLE_CATEGORIES.map((c) => [c, categoryStars(current, c)])) as Record<VisibleCategory, Stars>
}

/** A curve with no shift: the WM-5 factor of an average clone, the only age curve a manager can know. */
const NO_SHIFT: CurveShift = { devShift: 0, declineMult: 1, growthYears: 0, declineDelay: 0 }

/** WM-11: the growth an average clone of this age has left in the category, 1 / its WM-5 factor; 1 from WM-10's adult age. */
export function expectedGrowth(category: VisibleCategory, age: number): number {
  return age <= WM10.youthMaxAge ? 1 / ageFactor(category, age, NO_SHIFT) : 1
}

/**
 * WM-11: the values the AI expects a clone to reach, each visible sub-attribute times its category's expected growth,
 * at most 255; the Intangibles unchanged. They read the current values and the age alone: no hidden value, no draw.
 */
export function projectedValues(current: ArrayLike<number>, age: number): Float64Array {
  const out = Float64Array.from(current)
  if (age > WM10.youthMaxAge) return out
  for (const cat of VISIBLE_CATEGORIES) {
    const g = expectedGrowth(cat, age)
    const [lo, hi] = CATEGORY_SLICE[cat]
    for (let k = lo; k < hi; k++) out[k] = Math.min(WM11.max, out[k] * g)
  }
  return out
}
