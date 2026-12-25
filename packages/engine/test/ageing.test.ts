import assert from 'node:assert/strict'
import { test } from 'node:test'

import { ATTRS, CATEGORY_OF, WM190, ageFactor, ageOf, createClone, currentAttributes, spareDecline, wiseOf, type CloneId } from '../src/index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const NAME = { firstName: 'Test', dnaCode: 'TST', generation: 1 }

const pack = syntheticRuntimePack()

test('age is the season minus the birth season', () => {
  const c = createClone(pack.players[0], { id: 1 as CloneId, birthSeason: -24, clubId: null, seed: 'a', name: NAME })
  assert.equal(ageOf(c, 1), 25)
  assert.equal(ageOf(c, 4), 28)
})

test('current never exceeds potential outside the Intangibles, whatever the development state', () => {
  for (let i = 0; i < 200; i++) {
    const c = createClone(pack.players[i * 5], { id: (i + 1) as CloneId, birthSeason: 1 - (14 + (i % 27)), clubId: null, seed: 'cap', name: NAME })
    c.development.growthYears = [-3, 0, 2][i % 3]
    c.development.declineDelay = [0, 1, 2][i % 3]
    const current = currentAttributes(c, 1)
    ATTRS.forEach((a, k) => {
      if (CATEGORY_OF[a] !== 'intangibles') assert.ok(current[k] <= c.potential[k], `${a}: ${current[k]} > ${c.potential[k]}`)
    })
  }
})

test('currentAttributes writes into a supplied buffer and is a pure function of its inputs', () => {
  const c = createClone(pack.players[3], { id: 9 as CloneId, birthSeason: -19, clubId: null, seed: 'p', name: NAME })
  const out = new Uint8Array(ATTRS.length)
  assert.equal(currentAttributes(c, 1, out), out)
  assert.deepEqual(currentAttributes(c, 1), out)
  assert.notDeepEqual(currentAttributes(c, 12), out)
})

test('the age factor is the smaller of the rising and the declining line, so a negative longevity shift makes no step', () => {
  const plain = { devShift: 0, declineMult: 1, growthYears: 0, declineDelay: 0 }
  for (const cat of ['physical', 'technical', 'mental', 'tactical', 'goalkeeping'] as const) {
    for (let age = 20; age <= 40; age += 0.05) {
      const step = Math.abs(ageFactor(cat, age + 0.05, { ...plain, longevityShift: -3 }) - ageFactor(cat, age, { ...plain, longevityShift: -3 }))
      assert.ok(step < 0.01, `${cat} jumps by ${step} at ${age.toFixed(2)}`)
    }
  }
  assert.ok(Math.abs(ageFactor('physical', 27, { ...plain, longevityShift: -3 }) - 0.91) < 1e-12)
  assert.equal(ageFactor('physical', 30, { ...plain, longevityShift: 3 }), 1)
  assert.equal(ageFactor('mental', 26, { ...plain, primeShift: 2 }), ageFactor('mental', 24, plain))
})

const steps = (c: ReturnType<typeof createClone>, from: number, seasons: number, xp: number) => {
  for (let k = 0; k < seasons * 38; k++) {
    c.development.e30 += xp
    spareDecline(c.development, from + k / 38, from + (k + 1) / 38, c.development.declineDelay + c.longevityShift)
  }
}

test('from 30 the earned experience cuts the decline rate of the seven reading and passing attributes, and of no other (WM-190)', () => {
  const c = createClone(pack.players[2], { id: 5 as CloneId, birthSeason: -29, clubId: null, seed: 'wise', name: NAME })
  const plain = createClone(pack.players[2], { id: 5 as CloneId, birthSeason: -29, clubId: null, seed: 'wise', name: NAME })
  steps(c, 30, 6, 1)
  const before = currentAttributes(plain, 7), after = currentAttributes(c, 7)
  ATTRS.forEach((a, k) => {
    if ((WM190.attrs as readonly string[]).includes(a)) assert.ok(after[k] >= before[k], `${a} fell`)
    else assert.equal(after[k], before[k], a)
  })
  assert.ok(ATTRS.some((_, k) => after[k] > before[k]))
  assert.equal(wiseOf(0), 1)
  assert.equal(wiseOf(25), 0.5)
  assert.equal(wiseOf(80), 0)
})

test('E30 multiplies the decline rate from 30: half the rate at E30 25, none from E30 50 (WM-190)', () => {
  const c = createClone(pack.players[4], { id: 6 as CloneId, birthSeason: -29, clubId: null, seed: 'rate', name: NAME })
  c.longevityShift = 0
  c.development.e30 = 25
  steps(c, 30, 6, 0)
  assert.ok(Math.abs(c.development.spared.tactical - 2) < 1e-9, `tactical ${c.development.spared.tactical}`)
  assert.ok(Math.abs(c.development.spared.technical - 3) < 1e-9, `technical ${c.development.spared.technical}`)
  const d = createClone(pack.players[4], { id: 7 as CloneId, birthSeason: -29, clubId: null, seed: 'rate', name: NAME })
  steps(d, 30, 1, 2)
  const shift = { devShift: d.devShift, declineMult: d.declineMult, growthYears: 0, declineDelay: 0, primeShift: d.primeShift, longevityShift: d.longevityShift }
  const stopped = ageFactor('technical', 31, shift, d.development.spared.technical)
  steps(d, 31, 5, 2)
  assert.ok(Math.abs(ageFactor('technical', 36, shift, d.development.spared.technical) - stopped) < 1e-9)
})

test('a clone with longevity shift −3 keeps the passing it lost before 30 however much E30 it earns (WM-190)', () => {
  const k = ATTRS.indexOf('shortPassing')
  for (let i = 0; i < 40; i++) {
    const c = createClone(pack.players[i * 7], { id: (i + 10) as CloneId, birthSeason: -29, clubId: null, seed: 'back', name: NAME })
    c.longevityShift = -3
    c.development.e30 = WM190.stop
    const shift = { devShift: c.devShift, declineMult: c.declineMult, growthYears: 0, declineDelay: 0, primeShift: c.primeShift, longevityShift: -3 }
    const at30 = ageFactor('technical', 30, shift)
    assert.ok(Math.abs(at30 - Math.max(0.3, 1 - 0.02 * c.declineMult * 4)) < 1e-9)
    const was = currentAttributes(c, 1)[k]
    steps(c, 30, 4, 1)
    assert.ok(Math.abs(c.development.spared.technical - 4) < 1e-9)
    assert.ok(Math.abs(ageFactor('technical', 34, shift, c.development.spared.technical) - at30) < 1e-9)
    assert.equal(currentAttributes(c, 5)[k], was, `clone ${c.id}`)
    if (c.declineMult > 0.5 && c.potential[k] > 100) assert.ok(was < Math.round(c.potential[k] * c.realisation), `clone ${c.id} lost nothing before 30`)
  }
})
