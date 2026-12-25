// Phase ratings, slot values, team phases, offence, resistance and club strength (WM-17, WM-21…WM-23).
import { ATTR_INDEX } from './attrs.ts'
import { WM18, WM21, WM22, WM23 } from './constants.ts'
import type { Derived } from './derived.ts'
import { matchFactorOf } from './fatigue.ts'
import type { CloneId } from './ids.ts'
import { ln, pow } from './math.ts'
import { SLOTS, SLOT_INDEX } from './positions.ts'
import type { LeagueMeans, Lineup, PhaseRatings, Slot, World } from './types.ts'

export const PHASES = ['attack', 'midfield', 'defence', 'goalkeeping'] as const

const PHASE_TERMS = PHASES.map((phase) => {
  const terms = Object.entries(WM21.weights[phase]).map(([a, w]) => [ATTR_INDEX[a as keyof typeof ATTR_INDEX], w] as const)
  return { phase, terms, total: terms.reduce((s, [, w]) => s + w, 0) }
})

/** WM-21: each phase is the weighted mean of its current sub-attributes. */
export function phaseRatings(current: ArrayLike<number>): PhaseRatings {
  const out = { attack: 0, midfield: 0, defence: 0, goalkeeping: 0 }
  for (const { phase, terms, total } of PHASE_TERMS) {
    let s = 0
    for (const [k, w] of terms) s += w * current[k]
    out[phase] = s / total
  }
  return out
}

/** WM-21: Σ w[slot][phase] × phase / Σ w[slot][phase], before the proficiency factor. */
export function slotRating(p: PhaseRatings, slot: Slot): number {
  const w = WM22.slots[slot]
  return (w[0] * p.attack + w[1] * p.midfield + w[2] * p.defence + w[3] * p.goalkeeping) / (w[0] + w[1] + w[2] + w[3])
}

// WM-22 weights in SLOTS order with their sum, for the per-matchday rebuild; the same arithmetic as slotRating.
const SLOT_WEIGHTS = SLOTS.map((slot) => { const w = WM22.slots[slot]; return [w[0], w[1], w[2], w[3], w[0] + w[1] + w[2] + w[3]] as const })

/** slotRating × proficiency factor for every slot, in SLOTS order, into `out`. */
export function slotValuesInto(p: PhaseRatings, proficiency: ArrayLike<number>, out: Float64Array): Float64Array {
  for (let i = 0; i < SLOT_WEIGHTS.length; i++) {
    const w = SLOT_WEIGHTS[i]
    out[i] = ((w[0] * p.attack + w[1] * p.midfield + w[2] * p.defence + w[3] * p.goalkeeping) / w[4]) * proficiency[i]
  }
  return out
}

/** The clone's cached slot values for the current season, in SLOTS order (WM-21 with the WM-20 factor). */
export function slotValues(d: Derived, cloneId: CloneId): Float64Array {
  const entry = d.clones.get(cloneId)
  if (!entry) throw new Error(`clone ${cloneId} is not in Derived`)
  return entry.slotValues
}

/** The clone's cached slot value for the current season (WM-21 with the WM-20 factor). */
export const slotValue = (d: Derived, cloneId: CloneId, slot: Slot): number => slotValues(d, cloneId)[SLOT_INDEX[slot]]

// WM-22: Σ w per phase over the 4-4-2 slots, the reference of the line-count term.
const W442 = PHASES.map((_, i) => WM18.formations['4-4-2'].reduce((t, slot) => t + WM22.slots[slot][i], 0))

/**
 * WM-22: per phase Σ w × phase × proficiency factor (Derived's, WM-192 and WM-193 included) × match factor / Σ w, times (Σ w / Σ w of 4-4-2)^0.6.
 * The match factor reads each starter's condition, so the world is an input (WM-78, WM-80). `lineExp` replaces the 0.6 for WM-25's
 * reference, which reads the line-count term at its own exponent.
 */
export function teamPhases(world: World, d: Derived, lineup: Lineup, lineExp: number = WM22.lineExp): PhaseRatings {
  const slots = WM18.formations[lineup.formation]
  const sum = [0, 0, 0, 0], weight = [0, 0, 0, 0]
  lineup.starters.forEach((id, k) => {
    const slot = slots[k]
    const p = d.clones.get(id)!.phases
    const scale = d.clones.get(id)!.proficiency[SLOT_INDEX[slot]] * matchFactorOf(world, d, id)
    PHASES.forEach((phase, i) => {
      const w = WM22.slots[slot][i]
      if (w === 0) return
      sum[i] += w * p[phase] * scale
      weight[i] += w
    })
  })
  const out = { attack: 0, midfield: 0, defence: 0, goalkeeping: 0 }
  PHASES.forEach((phase, i) => { out[phase] = (sum[i] / weight[i]) * pow(weight[i] / W442[i], lineExp) })
  return out
}

/** WM-23. */
export const offence = (p: PhaseRatings): number => WM23.offence.attack * p.attack + WM23.offence.midfield * p.midfield
/** WM-23. */
export const resistance = (p: PhaseRatings): number =>
  WM23.resistance.defence * p.defence + WM23.resistance.goalkeeping * p.goalkeeping + WM23.resistance.midfield * p.midfield
/** WM-17: s = ln(O / Ō) + ln(Rs / R̄s). */
export const clubStrength = (p: PhaseRatings, means: LeagueMeans): number =>
  ln(offence(p) / means.offence) + ln(resistance(p) / means.resistance)
