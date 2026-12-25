// UI-2502: how an own goal names its author in the scorers' lines, the newspaper's match report and the commentary. The goals are
// hand-built, with fictional names only: a goal, two own goals of one author for the home side, one for the away side, and one own
// goal recorded with no author. Run by own-goal.test.ts and by specs/adapters/game-ui-matchpage.ts.
import assert from 'node:assert/strict'

import { reportRows, type PageContext } from '../src/components/news-page.ts'
import { scorerLines } from '../src/components/scorers.ts'
import { COLS, rowText } from '../src/components/terminal.ts'
import { createCommentary, type CommentaryCtx } from '../src/i18n/commentary.ts'
import type { CloneNameView, ClubRowView, GoalView, MatchEventView, MatchReportView } from '../src/worker/protocol.ts'

type FutureLine = { cloneId: number | null; name: CloneNameView | null; goals: number; own: boolean }

const name = (firstName: string, dnaCode: string): CloneNameView => ({ firstName, dnaCode, generation: 1, dnaName: null, dnaPrimeYear: null })

const club = (clubId: number, clubName: string, shortName: string): ClubRowView => ({
  clubId, name: clubName, shortName, realName: null, league: 1, division: 1, heritage: 3, popularity: 3, primaryColour: '#123456', secondaryColour: '#ffffff',
})

const c: PageContext = { clubs: [club(1, 'Fanum Sancti Stephani Carbonis', 'FNU'), club(2, 'Nicaea Luminosa', 'NEA')], mode: 'clone', userClubId: 1 }

const event = (over: Partial<MatchEventView>): MatchEventView => ({
  minute: 30, plus: 0, act: true, kind: 'keep', side: 'home', zone: 7, cloneId: 1, otherId: 2, toSide: 'home', toZone: 7,
  shooterId: null, makerId: null, keeperId: null, takerId: null, ownBy: null, setPiece: null, shot: null, freeKick: null, restart: null, injury: null, stop: null,
  woodwork: false, penalty: false, minutes: null, score: [0, 0], ratings: [], place: 0, delivery: null, cause: null, rebound: false,
  afterWoodwork: false, stats: [], freeKickZone: null, slide: false, mistake: null,
  counter: false, oneOnOne: null, rounded: null, mentality: [],   // the fields an own goal does not read
  ...over,
})
const ctx: CommentaryCtx = { teams: ['Roma Nova', 'Lugdunum'], name: (id) => (id === null ? null : `C${id}`) }

/** UI-2502: an own goal's author is named in the scorers' lines, the newspaper's match report and the commentary. */
export function ui2502(): void {
  const goals: GoalView[] = [
    { cloneId: 5, name: name('Ugo', 'ABC'), side: 'home', minute: 12, plus: 0, penalty: false, ownBy: null, ownName: null } as unknown as GoalView,
    { cloneId: null, name: null, side: 'home', minute: 30, plus: 0, penalty: false, ownBy: 25, ownName: name('Bo', 'XYZ') } as unknown as GoalView,
    { cloneId: null, name: null, side: 'home', minute: 60, plus: 0, penalty: false, ownBy: 25, ownName: name('Bo', 'XYZ') } as unknown as GoalView,
    { cloneId: null, name: null, side: 'away', minute: 45, plus: 3, penalty: false, ownBy: 12, ownName: name('Ivo', 'DEF') } as unknown as GoalView,
    { cloneId: null, name: null, side: 'away', minute: 80, plus: 0, penalty: false, ownBy: null, ownName: null } as unknown as GoalView,
  ]

  // The scorers' lines: each author once with his count and the own-goal mark; the old own goal still as a line of its own.
  const home = scorerLines(goals, 'home') as unknown as FutureLine[]
  assert.equal(home.length, 2, 'the home side has two scorer lines')
  assert.deepEqual([home[0].cloneId, home[0].name, home[0].goals, home[0].own], [5, name('Ugo', 'ABC'), 1, false], 'the home side\'s normal goal')
  assert.deepEqual([home[1].cloneId, home[1].name, home[1].goals, home[1].own], [25, name('Bo', 'XYZ'), 2, true], 'the home side\'s own-goal author')
  const away = scorerLines(goals, 'away') as unknown as FutureLine[]
  assert.equal(away.length, 2, 'the away side has two scorer lines')
  assert.deepEqual([away[0].cloneId, away[0].name, away[0].goals, away[0].own], [12, name('Ivo', 'DEF'), 1, true], 'the away side\'s own-goal author')
  assert.deepEqual([away[1].cloneId, away[1].name, away[1].goals, away[1].own], [null, null, 1, true], 'the old own goal with no author')

  // The newspaper's match report: each own goal's minute, author, (o.g.) and the club it counts for; the old own goal as Own goal.
  const report: MatchReportView = {
    homeId: 1, awayId: 2, homeGoals: 3, awayGoals: 2, scorers: goals,
    cards: [], changes: [], injuries: [],
  }
  const rows = reportRows(c, report, 'result')
  for (const row of rows) assert.equal([...rowText(row)].length, COLS, rowText(row))
  assert.deepEqual(rows.filter((row) => rowText(row).includes('…')).map((row) => row.key), [], 'no row of the report cuts its text with an ellipsis')
  const text = (key: string) => rowText(rows.find((row) => row.key === key)!).trim()
  assert.match(text('result:goal:0'), /^12' Ugo ABC$/)
  assert.equal(text('result:goal:0:club'), 'Fanum Sancti Stephani Carbonis')
  assert.match(text('result:goal:1'), /^30' Bo XYZ \(o\.g\.\)$/)
  assert.equal(text('result:goal:1:club'), 'Fanum Sancti Stephani Carbonis')
  assert.match(text('result:goal:2'), /^60' Bo XYZ \(o\.g\.\)$/)
  assert.equal(text('result:goal:2:club'), 'Fanum Sancti Stephani Carbonis')
  assert.match(text('result:goal:3'), /^45\+3' Ivo DEF \(o\.g\.\) +Nicaea Luminosa$/)
  assert.match(text('result:goal:4'), /^80' Own goal +Nicaea Luminosa$/)

  // The commentary: an own goal's line names its author and the clone who played the cross or the pass, and calls it no shot.
  const commentary = createCommentary('own-goal')
  const ownGoal = (makerId: number, shot: string): MatchEventView =>
    ({ ...event({ kind: 'own-goal', side: 'home', shooterId: null, makerId, shot }), ownBy: 25 } as unknown as MatchEventView)
  for (const [makerId, shot] of [[7, 'header'], [8, 'open']] as const) {
    const line = commentary.line([ownGoal(makerId, shot)], ctx)
    assert.ok(line.includes('C25'), `the own-goal line names the author: ${line}`)
    assert.ok(line.includes(`C${makerId}`), `the own-goal line names the maker: ${line}`)
    assert.ok(!line.includes('shot') && !line.includes('Shot'), `the own-goal line calls it no shot: ${line}`)
  }
}
