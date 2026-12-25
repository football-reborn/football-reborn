// the save envelope, the store and the career binding (runtime-design §13), through persistence-rows.ts.
import { test } from 'node:test'

import * as rows from './persistence-rows.ts'

test('SAV-002: a save reopened goes on as the career it came from', rows.sav002)
test('SAV-003: the envelope holds no cache and rebuilds the same Derived', rows.sav003)
test('SAV-004: migrations run in order and a missing step is a gap', rows.sav004)
test('SAV-005: a save of a later version is refused as future-version', rows.sav005)
test('SAV-007: each save keeps the current and the previous snapshot, and the sweep deletes an orphan', rows.sav007)
test('SAV-008: a current snapshot that fails its checksum falls back to the previous one', rows.sav008)
test('SAV-009: deleting a career leaves the others as they were', rows.sav009)
test('SAV-010: a journal replays on its own pack and is refused on another', rows.sav010)
test('SAV-011: a save opens on a pack that lacks some of its DNA and clubs, and checkBinding counts them', rows.sav011)
test('SAV-015: a save is bound to its career\'s almanac, and resumed on another almanac it names its own', rows.sav015)
test('SAV-016: a career opened on a build lacking its coaches\' legends and a club plays on with no engine fault', { timeout: 600_000 }, rows.sav016)
test('SAV-017: a save written by an older version opens with its past news turned into the transfers', rows.sav017)
test('SAV-019: the switches of the user\'s delegation survive a save and load', rows.sav019)
test('SAV-020: a save written by an older version resumes with all three parts off', rows.sav020)
test('SAV-021: a save written by an older version opens with no average on its past seasons, and the seasons after hold theirs', { timeout: 300_000 }, rows.sav021)
test('SAV-022: a save written by an older version opens with no reports, and reports round-trip and are cleaned on opening', rows.sav022)
test('SAV-023: saves of saveVersion 4 open and their careers go on across the finals\' new dates', { timeout: 300_000 }, rows.sav023)
test('SAV-024: a save written by an older version opens at the current saveVersion with no loans and the career goes on', rows.sav024)
test('BRD-021: a save written by an older version opens with boards and reputations, and boards move by WM-281', { timeout: 300_000 }, rows.brd021)
test('SAV-025: a save written by an older version opens with mentality 3 on every tactics and its career goes on', { timeout: 300_000 }, rows.sav025)
test('SAV-026: a save written by an older version opens with no asking price, and an asking price and bargain bid round-trip', rows.sav026)
test('SAV-027: a save written by an older version gives every listed clone without a price his market value', rows.sav027)
test('SAV-028: a save written by an older version opens with no popularity rest and no commercial line', rows.sav028)
test('SAV-029: a save written by an older version opens with no clone marked Not for sale, and a marked clone is saved', rows.sav029)
test('SAV-030: an imported file that is oversized, garbled, truncated, a bomb, of another format, a future version or an invalid world is refused and nothing is staged', { timeout: 120_000 }, rows.sav030)
test('SAV-031: an imported file whose meta disagrees with its world or breaks a bound is refused as format and nothing is staged', { timeout: 120_000 }, rows.sav031)

test('gzipText gives the gzip of the whole text\'s UTF-8 when a slice ends inside a surrogate pair', async () => {
  const { gunzipCapped, gzipText } = await import('../src/persistence/gzip.ts')
  const text = `{"name":"aé\u{1F600}b\u{1F600}${'x'.repeat(37)}\u{1F600}"}`
  for (const slice of [1, 2, 3, 4, 5, 7, 16]) {
    const back = await gunzipCapped(await gzipText(text, async () => {}, slice), 1 << 20)
    if (!(back instanceof Uint8Array)) throw new Error(String(back))
    if (new TextDecoder('utf-8', { fatal: true }).decode(back) !== text) throw new Error(`slice ${slice}`)
  }
})
