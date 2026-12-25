// WM-234, WM-300: the sixth slider, Mentality, on Tactics, the match's stop sheet, the manager's card and the Almanac's coach part,
// on an Android phone (360×780, DPR 3) and the MatePad in landscape (1200×673). The career's coach is chosen by rule from the
// runtime pack: the lowest-id coach whose runtime style's sixth level is not 3. A second coach at level 3 checks the card's middle
// word, Balanced. Screenshots are kept with the test's output and copied to FR_SHOTS when it is set.
import fs from 'node:fs'
import { gunzipSync } from 'node:zlib'

import { expect, test, type Locator, type Page } from '@playwright/test'
import type { RuntimeCoach, RuntimePack, RuntimePerson } from '@football-reborn/contract'

import { expectNoSideways, expectNoTextOutside, screenshot } from './almanac-help.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { goKey, homeOnSeed, homeSettled, lineupAutoPick, nextWindowDay, openOwnSquad, throughSummary, watchMatchday } from './flow.ts'
import { partOfName } from './pack-people.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const PACK = new URL('../../build/runtime-pack.json.gz', import.meta.url)
const FRAME = '[data-testid="match-frame"]'
const SIZES = [['phone', PHONE.viewport], ['matepad-landscape', MATEPAD_LANDSCAPE.viewport]] as const
const SLIDER_IDS = ['tempo', 'width', 'pressing', 'lineHeight', 'passingStyle', 'mentality'] as const
const SLIDER_NAMES = ['Tempo', 'Width', 'Pressing', 'Defensive line', 'Passing', 'Mentality']
const MENTALITY_EFFECT = {
  low: 'Mentality defensive: fewer chances for your side, fewer counter-attacks against it',
  mid: 'Mentality balanced: the league’s usual balance of attack and defence',
  high: 'Mentality attacking: more chances for your side, more counter-attacks and one-on-ones against it',
} as const
const band = (level: number): keyof typeof MENTALITY_EFFECT => (level < 3 ? 'low' : level > 3 ? 'high' : 'mid')
const styleEnd = (level: number): string => ['', 'Very defensive', 'Defensive', 'Balanced', 'Attacking', 'Very attacking'][level]

const pack = JSON.parse(gunzipSync(fs.readFileSync(PACK)).toString('utf8')) as RuntimePack
const personById = new Map<number, RuntimePerson>(pack.people.map((p) => [p.id, p]))
const coaches = [...pack.coaches].sort((a, b) => a.id - b.id)

/** A coach chosen by rule from the runtime pack, with the sixth level of his runtime style. */
function pickCoach(where: string, sixth: (level: number) => boolean): { coach: RuntimeCoach; person: RuntimePerson; level: number } {
  const coach = coaches.find((c) => c.style && c.style.length === 6 && sixth(c.style[5]))
  if (!coach) throw new Error(`the runtime pack holds no coach whose runtime style's sixth level is ${where}`)
  const person = personById.get(coach.person)
  if (!person) throw new Error(`the runtime pack holds no person ${coach.person}`)
  return { coach, person, level: coach.style![5] }
}

const chosen = pickCoach('not 3', (level) => level !== 3)
const balanced = pickCoach('3', (level) => level === 3)

const onPage = (page: Page) => page.frameLocator(FRAME)
const sliderRoots = (scope: Locator) => scope.locator('[data-testid^="slider-"]:not([data-testid^="slider-effect-"])')
const shownEffects = (page: Page) => page.locator('[data-testid^="slider-effect-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice('slider-effect-'.length)))

/** The Mentality slider's sentence scrolled to the middle of the screen lies whole above the tab bar, so the screenshot shows
 *  it: the foot sticks to the bottom over the content, and a minimal scroll would leave the sentence under it. */
async function effectAboveTabs(page: Page, tag: string): Promise<void> {
  const effect = page.getByTestId('slider-effect-mentality')
  await effect.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const e = await effect.boundingBox(), bar = await page.locator('nav.tabs').boundingBox()
  expect(e && bar && e.y + e.height <= bar.y + 0.5, `${tag}: the Mentality sentence ends above the tab bar`).toBe(true)
}

async function expectSixSliders(scope: Locator, tag: string): Promise<void> {
  const roots = sliderRoots(scope)
  await expect(roots, `${tag}: six sliders`).toHaveCount(SLIDER_IDS.length)
  expect(await roots.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice('slider-'.length))), `${tag}: slider order`).toEqual([...SLIDER_IDS])
  for (let i = 0; i < SLIDER_IDS.length; i++) {
    const id = SLIDER_IDS[i]
    await expect(scope.locator(`[id="slider-${id}-name"]`), `${tag}: ${id} name`).toHaveText(SLIDER_NAMES[i])
    await expect(scope.getByTestId(`slider-${id}`), `${tag}: ${id} value`).toHaveAttribute('data-value', /^[1-5]$/)
  }
  await expect(scope.getByTestId('slider-mentality').locator('.slider-end span'), `${tag}: mentality ends`).toHaveText(['Very defensive', 'Very attacking'])
}

async function openTactics(page: Page): Promise<void> {
  if (!(await page.getByTestId('screen-tactics').isVisible())) await page.getByTestId('tab-tactics').tap()
  await expect(page.getByTestId('tactics')).toHaveAttribute('data-ready', 'true')
}

async function waitTactics(page: Page): Promise<void> {
  await expect(page.getByTestId('tactics')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByTestId('tactics')).toHaveAttribute('data-busy', 'false')
}

async function tapMentality(page: Page, level: number): Promise<void> {
  await page.getByTestId(`btn-slider-mentality-${level}`).tap()
  await expect(page.getByTestId('slider-mentality')).toHaveAttribute('data-value', String(level))
  await expect(page.getByTestId('slider-effect-mentality')).toHaveText(MENTALITY_EFFECT[band(level)])
  expect(await shownEffects(page)).toEqual(['mentality'])
}

async function toHomeScreen(page: Page): Promise<void> {
  for (let n = 0; n < 4 && !(await page.getByTestId('screen-home').isVisible()); n++) {
    if (await page.getByTestId('tab-home').isVisible()) await page.getByTestId('tab-home').tap()
    else await page.getByTestId('btn-back').tap()
  }
  await expect(page.getByTestId('screen-home')).toBeVisible()
}

/** Window days passed until Play matchday is free, with the lineup auto-picked when it holds it. */
async function toMatchday(page: Page): Promise<void> {
  for (let n = 0; n < 40; n++) {
    await homeSettled(page, 60_000)
    if (await goKey(page, 'play-matchday').isVisible()) break
    await nextWindowDay(page)
  }
  if (await goKey(page, 'play-matchday').getAttribute('data-hold') === 'lineup') {
    await page.getByTestId('tab-squad').tap()
    await expect(page.getByTestId('lineup')).toHaveAttribute('data-ready', 'true')
    await lineupAutoPick(page)
    await page.getByTestId('tab-home').tap()
  }
  await expect(goKey(page, 'play-matchday')).toHaveAttribute('data-hold', '')
}

const sheet = (page: Page) => page.getByTestId('stop-sheet')
const result = (page: Page) => page.getByTestId('screen-matchday-result')

/** Answers a sheet that is not the half-time one: an injury with the first bench clone or a man short, then Resume. */
async function answerStop(page: Page): Promise<void> {
  const s = sheet(page)
  await expect(s).toHaveAttribute('aria-busy', 'false')
  if (await s.getAttribute('data-waits') === 'true') {
    const bench = s.locator('[data-place="bench"]:enabled').first()
    if (await bench.count()) {
      await bench.tap()
      await expect(s.getByTestId('btn-substitute')).toBeEnabled()
      await s.getByTestId('btn-substitute').tap()
    } else await s.getByTestId('btn-play-short').tap()
    await expect(s).toHaveAttribute('data-waits', 'false')
  }
  await s.getByTestId('btn-stop-resume').tap()
  if (await s.locator('[data-place="injured"]').count()) {
    const confirm = page.getByTestId('btn-short-confirm')
    if (await confirm.isVisible()) await confirm.tap()
  }
  await expect(s).toHaveCount(0)
}

/** The page played at 8× until its half-time stop is open and filled; earlier stops met on the way are answered. */
async function toHalfTime(page: Page): Promise<void> {
  const eight = onPage(page).locator('#speed button[data-v="8"]')
  const minute = page.getByTestId('match-minute')
  await expect(minute).toBeAttached({ timeout: 30_000 })
  for (let n = 0; n < 900; n++) {
    const s = sheet(page)
    if (await s.isVisible()) {
      await expect(s).toHaveAttribute('aria-busy', 'false')
      if (await s.getAttribute('data-cause') === 'half-time') return
      await answerStop(page)
      continue
    }
    if (await result(page).isVisible()) throw new Error('the match ended before half-time')
    if (!(await eight.evaluate((b) => b.classList.contains('on')).catch(() => true))) await eight.tap({ timeout: 2_000 }).catch(() => {})
    await page.waitForTimeout(200)
  }
  throw new Error('the match did not reach half-time')
}

/** The match played at 8× to its result, each stop met on the way answered. */
async function toFullTime(page: Page): Promise<void> {
  const eight = onPage(page).locator('#speed button[data-v="8"]')
  for (let n = 0; n < 900; n++) {
    if (await result(page).isVisible()) return
    if (await sheet(page).isVisible()) { await answerStop(page); continue }
    if (!(await eight.evaluate((b) => b.classList.contains('on')).catch(() => true))) await eight.tap({ timeout: 2_000 }).catch(() => {})
    await page.waitForTimeout(200)
  }
  throw new Error('the match did not reach full time')
}

test.describe('mentality on Tactics, the stop sheet, the manager\'s card and the Almanac', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: baseURL ?? process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    page = await context.newPage()
    await homeOnSeed(page, SEED, chosen.coach.id, 100)
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-974: Tactics shows the six sliders with Mentality and its ends, each step its sentence, and saves the chosen step; screenshot at the phone', async ({}, info) => {
    test.setTimeout(120_000)
    await page.setViewportSize(PHONE.viewport)
    await openTactics(page)
    await waitTactics(page)
    const sliders = page.getByTestId('sliders')
    await expectSixSliders(sliders, 'phone')
    await expect(page.getByTestId('slider-mentality')).toHaveAttribute('data-value', '3')
    expect(await shownEffects(page)).toEqual([])
    for (const level of [1, 2, 3, 4, 5]) await tapMentality(page, level)
    // the step chosen is saved: Home and Tactics again shows it; then back to the middle
    await tapMentality(page, 4)
    await waitTactics(page)
    await page.getByTestId('tab-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await openTactics(page)
    await waitTactics(page)
    await expect(page.getByTestId('slider-mentality')).toHaveAttribute('data-value', '4')
    await tapMentality(page, 3)
    await waitTactics(page)
    await expectNoSideways(page, 'phone: Tactics')
    await expectNoTextOutside(page, sliders, 'phone: Tactics')
    await effectAboveTabs(page, 'phone: Tactics')
    await screenshot(page, info, 'tactics', 'phone')
  })

  test('UI-975: at the MatePad in landscape Tactics shows the six sliders with Mentality and its ends, changes its step and fits the screen; screenshot at the MatePad in landscape', async ({}, info) => {
    test.setTimeout(120_000)
    await page.setViewportSize(MATEPAD_LANDSCAPE.viewport)
    await page.getByTestId('tab-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await openTactics(page)
    await waitTactics(page)
    const sliders = page.getByTestId('sliders')
    await expectSixSliders(sliders, 'matepad-landscape')
    await expect(page.getByTestId('slider-mentality')).toHaveAttribute('data-value', '3')
    await tapMentality(page, 5)
    await waitTactics(page)
    await tapMentality(page, 3)
    await waitTactics(page)
    await expectNoSideways(page, 'matepad-landscape: Tactics')
    await expectNoTextOutside(page, sliders, 'matepad-landscape: Tactics')
    await effectAboveTabs(page, 'matepad-landscape: Tactics')
    await screenshot(page, info, 'tactics', 'matepad-landscape')
    await page.setViewportSize(PHONE.viewport)
  })

  test('UI-977: the manager\'s card lists six sliders and shows his Mentality level with its word; screenshots at the phone and the MatePad in landscape', async ({}, info) => {
    test.setTimeout(120_000)
    await page.setViewportSize(PHONE.viewport)
    await openOwnSquad(page)
    const key = page.getByTestId('squad-manager').getByTestId('manager-key')
    await key.tap()
    const card = page.getByTestId('dialog-manager')
    await expect(card).toHaveAttribute('data-ready', 'true')
    const style = card.getByTestId('manager-card-style')
    await expect(style.locator('dt')).toHaveCount(6)
    expect(await style.locator('dt').allInnerTexts()).toEqual(SLIDER_NAMES)
    const steps = style.getByTestId('coach-card-style-mentality')
    await expect(steps).toHaveAttribute('data-value', String(chosen.level))
    await expect(steps).toHaveAttribute('aria-label', `Mentality ${chosen.level} of 5`)
    await expect(steps.locator('.style-end')).toHaveText(styleEnd(chosen.level))
    for (const [tag, viewport] of SIZES) {
      await page.setViewportSize(viewport)
      await page.waitForTimeout(200)
      await style.scrollIntoViewIfNeeded()
      await expectNoSideways(page, `manager card ${tag}`)
      await expectNoTextOutside(page, card, `manager card ${tag}`)
      await screenshot(page, info, 'manager-card', tag)
    }
    await page.setViewportSize(PHONE.viewport)
    await card.getByTestId('btn-close-person').tap()
    await expect(card).toHaveCount(0)
  })

  test('UI-978: the Almanac\'s Coach part shows a Style panel with the coach\'s Mentality level and its word, the user\'s manager\'s and Balanced at 3; screenshots at the phone and the MatePad in landscape', async ({}, info) => {
    test.setTimeout(180_000)
    await page.setViewportSize(PHONE.viewport)
    await toHomeScreen(page)
    await page.getByTestId('btn-open-almanac').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await page.getByTestId('legends-filter-coaches').tap()
    const input = page.getByTestId('input-almanac-legends')
    await input.fill(partOfName(chosen.person))
    const row = page.getByTestId(`legend-row-${chosen.person.id}`)
    await expect(row).toBeVisible()
    await row.tap()
    await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
    await expect(page.getByTestId('legend-coach')).toBeVisible()
    const panel = page.getByTestId('legend-coach-style')
    await expect(panel).toBeVisible()
    await expect(panel).toContainText('Mentality')
    const steps = panel.getByTestId('coach-card-style-mentality')
    await expect(steps).toHaveAttribute('data-value', String(chosen.level))
    await expect(steps.locator('.style-end')).toHaveText(styleEnd(chosen.level))
    for (const [tag, viewport] of SIZES) {
      await page.setViewportSize(viewport)
      await page.waitForTimeout(200)
      await page.evaluate(() => window.scrollTo(0, 0))
      await expectNoSideways(page, `legend page ${tag}`)
      await expectNoTextOutside(page, page.getByTestId('screen-almanac-legend'), `legend page ${tag}`)
      await panel.scrollIntoViewIfNeeded()
      await screenshot(page, info, 'legend-page', tag)
    }
    // a coach at the middle shows Balanced
    await page.setViewportSize(PHONE.viewport)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await page.getByTestId('legends-filter-coaches').tap()
    await input.fill(partOfName(balanced.person))
    const row3 = page.getByTestId(`legend-row-${balanced.person.id}`)
    await expect(row3).toBeVisible()
    await row3.tap()
    await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
    const panel3 = page.getByTestId('legend-coach-style')
    await expect(panel3).toBeVisible()
    const steps3 = panel3.getByTestId('coach-card-style-mentality')
    await expect(steps3).toHaveAttribute('data-value', '3')
    await expect(steps3.locator('.style-end')).toHaveText('Balanced')
  })

  test('UI-976: the match\'s stop sheet shows the six sliders with Mentality, changes its step and sentence there and leaves the saved tactics at 3; screenshots at the phone and the MatePad in landscape', async ({}, info) => {
    test.setTimeout(300_000)
    await page.setViewportSize(PHONE.viewport)
    await toHomeScreen(page)
    await toMatchday(page)
    await watchMatchday(page)
    await toHalfTime(page)
    const s = sheet(page)
    await expect(s).toHaveAttribute('data-cause', 'half-time')
    await expect(s).toHaveAttribute('aria-busy', 'false')
    await s.getByTestId('stop-tab-tactics').tap()
    await expect(s.getByTestId('stop-tab-tactics')).toHaveAttribute('aria-selected', 'true')
    const stopSliders = s.getByTestId('stop-sliders')
    await expectSixSliders(stopSliders, 'stop sheet')
    await expect(s.getByTestId('slider-mentality')).toHaveAttribute('data-value', '3')
    await expect(s.getByTestId('slider-effect-mentality')).toHaveText(MENTALITY_EFFECT.mid)
    for (const level of [5, 1, 5]) {
      await s.getByTestId(`btn-slider-mentality-${level}`).tap()
      await expect(s.getByTestId('slider-mentality')).toHaveAttribute('data-value', String(level))
      await expect(s.getByTestId('slider-effect-mentality')).toHaveText(MENTALITY_EFFECT[band(level)])
    }
    for (const [tag, viewport] of SIZES) {
      await page.setViewportSize(viewport)
      await page.waitForTimeout(200)
      await s.getByTestId('slider-mentality').scrollIntoViewIfNeeded()
      await expectNoSideways(page, `stop sheet ${tag}`)
      await expectNoTextOutside(page, stopSliders, `stop sheet ${tag}`)
      await screenshot(page, info, 'stop-sheet', tag)
    }
    await page.setViewportSize(PHONE.viewport)
    const at = Number(await s.getAttribute('data-minute'))
    await s.getByTestId('btn-stop-resume').tap()
    // the step holds for the rest of this match: the next stop, the user's own or the match's, shows Mentality at 5
    const minute = page.getByTestId('match-minute')
    await expect.poll(async () => (await s.isVisible()) || Number(await minute.getAttribute('data-minute')) > at + 1, { timeout: 60_000 }).toBe(true)
    if (!(await s.isVisible())) await onPage(page).locator('#stop').tap({ timeout: 5_000 }).catch(() => {})
    await expect(s).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 })
    await s.getByTestId('stop-tab-tactics').tap() // a sheet opens on Changes; the sliders stand under Tactics
    await expect(s.getByTestId('slider-mentality')).toHaveAttribute('data-value', '5')
    await expect(s.getByTestId('slider-effect-mentality')).toHaveText(MENTALITY_EFFECT.high)
    await s.getByTestId('stop-tab-changes').tap() // back to the places, where a waiting stop is answered
    await answerStop(page)
    await toFullTime(page)
    await throughSummary(page)
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await openTactics(page)
    await waitTactics(page)
    await expect(page.getByTestId('slider-mentality')).toHaveAttribute('data-value', '3')
  })
})
