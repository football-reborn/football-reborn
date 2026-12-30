// specs/game-ui-nav.tsv UI-813, UI-814, UI-3460: back from a card's legend page in the Almanac, the Market shows its search as the user left
// it: the role chip, the panel's filters, the Name field, the sort, the panel unfolded, the rows drawn with Show more and the
// scroll; another club's Squad keeps its sort, its panel and its scroll the same way. The search starts plain again in a career
// resumed from Start. Seed e2e-1 at the phone size, one career from the draft. Each part is checked on its own; E2E_RED=1 marks
// the run as expected to fail.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { PHONE } from './devices.ts'
import { closeFilters, openFilters, toNewCareer } from './flow.ts'

const RED = process.env.E2E_RED === '1'
const soft = expect.configure({ soft: true })
const y = (p: Page) => p.evaluate(() => Math.round(scrollY))
const centre = (l: Locator) => l.evaluate((e) => e.scrollIntoView({ block: 'center' }))
const rowIds = (list: Locator) => list.locator('[data-testid^="row-clone-"]').evaluateAll((es) => es.map((e) => e.getAttribute('data-testid')))

/** The card of `row` opened, its legend page in the Almanac, that page's Back (the card again) and the card closed. */
async function throughAlmanac(page: Page, row: Locator): Promise<void> {
  await row.tap()
  await expect(page.getByTestId('card-name')).toBeVisible()
  await page.getByTestId('btn-card-legend').tap()
  await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
  await page.getByTestId('btn-back').tap()
  await expect(page.getByTestId('card-name')).toBeVisible()
  await page.getByTestId('btn-card-close').tap()
  await expect(page.getByTestId('card-name')).toHaveCount(0)
}

test.describe.serial('a list keeps its search across the Almanac', () => {
  let page: Page

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    page = await browser.newPage(PHONE)
    await toNewCareer(page, 'e2e-1')
    await page.getByTestId('btn-start-career').tap()
    await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
    await page.getByTestId('btn-auto-complete').tap()
    await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  })
  test.afterAll(async () => { await page.close() })

  test('UI-813: back from a card\'s legend page, the Market shows the search as it was left: filters, name, sort, panel, rows drawn and scroll; a resumed career starts it plain', async () => {
    test.fail(RED, 'RED: the run on code without the kept market')
    test.setTimeout(240_000)
    await page.getByTestId('tab-market').tap()
    await expect(page.getByTestId('screen-market')).toBeVisible()
    const list = page.getByTestId('market-list')
    await expect(list.locator('[data-testid^="row-clone-"]').first()).toBeVisible({ timeout: 30_000 })
    // the search: defenders, a name holding "a", 20 or older, by age, the panel open, a second page drawn, scrolled into it
    await page.getByTestId('btn-market-role-D').tap()
    await page.getByTestId('input-market-name').fill('a')
    await openFilters(page, 'market')
    await expect(page.getByTestId('select-market-min-age').locator('option[value="20"]')).toBeAttached()
    await page.getByTestId('select-market-min-age').selectOption('20')
    await expect(page.getByTestId('select-market-min-age')).toHaveValue('20')
    // the sheet covers the list, so close it for the sort, Show more and the scroll
    await closeFilters(page, 'market')
    // the rows of the search read: the select shows its value before the worker's answer lands (fr-ci run 49220374888)
    await expect(page.getByTestId('market-search')).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    await page.getByTestId('market-head').getByTestId('sort-age').tap()
    await expect(page.getByTestId('market-head')).toHaveAttribute('data-sort', 'age')
    await expect(list.locator('[data-testid^="row-clone-"]')).toHaveCount(20)
    await page.getByTestId('btn-market-more').tap()
    await expect(list.locator('[data-testid^="row-clone-"]')).toHaveCount(40)
    const row = list.locator('[data-testid^="row-clone-"]').nth(30)
    await centre(row)
    const at = await y(page)
    expect(at).toBeGreaterThan(1000)
    const ids = await rowIds(list)
    await throughAlmanac(page, row)
    // each part on its own, so the run names every part lost
    expect.soft(await page.getByTestId('btn-market-role-D').getAttribute('aria-pressed'), 'the role chip').toBe('true')
    // the sheet closed, its summary names the minimum age
    expect.soft(await page.getByTestId('market-filters-summary').textContent(), 'the panel\'s minimum age').toBe('Age 20 or older')
    expect.soft(await page.getByTestId('input-market-name').inputValue(), 'the Name field').toBe('a')
    expect.soft(await page.getByTestId('tab-market-search').getAttribute('aria-selected'), 'the pane').toBe('true')
    // the filters stand in a sheet that closes before a row's card opens, and it stays closed
    expect.soft(await page.getByTestId('market-filters').getAttribute('data-open'), 'the filter sheet closed').toBe('false')
    expect.soft(await page.getByTestId('market-head').getAttribute('data-sort'), 'the sort').toBe('age')
    await soft.poll(() => rowIds(list), { message: 'the rows drawn, in their order', timeout: 5_000 }).toEqual(ids)
    await soft.poll(() => y(page), { message: 'the scroll', timeout: 5_000 }).toBe(at)
    expect(test.info().errors, 'the parts of the search lost').toEqual([])
    // a career resumed from Start: the search starts plain
    await closeFilters(page, 'market')
    await page.getByTestId('tab-home').tap()
    await page.getByTestId('btn-to-start').tap()
    const resume = page.locator('[data-testid^="btn-resume-"]').first()
    await expect(resume).toBeVisible({ timeout: 30_000 })
    await resume.tap()
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    await page.getByTestId('tab-market').tap()
    await expect(list.locator('[data-testid^="row-clone-"]').first()).toBeVisible({ timeout: 30_000 })
    await expect(page.getByTestId('btn-market-role-all')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('input-market-name')).toHaveValue('')
    await expect(page.getByTestId('market-head')).toHaveAttribute('data-sort', '')
    await expect(page.getByTestId('market-filters')).toHaveAttribute('data-open', 'false')
    await expect(list.locator('[data-testid^="row-clone-"]')).toHaveCount(20)
  })

  test('UI-3460: the club on a card opens its squad and Back returns to the card; over that squad the club is plain text', async () => {
    await page.getByTestId('tab-market').tap()
    const row = page.getByTestId('market-list').locator('[data-testid^="row-clone-"]').first()
    await expect(row).toBeVisible({ timeout: 30_000 })
    await row.tap()
    const link = page.getByTestId('btn-card-club')
    await expect(link).toBeVisible()
    const name = (await page.getByTestId('card-name').textContent())!, club = (await link.textContent())!
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await link.tap()
    await expect(page.getByTestId('screen-squad').locator('h1')).toHaveText(club)
    await expect(page.getByTestId('card-name')).toHaveCount(0)
    await page.getByTestId('screen-squad').locator('[data-testid^="row-clone-"]').first().tap()
    await expect(page.getByTestId('card-sub')).toContainText(club)
    await expect(link).toHaveCount(0)
    await page.getByTestId('btn-card-close').tap()
    await expect(page.getByTestId('card-name')).toHaveCount(0)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-market')).toBeVisible()
    await expect(page.getByTestId('card-name')).toHaveText(name)
    await page.getByTestId('btn-card-close').tap()
    await expect(page.getByTestId('card-name')).toHaveCount(0)
  })

  test('UI-814: back from a card\'s legend page, another club\'s Squad shows its list as it was left: sort, panel and scroll', async () => {
    test.fail(RED, 'RED: the run on code without the kept market')
    test.setTimeout(120_000)
    await page.getByTestId('tab-league').tap()
    await page.getByTestId('league-table').locator('li.table-row[data-own="false"] [data-testid^="btn-club-squad-"]').first().tap()
    const list = page.getByTestId('squad-list')
    await expect(list.locator('[data-testid^="row-clone-"]').first()).toBeVisible({ timeout: 30_000 })
    await page.getByTestId('squad-head').getByTestId('sort-age').tap()
    await expect(page.getByTestId('squad-head')).toHaveAttribute('data-sort', 'age')
    await openFilters(page, 'squad')
    const row = list.locator('[data-testid^="row-clone-"]').nth(14)
    await centre(row)
    const at = await y(page)
    expect(at).toBeGreaterThan(300)
    const ids = await rowIds(list)
    await throughAlmanac(page, row)
    expect.soft(await page.getByTestId('squad-head').getAttribute('data-sort'), 'the sort').toBe('age')
    expect.soft(await page.getByTestId('squad-filters').getAttribute('data-open'), 'the filter panel unfolded').toBe('true')
    await soft.poll(() => rowIds(list), { message: 'the rows, in their order', timeout: 5_000 }).toEqual(ids)
    await soft.poll(() => y(page), { message: 'the scroll', timeout: 5_000 }).toBe(at)
    expect(test.info().errors, 'the parts of the list lost').toEqual([])
  })
})
