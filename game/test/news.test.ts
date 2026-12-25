// The newspaper's variant pick (runtime-design §12.9): pickVariant is the FNV-1a 32-bit hash of season|tag|itemKey modulo the
// count, so the same item reads the same everywhere, and over many keys every variant is used.
import assert from 'node:assert/strict'
import test from 'node:test'

import { fnv1a, pickVariant } from '../src/news/variant.ts'

test('fnv1a matches the published FNV-1a 32-bit vectors', () => {
  assert.equal(fnv1a(''), 0x811c9dc5)
  assert.equal(fnv1a('a'), 0xe40c292c)
  assert.equal(fnv1a('foobar'), 0xbf9cf968)
})

test('pickVariant gives the same index for the same season, tag and key, and stays inside the count', () => {
  for (const [season, tag, key] of [[1, 'm14', 'user-match'], [2, 's1', 'retired:417'], [3, 'r', 'champion']] as const) {
    const a = pickVariant(season, tag, key, 3)
    assert.equal(pickVariant(season, tag, key, 3), a)
    assert.ok(a >= 0 && a < 3)
  }
  assert.throws(() => pickVariant(1, 'd0', 'draft-open', 0))
})

test('over 1,000 keys every variant of a count of 3 and of 4 appears', () => {
  for (const count of [3, 4]) {
    const seen = new Array<number>(count).fill(0)
    for (let i = 0; i < 1000; i++) seen[pickVariant(1 + (i % 5), `m${1 + (i % 38)}`, `transfer:${i}`, count)]++
    assert.ok(seen.every((n) => n > 0), `count ${count}: ${seen.join(',')}`)
  }
})
