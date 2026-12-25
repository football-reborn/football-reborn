// the match report's caches hold the career's current version's values only (game/src/components/version-cache.ts), so a long
// career keeps the records of one date and not one per match opened.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { forgetVersionCaches, VersionCache } from '../src/components/version-cache.ts'

test('a value set under a later version drops the earlier versions\' values; one set under an earlier version is not kept', () => {
  const c = new VersionCache<string>()
  c.set('3:0:1', 'a')
  c.set('3:0:2', 'b')
  assert.equal(c.size, 2)
  c.set('4:0:1', 'c')
  assert.equal(c.size, 1)
  assert.equal(c.get('3:0:1'), undefined)
  assert.equal(c.get('4:0:1'), 'c')
  c.set('3:0:2', 'late')   // a read of version 3 that ends after version 4's
  assert.equal(c.has('3:0:2'), false)
  assert.equal(c.size, 1)
})

test('over a career of 400 versions, each with two matches read, the cache holds two values', () => {
  const c = new VersionCache<number>()
  for (let v = -1; v < 400; v++) { c.set(`${v}:0:${v}`, v); c.set(`${v}:-1:0`, v) }
  assert.equal(c.size, 2)
  assert.equal(c.get('399:0:399'), 399)
})

test('a career left for Start empties every cache, so the next career keeps its values from its first version', () => {
  const a = new VersionCache<string>(), b = new VersionCache<number>()
  a.set('120:0:4', 'first career'); b.set('120:0:4', 1)
  forgetVersionCaches()
  assert.equal(a.size, 0); assert.equal(b.size, 0)
  a.set('35:0:4', 'second career')
  assert.equal(a.get('35:0:4'), 'second career')
  assert.equal(a.get('120:0:4'), undefined)
})
