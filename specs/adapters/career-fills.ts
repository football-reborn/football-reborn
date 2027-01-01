// Executes specs/career-fills.tsv: the lineup fills the user's eleven records after a command, from
// packages/engine/test/lineup-fills-rows.ts. The rows sit in an area of their own because specs/career.tsv holds the index's 40 rows.
import assert from 'node:assert/strict'

import { car076 } from '../../packages/engine/test/bench-order-rows.ts'
import { car077, car078 } from '../../packages/engine/test/captain-places-rows.ts'
import { applyCommand, buildDerived, careerWorld, createCareer, type ClubId, type Command, type Session, type World } from '../../packages/engine/src/index.ts'
import { playThrough } from '../../packages/engine/test/cup-day-rows.ts'
import { car070, car071, car072 } from '../../packages/engine/test/lineup-fills-rows.ts'
import { testCoach } from '../../packages/engine/test/synthetic-pack.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { almanacClubs, official } from './draft.ts'
import { declineBids } from './market.ts'

const SEED = 'cup-6'

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}

const copyOf = (world: World): Session => {
  const w = structuredClone(world)
  return { pack: official(), world: w, derived: buildDerived(w), journal: [], version: 0 }
}

// The cup-6 career before matchday 3, built once; each call returns a fresh copy.
let before3World: World | null = null
function before3(): Session {
  if (!before3World) {
    const pack = official()
    const heritage = (k: ClubId) => pack.clubById.get(k)!.heritage
    const userClubId = [...careerWorld(pack, SEED).leagues[0].clubIds].sort((a, b) => heritage(b) - heritage(a) || a - b)[0]
    const created = createCareer(pack, { seed: SEED, league: 0, userClubId, clubs: almanacClubs(), coach: testCoach(pack) })
    assert.ok(!('error' in created))
    const s = created as Session
    ok(s, { type: 'auto-complete-draft' })
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
    while (s.world.phase.kind === 'summer-window') { declineBids(s); ok(s, { type: 'advance-window-day' }) }
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
    for (const md of [1, 2]) {
      assert.deepEqual(s.world.phase, { kind: 'matchday', next: md })
      declineBids(s)
      playThrough(s)
    }
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 3 })
    before3World = s.world
  }
  return copyOf(before3World)
}

export const rows: RowExecutors = {
  'CAR-070': car070,
  'CAR-071': car071,
  'CAR-076': car076,
  'CAR-072': () => car072(before3, declineBids),
  'CAR-077': car077,
  'CAR-078': car078,
}
