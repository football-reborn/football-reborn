// specs/game-ui-start.tsv: Start's footer names the open-source community project and its technical sponsor and links the website's
// Privacy and Cookie policies and the game's Licences page; the consent notice is a blocking dialog in the middle of the screen
// over a dark layer, the footer and the careers do not move for it, its technical row is locked on and its statistics switch
// starts on and can be turned off, one Accept key saves what it says, Privacy settings opens it again and gets the focus back when
// it closes; no request ever goes to Cloudflare Web Analytics; no build loads a font or a script from another origin; the footer
// ends with the version and the build's commit and date. The build that goes online holds none of the local almanac's copy.
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

import { expect, test, type BrowserContext, type Locator, type Page, type Request, type TestInfo } from '@playwright/test'

import { applyCommand } from '../../packages/engine/src/index.ts'
import { foreignLoadsIn } from '../build-tools/origins.ts'
import { LOCAL_EN } from '../src/i18n/local-almanac.ts'
import { TEST_ENV } from '../test/settings.ts'
import { careerOn } from './boards-saves.ts'
import { newChosenContext } from './context.ts'
import { bootReady } from './flow.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { place, save, type Saved } from './season-saves.ts'

const GAME = fileURLToPath(new URL('..', import.meta.url))
const PLAY = new URL(TEST_ENV.PLAY_URL!)
const PLAY_ORIGIN = PLAY.origin
const SITE_ORIGIN = new URL(TEST_ENV.SITE_URL!).origin
const COOKIE_DOMAIN = TEST_ENV.COOKIE_DOMAIN!
const PUBLISHER = 'An open-source community project · Hosting and domain: Guidance Srl, technical sponsor'
const TITLE = 'Football Reborn uses cookies'
const NOTICE = 'Technical cookies make the website and the game work. Anonymous statistics help us improve the game: you can switch them off here, or later in Privacy settings, on the first screen.'
const NOTICE_APP = 'Technical cookies make the game work. Anonymous statistics help us improve it: you can switch them off here, or later in Privacy settings, on the first screen.'
const ACCEPT = 'Accept'
const TECHNICAL = 'Technical'
const ALWAYS_ON = 'Always on'
const TECHNICAL_DESC = 'Your cookie choice, your careers and your settings, kept on your device.'
const ANALYTICS = 'Analytics'
const ANALYTICS_DESC = 'Anonymous statistics to improve the gameplay. No marketing cookies.'
const PRIVACY_POLICY = 'Privacy policy'
const COOKIES_POLICY = 'Cookie policy'
const PRIVACY_SETTINGS = 'Privacy settings'
const PRIVACY = TEST_ENV.PRIVACY_URL!
const COOKIES = TEST_ENV.COOKIES_URL!
const COUNT_URL = TEST_ENV.COUNT_URL!
const COUNT = new URL(COUNT_URL)
const CLOUDFLARE = 'https://static.cloudflareinsights.com'
const EMPTY = { cookies: [], origins: [] }

// this file's tests are the notice's own; every other test starts from the config's declined device
test.use({ storageState: EMPTY })

/** A screenshot of the viewport, kept with the test's output and copied to FR_SHOTS when it is set. */
async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  const file = info.outputPath(`${name}.png`)
  await page.screenshot({ path: file })
  const dir = process.env.FR_SHOTS
  if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}.png`)) }
}

/** A new device: the game loaded, the intro passed, Start shown. */
async function freshStart(page: Page): Promise<void> {
  await page.goto('/')
  await bootReady(page)
  await expect(page.getByTestId('screen-start')).toBeVisible()
}

const VITE = [path.join(GAME, '..', 'node_modules/.bin/vite'), path.join(GAME, 'node_modules/.bin/vite')].find((f) => fs.existsSync(f))!
/** The process's environment with the suite's build settings, less a local almanac's variables. */
function buildEnv(): Record<string, string> {
  const env = { ...process.env, ...TEST_ENV } as Record<string, string>
  delete env.LOCAL_ALMANAC_DIR
  delete env.LOCAL_ALMANAC_HOST
  delete env.VITE_LOCAL_ALMANAC_URL
  return env
}
let scratch: string | undefined
let online: string | undefined
/** A scratch folder for this worker's builds, removed after the file's tests. */
const scratchDir = (): string => (scratch ??= fs.mkdtempSync(path.join(os.tmpdir(), 'g134-')))
test.afterAll(() => { if (scratch) fs.rmSync(scratch, { recursive: true, force: true }) })
/** The build deploy.yml makes (GAME_SERVE=build), made once a worker for UI-644 and UI-651. */
function onlineBuild(): string {
  if (!online) {
    const out = path.join(scratchDir(), 'online')
    execFileSync(VITE, ['build', '--logLevel', 'error', '--outDir', out, '--emptyOutDir'], { cwd: GAME, env: { ...buildEnv(), GAME_SERVE: 'build' }, stdio: 'pipe' })
    online = out
  }
  return online
}

let appDir: string | undefined
/** The Android app's web bundle (GAME_SERVE=app), made once a worker for UI-644 and UI-3415. */
function appBuild(): string {
  if (!appDir) {
    const out = path.join(scratchDir(), 'app')
    execFileSync(VITE, ['build', '--logLevel', 'error', '--outDir', out, '--emptyOutDir'], { cwd: GAME, env: { ...buildEnv(), GAME_SERVE: 'app' }, stdio: 'pipe' })
    appDir = out
  }
  return appDir
}

let bare: string | undefined
/** The online build with none of the publisher's settings (GAME_SERVE=build), made once a worker. */
function bareBuild(): string {
  if (!bare) {
    const out = path.join(scratchDir(), 'bare')
    const env = buildEnv()
    for (const key of Object.keys(TEST_ENV)) delete env[key]
    execFileSync(VITE, ['build', '--logLevel', 'error', '--outDir', out, '--emptyOutDir'], { cwd: GAME, env: { ...env, GAME_SERVE: 'build' }, stdio: 'pipe' })
    bare = out
  }
  return bare
}

/** Each file under `dir`, a gzip file read unpacked, that holds one of `texts` in any case, with the text. */
function holding(dir: string, texts: string[]): string[] {
  const wanted = texts.map((x) => x.toLowerCase())
  const out: string[] = []
  const walk = (at: string): void => {
    for (const e of fs.readdirSync(at, { withFileTypes: true })) {
      const file = path.join(at, e.name)
      if (e.isDirectory()) { walk(file); continue }
      const bytes = fs.readFileSync(file)
      const text = (file.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString('utf8').toLowerCase()
      for (const w of wanted) if (text.includes(w)) out.push(`${path.relative(dir, file)}: ${w}`)
    }
  }
  walk(dir)
  return out
}

/** Serves a build folder at `origin` through routes; answers the count and Cloudflare addresses and records them, aborts every other origin. */
async function serveBuild(context: BrowserContext, dir: string, origin: string, hooks: { count?: (req: Request) => void; cloudflare?: (req: Request) => void } = {}): Promise<void> {
  await context.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin === COUNT.origin && url.pathname === COUNT.pathname) {
      hooks.count?.(req)
      await route.fulfill({ status: 204, body: '' })
      return
    }
    if (url.origin === CLOUDFLARE) {
      hooks.cloudflare?.(req)
      await route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
      return
    }
    if (url.origin !== origin) { await route.abort(); return }
    const pathname = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname)
    const file = path.join(dir, pathname)
    if (fs.existsSync(file) && fs.statSync(file).isFile()) await route.fulfill({ path: file })
    else if (fs.existsSync(`${file}.html`)) await route.fulfill({ path: `${file}.html` })
    else if (pathname.endsWith('.json') && fs.existsSync(`${file}.gz`)) await route.fulfill({ status: 200, contentType: 'application/json', body: gunzipSync(fs.readFileSync(`${file}.gz`)) })
    else await route.fulfill({ status: 404, body: '' })
  })
}

async function expectLink(link: Locator, href: string, text: string): Promise<void> {
  await expect(link).toHaveText(text)
  await expect(link).toHaveAttribute('href', href)
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('rel', 'noopener')
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44)
}

async function expectNoticeLink(link: Locator, href: string, text: string): Promise<void> {
  await expect(link).toHaveText(text)
  await expect(link).toHaveAttribute('href', href)
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('rel', 'noopener')
}

const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

const footerBox = async (page: Page) => (await page.getByTestId('start-footer').boundingBox())!

/** the switch is a role switch labelled by its row's name, at least 44 px each way, square, its knob right when on and left when
 *  off, its track accent when on and muted when off; a locked switch is dimmed and cannot be focused. */
async function expectNoticeSwitch(page: Page, tag: string, which: 'technical' | 'analytics', on: boolean, locked: boolean): Promise<void> {
  const sw = page.getByTestId(`switch-notice-${which}`)
  await expect(sw, `${tag}: ${which} switch`).toBeVisible()
  await expect(sw, `${tag}: ${which} switch type`).toHaveAttribute('type', 'button')
  await expect(sw, `${tag}: ${which} switch role`).toHaveAttribute('role', 'switch')
  await expect(sw, `${tag}: ${which} switch state`).toHaveAttribute('aria-checked', String(on))
  await expect(sw, `${tag}: ${which} switch label`).toHaveAttribute('aria-labelledby', `notice-${which}-name`)
  if (locked) await expect(sw, `${tag}: ${which} switch locked`).toBeDisabled()
  else await expect(sw, `${tag}: ${which} switch free`).toBeEnabled()
  const box = (await sw.boundingBox())!
  expect(box.width, `${tag}: ${which} switch tap width`).toBeGreaterThanOrEqual(44)
  expect(box.height, `${tag}: ${which} switch tap height`).toBeGreaterThanOrEqual(44)
  const look = await sw.evaluate((el) => {
    const style = getComputedStyle(el)
    const knob = el.querySelector('.notice-switch-knob')!.getBoundingClientRect()
    const b = el.getBoundingClientRect()
    return {
      radius: style.borderTopLeftRadius,
      track: getComputedStyle(el, '::before').backgroundColor,
      knobLeft: knob.left - b.left,
      knobRight: b.right - knob.right,
      opacity: Number(style.opacity),
    }
  })
  expect(look.radius, `${tag}: ${which} switch square corners`).toBe('0px')
  expect(look.track, `${tag}: ${which} switch track colour`).toBe(on ? 'rgb(255, 174, 46)' : 'rgb(85, 69, 58)')
  if (on) expect(look.knobRight, `${tag}: ${which} switch knob right when on`).toBeLessThanOrEqual(12)
  else expect(look.knobLeft, `${tag}: ${which} switch knob left when off`).toBeLessThanOrEqual(12)
  if (locked) expect(look.opacity, `${tag}: ${which} switch dimmed when locked`).toBeLessThan(1)
  else expect(look.opacity, `${tag}: ${which} switch full contrast`).toBe(1)
}

/** the one large key spans the window's width, 64 px high in 16 px type, inside the plate, and its label is not cut or overflows. */
async function expectNoticeKeys(page: Page, tag: string): Promise<void> {
  const accept = page.getByTestId('btn-notice-accept')
  await expect(accept, `${tag}: accept key`).toBeVisible()
  await expect(accept, `${tag}: accept label`).toHaveText(ACCEPT)
  await expect(accept).toHaveClass(/(^|\s)btn(\s|$)/)
  await expect(accept).toHaveClass(/(^|\s)btn-primary(\s|$)/)
  await expect(accept).toHaveCSS('font-size', '16px')
  const a = (await accept.boundingBox())!
  const view = page.viewportSize()!
  const plate = (await page.getByTestId('notice').boundingBox())!
  const keys = (await page.locator('.notice-keys').boundingBox())!
  const pad = await page.locator('.notice-keys').evaluate((el) => {
    const s = getComputedStyle(el)
    return { left: parseFloat(s.paddingLeft), right: parseFloat(s.paddingRight) }
  })
  expect(Math.abs(a.height - 64), `${tag}: Accept is 64 px high`).toBeLessThanOrEqual(0.5)
  expect(a.x, `${tag}: Accept starts at the window's left edge`).toBeCloseTo(keys.x + pad.left, 0)
  expect(a.x + a.width, `${tag}: Accept ends at the window's right edge`).toBeCloseTo(keys.x + keys.width - pad.right, 0)
  expect(a.x, `${tag}: Accept starts inside the screen`).toBeGreaterThanOrEqual(-0.5)
  expect(a.x + a.width, `${tag}: Accept ends inside the screen`).toBeLessThanOrEqual(view.width + 0.5)
  expect(a.y, `${tag}: Accept is inside the screen`).toBeGreaterThanOrEqual(0)
  expect(a.y + a.height, `${tag}: Accept ends inside the screen`).toBeLessThanOrEqual(view.height + 0.5)
  expect(a.x, `${tag}: Accept starts inside the plate`).toBeGreaterThanOrEqual(plate.x - 0.5)
  expect(a.x + a.width, `${tag}: Accept ends inside the plate`).toBeLessThanOrEqual(plate.x + plate.width + 0.5)
  expect(a.y, `${tag}: Accept starts inside the plate`).toBeGreaterThanOrEqual(plate.y - 0.5)
  expect(a.y + a.height, `${tag}: Accept ends inside the plate`).toBeLessThanOrEqual(plate.y + plate.height + 0.5)
  const spills = await page.locator('.notice-key').evaluateAll((els) => els.filter((e) => {
    const range = document.createRange()
    range.selectNodeContents(e)
    const text = range.getBoundingClientRect(), box = e.getBoundingClientRect()
    const style = getComputedStyle(e)
    return style.textAlign !== 'center' || style.whiteSpace === 'nowrap'
      || text.left < box.left - 0.5 || text.right > box.right + 0.5 || text.top < box.top - 0.5 || text.bottom > box.bottom + 0.5
  }).map((e) => (e.textContent ?? '').trim()))
  expect(spills, `${tag}: a label cut, off-centre or overflowing its key`).toEqual([])
}

/** the dialog is the website's window in the game's tokens: wordmark, title, text, two rows with switches, links, widths and key. */
async function expectNoticeOnStart(page: Page, tag: string, opts: { app?: boolean; scroll?: boolean; analyticsOn?: boolean } = {}): Promise<void> {
  const notice = page.getByTestId('notice')
  await expect(notice, `${tag}: notice shown`).toBeVisible()
  await expect(notice, `${tag}: dialog role`).toHaveAttribute('role', 'dialog')
  await expect(notice, `${tag}: modal dialog`).toHaveAttribute('aria-modal', 'true')
  await expect(notice, `${tag}: labelled by its title`).toHaveAttribute('aria-labelledby', 'notice-title')
  const mark = page.getByTestId('notice-wordmark')
  await expect(mark, `${tag}: wordmark`).toBeVisible()
  await expect(mark).toHaveAttribute('alt', 'Football Reborn')
  expect(Math.abs((await mark.boundingBox())!.height - 28), `${tag}: wordmark is 28 px high`).toBeLessThanOrEqual(1)
  await expect(page.getByTestId('notice-title'), `${tag}: notice title`).toHaveText(TITLE)
  await expect(page.getByTestId('notice-text'), `${tag}: notice text`).toHaveText(opts.app ? NOTICE_APP : NOTICE)
  await expect(page.getByTestId('notice-state'), `${tag}: no state line`).toHaveCount(0)
  await expect(page.getByTestId('btn-notice-decline'), `${tag}: no decline key`).toHaveCount(0)
  await expect(page.getByTestId('notice-technical').locator('b'), `${tag}: Technical row`).toHaveText(TECHNICAL)
  await expect(page.getByTestId('notice-technical-tag'), `${tag}: Always on tag`).toHaveText(ALWAYS_ON)
  await expect(page.getByTestId('notice-technical-desc'), `${tag}: Technical description`).toHaveText(TECHNICAL_DESC)
  await expect(page.getByTestId('notice-analytics').locator('b'), `${tag}: Analytics row`).toHaveText(ANALYTICS)
  await expect(page.getByTestId('notice-analytics-tag'), `${tag}: no analytics tag`).toHaveCount(0)
  await expect(page.getByTestId('notice-analytics-desc'), `${tag}: Analytics description`).toHaveText(ANALYTICS_DESC)
  await expectNoticeSwitch(page, tag, 'technical', true, true)
  await expectNoticeSwitch(page, tag, 'analytics', opts.analyticsOn ?? true, false)
  await expectNoticeLink(page.getByTestId('notice-privacy'), PRIVACY, PRIVACY_POLICY)
  await expectNoticeLink(page.getByTestId('notice-cookies'), COOKIES, COOKIES_POLICY)
  const view = page.viewportSize()!
  const box = (await notice.boundingBox())!
  expect(Math.abs(box.width - Math.min(640, view.width - 24)), `${tag}: plate width`).toBeLessThanOrEqual(1)
  expect(box.height, `${tag}: plate is never taller than the screen less 12 px a side`).toBeLessThanOrEqual(view.height - 24 + 0.5)
  expect(Math.abs((box.x + box.width / 2) - view.width / 2), `${tag}: plate centred across`).toBeLessThanOrEqual(2)
  expect(Math.abs((box.y + box.height / 2) - view.height / 2), `${tag}: plate centred down`).toBeLessThanOrEqual(2)
  expect(box.x, `${tag}: plate starts 12 px inside the screen`).toBeGreaterThanOrEqual(11.5)
  expect(box.y, `${tag}: plate starts 12 px inside the screen`).toBeGreaterThanOrEqual(11.5)
  expect(box.x + box.width, `${tag}: plate ends 12 px inside the screen`).toBeLessThanOrEqual(view.width - 11.5)
  expect(box.y + box.height, `${tag}: plate ends 12 px inside the screen`).toBeLessThanOrEqual(view.height - 11.5)
  expect(await page.evaluate(() => document.documentElement.scrollWidth), `${tag}: no sideways overflow`).toBeLessThanOrEqual(view.width + 1)
  const cut = await notice.evaluate((plate) => {
    const p = plate.getBoundingClientRect()
    const body = plate.querySelector('[data-testid="notice-body"]')!
    const inside = (e: Element) => { const b = e.getBoundingClientRect(); return b.left >= p.left - 0.5 && b.right <= p.right + 0.5 && b.top >= p.top - 0.5 && b.bottom <= p.bottom + 0.5 }
    const ids = ['notice-wordmark', 'notice-title', 'notice-text', 'notice-technical', 'notice-analytics', 'notice-technical-tag',
      'switch-notice-technical', 'switch-notice-analytics', 'notice-technical-desc', 'notice-analytics-desc', 'notice-privacy', 'notice-cookies',
      'btn-notice-accept']
    return {
      scrolls: body.scrollHeight > body.clientHeight + 1,
      bodyWidth: body.scrollWidth > body.clientWidth + 1,
      outside: ids.filter((id) => { const e = plate.querySelector(`[data-testid="${id}"]`); return !e || !inside(e) }),
    }
  })
  if (opts.scroll) {
    expect(cut.scrolls, `${tag}: the body scrolls`).toBe(true)
    expect(cut.bodyWidth, `${tag}: the body does not overflow sideways`).toBe(false)
  } else {
    expect(cut, `${tag}: nothing of the dialog cut`).toEqual({ scrolls: false, bodyWidth: false, outside: [] })
  }
  await expectNoticeKeys(page, tag)
}

/** a career on seed e2e-1, its draft auto-completed and saved as the game saves it, for UI-3417. */
let careerSave: Promise<Saved> | null = null
async function noticeCareer(): Promise<Saved> {
  const { s, start, fingerprint } = careerOn('e2e-1')
  const r = applyCommand(s, { type: 'auto-complete-draft' })
  if (!r.ok) throw new Error(`auto-complete-draft rejected: ${r.rejection.code}`)
  return save(s, 'career-3417', start, fingerprint)
}
const savedCareer = (): Promise<Saved> => (careerSave ??= noticeCareer())

/** presses a key under the notice through the DOM, so navigation itself can be checked while the notice stays open. */
const pressUnderNotice = (page: Page, id: string): Promise<void> =>
  page.getByTestId(id).evaluate((el) => { (el as HTMLElement).click() })

test.describe('phone', () => {
  test.use(PHONE)
  test('UI-640: Start\'s footer names the open-source community project and its sponsor, links Privacy, Cookies and Licences, and ends with Privacy settings', async ({ page }) => {
    await freshStart(page)
    const footer = page.getByTestId('start-footer')
    await expect(footer.getByTestId('start-publisher')).toHaveText(PUBLISHER)
    await expectLink(footer.getByTestId('link-privacy'), PRIVACY, 'Privacy')
    await expectLink(footer.getByTestId('link-cookies'), COOKIES, 'Cookies')
    await expectLink(footer.getByTestId('link-licences'), '/licences', 'Licences')
    const settings = footer.getByTestId('btn-privacy-settings')
    await expect(settings).toHaveText(PRIVACY_SETTINGS)
    await expect(settings).toHaveAttribute('type', 'button')
    await expect(settings).toHaveClass(/(^|\s)link-key(\s|$)/)
    expect((await settings.boundingBox())!.height, 'Privacy settings is 44 px high').toBeGreaterThanOrEqual(44)
    // it looks as the links beside it and stands after Licences in the same row
    const look = (el: Locator) => el.evaluate((e) => {
      const s = getComputedStyle(e)
      return { color: s.color, fontSize: s.fontSize, fontWeight: s.fontWeight, fontStretch: s.fontStretch, textTransform: s.textTransform, textDecoration: s.textDecorationLine, letterSpacing: s.letterSpacing }
    })
    expect(await look(settings)).toEqual(await look(footer.getByTestId('link-licences')))
    expect(await footer.locator('nav').evaluate((nav) => nav.querySelector('[data-testid="link-licences"]')?.nextElementSibling?.getAttribute('data-testid'))).toBe('btn-privacy-settings')
    await expect(page.getByTestId('counts-switch')).toHaveCount(0)
    // no person is named: the footer's text is the links, Privacy settings, the intro's key, the publisher line and the version line
    const text = ((await footer.textContent()) ?? '').replace(/\s+/g, ' ').trim()
    expect(text.replace(/Version \S+( · Build \S+, \S+)?$/, '').trim()).toBe(`PrivacyCookiesLicences${PRIVACY_SETTINGS}Watch the intro again${PUBLISHER}`)
  })
})

test('UI-641: the notice shows on a new device with the statistics switch on, Accept closes it and a reload keeps it closed', async ({ page }) => {
  await freshStart(page)
  await expectNoticeOnStart(page, 'phone')
  const notice = page.getByTestId('notice')
  await expect(notice).toBeFocused()
  await notice.getByTestId('btn-notice-accept').tap()
  await expect(page.getByTestId('notice')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('fr-notice'))).toBe('accepted')
  await page.reload()
  await bootReady(page)
  await expect(page.getByTestId('screen-start')).toBeVisible()
  await expect(page.getByTestId('notice')).toHaveCount(0)
})

for (const [tag, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE], ['matepad-portrait', MATEPAD_PORTRAIT]] as const) {
  test.describe(tag, () => {
    test.use(device)
    test(`UI-642: at ${tag} the dialog is centred, the footer and Start's keys stand at the same place with it and after Accept, and the footer shows whole`, async ({ page }, info) => {
      await freshStart(page)
      const notice = page.getByTestId('notice')
      await expectNoticeOnStart(page, tag)
      const view = page.viewportSize()!
      // Start fits the screen with the dialog open, so nothing scrolls under it
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(view.height + 1)
      const footer = await footerBox(page)
      const key = (await page.getByTestId('btn-new-career').boundingBox())!
      const imported = (await page.getByTestId('btn-import-career').boundingBox())!
      await shot(page, info, `start-notice-${tag}`)
      await page.getByTestId('btn-notice-accept').tap()
      await expect(notice).toHaveCount(0)
      expect(await footerBox(page), 'Accept does not move the footer').toEqual(footer)
      expect(await page.getByTestId('btn-new-career').boundingBox(), 'Accept does not move New career').toEqual(key)
      expect(await page.getByTestId('btn-import-career').boundingBox(), 'Accept does not move Import a career').toEqual(imported)
      for (const id of ['start-publisher', 'start-version', 'link-licences', 'btn-privacy-settings']) await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 })
      await shot(page, info, `start-${tag}`)
    })
  })
}

test.describe('short screen', () => {
  test.use({ ...PHONE, viewport: { width: 360, height: 560 } })
  test('UI-3418: at 360×560 the key stays in view and the body scrolls', async ({ page }, info) => {
    await freshStart(page)
    await expectNoticeOnStart(page, '360×560', { scroll: true })
    const body = page.getByTestId('notice-body')
    const before = await body.evaluate((el) => ({ top: el.scrollTop, height: el.clientHeight, full: el.scrollHeight }))
    expect(before.full, 'the body has more than it shows').toBeGreaterThan(before.height + 1)
    await shot(page, info, 'notice-360x560')
    await body.evaluate((el) => { el.scrollTop = el.scrollHeight })
    expect(await body.evaluate((el) => el.scrollTop), 'the body scrolls').toBeGreaterThan(0)
    for (const id of ['btn-notice-accept']) {
      const b = (await page.getByTestId(id).boundingBox())!
      expect(b.y, `${id} stays in view`).toBeGreaterThanOrEqual(0)
      expect(b.y + b.height, `${id} stays in view`).toBeLessThanOrEqual(560.5)
    }
  })
})

for (const [tag, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE], ['matepad-portrait', MATEPAD_PORTRAIT]] as const) {
  test(`UI-3415: the app's build asks nothing before the choice, Accept counts once as android, and a declined device asks nothing again (${tag})`, async ({ browser }, info) => {
    test.setTimeout(300_000)
    const dir = appBuild()
    // the app's own origin (Capacitor's), answered from the build's files; nothing leaves the test
    const context = await browser.newContext({ ...device, baseURL: 'https://localhost', serviceWorkers: 'block', storageState: EMPTY })
    try {
      const counted: { method: string; body: string }[] = []
      const cloudflare: string[] = []
      await serveBuild(context, dir, 'https://localhost', {
        count: (req) => counted.push({ method: req.method(), body: req.postData() ?? '' }),
        cloudflare: (req) => cloudflare.push(req.url()),
      })
      const page = await context.newPage()
      await freshStart(page)
      await expectNoticeOnStart(page, `${tag} app`, { app: true })
      await shot(page, info, `start-app-${tag}`)
      expect(counted, `${tag}: no count before the choice`).toEqual([])
      expect(cloudflare, `${tag}: no request to static.cloudflareinsights.com before the choice`).toEqual([])
      expect(await context.cookies(), `${tag}: the app writes no cookie before the choice`).toEqual([])
      await page.getByTestId('btn-notice-accept').tap()
      await expect(page.getByTestId('notice')).toHaveCount(0)
      expect(await context.cookies(), `${tag}: the app writes no cookie on Accept`).toEqual([])
      expect(await page.evaluate(() => localStorage.getItem('fr-notice')), `${tag}: the app keeps the choice in localStorage`).toBe('accepted')
      await expect.poll(() => counted.length, { timeout: 10_000 }).toBe(1)
      // the answer has been read: a page left before it sends the same day again
      await expect.poll(() => page.evaluate(() => (JSON.parse(localStorage.getItem('fr-count') ?? '{}') as { days?: unknown[] }).days?.length), { timeout: 10_000 }).toBe(0)
      expect(counted[0]!.method).toBe('POST')
      expect(JSON.parse(counted[0]!.body).app, `${tag}: the app sends app android`).toBe('android')
      expect(cloudflare, `${tag}: no request ever to static.cloudflareinsights.com`).toEqual([])
      await page.reload()
      await bootReady(page)
      await expect(page.getByTestId('screen-start')).toBeVisible()
      await expect(page.getByTestId('notice'), `${tag}: a reload keeps the notice closed`).toHaveCount(0)
      expect(counted.length, `${tag}: a reload sends no further count`).toBe(1)
      // Privacy settings shows the saved on state; switching it off then Accept declines, and a reload sends no further request
      await page.getByTestId('btn-privacy-settings').tap()
      await expect(page.getByTestId('notice')).toBeVisible()
      await expectNoticeSwitch(page, `${tag} reopened`, 'analytics', true, false)
      await page.getByTestId('switch-notice-analytics').tap()
      await expect(page.getByTestId('switch-notice-analytics')).toHaveAttribute('aria-checked', 'false')
      await page.getByTestId('btn-notice-accept').tap()
      await expect(page.getByTestId('notice')).toHaveCount(0)
      expect(await context.cookies(), `${tag}: the app writes no cookie when declined`).toEqual([])
      expect(await page.evaluate(() => localStorage.getItem('fr-notice')), `${tag}: the app keeps the declined choice in localStorage`).toBe('declined')
      await page.reload()
      await bootReady(page)
      await expect(page.getByTestId('screen-start')).toBeVisible()
      await expect(page.getByTestId('notice')).toHaveCount(0)
      expect(counted.length, `${tag}: after declining a reload sends no further count`).toBe(1)
      // a device that had declined earlier opens Privacy settings with the switch off
      await page.getByTestId('btn-privacy-settings').tap()
      await expect(page.getByTestId('notice')).toBeVisible()
      await expectNoticeSwitch(page, `${tag} declined`, 'analytics', false, false)
      await page.getByTestId('btn-notice-accept').tap()
      await expect(page.getByTestId('notice')).toHaveCount(0)
      expect(cloudflare, `${tag}: no request ever to static.cloudflareinsights.com`).toEqual([])
      expect(await context.cookies(), `${tag}: still no cookie after a reload`).toEqual([])
    } finally {
      await context.close()
    }
  })
}

const SITE_COOKIE = { name: 'fr-consent', domain: `.${COOKIE_DOMAIN}`, path: '/' }
const siteChoice = async (context: BrowserContext, value: 'all' | 'technical'): Promise<void> => {
  await context.addCookies([{ ...SITE_COOKIE, value, secure: true, sameSite: 'Lax', expires: Math.floor(Date.now() / 1000) + 31_536_000 }])
}
const siteConsent = async (context: BrowserContext) => (await context.cookies(PLAY_ORIGIN)).find((c) => c.name === 'fr-consent')
const expectSiteConsent = async (context: BrowserContext, value: 'all' | 'technical', tag: string): Promise<void> => {
  const cookie = await siteConsent(context)
  expect(cookie, `${tag}: fr-consent cookie`).toBeTruthy()
  expect(cookie!.value, `${tag}: fr-consent value`).toBe(value)
  expect(cookie!.domain, `${tag}: shared on ${COOKIE_DOMAIN}`).toBe(`.${COOKIE_DOMAIN}`)
  expect(cookie!.path, `${tag}: path`).toBe('/')
  expect(cookie!.secure, `${tag}: secure`).toBe(true)
  expect(cookie!.sameSite, `${tag}: SameSite`).toBe('Lax')
  expect(cookie!.expires, `${tag}: a year`).toBeGreaterThan(Date.now() / 1000 + 364 * 86_400)
}
const visible = async (page: Page): Promise<void> => { await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')) }) }

test('UI-3416: the online build shares one choice in fr-consent across the shared domain, sends no count or Cloudflare request before it, and accepts a choice made outside', async ({ browser }) => {
  test.setTimeout(300_000)
  const dir = onlineBuild()
  const origin = PLAY_ORIGIN
  // first new device: Accept with the switch on, written as the website's shared cookie, with no fr-notice in localStorage
  const first = await browser.newContext({ ...PHONE, baseURL: origin, serviceWorkers: 'block', storageState: EMPTY })
  try {
    const counted: string[] = []
    const cloudflare: string[] = []
    await serveBuild(first, dir, origin, {
      count: (req) => counted.push(req.postData() ?? ''),
      cloudflare: (req) => cloudflare.push(req.url()),
    })
    const page = await first.newPage()
    await freshStart(page)
    await expectNoticeOnStart(page, 'online')
    expect(counted, 'no count before the choice').toEqual([])
    expect(cloudflare, 'no request to static.cloudflareinsights.com before the choice').toEqual([])
    expect(await siteConsent(first), 'no fr-consent cookie before the choice').toBeUndefined()
    await page.getByTestId('btn-notice-accept').tap()
    await expect(page.getByTestId('notice')).toHaveCount(0)
    await expect.poll(() => counted.length, { timeout: 10_000 }).toBe(1)
    // the answer has been read: a page left before it sends the same day again
    await expect.poll(() => page.evaluate(() => (JSON.parse(localStorage.getItem('fr-count') ?? '{}') as { days?: unknown[] }).days?.length), { timeout: 10_000 }).toBe(0)
    expect(JSON.parse(counted[0]!).app, 'the web build sends app web').toBe('web')
    expect(cloudflare, 'no request ever to static.cloudflareinsights.com').toEqual([])
    await expectSiteConsent(first, 'all', 'accepted')
    expect(await page.evaluate(() => localStorage.getItem('fr-notice')), 'fr-notice is not written on the website domain').toBeNull()
    await page.reload()
    await bootReady(page)
    await expect(page.getByTestId('screen-start')).toBeVisible()
    await expect(page.getByTestId('notice'), 'a reload keeps the notice closed').toHaveCount(0)
    expect(counted.length, 'a reload sends no further count').toBe(1)
    await expectSiteConsent(first, 'all', 'accepted after reload')
  } finally {
    await first.close()
  }
  // a second new device: switch off then Accept, no count and no Cloudflare request, also after a reload
  const second = await browser.newContext({ ...PHONE, baseURL: origin, serviceWorkers: 'block', storageState: EMPTY })
  try {
    const counted: string[] = []
    const cloudflare: string[] = []
    await serveBuild(second, dir, origin, {
      count: (req) => counted.push(req.postData() ?? ''),
      cloudflare: (req) => cloudflare.push(req.url()),
    })
    const page = await second.newPage()
    await freshStart(page)
    await expect(page.getByTestId('notice')).toBeVisible()
    await expectNoticeSwitch(page, 'online declined', 'analytics', true, false)
    expect(counted, 'a new device sends no count before the choice').toEqual([])
    expect(cloudflare, 'a new device sends no Cloudflare request before the choice').toEqual([])
    await page.getByTestId('switch-notice-analytics').tap()
    await expect(page.getByTestId('switch-notice-analytics')).toHaveAttribute('aria-checked', 'false')
    await page.getByTestId('btn-notice-accept').tap()
    await expect(page.getByTestId('notice')).toHaveCount(0)
    await expectSiteConsent(second, 'technical', 'switch off then Accept')
    expect(await page.evaluate(() => localStorage.getItem('fr-notice')), 'fr-notice is not written on the website domain').toBeNull()
    await page.reload()
    await bootReady(page)
    await expect(page.getByTestId('screen-start')).toBeVisible()
    await expect(page.getByTestId('notice')).toHaveCount(0)
    expect(counted, 'a declined device sends no count, also after a reload').toEqual([])
    expect(cloudflare, 'a declined device sends no Cloudflare request, also after a reload').toEqual([])
    await expectSiteConsent(second, 'technical', 'declined after reload')
    // a device that had declined earlier opens Privacy settings with the switch off
    await page.getByTestId('btn-privacy-settings').tap()
    await expect(page.getByTestId('notice')).toBeVisible()
    await expectNoticeSwitch(page, 'online declined reopened', 'analytics', false, false)
    await page.getByTestId('btn-notice-accept').tap()
    await expect(page.getByTestId('notice')).toHaveCount(0)
    expect(counted, 'accepting with the switch off sends no count').toEqual([])
    expect(cloudflare, 'no request ever to static.cloudflareinsights.com').toEqual([])
  } finally {
    await second.close()
  }
  // a new context that already holds accepted on the shared domain, as if chosen on the website: no window, counted as new
  const all = await browser.newContext({ ...PHONE, baseURL: origin, serviceWorkers: 'block', storageState: EMPTY })
  try {
    const counted: string[] = []
    const cloudflare: string[] = []
    await siteChoice(all, 'all')
    await serveBuild(all, dir, origin, {
      count: (req) => counted.push(req.postData() ?? ''),
      cloudflare: (req) => cloudflare.push(req.url()),
    })
    const page = await all.newPage()
    await freshStart(page)
    await expect(page.getByTestId('notice'), 'accepted chosen on www shows no window').toHaveCount(0)
    await expect.poll(() => counted.length, { timeout: 10_000 }).toBe(1)
    expect(JSON.parse(counted[0]!).days[0].new, 'a new device that accepted on www is counted as new').toBe(true)
    expect(cloudflare, 'no request ever to static.cloudflareinsights.com').toEqual([])
    expect(await page.evaluate(() => localStorage.getItem('fr-notice')), 'fr-notice is not written on the website domain').toBeNull()
    await expectSiteConsent(all, 'all', 'accepted chosen on www')
  } finally {
    await all.close()
  }
  // a new context that already holds declined on the shared domain: no window and no request
  const technical = await browser.newContext({ ...PHONE, baseURL: origin, serviceWorkers: 'block', storageState: EMPTY })
  try {
    const counted: string[] = []
    const cloudflare: string[] = []
    await siteChoice(technical, 'technical')
    await serveBuild(technical, dir, origin, {
      count: (req) => counted.push(req.postData() ?? ''),
      cloudflare: (req) => cloudflare.push(req.url()),
    })
    const page = await technical.newPage()
    await freshStart(page)
    await expect(page.getByTestId('notice'), 'declined chosen on www shows no window').toHaveCount(0)
    expect(counted, 'declined sends no count').toEqual([])
    expect(cloudflare, 'declined sends no Cloudflare request').toEqual([])
    expect(await page.evaluate(() => localStorage.getItem('fr-notice')), 'fr-notice is not written on the website domain').toBeNull()
  } finally {
    await technical.close()
  }
  // a choice made outside closes an open window and is applied on visibilitychange; a later accept counts and sends nothing to Cloudflare
  const outside = await browser.newContext({ ...PHONE, baseURL: origin, serviceWorkers: 'block', storageState: EMPTY })
  try {
    const counted: string[] = []
    const cloudflare: string[] = []
    await serveBuild(outside, dir, origin, {
      count: (req) => counted.push(req.postData() ?? ''),
      cloudflare: (req) => cloudflare.push(req.url()),
    })
    const page = await outside.newPage()
    await freshStart(page)
    await expect(page.getByTestId('notice')).toBeVisible()
    await siteChoice(outside, 'technical')
    await visible(page)
    await expect(page.getByTestId('notice'), 'a choice made outside closes the open window').toHaveCount(0)
    expect(counted, 'declined sends no count').toEqual([])
    expect(cloudflare, 'declined sends no Cloudflare request').toEqual([])
    await siteChoice(outside, 'all')
    await visible(page)
    await expect.poll(() => counted.length, { timeout: 10_000 }).toBe(1)
    expect(JSON.parse(counted[0]!).days[0].new, 'a device whose window was open without a choice is counted as new on accept').toBe(true)
    expect(cloudflare, 'no request ever to static.cloudflareinsights.com').toEqual([])
  } finally {
    await outside.close()
  }
})

test('UI-3428: the online build shares the language with the website through the cookie fr-lang', async ({ browser }) => {
  test.setTimeout(180_000)
  const dir = onlineBuild()
  const origin = PLAY_ORIGIN
  const langCookie = async (context: BrowserContext) => (await context.cookies(origin)).find((c) => c.name === 'fr-lang')
  // Italian chosen on the website, on an English phone: the game opens in Italian, its intro's page included
  const context = await browser.newContext({ ...PHONE, locale: 'en-US', baseURL: origin, serviceWorkers: 'block', storageState: EMPTY })
  try {
    await siteChoice(context, 'technical')
    await serveBuild(context, dir, origin)
    const page = await context.newPage()
    await freshStart(page)
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    expect(await langCookie(context), 'no fr-lang cookie before a choice').toBeUndefined()
    await context.addCookies([{ ...SITE_COOKIE, name: 'fr-lang', value: 'it', secure: true, sameSite: 'Lax', expires: Math.floor(Date.now() / 1000) + 86_400 }])
    await page.reload()
    await bootReady(page)
    await expect(page.locator('html')).toHaveAttribute('lang', 'it')
    expect(await page.evaluate(() => localStorage.getItem('fr-lang')), 'the framed pages read the same language').toBe('it')
    expect((await langCookie(context))!.expires, 'the year starts again').toBeGreaterThan(Date.now() / 1000 + 364 * 86_400)
    // English chosen in the game goes into the shared cookie
    await page.getByTestId('btn-language').tap()
    await page.getByTestId('btn-lang-en').tap()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    const cookie = (await langCookie(context))!
    expect(cookie).toMatchObject({ value: 'en', domain: `.${COOKIE_DOMAIN}`, path: '/', secure: true, sameSite: 'Lax' })
    expect(cookie.expires, 'a year').toBeGreaterThan(Date.now() / 1000 + 364 * 86_400)
  } finally {
    await context.close()
  }
})

for (const [tag, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE], ['matepad-portrait', MATEPAD_PORTRAIT]] as const) {
  test.describe(tag, () => {
    test.use(device)
    test(`UI-3417: the consent dialog is centred, blocks the screen, stays inside its focus, Tab reaches the statistics switch and Space toggles it, and is gone from every screen after Accept (${tag})`, async ({ page }, info) => {
      test.setTimeout(240_000)
      const saved = await savedCareer()
      await freshStart(page)
      const notice = page.getByTestId('notice')
      await expectNoticeOnStart(page, tag)
      await expect(notice).toBeFocused()
      // the focus stays inside the plate, cycling through its links, switch and key
      await page.keyboard.press('Shift+Tab')
      await expect(page.getByTestId('btn-notice-accept')).toBeFocused()
      // Tab reaches the statistics switch, it shows a focus mark, and Space toggles it
      await page.keyboard.press('Tab')
      const sw = page.getByTestId('switch-notice-analytics')
      await expect(sw).toBeFocused()
      const focusMark = await sw.evaluate((el) => {
        const s = getComputedStyle(el)
        return { visible: el.matches(':focus-visible'), style: s.outlineStyle, width: parseFloat(s.outlineWidth) }
      })
      expect(focusMark.visible, `${tag}: the switch shows its focus`).toBe(true)
      expect(focusMark.style, `${tag}: the switch focus mark is drawn`).not.toBe('none')
      expect(focusMark.width, `${tag}: the switch focus mark is at least 2 px`).toBeGreaterThanOrEqual(2)
      await page.keyboard.press('Space')
      await expect(sw).toHaveAttribute('aria-checked', 'false')
      await page.keyboard.press('Space')
      await expect(sw).toHaveAttribute('aria-checked', 'true')
      await page.keyboard.press('Tab')
      await expect(page.getByTestId('notice-privacy')).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(page.getByTestId('notice-cookies')).toBeFocused()
      // a click at New career's centre does not leave Start
      const newBox = (await page.getByTestId('btn-new-career').boundingBox())!
      await page.mouse.click(newBox.x + newBox.width / 2, newBox.y + newBox.height / 2)
      await expect(page.getByTestId('screen-start')).toBeVisible()
      await expect(notice).toBeVisible()
      // Escape does not close it
      await page.keyboard.press('Escape')
      await expect(notice).toBeVisible()
      await expect(page.getByTestId('screen-start')).toBeVisible()
      await shot(page, info, `notice-start-${tag}`)
      // a reload shows it again
      await page.reload()
      await bootReady(page)
      await expect(page.getByTestId('screen-start')).toBeVisible()
      await expectNoticeOnStart(page, `${tag} reload`)
      // a saved career whose device has no choice: after a reload, resuming shows the dialog over Home
      await place(page, saved)
      await page.reload()
      await bootReady(page)
      await expect(page.getByTestId('screen-start')).toBeVisible()
      await expect(notice).toBeVisible()
      await pressUnderNotice(page, `btn-resume-${saved.careerId}`)
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
      await expectNoticeOnStart(page, `${tag} Home`)
      await shot(page, info, `notice-home-${tag}`)
      // after Accept it is on none of Home, Squad, Market and Tables, nor after a reload
      await page.getByTestId('btn-notice-accept').tap()
      await expect(notice).toHaveCount(0)
      await expect(page.getByTestId('screen-home')).toBeVisible()
      for (const [label, tab, screen] of [['Home', 'tab-home', 'screen-home'], ['Squad', 'tab-squad', 'screen-squad'], ['Market', 'tab-market', 'screen-market'], ['Tables', 'tab-league', 'screen-league']] as const) {
        if (label !== 'Home') await page.getByTestId(tab).tap()
        await expect(page.getByTestId(screen)).toBeVisible({ timeout: 60_000 })
        await expect(notice, `${tag}: no notice on ${label} after the choice`).toHaveCount(0)
      }
      page.on('dialog', (d) => { void d.accept() })
      await page.reload()
      await bootReady(page)
      await expect(page.getByTestId('screen-start')).toBeVisible()
      await expect(notice, `${tag}: no notice after a reload`).toHaveCount(0)
    })
  })
}

test('UI-643: /licences lists the bundled fonts and packages with their licences, and loads nothing from another origin', async ({ page, baseURL }) => {
  const outside: string[] = []
  page.on('request', (r) => { if (new URL(r.url()).origin !== new URL(baseURL!).origin && !r.url().startsWith('data:')) outside.push(r.url()) })
  await page.goto('/licences')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Licences')
  const fonts = page.getByTestId('licence-font')
  await expect(fonts.locator('h3')).toHaveText(['Black Ops One', 'IBM Plex Mono', 'Noto Sans Symbols2', 'Oxanium', 'Saira'])   // the half star's font
  for (const f of await fonts.all()) {
    await expect(f.locator('p').first()).not.toBeEmpty()
    await expect(f.locator('pre')).toContainText('SIL OPEN FONT LICENSE Version 1.1')
    await expect(f).toContainText('SIL Open Font License, Version 1.1')
  }
  const version = (name: string) => (JSON.parse(fs.readFileSync(path.join(GAME, '..', 'node_modules', name, 'package.json'), 'utf8')) as { version: string }).version
  for (const name of ['react', 'react-dom', 'scheduler', 'zustand']) {
    const item = page.getByTestId('licence-package').filter({ has: page.locator('h3', { hasText: new RegExp(`^${name} `) }) })
    await expect(item).toHaveCount(1)
    await expect(item.locator('h3')).toHaveText(`${name} ${version(name)}`)
    await expect(item.locator('p.muted')).toHaveText('MIT')
    await expect(item.locator('pre')).toContainText('Permission is hereby granted, free of charge')
  }
  await page.waitForLoadState('networkidle')
  expect(outside).toEqual([])
})

test('UI-644: no build carries a Cloudflare Web Analytics address or tag or loads from another origin', async () => {
  test.setTimeout(300_000)
  const env = buildEnv()
  const tmp = scratchDir()
  // the build deploy.yml makes: no page and no file carries an analytics address or tag
  const online = onlineBuild()
  const pages = fs.readdirSync(online).filter((f) => f.endsWith('.html')).sort()
  expect(pages).toEqual(['bench.html', 'index.html', 'intro-page.html', 'licences.html', 'match-page.html'])
  for (const p of pages) {
    const html = fs.readFileSync(path.join(online, p), 'utf8')
    expect(html, p).not.toContain('cloudflareinsights')
    expect(html, p).not.toContain('data-cf-beacon')
  }
  expect(holding(online, ['cloudflareinsights', 'data-cf-beacon']), 'the online build holds no analytics address').toEqual([])
  expect(foreignLoadsIn(online)).toEqual([])
  // the app build has no bench page and no service worker; its bundle holds no beacon address
  const app = appBuild()
  const appPages = fs.readdirSync(app).filter((f) => f.endsWith('.html')).sort()
  expect(appPages).toEqual(['index.html', 'intro-page.html', 'licences.html', 'match-page.html'])
  for (const p of appPages) expect(fs.readFileSync(path.join(app, p), 'utf8'), p).not.toContain('cloudflareinsights')
  expect(holding(app, ['cloudflareinsights', 'data-cf-beacon']), 'the app build holds no analytics address').toEqual([])
  expect(fs.existsSync(path.join(app, 'sw.js'))).toBe(false)
  expect(foreignLoadsIn(app)).toEqual([])
  // the e2e suite's build, as served
  const served = path.join(GAME, 'dist')
  for (const p of fs.readdirSync(served).filter((f) => f.endsWith('.html'))) expect(fs.readFileSync(path.join(served, p), 'utf8'), p).not.toContain('cloudflareinsights')
  expect(holding(served, ['cloudflareinsights', 'data-cf-beacon']), 'the served build holds no analytics address').toEqual([])
  expect(foreignLoadsIn(served)).toEqual([])
  // a page that loads Google Fonts' stylesheet fails the build
  const run = spawnSync(VITE, ['build', '--config', 'e2e/foreign-font.vite.config.ts', '--logLevel', 'error', '--outDir', path.join(tmp, 'foreign'), '--emptyOutDir'],
    { cwd: GAME, env, encoding: 'utf8' })
  expect(run.status).not.toBe(0)
  expect(`${run.stdout}${run.stderr}`).toContain('index.html: https://fonts.googleapis.com/css2?family=Saira')
})

test('UI-651: the build that goes online holds none of the local almanac\'s copy, which the e2e suite\'s build holds', async () => {
  test.setTimeout(300_000)
  // the build deploy.yml makes: none of the copy's keys and texts of two or more words (its label, Local, is a word any build
  // holds), and check-public-build, where the repository has it, passes on it
  const dir = onlineBuild()
  const texts = Object.values(LOCAL_EN).filter((text) => text.includes(' '))
  expect(texts.length).toBe(3)
  expect(holding(dir, [...Object.keys(LOCAL_EN), ...texts])).toEqual([])
  // the check belongs to the repository that publishes the game; a copy of the code without it has nothing to publish
  const publicBuild = path.join(GAME, '..', 'scripts/check-public-build.sh')
  if (fs.existsSync(publicBuild)) {
    const check = spawnSync('bash', [publicBuild, dir], { encoding: 'utf8' })
    expect(check.status, `${check.stdout}${check.stderr}`).toBe(0)
  }
  // the e2e suite's build, as served, which does not go online
  const served = path.join(GAME, 'dist')
  for (const text of Object.values(LOCAL_EN)) expect(holding(served, [text]).length, text).toBeGreaterThan(0)
})

test('UI-3434: a build with no settings links only Licences and sends nothing off its own origin', async ({ browser }) => {
  test.setTimeout(300_000)
  const dir = bareBuild()
  expect(holding(dir, ['example.org']), 'no file of the build holds a setting').toEqual([])
  const origin = 'https://localhost'
  const context = await browser.newContext({ ...PHONE, baseURL: origin, serviceWorkers: 'block', storageState: EMPTY })
  try {
    const outside: string[] = []
    await serveBuild(context, dir, origin)
    const page = await context.newPage()
    page.on('request', (r) => {
      const url = new URL(r.url())
      if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== origin) outside.push(r.url())
    })
    await freshStart(page)
    await expect(page.getByTestId('notice')).toHaveCount(0)
    await expect(page.getByTestId('link-privacy')).toHaveCount(0)
    await expect(page.getByTestId('link-cookies')).toHaveCount(0)
    await expect(page.getByTestId('btn-privacy-settings')).toHaveCount(0)
    await expect(page.getByTestId('link-licences')).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(outside, 'no request to another origin').toEqual([])
  } finally {
    await context.close()
  }
})

test('UI-3410: a new device shows the notice with the switch on, switching it off and Accept declines, a reload keeps it closed, Privacy settings shows the saved state and can change it, the footer does not move, nothing overflows and a local build sends nothing', async ({ browser, baseURL }) => {
  for (const [tag, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE], ['matepad-portrait', MATEPAD_PORTRAIT]] as const) {
    const context = await browser.newContext({ ...device, baseURL, storageState: EMPTY })
    const page = await context.newPage()
    const counted: string[] = []
    const cloudflare: string[] = []
    await context.route(`${SITE_ORIGIN}/**`, async (route) => {
      const url = new URL(route.request().url())
      if (url.pathname === COUNT.pathname) counted.push(route.request().url())
      await route.fulfill({ status: url.pathname === COUNT.pathname ? 204 : 404, body: '' })
    })
    await context.route('https://static.cloudflareinsights.com/**', async (route) => {
      cloudflare.push(route.request().url())
      await route.abort()
    })
    try {
      await freshStart(page)
      await expectNoticeOnStart(page, tag)
      const notice = page.getByTestId('notice')
      const sw = page.getByTestId('switch-notice-analytics')
      expect(await page.evaluate(() => localStorage.getItem('fr-count')), `${tag}: a local build stores no day`).toBeNull()
      const footer = await footerBox(page)
      // the switch starts on; switching it off then Accept declines
      await expectNoticeSwitch(page, tag, 'analytics', true, false)
      await sw.tap()
      await expect(sw, `${tag}: the switch is off`).toHaveAttribute('aria-checked', 'false')
      await expectNoticeSwitch(page, tag, 'analytics', false, false)
      await page.getByTestId('btn-notice-accept').tap()
      await expect(notice, `${tag}: Accept closes the notice`).toHaveCount(0)
      expect(await page.evaluate(() => localStorage.getItem('fr-notice')), `${tag}: Accept with the switch off stores declined`).toBe('declined')
      expect(JSON.parse((await page.evaluate(() => localStorage.getItem('fr-count')))!), `${tag}: declining empties the count`).toEqual({ off: true, days: [] })
      expect(await footerBox(page), `${tag}: Accept does not move the footer`).toEqual(footer)
      await page.reload()
      await bootReady(page)
      await expect(page.getByTestId('screen-start')).toBeVisible()
      await expect(page.getByTestId('notice'), `${tag}: a reload shows no notice`).toHaveCount(0)
      // Privacy settings opens the notice again: the declined device shows the switch off
      await page.getByTestId('btn-privacy-settings').tap()
      await expect(notice, `${tag}: Privacy settings opens the notice`).toBeVisible()
      await expectNoticeSwitch(page, `${tag} reopened`, 'analytics', false, false)
      expect(await footerBox(page), `${tag}: reopening does not move the footer`).toEqual(footer)
      await expectNoticeKeys(page, `${tag} reopened`)
      // the switch can be turned on again, and Accept accepts
      await sw.tap()
      await expect(sw, `${tag}: the switch is on`).toHaveAttribute('aria-checked', 'true')
      await page.getByTestId('btn-notice-accept').tap()
      await expect(notice, `${tag}: Accept closes the notice`).toHaveCount(0)
      await expect(page.getByTestId('btn-privacy-settings'), `${tag}: Accept gives the focus back to Privacy settings`).toBeFocused()
      expect(await page.evaluate(() => localStorage.getItem('fr-notice')), `${tag}: Accept stores accepted`).toBe('accepted')
      expect(await footerBox(page), `${tag}: Accept does not move the footer`).toEqual(footer)
      await page.getByTestId('btn-privacy-settings').tap()
      await expect(notice, `${tag}: Privacy settings opens the notice again`).toBeVisible()
      await expectNoticeSwitch(page, `${tag} accepted`, 'analytics', true, false)
      expect(await footerBox(page), `${tag}: reopening again does not move the footer`).toEqual(footer)
      // a local build sends nothing and stores no day
      expect(counted, `${tag}: opening the game, choosing and reloading send no count`).toEqual([])
      expect(cloudflare, `${tag}: no request ever to static.cloudflareinsights.com`).toEqual([])
      expect(JSON.parse((await page.evaluate(() => localStorage.getItem('fr-count')))!), `${tag}: a local build still stores no day`).toEqual({ days: [] })
    } finally {
      await context.close()
    }
  }
})

test('UI-645: Start\'s footer ends with the version and the build\'s commit and date', async ({ page }) => {
  // the commit built is the checkout's HEAD; in CI the build names it by GITHUB_SHA, the same commit (game/test/build-info.test.ts)
  const git = (...args: string[]) => execFileSync('git', args, { cwd: GAME, encoding: 'utf8' }).trim()
  const commit = git('rev-parse', 'HEAD')
  const version = (JSON.parse(fs.readFileSync(path.join(GAME, 'package.json'), 'utf8')) as { version: string }).version
  expect(version).toBe('0.8.23')
  await freshStart(page)
  await expect(page.getByTestId('start-version')).toHaveText(`Version ${version} · Build ${commit.slice(0, 7)}, ${git('show', '-s', '--format=%cs', commit)}`)
})

test('UI-3425: on the phone Start\'s four footer links stand on one row in English and in Italian, 44 px high, no sideways scroll', async ({ browser }) => {
  const sizes = [{ tag: '360×780', use: PHONE }, { tag: '390×844', use: { ...PHONE, viewport: { width: 390, height: 844 } } }] as const
  const cases = [
    { locale: 'en-US', labels: ['Privacy', 'Cookies', 'Licences', 'Privacy settings'] },
    { locale: 'it-IT', labels: ['Privacy', 'Cookie', 'Licenze', 'Impostazioni privacy'] },
  ] as const
  for (const size of sizes) {
    for (const c of cases) {
      const context = await newChosenContext(browser, { ...size.use, locale: c.locale, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
      try {
        const page = await context.newPage()
        await page.goto('/')
        await bootReady(page)
        await expect(page.getByTestId('screen-start')).toBeVisible()
        const ids = ['link-privacy', 'link-cookies', 'link-licences', 'btn-privacy-settings']
        const boxes: { x: number; y: number; width: number; height: number }[] = []
        for (let i = 0; i < ids.length; i++) {
          const link = page.getByTestId(ids[i]!)
          await expect(link, `${size.tag} ${c.locale}: ${ids[i]} label`).toHaveText(c.labels[i]!)
          const b = (await link.boundingBox())!
          boxes.push(b)
          expect(b.height, `${size.tag} ${c.locale}: ${ids[i]} at least 44 px high`).toBeGreaterThanOrEqual(44)
          expect(await link.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)), `${size.tag} ${c.locale}: ${ids[i]} text at least 12 px`).toBeGreaterThanOrEqual(12)
          const cut = await link.evaluate((el) => {
            const range = document.createRange(); range.selectNodeContents(el)
            const t = range.getBoundingClientRect(), r = el.getBoundingClientRect()
            return { over: el.scrollWidth - el.clientWidth, left: t.left - r.left, right: r.right - t.right }
          })
          expect(cut.over, `${size.tag} ${c.locale}: ${ids[i]} text not cut across`).toBeLessThanOrEqual(1)
          expect(cut.left, `${size.tag} ${c.locale}: ${ids[i]} text inside left`).toBeGreaterThanOrEqual(-0.5)
          expect(cut.right, `${size.tag} ${c.locale}: ${ids[i]} text inside right`).toBeGreaterThanOrEqual(-0.5)
        }
        for (let i = 1; i < boxes.length; i++) {
          expect(Math.abs(boxes[i]!.y - boxes[0]!.y), `${size.tag} ${c.locale}: ${ids[i]} same top`).toBeLessThanOrEqual(1)
          expect(boxes[i]!.x - (boxes[i - 1]!.x + boxes[i - 1]!.width), `${size.tag} ${c.locale}: ${ids[i - 1]} to ${ids[i]} at least 8 px apart`).toBeGreaterThanOrEqual(8 - 0.5)
        }
        // the flag key stands on the links' row, at their right, on the text's edge, with no plate
        const flag = (await page.getByTestId('btn-language').boundingBox())!
        expect(Math.abs(flag.y + flag.height / 2 - boxes[0]!.y - boxes[0]!.height / 2), `${size.tag} ${c.locale}: the flag on the links' row`).toBeLessThanOrEqual(1)
        const image = (await page.getByTestId('btn-language').locator('svg').boundingBox())!
        const text = (await page.getByTestId('start-publisher').boundingBox())!
        expect(flag.x - boxes[3]!.x - boxes[3]!.width, `${size.tag} ${c.locale}: the flag's key clear of the links`).toBeGreaterThanOrEqual(-0.5)
        expect(image.x - boxes[3]!.x - boxes[3]!.width, `${size.tag} ${c.locale}: the flag at the links' right`).toBeGreaterThanOrEqual(8 - 0.5)
        expect(Math.abs(image.x + image.width - text.x - text.width), `${size.tag} ${c.locale}: the flag on the text's right edge`).toBeLessThanOrEqual(1.5)
        expect(await page.getByTestId('btn-language').evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el, '::before').content]), `${size.tag} ${c.locale}: the flag has no plate`).toEqual(['rgba(0, 0, 0, 0)', 'none'])
        const vp = page.viewportSize()!
        const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        expect(sideways, `${size.tag} ${c.locale}: no sideways scroll`).toBeLessThanOrEqual(0)
        for (const [i, b] of boxes.entries()) {
          expect(b.x, `${size.tag} ${c.locale}: ${ids[i]} left on screen`).toBeGreaterThanOrEqual(0)
          expect(b.x + b.width, `${size.tag} ${c.locale}: ${ids[i]} right on screen`).toBeLessThanOrEqual(vp.width + 0.5)
        }
      } finally {
        await context.close()
      }
    }
  }
})
