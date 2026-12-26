// The clone names as keys to their cards (specs/game-ui-people.tsv UI-963…UI-967). One career on seed e2e-3 on the phone of
// devices.ts: Home's starters and the pre-match's elevens, benches and unavailable players name each clone with a key to his card
// while their rows keep their height; the match report's summary, ratings and commentary name each clone with a key too, and a tap
// where two keys overlap opens the clone whose name's text is nearest to it. UI-965 walks the stop sheet's sentences and the
// captain's list's card keys (a refused swap's hint: UI-404, suspension.spec.ts); UI-966 a draft's ticker; UI-967 the season page,
// History and Retirements of the saved careers, where a retired clone's key opens his Almanac page and Back returns to the same
// place.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { bootReady, goKey, homeOnSeed, homeSettled, nextWindowDay, openOwnSquad, openWorld, throughSummary, toNewCareer, watchMatchday } from './flow.ts'
import { place, seasonSaves, type Saved } from './season-saves.ts'
import { newChosenContext } from './context.ts'

// e2e-2 before; with WM-78's keeper term and WM-155's c its matchday 1 ends 0-0, with no goal for UI-964's rows; e2e-3's ends 4-2
const SEED = 'e2e-3'
const MATCH_MS = 180_000
const FRAME = '[data-testid="match-frame"]'

/** The name keys in a scope. */
const keysIn = (scope: Locator): Locator => scope.locator('[data-testid="name-key"]')

/** Every visible name key in `scope` is inline and at least 44×44 px, no box around it that cuts what runs past it leaves less, its text
 *  stays inside the page and its box, and the page does not scroll sideways. */
async function expectKeys(scope: Locator): Promise<void> {
  const { count, bad } = await scope.evaluate((root) => {
    const width = document.documentElement.clientWidth
    const keys = [...root.querySelectorAll<HTMLElement>('[data-testid="name-key"]')].filter((el) => {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false
      const r = el.getBoundingClientRect()
      return r.width > 0 && r.height > 0
    })
    const bad: string[] = []
    for (const el of keys) {
      const name = (el.textContent ?? '').trim()
      const box = el.getBoundingClientRect()
      // a key that is a flex or grid item is no longer inline, and its padding makes the row higher
      const display = getComputedStyle(el).display
      if (display !== 'inline') bad.push(`${name}: display ${display}, its padding moves the row`)
      if (box.width < 44 - 0.5) bad.push(`${name}: ${box.width.toFixed(1)} px wide`)
      if (box.height < 44 - 0.5) bad.push(`${name}: ${box.height.toFixed(1)} px high`)
      // a padding of a fraction of a pixel paints the key's text up to 1 px off its line's baseline
      const pad = getComputedStyle(el)
      for (const v of [pad.paddingTop, pad.paddingBottom]) if (!Number.isInteger(parseFloat(v))) bad.push(`${name}: padding ${v}, its text moves off the line`)
      // a tap does not reach what an ancestor cuts, up to the nearest one that scrolls: scrolling brings the rest
      let { top, bottom, left, right } = box
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const cs = getComputedStyle(a), b = a.getBoundingClientRect()
        if (cs.display === 'inline') continue
        if (cs.overflowY === 'auto' || cs.overflowY === 'scroll') break
        const cuts = (v: string) => v === 'hidden' || v === 'clip' || cs.clipPath !== 'none'
        if (cuts(cs.overflowY)) { top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom) }
        if (cuts(cs.overflowX)) { left = Math.max(left, b.left); right = Math.min(right, b.right) }
      }
      if (bottom - top < 44 - 0.5 || right - left < 44 - 0.5) bad.push(`${name}: cut to ${(right - left).toFixed(1)}×${(bottom - top).toFixed(1)} px`)
      const range = document.createRange()
      range.selectNodeContents(el)
      const text = range.getBoundingClientRect()
      if (text.left < -0.5 || text.right > width + 0.5) bad.push(`${name}: text outside the page (${text.left.toFixed(1)}..${text.right.toFixed(1)} of ${width})`)
      if (text.width > box.width + 0.5) bad.push(`${name}: text ${text.width.toFixed(1)} px wider than its key ${box.width.toFixed(1)} px`)
    }
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth) {
      bad.push(`page scrolls sideways: ${document.documentElement.scrollWidth} > ${document.documentElement.clientWidth}`)
    }
    return { count: keys.length, bad }
  })
  expect(count, 'visible name keys in the scope').toBeGreaterThanOrEqual(1)
  expect(bad, 'name keys').toEqual([])
}

/** `expectKeys` on the phone and on the MatePad in landscape, each with a screenshot of the whole page, copied to FR_SHOTS when it is
 *  set; with no scope, the screenshots alone. */
async function atBothSizes(page: Page, scope: Locator | null, tag: string): Promise<void> {
  for (const [size, vp] of [['phone', PHONE.viewport], ['tablet', MATEPAD_LANDSCAPE.viewport]] as const) {
    await page.setViewportSize(vp)
    await page.waitForTimeout(300)
    if (scope) await test.step(`${tag} at ${size}`, () => expectKeys(scope))
    const file = test.info().outputPath(`${tag}-${size}.png`)
    await page.screenshot({ path: file, fullPage: true })
    if (process.env.FR_SHOTS) fs.copyFileSync(file, path.join(process.env.FR_SHOTS, path.basename(file)))
  }
  await page.setViewportSize(PHONE.viewport)
  await page.waitForTimeout(300)
}

/** The centre of the widest line of a key's text, after scrolling the key to the centre of the screen. A name that breaks at its
 *  space has one rectangle over both its lines, whose centre lies on neither and can be nearer another name's text (e2e-3's last
 *  commentary key, Wael's name split before Anthony's), so the tap goes on the text itself. */
async function textCentre(key: Locator): Promise<{ x: number; y: number }> {
  await key.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }))
  return key.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const lines = new Map<number, { left: number; right: number; top: number; bottom: number }>()
    for (const r of range.getClientRects()) {
      if (r.width === 0) continue
      const at = Math.round(r.top), l = lines.get(at)
      lines.set(at, l ? { left: Math.min(l.left, r.left), right: Math.max(l.right, r.right), top: Math.min(l.top, r.top), bottom: Math.max(l.bottom, r.bottom) }
        : { left: r.left, right: r.right, top: r.top, bottom: r.bottom })
    }
    const r = [...lines.values()].sort((a, b) => (b.right - b.left) - (a.right - a.left))[0]
    return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }
  })
}

/** Closes the card and waits for the focus back on its key and for the frame that puts the screen under it at the spot it was: a
 *  key scrolled to before that frame moves away from the point measured on it. */
async function closeCard(page: Page, key: Locator): Promise<void> {
  await page.getByTestId('btn-card-close').tap()
  await expect(page.getByTestId('dialog-card')).toHaveCount(0)
  await expect(key).toBeFocused()
  await page.evaluate(() => new Promise<void>((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done())) }))
}

/** Taps a key at the centre of its text (where another key's box may cover the point), opens its card, closes it and expects focus back on the key. */
async function openAndClose(page: Page, key: Locator): Promise<void> {
  const clone = (await key.getAttribute('data-clone')) ?? ''
  expect(clone, 'a key names a clone').not.toBe('')
  const at = await textCentre(key)
  await page.touchscreen.tap(at.x, at.y)
  const card = page.getByTestId('dialog-card')
  await expect(card).toHaveAttribute('data-clone', clone)
  await closeCard(page, key)
}

/** Opens and closes the first key inside the first item of `scope` that holds one, skipping the own-goal text when asked. */
async function openOneKey(page: Page, scope: Locator, skipOwnGoal = false): Promise<boolean> {
  for (const item of await scope.all()) {
    if (skipOwnGoal && (await item.innerText()).trim() === en['result.own-goal']) continue
    const key = keysIn(item).first()
    if (await key.count() > 0) {
      await openAndClose(page, key)
      return true
    }
  }
  return false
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

/** The pre-match of matchday 1, every list drawn. */
async function toPrematch(page: Page): Promise<void> {
  await goKey(page, 'play-matchday').tap()
  await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
}

/** Home again from whatever screen a previous row of the shared career left, so the next matchday can be reached. */
async function toHomeFromMatch(page: Page): Promise<void> {
  if (await page.getByTestId('screen-matchday-result').isVisible() || await page.getByTestId('screen-friendly-result').isVisible()) {
    await throughSummary(page)
  } else if (await page.getByTestId('screen-pre-match').isVisible() || await page.getByTestId('screen-match-report').isVisible()) {
    await page.getByTestId('btn-back').tap()
  } else if (await page.getByTestId('screen-round-results').isVisible()) {
    await page.getByTestId('btn-results-continue').tap()
  }
  await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
}

/** Places a save on the device and resumes it from Start, as youth-filter.spec.ts does. */
async function resumeSave(page: Page, save: Saved): Promise<void> {
  await page.goto('/')
  await bootReady(page)
  await place(page, save)
  await page.reload()
  await bootReady(page)
  await page.getByTestId(`btn-resume-${save.careerId}`).tap()
  await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
  if (await page.getByTestId('btn-resumed-close').isVisible().catch(() => false)) await page.getByTestId('btn-resumed-close').tap()
}

/** Taps Resume on the open stop sheet, answering its question to play short when it asks, until the sheet closes. */
async function resumeStop(page: Page): Promise<void> {
  const sheet = page.getByTestId('stop-sheet')
  await expect(sheet).toHaveAttribute('aria-busy', 'false')
  const resume = sheet.getByTestId('btn-stop-resume')
  await expect(resume).toBeEnabled()
  await resume.tap()
  const shortConfirm = page.getByTestId('btn-short-confirm')
  await expect.poll(async () => !(await sheet.isVisible()) || await shortConfirm.isVisible(), { timeout: 5_000 }).toBe(true)
  if (await shortConfirm.isVisible()) await shortConfirm.tap()
  await expect(sheet).toHaveCount(0)
}

/** Ends the followed match at End → To full time, answering a stop sheet met on the way, and waits for its result. */
async function endFollowedMatch(page: Page): Promise<void> {
  const frame = page.frameLocator(FRAME)
  const sheet = page.getByTestId('stop-sheet')
  const result = page.getByTestId('screen-matchday-result')
  for (let n = 0; n < 30 && !(await result.isVisible()); n++) {
    if (await sheet.isVisible()) { await resumeStop(page); continue }
    try { await frame.locator('#end').tap({ timeout: 2_000 }) } catch { continue }
    const endSheet = frame.getByTestId('end-sheet')
    await expect.poll(async () => (await endSheet.isVisible().catch(() => false)) || (await sheet.isVisible()), { timeout: 5_000 }).toBe(true)
    if (!(await endSheet.isVisible().catch(() => false))) continue
    await endSheet.getByTestId('btn-end-full').tap()
    await expect(result).toBeVisible({ timeout: MATCH_MS })
  }
  await expect(result).toBeVisible({ timeout: MATCH_MS })
}

// one career for both rows; not serial, so a failure of the first still runs the second, on a career of its own
test.describe('the clone names as keys to their cards', () => {
  test.use(PHONE)
  let page: Page

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    page = await browser.newPage({ ...PHONE, baseURL })
    await homeOnSeed(page, SEED)
  })
  test.afterAll(async () => { await page.close() })

  test('UI-963: the starters on Home and, on the pre-match, the elevens, the benches and the unavailable are keys to each clone\'s card; the rows keep their height', async () => {
    test.setTimeout(600_000)
    await toMatchday(page)

    // Home's eleven: each starter row holds one key to its clone, and keeps its 29 px height
    const starters = page.locator('[data-testid^="starter-"]')
    await expect(starters).toHaveCount(11)
    for (let i = 0; i < 11; i++) {
      const row = starters.nth(i)
      const id = (await row.getAttribute('data-testid'))!.replace('starter-', '')
      const keys = keysIn(row)
      await expect(keys, `starter-${id} holds one key`).toHaveCount(1)
      await expect(keys).toHaveAttribute('data-clone', id)
    }
    for (const h of await starters.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) {
      expect(Math.abs(h - 29), 'starter row height').toBeLessThanOrEqual(1)
    }
    const homeStarters = page.getByTestId('home-starters')
    await atBothSizes(page, homeStarters, 'home')
    const homeKeys = keysIn(homeStarters)
    await expect(homeKeys).toHaveCount(11)
    await openAndClose(page, homeKeys.first())
    await openAndClose(page, homeKeys.last())

    // the pre-match: both elevens, both benches and the unavailable players
    await toPrematch(page)
    const prematch = page.getByTestId('prematch')
    for (const side of ['own', 'opponent'] as const) {
      const el = page.getByTestId(`prematch-${side}`)
      await expect(el.getByTestId('prematch-eleven').getByTestId('prematch-player'), `${side} eleven`).toHaveCount(11)
      expect(await el.getByTestId('prematch-bench').getByTestId('prematch-player').count(), `${side} bench`).toBeGreaterThanOrEqual(1)
    }
    const rows = page.locator('[data-testid="prematch-player"], [data-testid="prematch-missing"]')
    const rowBad = await rows.evaluateAll((els) => els.flatMap((e) => {
      const id = e.getAttribute('data-clone') ?? ''
      const keys = [...e.querySelectorAll<HTMLElement>('[data-testid="name-key"]')]
      if (keys.length !== 1) return [`${e.getAttribute('data-testid')} ${id}: ${keys.length} keys`]
      if (keys[0].getAttribute('data-clone') !== id) return [`${e.getAttribute('data-testid')} ${id}: key opens ${keys[0].getAttribute('data-clone')}`]
      return []
    }))
    expect(rowBad, 'each pre-match row holds one key to its clone').toEqual([])
    // a name too long for its column stands on two lines, never cut, and its row grows by that line alone
    for (const r of await page.getByTestId('prematch-player').evaluateAll((els) => els.map((e) => {
      const name = e.querySelector('[data-testid="name-key"]')!, range = document.createRange()
      range.selectNodeContents(name)
      const lines = new Set([...range.getClientRects()].map((c) => Math.round(c.top))).size
      return { name: name.textContent, lines, extra: (lines - 1) * parseFloat(getComputedStyle(name).lineHeight), h: e.getBoundingClientRect().height }
    }))) {
      expect(r.lines, `${r.name}: at most two lines`).toBeLessThanOrEqual(2)
      expect(Math.abs(r.h - 30 - r.extra), `${r.name}: pre-match player row height ${r.h}`).toBeLessThanOrEqual(1)
    }
    await atBothSizes(page, prematch, 'prematch')

    // a tap 3 px under the centre of the second player's name opens the second player's card, though the third's box covers that point
    const ownEleven = page.getByTestId('prematch-own').getByTestId('prematch-eleven').getByTestId('prematch-player')
    const second = ownEleven.nth(1)
    const secondKey = keysIn(second)
    await expect(secondKey).toHaveCount(1)
    const secondId = (await second.getAttribute('data-clone'))!
    const at = await textCentre(secondKey)
    await page.touchscreen.tap(at.x, at.y + 3)
    const card = page.getByTestId('dialog-card')
    await expect(card).toHaveAttribute('data-clone', secondId)
    await closeCard(page, secondKey)

    const oppKey = keysIn(page.getByTestId('prematch-opponent').getByTestId('prematch-eleven').getByTestId('prematch-player').first())
    await expect(oppKey).toHaveCount(1)
    await openAndClose(page, oppKey)
    const benchKey = keysIn(page.getByTestId('prematch-own').getByTestId('prematch-bench').getByTestId('prematch-player').first())
    await expect(benchKey).toHaveCount(1)
    await openAndClose(page, benchKey)
    const missing = page.getByTestId('prematch-missing')
    if (await missing.count() > 0) {
      const missingKey = keysIn(missing.first())
      await expect(missingKey).toHaveCount(1)
      await openAndClose(page, missingKey)
    }
  })

  test('UI-964: the match report names each scorer, assist, booked, changed and injured clone, each rating and each clone of the commentary with the key to his card', async () => {
    test.setTimeout(600_000)
    if (!await page.getByTestId('prematch').isVisible()) { await toMatchday(page); await toPrematch(page) }
    await page.getByTestId('btn-result-only').tap()
    await expect(page.getByTestId('result-own')).toHaveAttribute('data-score', /^\d+-\d+$/, { timeout: MATCH_MS })
    const report = page.getByTestId('match-report')
    await expect(report).toHaveAttribute('data-tab', 'summary', { timeout: 30_000 })

    // Summary: scorer, goal scorer, assist, booking, change and injury rows hold one key; an injury's key names its row's clone
    const summary = page.getByTestId('summary')
    await expect(summary.getByTestId('result-goals')).toHaveAttribute('data-assists', 'read', { timeout: 30_000 })
    for (const id of ['goal-scorer', 'goal-assist', 'card-row', 'change-in', 'change-out']) {
      expect(await summary.getByTestId(id).count(), `the match has ${id} rows`).toBeGreaterThanOrEqual(1)
    }
    for (const id of ['scorer-name', 'goal-scorer']) {
      const items = summary.getByTestId(id)
      for (let i = 0; i < await items.count(); i++) {
        const item = items.nth(i)
        if ((await item.innerText()).trim() === en['result.own-goal']) continue
        await expect(keysIn(item), `${id} ${i}`).toHaveCount(1)
      }
    }
    for (const id of ['goal-assist', 'card-row', 'change-in', 'change-out']) {
      const items = summary.getByTestId(id)
      for (let i = 0; i < await items.count(); i++) {
        await expect(keysIn(items.nth(i)), `${id} ${i}`).toHaveCount(1)
      }
    }
    // each row names its club in full beside its kit chip, so a long name may take a second line: the row keeps at least the key's
    // 44 px
    for (const h of await summary.getByTestId('card-row').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) {
      expect.soft(h, `booking row height ${h}`).toBeGreaterThanOrEqual(43)
    }
    const injuries = summary.locator('li[data-testid^="injury-"]')
    for (let i = 0; i < await injuries.count(); i++) {
      const row = injuries.nth(i)
      const id = (await row.getAttribute('data-testid'))!.replace('injury-', '')
      const key = keysIn(row)
      await expect(key, `injury-${id} holds one key`).toHaveCount(1)
      await expect(key).toHaveAttribute('data-clone', id)
    }
    await atBothSizes(page, summary, 'summary')
    for (const id of ['scorer-name', 'goal-scorer']) {
      if (await openOneKey(page, summary.getByTestId(id), true)) await expect(report).toHaveAttribute('data-tab', 'summary')
    }
    for (const id of ['goal-assist', 'card-row', 'change-in', 'change-out']) {
      if (await openOneKey(page, summary.getByTestId(id))) await expect(report).toHaveAttribute('data-tab', 'summary')
    }
    if (await openOneKey(page, injuries)) await expect(report).toHaveAttribute('data-tab', 'summary')

    // a manager's key under the scorers keeps its own area whole: a tap 2 px inside its top edge opens the manager's card
    const manager = page.getByTestId('result-manager').first()
    await manager.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    const mb = (await manager.boundingBox())!
    await page.touchscreen.tap(mb.x + mb.width / 2, mb.y + 2)
    await expect(page.getByTestId('dialog-manager')).toBeVisible()
    await expect(page.getByTestId('dialog-card')).toHaveCount(0)
    await page.goBack()
    await expect(page.getByTestId('dialog-manager')).toHaveCount(0)

    // Ratings: each row's name key opens its clone, each replaced key opens its clone, and rows without one keep 44 px
    await page.getByTestId('report-tab-ratings').tap()
    await expect(report).toHaveAttribute('data-tab', 'ratings')
    const ratings = page.getByTestId('result-ratings')
    await expect(ratings).toBeVisible()
    const ratingRows = ratings.locator('li[data-testid^="rating-"]')
    const ratingCount = await ratingRows.count()
    expect(ratingCount, 'ratings for both line-ups').toBeGreaterThanOrEqual(22)
    const ratingClones = new Set<string>()
    for (let i = 0; i < ratingCount; i++) {
      const row = ratingRows.nth(i)
      const id = (await row.getAttribute('data-testid'))!.replace('rating-', '')
      ratingClones.add(id)
      const nameKey = keysIn(row.getByTestId('rating-name'))
      await expect(nameKey, `rating-${id} name holds one key`).toHaveCount(1)
      await expect(nameKey).toHaveAttribute('data-clone', id)
      const forEl = row.getByTestId('rating-for')
      if (await forEl.count() > 0) {
        await expect(keysIn(forEl), `rating-${id} replaced holds one key`).toHaveCount(1)
      } else {
        const h = (await row.boundingBox())!.height
        expect(Math.abs(h - 44), `rating-${id} height`).toBeLessThanOrEqual(1)
      }
    }
    await atBothSizes(page, ratings, 'ratings')
    const forKeys = keysIn(ratings.getByTestId('rating-for'))
    if (await forKeys.count() > 0) await openAndClose(page, forKeys.first())
    else await openAndClose(page, keysIn(ratings.getByTestId('rating-name')).first())
    await expect(report).toHaveAttribute('data-tab', 'ratings')

    // Commentary: no raw name token, every key names a clone Ratings lists, and the last key opens its card
    await page.getByTestId('report-tab-commentary').tap()
    await expect(report).toHaveAttribute('data-tab', 'commentary')
    const lines = page.getByTestId('report-line')
    await expect(lines.first()).toBeVisible({ timeout: 30_000 })
    const raw = await lines.evaluateAll((els) => els
      .filter((e) => (e.textContent ?? '').includes('⟦'))
      .map((e) => (e.textContent ?? '').trim()))
    expect(raw, 'no raw name token in the commentary').toEqual([])
    const commentaryKeys = keysIn(page.getByTestId('report-commentary'))
    expect(await commentaryKeys.count(), 'the commentary holds name keys').toBeGreaterThanOrEqual(1)
    const clones = await commentaryKeys.evaluateAll((els) => els.map((e) => e.getAttribute('data-clone') ?? ''))
    expect(clones.every((c) => c !== ''), 'every commentary key names a clone').toBe(true)
    const unknown = [...new Set(clones)].filter((c) => !ratingClones.has(c))
    expect(unknown, 'commentary keys name only clones Ratings lists').toEqual([])
    await atBothSizes(page, page.getByTestId('report-commentary'), 'commentary')
    await openAndClose(page, commentaryKeys.last())
    await expect(report).toHaveAttribute('data-tab', 'commentary')
  })

  test('UI-965: the stop sheet\'s sentences name each clone with the key to his card, and the list for a captain has a card key at each row\'s end', async () => {
    test.setTimeout(600_000)
    await toHomeFromMatch(page)
    await toMatchday(page)
    await watchMatchday(page)

    // the stop sheet's sentences: the preview and the called or made line name each clone with a key
    const sheet = page.getByTestId('stop-sheet')
    await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: 30_000 })
    if (!(await sheet.isVisible())) {
      try { await page.frameLocator(FRAME).locator('#stop').tap({ timeout: 10_000 }) } catch { /* a stop of the match's own may open the sheet first */ }
    }
    await expect(sheet).toBeVisible({ timeout: 30_000 })
    await expect(sheet).toHaveAttribute('aria-busy', 'false')
    const benchRow = sheet.locator('[data-place="bench"]:enabled').first()
    const pitchRow = sheet.locator('[data-place="pitch"]:enabled').first()
    await expect(benchRow, 'a bench clone to bring on').toBeVisible()
    await expect(pitchRow, 'a pitch clone to take off').toBeVisible()
    await benchRow.tap()
    await pitchRow.tap()
    const preview = sheet.getByTestId('sub-preview')
    await expect(preview).toBeVisible()
    const inId = (await preview.getAttribute('data-clone')) ?? ''
    expect(inId, 'the preview names the clone coming on').not.toBe('')
    const previewKeys = keysIn(preview)
    await expect(previewKeys).toHaveCount(2)
    const previewIds = await previewKeys.evaluateAll((els) => els.map((e) => e.getAttribute('data-clone') ?? ''))
    expect(new Set(previewIds).size, 'the preview names two different clones').toBe(2)
    expect(previewIds, 'the preview names its own clone').toContain(inId)
    const outId = previewIds.find((id) => id !== inId) ?? ''
    expect(outId, 'the preview names the clone going off').not.toBe('')
    await preview.scrollIntoViewIfNeeded()
    await atBothSizes(page, preview, 'stop-sheet')

    const rows = sheet.locator('[data-testid^="stop-clone-"]')
    await sheet.getByTestId('btn-substitute').tap()
    const line = sheet.locator(`[data-testid="called-${inId}"], [data-testid="made-${inId}"]`)
    await expect(line).toHaveCount(1, { timeout: 10_000 })
    await expect(line).toHaveAttribute('data-out', outId)
    const lineKeys = keysIn(line)
    await expect(lineKeys).toHaveCount(2)
    const lineIds = await lineKeys.evaluateAll((els) => els.map((e) => e.getAttribute('data-clone') ?? ''))
    expect(new Set(lineIds).size, 'the line names two different clones').toBe(2)
    expect(lineIds, 'the line names the incoming and the outgoing clone').toEqual(expect.arrayContaining([inId, outId]))
    const minute = await page.getByTestId('match-minute').getAttribute('data-minute')
    const heightsBefore = await rows.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))
    await openAndClose(page, lineKeys.first())
    await expect(sheet).toBeVisible()
    await expect(line).toHaveCount(1)
    await expect(page.getByTestId('match-minute')).toHaveAttribute('data-minute', minute ?? '')
    const heightsAfter = await rows.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))
    expect(heightsAfter, 'the stop sheet rows keep their heights').toEqual(heightsBefore)
    await resumeStop(page)
    await endFollowedMatch(page)
    await throughSummary(page)
    await expect(page.getByTestId('screen-home')).toBeVisible()

    // the captain's list: each row has a card key beside it, and tapping the row still picks
    await openOwnSquad(page)
    const captain = page.getByTestId('captain-0')
    await expect(captain).toBeVisible()
    const captainId = (await captain.getAttribute('data-clone')) ?? ''
    expect(captainId, 'captain-0 names a clone').not.toBe('')
    await captain.scrollIntoViewIfNeeded()
    await captain.tap()
    const slot = page.getByTestId('slot-sheet')
    await expect(slot).toBeVisible()
    await expect(slot).toHaveAttribute('data-full', 'true')
    const slotRows = slot.locator('[data-testid^="cand-"]:not([data-testid^="cand-card-"])[data-level]')
    const slotRowCount = await slotRows.count()
    expect(slotRowCount, 'rows in the captain list').toBeGreaterThanOrEqual(1)
    for (let i = 0; i < slotRowCount; i++) {
      const row = slotRows.nth(i)
      const id = (await row.getAttribute('data-testid'))!.replace('cand-', '')
      const cardKey = slot.getByTestId(`cand-card-${id}`)
      await expect(cardKey, `cand-card-${id}`).toBeVisible()
      const rowBox = (await row.boundingBox())!
      const keyBox = (await cardKey.boundingBox())!
      expect(keyBox.width, `cand-card-${id} width`).toBeGreaterThanOrEqual(44 - 0.5)
      expect(keyBox.height, `cand-card-${id} height`).toBeGreaterThanOrEqual(44 - 0.5)
      const overlap = rowBox.x < keyBox.x + keyBox.width - 0.5 && rowBox.x + rowBox.width > keyBox.x + 0.5
        && rowBox.y < keyBox.y + keyBox.height - 0.5 && rowBox.y + rowBox.height > keyBox.y + 0.5
      expect(overlap, `cand-card-${id} overlaps its row's button`).toBe(false)
      expect(keyBox.x >= rowBox.x + rowBox.width - 0.5 || rowBox.x >= keyBox.x + keyBox.width - 0.5, `cand-card-${id} beside its row's button`).toBe(true)
      const rowItem = row.locator('xpath=ancestor::li[1]')
      await expect(rowItem, `the row of cand-${id}`).toHaveCount(1)
      const rowHeight = (await rowItem.boundingBox())!.height
      expect(Math.abs(rowHeight - 61), `row height ${rowHeight}`).toBeLessThanOrEqual(1)
    }
    await atBothSizes(page, null, 'captain-list')
    const firstId = (await slotRows.first().getAttribute('data-testid'))!.replace('cand-', '')
    const firstCardKey = slot.getByTestId(`cand-card-${firstId}`)
    await firstCardKey.tap()
    await expect(page.getByTestId('dialog-card')).toHaveAttribute('data-clone', firstId)
    await expect(slot).toBeVisible()
    await page.getByTestId('btn-card-close').tap()
    await expect(page.getByTestId('dialog-card')).toHaveCount(0)
    await expect(slot).toBeVisible()
    await expect(captain).toHaveAttribute('data-clone', captainId)
    await slot.getByTestId(`cand-${firstId}`).tap()
    await expect(slot).toHaveCount(0)
  })

  test('UI-966: in the draft each pick of the ticker names its clone with the key to his card, and the card leaves the ticker as it was', async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    const ctx = await newChosenContext(browser, { ...PHONE, baseURL })
    const p = await ctx.newPage()
    try {
      await toNewCareer(p, SEED)
      await expect(p.locator('[data-testid^="row-club-"][aria-pressed="true"]')).toHaveCount(1)
      await p.getByTestId('btn-start-career').tap()
      await expect(p.getByTestId('draft-intro')).toBeVisible({ timeout: 60_000 })
      await expect(p.getByTestId('btn-play-draft')).toBeEnabled()
      await p.getByTestId('btn-play-draft').tap()
      await expect(p.getByTestId('draft-board')).toBeVisible()

      // the ticker has played the other clubs' picks and the user is on the clock
      const reveal = p.getByTestId('draft-reveal')
      const auto = p.getByTestId('btn-auto-pick')
      let turn = false
      for (let n = 0; n < 120; n++) {
        if (await reveal.count()) { await reveal.tap(); await expect(reveal).toHaveCount(0); continue }
        if (await auto.isVisible() && await auto.isEnabled()) { turn = true; break }
        await p.waitForTimeout(250)
      }
      expect(turn, 'the ticker has played the other clubs\' picks and the user is on the clock').toBe(true)
      await expect(p.getByTestId('draft-picks')).toHaveAttribute('data-playing', 'false')
      await expect(p.getByTestId('ticker-clock')).toContainText(en['draft.on-clock-you'])

      const ticker = p.getByTestId('draft-picks')
      const tickerRows = ticker.locator('[data-testid^="pick-"][data-clone]')
      const count = await tickerRows.count()
      expect(count, 'picks shown in the ticker').toBeGreaterThanOrEqual(1)
      const order = await tickerRows.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid') ?? ''))
      for (let i = 0; i < count; i++) {
        const row = tickerRows.nth(i)
        const id = (await row.getAttribute('data-clone')) ?? ''
        expect(id, `${order[i]} names a clone`).not.toBe('')
        const keys = keysIn(row)
        await expect(keys, `${order[i]} holds one key`).toHaveCount(1)
        await expect(keys).toHaveAttribute('data-clone', id)
      }
      // 30 px, or 51 where a name does not fit its column and the row sets the club over the clone (data-long)
      const measured = await tickerRows.evaluateAll((els) => els.map((e) => ({ height: e.getBoundingClientRect().height, long: e.hasAttribute('data-long') })))
      for (let i = 0; i < measured.length; i++) expect(Math.abs(measured[i].height - (measured[i].long ? 51 : 30)), `${order[i]} height ${measured[i].height}, long ${measured[i].long}`).toBeLessThanOrEqual(1)
      const heights = measured.map((m) => m.height)
      await atBothSizes(p, ticker, 'draft-ticker')
      // the last pick's key adds nothing under it, so the list still ends at the pick just played
      const past = await p.getByTestId('ticker-rows').evaluate((el) => {
        const rows = el.querySelectorAll('[data-testid^="pick-"][data-clone]')
        return el.scrollHeight - (rows[rows.length - 1].getBoundingClientRect().bottom - el.getBoundingClientRect().top + el.scrollTop)
      })
      expect(Math.abs(past), `the list ends ${past.toFixed(1)} px under its last pick`).toBeLessThanOrEqual(1)
      const lastKey = keysIn(tickerRows.last())
      await expect(lastKey).toHaveCount(1)
      await openAndClose(p, lastKey)
      await expect(p.getByTestId('draft-picks')).toHaveAttribute('data-playing', 'false')
      await expect(p.getByTestId('ticker-clock')).toContainText(en['draft.on-clock-you'])
      await expect(p.getByTestId('btn-auto-pick')).toBeEnabled()
      const afterOrder = await tickerRows.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid') ?? ''))
      expect(afterOrder, 'the ticker keeps its rows and their order').toEqual(order)
      const afterHeights = await tickerRows.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))
      for (let i = 0; i < afterHeights.length; i++) expect(Math.abs(afterHeights[i] - heights[i]), `${order[i]} height after the card`).toBeLessThanOrEqual(0.5)
    } finally {
      await ctx.close()
    }
  })

  test('UI-967: the season page, History and Retirements name each clone with a key; a retired one\'s opens his Almanac page, and Back returns to the same place', async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    const saves = await seasonSaves()
    const summaryContext = await newChosenContext(browser, { ...PHONE, baseURL })
    const draftContext = await newChosenContext(browser, { ...PHONE, baseURL })
    try {
      // the season's summary: each top scorer is a key to his card
      const s = await summaryContext.newPage()
      await resumeSave(s, saves.summary)
      await openWorld(s)
      await s.getByTestId('btn-open-season').tap()
      await expect(s.getByTestId('screen-season-complete')).toBeVisible()
      const scorers = s.getByTestId('season-scorers')
      await expect(scorers).toBeVisible({ timeout: 30_000 })
      const scorerRows = scorers.locator('[data-testid^="season-scorer-"]')
      const scorerCount = await scorerRows.count()
      expect(scorerCount, 'season top scorers').toBeGreaterThanOrEqual(1)
      for (let i = 0; i < scorerCount; i++) {
        const row = scorerRows.nth(i)
        const id = (await row.getAttribute('data-testid'))!.replace('season-scorer-', '')
        const keys = keysIn(row)
        await expect(keys, `season-scorer-${id} holds one key`).toHaveCount(1)
        await expect(keys).toHaveAttribute('data-clone', id)
      }
      await atBothSizes(s, s.getByTestId('screen-season-complete'), 'season-complete')
      const scorerKeys = keysIn(scorers)
      await expect(scorerKeys).toHaveCount(scorerCount)
      await openAndClose(s, scorerKeys.first())
      await openAndClose(s, scorerKeys.last())
      await expect(s.getByTestId('screen-season-complete')).toBeVisible()

      // the youth draft: History and Retirements name each clone, a retired one opens his Almanac page, and Back returns to the place
      const d = await draftContext.newPage()
      await resumeSave(d, saves.draft)
      await openWorld(d)
      await expect(d.getByTestId('btn-open-history')).toBeVisible()
      await expect(d.getByTestId('btn-open-retirements')).toBeVisible()
      await d.getByTestId('btn-open-retirements').tap()
      await expect(d.getByTestId('screen-retirements')).toBeVisible()
      const retiredRows = d.locator('[data-testid^="retired-"][data-returns]')
      await expect(retiredRows.first()).toBeVisible({ timeout: 30_000 })
      const retiredCount = await retiredRows.count()
      expect(retiredCount, 'retired clones').toBeGreaterThanOrEqual(1)
      const retiredIds = new Set<string>()
      for (let i = 0; i < retiredCount; i++) {
        const row = retiredRows.nth(i)
        const id = (await row.getAttribute('data-testid'))!.replace('retired-', '')
        retiredIds.add(id)
        const keys = keysIn(row.getByTestId('retired-name'))
        await expect(keys, `retired-${id} name holds one key`).toHaveCount(1)
        await expect(keys).toHaveAttribute('data-clone', id)
      }
      await atBothSizes(d, d.getByTestId('screen-retirements'), 'retirements')
      const lastRow = retiredRows.last()
      const lastName = (await lastRow.getByTestId('retired-name').innerText()).trim()
      const lastKey = keysIn(lastRow.getByTestId('retired-name'))
      await expect(lastKey).toHaveCount(1)
      const at = await textCentre(lastKey)
      const scrollY = await d.evaluate(() => window.scrollY)
      await d.touchscreen.tap(at.x, at.y)
      await expect(d.getByTestId('screen-almanac-clone')).toBeVisible()
      await expect(d.getByTestId('record-name')).toHaveText(lastName)
      await d.getByTestId('btn-back').tap()
      await expect(d.getByTestId('screen-retirements')).toBeVisible()
      await expect.poll(async () => Math.abs((await d.evaluate(() => window.scrollY)) - scrollY), { timeout: 5_000 }).toBeLessThanOrEqual(2)

      await d.getByTestId('btn-back').tap()
      await expect(d.getByTestId('screen-almanac')).toBeVisible()
      await expect(d.locator('[data-testid^="world-filter-"][aria-selected="true"]')).toHaveCount(1)
      await d.getByTestId('btn-open-history').tap()
      await expect(d.getByTestId('screen-history')).toBeVisible()
      const historyScorers = d.getByTestId('history-scorers')
      await expect(historyScorers.first()).toBeVisible({ timeout: 30_000 })
      const historyLines = await historyScorers.count()
      expect(historyLines, 'History top scorer lines').toBeGreaterThanOrEqual(1)
      let scorerSpans = 0
      for (let i = 0; i < historyLines; i++) {
        const spans = historyScorers.nth(i).locator(':scope > span')
        const spanCount = await spans.count()
        expect(spanCount, `History scorer spans ${i}`).toBeGreaterThanOrEqual(1)
        scorerSpans += spanCount
        for (let j = 0; j < spanCount; j++) await expect(keysIn(spans.nth(j)), `History scorer ${i}.${j} holds one key`).toHaveCount(1)
      }
      expect(scorerSpans, 'History scorers').toBeGreaterThanOrEqual(1)
      await atBothSizes(d, d.getByTestId('screen-history'), 'history')
      const historyKey = keysIn(d.getByTestId('screen-history')).first()
      await expect(historyKey).toHaveCount(1)
      const historyId = (await historyKey.getAttribute('data-clone')) ?? ''
      expect(historyId, 'the History key names a clone').not.toBe('')
      const historyName = (await historyKey.innerText()).trim()
      const historyAt = await textCentre(historyKey)
      await d.touchscreen.tap(historyAt.x, historyAt.y)
      if (retiredIds.has(historyId)) {
        await expect(d.getByTestId('screen-almanac-clone')).toBeVisible()
        await expect(d.getByTestId('record-name')).toHaveText(historyName)
        await d.getByTestId('btn-back').tap()
        await expect(d.getByTestId('screen-history')).toBeVisible()
      } else {
        await expect(d.getByTestId('dialog-card')).toHaveAttribute('data-clone', historyId)
        await d.getByTestId('btn-card-close').tap()
        await expect(d.getByTestId('dialog-card')).toHaveCount(0)
        await expect(d.getByTestId('screen-history')).toBeVisible()
      }
    } finally {
      await summaryContext.close()
      await draftContext.close()
    }
  })
})
