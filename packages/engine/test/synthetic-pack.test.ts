import assert from 'node:assert/strict'
import { test } from 'node:test'

import { CATEGORY_GROUPS, starMidpoint } from '@football-reborn/contract'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const LADDER = new Set(Array.from({ length: 14 }, (_, i) => starMidpoint(0.5 * (i + 1))))
const SUB_ATTRIBUTES = Object.values(CATEGORY_GROUPS).flat()

test('the synthetic pack is identical on every build and changes with its seed', () => {
  const a = syntheticRuntimePack({ perRole: { P: 10, D: 10, M: 10, F: 10 }, seed: 5 })
  const b = syntheticRuntimePack({ perRole: { P: 10, D: 10, M: 10, F: 10 }, seed: 5 })
  const c = syntheticRuntimePack({ perRole: { P: 10, D: 10, M: 10, F: 10 }, seed: 6 })
  assert.equal(JSON.stringify(a), JSON.stringify(b))
  assert.notEqual(JSON.stringify(a.players), JSON.stringify(c.players))
})

test('the default synthetic pack covers the pool, the academy seed and ten intakes per role', () => {
  const pack = syntheticRuntimePack()
  const count = (role: string) => pack.players.filter((p) => p.role === role).length
  // WM-12 pool + two WM-15 cohorts + ten WM-37 intakes, per role.
  assert.ok(count('P') >= 72 + 10 + 50)
  assert.ok(count('D') >= 192 + 26 + 130)
  assert.ok(count('M') >= 192 + 26 + 130)
  assert.ok(count('F') >= 144 + 18 + 90)
  assert.equal(pack.competitions.length, 1)
  assert.equal(pack.fictionalClubs.filter((c) => c.competition === pack.competitions[0].id).length, 20)
})

test('synthetic DNA carry ladder ratings, every foot, wide and central positions and listed slots', () => {
  const pack = syntheticRuntimePack()
  for (const p of pack.players) for (const a of SUB_ATTRIBUTES) assert.ok(LADDER.has(p[a]), `${p.id} ${a}=${p[a]}`)
  assert.deepEqual(new Set(pack.players.map((p) => p.footedness)), new Set(['right', 'left', 'both']))
  const mains = new Set(pack.players.map((p) => p.mainPosition))
  for (const slot of ['GK', 'CDF', 'LDF', 'RDF', 'CMF', 'LMF', 'CFW', 'RFW']) assert.ok(mains.has(slot), slot)
  assert.ok(pack.players.some((p) => p.otherPositions.length > 0))
  assert.ok(new Set(pack.players.map((p) => p.statureScore)).size >= 5)
})
