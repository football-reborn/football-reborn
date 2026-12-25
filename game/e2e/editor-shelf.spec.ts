// specs/game-ui-almanac-file.tsv: the editor's shelf list on page 140 of the online build. The suite's own preview build has no
// shelf, so each online test makes the build as offline.spec.ts does and serves it; the editor's `/shelf` is a stand-in page of the
// test at EDITOR_ORIGIN, which records the messages it hears and answers only its parent at the game's origin. GitHub never answers.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test, type Browser, type BrowserContext, type Page, type TestInfo } from '@playwright/test'

import { EDITOR_ORIGIN } from '../build-tools/origins.ts'
import { en } from '../src/i18n/en.ts'
import { newChosenContext } from './context.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { bootReady } from './flow.ts'
import { github } from './github.ts'
import { makeOnlineBuild, pagesServer, type OnlineBuild } from './pages-server.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const SMALL_FILE = path.join(ROOT, 'game/test/fixtures/standard-fixture-almanac.json')
const SMALL = JSON.parse(fs.readFileSync(SMALL_FILE, 'utf8')) as { fingerprint: string; manifest: { name: string } }
const SMALL_ROW = `row-almanac-file-${SMALL.fingerprint.slice(7, 15)}`

interface ShelfAlmanacFixture { key: string; name: string; changedAt: number; bytes: string; openError?: 'gone' | 'invalid' | 'failed' }
interface ShelfConfig {
  list?: 'normal' | 'silent' | 'garbage'
  open?: 'normal' | 'error'
  openError?: 'gone' | 'invalid' | 'failed'
  almanacs: ShelfAlmanacFixture[]
}

/** The stand-in shelf page: records what it hears from its parent at the game's origin, and answers as `config` says. */
function shelfHtml(gameOrigin: string, config: ShelfConfig): string {
  const configText = JSON.stringify(config).replace(/</g, '\\u003c')
  return `<!doctype html><title>Editor shelf</title><script>
    const config = ${configText}
    const game = ${JSON.stringify(gameOrigin)}
    window.heard = []
    const bytesOf = (b64) => {
      const bin = atob(b64)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      return bytes.buffer
    }
    addEventListener('message', (e) => {
      if (e.origin !== game || e.source !== window.parent) return
      window.heard.push(e.data)
      const m = e.data
      if (!m || m.v !== 1) return
      if (m.type === 'fr-shelf-list') {
        if (config.list === 'silent') return
        if (config.list === 'garbage') { window.parent.postMessage({ type: 'fr-shelf', v: 1, id: m.id, almanacs: 'garbage' }, game); return }
        window.parent.postMessage({
          type: 'fr-shelf', v: 1, id: m.id,
          almanacs: config.almanacs.map((a) => ({ key: a.key, name: a.name, changedAt: a.changedAt, people: 0, clubs: 0, nations: 0 })),
        }, game)
        return
      }
      if (m.type === 'fr-shelf-open') {
        const a = config.almanacs.find((x) => x.key === m.key)
        const error = a && (a.openError ?? (config.open === 'error' ? (config.openError ?? 'gone') : undefined))
        if (!a || error) { window.parent.postMessage({ type: 'fr-shelf-almanac', v: 1, id: m.id, error: error ?? 'gone' }, game); return }
        const bytes = bytesOf(a.bytes)
        window.parent.postMessage({ type: 'fr-shelf-almanac', v: 1, id: m.id, name: a.name, bytes }, game, [bytes])
      }
    })
  </script>`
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

const pressed = (page: Page) => page.locator('[data-testid="list-almanacs"] [aria-pressed="true"]')

let build: OnlineBuild | null = null
test.beforeAll(() => {
  test.setTimeout(300_000)
  build = makeOnlineBuild()
})
test.afterAll(() => { build?.remove(); build = null })

/** A page of the online build on 127.0.0.1, with the shelf served or aborted at the editor's origin. */
async function onlineDevice(browser: Browser, serverUrl: string, config: ShelfConfig | 'abort', screen = PHONE): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await newChosenContext(browser, { ...screen, baseURL: serverUrl })
  await github(ctx, 'offline')
  if (config === 'abort') await ctx.route(`${EDITOR_ORIGIN}/**`, (route) => route.abort('internetdisconnected'))
  else {
    const html = shelfHtml(new URL(serverUrl).origin, config)
    await ctx.route(`${EDITOR_ORIGIN}/**`, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }))
  }
  const page = await ctx.newPage()
  await page.goto('/?seed=editor-shelf')
  await bootReady(page)
  return { ctx, page }
}

test('UI-3442: page 140 lists the editor\'s almanacs, opens one as a file, and a refused one leaves the official bank selected', async ({ browser }, info) => {
  test.setTimeout(600_000)
  const server = pagesServer(build!.dir)
  await server.start()
  try {
    const fixture = fs.readFileSync(SMALL_FILE, 'utf8')
    const changedAt = { refused: new Date(2026, 0, 3, 12).getTime(), good: new Date(2026, 0, 2, 12).getTime(), hostile: new Date(2026, 0, 1, 12).getTime() }
    const config: ShelfConfig = {
      list: 'normal',
      almanacs: [
        { key: 'mine', name: 'My own bank', changedAt: changedAt.good, bytes: Buffer.from(fixture).toString('base64') },
        { key: 'bad', name: 'Broken bank', changedAt: changedAt.refused, bytes: Buffer.from('{"format":"9.0"}').toString('base64') },
        { key: 'xss', name: '<img src=x onerror=alert(1)>', changedAt: changedAt.hostile, bytes: Buffer.from('{"format":"9.0"}').toString('base64') },
      ],
    }
    for (const [name, screen] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE]] as const) {
      const { ctx, page } = await onlineDevice(browser, server.url, config, screen)
      await page.getByTestId('btn-new-career').tap()
      const editor = page.getByTestId('almanacs-editor')
      await expect(editor).toBeVisible({ timeout: 30_000 })
      await expect(editor.getByRole('heading')).toHaveText(en['almanacs.group.editor'])
      expect(await page.evaluate(() => {
        const files = document.querySelector('[data-testid="almanacs-files"]')!
        const editor = document.querySelector('[data-testid="almanacs-editor"]')!
        const unofficial = document.querySelector('[data-testid="almanacs-unofficial"]')!
        return Boolean(files.compareDocumentPosition(editor) & Node.DOCUMENT_POSITION_FOLLOWING) &&
          Boolean(editor.compareDocumentPosition(unofficial) & Node.DOCUMENT_POSITION_FOLLOWING)
      }), `${name}: the editor group stands between the files and the unofficial groups`).toBe(true)
      const rows = editor.locator('[data-testid^="row-almanac-editor-"]')
      await expect(rows).toHaveCount(3)
      expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid'))), `${name}: newest first`).toEqual([
        'row-almanac-editor-bad', 'row-almanac-editor-mine', 'row-almanac-editor-xss',
      ])
      for (const [key, label, changed] of [
        ['bad', 'Broken bank', changedAt.refused], ['mine', 'My own bank', changedAt.good], ['xss', '<img src=x onerror=alert(1)>', changedAt.hostile],
      ] as const) {
        const row = page.getByTestId(`row-almanac-editor-${key}`)
        await expect(row).toHaveAttribute('data-kind', 'editor')
        await expect(row.getByTestId('almanac-name')).toHaveText(label)
        await expect(row.getByTestId('almanac-label')).toHaveAttribute('data-label', 'unofficial')
        await expect(row.getByTestId('almanac-changed')).toHaveText(new Date(changed).toLocaleDateString('en-GB', { dateStyle: 'short' }))
      }
      await expect(editor.locator('img'), `${name}: a hostile name is text`).toHaveCount(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name}: no sideways scroll`).toBeLessThanOrEqual(0)
      for (const row of await rows.all()) expect((await row.boundingBox())!.height, `${name}: a row's height`).toBeGreaterThanOrEqual(44)
      await written(page)
      await shot(page, info, `editor-shelf-${name}`)
      // the refused one: the format refusal, the official bank still selected
      await page.getByTestId('row-almanac-editor-bad').tap()
      await expect(page.getByTestId('almanac-refusal')).toHaveAttribute('data-reason', 'format')
      await expect(pressed(page)).toHaveAttribute('data-testid', 'row-almanac-official')
      // the good one: the fixture's file row listed and pressed, named in the foot, the refusal gone
      await page.getByTestId('row-almanac-editor-mine').tap()
      const fileRow = page.getByTestId(SMALL_ROW)
      await expect(fileRow).toHaveAttribute('aria-pressed', 'true', { timeout: 120_000 })
      await expect(fileRow.getByTestId('almanac-name')).toHaveText(SMALL.manifest.name)
      await expect(page.getByTestId('almanac-foot')).toContainText(SMALL.manifest.name)
      await expect(page.getByTestId('almanac-refusal')).toHaveCount(0)
      // the shelf heard only the list and open messages
      const shelf = page.frames().find((f) => f.url().startsWith(`${EDITOR_ORIGIN}/shelf`))
      expect(shelf, `${name}: the shelf frame`).toBeTruthy()
      const heard = await shelf!.evaluate(() => (window as unknown as { heard: { type?: string }[] }).heard)
      expect(heard.every((m) => m.type === 'fr-shelf-list' || m.type === 'fr-shelf-open'), `${name}: only list and open`).toBe(true)
      expect(heard.some((m) => m.type === 'fr-shelf-list')).toBe(true)
      expect(heard.some((m) => m.type === 'fr-shelf-open')).toBe(true)
      // Back leaves no frame
      await page.getByTestId('btn-back').tap()
      await expect(page.locator('iframe'), `${name}: no iframe after Back`).toHaveCount(0)
      await ctx.close()
    }
  } finally {
    await server.stop()
  }
})

test('UI-3443: page 140 shows at once when the shelf is silent, empty, garbled or unreachable, and the suite\'s build makes no shelf', async ({ browser }) => {
  test.setTimeout(600_000)
  const server = pagesServer(build!.dir)
  await server.start()
  try {
    const scenarios: { name: string; config: ShelfConfig | 'abort'; wait: number }[] = [
      { name: 'silent', config: { list: 'silent', almanacs: [] }, wait: 6000 },
      { name: 'empty', config: { list: 'normal', almanacs: [] }, wait: 500 },
      { name: 'garbage', config: { list: 'garbage', almanacs: [] }, wait: 500 },
      { name: 'unreachable', config: 'abort', wait: 500 },
    ]
    for (const scenario of scenarios) {
      const { ctx, page } = await onlineDevice(browser, server.url, scenario.config, PHONE)
      await page.getByTestId('btn-new-career').tap()
      await expect(page.getByTestId('row-almanac-official')).toBeVisible()
      await expect(page.getByTestId('almanacs-files')).toBeVisible()
      await expect(page.getByTestId('almanacs-unofficial')).toBeVisible()
      await page.waitForTimeout(scenario.wait)
      await expect(page.getByTestId('almanacs-editor'), `${scenario.name}: no editor group`).toHaveCount(0)
      await page.getByTestId('btn-almanac-continue').tap()
      await expect(page.getByTestId('btn-size-continue'), `${scenario.name}: Continue goes on`).toBeVisible({ timeout: 60_000 })
      await ctx.close()
    }
    // an open answered gone is refused not-on-device
    const gone: ShelfConfig = {
      list: 'normal',
      almanacs: [{ key: 'gone', name: 'Vanished bank', changedAt: new Date(2026, 0, 2, 12).getTime(), bytes: Buffer.from('{}').toString('base64'), openError: 'gone' }],
    }
    const opened = await onlineDevice(browser, server.url, gone, PHONE)
    await opened.page.getByTestId('btn-new-career').tap()
    await expect(opened.page.getByTestId('row-almanac-editor-gone')).toBeVisible({ timeout: 30_000 })
    await opened.page.getByTestId('row-almanac-editor-gone').tap()
    await expect(opened.page.getByTestId('almanac-refusal')).toHaveAttribute('data-reason', 'not-on-device')
    await expect(opened.page.getByTestId('almanac-refusal')).toContainText('Vanished bank')
    await expect(opened.page.getByTestId('almanacs-busy')).toHaveCount(0)
    await opened.ctx.close()
  } finally {
    await server.stop()
  }

  // the suite's own build has no shelf: page 140 makes no frame and asks nothing of the editor's origin
  const ctx = await newChosenContext(browser, { ...PHONE, baseURL: test.info().project.use.baseURL! })
  try {
    await github(ctx, 'offline')
    const asked: string[] = []
    await ctx.route(`${EDITOR_ORIGIN}/**`, (route) => { asked.push(route.request().url()); return route.abort('internetdisconnected') })
    const page = await ctx.newPage()
    await page.goto('/?seed=editor-shelf-suite')
    await bootReady(page)
    await page.getByTestId('btn-new-career').tap()
    await expect(page.getByTestId('row-almanac-official')).toBeVisible()
    await page.waitForTimeout(1000)
    await expect(page.locator('iframe')).toHaveCount(0)
    expect(asked).toEqual([])
  } finally {
    await ctx.close()
  }
})
