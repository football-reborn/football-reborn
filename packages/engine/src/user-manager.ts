// WM-233 (DEC-81): the user's manager, the clone of the coach of the pack he chooses at New Career. He is held in
// World.userManager, apart from the coach clones of WM-222: he ages as they do, retires by WM-223's table at the rollover and
// goes with the user (WM-135). After his retirement the season waits for the user's pick of the next (choose-coach).
import { cloneFirstName } from './clone.ts'
import { arrive, startReputation } from './board.ts'
import { profileFormations, type FormationProfile } from './coach.ts'
import { WM222, WM223, WM240, WM40 } from './constants.ts'
import type { EngineEvent } from './events.ts'
import type { DnaId, Season } from './ids.ts'
import { retireCoach } from './history.ts'
import { coachRetireProbability } from './lifecycle.ts'
import type { PackIndex } from './pack-index.ts'
import { stream } from './rng.ts'
import type { CareerError, FormationId, RejectionCode, UserManager, World } from './types.ts'

const MAX_LENGTH = 20

/** WM-233's first name: 1 to 20 characters, letters of any script, spaces, hyphens and apostrophes, no digit, a capital first letter. */
export function firstNameError(name: string): string | null {
  const chars = [...name]
  if (chars.length < 1 || chars.length > MAX_LENGTH) return `a first name has 1 to ${MAX_LENGTH} characters`
  if (/\p{N}/u.test(name)) return 'a first name has no digit'
  if (!/^[\p{L}\p{M}'’ -]+$/u.test(name)) return 'a first name holds only letters, spaces, hyphens and apostrophes'
  const first = chars[0]
  if (!/\p{L}/u.test(first) || first !== first.toUpperCase()) return 'a first name starts with a capital letter'
  return null
}

/**
 * WM-233, WM-145: the n-th first name offered for the manager picked in `season` (1 at New Career), the first word of a legend's
 * first name drawn from stream(seed, 'user-coach-name', season, n).
 */
export function userCoachFirstName(pack: PackIndex, seed: string, n: number, season: Season = 1): string {
  const donor = pack.dnaIds[stream(seed, 'user-coach-name', season, n).int(0, pack.dnaIds.length - 1)]
  return cloneFirstName(pack.personById.get(donor)!.firstName)
}

/**
 * WM-227 for the user's manager: the formations the coach profile stores (DEC-83, DEC-116), or with none stored those drawn among his era's from
 * stream(seed, 'user-coach-formation', coachId) as profileFormations draws them, the preferred first; the same on page 150 and in
 * the career on that seed.
 */
export function userManagerFormations(coach: FormationProfile & { id: number }, seed: string): FormationId[] {
  const r = stream(seed, 'user-coach-formation', coach.id)
  return profileFormations(coach, () => r.next())
}

/**
 * WM-233: the manager of the pack coach `coachId` picked in `season` (1 at New Career) as the `generation`-th clone of his DNA, or
 * the refusal: a coach the pack does not hold, a first name WM-233 refuses. The first name is `firstName`, else the first offered;
 * his age a whole year from 35 to 70 from stream(seed, 'user-coach-age', season), as WM-222 ages a coach clone; his formations the
 * profile's stored ones (DEC-83, DEC-116), or drawn from stream(seed, 'user-coach-formation', coachId) as WM-227 draws them.
 */
export function userManagerFor(
  pack: PackIndex, seed: string, coachId: number, firstName?: string, season: Season = 1, generation = 1,
): UserManager | { error: CareerError } {
  const coach = Number.isInteger(coachId) ? pack.pack.coaches.find((c) => c.id === coachId) : undefined
  if (!coach) return { error: 'unknown-coach' }
  if (firstName !== undefined && firstNameError(firstName) !== null) return { error: 'invalid-first-name' }
  const dnaId = coach.person as DnaId
  const formations = userManagerFormations(coach, seed)
  const age = stream(seed, 'user-coach-age', season).int(WM222.minAge, WM222.maxAge)
  return {
    coachId, dnaId,
    name: { firstName: firstName ?? userCoachFirstName(pack, seed, 0, season), dnaCode: pack.personById.get(dnaId)!.dnaCode, generation },
    birthSeason: (season - age) as Season, formations, develop: coach.develop, motivate: coach.motivate, seasons: [], trophies: [],
    reputation: startReputation(pack, dnaId),
  }
}

/**
 * WM-233 at the rollover, after the coach clones' retirement (WM-223): the user's manager retires when one draw of
 * stream(seed, 'user-coach-retire', season played) falls below the coach table at his age after ageing; he leaves for
 * `retiredManager`, the pick of the next pending, and his DNA cools down WM-40's seasons from the season played.
 */
export function retireUserManager(world: World, ended: Season): EngineEvent[] {
  const m = world.userManager
  if (!m) return []
  if (stream(world.seed, 'user-coach-retire', ended).next() >= coachRetireProbability(world.season - m.birthSeason)) return []
  const returnsSeason = (ended + WM40.seasons) as Season
  world.userManager = null
  world.retiredManager = m
  world.history.retiredCoaches.push(retireCoach(m, ended, true))   // WM-238
  world.bank.cooldownUntil[m.dnaId] = returnsSeason
  return [{ type: 'user-manager-retired', coachId: m.coachId, dnaId: m.dnaId, returnsSeason }]
}

/**
 * WM-223: the chance that the user's manager, aged `age` in the world's season, retires at its end: WM-223's table at his age
 * after ageing, as retireUserManager reads it; null below the table's knee (56), where it turns steep. Home's Manager row and his
 * card show it.
 */
export const retireChanceAt = (age: number): number | null => (age >= WM223.knee ? coachRetireProbability(age + 1) : null)

/** The persons living as a clone, a player or a coach, or as the user's manager (WM-14). */
function livingDna(world: World): Set<DnaId> {
  const living = new Set<DnaId>([...Object.values(world.clones), ...Object.values(world.coaches ?? {})].map((c) => c.dnaId))
  if (world.userManager) living.add(world.userManager.dnaId)
  return living
}

/**
 * WM-233: the persons a clone of whom retired at the season's end just passed: a player (the rollover's retirements, WM-148)
 * or a coach clone or the user's manager (History's coach records, WM-238). They come back at the pick of a later season.
 */
function justRetiredDna(world: World): Set<DnaId> {
  const ended = world.season - 1, { lastRollover, retiredCoaches } = world.history
  const out = new Set<DnaId>(lastRollover?.season === ended ? lastRollover.retired.map((r) => r.dnaId) : [])
  for (let i = retiredCoaches.length - 1; i >= 0 && retiredCoaches[i].retiredSeason === ended; i--) out.add(retiredCoaches[i].dnaId)
  return out
}

/**
 * WM-233: the pack coaches the user may pick next, in ascending id: those of no living clone (WM-14) and none retired
 * at the season's end just passed.
 */
export const freeCoaches = (world: World, pack: PackIndex): number[] => {
  const living = livingDna(world), just = justRetiredDna(world)
  return pack.pack.coaches.filter((c) => !living.has(c.person as DnaId) && !just.has(c.person as DnaId)).map((c) => c.id).sort((a, b) => a - b)
}

/**
 * WM-233: the next manager while the pick is pending, or why not: no pick pending, a coach the pack does not hold, a coach whose
 * person lives as a clone (WM-14), one a clone of whom retired at the season's end just passed (a DNA cooling since an earlier
 * season may be picked), a first name WM-233 refuses. The clone is the next generation of that DNA (WM-146), picked in the world's
 * season.
 */
export function nextUserManager(world: World, pack: PackIndex, coachId: unknown, firstName: unknown): UserManager | { code: RejectionCode } {
  if (!world.retiredManager) return { code: 'wrong-phase' }
  const coach = Number.isInteger(coachId) ? pack.pack.coaches.find((c) => c.id === coachId) : undefined
  if (!coach) return { code: 'unknown-coach' }
  if (livingDna(world).has(coach.person as DnaId)) return { code: 'coach-alive' }
  if (justRetiredDna(world).has(coach.person as DnaId)) return { code: 'just-retired' }
  if (firstName !== undefined && (typeof firstName !== 'string' || firstNameError(firstName) !== null)) return { code: 'invalid-first-name' }
  const generation = (world.bank.generations[coach.person as DnaId] ?? 0) + 1
  const m = userManagerFor(pack, world.seed, coach.id, firstName as string | undefined, world.season, generation)
  if ('error' in m) return { code: m.error as RejectionCode }
  return m
}

/**
 * Applies a pick nextUserManager accepted: the manager in place, the pending pick closed, his DNA's generation counted, and the
 * user's club's adaptation to him at 51 (WM-240).
 */
export function appointUserManager(world: World, m: UserManager): EngineEvent[] {
  world.userManager = m
  if (world.userClubId !== null) {
    world.clubs[world.userClubId].adaptation = WM240.arrival
    arrive(world, world.userClubId)
  }
  delete world.retiredManager
  world.bank.generations[m.dnaId] = m.name.generation
  return [{ type: 'user-manager-chosen', coachId: m.coachId, dnaId: m.dnaId }]
}
