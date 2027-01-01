// At the season's end (phases summary and youth-draft) the engine refuses every lineup and tactics command (specs/game-ui-squad-place.tsv
// UI-3462, UI-3463): Squad's Auto-pick key, its rows' taps and its captains' and takers' keys close, the hint says why, and Tactics
// shows the same line above disabled formation keys, select and sliders. The delegation switches keep working. UI-3462 checks the
// `summary` save at the phone (360×780) and the MatePad in landscape (1200×673); UI-3463 advances the `draft` save through the youth
// draft to season 2's summer window, where the Auto-pick key works again. The store's refusal clearing is game/test/lineup-closed.test.ts.
// UI-3465 plays the `last` save past the review: the lines above the closed lineup name the clones who left. `G405_SHOTS=<folder>`
// saves them as `left-<phone|landscape>.png`.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { closeMoments, goKey, homeSettled, openOwnSquad, resumeSave, simulate } from './flow.ts'
import { seasonOneSaves, seasonSaves, type Saved } from './season-saves.ts'
import { newChosenContext } from './context.ts'

/** A career whose eleven at season 1's end holds clones who leave as it closes (UI-3465). */
const LEFT_SEED = 'e2e-4'

const SIZES = [['phone', PHONE.viewport], ['landscape', MATEPAD_LANDSCAPE.viewport]] as const

/** The eleven and the bench of the lineup on screen, in their order. */
const lineupIds = (page: Page) => page.locator('[data-testid="lineup-list"] li[data-section="starter"] [data-testid^="pick-"], [data-testid="lineup-list"] li[data-section="bench"] [data-testid^="pick-"]')
  .evaluateAll((els) => els.map((e) => e.getAttribute('data-clone')))

/** The `last` save with a lineup of the user's, run to season 1's review and back to Home. */
async function toSeasonEnd(page: Page, save: Saved): Promise<void> {
  await resumeSave(page, save)
  await closeMoments(page)
  // the save was played under the AI rule, so the club holds no stored lineup: give it one while the season is open
  await openOwnSquad(page)
  await expect(page.getByTestId('lineup')).toHaveAttribute('data-ready', 'true')
  await page.getByTestId('tab-home').tap()
  await homeSettled(page, 120_000)
  // Simulate to… Season end with all four switches on from matchday 37 runs to season 1's review
  await simulate(page, 'season-end', { lineup: true, captains: true, tactics: true, talks: true })
  const results = page.getByTestId('btn-results-continue')
  const seasonComplete = page.getByTestId('screen-season-complete')
  for (let runs = 0; runs < 10; runs++) {
    await expect(results.or(seasonComplete).first(), 'the run stops: round results or Season complete').toBeVisible({ timeout: 180_000 })
    if (await seasonComplete.isVisible()) break
    await results.tap()
    await expect(page.locator('[data-testid="screen-home"], [data-testid="screen-season-complete"]').first()).toBeVisible({ timeout: 60_000 })
    if (await seasonComplete.isVisible()) break
  }
  await expect(seasonComplete).toBeVisible()
  await page.getByTestId('btn-season-home').tap()
}

test('UI-3462: at the season\'s end Squad and Tactics close their controls and say so, at the phone and the MatePad in landscape', async ({ browser, baseURL }) => {
  test.setTimeout(900_000)
  const save = (await seasonSaves()).last
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await context.newPage()
  try {
    await toSeasonEnd(page, save)
    await expect(page.getByTestId('home-phase')).toContainText(en['phase.summary'])
    for (const [tag, size] of SIZES) {
      await page.setViewportSize(size)
      await page.waitForTimeout(300)

      // Squad: Auto-pick, the row and pitch taps, the captains' and takers' keys are closed; the hint says so
      await openOwnSquad(page)
      const auto = page.getByTestId('btn-auto-open')
      await expect(auto, `${tag}: the Auto-pick key is disabled`).toBeDisabled()
      const hint = page.getByTestId('swap-hint')
      await expect(hint, `${tag}: the closed hint`).toHaveText(en['lineup.closed'])
      await expect(hint).toHaveAttribute('role', 'status')
      await expect(page.getByTestId('tactics-problems'), `${tag}: no problems panel`).toHaveCount(0)
      await expect(page.getByTestId('tactics-unsaved'), `${tag}: no unsaved line`).toHaveCount(0)
      await expect(page.locator('[data-testid^="msg-rejection-"]'), `${tag}: no refusal`).toHaveCount(0)
      expect(await page.locator('[data-testid="set-pieces"] .list-places button').evaluateAll((els) => els.length > 0 && els.every((e) => (e as HTMLButtonElement).disabled)),
        `${tag}: the captains' and takers' keys are disabled`).toBe(true)

      const before = await lineupIds(page)
      const row = page.locator('[data-testid="lineup-list"] li[data-section="stands"] [data-testid^="pick-"]:not([disabled])').first()
      await expect(row).toBeVisible()
      await row.tap()
      await expect(page.locator('[data-testid^="pick-"][aria-pressed="true"]'), `${tag}: a row tap selects nothing`).toHaveCount(0)
      const shirt = page.locator('.lineup-pitch .pitch-slot[data-clone]:not([data-clone=""])').first()
      await expect(shirt).toBeVisible()
      await shirt.tap()
      await expect(page.locator('[data-testid^="pick-"][aria-pressed="true"]'), `${tag}: a shirt tap selects nothing`).toHaveCount(0)
      await expect(page.locator('.pitch-slot[aria-pressed="true"]')).toHaveCount(0)
      expect(await lineupIds(page), `${tag}: no swap`).toEqual(before)
      await expect(hint).toHaveText(en['lineup.closed'])

      // the captains' delegation switch still works
      const captainsSwitch = page.getByTestId('switch-delegate-captains')
      await expect(captainsSwitch, `${tag}: the captains' switch is enabled`).toBeEnabled()
      await captainsSwitch.tap()
      await expect(page.getByTestId('delegated-captains')).toBeVisible()
      await captainsSwitch.tap()
      await expect(page.getByTestId('delegated-captains')).toHaveCount(0)

      // Tactics: the closed line stands above disabled formation keys, select and sliders
      await page.getByTestId('tab-tactics').tap()
      await expect(page.getByTestId('tactics')).toHaveAttribute('data-ready', 'true')
      const closed = page.getByTestId('tactics-closed')
      await expect(closed, `${tag}: the closed line`).toBeVisible()
      await expect(closed).toHaveText(en['lineup.closed'])
      await expect(closed).toHaveAttribute('role', 'status')
      await expect(page.locator('[data-testid^="msg-rejection-"]'), `${tag}: no refusal on Tactics`).toHaveCount(0)
      const formations = page.locator('[data-testid^="btn-formation-"]')
      await expect(formations.first()).toBeVisible()
      expect(await formations.evaluateAll((els) => els.length > 0 && els.every((e) => (e as HTMLButtonElement).disabled)),
        `${tag}: the formation keys are disabled`).toBe(true)
      await expect(page.getByTestId('select-formation'), `${tag}: the select is disabled`).toBeDisabled()
      const sliders = page.locator('[data-testid^="btn-slider-"]')
      expect(await sliders.evaluateAll((els) => els.length > 0 && els.every((e) => (e as HTMLButtonElement).disabled)),
        `${tag}: the sliders are disabled`).toBe(true)
      const line = (await closed.boundingBox())!
      const keysTop = Math.min(...await formations.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top)))
      const sliderTop = Math.min(...await sliders.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top)))
      expect(line.y + line.height, `${tag}: the closed line above the formation keys`).toBeLessThanOrEqual(keysTop + 0.5)
      expect(line.y + line.height, `${tag}: the closed line above the sliders`).toBeLessThanOrEqual(sliderTop + 0.5)

      // the tactics' delegation switch still works
      const tacticsSwitch = page.getByTestId('switch-delegate-tactics')
      await expect(tacticsSwitch, `${tag}: the tactics' switch is enabled`).toBeEnabled()
      await tacticsSwitch.tap()
      await expect(page.getByTestId('delegated-tactics')).toBeVisible()
      await tacticsSwitch.tap()
      await expect(page.getByTestId('delegated-tactics')).toHaveCount(0)
    }
  } finally { await context.close() }
})

/** Season 2's youth draft after season 1's end: Auto-pick the user's two picks through to season 2's summer window. */
async function toSummerWindow(page: Page): Promise<void> {
  await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
  await page.getByTestId('btn-open-youth-draft').tap()
  await expect(page.getByTestId('screen-youth-draft')).toBeVisible()
  await expect(page.getByTestId('youth-clock')).toHaveAttribute('data-own', 'true', { timeout: 60_000 })
  await page.getByTestId('btn-youth-auto').tap()
  await expect(page.getByTestId('youth-clock')).toContainText('Round 2', { timeout: 120_000 })
  await expect(page.getByTestId('youth-clock')).toHaveAttribute('data-own', 'true')
  await page.getByTestId('btn-youth-auto').tap()
  await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
  const summer = en['phase.summer-window'].split('{')[0].trim()
  await expect(page.getByTestId('home-phase')).toContainText('Season 2', { timeout: 120_000 })
  await expect(page.getByTestId('home-phase')).toContainText(summer)
}

test('UI-3463: after the season\'s end the Auto-pick key works again', async ({ browser, baseURL }) => {
  test.setTimeout(600_000)
  const save = (await seasonSaves()).draft
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await context.newPage()
  try {
    await resumeSave(page, save)
    await toSummerWindow(page)
    // the lineup is open again: Auto-pick is enabled and opens its sheet
    await openOwnSquad(page)
    const auto = page.getByTestId('btn-auto-open')
    await expect(auto).toBeEnabled()
    await expect(page.getByTestId('swap-hint')).toHaveText(en['lineup.swap-hint'])
    await auto.tap()
    await expect(page.getByTestId('auto-sheet')).toBeVisible()
    await page.getByTestId('btn-auto-cancel').tap()
    await expect(page.getByTestId('auto-sheet')).toHaveCount(0)
  } finally { await context.close() }
})

test('UI-3465: a clone who left at the season\'s end is named above the lineup until the new season fills his place', async ({ browser, baseURL }) => {
  test.setTimeout(900_000)
  const save = (await seasonOneSaves(LEFT_SEED)).last
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await context.newPage()
  try {
    await toSeasonEnd(page, save)
    await goKey(page, 'continue').tap()
    await expect(page.getByTestId('btn-open-youth-draft').or(page.getByTestId('screen-youth-draft')).first()).toBeVisible({ timeout: 180_000 })
    await page.getByTestId('tab-squad').tap()
    await expect(page.getByTestId('lineup')).toHaveAttribute('data-ready', 'true')
    await expect(page.getByTestId('swap-hint')).toHaveText(en['lineup.closed'])
    const lines = page.getByTestId('tactics-problems').locator('li')
    const texts = [en['lineup.problem.not-in-club'], en['lineup.problem.bench.not-in-club']].map((x) => x.split('{name}')[1])
    for (const [tag, size] of SIZES) {
      await page.setViewportSize(size)
      await expect(lines.first(), `${tag}: a clone who left`).toBeVisible()
      const empty = await page.locator('.lineup-pitch .pitch-slot').evaluateAll((els) => els.filter((e) => !e.getAttribute('data-clone')).length)
      await expect(page.locator('[data-testid="tactics-problems"] li[data-code="not-in-club"]'), `${tag}: a line for each empty place`).toHaveCount(empty)
      for (const line of await lines.allInnerTexts()) {
        expect(texts.some((x) => line.endsWith(x)), `${tag}: ${line}`).toBe(true)
        expect(line.startsWith(en['lineup.someone']), `${tag}: he is named: ${line}`).toBe(false)
      }
      if (process.env.G405_SHOTS) { await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.G405_SHOTS}/left-${tag}.png` }) }
    }
    await page.setViewportSize(PHONE.viewport)
    await page.getByTestId('tab-home').tap()
    await toSummerWindow(page)
    await openOwnSquad(page)
    await expect(page.getByTestId('tactics-problems'), 'the new season fills the places').toHaveCount(0)
  } finally { await context.close() }
})
