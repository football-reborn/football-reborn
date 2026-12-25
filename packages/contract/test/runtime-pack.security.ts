// T1 (THREATS.md): a malformed or hostile content pack is rejected with a named error, and the
// runtime pack is neither written nor overwritten. Run through the security flow (scripts/security.ts).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

import { writeRuntimePack } from '../src/write.ts'
import { contentPackFixture, type Json } from './fixture.ts'

const PREVIOUS = '{"previous":"runtime pack"}'

function assertRejectedWithoutOutput(input: string, code: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'contract-t1-'))
  try {
    const source = path.join(dir, 'content-pack.json')
    fs.writeFileSync(source, input)

    const fresh = path.join(dir, 'fresh', 'runtime-pack.json')
    const first = writeRuntimePack(source, fresh)
    assert.equal(first.ok, false)
    assert.deepEqual(first.ok ? [] : first.errors.map((e) => e.code), [code])
    assert.equal(fs.existsSync(path.dirname(fresh)), false, 'nothing is written for a rejected pack')

    const existingDir = path.join(dir, 'existing')
    fs.mkdirSync(existingDir)
    const existing = path.join(existingDir, 'runtime-pack.json')
    fs.writeFileSync(existing, PREVIOUS)
    const second = writeRuntimePack(source, existing)
    assert.equal(second.ok, false)
    assert.equal(fs.readFileSync(existing, 'utf8'), PREVIOUS, 'the previous runtime pack is kept')
    assert.deepEqual(fs.readdirSync(existingDir), ['runtime-pack.json'], 'no temporary file is left behind')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

const mutated = (change: (pack: Json) => void) => {
  const pack = contentPackFixture()
  change(pack)
  return JSON.stringify(pack)
}

test('T1: wrong schemaVersion is rejected and no runtime pack is written', () => {
  assertRejectedWithoutOutput(mutated((p) => { p.schemaVersion = 13 }), 'schema-version')
})

test('T1: player missing a required field is rejected and no runtime pack is written', () => {
  assertRejectedWithoutOutput(mutated((p) => { delete p.players[0].role }), 'missing-field')
})

test('T1: rating 256 is rejected and no runtime pack is written', () => {
  assertRejectedWithoutOutput(mutated((p) => { p.players[0].finishing = 256 }), 'rating-range')
})

test('T1: two legends sharing a DNA code are rejected and no runtime pack is written', () => {
  assertRejectedWithoutOutput(mutated((p) => { p.people[1].dnaCode = p.people[0].dnaCode }), 'dna-code')
})

test('T1: two legends sharing a Wikidata QID are rejected and no runtime pack is written', () => {
  assertRejectedWithoutOutput(mutated((p) => { p.people[1].sources = p.people[0].sources }), 'duplicate-qid')
})

test('T1: a club with no fictional counterpart is rejected and no runtime pack is written', () => {
  assertRejectedWithoutOutput(mutated((p) => { p.clubs.push({ ...p.clubs[0], id: 999999, sources: [{ type: 'wikidata', reference: 'Q999999' }] }); p.counts.clubs++ }), 'fictional-club')
})

test('T1: two fictional clubs sharing an id are rejected and no runtime pack is written', () => {
  assertRejectedWithoutOutput(mutated((p) => { p.fictionalClubs[1].id = p.fictionalClubs[0].id }), 'fictional-club')
})

test('T1: dangling club reference is rejected and no runtime pack is written', () => {
  assertRejectedWithoutOutput(mutated((p) => { p.players[0].club = 999999 }), 'dangling-ref')
})

test('T1: a fictional club naming a missing original is rejected and no runtime pack is written', () => {
  assertRejectedWithoutOutput(mutated((p) => { p.fictionalClubs[0].originals.push(999999) }), 'dangling-ref')
})

test('T1: a fictional club with no originals is rejected and no runtime pack is written', () => {
  assertRejectedWithoutOutput(mutated((p) => { p.fictionalClubs[1].originals.push(...p.fictionalClubs[0].originals); delete p.fictionalClubs[0].originals }), 'fictional-club')
})

test('T1: two fictional clubs sharing an original are rejected and no runtime pack is written', () => {
  assertRejectedWithoutOutput(mutated((p) => { p.fictionalClubs[1].originals.push(p.fictionalClubs[0].originals[0]) }), 'fictional-club')
})

test('T1: non-JSON content is rejected and no runtime pack is written', () => {
  assertRejectedWithoutOutput(JSON.stringify(contentPackFixture()).slice(0, 200), 'not-json')
})
