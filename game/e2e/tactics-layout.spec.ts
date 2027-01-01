// Tactics' formation keys above a half-length pitch, one slider sentence for the slider last tapped, and Squad's Auto-pick keys
// with one caption each and the full text behind a "?" key (specs/game-ui-lineup.tsv UI-320…UI-325). Auto-pick is one key under the
// pitch whose sheet holds the four lineup policies and their lines (UI-324, UI-325). One career on seed e2e-1 on the phone (360×780 at DPR 3,
// an Android browser, touch) reaches Home after the draft; the rows run on it in order, the last ones at the MatePad's landscape
// width (1200 × 790).
import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { bootReady, newCareer } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const PHONE = { width: 360, height: 780 }
const TABLET = { width: 1200, height: 790 }
const MATEPAD_LANDSCAPE = { width: 1200, height: 673 }
const MATEPAD_PORTRAIT = { width: 789, height: 1084 }
const ANDROID = {
  viewport: PHONE, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
}
const SLIDERS = ['tempo', 'width', 'pressing', 'lineHeight', 'passingStyle'] as const
type Slider = typeof SLIDERS[number]
const band = (l: number) => (l < 3 ? 'low' : l > 3 ? 'high' : 'mid')
const effectText = (k: Slider, l: number) => en[`tactics.effect.${k}.${band(l)}` as keyof typeof en]

interface Box { x: number; y: number; width: number; height: number }
const box = async (l: Locator): Promise<Box> => (await l.boundingBox())!
const bottom = (b: Box) => b.y + b.height
const right = (b: Box) => b.x + b.width

async function openTactics(p: Page) {
  if (!(await p.getByTestId('screen-tactics').isVisible())) await p.getByTestId('tab-tactics').tap()
  await expect(p.getByTestId('tactics')).toHaveAttribute('data-ready', 'true')
}
async function openSquad(p: Page) {
  if (!(await p.getByTestId('screen-squad').isVisible())) await p.getByTestId('tab-squad').tap()
  await expect(p.getByTestId('lineup')).toHaveAttribute('data-ready', 'true')
}
/** The pitch's width over its height; its 11 slots must lie inside it with no two overlapping. */
async function pitchShape(p: Page, where: string): Promise<number> {
  const { pitch, slots } = await p.getByTestId('pitch').evaluate((el) => {
    const b = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
    return { pitch: b(el), slots: [...el.querySelectorAll('.pitch-slot')].map(b) }
  })
  expect(slots, where).toHaveLength(11)
  for (const [i, s] of slots.entries()) {
    expect(s.x, `${where} slot ${i} left`).toBeGreaterThanOrEqual(pitch.x - 0.5)
    expect(s.y, `${where} slot ${i} top`).toBeGreaterThanOrEqual(pitch.y - 0.5)
    expect(s.x + s.w, `${where} slot ${i} right`).toBeLessThanOrEqual(pitch.x + pitch.w + 0.5)
    expect(s.y + s.h, `${where} slot ${i} bottom`).toBeLessThanOrEqual(pitch.y + pitch.h + 0.5)
    for (const [j, o] of slots.entries()) {
      if (j <= i) continue
      const overlap = Math.min(s.x + s.w, o.x + o.w) - Math.max(s.x, o.x) > 0.5 && Math.min(s.y + s.h, o.y + o.h) - Math.max(s.y, o.y) > 0.5
      expect(overlap, `${where}: slots ${i} and ${j} overlap`).toBe(false)
    }
  }
  return pitch.w / pitch.h
}
/** The sliders whose effect sentence is on the screen. */
const shownEffects = (p: Page) => p.locator('[data-testid^="slider-effect-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice(14)))
/** Taps step `level` of slider `k` (its current step when `level` is null), then checks that its sentence alone shows, under its steps. */
async function tapStep(p: Page, k: Slider, level: number | null) {
  const slider = p.getByTestId(`slider-${k}`)
  const l = level ?? Number(await slider.getAttribute('data-value'))
  await p.getByTestId(`btn-slider-${k}-${l}`).tap()
  await expect(slider).toHaveAttribute('data-value', String(l))
  await expect(p.getByTestId(`slider-effect-${k}`)).toHaveText(effectText(k, l))
  expect(await shownEffects(p)).toEqual([k])
  const [s, step, effect] = [await box(slider), await box(p.getByTestId(`btn-slider-${k}-${l}`)), await box(p.getByTestId(`slider-effect-${k}`))]
  expect(effect.y).toBeGreaterThanOrEqual(bottom(step) - 0.5)
  expect(bottom(effect)).toBeLessThanOrEqual(bottom(s) + 0.5)
}
/** A step of slider `k` other than the one it holds. */
const otherStep = async (p: Page, k: Slider) => (Number(await p.getByTestId(`slider-${k}`).getAttribute('data-value')) === 4 ? 2 : 4)

test.describe('Tactics\' shape and sliders and Squad\'s Auto-pick, on an Android phone at 360×780 and the MatePad', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000)
    const context = await newChosenContext(browser, { ...ANDROID, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await p.goto(`/?seed=${SEED}`)
    await bootReady(p)
    await newCareer(p)
    await p.locator('[data-testid^="row-coach-"]').first().tap()
    await p.getByTestId('btn-choose-coach').tap()
    await expect(p.getByTestId('input-first-name')).not.toHaveValue('')
    await p.getByTestId('btn-draw-world').tap()
    await p.getByTestId('btn-tt-continue').tap()
    await p.getByTestId('btn-draw-all').tap()
    await expect(p.locator('[data-testid^="row-club-"][aria-pressed="true"]')).toHaveCount(1)
    await p.getByTestId('btn-start-career').tap()
    await expect(p.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
    await p.getByTestId('btn-auto-complete').tap()
    await expect(p.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-320: at 360×780 Tactics shows the formation\'s keys above a pitch at half its length, its slots inside it and apart, and the sliders below it', async () => {
    await p.setViewportSize(PHONE)
    await openTactics(p)
    const [formations, pitch, sliders] = [await box(p.getByTestId('formations')), await box(p.getByTestId('pitch')), await box(p.getByTestId('sliders'))]
    expect(bottom(formations)).toBeLessThanOrEqual(pitch.y + 0.5)
    expect(sliders.y).toBeGreaterThanOrEqual(bottom(pitch) - 0.5)
    expect(Math.abs(await pitchShape(p, '360 Tactics') / (68 / 52.5) - 1)).toBeLessThan(0.01)
    // each slot a neutral shirt the eye can read, its position under it
    for (const s of await p.getByTestId('pitch').locator('.pitch-slot').all()) {
      const [shirt, label] = [await box(s.locator('svg.pitch-kit-shirt')), await box(s.locator('.pitch-name'))]
      expect(shirt.height).toBeGreaterThanOrEqual(16)
      expect(label.y).toBeGreaterThanOrEqual(bottom(shirt) - 1)
    }
  })

  test('UI-322: at 360×780 Tactics shows one effect sentence, for the slider last tapped', async () => {
    await openTactics(p)
    expect(await shownEffects(p)).toEqual([])
    await tapStep(p, 'tempo', await otherStep(p, 'tempo'))
    await tapStep(p, 'width', await otherStep(p, 'width'))
    // the step already chosen keeps the value and shows its sentence
    await tapStep(p, 'pressing', null)
  })

  test('UI-324: at 360×780 Auto-pick is one key under the pitch, at least 44 × 44 px, with no option, caption or "?" key on the screen until it is tapped', async () => {
    await p.setViewportSize(PHONE)
    await openSquad(p)
    // the two keys and their captions went into the sheet the key opens, which holds the "?" key's text too
    const [key, pitch] = [await box(p.getByTestId('btn-auto-open')), await box(p.locator('.lineup-pitch [data-testid="pitch"]'))]
    expect(Math.min(key.width, key.height)).toBeGreaterThanOrEqual(44)
    expect(key.y).toBeGreaterThanOrEqual(bottom(pitch) - 0.5)
    for (const id of ['auto-policy-balanced', 'auto-policy-best', 'auto-policy-turnover', 'auto-policy-youth', 'auto-pick-line', 'btn-auto-help', 'auto-sheet']) {
      await expect(p.getByTestId(id), id).toHaveCount(0)
    }
  })

  test('UI-325: Auto-pick\'s key opens the full text of Auto-pick and the four lineup policies in its sheet, and Cancel closes it, at 360×780 and at the MatePad\'s landscape width', async () => {
    for (const size of [PHONE, TABLET]) {
      await p.setViewportSize(size)
      await openSquad(p)
      const key = p.getByTestId('btn-auto-open')
      const sheet = p.getByTestId('auto-sheet')
      await expect(sheet, `${size.width}`).toHaveCount(0)
      await key.tap()
      await expect(key).toHaveAttribute('aria-expanded', 'true')
      await expect(sheet).toBeVisible()
      await expect(sheet.getByTestId('auto-pick-line')).toHaveText(en['lineup.auto-line'])
      for (const policy of ['balanced', 'best', 'turnover', 'youth'] as const) {
        await expect(sheet.getByTestId(`policy-line-${policy}`)).toHaveText(en[`lineup.policy-line.${policy}`])
        await expect(sheet.getByTestId(`auto-policy-${policy}`).locator('.auto-option-name')).toHaveText(en[`lineup.policy.${policy}`], { ignoreCase: true })
      }
      await expect(sheet.getByTestId('btn-auto-now')).toHaveText(en['lineup.auto-now'], { ignoreCase: true })
      await p.getByTestId('btn-auto-cancel').tap()
      await expect(key).toHaveAttribute('aria-expanded', 'false')
      await expect(sheet).toHaveCount(0)
    }
  })

  test('UI-321: at the MatePad\'s landscape width Tactics shows the formation\'s keys above the whole pitch, and the sliders beside them', async () => {
    await p.setViewportSize(TABLET)
    await openTactics(p)
    expect(await p.locator('.two-cols').first().evaluate((e) => getComputedStyle(e).display)).toBe('grid')
    const [formations, pitch, sliders] = [await box(p.getByTestId('formations')), await box(p.getByTestId('pitch')), await box(p.getByTestId('sliders'))]
    expect(bottom(formations)).toBeLessThanOrEqual(pitch.y + 0.5)
    expect(sliders.x).toBeGreaterThanOrEqual(Math.max(right(formations), right(pitch)) - 0.5)
    expect(Math.abs(await pitchShape(p, '1200 Tactics') / (68 / 105) - 1)).toBeLessThan(0.01)
  })

  test('UI-323: at the MatePad\'s landscape width Tactics shows one effect sentence, for the slider last tapped', async () => {
    await p.setViewportSize(TABLET)
    // Tactics opened again: no slider tapped yet
    await openSquad(p)
    await openTactics(p)
    expect(await shownEffects(p)).toEqual([])
    await tapStep(p, 'lineHeight', await otherStep(p, 'lineHeight'))
    await tapStep(p, 'passingStyle', await otherStep(p, 'passingStyle'))
  })
  test('UI-326: at the MatePad in landscape and in portrait Tactics\' first screen holds the whole pitch above the tab bar, with the formation\'s keys and the sliders, and no two shirts or labels overlap', async () => {
    for (const [name, size] of [['landscape', MATEPAD_LANDSCAPE], ['portrait', MATEPAD_PORTRAIT]] as const) {
      const where = `${name} ${size.width}×${size.height}`
      await p.setViewportSize(size)
      await openSquad(p)
      await openTactics(p)
      await p.evaluate(() => { window.scrollTo(0, 0); for (const e of document.querySelectorAll('*')) if (e.scrollTop) e.scrollTop = 0 })
      const tabs = await box(p.getByTestId('tab-tactics').locator('xpath=ancestor::*[contains(@class,"foot-bar")][1]'))
      const rects = await p.getByTestId('pitch').evaluate((el) => {
        const b = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } }
        return { pitch: b(el), shirts: [...el.querySelectorAll('.pitch-kit')].map(b), labels: [...el.querySelectorAll('.pitch-name')].map(b), slots: [...el.querySelectorAll('.pitch-slot')].map(b) }
      })
      expect(rects.slots, where).toHaveLength(11)
      expect(bottom(rects.pitch), `${where}: the pitch's foot against the tab bar's top`).toBeLessThanOrEqual(tabs.y + 0.5)
      for (const [i, r] of [...rects.slots, ...rects.shirts, ...rects.labels].entries()) expect(bottom(r), `${where}: shirt, slot or label ${i} above the tab bar`).toBeLessThanOrEqual(tabs.y + 0.5)
      for (const group of [rects.shirts, rects.labels]) {
        for (const [i, a] of group.entries()) for (const [j, c] of group.entries()) {
          if (j <= i) continue
          const overlap = Math.min(right(a), right(c)) - Math.max(a.x, c.x) > 0.5 && Math.min(bottom(a), bottom(c)) - Math.max(a.y, c.y) > 0.5
          expect(overlap, `${where}: items ${i} and ${j} overlap`).toBe(false)
        }
      }
      for (const id of ['formations', 'sliders']) {
        const b = await box(p.getByTestId(id))
        await expect(p.getByTestId(id), where).toBeVisible()
        expect(b.y, `${where}: ${id} starts above the tab bar`).toBeLessThan(tabs.y)
        expect(bottom(b), `${where}: ${id} has a body`).toBeGreaterThan(b.y + 40)
      }
    }
  })
})
