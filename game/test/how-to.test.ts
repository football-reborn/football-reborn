// The How to play page's content (app/how-to.ts): every how.* key of the English catalogue is used by the page, every placeholder
// of its texts names one of the game's own keys or labels, and all nine languages resolve each text and fill every placeholder.
import assert from 'node:assert/strict'
import test, { afterEach } from 'node:test'

import { HOW_TO_BOLD, HOW_TO_GROUPS, HOW_TO_PICTURES, HOW_TERMS, howToText } from '../src/app/how-to.ts'
import { en, type Key } from '../src/i18n/en.ts'
import { applyTexts, LANGS, loadTexts } from '../src/i18n/lang.ts'
import { t } from '../src/i18n/t.ts'

afterEach(async () => { applyTexts('en', await loadTexts('en')) })

const usedKeys = (): string[] => {
  const used = new Set<string>(['how.title', 'how.intro'])
  for (const group of HOW_TO_GROUPS) {
    used.add(group.title)
    for (const section of group.sections) {
      used.add(section.title)
      if (section.text) used.add(section.text)
      for (const point of section.points ?? []) used.add(point)
      if (section.picture) used.add(HOW_TO_PICTURES[section.picture])
    }
  }
  return [...used]
}

const placeholders = (text: string): string[] => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))]

test('the page uses every how.* key of the catalogue, and every placeholder names a term', () => {
  const catalogue: Record<string, string> = en
  const all = Object.keys(catalogue).filter((key) => key.startsWith('how.'))
  const used = usedKeys()
  assert.deepEqual(used.filter((key) => key.startsWith('how.')).sort(), all.sort())
  assert.deepEqual(used.filter((key) => !(key in catalogue)), [])
  for (const key of all) {
    for (const name of placeholders(catalogue[key]!)) assert.ok(name in HOW_TERMS, `${key}: {${name}} has no term`)
  }
  const named = new Set(all.flatMap((key) => placeholders(catalogue[key]!)))
  assert.deepEqual([...named].sort(), Object.keys(HOW_TERMS).sort())
})

test('a term is the game\'s own label, and Simulate to… loses its trailing ellipsis in a sentence', () => {
  assert.equal(t(HOW_TERMS.simulate), 'Simulate to…')
  const text = howToText('how.home.4')
  assert.ok(text.includes(`${HOW_TO_BOLD}Simulate to${HOW_TO_BOLD}`), text)
  assert.ok(!text.includes('…'), text)
})

test('all nine languages resolve every how.* text and fill every placeholder without one left over', async () => {
  const keys = usedKeys() as Key[]
  for (const { id } of LANGS) {
    applyTexts(id, await loadTexts(id))
    for (const key of keys) {
      for (const name of placeholders(t(key))) assert.ok(name in HOW_TERMS, `${id} ${key}: {${name}} has no term`)
      const text = howToText(key)
      assert.ok(text.trim().length > 0, `${id} ${key}: empty`)
      assert.ok(!/\{\w+\}/.test(text), `${id} ${key}: leftover placeholder in "${text}"`)
    }
  }
})
