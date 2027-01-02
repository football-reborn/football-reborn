// WM-41, WM-99: the words and the lines of a deal that waits for a free place in the buyer's squad, on Market › Negotiations, the
// Home's news and the sheets, and the keys the sheets show in place of the old squad-full refusal.
import assert from 'node:assert/strict'
import test from 'node:test'

import { waitsParams } from '../src/app/offer.ts'
import { rowStatus, stageLine } from '../src/app/talk-lines.ts'
import { answerText, type PageContext } from '../src/components/news-page.ts'
import { en } from '../src/i18n/en.ts'
import type { AnswerView, NegotiationView } from '../src/worker/protocol.ts'

const BUYER = 7, SELLER = 4
const clubName = (id: number | null) => (id === BUYER ? 'Serdica Venerabilis' : id === SELLER ? 'Aurum Vetus' : '')
const fee = (offerK: number, counterK: number | null = null, agreedK: number | null = null) => ({ round: 1, offerK, counterK, agreedK, rivalK: null })
const waits = (role: 'M', place: boolean) => ({ role, window: 'summer' as const, season: 1, place })
const until = (role: 'M') => waitsParams({ role, window: 'summer', season: 1, place: true }).until

/** Copy read as a plain string, so this file typechecks before the keys the code step adds exist. */
const text = (key: string): string => (en as Record<string, string>)[key] ?? ''
const fill = (template: string, params: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

/** A talk for clone 1 between club 7, the buyer, and club 4, the seller; `side` the user's. */
function talk(side: 'buyer' | 'seller', over: Partial<NegotiationView> = {}): NegotiationView {
  return {
    negotiationId: 1, kind: 'purchase', cloneId: 1, name: null, buyerId: BUYER, sellerId: SELLER, side, stage: 'fee', turn: side, status: 'open',
    end: null, refusal: null, openedDay: 1, fee: fee(1700), terms: null, facts: null, otherBids: 0, deadlineAnswersLeft: null, otherAgreed: false, talking: 0, joins: null,
    waits: null, nextSeason: false, loaned: false, lentTo: null, ...over,
  }
}

const ctx = { clubs: [{ clubId: SELLER, name: 'Aurum Vetus', shortName: 'Aurum' }], mode: 'clone', userClubId: BUYER } as unknown as PageContext

const answer = (over: Partial<AnswerView> = {}): AnswerView => ({
  negotiationId: 1, kind: 'purchase', answer: 'waiting', end: null, refusal: null, cloneId: 1, name: null, sellerId: SELLER, feeK: 0,
  joins: null, waits: waits('M', true), share: null, nextSeason: false, ...over,
})

test('UI-3160: a wait for a place in the buyer\'s squad has its own buyer and seller lines, distinct from a seller\'s replacement wait', () => {
  const w = waits('M', true)
  assert.equal(text('negotiations.waits-place'), 'Agreed. Waits for a place in your squad, by {until}')
  assert.equal(text('negotiations.waits-place-theirs'), 'Agreed. Waits for a place in {club}’s squad, by {until}')
  assert.equal(stageLine(talk('buyer', { stage: 'terms', turn: 'clone', waits: w }), clubName), `Agreed. Waits for a place in your squad, by ${until('M')}`)
  assert.equal(stageLine(talk('seller', { stage: 'terms', turn: 'clone', waits: w }), clubName), `Agreed. Waits for a place in Serdica Venerabilis’s squad, by ${until('M')}`)

  const buyer = rowStatus(talk('buyer', { stage: 'terms', turn: 'clone', waits: w }), clubName)
  assert.deepEqual([buyer.state, buyer.text, buyer.moneyK], ['agreed', 'Agreed · waits for a place in your squad', null])
  const seller = rowStatus(talk('seller', { stage: 'terms', turn: 'clone', waits: w }), clubName)
  assert.deepEqual([seller.state, seller.text, seller.moneyK], ['agreed', 'Agreed · waits for a place in Serdica Venerabilis’s squad', null])

  // A wait for the seller's replacement keeps its own lines and its place flag is false.
  const replacement = waits('M', false)
  assert.equal(stageLine(talk('buyer', { stage: 'terms', turn: 'clone', waits: replacement }), clubName), `Agreed. Waits for Aurum Vetus to sign a replacement midfielder, by ${until('M')}`)
  assert.equal(stageLine(talk('seller', { stage: 'terms', turn: 'clone', waits: replacement }), clubName), `Agreed. The sale waits until you sign a replacement midfielder, by ${until('M')}`)
  assert.equal(rowStatus(talk('buyer', { stage: 'terms', turn: 'clone', waits: replacement }), clubName).text, 'Agreed · waits for Aurum Vetus to sign a replacement')
})

test('UI-3161: a news answer waiting for a place says the squad is full and names the last day, for a purchase and a loan', () => {
  const line = (name: string) => `${name} agrees terms. Your squad is full, so the move waits for a free place. By ${until('M')}, or the deal falls through.`
  assert.equal(answerText(ctx, answer())[0], line('the clone'))
  assert.equal(answerText(ctx, answer({ kind: 'loan', share: 25 }))[0], line('the clone'))
  // A seller's replacement wait keeps its own line.
  assert.equal(answerText(ctx, answer({ waits: waits('M', false) }))[0], `the clone agrees terms. The move waits until Aurum Vetus signs a midfielder, because the minimum is 6. By ${until('M')}, or the deal falls through and the clone stays.`)
})

test('UI-3162: the full-squad line, the withdraw-deal key and the place notice replace the old squad-full refusal', () => {
  assert.equal(text('deal.squad-full'), 'Your squad is full. An agreed deal waits until you have a free place.')
  assert.equal(text('terms.waits-place'), 'Deal agreed. Your squad is full, so {name} joins as soon as you have a free place. The last day is {until}. Otherwise the deal falls through.')
  assert.equal(text('terms.waits-place-theirs'), 'Deal agreed. {club}’s squad is full, so the move waits for a free place there. The last day is {until}. Otherwise the deal falls through.')
  assert.equal(text('terms.withdraw-deal'), 'Withdraw from the deal')
  assert.equal(text('home.place.title'), 'Your squad is full')
  assert.equal('deal.accept-refused.squad-full' in en, false)
  assert.equal(fill(text('terms.waits-place'), { name: 'Lorin VAX-1', until: until('M') }), `Deal agreed. Your squad is full, so Lorin VAX-1 joins as soon as you have a free place. The last day is ${until('M')}. Otherwise the deal falls through.`)
})
