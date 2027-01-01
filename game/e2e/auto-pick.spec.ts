// Auto-pick is one small key under the pitch, and its four lineup policies open in a sheet with their lines and Pick now
// (specs UI-410…UI-412). One career on seed e2e-1 on an Android phone (360×780, DPR 3, touch) reaches Home after the draft;
// UI-410 and UI-411 read Squad at the phone and the MatePad in landscape (1200×673) and in portrait (789×1084), the page resized
// on the same career; UI-412 closes the sheet each way at the phone. `G13AH_RED=1` marks every row as expected to fail, for the
// run on main's code. `G13AH_SHOTS=<folder>` saves Squad with the key as `lineup-<size>.png` and the open sheet as
// `sheet-<size>.png` there.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { openOwnSquad, toHome } from './flow.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const SEED = 'e2e-1'
const RED = process.env.G13AH_RED === '1'
const SHOTS = process.env.G13AH_SHOTS
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const

interface Box { x: number; y: number; width: number; height: number }
const box = async (l: Locator): Promise<Box> => (await l.boundingBox())!

/** The starters' and the bench's clones in their order, and the formation: what a closed sheet must leave as it was. */
async function held(p: Page): Promise<string> {
  await expect(p.getByTestId('lineup')).toHaveAttribute('data-busy', 'false')
  const ids = (section: string) => p.locator(`[data-testid="lineup-list"] li[data-section="${section}"] [data-testid^="pick-"]`)
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-clone')).join(','))
  return `${await p.getByTestId('pitch').getAttribute('data-formation')} | ${await ids('starter')} | ${await ids('bench')}`
}

test.describe('Auto-pick is one key under the pitch whose sheet holds the four lineup policies with their lines, on the phone and the MatePad', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, SEED)
  })
  test.afterAll(async () => { await p.context().close() })
  test.beforeEach(() => { test.fail(RED, 'red on main\'s code') })

  test('UI-410: the Auto-pick key stands under the pitch, at least 44 × 44 px, and no option, line or "?" key shows until it is tapped, at the phone and the MatePad in landscape and in portrait', async () => {
    test.setTimeout(180_000)
    await openOwnSquad(p)
    for (const s of SIZES) {
      await resize(p, s.size)
      const key = p.getByTestId('btn-auto-open')
      await expect(key, `${s.tag}: the key`).toBeVisible({ timeout: 5_000 })
      await expect(key).toHaveText(en['tactics.auto-pick'], { ignoreCase: true })
      await expect(key).toHaveAttribute('aria-expanded', 'false')
      const [k, pitch] = [await box(key), await box(p.locator('.lineup-pitch [data-testid="pitch"]'))]
      expect.soft(Math.min(k.width, k.height), `${s.tag}: the key's touch area`).toBeGreaterThanOrEqual(44)
      expect.soft(k.y, `${s.tag}: the key's top under the pitch's foot`).toBeGreaterThanOrEqual(pitch.y + pitch.height - 0.5)
      expect.soft(k.x, `${s.tag}: the key within the pitch's column`).toBeGreaterThanOrEqual(Math.max(0, pitch.x) - 0.5)
      expect.soft(k.x + k.width, `${s.tag}: the key within the pitch's column`).toBeLessThanOrEqual(pitch.x + pitch.width + 0.5)
      for (const id of ['auto-sheet', 'auto-policy-balanced', 'auto-policy-best', 'auto-policy-turnover', 'auto-policy-youth', 'auto-pick-line', 'policy-line-best', 'btn-auto-now', 'btn-auto-help', 'lineup-auto']) {
        await expect.soft(p.getByTestId(id), `${s.tag}: ${id} before the tap`).toHaveCount(0)
      }
      if (s.tag === 'landscape') {
        // the first screen holds the pitch and the key under it above the tab bar
        await p.evaluate(() => window.scrollTo(0, 0))
        const tabs = await box(p.getByTestId('tab-squad').locator('xpath=ancestor::*[contains(@class,"foot-bar")][1]'))
        const top = await box(key)
        expect.soft(top.y + top.height, `${s.tag}: the key above the tab bar on the first screen`).toBeLessThanOrEqual(tabs.y + 0.5)
      }
      if (SHOTS) { await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: `${SHOTS}/lineup-${s.tag}.png` }) }
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-411: the key opens a sheet with the Auto-pick line and the four policies, each an option with its whole line; a choice then Pick now fills the lineup, saved, and closes the sheet, at the phone and the MatePad in landscape and in portrait', async () => {
    test.setTimeout(180_000)
    await openOwnSquad(p)
    for (const [i, s] of SIZES.entries()) {
      await resize(p, s.size)
      await p.getByTestId('btn-auto-open').tap({ timeout: 10_000 })
      const sheet = p.getByTestId('auto-sheet')
      await expect(sheet, `${s.tag}: the sheet`).toBeVisible({ timeout: 5_000 })
      await expect(p.getByTestId('btn-auto-open')).toHaveAttribute('aria-expanded', 'true')
      await expect(sheet.getByTestId('auto-pick-line')).toHaveText(en['lineup.auto-line'])
      for (const policy of ['balanced', 'best', 'turnover', 'youth'] as const) {
        const option = sheet.getByTestId(`auto-policy-${policy}`)
        const line = `policy-line-${policy}`
        await expect(option.locator('.auto-option-name')).toHaveText(en[`lineup.policy.${policy}`], { ignoreCase: true })
        await expect(option.getByTestId(line)).toHaveText(en[`lineup.policy-line.${policy}`])
        const b = await box(option)
        expect.soft(Math.min(b.width, b.height), `${s.tag}: ${policy}'s touch area`).toBeGreaterThanOrEqual(44)
        // the whole line: no ellipsis, nothing scrolled out of its box (1 px for the rounding of its fractional line height), and
        // its box inside the option's
        const fit = await option.getByTestId(line).evaluate((el) => ({
          ellipsis: getComputedStyle(el).textOverflow === 'ellipsis', w: [el.scrollWidth, el.clientWidth], h: [el.scrollHeight, el.clientHeight],
        }))
        expect.soft(!fit.ellipsis && fit.w[0] <= fit.w[1] + 1 && fit.h[0] <= fit.h[1] + 1, `${s.tag}: ${line} shown whole (${JSON.stringify(fit)})`).toBe(true)
        const l = await box(option.getByTestId(line))
        expect.soft(l.y + l.height, `${s.tag}: ${line} inside its option`).toBeLessThanOrEqual(b.y + b.height + 0.5)
      }
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/sheet-${s.tag}.png` })
      // Balanced at one size, Best at the next: a choice only selects; Pick now closes the sheet and saves the lineup it fills
      const chosen = i % 2 === 0 ? 'balanced' : 'best'
      await sheet.getByTestId(`auto-policy-${chosen}`).tap()
      await expect(sheet.getByTestId(`auto-policy-${chosen}`), `${s.tag}: the chosen policy`).toHaveAttribute('aria-checked', 'true')
      await expect(sheet, `${s.tag}: the sheet before Pick now`).toBeVisible()
      await sheet.getByTestId('btn-auto-now').tap()
      await expect(sheet, `${s.tag}: the sheet after Pick now`).toHaveCount(0)
      await expect(p.getByTestId('lineup')).toHaveAttribute('data-busy', 'false')
      await expect(p.getByTestId('tactics-unsaved')).toHaveCount(0)
      await expect(p.getByTestId('btn-auto-open')).toHaveAttribute('aria-expanded', 'false')
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-412: Cancel, a tap outside the sheet and the browser\'s Back each close it with the lineup as it was, and Squad still shown', async () => {
    test.setTimeout(120_000)
    await openOwnSquad(p)
    const before = await held(p)
    const sheet = p.getByTestId('auto-sheet')
    const ways: [string, () => Promise<void>][] = [
      ['Cancel', () => p.getByTestId('btn-auto-cancel').tap()],
      ['a tap outside', async () => { const b = await box(sheet); await p.touchscreen.tap(b.x + b.width / 2, Math.max(4, b.y - 20)) }],
      ['Back', () => p.goBack().then(() => undefined)],
    ]
    for (const [way, close] of ways) {
      await p.getByTestId('btn-auto-open').tap({ timeout: 10_000 })
      await expect(sheet, `the sheet before ${way}`).toBeVisible({ timeout: 5_000 })
      await close()
      await expect(sheet, `${way} closes the sheet`).toHaveCount(0)
      await expect(p.getByTestId('lineup'), `Squad after ${way}`).toBeVisible()
      expect(await held(p), `the lineup after ${way}`).toBe(before)
    }
  })
})
