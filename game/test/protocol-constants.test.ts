// The interface may not import the engine, so it copies the engine's numbers: the copies no other test compares equal the engine's.
// Compared elsewhere: MATCHDAYS, WAGE_K and CONTRACT_YEARS (wage.test.ts), WINDOW_DAYS, WINTER_AFTER_MATCHDAY, OPEN_NEGOTIATIONS_MAX and
// ELIGIBLE_AGE (offer.test.ts), WM41 (squad-size.test.ts).
import assert from 'node:assert/strict'
import test from 'node:test'

import { FRIENDLY, WM136, WM270, WM99, firstNameError } from '@football-reborn/engine'

import { CUP_DATES, FEE_K, FRIENDLY_COMPETITION, LOAN_SHARES, MAX_FIRST_NAME_LENGTH } from '../src/worker/protocol.ts'

test('the cup dates, the friendlies\' competition, the fee range and the loan shares equal the engine\'s', () => {
  assert.deepEqual(CUP_DATES, WM136)
  assert.equal(FRIENDLY_COMPETITION, FRIENDLY)
  assert.deepEqual(FEE_K, WM99.fee)
  assert.deepEqual(LOAN_SHARES, WM270.shares)
})

test('the longest first name the protocol takes is the longest the engine takes', () => {
  const name = (length: number) => `A${'a'.repeat(length - 1)}`
  assert.equal(firstNameError(name(MAX_FIRST_NAME_LENGTH)), null)
  assert.notEqual(firstNameError(name(MAX_FIRST_NAME_LENGTH + 1)), null)
})
