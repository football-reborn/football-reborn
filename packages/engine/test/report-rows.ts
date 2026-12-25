// Engine rows of MAT-132: the match report's record (report.ts). A matchday keeps the record of every fixture of the user's
// division, simulated or followed, from kick-off to its end; the record tells the result the matchday stored; reading it leaves the
// session as it was; the next matchday replaces the records, and a fixture of another division has none. FRI-017: a friendly day gives
// each friendly of the user's league a report, played again from the day's copy to the result the day wrote; the user's own friendly
// keeps its record past its day, the others do not.
// MAT-132 runs from report.test.ts and specs/adapters/match-user.ts, FRI-017 from specs/adapters/friendly.ts (the four-league world).
import assert from 'node:assert/strict'

import {
  applyCommand, buildPackIndex, createCareer, pendingDecisions, runQuery, worldHash,
  type Command, type FriendlyResultView, type MatchdayResultView, type MatchRecordView, type ResultFixtureView, type Session,
} from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const FRIENDLY = 14   // runtime-design §5.3: the friendlies' competition
const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
function ok(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : r.rejection.code}`)
  return r.events
}
function career(): Session {
  const s = createCareer(pack, { seed: 'g16as', userClubId: pack.league.clubIds[2], ...testUser(pack) }) as Session
  ok(s, { type: 'auto-complete-draft' })
  return s
}
/** The next window day, each negotiation's reply walked away from. */
function nextDay(s: Session): void {
  for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
  ok(s, { type: 'advance-window-day' })
}
/** The report of match (`competition`, `fixture`) against its stored result `f`: the score, kick-off to the end, the same scorers. */
function checkReport(s: Session, f: Pick<ResultFixtureView, 'homeGoals' | 'awayGoals' | 'scorers'>, competition: number, fixture: number): void {
  const r = runQuery(s, { type: 'match-record', competition, fixture }) as MatchRecordView
  assert.equal(r.kind, 'match-record', `${competition}/${fixture}: ${JSON.stringify(r)}`)
  assert.deepEqual([r.result.homeGoals, r.result.awayGoals], [f.homeGoals, f.awayGoals])
  const v = r.record
  assert.equal(v.from, 0)
  assert.deepEqual(v.score, [f.homeGoals, f.awayGoals], `${competition}/${fixture}: the record ends on the stored score`)
  assert.ok(v.minute >= 90 && v.stop === null)
  assert.ok(v.events.length > 0 && v.events[0].minute <= 1, 'the record opens at kick-off')
  assert.ok(v.statKeys.length > 0 && v.events.some((e) => e.stats.length === 2), 'the record carries the statistics')
  // every scorer of the record against the stored scorers (an own goal names no scorer)
  const told = v.events.filter((e) => e.act && e.kind === 'goal').map((e) => e.shooterId ?? e.cloneId).sort()
  assert.deepEqual(told, f.scorers.flatMap((g) => (g.cloneId === null ? [] : [g.cloneId])).sort(), `${competition}/${fixture}: the record's scorers are the stored ones`)
}

/** Each fixture of the matchday's result in the user's division: its report tells its score and its scorers, and changes nothing. */
function checkMatchday(s: Session, matchday: number): void {
  const division = s.world.divisions.findIndex((d) => d.clubIds.includes(s.world.userClubId!))
  const day = runQuery(s, { type: 'matchday-result', division, matchday }) as MatchdayResultView
  assert.equal(day.fixtures.length, s.world.divisions[division].clubIds.length / 2)
  const before = [worldHash(s.world), s.journal.length, s.version]
  for (const f of day.fixtures) {
    assert.ok(f.report, `fixture ${f.fixture}: its report opens`)
    assert.equal(f.competition, division)
    checkReport(s, f, f.competition, f.fixture)
  }
  assert.deepEqual([worldHash(s.world), s.journal.length, s.version], before, 'reading the reports changes nothing')
}

/**
 * FRI-017 on a session at a friendly day before the user's friendly (the four-league world: the synthetic one draws no friendlies):
 * once it is played, his friendly and each friendly of the day in his league open their report; the next day his own still reports
 * true with the same record, while the others do not.
 */
export function friendlyReports(s: Session, next: () => void): void {
  const today = (s.world.phase as { day: number }).day
  const listed = runQuery(s, { type: 'friendly-result', day: today }) as FriendlyResultView
  assert.equal(listed.results.length, 0, 'nothing played before the user\'s friendly')
  ok(s, { type: 'play-friendly' })
  const fr = runQuery(s, { type: 'friendly-result', day: today }) as FriendlyResultView
  assert.ok(fr.own && fr.own.report && fr.own.competition === FRIENDLY, 'the user\'s friendly opens its report')
  checkReport(s, fr.own, FRIENDLY, fr.own.fixture)
  assert.ok(fr.results.length > 1)
  const before = [worldHash(s.world), s.journal.length, s.version]
  for (const r of fr.results) {
    assert.ok(r.report, `friendly ${r.index}: its report opens`)
    const stored = s.world.seasonState.friendlies![r.index].result!
    assert.deepEqual([stored.homeGoals, stored.awayGoals], [r.homeGoals, r.awayGoals])
    // the report's result is the stored one; its record, played again from the day's copy, tells its score and scorers
    const report = runQuery(s, { type: 'match-record', competition: FRIENDLY, fixture: r.index }) as MatchRecordView
    checkReport(s, report.result, FRIENDLY, r.index)
    assert.deepEqual([report.result.homeGoals, report.result.awayGoals], [r.homeGoals, r.awayGoals])
  }
  assert.deepEqual([worldHash(s.world), s.journal.length, s.version], before, 'reading the friendlies\' reports changes nothing')
  const other = fr.results.find((r) => r.index !== fr.own!.fixture)!
  const ownView = runQuery(s, { type: 'match-record', competition: FRIENDLY, fixture: fr.own.fixture }) as MatchRecordView
  next()
  assert.deepEqual(runQuery(s, { type: 'match-record', competition: FRIENDLY, fixture: other.index }), { kind: 'query-rejected', code: 'no-record' }, 'the day ended: another friendly has no report')
  const gone = runQuery(s, { type: 'friendly-result', day: today }) as FriendlyResultView
  assert.ok(gone.own && gone.own.report, 'the user\'s friendly still reports true the next day')
  assert.ok(gone.results.filter((r) => r.index !== fr.own!.fixture).every((r) => !r.report), 'the day ended: no other row opens a report')
  assert.deepEqual(runQuery(s, { type: 'match-record', competition: FRIENDLY, fixture: fr.own.fixture }), ownView, 'the user\'s friendly keeps its record past its day')
}

export function mat132(): void {
  const s = career()
  // the matchdays: every fixture of the user's division keeps its record
  while (s.world.phase.kind !== 'matchday') nextDay(s)
  ok(s, { type: 'play-matchday' })
  checkMatchday(s, 1)
  const first = s.records!.map((r) => r.result)
  // the user's match followed and ended at once: its record is the followed match's
  ok(s, { type: 'open-match' })
  ok(s, { type: 'finish-match' })
  checkMatchday(s, 2)
  assert.ok(s.records!.every((r) => !first.includes(r.result)), 'matchday 2 replaced matchday 1\'s records')
  const division = s.world.divisions.findIndex((d) => d.clubIds.includes(s.world.userClubId!))
  const old = runQuery(s, { type: 'matchday-result', division, matchday: 1 }) as MatchdayResultView
  assert.ok(old.fixtures.every((f) => !f.report), 'matchday 1 has no report once matchday 2 is played')
  const gone = runQuery(s, { type: 'match-record', competition: division, fixture: old.fixtures[0].fixture })
  assert.deepEqual(gone, { kind: 'query-rejected', code: 'no-record' })
  const elsewhere = s.world.divisions.findIndex((d, i) => i !== division && d.clubIds.length > 0)
  if (elsewhere >= 0) {
    const theirs = runQuery(s, { type: 'matchday-result', division: elsewhere, matchday: 2 }) as MatchdayResultView
    assert.ok(theirs.fixtures.every((f) => !f.report), 'another division keeps no record')
  }
}
