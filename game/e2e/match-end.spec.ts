// End on the match page (game/pages/match/page.html in the game's frame, MatchChronicle's host, the match store's `end`):
// UI-464 in the first half End opens its sheet with To half-time, To full time and Cancel, the key and the sheet whole at the phone
// and the MatePad in landscape and portrait, in and out of full screen, and Cancel plays nothing; UI-465 To half-time lands on the
// half-time stop, with every line of the first half in the commentary and the scorers under the score; UI-466 after the interval
// End offers only To full time, which opens the match's summary with the score and the scorers of the same match simulated (a
// second career on the same seed, by the pre-match's Result only). Seed e2e-1 at the phone, matchday 1 followed from the
// pre-match's Watch. `G16AR_SHOTS=<folder>` saves the key, the sheet and the landing points at the three sizes.
import { expect, test, type BrowserContext, type Frame, type Page } from '@playwright/test'

import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { bootReady, goKey, homeSettled, lineupAutoPick, newCareer, nextWindowDay, watchMatchday } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const FRAME = '[data-testid="match-frame"]'
const SHOTS = process.env.G16AR_SHOTS
const SIZES = [['phone', PHONE.viewport], ['landscape', MATEPAD_LANDSCAPE.viewport], ['portrait', MATEPAD_PORTRAIT.viewport]] as const

/** Start → the first coach → Draw all → the suggested club → Start career → Auto-complete → Home, then on to matchday 1 with Play free. */
async function toMatchday(page: Page): Promise<void> {
  await page.goto(`/?seed=${SEED}`)
  await bootReady(page)
  await newCareer(page)
  await page.locator('[data-testid^="row-coach-"]').first().tap()
  await page.getByTestId('btn-choose-coach').tap()
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
  await page.getByTestId('btn-draw-world').tap()
  await page.getByTestId('btn-tt-continue').tap()
  await page.getByTestId('btn-draw-all').tap()
  await expect(page.locator('[data-testid^="row-club-"][aria-pressed="true"]')).toHaveCount(1)
  await page.getByTestId('btn-start-career').tap()
  await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await page.getByTestId('btn-auto-complete').tap()
  await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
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

const onPage = (page: Page) => page.frameLocator(FRAME)
async function pitch(page: Page): Promise<Frame> {
  const frame = await (await page.locator(FRAME).elementHandle())?.contentFrame()
  if (!frame) throw new Error('no match frame')
  return frame
}
const sheet = (page: Page) => page.getByTestId('stop-sheet')
const isFull = (frame: Frame) => frame.evaluate(() => document.body.classList.contains('full'))
const shown = async (page: Page) => Number(await page.getByTestId('match-minute').getAttribute('data-minute'))

/** A box on the screen. */
interface Box { left: number; top: number; right: number; bottom: number }
const overlaps = (a: Box, b: Box) => a.left < b.right - .5 && a.right > b.left + .5 && a.top < b.bottom - .5 && a.bottom > b.top + .5
const inside = (a: Box, b: Box) => a.left >= b.left - .5 && a.right <= b.right + .5 && a.top >= b.top - .5 && a.bottom <= b.bottom + .5

/** End at the size the page has now: whole in the viewport and in the keys' band, its text whole, clear of every other key there; its
 * sheet, opened, whole in the viewport with each choice whole inside it; Cancel closes it. */
async function expectEnd(page: Page, at: string, choices: string[]): Promise<void> {
  const frame = await pitch(page)
  await expect.poll(() => frame.evaluate(() => innerWidth)).toBe(page.viewportSize()!.width)
  await page.waitForTimeout(400) // the page lays itself out again 120 ms after a change of size
  const g = await frame.evaluate(() => {
    const vis = (e: Element) => { const b = e.getBoundingClientRect(), cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' }
    const box = (e: Element) => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom } }
    const end = document.getElementById('end')!
    return { w: innerWidth, h: innerHeight, ctl: box(document.querySelector('.ctl')!), end: box(end), cut: end.scrollWidth > end.clientWidth + 1, shown: vis(end),
      others: [...document.querySelectorAll('.ctl button')].filter((e) => e !== end && vis(e)).map((e) => ({ id: e.id || e.getAttribute('data-v') || e.tagName, box: box(e) })) }
  }) as { w: number; h: number; ctl: Box; end: Box; cut: boolean; shown: boolean; others: { id: string; box: Box }[] }
  const view = { left: 0, top: 0, right: g.w, bottom: g.h }
  expect(g.shown, `${at}: End shown`).toBe(true)
  expect(inside(g.end, view), `${at}: End whole in the viewport`).toBe(true)
  expect(inside(g.end, g.ctl), `${at}: End in the keys' band`).toBe(true)
  expect(g.cut, `${at}: End's text whole`).toBe(false)
  for (const o of g.others) expect(overlaps(g.end, o.box), `${at}: End clear of ${o.id}`).toBe(false)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/key-${at}.png` })
  await onPage(page).locator('#end').tap()
  await expect(page.locator(FRAME)).toBeVisible()
  const dialog = onPage(page).getByTestId('end-sheet')
  await expect(dialog).toBeVisible()
  for (const id of ['btn-end-half', 'btn-end-full', 'btn-end-cancel']) {
    const b = dialog.getByTestId(id)
    if (!choices.includes(id)) { await expect(b, `${at}: ${id} not offered`).toBeHidden(); continue }
    await expect(b, `${at}: ${id} offered`).toBeVisible()
  }
  const s = await frame.evaluate(() => {
    const box = (e: Element) => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom } }
    const d = document.querySelector('[data-testid="end-sheet"]')!
    return { d: box(d), keys: [...d.querySelectorAll('button')].filter((e) => !(e as HTMLElement).hidden).map((e) => ({ id: e.getAttribute('data-testid')!, box: box(e), cut: e.scrollWidth > e.clientWidth + 1 })) }
  }) as { d: Box; keys: { id: string; box: Box; cut: boolean }[] }
  expect(inside(s.d, view), `${at}: the sheet whole in the viewport`).toBe(true)
  for (const k of s.keys) {
    expect(inside(k.box, s.d), `${at}: ${k.id} inside the sheet`).toBe(true)
    expect(k.cut, `${at}: ${k.id}'s text whole`).toBe(false)
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/sheet-${at}.png` })
  await dialog.getByTestId('btn-end-cancel').tap()
  await expect(dialog).toBeHidden()
}

test.describe.serial('End on the match page', () => {
  let ctx: BrowserContext, page: Page
  let score = '', scorers: string[] = []
  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(400_000) // a new career to matchday 1, through the summer window's friendlies
    ctx = await newChosenContext(browser, { ...PHONE, screen: { width: 360, height: 780 }, baseURL })
    page = await ctx.newPage()
    await toMatchday(page)
  })
  test.afterAll(async () => { await ctx?.close() })

  test('UI-464: in the first half End opens a sheet with To half-time, To full time and Cancel, the key and the sheet whole at the phone and the MatePad in landscape and portrait, in and out of full screen; Cancel plays nothing and the page plays on', async () => {
    test.setTimeout(240_000)
    await watchMatchday(page)
    const frame = await pitch(page)
    await expect.poll(() => frame.evaluate('!!T && T.built > 1 && playing'), { timeout: 60_000 }).toBe(true)
    // Cancel plays nothing: the page stands where End paused it, and plays on from there
    await onPage(page).locator('#end').tap()
    await expect(onPage(page).getByTestId('end-sheet')).toBeVisible()
    expect(await frame.evaluate('playing'), 'the sheet pauses the page').toBe(false)
    const before = await frame.evaluate('[tau, m.rows.length]') as number[]
    await page.waitForTimeout(1_500)
    expect(await frame.evaluate('[tau, m.rows.length]'), 'nothing plays while the sheet is open').toEqual(before)
    await onPage(page).getByTestId('btn-end-cancel').tap()
    await expect(onPage(page).getByTestId('end-sheet')).toBeHidden()
    expect(await frame.evaluate('playing'), 'Cancel plays the page on').toBe(true)
    expect(await frame.evaluate('m.rows.length'), 'the engine played no minute more than the page asks').toBeLessThanOrEqual(before[1] + 2)
    expect(await shown(page)).toBeLessThan(20)
    for (const [tag, vp] of SIZES) {
      await page.setViewportSize(vp)
      await expectEnd(page, tag, ['btn-end-half', 'btn-end-full', 'btn-end-cancel'])
      if (!(await isFull(frame))) await onPage(page).locator('#full').tap()
      await expect.poll(() => isFull(frame), `${tag}: full screen`).toBe(true)
      await expectEnd(page, `${tag}-full`, ['btn-end-half', 'btn-end-full', 'btn-end-cancel'])
      await onPage(page).locator('#full').tap()
      await expect.poll(() => isFull(frame), `${tag}: out of full screen`).toBe(false)
    }
    await page.setViewportSize(PHONE.viewport)
    expect(await shown(page), 'still in the first half').toBeLessThan(40)
  })

  test('UI-465: To half-time lands on the half-time stop, every line of the first half in the commentary and the scorers under the score', async () => {
    test.setTimeout(180_000)
    const frame = await pitch(page)
    await onPage(page).locator('#end').tap()
    await onPage(page).getByTestId('end-sheet').getByTestId('btn-end-half').tap()
    await expect(sheet(page)).toHaveAttribute('data-cause', 'half-time', { timeout: 120_000 })
    await expect(sheet(page)).toHaveAttribute('data-minute', '45')
    await expect(page.getByTestId('match-minute')).toHaveAttribute('data-minute', '45')
    const st = await frame.evaluate(`({ rows: m.rows.length, built: T.built, last: m.rows.at(-1), lines: T.lines.length, live: liveIdx, listed: $('list').children.length,
      top: $('list').firstElementChild.textContent, at: tau, limit: HOST.limit(), scorers: [...document.querySelectorAll('#scorers li')].map((li) => li.textContent) })`) as
      { rows: number; built: number; last: { t: number; p: number; g: number[]; post: string[] }; lines: number; live: number; listed: number; top: string; at: number; limit: number; scorers: string[] }
    expect(st.built, 'the page built every minute played').toBe(st.rows)
    expect(st.last.t, 'the first half played to its last minute').toBe(45)
    expect(st.at, 'the page stands at the interval').toBeGreaterThanOrEqual(st.limit - 1e-3)
    expect(st.live, 'every line of the first half reached').toBe(st.lines - 1)
    expect(st.listed, 'every line of the first half in the commentary').toBe(st.lines)
    const [h, a] = st.last.g
    expect(st.top, 'the commentary ends on the half-time line with the score').toMatch(new RegExp(`(half-time|first half): .*${h}-${a}`, 'i'))
    await expect(page.getByTestId('match-score')).toHaveAttribute('data-home', String(h))
    await expect(page.getByTestId('match-score')).toHaveAttribute('data-away', String(a))
    expect(st.scorers.length > 0, 'a scorer line for each side that scored').toBe(h + a > 0)
    if (SHOTS) for (const [tag, vp] of SIZES) { await page.setViewportSize(vp); await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/half-time-${tag}.png` }) }
    await page.setViewportSize(PHONE.viewport)
  })

  test('UI-466: after the interval End offers only To full time, which opens the summary with the score and the scorers of the same match simulated', async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    await sheet(page).getByTestId('btn-stop-resume').tap()
    await expect(sheet(page)).toHaveCount(0)
    await expect.poll(() => shown(page), { timeout: 60_000 }).toBeGreaterThan(45)
    await onPage(page).locator('#end').tap()
    const dialog = onPage(page).getByTestId('end-sheet')
    await expect(dialog.getByTestId('btn-end-half')).toBeHidden()
    await expect(dialog.getByTestId('btn-end-full')).toHaveText('To full time')
    await dialog.getByTestId('btn-end-full').tap()
    const own = page.getByTestId('result-own')
    await expect(own).toHaveAttribute('data-score', /^\d+-\d+$/, { timeout: 120_000 })
    score = (await own.getAttribute('data-score'))!
    scorers = [...await page.getByTestId('scorers-home').getByTestId('scorer').allInnerTexts(), '|', ...await page.getByTestId('scorers-away').getByTestId('scorer').allInnerTexts()]
    if (SHOTS) for (const [tag, vp] of SIZES) { await page.setViewportSize(vp); await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/summary-${tag}.png` }) }
    await page.setViewportSize(PHONE.viewport)
    // the same match simulated: a second career on the same seed, matchday 1 by the pre-match's Result only
    const sim = await newChosenContext(browser, { ...PHONE, baseURL })
    try {
      const p2 = await sim.newPage()
      await toMatchday(p2)
      await goKey(p2, 'play-matchday').tap()
      await expect(p2.getByTestId('prematch')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
      await p2.getByTestId('btn-result-only').tap()
      const own2 = p2.getByTestId('result-own')
      await expect(own2).toHaveAttribute('data-score', /^\d+-\d+$/, { timeout: 120_000 })
      expect(await own2.getAttribute('data-score'), 'the score of the same match simulated').toBe(score)
      expect([...await p2.getByTestId('scorers-home').getByTestId('scorer').allInnerTexts(), '|', ...await p2.getByTestId('scorers-away').getByTestId('scorer').allInnerTexts()],
        'the scorers of the same match simulated').toEqual(scorers)
    } finally { await sim.close() }
  })
})
