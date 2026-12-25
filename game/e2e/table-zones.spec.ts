// specs/game-ui-competitions.tsv UI-909: the league table colours the places that count and carries their legend above it.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { PHONE } from './devices.ts'
import { homeOnSeed, pickCompetition } from './flow.ts'
import { shots } from './shots.ts'
import { newChosenContext } from './context.ts'

const BASE = process.env.GAME_URL ?? 'http://127.0.0.1:2101'
const rowsOf = (page: Page) => page.locator('[data-testid^="table-row-"]')

interface RowState { position: number; zone: string | null; cls: string; bg: string; own: boolean }

async function tableState(page: Page): Promise<RowState[]> {
  return rowsOf(page).evaluateAll((els) => els.map((e) => ({
    position: Number(e.children[0]?.textContent ?? '0'), zone: e.getAttribute('data-zone'), cls: e.className,
    bg: getComputedStyle(e).backgroundColor, own: e.getAttribute('data-own') === 'true',
  })))
}

async function goDivision(page: Page, division: number): Promise<void> {
  await pickCompetition(page, `division-${division}`)
  await expect(page.getByTestId('tables-division')).toHaveAttribute('data-division', String(division))
  await expect(rowsOf(page)).toHaveCount(20)
}

async function checkRows(page: Page, expected: (string | null)[]): Promise<RowState[]> {
  const state = await tableState(page)
  expect(state.map((r) => r.position)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1))
  expect(state.map((r) => r.zone)).toEqual(expected)
  for (const r of state) {
    if (r.zone) expect(r.cls).toContain(`zone-row zone-${r.zone}`)
    else expect(r.cls).not.toContain('zone-row')
  }
  // every row's club name and figures stay inside the row
  const inside = await rowsOf(page).evaluateAll((els) => els.every((row) => {
    const r = row.getBoundingClientRect()
    return [...row.querySelectorAll('*')].every((k) => {
      const b = k.getBoundingClientRect()
      return b.left >= r.left - 1 && b.right <= r.right + 1 && b.top >= r.top - 1 && b.bottom <= r.bottom + 1
    }) && row.scrollWidth <= row.clientWidth + 1
  }))
  expect(inside).toBe(true)
  return state
}

function expectBackgrounds(state: RowState[], zones: string[]): void {
  const bg = (zone: string) => state.find((r) => r.zone === zone)!.bg
  const plain = (state.find((r) => r.zone === null && !r.own) ?? state.find((r) => r.zone === null))!
  expect(new Set([...zones.map(bg), plain.bg]).size).toBe(zones.length + 1)
}

async function checkLegend(page: Page, zones: { zone: string; places: string; text: string }[]): Promise<void> {
  const legend = page.getByTestId('table-legend')
  await expect(legend).toBeVisible()
  const items = legend.locator('li')
  await expect(items).toHaveCount(zones.length)
  for (let i = 0; i < zones.length; i++) {
    const li = items.nth(i), want = zones[i]
    await expect(li).toHaveAttribute('data-zone', want.zone)
    await expect(li).toContainText(want.places)
    await expect(li).toContainText(want.text)
    const swatch = li.locator('.zone-swatch')
    await expect(swatch).toHaveAttribute('aria-hidden', 'true')
    const box = await swatch.boundingBox()
    expect(box?.width).toBeGreaterThanOrEqual(11.5)
    expect(box?.width).toBeLessThanOrEqual(12.5)
    expect(box?.height).toBeGreaterThanOrEqual(11.5)
    expect(box?.height).toBeLessThanOrEqual(12.5)
  }
  const headBox = await page.getByTestId('league-table').locator('li').first().boundingBox()
  const legendBox = await legend.boundingBox()
  expect(headBox).not.toBeNull()
  expect(legendBox).not.toBeNull()
  expect(legendBox!.y + legendBox!.height).toBeLessThanOrEqual(headBox!.y + 0.5)
  const inside = await legend.evaluate((el) => {
    const vw = window.innerWidth
    const ok = (b: DOMRect) => b.left >= -0.5 && b.right <= vw + 0.5
    return {
      legend: ok(el.getBoundingClientRect()) && el.scrollWidth <= el.clientWidth + 1,
      items: [...el.querySelectorAll('li')].every((li) => ok(li.getBoundingClientRect()) && li.scrollWidth <= li.clientWidth + 1),
      page: document.documentElement.scrollWidth <= vw,
    }
  })
  expect(inside).toEqual({ legend: true, items: true, page: true })
}

test('UI-909: the league table colours its cup, promotion, relegation and exit places, with a legend above the table\'s head that lists each zone\'s places', async ({ browser }) => {
  test.setTimeout(300_000)
  const context = await newChosenContext(browser, { ...PHONE, baseURL: BASE })
  const page = await context.newPage()
  try {
    await homeOnSeed(page, 'e2e-1')
    await page.getByTestId('tab-league').tap()
    await expect(page.getByTestId('league-table')).toBeVisible()
    await expect(rowsOf(page)).toHaveCount(20)
    const own = Number(await page.getByTestId('tables-division').getAttribute('data-division'))
    const prima = own % 2 === 0 ? own : own - 1, secunda = prima + 1
    // Liga Prima: Calix Victorum 1–2 green, Calix Bellatorum 3–4 yellow, relegation 18–20 red
    await goDivision(page, prima)
    const primaZones = Array.from({ length: 20 }, (_, i) => {
      const p = i + 1
      return p <= 2 ? 'victorum' : p <= 4 ? 'bellatorum' : p >= 18 ? 'relegation' : null
    })
    const primaState = await checkRows(page, primaZones)
    expectBackgrounds(primaState, ['victorum', 'bellatorum', 'relegation'])
    await checkLegend(page, [
      { zone: 'victorum', places: '1–2', text: en['news.cup.continental-0'] },
      { zone: 'bellatorum', places: '3–4', text: en['news.cup.continental-1'] },
      { zone: 'relegation', places: '18–20', text: en['league.zone.relegation'] },
    ])
    await shots(page, 'table-prima', page.getByTestId('table-legend'))
    // Liga Secunda: promotion 1–3 green, leaving the world 18–20 red
    await goDivision(page, secunda)
    const secundaZones = Array.from({ length: 20 }, (_, i) => {
      const p = i + 1
      return p <= 3 ? 'promotion' : p >= 18 ? 'leaves' : null
    })
    const secundaState = await checkRows(page, secundaZones)
    expectBackgrounds(secundaState, ['promotion', 'leaves'])
    await checkLegend(page, [
      { zone: 'promotion', places: '1–3', text: en['league.zone.promotion'] },
      { zone: 'leaves', places: '18–20', text: en['season.mark.leaves'] },
    ])
    await shots(page, 'table-secunda', rowsOf(page).first())
  } finally {
    await context.close()
  }
})
