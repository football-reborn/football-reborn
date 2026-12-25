// The pack fingerprint's plain SHA-256: it must equal Node's on every padding case, since a save names its pack by it.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'

import { sha256 } from '../src/worker/sha256.ts'

test('sha256 equals node:crypto on the padding boundaries and a larger buffer', () => {
  for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000, 100003]) {
    const data = new Uint8Array(n).map((_, i) => (i * 31 + 7) & 255)
    assert.equal(Buffer.from(sha256(data)).toString('hex'), createHash('sha256').update(data).digest('hex'), `length ${n}`)
  }
})

test('sha256 reads a view into a larger buffer from its own offset', () => {
  const whole = new Uint8Array(300).map((_, i) => i & 255), view = whole.subarray(17, 217)
  assert.equal(Buffer.from(sha256(view)).toString('hex'), createHash('sha256').update(view).digest('hex'))
})
