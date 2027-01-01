// The filter panels fold away on a phone (specs/game-ui-market.tsv UI-204, UI-205): below the desktop width another club's Squad's
// position and sort fold behind a Filters button with the count set and a one-line summary; the role chips stay above it; what is
// set in the panel stays set when it closes. The Market's filters open in a sheet at every width, from its Filters key beside the
// Name field. Seed e2e-1, a new career after Auto-complete, at 390×844 and then 1200×790.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { closeFilters, openFilters, toNewCareer } from './flow.ts'

const y = (p: Page) => p.evaluate(() => Math.round(scrollY))
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

test.describe.serial('the folded filter panels', () => {
  let page: Page

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
    await toNewCareer(page, 'e2e-1')
    await page.getByTestId('btn-start-career').tap()
    await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
    await page.getByTestId('btn-auto-complete').tap()
    await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  })
  test.afterAll(async () => { await page.close() })

  test('UI-204: at 390 px the Market shows its first result without scrolling; the filters open in a sheet from the Filters key at every width, and a filter set there stays set when the sheet closes', async () => {
    await page.getByTestId('tab-market').tap()
    const first = page.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').first()
    await expect(first).toBeVisible()
    expect(await y(page)).toBe(0)
    // the first result stands whole above the tab bar
    const row = (await first.boundingBox())!, tabs = (await page.getByTestId('tab-home').boundingBox())!
    expect(row.y + row.height).toBeLessThanOrEqual(tabs.y)
    // the chips stay out; the panel is folded behind the button, which says nothing is set
    await expect(page.getByTestId('btn-market-role-D')).toBeVisible()
    await expect(page.getByTestId('btn-market-filters')).toBeVisible()
    await expect(page.getByTestId('market-filters-panel')).toBeHidden()
    // no "None set" line, no count while nothing is set
    await expect(page.getByTestId('market-filters-summary')).toHaveCount(0)
    await expect(page.getByTestId('market-filters-count')).toHaveCount(0)
    // open it, set the oldest age: the count and the sheet's done key follow, the list answers, the scroll stays
    const toggle = page.getByTestId('btn-market-filters')
    await toggle.tap()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByTestId('market-filters-sheet')).toBeVisible()
    await expect(page.getByTestId('select-market-max-age')).toBeVisible()
    expect(await y(page)).toBe(0)
    const count = page.getByTestId('market-count')
    const before = await count.getAttribute('data-count')
    await page.getByTestId('select-market-max-age').selectOption('21')
    await expect(count).not.toHaveAttribute('data-count', before!)
    await expect(page.getByTestId('market-filters-count')).toHaveText('1')
    // open, the summary is hidden and the sheet's done key names the clones it shows
    await expect(page.getByTestId('market-filters-summary')).toHaveCount(0)
    const n = Number(await count.getAttribute('data-count'))
    await expect(page.getByTestId('btn-market-filters-done')).toHaveText(n === 1 ? en['market.filters-show.one'] : fill(en['market.filters-show.other'], { count: n }))
    // closed, the filter holds: the summary, the count, the rows and the select when it opens again
    const at = await y(page)
    await closeFilters(page, 'market')
    await expect(page.getByTestId('market-filters-sheet')).toHaveCount(0)
    expect(await y(page)).toBe(at)
    await expect(page.getByTestId('market-filters-summary')).toHaveText('Age 21 or younger')
    const ages = await page.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-age'))))
    expect(ages.length).toBeGreaterThan(0)
    expect(Math.max(...ages)).toBeLessThanOrEqual(21)
    await openFilters(page, 'market')
    await expect(page.getByTestId('select-market-max-age')).toHaveValue('21')
    // Reset in the sheet clears the panel's filters and keeps the role chosen on the chips
    await closeFilters(page, 'market')
    await page.getByTestId('btn-market-role-D').tap()
    await openFilters(page, 'market')
    await page.getByTestId('btn-market-filters-reset').tap()
    // the sheet's count says nothing is set, the summary showing only while it is closed
    await expect(page.getByTestId('market-filters-count')).toHaveCount(0)
    await expect(page.getByTestId('select-market-max-age')).toHaveValue('')
    await expect(page.getByTestId('btn-market-role-D')).toHaveAttribute('aria-pressed', 'true')
    await closeFilters(page, 'market')
    await page.getByTestId('btn-market-role-all').tap()
    // from the desktop width the Filters key still opens the sheet; the panel stays hidden until it is tapped
    await page.setViewportSize({ width: 1200, height: 790 })
    await expect(page.getByTestId('btn-market-filters')).toBeVisible()
    await expect(page.getByTestId('market-filters-panel')).toBeHidden()
    await openFilters(page, 'market')
    await expect(page.getByTestId('check-market-free')).toBeVisible()
    await closeFilters(page, 'market')
    await page.setViewportSize({ width: 390, height: 844 })
  })

  test('UI-205: another club\'s Squad folds its position the same way, the position named in the summary; its sort is on the table\'s heads', async () => {
    // the user's own Squad is his lineup, with no filters; the next opponent's Squad, from Home, keeps the list and its filters
    await page.getByTestId('tab-home').tap()
    await page.getByTestId('btn-opponent-squad').tap()
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    await expect(page.getByTestId('squad-filters-panel')).toBeHidden()
    await expect(page.getByTestId('btn-role-all')).toBeVisible()
    await page.getByTestId('btn-squad-filters').tap()
    await expect(page.getByTestId('select-sort')).toHaveCount(0)
    await page.getByTestId('select-position').selectOption('CMF')
    // the summary names the position once the panel folds
    await expect(page.getByTestId('squad-filters-summary')).toHaveCount(0)
    await page.getByTestId('btn-squad-filters').tap()
    await expect(page.getByTestId('squad-filters-panel')).toBeHidden()
    await expect(page.getByTestId('squad-filters-summary').locator('[aria-hidden="true"]')).toHaveText('CMF')
    await expect(page.getByTestId('squad-filters-count')).toHaveText('1')
    await page.getByTestId('btn-squad-filters-reset').tap()
    await expect(page.getByTestId('squad-filters-summary')).toHaveText(en['filters.none'])
  })
})
