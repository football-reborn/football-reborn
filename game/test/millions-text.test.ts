// an amount in millions typed with a point or a comma.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { plainMillions, shownMillions } from '../src/components/millions-text.ts'

test('the point and the comma both make the decimals; anything else typed is left out', () => {
  const cases: [string, string][] = [['8.3', '8.3'], ['8,3', '8.3'], ['8,', '8.'], [',5', '0.5'], ['.', '0.'], ['8,3.1', '8.31'], ['-8 a', '8'], ['', ''], ['0,0025', '0.0025']]
  for (const [typed, plain] of cases) assert.equal(plainMillions(typed), plain, typed)
})

test('the text being typed stays while it says the value, and a value set elsewhere replaces it', () => {
  assert.equal(shownMillions('8.', '8'), '8.')
  assert.equal(shownMillions('8.30', '8.3'), '8.30')
  assert.equal(shownMillions('', '0'), '')
  assert.equal(shownMillions('8.3', '8.82'), '8.82')
  assert.equal(shownMillions('0', ''), '')
})
