// WM-46: a club's season-1 budget follows its popularity and heritage, with a seeded spread, and New Career shows it.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { toStars } from '@football-reborn/contract'
import {
  assertViewShape, buildPackIndex, careerWorld, createCareer, divisionOf, divisionTier, harnessUserClub, startBudgetK, startPopularity, weightedHeritage, worldDrawView,
  type ClubId, type Finance,
} from '../src/index.ts'
import { OFFICIAL, OFFICIAL_CLUBS, TWO } from './generate-packs.ts'
import { testUser } from './synthetic-pack.ts'

const ids = Array.from({ length: 200 }, (_, i) => (i + 1) as ClubId)

test('WM-46: heritage 134 and popularity 6.5 stars give 84M ± 2M in a Liga Prima and 61M ± 2M in a Liga Secunda', () => {
  assert.equal(startPopularity(134), 228)
  assert.equal(toStars(startPopularity(134)), 6.5)
  for (const [tier, mid] of [[0, 84_000], [1, 61_000]]) {
    const budgets = ids.map((k) => startBudgetK('budget-134', k, 134, tier))
    for (const b of budgets) assert.ok(Math.abs(b - mid) <= 2_000, `${b} outside ${mid} ± 2M`)
    assert.ok(budgets.includes(mid - 2_000) && budgets.includes(mid + 2_000))
  }
})

test('WM-46: a club of heritage 1 gives 4M ± 2M in either division', () => {
  assert.equal(toStars(startPopularity(1)), 2)
  for (const tier of [0, 1]) {
    const budgets = ids.map((k) => startBudgetK('budget-1', k, 1, tier))
    for (const b of budgets) assert.ok(b >= 2_000 && b <= 6_000, `${b} outside 4M ± 2M`)
  }
})

test('WM-46: a club never starts under 1M, even at heritage 0', () => {
  const budgets = ids.map((k) => startBudgetK('budget-0', k, 0, 1))
  for (const b of budgets) assert.ok(b >= 1_000, `${b} under 1M`)
})

test('WM-46: all five draws of e appear over many club ids', () => {
  const seen = new Set(ids.map((k) => startBudgetK('budget-draws', k, 134, 0) - 84_000))
  assert.deepEqual([...seen].sort((a, b) => a - b), [-2_000, -1_000, 0, 1_000, 2_000])
})

test('WM-46: the same seed and club give the same budget', () => {
  for (const k of ids.slice(0, 20)) assert.equal(startBudgetK('same-seed', k, 134, 0), startBudgetK('same-seed', k, 134, 0))
})

function checkCareer(seed: string, redraws: readonly number[]): void {
  const index = buildPackIndex(OFFICIAL, 'start-budget')
  const shape = careerWorld(index, seed, redraws, TWO)
  const userClubId = harnessUserClub(index, shape)
  const session = createCareer(index, { seed, league: 0, userClubId, clubs: OFFICIAL_CLUBS, ...testUser(index), size: TWO, redraws })
  if ('error' in session) assert.fail(session.error)
  const view = worldDrawView(index, seed, redraws, TWO)
  assertViewShape(view)
  const rows = view.leagues.flatMap((l) => l.divisions.flatMap((d) => d.clubs))
  assert.equal(rows.length, Object.keys(session.world.clubs).length)
  for (const row of rows) {
    const k = row.clubId as ClubId, f: Finance = session.world.clubs[k].finance
    assert.equal(row.budgetK, startBudgetK(seed, k, weightedHeritage(row.heritage, session.world.heritagePct), divisionTier(session.world, divisionOf(session.world, k))), `club ${k} view budget`)
    assert.equal(f.budgetK, row.budgetK, `club ${k} budget`)
    assert.equal(f.season.startK, row.budgetK, `club ${k} ledger opening`)
  }
}

test('WM-46: a career starts with the budget New Career shows, and after a redraw', () => {
  checkCareer('start-budget-career', [])
  checkCareer('start-budget-career', [1, 0])
})
