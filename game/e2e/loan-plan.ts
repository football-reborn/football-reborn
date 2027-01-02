// the loan career of the e2e spec (loans.spec.ts), played in Node with the game's own engine and pack. On summer-window day 1 the
// user lists a bench clone for loan and asks another club's loan-listed clone on loan at 0%; the owner's counter is accepted on day
// 2; on a later day an AI club offers to take the listed clone on loan below 100%, the user counters with the next share and the
// loan completes on the day after. The plan is found on a copy of the e2e career, never hard-coded.
import {
  applyCommand, pendingDecisions, type CloneId, type Command, type Negotiation, type Session,
} from '../../packages/engine/src/index.ts'
import { runQuery } from '../../packages/engine/src/queries.ts'
import { copyOf, e2eCareer } from './one-sale.ts'

/** The plan the spec replays: the user's club, the clone listed and the clone asked on loan, the owner's counter, the day the
 *  AI club's offer for the listed clone is open, the borrower club, its offer, the user's counter and the day the loan completes. */
export interface LoanPlan {
  user: number
  listed: number
  ask: number
  owner: number
  counter: number
  offerDay: number
  borrower: number
  offer: number
  mine: number
  doneDay: number
}

/**
 * Walks away from every reply waiting for the user and signs the emergency fill, as the spec's `settle` does through
 * answerDecisions with nothing kept: the user's own talks stay open only while they wait for the other club.
 */
function settleAll(s: Session): void {
  for (let i = 0; i < 50; i++) {
    const ds = pendingDecisions(s)
    const walk = ds.find((d) => d.kind === 'negotiation-reply')
    if (walk && walk.kind === 'negotiation-reply') {
      applyCommand(s, { type: 'walk-away', negotiationId: walk.negotiationId } as Command)
      continue
    }
    if (ds.some((d) => d.kind === 'squad-short')) {
      applyCommand(s, { type: 'auto-sign-emergency' } as Command)
      continue
    }
    return
  }
}

const SHARES = [0, 25, 50, 75, 100] as const

export function loanPlan(seed: string): LoanPlan {
  const { s: base } = e2eCareer(seed)
  const w0 = base.world
  const user = w0.userClubId!
  const starters = new Set(w0.clubs[user].lineup?.starters ?? [])
  const bench = Object.values(w0.clones)
    .filter((c) => c.clubId === user && !starters.has(c.id) && !c.contract?.academy)
    .sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)
  const market = runQuery(base, { type: 'market', filter: {} })
  if (market.kind !== 'market') throw new Error(`seed ${seed}: market query rejected: ${JSON.stringify(market)}`)
  // Search lists the clones within the budget less the fees committed first, each part by value from the highest
  const room = market.counters ? market.counters.budgetK - market.counters.committedK : Infinity
  const over = (k: number): number => (k <= room ? 0 : 1)
  const asks = market.rows
    .filter((r) => r.loanListed === true && r.clubId !== null)
    .sort((a, b) => over(a.marketValueK) - over(b.marketValueK) || b.marketValueK - a.marketValueK || a.cloneId - b.cloneId)
    .slice(0, 20)
  const tried: string[] = []
  // the loan-listed rows outside, so the first row the market lists is the plan's ask whenever a bench clone can be lent with it
  // (UI-1100 needs it first under the loan-listed filter)
  for (const row of asks) {
    for (const c of bench) {
      const ask = row.cloneId, owner = row.clubId!
      const s = copyOf(base), w = s.world
      const listed = applyCommand(s, { type: 'set-loan-listed', cloneId: c.id as CloneId, listed: true } as Command)
      if (!listed.ok) { tried.push(`${c.id}/${ask}: set-loan-listed ${listed.rejection.code}`); continue }
      const opened = applyCommand(s, { type: 'open-negotiation', cloneId: ask as CloneId, loanShare: 0 } as Command)
      if (!opened.ok) { tried.push(`${c.id}/${ask}: open-negotiation ${opened.rejection.code}`); continue }
      settleAll(s)
      const day1 = applyCommand(s, { type: 'advance-window-day' } as Command)
      if (!day1.ok) { tried.push(`${c.id}/${ask}: day 1 ${day1.rejection.code}`); continue }
      // day 2: the owner's counter to the user's ask, accepted first
      const askNeg = (w.market?.negotiations ?? []).find((n) => n.kind === 'loan' && n.buyerId === user && n.cloneId === ask && n.status === 'open')
      if (!askNeg || askNeg.turn !== 'buyer' || !askNeg.loan || askNeg.loan.counter === null) {
        tried.push(`${c.id}/${ask}: day 2 no owner counter`)
        continue
      }
      const counter = askNeg.loan.counter
      const accepted = applyCommand(s, { type: 'accept', negotiationId: askNeg.id } as Command)
      if (!accepted.ok || askNeg.status !== 'completed') {
        tried.push(`${c.id}/${ask}: day 2 accept ${accepted.ok ? `${askNeg.status}/${askNeg.end}` : accepted.rejection.code}`)
        continue
      }
      // the rest of day 2's replies walked away from, an offer for the listed clone among them, as the spec's settle does
      settleAll(s)
      // the offer is read on the Home of the day it comes, before that day's other replies are answered; a day with two loan
      // offers for him would give the spec two decisions for one clone, so it is no plan
      const offersOf = (): Negotiation[] => (w.market?.negotiations ?? []).filter((n) =>
        n.kind === 'loan' && n.cloneId === c.id && n.sellerId === user && n.buyerId !== user && n.status === 'open' && n.turn === 'seller')
      let offerNeg: Negotiation | undefined
      let offerDay = 2
      while (offerDay < 7) {
        const adv = applyCommand(s, { type: 'advance-window-day' } as Command)
        if (!adv.ok || w.phase.kind !== 'summer-window') break
        offerDay = w.phase.day
        const offers = offersOf()
        if (offers.length > 0) { offerNeg = offers.length === 1 && offers[0].loan && offers[0].loan.offer < 100 ? offers[0] : undefined; break }
        settleAll(s)
      }
      if (!offerNeg || !offerNeg.loan) { tried.push(`${c.id}/${ask}: no single loan offer below 100% for ${c.id} by day 7`); continue }
      const offer = offerNeg.loan.offer
      const mine = SHARES.find((x) => x > offer)
      if (mine === undefined) { tried.push(`${c.id}/${ask}: no higher share than ${offer}`); continue }
      const countered = applyCommand(s, { type: 'counter', negotiationId: offerNeg.id, loanShare: mine } as Command)
      if (!countered.ok) { tried.push(`${c.id}/${ask}: counter ${countered.rejection.code}`); continue }
      settleAll(s)
      // WM-271: the borrower accepts the user's counter on the next day and the loan stays agreed (`loan.agreed`) for the clone's
      // answer, which comes before the next day's step or as the deadline day closes
      let doneDay = offerDay
      for (let i = 0; i < 4 && offerNeg.status === 'open'; i++) {
        const done = applyCommand(s, { type: 'advance-window-day' } as Command)
        if (!done.ok) break
        settleAll(s)
        doneDay = w.phase.kind === 'summer-window' ? w.phase.day : doneDay + 1
      }
      if (offerNeg.status !== 'completed') {
        tried.push(`${c.id}/${ask}: offer end ${offerNeg.status}/${offerNeg.end}`)
        continue
      }
      return {
        user, listed: c.id, ask, owner, counter, offerDay, borrower: offerNeg.buyerId, offer, mine, doneDay,
      }
    }
  }
  throw new Error(`loanPlan: no loan plan on seed ${seed} among ${bench.length} bench clones and ${asks.length} loan-listed clones; tried:\n${tried.join('\n')}`)
}

if (process.argv[1] === import.meta.filename) console.log(JSON.stringify(loanPlan(process.argv[2] ?? 'e2e-1')))
