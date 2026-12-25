// WM-241: the Accord's sale order. After
// each league matchday's money a club below −Cr 10.0M for 4 consecutive matchdays receives an order; if its budget is still
// below the line WM241.window matchdays later, the Accord sells one of its clones to the best offer in the market, outside the
// transfer windows if needed. An AI club sells its most valuable clone; the user chooses whom (a decision).
import { ageOf } from './ageing.ts'
import { signAtDemand } from './ai/transfers.ts'
import { clonesOfClub, clubIdsOf } from './club-index.ts'
import { WM39, WM41, WM108, WM241 } from './constants.ts'
import { contractAtDemand, newsItem, publishNews, releaseKeepsSquad } from './contracts.ts'
import type { EngineEvent } from './events.ts'
import { payFee, reserveK } from './finance.ts'
import type { CloneId, ClubId } from './ids.ts'
import { reportLine } from './manager-report.ts'
import { inTalks, replacementFor } from './negotiation.ts'
import { committedK, placesTaken } from './pending.ts'
import { signClone } from './shirts.ts'
import type { Clone, Decision, Session, TransferNews, World } from './types.ts'
import { fundamentalValue } from './valuation.ts'

/** WM-241: the club's budget is below the Accord's line, −Cr 10.0M. */
export const belowLine = (world: World, k: ClubId): boolean => world.clubs[k].finance.budgetK < -WM241.lineK

const eligibleCount = (world: World, k: ClubId): number => clonesOfClub(world, k).filter((c) => ageOf(c, world.season) >= WM39.eligibleAge).length

/**
 * WM-241: whether the Accord may sell clone `c` of club `k`: the club's own eligible clone (WM-270: never one on loan), under
 * contract, in no open negotiation and with no pending transfer (inTalks), whose departure keeps the club's 22 and its role's
 * minimum (WM-41) or leaves a free agent of its role to replace it (WM-90).
 */
function sellable(session: Session, k: ClubId, c: Clone): boolean {
  const { world } = session
  return c.clubId === k && !c.loan && c.contract !== null && !c.contract.academy && ageOf(c, world.season) >= WM39.eligibleAge && !inTalks(world, c.id)
    && (releaseKeepsSquad(world, c) || replacementFor(world, session.derived, k, c.role) !== null)
}

/** WM-241: the clones the Accord may sell for club `k`, by market value highest first, ties to the lower id. */
export function saleCandidates(session: Session, k: ClubId): Clone[] {
  return clonesOfClub(session.world, k).filter((c) => sellable(session, k, c)).sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)
}

/**
 * WM-241: the best offer in the market for clone `c`: each other club with no order of its own, not the user's, with fewer than
 * WM41.max places taken (placesTaken) offers min(V*, its WM-108 fee limit 0.6 × max(0, budget − reserve)), rounded down to the k; the
 * highest positive offer wins, ties to the lower club id. WM-245: a club's committed fees come off its budget.
 */
export function bestOffer(session: Session, c: Clone): { buyerId: ClubId; feeK: number } | null {
  const { world } = session, value = fundamentalValue(world, session.derived, c.id)
  let best: { buyerId: ClubId; feeK: number } | null = null
  for (const j of clubIdsOf(world)) {
    const f = world.clubs[j].finance
    if (j === c.clubId || j === world.userClubId || f.saleOrder || placesTaken(world, j, eligibleCount(world, j)) >= WM41.max) continue
    const feeK = Math.floor(Math.min(value, WM108.feeShare * Math.max(0, f.budgetK - committedK(world, j) - reserveK(world, j))))
    if (feeK > 0 && (best === null || feeK > best.feeK)) best = { buyerId: j, feeK }
  }
  return best
}

/** The user's choice stands: his club, an open order, and the chosen clone still one the Accord may sell. */
const choiceStands = (session: Session, k: ClubId): boolean => {
  const id = session.world.clubs[k].finance.saleOrder?.cloneId
  return id !== null && id !== undefined && Object.hasOwn(session.world.clones, id) && sellable(session, k, session.world.clones[id])
}
/** Whether the user picks for his club's order: not when the harness plays it with the AI rule (WM-114). */
const userPicks = (session: Session, k: ClubId): boolean => k === session.world.userClubId && !session.harness?.userAi

/**
 * WM-241: the user's sale-order decision while his club's order is open below the line and no clone it may sell is chosen;
 * its clones are the candidates by market value. With no candidate there is nothing to choose and no decision.
 */
export function saleOrderDecisions(session: Session): Decision[] {
  const { world } = session, k = world.userClubId
  if (k === null || !userPicks(session, k)) return []
  const order = world.clubs[k].finance.saleOrder
  if (!order || !belowLine(world, k) || choiceStands(session, k)) return []
  const cloneIds = saleCandidates(session, k).map((c) => c.id)
  return cloneIds.length ? [{ kind: 'sale-order', matchdaysLeft: order.left, cloneIds }] : []   // nothing to choose is no decision 
}

/** WM-241: `choose-forced-sale`'s check: the user's club holds an order and the clone is one the Accord may sell. */
export function checkChoice(session: Session, cloneId: unknown): 'no-sale-order' | 'not-for-sale' | CloneId {
  const { world } = session, k = world.userClubId!
  if (!world.clubs[k].finance.saleOrder) return 'no-sale-order'
  if (!Number.isSafeInteger(cloneId) || !Object.hasOwn(world.clones, cloneId as number)) return 'not-for-sale'
  return sellable(session, k, world.clones[cloneId as CloneId]) ? cloneId as CloneId : 'not-for-sale'
}

/**
 * The Accord's sale for club `k` after league matchday `md`: the user's choice first when it stands, then the candidates by
 * value; the first with an offer is sold at it, after the club signs its replacement when the sale breaks a minimum (WM-90).
 * The bought clone joins at its demand for its preferred length (WM-96). None sold when no club can pay.
 */
function accordSale(session: Session, k: ClubId, md: number): EngineEvent[] {
  const { world, derived } = session
  const candidates = saleCandidates(session, k)
  const chosen = userPicks(session, k) && choiceStands(session, k) ? world.clones[world.clubs[k].finance.saleOrder!.cloneId!] : null
  for (const c of chosen ? [chosen, ...candidates.filter((x) => x !== chosen)] : candidates) {
    const offer = bestOffer(session, c)
    if (!offer) continue
    const at = (item: TransferNews, feeK: number): TransferNews => ({ ...item, window: 'season', day: md, feeK })
    const items: TransferNews[] = []
    if (!releaseKeepsSquad(world, c)) {
      const r = replacementFor(world, derived, k, c.role)!
      signAtDemand(world, derived, r, k, { arrival: true })   // WM-147: a number on arrival, on a matchday too
      items.push(at(newsItem(world, 'free-agent', r, null, k, r.contract!.wageK, r.contract!.untilSeason - world.season + 1), 0))
    }
    payFee(world, offer.buyerId, k, offer.feeK)
    const contract = contractAtDemand(world, derived, c.id)
    signClone(world, c, offer.buyerId, { arrival: true })   // WM-147: a number on arrival, on a matchday too
    c.contract = contract
    items.push(at(newsItem(world, 'purchase', c, k, offer.buyerId, contract.wageK, contract.untilSeason - world.season + 1), offer.feeK))
    // WM-259: the Accord's sale of one of the user's clones is a report line
    if (session.autopilot === true && k === world.userClubId) reportLine(session, { kind: 'forced-sale', cloneId: c.id, clubId: offer.buyerId, feeK: offer.feeK })
    return [...publishNews(world, items), { type: 'sale-order', clubId: k, stage: 'sold', matchdays: 0, cloneId: c.id, buyerId: offer.buyerId, feeK: offer.feeK }]
  }
  return []
}

/**
 * WM-241 after each league matchday `md`'s money, its cup date's included, club by club in ascending id: the count of consecutive
 * matchdays below the line moves; an open order is lifted when the budget is back above the line, and otherwise counts one
 * matchday down and, at 0, ends in the Accord's sale (tried again after each matchday while no club can pay); a club with no
 * order receives one at its 4th matchday below the line.
 */
export function accordStep(session: Session, md: number): EngineEvent[] {
  const { world } = session
  const events: EngineEvent[] = []
  for (const k of clubIdsOf(world)) {
    const f = world.clubs[k].finance, below = belowLine(world, k)
    if (below) f.debtMatchdays = (f.debtMatchdays ?? 0) + 1
    else delete f.debtMatchdays
    const order = f.saleOrder
    if (order) {
      if (!below) {
        delete f.saleOrder
        events.push({ type: 'sale-order', clubId: k, stage: 'lifted', matchdays: order.left, cloneId: null, buyerId: null, feeK: 0 })
        continue
      }
      order.left = Math.max(0, order.left - 1)
      if (order.left > 0) continue
      const sold = accordSale(session, k, md)
      if (sold.length) { delete f.saleOrder; delete f.debtMatchdays; events.push(...sold) }
    } else if ((f.debtMatchdays ?? 0) >= WM241.matchdays) {
      f.saleOrder = { season: world.season, matchday: md, left: WM241.window, cloneId: null }
      events.push({ type: 'sale-order', clubId: k, stage: 'issued', matchdays: WM241.window, cloneId: null, buyerId: null, feeK: 0 })
    }
  }
  return events
}

/** WM-241: `choose-forced-sale` records the user's choice on his club's open order. */
export function chooseForcedSale(world: World, cloneId: CloneId): EngineEvent[] {
  world.clubs[world.userClubId!].finance.saleOrder!.cloneId = cloneId
  return []
}
