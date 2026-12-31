// specs/game-ui-honours.tsv UI-3469, UI-3470: Tables' roll of honour, a finished season's winner and top scorers, the clubs by
// titles, the all-time scorers and a past season's final table in a sheet, and a cup's roll of honour, at the phone (360×780)
// and the MatePad in landscape (1200×673); before the first season ends the pane says when the first winner is written.
// `G410_SHOTS=<folder>` saves each pane there as `honours-<division|cup|none>-<phone|landscape>.png`.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { newChosenContext } from './context.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { closeMoments, expectFits, openSection, pickCompetition, resumeSave } from './flow.ts'
import { seasonSaves } from './season-saves.ts'

const SIZES = [['phone', PHONE], ['landscape', MATEPAD_LANDSCAPE]] as const

async function shot(page: Page, state: string, tag: string): Promise<void> {
  if (!process.env.G410_SHOTS) return
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${process.env.G410_SHOTS}/honours-${state}-${tag}.png` })
}

test('UI-3469: a division\'s and a cup\'s roll of honour on Tables, and a past season\'s final table in a sheet, at the phone and the MatePad in landscape', async ({ browser, baseURL }) => {
  test.setTimeout(600_000)
  const save = (await seasonSaves()).summary
  for (const [tag, device] of SIZES) {
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await resumeSave(page, save)
      await closeMoments(page)
      await page.getByTestId('tab-league').tap()
      await expect(page.getByTestId('screen-league')).toBeVisible()
      await openSection(page, 'leagues')
      const division = Number(await page.getByTestId('tables-division').getAttribute('data-division'))
      await page.getByTestId('tab-league-honours').tap()
      const honours = page.getByTestId('honours')
      await expect(honours).toBeVisible({ timeout: 60_000 })
      await expect(honours).toHaveAttribute('data-competition', String(division))

      const season1 = honours.getByTestId('honours-season-1')
      await expect(season1).toBeVisible()
      const winner = await season1.getAttribute('data-club')
      expect(winner, `${tag}: the season 1 winner's club id`).toMatch(/^\d+$/)
      await expect(season1).toContainText('Top scorers')
      const titles = honours.locator('[data-testid^="honours-title-"][data-titles="1"]')
      await expect(titles, `${tag}: one club with one title`).toHaveCount(1)
      await expect(titles).toHaveAttribute('data-testid', `honours-title-${winner}`)
      const scorers = honours.locator('[data-testid^="honours-scorer-"]')
      const goals = await scorers.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-goals'))))
      expect(goals.length, `${tag}: scorer rows`).toBeGreaterThanOrEqual(10)
      for (let i = 1; i < goals.length; i++) expect(goals[i], `${tag}: scorer ${i} goals do not increase`).toBeLessThanOrEqual(goals[i - 1])
      await expect(honours.getByTestId('honours-scorers-from')).toHaveCount(0)
      await shot(page, 'division', tag)

      await season1.getByTestId('btn-honours-table-1').tap()
      const sheet = page.getByTestId('honours-sheet')
      await expect(sheet).toBeVisible()
      const rows = sheet.locator('[data-testid^="honours-row-"]')
      await expect(rows).toHaveCount(20)
      const positions = await rows.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-position'))))
      expect(positions, `${tag}: final table positions`).toEqual(Array.from({ length: 20 }, (_, i) => i + 1))
      await expect(rows.first(), `${tag}: the champion heads the table`).toHaveAttribute('data-testid', `honours-row-${winner}`)
      await expectFits(page, '[data-testid="honours-sheet"]')
      await expectFits(page, '[data-testid="screen-league"]')
      await page.goBack()
      await expect(sheet).toHaveCount(0)
      await expect(page.getByTestId('screen-league')).toBeVisible()
      await expect(page.getByTestId('tables-division')).toBeVisible()

      const league = Math.floor(division / 2)
      const cup = `cup-league-${league}`
      await pickCompetition(page, cup)
      await expect(page.getByTestId('cups-name')).toHaveAttribute('data-cup', `league-${league}`)
      await page.getByTestId('tab-cup-honours').tap()
      const cupHonours = page.getByTestId('honours')
      await expect(cupHonours).toBeVisible({ timeout: 60_000 })
      const cupSeason1 = cupHonours.getByTestId('honours-season-1')
      await expect(cupSeason1).toBeVisible()
      await expect(cupSeason1).toHaveAttribute('data-club', /^\d+$/)
      await expect(cupHonours.getByTestId('btn-honours-table-1'), `${tag}: a cup has no final table key`).toHaveCount(0)
      const cupScorers = cupHonours.locator('[data-testid^="honours-scorer-"]')
      expect(await cupScorers.count(), `${tag}: cup scorer rows`).toBeGreaterThan(0)
      await shot(page, 'cup', tag)
    } finally {
      await context.close()
    }
  }
})

test('UI-3470: before the first season ends a division\'s Honours pane says when the first winner is written, at the phone and the MatePad in landscape', async ({ browser, baseURL }) => {
  test.setTimeout(600_000)
  const save = (await seasonSaves()).late
  for (const [tag, device] of SIZES) {
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await resumeSave(page, save)
      await closeMoments(page)
      await page.getByTestId('tab-league').tap()
      await expect(page.getByTestId('screen-league')).toBeVisible()
      await openSection(page, 'leagues')
      await page.getByTestId('tab-league-honours').tap()
      const honours = page.getByTestId('honours')
      await expect(honours).toBeVisible({ timeout: 60_000 })
      const none = honours.getByTestId('honours-none')
      await expect(none).toBeVisible()
      await expect(none).toHaveText(en['honours.none'])
      await expect(honours.getByTestId('honours-winners'), `${tag}: no winners list yet`).toHaveCount(0)
      const scorers = honours.locator('[data-testid^="honours-scorer-"]')
      expect(await scorers.count(), `${tag}: scorer rows`).toBeGreaterThan(0)
      await shot(page, 'none', tag)
    } finally {
      await context.close()
    }
  }
})
