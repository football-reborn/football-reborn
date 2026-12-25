// a person's look in the v12 content pack. The fixture's first person carries one read from a photo.
import assert from 'node:assert/strict'
import test from 'node:test'

import { buildRuntimePack, validateContentPack } from '../src/index.ts'
import { contentPackFixture, type Json } from './fixture.ts'

const codes = (pack: Json) => validateContentPack(pack).map((e) => e.code)
const withLook = (look: Json) => {
  const pack = contentPackFixture()
  pack.people[0].appearance = { heightCm: 180, ...look }
  return pack
}
const photo = { lookSource: 'https://commons.wikimedia.org/wiki/File:Legend_1.jpg' }

test('a look from a photo, a look set in the editor and no look are valid', () => {
  assert.deepEqual(codes(contentPackFixture()), [])
  assert.deepEqual(codes(withLook({ hairStyle: 'bald', beardStyle: 'full', beardColour: 'grey', lookSource: 'editor' })), [])
  assert.deepEqual(codes(withLook({})), [])
  assert.deepEqual(codes(withLook({ ...photo, skinTone: 'very-dark', lookPhotoDate: '1987' })), [])
})

test('a value off its list, a look with no source or an odd one, and the old hair text are rejected', () => {
  assert.deepEqual(codes(withLook({ ...photo, hairStyle: 'mohawk' })), ['look'])
  assert.deepEqual(codes(withLook({ ...photo, hairColour: 'dark brown' })), ['look'], 'values are keys, not labels')
  assert.deepEqual(codes(withLook({ ...photo, skinTone: 'olive' })), ['look'])
  assert.deepEqual(codes(withLook({ hairStyle: 'crop' })), ['look'], 'a look needs its source')
  assert.deepEqual(codes(withLook({ hairStyle: 'crop', lookSource: 'https://example.com/a.jpg' })), ['look'])
  // a Wikipedia revision that describes the hair, with no photo date
  assert.deepEqual(codes(withLook({ hairStyle: 'ponytail', lookSource: 'https://en.wikipedia.org/w/index.php?title=Ada_Lund&oldid=123' })), [])
  assert.deepEqual(codes(withLook({ hairStyle: 'ponytail', lookSource: 'https://en.wikipedia.org/w/index.php?title=Ada_Lund&oldid=123', lookPhotoDate: '1994' })), ['look'])
  assert.deepEqual(codes(withLook({ hair: 'Dark, short' })), ['look'], 'v12 carries no free hair text')
})

test('a beard colour needs a beard, and a photo date needs a photo in its form', () => {
  assert.deepEqual(codes(withLook({ ...photo, beardColour: 'red' })), ['look'])
  assert.deepEqual(codes(withLook({ ...photo, beardStyle: 'none', beardColour: 'red' })), ['look'])
  assert.deepEqual(codes(withLook({ hairStyle: 'crop', lookSource: 'editor', lookPhotoDate: '1990' })), ['look'])
  assert.deepEqual(codes(withLook({ ...photo, hairStyle: 'crop', lookPhotoDate: '18/05/1994' })), ['look'])
})

test("the runtime pack reads the look's five choices and no sources, and names schema 15 as its source", () => {
  const runtime = buildRuntimePack(contentPackFixture() as never)
  assert.equal(runtime.sourceSchemaVersion, 15)
  assert.deepEqual(Object.keys(runtime.people[0]).sort(), ['birthYear', 'dnaCode', 'firstName', 'heightCm', 'id', 'knownAs', 'lastName', 'look', 'nationality'])
  // the chronicle draws a legend's look under the Legends switch; its source and photo date stay in the editor
  const look = runtime.people[0].look!
  for (const k of Object.keys(look)) assert.ok(['hairStyle', 'hairColour', 'beardStyle', 'beardColour', 'skinTone'].includes(k), k)
  const bare = buildRuntimePack(withLook({}) as never)
  assert.equal(bare.people[0].look, undefined)
})
