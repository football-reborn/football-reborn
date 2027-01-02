// WM-245: the pending transfers, purchases agreed outside a window that move their clone as the next window opens.
// What the checks read of them: a club's committed fees, its pending arrivals and departures, and a clone's pending transfer.
import { clonesLentBy } from './club-index.ts'
import { WM91, WM253 } from './constants.ts'
import type { CloneId, ClubId } from './ids.ts'
import type { Clone, PendingTransfer, PendingWindow, World } from './types.ts'

/** WM-92, WM-270: the club whose clone `c` is on the market: his owner while he is on loan, his club otherwise. */
export const ownerOf = (c: Clone): ClubId | null => (c.loan ? c.loan.ownerId : c.clubId)

/** The pending transfers, in agreement order; none for a world without one. */
export const pendingTransfers = (world: World): readonly PendingTransfer[] => world.pendingTransfers ?? []
/** The clone's pending transfer, if any. */
export const pendingOf = (world: World, cloneId: CloneId): PendingTransfer | undefined => pendingTransfers(world).find((p) => p.cloneId === cloneId)
/** Club `k`'s pending arrivals, in agreement order. */
export const pendingArrivals = (world: World, k: ClubId): PendingTransfer[] => pendingTransfers(world).filter((p) => p.buyerId === k)
/** WM-41: whether pending transfer `t` is for next season: its window's season is later than the world's. */
export const nextSeasonArrival = (world: World, t: Pick<PendingTransfer, 'season'>): boolean => t.season > world.season
/**
 * WM-41: club `k`'s pending arrivals that add a squad place, leaving out a clone it already holds (a loanee it buys from his
 * owner, who counts in its squad already); a clone gone from the world still counts.
 */
export const joiningCount = (world: World, k: ClubId): number =>
  pendingArrivals(world, k).filter((p) => world.clones[p.cloneId]?.clubId !== k).length
/** WM-41: club `k`'s pending arrivals that add a squad place and are not for next season. */
export const joiningCountThisSeason = (world: World, k: ClubId): number =>
  pendingArrivals(world, k).filter((p) => !nextSeasonArrival(world, p) && world.clones[p.cloneId]?.clubId !== k).length
/** WM-41: club `k`'s pending arrivals that add a squad place and are for next season. */
export const joiningCountNextSeason = (world: World, k: ClubId): number =>
  pendingArrivals(world, k).filter((p) => nextSeasonArrival(world, p) && world.clones[p.cloneId]?.clubId !== k).length
/**
 * WM-41: the places taken of club `k`'s WM41.max: its eligible clones, `squad` of them, its pending arrivals and the clones it lent
 * out. A caller adds the talks of its own that would take one more. Kept for the AI clubs' own choices (accord.ts, ai/*), whose
 * decisions count every pending arrival; a deal's place rule reads placesTakenThisSeason.
 */
export const placesTaken = (world: World, k: ClubId, squad: number): number => squad + joiningCount(world, k) + clonesLentBy(world, k).length
/**
 * WM-41: the places taken of club `k`'s WM41.max this season: its eligible clones, `squad` of them, its pending arrivals that are
 * not for next season (a clone it already holds counts once) and the clones it lent out.
 */
export const placesTakenThisSeason = (world: World, k: ClubId, squad: number): number => squad + joiningCountThisSeason(world, k) + clonesLentBy(world, k).length
/**
 * WM-253: what a clone's score of a pre-contract with club `k` loses to those it has signed: `crowd.per` for each beyond
 * `crowd.free`, as every one of them was promised a place in next season's squad.
 */
export const preContractCrowd = (world: World, k: ClubId): number =>
  WM253.crowd.per * Math.max(0, pendingArrivals(world, k).filter((p) => p.preContract).length - WM253.crowd.free)
/** Club `k`'s pending departures, in agreement order. */
export const pendingDepartures = (world: World, k: ClubId): PendingTransfer[] => pendingTransfers(world).filter((p) => p.sellerId === k)
/**
 * The fees club `k` committed to its pending arrivals, in k: its budget less them is what a fee is checked against. WM-41:
 * the fee of an agreed purchase of `k`'s waiting for a free place counts too, unless it is `except`. WM-311: a purchase
 * waiting for the money is not committed.
 */
export const committedK = (world: World, k: ClubId, except?: number): number =>
  pendingArrivals(world, k).reduce((t, p) => t + p.feeK, 0)
  + (world.market?.negotiations ?? []).reduce((t, n) =>
    n.status === 'open' && n.buyerId === k && n.waiting?.place !== undefined && n.waiting.money === undefined && n.id !== except ? t + (n.fee?.agreedK ?? 0) : t, 0)
/**
 * The agreed wages a matchday of club `k`'s pending arrivals, in k; WM-253: with `nextSeason` false, for this season's wage
 * bill, a pre-contract's is left out, since his wage starts with the next season; WM-270: so is an arrival already at club
 * `k`, whose loan's share is in this season's bill.
 */
export const arrivalWagesK = (world: World, k: ClubId, nextSeason = true): number =>
  pendingArrivals(world, k).reduce((t, p) => (
    nextSeason ? t + p.wageK : !p.preContract && world.clones[p.cloneId]?.clubId !== k ? t + p.wageK : t
  ), 0)
/** The window a purchase agreed on matchday `matchday` takes effect in: this season's winter one up to matchday 19, else next summer's. */
export const joinsWindow = (season: number, matchday: number): PendingWindow =>
  (matchday <= WM91.winterAfterMatchday ? { window: 'winter', season } : { window: 'summer', season: season + 1 })
/**
 * Whether pending transfer `t` completes as its window opens: for a purchase the clone is still at the seller and both clubs are in
 * the world; WM-245: for a free agent's pending signing (`sellerId` null) the clone is still a free agent and the buyer is in
 * the world.
 */
export const moves = (world: World, t: PendingTransfer): boolean => {
  if (!Object.hasOwn(world.clones, t.cloneId) || !Object.hasOwn(world.clubs, t.buyerId)) return false
  if (t.sellerId === null) return world.clones[t.cloneId].clubId === null   // WM-245: a pending signing moves a free agent
  return world.clones[t.cloneId].clubId === t.sellerId && Object.hasOwn(world.clubs, t.sellerId)
}
/**
 * The pending transfers due as `window` of `season` opens: that window's and any earlier one's, in agreement order; never a
 * pre-contract, which moves at the rollover (WM-253).
 */
export const dueAt = (world: World, at: PendingWindow): PendingTransfer[] =>
  pendingTransfers(world).filter((p) => !p.preContract && (p.season < at.season || (p.season === at.season && (p.window === at.window || p.window === 'summer'))))
