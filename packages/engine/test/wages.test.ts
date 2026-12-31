// WM-84's fair wage fitted to early-2000s gross wages, a season from Cr 0.1M to Cr 10M and more, and the economy
// scaled by WM-43's factor with it (DEC-89), 0.8 since DEC-90.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { fairWageOf, veteranFactor } from '../src/contracts.ts'
import { WM43, WM46, WM84, WM86, WM96, WM99, WM100, WM101, WM106, WM107, WM129, WM130, WM133 } from '../src/constants.ts'

const season = (sv: number) => fairWageOf(sv) * 38

test('WM-84: the fair wage a season is max(100, 625 × (slot value / 150)^7) k', () => {
  assert.equal(Math.round(season(150)), 625)
  assert.ok(Math.abs(season(190) - 625 * (190 / 150) ** 7) < 1e-6)
  assert.equal(season(100), 100)   // the floor, Cr 0.1M a season
  assert.equal(season(110), 100)
  assert.ok(season(233) >= 10_000, `slot value 233 earns ${season(233).toFixed(0)}k a season`)   // the strongest clones, Cr 10M and more
  assert.ok(season(218) > 7_800 && season(218) < 9_300)
})

test('WM-96: a demand falls with the years past 31, to 30% from 45', () => {
  assert.deepEqual([18, 32, 33, 35, 38, 40, 45, 50].map((a) => Math.round(1000 * veteranFactor(a))), [1000, 950, 900, 800, 650, 550, 300, 300])
})

test('WM-96, WM-99, WM-86: the demand floor and the smallest wage are 3k a matchday, the youth agreement 1k', () => {
  assert.equal(WM96.min, 3)
  assert.equal(WM99.wage.min, 3)
  assert.equal(WM86.wage, 1)
  assert.equal(WM84.minSeason, 100)
})

test('WM-43: the economy factor 0.8 scales revenues, budgets, cup money and values', () => {
  const f = WM43.factor
  assert.equal(f, 0.8)
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`)
  near(WM46.startM, 20 * f)
  near(WM100.potM, 700 * f * 0.85)   // DEC-92: the pots give 15% to the sponsors (WM-239)
  near(WM101.price, 20 * f)
  WM130.potM.forEach((p, i) => near(p, [850, 520][i] * f * 0.85))
  WM130.price.forEach((p, i) => near(p, [20, 14][i] * f))
  WM130.startM.forEach((p, i) => near(p, [20, 12][i] * f))
  near(WM129.enterM, 12 * f)
  near(WM133.entry, 3 * f)
  near(WM133.winner, 2.5 * f)
  WM133.leagueCup.forEach((p, i) => near(p, [0.2, 0.3, 0.4, 0.6, 1.0, 1.5][i] * f))
  near(WM106.base, 5000 * f)
  near(WM106.min, 100 * f)
  near(WM107.min, 10 * f)
})

test('WM-43: the league revenue factor scales each division\'s pot and ticket price', () => {
  assert.deepEqual((WM43 as unknown as { league?: unknown }).league, { fixture: 0.76, tier: [0.75, 0.73] })
})
