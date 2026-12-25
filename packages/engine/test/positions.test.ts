import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  ATTR_INDEX, SLOTS, WM192, WM193, awkwardAt, awkwardSlots, cloneZ, createClone, learnedAfter, learnedLevel, learningNeed, levelValue, proficiencyBand, proficiency, proficiencyFactor, proficiencyFactorOf, proficiencyFactorsInto,
  type CloneId, type Clone, type Foot, type Slot,
} from '../src/index.ts'
import { FIDELITY_MEAN } from '../src/clone.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const NAME = { firstName: 'Test', dnaCode: 'TST', generation: 1 }

const base = createClone(syntheticRuntimePack().players[200], { id: 1 as CloneId, birthSeason: -25, clubId: null, seed: 'p', name: NAME })
const at = (mainPosition: Slot, foot: Foot = 'right', otherPositions: Clone['otherPositions'] = []): Clone =>
  ({ ...base, mainPosition, foot, otherPositions })

test('the main position is 4 and a listed slot keeps its listed level', () => {
  assert.equal(proficiency(at('CMF'), 'CMF'), 4)
  assert.equal(proficiency(at('CMF', 'right', [{ slot: 'RFW', level: 3 }]), 'RFW'), 3)
  assert.equal(proficiency(at('CMF', 'right', [{ slot: 'LMF', level: 1 }]), 'LMF'), 1)
})

test('the WM-19 fallback reads line distance, side and foot', () => {
  assert.equal(proficiency(at('GK'), 'CDF'), 1)
  assert.equal(proficiency(at('CDF'), 'GK'), 1)
  assert.equal(proficiency(at('CDF'), 'LDF'), 2)
  assert.equal(proficiency(at('CDF', 'left'), 'LDF'), 3)
  assert.equal(proficiency(at('CDF', 'both'), 'RDF'), 3)
  assert.equal(proficiency(at('CDF', 'left'), 'RDF'), 2)
  assert.equal(proficiency(at('LDF', 'left'), 'LDM'), 3)
  assert.equal(proficiency(at('LDF', 'right'), 'LDM'), 2)
  assert.equal(proficiency(at('CDF'), 'CDM'), 2)
  assert.equal(proficiency(at('LDF', 'left'), 'RDM'), 1)
  assert.equal(proficiency(at('CDF'), 'CMF'), 1)
  assert.equal(proficiency(at('CAM'), 'CFW'), 2)
})

test('the proficiency factor follows WM-20 and every slot has a level', () => {
  assert.deepEqual([4, 3, 2, 1].map((l) => proficiencyFactor(l as 1 | 2 | 3 | 4)), [1, 0.96, 0.9, 0.75])
  assert.equal(SLOTS.length, 17)   // GK, the 15 of the five lines and the libero 
  for (const slot of SLOTS) assert.ok([1, 2, 3, 4].includes(proficiency(at('CMF'), slot)))
})

// A clone whose versatility and roleLearning sit at z on the clones' scale, with minutes learned on some slots.
const tuned = (c: Clone, vz: number, lz: number, learned: Clone['learned'] = {}): Clone => {
  const potential = Uint8Array.from(c.potential)
  const at = (z: number, mean: number, sd: number) => Math.round((mean + z * sd) * FIDELITY_MEAN)
  potential[ATTR_INDEX.versatility] = at(vz, WM192.mean, WM192.sd)
  potential[ATTR_INDEX.roleLearning] = at(lz, WM193.mean, WM193.sd)
  return { ...c, potential, learned }
}
const vers = (c: Clone) => Math.min(WM192.max, Math.max(WM192.min, 1 - WM192.perZ * cloneZ(c.potential[ATTR_INDEX.versatility], WM192.mean, WM192.sd)))

test('versatility narrows or widens the loss on a slot the legend does not list, and leaves listed slots alone (WM-192)', () => {
  for (const vz of [-1, 0, 1]) {
    const c = tuned(at('CDF', 'right', [{ slot: 'CDM', level: 2 }]), vz, 0)
    assert.equal(proficiencyFactorOf(c, 'CDF'), 1)
    assert.equal(proficiencyFactorOf(c, 'CDM'), 0.9, 'a listed slot keeps its factor')
    assert.ok(Math.abs(proficiencyFactorOf(c, 'LDF') - (1 - 0.1 * vers(c))) < 1e-12, `level 2 at z ${vz}`)
    assert.ok(Math.abs(proficiencyFactorOf(c, 'CMF') - (1 - 0.25 * vers(c))) < 1e-12, `level 1 at z ${vz}`)
  }
  const lo = tuned(at('CDF'), -1, 0), hi = tuned(at('CDF'), 1, 0)
  assert.ok(proficiencyFactorOf(hi, 'LDF') > proficiencyFactorOf(lo, 'LDF'))
})

test('the Derived row of proficiency factors equals proficiencyFactorOf on every slot', () => {
  const clones = [
    tuned(at('CDF', 'right', [{ slot: 'CDM', level: 2 }]), -1, 0), tuned(at('LMF', 'left'), 1, 0), at('GK'),
    tuned(at('RFW', 'both', [{ slot: 'CFW', level: 3 }]), 0.5, 0, { LFW: 120, RAM: 60 }),
  ]
  for (const c of clones) {
    const row = proficiencyFactorsInto(c, new Float64Array(SLOTS.length))
    SLOTS.forEach((slot, i) => assert.equal(row[i], proficiencyFactorOf(c, slot), `${c.mainPosition} on ${slot}`))
  }
})

test('the bits of the Awkward slots equal awkwardAt on every slot, as he learns and when his positions change', () => {
  const bits = (c: Clone) => SLOTS.reduce((m, s, i) => (awkwardAt(c, s) ? m | (1 << i) : m), 0)
  const clones = [
    tuned(at('CDF', 'right', [{ slot: 'CDM', level: 1 }]), 0, 0, { CDM: 90, CMF: 84, GK: 170 }), { ...tuned(at('GK'), 0, 0, { CDF: 170 }), role: 'P' as const },
    tuned(at('RFW', 'both', [{ slot: 'LIB', level: 3 }]), 0, 0),
  ]
  for (const c of clones) assert.equal(awkwardSlots(c), bits(c), c.mainPosition)
  const c = clones[2], before = awkwardSlots(c)
  c.learned = { CMF: 84 }
  assert.equal(awkwardSlots(c), before, 'one below Competent')
  c.learned.CMF = 85
  assert.notEqual(awkwardSlots(c), before)
  assert.equal(awkwardSlots(c), bits(c))
  c.mainPosition = 'LDF'
  assert.equal(awkwardSlots(c), bits(c))
})

test('an outfield clone learns an outfield slot below level 3 by playing it, up to Accomplished, 170 (WM-193)', () => {
  const c0 = tuned(at('CDF'), 0, 0), need = learningNeed(c0)
  assert.ok(Math.abs(need - WM193.matches * WM193.minutes / Math.min(WM193.max, Math.max(WM193.min, 1 + WM193.perZ * cloneZ(c0.potential[ATTR_INDEX.roleLearning], WM193.mean, WM193.sd)))) < 1e-9)
  assert.ok(learningNeed(tuned(at('CDF'), 0, 1)) < need && learningNeed(tuned(at('CDF'), 0, -1)) > need)
  assert.deepEqual([1, 2, 3, 4].map((l) => levelValue(l as 1 | 2 | 3 | 4)), [0, 85, 170, 255])
  // CMF is level 1 for a centre-back: half a need of minutes takes him from 0 to round(42.5), an integer (P7).
  assert.equal(learnedAfter(c0, 'CMF', need / 2), 43)
  assert.equal(learnedAfter(c0, 'LDF', need / 2), 128, 'from the level\'s value')
  assert.equal(learnedAfter(c0, 'CMF', 90), Math.round(85 * 90 / need), 'a full match')
  assert.equal(learnedAfter(c0, 'CMF', 5 * need), 170, 'never above 170')
  const half = tuned(at('CDF'), 0, 0, { CMF: 42.5 })
  assert.ok(Math.abs(proficiencyFactorOf(half, 'CMF') - (1 - (1 - (0.75 + 0.9) / 2) * vers(half))) < 1e-12)
  const full = tuned(at('CDF'), 0, 0, { CMF: 170, LDF: 170 })
  assert.ok(Math.abs(proficiencyFactorOf(full, 'CMF') - (1 - 0.04 * vers(full))) < 1e-12, 'Accomplished')
  assert.ok(Math.abs(proficiencyFactorOf(full, 'LDF') - (1 - 0.04 * vers(full))) < 1e-12)
  const listed3 = tuned(at('CDF', 'right', [{ slot: 'CDM', level: 3 }]), 0, 0, { CDM: 255 })
  assert.equal(proficiencyFactorOf(listed3, 'CDM'), 0.96, 'level 3 learns nothing more')
  assert.equal(proficiencyFactorOf(tuned(at('CDF'), 0, 0, { GK: 170 }), 'GK'), 1 - 0.25 * vers(c0), 'the GK slot learns nothing')
  const keeper = { ...tuned(at('GK'), 0, 0, { CDF: 170 }), role: 'P' as const }
  assert.equal(proficiencyFactorOf(keeper, 'CDF'), 1 - 0.25 * vers(keeper), 'a goalkeeper learns nothing')
})

test('the card shows the band a clone has reached on a slot above its WM-19 level, never the value (WM-193)', () => {
  const c0 = tuned(at('CDF'), 0, 0)
  assert.equal(learnedLevel(c0, 'CMF'), null, 'nothing learned')
  assert.equal(learnedLevel(tuned(at('CDF'), 0, 0, { CMF: 84 }), 'CMF'), null, 'Awkward short of Competent')
  assert.equal(learnedLevel(tuned(at('CDF'), 0, 0, { CMF: 127 }), 'CMF'), 2)
  assert.equal(learnedLevel(tuned(at('CDF'), 0, 0, { CMF: 170 }), 'CMF'), 3, 'Accomplished at most')
  assert.equal(learnedLevel(tuned(at('CDF'), 0, 0, { GK: 170 }), 'GK'), null, 'the GK slot learns nothing')
  assert.equal(learnedLevel(tuned(at('CDF'), 0, 0, { CDF: 170 }), 'CDF'), null, 'the main position')
  const keeper = { ...tuned(at('GK'), 0, 0, { CDF: 170 }), role: 'P' as const }
  assert.equal(learnedLevel(keeper, 'CDF'), null, 'a goalkeeper learns nothing')
  assert.deepEqual([0, 84, 85, 169, 170, 254, 255].map(proficiencyBand), [1, 1, 2, 2, 3, 3, 4])
})
