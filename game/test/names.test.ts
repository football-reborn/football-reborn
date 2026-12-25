// The name switch (DEC-25, DEC-53): cloneNameText's three forms under both modes, a clone with no legend's name, the club names,
// the mode kept through a storage that throws (as the match page keeps it), the scramble ported from names-switch.js, and page
// 151's first-name check against the engine's rule (WM-233).
import assert from 'node:assert/strict'
import test from 'node:test'

import { firstNameError } from '@football-reborn/engine'

import { firstNameProblem } from '../src/app/first-name.ts'
import { clubNameText, cloneNameText } from '../src/i18n/names.ts'
import { GLYPHS, scrambleAt } from '../src/app/names-switch.ts'
import { NAMES_KEY, openMode, readMode, writeMode } from '../src/stores/names.ts'
import type { CloneNameView } from '../src/worker/protocol.ts'

// A made-up legend whose surname opens with a particle: his DNA name keeps it whole, "Di Rocco ’97", never "Rocco".
const diRocco: CloneNameView = { firstName: 'Marco', dnaCode: 'DRC', generation: 1, dnaName: 'Di Rocco', dnaPrimeYear: 1997 }
const noLegend: CloneNameView = { ...diRocco, dnaName: null, dnaPrimeYear: null }

test('mode clone: full is first name, code and generation; first is the first name; first-code drops the generation', () => {
  assert.equal(cloneNameText(diRocco, 'clone', 'full'), 'Marco DRC-1')
  assert.equal(cloneNameText(diRocco, 'clone', 'first'), 'Marco')
  assert.equal(cloneNameText(diRocco, 'clone', 'first-code'), 'Marco DRC')
  assert.equal(cloneNameText({ ...diRocco, generation: 3 }, 'clone'), 'Marco DRC-3')
})

test('mode dna: full is the legend with his prime year, as Di Rocco ’97, the particle of his surname kept; the short forms are the legend alone', () => {
  assert.equal(cloneNameText(diRocco, 'dna', 'full'), 'Di Rocco ’97')
  assert.equal(cloneNameText(diRocco, 'dna', 'first'), 'Di Rocco')
  assert.equal(cloneNameText(diRocco, 'dna', 'first-code'), 'Di Rocco')
  assert.equal(cloneNameText({ ...diRocco, dnaPrimeYear: 2005 }, 'dna'), 'Di Rocco ’05')
  assert.equal(cloneNameText({ ...diRocco, dnaPrimeYear: null }, 'dna'), 'Di Rocco')
})

test('a null dnaName gives the clone’s text in both modes', () => {
  for (const form of ['full', 'first', 'first-code'] as const) assert.equal(cloneNameText(noLegend, 'dna', form), cloneNameText(noLegend, 'clone', form))
})

test('a club shows its Latin name under Clones and the real club under Legends, the Latin one when it has none', () => {
  const club = { name: 'Taurinum', realName: 'Real Taurinum' }
  assert.equal(clubNameText(club, 'clone'), 'Taurinum')
  assert.equal(clubNameText(club, 'dna'), 'Real Taurinum')
  assert.equal(clubNameText({ ...club, realName: null }, 'dna'), 'Taurinum')
})

test('the mode is kept under fr-names as the match page keeps it, legends or clones; a storage that throws, holds nothing or holds another value gives clone', () => {
  const kept = new Map<string, string>()
  const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }
  assert.equal(readMode(storage), 'clone')
  writeMode(storage, 'dna')
  assert.equal(kept.get(NAMES_KEY), 'legends')
  assert.equal(readMode(storage), 'dna')
  writeMode(storage, 'clone')
  assert.equal(kept.get(NAMES_KEY), 'clones')
  assert.equal(readMode(storage), 'clone')
  kept.set(NAMES_KEY, 'Legends')
  assert.equal(readMode(storage), 'clone')
  const throwing = { getItem: () => { throw new Error('SecurityError') }, setItem: () => { throw new Error('QuotaExceededError') } }
  assert.equal(readMode(throwing), 'clone')
  assert.doesNotThrow(() => writeMode(throwing, 'dna'))
  assert.equal(readMode(undefined), 'clone')
})

test('a page opens with the game\'s old dna or clone read and rewritten as legends or clones; legends and clones stay as they are', () => {
  const kept = new Map<string, string>()
  const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }
  for (const [was, mode, now] of [['dna', 'dna', 'legends'], ['clone', 'clone', 'clones'], ['legends', 'dna', 'legends'], ['clones', 'clone', 'clones']] as const) {
    kept.set(NAMES_KEY, was)
    assert.equal(openMode(storage), mode, was)
    assert.equal(kept.get(NAMES_KEY), now, was)
  }
  kept.clear()
  assert.equal(openMode(storage), 'clone')
  assert.equal(kept.has(NAMES_KEY), false)
  assert.equal(openMode({ getItem: () => { throw new Error('SecurityError') }, setItem: () => { throw new Error('QuotaExceededError') } }), 'clone')
})

test('the scramble, as names-switch.js: the old text at 0, the new at 1, glyphs between, the characters the two share kept, the first that differ turning first', () => {
  const [from, to] = ['Marco DRC-1', 'Di Rocco ’97']
  assert.equal(scrambleAt(from, to, 0), from)
  assert.equal(scrambleAt(from, to, 1), to)
  assert.equal(scrambleAt(from, from, 0.5), from)
  const glyph = (s: string) => [...s].filter((c) => GLYPHS.includes(c)).length
  const mid = scrambleAt(from, to, 0.3)
  assert.ok(glyph(mid) > 0, mid)
  assert.equal([...mid].length, Math.max([...from].length, [...to].length))
  // at u just above 0 only the first differing character has turned; by u = 0.99 the first ones have come out as the new name's
  const early = scrambleAt(from, to, 0.01)
  assert.equal(glyph(early), 1, early)
  const late = [...scrambleAt(from, to, 0.99)], target = [...to]
  assert.deepEqual(late.slice(0, 3), target.slice(0, 3))
  // a name whose text is shared up to a point keeps that part: only the differing tail turns
  assert.equal(scrambleAt('Pep ABC-1', 'Pep ABC-2', 0.5).slice(0, 8), 'Pep ABC-')
})

test('page 151’s first-name check refuses exactly the names the engine refuses', () => {
  const cases = ['Pep', 'Zinédine', 'Jean-Marie', 'D’Artagnan', "O'Neill", 'Ana Lucía', '', 'pep', 'Pep2', 'Pep!', ' Pep', '-Pep',
    'A'.repeat(20), 'A'.repeat(21), 'Ågot', 'Łukasz', 'Ñandú', 'Ölmez', '😀', 'İlkay', 'ǅemal']
  for (const name of cases) assert.equal(firstNameProblem(name) === null, firstNameError(name) === null, `"${name}"`)
  assert.equal(firstNameProblem(''), 'length')
  assert.equal(firstNameProblem('Pep2'), 'digit')
  assert.equal(firstNameProblem('Pep!'), 'chars')
  assert.equal(firstNameProblem('pep'), 'capital')
})
