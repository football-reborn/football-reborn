// specs/game-ui-market.tsv UI-921: a position chosen in Market's Search lists the clones whose main position it is first, then the
// others by the band they play it at, each other row naming the position and its word, with a line over the list counting the two
// groups. One career on seed e2e-1 at the phone (360×780, DPR 3, touch), from Home after the draft. `G167_SHOTS` saves the RMF and
// LDM lists.
import { expect, test, type Page } from '@playwright/test'

import { PHONE } from './devices.ts'
import { closeFilters, homeOnSeed, openFilters } from './flow.ts'
import { shots } from './shots.ts'
import { newChosenContext } from './context.ts'

const BASE = process.env.GAME_URL ?? 'http://127.0.0.1:2101'
const list = (page: Page) => page.getByTestId('market-list')
const rowsOf = (page: Page) => list(page).locator('[data-testid^="row-clone-"]')

interface RowInfo { position: string; band: number | null; at: string | null }
async function rowInfos(page: Page): Promise<RowInfo[]> {
  return rowsOf(page).evaluateAll((els) => els.map((e) => {
    const at = e.querySelector('[data-testid="row-at"]')
    return {
      position: e.getAttribute('data-position') ?? '',
      band: at ? Number(at.getAttribute('data-band')) : null,
      at: at ? (at.querySelector('[aria-hidden="true"]')?.textContent ?? '').trim() : null,
    }
  }))
}
async function showMoreUntilOther(page: Page, position: string): Promise<RowInfo[]> {
  let infos = await rowInfos(page)
  for (let taps = 0; taps < 10 && !infos.some((r) => r.position !== position); taps++) {
    const more = page.getByTestId('btn-market-more')
    await expect(more).toBeVisible()
    const before = infos.length
    await more.tap()
    await expect.poll(async () => (await rowInfos(page)).length).toBeGreaterThan(before)
    infos = await rowInfos(page)
  }
  return infos
}

test('UI-921: a position chosen in Search lists its main-position clones first and names the position on every other row', async ({ browser }) => {
  test.setTimeout(300_000)
  const context = await newChosenContext(browser, { ...PHONE, baseURL: BASE })
  const page = await context.newPage()
  try {
    await homeOnSeed(page, 'e2e-1')
    await page.getByTestId('tab-market').tap()
    await expect(page.getByTestId('screen-market')).toBeVisible()
    await expect(page.getByTestId('market-search')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
    await expect(rowsOf(page).first()).toBeVisible({ timeout: 30_000 })
    await openFilters(page, 'market')
    const select = page.getByTestId('select-market-position')
    await expect(select.locator('option[value="RMF"]')).toBeAttached()

    // RMF: main-position rows first, then the others by band, each naming the position and its word
    await select.selectOption('RMF')
    await expect.poll(async () => {
      const rs = await rowInfos(page)
      return rs.length > 0 && rs.every((r) => (r.position === 'RMF' ? r.at === null : r.at?.startsWith('RMF:') === true))
    }, { timeout: 30_000 }).toBe(true)
    // close the sheet for Show more
    await closeFilters(page, 'market')
    const infos = await showMoreUntilOther(page, 'RMF')
    const firstOther = infos.findIndex((r) => r.position !== 'RMF')
    expect(firstOther).toBeGreaterThanOrEqual(0)
    expect(infos.slice(firstOther).some((r) => r.position === 'RMF')).toBe(false)
    for (const r of infos) {
      if (r.position === 'RMF') expect(r.at, 'a RMF row has no row-at').toBeNull()
      else {
        expect(r.at).toMatch(/^RMF: (Natural|Accomplished|Competent|Awkward)$/)
        expect(r.band).toBeGreaterThanOrEqual(1)
        expect(r.band).toBeLessThanOrEqual(4)
      }
    }
    const bands = infos.slice(firstOther).filter((r) => r.position !== 'RMF').map((r) => r.band!)
    for (let i = 1; i < bands.length; i++) expect(bands[i]).toBeLessThanOrEqual(bands[i - 1])
    const atCount = page.getByTestId('market-at-count')
    await expect(atCount).toBeVisible()
    const main = Number(await atCount.getAttribute('data-main')), other = Number(await atCount.getAttribute('data-other'))
    const count = Number(await page.getByTestId('market-count').getAttribute('data-count'))
    expect(main + other).toBe(count)
    await expect(atCount.locator('[aria-hidden="true"]')).toHaveText(`RMF: ${main} as main position, ${other} as another position`)
    await shots(page, 'search-position-rmf', atCount)

    // LDM: every drawn row names LDM, as its main position or on its line; the line and the rows stay inside the screen's width
    await openFilters(page, 'market')
    await select.selectOption('LDM')
    await expect.poll(async () => {
      const rs = await rowInfos(page)
      return rs.length > 0 && rs.every((r) => (r.position === 'LDM' ? r.at === null : r.at?.startsWith('LDM:') === true))
    }, { timeout: 30_000 }).toBe(true)
    await expect(atCount.locator('[aria-hidden="true"]')).toHaveText(/^LDM: \d+ as main position, \d+ as another position$/)
    const ldm = await rowInfos(page)
    for (const r of ldm) {
      if (r.position === 'LDM') expect(r.at).toBeNull()
      else expect(r.at).toMatch(/^LDM: (Natural|Accomplished|Competent|Awkward)$/)
    }
    const inside = await page.evaluate(() => {
      const vw = window.innerWidth
      const within = (el: Element) => { const b = el.getBoundingClientRect(); return b.left >= -0.5 && b.right <= vw + 0.5 }
      const line = document.querySelector('[data-testid="market-at-count"]')!
      const rows = [...document.querySelectorAll('[data-testid="market-list"] [data-testid^="row-clone-"]')]
      return {
        page: document.documentElement.scrollWidth <= vw,
        line: within(line) && line.scrollWidth <= line.clientWidth + 1,
        rows: rows.length > 0 && rows.every(within),
      }
    })
    expect(inside).toEqual({ page: true, line: true, rows: true })
    await closeFilters(page, 'market')
    await shots(page, 'search-position-ldm', atCount)

    // All positions: no mark and no line
    await openFilters(page, 'market')
    await select.selectOption('')
    await expect(select).toHaveValue('')
    await expect(atCount).toHaveCount(0)
    await expect(list(page).locator('[data-testid="row-at"]')).toHaveCount(0)
    await expect.poll(async () => {
      const rs = await rowInfos(page)
      return rs.length > 0 && rs.every((r) => r.at === null) && rs.some((r) => r.position !== 'LDM')
    }, { timeout: 30_000 }).toBe(true)
    await closeFilters(page, 'market')
  } finally {
    await context.close()
  }
})
