// WM-259: CAR-063, Season end on autopilot through the worker host: simulate-to season-end from summer-window day 1 runs to the
// summary with no answer given, the newspaper's report lists a bid and the matches played, the app cannot send the autopilot field,
// and next-window and next-decision still stop with decision while a bid waits. Run by autopilot.test.ts and by
// specs/adapters/career-simulate.ts.
import assert from 'node:assert/strict'

import { pendingDecisions, worldHash, type NewspaperView } from '@football-reborn/engine'

import { assertOutgoing } from '../src/worker/host.ts'
import { fixtureHost, resultOf, syntheticPack } from './fixture.ts'
import { testCoach } from '../../packages/engine/test/synthetic-pack.ts'

const club = () => syntheticPack().league.clubIds[0]
// the row's own seed car-063, the session's board keeping the user (boardKeepsUser): new-career cannot set it, and each change of
// the match results had moved the row to another seed whose board happened to keep him.
const SEED = 'car-063'
const coach = () => testCoach(syntheticPack())

export async function car063(): Promise<void> {
  // from summer-window day 1 simulate-to season-end runs to the summary with no answer given on the way
  {
    const h = fixtureHost()
    resultOf(await h.session({ type: 'new-career', clubId: club(), seed: SEED, coachId: coach() }))
    resultOf(await h.command({ type: 'auto-complete-draft' }))
    const s = h.host.session()!
    s.boardKeepsUser = true
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
    const pushes = h.pushes.length
    const r = resultOf<{ stop: string }>(await h.session({ type: 'simulate-to', target: 'season-end', parts: ['lineup', 'captains', 'tactics'], talks: true }))
    assert.equal(r.stop, 'target-reached', 'the one request runs to the summary')
    assert.deepEqual(s.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
    const progress = h.pushes.slice(pushes).flatMap((p) => (p.push === 'simulate-progress' ? [p.matchday] : []))
    assert.deepEqual(progress, Array.from({ length: 38 }, (_, i) => i + 1), '38 progress pushes sent')
    const view = resultOf<NewspaperView>(await h.query({ type: 'newspaper' }))
    assert.ok(view.report, 'the newspaper carries the report')
    assert.ok(view.report!.lines.some((l) => l.kind === 'bid'), 'the report lists at least one bid')
    assert.ok(view.report!.matches > 0, 'the report lists the matches played')
    for (const m of [...h.responses, ...h.pushes]) assertOutgoing(m)
  }
  // the app cannot send the autopilot field: the decoder refuses it as protocol/shape
  {
    const h = fixtureHost()
    resultOf(await h.session({ type: 'new-career', clubId: club(), seed: SEED, coachId: coach() }))
    resultOf(await h.command({ type: 'auto-complete-draft' }))
    for (const body of [
      { type: 'play-matchday', autopilot: 'on' },
      { type: 'play-cup-day', autopilot: 'on' },
      { type: 'advance-window-day', autopilot: 'start' },
      { type: 'auto-draft-youth', autopilot: 'on' },
    ]) {
      const r = await h.send({ kind: 'command', body })
      assert.ok(!r.ok, `${body.type} with autopilot accepted`)
      assert.equal(r.error.code, 'protocol', body.type)
      assert.equal(r.error.reason, 'shape', body.type)
      assertOutgoing(r)
    }
    assert.deepEqual(h.host.session()!.world.phase, { kind: 'summer-window', day: 1 }, 'nothing applied')
  }
  // while a bid waits, simulate-to next-window and next-decision stop with decision and apply nothing
  {
    const h = fixtureHost()
    resultOf(await h.session({ type: 'new-career', clubId: club(), seed: SEED, coachId: coach() }))
    resultOf(await h.command({ type: 'auto-complete-draft' }))
    for (let n = 0; n < 30 && !pendingDecisions(h.host.session()!).some((d) => d.kind === 'negotiation-reply'); n++) {
      assert.deepEqual(pendingDecisions(h.host.session()!), [], `before the bid waits, at ${JSON.stringify(h.host.session()!.world.phase)}`)
      resultOf(await h.command({ type: 'advance-window-day' }))
    }
    const s = h.host.session()!
    assert.ok(pendingDecisions(s).some((d) => d.kind === 'negotiation-reply'), 'a bid waits')
    const before = { hash: worldHash(s.world), journal: s.journal.length, version: s.version, phase: structuredClone(s.world.phase) }
    for (const target of ['next-window', 'next-decision'] as const) {
      const pushes = h.pushes.length
      const r = resultOf<{ stop: string }>(await h.session({ type: 'simulate-to', target }))
      assert.equal(r.stop, 'decision', target)
      assert.deepEqual({ hash: worldHash(s.world), journal: s.journal.length, version: s.version, phase: structuredClone(s.world.phase) }, before, `${target}: no command applied`)
      assert.equal(h.pushes.length, pushes, `${target}: nothing pushed`)
    }
    for (const m of [...h.responses, ...h.pushes]) assertOutgoing(m)
  }
}
