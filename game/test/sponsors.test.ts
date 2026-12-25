// runtime-design §12.10: the sponsors list's rows of specs/game-ui-sponsors.tsv that run in Node (game/test/sponsors-rows.ts), and
// the build settings that give the build its own list.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { readSettings, sponsorsDir } from '../build-tools/settings.ts'
import { sponsorsModule } from '../build-tools/sponsors.ts'
import { BUILT_IN_LIST, parseSponsorList } from '../src/sponsors/list.ts'
import { ui853, ui855 } from './sponsors-rows.ts'

const GAME = fileURLToPath(new URL('..', import.meta.url))

test('UI-853: a broken list is not used, a bad entry is dropped, a bad logo or link is dropped from its entry, a slot left out shows the invented name', () => ui853())
test('UI-855: the engine and the worker never read the list, and the world\'s hash does not depend on it', () => ui855())

// the build's own list: every slot but the five free ones named, each logo a file of the build, no link, an invented logo a small SVG
// with nothing active in it
test('the build\'s list names the 43 slots, each logo is a file of the build, no entry has a link, and each SVG is under 4 KB with no script, handler or outside reference', () => {
  const entries = parseSponsorList(fs.readFileSync(new URL('../src/sponsors/default-list.json', import.meta.url), 'utf8'), BUILT_IN_LIST)
  assert.ok(entries)
  const free = [3, 13, 23, 33, 43]
  assert.deepEqual(entries.map((e) => e.slot), Array.from({ length: 48 }, (_, i) => i).filter((i) => !free.includes(i)))
  for (const e of entries) {
    assert.equal(e.link, null, `slot ${e.slot} has no link`)
    assert.ok(e.logo, `slot ${e.slot} has a logo`)
    const file = new URL(`../src/assets/sponsors/${new URL(e.logo).pathname.slice('/sponsors/'.length)}`, import.meta.url)
    assert.ok(fs.existsSync(file), `${e.logo} is a file of the build`)
    if (!file.pathname.endsWith('.svg')) continue
    const svg = fs.readFileSync(file, 'utf8')
    assert.ok(svg.length < 4096, `${e.logo} is under 4 KB`)
    assert.doesNotMatch(svg, /<script|<foreignObject|\son[a-z]+\s*=|(?:href|src)\s*=\s*["'](?!#)/i, `${e.logo} holds nothing active`)
  }
})

test('readSettings reads SPONSORS_URL trimmed, empty when unset, and refuses a value that is not an absolute https address naming it', () => {
  assert.equal(readSettings({}).sponsorsUrl, '')
  assert.equal(readSettings({ SPONSORS_URL: '   ' }).sponsorsUrl, '')
  assert.equal(readSettings({ SPONSORS_URL: ' https://www.example.org/sponsors.json ' }).sponsorsUrl, 'https://www.example.org/sponsors.json')
  for (const bad of ['http://www.example.org/sponsors.json', 'x']) {
    assert.throws(() => readSettings({ SPONSORS_URL: bad }), (e: unknown) => e instanceof Error && e.message.includes('SPONSORS_URL') && e.message.includes(bad))
  }
})

test('sponsorsDir is null when unset, resolves a relative path against the repository root, and refuses a folder without list.json naming SPONSORS_DIR', () => {
  assert.equal(sponsorsDir({}), null)
  assert.equal(sponsorsDir({ SPONSORS_DIR: '   ' }), null)
  assert.equal(sponsorsDir({ SPONSORS_DIR: 'game/e2e/sponsors' }), path.join(GAME, 'e2e/sponsors'))
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sponsors-dir-'))
  try {
    assert.throws(() => sponsorsDir({ SPONSORS_DIR: dir }), /SPONSORS_DIR/)
    fs.writeFileSync(path.join(dir, 'list.json'), '{"version":1,"sponsors":[]}')
    assert.equal(sponsorsDir({ SPONSORS_DIR: dir }), dir)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('sponsorsModule on game/e2e/sponsors names all 48 logos, the five PNGs from that folder and the rest from the game\'s own, each once in file-name order', () => {
  const dir = path.join(GAME, 'e2e/sponsors')
  const own = path.join(GAME, 'src/assets/sponsors')
  const source = sponsorsModule(dir, own)
  const text = fs.readFileSync(path.join(dir, 'list.json'), 'utf8')
  assert.ok(source.includes(JSON.stringify(text)), 'LIST_TEXT is the list\'s raw text')
  const list = JSON.parse(text) as { sponsors: { logo: string }[] }
  const files = list.sponsors.map((e) => e.logo.slice('/sponsors/'.length)).sort()
  assert.equal(files.length, 48)
  const expected = files.map((file, i) => `import logo${i} from ${JSON.stringify(`${path.join(fs.existsSync(path.join(dir, file)) ? dir : own, file)}?url`)}`)
  assert.deepEqual(source.split('\n').filter((line) => line.startsWith('import ')), expected)
  const pngs = files.filter((file) => file.endsWith('.png'))
  assert.deepEqual(pngs, ['aurevane.png', 'lazarine.png', 'novastrand.png', 'oberane.png', 'vortaga.png'])
  for (const file of pngs) assert.ok(source.includes(JSON.stringify(`${path.join(dir, file)}?url`)), `${file} is from the folder`)
  for (const file of files.filter((f) => !f.endsWith('.png'))) assert.ok(source.includes(JSON.stringify(`${path.join(own, file)}?url`)), `${file} is from the game`)
})

test('sponsorsModule throws naming a logo file found in neither folder', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sponsors-module-'))
  try {
    fs.writeFileSync(path.join(dir, 'list.json'), JSON.stringify({ version: 1, sponsors: [{ slot: 0, name: 'Missing', logo: '/sponsors/missing.svg' }] }))
    assert.throws(() => sponsorsModule(dir, path.join(GAME, 'src/assets/sponsors')), /missing\.svg/)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
