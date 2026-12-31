// The closed desktop shell (G372) on out/linux-unpacked: app://game/, no Node in the page, only window.frShell's platform and file, refused
// navigation, new windows, webviews and permissions, the CSP on every page, a career file export's download name, and the pinned
// scheme, host, appId and productName. No test contacts the network: http(s) requests are aborted and recorded.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import test, { after, before } from 'node:test'
import { fileURLToPath } from 'node:url'

import { _electron as electron } from 'playwright'

import { careerFileName } from '../../src/app/career-file.ts'

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const EXECUTABLE = path.join(DIR, 'out/linux-unpacked/football-reborn')
const FIXTURE = path.resolve(DIR, '../test/fixtures/save-v5-season2.gz')
const require = createRequire(import.meta.url)

let app = null
let page = null
let userData = ''
const network = []

async function waitFor(check, timeout, label) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    const value = await check()
    if (value) return value
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(`timed out waiting for ${label}`)
}

async function boot(p) {
  await p.waitForSelector('[data-boot="ready"]', { state: 'attached', timeout: 60_000 })
  if (await p.getByTestId('intro-frame').count()) {
    const intro = p.frameLocator('[data-testid="intro-frame"]')
    await intro.getByTestId('btn-intro-skip').click()
    await intro.getByTestId('btn-intro-continue').click()
    await p.getByTestId('intro-frame').waitFor({ state: 'detached', timeout: 15_000 })
  }
  await p.getByTestId('screen-start').waitFor({ state: 'visible', timeout: 30_000 })
  const notice = p.getByTestId('notice')
  if (await notice.count() && await notice.isVisible()) {
    await p.getByTestId('switch-notice-analytics').click()
    await p.getByTestId('btn-notice-accept').click()
    await notice.waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {})
  }
}

async function launch() {
  const args = [`--user-data-dir=${userData}`]
  if (process.env.FR_SMOKE_NO_SANDBOX === '1') args.push('--no-sandbox')
  app = await electron.launch({ executablePath: EXECUTABLE, args })
  await app.context().route(/https?:\/\//, (route) => {
    network.push(route.request().url())
    return route.abort()
  })
  // the window.open test must not launch the system browser
  await app.evaluate(({ shell }) => { shell.openExternal = async () => {} })
  page = await app.firstWindow()
  await boot(page)
}

before(async () => {
  assert.ok(fs.existsSync(EXECUTABLE), `no desktop build at ${EXECUTABLE}; run bash game/desktop/build.sh linux`)
  userData = await mkdtemp(path.join(tmpdir(), 'football-reborn-shell-'))
  await launch()
})

after(async () => {
  if (app) {
    try {
      await Promise.race([
        app.close(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('close timed out')), 15_000)),
      ])
    } catch {
      try { app.process()?.kill('SIGKILL') } catch { /* already gone */ }
    }
  }
  if (userData) await rm(userData, { recursive: true, force: true })
})

test('the page is served at app://game/ with no require or process and only platform and file on window.frShell', async () => {
  assert.equal(page.url(), 'app://game/')
  const seen = await page.evaluate(() => ({
    require: typeof globalThis.require,
    process: typeof globalThis.process,
    keys: Object.keys(window.frShell ?? {}),
    platform: window.frShell?.platform,
    file: window.frShell?.file,
  }))
  assert.equal(seen.require, 'undefined')
  assert.equal(seen.process, 'undefined')
  assert.deepEqual(seen.keys, ['platform', 'file'])
  assert.equal(seen.platform, process.platform === 'win32' ? 'windows' : 'linux')
  assert.equal(seen.file, process.platform === 'win32' ? 'windows' : process.env.APPIMAGE ? 'appimage' : 'deb')
})

test('a career file export starts a download with the right name', async () => {
  await page.getByTestId('input-import-career').setInputFiles(FIXTURE)
  const dialog = page.getByTestId('dialog-import-career')
  await dialog.waitFor({ state: 'visible', timeout: 30_000 })
  await page.getByTestId('btn-import-career-confirm').click()
  await dialog.waitFor({ state: 'detached', timeout: 60_000 })
  const row = page.locator('[data-testid^="career-row-"]').first()
  await row.waitFor({ state: 'visible', timeout: 30_000 })
  const id = (await row.getAttribute('data-testid')).slice('career-row-'.length)
  const meta = await page.evaluate((careerId) => new Promise((resolve, reject) => {
    const req = indexedDB.open('football-reborn', 1)
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result
      const tx = db.transaction('careers')
      const get = tx.objectStore('careers').get(careerId)
      get.onsuccess = () => { const pointer = get.result; db.close(); resolve({ clubName: pointer.meta.clubName, season: pointer.meta.season }) }
      get.onerror = () => reject(get.error)
    }
  }), id)
  await app.evaluate(({ session }) => {
    globalThis.__downloads = []
    session.defaultSession.on('will-download', (event, item) => {
      globalThis.__downloads.push(item.getFilename())
      event.preventDefault()
    })
  })
  await page.getByTestId(`btn-export-${id}`).click()
  const deadline = Date.now() + 15_000
  let downloads = []
  while (Date.now() < deadline) {
    downloads = await app.evaluate(() => globalThis.__downloads ?? [])
    if (downloads.length) break
    await page.waitForTimeout(100)
  }
  const expected = careerFileName(meta.clubName, meta.season)
  assert.deepEqual(downloads, [expected])
  assert.match(expected, /^football-reborn-[a-z0-9-]+-season-\d+\.frsave$/)
})

test('navigation to https://example.com is refused and makes no request', async () => {
  const before = page.url()
  await page.evaluate(() => { location.href = 'https://example.com/' }).catch(() => {})
  await page.waitForTimeout(500)
  assert.equal(page.url(), before)
  assert.equal(network.some((url) => url.startsWith('https://example.com')), false)
})

test('window.open opens no window', async () => {
  const before = app.windows().length
  await page.evaluate(() => { window.open('https://example.com/', '_blank') })
  await page.waitForTimeout(500)
  assert.equal(app.windows().length, before)
})

test('a request for geolocation or notifications is refused', async () => {
  const result = await page.evaluate(async () => {
    const geo = await new Promise((resolve) => {
      try {
        navigator.geolocation.getCurrentPosition(
          () => resolve('granted'),
          (error) => resolve(error.code === 1 ? 'denied' : `error-${error.code}`),
          { timeout: 2000 },
        )
      } catch {
        resolve('unavailable')
      }
    })
    let notifications = 'unavailable'
    if (typeof Notification !== 'undefined') {
      try { notifications = await Notification.requestPermission() } catch { notifications = 'error' }
    }
    return { geo, notifications }
  })
  assert.equal(result.geo, 'denied')
  assert.equal(result.notifications, 'denied')
})

test('a path that leaves the bundle is 404, plain or encoded', async () => {
  const statuses = await page.evaluate(async () => {
    const urls = [
      'app://game/../package.json',
      'app://game/%2e%2e/package.json',
      'app://game/%2e%2e%2fpackage.json',
      'app://game/assets/%2e%2e/%2e%2e/package.json',
    ]
    const out = []
    for (const url of urls) {
      try { out.push((await fetch(url)).status) } catch { out.push('error') }
    }
    return out
  })
  assert.deepEqual(statuses, [404, 404, 404, 404])
})

test('every html page carries the Content-Security-Policy', async () => {
  const pages = await page.evaluate(async () => {
    const out = {}
    for (const address of ['/', '/intro-page.html', '/match-page.html', '/licences.html']) {
      const res = await fetch(address)
      out[address] = { type: res.headers.get('content-type'), csp: res.headers.get('content-security-policy') }
    }
    return out
  })
  for (const [address, response] of Object.entries(pages)) {
    assert.match(response.type ?? '', /^text\/html/, address)
    const csp = response.csp ?? ''
    assert.match(csp, /default-src 'self'/, address)
    assert.match(csp, /script-src 'self'/, address)
    assert.doesNotMatch(csp, /unsafe-eval/, address)
    assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/, address)
    assert.match(csp, /worker-src 'self'/, address)
    assert.match(csp, /style-src 'self' 'unsafe-inline'/, address)
    assert.match(csp, /font-src 'self' data:/, address)
    assert.match(csp, /img-src 'self' data: blob:/, address)
    assert.match(csp, /media-src 'self' data: blob:/, address)
    assert.match(csp, /connect-src 'self' https:/, address)
    assert.match(csp, /object-src 'none'/, address)
    assert.match(csp, /base-uri 'none'/, address)
    assert.match(csp, /frame-ancestors 'self'/, address)
  }
  assert.match(pages['/intro-page.html'].csp, /'sha256-/)
  assert.match(pages['/match-page.html'].csp, /'sha256-/)
})

test('a Range request is answered 206 with the requested bytes', async () => {
  const result = await page.evaluate(async () => {
    const res = await fetch('/index.html', { headers: { Range: 'bytes=0-15' } })
    const body = await res.arrayBuffer()
    return {
      status: res.status,
      range: res.headers.get('content-range'),
      accept: res.headers.get('accept-ranges'),
      length: body.byteLength,
      start: new TextDecoder().decode(body),
    }
  })
  assert.equal(result.status, 206)
  assert.match(result.range, /^bytes 0-15\/\d+$/)
  assert.equal(result.accept, 'bytes')
  assert.equal(result.length, 16)
  assert.equal(result.start, '<!doctype html>\n'.slice(0, 16))
})

test('the scheme, host, appId and productName are pinned: a change of any loses players\' saves', async () => {
  // The scheme and host are the origin under which the game's IndexedDB lives; appId names the installation and productName its
  // user-data folder, which holds that store: changing any of them makes installed players lose their saves.
  const config = require(path.join(DIR, 'electron-builder.config.cjs'))
  const pkg = JSON.parse(fs.readFileSync(path.join(DIR, 'package.json'), 'utf8'))
  const url = new URL(page.url())
  assert.equal(url.protocol, 'app:')
  assert.equal(url.host, 'game')
  assert.equal(config.appId, 'com.footballreborn.game')
  assert.equal(config.productName, 'Football Reborn')
  assert.equal(pkg.productName, 'Football Reborn')
  assert.equal(pkg.name, 'football-reborn')
  assert.equal(await app.evaluate(({ app }) => app.getName()), 'Football Reborn')
})

test('a request from the page carries Origin app://game', async () => {
  let seen = null
  const handler = async (route) => {
    seen = await route.request().allHeaders()
    await route.abort()
  }
  await page.route('https://count.example/**', handler)
  try {
    await page.evaluate(() => fetch('https://count.example/count', {
      method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}',
      credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
    }).catch(() => {}))
    await waitFor(() => seen !== null, 5000, 'the count request')
  } finally {
    await page.unroute('https://count.example/**', handler)
  }
  assert.equal(seen.origin, 'app://game')
})

test('closing calls window.frClose and closes when it returns null', async () => {
  await page.evaluate(() => {
    window.frClose = async () => {
      await new Promise((resolve) => setTimeout(resolve, 500))
      return null
    }
  })
  const started = Date.now()
  const closed = new Promise((resolve) => app.once('close', resolve))
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close() })
  await Promise.race([closed, new Promise((_, reject) => setTimeout(() => reject(new Error('close timed out')), 15_000))])
  assert.ok(Date.now() - started >= 450, 'the window waited for window.frClose before closing')
  app = null
  page = null
  await launch()
})

test('closing asks Stay / Close when window.frClose returns the question, ignores a second close, and Close closes the app', async () => {
  await app.evaluate(({ dialog }) => {
    globalThis.__dialogs = []
    globalThis.__answers = []
    dialog.showMessageBox = async (_win, options) => {
      globalThis.__dialogs.push(options)
      return await new Promise((resolve) => { globalThis.__answers.push(resolve) })
    }
  })
  await page.evaluate(() => {
    window.frClose = async () => ({
      title: 'Close Football Reborn?',
      text: 'The match in progress is not saved. The career reopens before kick-off.',
      stay: 'Stay',
      leave: 'Close',
    })
  })
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close() })
  await waitFor(async () => (await app.evaluate(() => globalThis.__dialogs.length)) === 1, 10_000, 'the close question')
  const options = await app.evaluate(() => globalThis.__dialogs[0])
  assert.deepEqual({
    buttons: options.buttons, defaultId: options.defaultId, cancelId: options.cancelId,
    title: options.title, message: options.message, detail: options.detail,
  }, {
    buttons: ['Stay', 'Close'], defaultId: 0, cancelId: 0,
    title: 'Close Football Reborn?', message: 'Close Football Reborn?',
    detail: 'The match in progress is not saved. The career reopens before kick-off.',
  })
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1)

  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close() })
  await page.waitForTimeout(300)
  assert.equal(await app.evaluate(() => globalThis.__dialogs.length), 1)
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1)

  await app.evaluate(() => globalThis.__answers[0]({ response: 0 }))
  await page.waitForTimeout(300)
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1)

  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close() })
  await waitFor(async () => (await app.evaluate(() => globalThis.__dialogs.length)) === 2, 10_000, 'the second close question')
  const closed = new Promise((resolve) => app.once('close', resolve))
  await app.evaluate(() => globalThis.__answers[1]({ response: 1 }))
  await Promise.race([closed, new Promise((_, reject) => setTimeout(() => reject(new Error('close timed out')), 15_000))])
  app = null
  page = null
})
