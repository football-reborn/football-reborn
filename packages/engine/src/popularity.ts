// A clone's popularity (WM-242…WM-244): an integer 0–255 shown in stars (P7). It starts from the legend's stature and the
// clone's age, moves after each league or cup match with the rating, the goals and the two clubs' popularity, gains with the
// season's trophies and the division's most goals, and falls at each season end toward a base set by its club and its starts.
// It multiplies V* and the wage demand, and a club that signs a clone more popular than itself gains a little.
import { ageOf } from './ageing.ts'
import { WM242, WM243, WM244 } from './constants.ts'
import { clamp } from './math.ts'
import type { PackIndex } from './pack-index.ts'
import { stream } from './rng.ts'
import type { ClubId } from './ids.ts'
import type { Clone, World } from './types.ts'


/** WM-242: clamp(round(36 × (statureScore − 2.5) × clamp((age − 15) / 9, 0, 1) + 12 × N(0,1)), 0, 255), the draw stream(seed, 'popularity', id). */
export function startingPopularity(world: World, pack: PackIndex, c: Clone): number {
  const stature = pack.dnaById.get(c.dnaId)?.statureScore ?? WM242.statureFrom
  const share = clamp((ageOf(c, world.season) - WM242.ageFrom) / WM242.ageYears, 0, 1)
  const z = stream(world.seed, 'popularity', c.id).normal()
  return clamp(Math.round(WM242.stature * (stature - WM242.statureFrom) * share + WM242.sd * z), 0, WM242.max)
}

/** WM-243: the popularity after one league or cup match at `rating` with `goals`, the clubs' popularity `club` and `opponent`. */
export function afterMatch(p: number, rating: number, goals: number, club: number, opponent: number): number {
  const g = rating - WM243.mean + goals, w = (club + opponent) / WM242.max
  const room = g > 0 ? WM242.max - p : p
  return clamp(p + Math.round((WM243.k * g * w * room) / WM242.max), 0, WM242.max)
}

/** WM-242: one season-end gain, round(16 × (255 − P) / 255). */
const gain = (p: number) => Math.min(WM242.max, p + Math.round((WM242.trophy * (WM242.max - p)) / WM242.max))

/**
 * WM-242 on entering the summary, after WM-148's rows and WM-104's club step: each trophy row of the season and a share of the
 * division's most goals (at least 1) gain once each; then a clone above its base loses 20% of the gap.
 */
export function seasonEndPopularity(world: World): void {
  const top = new Map<number, number>()   // division → its most goals
  const division = new Map<ClubId, number>()
  world.divisions.forEach((v, d) => { for (const k of v.clubIds) division.set(k, d) })
  for (const c of Object.values(world.clones)) {
    if (c.clubId === null) continue
    const d = division.get(c.clubId)
    if (d !== undefined && c.seasonStats.goals > (top.get(d) ?? 0)) top.set(d, c.seasonStats.goals)
  }
  for (const c of Object.values(world.clones)) {
    let p = c.popularity
    for (const t of c.trophies) if (t.season === world.season) p = gain(p)
    const d = c.clubId === null ? undefined : division.get(c.clubId)
    if (d !== undefined && c.seasonStats.goals >= 1 && c.seasonStats.goals === top.get(d)) p = gain(p)
    const base = c.clubId === null ? 0
      : Math.round(WM242.base * world.clubs[c.clubId].popularity * Math.min(1, c.seasonStats.starts / WM242.startsFull))
    if (p > base) p -= Math.round(WM242.revert * (p - base))
    c.popularity = p
  }
}

/** WM-244: the factor on V* and the wage demand, 0.9 + 0.3 × P / 255. */
export const popularityFactor = (p: number): number => WM244.base + (WM244.per * p) / WM242.max

/** WM-244: a club that signs a clone more popular than itself gains round(0.05 × (P − its popularity)), at most 255. */
export function signingGain(world: World, c: Clone, clubId: ClubId): void {
  const club = world.clubs[clubId]
  if (!club) return
  club.popularity = Math.min(WM242.max, club.popularity + Math.round(WM244.club * Math.max(0, c.popularity - club.popularity)))
}
