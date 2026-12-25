// Age curves and current attributes (WM-4, WM-5, WM-6, WM-71, WM-72, WM-123, WM-188, WM-189, WM-190). Current values
// are never stored: they are a pure function of the clone and its curve age, cached in Derived and rebuilt after
// every matchday (WM-74).
import { ATTRS, CATEGORY_SLICE, clampByte } from './attrs.ts'
import { WM5, WM34, WM190 } from './constants.ts'
import type { Season } from './ids.ts'
import type { SubAttribute } from '@football-reborn/contract'
import type { AgedCategory, Clone, Development, World } from './types.ts'

/** A clone's curve parameters; the two legend shifts (WM-188, WM-189) are 0 when left out. */
export interface CurveShift {
  devShift: number; declineMult: number; growthYears: number; declineDelay: number; primeShift?: number; longevityShift?: number
}

export const ageOf = (clone: Clone, season: Season): number => season - clone.birthSeason

// WM-5 curves as flat numbers, read without destructuring in the per-matchday rebuild.
const CURVES = Object.fromEntries(Object.entries(WM5.curves).map(([cat, k]) => [cat, { f16: k.f16, from: k.plateau[0], to: k.plateau[1], decline: k.decline }])) as Record<AgedCategory, { f16: number; from: number; to: number; decline: number }>

/** WM-190: the attributes whose decline rate the experience earned from 30 slows, by attribute index. */
export const WISE_ATTR: readonly boolean[] = ATTRS.map((a) => (WM190.attrs as readonly SubAttribute[]).includes(a))

/** WM-190: the multiplier on the decline rate of those attributes, from the experience earned since 30. */
export const wiseOf = (e30: number): number => Math.max(0, 1 - e30 / WM190.stop)

/** WM-190: the categories that hold its sub-attributes. */
export const WISE_CATEGORIES = ['technical', 'mental', 'tactical'] as const

/**
 * WM-190 after one matchday from age 30: the curve age went from `from` to `to`, and the decline years the matchday added
 * to each category's line (at `later`, WM-72 delay + WM-189 shift) are cut by the factor at the E30 after the matchday;
 * the years cut add to `spared`, never above the line's decline years. Decline before 30 is never given back.
 */
export function spareDecline(dev: Development, from: number, to: number, later: number): void {
  const cut = 1 - wiseOf(dev.e30)
  for (const cat of WISE_CATEGORIES) {
    const end = CURVES[cat].to + later
    const was = Math.max(0, from - end), now = Math.max(0, to - end)
    dev.spared[cat] = Math.min(now, dev.spared[cat] + cut * (now - was))
  }
}

/**
 * WM-5 factor: the smaller of the rising line, read at age + devShift + growthYears − primeShift, and the declining line,
 * which starts declineDelay + longevityShift years after the plateau end. `spared` adds the WM-190 years skipped.
 */
export function ageFactor(category: AgedCategory, age: number, c: CurveShift, spared = 0): number {
  return curveFactor(category, age, c.devShift + c.growthYears - (c.primeShift ?? 0), c.declineMult, c.declineDelay + (c.longevityShift ?? 0) + spared)
}

function curveFactor(category: AgedCategory, age: number, ahead: number, rate: number, later: number): number {
  const k = CURVES[category]
  const rising = Math.min(1, Math.max(WM5.risingFloor, k.f16 + ((1 - k.f16) * (age + ahead - WM5.baseAge)) / (k.from - WM5.baseAge)))
  const declining = Math.max(WM5.declineFloor, 1 - k.decline * rate * Math.max(0, age - later - k.to))
  return rising < declining ? rising : declining
}

const AGED = Object.keys(WM5.curves) as AgedCategory[]
const PER_MATCHDAY = WM34.matches / WM34.matchdays

/**
 * WM-123: the season plus the share of its 38 matchdays already played, every division playing each one; window days add nothing.
 * WM-262: the matchday a cup day holds open is not played yet.
 */
export function seasonPoint(world: World): number {
  const divisions = world.seasonState.divisions
  let played = 0
  for (const st of divisions) for (const r of st.results) if (r !== null) played++
  if (world.seasonState.cupDay) played -= PER_MATCHDAY * divisions.length
  return world.season + played / (PER_MATCHDAY * divisions.length) / WM34.matchdays
}

/** `season` may be fractional (a season point, WM-123): the age is then fractional and WM-5 applies to it unrounded. */
export function currentAttributes(clone: Clone, season: Season, out = new Uint8Array(ATTRS.length)): Uint8Array {
  const age = season - clone.birthSeason
  const { potential, realisation, declineMult } = clone
  const { growthYears, declineDelay, spared } = clone.development
  const ahead = clone.devShift + growthYears - clone.primeShift
  const later = declineDelay + clone.longevityShift
  out.set(potential)
  for (let n = 0; n < AGED.length; n++) {
    const cat = AGED[n]
    const f = curveFactor(cat, age, ahead, declineMult, later)
    const s = (spared as Partial<Record<AgedCategory, number>>)[cat] ?? 0
    const fw = s === 0 ? f : curveFactor(cat, age, ahead, declineMult, later + s)
    const slice = CATEGORY_SLICE[cat]
    for (let k = slice[0]; k < slice[1]; k++) out[k] = clampByte(Math.round(potential[k] * realisation * (WISE_ATTR[k] ? fw : f)))
  }
  return out
}
