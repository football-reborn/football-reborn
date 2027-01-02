// The AI side of the market (WM-90, WM-93…WM-97, WM-108…WM-112; runtime-design §9.11, §9.13): the selling club's
// reservation price and fee answers, the clone's reservation wage, refusals and personal-terms answers, and the AI club as
// buyer: its financial plan, transfer list, targets, bids, terms and renewals. Nothing here draws: a negotiation's two draws
// come from its own stream and the clubs' order from the day's 'window' stream (negotiation.ts); every choice is a pure
// function of the world, and every tie goes to the lower clone id (WM-10).
import { stream } from '../rng.ts'
import { ageOf } from '../ageing.ts'
import { clonesLentBy, clonesOfClub, clubIdsOf } from '../club-index.ts'
import { NO_MANAGERS, type Managers } from '../coach.ts'
import { WM18, WM24, WM34, WM39, WM41, WM91, WM92, WM93, WM94, WM97, WM99, WM108, WM109, WM110, WM111, WM253, WM310, WM312 } from '../constants.ts'
import { ambitionZ, demand, saleKeepsSquad } from '../contracts.ts'
import type { Derived } from '../derived.ts'
import { familiarityReader } from '../familiarity.ts'
import { divisionOf, matchdayOf } from '../fixtures.ts'
import { reserveK, wageBillK } from '../finance.ts'
import type { CloneId, ClubId, DnaId } from '../ids.ts'
import { available, bestLineup, formationLineups, openingLineups } from '../lineup.ts'
import { loansOut, ownerOf } from '../loans.ts'
import { exp, ln, pow } from '../math.ts'
import { arrivalWagesK, committedK, pendingArrivals, pendingDepartures, pendingOf, pendingTransfers, placesTaken, preContractCrowd } from '../pending.ts'
import { SLOT_INDEX } from '../positions.ts'
import { offence, resistance, slotValue, slotValues, teamPhases } from '../strength.ts'
import type { Clone, LeagueMeans, Lineup, MarketNeed, Negotiation, NegotiationKind, Role, Session, Slot, World } from '../types.ts'
import { ROLES } from '../world.ts'
import { draftScore } from './draft.ts'
import { freeInSummer, loanList, markedBy, transferList } from './market-lists.ts'
import { askEstimate, askingBase, askingCut, askLow, estimate, limitBase, notForSaleFloorK } from './market-price.ts'
import { buyAge, floorFactor, halveGap, joinChance, lengthAsk, lengthReservation, raiseOffer, termsFloor } from './market-score.ts'
export {
  agreedScore, buyAge, cloneScore, floorFactor, halveGap, joinChance, lengthAsk, lengthReservation, loanParts, moveParts, phi, placeAt, raiseOffer, reservationWage, termsFloor, type Refusal,
} from './market-score.ts'
export {
  askEstimate, askingBase, askingCut, askingMargin, askingPrice, askingWindow, bargainChance, bargainRatio, defaultAskingK, limitBase, marketAgeFactor, moneyOf,
  notForSaleFloorK, reservationPrice, windowFactor,
} from './market-price.ts'
export { freeInSummer, isListed, listingRefusal, loanListingRefusal } from './market-lists.ts'

/**
 * What the market reads of the world through one window day, kept until a deal completes (`changed`): the clubs' current
 * auto-lineups (WM-24 with WM-75's rotation, against their division's strength means: those WM-17 fixed at matchday 1, or
 * before it those the season would fix as the day begins), the eligible squads and free agents, the wage bills, the
 * demands, the transfer lists and the fee estimates. `isAi` is the AI-club rule: every club but the user's, and the user's
 * too when the harness plays it (WM-114).
 */
export interface MarketDay {
  isAi(k: ClubId | null): boolean
  lineup(k: ClubId): Lineup | null
  /** WM-97: λ, ln O + ln Rs (WM-23) of the club's current lineup (`lineup(k)`); null when it fields none. */
  level(k: ClubId): number | null
  /** The club's eligible clones, ascending id. */
  squad(k: ClubId): readonly Clone[]
  /** The eligible free agents, ascending id. */
  freeAgents(): readonly Clone[]
  /** The eligible free agents of the role (every role for null), by draft score highest first, ties to the lower id. */
  freeByScore(r: Role | null): readonly Clone[]
  /** The eligible free agents of the role (every role for null), by demanded wage lowest first, ties to the lower id. */
  freeByWage(r: Role | null): readonly Clone[]
  /** Every club's eligible clones, ascending id. */
  clubClones(): readonly Clone[]
  /** Every club's eligible clones of the role (every role for null), by market value lowest first, ties to the lower id. */
  clubByValue(r: Role | null): readonly Clone[]
  /** WM-87: the club's wage bill per matchday, youth agreements included. */
  bill(k: ClubId): number
  /** WM-108: the club's wage bill per matchday as the next season begins (nextBillK), its pending arrivals left out. */
  nextBill(k: ClubId): number
  demand(cloneId: CloneId): { wageK: number; years: number }
  /** WM-95: the clone is on its AI club's transfer list. */
  listed(c: Clone): boolean
  /** WM-95: the clone is marked Not for sale by his club, the user's mark or the AI rule's (markedBy). */
  marked(c: Clone): boolean
  /** WM-274: the club's loan list, as the day reads it (its talks and pending transfers are checked at the call). */
  loanList(k: ClubId): ReadonlySet<CloneId>
  /**
   * WM-94 without the noise, the unsettled factor and the buyer's wealth: what a buyer works out of a club clone's reservation
   * price (its place, its club's money, its age and the window).
   */
  ask(c: Clone): number
  /** WM-94: the factor a seller asks of buyer `k` for its wealth: the poorest quarter of the clubs by expected revenue, the richest. */
  buyer(k: ClubId): number
  /** The club's current starters and each lineup slot's bench cover (its best eligible non-starter there); null without a lineup. */
  covers(k: ClubId): ReadonlySet<CloneId> | null
  /** Each lineup slot's bench-cover slot value, the starter's with no bench; null without a lineup. */
  coverValues(k: ClubId): Float64Array | null
  /** WM-94: the club's `WM94.topCount` most valuable eligible clones, ties to the lower id. */
  top(k: ClubId): ReadonlySet<CloneId>
  /** WM-97, WM-144: the clone's legend played for the club; false for every clone in a world without the link. */
  played(k: ClubId, c: Clone): boolean
  /**
   * A deal completed. A renewal moves no clone and no money and changes only its clone's contract, which only that clone's fee
   * estimate reads (WM-94's last season); a move drops every cache but the division means and, of the clubs it does not touch, the
   * lineups, their λ, the bench covers, the most valuable clones and the demands, which read nothing the move changes.
   */
  changed(deal: Pick<Negotiation, 'kind' | 'buyerId' | 'sellerId' | 'cloneId'>): void
  /** the moves completed since the day was read, so a list kept outside knows when to read the day again. */
  moves(): number
}

interface Index { members: Map<ClubId, readonly Clone[]>; squads: Map<ClubId, readonly Clone[]>; bills: Map<ClubId, number> }
/** The day's eligible clones in ascending id, with no club and at the clubs, and the orders the searches read them in. */
interface Everyone { free: Clone[]; all: Clone[]; sorted: Map<string, Clone[]> }

export function marketDay(world: World, d: Derived, userAi = false, managers: Managers = NO_MANAGERS, exPlayers?: Session['exPlayers']): MarketDay {
  const legends = new Map<ClubId, ReadonlySet<DnaId>>()
  const means = new Map<number, LeagueMeans>()
  const kept = new Map<ClubId, Lineup | null>(), levels = new Map<ClubId, number | null>(), assigned = new Map<ClubId, Lineup[]>()
  let index: Index | null = null, everyone: Everyone | null = null, moves = 0
  // the clubs of the moves since the index was read, read again on the next read, and those of the renewals, whose wages it
  // reads with the next move
  const moved = new Set<ClubId>(), renewed = new Set<ClubId>()
  // a club's optimal assignment per formation, shared by the division's means and the club's lineup until a deal completes
  const formations = (k: ClubId) => {
    let f = assigned.get(k)
    if (!f) assigned.set(k, (f = formationLineups(world, d, k, { rotation: true, competition: divisionOf(world, k), pool: members(k), manager: managers(k) })))
    return f
  }
  const demands = new Map<CloneId, { wageK: number; years: number }>()
  let lists = new Map<ClubId, Set<CloneId>>(), loanLists = new Map<ClubId, Set<CloneId>>(), asks = new Map<CloneId, number>(), marks = new Map<ClubId, Set<CloneId>>()
  const coverSets = new Map<ClubId, Set<CloneId> | null>(), coverVals = new Map<ClubId, Float64Array | null>(), tops = new Map<ClubId, Set<CloneId>>()
  let quarters: [number, number] | null = null
  const meansOf = (v: number) => {
    let m = world.seasonState.divisions[v].leagueMeans ?? means.get(v)
    if (!m) { m = openingLineups(world, d, world.divisions[v].clubIds, v, managers, formations).means; means.set(v, m) }
    return m
  }
  const readClub = (x: Index, k: ClubId): void => {
    const own = clonesOfClub(world, k)
    x.members.set(k, own)
    x.squads.set(k, own.filter((c) => ageOf(c, world.season) >= WM39.eligibleAge))
    let bill = 0
    for (const c of own) if (c.contract) bill += c.loan ? Math.round((c.contract.wageK * c.loan.share) / 100) : c.contract.wageK
    for (const c of clonesLentBy(world, k)) if (c.contract) bill += c.contract.wageK - Math.round((c.contract.wageK * c.loan!.share) / 100)
    x.bills.set(k, bill)
  }
  const built = (): Index => {
    if (!index) {
      index = { members: new Map(), squads: new Map(), bills: new Map() }
      for (const k of clubIdsOf(world)) readClub(index, k)
      moved.clear(); renewed.clear()
    } else if (moved.size > 0) {
      for (const k of new Set([...moved, ...renewed])) readClub(index, k)
      moved.clear(); renewed.clear()
    }
    return index
  }
  const eligible = (): Everyone => {
    if (everyone) return everyone
    const free: Clone[] = [], all: Clone[] = []
    for (const c of Object.values(world.clones)) if (ageOf(c, world.season) >= WM39.eligibleAge) (c.clubId === null ? free : all).push(c)
    return (everyone = { free, all, sorted: new Map() })
  }
  /** Every clone of the club, academy included, ascending id. */
  const members = (k: ClubId): readonly Clone[] => built().members.get(k) ?? []
  // the candidate searches' indexes (WM-109, WM-90): one role's (or every role's) clones in the order a search reads them
  const sortedBy = (key: string, from: () => readonly Clone[], r: Role | null, by: (c: Clone) => number) => {
    const x = eligible(), k = `${key}:${r ?? ''}`
    let out = x.sorted.get(k)
    if (!out) {
      const val = new Map<CloneId, number>()
      out = from().filter((c) => r === null || c.role === r)
      for (const c of out) val.set(c.id, by(c))
      out.sort((a, b) => val.get(a.id)! - val.get(b.id)! || a.id - b.id)
      x.sorted.set(k, out)
    }
    return out
  }
  const day: MarketDay = {
    played(k, c) {
      let s = legends.get(k)
      if (!s) legends.set(k, (s = new Set(exPlayers?.get(k))))
      return s.has(c.dnaId)
    },
    isAi: (k) => k !== null && (k !== world.userClubId || userAi),
    lineup(k) {
      if (!kept.has(k)) {
        const v = divisionOf(world, k)
        // fewer than 11 available: no lineup, so every clone would start there and none is a starter (WM-24)
        kept.set(k, available(world, k, v, members(k)).length < WM24.size ? null : bestLineup(world, d, formations(k), meansOf(v), managers(k), familiarityReader(world, k)))
      }
      return kept.get(k)!
    },
    level(k) {
      if (!levels.has(k)) {
        const lineup = day.lineup(k)
        if (!lineup) levels.set(k, null)
        else {
          const p = teamPhases(world, d, lineup)
          levels.set(k, ln(offence(p)) + ln(resistance(p)))
        }
      }
      return levels.get(k)!
    },
    squad: (k) => built().squads.get(k) ?? [],
    freeAgents: () => eligible().free,
    freeByScore: (r) => sortedBy('score', () => eligible().free, r, (c) => -draftScore(world, d, c.id)),
    freeByWage: (r) => sortedBy('wage', () => eligible().free, r, (c) => day.demand(c.id).wageK),
    clubClones: () => eligible().all,
    clubByValue: (r) => sortedBy('value', () => eligible().all, r, (c) => c.marketValueK),
    bill: (k) => built().bills.get(k) ?? 0,
    nextBill: (k) => nextBillK(world, k, members(k)),
    demand(id) {
      let x = demands.get(id)
      if (!x) demands.set(id, (x = demand(world, d, id)))
      return x
    },
    listed(c) {
      const k = c.clubId!
      let s = lists.get(k)
      if (!s) lists.set(k, (s = transferList(world, d, k, day)))
      return s.has(c.id)
    },
    marked(c) {
      const k = c.clubId
      if (k === null) return false
      if (!day.isAi(k)) return c.notForSale === true
      let s = marks.get(k)
      if (!s) marks.set(k, (s = markedBy(world, d, k, day)))
      return s.has(c.id)
    },
    loanList(k) {
      let s = loanLists.get(k)
      if (!s) loanLists.set(k, (s = loanList(world, d, k, day)))
      return s
    },
    ask(c) {
      let x = asks.get(c.id)
      if (x === undefined) {
        if (c.listed === true && c.askingK !== undefined) x = c.askingK
        // WM-310 (2): an AI club's price falls by (1 − cut)^t, never below WM310.floor × his market value (a price already
        // under it is not cut) nor WM-99's fee minimum
        else if (c.clubId !== null && c.listed !== true && day.listed(c)) {
          const e = estimate(world, d, c, day)
          x = Math.max(WM99.fee.min, e * pow(1 - askingCut(world, d, c, day), c.listedWindows ?? 0), Math.min(e, WM310.floor * c.marketValueK))
        }
        else x = estimate(world, d, c, day)
        asks.set(c.id, x)
      }
      return x
    },
    buyer(k) {
      if (!quarters) {
        const r = Object.values(world.clubs).map((c) => c.finance.expectedRevenueK).sort((a, b) => a - b)
        quarters = [r[Math.floor(r.length / 4)], r[Math.floor((3 * r.length) / 4)]]
      }
      const x = world.clubs[k].finance.expectedRevenueK
      return x < quarters[0] ? WM94.poorest : x >= quarters[1] ? WM94.richest : 1
    },
    covers(k) {
      let set = coverSets.get(k)
      if (set === undefined) {
        const lineup = day.lineup(k)
        set = null
        if (lineup) {
          const xi = new Set(lineup.starters), slots = WM18.formations[lineup.formation]
          const bench = day.squad(k).filter((c) => !xi.has(c.id)).map((c) => ({ id: c.id, values: slotValues(d, c.id) }))
          const vals = new Float64Array(slots.length)
          set = new Set(xi)
          slots.forEach((slot, i) => {
            const j = SLOT_INDEX[slot]
            let best: { id: CloneId; values: Float64Array } | null = null
            for (const b of bench) if (best === null || b.values[j] > best.values[j]) best = b
            if (best) set!.add(best.id)
            vals[i] = best ? best.values[j] : slotValue(d, lineup.starters[i], slot)
          })
          coverVals.set(k, vals)
        } else coverVals.set(k, null)
        coverSets.set(k, set)
      }
      return set
    },
    coverValues(k) {
      day.covers(k)
      return coverVals.get(k)!
    },
    top(k) {
      let t = tops.get(k)
      if (!t) {
        const squad = [...day.squad(k)].sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)
        tops.set(k, (t = new Set(squad.slice(0, WM94.topCount).map((c) => c.id))))
      }
      return t
    },
    changed(deal) {
      asks.delete(deal.cloneId)
      if (deal.kind === 'renewal') {
        const at = world.clones[deal.cloneId].clubId
        renewed.add(deal.buyerId)
        marks.delete(deal.buyerId)   // the clone's last season may be over
        if (at !== null) renewed.add(at)   // a loanee's borrower pays part of the new wage
        return
      }
      everyone = null; lists = new Map(); loanLists = new Map(); asks = new Map(); marks = new Map()
      moves++
      demands.delete(deal.cloneId)
      for (const k of [deal.buyerId, deal.sellerId]) {
        if (k === null) continue
        moved.add(k)
        for (const m of [kept, levels, assigned, coverSets, coverVals, tops]) m.delete(k)
        for (const c of clonesOfClub(world, k)) demands.delete(c.id)   // a seller's replacement was a free agent, with a free agent's demand (WM-96)
      }
    },
    moves: () => moves,
  }
  return day
}

/**
 * WM-97: a clone aged WM97.unsettledFrom or more is unsettled when z(ambition) > 0.5 and it started fewer than 30% of the
 * matchdays of this season and the last. On a matchday (a renewal's answer as matchday n is played) this season's matchdays
 * are 1…n. A clone under that age is never unsettled.
 */
export const unsettled = (world: World, c: Clone): boolean => startsShare(world, c) !== null
/** WM-97: an unsettled clone's starts share over those matchdays, below WM97.playPct%; null for a clone who is not unsettled. */
function startsShare(world: World, c: Clone): number | null {
  if (ageOf(c, world.season) < WM97.unsettledFrom) return null
  const p = world.phase
  const now = p.kind === 'winter-window' ? WM91.winterAfterMatchday : matchdayOf(p) ?? 0
  const matchdays = now + (world.season > 1 ? WM34.matchdays : 0)
  if (matchdays <= 0 || ambitionZ(c) <= WM97.ambZ) return null
  const share = (c.seasonStats.starts + c.lastSeason.starts) / matchdays
  return share < WM97.playPct / 100 ? share : null
}
/** WM-97: the chance that clone `c` refuses renewal talks for his place: 0 when settled, else from `least` at the bar to `most` with no start. */
export function placeRefusal(world: World, c: Clone): number {
  const share = startsShare(world, c)
  if (share === null) return 0
  const { least, most } = WM97.placeRefusal
  return most - (most - least) * share / (WM97.playPct / 100)
}

/** WM-97: some starter of club `k`'s current auto-lineup is worse than clone `c` in that starter's slot (any clone when `k` fields none). */
export function wouldStart(d: Derived, c: Clone, lineup: Lineup | null): boolean {
  if (!lineup) return true
  const slots = WM18.formations[lineup.formation]
  return lineup.starters.some((x, i) => slotValue(d, c.id, slots[i]) > slotValue(d, x, slots[i]))
}

/**
 * WM-108, WM-245: a purchase agreed now moves in the next summer window, the world being on a matchday after the winter
 * window, so the buyer's wage room counts the next season's wage bill.
 */
export const nextSeasonMove = (world: World): boolean =>
  WM108.nextBill && (matchdayOf(world.phase) ?? 0) > WM91.winterAfterMatchday
/** WM-108: a club clone's wage per matchday in the next season: a renewal's new wage, none for a contract ending with this season. */
const nextWageK = (world: World, c: Clone): number =>
  !c.contract ? 0 : c.contract.renewalWageK ?? (c.contract.academy || c.contract.untilSeason > world.season ? c.contract.wageK : 0)
/**
 * WM-108: club `k`'s wage bill per matchday as the next season begins, its pending arrivals left out (aiPlan adds them). A
 * loanee's whole wage is his owner's next season. WM-270: a pending departure leaves his owner's next bill, a loanee included.
 */
function nextBillK(world: World, k: ClubId, members: readonly Clone[]): number {
  let bill = 0
  for (const c of members) if (!c.loan) bill += nextWageK(world, c)
  for (const c of loansOut(world, k)) bill += nextWageK(world, c)
  for (const p of pendingDepartures(world, k)) {
    const c = world.clones[p.cloneId]
    if (c && ownerOf(c) === k) bill -= nextWageK(world, c)
  }
  return bill
}

/**
 * WM-108: the AI club's financial plan, in k: the reserve, the annual wage room and the fee limit. WM-245: the budget is
 * less the fees committed to its pending arrivals, whose agreed wages count in its wage bill. For a purchase that moves in
 * the next summer window (nextSeasonMove; a renewal never does) the wage bill is the next season's (nextBillK). WM-253: a
 * pre-contract's agreed wage counts in the next season's bill only.
 */
export function aiPlan(
  world: World, clubId: ClubId, day?: MarketDay, renewal = false, next = !renewal && nextSeasonMove(world),
): { reserveK: number; wageRoomK: number; feeLimitK: number } {
  const f = world.clubs[clubId].finance, reserve = reserveK(world, clubId), free = freeBudgetK(world, clubId, reserve)
  let bill = arrivalWagesK(world, clubId, next)
  if (next) bill += day ? day.nextBill(clubId) : nextBillK(world, clubId, clonesOfClub(world, clubId))
  else if (day) bill += day.bill(clubId)
  else bill += wageBillK(world, clubId)
  return {
    reserveK: reserve,
    wageRoomK: WM108.wageShare * f.expectedRevenueK + WM108.fromBudget * free - WM34.matchdays * bill,
    feeLimitK: WM108.feeShare * free,
  }
}

/** WM-253, WM-111: club `k`'s open renewal talks with its own clones. */
const openRenewals = (world: World, k: ClubId): Negotiation[] =>
  (world.market?.negotiations ?? []).filter((n) => n.status === 'open' && n.kind === 'renewal' && n.buyerId === k)
/**
 * WM-253, WM-108: the annual wage room of club `k`'s pre-contracts: WM-108's on the next season's bill, that bill
 * with the wage each clone in open renewal talks with the club asks there (his demand, then his last counter), which the club
 * pays from the next season if he renews.
 */
export function preContractRoomK(world: World, k: ClubId, day?: MarketDay): number {
  const asks = openRenewals(world, k).reduce((t, n) => t + (n.terms?.askWageK ?? 0), 0)
  return aiPlan(world, k, day, false, true).wageRoomK - WM34.matchdays * asks
}

/** WM-108: the club's budget above its committed fees (WM-245) and its reserve, 0 at least. */
export const freeBudgetK = (world: World, clubId: ClubId, reserve = reserveK(world, clubId)): number =>
  Math.max(0, world.clubs[clubId].finance.budgetK - committedK(world, clubId) - reserve)
/** WM-108: the fee room of an AI club's plan, `aiPlan`'s feeLimitK without its wage bill (a link's budget check, WM-246). */
export const feeRoomK = (world: World, clubId: ClubId): number => WM108.feeShare * freeBudgetK(world, clubId)

export type Answer = { agree: number } | { counter: number } | { close: 'rejected' | 'terms' | 'walked-away' }

/**
 * WM-92, WM-253: whether club `buyer` may open a negotiation of `kind` for a clone whose open negotiations are `open`: a
 * renewal needs none open; a purchase needs every open one to be another club's purchase, in its fee stage or in
 * personal terms after its fee was agreed, loan or pre-contract, none a deal agreed and waiting for the seller's replacement
 * (WM-99); a pre-contract opens beside the clone's own club's renewal and other clubs' pre-contract, purchase and loan talks,
 * none waiting for a place, and an AI club
 * (`human` false) needs fewer than WM-92's 3 open pre-contracts by AI clubs (`ai`), while the user's club is held back by no
 * other club; WM-97: a free agent's signing opens beside other clubs' free-agent talks with him, none waiting, and an AI club
 * (`human` false) needs fewer than WM-92's 3 open free-agent talks by AI clubs (`ai`), while the user's club is held back by
 * no other club; a renewal opens beside pre-contract talks none waiting; an AI club (`human` false) also needs fewer than
 * WM-92's 3 open bids by AI clubs (`ai`), while the user's club is held back by no other club's bid.
 */
export function talksAllow(
  open: readonly Negotiation[], buyer: ClubId, kind: NegotiationKind, human = false, ai: (k: ClubId) => boolean = () => true,
): boolean {
  if (kind === 'pre-contract') {
    if (!open.every((n) => n.kind === 'renewal' || ((n.kind === 'pre-contract' || n.kind === 'purchase' || n.kind === 'loan') && n.buyerId !== buyer && !n.waiting))) return false
    if (human) return true
    let talks = 0
    for (const n of open) if (n.kind === 'pre-contract' && ai(n.buyerId)) talks++
    return talks < WM92.maxBids
  }
  if (kind === 'free-agent') {
    if (!open.every((n) => n.kind === 'free-agent' && n.buyerId !== buyer && !n.waiting)) return false
    if (human) return true
    let talks = 0
    for (const n of open) if (n.kind === 'free-agent' && ai(n.buyerId)) talks++
    return talks < WM92.maxBids
  }
  if (kind === 'renewal') return open.every((n) => n.kind === 'pre-contract' && !n.waiting)
  if (kind !== 'purchase' && kind !== 'loan') return open.length === 0
  // WM-92: a purchase and a loan open beside other clubs' purchases, loans and pre-contracts, each kind with its own cap of AI clubs
  if (!open.every((n) => (n.kind === 'purchase' || n.kind === 'loan' || n.kind === 'pre-contract') && n.buyerId !== buyer && !n.waiting)) return false
  if (human) return true
  let bids = 0
  for (const n of open) if (n.kind === kind && ai(n.buyerId)) bids++
  return bids < WM92.maxBids
}

/** WM-93: the seller's chance of a yes to an offer `x` times its price, rising: about one half at 1. */
export const yesChance = (x: number, slope: number = WM93.yesSlope): number => 1 / (1 + exp(-ln(x / WM93.yesMid) / slope))
/** WM-93: the seller's chance of ending the talks, when it says no, to an offer `x` times its price: falling, never certain. */
export const endChance = (x: number): number => WM93.endMax / (1 + exp(ln(x / WM93.endMid) / WM93.endSlope))

/**
 * WM-93: the selling club's answer to the
 * buyer's last fee offer F, `u` the answer's uniform draw: x = F / P, against 90% of P on the deadline day; a yes when u <
 * yesChance(x); the talks end when u < yesChance + (1 − yesChance) × endChance(x); otherwise a counter at the larger of R and 10%
 * above the larger of F and A, rounded up. P is R, or the larger of R and `agreedK`, the fee A another club agreed and
 * whose personal terms are open. No offer is refused on its size alone. WM-310: for a clone on his club's transfer list
 * with asking price `askingK` A, when no agreed fee is above A, an offer at A or above is agreed with no draw, R is at most A,
 * and at least the share of A the seller holds to at this offer (WM310.hold), the chance of a yes falls faster under it
 * (WM310.holdSlope), and every counter is at most A (P = max(R, agreedK) with R so bounded, and the counter capped at A); when `agreedK` is above
 * A the answer is as today, P = max(R, agreedK), even above A. A clone with no asking price (`askingK` null) is unchanged.
 */
export function feeAnswer(n: Negotiation, deadline: boolean, u: number, agreedK: number | null = null, askingK: number | null = null): Answer {
  const fee = n.fee!, drawnR = n.hidden.reservationK!
  const listed = askingK !== null && (agreedK === null || agreedK <= askingK)
  if (listed && fee.offerK >= askingK) return { agree: fee.offerK }
  const hold = listed ? WM310.hold[Math.min(fee.round, WM310.hold.length) - 1] * askingK : 0
  const R = listed ? Math.max(hold, Math.min(drawnR, askingK)) : drawnR, P = Math.max(R, agreedK ?? 0)
  const x = deadline ? (100 * fee.offerK) / (WM93.deadlineAcceptPct * P) : fee.offerK / P, yes = yesChance(x, listed ? WM310.holdSlope : WM93.yesSlope)
  if (u < yes) return { agree: fee.offerK }
  if (u < yes + (1 - yes) * endChance(x)) return { close: 'rejected' }
  const counter = Math.ceil(Math.max(R, (Math.max(fee.offerK, agreedK ?? 0) * (100 + WM93.counterPct)) / 100))
  return { counter: listed ? Math.min(askingK, counter) : counter }
}

/**
 * WM-97: the clone's answer to the buyer's last wage offer for its length: the whole floor of the offered length, at least
 * `leastPct`% of the demand (WM-97's, or the renewal's own in `hidden.leastPct`) and WM-96's minimum; it agrees at or above it,
 * counters at it on the deadline day, and otherwise counters at the floor or the halved gap, at most its ask for the length.
 */
export function termsAnswer(n: Negotiation, deadline: boolean): Answer {
  const t = n.terms!, offer = t.offerWageK!, years = t.offerYears!
  const floor = termsFloor(n.hidden.reservationWageK!, years, t.demandYears, t.demandWageK, n.hidden.leastPct ?? WM97.leastPct)
  if (offer >= floor) return { agree: offer }
  if (offer < (WM97.walkPct / 100) * t.demandWageK || t.round >= WM97.offers) return { close: 'terms' }
  const ask = lengthAsk(t.demandWageK, years, t.demandYears)
  return { counter: deadline ? floor : Math.max(floor, Math.min(halveGap(t.askWageK, offer, floor), ask)) }
}

/**
 * WM-97: before it answers, an unsettled clone refuses to renew by placeRefusal's chance, drawn once for each talks; a clone refuses a buyer when his score of the move, set as
 * personal terms open (`hidden.score`), is below −1; a pre-contract's falls with those the club has signed (WM-253).
 */
export function refuses(world: World, n: Negotiation): boolean {
  if (n.kind === 'renewal') {
    const chance = placeRefusal(world, world.clones[n.cloneId])
    return chance > 0 && stream(world.seed, 'renewal-place', n.id).next() < chance
  }
  const crowd = n.kind === 'pre-contract' ? preContractCrowd(world, n.buyerId) : 0
  return n.hidden.score !== undefined && n.hidden.score - crowd < WM97.refuseBelow
}

/**
 * WM-110: the AI buyer's answer to the seller's fee counter: it walks away from a rival fee at or above its limit W; it
 * agrees at a counter within W on the deadline day, from its 3rd offer or when the gap is at most 10% of the counter; it closes
 * on the deadline day; otherwise its next offer is half the gap toward min(counter, W), and at least the rival fee + 1 within W.
 */
export function aiBid(n: Negotiation, deadline: boolean): Answer {
  const fee = n.fee!, W = n.hidden.limitK!, counter = fee.counterK!, rival = fee.rivalK
  if (rival !== null && rival >= W) return { close: 'walked-away' }
  if (counter <= W && (deadline || fee.round >= WM110.acceptFrom || counter - fee.offerK <= (WM110.closePct / 100) * counter)) return { agree: counter }
  if (deadline) return { close: 'rejected' }
  const raised = raiseOffer(fee.offerK, Math.min(counter, W))
  return { counter: rival === null ? raised : Math.max(raised, Math.floor(Math.min(W, rival + 1))) }
}

/** WM-108: what the fee a club saves on a free agent adds to his annual wage room, a share of the fee limit. */
const savedFeeK = (plan: { feeLimitK: number }): number => WM108.savedFee * Math.max(0, plan.feeLimitK)

/**
 * WM-110, WM-111, WM-90: the most an AI buyer pays per matchday: the wage room per matchday, plus the current wage for a
 * renewal and the saved fee for a free agent (WM-108).
 */
export function maxWage(world: World, n: Negotiation, day: MarketDay): number {
  const c = world.clones[n.cloneId], broke = world.clubs[n.buyerId].finance.budgetK < 0
  const own = n.kind === 'renewal' ? c.contract!.wageK : 0
  // WM-312: the wage of the clone the buyer sells to pay, while he is still at the buyer, adds to the room
  const sell = n.hidden.sellId !== undefined ? world.clones[n.hidden.sellId] : undefined
  const saved = sell && sell.clubId === n.buyerId ? sell.contract?.wageK ?? 0 : 0
  // WM-253: a pre-contract's wage starts with the next season, so its room is on the next season's bill
  const plan = n.kind === 'pre-contract' ? null : aiPlan(world, n.buyerId, day, n.kind === 'renewal')
  const roomK = plan === null ? preContractRoomK(world, n.buyerId, day) : plan.wageRoomK + (n.kind === 'free-agent' ? savedFeeK(plan) : 0)
  const room = roomK / WM34.matchdays + own + saved
  if (n.kind === 'renewal') return broke ? Math.min(own, room) : room
  const minimum = n.hidden.need?.kind === 'role-minimum' || n.hidden.need?.kind === 'squad-minimum'
  return broke ? (minimum ? n.terms!.demandWageK : 0) : room
}

/** WM-110: the AI buyer's first wage offer, 0.9 × demand rounded down to the k; below 0 a renewal offers no more than the current wage (WM-111). */
export function firstWageOffer(world: World, n: Negotiation): number {
  const first = Math.max(WM99.wage.min, Math.floor(WM110.firstWage * n.terms!.demandWageK))
  const c = world.clones[n.cloneId]
  return n.kind === 'renewal' && world.clubs[n.buyerId].finance.budgetK < 0 ? Math.min(first, c.contract!.wageK) : first
}

/** WM-110: the AI buyer's answer to the clone's counter: complete at a counter within its maximum wage, close on the deadline day, else raise. */
export function aiTerms(n: Negotiation, max: number, deadline: boolean): Answer {
  const t = n.terms!, ask = t.askWageK
  if (ask <= max) return { agree: ask }
  if (deadline) return { close: 'terms' }
  return { counter: raiseOffer(t.offerWageK!, Math.min(ask, max)) }
}

/** WM-111: the clones AI club `k` renews on day 1, ascending id: those in the last season of a contract it would keep, not in talks. */
export function renewalsDue(world: World, d: Derived, k: ClubId, day: MarketDay, talks: ReadonlySet<CloneId>): Clone[] {
  const squad = day.squad(k), score = (c: Clone) => draftScore(world, d, c.id)
  const scores = squad.map(score).sort((a, b) => a - b)
  const median = scores.length ? scores[Math.floor(scores.length / 2)] : 0
  const xi = new Set(day.lineup(k)?.starters ?? [])
  const staying = (r: Role) => squad.filter((x) => x.role === r && x.contract && x.contract.untilSeason > world.season).length
  return squad.filter((c) => c.contract?.untilSeason === world.season && !c.loan && !talks.has(c.id) &&
    (xi.has(c.id) || (ageOf(c, world.season) <= WM111.youngAge && score(c) >= median) || staying(c.role) < WM41.roleMin[c.role]))
}

/**
 * One day's openings (WM-109): the market as they begin, ranked per slot on demand; the clones in talks and each one's open
 * negotiations; the buyer–clone pairs whose negotiation ended rejected, refused, on terms or walked away from in this window
 * (or since the last window); each club's open purchases and signings; the WM-90 replacement per role, forgotten whenever
 * a negotiation opens; the clones with a pending transfer.
 */
export interface Scan {
  ranked: Map<Slot, RankedCache>
  /** The day's eligible clones at clubs and free agents with their slot values, read once a scan. */
  pool: { c: Clone; values: Float64Array }[] | null
  talks: Set<CloneId>
  /** Each clone's open negotiations (up to 3 purchase bids or AI clubs' free-agent talks, WM-92). */
  bids: Map<CloneId, Negotiation[]>
  /** Need (4): the day's surplus club clones with their slot values, read once a scan. */
  surplus: { c: Clone; values: Float64Array }[] | null
  /** per slot index, the surplus clones' values there in surplus order, one array a slot, built on first use. */
  surplusCols: Map<number, Float64Array>
  /** the surplus indices of the clones the user listed (`listed`), built on first use. */
  surplusListed: number[] | null
  failed: Set<string>
  open: Map<ClubId, Negotiation[]>
  repl: Map<Role, Clone | null>
  /** WM-245: the clones with a pending transfer, each at its selling club. */
  pending: Set<CloneId>
  /** WM-275: the clones on the clubs' loan lists, read once until a move or a pending transfer (ai/loans.ts). */
  loans: LoanPool | null
  /** each club's eligible clones by role and in all, less those pending out, kept until a move. */
  counts: { moves: number; of: Map<ClubId, Record<Role | 'all', number>> }
  /** WM-312: each AI club's WM-108 fee limit, read once a scan; the highest among the clubs other than the chasing one. */
  feeLimits?: Map<ClubId, number>
}
/** the clones on the clubs' loan lists in ascending id, with one array of slot values a slot index, built on first use. */
export interface LoanPool { moves: number; pending: number; cs: Clone[]; cols: Map<number, Float64Array> }

/** club `k`'s eligible clones less those pending out, a loanee counted (aiOpen's roleCount and squadCount), read once a scan until a move. */
function countsOf(day: MarketDay, scan: Scan, k: ClubId): Record<Role | 'all', number> {
  if (scan.counts.moves !== day.moves()) scan.counts = { moves: day.moves(), of: new Map() }
  let n = scan.counts.of.get(k)
  if (!n) {
    n = { P: 0, D: 0, M: 0, F: 0, all: 0 }
    for (const c of day.squad(k)) if (!scan.pending.has(c.id) || c.loan) { n[c.role]++; n.all++ }
    scan.counts.of.set(k, n)
  }
  return n
}

export function newScan(world: World): Scan {
  const s: Scan = {
    ranked: new Map(), pool: null, talks: new Set(), bids: new Map(), surplus: null, surplusCols: new Map(), surplusListed: null,
    failed: new Set(), open: new Map(), repl: new Map(),
    pending: new Set(pendingTransfers(world).map((p) => p.cloneId)), loans: null, counts: { moves: 0, of: new Map() },
  }
  for (const n of world.market?.negotiations ?? []) {
    if (n.status === 'open') opened(s, n)
    else if (n.kind !== 'renewal' && n.kind !== 'loan' && (n.end === 'rejected' || n.end === 'refused' || n.end === 'terms' || n.end === 'walked-away')) s.failed.add(`${n.buyerId}:${n.cloneId}`)
  }
  return s
}
/** A negotiation opened during the scan. */
export function opened(s: Scan, n: Negotiation): void {
  s.talks.add(n.cloneId)
  let held = s.bids.get(n.cloneId)
  if (!held) s.bids.set(n.cloneId, (held = []))
  held.push(n)
  s.repl.clear()
  if (n.kind === 'renewal') return
  let mine = s.open.get(n.buyerId)
  if (!mine) s.open.set(n.buyerId, (mine = []))
  mine.push(n)
}

/**
 * WM-253: the pre-contract AI club `k` opens now, or null. A club with a budget of 0 or more, no pre-contract talks open,
 * fewer than WM-92's 3 open talks and fewer than WM-41's 32 eligible clones with its pending arrivals and those talks reads its
 * current auto-lineup's slots by next-season value: the starter's slot value when he stays (a contract beyond the season,
 * renewed or in open renewal talks with the club; no pending transfer), else the slot's best staying bench cover
 * (0 with none), and at least the best slot value there of a pending arrival. Over the `weakest` two, ties to the lower starter
 * id, the candidate (`eligible`, not `ended` with the club, at another club) whose slot value there is WM-109's `gainMin` above,
 * whose demand × 38 fits the wage room on the next season's bill (preContractRoomK) and whose chance of joining, with the
 * time term `time`, is at least `joinBar`: the largest gain, ties to the lower demand, then the lower id. Over
 * a slot whose starter leaves at the season's end (his contract ends unrenewed, or he is sold
 * for the summer) the pick replaces him; over a slot whose starter stays it strengthens, at most once a season (a strengthening
 * pre-contract of the club open or signed this season stops it) and only with a candidate whose slot value there is above that of
 * every clone of his role who stays at the club next season or is coming to it.
 * (WM-270): a clone on loan at the club does not stay, and a clone it lent who stays under contract is coming to it.
 */
export function preContractPick(
  world: World, d: Derived, k: ClubId, day: MarketDay, scan: Scan, time: number, eligible: (x: Clone) => boolean, ended: (x: Clone) => boolean,
): { x: Clone; need: MarketNeed } | null {
  if (world.clubs[k].finance.budgetK < 0) return null
  const mine = scan.open.get(k) ?? [], squad = day.squad(k), arrivals = pendingArrivals(world, k)
  if (mine.some((n) => n.kind === 'pre-contract') || mine.length >= WM92.maxOpen || placesTaken(world, k, squad.length) + mine.length >= WM41.max) return null
  const lineup = day.lineup(k)
  if (!lineup) return null
  // A clone in open renewal talks with the club stays, as his renewal's wage counts in the room (preContractRoomK)
  const renewing = new Set(openRenewals(world, k).map((n) => n.cloneId))
  const contracted = (c: Clone) => c.contract !== null
    && (c.contract.academy || c.contract.renewalWageK !== undefined || c.contract.untilSeason > world.season || renewing.has(c.id))
  // WM-270: a clone on loan at the club returns to his owner at the rollover, and one the club lent returns to it
  const stays = (c: Clone) => !c.loan && !scan.pending.has(c.id) && contracted(c)
  const back = loansOut(world, k).filter(contracted)
  const slots = WM18.formations[lineup.formation], xi = new Set(lineup.starters)
  const bench = squad.filter((c) => !xi.has(c.id) && stays(c)).map((c) => slotValues(d, c.id))
  const coming = [...arrivals.filter((p) => Object.hasOwn(world.clones, p.cloneId)).map((p) => p.cloneId), ...back.map((c) => c.id)].map((id) => slotValues(d, id))
  const next = lineup.starters.map((id, i) => {
    const j = SLOT_INDEX[slots[i]]
    const base = stays(world.clones[id]) ? slotValue(d, id, slots[i]) : bench.reduce((m, v) => Math.max(m, v[j]), 0)
    return { id, slot: slots[i], v: coming.reduce((m, v) => Math.max(m, v[j]), base) }
  }).sort((a, b) => a.v - b.v || a.id - b.id).slice(0, WM253.weakest)
  const room = preContractRoomK(world, k, day)
  // WM-253: one strengthening pre-contract a season, open or signed
  const strengthened = (world.market?.negotiations ?? []).some((n) => n.kind === 'pre-contract' && n.buyerId === k
    && (n.status === 'open' || n.status === 'completed') && n.hidden.need?.kind === 'pre-contract' && n.hidden.need.strengthen === true)
  const held = [...squad.filter(stays).map((c) => c.id), ...arrivals.filter((p) => Object.hasOwn(world.clones, p.cloneId)).map((p) => p.cloneId), ...back.map((c) => c.id)]
  let pick: { x: Clone; need: MarketNeed; gain: number; wage: number } | null = null
  for (const s of next) {
    const strengthen = stays(world.clones[s.id])
    if (strengthen && strengthened) continue
    // in slot-value order the gain falls: the scan stops below the minimum or below the pick's gain
    const ranked = rankedFor(d, day, scan, s.slot, s.v)
    for (let j = 0; j < ranked.cs.length; j++) {
      const x = ranked.cs[j], gain = ranked.vs[j] - s.v
      if (gain < WM109.gainMin || (pick !== null && gain < pick.gain)) break
      if (x.clubId === null || ownerOf(x) === k || !eligible(x) || ended(x)) continue
      // WM-92, WM-253: an AI club opens none while 3 AI clubs' pre-contract talks for him are open, and none beside one waiting
      if (!talksAllow(scan.bids.get(x.id) ?? [], k, 'pre-contract', false, day.isAi)) continue
      // a strengthening candidate starts above every clone of his role who stays at the club next season or is coming to it
      if (strengthen && held.some((id) => world.clones[id].role === x.role && slotValue(d, id, s.slot) >= ranked.vs[j])) continue
      const wage = day.demand(x.id).wageK
      if (WM34.matchdays * wage > room || joinChance(world, d, day, k, x, time) < WM253.joinBar) continue
      if (pick === null || gain > pick.gain || (gain === pick.gain && (wage < pick.wage || (wage === pick.wage && x.id < pick.x.id)))) {
        pick = { x, need: strengthen ? { kind: 'pre-contract', starterId: s.id, strengthen: true } : { kind: 'pre-contract', starterId: s.id }, gain, wage }
      }
    }
  }
  return pick && { x: pick.x, need: pick.need }
}

/**
 * WM-90 sell-and-replace: the free agent of `role` in no open negotiation whom seller `k` signs as its sale completes: below 0 the
 * one with the lowest demand, ties to the lower id; else, for an AI club alone, the one with the highest draft score, ties to the
 * lower id. The user's club at 0 or above signs its own replacement.
 */
export function replacementFor(world: World, day: MarketDay, k: ClubId, role: Role, talks: (id: CloneId) => boolean): Clone | null {
  const broke = world.clubs[k].finance.budgetK < 0
  if (!broke && !day.isAi(k)) return null
  // WM-90, WM-245: a free agent with a pending signing is committed to his buyer
  for (const x of broke ? day.freeByWage(role) : day.freeByScore(role)) if (!talks(x.id) && pendingOf(world, x.id) === undefined) return x
  return null
}

const needKey = (n: MarketNeed | null) =>
  n === null ? '' : n.kind === 'role-minimum' ? `min:${n.role}` : n.kind === 'replacement' ? `repl:${n.role}` : n.kind === 'upgrade' ? `up:${n.starterId}` : n.kind

/** WM-310: the current window day, 0 outside a window. */
export const windowDayOf = (world: World) => (world.phase.kind === 'summer-window' || world.phase.kind === 'winter-window' ? world.phase.day : 0)
/**
 * WM-110: the AI buyer's own view of a clone's value, exp(`view` × N(0,1)) from stream(seed, 'value-view', season, period,
 * buyer, clone): one draw a window (or matchday), buyer and clone.
 */
export function valueView(world: World, buyerId: ClubId, cloneId: CloneId): number {
  const p = world.phase
  const key = p.kind === 'summer-window' ? 'summer' : p.kind === 'winter-window' ? 'winter' : `m${matchdayOf(p)}`
  return exp(WM110.view * stream(world.seed, 'value-view', world.season, key, buyerId, cloneId).normal())
}

/** how an opening runs outside the window days. */
export interface OpenOptions {
  /** An opening on a matchday, between the windows: needs (3) and (4) only, of club clones and free agents (WM-109, WM-245). */
  matchday?: boolean
  /** Candidates left out: the user's clones while the matchday's draw keeps them out. */
  skip?: (x: Clone) => boolean
  /** need (0) alone, a seller's replacement; a matchday turn a club with a sale of its clone waiting takes off its own. */
  replacementOnly?: boolean
  /**
   * WM-95: whether the club's bid limit W at slot-value gain `gain` reaches the floor of a clone marked Not for sale; without
   * it no marked clone is a candidate.
   */
  reaches?: (x: Clone, gain: number) => boolean
  /** WM-109 need (5): the ids of the day's bargains, dayBargains. */
  bargains?: readonly CloneId[]
}

/** a candidate that cleared a need's test: whether it is on a transfer list, its slot-value gain (0 where the need has none) and its cost. */
interface Candidate { x: Clone; listed: boolean; gain: number; cost: number }
/** WM-312: a target with its chosen sale, its fee limit and its gain on the pitch. */
interface ChaseOption extends Candidate { need: MarketNeed; sellId: CloneId; limitK: number; pitchGain: number }
/** WM-312: the chase an AI club may make on a window day: the target, the need it serves, its gain on the pitch, the clone to sell and the fee limit with that sale's price in place of WM-108's. */
export interface Chase { x: Clone; need: MarketNeed; gain: number; sellId: CloneId; limitK: number }
/** WM-109's order of approach: a listed clone first, then the larger gain, the lower cost and the lower id. */
const comesFirst = (a: Candidate, b: Candidate | null): boolean =>
  b === null || (a.listed !== b.listed ? a.listed : a.gain !== b.gain ? a.gain > b.gain : a.cost !== b.cost ? a.cost < b.cost : a.x.id < b.x.id)

/**
 * WM-109, WM-92, WM-90: the candidate tests AI club `k`'s openings share: a club's counts, its replacement for a role, the
 * clones in other clubs' bids (`contested`, `rivalOk`), the transfer list (`onList`), whether a candidate may be sold to it
 * (`sellable`, with the join chance at `bar`) and whether a clone marked Not for sale is shut out by its reaches test.
 */
function candidateTests(world: World, d: Derived, k: ClubId, day: MarketDay, scan: Scan, nextSummer: boolean, skip?: (x: Clone) => boolean) {
  // a club's eligible clones of a role, and all of them, less those pending out; WM-41: a loanee counts even with a pending purchase, since he is still in the squad
  const roleCount = (x: ClubId, r: Role) => countsOf(day, scan, x)[r]
  const squadCount = (x: ClubId) => countsOf(day, scan, x).all
  const replacement = (x: ClubId, r: Role) => {
    if (world.clubs[x].finance.budgetK >= 0 && !day.isAi(x)) return null
    if (!scan.repl.has(r)) scan.repl.set(r, replacementFor(world, day, x, r, (id) => scan.talks.has(id)))
    return scan.repl.get(r)!
  }
  // WM-92, WM-90, WM-97, WM-270: a free agent whose free-agent talks allow this club's signing (a candidate on a matchday too), or a club clone in no talks or listed with talks that let this club bid, not failed with this buyer, not
  // moved this season (such a clone is a candidate only on a matchday after the winter window, WM-109), on loan only on a matchday after the winter window and never his owner's own lent clone
  // (a borrower's loanee is aiOpen's own loanee need), whose sale keeps its owner legal or is replaced; for a clone on loan his owner's minimums are met without him; whom the club judges likely enough to join it, his chance
  // from what it sees (joinChance) at or above the need's bar (WM-97, WM-109)
  const sellable = (x: Clone, bar: number) => x.clubId !== k && (!x.loan || (nextSummer && ownerOf(x) !== k)) && !scan.failed.has(`${k}:${x.id}`) && !scan.pending.has(x.id) && !skip?.(x)
    && (x.clubId === null ? talksAllow(scan.bids.get(x.id) ?? [], k, 'free-agent', false, day.isAi) :
      (talksAllow(scan.bids.get(x.id) ?? [], k, 'purchase', false, day.isAi) && (day.listed(x) || !contested(x)) && (x.joinedSeason !== world.season || nextSummer) && !freeInSummer(world, x)
        && ((x.loan
          ? roleCount(ownerOf(x)!, x.role) >= WM41.roleMin[x.role] && squadCount(ownerOf(x)!) >= WM41.min
          : roleCount(ownerOf(x)!, x.role) > WM41.roleMin[x.role] && squadCount(ownerOf(x)!) > WM41.min)
          || replacement(ownerOf(x)!, x.role) !== null)))
    && joinChance(world, d, day, k, x) >= bar
  // a club clone with another club's bid open; a club joins those talks only for a target `lead` ahead of the best one in no
  // talks (none counting as a gain of 0), so a role or squad minimum, which has no gain, never joins them: WM-109's gainMin for
  // bench cover (4), its joinLead for an upgrade (3) (gainMin before); a free agent's talks never contest him
  const contested = (x: Clone) => x.clubId !== null && (scan.bids.get(x.id) ?? []).some((n) => n.kind !== 'loan' && n.kind !== 'pre-contract' && n.kind !== 'free-agent')   // a loan, pre-contract or free-agent talk is no bid
  const rivalOk = (gain: number, freeGain: number | null, lead: number) => gain - (freeGain ?? 0) >= lead
  // a club clone on a transfer list (WM-95), the user's or an AI club's; a free agent is on none
  const onList = (x: Clone) => x.clubId !== null && day.listed(x)
  // WM-95: a marked clone is no candidate of a club whose bid limit at this gain is under his floor
  const shut = (x: Clone, gain: number, reaches?: (x: Clone, gain: number) => boolean) => day.marked(x) && reaches?.(x, gain) !== true
  return { roleCount, squadCount, replacement, contested, rivalOk, onList, sellable, shut }
}

/** A club's lineup slots and bench cover (WM-109 need (4)): the slots' `SLOT_INDEX`, each slot's cover slot value and its starter's. */
export interface BenchCover { at: number[]; cover: number[]; held: number[] }

/**
 * WM-109 need (4): club `k`'s bench cover on `day`: each lineup slot's best slot value over the club's eligible non-starters and
 * the clones `extra` (not starters), the starter's with no bench; null without a lineup.
 */
export function benchCover(d: Derived, day: MarketDay, k: ClubId, extra: readonly CloneId[] = []): BenchCover | null {
  const lineup = day.lineup(k)
  if (!lineup) return null
  const slots = WM18.formations[lineup.formation]
  const at = slots.map((slot) => SLOT_INDEX[slot])
  const starters = new Set(lineup.starters)
  const ids = [...new Set([
    ...day.squad(k).filter((c) => !starters.has(c.id)).map((c) => c.id),
    ...extra.filter((id) => !starters.has(id)),
  ])]
  const values = ids.map((id) => slotValues(d, id))
  const held = at.map((_, i) => slotValue(d, lineup.starters[i], slots[i]))
  const cover = at.map((j, i) => (values.length ? Math.max(...values.map((v) => v[j])) : held[i]))
  return { at, cover, held }
}

/**
 * WM-109 need (4): a clone's slot-value gain over bench cover `c`, the largest `v − cover[i]` over the slots where `own || v <=
 * held[i]`, starting from 0, and whether he exceeds a starter in some slot.
 */
export function benchGain(values: ArrayLike<number>, own: boolean, c: BenchCover): { gain: number; starts: boolean } {
  let gain = 0, starts = false
  for (let i = 0; i < c.at.length; i++) {
    const v = values[c.at[i]]
    if (v > c.held[i]) starts = true
    if ((own || v <= c.held[i]) && v - c.cover[i] > gain) gain = v - c.cover[i]
  }
  return { gain, starts }
}

/**
 * WM-109: club `k`'s lineup and bench cover without loanee `x`, read by the borrower's own needs for him: each starter row
 * (the best eligible non-starter at the slot of a starter who is `x`, 0 with none), and the bench cover over the club's eligible
 * non-starters less `x` and the clones `extra`; null without a lineup.
 */
function withoutLoanee(d: Derived, day: MarketDay, k: ClubId, x: Clone, extra: readonly CloneId[] = []): { starters: { id: CloneId; slot: Slot; v: number }[]; bench: BenchCover } | null {
  const lineup = day.lineup(k)
  if (!lineup) return null
  const slots = WM18.formations[lineup.formation]
  const starters = new Set(lineup.starters)
  const bench = day.squad(k).filter((c) => c.id !== x.id && !starters.has(c.id))
  const rows = lineup.starters.map((id, i) => {
    const slot = slots[i]
    if (id !== x.id) return { id, slot, v: slotValue(d, id, slot) }
    let best: { id: CloneId; v: number } | null = null
    for (const b of bench) {
      const v = slotValue(d, b.id, slot)
      if (best === null || v > best.v) best = { id: b.id, v }
    }
    return { id: best?.id ?? id, slot, v: best?.v ?? 0 }
  })
  const at = slots.map((slot) => SLOT_INDEX[slot])
  const ids = [...new Set([...bench.map((c) => c.id), ...extra.filter((id) => id !== x.id && !starters.has(id))])]
  const values = ids.map((id) => slotValues(d, id))
  const held = at.map((_, i) => slotValue(d, lineup.starters[i], slots[i]))
  const cover = at.map((j, i) => (values.length ? Math.max(...values.map((v) => v[j])) : held[i]))
  return { starters: rows, bench: { at, cover, held } }
}

/**
 * WM-258 (1), WM-109 need (4): whether a bench bid's need holds: the need-(4) test of `aiOpen` read against the club's
 * squad that day, with `extra` clones counted on the bench; a clone who now exceeds a starter keeps the bid. It reads the
 * buyer's age term on the gain as `aiOpen` does (not for the borrower's own loanee).
 */
export function benchNeedHolds(world: World, d: Derived, day: MarketDay, k: ClubId, x: Clone, extra: readonly CloneId[]): boolean {
  const c = benchCover(d, day, k, extra)
  if (!c) return false
  const own = x.listed === true
  const { gain: raw, starts } = benchGain(slotValues(d, x.id), own, c)
  const gain = x.loan !== undefined && x.clubId === k ? raw : raw + buyAge(world, day, k, x)
  return own ? gain > WM109.listedGainOver : starts || gain >= WM109.gainMin
}

/**
 * WM-109: AI club `k`'s one opening of the day, for the first need it can serve: the replacement of a clone whose sale,
 * agreed and waiting, would leave the club under a WM-41 minimum (replacementGap), in a window and on a matchday; a role below its minimum, the squad
 * below 22, an upgrade over one of its two weakest starters, then with nothing opened
 * on window day `today` a listed clone that beats its bench cover, the bench cover counting the clones of the club's open bench
 * bids. `open` tries a negotiation for a candidate, the need it
 * serves and its slot-value gain, and says whether it opened (WM-110 opens none below 50% of M). WM-245: the club's
 * pending arrivals count against WM41.max, a seller's pending departures against its minimums, a clone with a pending transfer is
 * no candidate, and on a matchday (`opts.matchday`, `today` the matchday) only needs (3) and (4) open, for club clones and free
 * agents.
 * among the candidates that clear a need's own test, a clone on a transfer list comes first, then the order the need
 * has; needs (0), (1) and (2) still sign a free agent before they buy a club's clone. WM-310, need (5): in a window, an
 * AI club with a budget of 0 or more that took no need-(4) bid (and none after another opening that day) bids for the day's
 * bargains (`opts.bargains`) in order, each for a bargain need, with its first bid (WM-310) within the fee limit, the WM-110 bid
 * limit at a gain of 0 and the wage room; need (5) does not run on a matchday. WM-109, WM-270: on a matchday after the
 * winter window, the borrower's own loanees are candidates too, for need (3) when no other candidate gave an upgrade that day and
 * then for need (4), by those needs' tests read on the lineup without him; his fee, score and the owner's minimums read his owner.
 */
export function aiOpen(
  world: World, d: Derived, k: ClubId, day: MarketDay, scan: Scan, open: (x: Clone, need: MarketNeed, gain: number) => boolean, today = windowDayOf(world),
  opts: OpenOptions = {},
): void {
  const matchday = opts.matchday === true
  // WM-109: the largest positive point the age term can add to a gain, read at this call
  const maxBuy = Math.max(0, ...WM109.buyAge.points)
  // WM-109: a clone who joined his club this season is a candidate only on a matchday after the winter window
  const nextSummer = matchday && (matchdayOf(world.phase) ?? 0) > WM91.winterAfterMatchday
  const mine = scan.open.get(k) ?? [], squad = day.squad(k)
  if (mine.length >= WM92.maxOpen || placesTaken(world, k, squad.length) + mine.length >= WM41.max) return
  const busy = new Set(mine.map((n) => needKey(n.hidden.need)))
  const broke = world.clubs[k].finance.budgetK < 0, plan = aiPlan(world, k, day)
  const tests = candidateTests(world, d, k, day, scan, nextSummer, opts.skip)
  const { roleCount, squadCount, replacement, contested, rivalOk, onList, sellable } = tests
  // WM-95: a marked clone is no candidate of a club whose bid limit at this gain is under his floor
  const shut = (x: Clone, gain: number) => tests.shut(x, gain, opts.reaches)
  // WM-109, WM-270: the borrower's own loanee, on a matchday after the winter window alone, by the tests of the need he
  // serves read without him: the owner's minimums, the fee and wage room, no talks, not failed with this club, not skipped
  const loaneeBase = (x: Clone, bar: number): { fee: number; wages: number } | null => {
    if (!nextSummer || !x.loan || x.clubId !== k) return null
    const owner = x.loan.ownerId
    if (scan.failed.has(`${k}:${x.id}`) || scan.pending.has(x.id) || (scan.bids.get(x.id)?.length ?? 0) > 0 || opts.skip?.(x)) return null
    const wages = WM34.matchdays * day.demand(x.id).wageK
    if (wages > plan.wageRoomK || askLow(x) > plan.feeLimitK) return null
    const fee = askEstimate(world, d, x, day, k)
    if (fee > plan.feeLimitK) return null
    if (!(roleCount(owner, x.role) >= WM41.roleMin[x.role] && squadCount(owner) >= WM41.min) && replacement(owner, x.role) === null) return null
    if (joinChance(world, d, day, k, x) < bar) return null
    return { fee, wages }
  }
  const pending = (r: Role | null) => mine.filter((n) => r === null || world.clones[n.cloneId].role === r).length
  // the free agent of the highest draft score whose demand fits the wage room, else the one of the lowest demand, else the club
  // clone of the lowest market value within the fee limit; each the first that qualifies in its index, ties to the lower id;
  // WM-97: a free agent in no talks before one in other clubs' talks; a listed clone before any other, and an unlisted clone
  // is not tested once one is held
  const fill = (need: MarketNeed, r: Role | null): boolean => {
    let pick: Clone | null = null
    for (const inTalks of [false, true]) {
      const fits = (x: Clone) => scan.talks.has(x.id) === inTalks
      for (const x of day.freeByScore(r)) if (fits(x) && WM34.matchdays * day.demand(x.id).wageK <= plan.wageRoomK && sellable(x, WM109.joinBar.need)) { pick = x; break }
      if (!pick) for (const x of day.freeByWage(r)) if (fits(x) && sellable(x, WM109.joinBar.need)) { pick = x; break }
      if (pick) break
    }
    if (pick) return open(pick, need, 0)
    if (broke) return false
    for (const x of day.clubByValue(r)) {
      if (x.marketValueK > plan.feeLimitK) break
      if (shut(x, 0)) continue
      if (onList(x)) {
        if (!contested(x) && sellable(x, WM109.joinBar.need)) { pick = x; break }
      } else if (pick === null && !contested(x) && sellable(x, WM109.joinBar.need)) pick = x
    }
    return pick !== null && open(pick, need, 0)
  }
  // (0) the club's clones in purchases agreed and waiting, oldest first; the first whose sale, with the earlier ones, would leave the club,
  // its pending arrivals and its open talks counted, under its role's minimum or under 22 (WM-90's sell-and-replace aside) gives
  // the role of its replacement: in a window or on a matchday the free agent of the lowest demand when his wages fit, else
  // rule D's purchase, else the free agent of the lowest demand
  const gap = replacementGap(world, day, k, scan, pending, (r) => broke && replacement(k, r) !== null)
  if (gap !== null && !busy.has(`repl:${gap}`)) {
    const need: MarketNeed = { kind: 'replacement', role: gap }
    const freeOne = (): Clone | null => {
      // WM-97: a free agent in no talks before one in other clubs' talks
      for (const inTalks of [false, true]) for (const x of day.freeByWage(gap)) if (scan.talks.has(x.id) === inTalks && sellable(x, WM109.joinBar.need)) return x
      return null
    }
    const first = freeOne()
    if (first && WM34.matchdays * day.demand(first.id).wageK <= plan.wageRoomK && open(first, need, 0)) return
    if (!broke) {
      let pick: Candidate | null = null
      for (const { c: x } of surplusFor(d, day, scan)) {
        if (x.role !== gap || x.clubId === k || contested(x) || shut(x, 0)) continue
        const wages = WM34.matchdays * day.demand(x.id).wageK
        if (wages > plan.wageRoomK || askLow(x) > plan.feeLimitK) continue
        const fee = askEstimate(world, d, x, day, k), c: Candidate = { x, listed: onList(x), gain: 0, cost: fee + wages }
        if (fee > plan.feeLimitK || fee > limitBase(world, d, day, k, x, 0) || !comesFirst(c, pick) || !sellable(x, WM109.joinBar.need)) continue
        pick = c
      }
      if (pick && open(pick.x, need, 0)) return
    }
    if (first && open(first, need, 0)) return
  }
  if (opts.replacementOnly) return
  if (!matchday) {   // needs (1) and (2) open only in a window
    for (const r of ROLES) if (roleCount(k, r) + pending(r) < WM41.roleMin[r] && !busy.has(`min:${r}`) && fill({ kind: 'role-minimum', role: r }, r)) return
    if (squad.length + pending(null) < WM41.min && !busy.has('squad-minimum') && fill({ kind: 'squad-minimum' }, null)) return
  }
  if (broke) return
  const lineup = day.lineup(k)
  if (!lineup) return
  const slots = WM18.formations[lineup.formation]
  const starters = lineup.starters.map((id, i) => ({ id, slot: slots[i], v: slotValue(d, id, slots[i]) })).sort((a, b) => a.v - b.v || a.id - b.id)
  let tries = 0
  for (const s of starters) {
    if (busy.has(`up:${s.id}`)) continue
    if (tries++ >= WM109.weakest) break
    // the first candidate in WM-109's order, and the first of those in no talks; the ranking runs from the largest gain down, so the
    // scan stops below the minimum, or below `free`'s gain once `free` is a listed clone 
    let best: Candidate | null = null, free: Candidate | null = null
    const ranked = rankedFor(d, day, scan, s.slot, s.v, WM109.gainMin - maxBuy)
    for (let j = 0; j < ranked.cs.length; j++) {
      const x = ranked.cs[j], raw = ranked.vs[j] - s.v
      if (raw + maxBuy < WM109.gainMin || (free !== null && free.listed && raw + maxBuy < free.gain)) break
      const gain = raw + buyAge(world, day, k, x)
      if (gain < WM109.gainMin) continue
      const listed = onList(x)
      if (!listed && free !== null && (free.listed || gain < free.gain)) continue   // `free` comes before any such clone
      // the cheap tests first: the wage room, the fee limit against the estimate's lower bound, then the sale itself
      const wages = WM34.matchdays * day.demand(x.id).wageK
      if (wages > plan.wageRoomK + (x.clubId === null ? savedFeeK(plan) : 0) || (x.clubId !== null && askLow(x) > plan.feeLimitK) || !sellable(x, WM109.joinBar.upgrade)) continue
      const fee = x.clubId === null ? 0 : askEstimate(world, d, x, day, k), c: Candidate = { x, listed, gain, cost: fee + wages }
      if (fee > plan.feeLimitK) continue
      if (x.clubId !== null && (fee > limitBase(world, d, day, k, x, raw) || shut(x, raw))) continue   // above the WM-110 bid limit the talks would fail
      if (comesFirst(c, best)) best = c
      if (!contested(x) && comesFirst(c, free)) free = c
    }
    if (best && contested(best.x) && !rivalOk(best.gain, free && free.gain, WM109.joinLead)) best = free
    if (best && open(best.x, { kind: 'upgrade', starterId: s.id }, slotValue(d, best.x.id, s.slot) - s.v)) return
  }
  // WM-109: the borrower's own loanees, when no other candidate gave an upgrade that day: need (3) over the lineup without
  // him, and need (4) over the bench cover without him below
  const loaneeExtra = mine.filter((n) => n.hidden.need?.kind === 'bench').map((n) => n.cloneId)
  const loanees = squad.filter((x) => x.loan !== undefined && x.clubId === k).sort((a, b) => a.id - b.id)
  if (nextSummer) {
    let best: Candidate | null = null, need: MarketNeed | null = null
    for (const x of loanees) {
      const base = loaneeBase(x, WM109.joinBar.upgrade)
      if (!base) continue
      const shape = withoutLoanee(d, day, k, x, loaneeExtra)
      if (!shape) continue
      const rows = shape.starters.sort((a, b) => a.v - b.v || a.id - b.id)
      let tries = 0
      for (const s of rows) {
        if (busy.has(`up:${s.id}`)) continue
        if (tries++ >= WM109.weakest) break
        const gain = slotValue(d, x.id, s.slot) - s.v
        if (gain < WM109.gainMin || base.fee > limitBase(world, d, day, k, x, gain)) continue
        const c: Candidate = { x, listed: false, gain, cost: base.fee + base.wages }
        if (comesFirst(c, best)) { best = c; need = { kind: 'upgrade', starterId: s.id } }
        break
      }
    }
    if (best && need && open(best.x, need, best.gain)) return
  }
  // (4) one listed-clone bid a day at most, and none after any other opening that day; a matchday's openings are
  // marked, so matchday m and window day m are different days; on the deadline day the limit is the day's own
  if (world.market?.negotiations.some((n) => n.buyerId === k && n.kind !== 'renewal' && n.openedDay === today && (n.openedOnMatchday === true) === matchday)) return
  // the bench cover counts the club's eligible non-starters and the clones of its open bench bids
  const bench = benchCover(d, day, k, mine.filter((n) => n.hidden.need?.kind === 'bench').map((n) => n.cloneId))
  if (bench) {
    const { at, cover } = bench
    // a bench clone: above one slot's cover and above no slot's starter, so the WM-110 bid limit takes no gain over a starter;
    // a clone the user lists also where he would start
    // the first candidate in WM-109's order, and the first of those in no talks
    let pick: Candidate | null = null, free: Candidate | null = null
    // the cheap test: whether a clone could still come before `p`, whatever his cost
    const mayLead = (listed: boolean, gain: number, p: Candidate | null) => p === null || (listed !== p.listed ? listed : gain >= p.gain)
    const surplus = surplusFor(d, day, scan)
    // read only the surplus clones that can pass the gain test: in some slot `gainMin` above its cover, or listed by the user
    const marked = new Uint8Array(surplus.length)
    for (let i = 0; i < at.length; i++) {
      const j = at[i], c = cover[i]
      let col = scan.surplusCols.get(j)
      if (!col) {
        col = new Float64Array(surplus.length)
        for (let idx = 0; idx < surplus.length; idx++) col[idx] = surplus[idx].values[j]
        scan.surplusCols.set(j, col)
      }
      for (let idx = 0; idx < col.length; idx++) if (col[idx] - c + maxBuy >= WM109.gainMin) marked[idx] = 1
    }
    if (!scan.surplusListed) {
      const listed: number[] = []
      for (let idx = 0; idx < surplus.length; idx++) if (surplus[idx].c.listed === true) listed.push(idx)
      scan.surplusListed = listed
    }
    for (const idx of scan.surplusListed) marked[idx] = 1
    for (let idx = 0; idx < surplus.length; idx++) {
      if (!marked[idx]) continue
      const { c: x, values } = surplus[idx]
      if (x.clubId === k || shut(x, 0)) continue
      // a clone on the user's list is a candidate wherever he would start or cover, his gain his largest over a slot's cover
      // and above `WM109.listedGainOver`; another club's surplus beats a cover by `gainMin` and no starter 
      const own = x.listed === true
      const { gain: raw, starts } = benchGain(values, own, bench)
      const gain = raw + buyAge(world, day, k, x)
      if (own ? gain <= WM109.listedGainOver : starts || gain < WM109.gainMin) continue
      const listed = onList(x), forPick = mayLead(listed, gain, pick), forFree = !contested(x) && mayLead(listed, gain, free)
      if (!forPick && !forFree) continue
      const wages = WM34.matchdays * day.demand(x.id).wageK
      if (wages > plan.wageRoomK || askLow(x) > plan.feeLimitK) continue
      const fee = askEstimate(world, d, x, day, k), c: Candidate = { x, listed, gain, cost: fee + wages }
      if (fee > plan.feeLimitK || fee > limitBase(world, d, day, k, x, 0)) continue
      const toPick = forPick && comesFirst(c, pick), toFree = forFree && comesFirst(c, free)
      if ((!toPick && !toFree) || !sellable(x, WM109.joinBar.bench)) continue
      if (toPick) pick = c
      if (toFree) free = c
    }
    if (pick && contested(pick.x) && !rivalOk(pick.gain, free && free.gain, WM109.gainMin)) pick = free
    if (pick && open(pick.x, { kind: 'bench', cloneId: pick.x.id }, 0)) return
  }
  // WM-109: the borrower's own loanees that do not start, over the bench cover without them
  if (nextSummer) {
    let pick: Candidate | null = null
    for (const x of loanees) {
      if (lineup.starters.includes(x.id)) continue
      const base = loaneeBase(x, WM109.joinBar.bench)
      if (!base) continue
      const shape = withoutLoanee(d, day, k, x, loaneeExtra)
      if (!shape) continue
      const { gain, starts } = benchGain(slotValues(d, x.id), false, shape.bench)
      if (starts || gain < WM109.gainMin || base.fee > limitBase(world, d, day, k, x, 0)) continue
      const c: Candidate = { x, listed: false, gain, cost: base.fee + base.wages }
      if (comesFirst(c, pick)) pick = c
    }
    if (pick && open(pick.x, { kind: 'bench', cloneId: pick.x.id }, 0)) return
  }
  // (5) WM-310, WM-109 need (5): the day's bargains, in order, for a club in a window that opened no need-(4) bid
  if (matchday) return
  for (const id of opts.bargains ?? []) {
    const x = Object.hasOwn(world.clones, id) ? world.clones[id] : undefined
    if (!x || x.clubId === null || x.clubId === k || askingBase(world, d, x, day) === null || contested(x) || scan.pending.has(x.id)) continue
    if (WM34.matchdays * day.demand(x.id).wageK > plan.wageRoomK) continue
    const fee = askEstimate(world, d, x, day, k)
    if (fee > plan.feeLimitK || fee > limitBase(world, d, day, k, x, 0)) continue
    if (!sellable(x, WM109.joinBar.bargain)) continue
    if (open(x, { kind: 'bargain', cloneId: x.id }, 0)) return
  }
}

/** WM-312: the highest WM-108 fee limit among the AI clubs other than `k`, read once a scan. */
function highestOtherFeeLimit(world: World, day: MarketDay, scan: Scan, k: ClubId): number {
  if (!scan.feeLimits) {
    const limits = new Map<ClubId, number>()
    for (const j of clubIdsOf(world)) if (day.isAi(j)) limits.set(j, aiPlan(world, j, day).feeLimitK)
    scan.feeLimits = limits
  }
  let best = 0
  for (const [j, v] of scan.feeLimits) if (j !== k && v > best) best = v
  return best
}

/**
 * WM-312: AI club `k`'s chase on a window day, or null: up to `lastDays` before the window's
 * last, with a budget of 0 or more, one draw a window from stream(seed, 'chase', season, window, club) below `chance`, and no
 * negotiation of the club this window naming a clone to sell. The target is another club's clone whose gain over one of the
 * club's two weakest starters is at least `gainMin` and whose estimated fee is above WM-108's fee limit, passing the other
 * tests of WM-109's need (3); the club names one of its own clones to sell, lower in the slot, under a professional contract
 * beyond the season, not on loan, not joined this season, in no talks or pending transfer, whose sale keeps WM-41's minimums,
 * whose price (`price` × the lower of his estimated fee and the highest fee limit among the other AI clubs) covers the fee
 * above the fee limit, the lowest price first, ties to the lower id. The returned limitK is the budget above the reserve plus
 * that price, in place of the fee limit; the wage room gains the named clone's wage.
 */
export function chasePick(world: World, d: Derived, k: ClubId, day: MarketDay, scan: Scan): Chase | null {
  const p = world.phase
  if (p.kind !== 'summer-window' && p.kind !== 'winter-window') return null
  const last = p.kind === 'summer-window' ? WM91.summer : WM91.winter
  if (last - p.day < WM312.lastDays) return null
  if (world.clubs[k].finance.budgetK < 0) return null
  if (stream(world.seed, 'chase', world.season, p.kind === 'summer-window' ? 'summer' : 'winter', k).next() >= WM312.chance) return null
  if ((world.market?.negotiations ?? []).some((n) => n.buyerId === k && n.hidden.sellId !== undefined)) return null
  const mine = scan.open.get(k) ?? [], squad = day.squad(k)
  if (mine.length >= WM92.maxOpen || placesTaken(world, k, squad.length) + mine.length >= WM41.max) return null
  const lineup = day.lineup(k)
  if (!lineup) return null
  const busy = new Set(mine.map((n) => needKey(n.hidden.need)))
  const plan = aiPlan(world, k, day), free = freeBudgetK(world, k)
  const tests = candidateTests(world, d, k, day, scan, false)
  const { sellable, contested, rivalOk, onList } = tests
  const slots = WM18.formations[lineup.formation]
  const starters = lineup.starters.map((id, i) => ({ id, slot: slots[i], v: slotValue(d, id, slots[i]) })).sort((a, b) => a.v - b.v || a.id - b.id)
  const maxBuy = Math.max(0, ...WM109.buyAge.points)
  let tries = 0
  for (const s of starters) {
    if (busy.has(`up:${s.id}`)) continue
    if (tries++ >= WM109.weakest) break
    let best: ChaseOption | null = null, freeOne: ChaseOption | null = null
    const ranked = rankedFor(d, day, scan, s.slot, s.v, WM312.gainMin - maxBuy)
    for (let j = 0; j < ranked.cs.length; j++) {
      const x = ranked.cs[j], raw = ranked.vs[j] - s.v
      if (raw + maxBuy < WM312.gainMin || (freeOne !== null && freeOne.listed && raw + maxBuy < freeOne.gain)) break
      const gain = raw + buyAge(world, day, k, x)
      if (gain < WM312.gainMin) continue
      const listed = onList(x)
      if (!listed && freeOne !== null && (freeOne.listed || gain < freeOne.gain)) continue
      if (x.clubId === null || x.clubId === k) continue
      const fee = askEstimate(world, d, x, day, k)
      if (fee <= plan.feeLimitK) continue
      if (!sellable(x, WM109.joinBar.upgrade)) continue
      const missing = fee - plan.feeLimitK
      const maxOther = highestOtherFeeLimit(world, day, scan, k)
      let sell: Clone | null = null, sellPrice = 0
      for (const c of squad) {
        if (c.clubId !== k || c.loan || !c.contract || c.contract.academy || c.contract.untilSeason <= world.season) continue
        if (c.joinedSeason === world.season || scan.talks.has(c.id) || scan.pending.has(c.id)) continue
        if (slotValue(d, c.id, s.slot) >= ranked.vs[j]) continue
        if (!saleKeepsSquad(world, c)) continue
        const price = WM312.price * Math.min(askEstimate(world, d, c, day), maxOther)
        if (price < missing) continue
        if (sell === null || price < sellPrice || (price === sellPrice && c.id < sell.id)) { sell = c; sellPrice = price }
      }
      if (!sell) continue
      const wages = WM34.matchdays * day.demand(x.id).wageK
      if (wages > plan.wageRoomK + WM34.matchdays * (sell.contract?.wageK ?? 0)) continue
      const limitK = free + sellPrice
      const W = Math.min(limitBase(world, d, day, k, x, raw) * valueView(world, k, x.id), limitK)
      if (W < fee) continue   // the club would open no bid: it looks at the next target
      if (tests.shut(x, raw, () => W >= notForSaleFloorK(x.marketValueK))) continue
      const option: ChaseOption = { x, listed, gain, cost: fee + wages, need: { kind: 'upgrade', starterId: s.id }, sellId: sell.id, limitK, pitchGain: raw }
      if (comesFirst(option, best)) best = option
      if (!contested(x) && comesFirst(option, freeOne)) freeOne = option
    }
    if (best && contested(best.x) && !rivalOk(best.gain, freeOne && freeOne.gain, WM109.joinLead)) best = freeOne
    if (best) return { x: best.x, need: best.need, gain: best.pitchGain, sellId: best.sellId, limitK: best.limitK }
  }
  return null
}

/**
 * Need (0): the role of club `k`'s first gap: over the purchases of its clones agreed and waiting for its replacement
 * (`Negotiation.waiting`; a sale still in talks starts none), oldest first (a clone once), the first
 * whose sale, with the earlier ones', would leave the club, its pending arrivals and its own open talks (`pending`) counted and
 * its pending departures left out, under its role's WM-41 minimum or under 22; a sale WM-90's sell-and-replace covers
 * (`covered`) opens no gap. WM-92, WM-270: a pending arrival already at the club counts once, and a sale reads the clone's
 * owner. Null when none would.
 */
function replacementGap(
  world: World, day: MarketDay, k: ClubId, scan: Scan, pending: (r: Role | null) => number, covered: (r: Role) => boolean,
): Role | null {
  const sales = (world.market?.negotiations ?? []).filter((n) => n.status === 'open' && n.kind === 'purchase' && n.sellerId === k && n.waiting && n.waiting.place === undefined && n.waiting.money === undefined)
  if (sales.length === 0) return null
  const arriving = pendingArrivals(world, k).flatMap((p) => (
    Object.hasOwn(world.clones, p.cloneId) && world.clones[p.cloneId].clubId !== k ? [world.clones[p.cloneId]] : []
  )).filter((c) => ageOf(c, world.season) >= WM39.eligibleAge)
  const leaving = new Set<CloneId>()
  for (const n of sales) {
    const c = world.clones[n.cloneId]
    if (leaving.has(c.id) || ownerOf(c) !== k || covered(c.role)) continue
    leaving.add(c.id)
    let role = pending(c.role) + arriving.filter((x) => x.role === c.role).length, all = pending(null) + arriving.length
    for (const x of day.squad(k)) if ((!scan.pending.has(x.id) || x.loan) && !leaving.has(x.id)) { all++; if (x.role === c.role) role++ }
    if (role < WM41.roleMin[c.role] || all < WM41.min) return c.role
  }
  return null
}

/**
 * Need (4): the day's club clones outside their club's current auto-lineup that are on its transfer list (WM-95, the
 * user's list included) or cover no lineup slot there (no slot's best eligible non-starter): each club's surplus, ascending
 * id, with their slot values; read once a scan.
 */
function surplusFor(d: Derived, day: MarketDay, scan: Scan): { c: Clone; values: Float64Array }[] {
  if (scan.surplus) return scan.surplus
  const out: { c: Clone; values: Float64Array }[] = []
  for (const c of day.clubClones()) {
    if (!c.listed && day.lineup(c.clubId!)?.starters.includes(c.id)) continue   // a starter only on the user's own list
    const set = day.covers(c.clubId!)
    if (day.listed(c) || (set !== null && !set.has(c.id))) out.push({ c, values: slotValues(d, c.id) })
  }
  return (scan.surplus = out)
}

/** One slot's ranking: clones and their slot values, aligned. */
interface Ranked { cs: Clone[]; vs: Float64Array }

/** Per scan and slot: the pool's slot values, the sorted prefix built so far and the largest value left out of it. */
interface RankedCache {
  val: Float64Array
  prefix: Ranked
  left: number
}

/**
 * The day's eligible clones at clubs and free agents by slot value in `slot`, highest first, ties to the lower id: every entry
 * whose value is at least `minGain` (default `WM109.gainMin`; a stronger buyer lowers it by the age term's largest positive point) above
 * `base`, and maybe more after them, cached per scan and slot.
 */
function rankedFor(d: Derived, day: MarketDay, scan: Scan, slot: Slot, base: number, minGain: number = WM109.gainMin): Ranked {
  const pool = (scan.pool ??= [...day.clubClones(), ...day.freeAgents()].map((c) => ({ c, values: slotValues(d, c.id) })))
  let cache = scan.ranked.get(slot)
  if (!cache) {
    const i = SLOT_INDEX[slot], n = pool.length, val = new Float64Array(n)
    for (let j = 0; j < n; j++) val[j] = pool[j].values[i]
    cache = { val, prefix: { cs: [], vs: new Float64Array(0) }, left: Infinity }
    scan.ranked.set(slot, cache)
  }
  if (!(cache.left - base >= minGain)) return cache.prefix
  const val = cache.val, n = pool.length, order: number[] = []
  let left = -Infinity
  for (let j = 0; j < n; j++) {
    const v = val[j]
    if (v - base >= minGain) order.push(j)
    else if (v > left) left = v
  }
  order.sort((a, b) => val[b] - val[a] || pool[a].c.id - pool[b].c.id)
  cache.prefix = { cs: order.map((j) => pool[j].c), vs: Float64Array.from(order, (j) => val[j]) }
  cache.left = left
  return cache.prefix
}
