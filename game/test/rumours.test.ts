// WM-246 to printing the AI clubs' talks as rumours: page 100's rumours, from the newspaper view: a band of their own after the
// deals, each rumour a report with a singular verb after the club, wrapped on the 40-column grid with its rows after the first
// indented, the clone named through the name switch (DEC-25), and no band on a day with none.
import assert from 'node:assert/strict'
import test from 'node:test'

import { newsRows, rumourLines, type PageContext } from '../src/components/news-page.ts'
import { en } from '../src/i18n/en.ts'
import { t } from '../src/i18n/t.ts'
import type { TtRow } from '../src/components/terminal.ts'
import type { ClubRowView, NewspaperView, RumourView, TransferItemView } from '../src/worker/protocol.ts'

const club = (clubId: number, name: string, realName: string | null = null): ClubRowView => ({
  clubId, name, shortName: name.slice(0, 3).toUpperCase(), realName, league: 1, division: 1, heritage: 3, popularity: 3, primaryColour: '#123456', secondaryColour: '#ffffff',
})
const c: PageContext = { clubs: [club(1, 'Northbay Athletic', 'Real North'), club(2, 'Eastvale United'), club(3, 'Westmoor')], mode: 'clone', userClubId: 3 }
const name = { firstName: 'Ada', dnaCode: 'TST', generation: 1, dnaName: 'Ada Legend', dnaPrimeYear: 1990 }
const rumour = (cloneId: number, buyerId: number, sellerId: number): RumourView => ({ cloneId, name, buyerId, sellerId })
const deal: TransferItemView = {
  season: 1, window: 'summer', day: 3, kind: 'purchase', cloneId: 90 as TransferItemView['cloneId'], fromClubId: 1 as TransferItemView['fromClubId'],
  toClubId: 2 as TransferItemView['toClubId'], feeK: 500, wageK: 20, years: 3, name, fromName: null, toName: null, bidders: 1, joins: null, end: null, refusal: null, waits: null, nextSeason: false,
}
const paper = (rumours: RumourView[]): NewspaperView => ({
  kind: 'newspaper', season: 1, league: 1, division: 1, played: null, kickoff: null, result: null, round: [], table: [], tableSeason: null,
  deals: [deal], ownDeals: [], injuries: [], negotiations: [], issue: null, contractsEnding: [], deadlineDay: null, friendlies: null, rumours, answers: [], report: null, lineupFills: [],
})
const text = (rows: TtRow[]) => rows.map((r) => r.segments.map((x) => x.text).join('').trim())
const variants = Object.keys(en).filter((k) => /^news\.rumour\.\d+$/.test(k))

test('every rumour template is a report with a singular verb after the club', () => {
  assert.ok(variants.length >= 2)
  for (const k of variants) {
    const s = en[k as keyof typeof en]
    assert.match(s, /^\{buyer\} is /, `${k}: a singular verb after the club`)
    for (const p of ['{buyer}', '{seller}', '{name}']) assert.ok(s.includes(p), `${k} names ${p}`)
  }
})

test("the rumours follow the deals under their own band, each wrapped on the grid and keyed by clone and club", () => {
  const rows = newsRows(c, paper([rumour(11, 1, 2), rumour(12, 2, 3)]), 'intro')
  const lines = text(rows)
  const market = lines.indexOf(t('news.market').toUpperCase()), band = lines.indexOf(t('news.rumours').toUpperCase())
  assert.ok(market >= 0 && band > market, 'the Rumours band comes after the Market band')
  const keys = rows.map((r) => r.key ?? '')
  assert.ok(keys.includes('rumour:11-1') && keys.includes('rumour:12-2'))
  for (const r of rows) for (const s of r.segments) assert.ok(s.text.length <= 40, `a row of ${s.text.length} columns`)
  // a rumour's rows after its first are indented two columns, so each rumour's start shows
  const body = (r: TtRow) => r.segments.map((x) => x.text).join('').slice(1)
  const first = rows.filter((r) => /^rumour:\d+-\d+$/.test(r.key ?? '')), more = rows.filter((r) => /^rumour:\d+-\d+:\d+$/.test(r.key ?? ''))
  assert.ok(more.length > 0, 'a rumour wraps')
  assert.ok(first.every((r) => !body(r).startsWith(' ')) && more.every((r) => /^  \S/.test(body(r))))
  // the second rumour names the user's club as the seller, so it is inked as his
  assert.ok(rows.filter((r) => r.key?.startsWith('rumour:12-2')).every((r) => r.segments.some((s) => s.ink === 'own')))
})

test("a rumour names the clubs as Tables does and the clone through the switch; the template holds for the pair", () => {
  const joined = (mode: PageContext['mode']) => text(rumourLines({ ...c, mode }, 1, rumour(11, 1, 2))).join(' ')
  const clones = joined('clone')
  assert.ok(clones.includes('Northbay Athletic') && clones.includes('Eastvale United') && clones.includes('Ada TST'), clones)
  const legends = joined('dna')
  assert.ok(legends.includes('Real North') && legends.includes('Ada Legend'), legends)
  assert.equal(joined('clone'), clones, 'the same pair reads the same on every render')
  // over many pairs every template is used
  const used = new Set<string>()
  for (let id = 1; id <= 60; id++) used.add(text(rumourLines(c, 1, rumour(id, 1, 2))).join(' ').split(' Ada ')[0])
  assert.equal(used.size, variants.length)
})

test('no band on a day without rumours', () => {
  assert.equal(text(newsRows(c, paper([]), 'intro')).includes(t('news.rumours').toUpperCase()), false)
})
