// The scroll rule (specs/game-ui-nav.tsv UI-206 to UI-210): a screen opened shows its top; Back shows the screen underneath where
// it was left; an action on the same screen keeps the place; the card closing leaves the screen under it at the same spot; an
// action whose result shows elsewhere on the screen brings it into view (a turn of the draft, the ticker while the other clubs
// pick, then the candidates' head). Seed e2e-1 at 390×844, one career from the draft. UI-211: on a 360 px Android phone at DPR 3
// every table's head cells start where their first row's cells start, and the draft's head stands over its first row as one row
// stands over the next.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { goKey, homeAfter, homeSettled, nextWindowDay, playMatchday, toNewCareer } from './flow.ts'
import { newChosenContext } from './context.ts'

const y = (p: Page) => p.evaluate(() => Math.round(scrollY))
/** Scrolls the window until `l` is in the middle of the viewport, as the user's thumb would; a tap scrolls its target itself. */
const centre = (l: Locator) => l.evaluate((e) => e.scrollIntoView({ block: 'center' }))
/**
 * Scrolls the window to the screen's foot with the wheel, a user's own scroll. Back's restore keeps the screen at the place it was
 * left for 1.5 s while it draws again and gives way to the user's input only, so a script's scrollTo there is put back. The pointer
 * stands on the page's left padding, off the news panel's name keys.
 */
const wheelToFoot = async (p: Page) => { await p.mouse.move(8, 700); await p.mouse.wheel(0, 4000) }
const candidates = (p: Page) => p.locator('[data-testid="draft-rows"] > li')

test.describe.serial('the scroll rule', () => {
  let page: Page

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
    await toNewCareer(page, 'e2e-1')
    await page.getByTestId('btn-start-career').tap()
    await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  })
  test.afterAll(async () => { await page.close() })

  test('UI-208: Auto-pick from the middle of the draft\'s list does not throw the screen to its foot: after the ticker has played the other clubs\' picks the candidates\' head is in view', async () => {
    test.setTimeout(240_000)
    await page.getByTestId('btn-play-draft').tap()
    const skip = page.getByTestId('btn-draft-skip')
    if (await skip.isVisible()) await skip.tap().catch(() => undefined)
    await expect(page.getByTestId('btn-auto-pick')).toBeEnabled({ timeout: 60_000 })
    await expect(candidates(page).nth(20)).toBeAttached()
    await centre(candidates(page).nth(11))
    expect(await y(page)).toBeGreaterThan(300)
    const title = await page.getByTestId('tt-500').locator('.tt-title').innerText()
    // Auto-pick is in the screen's foot, in view wherever the list is
    await page.getByTestId('btn-auto-pick').tap()
    await expect(page.getByTestId('tt-500').locator('.tt-title')).not.toHaveText(title, { timeout: 60_000 })
    await expect(page.getByTestId('btn-auto-pick')).toBeEnabled({ timeout: 60_000 })
    await page.keyboard.press('Escape')   // a legend's reveal, if Auto-pick took one
    await expect(page.getByTestId('draft-reveal')).toHaveCount(0)
    // the next round's candidates are drawn without the screen jumping to its foot; at the user's turn the candidates' head and
    // first three rows come into view, after the ticker did while the other clubs picked
    await expect.poll(() => page.evaluate(() => {
      const list = document.querySelector('[data-testid="draft-list"]')!.getBoundingClientRect()
      const third = document.querySelectorAll('[data-testid="draft-rows"] > li')[2].getBoundingClientRect()
      const free = innerHeight - (document.querySelector('[data-screen-foot]')?.getBoundingClientRect().height ?? 0)
      return list.top >= 0 && third.bottom <= free + 1
    }), { timeout: 5_000 }).toBe(true)
    expect(await y(page)).toBeLessThan(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight))
  })

  test('UI-206: a tab opens its screen at the top, whatever the scroll of the screen it leaves', async () => {
    await page.getByTestId('btn-auto-complete').tap()
    await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
    await page.getByTestId('tab-squad').tap()
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    expect(await y(page)).toBe(0)
    // the screen scrolled down first; centred again until it holds, since a slow runner may still be laying Squad out
    await expect(async () => { await centre(page.getByTestId('section-stands')); expect(await y(page)).toBeGreaterThan(500) }).toPass()
    await page.getByTestId('tab-market').tap()
    await expect(page.getByTestId('screen-market')).toBeVisible()
    await expect.poll(() => y(page)).toBe(0)
    await expect(async () => { await centre(page.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').nth(5)); expect(await y(page)).toBeGreaterThan(200) }).toPass()
    await page.getByTestId('tab-league').tap()
    await expect(page.getByTestId('screen-league')).toBeVisible()
    await expect.poll(() => y(page)).toBe(0)
  })

  test('UI-209: the card closing leaves Squad at the spot it was opened from, also after the card\'s legend page and Back', async () => {
    await page.getByTestId('tab-squad').tap()
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    const open = page.locator('[data-testid^="open-card-"]').nth(8)
    await centre(open)
    const at = await y(page)
    expect(at).toBeGreaterThan(300)
    await open.tap()
    await expect(page.getByTestId('card-name')).toBeVisible()
    await page.getByTestId('btn-card-close').tap()
    await expect(page.getByTestId('card-name')).toHaveCount(0)
    await expect.poll(() => y(page)).toBe(at)
    // the card's legend page opens at its top; its Back brings the card again over Squad at the same spot, and closing it keeps it
    await open.tap()
    await page.getByTestId('btn-card-legend').tap()
    await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
    await expect.poll(() => y(page)).toBe(0)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('card-name')).toBeVisible()
    await expect.poll(() => y(page)).toBe(at)
    await page.getByTestId('btn-card-close').tap()
    await expect(page.getByTestId('card-name')).toHaveCount(0)
    await expect.poll(() => y(page)).toBe(at)
  })

  test('UI-207: Back shows the Almanac where the user left it for a legend\'s page', async () => {
    await page.getByTestId('tab-home').tap()
    await page.getByTestId('btn-open-almanac').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    const row = page.locator('[data-testid^="legend-row-"]').nth(14)
    await centre(row)
    const at = await y(page)
    expect(at).toBeGreaterThan(300)
    await row.tap()
    await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
    await expect.poll(() => y(page)).toBe(0)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await expect.poll(() => y(page)).toBe(at)
  })

  test('UI-210: Next day tapped at the foot of Home brings the new issue of the news into view', async () => {
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    const phase = await page.getByTestId('home-phase').innerText()
    // the user scrolls to the foot at once after Back, while Home is still drawn again
    await wheelToFoot(page)
    await expect.poll(() => y(page)).toBeGreaterThan(200)
    await nextWindowDay(page)
    await expect(page.getByTestId('home-phase')).not.toHaveText(phase, { timeout: 60_000 })
    // the news' top is in the part of the viewport the screen's foot leaves free
    await expect.poll(() => page.locator('.home-news').evaluate((e) => {
      const top = e.getBoundingClientRect().top, foot = document.querySelector('[data-screen-foot]')!.getBoundingClientRect().top
      return top >= 0 && top < foot - 40
    })).toBe(true)
  })
})

// UI-211: on the phone (360 CSS px at DPR 3, Chromium's Android user agent, normal text) every table's head cell starts within 2 px
// of its first row's cell, on the draft, Tables, the Market's finances and a legend's page; the draft's head stands over its first
// row no further than one row stands over the next, plus 6 px.
const ANDROID = {
  viewport: { width: 360, height: 740 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
}
interface Head { head: string; worst: number; cells: number }
/** Every visible table head on the screen: the largest distance between the left edge of a head cell and its first row's cell. */
const heads = (p: Page): Promise<Head[]> => p.evaluate(() => {
  const vis = (e: Element) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 }
  const cellsOf = (e: Element) => [...e.children].filter(vis)
  const out: Head[] = []
  for (const head of document.querySelectorAll('.table-head, .club-head, .dt-head, thead')) {
    if (!vis(head)) continue
    let hc: Element[], rc: Element[]
    if (head.tagName === 'THEAD') {
      hc = [...head.querySelectorAll('th')].filter(vis)
      const row = head.parentElement!.querySelector('tbody tr')
      rc = row ? cellsOf(row) : []
    } else if (head.classList.contains('dt-head')) {
      hc = cellsOf(head.querySelector('.dt-cells')!)
      const row = document.querySelector('[data-testid="draft-rows"] > li .dt-cells')
      rc = row ? cellsOf(row) : []
    } else {
      const cls = head.classList[0], next = head.nextElementSibling
      const row = next && (next.classList.contains(cls) ? next : next.querySelector(`.${cls}`))
      hc = cellsOf(head); rc = row ? cellsOf(row) : []
    }
    if (!rc.length) continue
    const worst = Math.max(...hc.slice(0, rc.length).map((h, i) => Math.abs(rc[i].getBoundingClientRect().x - h.getBoundingClientRect().x)))
    out.push({ head: head.className || head.tagName, worst, cells: Math.min(hc.length, rc.length) })
  }
  return out
})
async function aligned(p: Page, screen: string, at?: Locator) {
  if (at) await centre(at)
  const found = await heads(p)
  expect(found.length, `${screen}: a table head is on the screen`).toBeGreaterThan(0)
  for (const h of found) {
    expect(h.cells, `${screen} ${h.head}: the head and the row have cells`).toBeGreaterThan(1)
    expect(h.worst, `${screen} ${h.head}: each head cell starts within 2 px of its first row's cell`).toBeLessThanOrEqual(2)
  }
}

test('UI-211: on a 360 px Android phone every table\'s head cells start within 2 px of their first row\'s cells, and the draft\'s head sits on its first row', async ({ browser }) => {
  test.setTimeout(300_000)
  const ctx = await newChosenContext(browser, ANDROID)
  const p = await ctx.newPage()
  await toNewCareer(p, 'e2e-1')
  await p.getByTestId('btn-start-career').tap()
  await expect(p.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await p.getByTestId('btn-play-draft').tap()
  const skip = p.getByTestId('btn-draft-skip')
  if (await skip.isVisible()) await skip.tap().catch(() => undefined)
  await expect(candidates(p).nth(1)).toBeVisible()
  await aligned(p, 'draft', p.getByTestId('draft-head'))
  // the draft's head: from its number labels to the first row's first line, no more than from a row's numbers to the next row
  const ink = (l: Locator) => l.evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return { top: b.top, bottom: b.bottom } })
  const [label, pos1, age1, pos2] = await Promise.all([ink(p.getByTestId('sort-age')), ink(candidates(p).nth(0).getByTestId('row-position').locator('[aria-hidden="true"]')),
    ink(candidates(p).nth(0).getByTestId('row-age')), ink(candidates(p).nth(1).getByTestId('row-position').locator('[aria-hidden="true"]'))])
  expect(pos1.top - label.bottom, 'the head over the first row').toBeLessThanOrEqual(pos2.top - age1.bottom + 6)
  await p.getByTestId('btn-auto-complete').tap()
  await expect(p.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  // the season's table shows once money has moved, so play to matchday 1 first
  await p.getByTestId('tab-home').tap()
  for (let n = 0; n < 40; n++) {
    await homeSettled(p, 60_000)
    if (await goKey(p, 'play-matchday').isVisible()) break
    await nextWindowDay(p)
  }
  await playMatchday(p)
  await homeAfter(p, 60_000)
  await p.getByTestId('tab-league').tap()
  await expect(p.getByTestId('screen-league')).toBeVisible()
  await aligned(p, 'Tables', p.locator('.table-head').first())
  await p.getByTestId('tab-market').tap()
  await p.getByTestId('tab-market-finances').tap()
  await expect(p.getByTestId('finances-table')).toBeVisible()
  await aligned(p, 'Market finances', p.locator('thead').first())
  await p.getByTestId('tab-squad').tap()
  await p.locator('[data-testid^="open-card-"]').first().tap()
  await expect(p.getByTestId('card-name')).toBeVisible()
  await p.getByTestId('btn-card-legend').tap()
  await expect(p.getByTestId('screen-almanac-legend')).toBeVisible()
  await aligned(p, 'legend page', p.locator('thead').first())
  await ctx.close()
})
