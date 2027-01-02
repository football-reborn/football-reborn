// WM-259: the Simulate sheet's four switches, kept under fr-simulate as the four booleans; a storage that throws, holds nothing or
// holds anything malformed gives the defaults (lineup, captains and tactics on, talks off). Also the request fields they give, and
// WM-313: the simulate-to body carries a lineup policy only while the lineup part is on.
import assert from 'node:assert/strict'
import test from 'node:test'

import { DEFAULT_SIMULATE_PARTS, SIMULATE_KEY, SIMULATE_POLICY_KEY, readSimulateParts, readSimulatePolicy, simulateBody, simulatePartsOf, writeSimulateParts, writeSimulatePolicy } from '../src/stores/simulate-parts.ts'

test('the switches are kept under fr-simulate, defaulting to lineup, captains and tactics on and talks off', () => {
  const kept = new Map<string, string>()
  const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }
  assert.deepEqual(readSimulateParts(storage), { lineup: true, captains: true, tactics: true, talks: false })
  assert.deepEqual(readSimulateParts(storage), DEFAULT_SIMULATE_PARTS)
  const chosen = { lineup: false, captains: true, tactics: false, talks: true }
  writeSimulateParts(storage, chosen)
  assert.deepEqual(JSON.parse(kept.get(SIMULATE_KEY)!), chosen)
  assert.deepEqual(readSimulateParts(storage), chosen)
  for (const bad of [
    '', 'null', '[]', '{}', 'true', '{bad',
    '{"lineup":true,"captains":true,"tactics":true}',
    '{"lineup":true,"captains":true,"tactics":true,"talks":"yes"}',
    '{"lineup":true,"captains":true,"tactics":true,"talks":false,"extra":true}',
  ]) {
    kept.set(SIMULATE_KEY, bad)
    assert.deepEqual(readSimulateParts(storage), DEFAULT_SIMULATE_PARTS, bad)
  }
  const throwing = { getItem: () => { throw new Error('SecurityError') }, setItem: () => { throw new Error('QuotaExceededError') } }
  assert.deepEqual(readSimulateParts(throwing), DEFAULT_SIMULATE_PARTS)
  assert.doesNotThrow(() => writeSimulateParts(throwing, chosen))
  assert.deepEqual(readSimulateParts(undefined), DEFAULT_SIMULATE_PARTS)
})

test('the lineup policy last chosen is kept under fr-simulate-policy, null before the first choice', () => {
  const kept = new Map<string, string>()
  const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }
  assert.equal(readSimulatePolicy(storage), null)
  for (const policy of ['balanced', 'best', 'turnover', 'youth'] as const) {
    writeSimulatePolicy(storage, policy)
    assert.equal(kept.get(SIMULATE_POLICY_KEY), policy)
    assert.equal(readSimulatePolicy(storage), policy)
  }
  for (const bad of ['', 'null', 'Youth', '{}']) {
    kept.set(SIMULATE_POLICY_KEY, bad)
    assert.equal(readSimulatePolicy(storage), null, bad)
  }
  const throwing = { getItem: () => { throw new Error('SecurityError') }, setItem: () => { throw new Error('QuotaExceededError') } }
  assert.equal(readSimulatePolicy(throwing), null)
  assert.doesNotThrow(() => writeSimulatePolicy(throwing, 'youth'))
  assert.equal(readSimulatePolicy(undefined), null)
})

test('the switches give the parts left to the manager and whether he answers bids and talks', () => {
  assert.deepEqual(simulatePartsOf(DEFAULT_SIMULATE_PARTS), { parts: ['lineup', 'captains', 'tactics'], talks: false })
  assert.deepEqual(simulatePartsOf({ lineup: false, captains: true, tactics: false, talks: true }), { parts: ['captains'], talks: true })
  assert.deepEqual(simulatePartsOf({ lineup: false, captains: false, tactics: false, talks: false }), { parts: [], talks: false })
})

test('the simulate body carries the lineup policy only with the lineup part on', () => {
  const target = { matchday: 3 }
  assert.deepEqual(simulateBody(target, simulatePartsOf(DEFAULT_SIMULATE_PARTS, 'youth')), {
    type: 'simulate-to', target, parts: ['lineup', 'captains', 'tactics'], talks: false, policy: 'youth',
  })
  assert.deepEqual(simulateBody(target, simulatePartsOf({ ...DEFAULT_SIMULATE_PARTS, lineup: false }, 'youth')), {
    type: 'simulate-to', target, parts: ['captains', 'tactics'], talks: false,
  })
  assert.deepEqual(simulateBody(target, simulatePartsOf(DEFAULT_SIMULATE_PARTS)), {
    type: 'simulate-to', target, parts: ['lineup', 'captains', 'tactics'], talks: false,
  })
})
