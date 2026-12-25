// the news of a lively market on page 100, from the newspaper view: the deadline day's deals, the biggest fee first, under their
// own bar, and a purchase that drew bids from two or more clubs saying how many; and the deadline day the dialogs name, on which
// the other side answers at once (WM-91).
import assert from 'node:assert/strict'
import test from 'node:test'

import { deadlineDay } from '../src/app/offer.ts'
import { dealText, leadRows, newsRows, type PageContext } from '../src/components/news-page.ts'
import { formatCredits, t } from '../src/i18n/t.ts'
import type { TtRow } from '../src/components/terminal.ts'
import { WINDOW_DAYS, type CloneId, type ClubId, type ClubRowView, type NewsIssueView, type NewspaperView, type TransferItemView } from '../src/worker/protocol.ts'

const club = (clubId: number, name: string): ClubRowView => ({
  clubId, name, shortName: name, realName: null, league: 1, division: 1, heritage: 3, popularity: 3, primaryColour: '#123456', secondaryColour: '#ffffff',
})
const c: PageContext = { clubs: [club(1, 'Northbay'), club(2, 'Eastvale'), club(3, 'Westmoor')], mode: 'clone', userClubId: 3 }
const deal = (cloneId: number, feeK: number, bidders: number | null): TransferItemView => ({
  season: 1, window: 'summer', day: WINDOW_DAYS.summer, kind: 'purchase', cloneId: cloneId as CloneId, fromClubId: 1 as ClubId, toClubId: 2 as ClubId, feeK, wageK: 20, years: 3,
  name: { firstName: `Ada${cloneId}`, dnaCode: 'TST', generation: 1, dnaName: null, dnaPrimeYear: null }, fromName: null, toName: null, bidders, joins: null, end: null, refusal: null, waits: null, nextSeason: false,
})
const paper = (deadline: NewspaperView['deadlineDay']): NewspaperView => ({
  kind: 'newspaper', season: 1, league: 1, division: 1, played: null, kickoff: null, result: null, round: [], table: [], tableSeason: null,
  deals: [], ownDeals: [], injuries: [], negotiations: [], issue: null, contractsEnding: [], deadlineDay: deadline, friendlies: null, rumours: [], answers: [], report: null, lineupFills: [],   // no rumours here
})
/** Each row's characters, the padding trimmed. */
const text = (rows: TtRow[]) => rows.map((r) => r.segments.map((x) => x.text).join('').trim())

test('the deadline day is the window\'s last day, summer and winter, and no other day', () => {
  assert.equal(deadlineDay({ name: 'summer-window', day: WINDOW_DAYS.summer, matchday: null }), true)
  assert.equal(deadlineDay({ name: 'summer-window', day: WINDOW_DAYS.summer - 1, matchday: null }), false)
  assert.equal(deadlineDay({ name: 'winter-window', day: WINDOW_DAYS.winter, matchday: null }), true)
  assert.equal(deadlineDay({ name: 'matchday', day: null, matchday: 1 }), false)
  assert.equal(deadlineDay(null), false)
})

test('page 100 has the deadline day\'s deals under their own bar, in the view\'s order, with the day\'s count', () => {
  const rows = text(newsRows(c, paper({ window: 'summer', count: 7, deals: [deal(10, 900, 1), deal(11, 400, 2)] }), ''))
  const bar = rows.findIndex((r) => r.toLowerCase() === t('news.deadline-day', { deals: t('news.n-deals', { count: 7 }) }).toLowerCase())
  assert.ok(bar >= 0, 'the deadline day\'s bar')
  assert.match(rows[bar + 1], /Ada10/)
  assert.match(rows[bar + 2], /Ada11/)
  assert.equal(text(newsRows(c, paper(null), '')).some((r) => r.toLowerCase().startsWith('deadline day')), false)
})

test('a purchase that drew bids from two or more clubs says how many; a purchase with one bidder says nothing of it', () => {
  const issue = (d: TransferItemView): NewsIssueView => ({
    issue: 'window', season: 1, tag: 's21', number: 21, window: 'summer', day: WINDOW_DAYS.summer, matchday: null,
    lead: { kind: 'transfer', key: `t${d.cloneId}`, case: 'purchase', item: d }, sections: [],
  })
  const three = text(leadRows(c, issue(deal(12, 700, 3)))).join(' ')
  assert.match(three, /3 clubs bid for/)
  const one = text(leadRows(c, issue(deal(13, 700, 1)))).join(' ')
  assert.doesNotMatch(one, /clubs bid for/)
})

test('a pre-agreement reads as the clone agreeing to join his new club in January or in the summer, the fee on the right', () => {
  const pre = (window: 'winter' | 'summer'): TransferItemView =>
    ({ ...deal(14, 650, 1), window: 'season', day: 6, kind: 'pre-agreement', joins: { window, season: window === 'winter' ? 1 : 2 } })
  const [winter, fee] = dealText(c, pre('winter'))
  assert.match(winter, /^Ada14 TST agrees to join Eastvale in January$/)
  assert.equal(fee, formatCredits(650))
  assert.match(dealText(c, pre('summer'))[0], /agrees to join Eastvale in the summer$/)
  // page 100 lists it among the season's deals
  const rows = text(newsRows(c, { ...paper(null), deals: [pre('winter')] }, '')).join(' ')
  // the fee on the first row, the month the clone joins in under it
  assert.match(rows, /Ada14 TST agrees to join +₵650k Eastvale in January/)
})

test('a pre-contract reads as the clone of his club signing with the buyer for next season, and his move at the rollover as joining from his club, both free', () => {
  const pre: TransferItemView = { ...deal(15, 0, null), window: 'winter', day: 3, kind: 'pre-contract', joins: { window: 'summer', season: 2 } }
  const [signed, right] = dealText(c, pre)
  assert.equal(signed, 'Ada15 TST of Northbay signs a pre-contract with Eastvale for next season')
  assert.equal(right, t('news.free'))
  const moved: TransferItemView = { ...deal(15, 0, null), season: 2, window: 'summer', day: 1, kind: 'free-agent' }
  assert.deepEqual(dealText(c, moved), ['Ada15 TST joins Eastvale from Northbay', t('news.free')])
  // a free agent with no club before keeps the line it had
  assert.doesNotMatch(dealText(c, { ...moved, fromClubId: null })[0], /from/)
})
