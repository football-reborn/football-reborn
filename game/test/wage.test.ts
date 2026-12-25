// Wages on screen (DEC-89): a wage a season from the engine's k a matchday, the k a matchday a command carries from the wage a
// season the user types, inside WM-99's range, and the protocol's constants equal to the engine's.
import assert from 'node:assert/strict'
import test from 'node:test'

import { WM34, WM99 } from '@football-reborn/engine'

import { matchdayK, seasonK, wageStep, wageText } from '../src/components/wage.ts'
import { CONTRACT_YEARS, MATCHDAYS, WAGE_K } from '../src/worker/protocol.ts'

test('the protocol\'s matchdays, wage range and contract length equal WM-34\'s and WM-99\'s', () => {
  assert.equal(MATCHDAYS, WM34.matchdays)
  assert.deepEqual(WAGE_K, WM99.wage)
  assert.deepEqual(CONTRACT_YEARS, WM99.years)
})

test('seasonK multiplies by 38; wageText writes the season figure with "a season"', () => {
  assert.equal(seasonK(76), 2888)
  assert.equal(wageText(76), '₵2.9M a season')
  assert.equal(wageText(3), '₵114k a season')
})

test('matchdayK rounds a wage a season to k a matchday and keeps it inside WM-99', () => {
  assert.equal(matchdayK(2888), 76)
  assert.equal(matchdayK(2900), 76)         // 76.3 → 76
  assert.equal(matchdayK(2907), 77)         // 76.5 → 77
  assert.equal(matchdayK(0), WM99.wage.min)
  assert.equal(matchdayK(50), WM99.wage.min)
  assert.equal(matchdayK(Number.NaN), WM99.wage.min)
  assert.equal(matchdayK(1e12), WM99.wage.max)
  for (const k of [3, 17, 290, 9999]) assert.equal(matchdayK(seasonK(k)), k)
})

test('wageStep is 5% of the demand a season, rounded to 10k, at least 10k', () => {
  assert.equal(wageStep(2888), 140)
  assert.equal(wageStep(114), 10)
  assert.equal(wageStep(11_000), 550)
})
