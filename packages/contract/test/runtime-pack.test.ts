import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { test } from 'node:test'

import { buildRuntimePack, validateContentPack } from '../src/index.ts'
import { writeRuntimePack } from '../src/write.ts'
import { contentPackFixture } from './fixture.ts'

const CLI = fileURLToPath(new URL('../src/write.ts', import.meta.url))

function scratch() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contract-unit-'))
  const source = path.join(dir, 'content-pack.json')
  fs.writeFileSync(source, JSON.stringify(contentPackFixture()))
  return { dir, source, out: path.join(dir, 'build', 'runtime-pack.json') }
}

test('a valid content pack is written as its runtime pack, with raw and gzip sizes reported', (t) => {
  const { dir, source, out } = scratch()
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const result = writeRuntimePack(source, out)
  assert.equal(result.ok, true)
  const bytes = fs.readFileSync(out)
  assert.deepEqual(JSON.parse(bytes.toString('utf8')), buildRuntimePack(contentPackFixture() as never))
  assert.deepEqual(result.ok && { bytes: result.bytes, gzipBytes: result.gzipBytes }, { bytes: bytes.length, gzipBytes: gzipSync(bytes).length })
  assert.deepEqual(fs.readdirSync(path.dirname(out)).sort(), ['runtime-pack.json', 'runtime-pack.json.gz'])
})

test('the CLI exits 1 and names the error code when the content pack is invalid', (t) => {
  const { dir, source, out } = scratch()
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.writeFileSync(source, JSON.stringify({ ...contentPackFixture(), schemaVersion: 7 }))
  const run = spawnSync(process.execPath, [CLI, source, out], { encoding: 'utf8' })
  assert.equal(run.status, 1)
  assert.match(run.stderr, /schema-version/)
  assert.equal(fs.existsSync(out), false)
})

test('the CLI exits 0 and prints the raw and gzip sizes when the content pack is valid', (t) => {
  const { dir, source, out } = scratch()
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const run = spawnSync(process.execPath, [CLI, source, out], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  const bytes = fs.readFileSync(out)
  assert.match(run.stdout, new RegExp(`${bytes.length} bytes raw, ${gzipSync(bytes).length} bytes gzip`))
})

test('a real club with its kits is accepted, and the kits stay out of the runtime pack', () => {
  const pack = contentPackFixture()
  pack.clubs[0].homeKit = {
    shirt: '#c8102e', pattern: 'plain', trim: '#f2b705', shorts: '#c8102e', socks: '#c8102e',
    source: 'https://www.example.org/news/kit', sourceRead: '2026-11-07', tradition: ['socks'],
  }
  pack.clubs[0].awayKit = { shirt: '#ede6d6', pattern: 'plain', trim: '#c8102e', shorts: '#ede6d6', socks: '#ede6d6', source: 'editor' }
  assert.deepEqual(validateContentPack(pack), [])
  assert.deepEqual(Object.keys(buildRuntimePack(pack as never).clubs[0]), ['id', 'name', 'longName', 'shortName', 'country'])
})

// the chronicle dresses a fictional club in its real club's kits
test("a fictional club carries the home and away kits of its first original with a home kit", async () => {
  const { fictionalKits } = await import('../src/runtime.ts')
  const kit = (shirt: string) => ({ shirt, pattern: 'stripes', patternColour: '#ffffff', trim: '#000000', shorts: '#000000', socks: '#000000', description: 'x', source: 'page' })
  const clubs = new Map<number, { homeKit?: unknown; awayKit?: unknown }>([[1, {}], [2, { homeKit: kit('#ff0000'), awayKit: kit('#0000ff') }], [3, { homeKit: kit('#00ff00') }]])
  const both = fictionalKits({ originals: [1, 2, 3] }, clubs)
  assert.equal(both.homeKit?.shirt, '#ff0000')
  assert.equal(both.awayKit?.shirt, '#0000ff')
  assert.ok(!('source' in both.homeKit!), 'the kit\'s source stays in the editor')
  assert.deepEqual(Object.keys(fictionalKits({ originals: [3] }, clubs)), ['homeKit'])
  assert.deepEqual(fictionalKits({ originals: [1] }, clubs), {})
})
