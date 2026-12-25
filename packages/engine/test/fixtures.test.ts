import assert from 'node:assert/strict'
import { test } from 'node:test'

import { schedule, seasonPositions, type ClubId } from '../src/index.ts'

const CLUBS = Array.from({ length: 20 }, (_, i) => (i + 101) as ClubId)

test('every club of a schedule plays 19 home and 19 away matches, one per matchday', () => {
  const fx = schedule(seasonPositions('fx', 1, CLUBS))
  for (const k of CLUBS) {
    const own = fx.filter((f) => f.homeId === k || f.awayId === k)
    assert.deepEqual(own.map((f) => f.matchday), Array.from({ length: 38 }, (_, i) => i + 1))
    assert.equal(own.filter((f) => f.homeId === k).length, 19)
  }
})

test('schedule rejects positions that are not 20 distinct clubs', () => {
  assert.throws(() => schedule(CLUBS.slice(1)), /20 distinct clubs/)
  assert.throws(() => schedule([CLUBS[0], ...CLUBS.slice(1, 19), CLUBS[0]]), /20 distinct clubs/)
})

test('seasonPositions is a seeded permutation that ignores the input order', () => {
  const a = seasonPositions('fx', 3, CLUBS), b = seasonPositions('fx', 3, [...CLUBS].reverse())
  assert.deepEqual(a, b)
  assert.deepEqual([...a].sort((x, y) => x - y), CLUBS)
  assert.notDeepEqual(seasonPositions('fx', 4, CLUBS), a)
})
