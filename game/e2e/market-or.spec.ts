// UI-327: Search's boxes combine with OR. A career on seed e2e-1 on an Android phone (360×780, DPR 3) on the summer window's first
// day: Search with Transfer-listed ticked alone, Free agents ticked alone, then both ticked.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { closeFilters, openFilters, toHome } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const ANDROID = {
  viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
}

/** Ticks or unticks a box of the availability group and waits for the list it answers. */
async function setBox(p: Page, id: 'check-market-listed' | 'check-market-free', on: boolean): Promise<void> {
  const count = p.getByTestId('market-count')
  const before = await count.getAttribute('data-count')
  await openFilters(p, 'market')
  const check = p.getByTestId(id)
  if ((await check.isChecked()) !== on) {
    await check.tap()
    await expect(check).toBeChecked({ checked: on })
    await expect(count).not.toHaveAttribute('data-count', before!)
  }
  // the sheet blocks the list, so close it before the next tap outside it
  await closeFilters(p, 'market')
}

const count = async (p: Page): Promise<number> => Number(await p.getByTestId('market-count').getAttribute('data-count'))

/** Every row of the list (more pages tapped in), as the clone id and whether the row names a club. */
async function rowsOf(p: Page): Promise<Map<number, boolean>> {
  const more = p.getByTestId('btn-market-more')
  for (let n = 0; n < 200 && (await more.isVisible()); n++) await more.tap()
  const found = await p.locator('[data-testid="market-list"]').evaluate((list) => [...list.querySelectorAll('[data-testid^="row-clone-"]')].map((r) => [
    Number(r.getAttribute('data-testid')!.replace('row-clone-', '')), r.querySelector('[data-testid="row-club"]') !== null] as const))
  const out = new Map<number, boolean>(found)
  return out
}

test.describe('Search\'s Transfer-listed and Free agents boxes on an Android phone at 360×780', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...ANDROID, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, SEED)
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-327: with both boxes ticked Search lists the transfer-listed clones and the free agents together', async () => {
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await expect(p.getByTestId('market-window')).toHaveAttribute('data-window', 'summer')
    await openFilters(p, 'market')
    await setBox(p, 'check-market-listed', true)
    const listed = await count(p)
    const listedRows = await rowsOf(p)
    await setBox(p, 'check-market-listed', false)
    await setBox(p, 'check-market-free', true)
    const free = await count(p)
    test.info().annotations.push({ type: 'counts', description: `listed ${listed}, free agents ${free}` })
    expect(listed).toBeGreaterThan(0)
    expect(free).toBeGreaterThan(0)
    await setBox(p, 'check-market-listed', true)
    expect(await count(p)).toBe(listed + free)
    // the availability group is one filter on the Filters key, whichever boxes are ticked
    await expect(p.getByTestId('market-filters-count')).toHaveText('1')
    const both = await rowsOf(p)
    expect(both.size).toBe(listed + free)
    // every row is a free agent (no club on the row) or one of the listed clones
    for (const [id, atClub] of both) expect(!atClub || listedRows.has(id), `clone ${id}`).toBe(true)
    // one box unticked gives back the other kind alone
    await setBox(p, 'check-market-free', false)
    expect(await count(p)).toBe(listed)
    await setBox(p, 'check-market-listed', false)
    await expect(p.getByTestId('market-filters-count')).toHaveCount(0)
    await openFilters(p, 'market')
    const panel = p.getByTestId('market-filters-panel')
    await expect(panel).toContainText(en['market.availability'])
    await expect(panel).toContainText(en['market.listed'])
    await expect(panel).toContainText(en['market.club.free'])
    await closeFilters(p, 'market')
  })
})
