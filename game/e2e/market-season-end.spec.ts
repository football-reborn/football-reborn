// UI-3466: at the season's end no purchase can be agreed, so Market's closed-window line stands without its Why key, at the phone and
// the MatePad in landscape. `G409_SHOTS=<folder>` saves the page as `why-<phone|landscape>.png`.
// UI-3467: the card of a clone who joined another club this season says when offers open and not that he would join next season.
// `G412_SHOTS=<folder>` saves it as `moved-<phone|landscape>.png`.
import { expect, test } from '@playwright/test'

import { newChosenContext } from './context.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { closeMoments, resumeSave } from './flow.ts'
import { seasonSaves } from './season-saves.ts'

test('UI-3466: at the season\'s end the closed-window line has no Why key', async ({ browser, baseURL }) => {
  test.setTimeout(600_000)
  const save = (await seasonSaves()).summary
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await context.newPage()
  try {
    await resumeSave(page, save)
    await closeMoments(page)
    await page.getByTestId('tab-market').tap()
    for (const [tag, size] of [['phone', PHONE.viewport], ['landscape', MATEPAD_LANDSCAPE.viewport]] as const) {
      await page.setViewportSize(size)
      await expect(page.getByTestId('market-closed'), `${tag}: the line names the summer window`).toHaveAttribute('data-next', 'summer')
      await expect(page.getByTestId('btn-market-why'), `${tag}: no Why key`).toHaveCount(0)
      if (process.env.G409_SHOTS) {
        await page.waitForTimeout(1500)
        await page.screenshot({ path: `${process.env.G409_SHOTS}/why-${tag}.png` })
      }
    }
  } finally {
    await context.close()
  }
})

test('UI-3467: at the season\'s end the card of a clone who moved this season says when offers open, with no next-season note', async ({ browser, baseURL }) => {
  test.setTimeout(600_000)
  const { summary, moved } = await seasonSaves()
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await context.newPage()
  try {
    await resumeSave(page, summary)
    await closeMoments(page)
    await page.getByTestId('tab-market').tap()
    await page.getByTestId('btn-market-reach-all').tap()
    await expect(page.getByTestId('market-search')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
    await page.getByTestId('input-market-name').pressSequentially(moved.code.toLowerCase())
    await expect(page.getByTestId('market-count')).toHaveAttribute('data-count', '1', { timeout: 10_000 })
    await page.getByTestId(`row-clone-${moved.cloneId}`).tap()
    const card = page.getByTestId('dialog-card')
    await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    for (const [tag, size] of [['phone', PHONE.viewport], ['landscape', MATEPAD_LANDSCAPE.viewport]] as const) {
      await page.setViewportSize(size)
      await expect(card.getByTestId('card-offer-reason'), `${tag}: when offers open`).toHaveAttribute('data-reason', 'window-closed')
      await expect(card.getByTestId('card-next-season'), `${tag}: no next-season note`).toHaveCount(0)
      if (process.env.G412_SHOTS) {
        await page.waitForTimeout(1500)
        await page.screenshot({ path: `${process.env.G412_SHOTS}/moved-${tag}.png` })
      }
    }
  } finally {
    await context.close()
  }
})
