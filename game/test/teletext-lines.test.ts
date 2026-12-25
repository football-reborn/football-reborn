// the teletext pages' plain words and labels on the 40-column grid: ordinals, wrapped competition labels, clubs' whole names on
// wrapped score lines and on their own `:club` row, and the kick-off place and form rows.
import assert from 'node:assert/strict'
import test from 'node:test'

import { dealRows, mastheadRows, newsRows, reportRows, transfersHead, type PageContext } from '../src/components/news-page.ts'
import { COLS, compRow, rowText, type TtRow } from '../src/components/terminal.ts'
import { formatOrdinal } from '../src/i18n/t.ts'
import type { CloneId, ClubId, ClubRowView, MatchReportView, NewsIssueView, NewspaperView, TransferItemView } from '../src/worker/protocol.ts'

const club = (clubId: number, name: string, shortName: string): ClubRowView => ({
  clubId, name, shortName, realName: null, league: 1, division: 1, heritage: 3, popularity: 3, primaryColour: '#123456', secondaryColour: '#ffffff',
})
const name = (firstName: string, dnaCode: string) => ({ firstName, dnaCode, generation: 1, dnaName: null, dnaPrimeYear: null })
const text = (rows: TtRow[]) => rows.map((r) => rowText(r).trim())
const joined = (rows: TtRow[]) => rows.map((r) => rowText(r).trim()).join(' ').replace(/\s+/g, ' ')

const paper = (over: Partial<NewspaperView> = {}): NewspaperView => ({
  kind: 'newspaper', season: 1, league: 1, division: 1, played: null, kickoff: null, result: null, round: [], table: [], tableSeason: null,
  deals: [], ownDeals: [], injuries: [], negotiations: [], issue: null, contractsEnding: [], deadlineDay: null, friendlies: null,
  rumours: [], answers: [], report: null, lineupFills: [], ...over,
})

test('formatOrdinal gives 1st, 2nd, 3rd, 4th and the teens and hundreds their th', () => {
  assert.deepEqual(
    [1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(formatOrdinal),
    ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th'],
  )
})

test('compRow keeps a label that fits on one chip row and wraps a long one by words at 36, the round on the next row, nothing cut', () => {
  const long = compRow('league', 'Liga Prima Maris Nostri', 'Matchday 19', 'label')
  assert.equal(long.length, 2)
  assert.deepEqual(text(long), ['LIGA PRIMA MARIS NOSTRI', 'MATCHDAY 19'])
  assert.deepEqual(long.map((r) => r.key), ['label', 'label:1'])
  for (const r of long) {
    assert.equal([...rowText(r)].length, COLS, rowText(r))
    assert.equal(rowText(r).includes('…'), false, rowText(r))
  }
  const short = compRow('league', 'Liga Prima', 'Matchday 1', 'label')
  assert.equal(short.length, 1)
  assert.equal(rowText(short[0]).trim(), 'LIGA PRIMA · MATCHDAY 1')
  assert.equal(short[0].key, 'label')
  // a name longer than 36 wraps on its own rows, then the round: keys key, key:1, key:2
  const wider = compRow('international', 'Cupa Continentalis Insularum Aquilonis', 'Semi-final', 'cup')
  assert.ok(wider.length >= 3)
  assert.deepEqual(wider.map((r) => r.key), wider.map((_, i) => (i === 0 ? 'cup' : `cup:${i}`)))
  assert.equal(joined(wider).replace(/ /g, ' '), 'CUPA CONTINENTALIS INSULARUM AQUILONIS SEMI-FINAL')
  for (const r of wider) assert.equal(rowText(r).includes('…'), false, rowText(r))
})

test('reportRows puts a long club whole on its own :club row and keeps a short club on the row beside the minute', () => {
  const c: PageContext = {
    clubs: [club(1, 'Fanum Sancti Stephani Carbonis', 'FNU'), club(2, 'Nicaea Luminosa', 'NEA')], mode: 'clone', userClubId: 1,
  }
  const report: MatchReportView = {
    homeId: 1, awayId: 2, homeGoals: 1, awayGoals: 1,
    scorers: [
      { cloneId: 5, name: name('Ugo', 'ABC'), side: 'home', minute: 12, plus: 0, penalty: false, ownBy: null, ownName: null },
      { cloneId: 6, name: name('Ada', 'XYZ'), side: 'away', minute: 30, plus: 0, penalty: false, ownBy: null, ownName: null },
    ],
    cards: [], changes: [], injuries: [],
  }
  const rows = reportRows(c, report, 'result')
  for (const r of rows) assert.equal([...rowText(r)].length, COLS, rowText(r))
  const at = (key: string) => rows.find((r) => r.key === key)!
  assert.equal(rowText(at('result:goal:0')).trim(), "12' Ugo ABC")
  assert.equal(rowText(at('result:goal:0:club')).trim(), 'Fanum Sancti Stephani Carbonis')
  assert.equal(rows.some((r) => r.key === 'result:goal:1:club'), false)
  assert.match(rowText(at('result:goal:1')).trim(), /^30' Ada XYZ +Nicaea Luminosa$/)
})

test('a round result wraps both clubs\' whole names across rows with nothing cut', () => {
  const c: PageContext = {
    clubs: [club(1, 'Fanum Sancti Stephani Carbonis', 'FNU'), club(2, 'Nicaea Luminosa', 'NEA'), club(3, 'Tremonia Carbonum', 'TRC')],
    mode: 'clone', userClubId: 3,
  }
  const rows = newsRows(c, paper({ played: 1, round: [{ homeId: 1, awayId: 2, homeGoals: 2, awayGoals: 1, scorers: [] }] }), '')
  const score = rows.filter((r) => r.key === 'round-0' || (r.key ?? '').startsWith('round-0:'))
  assert.ok(score.length >= 2, 'the long score wraps')
  assert.deepEqual(score.map((r) => r.key), score.map((_, i) => (i === 0 ? 'round-0' : `round-0:${i}`)))
  assert.equal(joined(score), 'Fanum Sancti Stephani Carbonis 2–1 Nicaea Luminosa')
  for (const r of score) {
    assert.equal([...rowText(r)].length, COLS, rowText(r))
    assert.equal(rowText(r).includes('…'), false, rowText(r))
  }
})

test('the kick-off block gives each club\'s place and last results in words', () => {
  const c: PageContext = { clubs: [club(1, 'Northbay', 'NOR'), club(2, 'Eastvale', 'EAS')], mode: 'clone', userClubId: 1 }
  const kickoff: NonNullable<NewspaperView['kickoff']> = {
    matchday: 4, home: true, cup: null,
    own: { clubId: 1, position: 4, points: 9, played: 3, last: ['W', 'W', 'D'] },
    opponent: { clubId: 2, position: 11, points: 4, played: 3, last: ['L'] },
    ownMissing: [], opponentMissing: [],
  }
  const rows = newsRows(c, paper({ kickoff }), '')
  const at = (key: string) => rows.find((r) => r.key === key)
  assert.equal(rowText(at('kickoff:own')!).trim(), 'Northbay is 4th with 9 points')
  assert.equal(rowText(at('kickoff:own-form')!).trim(), 'Last 3 matches: 2 won, 1 drawn')
  assert.ok(at('kickoff:own-form')!.segments.some((s) => s.ink === 'muted'), 'the form row is muted')
  assert.equal(rowText(at('kickoff:opp')!).trim(), 'Eastvale is 11th with 4 points')
  assert.equal(rowText(at('kickoff:opp-form')!).trim(), 'Last match: lost')
  assert.equal(rowText(at('kickoff:out-none')!).trim(), 'No one injured or suspended')
  // one point and one win take the singular
  const one = newsRows(c, paper({ kickoff: {
    ...kickoff,
    own: { clubId: 1, position: 1, points: 1, played: 3, last: ['W'] },
    opponent: { clubId: 2, position: 2, points: 1, played: 3, last: ['D'] },
  } }), '')
  assert.equal(rowText(one.find((r) => r.key === 'kickoff:own')!).trim(), 'Northbay is 1st with 1 point')
  assert.equal(rowText(one.find((r) => r.key === 'kickoff:own-form')!).trim(), 'Last match: won')
  assert.equal(rowText(one.find((r) => r.key === 'kickoff:opp')!).trim(), 'Eastvale is 2nd with 1 point')
  assert.equal(rowText(one.find((r) => r.key === 'kickoff:opp-form')!).trim(), 'Last match: drawn')
  // the longest form row, 38 characters, fills its one row with nothing cut and nothing wrapped
  const longForm = newsRows(c, paper({ kickoff: {
    ...kickoff,
    own: { clubId: 1, position: 4, points: 12, played: 5, last: ['W', 'W', 'W', 'D', 'L'] },
  } }), '')
  const formRows = longForm.filter((r) => r.key === 'kickoff:own-form' || (r.key ?? '').startsWith('kickoff:own-form:'))
  assert.deepEqual(formRows.map((r) => r.key), ['kickoff:own-form'])
  assert.equal(rowText(formRows[0]).trim(), 'Last 5 matches: 3 won, 1 drawn, 1 lost')
  // a place row too long for its row wraps, its rows after the first keyed in order, with nothing cut
  const longPlace = newsRows({ ...c, clubs: [club(1, 'Fanum Sancti Stephani Carbonis', 'FNU'), club(2, 'Eastvale', 'EAS')] }, paper({ kickoff }), '')
  const placeRows = longPlace.filter((r) => r.key === 'kickoff:own' || (r.key ?? '').startsWith('kickoff:own:'))
  assert.deepEqual(placeRows.map((r) => r.key), ['kickoff:own', 'kickoff:own:1'])
  assert.equal(joined(placeRows), 'Fanum Sancti Stephani Carbonis is 4th with 9 points')
  for (const r of placeRows) assert.equal(rowText(r).includes('…'), false, rowText(r))
})

test('a deal names a club that has left the world by the name it carries, and its rows after the first are indented two columns', () => {
  const c: PageContext = { clubs: [club(1, 'Fanum Sancti Stephani Carbonis', 'FNU')], mode: 'clone', userClubId: null }
  const deal: TransferItemView = {
    season: 1, window: 'rollover', day: 1, kind: 'free-agent', cloneId: 5 as CloneId, fromClubId: 1 as ClubId, toClubId: 9 as ClubId,
    feeK: 0, wageK: 120, years: 2, fromName: 'Fanum Sancti Stephani Carbonis', toName: 'Nicaea Luminosa', name: name('Maximilianus', 'QWE'),
    bidders: null, joins: null, end: null, refusal: null, waits: null, nextSeason: false,
  }
  const rows = dealRows(c, deal, 'k')
  const dealPart = rows.filter((r) => r.key?.startsWith('deal:'))
  assert.match(rowText(dealPart[0]).trimEnd(), / free$/, 'the first row holds the fee column')
  assert.equal(joined(dealPart).replace(/ free\b/, ''), 'Maximilianus QWE joins Nicaea Luminosa from Fanum Sancti Stephani Carbonis')
  assert.equal(rows.some((r) => /\S {2,}\S/.test(rowText(r).trim().replace(/ {2,}free$/, ''))), false, 'no club left blank between two spaces')
  // the grid's first column is its margin, so a row's text starts at the second
  const [first, ...rest] = rows.map((r) => rowText(r))
  assert.match(first, /^ Maximilianus/)
  assert.ok(rest.length >= 2, 'the deal wraps and carries its terms row')
  for (const r of rest) assert.match(r, /^ {3}\S/, `indented two columns: "${r}"`)
  assert.equal(rows.at(-1)!.key, 'terms:k')
  assert.match(rowText(transfersHead()), / Fee ?$/)
})

test('every masthead names the paper alike: Home\'s gives the issue number or the season review after it, page 141 the paper alone', () => {
  const issue = (kind: 'window' | 'review') => ({ issue: kind, season: 1, tag: 's1', number: 12, window: 'summer', day: 1, matchday: null }) as unknown as NewsIssueView
  const band = (rows: TtRow[]) => rowText(rows.find((r) => r.key === 'masthead')!).trim().toUpperCase()
  assert.equal(band(mastheadRows('Mare Nostrum', issue('window'), false)), 'MARE NOSTRUM NEWS · ISSUE 12')
  assert.equal(band(mastheadRows('Mare Nostrum', issue('review'), false)), 'MARE NOSTRUM NEWS · SEASON REVIEW')
  assert.equal(band(mastheadRows('Mare Nostrum', issue('window'), true, false)), 'MARE NOSTRUM NEWS')
  assert.equal(band(mastheadRows('Mare Nostrum', issue('review'), true, false)), 'MARE NOSTRUM NEWS')
})
