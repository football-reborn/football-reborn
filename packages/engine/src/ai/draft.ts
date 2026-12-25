// The AI's draft choice (WM-10, WM-16, WM-38). It reads current values, proficiency and age, never a hidden
// value or a draw (WM-11); equal scores go to the lower clone id.
import { ageOf } from '../ageing.ts'
import { WM10 } from '../constants.ts'
import type { Derived } from '../derived.ts'
import type { CloneId, ClubId } from '../ids.ts'
import { slotValue, phaseRatings, slotRating } from '../strength.ts'
import type { World } from '../types.ts'
import { projectedValues } from '../visible.ts'

/** WM-10: slot value in the main position from the adult age; below it, the mean of now and of the WM-11 projected values. */
export function draftScore(world: World, d: Derived, cloneId: CloneId): number {
  const cached = d.scores.get(cloneId)
  if (cached !== undefined) return cached
  const clone = world.clones[cloneId]
  const now = slotValue(d, cloneId, clone.mainPosition)
  const age = ageOf(clone, world.season)
  let score = now
  if (age <= WM10.youthMaxAge) {
    const projected = projectedValues(d.clones.get(cloneId)!.current, age)
    score = WM10.nowWeight * (now + slotRating(phaseRatings(projected), clone.mainPosition))
  }
  d.scores.set(cloneId, score)
  return score
}

/** The option with the highest draftScore, ties to the lower clone id. */
export function chooseDraftPick(world: World, d: Derived, _clubId: ClubId, options: readonly CloneId[]): CloneId {
  if (options.length === 0) throw new Error('chooseDraftPick needs at least one option')
  let best = options[0], bestScore = draftScore(world, d, best)
  for (const id of options) {
    const s = draftScore(world, d, id)
    if (s > bestScore || (s === bestScore && id < best)) { best = id; bestScore = s }
  }
  return best
}
