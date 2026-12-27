// Wages on screen (DEC-89): a wage a season from the engine's k a matchday, the k a matchday a command carries from the wage a
// season the user types, inside WM-99's range, and the protocol's constants equal to the engine's.
import assert from 'node:assert/strict'
import test from 'node:test'

import { WM34, WM96, WM99, lengthAsk as engineLengthAsk } from '@football-reborn/engine'

import { followsLength, matchdayK, openingWageK, seasonK, wageStep, wageText } from '../src/components/wage.ts'
import { CONTRACT_YEARS, MATCHDAYS, WAGE_K, lengthAsk } from '../src/worker/protocol.ts'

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

test('wageStep is max(1, round(2% of the demand a matchday)) k a matchday × 38, so every tap changes the wage', () => {
  assert.equal(wageStep(76), 76)
  assert.equal(wageStep(3), 38)
  assert.equal(wageStep(50), 38)
  assert.equal(wageStep(100), 76)
  assert.equal(wageStep(400), 304)
  for (let demand = 3; demand <= 400; demand++) {
    const step = wageStep(demand), k = step / MATCHDAYS
    assert.ok(Number.isInteger(k) && k >= 1, `demand ${demand}: step ${step}`)
    assert.equal(matchdayK(seasonK(demand) + step), demand + k, `demand ${demand}: one tap up`)
    if (demand > WAGE_K.min) assert.equal(matchdayK(seasonK(demand) - step), demand - k, `demand ${demand}: one tap down`)
    else assert.equal(matchdayK(seasonK(demand) - step), WAGE_K.min, `demand ${demand}: down stays at the minimum`)
  }
})

test('lengthAsk matches the engine for every demand, length and preferred length', () => {
  assert.equal(WAGE_K.min, WM96.min)
  for (let demand = 3; demand <= 400; demand++) for (let years = 1; years <= 5; years++) for (let preferred = 1; preferred <= 4; preferred++) {
    assert.equal(lengthAsk(demand, years, preferred), engineLengthAsk(demand, years, preferred), `${demand}k, ${years} years, preferred ${preferred}`)
  }
})

test('the terms sheet opens at the ask for the length, and at his own ask on the deadline day and after a counter', () => {
  assert.equal(openingWageK(null, false, 100, 3, 1), 88)                                      // no talks yet: his ask for 3 years
  assert.equal(openingWageK({ offerWageK: null, askWageK: 100 }, false, 100, 1, 1), 100)      // a fee agreed, no offer yet
  assert.equal(openingWageK({ offerWageK: null, askWageK: 82 }, true, 100, 1, 1), 82)         // the deadline day's lower ask
  assert.equal(openingWageK({ offerWageK: 75, askWageK: 87 }, true, 100, 3, 1), 87)           // his counter
  assert.equal(openingWageK({ offerWageK: 75, askWageK: 100 }, false, 100, 3, 1), 100)        // his answer awaited
  assert.equal(followsLength(null, false), true)
  assert.equal(followsLength({ offerWageK: null, askWageK: 82 }, true), false)
  assert.equal(followsLength({ offerWageK: 75, askWageK: 87 }, true), false)
})
