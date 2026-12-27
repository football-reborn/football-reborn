// the build Start's footer names, the short commit and its date (game/build-tools/build-info.ts): GITHUB_SHA in CI, the checkout's
// HEAD elsewhere and when the two differ (deploy.yml checks out the commit whose suite passed), nothing outside a repository; and
// own-origins scan (game/build-tools/origins.ts) and the Licences page's lists.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { buildCommit, buildInfo, buildNumber } from '../build-tools/build-info.ts'
import { fontLicences, packageOfModule } from '../build-tools/licences.ts'
import { foreignLoads, isAppBuild, isOnlineBuild } from '../build-tools/origins.ts'
import { pageSettings, readSettings } from '../build-tools/settings.ts'
import { TEST_ENV } from './settings.ts'

const GAME = fileURLToPath(new URL('..', import.meta.url))
const HEAD = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: GAME, encoding: 'utf8' }).trim()
const OTHER = HEAD.replace(/^./, (c) => (c === 'a' ? 'b' : 'a'))

test('the build names GITHUB_SHA when it is the checkout, else HEAD, else nothing outside a repository', () => {
  assert.equal(buildCommit(GAME, { GITHUB_SHA: HEAD }), HEAD)
  assert.equal(buildCommit(GAME, { GITHUB_SHA: OTHER }), HEAD)
  assert.equal(buildCommit(GAME, { GITHUB_SHA: 'main' }), HEAD)
  assert.equal(buildCommit(GAME, {}), HEAD)
  const bare = fs.mkdtempSync(path.join(os.tmpdir(), 'g124-'))
  try {
    assert.equal(buildCommit(bare, { GITHUB_SHA: OTHER }), OTHER)
    assert.equal(buildCommit(bare, {}), '')
  } finally {
    fs.rmSync(bare, { recursive: true, force: true })
  }
  const info = buildInfo(GAME, {})
  assert.equal(info.version, '0.8.10')
  assert.equal(info.commit, HEAD.slice(0, 7))
  assert.match(info.date, /^\d{4}-\d{2}-\d{2}$/)
  // the unit job's checkout is shallow, where the build number is 0
  const git = (...args: string[]) => execFileSync('git', args, { cwd: GAME, encoding: 'utf8' }).trim()
  assert.equal(info.build, git('rev-parse', '--is-shallow-repository') === 'true' ? 0 : Number(git('rev-list', '--count', 'HEAD')))
})

test('the build number is the commit count plus BUILD_NUMBER_OFFSET, 0 outside a repository or in a shallow checkout', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'g325-build-'))
  try {
    assert.equal(buildNumber(dir, {}), 0)
    assert.equal(buildNumber(dir, { BUILD_NUMBER_OFFSET: '5400' }), 0)
    const src = path.join(dir, 'src')
    fs.mkdirSync(src)
    const git = (repo: string, ...args: string[]) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim()
    git(src, 'init', '-q')
    for (const name of ['one.txt', 'two.txt']) {
      fs.writeFileSync(path.join(src, name), name)
      git(src, 'add', name)
      git(src, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', name)
    }
    assert.equal(buildNumber(src, {}), 2)
    assert.equal(buildNumber(src, { BUILD_NUMBER_OFFSET: '' }), 2)
    assert.equal(buildNumber(src, { BUILD_NUMBER_OFFSET: '5400' }), 5402)
    for (const bad of ['x', '-1', '1.5']) assert.throws(() => buildNumber(src, { BUILD_NUMBER_OFFSET: bad }), /BUILD_NUMBER_OFFSET/)
    const shallow = path.join(dir, 'shallow')
    execFileSync('git', ['clone', '-q', '--depth', '1', `file://${src}`, shallow])
    assert.equal(buildNumber(shallow, {}), 0)
    assert.equal(buildNumber(shallow, { BUILD_NUMBER_OFFSET: '5400' }), 0)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('run directly, build-info prints the build number alone; imported, it prints nothing', () => {
  const script = path.join(GAME, 'build-tools', 'build-info.ts')
  const git = (...args: string[]) => execFileSync('git', args, { cwd: GAME, encoding: 'utf8' }).trim()
  const shallow = git('rev-parse', '--is-shallow-repository') === 'true'
  const count = shallow ? 0 : Number(git('rev-list', '--count', 'HEAD'))
  const env = { ...process.env, BUILD_NUMBER_OFFSET: '5400' }
  const run = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', script], { cwd: GAME, encoding: 'utf8', env })
  assert.equal(run.status, 0, run.stderr)
  assert.equal(run.stdout.trim(), String(shallow ? 0 : count + 5400))
  const imported = spawnSync(process.execPath, [
    '--disable-warning=ExperimentalWarning', '--input-type=module', '--eval', `await import(${JSON.stringify(pathToFileURL(script).href)})`,
  ], { cwd: GAME, encoding: 'utf8', env })
  assert.equal(imported.status, 0, imported.stderr)
  assert.equal(imported.stdout, '')
})

test('only the build deploy.yml makes is the online one, never one with a local almanac', () => {
  assert.equal(isOnlineBuild({ GAME_SERVE: 'build' }), true)
  assert.equal(isOnlineBuild({ GAME_SERVE: 'build', LOCAL_ALMANAC_DIR: '/some/folder' }), false)
  assert.equal(isOnlineBuild({ GAME_SERVE: 'build', LOCAL_ALMANAC_DIR: '' }), true)
  assert.equal(isOnlineBuild({ GAME_SERVE: 'preview' }), false)
  assert.equal(isOnlineBuild({}), false)
})

test('only GAME_SERVE=app is the app build, never one with a local almanac', () => {
  assert.equal(isAppBuild({ GAME_SERVE: 'app' }), true)
  assert.equal(isAppBuild({ GAME_SERVE: 'app', LOCAL_ALMANAC_DIR: '/some/folder' }), false)
  assert.equal(isAppBuild({ GAME_SERVE: 'app', LOCAL_ALMANAC_DIR: '' }), true)
  assert.equal(isOnlineBuild({ GAME_SERVE: 'app' }), false)
  assert.equal(isAppBuild({ GAME_SERVE: 'build' }), false)
  assert.equal(isAppBuild({ GAME_SERVE: 'preview' }), false)
  assert.equal(isAppBuild({}), false)
})

test('the scan finds a font or script from another origin and lets the own origin pass', () => {
  assert.deepEqual(foreignLoads('index.html', '<head><script src="/assets/a.js"></script><link rel="stylesheet" href="/assets/a.css"></head>'), [])
  assert.deepEqual(foreignLoads('index.html', '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Saira">'), ['index.html: https://fonts.googleapis.com/css2?family=Saira'])
  assert.deepEqual(foreignLoads('index.html', '<script src="//cdn.example.org/x.js"></script>'), ['index.html: //cdn.example.org/x.js'])
  assert.deepEqual(foreignLoads('index.html', '<link rel="preload" href="https://static.cloudflareinsights.com/beacon.min.js">'), ['index.html: https://static.cloudflareinsights.com/beacon.min.js'])
  assert.deepEqual(foreignLoads('index.html', '<script defer src="https://static.cloudflareinsights.com/beacon.min.js"></script>'), ['index.html: https://static.cloudflareinsights.com/beacon.min.js'])
  assert.deepEqual(foreignLoads('a.css', "@font-face{src:url('https://fonts.gstatic.com/s/saira.woff2')}"), ['a.css: https://fonts.gstatic.com/s/saira.woff2'])
  assert.deepEqual(foreignLoads('a.css', '@import "https://fonts.googleapis.com/css2?family=Saira";'), ['a.css: https://fonts.googleapis.com/css2?family=Saira'])
  assert.deepEqual(foreignLoads('a.css', "@font-face{src:url(/assets/saira.woff2)} .x{background:url(data:image/png;base64,AAAA)}"), [])
  // a link to a page is no load
  assert.deepEqual(foreignLoads('index.html', `<a href="${TEST_ENV.PRIVACY_URL}">Privacy</a>`), [])
})

// a chat's server reads these tags; it resolves no relative address
test('the game\'s page gives a shared link its title, its description and the website\'s picture at its full address', () => {
  const html = pageSettings(fs.readFileSync(path.join(GAME, 'index.html'), 'utf8'), readSettings(TEST_ENV))
  const tag = (name: string) => new RegExp(`<meta (?:property|name)="${name}" content="([^"]+)" />`).exec(html)?.[1]
  assert.equal(tag('og:image'), TEST_ENV.SHARE_IMAGE_URL)
  assert.equal(tag('og:url'), TEST_ENV.PLAY_URL)
  assert.equal(tag('og:description'), tag('description'))
  for (const name of ['description', 'og:title', 'og:image:alt']) assert.ok(tag(name), name)
  assert.equal(tag('twitter:card'), 'summary_large_image')
  assert.deepEqual(foreignLoads('index.html', html), [], 'the game itself never loads the picture')
})

test('the Licences page lists the five bundled fonts and reads a module\'s package from its path', () => {
  const fonts = fontLicences(path.join(GAME, 'src/styles/fonts'))
  assert.deepEqual(fonts.map((f) => f.family), ['Black Ops One', 'IBM Plex Mono', 'Noto Sans Symbols2', 'Oxanium', 'Saira'])   // the half star's font
  assert.deepEqual(fonts.map((f) => f.copyright), [
    'Copyright 2022 The Black-Ops Project Authors (https://github.com/googlefonts/googlefonts-project-template)',
    'Copyright 2017 IBM Corp. All rights reserved.',
    'Copyright 2017 Google Inc. All Rights Reserved. (Noto Sans Symbols 2; this file is a subset holding U+2605, U+2606 and U+2BEA.)',
    'Copyright 2019 The Oxanium Project Authors (https://github.com/sevmeyer/oxanium)',
    'Google Inc.',
  ])
  for (const f of fonts) assert.match(f.text, /SIL OPEN FONT LICENSE Version 1\.1/)
  assert.equal(packageOfModule('/x/node_modules/react-dom/cjs/react-dom.production.js'), 'react-dom')
  assert.equal(packageOfModule('/x/node_modules/@scope/pkg/index.js'), '@scope/pkg')
  assert.equal(packageOfModule('/x/node_modules/a/node_modules/b/index.js'), 'b')
  assert.equal(packageOfModule('/x/game/src/main.tsx'), null)
})
