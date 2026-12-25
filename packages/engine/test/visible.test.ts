import assert from 'node:assert/strict'
import { test } from 'node:test'

import { VISIBLE_CATEGORIES, categoryValue, createClone, currentAttributes, expectedGrowth, projectedValues, type CloneId } from '../src/index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const NAME = { firstName: 'Test', dnaCode: 'TST', generation: 1 }

const pack = syntheticRuntimePack()

test('the expected growth falls with age to 1 at 22, and the projected values stay within 255', () => {
  for (const cat of VISIBLE_CATEGORIES) {
    for (let age = 14; age < 21; age++) assert.ok(expectedGrowth(cat, age) >= expectedGrowth(cat, age + 1), `${cat} at ${age}`)
    assert.ok(expectedGrowth(cat, 14) > 1)
    assert.equal(expectedGrowth(cat, 22), 1)
  }
  const young = createClone(pack.players[200], { id: 1 as CloneId, birthSeason: 1 - 14, clubId: null, seed: 'v', name: NAME })
  const current = currentAttributes(young, 1)
  const projected = projectedValues(current, 14)
  for (const cat of VISIBLE_CATEGORIES) assert.ok(categoryValue(projected, cat) > categoryValue(current, cat), cat)
  assert.ok(projectedValues(new Uint8Array(current.length).fill(250), 14).every((x) => x <= 255))
  assert.deepEqual([...projectedValues(current, 22)], [...current])
})

test('categoryValue is the exact mean of the ten current sub-attributes of a category', () => {
  const c = createClone(pack.players[400], { id: 2 as CloneId, birthSeason: -26, clubId: null, seed: 'v', name: NAME })
  const current = currentAttributes(c, 1)
  const technical = Array.from(current.slice(0, 10))
  assert.equal(categoryValue(current, 'technical'), technical.reduce((s, x) => s + x, 0) / 10)
})
