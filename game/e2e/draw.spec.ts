// The world draw (specs/game-ui.tsv UI-103, UI-104): no New draw, no page that only says what will be drawn, a Redraw key while a
// list plays and after, a tap that completes a page, a panel of one height that fills the viewport and scrolls inside itself
// following the newest row, and no flash of a division's whole list before it plays; the taps inside P6 at 390 and 1400 px.
import { expect, test, type Page } from '@playwright/test'

import { expectWithinP6, measureTap, throttle } from './p6.ts'
import { openSeed, toDraw } from './flow.ts'

const SEED = 'g13g-draw'
const WIDTHS: [number, number][] = [[360, 520], [390, 844], [1400, 860]]

/** The panel's box, the page's vertical scroll and the panel's scroll state. */
const panel = (page: Page) => page.evaluate(() => {
  const term = document.querySelector<HTMLElement>('.terminal')!.getBoundingClientRect()
  const s = document.querySelector<HTMLElement>('[data-testid="tt-scroll"]')!
  const doc = document.documentElement
  return {
    top: Math.round(term.top), bottom: Math.round(term.bottom), view: innerHeight, pageScrolls: doc.scrollHeight > doc.clientHeight + 1,
    scrollTop: s.scrollTop, overflow: s.scrollHeight - s.clientHeight,
    atEnd: s.scrollTop + s.clientHeight >= s.scrollHeight - 4,
  }
})
const clubRows = (page: Page) => page.locator('.tt-grid .tt-row-line').filter({ hasText: /^\s+\d+ \S/ })

test('UI-103: the draw has no New draw and no index pages, keeps one panel height, scrolls inside it and plays each list from empty', async ({ page }) => {
  test.setTimeout(240_000)
  for (const [width, height] of WIDTHS) {
    await page.setViewportSize({ width, height })
    await openSeed(page, SEED)
    await toDraw(page)
    // New draw is on page 200; the Redraw keys are on the blocs' pages
    await expect(page.getByTestId('btn-new-draw')).toBeVisible()
    await expect(page.getByTestId('btn-redraw')).toHaveCount(0)
    const first = await panel(page)
    expect(first.pageScrolls, `${width}: the page does not scroll`).toBe(false)
    expect(first.bottom, `${width}: the panel ends inside the viewport`).toBeLessThanOrEqual(first.view)
    // Continue goes straight to the bloc's Liga Prima, which starts empty and plays
    await page.getByTestId('btn-tt-continue').click()
    await expect(page.getByTestId('draw-page-201')).toBeVisible()
    await expect(page.getByTestId('tt-201')).not.toContainText('TO DRAW')
    // the Redraw key is there while the list still plays
    await expect(page.getByTestId('btn-redraw')).toBeVisible()
    await expect(page.getByTestId('btn-new-draw')).toHaveCount(0)
    expect(await clubRows(page).count()).toBeLessThan(20)
    const heights = new Set<string>()
    for (let i = 0; i < 12; i++) {
      const p = await panel(page)
      heights.add(`${p.top}-${p.bottom}`)
      expect(p.pageScrolls).toBe(false)
      // while rows come in, the panel shows the newest one
      if (p.overflow > 0) expect(p.atEnd, `${width}: following the newest row`).toBe(true)
      await page.waitForTimeout(300)
    }
    await expect(clubRows(page)).toHaveCount(20, { timeout: 10_000 })
    heights.add(Object.values(await panel(page)).slice(0, 2).join('-'))
    expect([...heights], `${width}: one panel height on pages 200 and 201`).toEqual([`${first.top}-${first.bottom}`])
    // the Redraw key names the bloc
    await expect(page.getByTestId('btn-redraw')).toHaveText(/Redraw Mare Nostrum/i)
    // Continue to the Liga Secunda: in the frame the page changes no club of the Liga Prima is drawn
    const atOnce = await page.evaluate(() => new Promise<number>((resolve) => {
      document.querySelector<HTMLElement>('[data-testid="btn-tt-continue"]')!.click()
      const count = () => [...document.querySelectorAll('.tt-grid .tt-row-line')].filter((r) => /^\s+\d+ \S/.test(r.textContent ?? '')).length
      requestAnimationFrame(() => resolve(count()))
    }))
    expect(atOnce, `${width}: the Liga Secunda starts with at most one club`).toBeLessThanOrEqual(1)
    // scrolled up by hand, the panel stops following the newest row
    if (height < 700) {
      await expect.poll(async () => (await panel(page)).overflow, { timeout: 10_000 }).toBeGreaterThan(0)
      await page.locator('[data-testid="tt-scroll"]').evaluate((s) => { s.scrollTop = 0; s.dispatchEvent(new Event('scroll')) })
      await page.waitForTimeout(700)
      expect((await panel(page)).scrollTop, `${width}: stays where the user left it`).toBe(0)
    }
    // a tap anywhere on the panel, below its rows too, shows the whole list at once
    await page.getByTestId('btn-tt-continue').click()
    await expect(page.getByTestId('draw-page-202')).toBeVisible()
    const box = (await page.getByTestId('tt-scroll').boundingBox())!
    await page.mouse.click(box.x + box.width / 2, box.y + box.height - 8)
    await expect(clubRows(page)).toHaveCount(20, { timeout: 1_000 })
  }
})

test('UI-104: the draw\'s taps are inside P6 at 4× CPU throttling at 390 and 1400 px', async ({ page }, info) => {
  test.setTimeout(180_000)
  for (const [width, height] of [[390, 844], [1400, 860]]) {
    await page.setViewportSize({ width, height })
    await openSeed(page, SEED)
    await toDraw(page)
    await throttle(page)
    expectWithinP6(await measureTap(page, info, `${width}: page 200 → page 201`, page.getByTestId('btn-tt-continue'), '[data-testid="draw-page-201"]'))
    await expect(page.getByTestId('btn-redraw')).toBeVisible({ timeout: 20_000 })
    expectWithinP6(await measureTap(page, info, `${width}: Redraw`, page.getByTestId('btn-redraw'), '[data-testid="draw-page-201"]'))
    await expect(page.getByTestId('btn-redraw')).toBeVisible({ timeout: 20_000 })
    expectWithinP6(await measureTap(page, info, `${width}: Draw all → page 300`, page.getByTestId('btn-draw-all'), '[data-testid^="row-club-"]'))
    await throttle(page, 1)
  }
})
