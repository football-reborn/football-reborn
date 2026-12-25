// a career's file name (runtime-design §13.4): the club folded to ASCII and to a short hyphenated slug, `career` when nothing is
// left, and the season before `.frsave`.
import assert from 'node:assert/strict'
import test from 'node:test'

import { careerFileName } from '../src/app/career-file.ts'

test('the file name is football-reborn-<club>-season-<n>.frsave, the club in lower case', () => {
  assert.equal(careerFileName('Taurinum', 3), 'football-reborn-taurinum-season-3.frsave')
  assert.equal(careerFileName('Test Club', 12), 'football-reborn-test-club-season-12.frsave')
})

test('accents fold to ASCII and letters that do not decompose fold by hand', () => {
  assert.equal(careerFileName('Café Olé', 1), 'football-reborn-cafe-ole-season-1.frsave')
  assert.equal(careerFileName('Crème Brûlée', 2), 'football-reborn-creme-brulee-season-2.frsave')
  assert.equal(careerFileName('Über Club', 1), 'football-reborn-uber-club-season-1.frsave')
  assert.equal(careerFileName('Kølig Klub', 1), 'football-reborn-kolig-klub-season-1.frsave')
  assert.equal(careerFileName('Łabędź', 1), 'football-reborn-labedz-season-1.frsave')
  assert.equal(careerFileName('Straße', 1), 'football-reborn-strasse-season-1.frsave')
})

test('punctuation and spaces become one hyphen between words, none at the ends', () => {
  assert.equal(careerFileName('Club & Co.', 1), 'football-reborn-club-co-season-1.frsave')
  assert.equal(careerFileName('  --Club__Name!!  ', 1), 'football-reborn-club-name-season-1.frsave')
  assert.equal(careerFileName('A.B.C', 1), 'football-reborn-a-b-c-season-1.frsave')
})

test('a null club, an empty one or one of nothing but punctuation gives career', () => {
  for (const club of [null, '', '   ', '---', '!!!']) {
    assert.equal(careerFileName(club, 5), 'football-reborn-career-season-5.frsave')
  }
})

test('a long club is cut to at most 40 characters, with no hyphen left at the end', () => {
  const long = careerFileName('a'.repeat(60), 1)
  assert.equal(long, `football-reborn-${'a'.repeat(40)}-season-1.frsave`)
  const words = careerFileName(`${'b'.repeat(39)} tail`, 1)
  assert.equal(words, `football-reborn-${'b'.repeat(39)}-season-1.frsave`)
  const slug = words.slice('football-reborn-'.length, -'-season-1.frsave'.length)
  assert.ok(slug.length <= 40)
  assert.ok(!slug.endsWith('-'))
})

test('a name of path characters stays a plain file name with no directory or traversal', () => {
  const name = careerFileName('../../etc/passwd', 1)
  assert.equal(name, 'football-reborn-etc-passwd-season-1.frsave')
  assert.ok(!name.includes('/') && !name.includes('\\') && !name.includes('..'))
  assert.match(name, /^football-reborn-[a-z0-9]+(?:-[a-z0-9]+)*-season-\d+\.frsave$/)
  const win = careerFileName('..\\..\\Club:Name', 2)
  assert.equal(win, 'football-reborn-club-name-season-2.frsave')
})
