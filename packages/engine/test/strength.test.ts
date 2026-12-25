import assert from 'node:assert/strict'
import { test } from 'node:test'

import { ATTRS, ATTR_INDEX, buildDerived, createWorld, buildPackIndex, phaseRatings, proficiencyFactorOf, slotValue, SLOTS, WM22 } from '../src/index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

test('phase ratings are weighted means: a flat profile gives the same value in every phase', () => {
  const flat = new Uint8Array(ATTRS.length).fill(120)
  assert.deepEqual(phaseRatings(flat), { attack: 120, midfield: 120, defence: 120, goalkeeping: 120 })
  const finisher = new Uint8Array(ATTRS.length)
  finisher[ATTR_INDEX.finishing] = 140
  assert.equal(phaseRatings(finisher).attack, (3 * 140) / 16)   // attack's weights sum to 16 with agility and balance 
  assert.equal(phaseRatings(finisher).midfield, 0)
})

test('the slot-value table holds Σ w × phase / Σ w × the clone\'s proficiency factor (WM-192) for every clone and slot', () => {
  const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
  const world = createWorld(pack, { seed: 'strength', userClubId: pack.league.clubIds[0] })
  const d = buildDerived(world)
  for (const clone of Object.values(world.clones).slice(0, 50)) {
    const p = Object.values(d.clones.get(clone.id)!.phases)
    for (const slot of SLOTS) {
      const w: readonly number[] = WM22.slots[slot]
      const expected = (w.reduce((s, x, i) => s + x * p[i], 0) / w.reduce((s, x) => s + x, 0)) * proficiencyFactorOf(clone, slot)
      assert.ok(Math.abs(slotValue(d, clone.id, slot) - expected) < 1e-9, `${clone.id} ${slot}`)
    }
  }
})
