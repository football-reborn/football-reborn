// Cache of current attributes, phase ratings, slot values and body load (runtime-design §9.6) at the
// world's season point (WM-123). It is rebuilt at load and after every matchday (WM-74) and never
// serialized. The draftScore cache is filled on first read by ai/draft.ts and lasts until the next rebuild.
import { ageOf, currentAttributes, seasonPoint } from './ageing.ts'
import { inMatchLoad } from './fatigue.ts'
import type { CloneId, Season } from './ids.ts'
import { SLOTS, proficiencyFactorsInto } from './positions.ts'
import { phaseRatings, slotValuesInto } from './strength.ts'
import type { PhaseRatings, Role, World } from './types.ts'

export interface CloneDerived {
  current: Uint8Array
  phases: PhaseRatings
  slotValues: Float64Array   // SLOTS order
  load: number               // WM-78 body load
  proficiency: Float64Array  // the factor per slot, SLOTS order: WM-20 with WM-192 and WM-193, as the clone stood at the rebuild
  role: Role                 // the clone's DNA role, which WM-210's class reads (WM-173's auto-pick)
}

export interface Derived {
  season: Season
  point: number              // WM-123 season point the current values are read at
  clones: Map<CloneId, CloneDerived>
  scores: Map<CloneId, number>
}

function proficiencies(world: World, cloneId: CloneId): Float64Array {
  return proficiencyFactorsInto(world.clones[cloneId], new Float64Array(SLOTS.length))
}

function derive(world: World, d: Derived, cloneId: CloneId, prof: Float64Array): void {
  const clone = world.clones[cloneId]
  const current = currentAttributes(clone, d.point)
  const phases = phaseRatings(current)
  const slotValues = slotValuesInto(phases, prof, new Float64Array(SLOTS.length))
  d.clones.set(cloneId, { current, phases, slotValues, load: inMatchLoad(current, ageOf(clone, world.season), clone.role), proficiency: prof, role: clone.role })
  d.scores.delete(cloneId)
}

/** Adds or refreshes one clone, e.g. after it is created. */
export function deriveClone(world: World, d: Derived, cloneId: CloneId): void {
  derive(world, d, cloneId, proficiencies(world, cloneId))
}

/** Derived at the world's season point; the proficiency factors are read again, since a clone learns a slot by playing it (WM-193). */
export function buildDerived(world: World): Derived {
  const d: Derived = { season: world.season, point: seasonPoint(world), clones: new Map(), scores: new Map() }
  for (const key of Object.keys(world.clones)) derive(world, d, Number(key) as CloneId, proficiencies(world, Number(key) as CloneId))
  return d
}
