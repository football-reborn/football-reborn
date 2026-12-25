// Transfers (page 120, P6): each window writes its first TRANSFERS_PAGE deals (by fee) and More the next ones. The "During the
// season" band holds the deals agreed on matchdays, so the first open of season 1's end on seed e2e-1, and More, write a bounded
// number of rows (P6).
import assert from 'node:assert/strict'
import test from 'node:test'

import { TRANSFERS_PAGE, byFee, byWindow, transferRows, type PageContext } from '../src/components/news-page.ts'
import type { CloneId, ClubId, ClubRowView, TransferItemView } from '../src/worker/protocol.ts'

const club = (clubId: number, name: string): ClubRowView => ({
  clubId, name, shortName: name, realName: null, league: 1, division: 1, heritage: 3, popularity: 3, primaryColour: '#123456', secondaryColour: '#ffffff',
})
const c: PageContext = { clubs: [club(1, 'Northbay'), club(2, 'Eastvale'), club(3, 'Westmoor')], mode: 'clone', userClubId: 3 }

let next = 0
/** A deal of season 1: a purchase from club 1 to club 2, a renewal at club 2, or a pre-agreement made on matchday `day`. */
const deal = (window: TransferItemView['window'], kind: 'purchase' | 'renewal' | 'pre-agreement', day: number): TransferItemView => {
  const cloneId = ++next
  return {
    season: 1, window, day, kind, cloneId: cloneId as CloneId, fromClubId: (kind === 'renewal' ? null : 1) as ClubId | null, toClubId: 2 as ClubId,
    feeK: kind === 'renewal' ? 0 : 650, wageK: 20, years: 3, fromName: null, toName: null,
    name: { firstName: `Ada${cloneId}`, dnaCode: 'TST', generation: 1, dnaName: null, dnaPrimeYear: null },
    bidders: kind === 'renewal' ? null : 1, joins: kind === 'pre-agreement' ? { window: day < 20 ? 'winter' : 'summer', season: day < 20 ? 1 : 2 } : null, end: null, refusal: null, waits: null, nextSeason: false,
  }
}
/** A window's deals, purchases and renewals alternating while both last. */
const windowDeals = (window: 'summer' | 'winter', purchases: number, renewals: number, day: number): TransferItemView[] => {
  const out: TransferItemView[] = []
  for (let i = 0; i < Math.max(purchases, renewals); i++) {
    if (i < purchases) out.push(deal(window, 'purchase', day))
    if (i < renewals) out.push(deal(window, 'renewal', day))
  }
  return out
}
const preAgreements = (n: number, from: number) => Array.from({ length: n }, (_, i) => deal('season', 'pre-agreement', from + (i % 18)))

/**
 * Season 1's items at its end on seed e2e-1 in time order, as `game/e2e/matchdays.spec.ts` reaches it: the summer window, the
 * matchdays to 19, the winter window, the matchdays after, where UI-178 renews one contract.
 */
const before = [...windowDeals('summer', 265, 185, 21), ...windowDeals('winter', 108, 53, 10), deal('season', 'renewal', 22)]
const g17e = [
  ...windowDeals('summer', 265, 185, 21), ...preAgreements(24, 1), ...windowDeals('winter', 147, 62, 10), ...preAgreements(18, 20),
  deal('season', 'renewal', 22),
]
/** The rows of 50 deals a window are the ceiling. */
const BEFORE_PAGE = 50

test('Transfers\' first open at the end of season 1 writes no more rows with the matchday deals than without them', () => {
  const was = transferRows(c, before, BEFORE_PAGE).rows.length
  const now = transferRows(c, g17e, TRANSFERS_PAGE).rows.length
  assert.ok(now <= was, `first open: ${now} rows, ${was} without the matchday deals`)
})

test('Transfers\' first tap of More at the end of season 1 writes no more rows with the matchday deals than without them', () => {
  const was = transferRows(c, before, 2 * BEFORE_PAGE).rows.length
  const now = transferRows(c, g17e, 2 * TRANSFERS_PAGE).rows.length
  assert.ok(now <= was, `after More: ${now} rows, ${was} without the matchday deals`)
})

test('the first open writes each window\'s first deal by fee under its bar, the latest window first, and More counts the rest', () => {
  const groups = byWindow(g17e)
  assert.deepEqual(groups.map((g) => g.window), ['season', 'winter', 'summer'])
  const page = transferRows(c, g17e, TRANSFERS_PAGE)
  const keys = new Set(page.rows.map((r) => r.key))
  for (const g of groups) {
    const { d, index } = [...g.items].sort(byFee)[0]
    assert.ok(keys.has(`deal:${index}-${d.cloneId}`), `${g.window}: its first deal by fee is written`)
  }
  const written = groups.reduce((n, g) => n + Math.min(TRANSFERS_PAGE, g.items.length), 0)
  assert.equal(page.left, g17e.length - written)
  assert.equal(page.more, groups.reduce((n, g) => n + Math.min(TRANSFERS_PAGE, Math.max(0, g.items.length - TRANSFERS_PAGE)), 0))
})

test('the deals in which the user\'s club is a party come first under their own heading, by fee, and under no window\'s bar', () => {
  const own = (d: TransferItemView, from: number | null, to: number): TransferItemView => ({ ...d, fromClubId: from as ClubId | null, toClubId: to as ClubId })
  const items = [
    ...windowDeals('summer', 40, 30, 21),
    own(deal('summer', 'purchase', 21), 1, 3), own(deal('summer', 'renewal', 21), null, 3),
    ...windowDeals('winter', 30, 10, 10),
    own(deal('winter', 'purchase', 10), 3, 2),
  ]
  // the two purchases by fee, equal, the later first; then the renewal, with no fee
  const ownIndex = [items.length - 1, 70, 71]
  const page = transferRows(c, items, TRANSFERS_PAGE)
  const keys = page.rows.map((r) => r.key ?? '')
  const head = keys.indexOf('own-head')
  assert.equal(head, 1, 'a gap, then the heading')
  // each own deal is its line and its terms row
  assert.deepEqual(ownIndex.map((i) => keys.indexOf(`deal:${i}-${items[i].cloneId}`)), [2, 4, 6])
  assert.equal(keys.indexOf('window:winter'), 9, 'a gap after the own deals, then the latest window')
  for (const i of ownIndex) assert.equal(keys.filter((k) => k === `deal:${i}-${items[i].cloneId}`).length, 1, 'written once')
  // More counts the other deals only
  const others = byWindow(items).map((g) => g.items.filter(({ d }) => d.fromClubId !== 3 && d.toClubId !== 3).length)
  assert.equal(page.left, others.reduce((n, k) => n + Math.max(0, k - TRANSFERS_PAGE), 0))
  // with no club of the user's, the page has no such heading
  assert.equal(transferRows({ ...c, userClubId: null }, items, TRANSFERS_PAGE).rows.some((r) => r.key === 'own-head'), false)
})
