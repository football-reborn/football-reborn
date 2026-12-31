// Proficiency per slot (WM-19, DEC-6), its factor (WM-20), and the factor a clone plays a slot at once it has learned the
// slot (WM-193) and with its versatility on a slot its legend does not list (WM-192). Lines and sides come from the slot code.
import { ATTR_INDEX } from './attrs.ts'
import { cloneZ } from './clone.ts'
import { WM19, WM20, WM106, WM192, WM193 } from './constants.ts'
import { clamp } from './math.ts'
import type { Clone, Level, Role, Slot } from './types.ts'


/** The 17 slots in the order of the Derived slot-value table: the goalkeeper, the 15 of the five lines, then the libero. */
export const SLOTS: readonly Slot[] = ['GK', 'LDF', 'CDF', 'RDF', 'LDM', 'CDM', 'RDM', 'LMF', 'CMF', 'RMF', 'LAM', 'CAM', 'RAM', 'LFW', 'CFW', 'RFW', 'LIB']
export const SLOT_INDEX = Object.fromEntries(SLOTS.map((s, i) => [s, i])) as Record<Slot, number>

const LINE: Record<string, number> = { GK: 0, DF: 1, DM: 2, MF: 3, AM: 4, FW: 5 }
// The libero plays on the DF line in the centre lane: the chain's zones and every rule fitted per line read him there.
const SLOT_LINE = Object.fromEntries(SLOTS.map((s) => [s, s === 'GK' ? 0 : s === 'LIB' ? LINE.DF : LINE[s.slice(1)]])) as Record<Slot, number>
export const slotLine = (s: Slot): number => SLOT_LINE[s]   // read from a table, the hottest call of the matchday's Derived rebuild
/** The role of a slot's line: GK P, DF D, DM/MF/AM M, FW F (the libero plays on the DF line). */
const ROLE_OF_LINE: readonly Role[] = ['P', 'D', 'M', 'M', 'M', 'F']
export const roleOfSlot = (s: Slot): Role => ROLE_OF_LINE[slotLine(s)]
/** WM-106, WM-84: the factor of a clone's value and fair wage by the line of his main position. */
export const roleFactor = (c: Clone): number => WM106.line[slotLine(c.mainPosition)]
export const slotSide = (s: Slot): 'L' | 'C' | 'R' => (s === 'GK' || s === 'LIB' ? 'C' : (s[0] as 'L' | 'C' | 'R'))
/** WM-210: a clone's class on the pitch: in goal, a centre-back or a full-back by his slot's lane, a midfielder or a forward by his DNA role. */
export type PlayClass = 'GK' | 'CB' | 'FB' | 'MF' | 'FW'
export const classOf = (a: { slot: Slot; role: Role }): PlayClass =>
  a.slot === 'GK' || a.role === 'P' ? 'GK' : a.role === 'D' ? (slotSide(a.slot) === 'C' ? 'CB' : 'FB') : a.role === 'M' ? 'MF' : 'FW'

export function proficiency(clone: Clone, slot: Slot): Level {
  const main = clone.mainPosition
  if (main === slot) return WM19.main
  const listed = clone.otherPositions.find((o) => o.slot === slot)
  if (listed) return listed.level
  if (main === 'GK' || slot === 'GK') return WM19.goalkeeperCross
  // WM-19: an unlisted libero slot one level below the clone's centre-back level, never below 1
  if (slot === 'LIB') return Math.max(1, proficiency(clone, WM19.libero.from) - WM19.libero.step) as Level
  const lines = Math.abs(slotLine(main) - slotLine(slot))
  const side = slotSide(slot)
  const level = lines === 0 ? WM19.sameLine : lines === 1 && slotSide(main) === side ? WM19.adjacentSameSide : WM19.elsewhere
  const footed = clone.foot === 'both' || clone.foot === (side === 'L' ? 'left' : 'right')
  return level === 2 && side !== 'C' && footed ? WM19.footedSide : level
}

export const proficiencyFactor = (level: Level): number => WM20.factor[level]

/** the value 0–255 of a WM-19 level: Awkward 0, Competent 85, Accomplished 170, Natural 255. */
export const levelValue = (level: Level): number => WM20.perLevel * (level - 1)

/** the band a value falls in, shown as a word: 1 Awkward below 85, 2 Competent, 3 Accomplished, 4 Natural at 255. */
export const proficiencyBand = (value: number): Level => Math.min(4, 1 + Math.floor(value / WM20.perLevel)) as Level

/** WM-20: the factor of a value, on the straight line between the factors of the levels around it. */
export function valueFactor(value: number): number {
  const lv = 1 + value / WM20.perLevel, lo = Math.floor(lv) as Level
  return lo >= 4 ? WM20.factor[4] : WM20.factor[lo] + (WM20.factor[(lo + 1) as Level] - WM20.factor[lo]) * (lv - lo)
}

/** WM-193: the minutes on a slot that raise an outfield clone's level there by one, from its roleLearning. */
export const learningNeed = (clone: Clone): number =>
  (WM193.matches * WM193.minutes) / clamp(1 + WM193.perZ * cloneZ(clone.potential[ATTR_INDEX.roleLearning], WM193.mean, WM193.sd), WM193.min, WM193.max)

/** WM-193: true when an outfield clone learns the slot by playing it: an outfield slot below level 3. */
export const learnsAt = (clone: Clone, slot: Slot): boolean => clone.role !== 'P' && slot !== 'GK' && proficiency(clone, slot) < WM193.cap

/**
 * WM-193: a slot's value after a match of `minutes` played there, an integer (P7): the value learned so far or the
 * level's, plus round(85 × minutes / need), up to 170.
 */
export const learnedAfter = (clone: Clone, slot: Slot, minutes: number): number =>
  Math.min(WM193.capValue, proficiencyValue(clone, slot) + Math.round((WM20.perLevel * minutes) / learningNeed(clone)))

/** WM-192: the legend lists the slot, as its main position or one of its other positions. */
export const listedAt = (clone: Clone, slot: Slot): boolean => clone.mainPosition === slot || clone.otherPositions.some((o) => o.slot === slot)

/**
 * a clone's proficiency on a slot, 0–255: its WM-19 level's value, or on a slot it learns the value it has learned there
 * by playing it (WM-193), never below its level's.
 */
export function proficiencyValue(clone: Clone, slot: Slot): number {
  return valueAtLevel(clone, slot, proficiency(clone, slot))
}

/** proficiencyValue with the slot's WM-19 level already read (proficiencyFactorOf reads it once). */
function valueAtLevel(clone: Clone, slot: Slot, level: Level): number {
  const base = levelValue(level), learnt = clone.learned[slot]
  return learnt !== undefined && clone.role !== 'P' && slot !== 'GK' && level < WM193.cap ? Math.max(base, learnt) : base   // learnsAt
}

/** WM-20, WM-24: the clone fills the slot Awkward, the band the Squad shows in red: a proficiency value below 85. */
export function awkwardAt(clone: Clone, slot: Slot): boolean {
  // proficiencyValue(clone, slot) < 85 without its arithmetic: a level above Awkward is worth 85 or more, Awkward's own is 0
  if (proficiency(clone, slot) > 1) return false
  const learnt = clone.learned[slot]
  return learnt === undefined || learnt < WM20.perLevel || !learnsAt(clone, slot)
}

/** What a clone's slots read besides what he learned: the bits of the slots at WM-19's level 1, and each slot's factor with nothing learned. */
interface SlotBase { main: Slot; others: Clone['otherPositions']; foot: Clone['foot']; versatility: number; bits: number; factors: Float64Array }
const slotBases = new WeakMap<Clone, SlotBase>()

/** The clone's SlotBase, read once until his positions, foot or versatility change. */
function slotBase(clone: Clone): SlotBase {
  const versatility = clone.potential[ATTR_INDEX.versatility]
  let base = slotBases.get(clone)
  if (!base || base.main !== clone.mainPosition || base.others !== clone.otherPositions || base.foot !== clone.foot || base.versatility !== versatility) {
    const factors = new Float64Array(SLOTS.length), spread = spreadOf(clone)
    let bits = 0
    for (let i = 0; i < SLOTS.length; i++) {
      const level = proficiency(clone, SLOTS[i])
      if (level === 1) bits |= 1 << i
      factors[i] = factorAt(clone, SLOTS[i], level, levelValue(level), spread)
    }
    slotBases.set(clone, (base = { main: clone.mainPosition, others: clone.otherPositions, foot: clone.foot, versatility, bits, factors }))
  }
  return base
}

/** The slots awkwardAt is true at, as bits by SLOT_INDEX (his levels, fixed by his legend, are read once a clone). */
export function awkwardSlots(clone: Clone): number {
  let bits = slotBase(clone).bits
  for (const s in clone.learned) if (!awkwardAt(clone, s as Slot)) bits &= ~(1 << SLOT_INDEX[s as Slot])
  return bits
}

/**
 * WM-193 on the card: the band an outfield clone has reached on a slot by playing it, when that is above its WM-19
 * level; null otherwise. The value inside a band stays hidden, because its speed reads the clone's roleLearning, an Intangible (WM-9).
 */
export function learnedLevel(clone: Clone, slot: Slot): Level | null {
  const level = proficiency(clone, slot), reached = proficiencyBand(proficiencyValue(clone, slot))
  return reached > level ? reached : null
}

/**
 * The factor a clone plays a slot at: WM-20's factor of its value (WM-19's level, raised by what it learned there, WM-193),
 * then on a slot the legend does not list the loss narrowed or widened by versatility (WM-192).
 */
export function proficiencyFactorOf(clone: Clone, slot: Slot): number {
  const level = proficiency(clone, slot)
  return factorAt(clone, slot, level, valueAtLevel(clone, slot, level), spreadOf(clone))
}

/** WM-192: how much of the loss on a slot the legend does not list the clone's versatility leaves. */
const spreadOf = (clone: Clone): number => clamp(1 - WM192.perZ * cloneZ(clone.potential[ATTR_INDEX.versatility], WM192.mean, WM192.sd), WM192.min, WM192.max)

/** The factor at a slot of WM-19 level `level` and proficiency value `value`, `spread` the clone's spreadOf. */
function factorAt(clone: Clone, slot: Slot, level: Level, value: number, spread: number): number {
  if (level === WM19.main) return WM20.factor[level]
  const f = valueFactor(value)
  return listedAt(clone, slot) ? f : 1 - (1 - f) * spread
}

/** proficiencyFactorOf on every slot in SLOTS order (the Derived rebuild's row): the slots he learned are read again, the others kept. */
export function proficiencyFactorsInto(clone: Clone, out: Float64Array): Float64Array {
  out.set(slotBase(clone).factors)
  for (const s in clone.learned) out[SLOT_INDEX[s as Slot]] = proficiencyFactorOf(clone, s as Slot)
  return out
}
