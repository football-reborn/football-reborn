// Finances and Contracts (specs/game-ui-economy.tsv UI-080…UI-085 and UI-187, WM-43, WM-87, WM-98, WM-100…WM-108, WM-239). One
// career on seed e2e-1 at 390×844, the suggested club: the Market's Finances pane on summer day 1, a renewal agreed from Contracts,
// the balance that adds up, the shirt sponsor's line and contract, the first home matchday's tickets and wages, and the pane's P6
// at 390 px and on the tablet.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { contractEnd, formatMoney } from '../src/i18n/t.ts'
import { goKey, homeAfter, homeSettled, labelsInRows, nextWindowDay, openOwnSquad, playMatchday, throughSummary, toHome } from './flow.ts'
import { expectWithinP6, measureTap, throttle, type Timing } from './p6.ts'
import { newChosenContext } from './context.ts'
import { buildSponsors } from './sponsors-list.ts'

const SEED = 'e2e-1'
const IN = ['mediaEqualK', 'mediaPopularityK', 'mediaMeritK', 'ticketsK', 'cupsK', 'sponsorK', 'commercialK', 'feesInK']
const OUT = ['runningK', 'wagesK', 'feesOutK', 'releaseK']

let page: Page

const num = async (l: Locator, attr = 'data-k'): Promise<number> => Number(await l.getAttribute(attr))
const line = (p: Page, k: string) => p.getByTestId(`finances-${k}`)

/** Market ▸ Finances, its pane and Contracts on screen. Before money has moved the table is an empty line, so the pane is drawn when
 * its still free shows. */
async function toFinances(p: Page): Promise<void> {
  await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  await p.getByTestId('tab-market-finances').tap()
  await expect(p.getByTestId('finances-wage-room')).toBeVisible()
  await expect(p.getByTestId('contract-row').first()).toBeVisible()
}

/** plays to the next matchday and plays it when no money has moved yet, so the season's table shows. Leaves the Finances pane on
 * screen. */
async function ensureTable(p: Page): Promise<void> {
  await toFinances(p)
  if (!(await p.getByTestId('finances-empty').count())) return
  await p.getByTestId('tab-home').tap()
  for (let n = 0; n < 40; n++) {
    await homeSettled(p, 60_000)
    if (await goKey(p, 'play-matchday').isVisible()) break
    await nextWindowDay(p)
  }
  await playMatchday(p)
  await homeAfter(p, 60_000)
  await toFinances(p)
  await expect(p.getByTestId('finances-table')).toBeVisible()
}

/** Home's Next window day, the day's decisions answered the plain way before and after. */
async function nextDay(p: Page): Promise<void> {
  await p.getByTestId('tab-home').tap()
  await homeSettled(p, 60_000)
  const day = await p.getByTestId('home-phase').innerText()
  await nextWindowDay(p)
  await expect(p.getByTestId('home-phase')).not.toHaveText(day, { timeout: 60_000 })
}

test.describe('Finances and Contracts in season 1', () => {
  test.describe.configure({ mode: 'serial' })
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    page = await context.newPage()
    await toHome(page, SEED)
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-080: Contracts lists the squad\'s contracts ending this season or next, the shortest contract first, with the wage a season; a clone in his last season shows his demand; a name opens his card with Renew contract', async () => {
    const squad = (await openOwnSquad(page)).length   // every clone of the club is a row of the lineup's lists
    await toFinances(page)
    const season = Number(await page.getByTestId('finances-contracts-table').getAttribute('data-season'))
    const rows = page.getByTestId('finances-contracts').getByTestId('contract-row')
    await expect.poll(() => rows.count(), { timeout: 10_000 }).toBeGreaterThan(0)   // the table draws its first rows, then the page
    expect(await rows.count(), 'only the contracts ending this season or next').toBeLessThanOrEqual(squad)
    const until = (await rows.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-until') ?? '99999'))))
    expect(until).toEqual([...until].sort((a, b) => a - b))
    for (const u of until) expect(u, 'a contract ending this season or next').toBeLessThanOrEqual(season + 1)
    // the draft's table, in the engine's order until a head is tapped: the five values under the heads, no label on a row
    const head = page.getByTestId('contracts-head')
    for (const k of ['position', 'name', 'age', 'technical', 'physical', 'mental', 'tactical', 'goalkeeping']) await expect(head.getByTestId(`sort-${k}`)).toHaveAttribute('aria-pressed', 'false')
    expect(await labelsInRows(rows, ['technical', 'physical', 'mental', 'tactical'].map((c) => en[`cat.short.${c}` as keyof typeof en]))).toEqual([])
    await expect(rows.first().getByTestId('row-cat-technical')).toHaveText(/^\d\.\d$/)
    for (const r of await rows.all()) {
      // the last season and the wage a season, named once in the head (UI-258)
      const until = await r.getAttribute('data-until')
      if (until) await expect(r.getByTestId('contract-until')).toHaveText(contractEnd(Number(until), season))
      await expect(r.getByTestId('contract-demand')).toHaveCount((await r.getAttribute('data-last-season')) === 'true' ? 1 : 0)
    }
    const last = page.locator('[data-testid="contract-row"][data-last-season="true"]').first()
    await expect(last).toBeVisible()
    const id = (await last.getAttribute('data-clone'))!
    await last.getByTestId('btn-decision-card').tap()
    await expect(page.getByTestId('dialog-card')).toHaveAttribute('data-clone', id)
    await expect(page.getByTestId('btn-card-renew')).toBeVisible()
    await page.getByTestId('btn-card-close').tap()
    await expect(page.getByTestId('dialog-card')).toHaveCount(0)
  })

  test('UI-081: a renewal agreed at the demand from the card: his new last season leaves Finances Contracts when it runs past next season, else the list shows it with no demand; his card shows the new last season', async () => {
    const last = page.locator('[data-testid="contract-row"][data-last-season="true"]').first()
    const id = (await last.getAttribute('data-clone'))!
    const until = await num(last, 'data-until')
    await last.getByTestId('btn-decision-card').tap()
    await page.getByTestId('btn-card-renew').tap()
    const years = await num(page.getByTestId('terms-demand'), 'data-years')
    await page.getByTestId('btn-terms-offer').tap()
    await expect(page.getByTestId('terms-sheet')).toHaveCount(0)
    await page.getByTestId('btn-card-close').tap()
    await nextDay(page)
    await toFinances(page)
    const season = Number(await page.getByTestId('finances-contracts-table').getAttribute('data-season'))
    const row = page.locator(`[data-testid="contract-row"][data-clone="${id}"]`)
    if (until + years <= season + 1) {
      await expect(row).toHaveAttribute('data-until', String(until + years))
      await expect(row).toHaveAttribute('data-last-season', 'false')
      await expect(row.getByTestId('contract-demand')).toHaveCount(0)
    } else {
      await expect(row, 'a contract ending past next season leaves the list').toHaveCount(0)
      await openOwnSquad(page)
      await page.getByTestId(`open-card-${id}`).scrollIntoViewIfNeeded()
      await page.getByTestId(`open-card-${id}`).tap()
      await expect(page.getByTestId('dialog-card')).toHaveAttribute('data-clone', id)
      await page.getByTestId('tab-contract').tap()
      await expect(page.getByTestId('card-until')).toHaveText(contractEnd(until + years))
      await page.getByTestId('btn-card-close').tap()
    }
  })

  test('UI-083: a played home matchday raises this season\'s tickets and wages lines of Finances', async () => {
    test.setTimeout(300_000)
    await page.getByTestId('tab-home').tap()
    for (;;) {
      await homeSettled(page, 60_000)
      if (await goKey(page, 'play-matchday').isVisible()) break
      await nextWindowDay(page)
    }
    for (let n = 0; n < 3; n++) {
      await toFinances(page)
      // before the first matchday no money has moved and the table is not drawn
      const none = await page.getByTestId('finances-empty').count() > 0
      const tickets = none ? 0 : await num(line(page, 'ticketsK')), wages = none ? 0 : await num(line(page, 'wagesK'))
      await page.getByTestId('tab-home').tap()
      await homeSettled(page, 60_000)
      await playMatchday(page)
      await expect(page.locator('[data-testid="btn-simulate"]:enabled:not([data-held])')).toBeVisible({ timeout: 120_000 })
      await page.getByTestId('btn-open-result').tap()
      await expect(page.getByTestId('result-own')).toBeVisible({ timeout: 60_000 })
      const home = await page.getByTestId('result-attendance').isVisible()
      await throughSummary(page)
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await toFinances(page)
      await expect.poll(() => num(line(page, 'wagesK'))).toBeGreaterThan(wages)
      if (!home) { expect(await num(line(page, 'ticketsK'))).toBe(tickets); continue }
      await expect.poll(() => num(line(page, 'ticketsK'))).toBeGreaterThan(tickets)
      return
    }
    throw new Error('no home matchday in the first three')
  })

  test('UI-082: Finances shows each source of revenue and each cost, and the opening budget plus the money in minus the money out is the budget', async () => {
    await ensureTable(page)
    for (const k of [...IN, ...OUT]) await expect(line(page, k)).toContainText(en[`finances.${k}` as keyof typeof en])
    const sum = async (ks: string[]) => { let a = 0; for (const k of ks) a += await num(line(page, k)); return a }
    // the opening budget is the table's first row, the budget now its closing row and the Market counter's
    const opening = await num(line(page, 'opening-row'))
    const budget = await num(page.getByTestId('market-budget'))
    expect(await num(line(page, 'in'))).toBe(await sum(IN))
    expect(await num(line(page, 'out'))).toBe(await sum(OUT))
    expect(opening + (await sum(IN)) - (await sum(OUT))).toBe(budget)
    expect(await num(page.getByTestId('finances-change'))).toBe(budget - opening)
    expect(await num(line(page, 'closing'))).toBe(budget)
    await expect(page.getByTestId('finances-table').locator('tr').last()).toHaveAttribute('data-testid', 'finances-change')
  })

  test('UI-084: in season 1 Finances shows no last-season figures, the wage budget and what is still free; the wage budget is the wage bill plus what is still free', async () => {
    await ensureTable(page)
    // no last season's column until there is a last season
    await expect(page.getByTestId('finances-table').locator('thead th')).toHaveCount(2)
    for (const k of [...IN, ...OUT, 'in', 'out', 'closing']) expect(await line(page, k).getAttribute('data-last')).toBeNull()
    await expect(page.getByTestId('finances-wage-budget')).toBeVisible()
    await expect(page.getByTestId('finances-wage-room')).toBeVisible()
    expect(Number.isInteger(await num(page.getByTestId('finances-wage-budget')))).toBe(true)
    expect(Number.isInteger(await num(page.getByTestId('finances-wage-room')))).toBe(true)
    expect(await num(page.getByTestId('finances-wage-budget'))).toBe((await num(page.getByTestId('finances-wage-bill'))) + (await num(page.getByTestId('finances-wage-room'))))
    // the club's popularity in stars (P7)
    const pop = page.getByTestId('finances-popularity')
    await expect(pop).toHaveText(/^\d\.\d$/)
    const v = Number(await pop.innerText())
    expect(v >= 0.5 && v <= 7).toBe(true)
    await expect(pop).toHaveAttribute('aria-label', new RegExp(`${en['finances.popularity']} .*7`))
  })

  test('UI-085: the Finances pane answers within 100 ms and shows within 200 ms at 4× CPU throttling, at 390 px and on the tablet', async ({}, info) => {
    test.info().annotations.push({ type: 'cpu-throttle', description: '4' })
    const timings: Timing[] = []
    for (const size of [{ width: 390, height: 844 }, { width: 1200, height: 790 }]) {
      await page.setViewportSize(size)
      await page.getByTestId('tab-market').tap()
      await page.getByTestId('tab-market-search').tap()
      await expect(page.getByTestId('market-search')).toBeVisible()
      await page.waitForTimeout(2000)
      await throttle(page)
      await page.waitForTimeout(500)
      timings.push(await measureTap(page, info, `Market → Finances (${size.width} px)`, page.getByTestId('tab-market-finances'), '[data-testid="finances-wage-room"]'))
      await throttle(page, 1)
    }
    await page.setViewportSize({ width: 390, height: 844 })
    for (const t of timings) expectWithinP6(t)
  })

  test('UI-187: Finances shows the shirt sponsor line in the money in and the sponsor\'s contract under the club\'s figures, at 390 px and on the tablet, within P6 at 4× CPU throttling', async ({}, info) => {
    test.info().annotations.push({ type: 'cpu-throttle', description: '4' })
    await ensureTable(page)
    const timings: Timing[] = []
    for (const size of [{ width: 390, height: 844 }, { width: 1200, height: 790 }]) {
      await page.setViewportSize(size)
      await page.getByTestId('tab-market').tap()
      await page.getByTestId('tab-market-search').tap()
      await expect(page.getByTestId('market-search')).toBeVisible()
      await page.waitForTimeout(2000)
      await throttle(page)
      await page.waitForTimeout(500)
      timings.push(await measureTap(page, info, `Market → Finances, the sponsor (${size.width} px)`, page.getByTestId('tab-market-finances'), '[data-testid="finances-sponsor"]'))
      await throttle(page, 1)
      // the line in the money in, counted in the total in
      await expect(line(page, 'sponsorK')).toContainText(en['finances.sponsorK'])
      expect(await num(line(page, 'in'))).toBe(await (async () => { let a = 0; for (const k of IN) a += await num(line(page, k)); return a })())
      // the contract: one of the 48 sponsors, its fee a season, its last season from 1 to 3
      const sponsor = page.getByTestId('finances-sponsor')
      const brand = await num(sponsor, 'data-brand')
      expect(brand).toBeGreaterThanOrEqual(0)
      expect(brand).toBeLessThan(48)
      // the name the build's own list gives the brand (the website's list is not read from the test's origin)
      const list = buildSponsors()
      await expect(sponsor).toHaveAttribute('data-name', list.sponsors.find((e) => e.slot === brand)!.name)
      await expect(sponsor).toBeVisible()
      const fee = page.getByTestId('finances-sponsor-fee')
      expect(await num(fee)).toBeGreaterThan(0)
      await expect(fee).toHaveText(formatMoney(await num(fee)))
      await expect(page.getByText(en['finances.sponsor-fee'])).toBeVisible()
      const until = page.getByTestId('finances-sponsor-until')
      const season = await num(until, 'data-season')
      expect(season).toBeGreaterThanOrEqual(1)
      expect(season).toBeLessThanOrEqual(3)
      await expect(until).toHaveText(en['finances.sponsor-season'].replace('{season}', String(season)))
      // no horizontal page scroll
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    }
    await page.setViewportSize({ width: 390, height: 844 })
    for (const t of timings) expectWithinP6(t)
  })
})
