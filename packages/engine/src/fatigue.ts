// In-match load, the match factor and condition (WM-78, WM-79, WM-80; runtime-design §9.8a).
import { ageOf } from './ageing.ts'
import { ATTR_INDEX } from './attrs.ts'
import { fitnessZ } from './clone.ts'
import { WM53, WM78, WM79, WM80, WM159 } from './constants.ts'
import type { Derived } from './derived.ts'
import type { CloneId, ClubId, Season } from './ids.ts'
import { clamp, ln, sqrt } from './math.ts'
import type { Clone, MatchClone, Role, SliderLevel, World } from './types.ts'

const GM = WM78.gm.map((a) => ATTR_INDEX[a])

/** WM-78 body load from current stamina, the four game-management sub-attributes, age and role: a keeper's (P) is × WM78.keeper.load, his stamina read against WM78.keeper.staminaRef. */
export function inMatchLoad(current: ArrayLike<number>, age: number, role: Role): number {
  let gm = 0
  for (const k of GM) gm += current[k]
  gm /= GM.length
  const keeper = role === 'P'
  return (keeper ? WM78.keeper.load : 1)
    * clamp(1 + ((keeper ? WM78.keeper.staminaRef : WM78.staminaRef) - current[ATTR_INDEX.stamina]) / WM78.staminaPer, WM78.staminaMin, WM78.staminaMax)
    * clamp(1 + (WM78.gmRef - gm) / WM78.gmPer, WM78.gmMin, WM78.gmMax)
    * (1 + WM78.agePer * Math.max(0, age - WM78.ageFrom))
}

/** WM-78: share of phase ratings kept over a match, 1 − min(maxDrop, drop × load × kP); kP = 1 + 0.15 × pressing step. */
export const inMatchFactor = (load: number, pressingStep = 0): number =>
  1 - Math.min(WM78.maxDrop, WM78.drop * load * (1 + WM78.pressingPer * pressingStep))

/** WM-80: condition below the threshold lowers every phase rating linearly. */
export const conditionFactor = (condition: number): number =>
  1 - (WM80.phase * Math.max(0, WM80.threshold - condition)) / WM80.threshold

/** WM-80: condition multiplies injury probability (WM-29's and WM-178's conditionMult). */
export const injuryConditionMult = (condition: number): number => 1 + WM80.injury * (1 - condition / 100)

/**
 * WM-159, WM-80, WM-78, WM-158: ln of a clone's factor at the start of `minute`, with its condition and in-match factor
 * falling from its entry minute; added minutes keep the minute they follow, so they cost nothing. `lead` is its side's
 * captain's (WM-194) plus its coach term (WM-229).
 */
export function liveFactor(app: MatchClone, minute: number, lead = 0): number {
  const t = minute - app.from
  return ln(conditionFactor(app.cond0 - app.perMin * t) * (1 - (app.drop * t) / WM159.minutes) * (1 + app.day + lead))
}

/**
 * WM-203: ln of a clone's freshness at the start of `minute`, its condition / 100 × its in-match factor (WM-78), both
 * falling from its entry minute as in `liveFactor`; a condition under 1 counts 1.
 */
export function lnFresh(app: MatchClone, minute: number): number {
  const t = minute - app.from
  return ln((Math.max(1, app.cond0 - app.perMin * t) / 100) * (1 - (app.drop * t) / WM159.minutes))
}

/** WM-78 × WM-80: the multiplier on a starter's phase ratings. */
export const matchFactor = (clone: Clone, current: ArrayLike<number>, age: number): number =>
  conditionFactor(clone.condition) * inMatchFactor(inMatchLoad(current, age, clone.role))

/** matchFactor with the season's cached body load. */
export function matchFactorOf(world: World, d: Derived, cloneId: CloneId): number {
  const entry = d.clones.get(cloneId)
  if (!entry) throw new Error(`clone ${cloneId} is not in Derived`)
  return conditionFactor(world.clones[cloneId].condition) * inMatchFactor(entry.load)
}

/** WM-78: the pressing term kP = 1 + 0.15 × d of a side pressing at `pressing`, by which its clones' match load is multiplied. */
export const pressingLoad = (pressing: number): number => 1 + WM78.pressingPer * (pressing - WM53.neutral)

/** WM-79, WM-159: a clone loses 15 × L × kP for every 90 minutes it played, added minutes excluded (kP from the pressing level, WM-78), floor 0. */
export function applyMatchLoad(clone: Clone, load: number, pressing: SliderLevel = WM53.neutral, minutes: number = WM159.minutes): void {
  clone.condition = Math.max(0, clone.condition - WM79.load * load * pressingLoad(pressing) * (minutes / WM159.minutes))
}

/** WM-79 recovery rate: slower from age 30, scaled by natural fitness's z on the clones' scale (WM-8 statistics). */
export const recoveryRate = (clone: Clone, season: Season): number => WM79.recovery
  * Math.max(WM79.floor, 1 - WM79.perYear * Math.max(0, ageOf(clone, season) - WM79.ageFrom))
  * clamp(1 + WM79.fitPerZ * fitnessZ(clone.potential), WM79.fitMin, WM79.fitMax)

/** WM-79: after each matchday every clone recovers rate × (100 − condition); the clones of the clubs in `except` recover by half-weeks (WM-132). */
export function recoverMatchday(world: World, except?: ReadonlySet<ClubId>): void {
  for (const c of Object.values(world.clones)) {
    if (except && c.clubId !== null && except.has(c.clubId)) continue
    c.condition += recoveryRate(c, world.season) * (WM79.max - c.condition)
  }
}

/** WM-132: half a week's recovery for the clones of `clubs`, 1 − √(1 − rate) of the gap to 100, before a cup date and after it. */
export function recoverHalfWeek(world: World, clubs: ReadonlySet<ClubId>): void {
  for (const c of Object.values(world.clones)) {
    if (c.clubId === null || !clubs.has(c.clubId)) continue
    c.condition += (1 - sqrt(1 - recoveryRate(c, world.season))) * (WM79.max - c.condition)
  }
}

/** WM-79: at the winter window every clone recovers 0.5 × (100 − condition). */
export function winterBreak(world: World): void {
  for (const c of Object.values(world.clones)) c.condition += WM79.winter * (WM79.max - c.condition)
}
