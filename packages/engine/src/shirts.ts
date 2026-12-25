// Shirt numbers (WM-147; runtime-design §9.10 step 6). Every club change goes through setClub, and every signing
// through signClone. After a club's first assignment a clone takes a number of his role (WM-147). A clone only ever takes
// a free number, so nobody is displaced and no clash can arise; nothing here draws.
import { cloneMoved, clonesOfClub } from './club-index.ts'
import { WM18, WM147 } from './constants.ts'
import { joinFamiliarity } from './familiarity.ts'
import type { ClubId } from './ids.ts'
import type { Clone, FormationId, Lineup, Slot, World } from './types.ts'

// The lowest number from 1 that no clone of the club wears.
function lowestFree(taken: ReadonlySet<number | null>): number {
  let n: number = WM147.min
  while (taken.has(n)) n++
  return n
}

/** WM-173: a clone that leaves its club, or the world, leaves the club's takers' lists. */
export function leaveTakers(world: World, clone: Clone): void {
  const t = clone.clubId === null ? undefined : world.clubs[clone.clubId]?.takers
  if (!t) return
  for (const k of ['penalty', 'freeKick', 'corner'] as const) t[k] = t[k].filter((id) => id !== clone.id)
}

const inWindow = (world: World) => world.phase.kind === 'summer-window' || world.phase.kind === 'winter-window'

/**
 * Moves a clone to `clubId` (null: no club). It gives its number up at once; in a window it takes a
 * number of his role at the new club (WM-147), as does an emergency signing before a match (`arrival`, WM-185) and an Accord sale (WM-241); in the drafts
 * and the upkeep the number waits for assignShirts.
 */
export function setClub(world: World, clone: Clone, clubId: ClubId | null, opts: { arrival?: boolean } = {}): void {
  if (clone.clubId !== null && clone.clubId !== clubId) leaveTakers(world, clone)
  if (clone.clubId !== clubId) {
    delete clone.listed       // a listing lasts while the clone stays at the club
    delete clone.askingK      // WM-310: the asking price and unsold windows go with the listing
    delete clone.listedWindows
    delete clone.notForSale   // WM-95: the Not for sale mark too
    delete clone.loanListed   // WM-274: a loan listing lasts while the clone stays at the club
  }
  const from = clone.clubId
  clone.clubId = clubId
  cloneMoved(world, clone, from, clubId)
  clone.shirt = null
  if (clubId === null || !(inWindow(world) || opts.arrival)) return
  clone.shirt = roleFree(new Set(clonesOfClub(world, clubId).map((c) => c.shirt)), clone.mainPosition)
}

/**
 * A signing: the clone arrives at `clubId` from another club or from the free agents, and starts counting his matches
 * there from 0 (WM-195: every arrival at a new club). A clone's first club, in the season-1 draft or the
 * youth draft, is set by setClub alone and starts no count. WM-42's upkeep, WM-185's emergency signing, WM-128's entry
 * draft, a negotiation's purchase or free-agent signing and WM-90's replacement sign here. One who comes from another club
 * moves the club's familiarity with each formation 1/25 of the way towards that club's (WM-254); a free agent moves nothing.
 */
export function signClone(world: World, clone: Clone, clubId: ClubId, opts: { arrival?: boolean } = {}): void {
  const from = clone.clubId
  if (from !== null && from !== clubId) joinFamiliarity(world, clubId, from)   // WM-254: a clone from another club
  setClub(world, clone, clubId, opts)
  clone.freeSeasons = 0
  clone.joinedSeason = world.season
  clone.clubMatches = 0
}

const CLASSIC: Partial<Record<Slot, readonly number[]>> = WM147.classic
const CLASSIC_ORDER = Object.keys(CLASSIC) as Slot[]
// A slot with no row is served last, so it cannot take a number a listed slot wants.
const classicRank = (slot: Slot) => { const r = CLASSIC_ORDER.indexOf(slot); return r < 0 ? CLASSIC_ORDER.length : r }

// WM-147: the first free number of the slot's row, else the lowest free number from WM147.rest.
function roleFree(taken: ReadonlySet<number | null>, slot: Slot): number {
  const n = CLASSIC[slot]?.find((x) => !taken.has(x))
  if (n !== undefined) return n
  let m: number = WM147.rest
  while (taken.has(m)) m++
  return m
}

/**
 * WM-147: the number of each slot of `formation`, in lineup order. Slots are served in the order of
 * WM147.classic, a repeated slot in lineup order, and each takes the first number of its list still
 * free, or the lowest free number once its list is used up; every formation of WM-18 gets 1–11 once.
 */
export function classicNumbers(formation: FormationId): number[] {
  const slots = WM18.formations[formation]
  const numbers: number[] = []
  const taken = new Set<number>()
  for (const i of slots.map((_, i) => i).sort((a, b) => classicRank(slots[a]) - classicRank(slots[b]) || a - b)) {
    numbers[i] = CLASSIC[slots[i]]?.find((n) => !taken.has(n)) ?? lowestFree(taken)
    taken.add(numbers[i])
  }
  return numbers
}

/**
 * At every club, each clone with no number, in ascending id, takes a number of his role (WM-147); numbers held stay.
 * `elevens`, given at the end of the season-1 draft, first gives each starter of a club the number
 * classicNumbers sets for its slot, so the rest of that club takes a number of his role, which after 1–11 is 12 upwards.
 */
export function assignShirts(world: World, elevens: Readonly<Record<ClubId, Lineup>> = {}): void {
  const byClub = new Map<ClubId, Clone[]>()
  for (const c of Object.values(world.clones)) {
    if (c.clubId === null) continue
    const squad = byClub.get(c.clubId)
    if (squad) squad.push(c)
    else byClub.set(c.clubId, [c])
  }
  for (const [clubId, squad] of byClub) {
    const taken = new Set(squad.map((c) => c.shirt))
    const eleven = elevens[clubId]
    if (eleven) {
      const numbers = classicNumbers(eleven.formation)
      eleven.starters.forEach((id, i) => {
        const c = world.clones[id]
        if (c.shirt !== null || taken.has(numbers[i])) return
        c.shirt = numbers[i]
        taken.add(c.shirt)
      })
    }
    for (const c of squad.filter((x) => x.shirt === null).sort((a, b) => a.id - b.id)) {
      c.shirt = roleFree(taken, c.mainPosition)
      taken.add(c.shirt)
    }
  }
}
