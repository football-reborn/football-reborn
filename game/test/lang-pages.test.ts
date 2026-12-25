// the framed pages show their texts in the game's language. Every tr() literal and every static text of the match page and the
// intro page is a key of the Italian table, and the assembled pages carry the table.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const HERE = new URL('.', import.meta.url)
const read = (p: string): string => fs.readFileSync(new URL(p, HERE), 'utf8')
const LANG = read('../pages/shared/lang-pages.js')
const MATCH = read('../pages/match/page.html')
const { SCRIPTS } = await import(new URL('../pages/match/assemble.mjs', HERE).href) as { SCRIPTS: string[] }
const PAGE = read('../pages/intro/page.html')

interface PageTexts { it: Record<string, string>; [lang: string]: Record<string, string> }
interface LangPage {
  PAGE_TEXTS: PageTexts
  readonly PAGE_LANG: string
  PAGE_LANGS: { id: string; name: string; flag: string }[]
  tr(key: string, ...args: unknown[]): string
  pageDecimal(s: string): string
  setPageLang(lang: string): boolean
  trPage(root?: unknown): void
}
/** Runs the language script with `prefix` before it, as the page does, and returns what it defines. */
function langPage(prefix = '', globals: Record<string, unknown> = {}): LangPage {
  const ctx: Record<string, unknown> = { ...globals }
  vm.createContext(ctx)
  vm.runInContext(`${prefix}\n${LANG}\n;globalThis.__lang = { PAGE_TEXTS, get PAGE_LANG() { return PAGE_LANG }, PAGE_LANGS, tr, pageDecimal, setPageLang, trPage }`, ctx)
  return ctx.__lang as LangPage
}

const IT = langPage().PAGE_TEXTS.it
const has = (key: string): boolean => Object.prototype.hasOwnProperty.call(IT, key)

test('every tr() literal in the match page and the intro page is a key of the Italian table', () => {
  const missing: string[] = []
  for (const [name, src] of [...SCRIPTS.map((f) => [`match/${f}`, read(`../pages/match/${f}`)] as const), ['intro/page.html', PAGE] as const]) {
    for (const m of src.matchAll(/\btr\(\s*'((?:[^'\\]|\\.)*)'/g)) if (!has(m[1]!)) missing.push(`${name}: ${m[1]}`)
  }
  assert.deepEqual(missing, [])
})

test('every static text and aria-label/title of the match page and the intro page is a key of the Italian table', () => {
  const ALLOW = new Set(['Football Reborn'])
  const strip = (s: string): string => s.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[\s\S]*?-->/g, '')
  const check = (name: string, html: string): string[] => {
    const bad: string[] = []
    for (const m of html.matchAll(/>([^<]+)</g)) {
      const t = m[1]!.trim()
      if (/\p{L}/u.test(t) && !has(t) && !ALLOW.has(t)) bad.push(`${name} text: ${t}`)
    }
    for (const m of html.matchAll(/(?:aria-label|title|data-w)="([^"]+)"/g)) {
      const t = m[1]!
      if (/\p{L}/u.test(t) && !has(t) && !ALLOW.has(t)) bad.push(`${name} attribute: ${t}`)
    }
    return bad
  }
  const intro = PAGE.slice(PAGE.indexOf('<body>'), PAGE.indexOf('<script>'))
  const title = /<title>([^<]*)<\/title>/.exec(PAGE)?.[1] ?? ''
  assert.deepEqual([
    ...check('match/page.html', strip(MATCH.slice(0, MATCH.indexOf('<script')))),
    ...check('intro/page.html', strip(`<title>${title}</title>${intro}`)),
  ], [])
})

test('the page language follows fr-lang, then the device, then English; a mockup opened alone stays English', () => {
  const pick = (prefix: string, globals: Record<string, unknown>): string => langPage(prefix, globals).PAGE_LANG
  const store = (kept: string | null) => ({ localStorage: { getItem: () => kept } })
  const device = (languages: string[]) => ({ navigator: { languages, language: languages[0] } })
  assert.equal(pick('', store('it')), 'en')
  assert.equal(pick('', device(['it-IT'])), 'en')
  assert.equal(pick('const PAGE_HOSTED = true', store('it')), 'it')
  assert.equal(pick('const PAGE_HOSTED = true', store('en')), 'en')
  assert.equal(pick('const PAGE_HOSTED = true', device(['it-IT'])), 'it')
  assert.equal(pick('const PAGE_HOSTED = true', device(['ja-JP', 'it'])), 'it')
  assert.equal(pick('const PAGE_HOSTED = true', device(['sv-SE'])), 'en')
  assert.equal(pick('const PAGE_HOSTED = true', { ...store('ja'), ...device(['it-IT']) }), 'it')
})

test('tr() takes the key, the base of a key after |, and falls back to English; the pages carry the table', async () => {
  const page = langPage('const PAGE_HOSTED = true', { navigator: { languages: ['it-IT'], language: 'it-IT' } })
  assert.equal(page.tr('Clones'), 'Cloni')
  assert.equal(page.tr('On|foul'), 'Su')
  assert.equal(page.tr('{0} is down', 'Dosseva'), 'Dosseva è a terra')
  assert.equal(page.tr('not a key'), 'not a key')
  assert.equal(langPage().tr('On|foul'), 'On')

  const { assemblePage } = await import(new URL('../pages/match/assemble.mjs', import.meta.url).href) as { assemblePage(data: unknown): string }
  const { assembleIntro } = await import(new URL('../pages/intro/assemble.mjs', import.meta.url).href) as { assembleIntro(): string }
  const match = assemblePage({ hosted: true, matches: [], colours: {} })
  const intro = assembleIntro()
  for (const [name, html] of [['the match page', match], ['the intro page', intro]] as const) {
    assert.ok(html.includes('const PAGE_TEXTS'), `${name} carries the table`)
    assert.ok(html.includes('Cronaca della partita') || html.includes('Per cinquantaquattro secoli'), `${name} carries Italian`)
  }
  assert.ok(match.includes('const PAGE_HOSTED = HOSTED;'), 'the match page marks itself hosted')
  assert.ok(intro.includes('const PAGE_HOSTED = true'), 'the intro page marks itself hosted')
})

test('the match page shows the game\'s Italian position codes', async () => {
  const { it } = await import('../src/i18n/it.ts')
  const table = fs.readFileSync(new URL('../pages/shared/lang-pages.js', import.meta.url), 'utf8')
  for (const [key, code] of Object.entries(it).filter(([k]) => k.startsWith('position.')))
    assert.ok(table.includes(`'${key.slice('position.'.length)}|pos': '${code}'`), key)
})

test('PAGE_LANGS names each language in its own name and setPageLang switches both ways', () => {
  const page = langPage('const PAGE_HOSTED = true', { localStorage: { getItem: () => 'en' }, navigator: { languages: ['en-US'], language: 'en-US' } })
  assert.deepEqual(Array.from(page.PAGE_LANGS, (l) => [l.id, l.name]), [
    ['en', 'English'], ['it', 'Italiano'], ['es', 'Español'], ['pt', 'Português'], ['fr', 'Français'],
    ['de', 'Deutsch'], ['tr', 'Türkçe'], ['pl', 'Polski'], ['nl', 'Nederlands'],
  ])
  assert.equal(page.tr('Skip ›'), 'Skip ›')
  assert.equal(page.tr('Language: {0}', 'English'), 'Language: English')
  assert.equal(page.setPageLang('it'), true)
  assert.equal(page.PAGE_LANG, 'it')
  assert.equal(page.tr('Skip ›'), 'Salta ›')
  assert.equal(page.tr('Language: {0}', 'Italiano'), 'Lingua: Italiano')
  assert.equal(page.setPageLang('en'), true)
  assert.equal(page.PAGE_LANG, 'en')
  assert.equal(page.tr('Skip ›'), 'Skip ›')
  assert.equal(page.setPageLang('xx'), false)
  assert.equal(page.PAGE_LANG, 'en')
})

test('PAGE_TEXTS holds every key of the Italian table for each new language and pageDecimal writes a comma unless the page is in English', () => {
  const page = langPage('const PAGE_HOSTED = true', { localStorage: { getItem: () => 'en' }, navigator: { languages: ['en-US'], language: 'en-US' } })
  for (const id of ['es', 'pt', 'fr', 'de', 'tr', 'pl', 'nl']) assert.deepEqual(Object.keys(page.PAGE_TEXTS[id]).sort(), Object.keys(page.PAGE_TEXTS.it).sort(), id)
  assert.equal(page.pageDecimal('6.5'), '6.5')
  page.setPageLang('it')
  assert.equal(page.pageDecimal('6.5'), '6,5')
  page.setPageLang('de')
  assert.equal(page.pageDecimal('6.5'), '6,5')
})

test('the flag drawings of PAGE_LANGS are the same as FLAGS in game/src/components/Flag.tsx, each in a 24 × 16 box with a 1 px outline', () => {
  const page = langPage()
  const src = read('../../game/src/components/Flag.tsx')
  const ids = ['en', 'it', 'es', 'pt', 'fr', 'de', 'tr', 'pl', 'nl']
  const flags = Object.fromEntries([...src.matchAll(new RegExp(`\\b(${ids.join('|')}):\\s*'([^']*)'`, 'g'))].map((m) => [m[1], m[2]]))
  const pageFlags = Object.fromEntries(page.PAGE_LANGS.map((l) => [l.id, l.flag]))
  assert.deepEqual(pageFlags, flags)
  assert.deepEqual(Object.keys(flags).sort(), [...ids].sort())
  for (const [id, flag] of Object.entries(flags)) {
    assert.ok(flag.includes('stroke="currentColor" stroke-width="1"'), `${id}: 1 px outline`)
    assert.ok(flag.startsWith('<rect width='), `${id}: a ground rect`)
  }
  assert.ok(flags.en!.includes('fill="#012169"') && flags.en!.includes('#ffffff') && flags.en!.includes('#c8102e'), 'the UK flag: blue ground, white and red')
  assert.ok(flags.it!.includes('#008c45') && flags.it!.includes('#f4f5f0') && flags.it!.includes('#cd212a'), 'the Italian flag: green, white and red')
  const colours: Record<string, string[]> = {
    es: ['#aa151b', '#f1bf00'], pt: ['#009739', '#fedd00', '#012169'], fr: ['#000091', '#e1000f'],
    de: ['#000000', '#dd0000', '#ffcc00'], tr: ['#e30a17', '#ffffff'], pl: ['#ffffff', '#dc143c'], nl: ['#ae1c28', '#21468b'],
  }
  for (const [id, list] of Object.entries(colours)) for (const c of list) assert.ok(flags[id]!.includes(c), `${id}: ${c}`)
})

test('trPage keeps each original English key and retranslates the same nodes again and again, both ways', () => {
  const text = (value: string) => ({ nodeValue: value, parentElement: { tagName: 'P' } })
  const nodes = [text(' Skip › '), text(' Continue ')]
  const attrs = new Map<string, string>([['aria-label', 'Skip the intro'], ['title', 'Sound']])
  const el = {
    tagName: 'BUTTON',
    getAttribute: (a: string) => attrs.get(a) ?? null,
    setAttribute: (a: string, v: string) => { attrs.set(a, v) },
  }
  const document = {
    documentElement: { lang: '' },
    createTreeWalker: () => { let i = -1; return { get currentNode() { return nodes[i] }, nextNode() { i++; return i < nodes.length } } },
    querySelectorAll: () => [el],
  }
  const page = langPage('const PAGE_HOSTED = true', { document, localStorage: { getItem: () => 'en' }, navigator: { languages: ['en-US'], language: 'en-US' } })
  page.trPage(document)
  assert.deepEqual([nodes[0]!.nodeValue, nodes[1]!.nodeValue, attrs.get('aria-label'), attrs.get('title'), document.documentElement.lang],
    [' Skip › ', ' Continue ', 'Skip the intro', 'Sound', 'en'])
  page.setPageLang('it')
  assert.deepEqual([nodes[0]!.nodeValue, nodes[1]!.nodeValue, attrs.get('aria-label'), attrs.get('title'), document.documentElement.lang],
    [' Salta › ', ' Continua ', 'Salta l’intro', 'Audio', 'it'])
  page.setPageLang('en')
  assert.deepEqual([nodes[0]!.nodeValue, nodes[1]!.nodeValue, attrs.get('aria-label'), attrs.get('title'), document.documentElement.lang],
    [' Skip › ', ' Continue ', 'Skip the intro', 'Sound', 'en'])
  page.setPageLang('it')
  assert.deepEqual([nodes[0]!.nodeValue, nodes[1]!.nodeValue, attrs.get('aria-label'), attrs.get('title'), document.documentElement.lang],
    [' Salta › ', ' Continua ', 'Salta l’intro', 'Audio', 'it'])
})
