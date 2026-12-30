// Rows on the clones a lineup's not-in-club problems name: the lineup view and the Home's lineup-invalid decision carry their names
// from the living clone or his retired record, once each in the problems' order; a complete lineup carries none.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  applyCommand, assertViewShape, buildDerived, buildPackIndex, createCareer, nextStep, pendingDecisions, retireClone, runQuery,
  type CareerView, type Command, type LineupView, type Session, type World,
} from '../src/index.ts'
import { nameView } from '../src/views.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}

/** A session on a copy of `w`, with no journal and, optionally, the harness's user club. */
function copyOf(w: World, extra: Partial<Session> = {}): Session {
  const world = structuredClone(w)
  return { pack, world, derived: buildDerived(world), journal: [], version: 0, ...extra }
}

/** A career at matchday 1 with the auto-pick's complete lineup stored. */
function atMatchday(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) }) as Session
  ok(s, { type: 'auto-complete-draft' })
  for (;;) {
    const step = nextStep(s, 'next-decision', true)
    if ('stop' in step) {
      if (step.stop === 'match') break
      assert.equal(step.stop, 'decision')
      for (const d of pendingDecisions(s)) {
        assert.equal(d.kind, 'negotiation-reply')
        if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
      }
      continue
    }
    ok(s, step)
  }
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
  ok(s, { type: 'auto-pick-lineup', rotation: false })
  return s
}

test('a clone who left or retired is named in the lineup view and the Home decision, once in the problems\' order', () => {
  const s = atMatchday('lineup-left')
  const user = s.world.userClubId!
  const held = s.world.clubs[user].lineup!
  assert.ok(held.bench && held.bench.length >= 3)
  const movedId = held.starters[3], retiredId = held.bench[2]
  const moved = s.world.clones[movedId], retired = s.world.clones[retiredId]
  const movedName = nameView(pack, moved.name, moved.dnaId), retiredName = nameView(pack, retired.name, retired.dnaId)
  const otherClub = pack.league.clubIds.find((k) => k !== user)!
  const w = structuredClone(s.world)
  w.clones[movedId].clubId = otherClub
  w.history.retired[retiredId] = retireClone(w.clones[retiredId], w.season)
  delete w.clones[retiredId]

  // the lineup view of the user's stored lineup
  const view = runQuery(copyOf(w), { type: 'lineup' }) as LineupView
  assertViewShape(view)
  assert.deepEqual(view.left, [{ cloneId: movedId, name: movedName }, { cloneId: retiredId, name: retiredName }])

  // the Home's lineup-invalid decision, with the harness keeping the stored lineup as it is
  const career = runQuery(copyOf(w, { harness: { userAi: true } }), { type: 'career' }) as CareerView
  assertViewShape(career)
  const decision = career.decisions.find((d) => d.kind === 'lineup-invalid')
  assert.ok(decision)
  if (decision.kind !== 'lineup-invalid') return assert.fail('no lineup-invalid decision')
  assert.deepEqual(decision.left, [{ cloneId: movedId, name: movedName }, { cloneId: retiredId, name: retiredName }])
})

test('a complete lineup names no clone who left', () => {
  const s = atMatchday('lineup-left-complete')
  const view = runQuery(s, { type: 'lineup' }) as LineupView
  assertViewShape(view)
  assert.deepEqual(view.problems, [])
  assert.deepEqual(view.left, [])
  // a complete lineup with another problem, under the harness, has an empty left list too
  const w = structuredClone(s.world)
  const user = w.userClubId!
  const starter = w.clubs[user].lineup!.starters[0]
  w.clones[starter].injuredFor = 4
  const career = runQuery(copyOf(w, { harness: { userAi: true } }), { type: 'career' }) as CareerView
  assertViewShape(career)
  const decision = career.decisions.find((d) => d.kind === 'lineup-invalid')
  assert.ok(decision)
  if (decision.kind !== 'lineup-invalid') return assert.fail('no lineup-invalid decision')
  assert.deepEqual(decision.left, [])
})
