// Smoke test for the desktop build: proves Chromium's sandbox is on, starts a career, changes a tactic that only the closing save
// keeps, closes through the window's own close, reopens with the same profile, resumes the career and checks the tactic stayed.
// Prints one line per step, exits non-zero on failure or after 120 s, and leaves no process running.
import { _electron as electron } from 'playwright'
import { mkdtemp, rm } from 'node:fs/promises'
import { readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'

const target = process.argv[2]
if (!target) {
  console.error('usage: node smoke.mjs <path of the executable>')
  process.exit(2)
}
const executablePath = path.resolve(target)
const userData = await mkdtemp(path.join(tmpdir(), 'football-reborn-smoke-'))
let current = null
let timer = 0

function killCurrent() {
  try { current?.process()?.kill('SIGKILL') } catch { /* already gone */ }
}

timer = setTimeout(() => {
  console.error('smoke: timed out after 120 s')
  killCurrent()
  try { rmSync(userData, { recursive: true, force: true }) } catch { /* best effort */ }
  process.exit(1)
}, 120_000)

async function launch() {
  const args = [`--user-data-dir=${userData}`]
  // on Linux Playwright adds --no-sandbox unless told otherwise, and the game refuses to start that way
  const chromiumSandbox = process.env.FR_SMOKE_NO_SANDBOX !== '1'
  if (!chromiumSandbox) args.push('--no-sandbox')
  const app = await electron.launch({ executablePath, args, chromiumSandbox })
  current = app
  const page = await app.firstWindow()
  await app.context().route('https://api.github.com/**', (route) => route.abort())
  return { app, page }
}

async function closeApp(app) {
  if (!app) return
  try {
    await Promise.race([
      app.close(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('close timed out')), 15_000)),
    ])
  } catch {
    try { app.process().kill('SIGKILL') } catch { /* already gone */ }
  }
  if (current === app) current = null
}

/** Closes through the window's own close, which runs the game's closing save, and waits for the app to exit. */
async function closeWindow(app) {
  if (!app) return
  try {
    const closed = new Promise((resolve) => app.once('close', resolve))
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]?.close() })
    await Promise.race([
      closed,
      new Promise((_, reject) => setTimeout(() => reject(new Error('close timed out')), 15_000)),
    ])
  } catch {
    try { app.process().kill('SIGKILL') } catch { /* already gone */ }
  }
  if (current === app) current = null
}

/** Fails when Chromium's sandbox is off; prints one line with what it checked. */
async function checkSandbox(app) {
  if (process.env.FR_SMOKE_NO_SANDBOX === '1') {
    console.log('smoke: sandbox check skipped (FR_SMOKE_NO_SANDBOX=1)')
    return
  }
  const seen = await app.evaluate(({ app }) => ({
    noSandbox: app.commandLine.hasSwitch('no-sandbox'),
    metrics: app.getAppMetrics().map(({ pid, type, sandboxed }) => ({ pid, type, sandboxed })),
  }))
  if (seen.noSandbox) throw new Error('sandbox is off: --no-sandbox is on the command line')
  const tabs = seen.metrics.filter((m) => m.type === 'Tab')
  if (tabs.length === 0) throw new Error('sandbox check found no renderer process')
  if (process.platform === 'linux') {
    for (const tab of tabs) {
      const status = readFileSync(`/proc/${tab.pid}/status`, 'utf8')
      const seccomp = /^Seccomp:\s*(\d+)/m.exec(status)?.[1]
      if (seccomp !== '2') throw new Error(`sandbox is off: renderer ${tab.pid} has Seccomp ${seccomp ?? 'missing'}, not 2`)
      const args = readFileSync(`/proc/${tab.pid}/cmdline`, 'utf8').split('\0')
      if (args.some((arg) => arg === '--no-sandbox' || arg.startsWith('--no-sandbox='))) {
        throw new Error(`sandbox is off: renderer ${tab.pid} runs with --no-sandbox`)
      }
    }
    console.log(`smoke: sandbox on (linux: Seccomp 2 on ${tabs.length} renderer${tabs.length === 1 ? '' : 's'}, no --no-sandbox)`)
    return
  }
  if (process.platform === 'win32') {
    if (tabs.some((tab) => tab.sandboxed !== true)) throw new Error('sandbox is off: a Tab process is not sandboxed')
    console.log(`smoke: sandbox on (windows: ${tabs.length} Tab process${tabs.length === 1 ? '' : 'es'} sandboxed)`)
    return
  }
  console.log(`smoke: sandbox check not defined for ${process.platform}`)
}

async function boot(page) {
  await page.waitForSelector('[data-boot="ready"]', { state: 'attached', timeout: 60_000 })
  if (await page.getByTestId('intro-frame').count()) {
    const intro = page.frameLocator('[data-testid="intro-frame"]')
    await intro.getByTestId('btn-intro-skip').click()
    await intro.getByTestId('btn-intro-continue').click()
    await page.getByTestId('intro-frame').waitFor({ state: 'detached', timeout: 15_000 })
  }
  await page.getByTestId('screen-start').waitFor({ state: 'visible', timeout: 30_000 })
  const notice = page.getByTestId('notice')
  if (await notice.count() && await notice.isVisible()) {
    await page.getByTestId('switch-notice-analytics').click()
    await page.getByTestId('btn-notice-accept').click()
    await notice.waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {})
  }
}

async function waitFor(check, timeout, label) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    const value = await check()
    if (value) return value
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`timed out waiting for ${label}`)
}

async function savedCareers(page) {
  return page.evaluate(async () => {
    const idb = globalThis.indexedDB
    if (!idb) return 0
    const dbs = await idb.databases?.()
    if (dbs && !dbs.some((d) => d.name === 'football-reborn')) return 0
    return await new Promise((resolve) => {
      const req = idb.open('football-reborn')
      req.onerror = () => resolve(0)
      req.onblocked = () => resolve(0)
      req.onsuccess = () => {
        const db = req.result
        try {
          if (!db.objectStoreNames.contains('careers')) { db.close(); resolve(0); return }
          const tx = db.transaction('careers', 'readonly')
          const keys = tx.objectStore('careers').getAllKeys()
          keys.onsuccess = () => { const n = keys.result.length; db.close(); resolve(n) }
          keys.onerror = () => { db.close(); resolve(0) }
        } catch {
          db.close()
          resolve(0)
        }
      }
    })
  })
}

async function main() {
  console.log(`smoke: opening ${executablePath}`)
  let { app, page } = await launch()
  await checkSandbox(app)
  await boot(page)
  console.log('smoke: booted and passed the intro')

  await page.getByTestId('btn-new-career').click()
  await page.getByTestId('btn-almanac-continue').waitFor({ state: 'visible', timeout: 30_000 })
  await page.getByTestId('btn-almanac-continue').click()
  await page.getByTestId('btn-size-continue').waitFor({ state: 'visible', timeout: 60_000 })
  await page.waitForFunction(() => !(document.querySelector('[data-testid="btn-size-continue"]')?.disabled), null, { timeout: 60_000 })
  await page.getByTestId('btn-size-continue').click()

  const coach = page.locator('[data-testid^="row-coach-"]').first()
  await coach.waitFor({ state: 'visible', timeout: 60_000 })
  await coach.click()
  await page.getByTestId('btn-choose-coach').click()
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="input-first-name"]')
    return !!el && el.value !== ''
  }, null, { timeout: 30_000 })
  await page.getByTestId('btn-draw-world').click()
  await page.getByTestId('btn-tt-continue').waitFor({ state: 'visible', timeout: 30_000 })
  await page.getByTestId('btn-tt-continue').click()
  await page.getByTestId('btn-draw-all').waitFor({ state: 'visible', timeout: 30_000 })
  await page.getByTestId('btn-draw-all').click()
  await page.locator('[data-testid^="row-club-"][aria-pressed="true"]').waitFor({ state: 'visible', timeout: 60_000 })
  await page.getByTestId('btn-start-career').click()
  await page.getByTestId('btn-auto-complete').waitFor({ state: 'visible', timeout: 60_000 })
  await page.waitForFunction(() => !(document.querySelector('[data-testid="btn-auto-complete"]')?.disabled), null, { timeout: 60_000 })
  await page.getByTestId('btn-auto-complete').click()
  await page.getByTestId('screen-home').waitFor({ state: 'visible', timeout: 120_000 })
  await page.getByTestId('home-squad').waitFor({ state: 'visible', timeout: 60_000 })
  console.log('smoke: started a career and reached Home')

  await waitFor(async () => (await savedCareers(page)) > 0, 60_000, 'the career to be saved')
  console.log('smoke: career saved to the profile')

  // a tactic change does not move the calendar, so only the closing save keeps it
  await page.getByTestId('tab-tactics').click()
  await page.waitForSelector('[data-testid="tactics"][data-ready="true"]', { timeout: 30_000 })
  const before = await page.getByTestId('slider-tempo').getAttribute('data-value')
  const tempo = before === '5' ? '1' : '5'
  await page.getByTestId(`btn-slider-tempo-${tempo}`).click()
  await page.waitForFunction((level) => document.querySelector('[data-testid="slider-tempo"]')?.getAttribute('data-value') === level, tempo, { timeout: 30_000 })
  console.log(`smoke: changed tempo ${before} → ${tempo} without saving`)

  await closeWindow(app)
  console.log('smoke: closed the window, which saved the career')

  const again = await launch()
  app = again.app
  page = again.page
  await boot(page)
  await waitFor(async () => await page.locator('[data-testid^="btn-resume-"]').count(), 30_000, 'the saved career on Start')
  const id = await page.locator('[data-testid^="btn-resume-"]').first().getAttribute('data-testid')
  await page.locator('[data-testid^="btn-resume-"]').first().click()
  await page.getByTestId('screen-home').waitFor({ state: 'visible', timeout: 60_000 })
  await page.getByTestId('tab-tactics').click()
  await page.waitForSelector('[data-testid="tactics"][data-ready="true"]', { timeout: 30_000 })
  const kept = await page.getByTestId('slider-tempo').getAttribute('data-value')
  if (kept !== tempo) throw new Error(`the closing save kept tempo ${kept}, not ${tempo}`)
  console.log(`smoke: reopened with the same profile, career offered (${id}) and tempo ${tempo} kept`)

  await closeApp(app)
  console.log('smoke: done')
}

try {
  await main()
  clearTimeout(timer)
  await rm(userData, { recursive: true, force: true })
  process.exit(0)
} catch (error) {
  console.error(`smoke: ${error instanceof Error ? error.message : String(error)}`)
  clearTimeout(timer)
  await closeApp(current)
  killCurrent()
  try { await rm(userData, { recursive: true, force: true }) } catch { /* best effort */ }
  process.exit(1)
}
