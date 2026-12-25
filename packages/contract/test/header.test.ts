// checkRuntimePack (runtime-design §4.4): the header checks the worker runs on a runtime pack before it builds the index
// (T1), and the gzip copy writeRuntimePack writes beside the JSON.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { test } from 'node:test'

import { CATEGORY_GROUPS, RUNTIME_VERSION, SCHEMA_VERSION, buildRuntimePack, checkRuntimePack, type ContentPack } from '../src/index.ts'
import { writeRuntimePack } from '../src/write.ts'
import { contentPackFixture, type Json } from './fixture.ts'

const runtime = (): Json => buildRuntimePack(contentPackFixture() as ContentPack) as unknown as Json
const codes = (x: unknown) => checkRuntimePack(x).map((e) => e.code)

test('the runtime pack of the fixture passes the header check', () => {
  assert.deepEqual(checkRuntimePack(runtime()), [])
})

test('a value that is not a runtime pack object, or lacks one of its arrays, is rejected shape', () => {
  for (const x of [null, 7, 'pack', [], {}]) assert.deepEqual(codes(x), ['shape'], JSON.stringify(x))
  const p = runtime()
  delete p.players
  assert.deepEqual(codes(p), ['shape'])
})

test('a runtime version or source schema version other than the contract\'s is rejected schema-version', () => {
  for (const [key, value] of [['runtimeVersion', RUNTIME_VERSION - 1], ['runtimeVersion', RUNTIME_VERSION + 1], ['sourceSchemaVersion', SCHEMA_VERSION - 1]] as const) {
    assert.deepEqual(codes({ ...runtime(), [key]: value }), ['schema-version'], `${key}=${value}`)
  }
})

test('a count that differs from its array, or a missing count, is rejected counts', () => {
  for (const key of ['competitions', 'clubs', 'fictionalClubs', 'people', 'players', 'coaches']) {
    const p = runtime()
    p.counts[key] += 1
    assert.deepEqual(codes(p), ['counts'], key)
  }
  const p = runtime()
  delete p.counts.coaches
  assert.deepEqual(codes(p), ['counts'])
})

test('a pack whose one competition lacks the league size of clubs, or with two competitions, is rejected league', () => {
  const short = runtime()
  delete short.fictionalClubs[19].competition
  assert.deepEqual(codes(short), ['league'])
  const two = runtime()
  two.competitions.push({ ...two.competitions[0], id: 2 })
  two.counts.competitions = 2
  assert.deepEqual(codes(two), ['league'])
})

test('a first or last player without one of the 60 sub-attributes is rejected missing-field', () => {
  const subs = Object.entries(CATEGORY_GROUPS).flatMap(([, attrs]) => attrs)
  assert.equal(subs.length, 60)
  for (const at of [0, 1]) {
    for (const key of [subs[0], subs[59]]) {
      const p = runtime()
      delete p.players[at][key]
      assert.deepEqual(codes(p), ['missing-field'], `players.${at}.${key}`)
    }
    const p = runtime()
    p.players[at].sliding = '175'
    assert.deepEqual(codes(p), ['missing-field'], `players.${at}.sliding as a string`)
  }
})

test('writeRuntimePack writes runtime-pack.json.gz beside the JSON, and its gunzip is the JSON', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contract-header-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const source = path.join(dir, 'content-pack.json'), out = path.join(dir, 'build', 'runtime-pack.json')
  fs.writeFileSync(source, JSON.stringify(contentPackFixture()))
  const result = writeRuntimePack(source, out)
  assert.ok(result.ok)
  const json = fs.readFileSync(out), gz = fs.readFileSync(`${out}.gz`)
  assert.deepEqual(gunzipSync(gz), json)
  assert.equal(result.gzipBytes, gz.length)
  assert.deepEqual(fs.readdirSync(path.dirname(out)).sort(), ['runtime-pack.json', 'runtime-pack.json.gz'])
})

test('a rejected content pack leaves both the JSON and the gzip runtime pack as they were', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contract-header-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const source = path.join(dir, 'content-pack.json'), out = path.join(dir, 'runtime-pack.json')
  fs.writeFileSync(source, JSON.stringify(contentPackFixture()))
  assert.ok(writeRuntimePack(source, out).ok)
  const before = [fs.readFileSync(out), fs.readFileSync(`${out}.gz`)]
  fs.writeFileSync(source, JSON.stringify({ ...contentPackFixture(), schemaVersion: 7 }))
  assert.equal(writeRuntimePack(source, out).ok, false)
  assert.deepEqual([fs.readFileSync(out), fs.readFileSync(`${out}.gz`)], before)
  assert.deepEqual(fs.readdirSync(dir).sort(), ['content-pack.json', 'runtime-pack.json', 'runtime-pack.json.gz'])
})
