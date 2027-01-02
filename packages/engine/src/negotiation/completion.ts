// How an agreed deal completes (WM-92, WM-245, WM-253): at once, or as a pending transfer that moves its clone when the window opens.
import { ageOf } from '../ageing.ts'
import { signAtDemand } from '../ai/transfers.ts'
import { WM39, WM41, WM91 } from '../constants.ts'
import { expireContract, newsItem, publishNews, saleKeepsSquad } from '../contracts.ts'
import type { EngineEvent } from '../events.ts'
import { payFee } from '../finance.ts'
import type { CloneId, ClubId } from '../ids.ts'
import { reportTalks } from '../manager-report.ts'
import {
  answered, askSeller, availableK, closeRivals, completionCheck, ended, engineAnswers, memoOf, mustWait, negotiations, nextPlace, openFor, placeFree, replacementFor, updated, windowName, windowPhase,
  type Step,
} from '../negotiation.ts'
import { dueAt, joinsWindow, moves, ownerOf, pendingOf, pendingTransfers, placesTakenThisSeason } from '../pending.ts'
import { signingGain } from '../popularity.ts'
import { signClone } from '../shirts.ts'
import type { Clone, Negotiation, PendingTransfer, PendingWindow, Session, TransferNews, World } from '../types.ts'

/**
 * A deal completes at `wageK` for `years` seasons on window day `day` (WM-99 re-checks first and moves nothing on a failure;
 * a purchase at the seller's minimum waits, open with its terms in `waiting`, until a later step finds the seller's
 * replacement joined).
 * A purchase pays the fee and, from a seller below 0 at a minimum, signs its replacement first (WM-90); the bought clone and
 * the free agent sign through signClone (WM-147's shirt, WM-195's count). A renewal in the contract's last season keeps this
 * season's wage and runs `years` seasons from the next (WM-98); one before it takes the new wage at once and runs to the
 * current season plus `years`. One transfer-news item each (WM-113). WM-245: a purchase agreed on matchday
 * `day`, outside a window, is a pending transfer instead. WM-245: so is a purchase of a clone who joined his club this
 * season, wherever it is agreed, moving in next season's summer window. WM-245: a free-agent signing agreed on a
 * matchday is a pending signing instead.
 */
export function completeDeal(session: Session, n: Negotiation, wageK: number, years: number, day: number, explicit = false): EngineEvent[] {
  const { world, derived } = session
  const c = world.clones[n.cloneId], buyer = n.buyerId, feeK = n.fee?.agreedK ?? 0
  // WM-311: the user's purchases and AI purchases of his clones over the money wait instead of ending insufficient-budget
  const user = world.userClubId
  const userBuy = n.kind === 'purchase' && user !== null && buyer === user && !engineAnswers(session, memoOf(session), user)
  const aiBuysUser = n.kind === 'purchase' && user !== null && n.sellerId === user && !engineAnswers(session, memoOf(session), user)
  // WM-311: a held deal waits for the money under the autopilot too, skipping the insufficient-budget check
  const heldUser = n.kind === 'purchase' && n.held === true && user !== null && (buyer === user || n.sellerId === user)
  if (userBuy || aiBuysUser || heldUser) {
    const available = availableK(world, n)
    const over = feeK > available
    if (n.held === true) {
      if (over) {
        if (n.waiting?.money === 'held') return []
        n.waiting = { wageK, years, money: 'held' }
        n.turn = 'clone'
        return [updated(n, 'waiting'), ...closeRivals(session, n, day)]
      }
      if (n.waiting?.money !== undefined) delete n.waiting
    } else if (over || (userBuy && !explicit && groupOver(world, n, feeK, available))) {
      if (n.waiting?.money === 'ask') return []
      n.waiting = { wageK, years, money: 'ask' }
      n.turn = userBuy ? 'buyer' : 'seller'
      return [updated(n, 'waiting')]
    } else if (n.waiting?.money !== undefined) delete n.waiting
  }
  // WM-312: an AI buyer selling to buy asks the AI seller to wait when the terms are agreed over its budget left
  const chaseBuy = n.kind === 'purchase' && n.hidden.sellId !== undefined && n.sellerId !== user && !userBuy && !aiBuysUser && !heldUser
  if (chaseBuy) {
    const available = availableK(world, n)
    const over = feeK > available
    if (n.held === true) {
      if (over) {
        if (n.waiting?.money === 'held') return []
        n.waiting = { wageK, years, money: 'held' }
        n.turn = 'clone'
        return [updated(n, 'waiting'), ...closeRivals(session, n, day)]
      }
      if (n.waiting?.money !== undefined) delete n.waiting
    } else if (over) {
      if (n.waiting?.money === 'ask') return []
      n.waiting = { wageK, years, money: 'ask' }
      n.turn = 'seller'
      return askSeller(session, n, day).events
    } else if (n.waiting?.money !== undefined) delete n.waiting
  }
  const fail = completionCheck(world, n, feeK)
  if (fail) return ended(session, n, fail, day)
  // WM-41: an agreed deal at a full buyer's squad waits for a free place, in the order of the buyer's queue
  if (n.kind !== 'renewal' && !placeFree(world, n, day)) {
    if (n.waiting?.place !== undefined) return []
    const wasWaiting = n.waiting !== undefined && n.waiting.money === undefined
    n.waiting = { wageK, years, place: nextPlace(world, buyer) }
    n.turn = 'clone'
    return wasWaiting ? [updated(n, 'waiting')] : [updated(n, 'waiting'), ...closeRivals(session, n, day)]
  }
  if (mustWait(world, derived, n)) {
    if (n.waiting && n.waiting.place === undefined && n.waiting.money === undefined) return []
    const hadPlace = n.waiting?.place !== undefined
    n.waiting = { wageK, years }
    n.turn = 'clone'
    return hadPlace ? [updated(n, 'waiting')] : [updated(n, 'waiting'), ...closeRivals(session, n, day)]
  }
  const w = windowPhase(world)
  const next = n.kind === 'purchase' && c.joinedSeason === world.season   // WM-92, WM-245: he moves next summer
  if (n.kind === 'purchase' && (!w || next)) return [...preAgree(session, n, wageK, years, day, next), ...closeRivals(session, n, day)]
  if (n.kind === 'free-agent' && !w) return preSign(session, n, wageK, years, day)   // WM-245
  if (n.kind === 'pre-contract') return signPreContract(session, n, wageK, years, day)
  const which = w ? windowName(w) : 'season'   // a renewal agreed on a matchday
  const item = (kind: TransferNews['kind'], x: Clone, from: ClubId | null, to: ClubId, fee: number, wage: number, length: number): TransferNews =>
    ({ ...newsItem(world, kind, x, from, to, wage, length), window: which, day, feeK: fee })
  const items: TransferNews[] = []
  if (n.kind === 'renewal') {
    // WM-98: before the last season the new contract replaces the old at once, its wage paid from the next matchday played
    c.contract = c.contract!.untilSeason === world.season
      ? { ...c.contract!, untilSeason: world.season + years, renewalWageK: wageK }
      : { wageK, untilSeason: world.season + years, academy: false }
    items.push(item('renewal', c, buyer, buyer, 0, wageK, years))
    n.status = 'completed'
    // WM-98, WM-253: a renewal agreed first ends another club's pre-contract talks with the clone
    const others = openFor(world, c.id).filter((x) => x.kind === 'pre-contract').flatMap((x) => ended(session, x, 'renewed', day))
    return [...publishNews(world, items), updated(n, 'completed'), ...others]
  } else {
    const from = c.clubId
    if (n.kind === 'purchase') {
      if (!saleKeepsSquad(world, c)) {
        const r = replacementFor(world, derived, from!, c.role)!
        signAtDemand(world, derived, r, from!)
        items.push(item('free-agent', r, null, from!, 0, r.contract!.wageK, r.contract!.untilSeason - world.season + 1))
      }
      payFee(world, buyer, from!, feeK)
    }
    signClone(world, c, buyer, { arrival: true })   // WM-147: a number on arrival, for a free agent signed on a matchday too
    signingGain(world, c, buyer)   // WM-244: a negotiated signing lends the club part of the clone's following
    c.contract = { wageK, untilSeason: world.season + years - 1, academy: false }
    const bought = item(n.kind, c, from, buyer, feeK, wageK, years)
    // WM-113: the distinct clubs that bid for the clone in this window
    if (n.kind === 'purchase') bought.bidders = biddersOf(world, c.id)
    items.push(bought)
  }
  n.status = 'completed'
  return [...publishNews(world, items), updated(n, 'completed'), ...(n.kind === 'purchase' || n.kind === 'free-agent' ? closeRivals(session, n, day) : [])]
}
/** WM-311: whether `n`'s fee plus the agreed fees of the user's other open purchases that may still complete is over available. */
function groupOver(world: World, n: Negotiation, feeK: number, available: number): boolean {
  const sum = feeK + negotiations(world).filter((x) =>
    x.id !== n.id && x.status === 'open' && x.kind === 'purchase' && x.buyerId === n.buyerId
    && x.stage === 'terms' && ((x.turn === 'clone' && !x.waiting) || x.waiting?.money === 'ask')
  ).reduce((t, x) => t + (x.fee?.agreedK ?? 0), 0)
  return sum > available
}
/** WM-113: the distinct clubs that opened a purchase of the clone in this window (or since the last window). */
const biddersOf = (world: World, cloneId: CloneId): number =>
  new Set(negotiations(world).filter((x) => x.kind === 'purchase' && x.cloneId === cloneId).map((x) => x.buyerId)).size

/**
 * WM-245: a purchase whose personal terms are agreed on matchday `day`, outside a window: the clone stays at the seller
 * and a pending transfer waits for the next window, this season's winter one up to matchday 19, else next season's summer one;
 * its fee is committed from the buyer's budget. The negotiation ends completed with one pre-agreement item (WM-113).
 * WM-92, WM-245: `next` is a purchase of a clone who joined his club this season, a pending transfer wherever it is
 * agreed (a window day included), marked `nextSeason` and moving in next season's summer window; `agreedMatchday` is 0 in the
 * summer window and 19 in the winter one, and the pre-agreement item names the window and day it was agreed on.
 */
function preAgree(session: Session, n: Negotiation, wageK: number, years: number, day: number, next: boolean): EngineEvent[] {
  const { world } = session
  const c = world.clones[n.cloneId], feeK = n.fee!.agreedK!, w = windowPhase(world), bidders = biddersOf(world, c.id)
  const joins: PendingWindow = next ? { window: 'summer', season: world.season + 1 } : joinsWindow(world.season, day)
  const agreedMatchday = w ? (w.kind === 'summer-window' ? 0 : WM91.winterAfterMatchday) : day
  const pending: PendingTransfer = {
    cloneId: c.id, buyerId: n.buyerId, sellerId: n.sellerId!, feeK, wageK, years, agreedSeason: world.season, agreedMatchday, ...joins, bidders,
  }
  if (next) pending.nextSeason = true
  ;(world.pendingTransfers ??= []).push(pending)
  n.status = 'completed'
  const item: TransferNews = { ...newsItem(world, 'pre-agreement', c, n.sellerId!, n.buyerId, wageK, years), window: w ? windowName(w) : 'season', day, feeK, bidders, joins }
  if (next) item.nextSeason = true
  return [...publishNews(world, [item]), updated(n, 'completed')]
}

/**
 * WM-92, WM-99, WM-113, WM-245: a free-agent signing whose personal terms are agreed on matchday `day`, outside a window:
 * the clone stays a free agent and a pending signing (a pending transfer with `sellerId` null and fee 0) waits for the next
 * window, this season's winter one up to matchday 19, else next season's summer one. The negotiation ends completed with one
 * pre-agreement item from no club (WM-113); WM-97: every other club's open free-agent talk with him ends `chose-other`
 * through closeRivals.
 */
function preSign(session: Session, n: Negotiation, wageK: number, years: number, day: number): EngineEvent[] {
  const { world } = session
  const c = world.clones[n.cloneId], joins = joinsWindow(world.season, day)
  ;(world.pendingTransfers ??= []).push({
    cloneId: c.id, buyerId: n.buyerId, sellerId: null, feeK: 0, wageK, years, agreedSeason: world.season, agreedMatchday: day, ...joins, bidders: 1,
  })
  n.status = 'completed'
  const item: TransferNews = { ...newsItem(world, 'pre-agreement', c, null, n.buyerId, wageK, years), window: 'season', day, feeK: 0, bidders: 1, joins }
  return [...publishNews(world, [item]), updated(n, 'completed'), ...closeRivals(session, n, day)]
}

/**
 * WM-253: a pre-contract agreed on window day or matchday `day`: the clone stays at his club (or at his borrower while on loan)
 * and a pending transfer with fee 0 waits for the rollover (WM-89), next season's summer window as its window; agreedMatchday the
 * matchday about to be played (19 in the winter window). WM-92, WM-270: a clone on loan has his owner as its seller, the club he
 * leaves at the rollover. His club's open renewal and every other club's open purchase and loan end `signed-elsewhere` and every
 * other pre-contract talk ends `chose-other` through closeRivals (WM-92); the negotiation ends completed with one pre-contract item (WM-113).
 */
function signPreContract(session: Session, n: Negotiation, wageK: number, years: number, day: number): EngineEvent[] {
  const { world } = session
  const c = world.clones[n.cloneId], w = windowPhase(world), joins: PendingWindow = { window: 'summer', season: world.season + 1 }
  const owner = ownerOf(c)!
  ;(world.pendingTransfers ??= []).push({
    cloneId: c.id, buyerId: n.buyerId, sellerId: owner, feeK: 0, wageK, years, agreedSeason: world.season,
    agreedMatchday: w ? WM91.winterAfterMatchday : day, ...joins, bidders: 1, preContract: true,
  })
  n.status = 'completed'
  const item: TransferNews = { ...newsItem(world, 'pre-contract', c, owner, n.buyerId, wageK, years), window: w ? windowName(w) : 'season', day, joins }
  return [...publishNews(world, [item]), updated(n, 'completed'), ...closeRivals(session, n, day)]
}

/**
 * WM-245: as a window opens, before anything else of it: the negotiations that ended on the matchdays leave the market,
 * and every pending transfer due completes in agreement order. The fee is paid (even below 0: it was committed), the clone signs
 * for the buyer (WM-195, WM-244) on the agreed wage for the agreed length from this season, his listing ends, and a seller
 * whose minimum the move breaks signs its replacement first (WM-90; not the user's club at 0 or above); one purchase item with day 1 and the bidders. A
 * transfer whose clone is gone, no longer at the seller, or whose club left the world lapses with no fee; a clone it leaves at
 * the seller with a contract that ended meanwhile becomes a free agent then (WM-89).
 */
export function openWindowTransfers(session: Session): EngineEvent[] {
  const { world, derived } = session
  const p = windowPhase(world)!, at: PendingWindow = { window: windowName(p), season: world.season }
  if (world.market) {
    world.market.negotiations = world.market.negotiations.filter((n) => n.status === 'open')
    if (world.market.negotiations.length === 0) delete world.market
  }
  const due = dueAt(world, at)
  if (due.length === 0) return []
  const rest = pendingTransfers(world).filter((t) => !due.includes(t))
  if (rest.length) world.pendingTransfers = rest
  else delete world.pendingTransfers
  const items: TransferNews[] = []
  const arrivals: TransferNews[] = []
  const item = (kind: TransferNews['kind'], x: Clone, from: ClubId | null, to: ClubId, fee: number, wage: number, length: number): TransferNews =>
    ({ ...newsItem(world, kind, x, from, to, wage, length), window: at.window, day: 1, feeK: fee })
  /** WM-41: whether buyer of `t` has a place for him this season; a borrower already holding his loanee takes none. */
  const placeFreeFor = (t: PendingTransfer): boolean => {
    if (world.clones[t.cloneId]?.clubId === t.buyerId) return true
    const squad = Object.values(world.clones).filter((c) => c.clubId === t.buyerId && ageOf(c, world.season) >= WM39.eligibleAge).length
    return placesTakenThisSeason(world, t.buyerId, squad) < WM41.max
  }
  const expire = (t: PendingTransfer, c: Clone): void => {
    if (t.sellerId !== null && c.clubId === t.sellerId && world.clubs[t.sellerId]) {
      const ended = expireContract(world, c)
      if (ended) items.push({ ...ended, window: at.window, day: 1 })
    }
  }
  const completeDue = (t: PendingTransfer): void => {
    const c = world.clones[t.cloneId], sellerId = t.sellerId
    if (sellerId === null) {   // WM-245: a pending signing moves the free agent to his buyer, with no fee or seller replacement
      signClone(world, c, t.buyerId)
      signingGain(world, c, t.buyerId)   // WM-244
      c.contract = { wageK: t.wageK, untilSeason: world.season + t.years - 1, academy: false }
      const signed = item('free-agent', c, null, t.buyerId, 0, t.wageK, t.years)
      items.push(signed)
      arrivals.push(signed)   // G367: the later-joining deal is welcomed when he arrives
      return
    }
    if (!saleKeepsSquad(world, c)) {   // WM-90 reads the budget itself
      const r = replacementFor(world, derived, sellerId, c.role)
      if (r) {
        signAtDemand(world, derived, r, sellerId)
        items.push(item('free-agent', r, null, sellerId, 0, r.contract!.wageK, r.contract!.untilSeason - world.season + 1))
      }
    }
    payFee(world, t.buyerId, sellerId, t.feeK)
    signClone(world, c, t.buyerId)
    signingGain(world, c, t.buyerId)   // WM-244
    c.contract = { wageK: t.wageK, untilSeason: world.season + t.years - 1, academy: false }
    const bought = { ...item('purchase', c, sellerId, t.buyerId, t.feeK, t.wageK, t.years), bidders: t.bidders }
    items.push(bought)
    arrivals.push(bought)   // G367: the later-joining purchase is welcomed when he arrives
  }
  // WM-41: due transfers complete in agreement order while the buyer has a place; repeat until nothing moves, since a
  // departure later in the list frees a place
  let pending = [...due]
  for (let moved = true; moved;) {
    moved = false
    const next: PendingTransfer[] = []
    for (const t of pending) {
      const c = Object.hasOwn(world.clones, t.cloneId) ? world.clones[t.cloneId] : undefined
      if (!c || !moves(world, t)) {
        // WM-245: a pending signing has no seller, so it publishes nothing when it lapses
        if (c) expire(t, c)
        continue
      }
      if (!placeFreeFor(t)) { next.push(t); continue }
      completeDue(t)
      moved = true
    }
    pending = next
  }
  // WM-41: a transfer still without a place becomes an open deal agreed and waiting for a place, in agreement order
  for (const t of pending) {
    const c = Object.hasOwn(world.clones, t.cloneId) ? world.clones[t.cloneId] : undefined
    if (!c || !moves(world, t)) {
      if (c) expire(t, c)
      continue
    }
    if (placeFreeFor(t)) { completeDue(t); continue }
    let sellerId = t.sellerId
    let kind: Negotiation['kind'] = sellerId === null ? 'free-agent' : 'purchase'
    if (sellerId !== null) {
      // WM-89: a purchase whose clone's contract ended with the old season makes him a free agent first, with no fee
      const ended = expireContract(world, c)
      if (ended) {
        items.push({ ...ended, window: at.window, day: 1 })
        sellerId = null
        kind = 'free-agent'
      }
    }
    const market = (world.market ??= { negotiations: [], nextNegotiationId: 1 })
    const n: Negotiation = {
      id: market.nextNegotiationId++, kind, buyerId: t.buyerId, sellerId, cloneId: t.cloneId, openedDay: 1,
      status: 'open', end: null, stage: 'terms', turn: 'clone',
      fee: kind === 'purchase' ? { round: 1, offerK: t.feeK, counterK: null, agreedK: t.feeK, rivalK: null } : null,
      terms: { round: 1, demandWageK: t.wageK, demandYears: t.years, offerWageK: t.wageK, offerYears: t.years, askWageK: t.wageK },
      hidden: { reservationK: null, reservationWageK: null, limitK: null, need: null },
      waiting: { wageK: t.wageK, years: t.years, place: nextPlace(world, t.buyerId) },
    }
    market.negotiations.push(n)
    if (n.buyerId === world.userClubId) answered(session, n, 'waiting', 1)
  }
  return publishNews(world, items, arrivals)
}

/**
 * A deal at `wageK` for the length last offered; the day's memo forgets the squads it moved (a pending transfer moves none).
 * the clone's yes to the user's terms is an answer: the deal done (a pre-agreement with its window), or waiting for the seller's
 * replacement; a completion check that fails ends the talks through `ended`, which tells it.
 */
export function complete(st: Step, n: Negotiation, wageK: number, years = n.terms!.offerYears ?? n.terms!.demandYears, explicit = false): EngineEvent[] {
  const waited = n.waiting !== undefined
  const events = completeDeal(st.session, n, wageK, years, st.day, explicit)
  const pend = n.status === 'completed' ? pendingOf(st.session.world, n.cloneId) : undefined
  if (n.status === 'completed' && !pend) st.memo.changed(n)
  if (n.status === 'completed') {
    answered(st.session, n, 'completed', st.day, pend && pend.buyerId === n.buyerId ? pend : undefined)
    // WM-259: a completed talk of the user's is a report line with the contract agreed and the window a pending transfer joins in
    reportTalks(st.session, n, { wageK, years, joins: pend && pend.buyerId === n.buyerId ? { window: pend.window, season: pend.season } : undefined })
  } else if (n.status === 'open' && n.waiting && !waited) answered(st.session, n, 'waiting', st.day)
  return events
}
