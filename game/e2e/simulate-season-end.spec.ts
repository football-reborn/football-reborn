// specs/game-ui-stops.tsv UI-3150: Simulate to… Season end after the winter window offers Season end alone and stops at season
// 1's season review, never starting the next season by itself. On the phone (360×780, DPR 3, touch), season-saves.ts's `last`
// save (season 1 at matchday 37 before the user's match, decisions answered) is resumed from Start; Simulate to… opened from Home
// offers Season end alone with its line under it; with Bids and talks off the run's round results are walked through (a bid that
// stops the run walked away from and Season end chosen again); Season complete opens for season 1; back on Home the phase is
// still season 1's Season review and the sixth tab reads Next season; pressing it, and only it, leaves the season's summary.
import { expect, test } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { PHONE } from './devices.ts'
import { homeSettled, runStarted, resumeSave, setSimulateSwitches } from './flow.ts'
import { seasonSaves } from './season-saves.ts'
import { newChosenContext } from './context.ts'

const MATCH_MS = 600_000

test('UI-3150: Simulate to… Season end after the winter window offers Season end alone and stops at season 1\'s review, and only Next season leaves it', async ({ browser, baseURL }) => {
  test.setTimeout(MATCH_MS)
  const save = (await seasonSaves()).last
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await context.newPage()
  try {
    await resumeSave(page, save)
    await page.getByTestId('btn-simulate').tap()
    await expect(page.getByTestId('dialog-simulate')).toBeVisible()
    await expect(page.getByTestId('btn-simulate-next-window')).toHaveCount(0)
    await expect(page.getByTestId('btn-simulate-window-end')).toHaveCount(0)
    await expect(page.getByTestId('simulate-line-season-end')).toContainText('stops at the season review')
    await setSimulateSwitches(page, { talks: false })
    await page.getByTestId('btn-simulate-season-end').tap()
    await runStarted(page)

    const results = page.getByTestId('btn-results-continue')
    const decision = page.locator('[data-testid^="btn-walk-away-"], [data-testid^="btn-decline-all-"], [data-testid="btn-auto-sign"]').first()
    const seasonComplete = page.getByTestId('screen-season-complete')
    for (let runs = 0; runs < 10; runs++) {
      await expect(results.or(decision).or(seasonComplete).first(), 'the run stops: round results, a decision or Season complete').toBeVisible({ timeout: 180_000 })
      if (await seasonComplete.isVisible()) break
      if (await results.isVisible()) {
        await results.tap()
        await expect(page.locator('[data-testid="screen-home"], [data-testid="screen-season-complete"]').first()).toBeVisible({ timeout: 60_000 })
      }
      if (await seasonComplete.isVisible()) break
      // a bid stopped the run: walk away from it and choose Season end again
      await expect(page.getByTestId('simulate-stop')).toHaveAttribute('data-reason', 'decision')
      await homeSettled(page, 60_000)
      await page.getByTestId('btn-simulate').tap()
      await expect(page.getByTestId('dialog-simulate')).toBeVisible()
      await expect(page.getByTestId('btn-simulate-season-end')).toBeVisible()
      await setSimulateSwitches(page, { talks: false })
      await page.getByTestId('btn-simulate-season-end').tap()
      await runStarted(page)
    }

    await expect(seasonComplete).toBeVisible()
    await expect(seasonComplete).toContainText(en['season.title'].replace('{season}', '1'))
    await page.getByTestId('btn-season-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    const phase = page.getByTestId('home-phase')
    await expect(phase).toContainText('Season 1')
    await expect(phase).toContainText(en['phase.summary'])
    const tab = page.getByTestId('tab-continue')
    await expect(tab).toHaveText(en['tab.next-season'])
    // only the sixth tab leaves the season's summary
    await tab.tap()
    await expect(phase).not.toContainText(en['phase.summary'])
    await expect(phase).toContainText('Season 2', { timeout: 60_000 })
    await expect(phase).toContainText(en['phase.youth-draft'])
  } finally {
    await context.close()
  }
})
