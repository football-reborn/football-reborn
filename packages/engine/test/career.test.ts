import assert from 'node:assert/strict'
import { test } from 'node:test'

import { applyCommand, assertViewShape, buildPackIndex, createCareer, nextStep, pendingDecisions, runQuery, squadProblems, type Session } from '../src/index.ts'
import { car051, car052, car055 } from './next-match-rows.ts'
import { car050 } from './simulate-rows.ts'
import { car073 } from './offer-rows.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const career = (seed: string): Session => createCareer(pack, { seed, userClubId: pack.league.clubIds[3], ...testUser(pack) }) as Session

test('a new career waits on the user draft turn with the user club holding its 18 (DEC-64)', () => {
  const s = career('ca-new')
  assert.equal(s.world.phase.kind, 'draft')
  const own = Object.values(s.world.clones).filter((c) => c.clubId === pack.league.clubIds[3])
  assert.deepEqual(Object.fromEntries((['P', 'D', 'M', 'F'] as const).map((r) => [r, own.filter((c) => c.role === r).length])), { P: 2, D: 6, M: 6, F: 4 })
  assert.deepEqual(s.journal, [])
  assert.equal(s.version, 0)
  assert.deepEqual(pendingDecisions(s).map((d) => d.kind), ['draft-pick'])
  for (const target of ['next-window', 'season-end', 'next-decision'] as const) assert.deepEqual(nextStep(s, target), { stop: 'decision' })
})

test('after the draft every club squad meets WM-41 and the next steps walk the summer window', () => {
  const s = career('ca-after')
  assert.ok(applyCommand(s, { type: 'auto-complete-draft' }).ok)
  for (const k of pack.league.clubIds) assert.deepEqual(squadProblems(s.world, k), [])
  // a contract in its last season is no decision, so simulate-to walks on
  assert.deepEqual(pendingDecisions(s), [])
  assert.deepEqual(nextStep(s, 'season-end'), { type: 'advance-window-day' })
  assert.deepEqual(nextStep(s, 'next-decision'), { type: 'advance-window-day' })
  assert.deepEqual(nextStep(s, 'next-window'), { stop: 'target-reached' })
})

test('every target stops at the season-end summary and continue leads past it', () => {
  // the row's own seed ca-end-4; the board keeps the user (boardKeepsUser), so the sacking that moved it to ca-end-6 no longer ends the walk
  const s = career('ca-end-4')
  applyCommand(s, { type: 'auto-complete-draft' })
  // AI clubs bid for the user's surplus clones from season 1; the user turns each bid down
  const answer = () => {
    for (const d of pendingDecisions(s)) {
      assert.equal(d.kind, 'negotiation-reply')
      if (d.kind === 'negotiation-reply') assert.ok(applyCommand(s, { type: 'walk-away', negotiationId: d.negotiationId }).ok)
    }
  }
  for (;;) {
    const step = nextStep(s, { matchday: 20 })
    if ('stop' in step) {
      if (step.stop === 'decision') { answer(); continue }
      assert.deepEqual(step, { stop: 'target-reached' })
      break
    }
    assert.ok(applyCommand(s, step).ok)
  }
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 20 })
  // Next window in the second half plays the matchdays left and stops at the season review
  for (;;) {
    const step = nextStep(s, 'next-window')
    if ('stop' in step) {
      if (step.stop === 'decision') { answer(); continue }
      assert.deepEqual(step, { stop: 'target-reached' })
      break
    }
    assert.ok(applyCommand(s, step).ok)
  }
  assert.deepEqual(s.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
  assert.deepEqual(nextStep(s, 'season-end'), { stop: 'target-reached' })
  assert.deepEqual(nextStep(s, 'next-window'), { stop: 'target-reached' })
  assert.deepEqual(nextStep(s, 'next-decision'), { stop: 'target-reached' })
  assert.deepEqual(nextStep(s, 'window-end'), { stop: 'target-reached' })
  assert.deepEqual(nextStep(s, { matchday: 38 }), { stop: 'target-reached' })
  assert.ok(applyCommand(s, { type: 'continue' }).ok)
  assert.deepEqual(pendingDecisions(s).map((d) => d.kind), ['youth-pick'])
  assert.deepEqual(nextStep(s, 'next-window'), { stop: 'decision' })
})

test('CAR-050: simulate-to a matchday passes the window days and the matchdays before it, and stops with it next to play', car050)
test('CAR-051: from the summer window Next decision passes the window\'s days and stops before matchday 1, and a new run there applies no command', car051)
test('CAR-052: Next decision never plays the user\'s match; once it is played, the next run stops before his next one, with no result moved', car052)
test('CAR-055: a clone hurt in the user\'s held lineup never stops Next decision on lineup-invalid; under the harness WM-114 answers it with the AI lineup', car055)
test('CAR-073: a winter window offers only clubs in trouble, fewer when fewer are in trouble, and one fallback with none', car073)

test('draft-picks lists every round\'s picks so far, and the draft view carries the rows of its round\'s picks', () => {
  const s = career('ca-picks')
  for (let i = 0; i < 3; i++) assert.ok(applyCommand(s, { type: 'auto-draft-pick' }).ok)
  const draft = runQuery(s, { type: 'draft' })
  const all = runQuery(s, { type: 'draft-picks' })
  assert.equal(draft.kind, 'draft')
  assert.equal(all.kind, 'draft-picks')
  if (draft.kind !== 'draft' || all.kind !== 'draft-picks') return
  assertViewShape(draft)
  assertViewShape(all)
  assert.ok(all.rounds.slice(draft.round + 1).every((r) => r.length === 0))
  const state = (s.world.phase as Extract<Session['world']['phase'], { kind: 'draft' }>).draft
  all.rounds.forEach((picks, round) => {
    assert.deepEqual(picks.map((p) => p.cloneId), state.picks![round] ?? [])
    assert.deepEqual(picks.map((p) => p.clubId), state.order[round].slice(0, picks.length))
    if (round < draft.round) assert.equal(picks.length, state.order[round].length)
  })
  assert.deepEqual(all.rounds[draft.round], draft.picks)
  assert.deepEqual(draft.pickedRows.map((r) => r.cloneId), draft.picks.map((p) => p.cloneId))
  for (const r of draft.pickedRows) assert.equal(r.role, draft.role)
})
