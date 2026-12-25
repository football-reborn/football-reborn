// Executes specs/save.tsv: the world's codec and validator in the engine, the envelope, the store and the binding in
// game/src/persistence, through packages/engine/test/codec-rows.ts, season-news-rows.ts and game/test/persistence-rows.ts (SAV-021).
import assert from 'node:assert/strict'

import * as game from '../../game/test/persistence-rows.ts'
import { SAV006, sav001, sav006, sav013, sav014 } from '../../packages/engine/test/codec-rows.ts'
import { sav018 } from '../../packages/engine/test/season-news-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = {
  'SAV-001': () => sav001(),
  'SAV-002': () => game.sav002(),
  'SAV-003': () => game.sav003(),
  'SAV-004': () => game.sav004(),
  'SAV-005': (row) => { assert.equal(row.expect, 'save/future-version'); return game.sav005() },
  'SAV-006': (row) => {
    const listed = /refused with (.+), one code per fixture/.exec(row.expect)?.[1].split(' | ')
    assert.deepEqual(listed, SAV006.map(([code]) => code), 'the row lists the fixtures\' codes')
    sav006()
  },
  'SAV-007': () => game.sav007(),
  'SAV-008': () => game.sav008(),
  'SAV-009': () => game.sav009(),
  'SAV-010': () => game.sav010(),
  'SAV-011': () => game.sav011(),
  'SAV-012': async (row) => {
    const years = Number(/playCareer of (\d+) seasons/.exec(row.when)?.[1]), seed = /seed=([^;]+)/.exec(row.when)?.[1]
    assert.ok(years > 0 && seed, `unrecognised when: ${row.when}`)
    const { bytes, ms } = await game.sav012(seed, years)
    console.log(`SAV-012: ${years} seasons saved in ${Math.round(bytes / 1024)} KB, encoded in ${Math.round(ms)} ms (§14.2: 512 KB, 100 ms; printed, not judged)`)
  },
  'SAV-013': () => sav013(),
  'SAV-014': () => sav014(),
  'SAV-015': () => game.sav015(),
  'SAV-016': () => game.sav016(),
  'SAV-017': () => game.sav017(),   // a save of saveVersion 1 converted on load
  'SAV-018': () => sav018(),
  'SAV-019': () => game.sav019(),   // the user's delegation saved
  'SAV-020': () => game.sav020(),   // a save made before the delegation resumes with nothing delegated
  'SAV-021': () => game.sav021(),   // a save of saveVersion 2, its rows with no average
  'SAV-022': () => game.sav022(),   // a save of saveVersion 3, reports round-trip and are cleaned
  'SAV-023': () => game.sav023(),   // saves of saveVersion 4 across the finals' new dates
  'SAV-024': () => game.sav024(),   // a save of saveVersion 5 opens at 6 with no loans
  'SAV-025': () => game.sav025(),   // a save of saveVersion 5 opens with mentality 3 on every tactics
  'SAV-026': () => game.sav026(),   // a save of saveVersion 5 opens with no asking price; asking price and bargain bid round-trip
  'SAV-027': () => game.sav027(),   // the 9 -> 10 step gives every listed clone without a price his market value
  'SAV-028': () => game.sav028(),   // a save of saveVersion 5 opens with no rest and no commercial line
  'SAV-029': () => game.sav029(),   // a save of saveVersion 5 opens with no Not for sale mark, and a mark is saved
}
