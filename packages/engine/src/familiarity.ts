// WM-254: a club's familiarity with each formation, one whole number 38–255 per club and formation (P7), held only
// where it is above 38; a formation not stored, or a stored value under 38 of a save from an older version, reads 38. It rises after each
// match the club plays in a formation, faster when its manager knows it, while each other formation it stores above 38 may fall by
// 1 on its own draw; falls a share of its part above 38 at each rollover; moves 1/25 of the way towards a seller's values when a
// clone joins from another club; adds WM-229's live term F × fam / 255 at every club; and weighs WM-228's choice of formation. What
// the manager knows stays hidden: the game shows only the squad's value.
import { clubIdsOf } from './club-index.ts'
import type { ManagerTerms, Managers } from './coach.ts'
import { WM18, WM254 } from './constants.ts'
import type { ClubId } from './ids.ts'
import { stream } from './rng.ts'
import type { Club, FormationId, World } from './types.ts'

/** WM-254: a club's values by formation, a formation at 38 or under left out. */
export type Familiarity = Partial<Record<FormationId, number>>
/** WM-254: one club's familiarity with a formation, as WM-228's choice reads it. */
export type FamiliarityReader = (formation: FormationId) => number

/** WM-254: the club's familiarity with `formation`, the least value 38 when it holds none or holds it under 38 (a save from an older version). */
export const familiarityOf = (club: Club | undefined, formation: FormationId): number =>
  Math.max(WM254.least, club?.familiarity?.[formation] ?? WM254.least)

/** WM-254: a reader of one club's values as they stand. */
export function familiarityReader(world: World, clubId: ClubId): FamiliarityReader {
  const club = world.clubs[clubId]
  return (formation) => familiarityOf(club, formation)
}

/** WM-254: WM-229's familiarity term in the live factor, F × fam / 255. */
export const familiarityTerm = (fam: number): number => WM254.term * fam / WM254.max

/** WM-254: what familiarity adds to a formation's s in WM-228's choice, the live term × 2 (WM-229: a live shift x moves s by about 2x). */
export const familiarityWeight = (fam: number): number => WM254.choice * familiarityTerm(fam)

/** WM-254: the rise after a match in `formation`: `known` when the club's manager knows it (WM-227), `unknown` otherwise or with none. */
export const familiarityGain = (m: ManagerTerms | null, formation: FormationId): number =>
  m && m.formations.includes(formation) ? WM254.known : WM254.unknown

/**
 * WM-254: the values a club holds under manager `m` at New Career: every formation of WM-18 at `start`, his preferred (his first)
 * at `preferred` and each other he knows at `other`.
 */
export function startFamiliarity(m: ManagerTerms | null): Familiarity {
  const out: Familiarity = {}
  for (const f of Object.keys(WM18.formations) as FormationId[]) out[f] = WM254.start
  m?.formations.forEach((f, i) => { out[f] = i === 0 ? WM254.preferred : WM254.other })
  return out
}

/** WM-254: every club of `clubIds` (all by default) takes its New Career values under its manager. */
export function seedFamiliarity(world: World, managers: Managers, clubIds: readonly ClubId[] = clubIdsOf(world)): void {
  for (const k of clubIds) world.clubs[k].familiarity = startFamiliarity(managers(k))
}

/**
 * WM-254: after a match in `formation` (season, `key` the match's key), the club's value for it rises by `gain`, at most 255, and
 * each other formation it stores above 38 falls by `drop` when the draw of `stream(seed, 'familiarity', season, key, club, formation)`
 * is below (value − least) / (max − least); a value falling to 38 is left out, and a stored value at or under 38 is left as it is
 * and draws nothing. A missing club does nothing.
 */
export function playFamiliarity(world: World, clubId: ClubId, formation: FormationId, gain: number, season: number, key: number): void {
  const club = world.clubs[clubId]
  if (!club) return
  const fam = (club.familiarity ??= {})
  for (const f of Object.keys(fam) as FormationId[]) {
    if (f === formation) continue
    const v = fam[f]!
    if (v <= WM254.least) continue
    if (stream(world.seed, 'familiarity', season, key, clubId, f).next() < (v - WM254.least) / (WM254.max - WM254.least)) {
      if (v - WM254.drop > WM254.least) fam[f] = v - WM254.drop
      else delete fam[f]
    }
  }
  fam[formation] = Math.min(WM254.max, familiarityOf(club, formation) + gain)
}

/** WM-254: at the rollover each value's part above 38 × `fall`, rounded down; a value reaching 38 is left out. */
export function fallFamiliarity(world: World): void {
  for (const club of Object.values(world.clubs)) {
    const fam = club.familiarity
    if (!fam) continue
    for (const f of Object.keys(fam) as FormationId[]) {
      const v = WM254.least + Math.floor((fam[f]! - WM254.least) * WM254.fall)
      if (v > WM254.least) fam[f] = v
      else delete fam[f]
    }
  }
}

/**
 * WM-254: a clone joins `buyerId` from `sellerId`: each of the buyer's values, over every formation either club stores, moves
 * 1/`newcomer` of the way towards the seller's, a formation either does not store read as 38, rounded to the nearest whole number;
 * a value reaching 38 is left out.
 */
export function joinFamiliarity(world: World, buyerId: ClubId, sellerId: ClubId): void {
  const buyer = world.clubs[buyerId], seller = world.clubs[sellerId]
  if (!buyer || !seller) return
  const fam = (buyer.familiarity ??= {}), from = seller.familiarity ?? {}
  for (const f of new Set([...Object.keys(fam), ...Object.keys(from)]) as Set<FormationId>) {
    const old = familiarityOf(buyer, f), sellerValue = familiarityOf(seller, f)
    const v = Math.round(old + (sellerValue - old) / WM254.newcomer)
    if (v > WM254.least) fam[f] = v
    else delete fam[f]
  }
}
