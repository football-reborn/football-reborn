// specs/game-ui-matchdays.tsv UI-1280…UI-1284: while Simulate to runs, the Home shows each matchday's results and the table moving.
// One career on seed g253-live at the phone: Season end from the summer window's first day, the live panel in place of the Home's
// body with the rising day and the table at 0 played, then the matchdays' results, arrows and sliding rows (and the jumps under
// reduced motion), the panel at the phone and both MatePad sizes, the own tie above the table on the phone with compact rows, and
// Stop ending the run and giving the Home back.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { expectFits, homeAfter, homeOnSeed } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'g253-live'
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

let page: Page

interface Fixture { home: string; away: string; own: boolean; ownClass: boolean; bold: boolean }
interface Row { clubId: string; position: number; played: number; move: number; moveText: string; sliding: boolean; own: boolean; you: boolean }
interface Panel { day: string; matchday: number; dayText: string; fixtures: Fixture[]; rows: Row[] }

/** The live panel as the page shows it, or null when there is none. */
async function panel(p: Page): Promise<Panel | null> {
  return p.evaluate(() => {
    const root = document.querySelector<HTMLElement>('[data-testid="live-run"]')
    if (!root) return null
    const num = (el: Element, name: string) => Number(el.getAttribute(name) ?? 0)
    const fixtures = [...root.querySelectorAll<HTMLElement>('[data-testid="live-results"] li[data-testid="live-fixture"]')].map((el) => ({
      home: el.getAttribute('data-home') ?? '',
      away: el.getAttribute('data-away') ?? '',
      own: el.getAttribute('data-own') === 'true',
      ownClass: el.classList.contains('own-row'),
      bold: parseInt(getComputedStyle(el).fontWeight, 10) >= 600,
    }))
    const rows = [...root.querySelectorAll<HTMLElement>('[data-testid="live-table"] li[data-testid^="live-row-"]')].map((el) => ({
      clubId: (el.getAttribute('data-testid') ?? '').replace('live-row-', ''),
      position: num(el, 'data-position'),
      played: num(el, 'data-played'),
      move: num(el, 'data-move'),
      moveText: (el.querySelector('[data-testid="live-move"]')?.textContent ?? '').trim(),
      sliding: el.getAttribute('data-sliding') === 'true',
      own: el.getAttribute('data-own') === 'true',
      you: !!el.querySelector('[data-testid="you"]'),
    }))
    return {
      day: root.getAttribute('data-day') ?? '',
      matchday: num(root, 'data-matchday'),
      dayText: (root.querySelector('[data-testid="live-day"]')?.textContent ?? '').trim(),
      fixtures,
      rows,
    }
  })
}

/** Polls the live panel every 100 ms until `until` holds, or fails after `timeout` ms. */
async function pollPanel(p: Page, timeout: number, until: (r: Panel) => boolean): Promise<Panel> {
  const deadline = Date.now() + timeout
  for (;;) {
    const r = await panel(p)
    if (r && until(r)) return r
    if (Date.now() >= deadline) throw new Error('timed out waiting for the live panel')
    await p.waitForTimeout(100)
  }
}

/** A screenshot of the viewport, scrolled to `target` when given, kept with the test's output and copied to FR_SHOTS when it is set. */
async function shot(p: Page, info: TestInfo, name: string, target?: Locator): Promise<void> {
  await target?.evaluate((el: HTMLElement) => { el.style.scrollMarginTop = '80px'; el.scrollIntoView({ block: 'start' }); el.style.scrollMarginTop = '' })
  const file = info.outputPath(`${name}.png`)
  await p.screenshot({ path: file })
  const dir = process.env.FR_SHOTS
  if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}.png`)) }
}

test.describe('The live panel shows the results and the table moving while a Simulate to run is on', () => {
  test.describe.configure({ mode: 'serial' })
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    page = await context.newPage()
    await homeOnSeed(page, SEED)
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-1280: while Season end runs the live panel replaces the Home\'s news and side, names the rising window day, shows no results and the table at 0 played with You on his row', async () => {
    test.setTimeout(300_000)
    await page.getByTestId('btn-simulate').tap()
    await expect(page.getByTestId('dialog-simulate')).toBeVisible()
    await page.getByTestId('btn-simulate-season-end').tap()
    await expect(page.getByTestId('live-run')).toBeVisible({ timeout: 60_000 })
    await expect(page.getByTestId('home-news')).toBeHidden()
    await expect(page.getByTestId('home-side')).toBeHidden()
    await expect(page.getByTestId('simulate-progress')).toBeVisible()
    await expect(page.getByTestId('btn-cancel')).toBeVisible()
    // the bar names the transfer market and the day being played, and moves on with it
    const bar = page.getByTestId('simulate-progress')
    await expect(bar).toHaveText(/^Transfer market, day \d+ of 21$/)
    const barDay = async (): Promise<number> => Number(/day (\d+) of 21/.exec(await bar.innerText())?.[1] ?? 0)
    const seen = await barDay()
    await expect.poll(barDay, { timeout: 30_000, intervals: [50] }).toBeGreaterThan(seen)

    const read = await pollPanel(page, 60_000, (r) => r.day === 'summer-window')
    const dayRe = new RegExp(`^${escapeRe(fill(en['phase.summer-window'], { day: '@DAY@' })).replace('@DAY@', '(\\d+)')}$`)
    expect(read.dayText).toMatch(dayRe)
    expect(read.matchday).toBe(0)
    expect(read.fixtures).toEqual([])
    expect(read.rows.length).toBeGreaterThanOrEqual(2)
    for (const row of read.rows) {
      expect(row.played, row.clubId).toBe(0)
      expect(row.move, row.clubId).toBe(0)
      expect(row.moveText, row.clubId).toBe('')
      expect(row.sliding, row.clubId).toBe(false)
    }
    const ownRows = read.rows.filter((r) => r.own)
    expect(ownRows).toHaveLength(1)
    expect(ownRows[0].you).toBe(true)

    await expect.poll(async () => (await panel(page))?.dayText ?? '', { timeout: 30_000, intervals: [100] }).not.toBe(read.dayText)
  })

  test('UI-1281: the panel names Matchday n, lists its results with his tie first in bold, counts n played, moves and slides the places changed since matchday n−1, and under reduced motion jumps them with none sliding', async () => {
    test.setTimeout(300_000)
    const firstByMatchday = new Map<number, Panel>()
    let n = 0
    let prev: Panel | null = null
    let cur: Panel | null = null
    const deadline = Date.now() + 240_000
    while (!cur) {
      const r = await panel(page)
      if (r && r.matchday >= 1 && !firstByMatchday.has(r.matchday)) firstByMatchday.set(r.matchday, r)
      for (const m of [...firstByMatchday.keys()].sort((a, b) => a - b)) {
        const before = firstByMatchday.get(m - 1)
        const now = firstByMatchday.get(m)
        if (m >= 3 && before && now && now.rows.some((row) => row.move !== 0)) {
          n = m; prev = before; cur = now
          break
        }
      }
      if (cur) break
      if (Date.now() >= deadline) throw new Error('timed out waiting for two matchdays n−1 and n with a move')
      await page.waitForTimeout(100)
    }
    if (!cur || !prev) throw new Error('the panel showed no two matchdays in a row with a move')

    expect(cur.fixtures.length).toBe(cur.rows.length / 2)
    const seen = cur.fixtures.flatMap((f) => [f.home, f.away])
    const clubIds = cur.rows.map((r) => r.clubId)
    expect(seen).toHaveLength(clubIds.length)
    expect([...seen].sort()).toEqual([...clubIds].sort())
    for (const id of clubIds) expect(seen.filter((x) => x === id), id).toHaveLength(1)
    expect(cur.fixtures[0].own).toBe(true)
    expect(cur.fixtures[0].ownClass).toBe(true)
    expect(cur.fixtures[0].bold).toBe(true)
    for (const f of cur.fixtures.slice(1)) expect(f.own).toBe(false)
    if (cur.day === 'matchday') expect(cur.dayText).toBe(fill(en['phase.matchday'], { matchday: n }))
    const prevPos = new Map(prev.rows.map((r) => [r.clubId, r.position]))
    for (const row of cur.rows) {
      expect(row.played, row.clubId).toBe(n)
      expect(prevPos.has(row.clubId), row.clubId).toBe(true)
      expect(row.move, row.clubId).toBe(prevPos.get(row.clubId)! - row.position)
      const expectedMove = row.move > 0 ? `↑${row.move}` : row.move < 0 ? `↓${-row.move}` : ''
      expect(row.moveText, row.clubId).toBe(expectedMove)
      expect(row.sliding, row.clubId).toBe(row.move !== 0)
    }
    const ownRows = cur.rows.filter((r) => r.own)
    expect(ownRows).toHaveLength(1)
    expect(ownRows[0].you).toBe(true)

    await page.emulateMedia({ reducedMotion: 'reduce' })
    const jumped = await pollPanel(page, 240_000, (r) => r.matchday > n && r.rows.some((row) => row.move !== 0))
    for (const row of jumped.rows) expect(row.sliding, row.clubId).toBe(false)
    await page.emulateMedia({ reducedMotion: null })
  })

  test('UI-1284: on the phone the own tie stands above the table, the other ties after it, and the table\'s rows are compact', async () => {
    test.setTimeout(300_000)
    await page.setViewportSize(PHONE.viewport)
    const live = page.getByTestId('live-run')
    await expect(live).toBeVisible()
    // the run of UI-1281 is on: wait for a matchday with results, when the own tie has its own block above the table
    const deadline = Date.now() + 120_000
    let read: {
      day: { top: number; bottom: number } | null
      own: { top: number; bottom: number } | null
      results: { top: number; bottom: number } | null
      table: { top: number; bottom: number } | null
      heights: number[]
      aboveFoot: number
    } | null = null
    while (!read) {
      const r = await page.evaluate(() => {
        window.scrollTo(0, 0)
        const root = document.querySelector<HTMLElement>('[data-testid="live-run"]')
        if (!root) return null
        const box = (el: Element | null) => {
          if (!el) return null
          const r = el.getBoundingClientRect()
          return { top: r.top, bottom: r.bottom }
        }
        const table = root.querySelector<HTMLElement>('[data-testid="live-table"]')
        const own = root.querySelector<HTMLElement>('[data-testid="live-own"]')
        const foot = document.querySelector<HTMLElement>('[data-screen-foot]')
        if (!table || !own || !foot) return null
        const rows = [...table.querySelectorAll<HTMLElement>('li[data-testid^="live-row-"]')]
        if (rows.length === 0) return null
        const footTop = foot.getBoundingClientRect().top
        return {
          day: box(root.querySelector('[data-testid="live-day"]')),
          own: box(own),
          results: box(root.querySelector('[data-testid="live-results"]')),
          table: box(table),
          heights: rows.map((el) => el.getBoundingClientRect().height),
          aboveFoot: rows.filter((el) => el.getBoundingClientRect().bottom <= footTop).length,
        }
      })
      if (r) read = r
      else if (Date.now() >= deadline) throw new Error('timed out waiting for the live panel\'s own tie above the table')
      else await page.waitForTimeout(100)
    }
    expect(read.day).not.toBeNull()
    expect(read.results).not.toBeNull()
    expect(read.own!.top).toBeGreaterThanOrEqual(read.day!.bottom - 1)
    expect(read.own!.top).toBeLessThan(read.table!.top)
    expect(read.results!.top).toBeGreaterThanOrEqual(read.table!.bottom - 1)
    for (const h of read.heights) expect(h).toBeLessThanOrEqual(30)
    expect(read.aboveFoot).toBeGreaterThanOrEqual(12)
  })

  test('UI-1283: the panel fits at the phone and both MatePad sizes, the results and table side by side at 1200×673 and one under the other at the other two', async ({}, info) => {
    test.setTimeout(300_000)
    const live = page.getByTestId('live-run')
    await expect(live).toBeVisible()
    await expect.poll(async () => Number(await live.getAttribute('data-matchday')), { timeout: 30_000, intervals: [100] }).toBeGreaterThanOrEqual(1)
    const sizes = [
      ['g253-live-phone', PHONE],
      ['g253-live-matepad-landscape', MATEPAD_LANDSCAPE],
      ['g253-live-matepad-portrait', MATEPAD_PORTRAIT],
    ] as const
    for (const [name, device] of sizes) {
      await page.setViewportSize(device.viewport)
      // the lists run to the screen's edges, as on the round's results and the League tab, so they fit the screen's column
      await expectFits(page, '[data-testid="screen-home"] main')
      const results = (await page.getByTestId('live-results').boundingBox())!
      // the table's section, its heading included, against the results' section
      const table = (await page.getByTestId('live-table-section').boundingBox())!
      if (device.viewport.width === 1200) {
        expect(table.x).toBeGreaterThanOrEqual(results.x + results.width)
        expect(Math.abs(table.y - results.y)).toBeLessThanOrEqual(2)
        // and the two lists, wider than their sections, do not meet
        const resultsList = (await page.getByTestId('live-results').locator('ul').boundingBox())!
        const tableList = (await page.getByTestId('live-table').boundingBox())!
        expect(tableList.x).toBeGreaterThan(resultsList.x + resultsList.width)
      } else {
        // below 1000 px the table section comes first, the other ties after it
        expect(results.y).toBeGreaterThanOrEqual(table.y + table.height - 1)
      }
      await shot(page, info, name, live)
    }
    await page.setViewportSize(PHONE.viewport)
  })

  test('UI-1282: Stop ends the run, the panel goes, the Home returns with its news and side, the stop line says cancelled and Simulate is enabled', async () => {
    test.setTimeout(300_000)
    await expect(page.getByTestId('live-run')).toBeVisible()
    await page.getByTestId('btn-cancel').tap()
    await homeAfter(page, 120_000)
    await expect(page.getByTestId('live-run')).toHaveCount(0)
    await expect(page.getByTestId('home-news')).toBeVisible()
    await expect(page.getByTestId('home-side')).toBeVisible()
    await expect(page.getByTestId('simulate-stop')).toBeVisible()
    await expect(page.getByTestId('simulate-stop')).toHaveAttribute('data-reason', 'cancelled')
    await expect(page.getByTestId('btn-simulate')).toBeEnabled()
  })
})
