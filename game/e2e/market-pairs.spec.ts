// UI-329, no pair of Search's filters that always gives 0 clones: on an Android phone (360×780, DPR 3) on the summer window's first
// day of seed e2e-1, the Position select offers only the chosen chip's positions and goes back to "All positions" when the chip
// leaves it, and Youngest and Oldest never offer a range that is empty.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { closeFilters, openFilters, toHome } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const ANDROID = {
  viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
}

const optionsOf = (p: Page, id: string): Promise<string[]> =>
  p.getByTestId(id).evaluate((s) => [...(s as HTMLSelectElement).options].map((o) => o.value))
const count = async (p: Page): Promise<number> => Number(await p.getByTestId('market-count').getAttribute('data-count'))

test.describe('Search\'s filters offer only choices that can match, on an Android phone at 360×780', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...ANDROID, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, SEED)
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-329: the Position select follows the role chip and Oldest and Youngest never cross', async () => {
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await expect(p.getByTestId('market-window')).toHaveAttribute('data-window', 'summer')
    // the role chips stand outside the sheet, so tap the chip before opening it the goalkeeper chip: the select offers "All
    // positions" and GK only
    await p.getByTestId('btn-market-role-P').tap()
    await openFilters(p, 'market')
    await expect.poll(() => optionsOf(p, 'select-market-position')).toEqual(['', 'GK'])
    await expect(p.getByTestId('select-market-position').locator('option').first()).toHaveText(en['squad.position.all'])
    // with every role, every position; CDF selected, then the midfielders' chip: the select is back to "All positions" and the list is not empty
    await closeFilters(p, 'market')
    await p.getByTestId('btn-market-role-all').tap()
    await openFilters(p, 'market')
    await expect.poll(async () => (await optionsOf(p, 'select-market-position')).length).toBe(18)
    await p.getByTestId('select-market-position').selectOption('CDF')
    await expect(p.getByTestId('select-market-position')).toHaveValue('CDF')
    await closeFilters(p, 'market')
    await p.getByTestId('btn-market-role-M').tap()
    await openFilters(p, 'market')
    await expect(p.getByTestId('select-market-position')).toHaveValue('')
    await expect.poll(() => count(p)).toBeGreaterThan(0)
    expect(await optionsOf(p, 'select-market-position')).not.toContain('CDF')
    expect(await optionsOf(p, 'select-market-position')).toContain('CMF')
    await closeFilters(p, 'market')
    await p.getByTestId('btn-market-role-all').tap()
    await openFilters(p, 'market')
    // Youngest 25: Oldest offers no age under 25
    await p.getByTestId('select-market-min-age').selectOption('25')
    await expect(p.getByTestId('select-market-min-age')).toHaveValue('25')
    await expect.poll(async () => (await optionsOf(p, 'select-market-max-age')).filter((v) => v !== '' && Number(v) < 25)).toEqual([])
    expect(await optionsOf(p, 'select-market-max-age')).toContain('')
    expect(await optionsOf(p, 'select-market-max-age')).toContain('25')
    await expect.poll(() => count(p)).toBeGreaterThan(0)
    // the reverse: Oldest 25 with Youngest back to any age: Youngest offers no age over 25
    await p.getByTestId('select-market-min-age').selectOption('')
    await p.getByTestId('select-market-max-age').selectOption('25')
    await expect(p.getByTestId('select-market-max-age')).toHaveValue('25')
    await expect.poll(async () => (await optionsOf(p, 'select-market-min-age')).filter((v) => v !== '' && Number(v) > 25)).toEqual([])
    expect(await optionsOf(p, 'select-market-min-age')).toContain('')
    expect(await optionsOf(p, 'select-market-min-age')).toContain('25')
    expect(await optionsOf(p, 'select-market-min-age')).toContain('16')
    await expect.poll(() => count(p)).toBeGreaterThan(0)
    await closeFilters(p, 'market')
  })
})
