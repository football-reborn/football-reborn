// The Legends/Clones switch scrambles every name on screen into the other, in the game as on the mockups (specs UI-399…UI-402). One
// career on seed e2e-1 on an Android phone (360×780, DPR 3, touch) reaches Home after the draft, with nothing kept on the device.
// UI-401 flips the switch for the first time on the device and again; UI-399 reads the names on Home (the manager's), on the
// newspaper (Home's news page) and on Squad (the lineup) as the switch flips, at the phone and the MatePad in landscape (1200×673)
// and in portrait (789×1084), the page resized on the same career; UI-400 flips under reduced motion; UI-402 reads and writes the
// device's state, `fr-names` and `fr-names-told`, as the match page leaves it, through reloads. A name's text is sampled in the
// page by a MutationObserver, timed from the switch's click. UI-678 measures the page's width in every frame of four flips on Home
// at each size, the newspaper written whole. UI-864 reads, at the phone, the page's width and the screen's content height in every
// frame of flips on Home as it opens, its newspaper still being written, and on Squad's lineup. `G13AC_RED=1` marks every row as
// expected to fail, for the run on main's code; `G158_RED=1` marks UI-678 alone, `G173_RED=1` UI-864 alone. `G13AC_SHOTS=<folder>`
// saves Home and Squad mid-scramble and after as `<screen>-<size>-mid.png` and `<screen>-<size>-after.png`, and the told row as
// `told-phone.png`, there.
import { expect, test, type Page } from '@playwright/test'

import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { bootReady, newCareer, openOwnSquad, toHome } from './flow.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const SEED = 'e2e-1'
const RED = process.env.G13AC_RED === '1'
const SHOTS = process.env.G13AC_SHOTS
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const
const GLYPH = /[▖▗▘▙▚▛▜▝▞▟▀▄▌▐█]/
/** The names on each screen: Home's manager, the newspaper's page on Home, the first starter on Squad's lineup. */
const HOME = { manager: '[data-testid="home-manager"]', newspaper: '[data-testid="home-news"] .tt-grid' }
const SQUAD = { lineup: '[data-testid="lineup-list"] li[data-section="starter"] .pick-name' }

/** Home's news page written whole: Home writes it a row every 65 ms, and a tap on it writes the rest at once. */
async function newsWritten(p: Page): Promise<void> {
  await p.locator(HOME.newspaper).tap()
  const rows = p.locator(`${HOME.newspaper} > div`)
  await expect.poll(async () => { const n = await rows.count(); await p.waitForTimeout(200); return n > 0 && n === await rows.count() }).toBe(true)
}
/** The names on screen settled: no name morphing. */
const settled = (p: Page) => expect(p.locator('html[data-names-morph]')).toHaveCount(0, { timeout: 10_000 })

interface Sample { before: string; after: string; recs: [number, string][] }
/** Watches each holder's text from the switch's next click: every change, timed in ms from the click. */
async function arm(p: Page, holders: Record<string, string>): Promise<void> {
  await p.evaluate((sels) => {
    const w = window as unknown as { __g13ac: { t0: number; obs: MutationObserver[]; data: Record<string, { el: Element; before: string; recs: [number, string][] }> } }
    const data: typeof w.__g13ac.data = {}
    const obs: MutationObserver[] = []
    for (const [k, s] of Object.entries(sels)) {
      const el = document.querySelector(s)
      if (!el) throw new Error(`no ${s}`)
      const d = { el, before: el.textContent ?? '', recs: [] as [number, string][] }
      const o = new MutationObserver(() => d.recs.push([performance.now(), el.textContent ?? '']))
      o.observe(el, { subtree: true, characterData: true, childList: true })
      data[k] = d; obs.push(o)
    }
    w.__g13ac = { t0: Number.NaN, obs, data }
    document.querySelector('[data-testid="btn-name-switch"]')!.addEventListener('click', () => { w.__g13ac.t0 = performance.now() }, { capture: true, once: true })
  }, holders)
}
async function collect(p: Page): Promise<Record<string, Sample>> {
  return p.evaluate(() => {
    const w = window as unknown as { __g13ac: { t0: number; obs: MutationObserver[]; data: Record<string, { el: Element; before: string; recs: [number, string][] }> } }
    for (const o of w.__g13ac.obs) o.disconnect()
    const { t0, data } = w.__g13ac
    return Object.fromEntries(Object.entries(data).map(([k, d]) => [k, { before: d.before, after: d.el.textContent ?? '', recs: d.recs.map(([t, s]) => [Math.round(t - t0), s] as [number, string]) }]))
  })
}
/** The switch flipped with each holder watched; what each showed, once the names settled. */
async function flipWatched(p: Page, holders: Record<string, string>, shot?: string): Promise<Record<string, Sample>> {
  await settled(p)
  await arm(p, holders)
  await p.getByTestId('btn-name-switch').tap()
  if (shot) await p.screenshot({ path: `${shot}-mid.png` })
  await settled(p)
  if (shot) await p.screenshot({ path: `${shot}-after.png` })
  return collect(p)
}
interface Frames { widest: number; frames: number; at: number; head: number; headAfter: number }
/** The switch flipped, the page's width (its scroll width) read in every frame from the click until the names settle and two
 *  frames after: the widest frame's width, the frames read and when the widest fell, in ms from the click; and the screen's head,
 *  its tallest height in those frames and its height once settled, so no title squeezed to a letter a line goes unseen. */
async function widestFrame(p: Page): Promise<Frames> {
  await settled(p)
  await p.evaluate(() => {
    const w = window as unknown as { __g158: Promise<Frames> }
    w.__g158 = new Promise((resolve) => {
      document.querySelector('[data-testid="btn-name-switch"]')!.addEventListener('click', () => {
        const t0 = performance.now()
        let widest = 0, frames = 0, at = 0, after = 0, head = 0
        const headOf = () => document.querySelector('.screen-head')?.getBoundingClientRect().height ?? 0
        const tick = () => {
          const sw = document.documentElement.scrollWidth
          head = Math.max(head, headOf())
          frames++
          if (sw > widest) { widest = sw; at = Math.round(performance.now() - t0) }
          if (document.documentElement.hasAttribute('data-names-morph') || frames < 3) after = 0
          else after++
          if (after < 3 && performance.now() - t0 < 5_000) requestAnimationFrame(tick)
          else resolve({ widest, frames, at, head, headAfter: headOf() })
        }
        requestAnimationFrame(tick)
      }, { capture: true, once: true })
    })
  })
  await p.getByTestId('btn-name-switch').tap()
  return p.evaluate(() => (window as unknown as { __g158: Promise<Frames> }).__g158)
}
interface Box { widest: number; frames: number; at: number; tallest: number; lowest: number; settled: number }
/** The switch flipped, read in every frame from the click until the names settle and two frames after: the page's width (its
 *  scroll width), the widest frame's time in ms from the click, and the height of the screen's content column (its main), the
 *  tallest and the lowest of the frames and its height once settled; a name whose glyphs took more room than its box would
 *  move what follows it. */
async function boxFrames(p: Page): Promise<Box> {
  await p.evaluate(() => {
    const w = window as unknown as { __g173: Promise<Box> }
    w.__g173 = new Promise((resolve) => {
      document.querySelector('[data-testid="btn-name-switch"]')!.addEventListener('click', () => {
        const t0 = performance.now()
        const main = () => document.querySelector('main')?.getBoundingClientRect().height ?? 0
        let widest = 0, frames = 0, at = 0, after = 0, tallest = 0, lowest = Infinity
        const tick = () => {
          const sw = document.documentElement.scrollWidth, h = main()
          frames++
          if (sw > widest) { widest = sw; at = Math.round(performance.now() - t0) }
          tallest = Math.max(tallest, h); lowest = Math.min(lowest, h)
          if (document.documentElement.hasAttribute('data-names-morph') || frames < 3) after = 0
          else after++
          if (after < 3 && performance.now() - t0 < 5_000) requestAnimationFrame(tick)
          else resolve({ widest, frames, at, tallest, lowest, settled: main() })
        }
        requestAnimationFrame(tick)
      }, { capture: true, once: true })
    })
  })
  await p.getByTestId('btn-name-switch').tap()
  return p.evaluate(() => (window as unknown as { __g173: Promise<Box> }).__g173)
}
/** UI-864's checks on one flip: no frame wider than the phone's screen, the content column's height unchanged through it. */
function inBox(tag: string, f: Box): void {
  expect.soft(f.frames, `${tag}: frames read through the scramble`).toBeGreaterThanOrEqual(10)
  expect.soft(f.widest, `${tag}: the widest frame (${f.at} ms after the click, ${f.frames} frames)`).toBeLessThanOrEqual(PHONE.viewport.width)
  expect.soft(f.tallest, `${tag}: the content's tallest frame against its settled height`).toBeLessThanOrEqual(f.settled + 1)
  expect.soft(f.lowest, `${tag}: the content's lowest frame against its settled height`).toBeGreaterThanOrEqual(f.settled - 1)
}
/** A name scrambled: glyphs within the first 250 ms, its other name from 500 ms and settled by 700 ms, no glyph after. */
function scrambled(tag: string, s: Sample): void {
  expect(s.after, `${tag}: the other name`).not.toBe(s.before)
  expect(s.after, `${tag}: settled`).not.toMatch(GLYPH)
  const glyphs = s.recs.filter(([, x]) => GLYPH.test(x))
  expect(glyphs.length, `${tag}: glyphs shown (${JSON.stringify(s.recs.slice(0, 4))})`).toBeGreaterThan(0)
  expect(glyphs[0][0], `${tag}: the first glyphs' time`).toBeLessThanOrEqual(250)
  const last = s.recs.at(-1)!
  const times = JSON.stringify(s.recs.map(([t]) => t))
  expect(last[1], `${tag}: the last text is the other name`).toBe(s.after)
  expect(last[0], `${tag}: the other name's time (changes at ${times})`).toBeGreaterThanOrEqual(480)
  expect(last[0], `${tag}: the other name's time (changes at ${times})`).toBeLessThanOrEqual(700)
}

test.describe('the Legends/Clones switch scrambles every name into the other, on the phone and the MatePad', () => {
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

  test('UI-401: the first flip on the device shows the told row under the head, DEEPFAKE and "legend faces for the colonies", kept under fr-names-told; a tap on it closes it, and the second flip shows none', async () => {
    test.setTimeout(120_000)
    expect(await p.evaluate(() => localStorage.getItem('fr-names-told'))).toBeNull()
    await p.getByTestId('btn-name-switch').tap()
    const told = p.getByTestId('told-row')
    await expect(told).toBeVisible({ timeout: 2_000 })
    await expect(told).toHaveAttribute('role', 'status')
    await expect(told).toContainText('DEEPFAKE')
    await expect(told).toContainText('legend faces for the colonies')
    expect(await p.evaluate(() => localStorage.getItem('fr-names-told'))).toBe('1')
    // measured once the names settle: mid-scramble a name's run of glyphs can overflow its cell on the phone and widen the page the
    // row's width reads (100vw); the row stays 6 s
    await settled(p)
    await expect(told).toBeVisible()
    const [box, head] = [(await told.boundingBox())!, (await p.locator('.screen-head').boundingBox())!]
    expect(box.y, 'under the head').toBeGreaterThanOrEqual(head.y + head.height - 1)
    expect(box.x + box.width, 'inside the screen').toBeLessThanOrEqual(PHONE.viewport.width)
    expect(box.x, 'inside the screen').toBeGreaterThanOrEqual(0)
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/told-phone.png` })
    await told.tap()
    await expect(told).toHaveCount(0)
    await settled(p)
    await p.getByTestId('btn-name-switch').tap()
    await settled(p)
    await expect(told).toHaveCount(0)
    await expect(p.getByTestId('btn-name-switch')).toHaveAttribute('aria-pressed', 'false')
  })

  test('UI-678: no frame of four flips on Home, the newspaper written whole, is wider than the screen, at the phone and the MatePad in landscape and in portrait', async () => {
    test.fail(process.env.G158_RED === '1', 'red on main\'s code')
    test.setTimeout(180_000)
    for (const s of SIZES) {
      await resize(p, s.size)
      await p.getByTestId('tab-home').tap()
      await expect(p.getByTestId('home-manager')).toBeVisible()
      await newsWritten(p)
      for (let i = 1; i <= 4; i++) {
        const f = await widestFrame(p)
        expect.soft(f.frames, `${s.tag}, flip ${i}: frames read through the scramble`).toBeGreaterThanOrEqual(10)
        expect.soft(f.widest, `${s.tag}, flip ${i}: the widest frame (${f.at} ms after the click, ${f.frames} frames)`).toBeLessThanOrEqual(s.size.width)
        expect.soft(f.head, `${s.tag}, flip ${i}: the screen's head no taller during the scramble than after it`).toBeLessThanOrEqual(f.headAfter + 1)
      }
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-864: at the phone no frame of a flip is wider than the screen and no name takes more room than its final text: four flips on Home as it opens, its newspaper still being written, and four on Squad\'s lineup', async () => {
    test.fail(process.env.G173_RED === '1', 'red on main\'s code')
    test.setTimeout(180_000)
    await resize(p, PHONE.viewport)
    for (let i = 1; i <= 4; i++) {
      // Home mounts again from another tab, so its newspaper writes its rows again, a row every 65 ms
      await p.getByTestId('tab-league').tap()
      await expect(p.getByTestId('screen-league')).toBeVisible()
      await settled(p)
      await p.getByTestId('tab-home').tap()
      await expect(p.getByTestId('home-manager')).toBeVisible()
      inBox(`Home on arrival, flip ${i}`, await boxFrames(p))
    }
    await openOwnSquad(p)
    for (let i = 1; i <= 4; i++) {
      await settled(p)
      inBox(`Squad, flip ${i}`, await boxFrames(p))
    }
    await p.getByTestId('tab-home').tap()
  })

  test('UI-399: a flip turns the manager\'s name on Home, the newspaper\'s names and the lineup\'s on Squad to glyphs within 250 ms and into their other names from 500 ms, settled by 700 ms, at the phone and the MatePad in landscape and in portrait', async () => {
    test.setTimeout(240_000)
    for (const s of SIZES) {
      await resize(p, s.size)
      await p.getByTestId('tab-home').tap()
      await expect(p.getByTestId('home-manager')).toBeVisible()
      await newsWritten(p)
      for (const [k, v] of Object.entries(await flipWatched(p, HOME, SHOTS && `${SHOTS}/home-${s.tag}`))) scrambled(`${s.tag}, Home's ${k}`, v)
      await openOwnSquad(p)
      for (const [k, v] of Object.entries(await flipWatched(p, SQUAD, SHOTS && `${SHOTS}/squad-${s.tag}`))) scrambled(`${s.tag}, Squad's ${k}`, v)
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-400: under reduced motion a flip changes every name at once, with no glyph; with the preference off the next flip scrambles again', async () => {
    test.setTimeout(120_000)
    await p.getByTestId('tab-home').tap()
    await newsWritten(p)
    await p.emulateMedia({ reducedMotion: 'reduce' })
    for (const [k, v] of Object.entries(await flipWatched(p, HOME))) {
      expect(v.after, `${k}: the other name`).not.toBe(v.before)
      expect(v.recs.length, `${k}: changes`).toBeGreaterThan(0)
      expect(v.recs.every(([, x]) => !GLYPH.test(x)), `${k}: no glyph (${JSON.stringify(v.recs)})`).toBe(true)
      expect(v.recs[0][1], `${k}: the other name at once`).toBe(v.after)
    }
    await p.emulateMedia({ reducedMotion: 'no-preference' })
    for (const [k, v] of Object.entries(await flipWatched(p, HOME))) scrambled(`Home's ${k}`, v)
  })

  test('UI-402: the game keeps the switch in fr-names as the match page does, clones or legends; a page loaded with legends and the story told by the match page shows the legends\' names and tells nothing at its flip; the game\'s old dna reads as Legends and is rewritten legends', async () => {
    test.setTimeout(180_000)
    const kept = () => p.evaluate(() => localStorage.getItem('fr-names'))
    const sw = p.getByTestId('btn-name-switch')
    await p.getByTestId('tab-home').tap()
    await settled(p)
    const pressed = await sw.getAttribute('aria-pressed')
    expect(await kept()).toBe(pressed === 'true' ? 'legends' : 'clones')
    await sw.tap(); await settled(p)
    expect(await kept()).toBe(pressed === 'true' ? 'clones' : 'legends')
    // as the match page leaves the device: Legends on, the story told
    const reload = async (names: string) => {
      await p.evaluate((v) => { localStorage.setItem('fr-names', v); localStorage.setItem('fr-names-told', '1') }, names)
      p.once('dialog', (d) => void d.accept())
      await p.reload()
      await bootReady(p)
      await newCareer(p)
      await expect(p.locator('[data-testid^="row-coach-"]').first()).toBeVisible()
    }
    await reload('legends')
    await expect(sw).toHaveAttribute('aria-pressed', 'true')
    await sw.tap(); await settled(p)
    await expect(p.getByTestId('told-row')).toHaveCount(0)
    await expect(sw).toHaveAttribute('aria-pressed', 'false')
    expect(await kept()).toBe('clones')
    // the value an old build kept
    await reload('dna')
    await expect(sw).toHaveAttribute('aria-pressed', 'true')
    expect(await kept()).toBe('legends')
    await reload('clone')
    await expect(sw).toHaveAttribute('aria-pressed', 'false')
    expect(await kept()).toBe('clones')
  })
})
