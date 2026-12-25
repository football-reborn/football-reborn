import assert from 'node:assert/strict'
import { test } from 'node:test'

import { starMidpoint, toStars } from '../src/index.ts'

test('toStars never decreases as the value rises and moves in half-steps', () => {
  let prev = toStars(0)
  for (let x = 1; x <= 255; x++) {
    const s = toStars(x)
    assert.ok(s >= prev && s - prev <= 0.5 && Number.isInteger(s * 2), `x=${x}`)
    prev = s
  }
})

test('starMidpoint rejects a value that is not a half-step from 0.5 to 7', () => {
  for (const bad of [0, 0.25, 7.5, Number.NaN]) assert.throws(() => starMidpoint(bad), RangeError)
})
