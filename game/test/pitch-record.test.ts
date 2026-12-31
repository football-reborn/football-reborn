// The record the chronicle page plays: the rows of pitch-rows.ts, one test each.
import assert from 'node:assert/strict'
import test from 'node:test'

import { COMMENTARY_EN } from '../src/i18n/commentary.en.ts'
import { ANIM, WOOD } from '../src/components/match/record.ts'
import { SEEDS } from '../../packages/engine/test/followed-rows.ts'
import { ANIMS, lapsedAtFullTime, recordOfViews, reportAfterStop, stopInsideMinute, stopSubstitution } from './pitch-rows.ts'

test('the ANIM and WOOD tables name a variant of every line of their keys in the catalogue', () => {
  for (const [key, list] of Object.entries({ ...ANIM, ...WOOD })) assert.equal(list.length, COMMENTARY_EN[key]?.length, key)
  for (const list of Object.values(ANIM)) for (const a of list) assert.ok(a === null || ANIMS.has(a), String(a))
  for (const [key, list] of Object.entries(WOOD)) list.forEach((w, i) => {
    if (w) assert.ok(COMMENTARY_EN[key][i].includes(w), `${key}[${i}] names the ${w}`)
  })
})

for (const seed of SEEDS) {
  test(`${seed}: the record of the views equals VIS-029's export, and the feed gives each minute once with its line and marks`, () => recordOfViews(seed))
}

test("a change called at the user's stop opens the next minute untold, is told in the minute it is made, and the stop is the sheet's", () => stopSubstitution())
test('a minute a stop of the match\'s own broke off: the rest of it is a row of its own at the same minute, opening with the change made at the stop', () => stopInsideMinute())
test('UI-385: a change still called at full time lapses, and the last minute\'s line says so, naming the clone who stays on', () => lapsedAtFullTime())

test('the report of a match the user stopped tells the lines the page told', reportAfterStop)
