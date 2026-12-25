// specs/game-ui-offline.tsv: the build that goes online keeps one whole set of the game's files per release and opens and plays
// with no connection. The online build is made once into a temporary folder outside the repo and served by a small node server on
// 127.0.0.1 that answers as Cloudflare Pages does; no connection means that server stopped with its connections closed and GitHub's
// routes aborted. UI-907 reads the suite's own preview build (GAME_URL), which registers no worker and has no sw.js.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test, type BrowserContext, type Page } from '@playwright/test'

import { buildInfo } from '../build-tools/build-info.ts'
import { writeServiceWorker } from '../build-tools/offline.ts'
import { en } from '../src/i18n/en.ts'
import { TEST_ENV } from '../test/settings.ts'
import { PHONE } from './devices.ts'
import { bootReady, drawAll, gitHubRouted, goKey, homeSettled, newCareer, nextWindowDay, pastSize, watchMatchday } from './flow.ts'
import { github } from './github.ts'
import { packPerson, partOfName } from './pack-people.ts'
import { shots } from './shots.ts'
import { newChosenContext } from './context.ts'

const GAME = fileURLToPath(new URL('..', import.meta.url))
const ROOT = path.resolve(GAME, '..')
const VITE = [path.join(ROOT, 'node_modules/.bin/vite'), path.join(GAME, 'node_modules/.bin/vite')].find((f) => fs.existsSync(f))!
const SEED = 'g161-offline'
const OFFICIAL_BUILD = path.join(ROOT, 'build/official-almanac.json')
const AMATEUR = 'pitchside-archive/amateur-league-almanac'
const PIN = JSON.parse(fs.readFileSync(path.join(GAME, 'official-almanac.json'), 'utf8')) as { name: string; fingerprint: string; version: string }
const BANK_NAME = 'Amateur League Legends'
const BANK_FINGERPRINT = `sha256:${'5'.repeat(64)}`
const LEGEND = packPerson(10900)

/** The process's environment with the suite's build settings, less a local almanac's variables. */
function buildEnv(): Record<string, string> {
  const env = { ...process.env, ...TEST_ENV } as Record<string, string>
  delete env.LOCAL_ALMANAC_DIR
  delete env.LOCAL_ALMANAC_HOST
  delete env.VITE_LOCAL_ALMANAC_URL
  return env
}

let scratch = ''
let baseDir = ''
let commit = ''

test.beforeAll(() => {
  test.setTimeout(300_000)
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'g161-'))
  baseDir = path.join(scratch, 'x')
  const env = { ...buildEnv(), GAME_SERVE: 'build' }
  execFileSync(VITE, ['build', '--logLevel', 'error', '--outDir', baseDir, '--emptyOutDir'], { cwd: GAME, env, stdio: 'pipe' })
  commit = buildInfo(GAME, env).commit
  expect(commit).toMatch(/^[0-9a-f]{7}$/)
})
test.afterAll(() => { if (scratch) fs.rmSync(scratch, { recursive: true, force: true }) })

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.gz': 'application/gzip',
}

interface PagesServer {
  readonly url: string
  readonly requests: string[]
  setRoot(dir: string): void
  start(): Promise<void>
  stop(): Promise<void>
}

/** A small server of a build folder on 127.0.0.1, answering as Cloudflare does: Pages' answers, and sw.js kept by its whole address, so a
 * new release's script is served only at an address not asked for before (the edge keeps it for hours). */
function pagesServer(initialRoot: string): PagesServer {
  let current = initialRoot
  let server: http.Server | null = null
  let port = 0
  let url = ''
  const requests: string[] = []
  const keptScripts = new Map<string, Buffer>()
  const handler = (req: http.IncomingMessage, res: http.ServerResponse): void => {
    const u = new URL(req.url ?? '/', 'http://127.0.0.1')
    requests.push(u.pathname + u.search)
    const send = (status: number, body: string | Buffer, type: string, headers: Record<string, string> = {}): void => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'public, max-age=0, must-revalidate', ...headers })
      res.end(body)
    }
    let pathname: string
    try { pathname = decodeURIComponent(u.pathname) } catch { pathname = u.pathname }
    if (pathname === '/index.html') { send(308, '', 'text/plain', { location: '/' }); return }
    if (pathname.endsWith('.html')) { send(308, '', 'text/plain', { location: pathname.slice(0, -5) }); return }
    let file: string | null = null
    if (pathname === '/') file = path.join(current, 'index.html')
    else {
      const candidate = path.resolve(current, `.${pathname}`)
      if (candidate.startsWith(path.resolve(current) + path.sep)) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) file = candidate
        else if (fs.existsSync(`${candidate}.html`) && fs.statSync(`${candidate}.html`).isFile()) file = `${candidate}.html`
      }
    }
    if (!file) file = path.join(current, 'index.html')
    if (path.basename(file) === 'sw.js') {
      const address = u.pathname + u.search
      if (!keptScripts.has(address)) keptScripts.set(address, fs.readFileSync(file))
      send(200, keptScripts.get(address)!, TYPES['.js']!)
      return
    }
    send(200, fs.readFileSync(file), TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream')
  }
  return {
    get url() { return url },
    requests,
    setRoot(dir: string) { current = dir },
    async start() {
      server = http.createServer(handler)
      await new Promise<void>((resolve, reject) => {
        server!.once('error', reject)
        server!.listen(port || 0, '127.0.0.1', () => resolve())
      })
      port = (server.address() as AddressInfo).port
      url = `http://127.0.0.1:${port}`
    },
    async stop() {
      const s = server
      if (!s) return
      server = null
      s.closeAllConnections()
      await new Promise<void>((resolve) => s.close(() => resolve()))
    },
  }
}

/** GitHub's routes and the other origins the game names answer as with no connection. */
async function noExternal(context: BrowserContext): Promise<void> {
  await context.route(/^https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//, (route) => route.abort('internetdisconnected'))
  await context.route('https://static.cloudflareinsights.com/**', (route) => route.abort('internetdisconnected'))
  await context.route(`${new URL(TEST_ENV.SITE_URL!).origin}/**`, (route) => route.abort('internetdisconnected'))
  gitHubRouted.add(context)
}

/** Waits until the page's caches hold the whole set of release `version`. */
async function waitKept(page: Page, version: string): Promise<void> {
  await expect.poll(async () => page.evaluate(async (v) => {
    const name = `fr-${v}`
    if (!(await caches.keys()).includes(name)) return false
    return !!(await (await caches.open(name)).match('/__whole'))
  }, version), { timeout: 240_000, intervals: [200, 500, 1000] }).toBe(true)
}

/** Waits until release `version` is kept and active (and, with `changed`, a new worker controls the page). */
async function waitActive(page: Page, version: string, changed = false): Promise<void> {
  await waitKept(page, version)
  await expect.poll(async () => page.evaluate(async ([v, isChanged]) => {
    const reg = await navigator.serviceWorker.getRegistration()
    if (!reg || !reg.active || reg.installing || reg.waiting) return false
    const ctrl = navigator.serviceWorker.controller
    if (!ctrl) return false
    if (isChanged && ctrl === (window as unknown as { __frOldController?: unknown }).__frOldController) return false
    const name = `fr-${v}`
    if (!(await caches.keys()).includes(name)) return false
    return !!(await (await caches.open(name)).match('/__whole'))
  }, [version, changed] as const), { timeout: 120_000, intervals: [200, 500, 1000] }).toBe(true)
}

/** Waits until the install of release `version` has failed: its cache holds files but no whole marker, and none is installing. */
async function waitInstallFailed(page: Page, version: string): Promise<void> {
  await expect.poll(async () => page.evaluate(async (v) => {
    const name = `fr-${v}`
    if (!(await caches.keys()).includes(name)) return 'absent'
    const cache = await caches.open(name)
    if (await cache.match('/__whole')) return 'whole'
    const reg = await navigator.serviceWorker.getRegistration()
    return reg && (reg.installing || reg.waiting) ? 'installing' : 'failed'
  }, version), { timeout: 120_000, intervals: [200, 500, 1000] }).toBe('failed')
}

/** Marks the service worker that controls the page now, to wait for the next one that takes it. */
async function markController(page: Page): Promise<void> {
  await page.evaluate(() => { (window as unknown as { __frOldController?: unknown }).__frOldController = navigator.serviceWorker.controller })
}

/**
 * A second release: a copy of `source` with the 7-digit commit replaced by `to` in every text file, and its sw.js written. As a
 * build names its scripts by their content, each script whose text changes takes a new name, and so does a script that names one.
 */
function makeRelease(source: string, dest: string, from: string, to: string): void {
  fs.cpSync(source, dest, { recursive: true })
  const texts = fs.readdirSync(dest, { recursive: true, encoding: 'utf8' }).map((f) => path.join(dest, f))
    .filter((f) => /\.(html|js|css|json|webmanifest|txt|svg)$/.test(f))
  const replaceAll = (a: string, b: string): void => {
    for (const file of texts) {
      const text = fs.readFileSync(file, 'utf8')
      if (text.includes(a)) fs.writeFileSync(file, text.split(a).join(b))
    }
  }
  const scripts = new Set<string>()
  const addHolders = (word: string): void => {
    for (const file of texts) {
      const name = path.basename(file)
      if (path.dirname(file) !== path.join(dest, 'assets') || !name.endsWith('.js') || scripts.has(name)) continue
      if (fs.readFileSync(file, 'utf8').includes(word)) { scripts.add(name); addHolders(name) }
    }
  }
  addHolders(from)
  replaceAll(from, to)
  for (const name of scripts) {
    const renamed = name.replace(/\.js$/, `-${to}.js`)
    replaceAll(name, renamed)
    fs.renameSync(path.join(dest, 'assets', name), path.join(dest, 'assets', renamed))
    texts[texts.indexOf(path.join(dest, 'assets', name))] = path.join(dest, 'assets', renamed)
  }
  writeServiceWorker(dest, to)
}

const otherCommit = (from: string): string => (from === 'abcdef0' ? 'abcdef1' : 'abcdef0')

/** Start → New career on the official bank → the first coach → Draw all → Start career → Auto-complete → Home. */
async function careerToHome(page: Page): Promise<void> {
  await newCareer(page)
  await page.locator('[data-testid^="row-coach-"]').first().tap()
  await page.getByTestId('btn-choose-coach').tap()
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
  await page.getByTestId('btn-draw-world').tap()
  await page.getByTestId('btn-tt-continue').tap()
  await page.getByTestId('btn-draw-all').tap()
  await expect(page.locator('[data-testid^="row-club-"][aria-pressed="true"]')).toHaveCount(1)
  await page.getByTestId('btn-start-career').tap()
  await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await page.getByTestId('btn-auto-complete').tap()
  await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
}

/** Next window day until Play matchday shows. */
async function toMatchday(page: Page): Promise<void> {
  for (;;) {
    await homeSettled(page, 60_000)
    if (await goKey(page, 'play-matchday').isVisible()) return
    await nextWindowDay(page)
  }
}

test.describe.serial('a career with no connection', () => {
  let server: PagesServer
  let context: BrowserContext
  let page: Page

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(600_000)
    server = pagesServer(baseDir)
    await server.start()
    context = await newChosenContext(browser, { ...PHONE, baseURL: server.url })
    await noExternal(context)
    page = await context.newPage()
    await page.goto('/')
    await bootReady(page)
    await waitActive(page, commit)
    await server.stop()
  })
  test.afterAll(async () => { await context?.close(); await server?.stop() })

  test('UI-903: after one visit, with no connection, the game opens, Start shows, and a New Career on the official bank reaches Home', async () => {
    test.setTimeout(600_000)
    await page.goto(`/?seed=${encodeURIComponent(SEED)}`)
    await bootReady(page)
    await expect(page.getByTestId('screen-start')).toBeVisible()
    await shots(page, 'offline-start')
    await careerToHome(page)
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-904: with no connection, on that career: page 140 lists the official bank and the offline line; a legend never opened shows his career; Play matchday opens the match page and its frame reports ready', async () => {
    test.setTimeout(600_000)
    await page.getByTestId('btn-to-start').tap()
    await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 60_000 })
    await page.getByTestId('btn-new-career').tap()
    await expect(page.getByTestId('screen-almanacs')).toBeVisible()
    await expect(page.getByTestId('row-almanac-official')).toBeVisible()
    const offlineLine = page.getByTestId('almanacs-unofficial').getByTestId('almanacs-search')
    await expect(offlineLine).toHaveAttribute('data-search', 'offline')
    await expect(offlineLine).toHaveText(en['almanacs.search.offline'])
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('careers-list')).toBeVisible()
    await page.locator('[data-testid^="btn-resume-"]').first().tap()
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })

    await page.getByTestId('btn-open-almanac').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await page.getByTestId('input-almanac-legends').fill(partOfName(LEGEND))
    await expect(page.getByTestId(`legend-row-${LEGEND.id}`)).toBeVisible({ timeout: 30_000 })
    await page.getByTestId(`legend-row-${LEGEND.id}`).tap()
    await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
    await expect(page.getByTestId('legend-career')).toBeVisible({ timeout: 30_000 })
    await expect(page.locator('[data-testid="legend-career-row"]').first()).toBeVisible()
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()

    await toMatchday(page)
    await watchMatchday(page)
    await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
    await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: 30_000 })
  })
})

test('UI-905: a career begun online on a community bank resumes with no connection', async ({ browser }) => {
  test.setTimeout(900_000)
  const bankFile = path.join(scratch, 'bank.json')
  const text = fs.readFileSync(OFFICIAL_BUILD, 'utf8')
  const named = `"name": ${JSON.stringify(PIN.name)}`
  expect(text.indexOf(named)).toBeLessThan(text.indexOf('"people"'))
  fs.writeFileSync(bankFile, text.replace(PIN.fingerprint, BANK_FINGERPRINT).replace(named, `"name": ${JSON.stringify(BANK_NAME)}`))
  const server = pagesServer(baseDir)
  await server.start()
  const context = await newChosenContext(browser, { ...PHONE, baseURL: server.url })
  try {
    await github(context, 'recorded', { [AMATEUR]: { body: { path: bankFile } } })
    const page = await context.newPage()
    await page.goto('/')
    await bootReady(page)
    await waitActive(page, commit)
    await page.getByTestId('btn-new-career').click()
    await page.getByTestId(`row-almanac-github-${AMATEUR}`).click()
    await page.getByTestId('btn-almanac-continue').click()
    await pastSize(page, 'click', 240_000)
    await expect(page.getByTestId('screen-coach')).toBeVisible()
    await page.locator('[data-testid^="row-coach-"]').first().click()
    await page.getByTestId('btn-choose-coach').click()
    await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
    await page.getByTestId('btn-draw-world').click()
    await expect(page.getByTestId('draw-page-200')).toBeVisible()
    await drawAll(page)
    await page.getByTestId('btn-start-career').click()
    await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 120_000 })
    await page.getByTestId('btn-auto-complete').click()
    await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 120_000 })
    await page.getByTestId('btn-to-start').click()
    await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 60_000 })

    await server.stop()
    await context.unrouteAll({ behavior: 'ignoreErrors' })
    await noExternal(context)
    await page.goto('/')
    await bootReady(page)
    await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 60_000 })
    await page.locator('[data-testid^="btn-resume-"]').first().click()
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 240_000 })
  } finally {
    await context.close()
    await server.stop()
  }
})

test('UI-906: release Y published while a page of X is open keeps X for that page and shows Y on the next opening and offline', async ({ browser }) => {
  test.setTimeout(600_000)
  const yCommit = otherCommit(commit)
  const xDir = path.join(scratch, 'ui906-x')
  const yDir = path.join(scratch, 'ui906-y')
  fs.cpSync(baseDir, xDir, { recursive: true })
  makeRelease(xDir, yDir, commit, yCommit)
  const server = pagesServer(xDir)
  await server.start()
  const context = await newChosenContext(browser, { ...PHONE, baseURL: server.url })
  try {
    await noExternal(context)
    const page = await context.newPage()
    await page.goto('/')
    await bootReady(page)
    await waitActive(page, commit)
    await expect(page.getByTestId('screen-start')).toBeVisible()

    server.setRoot(yDir)
    const mark = server.requests.length
    const xMatch = fs.readFileSync(path.join(xDir, 'match-page.html'), 'utf8')
    const xLicences = fs.readFileSync(path.join(xDir, 'licences.html'), 'utf8')
    const got = await page.evaluate(async (c) => {
      const [m, l] = await Promise.all([fetch(`/match-page?v=${c}`), fetch(`/licences?v=${c}`)])
      return { ms: m.status, ls: l.status, m: await m.text(), l: await l.text() }
    }, commit)
    expect(got.ms).toBe(200)
    expect(got.ls).toBe(200)
    expect(got.m).toBe(xMatch)
    expect(got.l).toBe(xLicences)
    expect(server.requests.slice(mark).filter((r) => /^\/(match-page|licences)\?v=/.test(r))).toEqual([])

    await markController(page)
    const p2 = await context.newPage()
    await p2.goto('/')
    await bootReady(p2)
    await expect(p2.getByTestId('screen-start')).toBeVisible()
    await expect(p2.getByTestId('start-version')).toContainText(`Build ${yCommit}`)
    await waitActive(page, yCommit, true)
    // a redirect is the server's answer: the licences, not the kept page of the game
    await p2.goto('/licences.html')
    await expect(p2).toHaveURL(/\/licences$/)

    await server.stop()
    const p3 = await context.newPage()
    await p3.goto('/')
    await bootReady(p3)
    await expect(p3.getByTestId('screen-start')).toBeVisible()
    await expect(p3.getByTestId('start-version')).toContainText(`Build ${yCommit}`)
    await p2.close()
    await p3.close()
  } finally {
    await context.close()
    await server.stop()
  }
})

test('UI-907: the suite\'s own build registers no service worker, has no sw.js file, and serves a valid manifest whose icons load at their stated sizes', async ({ page, baseURL }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await page.waitForTimeout(5000)
  const registrations = await page.evaluate(async () => ('serviceWorker' in navigator ? (await navigator.serviceWorker.getRegistrations()).length : 0))
  expect(registrations).toBe(0)
  const sw = await page.request.get(new URL('/sw.js', baseURL!).toString())
  expect(sw.status()).toBe(200)
  expect(sw.headers()['content-type'] ?? '').toContain('text/html')
  expect(await sw.text()).toContain('<div id="root"></div>')
  const res = await page.request.get(new URL('/manifest.webmanifest', baseURL!).toString())
  expect(res.status()).toBe(200)
  const manifest = await res.json() as { name?: unknown; start_url?: unknown; display?: unknown; icons?: unknown }
  expect(typeof manifest.name).toBe('string')
  expect(manifest.name).toBeTruthy()
  expect(manifest.start_url).toBe('/')
  expect(manifest.display).toBe('standalone')
  expect(Array.isArray(manifest.icons)).toBe(true)
  const icons = manifest.icons as { src: string; sizes: string }[]
  expect(icons.length).toBeGreaterThan(0)
  for (const icon of icons) {
    const size = /^(\d+)x(\d+)$/.exec(icon.sizes)
    expect(size, icon.sizes).not.toBeNull()
    const got = await page.evaluate(async (src) => {
      const img = new Image()
      img.src = src
      await img.decode()
      return { w: img.naturalWidth, h: img.naturalHeight }
    }, new URL(icon.src, baseURL!).toString())
    expect([got.w, got.h], icon.src).toEqual([Number(size![1]), Number(size![2])])
  }
})

test('UI-908: a release whose one file arrives altered is not kept, and the earlier release still opens and plays with no connection', async ({ browser }) => {
  test.setTimeout(900_000)
  const zCommit = otherCommit(commit)
  const zDir = path.join(scratch, 'ui908-z')
  makeRelease(baseDir, zDir, commit, zCommit)
  const assets = path.join(zDir, 'assets')
  const main = fs.readdirSync(assets).find((f) => /^main-.*\.js$/.test(f))!
  fs.writeFileSync(path.join(assets, main), `${fs.readFileSync(path.join(assets, main), 'utf8')}\n`)
  const server = pagesServer(baseDir)
  await server.start()
  const context = await newChosenContext(browser, { ...PHONE, baseURL: server.url })
  try {
    await noExternal(context)
    const page = await context.newPage()
    await page.goto('/')
    await bootReady(page)
    await waitActive(page, commit)
    await expect(page.getByTestId('screen-start')).toBeVisible()

    server.setRoot(zDir)
    const p2 = await context.newPage()
    await p2.goto('/')
    await bootReady(p2)
    await waitInstallFailed(page, zCommit)
    await p2.close()

    await server.stop()
    await page.goto(`/?seed=${encodeURIComponent(SEED)}`)
    await bootReady(page)
    await expect(page.getByTestId('screen-start')).toBeVisible()
    await careerToHome(page)
    await expect(page.getByTestId('screen-home')).toBeVisible()
  } finally {
    await context.close()
    await server.stop()
  }
})
