// under each heading of Transfers (page 120) the deals with a fee come first, the highest fee first, and the deals with none after
// them, the highest wage first; equal sums the latest deal first. Each heading's first page holds its biggest deals and each More
// the next ones; the user's club's deals follow the same order. Run by transfers-order.test.ts and by
// specs/adapters/game-ui-deals.ts.
import assert from 'node:assert/strict'

import { TRANSFERS_PAGE, transferRows, type PageContext } from '../src/components/news-page.ts'
import type { CloneId, ClubId, ClubRowView, TransferItemView } from '../src/worker/protocol.ts'

const club = (clubId: number, name: string): ClubRowView => ({
  clubId, name, shortName: name, realName: null, league: 1, division: 1, heritage: 3, popularity: 3, primaryColour: '#123456', secondaryColour: '#ffffff',
})
const USER = 3
const c: PageContext = { clubs: [club(1, 'Northbay'), club(2, 'Eastvale'), club(3, 'Westmoor')], mode: 'clone', userClubId: USER }

type Kind = 'purchase' | 'pre-agreement' | 'free-agent' | 'renewal' | 'release' | 'expiry'
/** A deal of season 1 between clubs 1 and 2 (or `from` and `to`), with fee `feeK` and wage `wageK`. */
function deal(id: number, window: TransferItemView['window'], kind: Kind, feeK: number, wageK: number, from: number | null = 1, to: number | null = 2): TransferItemView {
  const fee = kind === 'purchase' || kind === 'pre-agreement'
  return {
    season: 1, window, day: 1, kind, cloneId: id as CloneId,
    fromClubId: (kind === 'free-agent' || kind === 'renewal' ? null : from) as ClubId | null,
    toClubId: (kind === 'release' || kind === 'expiry' ? null : to) as ClubId | null,
    feeK: fee ? feeK : 0, wageK, years: 3, fromName: null, toName: null,
    name: { firstName: `Ada${id}`, dnaCode: 'TST', generation: 1, dnaName: null, dnaPrimeYear: null },
    bidders: fee ? 1 : null, joins: kind === 'pre-agreement' ? { window: 'winter', season: 1 } : null, end: null, refusal: null, waits: null, nextSeason: false,
  }
}

/** The clone ids of the deals written under heading `head` (`own-head` or `window:<name>`), in the page's order. */
function under(rows: { key?: string }[], head: string): number[] {
  const keys = rows.map((r) => r.key ?? '')
  const at = keys.indexOf(head)
  assert.ok(at >= 0, `the heading ${head} is written`)
  const out: number[] = []
  for (const k of keys.slice(at + 1)) {
    if (k === 'own-head' || k.startsWith('window:')) break
    const m = /^deal:\d+-(\d+)$/.exec(k)
    if (m) out.push(Number(m[1]))
  }
  return out
}

/**
 * UI-670: a window's deals: five purchases and pre-agreements with fees, two of them equal, then five with none (free signings,
 * a renewal, a release, an expiry), two of their wages equal; written in the time order they were made.
 */
export function ui670(): void {
  const items = [
    deal(101, 'summer', 'purchase', 941, 20),
    deal(102, 'summer', 'purchase', 21_100, 90),
    deal(103, 'summer', 'free-agent', 0, 30),
    deal(104, 'summer', 'purchase', 5_000, 40),
    deal(105, 'summer', 'renewal', 0, 50),
    deal(106, 'summer', 'purchase', 5_000, 10),
    deal(107, 'summer', 'pre-agreement', 12_000, 60),
    deal(108, 'summer', 'free-agent', 0, 30),
    deal(109, 'summer', 'release', 0, 80),
    deal(110, 'summer', 'expiry', 0, 10),
  ]
  const page = transferRows({ ...c, userClubId: null }, items, TRANSFERS_PAGE)
  // the fees from the highest down, the later of two equal fees first; then the wages from the highest down, the later of two
  // equal wages first
  assert.deepEqual(under(page.rows, 'window:summer'), [102, 107, 106, 104, 101, 109, 105, 108, 103, 110])
  assert.equal(page.left, 0)
  assert.equal(page.more, 0)
}

/**
 * UI-671: 30 deals in the winter window and 60 purchases and 5 free signings in the summer window, every fee its own: the first open
 * writes the winter window's 25 biggest fees, then the summer window's 25; each More the next 25 of each in the same order, the
 * deals with no fee last.
 */
export function ui671(): void {
  const summer = Array.from({ length: 60 }, (_, i) => deal(200 + i, 'summer', 'purchase', ((i * 37) % 60 + 1) * 100, 20))
  const free = Array.from({ length: 5 }, (_, i) => deal(300 + i, 'summer', 'free-agent', 0, 10 + i))
  const winter = Array.from({ length: 30 }, (_, i) => deal(400 + i, 'winter', 'purchase', ((i * 7) % 30 + 1) * 150, 20))
  const items = [...summer.slice(0, 30), ...free, ...summer.slice(30), ...winter]
  const byFee = (ds: TransferItemView[]) => [...ds].sort((a, b) => b.feeK - a.feeK).map((d) => d.cloneId as number)
  const wholeSummer = [...byFee(summer), ...[...free].reverse().map((d) => d.cloneId as number)]
  const wholeWinter = byFee(winter)
  const keys = (shown: number) => transferRows({ ...c, userClubId: null }, items, shown).rows.map((r) => r.key ?? '')
  const first = transferRows({ ...c, userClubId: null }, items, TRANSFERS_PAGE)
  const heads = first.rows.map((r) => r.key ?? '').filter((k) => k.startsWith('window:'))
  assert.deepEqual(heads, ['window:winter', 'window:summer'], 'the latest window first')
  assert.deepEqual(under(first.rows, 'window:winter'), wholeWinter.slice(0, TRANSFERS_PAGE), 'the winter window\'s 25 biggest fees')
  assert.deepEqual(under(first.rows, 'window:summer'), wholeSummer.slice(0, TRANSFERS_PAGE), 'the summer window\'s 25 biggest fees')
  assert.equal(first.left, 5 + 40)
  assert.equal(first.more, 5 + 25)
  for (const shown of [2 * TRANSFERS_PAGE, 3 * TRANSFERS_PAGE]) {
    const rows = transferRows({ ...c, userClubId: null }, items, shown).rows
    assert.deepEqual(under(rows, 'window:winter'), wholeWinter.slice(0, shown), `${shown}: the winter window in the same order`)
    assert.deepEqual(under(rows, 'window:summer'), wholeSummer.slice(0, shown), `${shown}: the summer window in the same order, the free signings last`)
  }
  assert.equal(keys(3 * TRANSFERS_PAGE).filter((k) => /^deal:\d+-\d+$/.test(k)).length, items.length, 'every deal written once')
}

/**
 * UI-672: the user's club's deals in two windows (a sale, a purchase, a pre-agreement, a free signing, a renewal) between other
 * clubs' deals: under its own heading, before every window's bar, in the same order, and under no window's bar.
 */
export function ui672(): void {
  const items = [
    deal(501, 'summer', 'purchase', 700, 20),
    deal(502, 'summer', 'purchase', 300, 25, 1, USER),
    deal(503, 'summer', 'renewal', 0, 40, null, USER),
    deal(504, 'summer', 'purchase', 9_000, 60, USER, 2),
    deal(505, 'summer', 'free-agent', 0, 70, null, USER),
    deal(506, 'winter', 'purchase', 2_000, 20),
    deal(507, 'winter', 'pre-agreement', 4_500, 30, 2, USER),
  ]
  const page = transferRows(c, items, TRANSFERS_PAGE)
  const keys = page.rows.map((r) => r.key ?? '')
  assert.equal(keys.indexOf('own-head'), 1, 'a gap, then the heading of the user\'s club\'s deals')
  assert.deepEqual(under(page.rows, 'own-head'), [504, 507, 502, 505, 503])
  assert.ok(keys.indexOf('own-head') < keys.indexOf('window:winter'), 'before every window\'s bar')
  assert.deepEqual(under(page.rows, 'window:winter'), [506])
  assert.deepEqual(under(page.rows, 'window:summer'), [501])
}
