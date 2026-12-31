// specs/game-ui-intro.tsv: the game opens on its intro (game/pages/intro/page.html), which it shows in a frame of
// /intro-page.html over the whole screen: the six scenes and the title, Skip and Continue to Start, the page's text and faces, a still
// intro under reduced motion, and its shots on the phone and the MatePad.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Frame, type FrameLocator, type Page, type TestInfo } from '@playwright/test'

import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { newChosenContext } from './context.ts'
import { bootReady, closeMoments, expectFits, resumeSave } from './flow.ts'
import { seasonSaves } from './season-saves.ts'
import { TEST_ENV } from '../test/settings.ts'

/** The intro's six texts, as its page holds them (LINES), and its four blocs. */
const SOURCE = fs.readFileSync(new URL('../pages/intro/page.html', import.meta.url), 'utf8')
const LINES = [...(/const LINES = \[([\s\S]*?)\n\s*\]/.exec(SOURCE)?.[1] ?? '').matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]!.replace(/\\(.)/g, '$1'))
const BLOCS = ['Mare Nostrum', 'Oceanus', 'Septentrio', 'Novus Orbis']

const intro = (page: Page): FrameLocator => page.frameLocator('[data-testid="intro-frame"]')
const introFrame = (page: Page): Frame => {
  const f = page.frames().find((x) => /\/intro-page(\.html)?$/.test(x.url()))
  if (!f) throw new Error('no intro frame')
  return f
}
const sceneIs = (page: Page, n: number | 'title', timeout?: number) =>
  expect(intro(page).getByTestId('screen-intro')).toHaveAttribute('data-scene', String(n === 'title' ? 6 : n), timeout ? { timeout } : {})
/** A tap on the picture, away from Skip: the next scene. */
const tapPicture = (page: Page) => intro(page).locator('#ixStage').tap({ position: { x: 40, y: 80 } })
const canvasNow = (page: Page) => introFrame(page).evaluate(() => (document.getElementById('ixCanvas') as HTMLCanvasElement).toDataURL())
const shownText = async (page: Page) => ((await intro(page).locator('#ixText').textContent()) ?? '').replace(/\s+/g, ' ').trim()

/** A screenshot of the viewport, kept with the test's output and copied to FR_SHOTS when it is set. */
async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  const file = info.outputPath(`${name}.png`)
  await page.screenshot({ path: file })
  const dir = process.env.FR_SHOTS
  if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}.png`)) }
}

test('UI-550: the game opens on the intro, over the whole screen, before Start', async ({ page }) => {
  expect(LINES).toHaveLength(6)
  await page.goto('/')
  await expect(intro(page).getByTestId('screen-intro')).toBeVisible()
  await sceneIs(page, 0)
  expect(await page.getByTestId('intro-frame').boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 })
  await expect(intro(page).getByTestId('btn-intro-skip')).toBeVisible()
  await expect(intro(page).getByTestId('btn-sound')).toBeVisible()
  await expect(intro(page).getByTestId('btn-name-switch')).toBeHidden()
  await expect(page.getByTestId('screen-start')).toHaveCount(0)
  // the picture moves
  const first = await canvasNow(page)
  await expect.poll(() => canvasNow(page)).not.toBe(first)
})

test('UI-551: Skip shows the title and Continue opens Start; after a reload, Escape and Enter do the same', async ({ page }) => {
  await page.goto('/')
  await intro(page).getByTestId('btn-intro-skip').tap()
  await sceneIs(page, 'title')
  await expect(intro(page).getByTestId('btn-intro-skip')).toBeHidden()
  await expect(intro(page).getByTestId('btn-intro-continue')).toBeFocused()
  await intro(page).getByTestId('btn-intro-continue').tap()
  await expect(page.getByTestId('screen-start')).toBeVisible()
  await expect(page.getByTestId('intro-frame')).toHaveCount(0)
  await expect(page.getByTestId('btn-new-career')).toBeFocused()

  await page.reload()
  await sceneIs(page, 0)
  await expect(page.getByTestId('screen-start')).toHaveCount(0)
  await expect.poll(() => introFrame(page).evaluate(() => document.hasFocus())).toBe(true)
  await page.keyboard.press('Escape')
  await sceneIs(page, 'title')
  await expect(intro(page).getByTestId('btn-intro-continue')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('screen-start')).toBeVisible()
  await expect(page.getByTestId('intro-frame')).toHaveCount(0)
})

test('UI-552: each scene writes its text in Oxanium, the blocs in their colours, and the title is in Black Ops One', async ({ page }) => {
  await page.goto('/')
  for (let i = 0; i < 6; i++) {
    await sceneIs(page, i)
    await expect.poll(() => shownText(page)).toBe(LINES[i])
    if (i === 1) {
      for (let k = 0; k < 4; k++) expect((await intro(page).locator(`#ixText .k${k}`).allTextContents()).join('')).toBe(BLOCS[k])
    }
    await tapPicture(page)
  }
  await sceneIs(page, 'title')
  await expect(intro(page).getByTestId('btn-intro-continue')).toBeVisible()
  const faces = await introFrame(page).evaluate(async () => {
    await document.fonts.ready
    const loaded = (family: string) => [...document.fonts].some((f) => f.family.replace(/["']/g, '') === family && f.status === 'loaded')
    return {
      text: getComputedStyle(document.getElementById('ixText')!).fontFamily,
      oxanium: loaded('Oxanium'),
      title: loaded('Black Ops One'),
      service: [...document.querySelectorAll('link[href]')].some((l) => /fonts\.(googleapis|gstatic)\.com/.test(l.getAttribute('href')!)),
    }
  })
  expect(faces).toEqual({ text: expect.stringMatching(/^Oxanium,/), oxanium: true, title: true, service: false })
})

test.describe('under reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('UI-553: under reduced motion the picture is still and the text whole, and the scenes move on by themselves', async ({ page }) => {
    await page.goto('/')
    await sceneIs(page, 0)
    await expect(intro(page).locator('#ixText span')).not.toHaveCount(0)
    await expect(intro(page).locator('#ixText span.off')).toHaveCount(0)
    await expect(intro(page).locator('#ixText .cur')).toHaveCount(0)
    const still = await canvasNow(page)
    await page.waitForTimeout(1500)
    expect(await canvasNow(page)).toBe(still)
    // the first scene lasts 10.2 s
    await sceneIs(page, 1, 20_000)
    await expect(intro(page).locator('#ixText span.off')).toHaveCount(0)
    expect(await shownText(page)).toBe(LINES[1])
  })
})

const SIZES = [
  { name: 'phone-360x780', use: PHONE },
  { name: 'matepad-1200x673', use: MATEPAD_LANDSCAPE },
  { name: 'matepad-789x1084', use: MATEPAD_PORTRAIT },
]

test('UI-554: under reduced motion each scene and the title fit the phone and the MatePad in both orientations', async ({ browser, baseURL }, info) => {
  for (const size of SIZES) {
    const context = await newChosenContext(browser, { ...size.use, reducedMotion: 'reduce', baseURL })
    const page = await context.newPage()
    const { width, height } = size.use.viewport
    const inside = async (what: string, sel: string) => {
      const box = await intro(page).locator(sel).boundingBox()
      expect(box, `${size.name}: ${what}`).not.toBeNull()
      expect(box!.x >= 0 && box!.y >= 0 && box!.x + box!.width <= width + 0.5 && box!.y + box!.height <= height + 0.5, `${size.name}: ${what} inside the screen`).toBe(true)
    }
    await page.goto('/')
    expect(await page.getByTestId('intro-frame').boundingBox(), size.name).toEqual({ x: 0, y: 0, width, height })
    await introFrame(page).evaluate(() => document.fonts.ready.then(() => undefined))
    // Enter moves to the next scene: a tap would leave the browser's tap highlight over the picture in the shot
    await expect.poll(() => introFrame(page).evaluate(() => document.hasFocus())).toBe(true)
    for (let i = 0; i < 6; i++) {
      await sceneIs(page, i)
      await inside('the sound button', '#snd')
      await inside('Skip', '#ixSkip')
      await inside('the text', '#ixText')
      await shot(page, info, `intro-${size.name}-s${i + 1}`)
      await page.keyboard.press('Enter')
    }
    await sceneIs(page, 'title')
    await inside('Continue', '#introGo')
    await shot(page, info, `intro-${size.name}-title`)
    await context.close()
  }
})

test('UI-3472: the intro again from the first screen\'s footer, and Continue back to it', async ({ browser, baseURL }, info) => {
  test.setTimeout(600_000)
  const save = (await seasonSaves()).summary
  for (const [tag, device] of [['phone', PHONE], ['landscape', MATEPAD_LANDSCAPE]] as const) {
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await page.goto('/')
      await bootReady(page)
      const start = page.getByTestId('screen-start'), key = page.getByTestId('btn-start-intro')
      await key.scrollIntoViewIfNeeded()
      expect((await key.boundingBox())!.height, `${tag}: the key's height`).toBeGreaterThanOrEqual(44)
      await expectFits(page, '[data-testid="start-footer"]')
      await shot(page, info, `start-intro-${tag}`)
      const y = await page.evaluate(() => scrollY)
      await key.tap()
      await sceneIs(page, 0)
      await expect(start).toHaveCount(0)
      await intro(page).getByTestId('btn-intro-skip').tap()
      await sceneIs(page, 'title')
      await intro(page).getByTestId('btn-intro-continue').tap()
      await expect(start).toBeVisible()
      await expect(page.getByTestId('intro-frame')).toHaveCount(0)
      await expect(key).toBeFocused()
      await expect.poll(async () => Math.abs((await page.evaluate(() => scrollY)) - y), { message: `${tag}: the scroll` }).toBeLessThanOrEqual(2)
      // the career's Home has no such key; its foot links the website's section that says where to send feedback, in a new tab
      await resumeSave(page, save)
      await closeMoments(page)
      const feedback = page.getByTestId('link-feedback')
      await feedback.scrollIntoViewIfNeeded()
      await expect(page.getByTestId('btn-start-intro')).toHaveCount(0)
      await expect(feedback).toHaveAttribute('href', TEST_ENV.FEEDBACK_URL!)
      await expect(feedback).toHaveAttribute('target', '_blank')
      expect((await feedback.boundingBox())!.height, `${tag}: the feedback link's height`).toBeGreaterThanOrEqual(44)
      await shot(page, info, `home-foot-${tag}`)
    } finally {
      await context.close()
    }
  }
})
