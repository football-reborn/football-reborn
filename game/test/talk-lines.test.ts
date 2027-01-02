// UI-477, UI-478: the lines of a talk's card on Market › Negotiations (app/talk-lines.ts), read from the user's side. On a sale the
// fee line names the buying club as the bidder, and a countered fee says the club offered and the user asked; no line of a sale,
// open or ended, says "you offered" or speaks of the buyer's budget or squad as the user's. A purchase keeps its lines.
import assert from 'node:assert/strict'
import test from 'node:test'

import { endLine, refusalWhy, rowStatus, stageLine, talkLine, talkingLine } from '../src/app/talk-lines.ts'
import { en } from '../src/i18n/en.ts'
import { formatCredits, formatMoney, t } from '../src/i18n/t.ts'
import type { NegotiationView } from '../src/worker/protocol.ts'

const BUYER = 7, SELLER = 4
const clubName = (id: number | null) => (id === BUYER ? 'Serdica Venerabilis' : id === SELLER ? 'Aurum Vetus' : '')
const fee = (offerK: number, counterK: number | null = null, agreedK: number | null = null) => ({ round: 1, offerK, counterK, agreedK, rivalK: null })

/** A talk for clone 1 between club 7, the buyer, and club 4, the seller; `side` the user's. */
function talk(side: 'buyer' | 'seller', over: Partial<NegotiationView> = {}): NegotiationView {
  return {
    negotiationId: 1, kind: 'purchase', cloneId: 1, name: null, buyerId: BUYER, sellerId: SELLER, side, stage: 'fee', turn: side, status: 'open',
    end: null, refusal: null, openedDay: 1, fee: fee(1700), terms: null, facts: null, otherBids: 0, deadlineAnswersLeft: null, otherAgreed: false, talking: 0, joins: null,
    waits: null, nextSeason: false, loaned: false, lentTo: null, ...over,
  }
}

/** The words of a template between its placeholders. */
const parts = (text: string) => text.split(/\{\w+\}/).map((s) => s.trim()).filter(Boolean)
/** Whether `line` was written from `key`'s template: each of its fixed words in it. */
const from = (line: string, key: keyof typeof en) => parts(en[key]).every((w) => line.includes(w))

test('UI-477: a club\'s bid for the user\'s clone names the club as the bidder, before and after the user\'s counter', () => {
  assert.equal(stageLine(talk('seller'), clubName), `Fee: Serdica Venerabilis offers ${formatCredits(1700)}`)
  assert.equal(stageLine(talk('seller', { fee: fee(1700, 2400), turn: 'buyer' }), clubName), `Fee: they offered ${formatCredits(1700)}, you asked ${formatCredits(2400)}`)
  // the club's raised bid after the user's ask: its new offer beside the ask
  assert.equal(stageLine(talk('seller', { fee: fee(2100, 2400) }), clubName), `Fee: they offered ${formatCredits(2100)}, you asked ${formatCredits(2400)}`)
  assert.equal(talkLine(talk('seller'), 'Lorin VAX-1', clubName), 'Lorin VAX-1 to Serdica Venerabilis')
  // the user's purchase keeps its lines
  assert.equal(stageLine(talk('buyer'), clubName), `Fee: you offered ${formatCredits(1700)}`)
  assert.equal(stageLine(talk('buyer', { fee: fee(1700, 2400) }), clubName), `Fee: ${formatCredits(1700)} offered, ${formatCredits(2400)} asked`)
})

test('UI-478: no line of a sale, open or ended, is written from the buyer\'s side', () => {
  const terms = { round: 1, demandWageK: 50, demandYears: 3, offerWageK: 45, offerYears: 3, askWageK: 50 }
  const open = [
    talk('seller'), talk('seller', { fee: fee(1700, 2400), turn: 'buyer' }),
    talk('seller', { stage: 'terms', turn: 'clone', fee: fee(2400, 2400, 2400), terms }),
    talk('seller', { stage: 'terms', turn: 'buyer', fee: fee(2400, 2400, 2400), terms: { ...terms, offerWageK: null, offerYears: null } }),
    talk('seller', { stage: 'terms', turn: 'clone', waits: { role: 'M', window: 'summer', season: 1, place: false } }),
  ]
  const ends: Partial<NegotiationView>[] = [
    { status: 'completed' }, { status: 'completed', joins: { window: 'winter', season: 1 } },
    ...(['rejected', 'refused', 'terms', 'walked-away', 'deadline', 'budget-negative', 'insufficient-budget', 'squad-full', 'seller-minimum', 'outbid',
      'no-replacement'] as const).map((end) => ({ status: 'closed' as const, end })),
    { status: 'closed', end: 'insufficient-budget', fee: null },
  ]
  const lines = [
    ...open.flatMap((n) => [talkLine(n, 'Lorin VAX-1', clubName), stageLine(n, clubName)]),
    ...ends.map((over) => { const e = endLine(talk('seller', over), clubName); return t(e.key, { club: e.club, fee: e.feeK === null ? '' : formatMoney(e.feeK) }) }),
  ]
  // the buyer's lines: his own offer, his budget or squad as "the", the seller's minimum as another club's, the clone joining
  const buyers: (keyof typeof en)[] = [
    'negotiations.fee-offered', 'negotiations.end.budget-negative', 'negotiations.end.insufficient-budget', 'negotiations.end.squad-full',
    'negotiations.end.seller-minimum', 'negotiations.end.outbid', 'negotiations.end.completed', 'negotiations.end.pre-agreed.winter',
    'negotiations.end.taken-over', 'negotiations.waits',
  ]
  for (const line of lines) {
    assert.ok(!/\byou offered\b/i.test(line), `"${line}" says you offered`)
    for (const key of buyers) assert.ok(!from(line, key), `"${line}" is the buyer's ${key}`)
  }
  // the ended sale's reasons name the buying club where they speak of its budget or squad
  const reason = (over: Partial<NegotiationView>) => { const e = endLine(talk('seller', over), clubName); return t(e.key, { club: e.club, fee: e.feeK === null ? '' : formatMoney(e.feeK) }) }
  assert.equal(reason({ status: 'closed', end: 'squad-full' }), 'Serdica Venerabilis’s squad was full')
  assert.equal(reason({ status: 'closed', end: 'insufficient-budget', fee: fee(1700, 2400, null) }), `the fee of ${formatMoney(2400)} was above Serdica Venerabilis’s budget`)
  assert.equal(reason({ status: 'completed', joins: { window: 'summer', season: 2 } }), 'agreed; leaves in the summer window')
  assert.equal(reason({ status: 'completed' }), 'sold')
  // who ended a bid: the user on his own turn; after his counter either side may have
  assert.equal(reason({ status: 'closed', end: 'rejected' }), 'you said no')
  assert.equal(reason({ status: 'closed', end: 'rejected', turn: 'buyer', fee: fee(1700, 2400) }), 'no agreement on the fee')
  assert.equal(reason({ status: 'closed', end: 'walked-away' }), 'Serdica Venerabilis ended the talks')
  // a purchase keeps its reasons
  const bought = (over: Partial<NegotiationView>) => { const e = endLine(talk('buyer', over), clubName); return t(e.key, { club: e.club, fee: e.feeK === null ? '' : formatMoney(e.feeK) }) }
  assert.equal(bought({ status: 'closed', end: 'squad-full' }), en['negotiations.end.squad-full'])
  assert.equal(bought({ status: 'closed', end: 'no-replacement' }), 'Aurum Vetus signed no replacement by the last day, so the deal fell through')
  assert.equal(bought({ status: 'completed', joins: { window: 'winter', season: 1 } }), en['negotiations.end.pre-agreed.winter'])
})

test('a sale in personal terms says the club the clone is talking to, and an ended one reads its own reason', () => {
  const terms = { round: 1, demandWageK: 50, demandYears: 3, offerWageK: 45, offerYears: 3, askWageK: 50 }
  const inTerms = talk('seller', { stage: 'terms', fee: fee(2400, 2400, 2400), terms })
  assert.equal(talkingLine(inTerms, clubName), 'Fee agreed: he is talking to Serdica Venerabilis')
  assert.equal(talkingLine(talk('seller'), clubName), null)
  assert.equal(talkingLine({ ...inTerms, waits: { role: 'M', window: 'summer', season: 1, place: false } }, clubName), null)
  assert.equal(talkingLine(talk('buyer', { stage: 'terms', fee: fee(2400, 2400, 2400), terms }), clubName), null)
  assert.equal(endLine(talk('seller', { status: 'closed', end: 'chose-other' }), clubName).key, 'negotiations.end.chose-other')
})

test('an offered and an asked wage that differ never read the same', () => {
  const line = (offerWageK: number, askWageK: number) => stageLine(talk('buyer', { stage: 'terms', terms: { offerWageK, askWageK } as NegotiationView['terms'] }), clubName)
  assert.equal(line(150, 151), 'Personal terms: ₵5.70M a season offered, he asks ₵5.74M a season')
  assert.equal(line(150, 160), 'Personal terms: ₵5.7M a season offered, he asks ₵6.1M a season')
  assert.equal(line(150, 150), 'Personal terms: ₵5.7M a season offered, he asks ₵5.7M a season')
})

test('a renewal refused for his place reads its own reason on the row and in refusalWhy, never the purchase wording', () => {
  const closed = talk('buyer', { kind: 'renewal', status: 'closed', end: 'refused', refusal: 'place' })
  assert.equal(refusalWhy(closed, clubName), en['negotiations.end.renewal-refused-place'])
  assert.equal(rowStatus(closed, clubName).text, t('market.status.refused', { reason: en['negotiations.end.renewal-refused-place'] }))
  const other = talk('buyer', { kind: 'renewal', status: 'closed', end: 'refused', refusal: 'wage' })
  assert.equal(refusalWhy(other, clubName), en['negotiations.end.refused-why'].replace('{reason}', en['news.answer.refused.wage']))
})
