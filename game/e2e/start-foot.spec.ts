// specs/game-ui-start.tsv UI-810, UI-811: the consent dialog is a blocking window centred over the screen, and the footer and the
// careers stand where they stand after it closes: at the screen's bottom on a Start shorter than the screen, and on a longer one at
// the page's end, at most 48 px under the links, which stand under the last career. The careers are pointers written into the device's store, the way a save
// leaves them, so the list shows them with no career played. The phone (360×780, DPR 3) and the MatePad in landscape (1200×673).
// Each case's screenshot goes to G162_SHOTS=<dir>, else to the test's output folder (fr-ci's artifact). The notice's own tests
// start from an empty device.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Page } from '@playwright/test'

import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { bootReady } from './flow.ts'

const SIZES = [{ tag: 'phone', device: PHONE }, { tag: 'landscape', device: MATEPAD_LANDSCAPE }] as const
const EMPTY = { cookies: [], origins: [] }

// the notice's own tests start from a new device, not the suite's declined one
test.use({ storageState: EMPTY })

/** `n` careers written into the device's store as a save's pointer (persistence/slots.ts), each at its own matchday. */
async function writeCareers(page: Page, n: number): Promise<void> {
  await page.evaluate((count) => new Promise<void>((resolve, reject) => {
    const req = indexedDB.open('football-reborn', 1)
    req.onupgradeneeded = () => { for (const s of ['snapshots', 'careers', 'counters']) req.result.createObjectStore(s) }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction('careers', 'readwrite'), store = tx.objectStore('careers')
      for (let i = 0; i < count; i++) {
        store.put({
          current: null, previous: null, fingerprint: '', almanac: null,
          meta: {
            clubId: i + 1, clubName: `Test Club ${i + 1}`, coach: { firstName: 'Tim', dnaCode: 'ANC', generation: i + 1 },
            season: 1, matchday: i + 1, phase: 'matchday', day: null, savedAt: new Date(Date.UTC(2026, 11, 13, 12, i)).toISOString(),
          },
        }, `career-${800 + i}`)
      }
      tx.oncomplete = () => { db.close(); resolve() }
      tx.onerror = () => reject(tx.error)
    }
  }), n)
}

/** Start on a new device with `n` careers saved: the game loaded, the intro passed, the list read. */
async function startWith(page: Page, n: number): Promise<void> {
  await page.goto('/')
  await bootReady(page)
  if (n > 0) {
    await writeCareers(page, n)
    await page.reload()
    await bootReady(page)
    await expect(page.getByTestId('careers-list').locator('li')).toHaveCount(n)
  } else {
    await expect(page.getByTestId('start-about')).toBeVisible()
  }
}

/** The footer's and the dialog's boxes, the last line of the careers above them, and the content's own bottom padding. */
const layout = (page: Page) => page.evaluate(() => {
  const box = (s: string) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null }
  const footer = box('[data-testid="start-footer"]')!
  const notice = box('[data-testid="notice"]')
  const main = document.querySelector('[data-testid="screen-start"] main')!
  const list = box('[data-testid="careers-list"]') ?? box('[data-testid="btn-new-career"]')
  return {
    top: footer.top + scrollY, bottom: footer.bottom + scrollY, width: innerWidth, viewport: innerHeight, page: document.documentElement.scrollHeight,
    plate: notice ? { left: notice.left, top: notice.top, width: notice.width, height: notice.height } : null, pad: parseFloat(getComputedStyle(main).paddingBottom),
    listBottom: list!.bottom + scrollY, linksBottom: box('.start-links')!.bottom + scrollY,
  }
})

/** the plate is centred within 2 px and inside the viewport. */
function expectCentred(l: Awaited<ReturnType<typeof layout>>, tag: string): void {
  const p = l.plate!
  expect(Math.abs((p.left + p.width / 2) - l.width / 2), `${tag}: plate centred across`).toBeLessThanOrEqual(2)
  expect(Math.abs((p.top + p.height / 2) - l.viewport / 2), `${tag}: plate centred down`).toBeLessThanOrEqual(2)
  expect(p.left, `${tag}: plate starts inside the screen`).toBeGreaterThanOrEqual(-0.5)
  expect(p.top, `${tag}: plate starts inside the screen`).toBeGreaterThanOrEqual(-0.5)
  expect(p.left + p.width, `${tag}: plate ends inside the screen`).toBeLessThanOrEqual(l.width + 0.5)
  expect(p.top + p.height, `${tag}: plate ends inside the screen`).toBeLessThanOrEqual(l.viewport + 0.5)
}

async function shot(page: Page, name: string): Promise<void> {
  const dir = process.env.G162_SHOTS
  if (dir) fs.mkdirSync(dir, { recursive: true })
  await page.screenshot({ path: dir ? path.join(dir, `${name}.png`) : test.info().outputPath(`${name}.png`) })
}

for (const { tag, device } of SIZES) {
  test.describe(tag, () => {
    test.use(device)

    for (const n of [0, 1]) {
      test(`UI-810: with ${n ? 'one career' : 'no career'}, the dialog is centred and the footer and careers stand at the same place with it and after Accept (${tag})`, async ({ page }) => {
        await startWith(page, n)
        // with the dialog: the footer and the careers stand where they stand after Accept
        await expect(page.getByTestId('notice')).toBeVisible()
        let l = await layout(page)
        expect(l.page, 'the page is no taller than the screen').toBeLessThanOrEqual(l.viewport + 1)
        expectCentred(l, `${tag} notice`)
        const under = { top: l.top, bottom: l.bottom, listBottom: l.listBottom }
        await shot(page, `start-foot-${n}-notice-${tag}`)
        // after Accept: the footer rests on the screen's bottom, less the column's padding
        await page.getByTestId('btn-notice-accept').tap()
        await expect(page.getByTestId('notice')).toHaveCount(0)
        l = await layout(page)
        expect({ top: l.top, bottom: l.bottom, listBottom: l.listBottom }, 'Accept moves neither the footer nor the careers').toEqual(under)
        expect(Math.abs(l.bottom - (l.viewport - l.pad)), `no dialog: the footer's bottom ${l.bottom} against ${l.viewport - l.pad}`).toBeLessThanOrEqual(1)
        // the saved careers stand under Quick start, and the three links under them
        const tops = await page.evaluate(() => ['btn-quick-start', 'careers-list', 'btn-how-to', 'btn-start-intro', 'btn-import-career']
          .map((id) => document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect() ?? null))
        const [quick, careers, ...links] = tops
        const above = n ? careers! : quick!
        if (n) expect(careers!.top, 'the careers under Quick start').toBeGreaterThanOrEqual(quick!.bottom)
        for (const link of links) expect(link!.top, 'the links under what stands above them').toBeGreaterThanOrEqual(above.bottom)
        await shot(page, `start-foot-${n}-${tag}`)
      })
    }

    test(`UI-811: with more careers than the screen holds, the dialog is centred, the footer and careers stand at the same place with it and after Accept, and the footer ends the page (${tag})`, async ({ page }) => {
      await startWith(page, 8)
      let l = await layout(page)
      expect(l.page, 'the page is taller than the screen').toBeGreaterThan(l.viewport)
      expectCentred(l, `${tag} notice`)
      const under = { top: l.top, bottom: l.bottom, listBottom: l.listBottom }
      await shot(page, `start-foot-8-notice-${tag}`)
      await page.getByTestId('btn-notice-accept').tap()
      await expect(page.getByTestId('notice')).toHaveCount(0)
      l = await layout(page)
      expect({ top: l.top, bottom: l.bottom, listBottom: l.listBottom }, 'Accept moves neither the footer nor the careers').toEqual(under)
      // at the page's foot: the list, the links, then the footer at most 48 px under them, ending the page
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
      l = await layout(page)
      expect(l.linksBottom, 'the links under the list').toBeGreaterThan(l.listBottom)
      expect(l.top - l.linksBottom, 'the gap over the footer').toBeGreaterThanOrEqual(0)
      expect(l.top - l.linksBottom, 'the gap over the footer').toBeLessThanOrEqual(48)
      expect(Math.abs(l.bottom - (l.page - l.pad)), 'the footer ends the page').toBeLessThanOrEqual(1)
      await shot(page, `start-foot-8-${tag}`)
    })
  })
}
