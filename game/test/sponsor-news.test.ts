// WM-239: the shirt sponsors in the game. The 48 names of docs/setting.md §11 in the engine's brand order, and the news item of the
// user's club's sponsor contract: its headline names the sponsor, the fee a season and the last season, renewal or new, and page
// 100 carries it among the notices on the 40-column grid (DEC-61). The engine's side is NWS-025 of specs/news.tsv.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { COLS } from '../src/components/terminal.ts'
import { homeIssueRows } from '../src/components/news-page.ts'
import { formatCredits } from '../src/i18n/t.ts'
import { SPONSOR_NAMES, sponsorName } from '../src/i18n/sponsors.ts'
import { itemText } from '../src/news/templates.ts'
import { applySponsorList } from '../src/sponsors/store.ts'
import type { ClubRowView, NewsIssueView, NewsItemView } from '../src/worker/protocol.ts'

const club: ClubRowView = {
  clubId: 7, name: 'Aquila Nova', shortName: 'AQN', realName: null, league: 0, division: 0, heritage: 100, popularity: 120, primaryColour: '#000000', secondaryColour: '#ffffff',
}
const ctx = { clubs: [club], mode: 'clone' as const, userClubId: 7 }
const item = (renewal: boolean): NewsItemView => ({ kind: 'sponsor', key: 'sponsor:7', case: renewal ? 'renewal' : 'new', clubId: 7, brand: 39, feeK: 4250, until: 4 })
const issue = (i: NewsItemView): NewsIssueView => ({
  issue: 'window', season: 2, tag: 's1', number: 1, window: 'summer', day: 1, matchday: null, lead: null, sections: [{ id: 'market', items: [i] }],
})

test('the 48 sponsor names are those of docs/setting.md §11, in its order', () => {
  const doc = readFileSync(new URL('../../docs/setting.md', import.meta.url), 'utf8')
  const listed = [...doc.matchAll(/(\d+) ([A-Z][A-Za-z ]+?)[;.]/g)].filter((m) => Number(m[1]) < 48).map((m) => [Number(m[1]), m[2]] as const)
  assert.equal(SPONSOR_NAMES.length, 48)
  assert.equal(new Set(SPONSOR_NAMES).size, 48)
  for (const [n, name] of listed.slice(-48)) assert.equal(SPONSOR_NAMES[n], name)
  assert.equal(sponsorName(48), '')
})

test('the sponsor item names the sponsor, the club, the fee a season and the last season, for a renewal and a new contract', () => {
  for (const renewal of [true, false]) {
    const i = item(renewal)
    const text = itemText(ctx, issue(i), i)!
    for (const part of ['Gelvantis Ice Haulers', 'Aquila Nova', `${formatCredits(4250)} a season`, 'season 4']) assert.ok(text.includes(part), `${text} lacks ${part}`)
    assert.match(text, renewal ? /again|stays|renews/ : /new|signs |takes/)
  }
})

test('page 100 carries the sponsor item among the notices, inside 40 columns', () => {
  const rows = homeIssueRows(ctx, issue(item(true)))
  const text = rows.map((r) => r.segments.map((s) => s.text).join('')).join('\n')
  assert.ok(text.includes('Gelvantis'), text)
  for (const r of rows) assert.ok([...r.segments.map((s) => s.text).join('')].length <= COLS)
})

test('a sponsor named in lower case keeps its case at the start of the item', () => {
  applySponsorList([{ slot: 39, name: 'lowcase.example', logo: null, link: 'https://lowcase.example/' }], {})
  try {
    for (const renewal of [true, false]) {
      const i = item(renewal)
      for (const season of [2, 3, 4, 5, 6, 7]) {
        const text = itemText(ctx, { ...issue(i), season }, i)!
        assert.ok(text.includes('lowcase.example'), text)
        assert.ok(!text.includes('Lowcase.example'), text)
      }
    }
  } finally {
    applySponsorList([], {})
  }
})
