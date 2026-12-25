// (specs/game-ui-tables-almanac.tsv UI-3030…UI-3037): Tables picks its competition through one selector and its sheet at the phone,
// the rail and the sections staying at the MatePad in landscape; the zone legend above the table; Season complete's media shares
// table in two columns at the phone; the Almanac's one row of four tabs under two captions and its count; Tactics' formation groups
// each under its caption. `G286K_SHOTS=<folder>` saves each screen there.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { formatCount, formatMoney } from '../src/i18n/t.ts'
import { coachKnowing } from './coaches.ts'
import { PHONE } from './devices.ts'
import { homeOnSeed, resumeSave } from './flow.ts'
import { seasonSaves } from './season-saves.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const BASE = process.env.GAME_URL ?? 'http://127.0.0.1:2101'
const PHONE_SIZE = { width: 360, height: 780 }
const TABLET = { width: 1200, height: 673 }
const SHOTS = process.env.G286K_SHOTS ?? ''

let shotsMade = false
async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return
  if (!shotsMade) {
    fs.mkdirSync(SHOTS, { recursive: true })
    shotsMade = true
  }
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
}

async function sized(page: Page, size: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(size)
  await page.waitForTimeout(300)
}

type Box = { x: number; y: number; width: number; height: number }

async function box(l: Locator): Promise<Box> {
  const b = await l.boundingBox()
  expect(b, 'box').not.toBeNull()
  return b!
}

async function inside(page: Page, l: Locator, label: string): Promise<void> {
  const vp = page.viewportSize()
  expect(vp, 'viewport').not.toBeNull()
  const b = await box(l)
  expect(b.x, `${label}: left inside the viewport`).toBeGreaterThanOrEqual(-0.5)
  expect(b.x + b.width, `${label}: right inside the viewport`).toBeLessThanOrEqual(vp!.width + 0.5)
}

/** The number of lines the element's contents stand on: distinct rounded tops of the text nodes' rects, within 2 px one line. */
async function oneLine(locator: Locator): Promise<number> {
  return locator.evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const tops: number[] = []
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim()) continue
      const range = document.createRange()
      range.selectNodeContents(n)
      for (const r of range.getClientRects()) if (r.width > 0) tops.push(Math.round(r.top))
    }
    tops.sort((a, b) => a - b)
    const lines: number[] = []
    for (const top of tops) if (lines.length === 0 || top - lines[lines.length - 1] > 2) lines.push(top)
    return lines.length
  })
}

async function openAlmanac(page: Page): Promise<void> {
  await page.getByTestId('btn-open-almanac').tap()
  await expect(page.getByTestId('screen-almanac')).toBeVisible()
}

async function checkAlmanacTabs(page: Page): Promise<void> {
  const screen = page.getByTestId('screen-almanac')
  const tablists = screen.locator('[role="tablist"]:visible')
  await expect(tablists).toHaveCount(1)
  await expect(tablists.first()).toHaveAttribute('data-testid', 'almanac-tabs')
  const tabs = page.getByTestId('almanac-tabs').getByRole('tab')
  await expect(tabs).toHaveCount(4)
  expect(await tabs.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).toEqual([
    'legends-filter-players', 'legends-filter-coaches', 'world-filter-players', 'world-filter-coaches',
  ])
  await expect(tabs).toHaveText(['Players', 'Coaches', 'Players', 'Coaches'])
  const capLegends = page.getByTestId('almanac-caption-legends')
  const capWorld = page.getByTestId('almanac-caption-world')
  await expect(capLegends).toHaveText('Legends')
  await expect(capWorld).toHaveText('This career')
  const legendsFirst = page.getByTestId('legends-filter-players')
  const legendsLast = page.getByTestId('legends-filter-coaches')
  const worldFirst = page.getByTestId('world-filter-players')
  const worldLast = page.getByTestId('world-filter-coaches')
  for (const [caption, first, last, label] of [
    [capLegends, legendsFirst, legendsLast, 'legends'],
    [capWorld, worldFirst, worldLast, 'world'],
  ] as const) {
    const c = await box(caption)
    const a = await box(first)
    const b = await box(last)
    expect(c.y + c.height, `${label} caption bottom above the first tab`).toBeLessThanOrEqual(a.y + 0.5)
    expect(c.x, `${label} caption left over the first tab`).toBeGreaterThanOrEqual(a.x - 0.5)
    expect(c.x + c.width, `${label} caption right over the last tab`).toBeLessThanOrEqual(b.x + b.width + 0.5)
  }
  await expect(legendsFirst).toHaveAttribute('aria-selected', 'true')
  const tops: number[] = []
  for (let i = 0; i < 4; i++) {
    const tab = tabs.nth(i)
    const b = await box(tab)
    expect(b.height, `tab ${i} height`).toBeGreaterThanOrEqual(44)
    await inside(page, tab, `almanac tab ${i}`)
    expect(await oneLine(tab), `tab ${i} on one line`).toBe(1)
    const fits = await tab.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
    expect(fits, `tab ${i} fits its width`).toBe(true)
    tops.push(b.y)
  }
  expect(Math.max(...tops) - Math.min(...tops), 'the four tab tops align').toBeLessThanOrEqual(1)
  const count = page.getByTestId('almanac-count')
  const totalOf = async (): Promise<number> => Number((await count.getAttribute('data-total')) ?? NaN)
  await expect.poll(totalOf, { timeout: 60_000 }).toBeGreaterThanOrEqual(1000)
  const n = Number(await count.getAttribute('data-total'))
  expect(n, 'the legends total').toBeGreaterThanOrEqual(1000)
  await expect(count).toHaveText(`Showing 50 of ${formatCount(n)} players`)
}

async function checkFormationGroups(page: Page): Promise<void> {
  const formations = page.getByTestId('formations')
  await expect(formations).toBeVisible()
  const preferred = page.getByTestId('formations-preferred')
  const known = page.getByTestId('formations-known')
  const other = page.getByTestId('formations-other')
  await expect(preferred).toBeVisible()
  await expect(known).toBeVisible()
  await expect(other).toBeVisible()
  expect(await formations.locator('[data-testid^="btn-formation-"]').count(), 'formation buttons').toBeGreaterThanOrEqual(2)
  const otherCaption = page.getByTestId('formations-other-caption')
  await expect(otherCaption).toBeVisible()
  await expect(otherCaption).toHaveText(en['tactics.formation.other'])
  const groups: { name: string; group: Locator; caption: Locator; select: boolean }[] = [
    { name: 'preferred', group: preferred, caption: preferred.locator(':scope > span').first(), select: false },
    { name: 'known', group: known, caption: known.locator(':scope > span').first(), select: false },
    { name: 'other', group: other, caption: otherCaption, select: true },
  ]
  for (const { name, group, caption, select } of groups) {
    await expect(caption).toBeVisible()
    const cb = await box(caption)
    const controls = select ? [group.getByTestId('select-formation')] : await group.locator('button').all()
    expect(controls.length, `${name} controls`).toBeGreaterThan(0)
    for (const control of controls) {
      await expect(control).toBeVisible()
      const b = await box(control)
      expect(b.y, `${name}: control under its caption`).toBeGreaterThanOrEqual(cb.y + cb.height - 0.5)
    }
  }
  const lastBtn = formations.locator('[data-testid^="btn-formation-"]').last()
  const lastBox = await box(lastBtn)
  const otherBox = await box(other)
  expect(otherBox.y, 'formations-other under the formation buttons').toBeGreaterThanOrEqual(lastBox.y + lastBox.height - 0.5)
  const select = other.getByTestId('select-formation')
  const sb = await box(select)
  expect(sb.height, 'select-formation height').toBeGreaterThanOrEqual(44)
  await inside(page, select, 'select-formation')
}

async function checkTableLegend(page: Page, size: 'phone' | 'tablet'): Promise<void> {
  await page.getByTestId('tab-league-table').tap()
  await expect(page.getByTestId('league-table')).toBeVisible()
  const legend = page.getByTestId('table-legend')
  await expect(legend).toHaveCount(1)
  await expect(legend).toBeVisible()
  const itemTexts = await legend.locator('li').allInnerTexts()
  for (const text of ['1–2', '3–4', '18–20']) {
    expect(itemTexts.some((t) => t.includes(text)), `the legend's items name ${text}`).toBe(true)
  }
  const head = page.getByTestId('league-table').locator('li').first()
  await expect(head).toBeVisible()
  const lb = await box(legend)
  const hb = await box(head)
  expect(lb.y + lb.height, 'the legend stands above the table head').toBeLessThanOrEqual(hb.y + 0.5)
  const tabBox = await box(page.getByTestId('tab-league-table'))
  expect(lb.y, 'the legend stands under the Table tab').toBeGreaterThanOrEqual(tabBox.y + tabBox.height - 0.5)
  await inside(page, legend, 'table-legend')
  const fits = await legend.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
  expect(fits, 'the legend fits its width').toBe(true)
  await shot(page, `tables-legend-${size}`)
}

async function layoutFailures(table: Locator): Promise<string[]> {
  return table.evaluate((el) => {
    const failures: string[] = []
    const visible = (node: Element): boolean => {
      const r = node.getBoundingClientRect()
      const cs = getComputedStyle(node)
      return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'
    }
    const textRect = (cell: Element): DOMRect | null => {
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        const rect = range.getBoundingClientRect()
        if (rect.width > 0 && rect.height > 0) return rect
      }
      const range = document.createRange()
      range.selectNodeContents(cell)
      const rect = range.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0 ? rect : null
    }
    const contentsRect = (cell: Element): DOMRect => {
      const range = document.createRange()
      range.selectNodeContents(cell)
      return range.getBoundingClientRect()
    }
    const ths = [...el.querySelectorAll('thead tr:first-child th')].filter(visible)
    for (let i = 0; i + 1 < ths.length; i++) {
      const a = textRect(ths[i])
      const b = textRect(ths[i + 1])
      if (!a || !b) {
        failures.push(`head ${i} or ${i + 1} has no text`)
        continue
      }
      if (a.right + 8 > b.left) {
        failures.push(`head ${i} text right ${a.right.toFixed(1)} + 8 > head ${i + 1} text left ${b.left.toFixed(1)}`)
      }
    }
    const vw = window.innerWidth
    for (const cell of [...el.querySelectorAll('th, td')].filter(visible)) {
      const cr = cell.getBoundingClientRect()
      const rr = contentsRect(cell)
      const label = `${cell.tagName.toLowerCase()} "${(cell.textContent ?? '').trim().slice(0, 24)}"`
      if (rr.width > cr.width + 1) failures.push(`${label}: contents ${rr.width.toFixed(1)} px > cell ${cr.width.toFixed(1)} px + 1`)
      if (cr.left < -0.5 || cr.right > vw + 0.5) failures.push(`${label}: cell [${cr.left.toFixed(1)}, ${cr.right.toFixed(1)}] outside viewport 0..${vw}`)
    }
    if (document.documentElement.scrollWidth > vw) {
      failures.push(`document scrollWidth ${document.documentElement.scrollWidth} > innerWidth ${vw}`)
    }
    return failures
  })
}

test.describe('Tables, the Almanac and Tactics on one career', () => {
  test.describe.configure({ mode: 'default' })
  let page: Page

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: BASE })
    page = await context.newPage()
    await homeOnSeed(page, SEED, coachKnowing(SEED, (f) => f.length >= 2))
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-3035: at the phone, the Almanac has one row of four tabs under two captions and its count', async () => {
    test.setTimeout(240_000)
    await sized(page, PHONE_SIZE)
    await page.getByTestId('tab-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await openAlmanac(page)
    await checkAlmanacTabs(page)
    await shot(page, 'almanac-phone')
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-3035: at the tablet, the Almanac has one row of four tabs under two captions and its count', async () => {
    test.setTimeout(240_000)
    await sized(page, TABLET)
    await page.getByTestId('tab-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await openAlmanac(page)
    await checkAlmanacTabs(page)
    await shot(page, 'almanac-tablet')
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-3036: at the phone, the Almanac counts coaches and players, searches and keeps the World coaches filter', async () => {
    test.setTimeout(240_000)
    await sized(page, PHONE_SIZE)
    await page.getByTestId('tab-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await openAlmanac(page)
    const count = page.getByTestId('almanac-count')
    const rows = page.locator('[data-testid^="legend-row-"]')

    await page.getByTestId('legends-filter-coaches').tap()
    await expect(page.getByTestId('legends-filter-coaches')).toHaveAttribute('aria-selected', 'true')
    await expect.poll(async () => await count.getAttribute('data-total'), { timeout: 60_000 }).not.toBeNull()
    await expect(count).toHaveText(/coach(es)?$/)
    const coachesTotal = Number(await count.getAttribute('data-total'))
    if (coachesTotal > 50) await expect(count).toHaveText(`Showing 50 of ${formatCount(coachesTotal)} coaches`)
    else await expect(count).toHaveText(coachesTotal === 1 ? '1 coach' : `${formatCount(coachesTotal)} coaches`)

    await page.getByTestId('legends-filter-players').tap()
    await expect(page.getByTestId('legends-filter-players')).toHaveAttribute('aria-selected', 'true')
    await expect(count).toHaveText(/^Showing 50 of .* players$/)
    await expect(rows.first()).toBeVisible()
    const firstName = (await rows.first().getByTestId('legend-list-name').innerText()).trim()
    const input = page.getByTestId('input-almanac-legends')
    await input.fill(firstName)
    await expect.poll(async () => {
      const v = Number(await count.getAttribute('data-total'))
      return v >= 1 && v <= 49
    }, { timeout: 60_000 }).toBe(true)
    const filtered = Number(await count.getAttribute('data-total'))
    await expect(count).toHaveText(filtered === 1 ? '1 player' : `${filtered} players`)
    await input.fill('')
    await expect(count).toHaveText(/^Showing 50 of /)

    await page.getByTestId('world-filter-players').tap()
    await expect(page.getByTestId('almanac-world')).toBeVisible()
    await expect(page.getByText(en['almanac.empty-world'])).toBeVisible()
    await expect(page.getByTestId('almanac-count')).toHaveCount(0)

    await page.getByTestId('world-filter-coaches').tap()
    await expect(page.getByTestId('almanac-coaches')).toBeVisible()
    await expect(page.locator('[data-testid^="manager-row-"]').first()).toBeVisible()
    await expect.poll(async () => await count.getAttribute('data-total'), { timeout: 60_000 }).not.toBeNull()
    const shown = await page.locator('[data-testid^="manager-row-"], [data-testid^="coach-row-"]').count()
    const total = Number(await count.getAttribute('data-total'))
    const coachesText = shown === total
      ? (total === 1 ? '1 coach' : `${formatCount(total)} coaches`)
      : `Showing ${shown} of ${formatCount(total)} coaches`
    await expect(count).toHaveText(coachesText)
    await shot(page, 'almanac-career-coaches-phone')

    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await page.getByTestId('btn-open-almanac').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await expect(page.getByTestId('world-filter-coaches')).toHaveAttribute('aria-selected', 'true')
    await page.getByTestId('legends-filter-players').tap()
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-3037: at the phone, Tactics groups its formations each under its caption', async () => {
    test.setTimeout(240_000)
    await sized(page, PHONE_SIZE)
    await page.getByTestId('tab-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await page.getByTestId('tab-tactics').tap()
    await expect(page.getByTestId('formations')).toBeVisible()
    await checkFormationGroups(page)
    await shot(page, 'tactics-phone')
  })

  test('UI-3037: at the tablet, Tactics groups its formations each under its caption', async () => {
    test.setTimeout(240_000)
    await sized(page, TABLET)
    await page.getByTestId('tab-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await page.getByTestId('tab-tactics').tap()
    await expect(page.getByTestId('formations')).toBeVisible()
    await checkFormationGroups(page)
    // the pitch under the groups keeps room for every position's name, none cut short
    const names = page.getByTestId('tactics').locator('.pitch-name')
    expect(await names.count(), 'pitch names').toBe(11)
    for (const name of await names.all()) {
      const cut = await name.evaluate((el) => el.scrollWidth > el.clientWidth + 1)
      expect(cut, `pitch name ${await name.innerText()} cut short`).toBe(false)
    }
    await shot(page, 'tactics-tablet')
  })

  test('UI-3030: at the phone, Tables picks its competition through one selector above the progress and tabs', async () => {
    test.setTimeout(240_000)
    await sized(page, PHONE_SIZE)
    await page.getByTestId('tab-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    const homeLeague = (await page.getByTestId('home-league').innerText()).trim()
    await page.getByTestId('tab-league').tap()
    await expect(page.getByTestId('screen-league')).toBeVisible()
    await expect(page.getByTestId('league-table')).toBeVisible()
    const select = page.getByTestId('comp-select')
    await expect(select).toBeVisible()
    await expect(page.getByTestId('tables-division').getByTestId('comp-select')).toBeVisible()
    await expect(select).toHaveAttribute('aria-haspopup', 'dialog')
    await expect(select).toHaveText(homeLeague)
    await expect(page.getByTestId('comp-sections')).toBeHidden()
    await expect(page.getByTestId('tables-picker')).toHaveCount(0)
    await expect(page.getByTestId('cups-picker')).toHaveCount(0)
    await expect(page.getByTestId('screen-league').locator('[role="tablist"]:visible')).toHaveCount(1)
    const sb = await box(select)
    const pb = await box(page.getByTestId('league-progress'))
    const tb = await box(page.getByTestId('tab-league-table'))
    expect(sb.y + sb.height, 'comp-select above league-progress').toBeLessThanOrEqual(pb.y + 0.5)
    expect(pb.y + pb.height, 'league-progress above the table tab').toBeLessThanOrEqual(tb.y + 0.5)
    for (const id of ['comp-select', 'tab-league-table', 'tab-league-fixtures', 'tab-league-scorers']) {
      const l = page.getByTestId(id)
      await expect(l).toBeVisible()
      const b = await box(l)
      expect(b.height, `${id} height`).toBeGreaterThanOrEqual(44)
      await inside(page, l, id)
    }
    const head = page.getByTestId('league-table').locator('li').first()
    await expect(head).toBeVisible()
    expect((await box(head)).y, 'the table head stands on the first screen').toBeLessThan(390)
    await shot(page, 'tables-phone')
  })

  test('UI-3031: at the phone, the competition sheet groups leagues and cups and closes with nothing changed', async () => {
    test.setTimeout(240_000)
    await sized(page, PHONE_SIZE)
    await page.getByTestId('tab-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await page.getByTestId('tab-league').tap()
    await expect(page.getByTestId('screen-league')).toBeVisible()
    const select = page.getByTestId('comp-select')
    const sheet = page.getByTestId('comp-sheet')
    await expect(select).toBeVisible()
    if (await select.getAttribute('data-section') !== 'leagues') {
      await select.tap()
      await expect(sheet).toBeVisible()
      await sheet.locator('[data-section="leagues"][data-kept="true"]').tap()
      await expect(sheet).toBeHidden()
      await expect(select).toHaveAttribute('data-section', 'leagues')
    }

    await select.tap()
    await expect(sheet).toBeVisible()
    await expect(sheet).toHaveAttribute('role', 'dialog')
    await expect(page.getByTestId('comp-sheet-title')).toHaveText('Choose a competition')
    await expect(page.getByTestId('comp-group-leagues')).toContainText(en['comp.section.leagues'])
    await expect(page.getByTestId('comp-group-national')).toContainText(en['comp.section.national'])
    await expect(page.getByTestId('comp-group-international')).toContainText(en['comp.section.international'])
    const leagueGroups = sheet.locator('[data-testid^="comp-league-"]')
    await expect(leagueGroups).toHaveCount(4)
    for (let i = 0; i < 4; i++) {
      const keys = leagueGroups.nth(i).locator('[data-testid^="pick-division-"]')
      await expect(keys).toHaveCount(2)
      await expect(keys.nth(0)).toContainText('Liga Prima')
      await expect(keys.nth(1)).toContainText('Liga Secunda')
    }
    // each league's name reads over its two keys on the sheet's own background (no band of a competition tag's colour)
    for (let i = 0; i < 4; i++) {
      const row = leagueGroups.nth(i)
      const name = row.getByTestId('comp-sheet-league-name')
      await expect(name).toBeVisible()
      expect((await name.innerText()).trim().length, `league ${i} name`).toBeGreaterThan(0)
      const nb = await box(name)
      const kb = await box(row.locator('[data-testid^="pick-division-"]').first())
      expect(nb.y + nb.height, `league ${i} name above its keys`).toBeLessThanOrEqual(kb.y + 0.5)
      expect(await row.evaluate((el) => getComputedStyle(el).backgroundColor), `league ${i} row background`).toBe('rgba(0, 0, 0, 0)')
    }
    const ownDivision = sheet.locator('[data-testid^="pick-division-"][data-own="true"]')
    await expect(ownDivision).toHaveCount(1)
    await expect(ownDivision).toContainText(en['league.you'])
    await expect(ownDivision).toHaveAttribute('aria-pressed', 'true')
    const leagueCups = sheet.locator('[data-testid^="pick-cup-league-"]')
    await expect(leagueCups).toHaveCount(4)
    const ownCup = sheet.locator('[data-testid^="pick-cup-league-"][data-own="true"]')
    await expect(ownCup).toHaveCount(1)
    await expect(ownCup).toContainText(en['league.you'])
    await expect(sheet.getByTestId('pick-cup-continental-0')).toContainText(en['news.cup.continental-0'])
    await expect(sheet.getByTestId('pick-cup-continental-1')).toContainText(en['news.cup.continental-1'])
    const buttons = await sheet.locator('button').all()
    expect(buttons.length, 'the sheet has buttons').toBeGreaterThan(0)
    for (const b of buttons) {
      const bb = await box(b)
      expect(bb.height, 'sheet button height').toBeGreaterThanOrEqual(44)
      await inside(page, b, 'sheet button')
    }
    await shot(page, 'tables-sheet-phone')

    const other = sheet.locator('[data-testid^="comp-league-"][data-own="false"]').first()
    const otherKey = other.locator('[data-testid^="pick-division-"]').nth(1)
    const otherTestId = await otherKey.getAttribute('data-testid')
    expect(otherTestId, 'the other division key testid').not.toBeNull()
    const d = otherTestId!.replace('pick-division-', '')
    const name = await otherKey.getAttribute('aria-label')
    expect(name, 'the other division key aria-label').not.toBeNull()
    await otherKey.tap()
    await expect(sheet).toBeHidden()
    await expect(page.getByTestId('tables-division')).toHaveAttribute('data-division', d)
    await expect(select).toHaveText(name!)
    await expect(page.getByTestId('league-table')).toBeVisible()

    await select.tap()
    await expect(sheet).toBeVisible()
    const ownCupKey = sheet.locator('[data-testid^="pick-cup-league-"][data-own="true"]')
    const cupTestId = await ownCupKey.getAttribute('data-testid')
    expect(cupTestId, 'the own cup key testid').not.toBeNull()
    const cupKeyName = cupTestId!.slice('pick-cup-'.length)
    await ownCupKey.tap()
    await expect(sheet).toBeHidden()
    await expect(page.getByTestId('cups-name')).toHaveAttribute('data-cup', cupKeyName)
    await expect(select).toHaveAttribute('data-section', 'national')

    await select.tap()
    await expect(sheet).toBeVisible()
    await sheet.getByTestId('pick-cup-continental-0').tap()
    await expect(sheet).toBeHidden()
    await expect(select).toHaveText(en['news.cup.continental-0'])
    await expect(select).toHaveAttribute('data-section', 'international')

    await select.tap()
    await expect(sheet).toBeVisible()
    await page.getByTestId('btn-comp-cancel').tap()
    await expect(sheet).toBeHidden()
    await expect(select).toHaveText(en['news.cup.continental-0'])

    await select.tap()
    await expect(sheet).toBeVisible()
    await page.getByTestId('comp-backdrop').tap({ position: { x: 10, y: 10 } })
    await expect(sheet).toBeHidden()
    await expect(select).toHaveText(en['news.cup.continental-0'])

    await select.tap()
    await expect(sheet).toBeVisible()
    await page.goBack()
    await expect(sheet).toBeHidden()
    await expect(page.getByTestId('screen-league')).toBeVisible()
    await expect(select).toHaveText(en['news.cup.continental-0'])

    await select.tap()
    await expect(sheet).toBeVisible()
    await sheet.locator('[data-testid^="pick-division-"][data-own="true"]').tap()
    await expect(sheet).toBeHidden()
  })

  test('UI-3032: at the tablet, Tables shows the rail and sections without the competition selector', async () => {
    test.setTimeout(240_000)
    await sized(page, TABLET)
    await page.getByTestId('tab-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await page.getByTestId('tab-league').tap()
    await expect(page.getByTestId('screen-league')).toBeVisible()
    await expect(page.getByTestId('comp-select')).toBeHidden()
    const sections = page.getByTestId('comp-sections')
    await expect(sections).toBeVisible()
    await expect(sections.getByRole('tab')).toHaveCount(3)
    await page.getByTestId('tab-section-leagues').tap()
    const rail = page.getByTestId('tables-rail')
    await expect(rail).toBeVisible()
    await expect(rail.locator('[data-testid^="rail-division-"]')).toHaveCount(8)
    await page.getByTestId('tab-section-international').tap()
    const cupsRail = page.getByTestId('cups-rail')
    await expect(cupsRail).toBeVisible()
    await expect(cupsRail.getByTestId('rail-cup-continental-0')).toBeVisible()
    await expect(cupsRail.getByTestId('rail-cup-continental-1')).toBeVisible()
    await page.getByTestId('tab-section-leagues').tap()
    await expect(rail).toBeVisible()
    await shot(page, 'tables-tablet')
    await sized(page, PHONE_SIZE)
  })

  test('UI-3033: at the phone and the tablet, Tables stands its zone legend above the table', async () => {
    test.setTimeout(240_000)
    await sized(page, PHONE_SIZE)
    await page.getByTestId('tab-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await page.getByTestId('tab-league').tap()
    await expect(page.getByTestId('screen-league')).toBeVisible()
    const select = page.getByTestId('comp-select')
    const sheet = page.getByTestId('comp-sheet')
    await expect(select).toBeVisible()
    if (await select.getAttribute('data-section') !== 'leagues') {
      await select.tap()
      await expect(sheet).toBeVisible()
      await sheet.locator('[data-section="leagues"][data-kept="true"]').tap()
      await expect(sheet).toBeHidden()
      await expect(select).toHaveAttribute('data-section', 'leagues')
    }
    await select.tap()
    await expect(sheet).toBeVisible()
    const own = sheet.locator('[data-testid^="pick-division-"][data-own="true"]')
    const ownTestId = await own.getAttribute('data-testid')
    expect(ownTestId, 'the own division key testid').not.toBeNull()
    const d = Number(ownTestId!.replace('pick-division-', ''))
    expect(Number.isFinite(d), 'the own division number').toBe(true)
    const prima = d - (d % 2)
    await sheet.getByTestId(`pick-division-${prima}`).tap()
    await expect(sheet).toBeHidden()
    await expect(page.getByTestId('tables-division')).toHaveAttribute('data-division', String(prima))
    await checkTableLegend(page, 'phone')

    await sized(page, TABLET)
    await page.getByTestId('tab-section-leagues').tap()
    await expect(page.getByTestId('tables-rail')).toBeVisible()
    await page.getByTestId(`rail-division-${prima}`).tap()
    await expect(page.getByTestId('tables-division')).toHaveAttribute('data-division', String(prima))
    await checkTableLegend(page, 'tablet')

    await sized(page, PHONE_SIZE)
    await expect(select).toBeVisible()
    await select.tap()
    await expect(sheet).toBeVisible()
    await sheet.locator('[data-testid^="pick-division-"][data-own="true"]').tap()
    await expect(sheet).toBeHidden()
    await expect(page.getByTestId('tables-division')).toHaveAttribute('data-division', String(d))
  })
})

test.describe("Season complete's final table and media shares", () => {
  test.describe.configure({ mode: 'default' })
  let page: Page

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(600_000)
    const save = (await seasonSaves()).summary
    const context = await newChosenContext(browser, { ...PHONE, baseURL: BASE })
    page = await context.newPage()
    await resumeSave(page, save)
    await page.getByTestId('home-first').getByTestId('btn-home-season-summary').tap()
    await expect(page.getByTestId('screen-season-complete')).toBeVisible()
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-3033: on Season complete, the zone legend stands above the final table at the phone and the tablet', async () => {
    test.setTimeout(240_000)
    const scope = page.getByTestId('screen-season-complete')
    const check = async (size: 'phone' | 'tablet'): Promise<void> => {
      await sized(page, size === 'phone' ? PHONE_SIZE : TABLET)
      await expect(scope).toBeVisible()
      const legend = scope.getByTestId('table-legend')
      await expect(legend).toHaveCount(1)
      await expect(legend).toBeVisible()
      const table = scope.getByTestId('league-table')
      await expect(table).toBeVisible()
      const head = table.locator('li').first()
      await expect(head).toBeVisible()
      const lb = await box(legend)
      const hb = await box(head)
      expect(lb.y + lb.height, 'the season legend stands above the final table').toBeLessThanOrEqual(hb.y + 0.5)
      await inside(page, legend, 'season table-legend')
      await shot(page, `season-legend-${size}`)
    }
    await check('phone')
    await check('tablet')
  })

  test("UI-3034: at the phone, Season complete's clubs table has two heads and each row's two shares", async () => {
    test.setTimeout(240_000)
    await sized(page, PHONE_SIZE)
    const scope = page.getByTestId('screen-season-complete')
    await expect(scope).toBeVisible()
    const section = page.getByTestId('season-clubs')
    await section.scrollIntoViewIfNeeded()
    const table = section.locator('table')
    await expect(table).toBeVisible()
    const heads = table.locator('thead tr').first().locator('th:visible')
    await expect(heads).toHaveCount(2)
    const headTexts = (await heads.allInnerTexts()).map((s) => s.trim())
    // the heads are drawn in capitals (t-label): compare them case-blind
    expect(headTexts[0]?.toLowerCase().startsWith('club'), 'the first head starts with Club').toBe(true)
    expect(headTexts[1]?.toLowerCase().startsWith('popularity'), 'the second head starts with Popularity').toBe(true)
    const sharesHead = page.getByTestId('season-shares-head')
    await expect(sharesHead).toBeVisible()
    await expect(sharesHead).toHaveText('Merit share · Popularity share')
    // one line, as the shares under each club's name
    const headLines = await sharesHead.evaluate((el) => {
      const cs = getComputedStyle(el)
      return Math.round(el.getBoundingClientRect().height / (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.25))
    })
    expect(headLines, 'the shares head on one line').toBe(1)
    const shb = await box(sharesHead), hb = await box(heads.first())
    expect(shb.y, 'the shares head under the heads').toBeGreaterThanOrEqual(hb.y + hb.height - 0.5)
    const rows = page.locator('tr[data-testid^="season-club-"]')
    await expect(rows.first()).toBeVisible()
    const count = await rows.count()
    expect(count, 'season club rows').toBeGreaterThan(0)
    for (let i = 0; i < count; i++) {
      const row = rows.nth(i)
      const merit = await row.getAttribute('data-merit')
      const share = await row.getAttribute('data-popularity-share')
      expect(merit, `row ${i} data-merit`).not.toBeNull()
      expect(share, `row ${i} data-popularity-share`).not.toBeNull()
      const nameLines = await row.locator('td').first().evaluate((td) => {
        const range = document.createRange()
        range.selectNodeContents(td.firstChild!)
        return range.getClientRects().length
      })
      expect(nameLines, `row ${i}: the club's name on one line`).toBe(1)
      const shares = row.getByTestId('season-shares-line')
      await expect(shares).toBeVisible()
      await expect(shares).toHaveText(`${formatMoney(Number(merit))} · ${formatMoney(Number(share))}`)
    }
    await section.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await shot(page, 'season-clubs-phone')
    const failures = await layoutFailures(table)
    expect(failures).toEqual([])
  })

  test("UI-3034: at the tablet, Season complete's clubs table has four heads and hides the shares line", async () => {
    test.setTimeout(240_000)
    await sized(page, TABLET)
    const scope = page.getByTestId('screen-season-complete')
    await expect(scope).toBeVisible()
    const section = page.getByTestId('season-clubs')
    await section.scrollIntoViewIfNeeded()
    const table = section.locator('table')
    await expect(table).toBeVisible()
    const heads = table.locator('thead tr').first().locator('th:visible')
    await expect(heads).toHaveCount(4)
    // the Club head holds the phone's shares line, hidden here: read the text as drawn, in capitals (t-label), case-blind
    await expect(heads).toHaveText([/^club$/i, /^merit share$/i, /^popularity share$/i, /^popularity$/i], { useInnerText: true })
    await expect(page.getByTestId('season-shares-head')).toBeHidden()
    const firstRow = page.locator('tr[data-testid^="season-club-"]').first()
    await expect(firstRow).toBeVisible()
    await expect(firstRow.getByTestId('season-shares-line')).toBeHidden()
    await section.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await shot(page, 'season-clubs-tablet')
    const failures = await layoutFailures(table)
    expect(failures).toEqual([])
  })
})
