// The news panel grows with its rows and the page scrolls (specs/game-ui-news.tsv UI-240…UI-242). On the phone (360×780 CSS px at
// DPR 3, Chromium's Android user agent, touch), Home after matchday 1 with page 100 written (the result, the round's other results
// and the table, more rows than the viewport): a swipe on the panel moves the page, its scroll box holds every row with no scroll
// of its own, and the panel's frame ends below its last row. The swipes are real touch input through the DevTools protocol
// (Input.dispatchTouchEvent: a touchStart, moves 16 ms apart, a still hold that leaves no fling, a touchEnd), which Chromium turns
// into a scroll gesture as it does a finger's. Headless Chromium has no pull-to-refresh, so UI-241 reads the CSS that stops it on
// Android, which UI-169 also checks.
import { expect, test, type BrowserContext, type CDPSession, type Page } from '@playwright/test'

import { goKey, homeSettled, nextWindowDay, playMatchday, toNewCareer } from './flow.ts'
import { swipe } from './swipe.ts'
import { newChosenContext } from './context.ts'

const PHONE = {
  viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
}

const pageY = (p: Page) => p.evaluate(() => Math.round(scrollY))
const panel = (p: Page) => p.getByTestId('tt-100').getByTestId('tt-scroll')

/** Waits until the page has not moved for 300 ms, a gesture's scroll settled. */
async function settled(p: Page): Promise<void> {
  let last = -1
  await expect.poll(async () => {
    const now = await pageY(p)
    const same = now === last
    last = now
    return same
  }, { intervals: [300] }).toBe(true)
}

/** Where a finger lands on the panel: the middle of the part of it the viewport shows above the screen's foot, checked to hit it. */
async function landing(p: Page): Promise<{ x: number; y: number }> {
  const at = await panel(p).evaluate((e) => {
    const r = e.getBoundingClientRect()
    const foot = document.querySelector('[data-screen-foot]')?.getBoundingClientRect().top ?? innerHeight
    const top = Math.max(r.top, 0), bottom = Math.min(r.bottom, foot, innerHeight)
    const x = Math.round(r.left + r.width / 2), y = Math.round((top + bottom) / 2)
    return { x, y, hit: e.contains(document.elementFromPoint(x, y)) }
  })
  expect(at.hit, `the finger lands on the panel at ${at.x},${at.y}`).toBe(true)
  return { x: at.x, y: at.y }
}

test.describe.serial('the news panel and the page on the phone', () => {
  let context: BrowserContext
  let page: Page
  let cdp: CDPSession

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    context = await newChosenContext(browser, PHONE)
    page = await context.newPage()
    await toNewCareer(page, 'e2e-1')
    await page.getByTestId('btn-start-career').tap()
    await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
    await page.getByTestId('btn-auto-complete').tap()
    await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
    // the window's days to matchday 1, then matchday 1 played: page 100 leads with its result and the table
    for (;;) {
      await homeSettled(page, 60_000)
      if (await goKey(page, 'play-matchday').isVisible()) break
      await nextWindowDay(page)
    }
    await playMatchday(page)
    await expect(page.locator('[data-testid="btn-simulate"]:enabled:not([data-held])')).toBeVisible({ timeout: 120_000 })
    // a tap on page 100 writes the rows still to come at once
    await panel(page).tap()
    await expect(page.getByTestId('tt-100').locator('.tt-wait'), 'no row waits after a tap on the page').toHaveCount(0)
    cdp = await context.newCDPSession(page)
    // the panel grows with its rows and the page has room below it
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeGreaterThan(200)
  })
  test.afterAll(async () => { await context.close() })

  test('UI-242: with page 100 written whole, the panel holds every row with no scroll of its own and its frame ends below its last row', async () => {
    await page.evaluate(() => scrollTo(0, 0))
    await settled(page)
    const m = await panel(page).evaluate((e) => {
      const glass = e.closest('.glass')
      const rows = [...e.querySelectorAll('.tt-grid .tt-row-line')]
      const last = rows[rows.length - 1]
      return {
        scroll: e.scrollHeight - e.clientHeight,
        rows: rows.length,
        frameBelowLast: glass && last ? glass.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom : null,
      }
    })
    expect(m.scroll, 'the panel scroll box holds every row with no scroll of its own').toBeLessThanOrEqual(1)
    expect(m.rows, 'the panel has rows').toBeGreaterThan(0)
    expect(m.frameBelowLast, 'the panel has a frame and a last row').not.toBeNull()
    expect(m.frameBelowLast!, 'the panel frame ends below its last row').toBeGreaterThanOrEqual(-0.5)
  })

  test('UI-240: with the page at its top, a swipe up on the panel moves the page down', async () => {
    await page.evaluate(() => scrollTo(0, 0))
    await settled(page)
    const { x, y } = await landing(page)
    await swipe(cdp, x, y, 0, -150)
    await settled(page)
    expect(await pageY(page), 'the page moved down').toBeGreaterThan(80)
  })

  test('UI-241: with the page scrolled down, a swipe down on the panel moves the page up; html and body refuse the pull-to-refresh', async () => {
    // the page scrolled down until the panel's top is 60 px above the viewport's, the panel filling the screen under the finger
    await page.evaluate(() => {
      const top = document.querySelector('[data-testid="tt-100"] [data-testid="tt-scroll"]')!.getBoundingClientRect().top + scrollY
      scrollTo(0, Math.round(top) + 60)
    })
    await settled(page)
    const before = await pageY(page)
    expect(before, 'the page has room to move up').toBeGreaterThan(80)
    const { x, y } = await landing(page)
    await swipe(cdp, x, y, 0, 150)
    await settled(page)
    expect(before - (await pageY(page)), 'the page moved up').toBeGreaterThan(80)
    const css = await page.evaluate(() => {
      const s = getComputedStyle(document.querySelector('[data-testid="tt-100"] [data-testid="tt-scroll"]')!)
      return {
        html: getComputedStyle(document.documentElement).overscrollBehaviorY, body: getComputedStyle(document.body).overscrollBehaviorY,
        panelY: s.overscrollBehaviorY, panelX: s.overscrollBehaviorX,
      }
    })
    expect(css).toEqual({ html: 'none', body: 'none', panelY: 'auto', panelX: 'contain' })
  })
})
