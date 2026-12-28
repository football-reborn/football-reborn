// the service worker's kept file list and its text (game/build-tools/offline.ts), and the release's ownFile unchanged in a build
// that does not go online (game/src/worker/release.ts).
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { keptFiles, serviceWorkerFiles, writeServiceWorker } from '../build-tools/offline.ts'
import { ONLINE, ownFile } from '../src/worker/release.ts'

const hash = (text: string): string => createHash('sha256').update(text).digest('hex')

/** A small build folder with pages, assets, data, the bench, build.txt, sw.js and dotfiles. */
function fixture(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'g161-'))
  const files: Record<string, string> = {
    'index.html': '<!doctype html><title>game</title>',
    'match-page.html': '<!doctype html><title>match</title>',
    'intro-page.html': '<!doctype html><title>intro</title>',
    'licences.html': '<!doctype html><title>licences</title>',
    'bench.html': '<!doctype html><title>bench</title>',
    'build.txt': 'abcdef0\n',
    '_headers': '/android/football-reborn.apk\n',
    'apps.json': '{"version":"0.8.13"}\n',
    'android/version.json': '{}\n',
    'sw.js': '// the worker\n',
    'manifest.webmanifest': '{"name":"Football Reborn"}',
    'assets/main-abc.js': 'console.log(1)\n',
    'assets/bench-xyz.js': 'bench chunk\n',
    'assets/bench-run-123.js': 'bench run\n',
    'assets/.dot.js': 'hidden\n',
    'data/runtime-pack.json.gz': 'gzip bytes',
    'data/almanac/index.json': '{"blocks":[]}',
    '.well-known/x': 'hidden\n',
  }
  for (const [rel, text] of Object.entries(files)) {
    const file = path.join(dir, rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
  }
  return dir
}

test('keptFiles names every file the game needs, the pages without .html, and leaves out the bench, sw.js, build.txt and dotfiles', () => {
  const dir = fixture()
  try {
    const kept = keptFiles(dir)
    assert.deepEqual(Object.keys(kept), [
      '/', '/assets/main-abc.js', '/data/almanac/index.json', '/data/runtime-pack.json.gz',
      '/intro-page', '/licences', '/manifest.webmanifest', '/match-page',
    ])
    assert.equal(kept['/'], hash('<!doctype html><title>game</title>'))
    assert.equal(kept['/match-page'], hash('<!doctype html><title>match</title>'))
    assert.equal(kept['/intro-page'], hash('<!doctype html><title>intro</title>'))
    assert.equal(kept['/licences'], hash('<!doctype html><title>licences</title>'))
    assert.equal(kept['/assets/main-abc.js'], hash('console.log(1)\n'))
    assert.equal(kept['/data/almanac/index.json'], hash('{"blocks":[]}'))
    for (const address of ['/bench.html', '/assets/bench-xyz.js', '/assets/bench-run-123.js', '/sw.js', '/build.txt', '/_headers', '/apps.json', '/android/version.json', '/assets/.dot.js', '/.well-known/x']) {
      assert.equal(address in kept, false, address)
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('writeServiceWorker writes sw.js without the template comments, with the version and the kept list', () => {
  const dir = fixture()
  try {
    const kept = writeServiceWorker(dir, 'abc1234')
    const text = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8')
    for (const line of text.split('\n')) assert.equal(/^\s*(\/\/|\/\*|\*)/.test(line), false, line)
    assert.match(text, /const VERSION = "abc1234"/)
    assert.deepEqual(serviceWorkerFiles(text), kept)
    assert.ok(text.includes("self.addEventListener('install'"))
    assert.ok(text.includes("self.addEventListener('activate'"))
    assert.ok(text.includes("self.addEventListener('fetch'"))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('ownFile leaves every address as it is in a build that does not go online', () => {
  assert.equal(ONLINE, false)
  for (const address of ['/', '/match-page', '/intro-page', '/licences', '/data/runtime-pack.json.gz', '/data/almanac/index.json']) {
    assert.equal(ownFile(address), address)
  }
})

test('ownPage asks for the extensionless pages with .html in the app, and as ownFile does elsewhere', async () => {
  const load = async (tag: string, globals: Record<string, unknown>) => {
    const g = globalThis as Record<string, unknown>
    for (const key of ['__GAME_ONLINE__', '__GAME_APP__', '__GAME_BUILD__']) delete g[key]
    Object.assign(g, globals)
    return await import(new URL(`../src/worker/release.ts?${tag}`, import.meta.url).href) as typeof import('../src/worker/release.ts')
  }
  try {
    const web = await load('web', {})
    assert.equal(web.APP, false)
    assert.equal(web.ONLINE, false)
    for (const address of ['/match-page', '/intro-page', '/licences']) assert.equal(web.ownPage(address), address)

    const build = { commit: 'abc1234', date: '2026-12-23' }
    const online = await load('online', { __GAME_ONLINE__: true, __GAME_APP__: false, __GAME_BUILD__: build })
    assert.equal(online.ONLINE, true)
    assert.equal(online.APP, false)
    for (const address of ['/match-page', '/intro-page', '/licences']) assert.equal(online.ownPage(address), `${address}?v=abc1234`)

    const app = await load('app', { __GAME_ONLINE__: false, __GAME_APP__: true, __GAME_BUILD__: build })
    assert.equal(app.ONLINE, false)
    assert.equal(app.APP, true)
    for (const address of ['/match-page', '/intro-page', '/licences']) assert.equal(app.ownPage(address), `${address}.html`)
  } finally {
    const g = globalThis as Record<string, unknown>
    for (const key of ['__GAME_ONLINE__', '__GAME_APP__', '__GAME_BUILD__']) delete g[key]
  }
})
