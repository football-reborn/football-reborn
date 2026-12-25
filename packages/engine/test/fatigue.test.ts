import assert from 'node:assert/strict'
import { test } from 'node:test'

import { conditionFactor, createClone, currentAttributes, inMatchFactor, inMatchLoad, matchFactor, type CloneId } from '../src/index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const NAME = { firstName: 'Test', dnaCode: 'TST', generation: 1 }

test('the match factor is the condition factor times the in-match factor of the body load', () => {
  const clone = createClone(syntheticRuntimePack().players[300], { id: 1 as CloneId, birthSeason: -31, clubId: null, seed: 'f', name: NAME })
  const current = currentAttributes(clone, 1)
  for (const condition of [100, 80, 60, 30]) {
    const c = { ...clone, condition }
    assert.equal(matchFactor(c, current, 32), conditionFactor(condition) * inMatchFactor(inMatchLoad(current, 32, clone.role)))
  }
})
