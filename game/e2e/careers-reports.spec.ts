// A resumed career's match report (specs/game-ui-careers.tsv UI-2511). Career A on seed e2e-1 at the phone size is simulated to
// matchday 1 and left for Start through Home's key. The page is loaded again and career B, on the same seed with the same choices,
// is played to matchday 3, each matchday by Result only with its summary's Commentary read, then left for Start through Home's key
// without a page load. Career A is resumed from its row and its matchday 1 played by Result only: its Commentary must be read from
// its own match's record from kick-off to full time.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { PHONE } from './devices.ts'
import { goKey, homeOnSeed, playCupDay, simulateToMatchday, throughSummary } from './flow.ts'

test.use({ ...PHONE })

const SEED = 'e2e-1'

/**
 * Plays the next matchday by Result only and reads its summary's Commentary, playing the cup day first when that is the sixth tab's
 * action. Returns the number of commentary lines read.
 */
async function playAndReadCommentary(page: Page, check?: (lines: Locator) => Promise<void>): Promise<number> {
  const tab = page.getByTestId('tab-continue')
  await expect(tab).toBeEnabled({ timeout: 60_000 })
  if (await tab.getAttribute('data-action') === 'play-cup-day') await playCupDay(page)
  await goKey(page, 'play-matchday').tap()
  await expect(page.getByTestId('screen-pre-match')).toBeVisible()
  await page.getByTestId('btn-result-only').tap()
  await expect(page.getByTestId('screen-matchday-result')).toBeVisible({ timeout: 60_000 })
  await page.getByTestId('report-tab-commentary').tap()
  const lines = page.getByTestId('report-line')
  if (check) await check(lines)
  else await expect(lines.first()).toBeVisible({ timeout: 30_000 })
  const count = await lines.count()
  await page.getByTestId('report-tab-summary').tap()
  await throughSummary(page)
  return count
}

test('UI-2511: a career resumed from Start after a second career on the same seed played further shows its own match report, its Commentary from kick-off to full time, with no page load', async ({ page }) => {
  test.setTimeout(900_000)

  // career A: seed e2e-1, simulated to matchday 1, left for Start
  await homeOnSeed(page, SEED)
  await simulateToMatchday(page, 1)
  await page.getByTestId('btn-to-start').tap()
  await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 60_000 })
  const rows = page.locator('[data-testid^="btn-resume-"]')
  await expect(rows).toHaveCount(1)
  const aRow = (await rows.first().getAttribute('data-testid'))!

  // career B: the page loaded again, same seed and choices, played to matchday 3 with each matchday's commentary read
  const accept = (d: { accept(): Promise<void> }) => { void d.accept() }
  page.on('dialog', accept)
  await homeOnSeed(page, SEED)
  page.off('dialog', accept)
  await simulateToMatchday(page, 1)
  for (let md = 1; md <= 3; md++) {
    expect(await playAndReadCommentary(page), `matchday ${md} of the second career shows its commentary`).toBeGreaterThan(0)
  }
  await page.getByTestId('btn-to-start').tap()
  await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 60_000 })

  // career A resumed without a page load: matchday 1 played by Result only, its Commentary runs from kick-off to full time
  await page.getByTestId(aRow).tap()
  await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
  const cause = "the resumed career's report reads its own record"
  const count = await playAndReadCommentary(page, async (lines) => {
    await expect(lines.first(), cause).toBeVisible({ timeout: 30_000 })
    const minutes = await lines.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-minute'))))
    expect(minutes.length, cause).toBeGreaterThan(0)
    expect(minutes[0], cause).toBeLessThanOrEqual(1)
    expect(minutes[minutes.length - 1], cause).toBeGreaterThanOrEqual(90)
  })
  expect(count, cause).toBeGreaterThan(0)
})
