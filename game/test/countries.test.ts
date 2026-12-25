// WM-237: every nationality of the runtime pack the game loads has a country name, and an unknown code reads as itself.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'

import { ensureGameData } from '../../scripts/official-almanac.ts'
import { COUNTRY_NAMES, countryName } from '../src/i18n/countries.ts'

test('every nationality of the runtime pack the game loads has a name, and an unknown code reads as itself', () => {
  const pack = JSON.parse(fs.readFileSync(ensureGameData().runtime, 'utf8')) as {
    people: { nationality: string }[]
    coaches: { spells?: { nation?: string }[] }[]
  }
  const nations = [
    ...pack.people.map((p) => p.nationality),
    ...pack.coaches.flatMap((c) => (c.spells ?? []).flatMap((s) => (s.nation === undefined ? [] : [s.nation]))),
  ]
  const missing = [...new Set(nations)].filter((c) => !(c in COUNTRY_NAMES))
  assert.deepEqual(missing, [])
  assert.equal(countryName('ITA'), 'Italy')
  assert.equal(countryName('XYZ'), 'XYZ')
})
