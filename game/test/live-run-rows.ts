// CAR-066, the live round each step of simulate-to season-end pushes through the worker host: simulate-day after each window day
// and simulate-progress after each league matchday, each naming the day it passed and carrying the user's division's table, last
// results and places gained as the standings and matchday-result queries read them at that moment. Run by live-run.test.ts and by
// specs/adapters/career-simulate.ts.
import assert from 'node:assert/strict'

import {
  runQuery,
  type MatchdayResultView, type PhaseView, type StandingsView,
} from '@football-reborn/engine'

import { assertOutgoing } from '../src/worker/host.ts'
import type { Push } from '../src/worker/protocol.ts'
import { fixtureHost, resultOf, syntheticPack } from './fixture.ts'
import { testCoach } from '../../packages/engine/test/synthetic-pack.ts'

const club = () => syntheticPack().league.clubIds[0]
const coach = () => testCoach(syntheticPack())

type StepPush = Extract<Push, { push: 'simulate-progress' | 'simulate-day' }>
interface Recorded { push: StepPush; standings: StandingsView; result: MatchdayResultView | null }

const passedLabel = (passed: PhaseView | undefined): string =>
  passed === undefined ? 'no-passed' : passed.name === 'matchday' ? `matchday ${passed.matchday}` : `${passed.name} ${passed.day}`

export async function car066(): Promise<void> {
  const h = fixtureHost()
  // seeds car-066 and car-066-1 before; a bid for a clone of the user's stops those runs now
  resultOf(await h.session({ type: 'new-career', clubId: club(), seed: 'car-066-3', coachId: coach() }))
  resultOf(await h.command({ type: 'auto-complete-draft' }))
  const s = h.host.session()!
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 }, 'the draft leaves the career on summer-window day 1')

  const recorded: Recorded[] = []
  h.host.onPush((p) => {
    if (p.push !== 'simulate-progress' && p.push !== 'simulate-day') return
    const session = h.host.session()!
    const standings = runQuery(session, { type: 'standings' }) as StandingsView
    const result = p.round?.result
      ? runQuery(session, { type: 'matchday-result', matchday: p.round.result.matchday }) as MatchdayResultView
      : null
    recorded.push({ push: structuredClone(p), standings, result })
  })

  const r = resultOf<{ stop: string }>(await h.session({ type: 'simulate-to', target: 'season-end', parts: ['lineup', 'captains', 'tactics'], talks: true }))
  assert.equal(r.stop, 'target-reached', 'the one request runs to the summary')

  // a. one push per step, in order: summer-window days 1…21, matchdays 1…19, winter-window days 1…10, matchdays 20…38
  const expectedLabels = [
    ...Array.from({ length: 21 }, (_, i) => `summer-window ${i + 1}`),
    ...Array.from({ length: 19 }, (_, i) => `matchday ${i + 1}`),
    ...Array.from({ length: 10 }, (_, i) => `winter-window ${i + 1}`),
    ...Array.from({ length: 19 }, (_, i) => `matchday ${i + 20}`),
  ]
  assert.deepEqual(recorded.map(({ push }) => passedLabel(push.passed)), expectedLabels, 'each step sends one push naming the day it passed')
  assert.deepEqual(
    recorded.map(({ push }) => push.push),
    expectedLabels.map((label) => (label.startsWith('matchday ') ? 'simulate-progress' : 'simulate-day')),
    'simulate-day after a window day, simulate-progress after a league matchday',
  )
  for (const { push } of recorded) {
    const passed = push.passed
    if (passed.name === 'matchday') {
      assert.equal(passed.day, null, 'a matchday passed names no day')
      assert.equal(passed.matchday, (push as Extract<Push, { push: 'simulate-progress' }>).matchday, 'a progress push names the matchday it passed')
    } else {
      assert.equal(passed.matchday, null, 'a window day passed names no matchday')
    }
  }

  // b. every push carries a live round equal to the queries read at that moment
  for (const rec of recorded) {
    const label = passedLabel(rec.push.passed)
    const round = rec.push.round
    assert.ok(round, `the push of ${label} carries a round`)
    assert.deepEqual(round.table, rec.standings, `the table of ${label} equals the standings query read at that moment`)
    if (round.result !== null) {
      const q = rec.result!
      const scores = { matchday: q.matchday, division: q.division, fixtures: q.fixtures.map((f) => ({ homeId: f.homeId, awayId: f.awayId, homeGoals: f.homeGoals, awayGoals: f.awayGoals })) }
      assert.deepEqual(round.result, scores, `the scores of ${label} equal the matchday-result query read at that moment`)
    }
    assert.equal(round.moves.length, round.table.rows.length, `the moves of ${label} match its table's rows`)
  }

  // c. the summer window: no results yet, every club unplayed, no move
  const summer = recorded.filter(({ push }) => push.push === 'simulate-day' && push.passed.name === 'summer-window')
  assert.equal(summer.length, 21, '21 summer-window pushes')
  for (const { push } of summer) {
    const round = push.round
    assert.ok(round, `summer-window day ${push.passed.day} carries a round`)
    assert.equal(round.result, null, `summer-window day ${push.passed.day} carries no result before matchday 1`)
    for (const row of round.table.rows) assert.equal(row.played, 0, `summer-window day ${push.passed.day}: club ${row.clubId} has played 0`)
    for (const m of round.moves) assert.equal(m, 0, `summer-window day ${push.passed.day}: every move is 0`)
  }

  // d. each matchday's push names that matchday, its clubs have played it, and each move is the places gained since the matchday before
  const byMatchday = new Map<number, Recorded>()
  for (const rec of recorded) if (rec.push.push === 'simulate-progress') byMatchday.set(rec.push.matchday, rec)
  for (let md = 1; md <= 38; md++) {
    const rec = byMatchday.get(md)
    assert.ok(rec, `a push for matchday ${md}`)
    const push = rec.push as Extract<Push, { push: 'simulate-progress' }>
    const round = push.round
    assert.ok(round, `matchday ${md} carries a round`)
    assert.ok(round.result, `matchday ${md} carries its results`)
    assert.equal(round.result.matchday, md, `matchday ${md} push names matchday ${md}`)
    assert.equal(round.result.fixtures.length, round.table.rows.length / 2, `matchday ${md}: one fixture per two table rows`)
    for (const row of round.table.rows) assert.equal(row.played, md, `matchday ${md}: club ${row.clubId} has played ${md}`)
    if (md === 1) {
      for (const m of round.moves) assert.equal(m, 0, 'matchday 1: every move is 0')
    } else {
      const prev = byMatchday.get(md - 1)!.push.round!
      const positions = new Map(prev.table.rows.map((row) => [row.clubId, row.position]))
      round.table.rows.forEach((row, i) => {
        assert.equal(round.moves[i], positions.get(row.clubId)! - row.position, `matchday ${md}: club ${row.clubId}'s move`)
      })
    }
  }

  // e. the winter window keeps matchday 19's results, table and moves
  const md19 = byMatchday.get(19)!.push.round!
  const winter = recorded.filter(({ push }) => push.push === 'simulate-day' && push.passed.name === 'winter-window')
  assert.equal(winter.length, 10, '10 winter-window pushes')
  for (const { push } of winter) {
    const round = push.round
    assert.ok(round, `winter-window day ${push.passed.day} carries a round`)
    assert.equal(round.result?.matchday, 19, `winter-window day ${push.passed.day} keeps matchday 19's results`)
    assert.deepEqual(round.table, md19.table, `winter-window day ${push.passed.day} keeps matchday 19's table`)
    assert.deepEqual(round.moves, md19.moves, `winter-window day ${push.passed.day} keeps matchday 19's moves`)
  }

  // f. the table moved at least once
  assert.ok(recorded.some(({ push }) => push.round?.moves.some((m) => m !== 0)), 'at least one push has a move that is not 0')

  // g. every message passes the protocol's shape check
  for (const m of [...h.responses, ...h.pushes]) assertOutgoing(m)
}
