// Threat T1 (THREATS.md) on the ways an almanac enters the game from outside: a file the player opens, the online editor's passage
// and the editor's shelf list.
import assert from 'node:assert/strict'
import test from 'node:test'

import { EDITOR_ORIGIN, editorOrigin, shelfOrigin } from '../build-tools/origins.ts'
import { prt053, prt057, prt058, prt059 } from './almanac-file-rows.ts'

test('T1: an oversized, garbled, cut short or invalid almanac file is refused and nothing is kept (PRT-053)', prt053)
test('T1: an almanac is taken from the online editor alone, and only when it opened the game (PRT-057)', prt057)
test('T1: the list of the editor\'s almanacs is heard from the editor\'s frame alone and checked entry by entry (PRT-058)', prt058)
test('T1: an almanac of the editor\'s list is heard from the editor\'s frame alone, and a malformed answer opens nothing (PRT-059)', prt059)

test('T1: a published build takes almanacs from the online editor alone, the app from none, and only a local address stands in for it', () => {
  assert.equal(editorOrigin({}), EDITOR_ORIGIN)
  assert.equal(editorOrigin({ GAME_SERVE: 'build' }), EDITOR_ORIGIN)
  assert.equal(editorOrigin({ GAME_SERVE: 'app' }), '')
  assert.equal(editorOrigin({ GAME_SERVE: 'preview', LOCAL_EDITOR_ORIGIN: 'http://127.0.0.1:4700' }), 'http://127.0.0.1:4700')
  for (const GAME_SERVE of ['build', 'app']) assert.throws(() => editorOrigin({ GAME_SERVE, LOCAL_EDITOR_ORIGIN: 'http://127.0.0.1:4700' }), /published build/)
  for (const LOCAL_EDITOR_ORIGIN of ['https://elsewhere.example.org', '*', 'http://127.0.0.1:4700/path']) assert.throws(() => editorOrigin({ LOCAL_EDITOR_ORIGIN }), /must be/)
  assert.equal(shelfOrigin({}), '')
  assert.equal(shelfOrigin({ GAME_SERVE: 'build' }), EDITOR_ORIGIN)
  assert.equal(shelfOrigin({ GAME_SERVE: 'app' }), '')
  assert.equal(shelfOrigin({ GAME_SERVE: 'preview' }), '')
  assert.equal(shelfOrigin({ GAME_SERVE: 'preview', LOCAL_EDITOR_ORIGIN: 'http://127.0.0.1:4700' }), 'http://127.0.0.1:4700')
})
