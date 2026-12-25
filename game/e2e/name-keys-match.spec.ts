// The names on the followed match's page as keys to their cards (specs/game-ui-people.tsv UI-969 and UI-970). Each row makes its
// own career on the phone of devices.ts, with the match page at pace=1000 (a minute lasts 1 s at 1×), and follows its own match
// from kick-off. UI-969's career is the first seed (e2e-1 today) whose matchday 1, followed as this file plays it, has a clone's
// goal (career-seed.ts, marks-ref.ts); UI-970 stays on e2e-2. UI-969 opens the line-ups' names, the scorers under the score and the
// two names beside the pitch, each clone's card over the match, the line-up rows keep their height and a tap where two keys overlap
// opens the nearest name, and pauses its match at minute 30 and at its first scorer, each in the frame the page shows it. UI-970
// the clock waits while a clone's, a manager's or the referee's card is open and goes on from the same moment when it closes, while
// a match paused by the user stays paused after a card closes.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Frame, type Locator, type Page } from '@playwright/test'

import { findScorerSeed } from './career-seed.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { goKey, homeOnSeed, homeSettled, nextWindowDay, watchMatchday } from './flow.ts'

const SEED = 'e2e-2'
// a minute of the followed match lasts 1 s at 1×, so the time a step of the test takes on a slow machine costs the match minutes, not the match
const PACE = 1000
// by minute 30 the commentary list under the line-ups is long enough to scroll the line-ups' names under the page's head on the phone, and the half-time stop is 15 minutes away
const PAUSE_MINUTE = 30
const FRAME = '[data-testid="match-frame"]'

interface MatchState { tau: number; total: number; playing: boolean; speed: number; minute: number }

const sheetOf = (page: Page) => page.getByTestId('stop-sheet')

/** The match page's frame. */
async function matchFrame(page: Page): Promise<Frame> {
  const handle = await page.locator(FRAME).elementHandle()
  const frame = await handle?.contentFrame()
  if (!frame) throw new Error('the match frame is not on the page')
  return frame
}

/** The page's own state: the playhead, whether it runs, the speed and the minute shown. */
function readState(frame: Frame): Promise<MatchState> {
  return frame.evaluate(() => (window as unknown as { __state(): MatchState }).__state())
}

/** Waits until the page holds the match and its line-ups. */
async function waitMatchBuilt(frame: Frame): Promise<void> {
  await expect.poll(async () => frame.evaluate(() => {
    const w = window as unknown as { __state?: () => MatchState }
    if (typeof w.__state !== 'function') return false
    try { return w.__state().total > 0 } catch { return false }
  }), { message: 'the match page holds the match', timeout: 60_000 }).toBe(true)
}

/** Answers the open stop sheet with Resume, confirming Play on short when it asks. */
async function resumeStop(page: Page): Promise<void> {
  const sheet = sheetOf(page)
  await expect(sheet, 'the stop sheet is ready').toHaveAttribute('aria-busy', 'false')
  const resume = sheet.getByTestId('btn-stop-resume')
  await expect(resume, 'the stop sheet has its Resume key').toBeEnabled()
  await resume.tap()
  const shortConfirm = page.getByTestId('btn-short-confirm')
  await expect.poll(async () => !(await sheet.isVisible().catch(() => false)) || await shortConfirm.isVisible().catch(() => false), {
    message: 'the stop sheet closes or asks to play on short',
    timeout: 5_000,
  }).toBe(true)
  if (await shortConfirm.isVisible().catch(() => false)) await shortConfirm.tap()
  await expect(sheet, 'the stop sheet closes after Resume').toHaveCount(0)
}

/** Taps `target` on the page, answering a stop sheet that opened before the tap and tapping again. */
async function tapWithStopGuard(page: Page, target: Locator): Promise<void> {
  const sheet = sheetOf(page)
  for (let attempt = 0; ; attempt++) {
    if (await sheet.isVisible().catch(() => false)) await resumeStop(page)
    try {
      await target.tap({ timeout: 5_000 })
      return
    } catch (e) {
      if (attempt >= 5 || !(await sheet.isVisible().catch(() => false))) throw e
      await resumeStop(page)
    }
  }
}

/** The frame's offset in the game's page. */
async function frameOffset(page: Page): Promise<{ x: number; y: number }> {
  const box = await page.locator(FRAME).boundingBox()
  if (!box) throw new Error('the match frame is not on the page')
  return { x: box.x, y: box.y }
}

/** The centre of a key's text on its first line (a name may wrap between its words), after scrolling the key to the centre of the
 *  frame's view, in the game's page coordinates, `dy` lower. */
async function keyTextPoint(page: Page, key: Locator, dy: number): Promise<{ x: number; y: number }> {
  const point = await key.evaluate((el) => {
    el.scrollIntoView({ block: 'center', inline: 'center' })
    const range = document.createRange()
    range.selectNodeContents(el)
    const r = [...range.getClientRects()].find((q) => q.width > 0) ?? range.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
  const offset = await frameOffset(page)
  return { x: offset.x + point.x, y: offset.y + point.y + dy }
}

/** Taps a name key in the frame at its text's centre, `dy` lower, and waits for `dialog`; a stop sheet met on the way is answered and the tap repeated. */
async function tapNameKeyAndOpen(page: Page, frame: Frame, key: Locator, dy: number, dialog: Locator, what: string): Promise<void> {
  const sheet = sheetOf(page)
  for (let attempt = 0; ; attempt++) {
    if (await sheet.isVisible().catch(() => false)) await resumeStop(page)
    const at = await keyTextPoint(page, key, dy)
    await page.touchscreen.tap(at.x, at.y)
    try {
      await expect(dialog, what).toBeVisible({ timeout: 3_000 })
      return
    } catch (e) {
      if (attempt >= 5 || !(await sheet.isVisible().catch(() => false))) throw e
      await resumeStop(page)
    }
  }
}

/** Taps a key in the frame and waits for its dialog; a stop sheet met on the way is answered and the tap repeated. */
async function tapAndOpenDialog(page: Page, target: Locator, dialog: Locator, what: string): Promise<void> {
  const sheet = sheetOf(page)
  for (let attempt = 0; ; attempt++) {
    if (await sheet.isVisible().catch(() => false)) await resumeStop(page)
    try {
      await target.tap({ timeout: 5_000 })
    } catch (e) {
      if (attempt >= 5 || !(await sheet.isVisible().catch(() => false))) throw e
      await resumeStop(page)
      continue
    }
    try {
      await expect(dialog, what).toBeVisible({ timeout: 3_000 })
      return
    } catch (e) {
      if (attempt >= 5 || !(await sheet.isVisible().catch(() => false))) throw e
      await resumeStop(page)
    }
  }
}

/** The open clone card names `clone`. */
async function expectCloneCard(page: Page, clone: string): Promise<void> {
  const card = page.getByTestId('dialog-card')
  await expect(card, `the card of clone ${clone} is visible`).toBeVisible()
  await expect(card, `the open card names clone ${clone}`).toHaveAttribute('data-clone', clone)
}

/** Closes the open clone card with its Close key. */
async function closeCloneCard(page: Page): Promise<void> {
  await page.getByTestId('btn-card-close').tap()
  await expect(page.getByTestId('dialog-card'), 'the clone card closes').toHaveCount(0)
}

/** Closes the open manager's or referee's card with its Back key. */
async function closePersonCard(page: Page, kind: 'manager' | 'referee'): Promise<void> {
  await page.getByTestId('btn-close-person').tap()
  await expect(page.getByTestId(`dialog-${kind}`), `the ${kind}'s card closes`).toHaveCount(0)
}

/** Focus in the frame is on the name key of `clone`. */
async function expectFocusOnKey(frame: Frame, clone: string): Promise<void> {
  await expect.poll(async () => frame.evaluate(() => {
    const active = document.activeElement
    return active ? `${active.getAttribute('data-testid') ?? ''}:${active.getAttribute('data-clone') ?? ''}` : ''
  }), { message: `focus returns to the name key of clone ${clone}`, timeout: 5_000 }).toBe(`name-key:${clone}`)
}

/** The match is paused, and the user paused it: a card opened now keeps it paused after closing. */
async function pauseMatch(page: Page, frame: Frame): Promise<void> {
  await expect(async () => {
    if (await sheetOf(page).isVisible().catch(() => false)) await resumeStop(page)
    if ((await readState(frame)).playing) await tapWithStopGuard(page, frame.locator('#play'))
    await expect.poll(async () => (await readState(frame)).playing, { message: 'the match is paused by #play', timeout: 3_000 }).toBe(false)
  }).toPass({ timeout: 30_000 })
}

/** The match plays: a stop sheet that is open is resumed and Play is tapped when it is paused. */
async function ensurePlaying(page: Page, frame: Frame): Promise<void> {
  await expect(async () => {
    if (await sheetOf(page).isVisible().catch(() => false)) await resumeStop(page)
    if (!(await readState(frame)).playing) await tapWithStopGuard(page, frame.locator('#play'))
    await expect.poll(async () => (await readState(frame)).playing, { message: 'the match plays', timeout: 3_000 }).toBe(true)
  }).toPass({ timeout: 30_000 })
}

/** Opens the card of `clone` by a tap on its name key, `dy` px below the text's centre, and expects the match to stay paused before and after. */
async function openCloneKeyAt(page: Page, frame: Frame, key: Locator, clone: string, dy: number, what: string): Promise<void> {
  await expect.poll(async () => (await readState(frame)).playing, { message: `${what}: the match is paused before the card opens` }).toBe(false)
  await tapNameKeyAndOpen(page, frame, key, dy, page.getByTestId('dialog-card'), what)
  await expectCloneCard(page, clone)
  await closeCloneCard(page)
  await expectFocusOnKey(frame, clone)
  await expect.poll(async () => (await readState(frame)).playing, { message: `${what}: the match stays paused after the card closes` }).toBe(false)
}

/** At the phone and the MatePad in landscape: the frame's document does not scroll sideways and no name key's text reaches past its width. */
async function expectNoSideScrollAndTextInside(frame: Frame, size: string): Promise<void> {
  const bad = await frame.evaluate(() => {
    const width = document.documentElement.clientWidth
    const out: string[] = []
    if (document.documentElement.scrollWidth > width) {
      out.push(`the page scrolls sideways: ${document.documentElement.scrollWidth} > ${width}`)
    }
    for (const el of document.querySelectorAll<HTMLElement>('[data-testid="name-key"]')) {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue
      const box = el.getBoundingClientRect()
      if (box.width === 0 || box.height === 0) continue
      const range = document.createRange()
      range.selectNodeContents(el)
      const text = range.getBoundingClientRect()
      if (text.left < -0.5 || text.right > width + 0.5) {
        out.push(`"${(el.textContent ?? '').trim()}": text reaches ${text.left.toFixed(1)}..${text.right.toFixed(1)} of ${width}`)
      }
    }
    return out
  })
  expect(bad, `at the ${size}: the match page does not scroll sideways and no name key's text reaches past the page`).toEqual([])
}

/** Copies a screenshot to FR_SHOTS when it is set. */
function copyShot(file: string): void {
  if (process.env.FR_SHOTS) fs.copyFileSync(file, path.join(process.env.FR_SHOTS, path.basename(file)))
}

/** Plays the match at 8× until the page shows minute `at.minute` or later, or a scorer under the score names a clone with a
 *  key, and presses the page's Play key in the animation frame it does, so the match stands paused there however slow the
 *  machine; a stop sheet met on the way is answered with Resume. Fails if the match ends first or the timeout passes. */
async function playAndPauseAt(page: Page, frame: Frame, at: { minute: number } | 'scorer', timeout: number): Promise<void> {
  const sheet = sheetOf(page)
  const result = page.getByTestId('screen-matchday-result')
  const scorerKey = frame.locator('#scorers [data-testid="name-key"]').first()
  const what = at === 'scorer' ? 'a scorer' : `minute ${at.minute}`
  await tapWithStopGuard(page, frame.locator('#speed button[data-v="8"]'))
  let settled = false
  let failure: unknown = null
  const found = frame.waitForFunction((target) => {
    const state = (window as unknown as { __state(): MatchState }).__state()
    if (target === 'scorer' ? !document.querySelector('#scorers [data-testid="name-key"]') : state.minute < target.minute) return false
    if (state.playing) document.getElementById('play')!.click()
    return true
  }, at, { polling: 'raf', timeout }).then(
    () => { settled = true },
    (e) => { settled = true; failure = e },
  )
  const holds = at === 'scorer'
    ? await scorerKey.isVisible().catch(() => false)
    : (await readState(frame)).minute >= at.minute
  if (await sheet.isVisible().catch(() => false)) await resumeStop(page)
  else if (!(await readState(frame)).playing && !holds) {
    await tapWithStopGuard(page, frame.locator('#play'))
  }
  while (!settled) {
    await page.waitForTimeout(250)
    if (await sheet.isVisible().catch(() => false)) await resumeStop(page)
    if (await result.isVisible().catch(() => false)) throw new Error(`the match ended before ${what} showed`)
  }
  await found
  if (failure) throw failure
}

/** With G226_SLOW=<rate>, the page's CPU runs `rate` times slower (Chrome DevTools Protocol), as on a slower machine than the laptop. */
async function slowDown(page: Page): Promise<void> {
  const rate = Number(process.env.G226_SLOW)
  if (!(rate > 1)) return
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate })
}

/** Home on matchday 1, the summer window's days moved on. */
async function toMatchday(page: Page): Promise<void> {
  await page.getByTestId('tab-home').tap()
  for (;;) {
    await homeSettled(page, 60_000)
    if (await goKey(page, 'play-matchday').isVisible()) return
    await nextWindowDay(page)
  }
}

/** A new career on `seed` with the match page at PACE, on a CPU slowed by G226_SLOW when it is set; Home on matchday 1, its
 *  match followed from kick-off and built on the page. */
async function followMatchdayOne(page: Page, seed: string): Promise<Frame> {
  await slowDown(page)
  await homeOnSeed(page, seed, undefined, PACE)
  await toMatchday(page)
  await watchMatchday(page)
  const frame = await matchFrame(page)
  await expect(page.getByTestId('screen-match-chronicle'), 'the followed match is on screen').toBeVisible()
  await waitMatchBuilt(frame)
  return frame
}

test.describe('the match page names as keys to their cards', () => {
  test.use(PHONE)

  test('UI-969: on the followed match\'s page the names in the line-ups, under the score and beside the pitch are keys to each clone\'s card; the rows keep their height and a tap where two keys overlap opens the nearest name', async ({ page }) => {
    test.setTimeout(600_000)
    const frame = await followMatchdayOne(page, findScorerSeed())
    await expect.poll(() => frame.locator('#xi li[data-k]').count(), { message: 'the match page has drawn its line-ups', timeout: 60_000 }).toBeGreaterThanOrEqual(22)

    // the match is paused by the user at minute 30 before any card
    await playAndPauseAt(page, frame, { minute: PAUSE_MINUTE }, 120_000)
    await pauseMatch(page, frame)

    // each non-empty line-up row holds one name key to a numeric clone, at least 22 in all and all different
    const rows = await frame.locator('#xi li[data-k]:not(.empty)').evaluateAll((els) => els.map((li) => {
      const keys = [...li.querySelectorAll('[data-testid="name-key"]')]
      const key = keys[0]
      return {
        k: li.getAttribute('data-k') ?? '',
        keyCount: keys.length,
        clone: key?.getAttribute('data-clone') ?? '',
        role: key?.getAttribute('role') ?? '',
        marks: !!li.querySelector('.mk'),
        height: li.getBoundingClientRect().height,
      }
    }))
    expect(rows.length, 'line-up rows that name a clone').toBeGreaterThanOrEqual(22)
    const badRows = rows.flatMap((r) => {
      const out: string[] = []
      if (r.keyCount !== 1) out.push(`row ${r.k} holds ${r.keyCount} name keys`)
      if (!/^\d+$/.test(r.clone)) out.push(`row ${r.k} names clone "${r.clone}", not a numeric id`)
      if (r.role !== 'button') out.push(`row ${r.k} key has role "${r.role}", not "button"`)
      return out
    })
    expect(badRows, 'each line-up row holds exactly one name key to a numeric clone').toEqual([])
    const clones = rows.map((r) => r.clone)
    expect(new Set(clones).size, 'every line-up row names a different clone').toBe(clones.length)

    // each row without marks is 24 px high on the phone
    const unmarked = rows.filter((r) => !r.marks)
    expect(unmarked.length, 'line-up rows without marks').toBeGreaterThan(0)
    for (const r of unmarked) {
      expect(Math.abs(r.height - 24), `line-up row ${r.k} without marks is ${r.height.toFixed(1)} px high, not 24`).toBeLessThanOrEqual(1)
    }

    // at the phone and at the MatePad in landscape: no sideways scroll, text inside the page, and the screenshots
    for (const [size, vp] of [['phone', PHONE.viewport], ['tablet', MATEPAD_LANDSCAPE.viewport]] as const) {
      await page.setViewportSize(vp)
      await expect.poll(() => frame.evaluate(() => innerWidth), { message: `the match page fills the ${size} width` }).toBe(vp.width)
      await page.waitForTimeout(400)
      await expectNoSideScrollAndTextInside(frame, size)
      const shot = test.info().outputPath(`match-${size}.png`)
      await page.screenshot({ path: shot })
      copyShot(shot)
      await frame.locator('#xi').evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }))
      await page.waitForTimeout(200)
      const xiShot = test.info().outputPath(`match-xi-${size}.png`)
      await page.screenshot({ path: xiShot })
      copyShot(xiShot)
    }
    await page.setViewportSize(PHONE.viewport)
    await expect.poll(() => frame.evaluate(() => innerWidth), { message: 'the match page is back at the phone width' }).toBe(PHONE.viewport.width)
    await page.waitForTimeout(400)

    // taps at the second, third and last names of the line-ups open their cards, the overlapping key areas included
    const xi0 = frame.locator('#xi0 li[data-k] [data-testid="name-key"]')
    const xi1 = frame.locator('#xi1 li[data-k] [data-testid="name-key"]')
    expect(await xi0.count(), 'the first line-up names at least three clones').toBeGreaterThanOrEqual(3)
    expect(await xi1.count(), 'the second line-up names its clones').toBeGreaterThanOrEqual(1)
    const secondKey = xi0.nth(1)
    const secondClone = (await secondKey.getAttribute('data-clone')) ?? ''
    expect(secondClone, 'the second name of #xi0 names a numeric clone').toMatch(/^\d+$/)
    const thirdKey = xi0.nth(2)
    const thirdClone = (await thirdKey.getAttribute('data-clone')) ?? ''
    expect(thirdClone, 'the third name of #xi0 names a numeric clone').toMatch(/^\d+$/)
    expect(thirdClone, 'the third name of #xi0 names another clone than the second').not.toBe(secondClone)
    await openCloneKeyAt(page, frame, secondKey, secondClone, 0, 'tap on the centre of the second name of #xi0')
    await openCloneKeyAt(page, frame, secondKey, secondClone, 8, 'tap 8 px below the centre of the second name of #xi0')
    await openCloneKeyAt(page, frame, secondKey, thirdClone, 16, 'tap 16 px below the centre of the second name of #xi0')
    const lastKey = xi1.last()
    const lastClone = (await lastKey.getAttribute('data-clone')) ?? ''
    expect(lastClone, 'the last name of #xi1 names a numeric clone').toMatch(/^\d+$/)
    await openCloneKeyAt(page, frame, lastKey, lastClone, 20, 'tap 20 px below the centre of the last name of #xi1')

    // a name scrolled under the page's head is no target: a tap on the head's own free ground opens nothing
    const under = await frame.evaluate((clone) => {
      const el = document.querySelector<HTMLElement>(`#xi0 [data-testid="name-key"][data-clone="${clone}"]`), head = document.querySelector<HTMLElement>('.top')
      if (!el || !head) return null
      const centre = () => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 } }
      scrollBy(0, centre().y - 200)   // the head stands at the top of the view now
      const { x } = centre(), box = head.getBoundingClientRect()
      for (let y = Math.ceil(box.top) + 4; y < box.bottom - 4; y += 2) {
        const hit = document.elementFromPoint(x, y)
        if (!hit || !head.contains(hit) || hit.closest('button, a, input, [role="button"], [role="tab"]')) continue
        scrollBy(0, centre().y - y)
        const c = centre()
        return Math.abs(c.y - y) <= 2 && head.contains(document.elementFromPoint(c.x, c.y)) ? c : null
      }
      return null
    }, secondClone)
    expect(under, 'the second name of #xi0 can be scrolled under the page\'s head').not.toBeNull()
    const offset = await frameOffset(page)
    await page.touchscreen.tap(offset.x + under!.x, offset.y + under!.y)
    await page.waitForTimeout(700)
    await expect(page.getByTestId('dialog-card'), 'a tap on the head over a hidden name opens no card').toHaveCount(0)

    // the names beside the pitch open the cards of the clones they name; #n2 is skipped when it is an em dash
    for (const id of ['n1', 'n2'] as const) {
      const name = frame.locator(`#${id}`)
      const text = (await name.innerText()).trim()
      if (id === 'n2' && text === '—') continue
      const key = frame.locator(`#${id} [data-testid="name-key"], #${id}[data-testid="name-key"]`)
      await expect(key, `#${id} names a clone with one name key`).toHaveCount(1)
      const clone = (await key.getAttribute('data-clone')) ?? ''
      expect(clone, `#${id} names a numeric clone`).toMatch(/^\d+$/)
      await openCloneKeyAt(page, frame, key, clone, 0, `tap on #${id}'s name key`)
    }

    // play at 8× until a scorer under the score names a clone with a key, pause in that frame and open his card
    const scorerKeys = frame.locator('#scorers [data-testid="name-key"]')
    await playAndPauseAt(page, frame, 'scorer', 180_000)
    await tapWithStopGuard(page, frame.locator('#speed button[data-v="1"]'))
    await pauseMatch(page, frame)
    await expect(scorerKeys.first(), 'a scorer under the score names a clone with a key').toBeVisible({ timeout: 5_000 })
    const firstScorer = scorerKeys.first()
    const scorerClone = (await firstScorer.getAttribute('data-clone')) ?? ''
    expect(scorerClone, 'the first scorer under the score names a numeric clone').toMatch(/^\d+$/)
    await openCloneKeyAt(page, frame, firstScorer, scorerClone, 0, 'tap on the first scorer under the score')
  })

  test('UI-970: in a followed match the clock waits while a clone\'s, a manager\'s or the referee\'s card is open and goes on from the same moment when it closes', async ({ page }) => {
    test.setTimeout(600_000)
    const frame = await followMatchdayOne(page, SEED)

    // make sure the match plays and set speed 1×
    await ensurePlaying(page, frame)
    await tapWithStopGuard(page, frame.locator('#speed button[data-v="1"]'))
    await expect.poll(async () => (await readState(frame)).speed, { message: 'the match plays at 1×' }).toBe(1)

    const cloneKey = frame.locator('#xi0 li[data-k] [data-testid="name-key"]').first()
    const cases: { what: string; key: boolean; target: Locator; dialog: Locator; close: () => Promise<void> }[] = [
      { what: 'the first manager on the match page', key: false, target: frame.locator('[data-testid="match-manager"]').first(), dialog: page.getByTestId('dialog-manager'), close: () => closePersonCard(page, 'manager') },
      { what: 'the referee on the match page', key: false, target: frame.locator('[data-testid="match-referee"]').first(), dialog: page.getByTestId('dialog-referee'), close: () => closePersonCard(page, 'referee') },
      { what: 'the first name key of #xi0', key: true, target: cloneKey, dialog: page.getByTestId('dialog-card'), close: () => closeCloneCard(page) },
    ]

    for (const c of cases) {
      await ensurePlaying(page, frame)
      await expect.poll(async () => (await readState(frame)).playing, { message: `${c.what}: the match plays before the card opens` }).toBe(true)
      if (c.key) await tapNameKeyAndOpen(page, frame, c.target, 0, c.dialog, `${c.what} opens its card`)
      else await tapAndOpenDialog(page, c.target, c.dialog, `${c.what} opens its card`)
      await expect(c.dialog, `${c.what}: the card is visible`).toBeVisible()
      await expect.poll(async () => (await readState(frame)).playing, { message: `${c.what}: the match pauses while the card is open` }).toBe(false)
      const tau = (await readState(frame)).tau
      await page.waitForTimeout(1500)
      const later = (await readState(frame)).tau
      expect(later, `${c.what}: the clock stays at ${tau} while the card is open`).toBe(tau)
      await c.close()
      await expect.poll(async () => {
        const s = await readState(frame)
        return s.playing && s.tau > tau
      }, { message: `${c.what}: the match plays on from the same moment when the card closes`, timeout: 15_000 }).toBe(true)
    }

    // with the match paused by #play, opening and closing the manager's card keeps it paused for 1000 ms after closing
    await pauseMatch(page, frame)
    await tapAndOpenDialog(page, frame.locator('[data-testid="match-manager"]').first(), page.getByTestId('dialog-manager'), 'the manager card opens while the match is paused')
    await closePersonCard(page, 'manager')
    expect((await readState(frame)).playing, 'the match stays paused after the manager card closes when the user paused it').toBe(false)
    await page.waitForTimeout(1000)
    expect((await readState(frame)).playing, 'the match stays paused for 1000 ms after the manager card closes when the user paused it').toBe(false)
  })
})
