// the newspaper's table before the season's first matchday and its issue numbers (NWS-038, NWS-039; F66, F55).
// One synthetic 20-club career is walked with the user's club under the AI rule from New Career through season 1, its summary,
// the rollover and the youth draft to season 2's matchday 3 (phase matchday, next 4). After every command the newspaper and
// newspaper-archive queries are read and the stored issues and issue-published events recorded; expected tables come from
// standings and season 1's record, and issue numbers from the archive, never from the issue builder.
// Run by news-g286.test.ts and by specs/adapters/news.ts.
import assert from 'node:assert/strict'

import {
  NEWS_CAPS, afterRollover, applyCommand, assertViewShape, createCareer, divisionOf, harnessAnswer, nextStep, passDeadline, runQuery, standings, todaysFriendly,
  type Command, type EngineEvent, type NewspaperArchiveView, type NewspaperIssueView, type NewspaperView, type Phase, type Session,
} from '../src/index.ts'
import { pack } from './codec-rows.ts'
import { testUser } from './synthetic-pack.ts'

const SEED = 'nws-g286'

type TableRow = { position: number; clubId: number; played: number; points: number }
type Regime = 'pre-season1' | 'active' | 'carryover'
interface PhaseInfo { kind: Phase['kind']; stage?: string; next?: number; day?: number }
interface IssueRef { issue: string; season: number; tag: string; number: number }
interface IssueQuery { season: number; tag: string; archiveNumber: number; queryNumber: number | null }

interface Checkpoint {
  what: string
  season: number
  phase: PhaseInfo
  regime: Regime
  // NWS-038: the newspaper view's table and the rows the spec expects
  view: { played: number | null; table: TableRow[]; tableSeason: number | null; hasTableSeason: boolean }
  expectedTableSeason: number | null
  expectedTable: TableRow[]
  // NWS-039: the archive, the view's latest issue, the stored records and the command's events
  pressCount: number
  archive: IssueRef[]
  viewIssue: IssueRef | null
  events: { season: number; number: number }[]
  lastRecordNumber: number | null
  draftRecordNumber: number | null
  countChanged: boolean
  issueQueries: IssueQuery[]
}

interface Walk {
  checkpoints: Checkpoint[]
  views: Partial<Record<Regime, NewspaperView & { tableSeason: number | null }>>
}

const phaseInfo = (p: Phase): PhaseInfo =>
  p.kind === 'season-end' ? { kind: p.kind, stage: p.stage.name }
  : p.kind === 'matchday' ? { kind: p.kind, next: p.next }
  : p.kind === 'summer-window' || p.kind === 'winter-window' ? { kind: p.kind, day: p.day }
  : { kind: p.kind }
const phaseText = (p: PhaseInfo): string => JSON.stringify(p)

/** The table the newspaper shows: the top and bottom three, and the user's club with the clubs directly above and below it. */
function expectedTableRows(rows: readonly { clubId: number; played: number; points: number }[], user: number | null): TableRow[] {
  const at = rows.findIndex((r) => r.clubId === user)
  return rows.flatMap((r, i) => (i < NEWS_CAPS.tableEdge || i >= rows.length - NEWS_CAPS.tableEdge || (at >= 0 && Math.abs(i - at) <= NEWS_CAPS.tableAround)
    ? [{ position: i + 1, clubId: r.clubId, played: r.played, points: r.points }] : []))
}

const issueRef = (i: { issue: string; season: number; tag: string; number: number }): IssueRef =>
  ({ issue: i.issue, season: i.season, tag: i.tag, number: i.number })

let walked: Walk | null = null

/** The career on seed nws-g286 from New Career to season 2's matchday 3, once per process. */
function walk(): Walk {
  if (walked) return walked
  const s = createCareer(pack, { seed: SEED, userClubId: pack.league.clubIds[0], ...testUser(pack) }) as Session
  s.harness = { userAi: true }
  const w = s.world
  const result: Walk = { checkpoints: [], views: {} }
  let pressCount = w.press?.issues.length ?? 0

  const record = (what: string, events: EngineEvent[]): void => {
    const user = w.userClubId
    const p = w.phase
    const view = runQuery(s, { type: 'newspaper' }) as NewspaperView & { tableSeason: number | null }
    const archive = runQuery(s, { type: 'newspaper-archive' }) as NewspaperArchiveView
    const season2Before = w.season === 2 && (
      (p.kind === 'season-end' && p.stage.name === 'youth-draft')
      || p.kind === 'summer-window'
      || (p.kind === 'matchday' && p.next === 1)
    )
    let regime: Regime
    let expectedTableSeason: number | null
    let expectedTable: TableRow[]
    if (season2Before) {
      regime = 'carryover'
      const rec = w.history.seasons.find((r) => r.season === 1)
      assert.ok(rec, `${what}: season 1 is in the record`)
      expectedTableSeason = 1
      expectedTable = expectedTableRows(rec.table.map((r) => ({ clubId: r.clubId, played: 38, points: r.points })), user)
    } else if (w.season === 1 && view.played === null) {
      regime = 'pre-season1'
      expectedTableSeason = null
      expectedTable = []
    } else {
      regime = 'active'
      assert.ok(view.played !== null, `${what}: season ${w.season} ${JSON.stringify(p)}: played is set`)
      assert.ok(user !== null, `${what}: the user has a club`)
      expectedTableSeason = w.season
      expectedTable = expectedTableRows(standings(w, view.played, divisionOf(w, user)), user)
    }
    if (!result.views[regime]) result.views[regime] = view

    const press = w.press?.issues ?? []
    const count = press.length
    const countChanged = count !== pressCount
    pressCount = count
    const currentArchive = archive.issues.filter((i) => i.season === w.season).map(issueRef)
    const issueQueries: IssueQuery[] = countChanged
      ? currentArchive.map((i) => {
        const res = runQuery(s, { type: 'newspaper-issue', season: i.season, tag: i.tag }) as NewspaperIssueView | { kind: 'query-rejected' }
        return { season: i.season, tag: i.tag, archiveNumber: i.number, queryNumber: 'issue' in res ? res.issue.number : null }
      })
      : []
    const draft = press.find((i) => i.key.kind === 'draft' && i.key.season === 1)

    result.checkpoints.push({
      what, season: w.season, phase: phaseInfo(p), regime,
      view: { played: view.played, table: view.table.map((r) => ({ ...r })), tableSeason: view.tableSeason, hasTableSeason: 'tableSeason' in view },
      expectedTableSeason, expectedTable,
      pressCount: count,
      archive: archive.issues.map(issueRef),
      viewIssue: view.issue ? issueRef(view.issue) : null,
      events: events.flatMap((e) => (e.type === 'issue-published' ? [{ season: e.season, number: e.number }] : [])),
      lastRecordNumber: press.at(-1)?.number ?? null,
      draftRecordNumber: draft?.number ?? null,
      countChanged, issueQueries,
    })
  }

  const apply = (cmd: Command): void => {
    const r = applyCommand(s, cmd)
    assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
    record(cmd.type, r.events)
  }

  for (let n = 0; !(w.season === 2 && w.phase.kind === 'matchday' && w.phase.next === 4); n++) {
    assert.ok(n < 5000, 'no stop in 5000 commands')
    if (w.phase.kind === 'season-end') {
      apply({ type: 'continue' })
      while (w.phase.kind === 'season-end') apply(harnessAnswer(s))
      afterRollover(s)
      record('afterRollover', [])
      continue
    }
    const step = nextStep(s, 'season-end')
    if ('stop' in step && step.stop !== 'decision') { if ((w.phase.kind as string) === 'season-end') continue; throw new Error(`stopped: ${step.stop}`) }
    if ('stop' in step && passDeadline(s)) { record('passDeadline', []); continue }
    const cmd = 'stop' in step ? harnessAnswer(s) : step
    if (cmd.type === 'advance-window-day' && todaysFriendly(w)) apply({ type: 'play-friendly' })
    apply(cmd)
  }
  return (walked = result)
}

/** NWS-038: the newspaper's table before matchday 1, through season 1, and season 1's final table before season 2's matchday 1. */
export function nws038(): void {
  const w = walk()
  let pre = 0, active = 0, carry = 0, youth = 0, summer = 0
  for (const c of w.checkpoints) {
    const ctx = `${c.what}: season ${c.season} ${phaseText(c.phase)}`
    assert.ok(c.view.hasTableSeason, `${ctx}: the view carries tableSeason`)
    if (c.regime === 'pre-season1') {
      pre++
      assert.deepEqual(c.view.table, [], `${ctx}: the table is empty before matchday 1`)
      assert.equal(c.view.tableSeason, null, `${ctx}: tableSeason is null before matchday 1`)
    } else if (c.regime === 'carryover') {
      carry++
      if (c.phase.kind === 'season-end' && c.phase.stage === 'youth-draft') youth++
      if (c.phase.kind === 'summer-window') summer++
      assert.equal(c.view.played, null, `${ctx}: played is null before season 2's matchday 1`)
      assert.equal(c.view.tableSeason, 1, `${ctx}: tableSeason is 1 before season 2's matchday 1`)
      assert.deepEqual(c.view.table, c.expectedTable, `${ctx}: the table is season 1's final table`)
      assert.ok(c.expectedTable.some((r) => r.points > 0), `${ctx}: season 1's final table has points`)
    } else {
      active++
      assert.equal(c.view.tableSeason, c.expectedTableSeason, `${ctx}: tableSeason is the season`)
      assert.deepEqual(c.view.table, c.expectedTable, `${ctx}: the table is the standings after the last matchday played`)
    }
  }
  assert.ok(pre > 0, `season 1 before matchday 1 was checked (${pre} points)`)
  assert.ok(active > 0, `a table from standings was checked (${active} points)`)
  assert.ok(carry > 0, `season 2 before matchday 1 was checked (${carry} points)`)
  assert.ok(youth > 0, `the youth draft was checked (${youth} points)`)
  assert.ok(summer > 0, `season 2's summer window was checked (${summer} points)`)
  for (const r of ['pre-season1', 'active', 'carryover'] as const) {
    const v = w.views[r]
    assert.ok(v, `a newspaper view in ${r}`)
    assertViewShape(v)
  }
}

/** NWS-039: the season's stored issues are numbered from 1, season 1's draft issue being issue 1. */
export function nws039(): void {
  const w = walk()
  const firstNumber = new Map<string, number>()
  let draftOne = 0, season2 = 0, draftRecord = 0
  for (const c of w.checkpoints) {
    const ctx = `${c.what}: season ${c.season} ${phaseText(c.phase)}`
    const n = c.pressCount
    const current = c.archive.filter((i) => i.season === c.season && i.issue !== 'review')
    const expected = Array.from({ length: n }, (_, k) => n - k)
    assert.deepEqual(current.map((i) => i.number), expected, `${ctx}: the archive lists the season's issues newest first numbered n…1`)
    for (const i of c.archive) if (i.issue === 'review') assert.equal(i.number, 0, `${ctx}: an archived review issue is numbered 0`)
    if (c.viewIssue) {
      if (c.viewIssue.issue === 'review') assert.equal(c.viewIssue.number, 0, `${ctx}: the view's review issue is numbered 0`)
      else assert.equal(c.viewIssue.number, n, `${ctx}: the view's latest issue is numbered n`)
    }
    for (const i of [...c.archive, ...(c.viewIssue ? [c.viewIssue] : [])]) {
      const key = `${i.season}/${i.tag}`
      const first = firstNumber.get(key)
      if (first === undefined) firstNumber.set(key, i.number)
      else assert.equal(i.number, first, `${ctx}: issue ${key} keeps the number it was first seen with`)
    }
    if (c.countChanged) {
      for (const q of c.issueQueries) {
        assert.equal(q.queryNumber, q.archiveNumber, `${ctx}: newspaper-issue ${q.season}/${q.tag} gives the archive's number`)
      }
    }
    for (const e of c.events) {
      assert.equal(e.number, c.lastRecordNumber, `${ctx}: issue-published carries the stored record's number`)
    }
    if (c.draftRecordNumber !== null) {
      draftRecord++
      assert.equal(c.draftRecordNumber, 0, `${ctx}: season 1's draft stored record is numbered 0`)
    }
    if (current.some((i) => i.season === 1 && i.tag === 'd0' && i.number === 1)) draftOne++
    if (c.season === 2 && current.length > 0) season2++
  }
  assert.ok(draftOne > 0, `season 1's draft issue was listed as number 1 (${draftOne} checkpoints)`)
  assert.ok(season2 > 0, `season 2's issues were checked (${season2} checkpoints)`)
  assert.ok(draftRecord > 0, `season 1's draft stored record was checked (${draftRecord} checkpoints)`)
}
