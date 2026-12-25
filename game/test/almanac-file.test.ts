// an almanac opened from a file, and the online editor's passage (specs/almanac-file.tsv); PRT-053 and PRT-057 are in
// almanac-file.security.ts.
import assert from 'node:assert/strict'
import test from 'node:test'

import { wrap } from '../src/components/terminal.ts'
import { readLastAlmanac, sameChoice } from '../src/stores/last-almanac.ts'
import { prt052, prt054, prt055, prt056 } from './almanac-file-rows.ts'

test('PRT-052: a file, plain or gzipped, opens an almanac kept on the device', prt052)
test('PRT-054: a career keeps its file, and an unused one can go', prt054)
test('PRT-055: a career without its file on the device asks for the file', prt055)
test('PRT-056: the file requests refuse malformed shapes', prt056)

test('the last choice keeps an opened file by its fingerprint, and nothing else of that kind', () => {
  const kept = (v: unknown) => readLastAlmanac({ getItem: () => JSON.stringify(v) })
  const file = { kind: 'file' as const, fingerprint: `sha256:${'a'.repeat(64)}` }
  assert.deepEqual(kept(file), file)
  assert.deepEqual(kept({ kind: 'file', fingerprint: 'x' }), { kind: 'official' })
  assert.equal(sameChoice(file, { ...file }), true)
  assert.equal(sameChoice(file, { kind: 'file', fingerprint: `sha256:${'b'.repeat(64)}` }), false)
})

test('page 140\'s story keeps its last words within its four rows in every language', async () => {
  for (const lang of ['en', 'it', 'es', 'pt', 'fr', 'de', 'tr', 'pl', 'nl']) {
    const catalogue = ((await import(`../src/i18n/${lang}.ts`)) as Record<string, Record<string, string>>)[lang]!
    assert.ok(wrap(catalogue['almanacs.story']!).length <= 4, lang)
  }
})
