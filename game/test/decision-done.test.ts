// the line an answer to a negotiation decision leaves where its card was (game/src/components/decision-done.ts), one case per
// branch with the command's events built by hand in the worker's EventView shape.
import assert from 'node:assert/strict'
import test from 'node:test'

import { decisionDone, type DecisionAnswer } from '../src/components/decision-done.ts'
import { formatDayMonth, formatMoney, summerDayDate, winterDayDate } from '../src/i18n/t.ts'
import type { CloneId, CloneNameView, ClubId, EventView, NegotiationView, TransferItemView } from '../src/worker/protocol.ts'

const NAME: CloneNameView = { firstName: 'Gaël', dnaCode: 'SJB', generation: 1, dnaName: null, dnaPrimeYear: null }
const nameText = (n: CloneNameView | null): string => (n ? `${n.firstName} ${n.dnaCode}` : '')
const clubText = (id: number | null): string => (id === 1 ? 'Home FC' : id === 2 ? 'Away FC' : '')
const moneyText = formatMoney
const clone = (id: number): CloneId => id as CloneId
const club = (id: number): ClubId => id as ClubId

const negotiation = (over: Partial<NegotiationView> = {}): NegotiationView => ({
  negotiationId: 7, kind: 'purchase', cloneId: clone(11), name: NAME, buyerId: club(2), sellerId: club(1),
  side: 'seller', stage: 'fee', turn: 'seller', status: 'open', end: null, refusal: null, openedDay: 1,
  fee: { round: 1, offerK: 5000, counterK: null, agreedK: null, rivalK: null },
  terms: null, facts: null, otherBids: 0, deadlineAnswersLeft: null, otherAgreed: false, talking: 0,
  joins: null, nextSeason: false, loaned: false, lentTo: null, waits: null, loan: null,
  ...over,
})

const transfer = (over: Partial<TransferItemView> = {}): EventView => ({
  type: 'transfer-news',
  reveal: 0,
  item: {
    season: 1, window: 'summer', day: 3, kind: 'purchase', cloneId: clone(11), fromClubId: club(1), toClubId: club(2),
    feeK: 5000, wageK: 60, years: 3, name: NAME, fromName: 'Home FC', toName: 'Away FC',
    bidders: 1, joins: null, end: null, refusal: null, waits: null, nextSeason: false,
    ...over,
  },
})

type UpdateStatus = Extract<EventView, { type: 'negotiation-updated' }>['status']
const updated = (status: UpdateStatus, negotiationId = 7): EventView => ({ type: 'negotiation-updated', negotiationId, status, reveal: 0, talk: null })

const line = (events: EventView[], answer: DecisionAnswer, n: NegotiationView | null = negotiation(), user = 1): string | null =>
  decisionDone(events, answer, n, user, nameText, clubText, moneyText)

test('a transfer-news item for the answered clone: a sale out, a signing in, a free agent, a pre-agreement, a renewal', () => {
  assert.equal(line([transfer({ kind: 'purchase', fromClubId: club(1), toClubId: club(2), feeK: 5000 })], 'accept'), 'Gaël SJB sold to Away FC for ₵5.0M')
  assert.equal(line([transfer({ kind: 'free-agent', fromClubId: club(1), toClubId: club(2), feeK: 0 })], 'accept'), 'Gaël SJB sold to Away FC for ₵0k')
  assert.equal(line([transfer({ kind: 'purchase', fromClubId: club(2), toClubId: club(1), feeK: 5000 })], 'accept'), 'Gaël SJB signed for ₵5.0M')
  assert.equal(line([transfer({ kind: 'free-agent', fromClubId: null, toClubId: club(1), feeK: 0 })], 'accept'), 'Gaël SJB signed')
  assert.equal(line([transfer({ kind: 'pre-agreement', fromClubId: club(1), toClubId: club(2), feeK: 5000 })], 'accept'), 'Deal agreed for Gaël SJB')
  const summer = formatDayMonth(summerDayDate(1, 1)), winter = formatDayMonth(winterDayDate(1, 1))
  assert.equal(line([transfer({ kind: 'pre-agreement', fromClubId: club(2), toClubId: club(1), feeK: 5000, joins: { window: 'summer', season: 1 } })], 'accept'), `Deal agreed for Gaël SJB, joins on ${summer}`)
  assert.equal(line([transfer({ kind: 'pre-contract', fromClubId: club(2), toClubId: club(1), feeK: 0, joins: { window: 'winter', season: 1 } })], 'accept'), `Deal agreed for Gaël SJB, joins on ${winter}`)
  assert.equal(line([transfer({ kind: 'pre-contract', fromClubId: club(1), toClubId: club(2), feeK: 0, joins: { window: 'winter', season: 1 } })], 'accept'), 'Deal agreed for Gaël SJB')
  assert.equal(line([transfer({ kind: 'pre-agreement', fromClubId: club(2), toClubId: club(1), feeK: 5000, joins: null })], 'accept'), 'Deal agreed for Gaël SJB')
  assert.equal(line([transfer({ kind: 'renewal', fromClubId: club(1), toClubId: club(1), feeK: 0 })], 'accept'), 'Gaël SJB renewed')
})

test('a transfer-news item for another clone or another kind does not name the line', () => {
  const other = transfer({ cloneId: clone(12) })
  const failed = transfer({ kind: 'fell-through', fromClubId: club(1), toClubId: club(2), feeK: 5000 })
  assert.equal(line([other], 'accept'), null)
  assert.equal(line([failed, updated('closed')], 'accept'), null)
})

test('else the answered negotiation update: fee agreed with the other side\'s last move, or a completed or waiting deal', () => {
  assert.equal(line([updated('agreed-fee')], 'accept', negotiation({ side: 'seller', fee: { round: 1, offerK: 5000, counterK: null, agreedK: null, rivalK: null } })), 'Fee agreed for Gaël SJB: ₵5.0M')
  assert.equal(line([updated('agreed-fee')], 'accept', negotiation({ side: 'buyer', buyerId: club(1), sellerId: club(2), fee: { round: 1, offerK: 4000, counterK: 4500, agreedK: null, rivalK: null } })), 'Fee agreed for Gaël SJB: ₵4.5M')
  assert.equal(line([updated('agreed-loan')], 'accept', negotiation({ kind: 'loan', side: 'seller', turn: 'clone', fee: null, loan: { round: 1, offer: 25, counter: null, agreed: 25 } })), 'Loan agreed for Gaël SJB to Away FC: he answers as the day ends')
  assert.equal(line([updated('completed')], 'accept'), 'Deal agreed for Gaël SJB')
  assert.equal(line([updated('waiting')], 'accept'), 'Deal agreed for Gaël SJB')
  // another negotiation's update is not this answer's
  assert.equal(line([updated('completed', 8)], 'accept'), null)
})

test('else a walk-away: an offer declined for a bid on the user\'s clone in the fee stage, else the talks ended', () => {
  assert.equal(line([updated('closed')], 'walk-away', negotiation({ side: 'seller', stage: 'fee' })), "You declined Away FC's offer for Gaël SJB")
  assert.equal(line([updated('closed')], 'walk-away', negotiation({ side: 'buyer', buyerId: club(1), sellerId: club(2), stage: 'fee' })), 'You ended the talks with Away FC for Gaël SJB')
  assert.equal(line([updated('closed')], 'walk-away', negotiation({ side: 'seller', stage: 'terms' })), 'You ended the talks with Away FC for Gaël SJB')
  assert.equal(line([updated('closed')], 'walk-away', negotiation({ kind: 'renewal', side: 'buyer', stage: 'terms' })), 'You ended the talks with Gaël SJB')
})

test('else decline-all says the offers were declined, and anything else leaves no line', () => {
  assert.equal(line([updated('closed')], 'decline-all', negotiation({ side: 'seller', stage: 'fee' })), 'You declined every offer for Gaël SJB')
  assert.equal(line([], 'decline-all'), 'You declined every offer for Gaël SJB')
  assert.equal(line([], 'accept'), null)
  assert.equal(line([updated('closed')], 'accept'), null)
  assert.equal(line([], 'walk-away', null), null)
})
