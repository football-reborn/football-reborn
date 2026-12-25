// An almanac opened from a file on page 140, and one handed over by the online editor (specs/game-ui-almanac-file.tsv). The file is
// checked as a download is, kept on the device, listed with its name, and selected; a career on it resumes with no network, and on a
// device without it says which file to open. GitHub never answers (./github.ts), and the editor is a page of this file served at the
// editor's address by the test. The small file is the standard's fixture; the careers' one is the official build renamed Attic
// Legends with an invented fingerprint, written for the run.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test, type Browser, type BrowserContext, type Page, type TestInfo } from '@playwright/test'

import { EDITOR_ORIGIN } from '../build-tools/origins.ts'
import { en } from '../src/i18n/en.ts'
import { newChosenContext } from './context.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { bootReady, drawAll, passIntro, pastSize } from './flow.ts'
import { github } from './github.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const PIN = JSON.parse(fs.readFileSync(path.join(ROOT, 'game/official-almanac.json'), 'utf8')) as { name: string; fingerprint: string }
const SMALL_FILE = path.join(ROOT, 'game/test/fixtures/standard-fixture-almanac.json')
const SMALL = JSON.parse(fs.readFileSync(SMALL_FILE, 'utf8')) as { fingerprint: string; manifest: { name: string } }
const CAREER_NAME = 'Attic Legends'
const CAREER_FINGERPRINT = `sha256:${'7'.repeat(64)}`
const rowOf = (fingerprint: string) => `row-almanac-file-${fingerprint.slice(7, 15)}`
const SMALL_ROW = rowOf(SMALL.fingerprint), CAREER_ROW = rowOf(CAREER_FINGERPRINT)

function writeCareerFile(file: string): void {
  const text = fs.readFileSync(path.join(ROOT, 'build/official-almanac.json'), 'utf8')
  const named = `"name": ${JSON.stringify(PIN.name)}`
  expect(text.indexOf(named)).toBeGreaterThan(0)
  fs.writeFileSync(file, text.replace(PIN.fingerprint, CAREER_FINGERPRINT).replace(named, `"name": ${JSON.stringify(CAREER_NAME)}`))
}

/** Page 140's text all written. */
const written = (page: Page) => expect(page.getByTestId('tt-140').locator('.tt-grid .tt-row-line').filter({ hasText: en['almanacs.story'].split(' ').at(-1)! })).toBeVisible()

/** A screenshot of the viewport, kept with the test's output and copied to FR_SHOTS when it is set. */
async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  const file = info.outputPath(`${name}.png`)
  await page.screenshot({ path: file })
  const dir = process.env.FR_SHOTS
  if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}.png`)) }
}

async function device(browser: Browser, screen: typeof PHONE = PHONE): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await newChosenContext(browser, { ...screen, baseURL: test.info().project.use.baseURL })
  await github(ctx, 'offline')
  const page = await ctx.newPage()
  await page.goto('/?seed=g356-file')
  await bootReady(page)
  return { ctx, page }
}
/** The page reloaded with the leave dialog accepted. */
async function reload(page: Page): Promise<void> {
  const accept = (d: { accept(): Promise<void> }) => { void d.accept() }
  page.on('dialog', accept)
  await page.reload()
  page.off('dialog', accept)
  await bootReady(page)
}
async function openFile(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
  const chooser = page.waitForEvent('filechooser')
  await page.getByTestId('btn-open-almanac').tap()
  await (await chooser).setFiles(file)
}
const names = (page: Page) => page.getByTestId('list-almanacs').getByTestId('almanac-name').allInnerTexts()
const pressed = (page: Page) => page.locator('[data-testid="list-almanacs"] [aria-pressed="true"]')

test('UI-3436: a file opens a bank that is checked, kept, listed, selected and deleted, on the phone and the MatePad', async ({ browser }, info) => {
  test.setTimeout(300_000)
  for (const [name, screen] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE]] as const) {
    const { ctx, page } = await device(browser, screen)
    await page.getByTestId('btn-new-career').tap()
    await expect(page.getByTestId('almanacs-search')).toHaveText(en['almanacs.search.offline'])
    const files = page.getByTestId('almanacs-files')
    await expect(files.getByRole('heading')).toHaveText(en['almanacs.group.file'])
    await expect(files.getByRole('listitem')).toHaveCount(0)
    // a file that is no bank: the refusal of a download, the selection as it was
    await openFile(page, { name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('my notes') })
    await expect(page.getByTestId('almanac-refusal')).toHaveAttribute('data-reason', 'not-json')
    await expect(page.getByTestId('almanac-refusal')).toContainText(`notes.json cannot be played: ${en['almanac.not-json']}`)
    await expect(files.getByRole('listitem')).toHaveCount(0)
    await expect(pressed(page)).toHaveAttribute('data-testid', 'row-almanac-official')
    // a bank: listed under its own name, selected
    await openFile(page, SMALL_FILE)
    const row = page.getByTestId(SMALL_ROW)
    await expect(row).toHaveAttribute('aria-pressed', 'true')
    await expect(row.getByTestId('almanac-name')).toHaveText(SMALL.manifest.name)
    await expect(row.getByTestId('almanac-label')).toHaveAttribute('data-label', 'unofficial')
    await expect(row.getByTestId('almanac-opened')).toHaveText(new Date().toLocaleDateString('en-GB', { dateStyle: 'short' }))
    await expect(page.getByTestId('almanac-foot')).toContainText(SMALL.manifest.name)
    await expect(page.getByTestId('almanac-refusal')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name}: no sideways scroll`).toBeLessThanOrEqual(0)
    const del = page.getByTestId(`btn-delete-${SMALL_ROW}`)
    for (const key of [del, page.getByTestId('btn-open-almanac')]) expect((await key.boundingBox())!.height, `${name}: a key's height`).toBeGreaterThanOrEqual(44)
    await row.scrollIntoViewIfNeeded()
    await written(page)
    await shot(page, info, `almanac-file-${name}`)
    // kept through a reload
    await reload(page)
    await page.getByTestId('btn-new-career').tap()
    await expect(page.getByTestId(SMALL_ROW)).toBeVisible()
    await page.getByTestId(SMALL_ROW).tap()
    // deleted after a question, its selection back to the official bank
    await del.tap()
    await expect(page.getByTestId('dialog-delete-almanac')).toContainText(en['almanacs.file-delete-text'].replace('{name}', SMALL.manifest.name))
    await page.getByTestId('btn-delete-almanac-cancel').tap()
    await expect(row).toBeVisible()
    await del.tap()
    await page.getByTestId('btn-delete-almanac-confirm').tap()
    await expect(row).toHaveCount(0)
    await expect(pressed(page)).toHaveAttribute('data-testid', 'row-almanac-official')
    await ctx.close()
  }
})

test('UI-3437, UI-3438: a career on a file resumes with no network, and on another device asks for its file', async ({ browser }, info) => {
  test.setTimeout(900_000)
  const file = info.outputPath('attic-legends.json')
  writeCareerFile(file)
  const { ctx, page } = await device(browser)
  await page.getByTestId('btn-new-career').tap()
  await openFile(page, file)
  await expect(page.getByTestId(CAREER_ROW)).toHaveAttribute('aria-pressed', 'true', { timeout: 120_000 })
  await page.getByTestId('btn-almanac-continue').tap()
  await pastSize(page, 'tap', 240_000)
  await page.locator('[data-testid^="row-coach-"]').first().tap()
  await page.getByTestId('btn-choose-coach').tap()
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
  await page.getByTestId('btn-draw-world').tap()
  await drawAll(page)
  await page.getByTestId('btn-start-career').tap()
  await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 120_000 })
  await page.getByTestId('btn-auto-complete').tap()
  await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 120_000 })
  await page.getByTestId('btn-to-start').tap()
  await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 60_000 })
  // the reload: GitHub, where every download comes from, is asked nothing
  const outside: string[] = []
  page.on('request', (r) => { if (/\bgithub(usercontent)?\.com$/.test(new URL(r.url()).host)) outside.push(r.url()) })
  await reload(page)
  await expect(page.locator('[data-testid^="career-bank-"]')).toContainText(CAREER_NAME)
  const downloading = page.waitForEvent('download')
  await page.locator('[data-testid^="btn-export-"]').tap()
  const save = info.outputPath('career.frsave')
  await (await downloading).saveAs(save)
  await page.locator('[data-testid^="btn-resume-"]').tap()
  await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 240_000 })
  expect(outside, 'nothing asked of GitHub').toEqual([])
  await page.getByTestId('btn-to-start').tap()
  await page.getByTestId('btn-new-career').tap()
  await expect(page.getByTestId(CAREER_ROW).getByTestId('almanac-used')).toHaveText(en['almanacs.file-used'])
  await expect(page.getByTestId(`btn-delete-${CAREER_ROW}`)).toHaveCount(0)
  await page.getByTestId(CAREER_ROW).scrollIntoViewIfNeeded()
  await written(page)
  await shot(page, info, 'almanac-file-used-phone')
  await ctx.close()

  // UI-3438: the career's file imported on a device that never had its bank
  const other = await device(browser)
  const p = other.page
  const chooser = p.waitForEvent('filechooser')
  await p.getByTestId('btn-import-career').tap()
  await (await chooser).setFiles(save)
  await p.getByTestId('btn-import-career-confirm').tap()
  const resume = p.locator('[data-testid^="btn-resume-"]')
  await resume.tap()
  const message = en['start.bank-file'].replace('{bank}', CAREER_NAME)
  await expect(p.getByTestId('screen-start')).toContainText(message, { timeout: 60_000 })
  await expect(resume).toBeVisible()
  await p.getByText(message).scrollIntoViewIfNeeded()
  await shot(p, info, 'almanac-file-missing-phone')
  await p.getByTestId('btn-new-career').tap()
  await openFile(p, file)
  await expect(p.getByTestId(CAREER_ROW)).toHaveAttribute('aria-pressed', 'true', { timeout: 120_000 })
  await p.getByTestId('btn-back').tap()
  await resume.tap()
  await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 240_000 })
  await other.ctx.close()
})

test('UI-3439: a bank handed over by the editor opens after the player agrees, and the editor hears the outcome', async ({ browser }, info) => {
  test.setTimeout(300_000)
  const game = new URL(test.info().project.use.baseURL!).origin
  const ctx = await newChosenContext(browser, { ...PHONE, baseURL: game })
  await github(ctx, 'offline')
  const text = fs.readFileSync(SMALL_FILE, 'utf8')
  // the editor's side of the passage, at its address and at another one
  const html = `<!doctype html><title>Editor</title><button id="open">Open</button><script>
    window.heard = []
    addEventListener('message', (e) => {
      if (e.origin !== ${JSON.stringify(game)} || e.source !== window.game) return
      window.heard.push(e.data)
      if (e.data.type !== 'fr-almanac-ready') return
      const bytes = new TextEncoder().encode(window.payload).buffer
      window.game.postMessage({ type: 'fr-almanac', v: 1, name: 'Handed over', bytes }, ${JSON.stringify(game)}, [bytes])
    })
    document.getElementById('open').onclick = () => { window.game = window.open(${JSON.stringify(`${game}/#almanac-from-editor`)}, 'fr-game') }
  </script>`
  for (const origin of [EDITOR_ORIGIN, 'https://elsewhere.example.org']) await ctx.route(`${origin}/**`, (r) => r.fulfill({ contentType: 'text/html', body: html }))
  const handOver = async (origin: string, payload: string) => {
    const editor = await ctx.newPage()
    await editor.goto(`${origin}/`)
    await editor.evaluate((p) => { (window as unknown as { payload: string }).payload = p }, payload)
    const popup = editor.waitForEvent('popup')
    await editor.locator('#open').tap()
    const page = await popup
    await bootReady(page)
    if (await page.getByTestId('screen-intro').isVisible().catch(() => false)) await passIntro(page)
    const heard = () => editor.evaluate(() => (window as unknown as { heard: { type: string; ok?: boolean; message?: string }[] }).heard)
    return { editor, page, heard }
  }
  const dialog = (page: Page) => page.getByTestId('dialog-editor-almanac')
  // agreed: page 140 with the bank opened and selected
  const a = await handOver(EDITOR_ORIGIN, text)
  await expect(dialog(a.page)).toContainText(en['almanacs.editor-text'].replace('{name}', 'Handed over'), { timeout: 30_000 })
  expect(await a.heard()).toEqual([{ type: 'fr-almanac-ready', v: 1 }])
  await shot(a.page, info, 'almanac-editor-phone')
  await a.page.getByTestId('btn-editor-almanac-confirm').tap()
  await expect(a.page.getByTestId(SMALL_ROW)).toHaveAttribute('aria-pressed', 'true', { timeout: 60_000 })
  expect(await names(a.page)).toContain(SMALL.manifest.name)
  await expect.poll(a.heard).toContainEqual({ type: 'fr-almanac-received', v: 1, ok: true })
  expect(new URL(a.page.url()).hash).toBe('')
  await a.page.close()
  // a bank the checks refuse: page 140 says why, and so does the editor's answer
  const b = await handOver(EDITOR_ORIGIN, 'no bank')
  await b.page.getByTestId('btn-editor-almanac-confirm').tap()
  await expect(b.page.getByTestId('almanac-refusal')).toHaveAttribute('data-reason', 'not-json')
  await expect.poll(async () => (await b.heard()).at(-1)).toMatchObject({ type: 'fr-almanac-received', ok: false, message: expect.stringContaining('not-json') as unknown })
  await b.page.close()
  // declined
  const c = await handOver(EDITOR_ORIGIN, text)
  await c.page.getByTestId('btn-editor-almanac-cancel').tap()
  await expect.poll(async () => (await c.heard()).at(-1)).toEqual({ type: 'fr-almanac-received', v: 1, ok: false, message: 'declined' })
  await c.page.close()
  // another site is told nothing and what it sends is not heard
  const d = await handOver('https://elsewhere.example.org', text)
  await d.editor.evaluate((to) => { const w = window as unknown as { game: Window }; w.game.postMessage({ type: 'fr-almanac', v: 1, name: 'Handed over', bytes: new ArrayBuffer(8) }, to) }, game)
  await expect(d.page.getByTestId('screen-start')).toBeVisible()
  await d.page.waitForTimeout(500)
  await expect(dialog(d.page)).toHaveCount(0)
  expect(await d.heard()).toEqual([])
  await ctx.close()
})
