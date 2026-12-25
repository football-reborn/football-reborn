// Row: simulate-to a league matchday passes the
// window days and plays the matchdays before it, stops on a decision as the other targets do, and stops with that matchday next
// to play. Run by career.test.ts and by specs/adapters/career-simulate.ts.
import assert from 'node:assert/strict'

import { applyCommand, buildPackIndex, createCareer, nextStep, pendingDecisions, replay, schedule, worldHash, type Command, type Session } from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}

/** The commands nextStep gives toward `matchday` until it reaches it; a decision on the way is answered with Walk away. */
function walk(s: Session, matchday: number): { types: Set<string>; decisions: number } {
  const types = new Set<string>()
  let decisions = 0
  for (let n = 0; n < 200; n++) {
    const step = nextStep(s, { matchday })
    if ('stop' in step) {
      if (step.stop === 'target-reached') return { types, decisions }
      assert.equal(step.stop, 'decision')
      const waiting = pendingDecisions(s)
      assert.ok(waiting.length > 0 && waiting.every((d) => d.kind === 'negotiation-reply'), JSON.stringify(waiting))
      for (const d of waiting) if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
      decisions++
      continue
    }
    types.add(step.type)
    ok(s, step)
  }
  return assert.fail(`no stop toward matchday ${matchday} in 200 steps`)
}

export function car050(): void {
  // the row's own seed car-050 with the board keeping the user (boardKeepsUser): only a sacked user holds job offers
  // (WM-134), and each change of the match results had moved the row to another seed whose board happened to keep him.
  const opts = { seed: 'car-050', userClubId: pack.league.clubIds[3], ...testUser(pack) }
  const s = createCareer(pack, opts) as Session
  // the draft waits on the user, as for the other targets
  assert.deepEqual(nextStep(s, { matchday: 3 }), { stop: 'decision' })
  ok(s, { type: 'auto-complete-draft' })
  assert.deepEqual([...walk(s, 3).types].sort(), ['advance-window-day', 'play-matchday'])
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 3 })
  const division = s.world.seasonState.divisions[0]
  const played = (md: number) => schedule(division.positions).filter((f) => f.matchday === md).map((f) => (division.results[f.index] ?? null) !== null)
  assert.ok([...played(1), ...played(2)].every(Boolean))
  assert.ok(!played(3).some(Boolean))
  // the target next to play, or behind it, is reached at once
  assert.deepEqual(nextStep(s, { matchday: 3 }), { stop: 'target-reached' })
  assert.deepEqual(nextStep(s, { matchday: 1 }), { stop: 'target-reached' })
  // across the winter window: its days pass, and matchday 21 is the next to play
  assert.ok(walk(s, 21).types.has('advance-window-day'))
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 21 })
  // the journal holds the primitive commands only, so a replay gives the same world
  assert.ok(s.journal.every((c) => ['auto-complete-draft', 'advance-window-day', 'play-matchday', 'walk-away'].includes(c.type)))
  assert.equal(worldHash(replay(pack, opts, s.journal).world), worldHash(s.world))
  // at the season's summary every matchday of the season is behind
  walk(s, 38)
  for (let step = nextStep(s, 'season-end'); !('stop' in step); step = nextStep(s, 'season-end')) ok(s, step)
  assert.deepEqual(s.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
  assert.deepEqual(nextStep(s, { matchday: 38 }), { stop: 'target-reached' })
}
