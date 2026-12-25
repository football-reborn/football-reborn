// The Accord's sale order in the decisions block (specs/game-ui-economy.tsv UI-192, WM-241; specs/game-ui-news.tsv UI-461). One
// career on seed g99-sale at 390×844, the suggested club. No plain path takes a club below −Cr 10.0M early (the user's budget only
// grows when he does nothing, scripts/g99-measure.ts), so the setup does it through the market: in the summer window a free agent
// is signed for one season at Cr 80.0M a season and released at once, which costs half of it (WM-88) and leaves the budget about
// −Cr 24.0M; the order comes after league matchday 4. The user picks the clone the Accord sells with two taps, within P6 at 390 px
// and on the tablet, and the Accord sells him when the window ends with the budget still below the line; still below, the club
// meets its next order 4 matchdays later. Next decision also stops before each match of the user's, so the flow runs it again at
// each of those stops as it does after a decision answered.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { answerDecisions, closeFilters, homeAfter, homeSettled, nextWindowDay, openFilters, openOwnSquad, runStarted, throughSummary, toHome } from './flow.ts'
import { expectWithinP6, measureTap, throttle, type Timing } from './p6.ts'
import { newChosenContext } from './context.ts'

const SEED = 'g99-sale'
const SEASON_WAGE_K = 80_000
const MATCH_MS = 600_000

let page: Page

const num = async (l: Locator, attr = 'data-k'): Promise<number> => Number(await l.getAttribute(attr))
const order = (p: Page) => p.locator('[data-testid="decision"][data-kind="sale-order"]')
/** "12.3M" or "850k" as k. */
const moneyK = (text: string): number => {
  const m = text.match(/(-?\d+(?:\.\d+)?)\s*([Mk])/)!
  return Number(m[1]) * (m[2] === 'M' ? 1000 : 1)
}

async function simulate(p: Page, target: 'next-window' | 'next-decision'): Promise<void> {
  await p.getByTestId('btn-simulate').tap()
  await p.getByTestId(`btn-simulate-${target}`).tap()
  await runStarted(p)
}

/**
 * the end of a Next decision run. A run that stops before a match of the user's lands on its pre-match, whose Result only plays it,
 * through its summary and the round's results; then the Home, Simulate enabled or the decisions waiting.
 */
async function afterRun(p: Page): Promise<void> {
  await expect(p.locator('[data-testid="screen-pre-match"], [data-testid="btn-simulate"]:enabled:not([data-held]), [data-testid="btn-decisions-waiting"]').first()).toBeVisible({ timeout: MATCH_MS })
  if (await p.getByTestId('screen-pre-match').isVisible()) {
    await p.getByTestId('btn-result-only').tap()
    await throughSummary(p, MATCH_MS)
  }
  await homeAfter(p, MATCH_MS)
}

/**
 * Market ▸ free agents: the first row not yet asked is offered one season at SEASON_WAGE_K and answers on the next window day;
 * a free agent with ambition who would not start refuses to talk (WM-97), so the next row is asked. The one who signs is
 * released from Squad.
 */
async function signAndRelease(p: Page): Promise<void> {
  await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('market-counters')).toBeVisible()
  const squad = await num(p.getByTestId('market-squad'), 'data-count')
  const asked: number[] = []
  let id = 0
  for (let n = 0; n < 5 && !id; n++) {
    await p.getByTestId('tab-market').tap()
    await openFilters(p, 'market')
    // the search's club filter went; Free agents is a switch beside Listed only
    const free = p.getByTestId('check-market-free')
    if (!(await free.isChecked())) await free.tap()
    await expect(free).toBeChecked()
    await closeFilters(p, 'market')
    // every row is a free agent once the filter has answered
    await expect(p.locator('[data-testid="market-list"] [data-testid="row-club"]')).toHaveCount(0)
    const rows = p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]')
    await expect(rows.first()).toBeVisible()
    const ids = (await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!))).map((t) => Number(t.replace('row-clone-', '')))
    const next = ids.find((x) => !asked.includes(x))!
    asked.push(next)
    await rows.and(p.getByTestId(`row-clone-${next}`)).tap()
    await p.getByTestId('btn-card-sign').tap()
    await expect(p.getByTestId('terms-sheet')).toBeVisible()
    await p.getByTestId('input-terms-wage').fill(String(SEASON_WAGE_K))
    await p.getByTestId('btn-terms-years-1').tap()
    await expect(p.getByTestId('btn-terms-offer')).toHaveAttribute('data-years', '1')
    await p.getByTestId('btn-terms-offer').tap()
    await expect(p.getByTestId('terms-sheet')).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
    // the next window day: the free agent answers
    await p.getByTestId('tab-home').tap()
    await homeSettled(p, 60_000)
    const day = await p.getByTestId('home-phase').innerText()
    await nextWindowDay(p)
    await expect(p.getByTestId('home-phase')).not.toHaveText(day, { timeout: 60_000 })
    await p.getByTestId('tab-market').tap()
    const signed = await expect(p.getByTestId('market-squad')).toHaveAttribute('data-count', String(squad + 1), { timeout: 15_000 }).then(() => true, () => false)
    if (signed) id = next
  }
  expect(id, `one of the free agents ${asked.join(', ')} signs`).toBeGreaterThan(0)
  // released at once: half of the season's wage
  await openOwnSquad(p)   // the user's Squad is the lineup, whose rows open the cards
  await p.getByTestId(`open-card-${id}`).tap()
  await p.getByTestId('btn-card-release').tap()
  await p.getByTestId('btn-release-confirm').tap()
  await expect(p.getByTestId('card-released')).toBeVisible()
  await p.getByTestId('btn-card-close').tap()
  await p.getByTestId('tab-market').tap()
  await expect.poll(() => num(p.getByTestId('market-budget'))).toBeLessThan(-10_000)
}

test.describe('the Accord\'s sale order', () => {
  test.describe.configure({ mode: 'serial' })
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(600_000)
    const context = await newChosenContext(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    page = await context.newPage()
    await toHome(page, SEED)
    await signAndRelease(page)
    await page.getByTestId('tab-home').tap()
    // Simulate to the next decision until the order: other decisions are answered the plain way, and the run stops before each
    // friendly and matchday of the user's (the friendlies left, matchdays 1 to 4), whose pre-match it lands on, where Result only
    // plays it before the run is started again; a bid can stop it on each window day after the first (20)
    for (let n = 0; n < 40; n++) {
      await afterRun(page)
      if (await order(page).count()) break
      await answerDecisions(page)
      await simulate(page, 'next-decision')
    }
    await expect(order(page)).toHaveCount(1)
  })
  test.afterAll(async () => { await page.context().close() })

  // Home's page 100 writes a new issue a row every 65 ms; a tap while it writes answers within P6, and a row written draws only
  // itself. The order's Home carries an issue of 93 rows on main at bf78b5a3, written again from its top on each visit to Home.
  test('UI-461: on Home while an issue of 90 rows or more is being written, a tap on Choose and a tap on a tab answer within P6, and a row written draws no row already written again', async ({}, info) => {
    test.setTimeout(300_000)
    test.info().annotations.push({ type: 'cpu-throttle', description: '4' })
    const news = page.getByTestId('tt-100')
    await news.getByTestId('tt-scroll').tap()
    await expect.poll(() => news.locator('.sr-only p').count(), { message: 'the issue\'s rows', timeout: 20_000 }).toBeGreaterThanOrEqual(90)
    const total = await news.locator('.sr-only p').count()
    /** The rows the writing has drawn so far. */
    const written = () => news.locator('.tt-grid > .tt-row-line').evaluateAll((els) => els.filter((e) => getComputedStyle(e).visibility === 'visible').length)
    // Home again: the issue is written again from its top
    await page.getByTestId('tab-league').tap()
    await expect(page.getByTestId('league-table')).toBeVisible()
    await page.getByTestId('tab-home').tap()
    await expect(news).toBeVisible()

    // every frame, each row drawn in the frame before is checked for a new render: React gives a host element new props each
    // time it renders it again (react-dom 19's commitHostUpdate), so a row whose props object changed was drawn again
    await page.evaluate(() => {
      const w = window as unknown as { __g16ao: { redrawn: number[]; added: number; on: boolean } }
      const seen = new WeakMap<Element, unknown>()
      const state = w.__g16ao = { redrawn: [] as number[], added: 0, on: true }
      const grid = document.querySelector('[data-testid="tt-100"] .tt-grid')!
      const propsOf = (e: Element) => { const k = Object.keys(e).find((x) => x.startsWith('__reactProps$')); return k ? (e as unknown as Record<string, unknown>)[k] : null }
      let drawn = new Set<Element>()
      const frame = () => {
        if (!state.on) return
        const rows = [...grid.children].filter((e) => e.classList.contains('tt-row-line'))
        for (const [i, e] of rows.entries()) if (drawn.has(e) && seen.get(e) !== propsOf(e)) state.redrawn.push(i)
        const now = new Set(rows.filter((e) => getComputedStyle(e).visibility === 'visible'))
        for (const e of now) if (!drawn.has(e)) state.added++
        drawn = now
        for (const e of rows) seen.set(e, propsOf(e))
        requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    })
    await expect.poll(() => page.evaluate(() => (window as unknown as { __g16ao: { added: number } }).__g16ao.added), { timeout: 60_000 }).toBeGreaterThanOrEqual(30)
    const check = await page.evaluate(() => { const w = window as unknown as { __g16ao: { redrawn: number[]; added: number; on: boolean } }; w.__g16ao.on = false; return w.__g16ao })
    expect(check.redrawn, `rows already written drawn again while ${check.added} rows were written`).toEqual([])

    // Choose while the page writes; leaving Home and coming back clears the pick
    const id = Number(await order(page).getByTestId('sale-candidate').first().getAttribute('data-clone'))
    const pick = page.getByTestId(`btn-forced-sale-${id}`)
    await pick.scrollIntoViewIfNeeded()
    await throttle(page)
    expect(await written(), 'the page is still being written').toBeLessThan(total)
    const choose = await measureTap(page, info, 'Choose while page 100 is written', pick, `[data-testid="btn-forced-sale-${id}"].btn-primary`)
    expect(await written(), 'the page is still being written').toBeLessThan(total)
    // a tab while the page writes
    const tab = await measureTap(page, info, 'Home → Tables while page 100 is written', page.getByTestId('tab-league'), '[data-testid="league-table"]')
    await throttle(page, 1)
    expectWithinP6(choose)
    expectWithinP6(tab)
    await page.getByTestId('tab-home').tap()
    await expect(order(page)).toHaveCount(1)
    await expect(pick).toHaveText(en['decision.sale-order.choose'])
  })

  test('UI-192: after 4 matchdays below −Cr 10.0M the decisions block lists the clones the Accord may sell by market value; Choose asks for a second tap at 390 px and on the tablet within P6; Confirm answers the order, the Accord sells that clone when the window ends below the line, and a club still below meets its next order', async ({}, info) => {
    test.setTimeout(MATCH_MS)
    test.info().annotations.push({ type: 'cpu-throttle', description: '4' })
    await expect(page.getByTestId('home-phase')).toContainText('Matchday 5')
    await expect(order(page)).toContainText(en['decision.sale-order'].replace(' {matchdays}', ''))
    await expect(order(page)).toContainText('4 matchdays')
    // the sale order waits, so Simulate to… is on and held; its sheet offers Season end alone
    await expect(page.getByTestId('btn-simulate')).toBeEnabled()
    await expect(page.getByTestId('btn-simulate')).toHaveAttribute('data-held', 'true')
    await page.getByTestId('btn-simulate').tap()
    await expect(page.getByTestId('dialog-simulate')).toBeVisible()
    await expect(page.getByTestId('simulate-held')).toHaveText(en['simulate.held'])
    await expect(page.getByTestId('btn-simulate-next-window')).toBeDisabled()
    await expect(page.getByTestId('btn-simulate-next-decision')).toBeDisabled()
    await expect(page.getByTestId('btn-simulate-season-end')).toBeEnabled()
    await expect(page.getByTestId('btn-simulate-season-end')).toBeFocused()
    await page.getByTestId('btn-simulate-close').tap()
    await expect(page.getByTestId('dialog-simulate')).toHaveCount(0)
    const rows = order(page).getByTestId('sale-candidate')
    expect(await rows.count()).toBeGreaterThanOrEqual(2)
    const values = (await rows.allInnerTexts()).map(moneyK)
    expect(values, 'by market value, highest first').toEqual([...values].sort((a, b) => b - a))
    const ids = await rows.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-clone'))))
    for (const id of ids) await expect(page.getByTestId(`btn-forced-sale-${id}`)).toHaveText(en['decision.sale-order.choose'])

    const timings: Timing[] = []
    const sizes = [{ width: 390, height: 844 }, { width: 1200, height: 790 }]
    for (const [i, size] of sizes.entries()) {
      await page.setViewportSize(size)
      const pick = page.getByTestId(`btn-forced-sale-${ids[i]}`)
      await pick.scrollIntoViewIfNeeded()
      await page.waitForTimeout(1000)
      await throttle(page)
      await page.waitForTimeout(500)
      timings.push(await measureTap(page, info, `Choose a clone to sell (${size.width} px)`, pick, `[data-testid="btn-forced-sale-${ids[i]}"].btn-primary`))
      await throttle(page, 1)
      await expect(pick).toHaveText(en['decision.sale-order.confirm'])
      // one pick at a time: the others still read Choose
      for (const id of ids.filter((x) => x !== ids[i])) await expect(page.getByTestId(`btn-forced-sale-${id}`)).toHaveText(en['decision.sale-order.choose'])
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `no horizontal scroll at ${size.width} px`).toBe(true)
    }
    for (const t of timings) expectWithinP6(t)

    // Choose and Confirm the cheapest clone, whose fee leaves the budget below the line: the order is answered and Simulate is back
    const chosen = ids[ids.length - 1]
    await page.getByTestId(`btn-forced-sale-${chosen}`).tap()
    await expect(page.getByTestId(`btn-forced-sale-${chosen}`)).toHaveText(en['decision.sale-order.confirm'])
    await page.getByTestId(`btn-forced-sale-${chosen}`).tap()
    await expect(order(page)).toHaveCount(0)
    // with the order answered Simulate to… is free again, and every target of its sheet is on
    await expect(page.locator('[data-testid="btn-simulate"]:enabled:not([data-held])')).toBeVisible()
    await page.getByTestId('btn-simulate').tap()
    for (const target of ['next-window', 'next-decision', 'season-end']) await expect(page.getByTestId(`btn-simulate-${target}`)).toBeEnabled()
    await page.getByTestId('btn-simulate-close').tap()
    // on: at matchday 8 the budget is still below the line and the Accord sells the chosen clone; still below, the club meets its
    // next order 4 matchdays later, where the simulation stops; each run lands on the pre-match of the user's next matchday, whose
    // Result only plays it
    for (let n = 0; n < 40; n++) {
      await simulate(page, 'next-decision')
      await afterRun(page)
      if (await order(page).count()) break
      await answerDecisions(page)
    }
    await expect(order(page)).toHaveCount(1)
    await expect(page.getByTestId('home-phase')).toContainText('Matchday 13')
    await expect(order(page).locator(`[data-clone="${chosen}"]`)).toHaveCount(0)
    await openOwnSquad(page)
    await expect(page.getByTestId(`pick-${chosen}`)).toHaveCount(0)
  })
})
