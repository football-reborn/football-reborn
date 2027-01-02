// UI-2872: the one-line status of a purchase's row in the Market's search, by state, from rowStatus.
import assert from 'node:assert/strict'

import { rowStatus, type RowState } from '../src/app/talk-lines.ts'
import { seasonK } from '../src/components/wage.ts'
import { formatMoney } from '../src/i18n/t.ts'
import type { NegotiationView } from '../src/worker/protocol.ts'

const BUYER = 7, SELLER = 4
const clubName = (id: number | null) => (id === BUYER ? 'Serdica Venerabilis' : id === SELLER ? 'Aurum Vetus' : '')
const money = (k: number): string => '₵' + formatMoney(k)
const fee = (offerK: number, counterK: number | null = null, agreedK: number | null = null) => ({ round: 1, offerK, counterK, agreedK, rivalK: null })

/** A talk for clone 1 between club 7, the buyer, and club 4, the seller; `side` the user's. */
function talk(side: 'buyer' | 'seller', over: Partial<NegotiationView> = {}): NegotiationView {
  return {
    negotiationId: 1, kind: 'purchase', cloneId: 1, name: null, buyerId: BUYER, sellerId: SELLER, side, stage: 'fee', turn: side, status: 'open',
    end: null, refusal: null, openedDay: 1, fee: fee(1700), terms: null, facts: null, otherBids: 0, deadlineAnswersLeft: null, otherAgreed: false, talking: 0, joins: null,
    waits: null, nextSeason: false, loaned: false, lentTo: null, ...over,
  }
}

type LoanView = NonNullable<NegotiationView['loan']>
const loan = (offer: LoanView['offer'], counter: LoanView['counter'] = null, agreed: LoanView['agreed'] = null): LoanView => ({ round: 1, offer, counter, agreed })
const terms = (askWageK: number): NonNullable<NegotiationView['terms']> =>
  ({ round: 1, demandWageK: askWageK, demandYears: 3, offerWageK: null, offerYears: null, askWageK })

/** UI-2872: rowStatus's exact text, state and moneyK for each state of a purchase's talks. */
export function ui2872(): void {
  const check = (name: string, n: NegotiationView, expected: { state: RowState; text: string; moneyK: number | null }): void => {
    const got = rowStatus(n, clubName, money)
    assert.equal(got.state, expected.state, `${name}: state`)
    assert.equal(got.text, expected.text, `${name}: text`)
    assert.equal(got.moneyK, expected.moneyK, `${name}: moneyK`)
  }

  check('fee offered, waiting for the seller', talk('buyer', { fee: fee(12000), turn: 'seller' }),
    { state: 'waiting', text: 'Offered ₵12.0M · waiting for their answer', moneyK: 12000 })
  check('the seller\'s counter', talk('buyer', { fee: fee(12000, 14000), turn: 'buyer' }),
    { state: 'counter', text: 'Their counter: ₵14.0M', moneyK: 14000 })
  check('loan asked, waiting for the seller', talk('buyer', { kind: 'loan', fee: null, loan: loan(25), turn: 'seller' }),
    { state: 'waiting', text: 'Loan asked · waiting for their answer', moneyK: null })
  check('the loan\'s counter', talk('buyer', { kind: 'loan', fee: null, loan: loan(25, 50), turn: 'buyer' }),
    { state: 'counter', text: 'Their counter: you pay 50% of his wage', moneyK: null })
  check('loan agreed, waiting for the clone', talk('seller', { kind: 'loan', fee: null, loan: loan(25, 50, 50), turn: 'clone' }),
    { state: 'agreed', text: 'Loan agreed: 50% of his wage', moneyK: null })
  check('personal terms waiting for the clone after a fee agreed',
    talk('buyer', { stage: 'terms', turn: 'clone', fee: fee(12000, null, 12000), terms: terms(100) }),
    { state: 'terms', text: 'Fee agreed · waiting for his answer', moneyK: null })
  check('personal terms waiting for a free agent', talk('buyer', { kind: 'free-agent', sellerId: null, fee: null, stage: 'terms', turn: 'clone', terms: terms(100) }),
    { state: 'terms', text: 'Waiting for his answer', moneyK: null })
  check('the clone\'s demand after a fee agreed',
    talk('buyer', { stage: 'terms', turn: 'buyer', fee: fee(12000, null, 12000), terms: terms(100) }),
    { state: 'terms', text: `Fee agreed · he asks ₵${formatMoney(seasonK(100))} a season`, moneyK: seasonK(100) })
  check('a free agent\'s demand', talk('buyer', { kind: 'free-agent', sellerId: null, fee: null, stage: 'terms', turn: 'buyer', terms: terms(100) }),
    { state: 'terms', text: `He asks ₵${formatMoney(seasonK(100))} a season`, moneyK: seasonK(100) })
  check('agreed, waiting for the seller\'s replacement',
    talk('buyer', { stage: 'terms', fee: fee(12000, null, 12000), terms: terms(100), waits: { role: 'D', window: 'winter', season: 1, place: false } }),
    { state: 'agreed', text: 'Agreed · waits for Aurum Vetus to sign a replacement', moneyK: null })
  check('ended by a rejection', talk('buyer', { status: 'closed', end: 'rejected' }),
    { state: 'refused', text: 'Refused: the offer was turned down', moneyK: null })
  check('ended by the clone\'s refusal', talk('buyer', { status: 'closed', end: 'refused' }),
    { state: 'refused', text: 'Refused: he refused to talk', moneyK: null })
  check('ended by the clone\'s refusal, with his reason', talk('buyer', { status: 'closed', end: 'refused', refusal: 'place' }),
    { state: 'refused', text: 'Refused: the player would not start at your club', moneyK: null })
  check('ended by the window\'s close', talk('buyer', { status: 'closed', end: 'deadline' }),
    { state: 'ended', text: 'Ended: the window closed first', moneyK: null })
}
