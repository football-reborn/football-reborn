// specs/game-ui-career-file.tsv UI-3404…UI-3409 and UI-3444: a saved career exports as a named.frsave file and imports from one as a new career
// beside those on the device, after a confirmation; a garbled file and a file of another format are refused with their sentence and
// the list unchanged; the same file chosen again is checked again; the row's three keys and the Import a career key fit on the
// phone and the MatePad in both orientations with no sideways scroll. A saved career at matchday 2 comes from
// game/e2e/home-saves.ts, played in Node once a run. No screenshots.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'

import { careerFileName } from '../src/app/career-file.ts'
import { en } from '../src/i18n/en.ts'
import { PHONE } from './devices.ts'
import { bootReady, homeSettled } from './flow.ts'
import { cupSave } from './home-saves.ts'
import { place, type Saved } from './season-saves.ts'
import { newChosenContext } from './context.ts'

interface Pointer {
  id: string; current: string | null; previous: string | null
  meta: { season: number; matchday: number; phase: string; clubName: string | null }
}

/** The careers' pointers in the device's store, read from the page. */
async function pointers(page: Page): Promise<Pointer[]> {
  return page.evaluate(() => new Promise<Pointer[]>((resolve, reject) => {
    const req = indexedDB.open('football-reborn', 1)
    req.onupgradeneeded = () => { for (const s of ['snapshots', 'careers', 'counters']) req.result.createObjectStore(s) }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction('careers'), store = tx.objectStore('careers')
      const keys = store.getAllKeys(), values = store.getAll()
      tx.oncomplete = () => {
        db.close()
        resolve(keys.result.map((k, i) => {
          const p = values.result[i] as { current: string | null; previous: string | null; meta: Pointer['meta'] }
          return { id: String(k), current: p.current, previous: p.previous, meta: p.meta }
        }).sort((a, b) => a.id.localeCompare(b.id)))
      }
      tx.onerror = () => reject(tx.error)
    }
  }))
}

/** An element's box in viewport coordinates, with its vertical centre. */
async function box(el: Locator): Promise<{ left: number; right: number; top: number; bottom: number; width: number; height: number; centre: number }> {
  const b = await el.boundingBox()
  if (!b) throw new Error('element has no box')
  return { left: b.x, right: b.x + b.width, top: b.y, bottom: b.y + b.height, width: b.width, height: b.height, centre: b.y + b.height / 2 }
}

/** Start once the shared page is there, leaving Home through its key first when a test left it there. */
async function ensureStart(page: Page): Promise<void> {
  if (await page.getByTestId('btn-to-start').isVisible().catch(() => false)) {
    await page.getByTestId('btn-to-start').tap()
    await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 60_000 })
  } else {
    await expect(page.getByTestId('screen-start')).toBeVisible()
  }
}

/** The Import a career key opens the hidden input's file chooser; `file` chosen there. */
async function chooseFile(page: Page, file: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser')
  await page.getByTestId('btn-import-career').click()
  await (await chooser).setFiles(file)
}

/** Resumes the career from its row and settles on Home. */
async function resume(page: Page, id: string): Promise<void> {
  await page.getByTestId(`btn-resume-${id}`).tap()
  await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
  await homeSettled(page, 60_000)
  if (await page.getByTestId('btn-resumed-close').isVisible().catch(() => false)) await page.getByTestId('btn-resumed-close').tap()
}

/** League › Table: each row's club, played and points, in order. */
async function table(page: Page): Promise<string[]> {
  await page.getByTestId('tab-league').tap()
  const rows = page.locator('[data-testid^="table-row-"]')
  await expect(rows).toHaveCount(20, { timeout: 30_000 })
  const out = await rows.evaluateAll((els) => els.map((e) => `${e.getAttribute('data-testid')}:${e.getAttribute('data-played')}:${e.getAttribute('data-points')}`))
  await page.getByTestId('tab-home').tap()
  await expect(page.getByTestId('screen-home')).toBeVisible()
  return out
}

const BASE_URL = process.env.GAME_URL ?? 'http://127.0.0.1:2101'

test.describe.serial('a career as a file', () => {
  let context: BrowserContext
  let page: Page
  let saved: Saved
  let tempDir = ''
  let exportedFile = ''
  let originalId = ''
  let originalClub: string | null = null
  let originalSeason = 0
  let originalCoach = ''

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(600_000)
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fr-career-file-'))
    saved = await cupSave()
    originalId = saved.careerId
    context = await newChosenContext(browser, { ...PHONE, baseURL: BASE_URL })
    page = await context.newPage()
    await page.goto('/')
    await bootReady(page)
    await place(page, saved)
    await page.reload()
    await bootReady(page)
    await expect(page.getByTestId(`career-row-${originalId}`)).toBeVisible({ timeout: 60_000 })
    const [p] = (await pointers(page)).filter((x) => x.id === originalId)
    originalClub = p!.meta.clubName
    originalSeason = p!.meta.season
    originalCoach = ((await page.getByTestId(`career-row-${originalId}`).getByTestId('career-coach').textContent()) ?? '').trim()
  })

  test.afterAll(async () => {
    await context?.close()
    if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true })
  })

  test('UI-3404: Export downloads the career\'s file named from its club and season, and the career stays', async () => {
    await ensureStart(page)
    const row = page.getByTestId(`career-row-${originalId}`)
    await expect(row).toBeVisible()
    const before = await pointers(page)
    const btn = row.getByTestId(`btn-export-${originalId}`)
    await expect(btn).toHaveClass(/(^|\s)btn(\s|$)/)
    await expect(btn).not.toHaveClass(/(^|\s)btn-primary(\s|$)/)
    await expect(btn).toHaveAttribute('aria-label', en['start.export-label'].replace('{coach}', originalCoach).replace('{club}', originalClub ?? ''))
    const downloading = page.waitForEvent('download')
    await btn.click()
    const download = await downloading
    const expected = careerFileName(originalClub, originalSeason)
    expect(download.suggestedFilename()).toBe(expected)
    expect(download.suggestedFilename()).toMatch(/^football-reborn-[a-z0-9-]+-season-\d+\.frsave$/)
    exportedFile = path.join(tempDir, 'exported.frsave')
    await download.saveAs(exportedFile)
    const bytes = fs.readFileSync(exportedFile)
    expect(bytes.length).toBeGreaterThan(0)
    expect([bytes[0], bytes[1]]).toEqual([0x1f, 0x8b])   // the stored snapshot's gzip
    await expect(row).toBeVisible()
    await expect(page.locator('[data-testid^="career-row-"]')).toHaveCount(1)
    expect(await pointers(page)).toEqual(before)
  })

  test('UI-3444: the turning bar stands beside its line while a file is read and while a career opens', async () => {
    await ensureStart(page)
    // the file's bytes and the worker's resume-career held until each line is read
    await page.evaluate(() => {
      const w = window as unknown as { letGo: () => void }
      const read = File.prototype.arrayBuffer, post = Worker.prototype.postMessage as (this: Worker, ...a: unknown[]) => void
      let go = () => {}
      const held = new Promise<void>((r) => { go = r })
      File.prototype.arrayBuffer = async function () { await held; return read.call(this) }
      Worker.prototype.postMessage = function (this: Worker, ...a: unknown[]) {
        if (!JSON.stringify(a[0] ?? null).includes('"resume-career"')) { post.apply(this, a); return }
        void new Promise<void>((r) => { w.letGo = r }).then(() => post.apply(this, a))
      } as typeof Worker.prototype.postMessage
      w.letGo = go
    })
    await chooseFile(page, exportedFile)
    const reading = page.getByTestId('import-reading')
    await expect(reading).toHaveText(en['start.import-reading'])
    await expect(reading.locator('.spinner')).toBeInViewport()
    await expect(page.getByTestId('btn-import-career')).toBeDisabled()
    await page.evaluate(() => (window as unknown as { letGo: () => void }).letGo())
    await page.getByTestId('btn-import-career-cancel').click()
    await expect(reading).toHaveCount(0)

    await page.getByTestId(`btn-resume-${originalId}`).tap()
    const opening = page.getByTestId(`career-opening-${originalId}`)
    await expect(opening).toHaveText(en['start.career-opening'])
    await expect(opening.locator('.spinner')).toBeInViewport()
    await page.evaluate(() => (window as unknown as { letGo: () => void }).letGo())
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    await homeSettled(page, 60_000)
    await page.reload()   // the page's own functions back
    await bootReady(page)
  })

  test('UI-3405: the exported file imports after confirmation as a second career, which resumes with the identical league table', async () => {
    test.setTimeout(300_000)
    await ensureStart(page)
    const beforeIds = (await pointers(page)).map((p) => p.id)
    const originalRow = page.getByTestId(`career-row-${originalId}`)
    const club = ((await originalRow.getByTestId('career-club').textContent()) ?? '').trim()
    const coach = ((await originalRow.getByTestId('career-coach').textContent()) ?? '').trim()
    const phase = ((await originalRow.getByTestId('career-phase').textContent()) ?? '').trim()
    await chooseFile(page, exportedFile)
    const dialog = page.getByTestId('dialog-import-career')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('h2')).toHaveText(en['start.import-title'])
    await expect(page.getByTestId('import-career-text')).toHaveText(
      en['start.import-text'].replace('{coach}', coach).replace('{club}', club).replace('{phase}', phase),
    )
    await expect(page.getByTestId('btn-import-career-confirm')).toHaveText(en['start.import'])
    await page.getByTestId('btn-import-career-confirm').click()
    await expect(dialog).toHaveCount(0, { timeout: 60_000 })
    await expect(page.locator('[data-testid^="career-row-"]')).toHaveCount(2)
    const afterIds = (await pointers(page)).map((p) => p.id)
    const newId = afterIds.find((id) => !beforeIds.includes(id))!
    expect(newId, 'the imported career has a new id').toBeTruthy()
    const newRow = page.getByTestId(`career-row-${newId}`)
    await expect(newRow).toBeVisible()
    await expect(newRow.getByRole('status')).toHaveText(en['start.imported'])
    await expect(newRow.getByTestId('career-club')).toHaveText(club)

    await resume(page, originalId)
    const beforeTable = await table(page)
    await ensureStart(page)
    await expect(newRow.getByRole('status')).toHaveCount(0)   // the next action on Start clears Imported

    await resume(page, newId)
    expect(await table(page)).toEqual(beforeTable)
    await ensureStart(page)
  })

  test('UI-3406: Cancel on the confirmation adds nothing', async () => {
    await ensureStart(page)
    const beforeRows = await page.locator('[data-testid^="career-row-"]').count()
    const before = await pointers(page)
    await chooseFile(page, exportedFile)
    const dialog = page.getByTestId('dialog-import-career')
    await expect(dialog).toBeVisible()
    await page.getByTestId('btn-import-career-cancel').click()
    await expect(dialog).toHaveCount(0)
    await expect(page.locator('[data-testid^="career-row-"]')).toHaveCount(beforeRows)
    expect(await pointers(page)).toEqual(before)
  })

  test('UI-3407: a garbled file and a file of another format are refused with their sentence, the list unchanged', async () => {
    await ensureStart(page)
    const beforeRows = await page.locator('[data-testid^="career-row-"]').count()
    const before = await pointers(page)
    const garbled = path.join(tempDir, 'garbled.frsave')
    fs.writeFileSync(garbled, Buffer.from('not a save'))
    const other = path.join(tempDir, 'other.frsave')
    fs.writeFileSync(other, zlib.gzipSync(Buffer.from(JSON.stringify({ format: 'other-format', saveVersion: 12 }))))
    for (const [file, sentence] of [[garbled, en['save.garbled']], [other, en['save.format']]] as const) {
      await chooseFile(page, file)
      const error = page.getByTestId('import-error')
      await expect(error).toBeVisible()
      await expect(error).toHaveAttribute('role', 'alert')
      await expect(error).toHaveText(sentence)
      await expect(page.getByTestId('dialog-import-career')).toHaveCount(0)
      await expect(page.locator('[data-testid^="career-row-"]')).toHaveCount(beforeRows)
      expect(await pointers(page)).toEqual(before)
    }
  })

  test('UI-3408: the same file chosen again after a refusal is checked again', async () => {
    await ensureStart(page)
    const beforeRows = await page.locator('[data-testid^="career-row-"]').count()
    const file = path.join(tempDir, 'same.frsave')
    fs.writeFileSync(file, Buffer.from('not a save'))
    await chooseFile(page, file)
    await expect(page.getByTestId('import-error')).toHaveText(en['save.garbled'])
    // the same path now holds a good save: choosing the same file name again must fire the input's change again
    fs.copyFileSync(exportedFile, file)
    await chooseFile(page, file)
    const dialog = page.getByTestId('dialog-import-career')
    await expect(dialog).toBeVisible()
    await page.getByTestId('btn-import-career-cancel').click()
    await expect(dialog).toHaveCount(0)
    await expect(page.locator('[data-testid^="career-row-"]')).toHaveCount(beforeRows)
  })

  test('UI-3409: Import a career is present with and without careers, and the three keys fit at 360x780, 1200x673 and 789x1084 with no sideways scroll', async ({ browser }) => {
    // with no career saved: a fresh device has the secondary Import a career key and its hidden input, with no accept attribute
    const empty = await newChosenContext(browser, { ...PHONE, baseURL: BASE_URL })
    const fresh = await empty.newPage()
    await fresh.goto('/')
    await bootReady(fresh)
    await expect(fresh.getByTestId('screen-start')).toBeVisible()
    const freshImport = fresh.getByTestId('btn-import-career')
    await expect(freshImport).toBeVisible()
    await expect(freshImport).toHaveClass(/(^|\s)btn(\s|$)/)
    await expect(freshImport).not.toHaveClass(/(^|\s)btn-primary(\s|$)/)
    const freshInput = fresh.getByTestId('input-import-career')
    await expect(freshInput).toHaveAttribute('type', 'file')
    await expect(freshInput).toHaveAttribute('aria-hidden', 'true')
    await expect(freshInput).toHaveAttribute('tabindex', '-1')
    expect(await freshInput.getAttribute('accept')).toBeNull()
    await empty.close()

    await ensureStart(page)
    const importKey = page.getByTestId('btn-import-career')
    for (const [tag, viewport] of [
      ['phone', { width: 360, height: 780 }],
      ['landscape', { width: 1200, height: 673 }],
      ['portrait', { width: 789, height: 1084 }],
    ] as const) {
      await page.setViewportSize(viewport)
      await expect(importKey, `${tag}: Import a career with a career saved`).toBeVisible()
      const row = page.getByTestId(`career-row-${originalId}`)
      await expect(row, `${tag}: the row`).toBeVisible()
      const del = row.getByTestId(`btn-delete-${originalId}`)
      const exp = row.getByTestId(`btn-export-${originalId}`)
      const cont = row.getByTestId(`btn-resume-${originalId}`)
      const text = row.getByTestId(`career-text-${originalId}`)
      for (const [name, key] of [['Delete', del], ['Export', exp], ['Continue', cont]] as const) {
        await expect(key, `${tag}: ${name} visible`).toBeVisible()
        await expect(key, `${tag}: ${name} is a btn`).toHaveClass(/(^|\s)btn(\s|$)/)
        const b = await box(key)
        expect(b.height, `${tag}: ${name} is at least 44 px high`).toBeGreaterThanOrEqual(44)
        expect(b.left, `${tag}: ${name} inside the left edge`).toBeGreaterThanOrEqual(-0.5)
        expect(b.right, `${tag}: ${name} inside the right edge`).toBeLessThanOrEqual(viewport.width + 0.5)
      }
      const rowBox = await box(row)
      const textBox = await box(text)
      const delBox = await box(del), expBox = await box(exp), contBox = await box(cont)
      expect(delBox.right, `${tag}: Delete before Export`).toBeLessThanOrEqual(expBox.left + 0.5)
      expect(expBox.right, `${tag}: Export before Continue`).toBeLessThanOrEqual(contBox.left + 0.5)
      expect(Math.abs(delBox.centre - contBox.centre), `${tag}: the three keys on one line`).toBeLessThanOrEqual(2)
      expect(textBox.width, `${tag}: the text keeps a readable width`).toBeGreaterThanOrEqual(140)
      if (viewport.width <= 480) {
        expect(delBox.top, `${tag}: Delete under the text`).toBeGreaterThanOrEqual(textBox.bottom - 0.5)
        expect(expBox.top, `${tag}: Export under the text`).toBeGreaterThanOrEqual(textBox.bottom - 0.5)
        expect(contBox.top, `${tag}: Continue under the text`).toBeGreaterThanOrEqual(textBox.bottom - 0.5)
        expect(Math.abs(contBox.right - (rowBox.right - 16)), `${tag}: the keys right-aligned`).toBeLessThanOrEqual(1.5)
      } else {
        expect(delBox.left, `${tag}: Delete beside the text`).toBeGreaterThanOrEqual(textBox.right - 0.5)
        expect(expBox.left, `${tag}: Export beside the text`).toBeGreaterThanOrEqual(textBox.right - 0.5)
        expect(contBox.left, `${tag}: Continue beside the text`).toBeGreaterThanOrEqual(textBox.right - 0.5)
        expect(contBox.top, `${tag}: the keys beside the text's height`).toBeLessThan(textBox.bottom)
        expect(contBox.bottom, `${tag}: the keys beside the text's height`).toBeGreaterThan(textBox.top)
      }
      const scroll = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth, innerWidth, bodyWidth: document.body.scrollWidth,
      }))
      expect(scroll.scrollWidth, `${tag}: no sideways scroll`).toBeLessThanOrEqual(scroll.innerWidth)
      expect(scroll.bodyWidth, `${tag}: body no sideways scroll`).toBeLessThanOrEqual(scroll.innerWidth)
    }
  })
})
