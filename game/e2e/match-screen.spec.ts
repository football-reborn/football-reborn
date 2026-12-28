// the match screen (game/pages/match/page.html in the game's frame): UI-378 the game's tokens and buttons, UI-379 the pitch
// full screen, UI-380 the head on a short screen, UI-381 no Back, UI-386 the change of ends, UI-392 the referee's whistles. The
// career runs at the page's own pace, so that each moment plays as it does for the user and the page's whistles sound. UI-436 the
// full-screen key on the pitch's bottom-right corner, UI-437 the line-ups open under a heading. `G16AD_SHOTS=<folder>` saves the
// screen at each size, in and out of full screen, as `g16ad-<size>-<out|full|lineups>.png` there. UI-560 the panel's one names key,
// the game's NameSwitch with the switch icon, at the phone, the phone in full screen and the MatePad in landscape;
// `G119_SHOTS=<folder>` saves the screen there as `g119-<size>-<clones|legends|full>.png`. UI-873 the word of every key of the
// bottom bar inside its key, at the phone and the MatePad in landscape.
import fs from 'node:fs'

import { expect, test, type BrowserContext, type Frame, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { goKey, homeSettled, nextWindowDay, playMatchday, throughSummary, watchMatchday, toHome } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const FRAME = '[data-testid="match-frame"]'
const MATCH_MS = 300_000
const PHONE_LANDSCAPE = { width: 780, height: 360 }
const SHOTS = process.env.G16AD_SHOTS
const SHOTS119 = process.env.G119_SHOTS
/** The game's switch glyph, as Icon.tsx draws it for NameSwitch. */
const SWITCH_D = /switch: '([^']+)'/.exec(fs.readFileSync(new URL('../src/components/Icon.tsx', import.meta.url), 'utf8'))![1]

/** With G16AD_SHOTS, the screen as it stands, saved as `g16ad-<name>.png`. */
async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/g16ad-${name}.png` })
}

/** A whistle the page started: its kind (`half`, `end`, `kick`, …), its blasts and the minute shown. */
interface Whistle { kind: string; blasts: number; t: number }

async function toMatchday(page: Page): Promise<void> {
  for (;;) {
    await homeSettled(page, 60_000)
    if (await goKey(page, 'play-matchday').isVisible()) return
    await nextWindowDay(page) // a friendly day's friendly is played from the sixth tab's pre-match, then its summary
  }
}
const sheet = (page: Page) => page.getByTestId('stop-sheet')
const result = (page: Page) => page.getByTestId('screen-matchday-result')
const onPage = (page: Page) => page.frameLocator(FRAME)
async function pitch(page: Page): Promise<Frame> {
  const frame = await (await page.locator(FRAME).elementHandle())?.contentFrame()
  if (!frame) throw new Error('no match frame')
  return frame
}
const shownMinute = async (page: Page) => Number(await page.getByTestId('match-minute').getAttribute('data-minute'))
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
/** Plays at 8× until `done` holds, each stop answered (`onSheet` first sees it); the half-time sheet included. */
async function playUntil(page: Page, done: () => Promise<boolean>, onSheet?: () => Promise<void>): Promise<void> {
  const eight = onPage(page).locator('#speed button[data-v="8"]')
  for (;;) {
    if (await done()) return
    if (await sheet(page).isVisible()) { if (onSheet) await onSheet(); await answerStop(page); continue }
    if (await result(page).isVisible()) return
    if (!(await eight.evaluate((b) => b.classList.contains('on')).catch(() => true))) await eight.tap({ timeout: 2_000 }).catch(() => {})
    const play = onPage(page).locator('#play')
    if (await play.getAttribute('aria-label').catch(() => '') === 'Play') await play.tap({ timeout: 2_000 }).catch(() => {})
    await page.waitForTimeout(250)
  }
}

/** The parent's own button of `className`, measured: its clip-path, edge, plate and text, for the page's buttons to match. */
async function gameButton(page: Page, className: string, pressed = false) {
  return page.evaluate(([cls, on]) => {
    const b = document.createElement('button'); b.className = cls; if (on) b.setAttribute('aria-pressed', 'true'); b.textContent = 'X'
    document.body.append(b)
    const cs = getComputedStyle(b), pl = getComputedStyle(b, '::before')
    const out = { clip: cs.clipPath, edge: cs.backgroundColor, plate: pl.backgroundColor, ink: cs.color }
    b.remove(); return out
  }, [className, pressed] as const)
}
/** The game's tokens as the parent computes them, each as `rgb(r, g, b)`. */
async function gameTokens(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const out: Record<string, string> = {}, probe = document.createElement('i'); document.body.append(probe)
    for (const k of ['bg', 'surface', 'raised', 'line', 'text', 'muted', 'accent', 'own', 'on-accent']) {
      probe.style.color = `var(--color-${k})`; out[k] = getComputedStyle(probe).color
    }
    probe.remove(); return out
  })
}

/** UI-378 at the size the page has now: tokens, font, buttons and the chosen tab. */
async function expectGameLook(page: Page): Promise<void> {
  const want = await gameTokens(page), frame = await pitch(page)
  const look = await frame.evaluate(() => {
    const probe = document.createElement('i'), out: Record<string, string> = {}; document.body.append(probe)
    for (const k of ['bg', 'surface', 'raised', 'line', 'text', 'muted', 'accent', 'own']) { probe.style.color = `var(--${k})`; out[k] = getComputedStyle(probe).color }
    probe.remove()
    const say = document.querySelector('.say:not([hidden]), .stats:not([hidden])')
    return { tokens: out, body: getComputedStyle(document.body).backgroundColor, ink: getComputedStyle(document.body).color,
      panel: say ? getComputedStyle(say).backgroundColor : '', font: getComputedStyle(document.body).fontFamily, saira: document.fonts.check('600 16px Saira') }
  })
  expect(look.tokens, 'the page\'s tokens are the game\'s').toEqual({ bg: want.bg, surface: want.surface, raised: want.raised, line: want.line, text: want.text, muted: want.muted, accent: want.accent, own: want.own })
  expect(look.body).toBe(want.bg)
  expect(look.ink).toBe(want.text)
  if (look.panel) expect(look.panel).toBe(want.surface)
  expect(look.font).toMatch(/^"?Saira"?,/)
  expect(look.saira, 'Saira loaded in the page').toBe(true)
  const keys = await frame.evaluate(() => [...document.querySelectorAll<HTMLElement>('button.btn')].filter((b) => b.offsetParent !== null).map((b) => {
    const cs = getComputedStyle(b), pl = getComputedStyle(b, '::before')
    return { id: b.id || b.dataset.v || b.textContent!.trim(), cls: b.className, on: b.classList.contains('on') || b.getAttribute('aria-pressed') === 'true',
      primary: b.classList.contains('btn-primary'), clip: cs.clipPath, edge: cs.backgroundColor, plate: pl.backgroundColor, ink: cs.color }
  }))
  const ids = keys.map((k) => k.id), full = await frame.evaluate(() => document.body.classList.contains('full'))
  // full screen keeps Play, the speeds, Stop and its own key; Zones shows outside it
  for (const id of ['stop', 'play', '1', '2', '4', '8', full ? 'full' : 'zone', 'snd']) expect(ids, `${id} is one of the game's buttons`).toContain(id)
  const btn = await gameButton(page, 'btn'), chip = await gameButton(page, 'btn chip'), chipOn = await gameButton(page, 'btn chip', true), primary = await gameButton(page, 'btn btn-primary')
  const back = await gameButton(page, 'btn btn-back') // the names key is the game's NameSwitch, a back key
  for (const k of keys) {
    const base = k.cls.includes('chip') ? chip : k.cls.includes('btn-back') ? back : btn
    expect(k.clip, `${k.id}: the game's parallelogram`).toBe(base.clip)
    if (k.primary) expect([k.edge, k.plate, k.ink], `${k.id}: the primary's plate in accent`).toEqual([primary.edge, primary.plate, primary.ink])
    else if (k.on && k.cls.includes('chip')) expect([k.edge, k.plate, k.ink], `${k.id}: chosen, a plate in accent`).toEqual([chipOn.edge, chipOn.plate, chipOn.ink])
    else expect([k.edge, k.plate], `${k.id}: the 1 px edge in line round a plate in raised`).toEqual([btn.edge, btn.plate])
  }
  expect(keys.some((k) => ['1', '2', '4', '8'].includes(k.id) && k.on), 'a speed is chosen').toBe(true)
  // the chosen tab of Commentary and Statistics: in accent, with a parallelogram strip along its top, as the game's tabs
  const tab = await frame.evaluate(() => {
    const t = document.querySelector<HTMLElement>('#sayTabs [aria-selected="true"]')
    if (!t || t.offsetParent === null) return null
    const cs = getComputedStyle(t), st = getComputedStyle(t, '::before'), r = t.getBoundingClientRect()
    return { ink: cs.color, strip: st.backgroundColor, h: st.height, clip: st.clipPath, top: st.top, w: r.width }
  })
  if (tab) {
    expect(tab.ink).toBe(want.accent)
    expect([tab.strip, tab.h, tab.top]).toEqual([want.accent, '4px', '0px'])
    expect(tab.clip).toBe('polygon(4px 0px, 100% 0px, calc(100% - 4px) 100%, 0px 100%)')
  }
}

/** Where the page draws the keepers and the goals now (UI-386): each side's keeper is nearer one goal or the other on the screen. */
async function keeperEnds(page: Page): Promise<{ near: number[]; flip: number; at: number[] }> {
  const e = await (await pitch(page)).evaluate('window.__ends()') as { keepers: { x: number; y: number }[]; goals: { x: number; y: number }[]; flip: number; at: number[] }
  const d = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
  return { near: e.keepers.map((k) => (d(k, e.goals[0]) < d(k, e.goals[1]) ? 0 : 1)), flip: e.flip, at: e.at }
}

async function fullScreenCovers(page: Page): Promise<void> {
  const frame = await pitch(page)
  await expect.poll(() => frame.evaluate(() => document.body.classList.contains('full'))).toBe(true)
  await page.waitForTimeout(400)
  const g = await frame.evaluate(() => {
    const r = (id: string) => { const e = document.getElementById(id)!; const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, shown: e.offsetParent !== null || getComputedStyle(e).position === 'fixed' } }
    return { w: innerWidth, h: innerHeight, cv: r('cv'), sc: r('sc'), mi: r('mi'), play: r('play'), speed: r('speed'), stop: r('stop'), full: r('full'), top: document.querySelector<HTMLElement>('.top')!.offsetHeight }
  })
  expect([g.cv.left, g.cv.top], 'the pitch from the top left corner').toEqual([0, 0])
  expect([Math.round(g.cv.right), Math.round(g.cv.bottom)], 'to the bottom right corner').toEqual([g.w, g.h])
  for (const k of ['sc', 'mi'] as const) { expect(g[k].shown, k).toBe(true); expect(g[k].bottom, `${k} on the top edge`).toBeLessThanOrEqual(g.h * .2); expect(g[k].top).toBeGreaterThanOrEqual(0) }
  // the key that leaves full screen sits on the pitch's bottom-right corner (UI-436), no longer in the bottom band
  for (const k of ['play', 'speed', 'stop'] as const) {
    expect(g[k].top, `${k} on the bottom edge`).toBeGreaterThanOrEqual(g.h * .7)
    expect(g[k].bottom, `${k} whole in the viewport`).toBeLessThanOrEqual(g.h + .5)
    expect(g[k].left).toBeGreaterThanOrEqual(-.5); expect(g[k].right).toBeLessThanOrEqual(g.w + .5)
  }
  await expectKeyOnPitch(page)
}
async function leaveFullScreen(page: Page): Promise<void> {
  await onPage(page).locator('#full').tap()
  const frame = await pitch(page)
  await expect.poll(() => frame.evaluate(() => document.body.classList.contains('full'))).toBe(false)
  await expect(onPage(page).locator('.top')).toBeVisible()
}

/** A box on the screen, or on the canvas in its own CSS px. */
interface Box { left: number; top: number; right: number; bottom: number }
const overlaps = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
/** UI-436 at the size and mode the page has now: the full-screen key inside the pitch's box, in its bottom-right quarter, a 44 px
 * target named for what it does; clear of the bands of full screen, of the replay key and of every clone's name the page draws. */
async function expectKeyOnPitch(page: Page): Promise<void> {
  const frame = await pitch(page)
  await page.waitForTimeout(300) // the page lays out again 120 ms after a change of size
  const g = await frame.evaluate(() => {
    const r = (el: Element | null): Box | null => { if (!el) return null; const b = el.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom } }
    const k = document.getElementById('full')!, rp = document.getElementById('replay')!, wasHidden = rp.hidden
    rp.hidden = false; const replay = r(rp); rp.hidden = wasHidden // where the replay key shows when it does
    return { full: document.body.classList.contains('full'), key: r(k)!, cv: r(document.getElementById('cv'))!, top: r(document.querySelector('.top'))!,
      ctl: r(document.querySelector('.ctl'))!, replay: replay!, label: k.getAttribute('aria-label'), pressed: k.getAttribute('aria-pressed'), h: innerHeight }
  })
  const kw = g.key.right - g.key.left, kh = g.key.bottom - g.key.top
  // in full screen the bands cover the canvas's top and bottom edges: the pitch shows between them
  const pitchBox: Box = g.full ? { ...g.cv, top: g.top.bottom, bottom: g.ctl.top } : g.cv
  const tag = g.full ? 'in full screen' : 'out of full screen'
  expect(Math.min(kw, kh), `${tag}: a 44 px target`).toBeGreaterThanOrEqual(44)
  expect(g.key.left, `${tag}: inside the pitch, in its right half`).toBeGreaterThanOrEqual((pitchBox.left + pitchBox.right) / 2)
  expect(g.key.top, `${tag}: in its bottom half`).toBeGreaterThanOrEqual((pitchBox.top + pitchBox.bottom) / 2)
  expect(g.key.right, `${tag}: inside the pitch's right edge`).toBeLessThanOrEqual(pitchBox.right + .5)
  expect(g.key.bottom, `${tag}: inside the pitch's bottom edge`).toBeLessThanOrEqual(pitchBox.bottom + .5)
  expect(g.key.bottom, `${tag}: whole in the viewport`).toBeLessThanOrEqual(g.h + .5)
  expect(overlaps(g.key, g.replay), `${tag}: clear of the replay key`).toBe(false)
  expect([g.label, g.pressed], `${tag}: named for what it does`).toEqual(g.full ? ['Leave full screen', 'true'] : ['Full screen', 'false'])
  // every clone's name the page draws keeps clear of the key: in the frames drawn over a second of play, and a name placed for a clone
  // standing under the key itself
  for (let i = 0; i < 6; i++) {
    const l = await frame.evaluate('window.__labels()') as { key: Box; boxes: Box[] }
    for (const b of l.boxes) expect(overlaps(b, l.key), `${tag}: a name drawn under the key`).toBe(false)
    await page.waitForTimeout(170)
  }
  const spot = await frame.evaluate('window.__labelSpot()') as { key: Box; box: Box }
  expect(overlaps(spot.box, spot.key), `${tag}: the name of a clone under the key moves off it`).toBe(false)
}
/** UI-437 at the size the page has now: no Line-ups key, a plain heading, and both sides' eleven with their ratings in view once
 * scrolled to, in the page or in its side panel. */
async function expectLineupsOpen(page: Page): Promise<void> {
  const frame = await pitch(page)
  const g = await frame.evaluate(() => {
    const xi = document.getElementById('xi')!, head = xi.querySelector('h2')
    const keys = [...document.querySelectorAll('button, summary, [role="button"]')].filter((b) => /line-?ups/i.test(b.textContent ?? '')).length
    return { tag: xi.tagName, summary: xi.querySelectorAll('summary').length, keys, head: head?.textContent ?? null, rows: [0, 1].map((s) => document.querySelectorAll(`#xi${s} li:not(.empty)`).length) }
  })
  expect(g.summary, 'no key that folds the line-ups').toBe(0)
  expect(g.tag, 'a section, not a fold').not.toBe('DETAILS')
  expect(g.keys, 'no Line-ups key on the page').toBe(0)
  expect(g.head, 'a plain heading').toBe('Line-ups and ratings')
  for (const s of [0, 1]) {
    expect(g.rows[s], `side ${s}: the eleven`).toBeGreaterThanOrEqual(11)
    for (const i of [0, 10]) {
      const row = onPage(page).locator(`#xi${s} li:not(.empty)`).nth(i)
      // the page lays itself out again 120 ms after a resize, which can move the row after a scroll; scrolled to again, as the user
      // would. To the middle of the view, since the rows stand at fractions of a pixel and the page scrolls by whole ones, so a row
      // half under the bottom edge scrolled only as far as that edge (scrollIntoViewIfNeeded) stays a fraction of a pixel under it
      await expect(async () => {
        await row.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        await expect(row).toBeInViewport({ ratio: 1, timeout: 1_000 })
      }, `side ${s}, row ${i + 1}: in view once scrolled to`).toPass({ timeout: 15_000 })
      await expect(row.locator('.nm')).not.toHaveText('')
      await expect(row.locator('.rt'), `side ${s}, row ${i + 1}: its rating`).toHaveText(/^\d+\.\d$|^–$/)
    }
  }
  await frame.evaluate(() => window.scrollTo(0, 0))
}

/** UI-560 at the size and mode the page has now: the panel holds the sound key and one names key, the game's NameSwitch: a button
 * with Icon.tsx's switch glyph in the text's colour, the name of the mode shown, NameSwitch's pressed state and label, the back
 * key's parallelogram with its plate in raised in either mode; the panel and its keys 24 px high at the top right. */
async function expectNamesKey(page: Page, at: string, mode: 'c' | 'l'): Promise<void> {
  const k = await (await pitch(page)).evaluate(() => {
    const panel = document.getElementById('panel')!, key = panel.querySelector<HTMLElement>('[data-testid="btn-name-switch"]')
    if (!key) return null
    const r = (e: Element) => { const b = e.getBoundingClientRect(); return { top: b.top, right: b.right, h: b.height } }
    const svg = key.querySelector('svg'), path = svg?.querySelector('path'), cs = getComputedStyle(key), pl = getComputedStyle(key, '::before')
    return { keys: [...panel.querySelectorAll('button')].map((b) => b.dataset.testid ?? b.id), count: document.querySelectorAll('[data-testid="btn-name-switch"]').length,
      tag: key.tagName, icon: svg?.dataset.icon ?? null, d: path?.getAttribute('d') ?? null, fill: path ? getComputedStyle(path).fill : null, ink: cs.color,
      text: (key.textContent ?? '').trim(), pressed: key.getAttribute('aria-pressed'), label: key.getAttribute('aria-label'),
      clip: cs.clipPath, edge: cs.backgroundColor, plate: pl.backgroundColor, key: r(key), panel: r(panel), w: innerWidth }
  })
  expect(k, `${at}: a names key in the panel`).not.toBeNull()
  expect(k!.keys, `${at}: the panel holds the sound key and one names key`).toEqual(['btn-sound', 'btn-name-switch'])
  expect([k!.count, k!.tag], `${at}: one names key, a button`).toEqual([1, 'BUTTON'])
  expect([k!.icon, k!.d], `${at}: the game's switch glyph`).toEqual(['switch', SWITCH_D])
  expect(k!.fill, `${at}: the glyph in the text's colour`).toBe(k!.ink)
  const l = mode === 'l'
  const shown = en[l ? 'names.dna' : 'names.clone'], label = en[l ? 'names.label.dna' : 'names.label.clone']
  expect([k!.text, k!.pressed, k!.label], `${at}: the name of the mode shown, as NameSwitch`).toEqual([shown, String(l), `${shown}, ${label}`])
  const game = await gameButton(page, 'btn btn-back', l)
  expect([k!.clip, k!.edge, k!.plate], `${at}: NameSwitch's parallelogram and plate`).toEqual([game.clip, game.edge, game.plate])
  expect([Math.round(k!.panel.h), Math.round(k!.key.h)], `${at}: the panel and its key 24 px high`).toEqual([24, 24])
  expect([Math.round(k!.panel.top), Math.round(k!.w - k!.panel.right)], `${at}: the panel at the top right`).toEqual([8, 8])
}
/** UI-560: a tap on the names key, with the page paused, shows every name on the page in mode `to`: each name's text is the one it held
 * for the other mode, and the game keeps the mode. */
async function flipsEveryName(page: Page, to: 'c' | 'l'): Promise<void> {
  if (await sheet(page).isVisible()) await answerStop(page)
  const frame = await pitch(page)
  await frame.evaluate('setPlaying(false)')
  const read = () => frame.evaluate(() => [...document.querySelectorAll('[data-alt]')].filter((e) => !e.closest('.told')).map((e) => [e.textContent ?? '', e.getAttribute('data-alt') ?? '']))
  const before = await read(), sorted = (xs: string[]) => [...xs].sort()
  expect(before.length, 'names on the page').toBeGreaterThan(10)
  await onPage(page).getByTestId('btn-name-switch').tap()
  await expect.poll(() => frame.evaluate('window.__state().mode')).toBe(to)
  await expect.poll(() => frame.evaluate('NAMES.active()')).toBe(false)
  await page.waitForTimeout(150)
  const after = await read()
  expect(sorted(after.map((x) => x[0])), 'every name shows the other mode\'s').toEqual(sorted(before.map((x) => x[1])))
  expect(sorted(after.map((x) => x[1])), 'and keeps the mode left for the next flip').toEqual(sorted(before.map((x) => x[0])))
  await expect.poll(() => page.evaluate(() => localStorage.getItem('fr-names')), 'the game keeps the mode').toBe(to === 'l' ? 'legends' : 'clones')
  await frame.evaluate('setPlaying(true)')
}
async function shot119(page: Page, name: string): Promise<void> {
  if (SHOTS119) await page.screenshot({ path: `${SHOTS119}/g119-${name}.png` })
}
/** UI-873 at the size the page has now: the word of every key of the bottom bar, and of the zones key on the pitch, sits inside the
 * key's slanted sides. */
async function expectWordsInKeys(page: Page, at: string): Promise<void> {
  const keys = await (await pitch(page)).evaluate(() => [...document.querySelectorAll<HTMLButtonElement>('.ctl button, #zone')]
    .filter((b) => b.offsetParent !== null)
    .map((b) => {
      const cs = getComputedStyle(b), r = b.getBoundingClientRect(), range = document.createRange()
      range.selectNodeContents(b)
      const t = range.getBoundingClientRect(), sp = cs.letterSpacing === 'normal' ? 0 : parseFloat(cs.letterSpacing) || 0
      const fs = parseFloat(cs.fontSize), slant = parseFloat(cs.getPropertyValue('--slant')) || 0
      const mid = (r.top + r.bottom) / 2, capTop = mid - .35 * fs, capBottom = mid + .35 * fs
      const left = r.left + slant * (1 - (capTop - r.top) / r.height), right = r.left + r.width - slant * (capBottom - r.top) / r.height
      return { id: b.id || b.dataset.v || '', room: Math.min(t.left - left, right - (t.right - sp)) }
    }))
  expect(keys.length, `${at}: the bottom bar's keys`).toBeGreaterThanOrEqual(9)
  const ids = keys.map((k) => k.id)
  for (const id of ['zone', 'end', 'stop']) expect(ids, `${at}: ${id} among the keys`).toContain(id)
  for (const k of keys) expect(k.room, `${at}: the word of the key ${k.id} inside its slanted sides`).toBeGreaterThanOrEqual(.5)
}

test.describe.serial('the match screen at the phone', () => {
  let ctx: BrowserContext, page: Page
  const whistles: Whistle[] = []
  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(240_000) // a new career to matchday 1, through the summer window's four friendlies
    ctx = await newChosenContext(browser, { ...PHONE, baseURL })
    await ctx.exposeBinding('__frWhistle', (_src, w: Whistle) => { whistles.push(w) })
    page = await ctx.newPage()
    await toHome(page, SEED)
    await toMatchday(page)
    await watchMatchday(page)
    await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: 30_000 })
  })
  test.afterAll(async () => { await ctx?.close() })

  test('UI-378: the match screen is on the game\'s tokens, font and buttons at the phone in portrait and in landscape', async () => {
    await expectGameLook(page)
    await page.setViewportSize(PHONE_LANDSCAPE)
    await expect.poll(() => pitch(page).then((f) => f.evaluate(() => innerWidth))).toBe(PHONE_LANDSCAPE.width)
    await expectGameLook(page)
  })

  test('UI-379, UI-380: at the phone turned to landscape the pitch is full screen by itself; left, the head is one line and the pitch fills the rest', async () => {
    await fullScreenCovers(page)
    await leaveFullScreen(page)
    const g = await (await pitch(page)).evaluate(() => {
      const top = document.querySelector<HTMLElement>('.top')!, tr = top.getBoundingClientRect(), r = (id: string) => document.getElementById(id)!.getBoundingClientRect()
      return { h: innerHeight, top: tr.height, pos: getComputedStyle(top).position, cv: r('cv'), sc: r('sc'), mi: r('mi'), scorers: getComputedStyle(document.getElementById('scorers')!).display, stopInBand: document.querySelector('.ctl #stop') !== null }
    })
    expect(g.top, 'the head no taller than a sixth of the viewport').toBeLessThanOrEqual(g.h / 6)
    expect(g.scorers, 'no scorers on the one-line head').toBe('none')
    expect(['sticky', 'fixed'], 'the head scrolls away with the page').not.toContain(g.pos)
    for (const k of ['sc', 'mi'] as const) { expect(g[k].top, `${k} in the head's line`).toBeGreaterThanOrEqual(0); expect(g[k].bottom).toBeLessThanOrEqual(g.top + .5) }
    expect(g.stopInBand, 'Changes stands in the keys\' band, not in the head').toBe(true)
    expect(g.cv.top, 'the pitch under the head').toBeGreaterThanOrEqual(g.top - .5)
    expect(g.cv.bottom, 'the pitch whole in the viewport').toBeLessThanOrEqual(g.h + .5)
    expect(g.cv.height, 'the pitch at least 60% of the height').toBeGreaterThanOrEqual(g.h * .6)
  })

  test('UI-379: at the phone in portrait the Full screen key puts the pitch over the whole screen, and its key leaves it', async () => {
    await page.setViewportSize(PHONE.viewport)
    await expect.poll(() => pitch(page).then((f) => f.evaluate(() => innerWidth))).toBe(PHONE.viewport.width)
    await expect.poll(() => pitch(page).then((f) => f.evaluate(() => document.body.classList.contains('full')))).toBe(false)
    await onPage(page).locator('#full').tap()
    await fullScreenCovers(page)
    await leaveFullScreen(page)
    await expectGameLook(page)
  })

  test('UI-436: at the phone in portrait and in landscape the full-screen key sits on the pitch\'s bottom-right corner, in and out of full screen; a tap enters full screen and a second leaves it', async () => {
    await expectKeyOnPitch(page)
    await shot(page, 'phone-out')
    await onPage(page).locator('#full').tap()
    await expect.poll(() => pitch(page).then((f) => f.evaluate(() => document.body.classList.contains('full')))).toBe(true)
    await expectKeyOnPitch(page)
    await shot(page, 'phone-full')
    await leaveFullScreen(page)
    await expectKeyOnPitch(page)
    // turned to landscape the pitch goes full screen by itself; its key leaves it, and the one-line head shows the pitch under it
    await page.setViewportSize(PHONE_LANDSCAPE)
    await expect.poll(() => pitch(page).then((f) => f.evaluate(() => document.body.classList.contains('full')))).toBe(true)
    await expectKeyOnPitch(page)
    await shot(page, 'phone-landscape-full')
    await leaveFullScreen(page)
    await expectKeyOnPitch(page)
    await shot(page, 'phone-landscape-out')
    await page.setViewportSize(PHONE.viewport)
    await expect.poll(() => pitch(page).then((f) => f.evaluate(() => innerWidth))).toBe(PHONE.viewport.width)
  })

  test('UI-437: at the phone the line-ups and ratings show open under a plain heading, with no key; both elevens and their ratings come into view by scrolling', async () => {
    await expectLineupsOpen(page)
    if (SHOTS) { await onPage(page).locator('#xiHead').evaluate((el) => el.scrollIntoView({ block: 'start' })); await shot(page, 'phone-lineups') }
  })

  test('UI-560: at the phone the panel has one names key, the game\'s, with the switch icon and the name of the mode shown; a tap flips every name and a second flips them back; in full screen it keeps the top line', async () => {
    await page.setViewportSize(PHONE.viewport)
    await expect.poll(() => pitch(page).then((f) => f.evaluate(() => innerWidth))).toBe(PHONE.viewport.width)
    await expect.poll(() => pitch(page).then((f) => f.evaluate(() => document.body.classList.contains('full')))).toBe(false)
    await onPage(page).locator('html').evaluate(() => scrollTo(0, 0))
    await expectNamesKey(page, 'the phone', 'c')
    await shot119(page, 'phone-clones')
    await flipsEveryName(page, 'l')
    await expectNamesKey(page, 'the phone, Legends', 'l')
    await shot119(page, 'phone-legends')
    await flipsEveryName(page, 'c')
    await onPage(page).locator('#full').tap()
    await expect.poll(() => pitch(page).then((f) => f.evaluate(() => document.body.classList.contains('full')))).toBe(true)
    await page.waitForTimeout(400)
    await expectNamesKey(page, 'the phone in full screen', 'c')
    await shot119(page, 'phone-full')
    await leaveFullScreen(page)
  })

  test('UI-873: at the phone the word of every key of the bottom bar sits inside its key\'s slanted shape', async () => {
    await page.setViewportSize(PHONE.viewport)
    await expect.poll(() => pitch(page).then((f) => f.evaluate(() => innerWidth))).toBe(PHONE.viewport.width)
    await expect.poll(() => pitch(page).then((f) => f.evaluate(() => document.body.classList.contains('full')))).toBe(false)
    await expectWordsInKeys(page, 'the phone')
  })

  test('UI-386: in the first half each keeper is nearer the goal his side defends at kick-off', async () => {
    await playUntil(page, async () => (await shownMinute(page)) >= 5)
    const e = await keeperEnds(page)
    expect(await shownMinute(page)).toBeLessThan(45)
    expect(e.flip).toBe(0)
    expect(e.near, 'side 0 keeps the bottom goal, side 1 the top one').toEqual([1, 0])
    expect(e.at, 'the ends at minutes 45, 46, 90, 105, 106 and 120').toEqual([0, 1, 1, 1, 0, 0])
  })

  test('UI-381: no Back on the page; the back gesture leaves the match on screen, playing on from the minute it showed', async () => {
    await expect(onPage(page).getByTestId('btn-match-back')).toHaveCount(0)
    await expect(onPage(page).getByText(/^back$/i)).toHaveCount(0)
    for (let i = 0; i < 2; i++) {
      const left = await shownMinute(page)
      await page.goBack()
      await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
      await expect(page.locator(FRAME)).toBeVisible()
      await playUntil(page, async () => (await shownMinute(page)) > left)
      expect(await shownMinute(page), 'not from the start').toBeGreaterThan(left)
    }
  })

  test('UI-392, UI-386: two blasts at half-time; in the second half the sides have changed ends; three blasts at full time, then the result', async () => {
    test.setTimeout(MATCH_MS * 2)
    await expect(onPage(page).getByTestId('btn-sound')).toHaveAttribute('aria-pressed', 'true')
    const half = () => whistles.filter((w) => w.kind === 'half'), end = () => whistles.filter((w) => w.kind === 'end')
    let atHalf: Whistle[] | null = null
    await playUntil(page, async () => (await shownMinute(page)) >= 47, async () => { if (atHalf === null && (await shownMinute(page)) === 45) atHalf = half() })
    expect(atHalf, 'the half-time sheet opened after the whistle').toEqual([{ kind: 'half', blasts: 2, t: 45 }])
    expect(half()).toHaveLength(1)
    const e = await keeperEnds(page)
    expect(e.flip).toBe(1)
    expect(e.near, 'side 0 now keeps the top goal, side 1 the bottom one').toEqual([0, 1])
    expect(end(), 'no full time yet').toHaveLength(0)
    await playUntil(page, async () => result(page).isVisible())
    await expect(result(page)).toBeVisible({ timeout: MATCH_MS })
    expect(end(), 'three blasts at full time, once').toEqual([expect.objectContaining({ kind: 'end', blasts: 3 })])
    expect(end()[0].t).toBeGreaterThanOrEqual(90)
    expect(half()).toHaveLength(1)
  })

  test('UI-392: a matchday played by Result only starts no whistle; with the sound key off the page starts none and the device keeps it off', async () => {
    test.setTimeout(MATCH_MS * 2)
    await throughSummary(page)   // the summary's Continue opens the round's results, whose Continue returns to Home
    const before = whistles.length
    await toMatchday(page)
    await playMatchday(page)
    expect(whistles.length, 'Result only: no whistle').toBe(before)
    await toMatchday(page)
    await watchMatchday(page)
    await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: 30_000 })
    const snd = onPage(page).getByTestId('btn-sound')
    await expect(snd).toHaveAttribute('aria-pressed', 'true')
    await snd.tap()
    await expect(snd).toHaveAttribute('aria-pressed', 'false')
    expect(await (await pitch(page)).evaluate(() => localStorage.getItem('fr-sound'))).toBe('0')
    const from = whistles.length
    let sawHalf = false
    await playUntil(page, async () => sawHalf || (await shownMinute(page)) >= 47, async () => { if ((await shownMinute(page)) === 45) sawHalf = true })
    expect(whistles.slice(from), 'the sound off: no whistle started').toEqual([])
  })
})

test.describe.serial('the match screen at the MatePad', () => {
  let ctx: BrowserContext, page: Page
  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(240_000) // a new career to matchday 1, through the summer window's four friendlies
    ctx = await newChosenContext(browser, { ...MATEPAD_LANDSCAPE, baseURL })
    page = await ctx.newPage()
    await toHome(page, SEED)
    await toMatchday(page)
    await watchMatchday(page)
    await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: 30_000 })
  })
  test.afterAll(async () => { await ctx?.close() })

  test('UI-378, UI-380: at the MatePad in landscape the page is on the game\'s look and its head keeps two lines', async () => {
    await expectGameLook(page)
    const g = await (await pitch(page)).evaluate(() => {
      const r = (id: string) => document.getElementById(id)!.getBoundingClientRect()
      return { full: document.body.classList.contains('full'), compl: document.querySelector('.compl')!.getBoundingClientRect(), sc: r('sc'), stopInBand: document.querySelector('.ctl #stop') !== null }
    })
    expect(g.full, 'no full screen by itself at the MatePad').toBe(false)
    // Changes left the head for the keys' band; the competition's label keeps the line above the score
    expect(g.compl.bottom, 'the competition on the line above the score').toBeLessThanOrEqual(g.sc.top + .5)
    expect(g.stopInBand, 'Changes stands in the keys\' band').toBe(true)
  })

  test('UI-560: at the MatePad in landscape the panel has one names key, the game\'s, with the switch icon and the name of the mode shown; a tap flips every name and a second flips them back', async () => {
    await expectNamesKey(page, 'the MatePad', 'c')
    await shot119(page, 'matepad-clones')
    await flipsEveryName(page, 'l')
    await expectNamesKey(page, 'the MatePad, Legends', 'l')
    await shot119(page, 'matepad-legends')
    await flipsEveryName(page, 'c')
  })

  test('UI-873: at the MatePad in landscape the word of every key of the bottom bar sits inside its key\'s slanted shape', async () => {
    await expectWordsInKeys(page, 'the MatePad')
  })

  test('UI-379: at the MatePad in landscape the Full screen key puts the pitch over the whole screen, and its key leaves it', async () => {
    await onPage(page).locator('#full').tap()
    await fullScreenCovers(page)
    await leaveFullScreen(page)
  })

  test('UI-436, UI-437: at the MatePad in landscape the full-screen key sits on the pitch\'s bottom-right corner, in and out of full screen; the line-ups and ratings show open in the side panel', async () => {
    await expectKeyOnPitch(page)
    await shot(page, 'landscape-out')
    await onPage(page).locator('#full').tap()
    await expect.poll(() => pitch(page).then((f) => f.evaluate(() => document.body.classList.contains('full')))).toBe(true)
    await expectKeyOnPitch(page)
    await shot(page, 'landscape-full')
    await leaveFullScreen(page)
    await expectKeyOnPitch(page)
    await expectLineupsOpen(page)
    const inSide = await (await pitch(page)).evaluate(() => document.getElementById('xi')!.closest('#side') !== null && getComputedStyle(document.getElementById('side')!).position === 'sticky')
    expect(inSide, 'in the side panel beside the pitch').toBe(true)
  })

  test('UI-436, UI-437: at the MatePad in portrait the full-screen key sits on the pitch\'s bottom-right corner, in and out of full screen; the line-ups and ratings show open under the page', async () => {
    await page.setViewportSize(MATEPAD_PORTRAIT.viewport)
    await expect.poll(() => pitch(page).then((f) => f.evaluate(() => innerWidth))).toBe(MATEPAD_PORTRAIT.viewport.width)
    await expectKeyOnPitch(page)
    await shot(page, 'portrait-out')
    await onPage(page).locator('#full').tap()
    await expect.poll(() => pitch(page).then((f) => f.evaluate(() => document.body.classList.contains('full')))).toBe(true)
    await expectKeyOnPitch(page)
    await shot(page, 'portrait-full')
    await leaveFullScreen(page)
    await expectKeyOnPitch(page)
    await expectLineupsOpen(page)
    if (SHOTS) { await onPage(page).locator('#xiHead').evaluate((el) => el.scrollIntoView({ block: 'start' })); await shot(page, 'portrait-lineups') }
  })

  test('UI-378: at the MatePad in portrait the page is on the game\'s look', async () => {
    await page.setViewportSize(MATEPAD_PORTRAIT.viewport)
    await expect.poll(() => pitch(page).then((f) => f.evaluate(() => innerWidth))).toBe(MATEPAD_PORTRAIT.viewport.width)
    await expectGameLook(page)
  })
})
