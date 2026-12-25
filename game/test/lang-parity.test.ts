// every language the game speaks holds the English catalogue's keys and placeholders, its commentary lines and its country names,
// and its position codes. These loops fail until each language's texts land.
import assert from 'node:assert/strict'
import test, { afterEach } from 'node:test'

import { COMMENTARY_EN } from '../src/i18n/commentary.en.ts'
import { en } from '../src/i18n/en.ts'
import { applyTexts, LANGS, loadTexts, type Lang } from '../src/i18n/lang.ts'
import { COUNTRY_NAMES } from '../src/i18n/countries.ts'
import { positionCode } from '../src/i18n/t.ts'

const OTHER_LANGS = LANGS.map((l) => l.id).filter((id): id is Exclude<Lang, 'en'> => id !== 'en')
const POSITIONS = ['GK', 'LIB', 'LDF', 'CDF', 'RDF', 'LDM', 'CDM', 'RDM', 'LMF', 'CMF', 'RMF', 'LAM', 'CAM', 'RAM', 'LFW', 'CFW', 'RFW'] as const

afterEach(async () => { applyTexts('en', await loadTexts('en')) })

/** The placeholders a text holds, each once, in order of name. */
const holes = (s: string): string => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort().join(' ')

test('every language has every key of the English copy, with its placeholders and the typographic apostrophe, and Polish may add .few keys', async () => {
  for (const lang of OTHER_LANGS) {
    const { table } = await loadTexts(lang)
    assert.deepEqual(Object.keys(en).filter((k) => !(k in table)), [], `${lang}: missing keys`)
    const extra = Object.keys(table).filter((k) => !(k in en))
    if (lang === 'pl') {
      const few = Object.keys(en).filter((k) => k.endsWith('.other')).map((k) => `${k.slice(0, -'.other'.length)}.few`)
      assert.deepEqual(extra.filter((k) => !few.includes(k)), [], 'pl: keys other than .few')
      assert.deepEqual(few.filter((k) => !(k in table)), [], 'pl: a missing .few key')
    } else {
      assert.deepEqual(extra, [], `${lang}: extra keys`)
    }
    for (const [k, text] of Object.entries(table)) {
      const base = k.endsWith('.few') ? `${k.slice(0, -'.few'.length)}.other` : k
      assert.equal(holes(text!), holes(en[base as keyof typeof en]), `${lang}: ${k}`)
      assert.ok(text!.trim() !== '' || en[base as keyof typeof en].trim() === '', `${lang}: ${k} is empty`)
      assert.ok(!text!.includes("'"), `${lang}: ${k} holds a straight apostrophe`)
    }
  }
})

test('every language has every commentary key with as many lines in the same order, a stop line in the same place, and every country has a name', async () => {
  for (const lang of OTHER_LANGS) {
    const { commentary, countries } = await loadTexts(lang)
    assert.deepEqual(Object.keys(commentary).filter((k) => !(lang === 'pl' && k === 'added-time.few')).sort(), Object.keys(COMMENTARY_EN).sort(), `${lang}: commentary keys`)
    for (const [k, lines] of Object.entries(COMMENTARY_EN as Record<string, readonly string[]>)) {
      assert.equal(commentary[k].length, lines.length, `${lang}: ${k} line count`)
      lines.forEach((l, i) => {
        assert.equal(holes(commentary[k][i]), holes(l), `${lang}: ${k} ${i}`)
        assert.equal(commentary[k][i].startsWith('STOP:'), l.startsWith('STOP:'), `${lang}: ${k} ${i}`)
      })
    }
    assert.deepEqual(Object.keys(countries).sort(), Object.keys(COUNTRY_NAMES).sort(), `${lang}: country keys`)
  }
})

test('every position id has a text of at most three characters in each language, all different within a language, and an unknown id comes back as it is', async () => {
  for (const lang of OTHER_LANGS) {
    const texts = await loadTexts(lang)
    const codes = POSITIONS.map((id) => texts.table[`position.${id}`] ?? '')
    for (const [i, id] of POSITIONS.entries()) assert.ok(codes[i].length > 0 && codes[i].length <= 3, `${lang}: position.${id}`)
    assert.equal(new Set(codes).size, POSITIONS.length, `${lang}: position codes differ`)
    applyTexts(lang, texts)
    for (const [i, id] of POSITIONS.entries()) assert.equal(positionCode(id), codes[i], `${lang}: position.${id}`)
    assert.equal(positionCode('XYZ'), 'XYZ', `${lang}: unknown id`)
  }
})
