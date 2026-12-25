import assert from 'node:assert/strict'
import { test } from 'node:test'

import { canonicalJson, hash128, stream } from '../src/index.ts'
import { cyrb128 } from '../src/rng.ts'

const take = (n: number, f: () => number) => Array.from({ length: n }, f)

test('a stream repeats its sequence for the same seed and key, and differs for another key', () => {
  const a = stream('seed', 'clone', 7)
  const b = stream('seed', 'clone', 7)
  assert.deepEqual(take(20, a.next), take(20, b.next))
  assert.notDeepEqual(take(20, stream('seed', 'clone', 8).next), take(20, stream('seed', 'clone', 7).next))
  assert.notDeepEqual(take(20, stream('other', 'clone', 7).next), take(20, stream('seed', 'clone', 7).next))
})

test('stream matches sfc32 seeded by cyrb128 of the joined seed and key (the key is hashed without the string)', () => {
  const oldDraws = (seed: string, key: (string | number)[]): number[] => {
    let [a, b, c, d] = cyrb128(`${seed}|${key.join('|')}`)
    for (let i = 0; i < 15; i++) {
      a |= 0; b |= 0; c |= 0; d |= 0
      const t = (((a + b) | 0) + d) | 0
      d = (d + 1) | 0
      a = b ^ (b >>> 9)
      b = (c + (c << 3)) | 0
      c = (c << 21) | (c >>> 11)
      c = (c + t) | 0
    }
    return take(20, () => {
      a |= 0; b |= 0; c |= 0; d |= 0
      const t = (((a + b) | 0) + d) | 0
      d = (d + 1) | 0
      a = b ^ (b >>> 9)
      b = (c + (c << 3)) | 0
      c = (c << 21) | (c >>> 11)
      c = (c + t) | 0
      return (t >>> 0) / 4294967296
    })
  }
  const seeds = ['', 'seed', '0', 'a|b', 'long-seed-0123456789']
  const keys: (string | number)[][] = [
    [],
    [''],
    ['clone'],
    ['clone', 7],
    [0],
    [-0],
    [-1],
    [0.5],
    [1e21],
    [1e-7],
    ['a', '', 'b'],
    ['x', 3, 0.25, -12],
    ['undefined', undefined as unknown as number, 'z'],
    ['|', '||'],
  ]
  for (const seed of seeds) {
    for (const key of keys) {
      assert.deepEqual(take(20, stream(seed, ...key).next), oldDraws(seed, key), `seed ${JSON.stringify(seed)} key ${JSON.stringify(key)}`)
    }
  }
})

test('next() stays in [0, 1) and int() covers its inclusive range', () => {
  const r = stream('range')
  const seen = new Set<number>()
  for (let i = 0; i < 5000; i++) {
    const x = r.next()
    assert.ok(x >= 0 && x < 1)
    const k = r.int(3, 7)
    assert.ok(Number.isInteger(k) && k >= 3 && k <= 7)
    seen.add(k)
  }
  assert.deepEqual([...seen].sort(), [3, 4, 5, 6, 7])
})

test('triangular draws stay inside their bounds and centre on the triangular mean', () => {
  const r = stream('tri')
  const xs = take(20000, () => r.triangular(0.8, 0.92, 1))
  assert.ok(xs.every((x) => x >= 0.8 && x <= 1))
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length
  assert.ok(Math.abs(mean - (0.8 + 0.92 + 1) / 3) < 0.003, `mean ${mean}`)
})

test('normal draws have mean near 0 and standard deviation near 1', () => {
  const r = stream('normal')
  const xs = take(20000, r.normal)
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length)
  assert.ok(Math.abs(mean) < 0.03 && Math.abs(sd - 1) < 0.03, `mean ${mean} sd ${sd}`)
})

test('poisson by inversion never yields fewer events for a higher rate at the same stream position', () => {
  for (let i = 0; i < 2000; i++) {
    const low = stream('poisson', i).poisson(1.1)
    const high = stream('poisson', i).poisson(1.6)
    assert.ok(high >= low)
  }
  const r = stream('poisson-mean')
  const xs = take(20000, () => r.poisson(2.5))
  assert.ok(Math.abs(xs.reduce((s, x) => s + x, 0) / xs.length - 2.5) < 0.05)
})

test('poisson rejects a rate that is not positive and finite', () => {
  const r = stream('bad')
  for (const lambda of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) assert.throws(() => r.poisson(lambda))
})

test('shuffle returns a permutation of its input', () => {
  const xs = Array.from({ length: 40 }, (_, i) => i)
  stream('shuffle').shuffle(xs)
  assert.deepEqual([...xs].sort((a, b) => a - b), Array.from({ length: 40 }, (_, i) => i))
  assert.notDeepEqual(xs, Array.from({ length: 40 }, (_, i) => i))
})

test('pickWeighted never picks a zero-weight item and follows the weights', () => {
  const r = stream('weighted')
  const counts = { a: 0, b: 0, c: 0 }
  for (let i = 0; i < 9000; i++) counts[r.pickWeighted(['a', 'b', 'c'] as const, (x) => ({ a: 1, b: 0, c: 2 })[x])]++
  assert.equal(counts.b, 0)
  assert.ok(Math.abs(counts.c / counts.a - 2) < 0.15)
})

test('canonicalJson sorts keys and rejects values without a canonical form', () => {
  assert.equal(canonicalJson({ b: 1, a: [2, { d: null, c: 'x' }] }), '{"a":[2,{"c":"x","d":null}],"b":1}')
  assert.equal(canonicalJson({ x: 0.1 + 0.2 }), '{"x":0.30000000000000004}')
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, undefined, () => 1, new Map(), new Set(), new Uint8Array(2), { a: undefined }]) {
    assert.throws(() => canonicalJson(bad), `${String(bad)} must be rejected`)
  }
})

test('hash128 returns 32 hex characters and separates near-identical strings', () => {
  assert.match(hash128('abc'), /^[0-9a-f]{32}$/)
  assert.equal(hash128('abc'), hash128('abc'))
  assert.notEqual(hash128('abc'), hash128('abd'))
})
