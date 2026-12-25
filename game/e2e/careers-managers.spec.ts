// A second career's managers (specs/game-ui-careers.tsv UI-065). One career on seed e2e-1 at the phone size, its Home and own Squad
// read, then back to Start without a reload and a second career started with the first coach and the first name Remo: its Home and
// own Squad must name its own manager, Remo, from their first view.
import { expect, test } from '@playwright/test'

import { PHONE } from './devices.ts'
import { homeOnSeed, newCareer, openOwnSquad } from './flow.ts'

test.use({ ...PHONE })

const SEED = 'e2e-1'

test('UI-065: a second career started from Start on the same seed shows its own manager, Remo, on Home and own Squad from their first view, with no page reload', async ({ page }) => {
  test.setTimeout(600_000)

  // the first career: seed e2e-1, the first coach and his drawn first name, draft auto-completed
  await homeOnSeed(page, SEED)
  await expect(page.getByTestId('home-manager-key')).toBeVisible({ timeout: 60_000 })
  const first = (await page.getByTestId('home-manager-key').innerText()).trim()
  expect(first).not.toBe('')
  await openOwnSquad(page)
  await page.getByTestId('tab-home').tap()
  await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })

  // back to Start, the page kept (the managers live in its memory)
  await page.getByTestId('btn-to-start').tap()
  await expect(page.getByTestId('btn-new-career')).toBeVisible({ timeout: 60_000 })

  // the second career: the first coach, the first name Remo, draft auto-completed
  await newCareer(page)
  await page.locator('[data-testid^="row-coach-"]').first().tap()
  await page.getByTestId('btn-choose-coach').tap()
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
  await page.getByTestId('input-first-name').fill('Remo')
  await page.getByTestId('btn-draw-world').tap()
  await page.getByTestId('btn-tt-continue').tap()
  await page.getByTestId('btn-draw-all').tap()
  await expect(page.locator('[data-testid^="row-club-"][aria-pressed="true"]')).toHaveCount(1)
  await page.getByTestId('btn-start-career').tap()
  await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await page.getByTestId('btn-auto-complete').tap()
  await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })

  // Home names the new career's manager, not the first career's
  await expect(page.getByTestId('home-manager-key')).toHaveText(/^Remo /, { timeout: 10_000 })
  const second = (await page.getByTestId('home-manager-key').innerText()).trim()
  expect(second).not.toBe(first)

  // own Squad names the same manager
  await openOwnSquad(page)
  await expect(page.getByTestId('squad-manager').getByTestId('manager-key')).toHaveText(/^Remo /, { timeout: 10_000 })
})
