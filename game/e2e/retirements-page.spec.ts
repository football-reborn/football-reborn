// The retirements page lays each retired clone out on his own lines (specs/game-ui-season.tsv UI-606). Seed g152-a at the phone
// size on the two-league world, simulated to season 1's end and on to the youth draft, where Home opens Retirements. Each row is a
// flex column with its padding and its divider: the name, then the age, seasons and goals, the clubs and the DNA's return, each on
// a line under the last; the counts read "1 season" and "1 goal" in the singular. A board that sacks the user is answered by taking
// the first job offer, as a user who goes on managing does; the retirements page lists every club's retired clones, so the club he
// manages does not change what it shows.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { answerDecisions, bootReady, goKey, homeAfter, offlineGitHub, openWorld, runStarted, takeJobOffer } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'g152-a'

let page: Page

/** A screenshot of the viewport at the phone and at the MatePad in landscape, kept with the test's output and copied to FR_SHOTS when it is set. */
async function shot(p: Page, info: TestInfo, name: string): Promise<void> {
  const save = async (tag: string) => {
    const file = info.outputPath(`${name}-${tag}.png`)
    await p.screenshot({ path: file })
    const dir = process.env.FR_SHOTS
    if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}-${tag}.png`)) }
  }
  await save('phone')
  await p.setViewportSize(MATEPAD_LANDSCAPE.viewport)
  await save('matepad-landscape')
  await p.setViewportSize(PHONE.viewport)
}

/** Start → the two-league world → the first coach → his first name → Draw all → the suggested club → Auto-complete → Home. */
async function toHome(p: Page): Promise<void> {
  await p.goto(`/?seed=${SEED}&pace=40`)
  await bootReady(p)
  await offlineGitHub(p)
  await p.getByTestId('btn-new-career').tap()
  await p.getByTestId('btn-almanac-continue').tap()
  await p.getByTestId('row-size-2').tap()
  await expect(p.getByTestId('btn-size-continue')).toBeEnabled()
  await p.getByTestId('btn-size-continue').tap()
  await p.locator('[data-testid^="row-coach-"]').first().tap()
  await p.getByTestId('btn-choose-coach').tap()
  await expect(p.getByTestId('input-first-name')).not.toHaveValue('')
  await p.getByTestId('btn-draw-world').tap()
  await p.getByTestId('btn-tt-continue').tap()
  await p.getByTestId('btn-draw-all').tap()
  await expect(p.locator('[data-testid^="row-club-"][aria-pressed="true"]')).toHaveCount(1)
  await p.getByTestId('btn-start-career').tap()
  await expect(p.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await p.getByTestId('btn-auto-complete').tap()
  await expect(p.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
}

test.describe('the retirements page', () => {
  test.describe.configure({ mode: 'serial' })
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(1_500_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    page = await context.newPage()
    await toHome(page)
    for (let n = 0; n < 60; n++) {
      await homeAfter(page, 900_000, '[data-testid="screen-season-complete"]')
      if (await page.getByTestId('screen-season-complete').isVisible()) break
      await answerDecisions(page)
      if (await takeJobOffer(page)) continue
      if (await goKey(page, 'continue').isVisible()) break
      await page.getByTestId('btn-simulate').tap()
      await page.getByTestId('btn-simulate-season-end').tap()
      await runStarted(page)
    }
    if (await page.getByTestId('screen-season-complete').isVisible()) await page.getByTestId('btn-season-home').tap()
    // Retirements stands under the Almanac's World tab; the career goes on to the youth draft, where it opened from Home before
    for (let n = 0; n < 20 && !(await page.getByTestId('home-phase').innerText()).includes(en['phase.youth-draft']); n++) {
      await homeAfter(page, 600_000)
      await answerDecisions(page)
      if (await takeJobOffer(page)) continue
      if (await goKey(page, 'continue').isVisible()) await goKey(page, 'continue').tap()
    }
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-606: each retired clone\'s row is a flex column with its padding, its four parts on lines one under another, and "1 season" in the singular', async ({}, info) => {
    await openWorld(page)
    await page.getByTestId('btn-open-retirements').tap()
    await expect(page.getByTestId('screen-retirements')).toBeVisible()
    const rows = page.locator('[data-testid^="retired-"][data-returns]')
    await expect(rows.first()).toBeVisible()
    let singular = 0
    for (const r of await rows.all()) {
      const box = await r.evaluate((el) => {
        const s = getComputedStyle(el)
        return { display: s.display, direction: s.flexDirection, top: parseFloat(s.paddingTop), left: parseFloat(s.paddingLeft), divider: parseFloat(s.borderBottomWidth) }
      })
      expect(box).toMatchObject({ display: 'flex', direction: 'column' })
      expect(box.top).toBeGreaterThan(0)
      expect(box.left).toBeGreaterThan(0)
      expect(box.divider).toBeGreaterThan(0)
      const lines = await r.locator(':scope > span').evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom } }))
      expect(lines.length).toBeGreaterThanOrEqual(3)
      for (let i = 1; i < lines.length; i++) expect(lines[i].top).toBeGreaterThanOrEqual(lines[i - 1].bottom - 0.5)
      const record = (await r.getByTestId('retired-record').innerText()).trim()
      const m = /· (\d+) (seasons?) · (\d+) (goals?)$/.exec(record)
      expect(m, record).not.toBeNull()
      expect(m![2]).toBe(Number(m![1]) === 1 ? 'season' : 'seasons')
      expect(m![4]).toBe(Number(m![3]) === 1 ? 'goal' : 'goals')
      if (Number(m![1]) === 1) singular++
    }
    // after season 1 each retired clone has played one season in this world
    expect(singular).toBeGreaterThan(0)
    await shot(page, info, 'g152-retirements')
  })
})
