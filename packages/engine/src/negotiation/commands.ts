// The user's market commands (WM-92, WM-99, WM-253, WM-271; runtime-design §9.11): each is checked in its rule's order and gives a plan, which
// negotiation.ts's functions carry out.
import { ageOf } from '../ageing.ts'
import { freeInSummer, talksAllow } from '../ai/market.ts'
import { WM39, WM92, WM99, WM270 } from '../constants.ts'
import type { EngineEvent } from '../events.ts'
import type { CloneId, ClubId } from '../ids.ts'
import { ownerOf } from '../loans.ts'
import {
  agreeFee, agreeLoan, answersLeft, askingPricesOf, askGroup, askSeller, answerWait, availableK, awaitsClone, close, completeDeal, dealCheck, ended, inRange, kindOf, lastDay, loanCheck, memoOf, negotiations, openFor, openLoan,
  openNegotiation, preContractable, preContractEnded, preContractPeriod, reachesContractEnd, reject, renewalEnded, rivalOf, settlePlaces, stepNegotiation, talksPeriod,
  updated, usersOwn, waitsFor, windowPhase, type Deal, type Plan, type Step,
} from '../negotiation.ts'
import { complete } from '../negotiation/completion.ts'
import { committedK, pendingOf } from '../pending.ts'
import type { Clone, LoanShare, Negotiation, Rejection, Session } from '../types.ts'

/**
 * WM-99 for open-negotiation: the reasons in order, then the plan. On the deadline day a negotiation opens too, and the
 * AI party answers it in the same command (WM-91).
 */
function checkOpen(session: Session, buyer: ClubId, deadline: boolean, cmd: Record<string, unknown>): Rejection | Plan {
  const { world, derived } = session
  const id = cmd.cloneId
  if (!Number.isInteger(id) || !Object.hasOwn(world.clones, id as number)) return reject('unknown-clone')
  const c = world.clones[id as CloneId]
  if (cmd.loanShare !== undefined) return checkLoan(session, buyer, deadline, c, cmd)   // WM-271
  const kind = kindOf(buyer, c)
  if (cmd.preContract === true) return checkPreContract(session, buyer, deadline, c, cmd)
  // WM-98: the user's renewal in any season of a contract or youth agreement whose renewal is not agreed
  if (kind === 'renewal' && (!c.contract || c.contract.renewalWageK !== undefined)) return reject('own-clone')
  if (kind !== 'renewal' && ageOf(c, world.season) < WM39.eligibleAge) return reject('academy')
  // WM-270, WM-271: no purchase of a clone on loan; WM-92, WM-270: his borrower may buy him from his owner with a fee
  if (c.loan && kind !== 'renewal' && (c.clubId !== buyer || cmd.feeK === undefined)) return reject('on-loan')
  if (kind === 'purchase' && freeInSummer(world, c)) return reject('free-in-summer')   // WM-92, WM-253
  // several clubs' bids; the user's club joins another club's talks, its fee stage or personal terms, whatever the
  // number of bids; WM-245: a clone with a pending transfer is in no other talks
  if (!talksAllow(openFor(world, c.id), buyer, kind, true) || pendingOf(world, c.id)) return reject('clone-in-talks')
  if (kind === 'renewal' && renewalEnded(world, buyer, c.id)) return reject('renewal-ended')
  const open = negotiations(world).filter((n) => n.status === 'open' && n.buyerId === buyer && n.kind !== 'renewal').length
  if (kind !== 'renewal' && open >= WM92.maxOpenUser) return reject('negotiation-limit')   // the user's 12 (checkOpen opens his talks)
  const deal: Deal = { kind, buyerId: buyer, sellerId: kind === 'purchase' ? ownerOf(c) : null, cloneId: c.id }
  if (kind === 'purchase') {
    const feeK = cmd.feeK
    if (!inRange(feeK, WM99.fee)) return reject('invalid-amount')
    const why = dealCheck(world, derived, deal, null, feeK)
    return why ? reject(why) : { plan: () => atOnce(session, deadline, openNegotiation(session, buyer, c.id, { feeK })) }
  }
  const { wageK, years } = cmd
  if (!inRange(wageK, WM99.wage)) return reject('invalid-amount')
  if (!inRange(years, WM99.years) || (kind === 'renewal' && !reachesContractEnd(world, c.contract!, years as number))) return reject('invalid-length')
  const why = dealCheck(world, derived, deal, wageK, 0)
  return why ? reject(why) : { plan: () => atOnce(session, deadline, openNegotiation(session, buyer, c.id, { wageK, years })) }
}

/**
 * WM-253: open-negotiation with `preContract`, the reasons in order: outside the period, the user's own clone, under the
 * eligible age or on a youth agreement, not in the last season of a contract (a free agent, a renewal agreed), in other talks than
 * his club's renewal or other clubs' pre-contracts, purchases and loans (WM-92), or with a pending transfer, the pair's talks ended in this period,
 * the user's WM92.maxOpenUser talks, the wage and the length, then WM-99's below 0.
 */
function checkPreContract(session: Session, buyer: ClubId, deadline: boolean, c: Clone, cmd: Record<string, unknown>): Rejection | Plan {
  const { world, derived } = session
  if (!preContractPeriod(world)) return reject('pre-contract-closed')
  if (c.clubId === buyer || c.loan?.ownerId === buyer) return reject('own-clone')
  if (ageOf(c, world.season) < WM39.eligibleAge || c.contract?.academy) return reject('academy')
  if (c.loan) return reject('on-loan')   // WM-270, WM-271: no pre-contract of a clone on loan
  if (c.clubId === null || !c.contract || c.contract.untilSeason !== world.season) return reject('not-expiring')
  if (!preContractable(world, c) || !talksAllow(openFor(world, c.id), buyer, 'pre-contract', true)) return reject('clone-in-talks')
  if (preContractEnded(world, buyer, c.id)) return reject('pre-contract-ended')
  const open = negotiations(world).filter((n) => n.status === 'open' && n.buyerId === buyer && n.kind !== 'renewal').length
  if (open >= WM92.maxOpenUser) return reject('negotiation-limit')
  const { wageK, years } = cmd
  if (!inRange(wageK, WM99.wage)) return reject('invalid-amount')
  if (!inRange(years, WM99.years)) return reject('invalid-length')
  const why = dealCheck(world, derived, { kind: 'pre-contract', buyerId: buyer, sellerId: null, cloneId: c.id }, wageK, 0)
  if (why) return reject(why)
  return { plan: () => atOnce(session, deadline, openNegotiation(session, buyer, c.id, { wageK, years }, null, memoOf(session), talksPeriod(world)!.day, true)) }
}

/**
 * WM-271: open-negotiation with `loanShare`, the reasons in order: outside a window, the buyer's own clone or one it lent,
 * a free agent, a clone under the eligible age, a clone on loan, one in other talks or with a pending transfer, one already lent
 * this season, the user's WM92.maxOpenUser talks, a share outside WM-270's five, a share above 0 with the budget below 0. WM-41: the
 * buyer's 32 refuses no opening; an agreed loan waits for a free place. WM-274: a clone on a youth agreement is loanable, so
 * `academy` reads his age alone.
 */
function checkLoan(session: Session, buyer: ClubId, deadline: boolean, c: Clone, cmd: Record<string, unknown>): Rejection | Plan {
  const { world } = session
  if (!windowPhase(world)) return reject('window-closed')
  if (c.clubId === buyer || c.loan?.ownerId === buyer) return reject('own-clone')
  if (c.clubId === null) return reject('not-loanable')
  if (ageOf(c, world.season) < WM39.eligibleAge) return reject('academy')
  if (c.loan) return reject('on-loan')
  if (!talksAllow(openFor(world, c.id), buyer, 'loan', true) || pendingOf(world, c.id)) return reject('clone-in-talks')
  if (c.lentSeason === world.season) return reject('lent-this-season')
  const open = negotiations(world).filter((n) => n.status === 'open' && n.buyerId === buyer && n.kind !== 'renewal').length
  if (open >= WM92.maxOpenUser) return reject('negotiation-limit')
  const share = cmd.loanShare
  if (!(WM270.shares as readonly unknown[]).includes(share)) return reject('invalid-amount')
  if ((share as number) > 0 && world.clubs[buyer].finance.budgetK < 0) return reject('budget-negative')
  const sh = share as LoanShare
  return { plan: () => atOnce(session, deadline, openLoan(session, buyer, c.id, sh, null)) }
}

/**
 * WM-91: on the deadline day the AI party answers the user's move at once, while it has answers left: the newest
 * negotiation after an opening, else `n`. Only the user's negotiations' updates leave in the events.
 */
function atOnce(session: Session, deadline: boolean, events: EngineEvent[], n?: Negotiation): EngineEvent[] {
  const { world } = session
  const x = n ?? negotiations(world)[negotiations(world).length - 1]
  if (deadline && x.status === 'open' && !waitsFor(x, world.userClubId!) && !awaitsClone(x)) events.push(...stepNegotiation(session, x, true, talksPeriod(world)!.day, memoOf(session)))
  return events.filter(usersOwn(world))
}

/**
 * WM-311: settle-purchases: the ids must all be distinct and in the user's current `ask` group, and the sum of `buy`'s fees
 * within available; the plan completes `buy` in order, asks the seller for each of `wait`, and ends the rest walked-away.
 */
function checkSettlePurchases(session: Session, period: { day: number }, deadline: boolean, cmd: Record<string, unknown>): Rejection | Plan {
  const { world } = session, user = world.userClubId!
  const buy = cmd.buy, wait = cmd.wait
  if (!Array.isArray(buy) || !Array.isArray(wait)) return reject('unknown-negotiation')
  const group = askGroup(world, user)
  const byId = new Map(group.map((n) => [n.id, n]))
  const all = [...buy, ...wait]
  if (!all.every((id) => Number.isInteger(id) && byId.has(id as number)) || new Set(all).size !== all.length) return reject('unknown-negotiation')
  const buyN = buy.map((id) => byId.get(id as number)!), waitN = wait.map((id) => byId.get(id as number)!)
  const sum = buyN.reduce((t, n) => t + (n.fee?.agreedK ?? 0), 0)
  if (sum > world.clubs[user].finance.budgetK - committedK(world, user)) return reject('insufficient-budget')
  return {
    plan: () => {
      const memo = memoOf(session)
      const st: Step = { session, deadline, day: period.day, memo, asking: askingPricesOf(session, memo), done: new Set() }
      const events: EngineEvent[] = []
      for (const n of buyN) if (n.status === 'open' && n.waiting?.money === 'ask') events.push(...complete(st, n, n.waiting.wageK, n.waiting.years, true))
      for (const n of waitN) if (n.status === 'open' && n.waiting?.money === 'ask') events.push(...askSeller(session, n, period.day, memo).events)
      const kept = new Set(all as number[])
      for (const n of group) if (n.status === 'open' && n.waiting?.money === 'ask' && !kept.has(n.id)) events.push(...ended(session, n, 'walked-away', period.day))
      return events.filter(usersOwn(world))
    },
  }
}
/** WM-311: answer-wait: the user as seller of an AI buyer's `ask` purchase answers yes (held) or no (rejected). */
function checkAnswerWait(session: Session, period: { day: number }, cmd: Record<string, unknown>): Rejection | Plan {
  const { world } = session, user = world.userClubId!
  if (typeof cmd.yes !== 'boolean') return reject('invalid-command')
  const n = Number.isInteger(cmd.negotiationId) ? negotiations(world).find((x) => x.id === cmd.negotiationId) : undefined
  if (!n || n.status !== 'open' || n.kind !== 'purchase' || n.sellerId !== user || n.waiting?.money !== 'ask') return reject('unknown-negotiation')
  return { plan: () => answerWait(session, n, cmd.yes as boolean, period.day).filter(usersOwn(world)) }
}

/**
 * WM-99: a negotiation command of the user's club (open-negotiation, counter, accept, walk-away) fails with the first reason
 * that applies, in WM-99's order; otherwise the plan that applies it. walk-away fails only on the first four, and it accepts
 * it on the other side's turn. As the seller
 * of a clone an AI club bids for (GQ-9), the user accepts the offer, counters with a fee or walks away (closed rejected).
 */
export function checkNegotiationCommand(session: Session, cmd: Record<string, unknown>): Rejection | Plan {
  const { world, derived } = session
  const user = world.userClubId!
  const p = windowPhase(world), period = talksPeriod(world)
  if (!period) return reject('window-closed')
  // between the windows, on a matchday, a renewal talks;
  // and so does a purchase, of a clone at a club; WM-92, WM-99: a free-agent signing opens on a matchday too
  // (a loan keeps its own check in checkLoan)
  const known = (id: unknown) => Number.isInteger(id) && Object.hasOwn(world.clones, id as number)
  if (!p && cmd.type === 'open-negotiation' && !known(cmd.cloneId)) return reject('window-closed')
  const deadline = p !== null && p.day === lastDay(p)
  if (cmd.type === 'open-negotiation') return checkOpen(session, user, deadline, cmd)
  if (cmd.type === 'settle-purchases') return checkSettlePurchases(session, period, deadline, cmd)
  if (cmd.type === 'answer-wait') return checkAnswerWait(session, period, cmd)
  const n = Number.isInteger(cmd.negotiationId)
    ? negotiations(world).find((x) => x.id === cmd.negotiationId && (x.buyerId === user || x.sellerId === user)) : undefined
  // outside a window only renewal, purchase, free-agent signing and pre-contract talks run: any other id is window-closed, as before
  if (!p && n?.kind !== 'renewal' && n?.kind !== 'purchase' && n?.kind !== 'pre-contract' && n?.kind !== 'free-agent') return reject('window-closed')
  if (!n) return reject('unknown-negotiation')
  const side = n.buyerId === user ? 'buyer' : 'seller'
  // WM-311: an `ask` money wait is answered by settle-purchases or answer-wait, never by accept, counter or walk-away
  if (n.status === 'open' && n.waiting?.money === 'ask' && (cmd.type === 'accept' || cmd.type === 'counter' || cmd.type === 'walk-away')) return reject('not-your-turn')
  // WM-99: a walk-away withdraws
  // the offer on the other side's turn too, but not a seller's once the fee is agreed (WM-93) nor a deal waiting for the
  // seller's replacement. WM-41: the buyer may walk away from a deal waiting for a free place in his own squad.
  // WM-311: and from a held money wait.
  const withdraws = cmd.type === 'walk-away' && ((n.waiting?.place !== undefined && side === 'buyer') || (n.waiting?.money === 'held' && side === 'buyer') || (!n.waiting && (side === 'buyer' || n.stage === 'fee')))
  if (n.status === 'open' && n.turn !== side && !withdraws) return reject('not-your-turn')
  if (n.status !== 'open') return reject('negotiation-closed')
  // WM-91: on the deadline day the user answers a negotiation at most 3 times; a walk-away is always open to him
  if (deadline && cmd.type !== 'walk-away' && answersLeft(n, user) === 0) return reject('deadline')
  const step = (): Step => {
    const memo = memoOf(session)
    return { session, deadline, day: period.day, memo, asking: askingPricesOf(session, memo), done: new Set() }
  }
  /** The user's answer, counted on the deadline day, and the AI party's at once. */
  const answer = (move: () => EngineEvent[]): Plan => ({
    plan: () => {
      if (deadline) (n.deadlineAnswers ??= { buyer: 0, other: 0 })[side === 'buyer' ? 'buyer' : 'other']++
      return atOnce(session, deadline, move(), n)
    },
  })
  // WM-271: a loan negotiation's commands: the owner accepts the offer, counters above it or walks away; the borrower
  // accepts the owner's counter, offers a higher share or walks away, its accept and counter checked like completion
  if (n.kind === 'loan') {
    const loan = n.loan!
    const shareOf = (): LoanShare | null => {
      const share = cmd.loanShare
      return (WM270.shares as readonly unknown[]).includes(share) && (share as number) > loan.offer ? share as LoanShare : null
    }
    if (side === 'seller') {
      if (cmd.type === 'walk-away') return { plan: () => close(n, 'rejected', p ? period.day : undefined) }
      if (cmd.type === 'accept') return answer(() => agreeLoan(step(), n, loan.offer))
      const share = shareOf()
      if (share === null) return reject('invalid-amount')
      return answer(() => {
        loan.counter = share
        n.turn = 'buyer'
        return [updated(n, 'countered')]
      })
    }
    if (cmd.type === 'walk-away') return { plan: () => close(n, 'walked-away', p ? period.day : undefined) }
    const share: LoanShare | null = cmd.type === 'accept' ? loan.counter : shareOf()
    if (share === null) return reject('invalid-amount')
    const why = loanCheck(world, n, share)
    if (why) return reject(why)
    if (cmd.type === 'accept') return answer(() => agreeLoan(step(), n, share))
    return answer(() => {
      if (loan.counter !== null && share >= loan.counter) return agreeLoan(step(), n, share)
      Object.assign(loan, { round: loan.round + 1, offer: share })
      n.turn = 'seller'
      return [updated(n, 'countered')]
    })
  }
  if (side === 'seller') {
    if (cmd.type === 'walk-away') return { plan: () => close(n, 'rejected', p ? period.day : undefined) }
    // WM-311: an accepted sale may bring the user money, so the money waits settle in the same command
    if (cmd.type === 'accept') return answer(() => [...agreeFee(step(), n, n.fee!.offerK, true), ...settlePlaces(session, period.day)])
    const feeK = cmd.feeK
    if (!inRange(feeK, WM99.fee)) return reject('invalid-amount')
    return answer(() => {
      Object.assign(n.fee!, { counterK: feeK, rivalK: rivalOf(world, n) })   // the rival's fee reaches the AI buyer
      n.turn = 'buyer'
      return [updated(n, 'countered')]
    })
  }
  if (cmd.type === 'walk-away') return { plan: () => close(n, 'walked-away', p ? period.day : undefined) }
  const agreedK = n.fee?.agreedK ?? 0
  // WM-311: a held deal's later commands skip the insufficient-budget check and the budget-below-0 end
  const checked = (wageK: number | null, feeK: number, plan: () => EngineEvent[]): Rejection | Plan => {
    if (n.held === true) return answer(plan)
    const why = dealCheck(world, derived, n, wageK, feeK)
    return why ? reject(why) : answer(plan)
  }
  // WM-311: accept with wait asks the seller to wait for the money when the fee is over available
  if (cmd.type === 'accept' && cmd.wait === true) {
    if (n.kind !== 'purchase') return reject('invalid-amount')
    const feeK = n.stage === 'fee' ? n.fee?.counterK ?? null : n.fee?.agreedK ?? null
    if (feeK === null || feeK <= availableK(world, n)) return reject('invalid-amount')
    return answer(() => {
      const st = step()
      const r = askSeller(session, n, period.day, st.memo)
      if (!r.yes) return r.events
      if (n.stage === 'fee') return [...r.events, ...agreeFee(st, n, feeK, true)]
      const t = n.terms!
      return [...r.events, ...completeDeal(session, n, t.askWageK, t.offerYears ?? t.demandYears, period.day)]
    })
  }
  if (cmd.type === 'counter') {
    if (n.stage === 'fee') {
      const feeK = cmd.feeK
      if (!inRange(feeK, WM99.fee)) return reject('invalid-amount')
      return checked(null, feeK, () => {
        Object.assign(n.fee!, { round: n.fee!.round + 1, offerK: feeK })
        n.turn = 'seller'
        return [updated(n, 'countered')]
      })
    }
    const { wageK, years } = cmd
    if (!inRange(wageK, WM99.wage)) return reject('invalid-amount')
    if (!inRange(years, WM99.years) || (n.kind === 'renewal' && !reachesContractEnd(world, world.clones[n.cloneId].contract!, years as number))) return reject('invalid-length')
    return checked(wageK, agreedK, () => {
      Object.assign(n.terms!, { round: n.terms!.round + 1, offerWageK: wageK, offerYears: years })
      n.turn = 'clone'
      return [updated(n, 'countered')]
    })
  }
  // accept: the seller's counter agrees the fee; the clone's ask completes the deal for the length last offered
  if (n.stage === 'fee') {
    const feeK = n.fee!.counterK!
    return checked(null, feeK, () => agreeFee(step(), n, feeK, true))
  }
  const t = n.terms!
  return checked(t.askWageK, agreedK, () => completeDeal(session, n, t.askWageK, t.offerYears ?? t.demandYears, period.day))
}
