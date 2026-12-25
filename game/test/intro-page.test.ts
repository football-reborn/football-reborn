// the game's intro page, put together by game/pages/intro/assemble.mjs: every mark of page.html filled in, the bundled faces
// inlined, and Continue telling the game.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const MODULE = new URL('../pages/intro/assemble.mjs', import.meta.url).href
const { assembleIntro } = await import(MODULE) as { assembleIntro(): string }
const source = fs.readFileSync(new URL('../pages/intro/page.html', import.meta.url), 'utf8')
const page = assembleIntro()
const script = /<script>\n([\s\S]*)\n<\/script>/.exec(page)?.[1] ?? ''

/** The part of `src` from `from` up to `to`. */
const slice = (src: string, from: string, to: string) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)))

test('the intro page has every mark filled in, one intro section and the panel with its names switch hidden', () => {
  for (const mark of ['/*__FONTS__*/', '/*__LANG__*/', '/*__LOOK__*/']) {
    assert.equal(source.split(mark).length, 2, `page.html has ${mark} once`)
    assert.ok(!page.includes(mark), `${mark} filled in`)
  }
  assert.equal(page.split('<section class="screen intro" id="intro"').length, 2)
  assert.match(page, /<div class="seg names" id="names"[^>]* hidden>/)
})

test('the intro page reads no font service and inlines Oxanium and Black Ops One', () => {
  assert.ok(!/fonts\.(googleapis|gstatic)\.com/.test(page))
  const faces = [...page.matchAll(/@font-face\{font-family:'([^']+)'[^}]*src:url\(data:font\/woff2;base64,([A-Za-z0-9+/=]+)\)/g)]
  assert.deepEqual(faces.map((f) => f[1]), ['Oxanium', 'Oxanium', 'Black Ops One', 'Black Ops One'])
  for (const f of faces) assert.equal(Buffer.from(f[2]!, 'base64').subarray(0, 4).toString('latin1'), 'wOF2')
})

test('the intro page\'s script compiles, needs nothing it does not hold, and its Continue tells the game', () => {
  assert.doesNotThrow(() => new vm.Script(script))
  for (const other of ['Beep.', 'Squad.', 'show(', 'D.legends', 'NAMES.']) assert.ok(!script.includes(other), `no ${other}`)
  assert.match(script, /\$\('#introGo'\)\.onclick = \(\) => \{ Intro\.stop\(\); parent\.postMessage\(\{ fr: 'intro-done' \}, location\.origin\) \}/)
  assert.ok(script.includes("$('#intro').hidden = false; Intro.start()\n"))
})

test('the sound is on at the first opening in the app alone, and a kept choice wins everywhere', () => {
  const panel = slice(script, 'let soundOn = false', 'function paintSound')
  const on = (hash: string, kept: string | null) =>
    vm.runInNewContext(`${panel}\nsoundOn`, { location: { hash }, localStorage: { getItem: () => kept } }) as boolean
  assert.deepEqual([on('#app', null), on('#app', '1'), on('#app', '0')], [true, true, false])
  assert.deepEqual([on('', null), on('', '1'), on('', '0')], [false, true, false])
  assert.ok(script.trimEnd().endsWith('if (IN_APP && soundOn) startSound()'))
})

test('the hosted intro carries the flag key and its menu from PAGE_LANGS, and a choice posts intro-lang', () => {
  // the markup is hidden until the script builds the flag key and its menu
  assert.match(source, /<div class="ix-langs" id="ixLangs" data-testid="intro-langs" hidden><\/div>/)
  assert.ok(page.includes('const PAGE_LANGS = ['), 'the page carries the languages')
  assert.ok(page.includes("'English'") && page.includes("'Italiano'"), 'each language in its own name')
  assert.ok(page.includes("flag: '<rect"), 'each language carries its flag drawing')
  assert.ok(script.includes("btn.dataset.testid = 'btn-intro-lang'"), 'one flag key')
  assert.ok(script.includes("btn.setAttribute('aria-haspopup', 'menu')"), 'the key opens a menu')
  assert.ok(script.includes("btn.setAttribute('aria-expanded'"), 'the key says whether the menu is open')
  assert.ok(script.includes("menu.setAttribute('role', 'menu')"), 'the menu role')
  assert.ok(script.includes("menu.dataset.testid = 'intro-lang-menu'"), 'the menu testid')
  assert.ok(script.includes("row.setAttribute('role', 'menuitemradio')"), 'each row a radio item')
  assert.ok(script.includes("row.dataset.testid = `btn-intro-lang-${l.id}`"), 'each row its testid')
  assert.ok(script.includes("row.setAttribute('aria-checked'"), 'the current row is checked')
  assert.ok(script.includes("row.setAttribute('lang', l.id)"), 'each row carries its lang')
  assert.ok(script.includes("btn.setAttribute('aria-label', tr('Language: {0}', cur.name))"), 'the key names the language in force')
  assert.ok(script.includes('if (!PAGE_HOSTED || !box) return'), 'no keys unless hosted')
  assert.ok(script.includes("localStorage.setItem('fr-lang', lang)"), 'the choice is kept')
  assert.ok(script.includes('setPageLang(lang)'), 'the page changes language in place')
  assert.ok(script.includes("parent.postMessage({ fr: 'intro-lang', lang }, location.origin)"), 'the game is told')
  assert.ok(script.includes("if (langMenuOpen) { closeLangMenu(true); return }"), 'Escape closes the menu without skipping')
  assert.ok(script.includes("closeLangMenu(false); e.stopPropagation()"), 'a tap outside closes the menu and does not advance')
  assert.ok(!script.includes('location.reload'), 'the page is not reloaded')
  assert.match(script, /^const el = /m, 'the page carries the helper the keys are built with')
})
