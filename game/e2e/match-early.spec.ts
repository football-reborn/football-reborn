// the match page's keys before the match has arrived (game/pages/match/page.html in the game's frame): UI-460 a tap on
// Statistics, and on each other key of the page, while the game's match is held back from the page, stops nothing on an error; once
// the match arrives, Statistics opens the match's statistics. Seed e2e-1 at the phone, matchday 1's pre-match, the page staged by
// Home.
import { expect, test, type BrowserContext, type Frame, type Page } from '@playwright/test'

import { PHONE } from './devices.ts'
import { goKey, homeSettled, nextWindowDay, toHome } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const FRAME = '[data-testid="match-frame"]'

async function toMatchday(page: Page): Promise<void> {
  for (;;) {
    await homeSettled(page, 60_000)
    if (await goKey(page, 'play-matchday').isVisible()) return
    await nextWindowDay(page)
  }
}
const onPage = (page: Page) => page.frameLocator(FRAME)
async function pitch(page: Page): Promise<Frame> {
  const frame = await (await page.locator(FRAME).elementHandle())?.contentFrame()
  if (!frame) throw new Error('no match frame')
  return frame
}

test.describe.serial('the match page\'s keys before the match has arrived', () => {
  let ctx: BrowserContext, page: Page
  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(400_000) // a new career to matchday 1, through the summer window's friendlies
    ctx = await newChosenContext(browser, { ...PHONE, baseURL })
    page = await ctx.newPage()
    await toHome(page, SEED)
    await toMatchday(page)
  })
  test.afterAll(async () => { await ctx?.close() })

  test('UI-460: at the phone, with the match held back from the page, a tap on Statistics and on each other key of the page shows no error; once the match arrives, Statistics opens its statistics', async () => {
    test.setTimeout(180_000)
    await goKey(page, 'play-matchday').tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    // the page staged by Home, listening: what the game sends it is held back, and every error the page meets is counted
    await expect.poll(async () => (await page.locator(FRAME).count()) > 0 && (await pitch(page)).evaluate('typeof HOST === "object" && HOST.started === false'), { timeout: 60_000 }).toBe(true)
    const frame = await pitch(page)
    await frame.evaluate(`(() => {
      const take = HOST.take; window.__held = []; window.__errs = [];
      addEventListener('error', (e) => window.__errs.push(String(e.message)));
      addEventListener('unhandledrejection', (e) => window.__errs.push(String((e.reason && e.reason.message) || e.reason)));
      HOST.take = (d) => { window.__held.push(d) };
      window.__release = () => { HOST.take = take; for (const d of window.__held.splice(0)) take.call(HOST, d) };
    })()`)
    await goKey(page, 'watch').tap()
    await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
    await expect.poll(() => frame.evaluate('window.__held.some((d) => d.fr === "match")'), { timeout: 60_000, message: 'the game sent the match' }).toBe(true)
    expect(await frame.evaluate('T === null'), 'the page has no match yet').toBe(true)
    // each key of the page, then Statistics last
    const keys = ['[data-testid="tab-stats"]', '[data-testid="tab-commentary"]', '#play', '#prev', '#next', '#speed button[data-v="4"]', '#zone', '#full', '#full', '#snd', '#snd', '[data-testid="tab-stats"]']
    for (const k of keys) {
      const key = onPage(page).locator(k)
      if (await key.isVisible()) await key.tap({ timeout: 5_000 })
      else await key.evaluate((b) => (b as HTMLElement).click())
      await page.waitForTimeout(150)
    }
    expect(await frame.evaluate('window.__errs'), 'no error in the page before the match arrived').toEqual([])
    await expect(page.getByTestId('match-fault'), 'no error panel').toHaveCount(0)
    await frame.evaluate('window.__release()')
    await expect.poll(() => frame.evaluate('!!T && T.built > 0'), { timeout: 30_000 }).toBe(true)
    await expect(onPage(page).locator('[data-testid="tab-stats"]')).toHaveAttribute('aria-selected', 'true')
    await expect(onPage(page).locator('#statBox')).toBeVisible()
    await expect(onPage(page).locator('#statList li').first()).toBeVisible()
    expect(await frame.evaluate('window.__errs'), 'no error once the match arrived').toEqual([])
    await expect(page.getByTestId('match-fault'), 'no error panel').toHaveCount(0)
  })
})
