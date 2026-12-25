// the newspaper's match report on the 40-column grid. Each goal, sending-off and injury keeps its minute and its mark; its club's
// whole name stands on the row or on its `:club` row when the minute and the text do not fit beside it. The report lists the goals
// in the order scored, then the sendings-off and the injuries by minute; the yellow cards and the changes are the results page's.
import assert from 'node:assert/strict'
import test from 'node:test'

import { reportRows, type PageContext } from '../src/components/news-page.ts'
import { COLS, rowText } from '../src/components/terminal.ts'
import type { ClubRowView, MatchReportView } from '../src/worker/protocol.ts'

const club = (clubId: number, name: string, shortName: string): ClubRowView => ({
  clubId, name, shortName, realName: null, league: 1, division: 1, heritage: 3, popularity: 3, primaryColour: '#123456', secondaryColour: '#ffffff',
})
const c: PageContext = { clubs: [club(1, 'Fanum Sancti Stephani Carbonis', 'FNU'), club(2, 'Nicaea Luminosa', 'NEA')], mode: 'clone', userClubId: 1 }
const name = (firstName: string, dnaCode: string) => ({ firstName, dnaCode, generation: 1, dnaName: null, dnaPrimeYear: null })
const LONG = name('Maximilianus-Bartholomaeus', 'QWE')

const report: MatchReportView = {
  homeId: 1, awayId: 2, homeGoals: 2, awayGoals: 1,
  scorers: [
    { cloneId: 5, name: LONG, side: 'home', minute: 12, plus: 0, penalty: true, ownBy: null, ownName: null },
    { cloneId: null, name: null, side: 'away', minute: 45, plus: 3, penalty: false, ownBy: null, ownName: null },
    { cloneId: 6, name: name('Ugo', 'ABC'), side: 'home', minute: 90, plus: 4, penalty: false, ownBy: null, ownName: null },
  ],
  cards: [
    { cloneId: 8, name: LONG, side: 'away', kind: 'second-yellow', minute: 90, plus: 2 },
    { cloneId: 7, name: name('Ivo', 'DEF'), side: 'home', kind: 'yellow', minute: 30, plus: 0 },
  ],
  changes: [{ side: 'home', outId: 5, outName: LONG, inId: 9, inName: name('Bartholomaeus-Maximilianus', 'RTY'), minute: 88, plus: 0 }],
  injuries: [
    { cloneId: 10, name: name('Ivo', 'DEF'), side: 'home', matchdays: 3, minute: 70, plus: 0 },
    { cloneId: 11, name: LONG, side: 'away', matchdays: 1, minute: 45, plus: 1 },
  ],
}

test('each line of the report keeps its minute, its mark and its club whole on the 40-column grid, a long club on its own :club row; a yellow card and a change leave it', () => {
  const rows = reportRows(c, report, 'result')
  for (const r of rows) assert.equal([...rowText(r)].length, COLS, rowText(r))
  const text = (key: string) => rowText(rows.find((r) => r.key === key)!).trim()
  /** The rows of a report line's text (its key and numbered continuation keys, not its `:club` row), joined. */
  const textRows = (key: string) => rows.filter((r) => r.key === key || ((r.key ?? '').startsWith(`${key}:`) && /^\d+$/.test((r.key ?? '').slice(key.length + 1))))
  const joined = (key: string) => textRows(key).map((r) => rowText(r).trim()).join(' ')
  assert.match(text('result:home'), /^Fanum Sancti Stephani Carbonis +2$/)
  assert.equal(joined('result:goal:0'), "12' Maximilianus-Bartholomaeus QWE (pen)")
  assert.deepEqual(textRows('result:goal:0').map((r) => rowText(r).trim()), ["12' Maximilianus-Bartholomaeus QWE", '(pen)'])
  assert.equal(text('result:goal:0:club'), 'Fanum Sancti Stephani Carbonis')
  assert.match(text('result:goal:1'), /^45\+3' Own goal +Nicaea Luminosa$/)
  assert.equal(text('result:goal:2'), "90+4' Ugo ABC")
  assert.equal(text('result:goal:2:club'), 'Fanum Sancti Stephani Carbonis')
  // the sendings-off by minute, the yellow card left out; the mark stays whole and the long club takes its own row
  assert.equal(joined('result:card:0'), "90+2' Maximilianus-Bartholomaeus QWE · second yellow")
  assert.deepEqual(textRows('result:card:0').map((r) => rowText(r).trim()), ["90+2' Maximilianus-Bartholomaeus QWE", '· second yellow'])
  assert.equal(text('result:card:0:club'), 'Nicaea Luminosa')
  // the injuries by minute, each with its club, whole on the row or on its :club row
  assert.equal(text('result:injury:0'), "45+1' Maximilianus-Bartholomaeus QWE")
  assert.equal(text('result:injury:0:club'), 'Nicaea Luminosa')
  assert.equal(text('result:injury:1'), "70' Ivo DEF")
  assert.equal(text('result:injury:1:club'), 'Fanum Sancti Stephani Carbonis')
  // no row of the report cuts its text with an ellipsis
  assert.deepEqual(rows.filter((r) => rowText(r).includes('…')).map((r) => r.key), [])
  // the rows the page's reader names: the clubs, the goals, the sendings-off and the injuries with their heads; no change, no yellow card
  assert.deepEqual(rows.map((r) => r.key), [
    'result:home', 'result:away', 'result:goal:0', 'result:goal:0:1', 'result:goal:0:club', 'result:goal:1', 'result:goal:2', 'result:goal:2:club',
    'result:sent-off', 'result:card:0', 'result:card:0:1', 'result:card:0:club', 'result:injuries', 'result:injury:0', 'result:injury:0:club',
    'result:injury:1', 'result:injury:1:club',
  ])
  assert.equal(text('result:sent-off'), 'Sent off')
  assert.equal(text('result:injuries'), 'Injuries')
})

test('a match with no goal reads No goals under the clubs', () => {
  const rows = reportRows(c, { ...report, homeGoals: 0, awayGoals: 0, scorers: [], cards: [], changes: [], injuries: [] }, 'friendly')
  assert.deepEqual(rows.map((r) => r.key), ['friendly:home', 'friendly:away', 'friendly:no-goals'])
  assert.equal(rowText(rows[2]).trim(), 'No goals')
})
