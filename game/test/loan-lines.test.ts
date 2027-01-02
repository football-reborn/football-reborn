// the lines of a loan (app/talk-lines.ts and components/news-page.ts) from each side: who the talks are with, the shares offered
// and countered, a completed or refused loan, a loan's and a return's deal lines and an answer to a loan request. Each line is
// asserted against the catalogue key it was written from, with fictional clubs only.
import assert from 'node:assert/strict'
import test from 'node:test'

import { endLine, rowStatus, stageLine, talkLine } from '../src/app/talk-lines.ts'
import { answerText, dealText, type PageContext } from '../src/components/news-page.ts'
import { en } from '../src/i18n/en.ts'
import { t } from '../src/i18n/t.ts'
import type {
  AnswerView, CloneId, CloneNameView, ClubId, ClubRowView, NegotiationView, TransferItemView,
} from '../src/worker/protocol.ts'

const BUYER = 7, SELLER = 4
const clubName = (id: number | null) => (id === BUYER ? 'Serdica Venerabilis' : id === SELLER ? 'Aurum Vetus' : '')
const club = (clubId: number, name: string): ClubRowView => ({
  clubId, name, shortName: name, realName: null, league: 1, division: 1, heritage: 3, popularity: 3, primaryColour: '#123456', secondaryColour: '#ffffff',
})
const ctx: PageContext = { clubs: [club(BUYER, 'Serdica Venerabilis'), club(SELLER, 'Aurum Vetus')], mode: 'clone', userClubId: BUYER }
const cloneName: CloneNameView = { firstName: 'Lorin', dnaCode: 'VAX', generation: 1, dnaName: null, dnaPrimeYear: null }

/** A loan talk for clone 1 between club 7, the buyer, and club 4, the seller; `side` the user's. */
function loanTalk(side: 'buyer' | 'seller', over: Partial<NegotiationView> = {}): NegotiationView {
  return {
    negotiationId: 1, kind: 'loan', cloneId: 1, name: null, buyerId: BUYER, sellerId: SELLER, side, stage: 'fee', turn: side, status: 'open',
    end: null, refusal: null, openedDay: 1, fee: null, terms: null, facts: null, otherBids: 0, deadlineAnswersLeft: null, otherAgreed: false, talking: 0, joins: null,
    waits: null, nextSeason: false, loaned: false, lentTo: null, loan: { round: 1, offer: 25, counter: null, agreed: null }, ...over,
  }
}

/** The words of a template between its placeholders. */
const parts = (text: string) => text.split(/\{\w+\}/).map((s) => s.trim()).filter(Boolean)
/** Whether `line` was written from `key`'s template: each of its fixed words in it. */
const from = (line: string, key: keyof typeof en) => parts(en[key]).every((w) => line.includes(w))

/** The ended line's text, which throws when its key has no copy. */
const ended = (n: NegotiationView) => {
  const e = endLine(n, clubName)
  return t(e.key, { club: e.club, fee: e.feeK === null ? '' : String(e.feeK) })
}

test('a loan talk names the club from each side, and its share offered and countered', () => {
  const bought = talkLine(loanTalk('buyer'), 'Lorin VAX-1', clubName)
  assert.ok(from(bought, 'negotiations.loan-in'), bought)
  assert.equal(bought, 'Lorin VAX-1 on loan from Aurum Vetus')
  const sold = talkLine(loanTalk('seller'), 'Lorin VAX-1', clubName)
  assert.ok(from(sold, 'negotiations.loan-out'), sold)
  assert.equal(sold, 'Lorin VAX-1 on loan to Serdica Venerabilis')

  const offered = stageLine(loanTalk('buyer'), clubName)
  assert.ok(from(offered, 'negotiations.loan-offered'), offered)
  assert.equal(offered, 'Loan: you offered to pay 25%')
  const countered = stageLine(loanTalk('buyer', { loan: { round: 2, offer: 25, counter: 50, agreed: null } }), clubName)
  assert.ok(from(countered, 'negotiations.loan-countered'), countered)
  assert.equal(countered, 'Loan: you offered 25%, they ask 50%')

  const bid = stageLine(loanTalk('seller'), clubName)
  assert.ok(from(bid, 'negotiations.loan-bid'), bid)
  assert.equal(bid, 'Loan: Serdica Venerabilis offers to pay 25%')
  const bidCountered = stageLine(loanTalk('seller', { loan: { round: 2, offer: 25, counter: 50, agreed: null } }), clubName)
  assert.ok(from(bidCountered, 'negotiations.loan-bid-countered'), bidCountered)
  assert.equal(bidCountered, 'Loan: they offered 25%, you asked 50%')
})

test('an agreed loan reads as agreed from either side, and one waiting for a place keeps its waiting line', () => {
  for (const side of ['buyer', 'seller'] as const) {
    const agreed = loanTalk(side, { turn: 'clone', loan: { round: 2, offer: 25, counter: 50, agreed: 50 } })
    assert.equal(stageLine(agreed, clubName), 'Loan agreed: 50% of his wage. He answers as the day ends.')
    const row = rowStatus(agreed, clubName)
    assert.equal(row.state, 'agreed')
    assert.equal(row.text, 'Loan agreed: 50% of his wage')
    assert.equal(row.moneyK, null)
  }
  const waiting = loanTalk('seller', {
    turn: 'clone', waits: { role: 'D', window: 'summer', season: 1, place: true }, loan: { round: 2, offer: 25, counter: 50, agreed: 50 },
  })
  const row = rowStatus(waiting, clubName)
  assert.equal(row.state, 'waiting')
  assert.equal(row.text, 'Loan asked · waiting for their answer')
})

test('an ended loan reads from its own keys, from each side and for a refusal', () => {
  const doneBuyer = ended(loanTalk('buyer', { status: 'completed' }))
  assert.ok(from(doneBuyer, 'negotiations.end.loan-completed'), doneBuyer)
  assert.equal(doneBuyer, 'on loan to you until the end of the season')
  const doneSeller = ended(loanTalk('seller', { status: 'completed' }))
  assert.ok(from(doneSeller, 'negotiations.end-sale.loan-completed'), doneSeller)
  assert.equal(doneSeller, 'lent until the end of the season')

  const refusedBuyer = ended(loanTalk('buyer', { status: 'closed', end: 'refused' }))
  assert.ok(from(refusedBuyer, 'negotiations.end.loan-refused'), refusedBuyer)
  assert.equal(refusedBuyer, 'he refused the loan')
  const refusedSeller = ended(loanTalk('seller', { status: 'closed', end: 'refused' }))
  assert.ok(from(refusedSeller, 'negotiations.end.loan-refused'), refusedSeller)
  assert.equal(refusedSeller, 'he refused the loan')

  // other ends keep the existing keys
  const rejected = endLine(loanTalk('seller', { status: 'closed', end: 'rejected' }), clubName)
  assert.equal(rejected.key, 'negotiations.end-sale.rejected')
  const walked = endLine(loanTalk('buyer', { status: 'closed', end: 'walked-away' }), clubName)
  assert.equal(walked.key, 'negotiations.end.walked-away')
  // another club's deal ended the talk, a loan or a sale, worded from each side
  for (const end of ['lent', 'sold'] as const) {
    assert.equal(endLine(loanTalk('buyer', { status: 'closed', end }), clubName).key, `negotiations.end.${end}`)
    assert.equal(endLine(loanTalk('seller', { status: 'closed', end }), clubName).key, `negotiations.end-sale.${end}`)
  }
})

test('a loan and a loan return write their deal lines, with nothing in the fee\'s column', () => {
  const deal = (kind: 'loan' | 'loan-return'): TransferItemView => ({
    season: 1, window: 'summer', day: 1, kind, cloneId: 1 as CloneId, fromClubId: SELLER as ClubId, toClubId: BUYER as ClubId,
    feeK: 0, wageK: 20, years: 0, share: 50, name: cloneName, fromName: null, toName: null, bidders: null, joins: null, end: null, refusal: null, waits: null, nextSeason: false,
  })
  const [loan, loanRight] = dealText(ctx, deal('loan'))
  assert.ok(from(loan, 'news.deal.loan'), loan)
  assert.equal(loan, 'Lorin VAX joins Serdica Venerabilis on loan from Aurum Vetus')
  assert.equal(loanRight, '')

  const [back, backRight] = dealText(ctx, deal('loan-return'))
  assert.ok(from(back, 'news.deal.loan-return'), back)
  assert.equal(back, 'Lorin VAX returns to Serdica Venerabilis from Aurum Vetus')
  assert.equal(backRight, '')
})

test('an answer to a loan writes its completed and rejected lines, with the agreed share on the right', () => {
  const answer = (over: Partial<AnswerView>): AnswerView => ({
    negotiationId: 1, kind: 'loan', answer: 'completed', end: null, refusal: null, cloneId: 1, name: cloneName, sellerId: SELLER as ClubId,
    feeK: 0, joins: null, waits: null, nextSeason: false, share: 50, ...over,
  })
  const [done, doneRight] = answerText(ctx, answer({ answer: 'completed', share: 75 }))
  assert.ok(from(done, 'news.answer.completed.loan'), done)
  assert.equal(done, 'Lorin VAX joins you on loan from Aurum Vetus for the rest of the season')
  assert.equal(doneRight, '75%')
  assert.equal(doneRight, t('loan.percent', { share: 75 }))

  const [rejected, rejectedRight] = answerText(ctx, answer({ answer: 'ended', end: 'rejected' }))
  assert.ok(from(rejected, 'news.answer.rejected-loan'), rejected)
  assert.equal(rejected, 'Aurum Vetus turns down your loan request for Lorin VAX and ends the talks')
  assert.equal(rejectedRight, '')
  for (const end of ['lent', 'sold'] as const) assert.ok(from(answerText(ctx, answer({ answer: 'ended', end }))[0], `news.answer.end.${end}`), end)
})
