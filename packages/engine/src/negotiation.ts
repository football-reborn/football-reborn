// Negotiations over window days (WM-91…WM-99, WM-109…WM-111, DEC-18; runtime-design §9.11): the market state, the window
// day (the AI clubs' renewals and openings, then one step of every open negotiation) and the deadline day, the user's
// commands on either side checked in WM-99's order, and deal completion. ai/market.ts gives the AI parties' choices and answers.
import { ageOf } from './ageing.ts'
import { aiEndsLoan, loanCounter, loanPick, loanReservePick, loanScore, onLoanList, ownerYes } from './ai/loans.ts'
import {
  agreedScore, aiBid, aiOpen, aiPlan, aiTerms, askEstimate, askingBase, askingPrice, askingWindow, bargainChance, bargainRatio, benchNeedHolds, chasePick, cloneScore, feeAnswer, firstWageOffer, floorFactor, limitBase, marketDay, maxWage, newScan, notForSaleFloorK, opened, placeAt, preContractPick, refuses, renewalsDue,
  replacementFor as replacement, reservationPrice, reservationWage, termsAnswer, termsFloor, valueView, windowDayOf, type Chase, type MarketDay, type OpenOptions, type Scan,
} from './ai/market.ts'
import { clonesOfClub, clubIdsOf } from './club-index.ts'
import { managersOf } from './coach.ts'
import { WM34, WM39, WM41, WM91, WM97, WM98, WM99, WM109, WM110, WM253, WM271, WM272, WM273, WM310, WM311 } from './constants.ts'
import { ambitionZ, demand, newsItem, publishNews, releaseKeepsSquad, saleKeepsSquad } from './contracts.ts'
import type { Derived } from './derived.ts'
import type { EngineEvent } from './events.ts'
import { matchdayOf } from './fixtures.ts'
import type { CloneId, ClubId } from './ids.ts'
import { endLoanNow, lendClone, loansIn, ownerOf } from './loans.ts'
import { reportTalks } from './manager-report.ts'
import { exp, ln } from './math.ts'
import { committedK, joinsWindow, pendingArrivals, pendingDepartures, pendingOf, pendingTransfers, placesTakenThisSeason, preContractCrowd } from './pending.ts'
import { stream } from './rng.ts'
import { ROLES } from './world.ts'
import type {
  AnswerNews, Clone, Contract, Decision, LoanShare, MarketNeed, Negotiation, NegotiationEnd, NegotiationKind, PendingTransfer, PendingWindow, Phase, Rejection, Role, Session, TransferNews, World,
} from './types.ts'
import { complete } from './negotiation/completion.ts'
export { completeDeal, openWindowTransfers } from './negotiation/completion.ts'
export { checkNegotiationCommand } from './negotiation/commands.ts'

type WindowPhase = Extract<Phase, { kind: 'summer-window' | 'winter-window' }>
export type Plan = { plan: () => EngineEvent[] }
type Status = Extract<EngineEvent, { type: 'negotiation-updated' }>['status']
/** What the checks need of a negotiation, before one exists. */
export type Deal = Pick<Negotiation, 'kind' | 'buyerId' | 'sellerId' | 'cloneId'> & { id?: number }
/** WM-99's last reasons: a rejection code of the command, or how a negotiation ends when completion fails. */
type DealFail = Extract<NegotiationEnd, 'budget-negative' | 'insufficient-budget'>
/** One move of the market: on window day `day`, the deadline day or not, with the day's memo and asking prices; `done` the negotiations answered in it. */
export interface Step { session: Session; deadline: boolean; day: number; memo: MarketDay; asking: ReadonlyMap<CloneId, number | null>; done: Set<number> }

export const windowPhase = (world: World): WindowPhase | null =>
  (world.phase.kind === 'summer-window' || world.phase.kind === 'winter-window' ? world.phase : null)
export const windowName = (p: WindowPhase) => (p.kind === 'summer-window' ? 'summer' : 'winter')
export const lastDay = (p: WindowPhase) => (p.kind === 'summer-window' ? WM91.summer : WM91.winter)
/**
 * WM-98: renewal talks run in a window and on any matchday between them. The period keys the negotiation's draws (WM-94,
 * WM-97): the window's name, or `m<matchday>` for the matchday about to be played; `day` is the window day or that matchday.
 */
export const talksPeriod = (world: World): { key: string; day: number } | null => {
  const p = windowPhase(world)
  if (p) return { key: windowName(p), day: p.day }
  const md = matchdayOf(world.phase)
  return md === null ? null : { key: `m${md}`, day: md }
}
/** WM-253: the pre-contract period: the winter window's days and the matchdays from 20 about to be played. */
export const preContractPeriod = (world: World): boolean =>
  world.phase.kind === 'winter-window' || ((matchdayOf(world.phase) ?? 0) >= WM253.fromMatchday)
/**
 * WM-253: the time term of a clone's score of a pre-contract, timeMax × (m − 19) / 19 with m the matchday about to be played
 * (19 in the winter window): 0 there, 0.5 before the season's last matchday.
 */
export const preContractTime = (world: World): number => {
  const m = matchdayOf(world.phase) ?? WM91.winterAfterMatchday
  return WM253.timeMax * Math.max(0, m - WM91.winterAfterMatchday) / (WM34.matchdays - WM91.winterAfterMatchday)
}
export const reject = (code: Rejection['code']): Rejection => ({ code })
export const updated = (n: Negotiation, status: Status): EngineEvent => ({ type: 'negotiation-updated', negotiationId: n.id, status })
export const inRange = (x: unknown, r: { min: number; max: number }): x is number => Number.isInteger(x) && (x as number) >= r.min && (x as number) <= r.max
/** The day's memo of the market, with the AI-club rule of the session (WM-114). */
export const memoOf = (session: Session): MarketDay =>
  marketDay(session.world, session.derived, session.harness?.userAi === true, managersOf(session.world, session.pack), session.exPlayers)
/** WM-310 (2): the announced asking price of each clone some club is bidding for on the day `day`, read once so a day's moves do not move it; the day reads the clubs' managers, as the card's price does. */
export function askingPricesOf(session: Session, day: MarketDay = memoOf(session)): Map<CloneId, number | null> {
  const { world, derived } = session, out = new Map<CloneId, number | null>()
  for (const n of negotiations(world)) {
    if (n.status !== 'open' || n.kind !== 'purchase' || n.stage !== 'fee' || out.has(n.cloneId)) continue
    out.set(n.cloneId, askingPrice(world, derived, world.clones[n.cloneId], day))
  }
  return out
}
/** WM-259: whether the engine answers for club `k`: every AI club, and the user's club while the autopilot runs. */
export const engineAnswers = (session: Session, memo: MarketDay, k: ClubId | null): boolean =>
  memo.isAi(k) || (session.autopilot === true && k !== null && k === session.world.userClubId)

/**
 * the Market tab's window line: the open window with its day and deadline day (WM-91), or none and the next window, the
 * winter one of this season before matchday 20 and the next season's summer one after it.
 */
export function marketWindow(world: World): { window: { window: 'summer' | 'winter'; day: number; lastDay: number; deadline: boolean } | null; next: { window: 'summer' | 'winter'; season: number } | null } {
  const p = windowPhase(world)
  if (p) return { window: { window: windowName(p), day: p.day, lastDay: lastDay(p), deadline: p.day === lastDay(p) }, next: null }
  return { window: null, next: askingWindow(world) }
}
/** WM-245: on a matchday, the window a purchase agreed now moves its clone in; null in a window and outside the season's matchdays. */
export const purchaseJoins = (world: World): PendingWindow | null => {
  const md = matchdayOf(world.phase)
  return md === null ? null : joinsWindow(world.season, md)
}
/** club `k`'s eligible squad and its open purchase and free-agent negotiations, renewals not counted (WM-41, WM-92). */
export const marketCounts = (world: World, k: ClubId): { squad: number; open: number } => ({
  squad: squadOf(world, k).length,
  open: negotiations(world).filter((n) => n.status === 'open' && n.buyerId === k && n.kind !== 'renewal').length,
})

/** The market's negotiations, ascending id: a window's, or between the windows those of the matchdays; none with no market. */
export const negotiations = (world: World): readonly Negotiation[] => world.market?.negotiations ?? []
/** WM-92: the clone is in an open negotiation; WM-245: or has a pending transfer, which keeps him out of any other talks. */
export const inTalks = (world: World, cloneId: CloneId): boolean =>
  negotiations(world).some((n) => n.status === 'open' && n.cloneId === cloneId) || pendingOf(world, cloneId) !== undefined
/** The clone's open negotiations, ascending id (up to 3 purchase bids in their fee stage, WM-92). */
export const openFor = (world: World, cloneId: CloneId): Negotiation[] => negotiations(world).filter((n) => n.status === 'open' && n.cloneId === cloneId)
/**
 * WM-93: the highest offer of the clone's other open fee-stage bids (or the fee agreed by another club in personal
 * terms) when it is above `n`'s, else null.
 */
export function rivalOf(world: World, n: Negotiation): number | null {
  let best: number | null = null
  for (const x of openFor(world, n.cloneId)) {
    if (x === n || x.kind !== 'purchase') continue
    const k = x.stage === 'fee' ? x.fee!.offerK : x.fee!.agreedK!
    if (best === null || k > best) best = k
  }
  return best !== null && best > n.fee!.offerK ? best : null
}
/** WM-93: the highest fee another club agreed for `n`'s clone while its personal terms are open (several may), else null. */
function agreedOf(world: World, n: Negotiation): number | null {
  const fees = openFor(world, n.cloneId).filter((m) => m !== n && m.kind === 'purchase' && m.stage === 'terms' && !m.waiting).map((m) => m.fee!.agreedK!)
  return fees.length ? Math.max(...fees) : null
}
/**
 * WM-93: on the deadline day a fee the engine agrees as the seller ends every other fee-stage bid for `n`'s clone
 * (the user's told on the Home); another club's personal terms stay open, and before the deadline day no bid ends (agreeFee).
 */
function outbid(st: Step, n: Negotiation): EngineEvent[] {
  return openFor(st.session.world, n.cloneId).filter((x) => x !== n && x.kind === 'purchase' && x.stage === 'fee')
    .flatMap((x) => ended(st.session, x, 'outbid', st.day))
}
/**
 * WM-93, WM-253: a purchase of the clone done or waiting for the seller's replacement ends every other open bid for it: a
 * fee-stage bid `outbid`, a personal-terms talk `chose-other` with one transfer-news item (WM-113) naming the club whose
 * talks ended, the club he chose and its agreed fee. It ends every other club's loan talk `sold`, and every open pre-contract
 * `chose-other` with one item from the pre-contract's club to the buyer at its agreed fee. A loan done or waiting for a place
 * ends every other open loan and purchase of the clone `lent`, and every open pre-contract `lent`, with no item. A pre-contract
 * done or waiting for a place ends every other pre-contract talk `chose-other`, with one item from the rival club to the club he
 * chose and no fee, wage or length, and every other club's open purchase, loan and renewal `signed-elsewhere`. WM-97: a
 * free-agent signing done or waiting for a place ends every other open free-agent talk with him `chose-other`, with one item
 * from the rival club to the club he chose and no fee, wage or length.
 */
export function closeRivals(session: Session, n: Negotiation, day: number): EngineEvent[] {
  const { world } = session, p = windowPhase(world)
  return openFor(world, n.cloneId).filter((x) => x !== n).flatMap((x) => {
    if (n.kind === 'pre-contract') {
      if (x.kind === 'renewal' || x.kind === 'purchase' || x.kind === 'loan') return ended(session, x, 'signed-elsewhere', day)
      if (x.kind !== 'pre-contract') return []
      const events = ended(session, x, 'chose-other', day)
      const item: TransferNews = { ...newsItem(world, 'chose-other', world.clones[n.cloneId], x.buyerId, n.buyerId, 0, 0), window: p ? windowName(p) : 'season', day, feeK: 0 }
      return [...publishNews(world, [item]), ...events]
    }
    if (n.kind === 'free-agent') {
      if (x.kind !== 'free-agent') return []
      const events = ended(session, x, 'chose-other', day)
      const item: TransferNews = { ...newsItem(world, 'chose-other', world.clones[n.cloneId], x.buyerId, n.buyerId, 0, 0), window: p ? windowName(p) : 'season', day, feeK: 0 }
      return [...publishNews(world, [item]), ...events]
    }
    if (n.kind === 'loan') {
      if (x.kind === 'purchase' || x.kind === 'loan' || x.kind === 'pre-contract') return ended(session, x, 'lent', day)
      return []
    }
    if (n.kind !== 'purchase') return []
    if (x.kind === 'pre-contract') {
      const events = ended(session, x, 'chose-other', day)
      const item: TransferNews = { ...newsItem(world, 'chose-other', world.clones[n.cloneId], x.buyerId, n.buyerId, 0, 0), window: p ? windowName(p) : 'season', day, feeK: n.fee!.agreedK! }
      return [...publishNews(world, [item]), ...events]
    }
    if (x.kind !== 'purchase' && x.kind !== 'loan') return []
    if (x.kind === 'loan') return ended(session, x, 'sold', day)
    if (x.stage !== 'terms') return ended(session, x, 'outbid', day)
    const events = ended(session, x, 'chose-other', day)
    const item: TransferNews = { ...newsItem(world, 'chose-other', world.clones[n.cloneId], x.buyerId, n.buyerId, 0, 0), window: p ? windowName(p) : 'season', day, feeK: n.fee!.agreedK! }
    return [...publishNews(world, [item]), ...events]
  })
}
/**
 * WM-98, WM-253: a closed renewal or pre-contract `n` bars its club from opening another with its clone now: outside a window
 * it bars until the next matchday's talks drop it; in a window it bars for WM98.retryDays days after the day it ended, and a
 * save's closed talk with no `endedDay` for the whole window.
 */
function retryBlocked(world: World, n: Negotiation): boolean {
  const p = windowPhase(world)
  if (!p) return true
  return n.endedDay === undefined || p.day < n.endedDay + WM98.retryDays
}
/** WM-98: a closed renewal `n` bars its club from opening another with its clone now. */
export function renewalBlocked(world: World, n: Negotiation): boolean {
  return n.kind === 'renewal' && n.status === 'closed' && retryBlocked(world, n)
}
/** WM-98: club `buyerId`'s highest-id closed renewal with `cloneId` that bars another now, else null. */
export function renewalEnding(world: World, buyerId: ClubId, cloneId: CloneId): Negotiation | null {
  let found: Negotiation | null = null
  for (const n of negotiations(world)) {
    if (n.kind === 'renewal' && n.status === 'closed' && n.buyerId === buyerId && n.cloneId === cloneId && renewalBlocked(world, n)
      && (found === null || n.id > found.id)) found = n
  }
  return found
}
/** WM-98: club `buyerId`'s renewal with `cloneId` ended without agreement and bars another now. */
export const renewalEnded = (world: World, buyerId: ClubId, cloneId: CloneId): boolean =>
  renewalEnding(world, buyerId, cloneId) !== null
/** WM-253, WM-98: club `buyerId`'s highest-id closed pre-contract with `cloneId` that bars another now, else null. */
export function preContractEnding(world: World, buyerId: ClubId, cloneId: CloneId): Negotiation | null {
  let found: Negotiation | null = null
  for (const n of negotiations(world)) {
    if (n.kind === 'pre-contract' && n.status === 'closed' && n.buyerId === buyerId && n.cloneId === cloneId && retryBlocked(world, n)
      && (found === null || n.id > found.id)) found = n
  }
  return found
}
/** WM-253, WM-98: club `buyerId`'s pre-contract with `cloneId` ended without agreement and bars another now. */
export const preContractEnded = (world: World, buyerId: ClubId, cloneId: CloneId): boolean =>
  preContractEnding(world, buyerId, cloneId) !== null
/**
 * WM-253: whether another club may open a pre-contract with clone `c` now, in the period: at a club, of eligible age, in
 * the last season of a professional contract (no youth agreement, no renewal agreed), with no pending transfer and in no open
 * talks but his own club's renewal and other clubs' pre-contract, purchase and loan talks, none waiting for a place (`open`, his open
 * negotiations). WM-92, WM-270: a clone on loan is at a club and may sign a pre-contract with any club but his owner. WM-92:
 * the club's own open pre-contract and the AI clubs' cap are `talksAllow`'s.
 */
export const preContractable = (world: World, c: Clone, open: readonly Negotiation[] = openFor(world, c.id)): boolean =>
  c.clubId !== null && c.contract !== null && !c.contract.academy && c.contract.untilSeason === world.season && ageOf(c, world.season) >= WM39.eligibleAge
  && pendingOf(world, c.id) === undefined && open.every((n) => n.kind === 'renewal' || ((n.kind === 'pre-contract' || n.kind === 'purchase' || n.kind === 'loan') && !n.waiting))
/**
 * WM-98: the clones of club `k` whose renewal talks may open now, in a window or on a matchday: in the last season of a
 * contract (no youth agreement, no renewal agreed), in no open negotiation and with no renewal ended in this period; by role,
 * then id. The user's club, which alone reads it (renewalPrompts), may open one in any season of a contract or youth
 * agreement whose last season a renewal of 5 seasons extends; or reaches, so a clone with five seasons to run renews for 5.
 */
export function renewable(world: World, k: ClubId): Clone[] {
  if (!talksPeriod(world)) return []
  // WM-98, WM-253: another club's pre-contract talks leave his renewal open, none waiting for a place
  const taken = new Set(negotiations(world)
    .filter((n) => (n.kind === 'renewal' && n.buyerId === k && n.status === 'closed' && renewalBlocked(world, n)) || (n.status === 'open' && (n.kind !== 'pre-contract' || n.waiting))).map((n) => n.cloneId))
  for (const p of pendingTransfers(world)) taken.add(p.cloneId)   // a clone pending out renews no more
  return Object.values(world.clones)
    .filter((c) => ownerOf(c) === k && c.contract && renewableContract(world, c.contract) && !taken.has(c.id))
    .sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.id - b.id)
}
/** WM-98: a contract or youth agreement the user's club may renew: no renewal agreed, and a last season 5 seasons reach. */
const renewableContract = (world: World, x: Contract): boolean =>
  x.renewalWageK === undefined && x.untilSeason <= world.season + WM99.years.max
/**
 * WM-98, WM-99: a renewal of `years` seasons runs to the current season plus `years`, which must be the contract's
 * last season or a later one (a later one only); one that keeps the last season changes the wage alone.
 */
export const reachesContractEnd = (world: World, x: Contract, years: number): boolean => world.season + years >= x.untilSeason

/**
 * WM-92, GQ-9: one negotiation-reply decision for each negotiation waiting for the club, as buyer or as seller, oldest first;
 * on the deadline day none for a negotiation where the club has no answer left (WM-91), which closes as the day ends.
 */
export function negotiationReplies(world: World, clubId: ClubId): Decision[] {
  const p = windowPhase(world), deadline = p !== null && p.day === lastDay(p)
  // a clone keeps the place of his first negotiation with the club, ended ones included, so all his replies wait in a row
  const place = new Map<CloneId, number>()
  negotiations(world).forEach((n, i) => { if ((n.buyerId === clubId || n.sellerId === clubId) && !place.has(n.cloneId)) place.set(n.cloneId, i) })
  return negotiations(world).filter((n) => n.status === 'open' && waitsFor(n, clubId) && n.waiting?.money === undefined && !(deadline && answersLeft(n, clubId) === 0))
    .sort((a, b) => place.get(a.cloneId)! - place.get(b.cloneId)!)
    .map((n) => ({ kind: 'negotiation-reply', negotiationId: n.id }))
}
/** WM-311: the user's open purchases waiting for the money, oldest first. */
export const askGroup = (world: World, user: ClubId): Negotiation[] =>
  negotiations(world).filter((n) => n.status === 'open' && n.kind === 'purchase' && n.buyerId === user && n.waiting?.money === 'ask')
/** WM-311: the decisions of the user's purchases waiting for money and of AI buyers asking him to wait. */
export function purchaseWaitDecisions(world: World, clubId: ClubId): Decision[] {
  const out: Decision[] = []
  const group = askGroup(world, clubId)
  if (group.length) out.push({ kind: 'purchases-over-budget', negotiationIds: group.map((n) => n.id) })
  for (const n of negotiations(world)) {
    if (n.status === 'open' && n.kind === 'purchase' && n.sellerId === clubId && n.waiting?.money === 'ask') out.push({ kind: 'wait-request', negotiationId: n.id })
  }
  return out
}
export const waitsFor = (n: Negotiation, k: ClubId) => (n.turn === 'buyer' && n.buyerId === k) || (n.turn === 'seller' && n.sellerId === k)
/** WM-91: club `k`'s answers left in negotiation `n` on the deadline day: the buyer's side, or the selling side's. */
export const answersLeft = (n: Negotiation, k: ClubId): number =>
  Math.max(0, WM91.deadlineAnswers - (n.deadlineAnswers?.[n.buyerId === k ? 'buyer' : 'other'] ?? 0))
/**
 * WM-91: on the deadline day each side answers a negotiation at most 3 times, the buyer's side and the other (the selling
 * club, then the clone once personal terms open); counts `side`'s answer and says whether it may give it. Any other day: yes.
 */
function answers(st: Step, n: Negotiation, side: 'buyer' | 'other'): boolean {
  if (!st.deadline) return true
  const a = (n.deadlineAnswers ??= { buyer: 0, other: 0 })
  if (a[side] >= WM91.deadlineAnswers) return false
  a[side]++
  return true
}
/** WM-92: a negotiation for another club's clone is a purchase, one for a free agent a signing, one for the club's own clone a renewal. WM-270: a clone on loan is renewed by his owner alone, and bought from his owner by any club. */
export const kindOf = (buyerId: ClubId, c: Clone): NegotiationKind =>
  (c.clubId === null ? 'free-agent' : ownerOf(c) === buyerId ? 'renewal' : 'purchase')

/**
 * WM-94, WM-97: the draws of a negotiation, R's normal, then the uniform of rw, then the normal of the clone's taste for these
 * talks, from stream(seed, 'negotiation', season, period, buyer, clone), the period a window's name or a matchday's `m<n>`: no
 * other negotiation shifts them, and a negotiation opened again in the period draws them again.
 */
export function negotiationDraws(world: World, buyerId: ClubId, cloneId: CloneId): { n: number; u: number; t: number } {
  const rng = stream(world.seed, 'negotiation', world.season, talksPeriod(world)!.key, buyerId, cloneId)
  const n = rng.normal(), u = rng.next()
  return { n, u, t: rng.normal() }
}
/** WM-97: the clone's taste for a move this season, a standard normal from stream(seed, 'taste', season, clone), the same for every club. */
export const seasonTaste = (world: World, cloneId: CloneId): number => stream(world.seed, 'taste', world.season, cloneId).normal()
/**
 * WM-93: the uniform draw of the seller's answer to the buyer's offer of round `fee.round`, from stream(seed, 'fee-answer',
 * season, period, buyer, clone, round): each answer draws its own, and a negotiation opened again in the period draws them again.
 */
export const answerDraw = (world: World, n: Negotiation): number =>
  stream(world.seed, 'fee-answer', world.season, talksPeriod(world)!.key, n.buyerId, n.cloneId, n.fee!.round).next()
/**
 * WM-272: the uniform draw of the owner's answer to the borrower's loan offer of round `loan.round`, from stream(seed,
 * 'loan-answer', season, period, borrower, clone, round): the only draw a loan adds, so no career without one moves.
 */
export const loanAnswerDraw = (world: World, n: Negotiation): number =>
  stream(world.seed, 'loan-answer', world.season, talksPeriod(world)!.key, n.buyerId, n.cloneId, n.loan!.round).next()
/**
 * WM-110: the AI buyer's own view of a clone's value, exp(`view` × N(0,1)) from stream(seed, 'value-view', season, period,
 * buyer, clone): one draw a window (or matchday), buyer and clone.
 */
export { valueView }

/**
 * WM-310 (5): the first-bid factor for a clone with an asking price, 1 / (1 + exp(−(ln 9 − 0.3 × t + 0.5 × N))), with `t`
 * his unsold windows and N from stream(seed, 'asking-bid', season, period, buyer, clone): always below 1, lower the longer the
 * clone has been listed.
 */
export function askingBidFactor(world: World, buyerId: ClubId, cloneId: CloneId, t: number): number {
  const N = stream(world.seed, 'asking-bid', world.season, talksPeriod(world)!.key, buyerId, cloneId).normal()
  return 1 / (1 + exp(-(ln(WM310.bidMid) - WM310.bidPerWindow * t + WM310.bidNoise * N)))
}

/**
 * WM-310 (6): the day's bargains, empty outside a summer or winter window: every club clone with an asking price whose draw
 * of stream(seed, 'bargain', season, window, day, clone) is below bargainChance of his price ratio and unsold windows, ascending
 * price ratio, ties to the lower id.
 */
export function dayBargains(world: World, d: Derived, day: MarketDay = marketDay(world, d), at = windowDayOf(world)): CloneId[] {
  const p = windowPhase(world)
  if (!p) return []
  const out: { id: CloneId; x: number }[] = []
  for (const c of day.clubClones()) {
    const x = bargainRatio(world, d, c, day)
    if (x === null) continue
    if (stream(world.seed, 'bargain', world.season, windowName(p), at, c.id).next() < bargainChance(x, c.listedWindows ?? 0)) out.push({ id: c.id, x })
  }
  return out.sort((a, b) => a.x - b.x || a.id - b.id).map((o) => o.id)
}

/**
 * WM-113: the Home page that reports what the market does now, as a tag of the phase: `summer-<day>`, `winter-<day>`,
 * `m<next>` (a matchday about to be played), `end`, `draft`.
 */
export const answerPage = (p: Phase): string => {
  const md = matchdayOf(p)
  return p.kind === 'summer-window' ? `summer-${p.day}` : p.kind === 'winter-window' ? `winter-${p.day}` : md !== null ? `m${md}` : p.kind === 'season-end' ? 'end' : 'draft'
}
/**
 * while an advance that leaves the phase runs (windowDay leaving the deadline day, matchdayTalks as a matchday is played), the
 * page of the phase after it, which reports its answers; kept on the session for the call alone, never in the world.
 */
const reportedOn = new WeakMap<Session, string>()
/** the page an answer given now on window day (or matchday) `day` is told on: a window step's day, else the phase's own. */
function pageNow(session: Session, day: number): string {
  const after = reportedOn.get(session)
  if (after !== undefined) return after
  const p = windowPhase(session.world)
  return p ? `${windowName(p)}-${day}` : answerPage(session.world.phase)
}
/** `run` with the answers it gives told on page `page`. */
function reporting<T>(session: Session, page: string, run: () => T): T {
  reportedOn.set(session, page)
  try { return run() } finally { reportedOn.delete(session) }
}
/**
 * WM-113: an answer of the other side, or
 * of the engine, that moved or ended a purchase or a free-agent signing the user's club opened as the buyer joins `world.answers`
 * (the season's; an earlier season's are dropped), which the Home's newspaper reads on its page. None when the harness plays the
 * user's club (WM-114). It sends no event and reads no draw, so no result, deal or hash of a career without one moves.
 */
export function answered(session: Session, n: Negotiation, answer: AnswerNews['answer'], day: number, joins?: PendingWindow | PendingTransfer, share?: LoanShare): void {
  const { world } = session
  if (n.buyerId !== world.userClubId || n.kind === 'renewal' || session.harness?.userAi) return
  // WM-113: a pre-contract's answer names the clone's owner, which is no party to the talks
  const sellerId = n.kind === 'pre-contract' ? ownerOf(world.clones[n.cloneId]) : n.sellerId
  const item: AnswerNews = {
    season: world.season, page: pageNow(session, day), negotiationId: n.id, kind: n.kind, cloneId: n.cloneId, sellerId,
    answer, end: answer === 'ended' ? n.end : null, feeK: n.fee?.agreedK ?? n.fee?.offerK ?? 0,
  }
  if (n.kind === 'loan') {   // WM-276: a loan's answer carries the share agreed, else the last offered, and no fee
    item.feeK = 0
    item.share = share ?? n.loan!.offer
  }
  if (answer === 'ended' && n.end === 'refused' && n.refusal) item.refusal = n.refusal
  if (answer === 'waiting' && n.waiting?.place !== undefined) item.place = true
  if (answer === 'waiting' && n.waiting?.money !== undefined) item.money = n.waiting.money
  if (joins) {
    item.joins = { window: joins.window, season: joins.season }
    if ((joins as PendingTransfer).nextSeason === true) item.nextSeason = true
  }
  // VIS-036: a wait that ends in the same advance (a replacement signed on the deadline day) is told once, by its end
  const over = (a: AnswerNews): boolean => (answer === 'completed' || answer === 'ended') && a.answer === 'waiting' && a.negotiationId === n.id && a.page === item.page
  world.answers = [...(world.answers ?? []).filter((a) => a.season === world.season && !over(a)), item]
}

/**
 * the talks a `closed` update ended, by the event itself: a window's or the season's end deletes the market in the same step,
 * and a renewal ended on a matchday leaves it at the next, so the event's view reads them here. Never in the world nor in the event.
 */
const closedTalks = new WeakMap<EngineEvent, Negotiation>()
/** the talks ended by `e`, undefined on any other event. */
export const closedTalk = (e: EngineEvent): Negotiation | undefined => closedTalks.get(e)

export function close(n: Negotiation, end: NegotiationEnd, endedDay?: number): EngineEvent[] {
  n.status = 'closed'
  n.end = end
  if ((n.kind === 'renewal' || n.kind === 'pre-contract') && endedDay !== undefined) n.endedDay = endedDay
  if (n.kind === 'loan') delete n.loan?.agreed   // WM-271: the agreed share is kept only while the loan is open
  const event = updated(n, 'closed')
  closedTalks.set(event, n)
  return [event]
}
/**
 * WM-113: `n` ends
 * `end` on day `day` of the talks. A sale of a clone of the user's club whose fee was agreed and that ends without the move (the
 * clone refuses the buyer, the terms fail, a check fails, the window or the season's matchdays end) publishes one fell-through
 * item, so the user reads that the sale he accepted did not happen and that the clone is free for other bids; none when the
 * harness plays the user's club (WM-114), nor when the talks end `taken-over` or `chose-other`, which their own
 * items tell, or `lent`, which the loan's item tells, or `signed-elsewhere`, which the pre-contract's item tells.
 */
export function ended(session: Session, n: Negotiation, end: NegotiationEnd, day: number, share?: LoanShare): EngineEvent[] {
  const { world } = session
  if (end === 'refused' && n.kind === 'pre-contract') n.refusal ??= 'place'   // WM-253: the club's signed pre-contracts left him no room
  if (end === 'refused' && n.kind === 'renewal') n.refusal ??= 'place'   // WM-97: an unsettled clone refuses to renew for his place
  const events = close(n, end, windowPhase(world) !== null ? day : undefined)
  reportTalks(session, n, undefined, share)   // WM-259, WM-259, WM-276: the user's own talks, listed when they end
  answered(session, n, 'ended', day, undefined, share)   // an end of the user's purchase or signing talks
  const user = world.userClubId
  // WM-276: a loan of the user's clone that his club agreed (the clone refused or a completion check failed) fell through
  if (n.kind === 'loan') {
    const c = world.clones[n.cloneId], p = windowPhase(world)
    if (share === undefined || user === null || n.sellerId !== user || session.harness?.userAi || !c) return events
    const item: TransferNews = { ...newsItem(world, 'fell-through', c, user, n.buyerId, 0, 0), window: p ? windowName(p) : 'season', day, feeK: 0, end, share }
    if (end === 'refused' && n.refusal) item.refusal = n.refusal
    return [...publishNews(world, [item]), ...events]
  }
  const feeK = n.fee?.agreedK ?? null
  // talks taken over by another club's agreed fee are told by the taken-over item; talks the clone's choice ended
  // chose-other are told by their own item
  if (n.kind !== 'purchase' || end === 'taken-over' || end === 'chose-other' || end === 'lent' || end === 'signed-elsewhere' || user === null || n.sellerId !== user || feeK === null || session.harness?.userAi || !world.clones[n.cloneId]) return events
  const p = windowPhase(world)
  const item: TransferNews = { ...newsItem(world, 'fell-through', world.clones[n.cloneId], user, n.buyerId, 0, 0), window: p ? windowName(p) : 'season', day, feeK, end }
  if (end === 'refused' && n.refusal) item.refusal = n.refusal   // the clone's main reason
  return [...publishNews(world, [item]), ...events]
}

const squadOf = (world: World, k: ClubId) => clonesOfClub(world, k).filter((c) => ageOf(c, world.season) >= WM39.eligibleAge)

/** WM-90: a club below 0 may not buy, sign a free agent unless it restores a WM-41 minimum at no more than its demand, or renew above the current wage. */
function belowZeroBlocks(world: World, d: Derived, n: Deal, wageK: number | null): boolean {
  if (world.clubs[n.buyerId].finance.budgetK >= 0) return false
  const c = world.clones[n.cloneId]
  if (n.kind === 'purchase' || n.kind === 'pre-contract') return true   // WM-253: no pre-contract below 0
  if (n.kind === 'renewal') return wageK !== null && wageK > c.contract!.wageK
  const squad = squadOf(world, n.buyerId)
  const restores = squad.length < WM41.min || squad.filter((x) => x.role === c.role).length < WM41.roleMin[c.role]
  return !restores || (wageK !== null && wageK > demand(world, d, c.id).wageK)
}

/** WM-90 sell-and-replace: the free agent of `role` in no open negotiation whom seller `k` signs as its sale completes (ai/market.ts). */
export function replacementFor(world: World, d: Derived, k: ClubId, role: Role): Clone | null {
  const talks = new Set(negotiations(world).filter((n) => n.status === 'open').map((n) => n.cloneId))
  // WM-90, WM-245: a free agent with a pending signing is committed to his buyer
  return replacement(world, marketDay(world, d), k, role, (id) => talks.has(id) || pendingOf(world, id) !== undefined)
}

/**
 * WM-99's last two reasons, in order: below 0 (WM-90), a fee above the buyer's budget. The buyer's 32 and, the
 * seller's minimum refuse no command: a deal agreed at them waits (placeFree, mustWait).
 */
export function dealCheck(world: World, d: Derived, n: Deal, wageK: number | null, feeK: number): DealFail | null {
  if (belowZeroBlocks(world, d, n, wageK)) return 'budget-negative'
  return completionCheck(world, n, feeK)
}
/**
 * WM-99: what completion checks again; a failure moves nothing. WM-245: the fee against the budget less the fees committed
 * to the buyer's pending arrivals, which count in its squad. WM-311: available is the budget less committedK except `n`'s own fee.
 */
export function completionCheck(world: World, n: Deal, feeK: number): DealFail | null {
  if (n.kind === 'purchase' && feeK > world.clubs[n.buyerId].finance.budgetK - committedK(world, n.buyerId, n.id)) return 'insufficient-budget'
  return null
}
/** WM-311: the budget of `n`'s buyer less the fees committed to it except `n`'s own. */
export const availableK = (world: World, n: Pick<Negotiation, 'buyerId' | 'id'>): number =>
  world.clubs[n.buyerId].finance.budgetK - committedK(world, n.buyerId, n.id)
/** WM-311: the seller's chance of waiting for the money of `n` on `day`. */
export function purchaseWaitChance(session: Session, n: Negotiation, day: number, memo: MarketDay = memoOf(session)): number {
  const { world } = session, c = world.clones[n.cloneId]
  const p = windowPhase(world)
  const daysLeft = Math.max(0, p ? lastDay(p) - day : WM34.matchdays - day)
  const listed = memo.listed(c) ? WM311.listed : 0
  const rival = negotiations(world).some((x) => x.id !== n.id && x.status === 'open' && x.kind === 'purchase' && x.cloneId === n.cloneId && x.buyerId !== n.buyerId) ? WM311.rival : 0
  const chance = WM311.base + listed - rival - WM311.perDay * daysLeft
  return Math.min(WM311.max, Math.max(WM311.min, chance))
}
/**
 * WM-311: the seller is asked to wait for the money of `n` on `day`: yes sets `held`, moving a money `ask` wait to `held`
 * and closing the rivals; no ends the talks `insufficient-budget`.
 */
export function askSeller(session: Session, n: Negotiation, day: number, memo: MarketDay = memoOf(session)): { yes: boolean; events: EngineEvent[] } {
  const { world } = session
  const yes = stream(world.seed, 'purchase-wait', world.season, n.id).next() < purchaseWaitChance(session, n, day, memo)
  if (!yes) return { yes, events: ended(session, n, 'insufficient-budget', day) }
  n.held = true
  if (n.waiting?.money !== 'ask') return { yes, events: [] }
  n.waiting = { ...n.waiting, money: 'held' }
  n.turn = 'clone'
  return { yes, events: [updated(n, 'waiting'), ...closeRivals(session, n, day)] }
}
/** WM-311: the user as seller answers an AI buyer's wait request: yes holds the deal and closes the rivals, no ends it rejected. */
export function answerWait(session: Session, n: Negotiation, yes: boolean, day: number): EngineEvent[] {
  if (!yes) return ended(session, n, 'rejected', day)
  n.held = true
  n.waiting = { ...n.waiting!, money: 'held' }
  n.turn = 'clone'
  return [updated(n, 'waiting'), ...closeRivals(session, n, day)]
}
/**
 * WM-41: whether `n` joins next season's summer and so needs no free place today: a pre-contract; a purchase of a clone who
 * joined his club this season; a purchase or a free-agent signing agreed outside a window on a day whose joinsWindow is a later
 * season. Never a loan.
 */
function joinsNextSeason(world: World, n: Negotiation, day?: number): boolean {
  if (n.kind === 'pre-contract') return true
  if (n.kind === 'purchase' && world.clones[n.cloneId]?.joinedSeason === world.season) return true
  if (n.kind === 'purchase' || n.kind === 'free-agent') {
    if (windowPhase(world) !== null) return false
    const d = day ?? talksPeriod(world)?.day
    return d !== undefined && joinsWindow(world.season, d).season > world.season
  }
  return false
}
/**
 * WM-41: whether buyer `n.buyerId` has a free place for `n` now: its eligible clones, this season's pending arrivals and loans
 * out, plus the deals of its own queue ahead of `n` (all of them when `n` is not waiting with a place), below WM-41's maximum.
 * `day` is the day the deal is agreed, read from the world when not given; a deal joining next season needs no place today.
 */
export function placeFree(world: World, n: Negotiation, day?: number): boolean {
  if (world.clones[n.cloneId]?.clubId === n.buyerId) return true   // WM-41, WM-270: the borrower already holds the clone it buys, so he takes no new place
  if (joinsNextSeason(world, n, day)) return true
  const held = placesTakenThisSeason(world, n.buyerId, squadOf(world, n.buyerId).length)
  const ahead = negotiations(world).filter((x) => x.id !== n.id && x.status === 'open' && x.buyerId === n.buyerId && x.kind !== 'renewal' && x.waiting?.place !== undefined
    && (n.waiting?.place === undefined || x.waiting.place < n.waiting.place)).length
  return held + ahead < WM41.max
}
/** WM-41: the next place in buyer `buyer`'s queue of deals waiting for a free place. */
export function nextPlace(world: World, buyer: ClubId): number {
  return negotiations(world).reduce((m, x) => x.status === 'open' && x.buyerId === buyer && x.waiting?.place !== undefined ? Math.max(m, x.waiting.place) : m, 0) + 1
}
/**
 * WM-41, WM-99: a purchase
 * whose sale would leave the seller, its pending arrivals counted, under a WM-41 minimum, with no WM-90 sell-and-replace, waits
 * for the seller's replacement.
 */
export function mustWait(world: World, d: Derived, n: Deal): boolean {
  if (n.kind !== 'purchase') return false
  const c = world.clones[n.cloneId]
  return !saleKeepsSquad(world, c) && !replacementFor(world, d, n.sellerId!, c.role)
}

/**
 * WM-96, WM-97: personal terms open: the clone asks its demand for its preferred length (its whole floor on the deadline day).
 * His reservation wage is drawn and moves × floorFactor(age, z(ambition), place), `place` a renewal's starter or reserve at his
 * club and null otherwise; a renewal asking more than the present wage `W` brings it down toward `W` by `share` × (rw − W), and
 * its floor's limit becomes `walkPct`% (`hidden.leastPct`) in place of `leastPct`%; except for a renewal, the clone scores the
 * move (cloneScore, set in `hidden.score`, his main reason in `refusal` when he refuses), and his reservation wage moves ×
 * clamp(1 − 0.1 × score, 0.85, 1.2); `talks`, for tests, his taste draw of these talks in place of the seeded one.
 */
function openTerms(world: World, d: Derived, n: Negotiation, deadline: boolean, memo: MarketDay, talks?: number): void {
  const c = world.clones[n.cloneId]
  const dem = demand(world, d, n.cloneId), draws = negotiationDraws(world, n.buyerId, n.cloneId), z = ambitionZ(c)
  const place = n.kind === 'renewal' ? (placeAt(d, memo, ownerOf(c)!, c) === 2 ? 'starter' : 'reserve') : null
  let rw = reservationWage(dem.wageK, draws.u) * floorFactor(ageOf(c, world.season), z, place), leastPct: number = WM97.leastPct
  if (n.kind === 'renewal' && c.contract) {
    if (c.contract.academy) rw *= WM97.firstContract   // WM-97: a youth agreement's first contract
    else {
      const W = c.contract.wageK
      if (dem.wageK > W && rw > W) {
        let share = c.contract.untilSeason === world.season ? WM97.raise.lastSeason : WM97.raise.later
        if (z > WM97.ambZ) share *= 0.5
        rw -= share * (rw - W)
        leastPct = WM97.walkPct
        n.hidden.leastPct = leastPct
      }
    }
  }
  if (n.kind !== 'renewal') {
    const scored = cloneScore(world, d, memo, n.buyerId, c, seasonTaste(world, n.cloneId), talks ?? draws.t)
    const score = scored.score + (n.kind === 'pre-contract' ? preContractTime(world) : 0), reason = scored.reason   // WM-253
    n.hidden.score = score
    if (score < WM97.refuseBelow) n.refusal = reason
    rw *= Math.min(WM97.rwMax, Math.max(WM97.rwMin, 1 - WM97.rwPer * score))
  }
  n.stage = 'terms'
  n.hidden.reservationWageK = rw
  n.terms = { round: 0, demandWageK: dem.wageK, demandYears: dem.years, offerWageK: null, offerYears: null, askWageK: deadline ? termsFloor(rw, dem.years, dem.years, dem.wageK, leastPct) : dem.wageK }
}

/**
 * WM-93: the fee agreed; personal terms open, unless the clone refuses the buyer (WM-97). The clone's other bids and
 * personal terms go on beside them, whoever sells; on the deadline day, when the clone answers at once, a fee the engine agrees as
 * the seller (an AI seller, or the user's club under the autopilot or the harness) ends the other fee-stage bids outbid. An AI buyer makes its
 * first wage offer at once (WM-110); on the deadline day the clone answers it in the same move, and the buyer the clone
 * (WM-91).
 */
export function agreeFee(st: Step, n: Negotiation, feeK: number, byUser = false): EngineEvent[] {
  const { world, derived } = st.session
  n.fee!.agreedK = feeK
  openTerms(world, derived, n, st.deadline, st.memo, st.session.harness?.taste?.(n))
  if (n.deadlineAnswers) n.deadlineAnswers.other = 0   // the clone is a new party to the talks
  if (refuses(world, n)) return ended(st.session, n, 'refused', st.day)
  n.turn = 'buyer'
  if (!byUser) answered(st.session, n, 'fee-agreed', st.day)   // the seller's yes to the user's bid; his own accept is none
  const closes = st.deadline && n.sellerId !== null && engineAnswers(st.session, st.memo, n.sellerId)
  const events = [updated(n, 'agreed-fee'), ...(closes ? outbid(st, n) : [])]
  if (!engineAnswers(st.session, st.memo, n.buyerId)) return events
  Object.assign(n.terms!, { round: 1, offerWageK: firstWageOffer(world, n), offerYears: n.terms!.demandYears })
  n.turn = 'clone'
  return st.deadline ? [...events, ...cloneAnswers(st, n)] : events
}

/**
 * Opens a negotiation of `buyerId` for `cloneId` with the buyer's first offer: a fee for a purchase, which waits for the
 * seller, with the reservation price set when the seller is an AI club (WM-94); or a wage and a length for a signing or a
 * renewal, which waits for the clone; `null` is an AI buyer's first wage offer (WM-110). `ai` is an AI buyer's bid limit and need;
 * `openedDay` the day it opens, the deadline day for the openings of the advance into it; a purchase opened on a
 * matchday is marked so. WM-253: `preContract` opens a pre-contract, personal terms with another club's clone, no seller.
 */
export function openNegotiation(
  session: Session, buyerId: ClubId, cloneId: CloneId, offer: { feeK: number } | { wageK: number; years: number } | null,
  ai: { limitK: number | null; need: MarketNeed } | null = null, memo: MarketDay = memoOf(session), openedDay = talksPeriod(session.world)!.day,
  preContract = false,
): EngineEvent[] {
  const { world, derived } = session
  const c = world.clones[cloneId], kind: NegotiationKind = preContract ? 'pre-contract' : kindOf(buyerId, c)
  const market = (world.market ??= { negotiations: [], nextNegotiationId: 1 })
  const n: Negotiation = {
    id: market.nextNegotiationId++, kind, buyerId, sellerId: kind === 'purchase' ? ownerOf(c) : null, cloneId, openedDay,
    status: 'open', end: null, stage: 'fee', turn: 'seller', fee: null, terms: null,
    hidden: { reservationK: null, reservationWageK: null, limitK: ai?.limitK ?? null, need: ai?.need ?? null },
  }
  // WM-99: on a matchday a free-agent signing is marked as opened there too
  if ((kind === 'purchase' || kind === 'free-agent') && !windowPhase(world)) n.openedOnMatchday = true
  if (offer && 'feeK' in offer) {
    n.fee = { round: 1, offerK: offer.feeK, counterK: null, agreedK: null, rivalK: null }
    if (engineAnswers(session, memo, ownerOf(c))) n.hidden.reservationK = reservationPrice(world, c, memo, negotiationDraws(world, buyerId, cloneId).n, buyerId)
  } else {
    openTerms(world, derived, n, false, memo, session.harness?.taste?.(n))
    Object.assign(n.terms!, { round: 1, offerWageK: offer ? offer.wageK : firstWageOffer(world, n), offerYears: offer ? offer.years : n.terms!.demandYears })
    n.turn = 'clone'
  }
  if (kind === 'purchase' && memo.marked(c)) Object.assign(n.hidden, { notForSale: true, floorK: notForSaleFloorK(c.marketValueK) })   // WM-95
  market.negotiations.push(n)
  return [updated(n, 'opened')]
}

/**
 * WM-271: opens a loan negotiation of `borrowerId` (its buyer) for `cloneId` at `c.clubId` (its seller, the owner) with the
 * borrower's first offer of `share`; the owner answers on the next window day (or at once on the deadline day). `need` is an AI
 * borrower's loan need (WM-275).
 */
export function openLoan(
  session: Session, borrowerId: ClubId, cloneId: CloneId, share: LoanShare, need: MarketNeed | null,
  day = talksPeriod(session.world)!.day,
): EngineEvent[] {
  const { world } = session
  const c = world.clones[cloneId]
  const market = (world.market ??= { negotiations: [], nextNegotiationId: 1 })
  const n: Negotiation = {
    id: market.nextNegotiationId++, kind: 'loan', buyerId: borrowerId, sellerId: c.clubId, cloneId, openedDay: day,
    status: 'open', end: null, stage: 'fee', turn: 'seller', fee: null, terms: null,
    loan: { round: 1, offer: share, counter: null },
    hidden: { reservationK: null, reservationWageK: null, limitK: null, need },
  }
  market.negotiations.push(n)
  return [updated(n, 'opened')]
}

/**
 * WM-110: an AI buyer answers the seller's fee counter. WM-95: in talks opened on a clone marked Not for sale, while he is
 * marked, a raise is at least the day's floor, and a club whose limit is under it walks away.
 */
function buyerBids(st: Step, n: Negotiation): EngineEvent[] {
  const a = aiBid(n, st.deadline)
  if ('close' in a) return ended(st.session, n, a.close, st.day)
  if ('agree' in a) return agreeFee(st, n, a.agree)
  const c = st.session.world.clones[n.cloneId]
  const floorK = st.memo.marked(c) && n.hidden.notForSale === true ? notForSaleFloorK(c.marketValueK) : 0
  if (n.hidden.limitK! < floorK) return ended(st.session, n, 'walked-away', st.day)
  Object.assign(n.fee!, { round: n.fee!.round + 1, offerK: Math.max(a.counter, floorK) })
  n.turn = 'seller'
  return [updated(n, 'countered')]
}

/**
 * WM-253, WM-97: whether the clone answers his open `kind` talks now: no sooner than `hearsDays` days after the first
 * still-open one with him opened, one matchday later outside the windows, and at once on the window's deadline day or the
 * season's last matchday; a talk opened on a matchday and still open when a window begins is already heard.
 */
function hearsReady(world: World, cloneId: CloneId, kind: 'pre-contract' | 'free-agent', st: Step): boolean {
  const inWindow = windowPhase(world) !== null
  const talks = openFor(world, cloneId).filter((n) => n.kind === kind), days = talks.map((n) => n.openedDay)
  if (days.length === 0 || (inWindow && talks.some((n) => n.openedOnMatchday === true))) return true
  if (st.deadline || st.day >= WM34.matchdays) return true
  return st.day >= Math.min(...days) + (inWindow ? (kind === 'free-agent' ? WM97.hearsDays : WM253.hearsDays) : 1)
}

/**
 * WM-97, WM-253: the clone answers the buyer's wage offer; an AI buyer answers its counter in the same move (WM-110). On the
 * deadline day each answer counts, and a side with none left gives none. When several clubs hold personal terms with the
 * clone for a purchase, a pre-contract or a free-agent signing, he answers all of them together on his turn, takes the move
 * he scores highest with the wage agreed (`agreedScore`), and the deal done or waiting closes the others `chose-other`
 * through closeRivals. A pre-contract or a free-agent signing waits for `hearsReady`; a refusal may still end it at once.
 */
function cloneAnswers(st: Step, n: Negotiation): EngineEvent[] {
  const { world } = st.session
  if (n.kind === 'purchase' || n.kind === 'pre-contract' || n.kind === 'free-agent') {
    const group = openFor(world, n.cloneId)
      .filter((x) => x.kind === n.kind && x.stage === 'terms' && x.turn === 'clone' && !x.waiting && (x === n || !st.done.has(x.id)))
      .sort((a, b) => a.id - b.id)
    if ((n.kind === 'pre-contract' || n.kind === 'free-agent') && !hearsReady(world, n.cloneId, n.kind, st)) {
      const events: EngineEvent[] = []
      for (const x of group) {
        st.done.add(x.id)
        if (refuses(world, x)) events.push(...ended(st.session, x, 'refused', st.day))
      }
      return events
    }
    if (group.length >= 2) return cloneAnswersTogether(st, group)
  }
  if (!answers(st, n, 'other')) return []
  if (refuses(world, n)) return ended(st.session, n, 'refused', st.day)
  const a = termsAnswer(n, st.deadline)
  if ('close' in a) return ended(st.session, n, a.close, st.day)
  if ('agree' in a) return complete(st, n, a.agree)
  n.terms!.askWageK = a.counter
  n.turn = 'buyer'
  if (!engineAnswers(st.session, st.memo, n.buyerId) || !answers(st, n, 'buyer')) return [updated(n, 'countered')]
  return buyerTerms(st, n)
}

/**
 * WM-97, WM-253: the clone answers all his open personal terms for one purchase, pre-contract or free-agent signing together
 * on his turn: each talk ends refused or on terms, agrees at the offer or at an AI buyer's yes to his counter, or counters;
 * of the agreed moves he takes the one he scores highest with the wage agreed (ties to the earlier talk), and when that deal
 * fails a completion check he takes the next.
 */
function cloneAnswersTogether(st: Step, group: Negotiation[]): EngineEvent[] {
  const { session } = st, world = session.world
  const events: EngineEvent[] = [], agreed: { x: Negotiation; wageK: number }[] = []
  for (const x of group) {
    st.done.add(x.id)
    if (!answers(st, x, 'other')) continue
    if (refuses(world, x)) { events.push(...ended(session, x, 'refused', st.day)); continue }
    const a = termsAnswer(x, st.deadline)
    if ('close' in a) { events.push(...ended(session, x, a.close, st.day)); continue }
    if ('agree' in a) { agreed.push({ x, wageK: a.agree }); continue }
    x.terms!.askWageK = a.counter
    x.turn = 'buyer'
    if (engineAnswers(session, st.memo, x.buyerId) && answers(st, x, 'buyer')) {
      const b = buyerTermsAnswer(st, x)
      if ('close' in b) { events.push(...ended(session, x, b.close, st.day)); continue }
      if ('agree' in b) { agreed.push({ x, wageK: b.agree }); continue }
    }
    events.push(updated(x, 'countered'))
  }
  agreed.sort((p, q) => agreedScore(world, q.x, q.wageK) - agreedScore(world, p.x, p.wageK) || p.x.id - q.x.id)
  for (const { x, wageK } of agreed) {
    events.push(...complete(st, x, wageK))
    if (x.status === 'completed' || (x.status === 'open' && x.waiting)) break
  }
  return events
}

/** WM-110: an AI buyer's answer to the clone's counter, applied to the talk: close, agree at a wage, or counter and wait for the clone. */
function buyerTermsAnswer(st: Step, n: Negotiation): ReturnType<typeof aiTerms> {
  const b = aiTerms(n, maxWage(st.session.world, n, st.memo), st.deadline)
  if ('counter' in b) {
    Object.assign(n.terms!, { round: n.terms!.round + 1, offerWageK: b.counter })
    n.turn = 'clone'
  }
  return b
}

/** WM-110: an AI buyer answers the clone's counter. */
function buyerTerms(st: Step, n: Negotiation): EngineEvent[] {
  const b = buyerTermsAnswer(st, n)
  if ('close' in b) return ended(st.session, n, b.close, st.day)
  if ('agree' in b) return complete(st, n, b.agree)
  return [updated(n, 'countered')]
}

/**
 * WM-93: the AI seller answers every bid for `n`'s clone that waits for it, together, each by its own draw (a yes,
 * the talks ended or a counter). Every bid it says yes to is agreed at its own offer, and the clone chooses among the clubs
 * (WM-97); on the deadline day the highest alone (ties to the earlier bid), which ends the others (outbid). It counters each of
 * the rest, recording the best rival offer above it, and each AI buyer answers in the same move (WM-110).
 */
function sellerAnswers(st: Step, n: Negotiation): EngineEvent[] {
  const { world, derived } = st.session
  const events: EngineEvent[] = [], live: { b: Negotiation; a: ReturnType<typeof feeAnswer> }[] = []
  for (const b of openFor(world, n.cloneId)) {
    if (b.kind !== 'purchase' || b.stage !== 'fee' || b.turn !== 'seller' || (b !== n && st.done.has(b.id))) continue
    st.done.add(b.id)
    if (b !== n && belowZeroBlocks(world, derived, b, null)) { events.push(...ended(st.session, b, 'budget-negative', st.day)); continue }
    if (!answers(st, b, 'other')) continue   // no answer left on the deadline day
    // WM-93, WM-95: in talks opened on a clone the seller marks Not for sale, a bid under his floor of the day they opened
    // ends them with no counter; a value that moved overnight refuses no bid that reached it
    if (b.fee!.offerK < (b.hidden.floorK ?? 0) && st.memo.marked(world.clones[b.cloneId])) {
      events.push(...ended(st.session, b, 'not-for-sale', st.day))
      continue
    }
    const askingK = st.asking.has(b.cloneId) ? st.asking.get(b.cloneId)! : askingPrice(world, derived, world.clones[b.cloneId], st.memo)
    const a = feeAnswer(b, st.deadline, st.session.harness?.answerU?.(b) ?? answerDraw(world, b), agreedOf(world, b), askingK)
    if ('close' in a) events.push(...ended(st.session, b, a.close, st.day))   // the seller ends the talks
    else live.push({ b, a })
  }
  const yes = live.filter(({ a }) => 'agree' in a).map(({ b }) => b)
  if (st.deadline && yes.length) {
    const best = yes.reduce((p, b) => (b.fee!.offerK > p.fee!.offerK ? b : p))
    return [...events, ...agreeFee(st, best, best.fee!.offerK)]
  }
  for (const b of yes) events.push(...agreeFee(st, b, b.fee!.offerK))
  const countered = live.flatMap(({ b, a }) => ('counter' in a ? [{ b, counterK: a.counter }] : []))
  for (const { b, counterK } of countered) Object.assign(b.fee!, { counterK }), (b.turn = 'buyer')
  for (const { b } of countered) b.fee!.rivalK = rivalOf(world, b)
  for (const { b } of countered) if (b.status === 'open') events.push(...(engineAnswers(st.session, st.memo, b.buyerId) && answers(st, b, 'buyer') ? buyerBids(st, b) : [updated(b, 'countered')]))
  return events
}

/** WM-271: what completion checks again for a loan of `share`: the borrower below 0 with a share above 0. */
export function loanCheck(world: World, n: Negotiation, share: LoanShare): DealFail | null {
  if (share > 0 && world.clubs[n.buyerId].finance.budgetK < 0) return 'budget-negative'
  return null
}

/**
 * WM-271: a loan agreed at `share` completes after the completion checks in order: budget-negative, seller-minimum
 * (the owner keeps 22 eligible clones and every WM-41 role minimum, its pending departures and loans out counted); a failure ends
 * the talks with its reason. WM-41: at a full borrower's squad the loan waits for a free place. The clone is lent to the
 * borrower and one loan item is published (WM-276).
 */
function completeLoan(st: Step, n: Negotiation, share: LoanShare): EngineEvent[] {
  const { session } = st, world = session.world
  const c = world.clones[n.cloneId]
  const fail = loanCheck(world, n, share) ?? (!releaseKeepsSquad(world, c) ? 'seller-minimum' : null)
  if (fail) return ended(session, n, fail, st.day, share)
  if (!placeFree(world, n)) {
    if (n.waiting?.place !== undefined) return []
    const wasWaiting = n.waiting !== undefined
    n.waiting = { wageK: 0, years: 0, place: nextPlace(world, n.buyerId), share }
    n.turn = 'clone'
    if (wasWaiting) return [updated(n, 'waiting')]
    answered(session, n, 'waiting', st.day, undefined, share)
    return [updated(n, 'waiting'), ...closeRivals(session, n, st.day)]   // WM-93
  }
  const owner = n.sellerId!
  lendClone(world, c, n.buyerId, share)
  delete n.loan!.agreed   // WM-271: the agreed share is kept only while the loan is open
  const p = windowPhase(world)
  const item: TransferNews = {
    ...newsItem(world, 'loan', c, owner, n.buyerId, c.contract!.wageK, 0),
    window: p ? windowName(p) : 'season', day: st.day, feeK: 0, share,
  }
  n.status = 'completed'
  reportTalks(session, n, undefined, share)   // WM-259, WM-276: the completed loan in the manager's report
  st.memo.changed(n)
  answered(session, n, 'completed', st.day, undefined, share)
  return [...publishNews(world, [item]), updated(n, 'completed'), ...closeRivals(session, n, st.day)]   // WM-93
}

/** WM-271: whether a loan is agreed and waits for the clone's answer: open, `loan.agreed` set and not waiting for a place. */
export const awaitsClone = (n: Negotiation): boolean =>
  n.kind === 'loan' && n.loan?.agreed !== undefined && !n.waiting

/** WM-273: the clone's score of loan `n` to its borrower, read with the day's memo and stored on the negotiation. */
function loanAnswerScore(st: Step, n: Negotiation): { score: number; reason: 'place' | 'level' | 'stay' } {
  const { session } = st, world = session.world
  const c = world.clones[n.cloneId]
  const listed = onLoanList(world, st.memo, c)
  const scored = loanScore(world, session.derived, st.memo, n.buyerId, c, seasonTaste(world, c.id), session.harness?.taste?.(n) ?? negotiationDraws(world, n.buyerId, c.id).t, listed)
  n.hidden.score = scored.score
  return scored
}

/**
 * WM-271, WM-273: the clone answers the loans agreed for him together: each is scored by WM-273, a loan under its bar is refused
 * with his reason, and of the others he joins the one he scores highest (ties to the earlier talk); when that loan fails a
 * completion check he takes the next. A loan done or waiting for a place ends the others through closeRivals.
 */
function loanChoice(st: Step, agreed: readonly { n: Negotiation; share: LoanShare }[]): EngineEvent[] {
  const { session } = st
  const events: EngineEvent[] = [], live: { n: Negotiation; share: LoanShare; score: number }[] = []
  for (const { n, share } of agreed) {
    const scored = loanAnswerScore(st, n)
    if (scored.score < WM273.refuseBelow) {
      n.refusal = scored.reason
      events.push(...ended(session, n, 'refused', st.day, share))
    } else live.push({ n, share, score: scored.score })
  }
  live.sort((a, b) => b.score - a.score || a.n.id - b.n.id)
  for (const { n, share } of live) {
    if ((n as Negotiation).status !== 'open') continue
    events.push(...completeLoan(st, n, share))
    if (n.status === 'completed' || (n.status === 'open' && n.waiting)) break
  }
  return events
}

/**
 * WM-271, WM-273: the clone answers the agreed loan at `share` by WM-273's score; below its bar he refuses with his reason, else
 * the loan completes. On his club's loan list he reads no place at his owner. The user's club as the owner keeps a loan it agrees
 * open at `loan.agreed` on the clone's turn, answered with the clone's other agreed loans before the next day's step or as the
 * deadline day closes; an AI owner, or the user's club under the engine, has the clone answer at once.
 */
export function agreeLoan(st: Step, n: Negotiation, share: LoanShare): EngineEvent[] {
  const { session } = st, world = session.world
  if (n.sellerId === world.userClubId && !engineAnswers(session, st.memo, world.userClubId)) {
    n.loan!.agreed = share
    n.turn = 'clone'
    return [updated(n, 'agreed-loan')]
  }
  const scored = loanAnswerScore(st, n)
  if (scored.score < WM273.refuseBelow) {
    n.refusal = scored.reason
    return ended(session, n, 'refused', st.day, share)
  }
  return completeLoan(st, n, share)
}

/** WM-271: whether an AI borrower accepts the owner's counter: 38 × its part of the wage fits its wage room and its budget allows a share above 0. */
function borrowerFits(st: Step, n: Negotiation): boolean {
  const { session } = st, world = session.world
  const counter = n.loan!.counter!
  const c = world.clones[n.cloneId]
  const part = Math.round((c.contract!.wageK * counter) / 100)
  return WM34.matchdays * part <= aiPlan(world, n.buyerId, st.memo).wageRoomK
    && (world.clubs[n.buyerId].finance.budgetK >= 0 || counter === 0)
}

/** WM-271: an AI borrower accepts the owner's counter when it fits, else walks away. */
function borrowerAnswers(st: Step, n: Negotiation): EngineEvent[] {
  const counter = n.loan!.counter!
  return borrowerFits(st, n) ? agreeLoan(st, n, counter) : ended(st.session, n, 'walked-away', st.day)
}

/**
 * WM-271, WM-272, DEC-159: an AI owner (or the user's club under the engine) answers every loan offer waiting for it for one
 * clone together, oldest first, each by its own draw (a yes, a counter or the end of the talks), and an AI borrower answers a
 * counter in the same move. Of the loans it agrees the clone chooses the one he scores highest (loanChoice).
 */
function ownerAnswers(st: Step, n: Negotiation): EngineEvent[] {
  const { session } = st, world = session.world
  const events: EngineEvent[] = [], agreed: { n: Negotiation; share: LoanShare }[] = []
  for (const b of openFor(world, n.cloneId)) {
    if (b.kind !== 'loan' || b.turn !== 'seller' || (b !== n && st.done.has(b.id))) continue
    st.done.add(b.id)
    if (!answers(st, b, 'other')) continue   // no answer left on the deadline day
    const c = world.clones[b.cloneId], loan = b.loan!, offer = loan.offer
    if (!releaseKeepsSquad(world, c)) { events.push(...ended(session, b, 'seller-minimum', st.day)); continue }
    if (loan.counter !== null && offer >= loan.counter) { agreed.push({ n: b, share: offer }); continue }
    const u = session.harness?.answerU?.(b) ?? loanAnswerDraw(world, b)
    const listed = onLoanList(world, st.memo, c)
    const p = ownerYes(world, st.memo, c, offer, listed)
    if (u < p) { agreed.push({ n: b, share: offer }); continue }
    // WM-271: a rejected talk keeps no counter
    const reject = (): void => { loan.counter = null; events.push(...ended(session, b, 'rejected', st.day)) }
    if (loan.round >= WM271.maxOffers || u < p + (1 - p) * WM272.end) { reject(); continue }
    const counter = loanCounter(world, st.memo, c, offer, listed)
    if (counter === null) { reject(); continue }
    loan.counter = counter
    b.turn = 'buyer'
    events.push(updated(b, 'countered'))
    if (engineAnswers(session, st.memo, b.buyerId) && answers(st, b, 'buyer')) {
      if (!borrowerFits(st, b)) events.push(...ended(session, b, 'walked-away', st.day))
      else agreed.push({ n: b, share: counter })
    }
  }
  events.push(...loanChoice(st, agreed))
  return events
}

/** WM-271: one step of a loan negotiation: the owner's answer on its turn (the 'other' side), the borrower's on his. */
function loanStep(st: Step, n: Negotiation): EngineEvent[] {
  if (awaitsClone(n)) return []   // the clone answers agreed loans together before the day's other talks, or as the deadline day closes
  if (n.waiting) return completeLoan(st, n, n.waiting.share ?? n.loan!.offer)   // no party answers; the borrower's squad decides
  if (n.turn === 'seller') return ownerAnswers(st, n)
  return answers(st, n, 'buyer') ? borrowerAnswers(st, n) : []
}

/**
 * One step of negotiation `n` on window day `day` (WM-91), `deadline` on the deadline day: the AI party whose turn it is
 * answers, the selling club in the fee stage (WM-93, every bid for the clone at once) or the clone in personal terms (WM-97;
 * every personal-terms talk of the clone at once), and an AI buyer answers in the same step (WM-110); an AI buyer whose
 * turn it is answers a human seller's counter. A buyer
 * below 0 loses what WM-90 forbids. `done` collects the negotiations answered, so none is answered twice in one round. On the
 * deadline day a side with no answer left gives none, and the step moves nothing. WM-271: a loan negotiation
 * steps by its own rule (loanStep).
 */
export function stepNegotiation(session: Session, n: Negotiation, deadline: boolean, day: number, memo: MarketDay, done = new Set<number>(), asking: ReadonlyMap<CloneId, number | null> = askingPricesOf(session, memo)): EngineEvent[] {
  const { world, derived } = session
  done.add(n.id)
  const st: Step = { session, deadline, day, memo, asking, done }
  if (n.kind === 'loan') return loanStep(st, n)
  // WM-311: under the autopilot the step answers a money wait for the user: covered `ask` deals complete, others end, a request is yes
  if (n.waiting?.money === 'ask' && n.kind === 'purchase' && world.userClubId !== null) {
    const user = world.userClubId
    if (n.sellerId === user && engineAnswers(session, memo, user)) return answerWait(session, n, true, day)
    if (n.buyerId === user && engineAnswers(session, memo, user)) {
      if ((n.fee?.agreedK ?? 0) <= availableK(world, n)) return complete(st, n, n.waiting.wageK, n.waiting.years, true)
      return ended(session, n, 'insufficient-budget', day)
    }
  }
  if (n.held !== true && belowZeroBlocks(world, derived, n, n.stage === 'terms' ? n.terms!.offerWageK : null)) return ended(session, n, 'budget-negative', day)
  // WM-259: the autopilot fills what a talk opened by or against a human lacks: the seller's reservation price, the buyer's
  // fee limit at gain 0, and the first wage offer of a fee agreed with no wage offered yet
  if (session.autopilot === true && world.userClubId !== null) {
    const user = world.userClubId, clone = world.clones[n.cloneId]
    if (n.kind === 'purchase' && n.stage === 'fee' && n.sellerId === user && n.hidden.reservationK === null) {
      n.hidden.reservationK = reservationPrice(world, clone, memo, negotiationDraws(world, n.buyerId, n.cloneId).n, n.buyerId)
    }
    if (n.kind === 'purchase' && n.stage === 'fee' && n.buyerId === user && n.hidden.limitK === null) {
      n.hidden.limitK = Math.min(limitBase(world, derived, memo, n.buyerId, clone, 0) * valueView(world, n.buyerId, n.cloneId), aiPlan(world, n.buyerId, memo).feeLimitK)
    }
    if (n.stage === 'terms' && n.turn === 'buyer' && n.buyerId === user && n.terms!.offerWageK === null) {
      Object.assign(n.terms!, { round: 1, offerWageK: firstWageOffer(world, n), offerYears: n.terms!.demandYears })
      n.turn = 'clone'
      return [updated(n, 'countered')]
    }
  }
  if (n.waiting) return complete(st, n, n.waiting.wageK, n.waiting.years)   // no party answers; the seller's squad decides
  if (n.stage === 'terms') return n.turn === 'clone' ? cloneAnswers(st, n) : answers(st, n, 'buyer') ? buyerTerms(st, n) : []
  if (n.turn === 'buyer') return answers(st, n, 'buyer') ? buyerBids(st, n) : []
  return sellerAnswers(st, n)
}

/** WM-111: AI club `clubId`'s renewals on day 1, each opened with the first wage offer of WM-110. */
export function aiRenewals(session: Session, clubId: ClubId, memo: MarketDay = memoOf(session)): EngineEvent[] {
  // WM-111, WM-253: another club's pre-contract talks leave the clone's renewal open, none waiting for a place
  const talks = new Set(negotiations(session.world).filter((n) => n.status === 'open' && (n.kind !== 'pre-contract' || n.waiting)).map((n) => n.cloneId))
  // WM-98: a renewal that ended and still bars this club is not opened again
  for (const n of negotiations(session.world)) if (n.kind === 'renewal' && n.status === 'closed' && n.buyerId === clubId && renewalBlocked(session.world, n)) talks.add(n.cloneId)
  for (const p of pendingTransfers(session.world)) talks.add(p.cloneId)
  return renewalsDue(session.world, session.derived, clubId, memo, talks)
    .flatMap((c) => openNegotiation(session, clubId, c.id, null, { limitK: null, need: { kind: 'renewal' } }, memo))
}

/**
 * WM-109, WM-110: AI club `clubId` opens at most one negotiation: a purchase at its first offer min(W, 0.9 × its estimate of R × its
 * view) rounded down to the k (no floor and no cap on M), with W = min(V* × (1 + 0.02 × gain) × WM-94's age, buyer and window
 * factors × its view, the fee limit), its view of the value drawn by valueView; or a signing at its first wage offer.
 * (WM-310 (5)): for a clone with an asking price the first offer is min(W, max(WM-99's fee minimum, A × b)), A the asking price
 * before rounding and b askingBidFactor. WM-95: a clone marked Not for sale is a candidate only when W reaches his floor,
 * and the first offer is then at least it. `opts` holds the matchday rule (aiOpen).
 */
export function aiOpenFor(
  session: Session, clubId: ClubId, memo: MarketDay = memoOf(session), scan: Scan = newScan(session.world), day = talksPeriod(session.world)!.day,
  opts: OpenOptions = {},
): EngineEvent[] {
  const { world, derived } = session
  const events: EngineEvent[] = []
  const limitOf = (x: Clone, gain: number) =>
    Math.min(limitBase(world, derived, memo, clubId, x, gain) * valueView(world, clubId, x.id), aiPlan(world, clubId, memo).feeLimitK)
  aiOpen(world, derived, clubId, memo, scan, (x, need, gain) => {
    let opening: EngineEvent[]
    if (x.clubId === null) opening = openNegotiation(session, clubId, x.id, null, { limitK: null, need }, memo, day)
    else {
      const view = valueView(world, clubId, x.id)
      const W = limitOf(x, gain)
      const base = askingBase(world, derived, x, memo)
      // WM-310 (5): a first bid for a priced clone is never under WM-99's fee minimum, so a price at it draws bids at it
      const first = Math.floor(Math.min(W, base !== null
        ? Math.max(WM99.fee.min, base * askingBidFactor(world, clubId, x.id, x.listedWindows ?? 0))
        : WM110.firstOffer * askEstimate(world, derived, x, memo, clubId) * view))
      const offer = memo.marked(x) ? Math.max(first, notForSaleFloorK(x.marketValueK)) : first
      if (offer < WM99.fee.min) return false
      opening = openNegotiation(session, clubId, x.id, { feeK: offer }, { limitK: W, need }, memo, day)
    }
    opened(scan, world.market!.negotiations[world.market!.negotiations.length - 1])
    events.push(...opening)
    return true
  }, day, { ...opts, reaches: (x, gain) => limitOf(x, gain) >= notForSaleFloorK(x.marketValueK) })
  return events
}

/**
 * WM-312: AI club `clubId` opens the chase `chase` at WM-110's first offer, with W = min(limitBase × its view, the chase's
 * limitK) and the need it serves, and sets the clone to sell in `hidden.sellId`. No bid opens when W is under the target's
 * estimated fee.
 */
function aiChaseOpen(session: Session, clubId: ClubId, chase: Chase, memo: MarketDay, scan: Scan, day: number): EngineEvent[] {
  const { world, derived } = session
  const x = chase.x
  const view = valueView(world, clubId, x.id)
  const W = Math.min(limitBase(world, derived, memo, clubId, x, chase.gain) * view, chase.limitK)
  const fee = askEstimate(world, derived, x, memo, clubId)
  if (W < fee) return []
  const base = askingBase(world, derived, x, memo)
  const first = Math.floor(Math.min(W, base !== null
    ? Math.max(WM99.fee.min, base * askingBidFactor(world, clubId, x.id, x.listedWindows ?? 0))
    : WM110.firstOffer * fee * view))
  const offer = memo.marked(x) ? Math.max(first, notForSaleFloorK(x.marketValueK)) : first
  if (offer < WM99.fee.min) return []
  const events = openNegotiation(session, clubId, x.id, { feeK: offer }, { limitK: W, need: chase.need }, memo, day)
  const n = world.market!.negotiations[world.market!.negotiations.length - 1]
  n.hidden.sellId = chase.sellId
  opened(scan, n)
  return events
}

/**
 * WM-253: AI club `clubId` opens at most one pre-contract (preContractPick), at WM-110's first wage offer, 0.9 × the clone's
 * demand for his preferred length.
 */
export function aiPreContractFor(session: Session, clubId: ClubId, memo: MarketDay, scan: Scan, day: number): EngineEvent[] {
  const { world, derived } = session
  const pick = preContractPick(world, derived, clubId, memo, scan, preContractTime(world) - preContractCrowd(world, clubId),
    (x) => preContractable(world, x, scan.bids.get(x.id) ?? []), (x) => preContractEnded(world, clubId, x.id))
  if (!pick) return []
  const events = openNegotiation(session, clubId, pick.x.id, null, { limitK: null, need: pick.need }, memo, day, true)
  opened(scan, world.market!.negotiations[world.market!.negotiations.length - 1])
  return events
}

/**
 * WM-275: AI club `clubId` opens its loan of the day (loanPick) with openLoan, at the share the pick chose and its need;
 * empty when the pick is null. With `reserveOnly`, on a day the club opened a purchase, only a young reserve (need (4)).
 */
export function aiLoanFor(session: Session, clubId: ClubId, memo: MarketDay, scan: Scan, day: number, reserveOnly = false): EngineEvent[] {
  const { world, derived } = session
  const pick = (reserveOnly ? loanReservePick : loanPick)(world, derived, memo, clubId, scan)
  if (!pick) return []
  const events = openLoan(session, clubId, pick.cloneId, pick.share, pick.need, day)
  opened(scan, world.market!.negotiations[world.market!.negotiations.length - 1])
  return events
}

/** A negotiation the user's club is party to; its updates are the only ones the events carry (AI deals reach the user as news). */
export const usersOwn = (world: World) => (e: EngineEvent) => {
  if (e.type !== 'negotiation-updated') return true
  const n = world.market?.negotiations.find((x) => x.id === e.negotiationId)
  return !n || n.buyerId === world.userClubId || n.sellerId === world.userClubId
}

/**
 * WM-258: as window day `day` advances, before the deadline day, each AI buyer withdraws its open purchases and
 * free-agent signings, oldest first, whose need a signing of the clone's role has filled (needGone) or whose fee its budget,
 * less the fees committed to its pending arrivals, no longer covers; a renewal and a deal waiting for its seller's replacement
 * are never withdrawn. Each ends `walked-away`, as the user's walk-away does, on either side's turn.
 */
function aiWithdrawals(session: Session, memo: MarketDay, day: number): EngineEvent[] {
  const { world } = session
  const events: EngineEvent[] = []
  for (const n of negotiations(world)) {
    if (n.status !== 'open' || n.waiting || (n.kind !== 'purchase' && n.kind !== 'free-agent') || !memo.isAi(n.buyerId)) continue
    // WM-311: a fee agreed for the user's clone stays: completion asks him to wait for the money
    const asks = n.stage === 'terms' && n.sellerId === world.userClubId && !engineAnswers(session, memo, n.sellerId)
    if (needGone(world, session.derived, memo, n) || (!asks && feeUncovered(world, n))) events.push(...ended(session, n, 'walked-away', day))
  }
  return events
}
/**
 * WM-258 (2): a purchase's fee, agreed or else last offered, above the buyer's budget less its committed fees (WM-99's
 * `insufficient-budget`); a budget below 0 is left to WM-90, which ends the purchase `budget-negative` as it steps.
 */
function feeUncovered(world: World, n: Negotiation): boolean {
  const budgetK = world.clubs[n.buyerId].finance.budgetK
  if (n.kind !== 'purchase' || !n.fee || budgetK < 0 || n.hidden.sellId !== undefined) return false
  return (n.fee.agreedK ?? n.fee.offerK) > budgetK - committedK(world, n.buyerId)
}
/**
 * WM-258 (1): the club completed in this window a purchase or a signing of another clone of the role of the clone in talks, and
 * the need the talks serve (WM-109) no longer holds: a role or squad minimum met by its eligible clones not pending out and its
 * pending arrivals, a seller's replacement with no sale of its clone of the role still waiting, an upgrade whose starter no
 * longer starts, a bench target when its clone no longer beats the cover read with the club's older open bench bids by WM-109's
 * gain minimum in a slot where he does not exceed the starter, and exceeds no starter.
 */
function needGone(world: World, d: Derived, memo: MarketDay, n: Negotiation): boolean {
  const need = n.hidden.need, k = n.buyerId, role = world.clones[n.cloneId]?.role
  if (!need || need.kind === 'renewal' || !role) return false
  const roleOf = (id: CloneId) => world.clones[id]?.role
  const signed = negotiations(world).some((x) => x !== n && x.buyerId === k && x.status === 'completed' && (x.kind === 'purchase' || x.kind === 'free-agent') && roleOf(x.cloneId) === role)
  if (!signed) return false
  const out = new Set(pendingDepartures(world, k).map((p) => p.cloneId))
  const squad = new Set(memo.squad(k).map((c) => c.id))
  const arrivals = pendingArrivals(world, k).map((p) => p.cloneId).filter((id) => world.clones[id] && !squad.has(id))
  const count = (r: Role | null) => memo.squad(k).filter((c) => !out.has(c.id) && (r === null || c.role === r)).length
    + arrivals.filter((id) => r === null || roleOf(id) === r).length
  switch (need.kind) {
    case 'role-minimum': return count(need.role) >= WM41.roleMin[need.role]
    case 'squad-minimum': return count(null) >= WM41.min
    case 'replacement': return !negotiations(world).some((x) => x.status === 'open' && x.waiting && x.waiting.place === undefined && x.waiting.money === undefined && x.sellerId === k && roleOf(x.cloneId) === need.role)
    case 'upgrade': return !(memo.lineup(k)?.starters.includes(need.starterId) ?? false)
    case 'bench': {
      const older = negotiations(world).filter((x) => x.status === 'open' && x.buyerId === k && x.hidden.need?.kind === 'bench' && x.id < n.id).map((x) => x.cloneId)
      return !benchNeedHolds(world, d, memo, k, world.clones[n.cloneId], older)
    }
    case 'pre-contract': return false   // next season's place, in talks WM-258 leaves alone
    case 'loan': return false   // WM-271: withdrawals pass a loan over
    case 'bargain': return false   // WM-310: only the fee withdraws a bargain bid (WM-258 (2))
  }
}

/**
 * WM-41: after a place of a buyer's squad is freed (a release, a sale, or any move of the day), the deals waiting for a
 * free place complete in the order of their places, oldest first; a deal still without a free place stays waiting.
 * WM-311: then money waits settle: the held deals, oldest id first, each completing when covered, then the user's `ask`
 * group, all completing when the sum of its fees is within available; under the autopilot the covered `ask` deals complete
 * oldest first and the others end `insufficient-budget`.
 */
export function settlePlaces(session: Session, day: number, known?: MarketDay): EngineEvent[] {
  const { world } = session
  const waiting = negotiations(world)
    .filter((n) => n.status === 'open' && n.waiting?.place !== undefined)
    .sort((a, b) => a.waiting!.place! - b.waiting!.place! || a.id - b.id)
  const moneyWaits = negotiations(world).some((n) => n.status === 'open' && n.waiting?.money !== undefined)
  if (waiting.length === 0 && !moneyWaits) return []
  const memo = known ?? memoOf(session)
  const st: Step = { session, deadline: false, day, memo, asking: askingPricesOf(session, memo), done: new Set() }
  const events: EngineEvent[] = []
  for (const n of waiting) {
    if (n.status !== 'open' || n.waiting?.place === undefined) continue
    if (n.kind === 'loan') events.push(...completeLoan(st, n, n.waiting.share ?? n.loan!.offer))
    else events.push(...complete(st, n, n.waiting.wageK, n.waiting.years))
  }
  events.push(...settleMoney(session, day, memo, st))
  return events
}
/** WM-311: the money waits of settlePlaces: held deals oldest id first, then the user's `ask` group. */
function settleMoney(session: Session, day: number, memo: MarketDay, st: Step): EngineEvent[] {
  const { world } = session, user = world.userClubId, events: EngineEvent[] = []
  const engineUser = user !== null && engineAnswers(session, memo, user)
  // under the autopilot the user's manager answers an AI buyer's wait request yes
  if (engineUser) {
    for (const n of negotiations(world)) {
      if (n.status === 'open' && n.kind === 'purchase' && n.sellerId === user && n.waiting?.money === 'ask') events.push(...answerWait(session, n, true, day))
    }
  }
  const held = negotiations(world)
    .filter((n) => n.status === 'open' && n.waiting?.money === 'held')
    .sort((a, b) => a.id - b.id)
  for (const n of held) {
    if (n.status !== 'open' || n.waiting?.money !== 'held') continue
    if ((n.fee?.agreedK ?? 0) <= availableK(world, n)) events.push(...complete(st, n, n.waiting.wageK, n.waiting.years, true))
  }
  if (user === null) return events
  const group = askGroup(world, user)
  if (group.length === 0) return events
  if (engineUser) {
    for (const n of group) {
      if (n.status !== 'open' || n.waiting?.money !== 'ask') continue
      if ((n.fee?.agreedK ?? 0) <= availableK(world, n)) events.push(...complete(st, n, n.waiting.wageK, n.waiting.years, true))
      else events.push(...ended(session, n, 'insufficient-budget', day))
    }
    return events
  }
  const sum = group.reduce((t, n) => t + (n.fee?.agreedK ?? 0), 0)
  if (sum > world.clubs[user].finance.budgetK - committedK(world, user)) return events
  for (const n of group) {
    if (n.status !== 'open' || n.waiting?.money !== 'ask') continue
    events.push(...complete(st, n, n.waiting.wageK, n.waiting.years, true))
  }
  return events
}
/** WM-41, WM-311: why an open deal still open at the end of talks closes. */
const endOfTalks = (n: Negotiation): NegotiationEnd =>
  n.waiting?.money !== undefined ? 'insufficient-budget' : n.waiting?.place !== undefined ? 'squad-full' : n.waiting ? 'no-replacement' : 'deadline'

/**
 * WM-271: before the next window day's step, or as the deadline day closes, the clone answers the loans the user's club as
 * owner agreed for him (`loan.agreed`, no waiting), together (loanChoice). `done` collects their ids so the day's step skips them.
 */
function answerAgreedLoans(
  session: Session, deadline: boolean, day: number, memo: MarketDay,
  asking: ReadonlyMap<CloneId, number | null> = askingPricesOf(session, memo), done = new Set<number>(),
): EngineEvent[] {
  const { world } = session
  const groups = new Map<CloneId, { n: Negotiation; share: LoanShare }[]>()
  for (const n of negotiations(world)) {
    if (n.status !== 'open' || n.kind !== 'loan' || n.loan?.agreed === undefined || n.waiting) continue
    const item = { n, share: n.loan.agreed }
    const group = groups.get(n.cloneId)
    if (group) group.push(item)
    else groups.set(n.cloneId, [item])
  }
  if (groups.size === 0) return []
  const st: Step = { session, deadline, day, memo, asking, done }
  const events: EngineEvent[] = []
  for (const group of groups.values()) {
    for (const { n } of group) done.add(n.id)
    events.push(...loanChoice(st, group))
  }
  return events
}

/**
 * WM-91 for the advance from window day d. Before the deadline day: (0) the AI clubs' withdrawals (aiWithdrawals); (a) on day 1 every AI club's renewals, ascending id
 * (WM-111); (b) every AI club's opening, in a Fisher–Yates shuffle of every club id drawn from stream(seed, 'window',
 * season, window, d), the user's club keeping its place (WM-109); (c) every open negotiation not waiting for the user takes
 * one step, oldest first, its answers given as day d + 1 begins (on the deadline day when d + 1 is the last); the clone
 * answers all his open personal terms together in that step. Into the
 * deadline day, then (d) every AI club, in a shuffle drawn from stream(seed, 'window', season, window, last), opens up to WM-109's
 * 2 negotiations of that day, and (e) every open negotiation not waiting for the user steps again, round after round, until a
 * round moves none: each side answers at most 3 times that day. (d) and (e) make a wave, and the day runs up to WM-109's 3
 * waves in the same club order, a wave after the first that opens nothing ending it, so a club whose talks ended in a wave
 * opens again in the next. WM-310 (6): the day's bargains (dayBargains) are drawn once before the openings and passed to
 * every club's opening, and once before the deadline day's waves. WM-270: on the winter window's first day, before
 * the withdrawals, renewals and openings, each AI borrower by id ends the loan of each unused loanee by id it does not want,
 * and the day's memo is built after those returns. Leaving the deadline day
 * opens and answers nothing: every
 * negotiation still open closes, `deadline` (one waiting for the seller's replacement `no-replacement`), every club clone
 * on his club's transfer list counts one more unsold window and every other clone loses his count (WM-310 (3)), and the window's
 * market ends.
 */
export function windowDay(session: Session): EngineEvent[] {
  const { world } = session
  const p = windowPhase(world)!
  const events: EngineEvent[] = []
  if (p.day === lastDay(p)) {
    // the talks the deadline closes are told on the Home of the matchday after the window
    const after = `m${p.kind === 'summer-window' ? 1 : WM91.winterAfterMatchday + 1}`
    reporting(session, after, () => {
      // WM-259: under the autopilot the user's own open talks are answered in the deadline day's rounds before they close
      if (session.autopilot === true) {
        const memo = memoOf(session), asking = askingPricesOf(session, memo), user = world.userClubId
        events.push(...negotiationRounds(session, memo, true, p.day, (n) => user !== null && (n.buyerId === user || n.sellerId === user), asking))
      }
      // WM-271: the clone answers the loans the user's club as owner agreed for him as the deadline day closes
      const memo = memoOf(session)
      events.push(...answerAgreedLoans(session, true, p.day, memo, askingPricesOf(session, memo)))
      events.push(...settlePlaces(session, p.day))
      for (const n of negotiations(world)) if (n.status === 'open') events.push(...ended(session, n, endOfTalks(n), p.day))
    })
    const memo = memoOf(session)
    for (const c of Object.values(world.clones)) {
      if (c.clubId !== null && memo.listed(c)) c.listedWindows = (c.listedWindows ?? 0) + 1
      else delete c.listedWindows
    }
    delete world.market
    return events
  }
  const clubs = clubIdsOf(world)
  // WM-270: on the winter window's first day, each AI borrower ends the loan of a loanee it neither starts nor covers,
  // before the day's withdrawals, renewals and openings; the check runs again after each return, as the squad count falls
  if (p.kind === 'winter-window' && p.day === 1) {
    let day: MarketDay | null = null   // read again only after a return, which alone changes it
    for (const k of clubs) for (const c of loansIn(world, k)) {
      day ??= memoOf(session)
      if (aiEndsLoan(world, k, c, day)) { events.push(...endLoanNow(world, c, 'winter', 1)); day = null }
    }
  }
  const memo = memoOf(session), asking = askingPricesOf(session, memo)
  // WM-258: the AI clubs' withdrawals, once a day, before the day's renewals and openings
  events.push(...aiWithdrawals(session, memo, p.day))
  if (p.day === 1) for (const k of clubs) if (engineAnswers(session, memo, k)) events.push(...aiRenewals(session, k, memo))
  const order = [...clubs]
  stream(world.seed, 'window', world.season, windowName(p), p.day).shuffle(order)
  const scan = newScan(world)
  const bargains = dayBargains(world, session.derived, memo)
  const bought = new Set<ClubId>(), chased = new Set<ClubId>()
  for (const k of order) if (memo.isAi(k)) {
    const chase = chasePick(world, session.derived, k, memo, scan)
    if (chase) {
      const opening = aiChaseOpen(session, k, chase, memo, scan, p.day)
      events.push(...opening)
      if (opening.length > 0) {
        chased.add(k)
        bought.add(k)
        continue
      }
    }
    const opening = aiOpenFor(session, k, memo, scan, undefined, { bargains })
    events.push(...opening)
    if (opening.length > 0) bought.add(k)
  }
  // WM-275: an AI club whose turn opened nothing by WM-109 may open one loan instead, in the day's club order;
  // one that opened something may still open a young reserve's
  for (const k of order) if (memo.isAi(k) && !chased.has(k)) events.push(...aiLoanFor(session, k, memo, scan, p.day, bought.has(k)))
  // WM-253: each winter window day before the deadline day, after the openings, in the day's club order
  if (p.kind === 'winter-window') for (const k of order) if (memo.isAi(k) && !chased.has(k)) events.push(...aiPreContractFor(session, k, memo, scan, p.day))
  const deadline = p.day + 1 === lastDay(p)
  const human = (n: Negotiation) => (n.turn === 'buyer' && !engineAnswers(session, memo, n.buyerId)) || (n.turn === 'seller' && !engineAnswers(session, memo, n.sellerId))
  const done = new Set<number>()
  // WM-271: the clone answers the loans the user's club as owner agreed for him before the day's other talks
  events.push(...answerAgreedLoans(session, deadline, p.day + 1, memo, asking, done))
  for (const n of negotiations(world)) if (n.status === 'open' && !human(n) && !done.has(n.id)) events.push(...stepNegotiation(session, n, deadline, p.day + 1, memo, done, asking))
  if (deadline) {
    const last = lastDay(p), late = [...clubs]
    stream(world.seed, 'window', world.season, windowName(p), last).shuffle(late)
    // up to WM-109's `deadlineWaves` waves; a club whose talks ended in a wave opens again in the next
    const bargains = dayBargains(world, session.derived, memo, last)
    for (let wave = 0; wave < WM109.deadlineWaves; wave++) {
      const scanLast = newScan(world)
      let opened = 0
      for (const k of late) {
        if (!memo.isAi(k)) continue
        for (let i = 0; i < WM109.deadlineOpenings; i++) {
          const opening = aiOpenFor(session, k, memo, scanLast, last, { bargains })
          if (opening.length === 0) {
            // WM-275: a club whose turn in the wave opens nothing by WM-109 may open one loan instead
            if (i === 0) {
              const loan = aiLoanFor(session, k, memo, scanLast, last)
              if (loan.length > 0) { opened++; events.push(...loan) }
            }
            break
          }
          opened++
          events.push(...opening)
        }
      }
      if (wave > 0 && opened === 0) break
      events.push(...negotiationRounds(session, memo, true, last, (n) => !human(n), asking))
    }
  }
  events.push(...settlePlaces(session, p.day + 1, memo))
  return events.filter(usersOwn(world))
}

/**
 * WM-93, WM-310 (2), (4): after a day's value step (WM-107) lowers a listed clone's announced asking price A, a seller's
 * counter waiting for the buyer (`stage` fee, `turn` buyer, with a counterK), whose clone has an asking price A today and no
 * other club's agreed fee above A, comes down to A. The market day is built only when such a negotiation exists; draws nothing.
 */
export function capWaitingCounters(session: Session): void {
  const { world, derived } = session
  const waiting = negotiations(world).filter((n) =>
    n.status === 'open' && n.kind === 'purchase' && n.stage === 'fee' && n.turn === 'buyer' && n.fee?.counterK != null)
  if (!waiting.length) return
  const memo = memoOf(session)
  for (const n of waiting) {
    const c = world.clones[n.cloneId]
    if (!c) continue
    const A = askingPrice(world, derived, c, memo)
    if (A === null) continue
    // another club's agreed fee above A still protects the counter; a terms talk that closed after setting rivalK today counts too
    const higher = negotiations(world).some((m) =>
      m !== n && m.kind === 'purchase' && m.cloneId === n.cloneId && m.fee?.agreedK != null && m.fee.agreedK > A &&
      (m.status === 'open' || m.fee.agreedK === n.fee?.rivalK))
    if (higher) continue
    n.fee!.counterK = Math.min(n.fee!.counterK!, A)
  }
}
/** the most fast rounds of the deadline day; 3 answers a side bound them well below it. */
const FAST_ROUNDS = 50
/**
 * WM-259: the deadline day's rounds of talks: every open negotiation `filter` names steps, round after round until a
 * round moves none; the counts bound the rounds and the cap only guards against a loop.
 */
function negotiationRounds(session: Session, memo: MarketDay, deadline: boolean, day: number, filter: (n: Negotiation) => boolean, asking: ReadonlyMap<CloneId, number | null> = askingPricesOf(session, memo)): EngineEvent[] {
  const { world } = session
  const events: EngineEvent[] = []
  for (let round = 0, moved = true; moved && round < FAST_ROUNDS; round++) {
    moved = false
    const now = new Set<number>()
    for (const n of negotiations(world)) {
      if (n.status !== 'open' || !filter(n) || now.has(n.id)) continue
      const e = stepNegotiation(session, n, deadline, day, memo, now, asking)
      if (e.length) { moved = true; events.push(...e) }
    }
  }
  return events
}

/**
 * WM-98, WM-245: the talks of matchday `day` outside the windows, as it is played. The renewals that ended before it
 * leave the market (the closed purchases stay until the window opens, WM-109's failed pairs); every open negotiation not waiting
 * for the user takes one step, oldest first, its answers given as the matchday is played; then the AI clubs open theirs
 * (matchdayOpenings). After the season's last matchday (`last`) nothing opens, every negotiation still open closes (`deadline`)
 * and the market ends. Only the user's negotiations' updates leave in the events.
 */
export function matchdayTalks(session: Session, day: number, last: boolean): EngineEvent[] {
  // the answers given as the matchday is played are told on the Home of the phase after it
  return reporting(session, last ? 'end' : day === WM91.winterAfterMatchday ? 'winter-1' : `m${day + 1}`, () => talksOfMatchday(session, day, last))
}
function talksOfMatchday(session: Session, day: number, last: boolean): EngineEvent[] {
  const { world } = session
  const events: EngineEvent[] = []
  const memo = memoOf(session), asking = askingPricesOf(session, memo)
  if (world.market) {
    const market = world.market
    market.negotiations = market.negotiations.filter((n) => n.status === 'open' || (n.kind !== 'renewal' && n.kind !== 'pre-contract'))
    const human = (n: Negotiation) => (n.turn === 'buyer' && !engineAnswers(session, memo, n.buyerId)) || (n.turn === 'seller' && !engineAnswers(session, memo, n.sellerId))
    const done = new Set<number>()
    for (const n of market.negotiations) if (n.status === 'open' && !human(n) && !done.has(n.id)) events.push(...stepNegotiation(session, n, false, day, memo, done, asking))
  }
  if (!last) events.push(...matchdayOpenings(session, day, memo))
  events.push(...settlePlaces(session, day, memo))
  if (last) for (const n of negotiations(world)) if (n.status === 'open') events.push(...ended(session, n, endOfTalks(n), day))
  const out = events.filter(usersOwn(world))
  if (last || world.market?.negotiations.length === 0) delete world.market
  return out
}

/** WM-109: whether the user's clones are candidates for the AI clubs' openings of matchday `m`: the draw of stream(seed, 'user-bids', season, m) below 1 / 4. */
export const userBidsOpen = (seed: string, season: number, m: number): boolean => stream(seed, 'user-bids', season, m).next() < 1 / WM109.userBidEvery

/**
 * WM-109: the AI clubs' openings of matchday `m`, after its answers: in a Fisher–Yates shuffle of every club id drawn from
 * stream(seed, 'matchday-market', season, m), each AI club whose id + m is a multiple of WM109.matchdayEvery opens at most one
 * purchase, for needs (3) and (4) only, with every limit of a window day. The user's clones are candidates only when
 * userBidsOpen, until one bid for them opens, and not while an AI bid for one of them opened on a matchday is still open.
 * need (0), a seller's replacement, comes first on that turn, and an AI club with a sale of one of its clones agreed and
 * waiting for its replacement takes a turn for need (0) alone on every other matchday. A club whose talks for an upgrade,
 * opened on its turn, ended with no deal takes its turn again on each matchday after, until it opens one, when the draw of
 * stream(seed, 'matchday-again', the talks' id) is below WM109.matchdayAgain.
 */
function matchdayOpenings(session: Session, m: number, memo: MarketDay): EngineEvent[] {
  const { world } = session
  const user = world.userClubId
  const order = clubIdsOf(world)
  stream(world.seed, 'matchday-market', world.season, m).shuffle(order)
  const userBid = (n: Negotiation) => n.status === 'open' && n.openedOnMatchday === true && n.sellerId === user && n.buyerId !== user
  let users = user !== null && userBidsOpen(world.seed, world.season, m) && !negotiations(world).some(userBid)
  // WM-92, WM-270: a clone on loan is his owner's, so a bid for the user's loanee obeys the same draw and limit
  const opts: OpenOptions = { matchday: true, skip: (x) => !users && user !== null && ownerOf(x) === user }
  const selling = new Set(negotiations(world).filter((n) => n.status === 'open' && n.kind === 'purchase' && n.waiting && n.waiting.place === undefined && n.waiting.money === undefined).map((n) => n.sellerId))
  // each club's last purchase or free-agent talks opened on a matchday; the closed ones stay in the market until the window opens
  const lastTalks = new Map<ClubId, Negotiation>()
  for (const n of negotiations(world)) if ((n.kind === 'purchase' || n.kind === 'free-agent') && n.openedOnMatchday === true) lastTalks.set(n.buyerId, n)
  const turnOf = (k: ClubId, day: number) => (day + k) % WM109.matchdayEvery === 0
  // talks for an upgrade opened on the club's turn that ended with no deal give it its turn again, once a turn, on a draw
  // of the talks' own below `matchdayAgain`
  const lost = (k: ClubId) => {
    const n = lastTalks.get(k)
    return n !== undefined && n.status === 'closed' && n.hidden.need?.kind === 'upgrade' && turnOf(k, n.openedDay)
      && stream(world.seed, 'matchday-again', n.id).next() < WM109.matchdayAgain
  }
  const scan = newScan(world), events: EngineEvent[] = []
  for (const k of order) {
    if (!memo.isAi(k)) continue
    const turn = turnOf(k, m) || lost(k)
    if (!turn && !selling.has(k)) continue
    const opening = aiOpenFor(session, k, memo, scan, m, turn ? opts : { ...opts, replacementOnly: true })
    if (opening.length && userBid(negotiations(world)[negotiations(world).length - 1])) users = false
    events.push(...opening)
  }
  // WM-253: from matchday 20, after the openings, each AI club whose id + m is a multiple of 4
  if (m >= WM253.fromMatchday) {
    for (const k of order) if (memo.isAi(k) && (k + m) % WM253.matchdayEvery === 0) events.push(...aiPreContractFor(session, k, memo, scan, m))
  }
  return events
}
