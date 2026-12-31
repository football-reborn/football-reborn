// specs/game-ui-honours.tsv UI-3471: the user's seasons page, opened from Home beside the board's confidence and from Almanac's
// World tab, at the phone (360×780) and the MatePad in landscape (1200×673): the manager at work, his season, its place equal to
// the user's finish in History, and Back returning Home. `G418_SHOTS=<folder>` saves the page there as
// `user-seasons-<phone|landscape>.png`.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { newChosenContext } from './context.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { closeMoments, expectFits, resumeSave } from './flow.ts'
import { seasonSaves } from './season-saves.ts'

const SIZES = [['phone', PHONE], ['landscape', MATEPAD_LANDSCAPE]] as const

async function shot(page: Page, tag: string): Promise<void> {
  if (!process.env.G418_SHOTS) return
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${process.env.G418_SHOTS}/user-seasons-${tag}.png` })
}

test('UI-3471: the user\'s seasons page from Home and Almanac\'s World tab, with his manager\'s season and finish, at the phone and the MatePad in landscape', async ({ browser, baseURL }) => {
  test.setTimeout(600_000)
  const save = (await seasonSaves()).summary
  for (const [tag, device] of SIZES) {
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await resumeSave(page, save)
      await closeMoments(page)
      await expect(page.getByTestId('screen-home')).toBeVisible()

      // the user's finish, read from History in the Almanac's World tab
      await page.getByTestId('btn-open-almanac').tap()
      await expect(page.getByTestId('screen-almanac')).toBeVisible()
      await page.getByTestId('world-filter-players').tap()
      const historyKey = page.getByTestId('btn-open-history')
      await expect(historyKey).toBeVisible({ timeout: 60_000 })
      await historyKey.tap()
      await expect(page.getByTestId('history-season-1')).toBeVisible({ timeout: 60_000 })
      const position = await page.getByTestId('history-season-1').getAttribute('data-position')
      expect(position, `${tag}: the user's season 1 finish`).toMatch(/^\d+$/)
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-almanac')).toBeVisible()
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()

      // Home's key opens the page
      const key = page.getByTestId('btn-home-user-seasons')
      await expect(key).toBeVisible()
      await expect(key).toHaveText(en['seasons.title'])
      await key.tap()
      await expect(page.getByTestId('screen-user-seasons')).toBeVisible()
      const managers = page.getByTestId('user-seasons-manager')
      await expect(managers).toHaveCount(1)
      const manager = managers.first()
      await expect(manager).toHaveAttribute('data-seasons', '1')
      await expect(manager).toHaveAttribute('data-trophies', /^\d+$/)
      const seasons = manager.getByTestId('user-season')
      await expect(seasons).toHaveCount(1)
      const season = seasons.first()
      await expect(season).toHaveAttribute('data-season', '1')
      await expect(season).toHaveAttribute('data-place', position!)
      await expect(season.getByTestId('user-season-place')).toBeVisible()
      await expectFits(page, '[data-testid="screen-user-seasons"]')
      await shot(page, tag)
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()

      // the Almanac's World tab has the same key
      await page.getByTestId('btn-open-almanac').tap()
      await expect(page.getByTestId('screen-almanac')).toBeVisible()
      await page.getByTestId('world-filter-players').tap()
      const worldKey = page.getByTestId('btn-open-user-seasons')
      await expect(worldKey).toBeVisible({ timeout: 60_000 })
      await worldKey.tap()
      await expect(page.getByTestId('screen-user-seasons')).toBeVisible()
      await expect(page.getByTestId('user-seasons-manager')).toHaveCount(1)
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-almanac')).toBeVisible()
    } finally {
      await context.close()
    }
  }
})
