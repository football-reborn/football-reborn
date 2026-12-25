// the match's full screen as the device turns (game/pages/match/page.html in the game's frame, MatchChronicle's host):
// UI-454 the full-screen key locks no orientation, and a full screen asked with it stays on when the phone turns to landscape and
// back; UI-455 the full screen in portrait at the phone and the MatePad: the pitch fills the screen, the ball stays in view through
// a stretch of play, and nothing on the top band or the keys is cut or overlaps. Seed e2e-1 at the phone, matchday 1 followed from
// the pre-match's Watch. `G16AK_SHOTS=<folder>` saves the full screen at the phone and the MatePad, in portrait and in landscape.
import { expect, test, type BrowserContext, type Frame, type Page } from '@playwright/test'

import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { goKey, homeSettled, nextWindowDay, watchMatchday, toHome } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const FRAME = '[data-testid="match-frame"]'
const SHOTS = process.env.G16AK_SHOTS
const PHONE_LAND = { width: 780, height: 360 }

async function toMatchday(page: Page): Promise<void> {
  for (;;) {
    await homeSettled(page, 60_000)
    if (await goKey(page, 'play-matchday').isVisible()) return
    await nextWindowDay(page)
  }
}
const sheet = (page: Page) => page.getByTestId('stop-sheet')
const onPage = (page: Page) => page.frameLocator(FRAME)
async function pitch(page: Page): Promise<Frame> {
  const frame = await (await page.locator(FRAME).elementHandle())?.contentFrame()
  if (!frame) throw new Error('no match frame')
  return frame
}
async function answerStop(page: Page): Promise<void> {
  await expect(sheet(page)).toHaveAttribute('aria-busy', 'false')
  if (await sheet(page).getAttribute('data-waits') === 'true') {
    const bench = sheet(page).locator('[data-place="bench"]:enabled').first()
    if (await bench.count()) { await bench.tap(); await sheet(page).getByTestId('btn-substitute').tap() }
    else await sheet(page).getByTestId('btn-play-short').tap()
    await expect(sheet(page)).toHaveAttribute('data-waits', 'false')
  }
  await sheet(page).getByTestId('btn-stop-resume').tap()
  await expect(sheet(page)).toHaveCount(0)
}
const isFull = (frame: Frame) => frame.evaluate(() => document.body.classList.contains('full'))

/** A box on the screen. */
interface Box { left: number; top: number; right: number; bottom: number }
const overlaps = (a: Box, b: Box) => a.left < b.right - .5 && a.right > b.left + .5 && a.top < b.bottom - .5 && a.bottom > b.top + .5

/** The page in full screen at the size it has now: the pitch over the whole viewport; on the top band the kits, the clubs' names when
 * shown, the score, the clock, the sound and names keys and the scorers; on the bottom band Play, the speeds and Changes; the
 * full-screen key on the pitch between the bands. Each whole in the viewport, and none over another of its band. */
async function expectFullScreen(page: Page, at: string): Promise<void> {
  const frame = await pitch(page)
  await expect.poll(() => isFull(frame), `${at}: full screen`).toBe(true)
  await expect.poll(() => frame.evaluate(() => innerWidth)).toBe(page.viewportSize()!.width)
  await page.waitForTimeout(400) // the page lays itself out again 120 ms after a change of size
  const g = await frame.evaluate(() => {
    const shown = (e: Element) => { const b = e.getBoundingClientRect(), cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' }
    const box = (e: Element) => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom } }
    const named = (sel: string) => [...document.querySelectorAll(sel)].filter(shown).map((e) => ({ id: e.id || e.getAttribute('data-v') || e.className || e.tagName, box: box(e),
      cut: getComputedStyle(e).display !== 'inline' && getComputedStyle(e).textOverflow !== 'ellipsis' && e.scrollWidth > e.clientWidth + 1 }))
    return { w: innerWidth, h: innerHeight, cv: box(document.getElementById('cv')!), top: box(document.querySelector('.top')!), ctl: box(document.querySelector('.ctl')!),
      full: box(document.getElementById('full')!),
      head: named('#hc, #hn, #sc, #mi, #an, #ac, #snd, #names, #scorers li > *'), // the one names key
      keys: named('.ctl #play, .ctl #speed button, .ctl #stop') }
  }) as { w: number; h: number; cv: Box; top: Box; ctl: Box; full: Box; head: { id: string; box: Box; cut: boolean }[]; keys: { id: string; box: Box; cut: boolean }[] }
  expect([g.cv.left, g.cv.top], `${at}: the pitch from the top left corner`).toEqual([0, 0])
  expect([Math.round(g.cv.right), Math.round(g.cv.bottom)], `${at}: to the bottom right corner`).toEqual([g.w, g.h])
  expect(g.head.map((x) => x.id), `${at}: the score and the clock on the top band`).toEqual(expect.arrayContaining(['sc', 'mi']))
  expect(g.keys.map((x) => x.id), `${at}: Play and Changes on the bottom band`).toEqual(expect.arrayContaining(['play', 'stop']))
  for (const [band, xs, edge] of [['top band', g.head, g.top], ['bottom band', g.keys, g.ctl]] as const) {
    for (const x of xs) {
      expect(x.box.left >= -.5 && x.box.right <= g.w + .5 && x.box.top >= -.5 && x.box.bottom <= g.h + .5, `${at}: ${x.id} whole in the viewport`).toBe(true)
      expect(x.box.top >= edge.top - .5 && x.box.bottom <= edge.bottom + .5, `${at}: ${x.id} inside the ${band}`).toBe(true)
      expect(x.cut, `${at}: ${x.id}'s text whole`).toBe(false)
    }
    for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
      expect(overlaps(xs[i].box, xs[j].box), `${at}: ${xs[i].id} clear of ${xs[j].id}`).toBe(false)
    }
  }
  // the full-screen key on the pitch's bottom-right corner, between the bands
  expect(g.full.top >= g.top.bottom - .5 && g.full.bottom <= g.ctl.top + .5, `${at}: the full-screen key between the bands`).toBe(true)
  expect(g.full.left >= g.w / 2 && g.full.right <= g.w + .5, `${at}: the full-screen key in the right half`).toBe(true)
}

/** The ball as the page draws it, in the canvas's CSS px, with the bands' heights and whether the page plays. */
const BALL = `(() => { const p = proj(B.x, B.y, B.h || 0); return { x: p.x, y: p.y, w: cssW, h: cssH, padT, padB, playing } })()`

/** Plays the match in full screen for `polls` polls 250 ms apart, each stop answered, and returns where the ball was drawn off the
 * pitch between the bands while the page played. */
async function ballOffView(page: Page, polls: number, at: string): Promise<{ off: string[]; seen: number }> {
  const frame = await pitch(page), off: string[] = []
  let seen = 0
  for (let i = 0; i < polls; i++) {
    if (await sheet(page).isVisible()) { await answerStop(page); continue }
    await frame.evaluate(`if (!playing && !HOST.end) document.getElementById('play').click()`)
    const b = await frame.evaluate(BALL) as { x: number; y: number; w: number; h: number; padT: number; padB: number; playing: boolean }
    if (b.playing) {
      seen++
      if (b.x < 0 || b.x > b.w || b.y < b.padT || b.y > b.h - b.padB) off.push(`${at}: the ball at (${b.x.toFixed(0)}, ${b.y.toFixed(0)}) outside ${b.w}×${b.h}, bands ${b.padT}/${b.padB}`)
    }
    await page.waitForTimeout(250)
  }
  return { off, seen }
}

test.describe.serial('the match\'s full screen as the device turns', () => {
  let ctx: BrowserContext, page: Page
  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(400_000) // a new career to matchday 1, through the summer window's friendlies
    // the phone's own screen, 360×780: the runner's Desktop Chrome default would give the page a 1920×1080 screen, whose short side
    // is not a phone's, and the lock main's code asked for on a phone would never be asked here
    ctx = await newChosenContext(browser, { ...PHONE, screen: { width: 360, height: 780 }, baseURL })
    // every request for the whole screen and every orientation lock is recorded, in each frame, and granted; the browser's window is
    // left as it is, so the test can turn the viewport (Playwright cannot resize a window in full screen)
    await ctx.addInitScript(() => {
      const w = window as unknown as { __locks: string[]; __fulls: number }
      w.__locks = []; w.__fulls = 0
      Element.prototype.requestFullscreen = function () { w.__fulls++; return Promise.resolve() }
      const o = screen.orientation as ScreenOrientation & { lock?: (k: string) => Promise<void> }
      if (o) o.lock = (k: string) => { w.__locks.push(k); return Promise.resolve() }
    })
    page = await ctx.newPage()
    await toHome(page, SEED)
    await toMatchday(page)
    await watchMatchday(page)
    await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: 60_000 })
    await expect.poll(() => pitch(page).then((f) => f.evaluate('!!T && T.built > 1')), { timeout: 60_000 }).toBe(true)
  })
  test.afterAll(async () => { await ctx?.close() })

  test('UI-454: at the phone the full-screen key asks for no orientation lock; turned to landscape and back, the full screen it asked for stays on, the pitch covering the viewport with the score, the keys and the full-screen key inside it', async () => {
    test.setTimeout(180_000)
    const frame = await pitch(page)
    expect(await isFull(frame), 'out of full screen in portrait').toBe(false)
    await onPage(page).locator('#full').tap()
    await expectFullScreen(page, 'the phone in portrait')
    await page.waitForTimeout(500) // the lock, when asked, follows the browser's full screen
    expect(await page.evaluate(() => (window as unknown as { __fulls: number }).__fulls), 'the key asks the browser for the whole screen').toBeGreaterThan(0)
    expect(await page.evaluate(() => (window as unknown as { __locks: string[] }).__locks), 'no orientation lock asked').toEqual([])
    for (const [vp, at] of [[PHONE_LAND, 'the phone turned to landscape'], [PHONE.viewport, 'the phone turned back to portrait'], [PHONE_LAND, 'the phone turned to landscape again'], [PHONE.viewport, 'and back']] as const) {
      await page.setViewportSize(vp)
      await expectFullScreen(page, at)
    }
    expect(await page.evaluate(() => (window as unknown as { __locks: string[] }).__locks), 'no orientation lock asked').toEqual([])
  })

  for (const [size, dims] of [['the phone', PHONE.viewport], ['the MatePad', MATEPAD_PORTRAIT.viewport]] as const) {
    test(`UI-455: at ${size} in portrait, in full screen, the pitch fills the screen, the ball stays in view through a stretch of play, and nothing on the top band or the keys is cut or overlaps`, async () => {
      test.setTimeout(240_000)
      await page.setViewportSize(dims)
      const frame = await pitch(page)
      if (!(await isFull(frame))) await onPage(page).locator('#full').tap()
      await expectFullScreen(page, `${size} in portrait`)
      await onPage(page).locator('#speed button[data-v="2"]').tap()
      const { off, seen } = await ballOffView(page, 80, `${size} in portrait`)
      expect(seen, 'the page played through the stretch').toBeGreaterThan(40)
      expect(off, 'the ball in view between the bands').toEqual([])
      await expectFullScreen(page, `${size} in portrait, after the stretch`)
    })
  }

  test('screenshots: the full screen at the phone and the MatePad, in portrait and in landscape', async () => {
    test.skip(!SHOTS, 'G16AK_SHOTS not set')
    const frame = await pitch(page)
    for (const [tag, vp] of [['phone-portrait', PHONE.viewport], ['phone-landscape', PHONE_LAND], ['matepad-portrait', MATEPAD_PORTRAIT.viewport], ['matepad-landscape', MATEPAD_LANDSCAPE.viewport]] as const) {
      await page.setViewportSize(vp)
      if (!(await isFull(frame))) await onPage(page).locator('#full').tap()
      await expectFullScreen(page, tag)
      await page.screenshot({ path: `${SHOTS}/g16ak-${tag}.png`, timeout: 30_000 })
    }
  })
})
