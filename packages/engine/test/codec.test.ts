// The codec and the world checks (runtime-design §9.15): the rows of codec-rows.ts, which specs/adapters/save.ts runs too.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'

import { ENGINE_VERSION, createWorld, decodeWorld, encodeWorld, validateWorld } from '../src/index.ts'
import { pack, sav001, sav006, sav013, sav014 } from './codec-rows.ts'

test('SAV-001: a world decoded from its JSON has the worldHash of the world it was encoded from, at every command of two careers', sav001)
test('SAV-006: decodeWorld refuses each broken value with its code and loads the unbroken world', sav006)
test('SAV-013: condition, development, season and career stats survive the save; out-of-range values are refused with range', sav013)
test('SAV-014: names, numbers, rows and retired records survive the save; a repeated number, a bad code, a generation past its counter and a living retired clone are refused with identity', sav014)

test('decodeWorld refuses what is not a world, and names the paths of a field missing and a field unknown', () => {
  for (const v of [null, 3, 'world', [], { worldVersion: 2 }]) assert.ok('errors' in decodeWorld(v))
  const errors = validateWorld({ worldVersion: 2, extra: true })
  assert.ok(errors.some((e) => e.code === 'shape' && e.path === 'world.extra' && e.detail === 'unknown field'))
  assert.ok(errors.some((e) => e.code === 'shape' && e.path === 'world.seed' && e.detail === 'missing'))
})

test('decodeWorld stops at 50 errors', () => {
  const clones = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [i + 1, {}]))
  assert.equal(validateWorld({ worldVersion: 2, clones }).length, 50)
})

test('decodeWorld sets a clone\'s role to the line of his main position and leaves a consistent world identical', () => {
  const world = createWorld(pack, { seed: 'role-line', userClubId: pack.league.clubIds[0] })
  const json = JSON.parse(JSON.stringify(encodeWorld(world))) as ReturnType<typeof encodeWorld>
  const consistent = decodeWorld(JSON.parse(JSON.stringify(json)))
  assert.ok('world' in consistent)
  assert.deepEqual(encodeWorld(consistent.world), json)

  const id = Object.values(json.clones)[0].id
  json.clones[id] = { ...json.clones[id], role: 'D', mainPosition: 'CDM' }
  const before = json.clones[id]
  const d = decodeWorld(JSON.parse(JSON.stringify(json)))
  assert.ok('world' in d)
  const after = d.world.clones[id]
  assert.equal(after.role, 'M')
  assert.deepEqual(after, { ...before, role: 'M', potential: Uint8Array.from(before.potential) })
})

test('ENGINE_VERSION is the engine package\'s version', () => {
  assert.equal(ENGINE_VERSION, JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version)
})
