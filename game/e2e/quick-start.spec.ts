// UI-3482 and UI-3483: Quick start, under New career on Start, creates a career with the default choices in one tap and opens
// the first friendly's pre-match. One career on seed e2e-1 at the phone (360×780): the key and its line, the pre-match, Back to
// Home on the window day, the drafted squad and no deal of the user's club, then Result only to the friendly's summary.
// `QUICK_SHOTS=<folder>` saves `start-phone.png`, `start-landscape.png`, `pre-match-phone.png` and `pre-match-landscape.png`.
import fs from 'node:fs'

import { expect, test } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { bootReady, homeOnSeed, openOwnSquad, openTransfers, throughSummary, transfersToHome } from './flow.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const SEED = 'e2e-1'
const SHOTS = process.env.QUICK_SHOTS
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
] as const

test('UI-3482: Quick start stands under New career with its line, and one tap opens the friendly\'s pre-match whose Back leads to Home on the window day with no decision waiting', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  const ctx = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await ctx.newPage()
  try {
    await page.goto(`/?seed=${SEED}`)
    await bootReady(page)
    const newCareer = page.getByTestId('btn-new-career')
    const key = page.getByTestId('btn-quick-start')
    const line = page.getByTestId('quick-start-about')
    await expect(key).toBeVisible()
    await expect(key).toHaveText(en['start.quick-start'])
    await expect(line).toHaveText(en['start.quick-start-about'])
    await expect(key).toHaveAttribute('aria-describedby', 'quick-start-about')
    const [newBox, keyBox, lineBox] = await Promise.all([newCareer.boundingBox(), key.boundingBox(), line.boundingBox()])
    expect(newBox, 'New career has a box').not.toBeNull()
    expect(keyBox, 'Quick start has a box').not.toBeNull()
    expect(lineBox, 'the line has a box').not.toBeNull()
    const width = page.viewportSize()!.width
    expect(keyBox!.y, 'the key stands under New career').toBeGreaterThanOrEqual(newBox!.y + newBox!.height - 0.5)
    expect(lineBox!.y, 'the line stands under the key').toBeGreaterThanOrEqual(keyBox!.y + keyBox!.height - 0.5)
    expect(Math.abs(keyBox!.width - newBox!.width), 'the key has New career\'s width').toBeLessThanOrEqual(1)
    for (const box of [keyBox!, lineBox!]) {
      expect(box.x, 'inside the screen at the left').toBeGreaterThanOrEqual(-0.5)
      expect(box.x + box.width, 'inside the screen at the right').toBeLessThanOrEqual(width + 0.5)
    }

    await key.tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible({ timeout: 180_000 })
    await expect(page.getByTestId('btn-watch')).toBeEnabled()
    await expect(page.getByTestId('btn-result-only')).toBeEnabled()
    const [watchBox, onlyBox] = await Promise.all([page.getByTestId('btn-watch').boundingBox(), page.getByTestId('btn-result-only').boundingBox()])
    expect(Math.abs(watchBox!.y - onlyBox!.y), 'Result only beside Watch').toBeLessThanOrEqual(2)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(page.getByTestId('home-phase')).toContainText(en['phase.summer-window'].replace('{day}', '5'))
    await expect(page.locator('[data-testid="decision"]')).toHaveCount(0)
    await expect(page.getByTestId('btn-decisions-waiting')).toHaveCount(0)
  } finally {
    await ctx.close()
  }
})

test('UI-3483: after Quick start the squad is the drafted one with no deal of the user\'s club, and Result only plays the friendly to its summary', async ({ browser, baseURL }) => {
  test.setTimeout(420_000)
  // the same seed created the ordinary way gives the drafted squad and its Home line
  const refCtx = await newChosenContext(browser, { ...PHONE, baseURL })
  const refPage = await refCtx.newPage()
  let drafted: number[] = []
  let draftedText = ''
  try {
    await homeOnSeed(refPage, SEED)
    await expect(refPage.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
    draftedText = await refPage.getByTestId('home-squad').innerText()
    drafted = await openOwnSquad(refPage)
  } finally {
    await refCtx.close()
  }
  expect(drafted.length, 'the drafted squad holds clones').toBeGreaterThan(0)

  const ctx = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await ctx.newPage()
  try {
    await page.goto(`/?seed=${SEED}`)
    await bootReady(page)
    if (SHOTS) {
      fs.mkdirSync(SHOTS, { recursive: true })
      for (const { tag, size } of SIZES) {
        await resize(page, size)
        await page.waitForTimeout(300)
        await page.screenshot({ path: `${SHOTS}/start-${tag}.png` })
      }
      await resize(page, PHONE.viewport)
    }
    await page.getByTestId('btn-quick-start').tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible({ timeout: 180_000 })
    if (SHOTS) {
      for (const { tag, size } of SIZES) {
        await resize(page, size)
        await page.waitForTimeout(300)
        await page.screenshot({ path: `${SHOTS}/pre-match-${tag}.png` })
      }
      await resize(page, PHONE.viewport)
    }
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(page.getByTestId('home-squad')).toContainText('goalkeepers')
    expect(await page.getByTestId('home-squad').innerText(), 'Home names the drafted squad').toBe(draftedText)
    await expect(page.getByTestId('club-moves')).toHaveCount(0)
    const squad = await openOwnSquad(page)
    expect([...squad].sort((a, b) => a - b), 'Squad holds the drafted clones').toEqual([...drafted].sort((a, b) => a - b))
    await openTransfers(page)
    await expect(page.getByTestId('transfers-deals')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    await page.getByTestId('btn-transfers-scope-club').tap()
    await expect(page.getByTestId('transfers-deals')).toContainText(en['transfers.none-club'])
    await transfersToHome(page)
    const go = page.getByTestId('tab-continue')
    await expect(go).toHaveAttribute('data-action', 'play-friendly')
    await expect(go).toBeEnabled({ timeout: 60_000 })
    await go.tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    await page.getByTestId('btn-result-only').tap()
    await expect(page.getByTestId('screen-friendly-result')).toBeVisible({ timeout: 120_000 })
    await throughSummary(page)
  } finally {
    await ctx.close()
  }
})
