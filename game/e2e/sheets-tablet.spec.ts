// specs/game-ui-sheets.tsv UI-2860…UI-2864: the game's bottom sheets and the player's card at the phone (360×780) and at the
// MatePad in landscape (1200×673). Each row measures its sheet at the phone and then at the tablet, where the sheet stands centred
// over a dark layer, its keys in view and (for the card) above the tab bar. Seed `e2e-1` at the phone. `G286_SHOTS=<folder>` saves
// the named screenshots there.
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'

import { PHONE } from './devices.ts'
import {
  goKey, homeOnSeed, homeSettled, lineupAutoPick, newCareer, nextWindowDay, openOwnSquad, openSeed, resumeStop, watchMatchday,
} from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const FRAME = '[data-testid="match-frame"]'
const TABLET = { width: 1200, height: 673 }
const PHONE_SIZE = { width: 360, height: 780 }
const SHOTS = process.env.G286_SHOTS

const shot = async (page: Page, name: string): Promise<void> => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

/** A box on the screen. */
interface Box { left: number; top: number; right: number; bottom: number }
interface KeyBox { id: string | null; box: Box; onTop: boolean }
interface Layout {
  vw: number
  vh: number
  rem: number
  sheet: Box
  backdrop: Box
  alpha: number
  rgb: [number, number, number]
  tabTop: number | null
  keys: KeyBox[]
}

/** The sheet, its backdrop, the root font size, the tab bar's top and each key's box and whether it is the element found at its centre. */
async function layout(sheet: Locator, keys: string): Promise<Layout> {
  return sheet.evaluate<Layout, string>((el, keySel) => {
    const boxOf = (e: Element): Box => {
      const r = e.getBoundingClientRect()
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
    }
    const par = el.parentElement
    if (!par) throw new Error('the sheet has no backdrop')
    const bg = getComputedStyle(par).backgroundColor
    let alpha = 0
    let rgb: [number, number, number] = [0, 0, 0]
    const m = bg.match(/^rgba?\(([^)]+)\)$/)
    if (m) {
      const parts = m[1].split(',').map((s) => parseFloat(s.trim()))
      rgb = [parts[0], parts[1], parts[2]]
      alpha = parts.length >= 4 ? parts[3] : 1
    } else if (bg === 'transparent') {
      alpha = 0
    }
    const tabs = document.querySelector('nav.tabs')
    const keyBoxes: KeyBox[] = []
    for (const k of [...el.querySelectorAll<HTMLElement>(keySel)]) {
      const box = boxOf(k)
      if (box.right - box.left <= 0 || box.bottom - box.top <= 0) continue
      const cx = (box.left + box.right) / 2
      const cy = (box.top + box.bottom) / 2
      const hit = document.elementFromPoint(cx, cy)
      keyBoxes.push({ id: k.getAttribute('data-testid'), box, onTop: hit !== null && (hit === k || k.contains(hit)) })
    }
    return {
      vw: innerWidth,
      vh: innerHeight,
      rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
      sheet: boxOf(el),
      backdrop: boxOf(par),
      alpha,
      rgb,
      tabTop: tabs ? tabs.getBoundingClientRect().top : null,
      keys: keyBoxes,
    }
  }, keys)
}

/** At the phone: the sheet fills the width and sits on the bottom, with no dark layer. */
function atPhone(l: Layout): void {
  expect(Math.abs(l.sheet.right - l.sheet.left - l.vw), 'the sheet is as wide as the screen').toBeLessThanOrEqual(1)
  expect(Math.abs(l.sheet.bottom - l.vh), 'the sheet is on the screen\'s bottom').toBeLessThanOrEqual(1)
  expect(l.alpha, 'no layer darkens the page').toBe(0)
}

/** At the phone: the sheet fills the width and sits on the bottom over a black layer of alpha 0.5 or more covering the screen. */
function atPhoneLayer(l: Layout): void {
  expect(Math.abs(l.sheet.right - l.sheet.left - l.vw), 'the sheet is as wide as the screen').toBeLessThanOrEqual(1)
  expect(Math.abs(l.sheet.bottom - l.vh), 'the sheet is on the screen\'s bottom').toBeLessThanOrEqual(1)
  expect(l.backdrop.left, 'the layer covers the screen at the left').toBeLessThanOrEqual(0.5)
  expect(l.backdrop.top, 'the layer covers the screen at the top').toBeLessThanOrEqual(0.5)
  expect(l.backdrop.right, 'the layer covers the screen at the right').toBeGreaterThanOrEqual(l.vw - 0.5)
  expect(l.backdrop.bottom, 'the layer covers the screen at the bottom').toBeGreaterThanOrEqual(l.vh - 0.5)
  expect(l.alpha, 'the layer is dark (alpha 0.5 or more)').toBeGreaterThanOrEqual(0.5)
  expect(l.rgb, 'the layer is black').toEqual([0, 0, 0])
}

/** At the MatePad: the sheet stands centred over a black layer of alpha 0.5 or more, its keys in view and above the tab bar when asked. */
function atTablet(l: Layout, maxWidth: number, tabs = false): void {
  expect(l.backdrop.left, 'the layer covers the screen at the left').toBeLessThanOrEqual(0.5)
  expect(l.backdrop.top, 'the layer covers the screen at the top').toBeLessThanOrEqual(0.5)
  expect(l.backdrop.right, 'the layer covers the screen at the right').toBeGreaterThanOrEqual(l.vw - 0.5)
  expect(l.backdrop.bottom, 'the layer covers the screen at the bottom').toBeGreaterThanOrEqual(l.vh - 0.5)
  expect(l.alpha, 'the layer is dark (alpha 0.5 or more)').toBeGreaterThanOrEqual(0.5)
  expect(l.rgb, 'the layer is black').toEqual([0, 0, 0])
  const left = l.sheet.left
  const right = l.vw - l.sheet.right
  expect(Math.abs(left - right), `the sheet is centred (left margin ${left}, right margin ${right})`).toBeLessThanOrEqual(2)
  const width = l.sheet.right - l.sheet.left
  expect(width, `the sheet is at most ${maxWidth} px wide`).toBeLessThanOrEqual(maxWidth + 0.5)
  const height = l.sheet.bottom - l.sheet.top
  expect(height, 'the sheet is at most 90% of the screen\'s height').toBeLessThanOrEqual(0.9 * l.vh + 1)
  expect(l.keys.length, 'the sheet has its keys').toBeGreaterThan(0)
  for (const k of l.keys) {
    const name = k.id ?? '(key)'
    const inScreen = k.box.left >= -0.5 && k.box.top >= -0.5 && k.box.right <= l.vw + 0.5 && k.box.bottom <= l.vh + 0.5
    expect(inScreen, `${name} lies inside the screen`).toBe(true)
    const inSheet = k.box.left >= l.sheet.left - 0.5 && k.box.top >= l.sheet.top - 0.5
      && k.box.right <= l.sheet.right + 0.5 && k.box.bottom <= l.sheet.bottom + 0.5
    expect(inSheet, `${name} lies inside the sheet`).toBe(true)
    expect(k.onTop, `${name} is the element found at its centre`).toBe(true)
  }
  if (tabs) {
    expect(l.tabTop, 'the tab bar is on the page').not.toBeNull()
    expect(l.sheet.bottom, 'the sheet stands at or above the tab bar\'s top').toBeLessThanOrEqual((l.tabTop ?? 0) + 0.5)
  }
}

type MaxWidth = number | ((l: Layout) => number)

/** Measures a sheet at the phone and then at the MatePad, leaving the viewport at the tablet size. */
async function both(page: Page, sheet: Locator, keys: string, name: string, maxWidth: MaxWidth, opts: { tabs?: boolean } = {}): Promise<void> {
  await page.setViewportSize(PHONE_SIZE)
  const phone = await layout(sheet, keys)
  atPhone(phone)
  await shot(page, `${name}-phone`)
  await page.setViewportSize(TABLET)
  await page.waitForTimeout(400)
  const tablet = await layout(sheet, keys)
  await shot(page, `${name}-tablet`)
  atTablet(tablet, typeof maxWidth === 'function' ? maxWidth(tablet) : maxWidth, opts.tabs ?? false)
}

/** A tap on the dark layer outside the sheet. */
async function tapLayer(backdrop: Locator): Promise<void> {
  await backdrop.tap({ position: { x: 8, y: 8 } })
}

/** Home on to the matchday next to play, its lineup hold handled as phone-ux's toMatchday does. */
async function toMatchday(page: Page): Promise<void> {
  for (let n = 0; n < 30; n++) {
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

test('UI-2860: the coach card fills the bottom of the phone and stands centred on a dark layer at the MatePad', async ({ browser, baseURL }) => {
  test.setTimeout(120_000)
  const ctx = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await ctx.newPage()
  try {
    await openSeed(page, SEED)
    await newCareer(page)
    await page.locator('[data-testid^="row-coach-"]').first().tap()
    const sheet = page.getByTestId('dialog-coach')
    await expect(sheet).toBeVisible()
    await both(page, sheet, '[data-testid="btn-close-card"], [data-testid="btn-choose-coach"]', 'coach-card', 640)
    await tapLayer(sheet.locator('xpath=..'))
    await expect(page.getByTestId('dialog-coach')).toHaveCount(0)
  } finally {
    await page.setViewportSize(PHONE_SIZE).catch(() => {})
    await ctx.close()
  }
})

test.describe.serial('the sheets on the tablet', () => {
  let ctx: BrowserContext, page: Page

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(400_000)
    ctx = await newChosenContext(browser, { ...PHONE, baseURL })
    page = await ctx.newPage()
    await homeOnSeed(page, SEED, undefined, 1000)
    await homeSettled(page, 60_000)
  })

  test.afterAll(async () => {
    await ctx?.close()
  })

  test('UI-2861: the Simulate sheet fills the bottom of the phone and stands centred on a dark layer at the MatePad', async () => {
    await homeSettled(page, 60_000)
    await page.getByTestId('btn-simulate').tap()
    const sheet = page.getByTestId('dialog-simulate')
    await expect(sheet).toBeVisible()
    try {
      await both(page, sheet, '[data-testid^="btn-simulate-"], [data-testid^="switch-simulate-"]', 'simulate-sheet', 640)
      await tapLayer(sheet.locator('xpath=..'))
      await expect(page.getByTestId('dialog-simulate')).toHaveCount(0)
    } finally {
      await page.setViewportSize(PHONE_SIZE)
    }
  })

  test('UI-2862: the player\'s card fills the bottom of the phone over a dark layer and stands centred above the tab bar on a dark layer at the MatePad', async () => {
    const ids = await openOwnSquad(page)
    await page.getByTestId(`open-card-${ids[0]}`).tap()
    const sheet = page.getByTestId('dialog-card')
    await expect(sheet).toBeVisible()
    await expect(sheet).toHaveAttribute('data-current', 'true')
    try {
      const keys = '[data-testid="btn-card-close"], [data-testid="card-actions"] button'
      await page.setViewportSize(PHONE_SIZE)
      const phone = await layout(sheet, keys)
      atPhoneLayer(phone)
      await shot(page, 'player-card-phone')
      await tapLayer(page.getByTestId('card-backdrop'))
      await expect(page.getByTestId('dialog-card')).toHaveCount(0)
      await page.getByTestId(`open-card-${ids[0]}`).tap()
      await expect(sheet).toBeVisible()
      await expect(sheet).toHaveAttribute('data-current', 'true')
      await page.setViewportSize(TABLET)
      await page.waitForTimeout(400)
      const tablet = await layout(sheet, keys)
      await shot(page, 'player-card-tablet')
      atTablet(tablet, tablet.vw - 64, true)
      await tapLayer(page.getByTestId('card-backdrop'))
      await expect(page.getByTestId('dialog-card')).toHaveCount(0)
    } finally {
      await page.setViewportSize(PHONE_SIZE)
    }
  })

  test('UI-2863: the offer sheet fills the bottom of the phone and stands centred on a dark layer at the MatePad', async () => {
    await page.getByTestId('tab-market').tap()
    await expect(page.getByTestId('screen-market')).toBeVisible()
    await expect(page.getByTestId('market-counters')).toBeVisible()
    // the first clone within reach may be on the loan list, whose sheet opens on Loan: the whole list starts with a transfer
    const all = page.getByTestId('btn-market-reach-all')
    if ((await all.getAttribute('aria-pressed')) !== 'true') { await all.tap(); await expect(all).toHaveAttribute('aria-pressed', 'true'); await page.waitForTimeout(600) }
    const offer = page.locator('[data-testid="market-list"] [data-testid^="btn-market-offer-"]').first()
    await expect(offer).toBeVisible({ timeout: 30_000 })
    await offer.tap()
    // the offer key opens the offer sheet on its Transfer tab, the fee stage of the transfer talks
    const sheet = page.getByTestId('offer-sheet')
    await expect(sheet).toBeVisible()
    await expect(sheet).toHaveAttribute('data-tab', 'transfer')
    try {
      await both(page, sheet, '[data-testid="btn-fee-back"], [data-testid="btn-fee-offer"]', 'offer-sheet', 640)
      await tapLayer(sheet.locator('xpath=..'))
      await expect(page.getByTestId('offer-sheet')).toHaveCount(0)
    } finally {
      await page.setViewportSize(PHONE_SIZE)
    }
  })

  test('UI-2864: the stop sheet fills the bottom of the phone and stands centred on a dark layer at the MatePad', async () => {
    test.setTimeout(400_000)
    await page.getByTestId('tab-home').tap()
    await toMatchday(page)
    await watchMatchday(page)
    const sheet = page.getByTestId('stop-sheet')
    await expect(async () => {
      if (!(await sheet.isVisible())) await page.frameLocator(FRAME).locator('#stop').tap({ timeout: 2_000 })
      await expect(sheet).toBeVisible({ timeout: 2_000 })
    }).toPass({ timeout: 30_000 })
    await expect(sheet).toHaveAttribute('aria-busy', 'false')
    try {
      await both(
        page, sheet, '[data-testid="btn-stop-resume"]', 'stop-sheet',
        (l) => 36 * l.rem + (0.85 * l.vh - 16 - 76 - 52) * 68 / 105 + 72,
      )
      await tapLayer(sheet.locator('xpath=..'))
      await page.waitForTimeout(500)
      await expect(sheet).toBeVisible()
      await page.setViewportSize(PHONE_SIZE)
      await resumeStop(sheet)
    } finally {
      await page.setViewportSize(PHONE_SIZE)
    }
  })
})
