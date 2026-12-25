// WM-239's shirt sponsors at world creation, and WM-85's season-1 contracts fitted to WM-108's wage limit.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { WM239 } from '../src/constants.ts'
import { applyCommand, buildPackIndex, createCareer, leagueOf, seasonOneRevenueK, wageRoomK, type ClubId, type Session } from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

function career(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s), JSON.stringify(s))
  const r = applyCommand(s, { type: 'auto-complete-draft' })
  assert.ok(r.ok)
  return s
}

test('WM-239: every club signs one sponsor, none shared in a league, at round(18% × E × (P / P̄)^2.5) until season 1…3', () => {
  for (const seed of ['g86-a', 'g86-b']) {
    const { world } = career(seed)
    const ids = Object.keys(world.clubs).map(Number) as ClubId[]
    const mean = ids.reduce((t, k) => t + world.clubs[k].popularity, 0) / ids.length
    const equalK = (361760 * 85) / 100 / ids.length   // E: 85% of WM-100's pot after WM-43's league revenue factor, over the clubs
    const brands = new Set<number>()
    for (const k of ids) {
      const s = world.clubs[k].sponsor
      assert.ok(s.brand >= 0 && s.brand < WM239.brands)
      brands.add(s.brand)
      assert.equal(s.feeK, Math.round(0.18 * equalK * (world.clubs[k].popularity / mean) ** 2.5))
      assert.ok(s.until >= 1 && s.until <= 3)
      assert.equal(leagueOf(world, k), 0)
    }
    assert.equal(brands.size, ids.length)
    assert.ok(new Set(ids.map((k) => world.clubs[k].sponsor.until)).size > 1, 'the first contracts end in different seasons')
  }
})

test('WM-108: the season-1 estimate counts the sponsor fee', () => {
  const { world } = career('g86-a')
  for (const k of Object.keys(world.clubs).map(Number) as ClubId[]) {
    assert.equal(world.clubs[k].finance.expectedRevenueK, seasonOneRevenueK(world, k))
    assert.ok(world.clubs[k].finance.expectedRevenueK > world.clubs[k].sponsor.feeK)
  }
})

// WM-244's popularity factor raises a popular clone's demand, and on seed g86-c one club of mostly floor wages starts Cr 0.21M under
test('WM-85: no club starts season 1 more than Cr 0.25M under its wage room (the 3k floor), and no senior wage falls below 3k a matchday', () => {
  for (const seed of ['g86-a', 'g86-b', 'g86-c']) {
    const { world } = career(seed)
    for (const k of Object.keys(world.clubs).map(Number) as ClubId[]) assert.ok(wageRoomK(world, k) > -250, `${seed}: club ${k} starts at ${wageRoomK(world, k).toFixed(0)}k`)
    for (const c of Object.values(world.clones)) if (c.contract && !c.contract.academy) assert.ok(c.contract.wageK >= 3)
  }
})
