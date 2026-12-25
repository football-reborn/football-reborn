// A career resumes on its own DNA bank (specs/game-ui-careers.tsv UI-510…UI-514). A community bank downloaded at New Career is kept
// on the device, so its career, the page reloaded, names the bank and its version on Start and resumes on it with no new download.
// A career on the official bank resumes on it after a community bank was chosen for another career. On a device without the bank,
// resume asks whether to download it, shows the download and opens the career; a download that cannot be done (no network, the
// repository gone, a build that no longer matches) says why in one sentence, and the career stays on Start, where Delete removes
// it. GitHub never answers (./github.ts): the community bank pitchside-archive/amateur-league-almanac is the official build renamed
// Amateur League Legends with an invented fingerprint, written for the run; its release is "Amateur League 2.1", v2.1.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test, type Browser, type BrowserContext, type Page, type Route, type TestInfo } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { bootReady, drawAll, nextWindowDay, pastSize } from './flow.ts'
import { COMMIT, github } from './github.ts'
import { newChosenContext } from './context.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const OFFICIAL_BUILD = path.join(ROOT, 'build/official-almanac.json')
const PIN = JSON.parse(fs.readFileSync(path.join(ROOT, 'game/official-almanac.json'), 'utf8')) as { name: string; fingerprint: string; version: string }
const SEED = 'g109-bank'
const AMATEUR = 'pitchside-archive/amateur-league-almanac'
const BANK_NAME = 'Amateur League Legends'
/** The bank's name with its version as Start writes it: the release "Amateur League 2.1" gives the words it does not repeat. */
const BANK_LABEL = `${BANK_NAME} v2.1`
const BANK_FINGERPRINT = `sha256:${'5'.repeat(64)}`
const BUILD_URL = `https://raw.githubusercontent.com/${AMATEUR}/${COMMIT}/build/almanac.json`
const say = (key: keyof typeof en, bank = BANK_LABEL) => en[key].replace('{bank}', bank)
const DOWNLOADING = new RegExp(`^${say('start.bank-downloading').replace('{mb}', '\\d+').replace(/[.]/g, '\\.')}$`)

/** The official build as the community bank's: its fingerprint the invented one, its manifest's name BANK_NAME. */
function writeBank(file: string): void {
  const text = fs.readFileSync(OFFICIAL_BUILD, 'utf8')
  const named = `"name": ${JSON.stringify(PIN.name)}`
  expect(text.indexOf(named)).toBeLessThan(text.indexOf('"people"'))
  fs.writeFileSync(file, text.replace(PIN.fingerprint, BANK_FINGERPRINT).replace(named, `"name": ${JSON.stringify(BANK_NAME)}`))
}

interface Pointer { id: string; fingerprint: string; almanac?: { name: string; repo: string | null; fingerprint: string } | null; meta: { phase: string; day: number | null } }
/** The careers' pointers in the device's store, read from the page. */
async function pointers(page: Page): Promise<Pointer[]> {
  return page.evaluate(() => new Promise<Pointer[]>((resolve, reject) => {
    const req = indexedDB.open('football-reborn', 1)
    req.onupgradeneeded = () => { for (const s of ['snapshots', 'careers', 'counters']) req.result.createObjectStore(s) }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction('careers'), store = tx.objectStore('careers')
      const keys = store.getAllKeys(), values = store.getAll()
      tx.oncomplete = () => { db.close(); resolve(keys.result.map((k, i) => ({ id: String(k), ...(values.result[i] as Omit<Pointer, 'id'>) }))) }
      tx.onerror = () => reject(tx.error)
    }
  }))
}

/** The device's whole store as JSON, a snapshot's bytes in base64, so another device's context can hold the same careers. */
async function dumpStore(page: Page): Promise<string> {
  return page.evaluate(() => new Promise<string>((resolve, reject) => {
    const req = indexedDB.open('football-reborn', 1)
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result, names = ['snapshots', 'careers', 'counters'], tx = db.transaction(names)
      const reads = names.map((n) => ({ n, keys: tx.objectStore(n).getAllKeys(), values: tx.objectStore(n).getAll() }))
      const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s) }
      tx.oncomplete = () => {
        db.close()
        const out = Object.fromEntries(reads.map(({ n, keys, values }) => [n, keys.result.map((k, i) => [k, values.result[i]])]))
        resolve(JSON.stringify(out, (_k, v) => (v instanceof Uint8Array ? { u8: b64(v) } : v)))
      }
      tx.onerror = () => reject(tx.error)
    }
  }))
}
async function loadStore(page: Page, dump: string): Promise<void> {
  await page.evaluate((text) => new Promise<void>((resolve, reject) => {
    const data = JSON.parse(text, (_k, v) => (v && typeof v === 'object' && typeof v.u8 === 'string' ? Uint8Array.from(atob(v.u8), (c) => c.charCodeAt(0)) : v)) as Record<string, [IDBValidKey, unknown][]>
    const req = indexedDB.open('football-reborn', 1)
    req.onupgradeneeded = () => { for (const s of ['snapshots', 'careers', 'counters']) req.result.createObjectStore(s) }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction(Object.keys(data), 'readwrite')
      for (const [n, rows] of Object.entries(data)) for (const [k, v] of rows) tx.objectStore(n).put(v, k)
      tx.oncomplete = () => { db.close(); resolve() }
      tx.onerror = () => reject(tx.error)
    }
  }), dump)
}

/** The page reloaded with the leave dialog accepted, on Start once the careers are listed. */
async function reloadToStart(page: Page): Promise<void> {
  const accept = (d: { accept(): Promise<void> }) => { void d.accept() }
  page.on('dialog', accept)
  await page.reload()
  page.off('dialog', accept)
  await bootReady(page)
  await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 30_000 })
}

/** From page 140 with `row` tapped and Continue, past page 145 on the suggested size, through page 150 and the draw, to the career's Home after Auto-complete. */
async function startCareer(page: Page, row: string): Promise<void> {
  await page.getByTestId('btn-new-career').click()
  await page.getByTestId(row).click()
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
}
async function toStart(page: Page): Promise<void> {
  await page.getByTestId('btn-to-start').click()
  await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 60_000 })
}

/** A screenshot of the viewport, kept with the test's output and copied to FR_SHOTS when it is set. */
async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  const file = info.outputPath(`${name}.png`)
  await page.screenshot({ path: file })
  const dir = process.env.FR_SHOTS
  if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}.png`)) }
}

test.describe('careers on their own DNA bank', () => {
  let context: BrowserContext
  let page: Page
  let seen: Awaited<ReturnType<typeof github>>
  /** The community bank's build, the community career's id, and the device's careers with it saved, its bank left out. */
  let bankFile = ''
  let bankCareer = ''
  let store = ''

  test.beforeAll(async ({ browser }: { browser: Browser }, info) => {
    test.setTimeout(600_000)
    bankFile = info.outputPath('amateur-league-legends.json')
    writeBank(bankFile)
    context = await newChosenContext(browser, { ...PHONE, baseURL: test.info().project.use.baseURL })
    seen = await github(context, 'recorded', { [AMATEUR]: { body: { path: bankFile } } })
    page = await context.newPage()
    await page.goto(`/?seed=${SEED}`)
    await bootReady(page)
    await startCareer(page, `row-almanac-github-${AMATEUR}`)
    let saved: Pointer | undefined
    await expect.poll(async () => { saved = (await pointers(page)).find((p) => p.fingerprint === BANK_FINGERPRINT); return saved?.meta.phase ?? '' }, { timeout: 60_000 }).toBe('summer-window')
    bankCareer = saved!.id
    await toStart(page)
    store = await dumpStore(page)
  })
  test.afterAll(async () => { await context?.close() })

  /** A new device at `device` holding the community career and not its bank, GitHub answering as `target`, on Start. */
  async function deviceWithout(browser: Browser, device: typeof PHONE, target: 'recorded' | 'offline') {
    const ctx = await newChosenContext(browser, { ...device, baseURL: test.info().project.use.baseURL })
    const routed = await github(ctx, target, target === 'recorded' ? { [AMATEUR]: { body: { path: bankFile } } } : {})
    const p = await ctx.newPage()
    await p.goto(`/?seed=${SEED}`)
    await bootReady(p)
    await loadStore(p, store)
    await reloadToStart(p)
    return { ctx, p, routed }
  }

  test('UI-510: a career on a community bank, the page reloaded, names its bank and version on Start and resumes on it with no new download', async () => {
    test.setTimeout(600_000)
    await reloadToStart(page)
    const row = page.getByTestId(`career-row-${bankCareer}`)
    await expect(page.getByTestId(`career-bank-${bankCareer}`)).toHaveText(say('start.career-bank'))
    expect(await row.innerText()).not.toMatch(/almanac/i)
    const before = seen.builds.length
    const day = (await pointers(page)).find((p) => p.id === bankCareer)!.meta.day ?? 0
    await page.getByTestId(`btn-resume-${bankCareer}`).click()
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 240_000 })
    expect(seen.builds.slice(before), 'the bank kept on the device at New Career').toEqual([])
    // the next day saved on the career's bank
    await nextWindowDay(page)
    await expect.poll(async () => {
      const p = (await pointers(page)).find((x) => x.id === bankCareer)
      return [p?.fingerprint, p?.almanac?.fingerprint, (p?.meta.day ?? 0) > day]
    }, { timeout: 60_000 }).toEqual([BANK_FINGERPRINT, BANK_FINGERPRINT, true])
    await toStart(page)
  })

  test('UI-511: a career on the official bank resumes on it after a community bank was chosen for another career', async () => {
    test.setTimeout(900_000)
    await reloadToStart(page)
    await startCareer(page, 'row-almanac-official')
    await toStart(page)
    const official = (await pointers(page)).find((p) => p.id !== bankCareer)!
    expect(official.fingerprint).toBe(PIN.fingerprint)
    // the community bank chosen at New Career, then Start again
    await page.getByTestId('btn-new-career').click()
    await page.getByTestId(`row-almanac-github-${AMATEUR}`).click()
    await page.getByTestId('btn-almanac-continue').click()
    await expect(page.getByTestId('btn-size-continue')).toBeEnabled({ timeout: 240_000 })   // page 145, then back to Start
    await page.getByTestId('btn-back').click()
    await page.getByTestId('btn-back').click()
    await expect(page.getByTestId('careers-list')).toBeVisible()
    const before = seen.builds.length
    await expect(page.getByTestId(`career-bank-${official.id}`)).toHaveText(say('start.career-bank', `${PIN.name} ${PIN.version}`))
    await page.getByTestId(`btn-resume-${official.id}`).click()
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
    expect(seen.builds.length, 'the official bank is the game\'s own').toBe(before)
    // the official bank is now the one in force: the community bank, preselected as the last choice, is downloaded again
    await toStart(page)
    await page.getByTestId('btn-new-career').click()
    await expect(page.getByTestId(`row-almanac-github-${AMATEUR}`)).toHaveAttribute('aria-pressed', 'true')
    await page.getByTestId('btn-almanac-continue').click()
    await expect(page.getByTestId('almanacs-busy')).toBeVisible()
    await pastSize(page, 'click', 240_000)
    await expect(page.getByTestId('screen-coach')).toBeVisible()
    expect(seen.builds.slice(before)).toEqual([BUILD_URL])
  })

  test('UI-512: on a device without its bank, resume asks to download it, shows the download and opens the career, which then needs no download', async ({ browser }) => {
    test.setTimeout(600_000)
    const { ctx, p, routed } = await deviceWithout(browser, PHONE, 'recorded')
    await expect(p.getByTestId(`career-bank-${bankCareer}`)).toHaveText(say('start.career-bank'))
    await p.getByTestId(`btn-resume-${bankCareer}`).click()
    await expect(p.getByTestId('bank-download-text')).toHaveText(say('start.bank-ask-text'))
    expect(routed.builds, 'asked first: nothing downloaded').toEqual([])
    await p.getByTestId('btn-bank-download-cancel').click()
    await expect(p.getByTestId('dialog-bank-download')).toHaveCount(0)
    await expect(p.getByTestId('screen-start')).toBeVisible()
    // the build's answer held until the row shows the download, then served by GitHub's recorded answer
    let release = () => {}
    const held = new Promise<void>((r) => { release = r })
    await p.route(BUILD_URL, async (route) => { await held; await route.fallback() })
    await p.getByTestId(`btn-resume-${bankCareer}`).click()
    await p.getByTestId('btn-bank-download-confirm').click()
    await expect(p.getByTestId(`career-opening-${bankCareer}`)).toHaveText(DOWNLOADING)
    release()
    await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 240_000 })
    expect(routed.builds, 'downloaded once, at the commit the career recorded').toEqual([BUILD_URL])
    await p.getByTestId('btn-to-start').click()
    await expect(p.getByTestId('careers-list')).toBeVisible({ timeout: 60_000 })
    await reloadToStart(p)
    await p.getByTestId(`btn-resume-${bankCareer}`).click()
    await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 240_000 })
    expect(routed.builds, 'kept on the device once downloaded').toEqual([BUILD_URL])
    await ctx.close()
  })

  test('UI-513: a download of the bank that cannot be done says why in one sentence, the career stays on Start, and Delete removes it', async ({ browser }) => {
    test.setTimeout(600_000)
    const { ctx, p } = await deviceWithout(browser, PHONE, 'recorded')
    const cases: [string, (route: Route) => Promise<void>, string][] = [
      ['no network', (route) => route.abort('internetdisconnected'), say('start.bank-unreachable')],
      ['the repository gone', (route) => route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '404: Not Found' }), say('start.bank-missing')],
      ['a build that no longer matches', (route) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'text/plain', path: OFFICIAL_BUILD }), say('start.bank-changed')],
    ]
    for (const [what, answer, sentence] of cases) {
      await p.route(BUILD_URL, answer)
      await p.getByTestId(`btn-resume-${bankCareer}`).click()
      await p.getByTestId('btn-bank-download-confirm').click()
      await expect(p.getByTestId(`career-error-${bankCareer}`), what).toHaveText(sentence, { timeout: 240_000 })
      await expect(p.getByTestId('screen-start'), what).toBeVisible()
      await expect(p.getByTestId(`career-bank-${bankCareer}`), what).toHaveText(say('start.career-bank'))
      await p.unroute(BUILD_URL, answer)
    }
    await p.getByTestId(`btn-delete-${bankCareer}`).click()
    await p.getByTestId('btn-delete-career-confirm').click()
    await expect(p.getByTestId(`career-row-${bankCareer}`)).toHaveCount(0)
    expect((await pointers(p)).map((x) => x.id)).not.toContain(bankCareer)
    await ctx.close()
  })

  test('UI-514: Start with a career on a community bank, the question to download it, the download and a download that cannot be done, on the phone and the MatePad in both orientations', async ({ browser }, info) => {
    test.setTimeout(300_000)
    for (const [name, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE], ['matepad-portrait', MATEPAD_PORTRAIT]] as const) {
      const { ctx, p } = await deviceWithout(browser, device, 'offline')
      let release = () => {}
      const held = new Promise<void>((r) => { release = r })
      await p.route(BUILD_URL, async (route) => { await held; await route.abort('internetdisconnected') })
      await expect(p.getByTestId(`career-bank-${bankCareer}`)).toHaveText(say('start.career-bank'))
      await shot(p, info, `start-bank-${name}`)
      await p.getByTestId(`btn-resume-${bankCareer}`).click()
      await expect(p.getByTestId('bank-download-text')).toHaveText(say('start.bank-ask-text'))
      await shot(p, info, `start-bank-ask-${name}`)
      await p.getByTestId('btn-bank-download-confirm').click()
      await expect(p.getByTestId(`career-opening-${bankCareer}`)).toHaveText(DOWNLOADING)
      await shot(p, info, `start-bank-download-${name}`)
      release()
      await expect(p.getByTestId(`career-error-${bankCareer}`)).toHaveText(say('start.bank-unreachable'))
      await shot(p, info, `start-bank-failed-${name}`)
      await ctx.close()
    }
  })
})
