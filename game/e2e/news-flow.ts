// The flows the news specs share: start a career on a seed to the Home on window day 1 (UI-457, UI-459, UI-2503), and play matchdays by Result only.
import { expect, type Page } from '@playwright/test'

import { bootReady, goKey, homeSettled, newCareer, nextWindowDay, playCupDay, throughSummary } from './flow.ts'

export interface Started { clubId: number; coachId: number; firstName: string }

/** Start → the first coach → his first name → Draw all → the suggested club → Start career → Auto-complete → Home on window day 1. */
export async function toHome(page: Page, seed: string): Promise<Started> {
  await page.goto(`/?seed=${seed}`)
  await bootReady(page)
  await newCareer(page)
  const coachRow = page.locator('[data-testid^="row-coach-"]').first()
  const coachId = Number((await coachRow.getAttribute('data-testid'))!.replace('row-coach-', ''))
  await coachRow.tap()
  await page.getByTestId('btn-choose-coach').tap()
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
  const firstName = await page.getByTestId('input-first-name').inputValue()
  await page.getByTestId('btn-draw-world').tap()
  await page.getByTestId('btn-tt-continue').tap()
  await page.getByTestId('btn-draw-all').tap()
  const selected = page.locator('[data-testid^="row-club-"][aria-pressed="true"]')
  await expect(selected).toHaveCount(1)
  const clubId = Number((await selected.getAttribute('data-testid'))!.replace('row-club-', ''))
  await page.getByTestId('btn-start-career').tap()
  await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await page.getByTestId('btn-auto-complete').tap()
  await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  await homeSettled(page, 60_000)
  return { clubId, coachId, firstName }
}

/** Next window day to the end of the window, then `n` matchdays, each by Result only, its summary and results passed. */
export async function playMatchdays(page: Page, n: number): Promise<void> {
  for (;;) {
    await homeSettled(page, 60_000)
    if (await goKey(page, 'play-matchday').isVisible()) break
    await nextWindowDay(page)
  }
  for (let md = 0; md < n; md++) {
    await homeSettled(page, 60_000)
    // a cup day between two matchdays is played first, by Result only, as news-ref.ts plays it
    if (await page.getByTestId('tab-continue').getAttribute('data-action') === 'play-cup-day') {
      await playCupDay(page)
      await homeSettled(page, 60_000)
    }
    const go = goKey(page, 'play-matchday')
    const opens = await go.getAttribute('data-opens') === 'pre-match'
    await go.tap()
    if (opens) {
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      await page.getByTestId('btn-result-only').tap()
    }
    await throughSummary(page, 120_000)
  }
  await homeSettled(page, 60_000)
}
