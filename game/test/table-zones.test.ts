// the table's zones agree with the engine's places: the continental cups (WM-131, continentalPlaces), promotion and relegation
// (WM127.moves), and the places that leave the world (WM128.exits); a world without Liga Secunda has no red.
import assert from 'node:assert/strict'
import test from 'node:test'

import { WM127, WM128, continentalPlaces } from '@football-reborn/engine'

import { zonesOf } from '../src/app/table-zones.ts'

const CLUBS = 20

test('zonesOf agrees with the engine\'s continental, promotion, relegation and exit places, and no world without Liga Secunda has red', () => {
  for (const leagues of [2, 3, 4]) {
    for (const secunda of [true, false]) {
      for (const tier of [0, 1]) {
        const expected: { zone: string; from: number; to: number }[] = []
        if (tier === 0 && leagues >= 2) {
          const q = continentalPlaces(leagues)
          expected.push({ zone: 'victorum', from: 1, to: q }, { zone: 'bellatorum', from: q + 1, to: 2 * q })
        }
        if (tier === 0 && secunda) expected.push({ zone: 'relegation', from: CLUBS - WM127.moves + 1, to: CLUBS })
        if (tier === 1) {
          expected.push({ zone: 'promotion', from: 1, to: WM127.moves })
          if (secunda) expected.push({ zone: 'leaves', from: CLUBS - WM128.exits + 1, to: CLUBS })
        }
        const zones = zonesOf({ leagues, secunda, tier, clubs: CLUBS })
        assert.deepEqual(zones, expected, `leagues ${leagues}, secunda ${secunda}, tier ${tier}`)
        if (!secunda) assert.deepEqual(zones.filter((z) => z.zone === 'relegation' || z.zone === 'leaves'), [], 'no red without Liga Secunda')
      }
    }
  }
})
