// the clones of each club, so a match finds its two clubs' clones without scanning the world. The index is built from
// one scan of world.clones on first read and dropped by clubsChanged wherever a clone joins or leaves the world; a clone who
// changes club (setClub) moves between two lists; a copy of the world (a save, the lookahead's structuredClone) has a clones record of its own and so
// an index of its own. Each club's list is in ascending clone id, the order of Object.values(world.clones). The same
// scan lists each club's clones lent out, and a loan that starts or ends moves the clone in or out of his owner's list.
import type { ClubId } from './ids.ts'
import type { Clone, World } from './types.ts'

/** The world's clubs, in ascending id: a record's integer keys come out in that order. */
export const clubIdsOf = (world: World): ClubId[] => Object.keys(world.clubs).map(Number) as ClubId[]

const NONE: readonly Clone[] = Object.freeze([])
interface ClubIndex { clubs: Map<ClubId, Clone[]>; lent: Map<ClubId, Clone[]> }
const indexes = new WeakMap<World['clones'], ClubIndex>()

// With the check on, every read compares the index with a full scan and throws on a difference (its unit test, and its
// whole-suite and balance runs through a loader that turns it on).
let checking = false
/** Turns the full-scan comparison on or off. */
export const setClubIndexCheck = (on: boolean): void => { checking = on }

function add(lists: Map<ClubId, Clone[]>, k: ClubId, c: Clone): void {
  const list = lists.get(k)
  if (list) list.push(c)
  else lists.set(k, [c])
}

function indexOf(world: World): ClubIndex {
  let index = indexes.get(world.clones)
  if (index) return index
  index = { clubs: new Map(), lent: new Map() }
  for (const c of Object.values(world.clones)) {
    if (c.clubId !== null) add(index.clubs, c.clubId, c)
    if (c.loan) add(index.lent, c.loan.ownerId, c)
  }
  indexes.set(world.clones, index)
  return index
}

function check(world: World, k: ClubId, got: readonly Clone[], of: (c: Clone) => ClubId | null | undefined): void {
  const want = Object.values(world.clones).filter((c) => of(c) === k)
  if (want.length !== got.length || want.some((c, i) => c !== got[i])) {
    throw new Error(`club index of club ${k} differs from a scan: ${got.map((c) => c.id).join(',')} against ${want.map((c) => c.id).join(',')}`)
  }
}

/** The clones of club `k`, in ascending clone id; the caller must not change the list. */
export function clonesOfClub(world: World, k: ClubId): readonly Clone[] {
  const got = indexOf(world).clubs.get(k) ?? NONE
  if (checking) check(world, k, got, (c) => c.clubId)
  return got
}

/** the clones club `k` lent out (WM-270), in ascending clone id; the caller must not change the list. */
export function clonesLentBy(world: World, k: ClubId): readonly Clone[] {
  const got = indexOf(world).lent.get(k) ?? NONE
  if (checking) check(world, k, got, (c) => c.loan?.ownerId)
  return got
}

/** Takes `c` out of club `from`'s list and puts him in club `to`'s by id, each a new list, so a list a caller holds stays as it was. */
function move(lists: Map<ClubId, Clone[]>, c: Clone, from: ClubId | null, to: ClubId | null): void {
  if (from === to) return
  if (from !== null) lists.set(from, (lists.get(from) ?? []).filter((x) => x !== c))
  if (to !== null) {
    const list = lists.get(to) ?? []
    let at = list.length
    while (at > 0 && list[at - 1].id > c.id) at--
    lists.set(to, [...list.slice(0, at), c, ...list.slice(at)])
  }
}

/** clone `c` went from club `from` to club `to` (null: none). One not in the world yet, or left it, drops the index. */
export function cloneMoved(world: World, c: Clone, from: ClubId | null, to: ClubId | null): void {
  const index = indexes.get(world.clones)
  if (!index) return
  if (world.clones[c.id] !== c) indexes.delete(world.clones)
  else move(index.clubs, c, from, to)
}

/** clone `c`'s loan from `owner` started (`on`) or ended. */
export function loanMoved(world: World, c: Clone, owner: ClubId, on: boolean): void {
  const index = indexes.get(world.clones)
  if (index) move(index.lent, c, on ? null : owner, on ? owner : null)
}

/** A clone joined the world or left it: the index is built again on the next read. */
export const clubsChanged = (world: World): void => { indexes.delete(world.clones) }
