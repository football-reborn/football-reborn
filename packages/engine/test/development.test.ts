import assert from 'node:assert/strict'
import { test } from 'node:test'

import { WM69, WM70, WM71, WM73, WM190, applyDevelopment, buildPackIndex, createWorld, growthZ, matchExperience, openSession, type CloneId } from '../src/index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

test('match experience is 1 for an average start and stays within its clamps', () => {
  assert.equal(matchExperience(6, 0, 0, 0), WM69.base)
  assert.equal(matchExperience(10, 0.5, 0.5, 1), WM69.max)
  assert.equal(matchExperience(3, -0.5, -0.5, -1), WM69.min)
  assert.ok(matchExperience(7.5, 0, 0, 1) > matchExperience(7.5, 0, 0, 0))
})

test('a clone without starts never gains, an academy clone never moves, and no randomness is drawn', () => {
  const s = openSession(pack, createWorld(pack, { seed: 'dev', userClubId: pack.league.clubIds[0] }))
  const before = new Map(Object.values(s.world.clones).map((c) => [c.id, { ...c.development }]))
  applyDevelopment(s, new Map())
  for (const c of Object.values(s.world.clones)) {
    const b = before.get(c.id)!
    assert.ok(c.development.growthYears <= b.growthYears, `clone ${c.id} gained without starts`)
    assert.equal(c.development.declineDelay, b.declineDelay)
    if (s.world.season - c.birthSeason < 16) assert.deepEqual(c.development, b)
  }
  const again = openSession(pack, createWorld(pack, { seed: 'dev', userClubId: pack.league.clubIds[0] }))
  applyDevelopment(again, new Map())
  assert.deepEqual(Object.values(again.world.clones).map((c) => c.development), Object.values(s.world.clones).map((c) => c.development))
})

test('19 matchday steps of one sign add up to the score of 19 matchdays (WM-70, WM-74)', () => {
  const s = openSession(pack, createWorld(pack, { seed: 'dev-sum', userClubId: pack.league.clubIds[0] }))
  const xp = 1.2
  const eligible = Object.values(s.world.clones).filter((c) => s.world.season - c.birthSeason >= 16)
  const day = new Map<CloneId, number>(eligible.map((c) => [c.id, xp]))
  for (let md = 0; md < WM70.matchdays; md++) applyDevelopment(s, day)
  for (const c of eligible) {
    const age = s.world.season - c.birthSeason
    const share = age >= WM70.adultFrom ? WM70.adultShare : WM70.shares.find((b) => age <= b.to)!.share
    const rate = WM71.rates.find((b) => age <= b.to)?.rate ?? 0
    const conversion = Math.min(WM73.max, Math.max(WM73.min, 1 + WM73.perZ * growthZ(c.potential)))
    const period = (xp * WM70.matchdays - share * WM70.matchdays) / WM70.matchdays
    assert.ok(Math.abs(c.development.growthYears - rate * conversion * period) < 1e-9, `clone ${c.id}`)
  }
})

test('from 30 a clone adds up the experience of every matchday as E30, before 30 nothing (WM-190)', () => {
  const s = openSession(pack, createWorld(pack, { seed: 'dev-e30', userClubId: pack.league.clubIds[0] }))
  const xp = new Map<CloneId, number>(Object.values(s.world.clones).map((c) => [c.id, 0.8]))
  for (let md = 0; md < 5; md++) applyDevelopment(s, xp)
  const ages = Object.values(s.world.clones).map((c) => s.world.season - c.birthSeason)
  assert.ok(ages.some((a) => a >= WM190.fromAge) && ages.some((a) => a < WM190.fromAge && a >= 16))
  for (const c of Object.values(s.world.clones)) {
    const age = s.world.season - c.birthSeason
    assert.ok(Math.abs(c.development.e30 - (age >= WM190.fromAge ? 4 : 0)) < 1e-9, `clone ${c.id} age ${age}`)
  }
})
