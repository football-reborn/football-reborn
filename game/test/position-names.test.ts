// UI-3480: a screen reader says every position by its full name. The match page's language table and the game's catalogue hold
// the same names in every language, and a position name is never a code or a duplicate.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import test, { afterEach } from 'node:test'
import vm from 'node:vm'

import { applyTexts, LANGS, loadTexts, type Lang } from '../src/i18n/lang.ts'
import { positionName } from '../src/i18n/t.ts'

const POSITIONS = ['GK', 'LIB', 'LDF', 'CDF', 'RDF', 'LDM', 'CDM', 'RDM', 'LMF', 'CMF', 'RMF', 'LAM', 'CAM', 'RAM', 'LFW', 'CFW', 'RFW'] as const
const LANG = fs.readFileSync(new URL('../pages/shared/lang-pages.js', import.meta.url), 'utf8')

/** Runs the page's language script and returns its tables and tr(). */
function langPage(): { PAGE_TEXTS: Record<string, Record<string, string>>; POSITION_NAMES: Record<string, string>; tr(key: string): string } {
  const ctx: Record<string, unknown> = {}
  vm.createContext(ctx)
  vm.runInContext(`${LANG}\n;globalThis.__lang = { PAGE_TEXTS, POSITION_NAMES, tr }`, ctx)
  return ctx.__lang as { PAGE_TEXTS: Record<string, Record<string, string>>; POSITION_NAMES: Record<string, string>; tr(key: string): string }
}

afterEach(async () => { applyTexts('en', await loadTexts('en')) })

test('the match page and the game hold the same full position names in every language', async () => {
  const page = langPage()
  const pageNames = JSON.parse(JSON.stringify(page.POSITION_NAMES)) as Record<string, string>
  const pageTexts = JSON.parse(JSON.stringify(page.PAGE_TEXTS)) as Record<string, Record<string, string>>
  const en = (await loadTexts('en')).table
  assert.deepEqual(pageNames, Object.fromEntries(POSITIONS.map((id) => [id, en[`position-name.${id}`]])))
  for (const { id } of LANGS) {
    const table = (await loadTexts(id as Lang)).table
    for (const p of POSITIONS) {
      const english = en[`position-name.${p}`]!
      if (id === 'en') assert.equal(page.tr(`${english}|posname`), english, `en: ${p}`)
      else assert.equal(pageTexts[id]?.[`${english}|posname`], table[`position-name.${p}`], `${id}: ${p}`)
    }
  }
})

test('every position name is longer than its code, distinct within its language, and comes back for an unknown id', async () => {
  for (const { id } of LANGS) {
    const texts = await loadTexts(id as Lang)
    const names = POSITIONS.map((p) => texts.table[`position-name.${p}`] ?? '')
    for (const [i, p] of POSITIONS.entries()) {
      assert.ok(names[i]!.length > p.length, `${id}: position-name.${p} is longer than ${p}`)
    }
    assert.equal(new Set(names).size, POSITIONS.length, `${id}: position names differ`)
    applyTexts(id as Lang, texts)
    for (const [i, p] of POSITIONS.entries()) assert.equal(positionName(p), names[i], `${id}: position-name.${p}`)
    assert.equal(positionName('XYZ'), 'XYZ', `${id}: unknown id`)
  }
})
