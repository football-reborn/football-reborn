// specs/game-ui-cups.tsv UI-930, UI-931, UI-932, UI-933, UI-934, UI-935, UI-936, UI-937, UI-938, UI-939, UI-941: one career on seed
// e2e-1, the suggested club, simulated to matchday 3, runs the league match and stops on the cup day: the Home of the day, the stop
// before the cup match and the run on to matchday 10, the cup match's pre-match and a change made there playing into the match and
// the league matchday after. UI-933, UI-934, UI-935, UI-936 and UI-939 cover the cup match's own summary and round, and the league
// matchday's summary and round without it. UI-941 checks that the cup match's summary, its Ratings and Commentary and a tie's
// report from the cup's round name each clone with the key to his card. On the phone (360×780) and the MatePad in landscape
// (1200×673, 1280×800), UI-941 also in portrait (789×1084), with screenshots kept in FR_SHOTS when it is set. Each test reaches its
// own starting point with toSunday or toCupDay, so a failed test does not decide the next.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { cupDate, formatDate } from '../src/i18n/t.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerDecisions, bootReady, expectFits, goKey, homeAfter, homeSettled, newCareer, openCompetitions, openSection, runStarted, savedPhase, showSummary, standsIntoEleven, throughSummary } from './flow.ts'

const SEED = 'e2e-1'
const RUN_MS = 600_000
const FRAME = '[data-testid="match-frame"]'
const fill = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(p[k]))
/** a copy key the app has not yet added. */
const text = (k: string) => (en as Record<string, string>)[k]
const stop = (page: Page) => page.getByTestId('simulate-stop')
const card = (page: Page) => page.getByTestId('card-next-games')
const showStop = (page: Page) => stop(page).evaluate((el) => el.scrollIntoView({ block: 'center' }))

type Venue = 'home' | 'away' | 'neutral'
type Size = { width: number; height: number }
const SIZES: Record<'phone' | 'tablet', readonly Size[]> = {
  phone: [{ width: 360, height: 780 }],
  tablet: [{ width: 1200, height: 673 }, { width: 1280, height: 800 }],
}
/** UI-941's name keys also at the MatePad in portrait, the third of the house sizes (devices.ts). */
const KEY_SIZES: Record<'phone' | 'tablet', readonly Size[]> = { phone: SIZES.phone, tablet: [...SIZES.tablet, MATEPAD_PORTRAIT.viewport] }

/** the venue's copy on the stop line. */
const venueText = (venue: Venue): string => venue === 'neutral'
  ? text('home.stopped.venue.neutral')
  : en[venue === 'home' ? 'home.stopped.venue.home' : 'home.stopped.venue.away']

/** the text of a teletext page's rows whose key starts with `prefix`, joined per item (a headline wraps over several rows). */
async function rowTexts(page: Page, prefix: string, testId: string): Promise<Map<string, string>> {
  // a tap on page 100 writes the rows still to come at once; at the corner, since on a page already written a tap on a clone's name
  // opens his card, and one stood in the middle of matchday 4's page
  if (testId === 'tt-100') await page.getByTestId('tt-100').getByTestId('tt-scroll').tap({ position: { x: 4, y: 4 } })
  const rows = await page.getByTestId(testId).locator('.sr-only p').evaluateAll((els) => els.map((e) => ({ key: e.getAttribute('data-row'), text: e.textContent ?? '' })))
  const out = new Map<string, string>()
  for (const r of rows) {
    if (!r.key?.startsWith(prefix)) continue
    const item = r.key.replace(/:\d+$/, '')
    out.set(item, `${out.get(item) ?? ''} ${r.text}`.trim())
  }
  return out
}

/** Start → the first coach → Draw all → the suggested club → Start career → Auto-complete → Home, returning the club's id. */
async function toHome(page: Page): Promise<number> {
  await page.goto(`/?seed=${SEED}&pace=40`)
  await bootReady(page)
  await newCareer(page)
  await page.locator('[data-testid^="row-coach-"]').first().tap()
  await page.getByTestId('btn-choose-coach').tap()
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
  await page.getByTestId('btn-draw-world').tap()
  await page.getByTestId('btn-tt-continue').tap()
  await page.getByTestId('btn-draw-all').tap()
  const selected = page.locator('[data-testid^="row-club-"][aria-pressed="true"]')
  await expect(selected).toHaveCount(1)
  const id = Number((await selected.getAttribute('data-testid'))!.replace('row-club-', ''))
  await page.getByTestId('btn-start-career').tap()
  await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await page.getByTestId('btn-auto-complete').tap()
  await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  await homeSettled(page, 60_000)
  return id
}

/** Next decision until it lands on a pre-match. */
async function nextDecision(page: Page): Promise<void> {
  await page.getByTestId('btn-simulate').tap()
  await page.getByTestId('btn-simulate-next-decision').tap()
  await runStarted(page)
}

/** Tables › Fixtures, Simulate to here on matchday `md`, each decision answered and the run resumed, until Home reads it. */
async function simulateToMatchday(page: Page, md: number): Promise<void> {
  const fixtures = page.getByTestId('league-fixtures')
  const run = async () => {
    await page.getByTestId('tab-league').tap()
    await expect(page.getByTestId('screen-league')).toBeVisible()
    // on a cup day Competitions opens on the cup; the fixtures are under Leagues
    await openSection(page, 'leagues')
    await page.getByTestId('tab-league-fixtures').tap()
    await expect(fixtures).toBeVisible()
    for (let m = Number(await fixtures.getAttribute('data-matchday')); m !== md; ) {
      const next = m + (m < md ? 1 : -1)
      await page.getByTestId(m < md ? 'btn-matchday-next' : 'btn-matchday-previous').tap()
      await expect(fixtures).toHaveAttribute('data-matchday', String(next))
      m = next
    }
    await page.getByTestId('btn-simulate-here').tap()
    await page.getByTestId('btn-simulate-matchday').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
  }
  // 40 runs, as flow.ts's simulateToMatchday; e2e-1's summer window stops for a bid on most of its days
  for (let n = 0; n < 40; n++) {
    await run()
    await homeAfter(page, 600_000)
    await expect(stop(page)).toBeVisible()
    if (await stop(page).getAttribute('data-reason') === 'target-reached') break
    await answerDecisions(page)
    await homeSettled(page, 60_000)
  }
  await expect(stop(page)).toHaveAttribute('data-reason', 'target-reached')
  await expect(page.getByTestId('home-phase')).toContainText(`Matchday ${md}`)
}

/** the Home before league matchday `md`, through Simulate to here when the career is not there. */
async function toSunday(page: Page, md: number): Promise<void> {
  await expect(page.getByTestId('screen-home')).toBeVisible()
  const phase = page.getByTestId('home-phase')
  if (!(await phase.innerText()).includes(`Matchday ${md}`)) await simulateToMatchday(page, md)
  await expect(phase).toContainText(`Matchday ${md}`)
}

/** Home on the cup day of `date` in season 1, playing the league matchday of that date when the career is not there yet. */
async function toCupDay(page: Page, date: number): Promise<void> {
  const phase = page.getByTestId('home-phase')
  const dateText = formatDate(cupDate(1, date))
  const line = await phase.innerText()
  if (line.includes(en['phase.cup-day']) && line.includes(dateText)) return
  await toSunday(page, date)
  await goKey(page, 'play-matchday').tap()
  await expect(page.getByTestId('screen-pre-match')).toBeVisible({ timeout: RUN_MS })
  await page.getByTestId('btn-result-only').tap()
  await throughSummary(page, RUN_MS)
  await homeSettled(page, 60_000)
  await expect(phase).toContainText(en['phase.cup-day'])
  await expect(phase).toContainText(dateText)
}

/** the user's cup tie on the Next games card's entry `next-cup-<date>`. */
async function cupTie(page: Page, clubId: number, date = 3): Promise<{ opponentId: number; opponentName: string; venue: Venue; cup: string; stage: string; round: string; kind: string; stageId: string }> {
  const e = card(page).getByTestId(`next-cup-${date}`)
  await expect(e).toBeVisible()
  const homeId = Number(await e.getAttribute('data-home')), awayId = Number(await e.getAttribute('data-away'))
  const userHome = homeId === clubId
  const opponentId = userHome ? awayId : homeId
  const notes = await e.locator('.friendly-side small').allTextContents()
  const venue: Venue = notes.includes(en['next-games.you-neutral']) ? 'neutral' : userHome ? 'home' : 'away'
  const opponentName = (await e.getByTestId(userHome ? 'friendly-away' : 'friendly-home').textContent())!
  const comp = e.getByTestId('comp-label')
  const cup = (await comp.getByTestId('comp-name').textContent())!
  const round = (await comp.getByTestId('comp-round').textContent())!
  const kind = (await comp.getAttribute('data-kind'))!
  const stageKey = (Object.keys(en) as (keyof typeof en)[]).find((k) => k.startsWith('comp.stage.') && en[k] === round)!
  const stage = en[stageKey.replace('comp.stage.', 'cups.match.') as keyof typeof en]
  return { opponentId, opponentName, venue, cup, stage, round, kind, stageId: stageKey.replace('comp.stage.', '') }
}

/** Watch on the pre-match plays the match to its end at 8×, each stop answered and noted, until `resultId` shows. */
async function watchToEnd(page: Page, resultId: string, whileOpen?: (page: Page) => Promise<void> | void): Promise<{ minute: number; home: number; away: number; causes: string[]; opened: number }> {
  const sheet = page.getByTestId('stop-sheet')
  const result = page.getByTestId(resultId)
  const frame = page.frameLocator(FRAME)
  await goKey(page, 'watch').tap()
  await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
  await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: 30_000 })
  await page.evaluate(() => {
    const w = window as unknown as { __watch: { minute: number; home: number; away: number; opened: number } }
    const state = { minute: 0, home: 0, away: 0, opened: document.querySelector('[data-testid="screen-match-chronicle"]') ? 1 : 0 }
    w.__watch = state
    const read = () => {
      const m = document.querySelector<HTMLElement>('[data-testid="match-minute"]')
      const s = document.querySelector<HTMLElement>('[data-testid="match-score"]')
      if (m) state.minute = Number(m.dataset.minute ?? state.minute)
      if (s) { state.home = Number(s.dataset.home ?? state.home); state.away = Number(s.dataset.away ?? state.away) }
    }
    read()
    new MutationObserver(read).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-minute', 'data-plus', 'data-home', 'data-away'] })
    let present = !!document.querySelector('[data-testid="screen-match-chronicle"]')
    new MutationObserver(() => {
      const now = !!document.querySelector('[data-testid="screen-match-chronicle"]')
      if (now && !present) state.opened++
      present = now
    }).observe(document.body, { subtree: true, childList: true })
  })
  await whileOpen?.(page)
  const causes: string[] = []
  const eight = frame.locator('#speed button[data-v="8"]')
  for (;;) {
    await expect(sheet.or(result).or(page.getByTestId('match-minute')).first()).toBeVisible({ timeout: RUN_MS })
    if (await result.isVisible()) break
    if (await sheet.isVisible()) {
      await expect(sheet).toHaveAttribute('aria-busy', 'false')
      causes.push((await sheet.getAttribute('data-cause')) ?? '')
      if (await sheet.getAttribute('data-waits') === 'true') {
        const bench = sheet.locator('[data-place="bench"]:enabled').first()
        if (await bench.count()) {
          await bench.tap()
          await sheet.getByTestId('btn-substitute').tap()
        } else await sheet.getByTestId('btn-play-short').tap()
        await expect(sheet).toHaveAttribute('data-waits', 'false')
      }
      await sheet.getByTestId('btn-stop-resume').tap()
      await expect(sheet).toHaveCount(0)
      await expect(frame.locator('#stop')).toHaveAttribute('aria-pressed', 'false')
      continue
    }
    if (!(await eight.evaluate((b) => b.classList.contains('on')).catch(() => true))) await eight.tap({ timeout: 2_000 }).catch(() => {})
    await page.waitForTimeout(300)
  }
  const last = await page.evaluate(() => (window as unknown as { __watch: { minute: number; home: number; away: number; opened: number } }).__watch)
  return { minute: last.minute, home: last.home, away: last.away, causes, opened: last.opened }
}

/** a league matchday's summary and its round hold no cup match. */
async function expectNoCup(page: Page): Promise<void> {
  for (const id of ['result-cup-block', 'btn-cup-report', 'round-cups', 'cup-result']) await expect(page.getByTestId(id)).toHaveCount(0)
}

/** each size of the device: two frames, the scope's fit, then each view's screenshot; the device's viewport back after. */
async function atSizes(page: Page, info: TestInfo, deviceName: 'phone' | 'tablet', restore: Size, scope: string, shots: [string, (() => Promise<void> | void)?][]): Promise<void> {
  const frames = () => page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  for (const size of SIZES[deviceName]) {
    await page.setViewportSize(size)
    await frames()
    await expectFits(page, scope)
    for (const [name, show] of shots) {
      if (show) { await show(); await frames() }
      await shot(page, info, `${name}-${size.width}x${size.height}`)
    }
  }
  await page.setViewportSize(restore)
  await frames()
}

/** A screenshot of the viewport, kept with the test's output and copied to FR_SHOTS when it is set. */
async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  const file = info.outputPath(`${name}.png`)
  await page.screenshot({ path: file })
  const dir = process.env.FR_SHOTS
  if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}.png`)) }
}

/** the name keys in a scope. */
const keysIn = (scope: Locator): Locator => scope.locator('[data-testid="name-key"]')

/** every visible name key is inline and at least 44×44 px, not cut, its text inside the page and its key, with no sideways scroll. */
async function expectNameKeys(scope: Locator): Promise<void> {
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
      for (const v of [pad.paddingTop, pad.paddingBottom]) {
        if (!Number.isInteger(parseFloat(v))) bad.push(`${name}: padding ${v}, its text moves off the line`)
      }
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
      if (bottom - top < 44 - 0.5 || right - left < 44 - 0.5) {
        bad.push(`${name}: cut to ${(right - left).toFixed(1)}×${(bottom - top).toFixed(1)} px`)
      }
      const range = document.createRange()
      range.selectNodeContents(el)
      const text = range.getBoundingClientRect()
      if (text.left < -0.5 || text.right > width + 0.5) {
        bad.push(`${name}: text outside the page (${text.left.toFixed(1)}..${text.right.toFixed(1)} of ${width})`)
      }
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

/** the centre of a key's text on its first line, after scrolling the key to the centre of the screen. A name in a line of the
 *  commentary may wrap between its words ("William / TUL-1" at 360 px), and the centre of the rectangle around both lines then falls
 *  between them, off the key. */
async function textCentre(key: Locator): Promise<{ x: number; y: number }> {
  await key.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }))
  return key.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const r = [...range.getClientRects()].find((q) => q.width > 0) ?? range.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })
}

/** taps a key at the centre of its text, opens its card, closes it and expects focus back on the key. */
async function openAndClose(page: Page, key: Locator): Promise<void> {
  const clone = (await key.getAttribute('data-clone')) ?? ''
  expect(clone, 'a key names a clone').not.toBe('')
  const at = await textCentre(key)
  await page.touchscreen.tap(at.x, at.y)
  const card = page.getByTestId('dialog-card')
  await expect(card).toHaveAttribute('data-clone', clone)
  await page.getByTestId('btn-card-close').tap()
  await expect(card).toHaveCount(0)
  await expect(key).toBeFocused()
}

/** each size of the device: the scope's name keys, its start in view and a screenshot, then the device's viewport back. */
async function keysAtSizes(page: Page, info: TestInfo, deviceName: 'phone' | 'tablet', restore: Size, scope: Locator, name: string): Promise<void> {
  const frames = () => page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  for (const size of KEY_SIZES[deviceName]) {
    await page.setViewportSize(size)
    await frames()
    await test.step(`${name} keys at ${size.width}x${size.height}`, () => expectNameKeys(scope))
    await scope.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await shot(page, info, `${name}-${size.width}x${size.height}`)
  }
  await page.setViewportSize(restore)
  await frames()
}

for (const [deviceName, device] of [['phone', PHONE], ['tablet', MATEPAD_LANDSCAPE]] as const) {
  test.describe(`the cup day on the ${deviceName}`, () => {
    let page: Page
    let clubId = 0
    let oldLead = ''
    let cupLead = ''

    test.beforeAll(async ({ browser }) => {
      test.setTimeout(600_000)
      page = await browser.newPage(device)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      clubId = await toHome(page)
      await simulateToMatchday(page, 3)
      await expect(page.getByTestId('home-news')).toHaveAttribute('data-issue', 'm2', { timeout: 60_000 })   // the page of the run's last matchday, not of the day before it
      oldLead = [...(await rowTexts(page, 'hl:lead:', 'tt-100')).values()].join(' ')
    })
    test.afterAll(async () => { await page.close() })

    test(`UI-937: before matchday 3 Next decision stops before the league match, its stop line adding the cup match, then before the cup match on its day (${deviceName})`, async ({}, info) => {
      test.setTimeout(1_200_000)
      await toSunday(page, 3)
      const tie = await cupTie(page, clubId)
      const dateText = formatDate(cupDate(1, 3))
      await nextDecision(page)
      await expect(page.getByTestId('screen-pre-match')).toBeVisible({ timeout: RUN_MS })
      await expect(page.getByTestId('prematch')).toHaveAttribute('data-matchday', '3')
      await expect(page.getByTestId('prematch')).toHaveAttribute('data-cup', '')
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      const cupSentence = fill(en['home.stopped.cup'], {
        cup: tie.cup, stage: tie.stage, club: tie.opponentName,
        venue: en[`home.stopped.cup-venue.${tie.venue}`], date: dateText,
      })
      await expect(stop(page)).toContainText(cupSentence)
      await goKey(page, 'play-matchday').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      await page.getByTestId('btn-result-only').tap()
      await throughSummary(page, RUN_MS)
      await homeSettled(page, 60_000)
      const phase = page.getByTestId('home-phase')
      await expect(phase).toContainText(en['phase.cup-day'])
      await expect(phase).toContainText(dateText)
      await nextDecision(page)
      await expect(page.getByTestId('screen-pre-match')).toBeVisible({ timeout: RUN_MS })
      const pm = page.getByTestId('prematch')
      await expect(pm).toHaveAttribute('data-cup', '3')
      await expect(pm).toHaveAttribute('data-ready', 'true')
      await expect(page.getByTestId('prematch-opponent')).toHaveAttribute('data-club', String(tie.opponentId))
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await expect(phase).toContainText(en['phase.cup-day'])
      await expect(phase).toContainText(dateText)
      await expect(card(page).locator('.next-game').first()).toHaveAttribute('data-testid', 'next-cup-3')
      await expect(stop(page)).toHaveAttribute('data-reason', 'match')
      const cupMatch = fill(text('home.stopped.cup-match'), { cup: tie.cup, stage: tie.stage, date: dateText })
      await expect(stop(page)).toHaveText(fill(en['home.stopped.match-at'], {
        venue: venueText(tie.venue), club: tie.opponentName, competition: cupMatch,
      }))
      await atSizes(page, info, deviceName, device.viewport, '[data-testid="simulate-stop"]', [[`stop-cup-day-${deviceName}`, () => showStop(page)]])
    })

    test(`UI-930: the Home of the cup day names the cup match in its phase line, page 100, Next games, the CUP row, the starters and the sixth tab (${deviceName})`, async ({}, info) => {
      test.setTimeout(300_000)
      await toCupDay(page, 3)
      const tie = await cupTie(page, clubId)
      const dateText = formatDate(cupDate(1, 3))
      const phase = page.getByTestId('home-phase')
      await expect(phase).toContainText(en['phase.cup-day'])
      await expect(phase).toContainText(dateText)
      const news = page.getByTestId('tt-100')
      const kickoffCup = text('news.kickoff-cup')
      await expect(news).toContainText(kickoffCup.toUpperCase())
      await expect(news).toContainText(tie.cup.toUpperCase())
      await expect(news).toContainText(tie.opponentName)
      await expect(news).not.toContainText('KICK-OFF · MATCHDAY')
      const entries = card(page).locator('.next-game')
      expect(await entries.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).toEqual([
        'next-cup-3', 'next-league-4', 'next-league-5', 'next-league-6',
      ])
      await expect(card(page).getByTestId('next-cup-3').getByTestId('friendly-when')).toHaveText(`${dateText} · ${en['friendlies.today']}`)
      await expect(page.getByTestId('home-next-cup-text')).toHaveCount(0)
      await expect(page.getByTestId('home-next-cup').getByTestId('home-next-cup-label')).toBeVisible()
      const starters = page.getByTestId('home-starters')
      await expect(starters).toBeVisible({ timeout: 60_000 })
      if (await starters.getByText(en['home.starters-auto']).count()) {
        await expect(starters.getByText(en['home.starters-auto'])).toBeVisible()
      } else {
        const rows = starters.locator('[data-testid^="starter-"]')
        await expect(rows).toHaveCount(11)
        for (const row of await rows.all()) await expect(row).toHaveAttribute('data-condition', /^\d+$/)
      }
      const tab = page.getByTestId('tab-continue')
      await expect(tab).toHaveAttribute('data-action', 'play-cup-day')
      await expect(tab).toHaveAttribute('data-opens', 'pre-match')
      await expect(tab).toHaveAttribute('data-hold', '')
      await expect(tab).toHaveText(en['tab.play'])
      await tab.tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      await expect(page.getByTestId('prematch')).toHaveAttribute('data-cup', '3')
      await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true')
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await atSizes(page, info, deviceName, device.viewport, '[data-testid="home-side"]', [
        [`home-top-${deviceName}`, () => page.evaluate(() => window.scrollTo(0, 0))],
        [`next-games-${deviceName}`, () => card(page).scrollIntoViewIfNeeded()],
        [`home-facts-${deviceName}`, () => page.getByTestId('home-facts').scrollIntoViewIfNeeded()],
      ])
    })

    test(`UI-940: on the cup day page 100 leads with the match of the day, and the next issue's headline is back on the next matchday (${deviceName})`, async ({}, info) => {
      test.setTimeout(300_000)
      await toCupDay(page, 3)
      const tie = await cupTie(page, clubId)
      const news = page.getByTestId('tt-100')
      const pageRows = async () => (await news.locator('.sr-only p').allTextContents()).join(' ')
      expect(oldLead, 'the old lead read before matchday 3').not.toBe('')
      expect(await pageRows(), 'the old headline is nowhere on page 100').not.toContain(oldLead)
      const leads = await rowTexts(page, 'hl:lead:', 'tt-100')
      expect(leads.size, 'one headline').toBe(1)
      const lead = [...leads.values()][0]
      const entry = card(page).getByTestId('next-cup-3')
      const sides = await entry.locator('.friendly-name [data-club]').evaluateAll((els) => els.map((e) => ({ club: Number(e.getAttribute('data-club')), name: (e.textContent ?? '').trim() })))
      const ownName = sides.find((s) => s.club === clubId)?.name ?? ''
      expect(ownName, 'the user\'s club name').not.toBe('')
      const ground = tie.venue === 'neutral' ? 'on neutral ground' : tie.venue === 'home' ? 'at home' : 'away'
      expect(lead).toContain(ownName)
      expect(lead).toContain(tie.opponentName)
      expect(lead).toContain(ground)
      cupLead = lead
      const stands = await rowTexts(page, 'sf:lead:', 'tt-100')
      expect(stands.size, 'one standfirst').toBe(1)
      const stand = [...stands.values()][0]
      expect(stand).toContain(tie.cup)
      expect(stand).toContain('today')
      await expect(news.locator('.sr-only p[data-row="masthead"]')).toHaveCount(1)
      await expect(news).toContainText(fill(en['news.result'], { matchday: 3 }).toUpperCase())
      await expect(news).toContainText(en['news.kickoff-cup'].toUpperCase())
      // the lead's rows fit the page's 40 columns at each size, and the page has no sideways scroll; the panel grows with its rows
      const leadTexts = (await news.locator('.sr-only p[data-row^="hl:lead:cup-day"], .sr-only p[data-row^="sf:lead:cup-day"]').allTextContents()).map((x) => x.trim())
      for (const size of SIZES[deviceName]) {
        await page.setViewportSize(size)
        await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
        const fit = await news.evaluate((el, texts) => {
          const grid = el.querySelector<HTMLElement>('.tt-grid')!
          const lines = [...grid.querySelectorAll<HTMLElement>('.tt-row-line')].filter((l) => texts.includes((l.textContent ?? '').trim()))
          const html = document.documentElement
          return { found: lines.length, cut: lines.filter((l) => l.scrollWidth > grid.clientWidth + 1).map((l) => l.textContent), sideways: html.scrollWidth > html.clientWidth }
        }, leadTexts)
        expect(fit, `the lead's rows at ${size.width}×${size.height}`).toEqual({ found: leadTexts.length, cut: [], sideways: false })
        await page.evaluate(() => window.scrollTo(0, 0))
        await shot(page, info, `news-lead-${deviceName}-${size.width}x${size.height}`)
      }
      await page.setViewportSize(device.viewport)
      await page.getByTestId('btn-open-archive').tap()
      await expect(page.getByTestId('screen-newspaper-archive')).toBeVisible()
      const latest = page.locator('[data-testid^="archive-issue-1-"]').first()
      await expect(latest).toBeVisible()
      await latest.tap()
      await expect(page.getByTestId('screen-newspaper-issue')).toBeVisible()
      const archived = await rowTexts(page, 'hl:lead:', 'tt-141')
      expect([...archived.values()].join(' ')).toBe(oldLead)
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-newspaper-archive')).toBeVisible()
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
    })

    test(`UI-931: the cup match's pre-match on the cup day: heading, cup label and where, both sides' place, form, eleven, bench and out, the referee key, Watch and Result only, and Squad and Tactics over it (${deviceName})`, async ({}, info) => {
      test.setTimeout(300_000)
      await toCupDay(page, 3)
      const division = (await page.getByTestId('home-league').innerText()).trim()
      const tie = await cupTie(page, clubId)
      const dateText = formatDate(cupDate(1, 3))
      await goKey(page, 'play-cup-day').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      const pm = page.getByTestId('prematch')
      await expect(pm).toHaveAttribute('data-ready', 'true')
      await expect(pm).toHaveAttribute('data-matchday', '3')
      const heading = page.getByTestId('screen-pre-match').getByRole('heading', { level: 1 })
      await expect(heading).toHaveText(en['phase.cup-day'])
      await expect(heading).not.toHaveText(/matchday/i)
      await expect(page.getByTestId('prematch-label')).toContainText(tie.cup)
      // the heading is printed in capitals, its text is the club's name
      const ownName = (await page.getByTestId('prematch-own').locator('h2').textContent())!.trim()
      const opponentName = (await page.getByTestId('prematch-opponent').locator('h2').textContent())!.trim()
      const where = tie.venue === 'neutral'
        ? fill(text('prematch.where-cup-neutral'), { cup: tie.cup, date: dateText })
        : fill(text('prematch.where-cup'), { cup: tie.cup, date: dateText, club: tie.venue === 'away' ? opponentName : ownName })
      await expect(page.getByTestId('prematch-where')).toHaveText(where)
      await expect(page.getByTestId('prematch-where')).not.toHaveText(/matchday/i)
      for (const s of ['own', 'opponent'] as const) {
        const side = page.getByTestId(`prematch-${s}`)
        await expect(side.getByTestId('prematch-eleven').getByTestId('prematch-player')).toHaveCount(11)
        expect(await side.getByTestId('prematch-bench').getByTestId('prematch-player').count()).toBeGreaterThanOrEqual(1)
        await expect(side.getByTestId('prematch-manager')).not.toBeEmpty()
        const place = side.getByTestId('prematch-place')
        await expect(place).toHaveText(/^\d+\. in .+ · \d+ pts$/)
        if (s === 'own') await expect(place).toContainText(division)
        await expect(side.getByTestId('prematch-last')).toHaveAttribute('data-last', /^[WDL]{3}$/)
        await expect(side.getByTestId('prematch-out').or(side.getByTestId('prematch-out-none'))).toBeVisible()
      }
      await expect(page.getByTestId('prematch-referee').locator('button')).toHaveCount(1)
      await expect(page.getByTestId('btn-result-only')).toBeEnabled()
      await expect(goKey(page, 'watch')).toBeEnabled()
      await page.getByTestId('btn-prematch-squad').tap()
      await expect(page.getByTestId('screen-squad')).toBeVisible()
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      await expect(pm).toHaveAttribute('data-cup', '3')
      await page.getByTestId('btn-prematch-tactics').tap()
      await expect(page.getByTestId('screen-tactics')).toBeVisible()
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      await expect(pm).toHaveAttribute('data-cup', '3')
      const ownOut = page.getByTestId('prematch-own').getByTestId('prematch-out').or(page.getByTestId('prematch-own').getByTestId('prematch-out-none'))
      await atSizes(page, info, deviceName, device.viewport, '[data-testid="prematch"]', [
        [`prematch-cup-top-${deviceName}`, () => page.evaluate(() => window.scrollTo(0, 0))],
        [`prematch-cup-out-${deviceName}`, () => ownOut.scrollIntoViewIfNeeded()],
      ])
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
    })

    test(`UI-932: a stands clone put in the eleven from Squad plays the cup match and is rated there, and the eleven stands on matchday 4 (${deviceName})`, async () => {
      test.setTimeout(1_200_000)
      await toCupDay(page, 3)
      // the cup Home's CUP row names
      const cupLabel = page.getByTestId('home-next-cup-label')
      const cupName = (await cupLabel.getByTestId('comp-name').innerText()).trim()
      const cupKind = (await cupLabel.getAttribute('data-kind'))!
      await goKey(page, 'play-cup-day').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      const pm = page.getByTestId('prematch')
      await expect(pm).toHaveAttribute('data-ready', 'true')
      const { inId, outId } = await standsIntoEleven(page)
      const own = page.getByTestId('prematch-own')
      const eleven = own.getByTestId('prematch-eleven')
      await expect(eleven.locator(`[data-testid="prematch-player"][data-clone="${inId}"]`)).toHaveCount(1)
      await expect(eleven.locator(`[data-testid="prematch-player"][data-clone="${outId}"]`)).toHaveCount(0)
      const played = (await eleven.locator('[data-testid="prematch-player"]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-clone'))))).sort((a, b) => a - b)
      await page.getByTestId('btn-result-only').tap()
      await throughSummary(page, RUN_MS)
      await homeSettled(page, 60_000)
      await expect(page.getByTestId('home-phase')).toContainText('Matchday 4')
      // Competitions: the cup's group fixtures, the user's played row
      await page.getByTestId('tab-league').tap()
      const section = cupKind as 'national' | 'international'
      await openSection(page, section)
      if (await page.getByTestId('comp-select').isVisible()) {
        const sheet = await openCompetitions(page)
        const cups = sheet.getByTestId(`comp-group-${section}`).locator('[data-testid^="pick-cup-"]').filter({ hasText: cupName })
        await expect(cups).toHaveCount(1)
        await cups.tap()
        await expect(sheet).toBeHidden()
      } else {
        const cups = page.locator('[data-testid^="rail-cup-"]:visible').filter({ hasText: cupName })
        await expect(cups).toHaveCount(1)
        await cups.tap()
      }
      await page.getByTestId('tab-cup-fixtures').tap()
      const cupPane = page.getByTestId('league-cups')
      await expect(cupPane).toHaveAttribute('data-pane', 'fixtures')
      await expect(cupPane).toHaveAttribute('data-step', 'group')
      const ownRow = page.locator('[data-testid="cup-group-fixture"][data-own="true"]:not([data-score=""])')
      await expect(ownRow).toHaveCount(1)
      await ownRow.getByTestId('btn-open-report').tap()
      await expect(page.getByTestId('screen-played-match')).toBeVisible()
      await page.getByTestId('report-tab-ratings').tap()
      await expect(page.getByTestId('match-report')).toHaveAttribute('data-tab', 'ratings')
      const ratingIn = page.getByTestId(`rating-${inId}`)
      await expect(ratingIn).toHaveCount(1)
      await expect(ratingIn).toHaveAttribute('data-starter', 'true')
      await expect(page.getByTestId(`rating-${outId}`)).toHaveCount(0)
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-league')).toBeVisible()
      await page.getByTestId('tab-home').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await goKey(page, 'play-matchday').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      await expect(pm).toHaveAttribute('data-ready', 'true')
      await expect(pm).toHaveAttribute('data-matchday', '4')
      await expect(pm).toHaveAttribute('data-cup', '')
      const out = own.getByTestId('prematch-out')
      const outIds = (await out.count()) ? await out.locator('[data-testid="prematch-missing"]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-clone')))) : []
      const next = (await own.getByTestId('prematch-eleven').locator('[data-testid="prematch-player"]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-clone'))))).sort((a, b) => a - b)
      // the eleven carried over, less any clone out for the matchday (the engine fills his place)
      expect(next.filter((id) => played.includes(id))).toEqual(played.filter((id) => !outIds.includes(id)))
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
    })

    test(`UI-940: on matchday 4 page 100 leads with the new issue (${deviceName})`, async () => {
      test.setTimeout(300_000)
      await toSunday(page, 4)
      const news = page.getByTestId('tt-100')
      const leads = await rowTexts(page, 'hl:lead:', 'tt-100')
      expect(leads.size, 'one headline').toBe(1)
      const lead = [...leads.values()][0]
      expect(lead).not.toBe(oldLead)
      expect(lead).not.toBe(cupLead)
      expect([...leads.keys()].some((k) => k.startsWith('hl:lead:cup-day'))).toBe(false)
      await expect(news.locator('.sr-only p[data-row^="hl:lead:cup-day"]')).toHaveCount(0)
    })

    test(`UI-939: a league matchday watched to its end on a cup week opens its own summary with no cup match, and Continue twice lands on the cup day, the cup match first in Next games and the tab opening its pre-match (${deviceName})`, async () => {
      test.setTimeout(1_200_000)
      await toSunday(page, 5)
      await goKey(page, 'play-matchday').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible({ timeout: RUN_MS })
      await expect(page.getByTestId('prematch')).toHaveAttribute('data-cup', '')
      const run = await watchToEnd(page, 'screen-matchday-result')
      expect(run.minute, 'the league match played to its last minute').toBeGreaterThanOrEqual(90)
      expect(run.opened, 'only the league match page opened').toBe(1)
      const summary = page.getByTestId('screen-matchday-result')
      await expect(summary.locator('h1')).toHaveText(fill(en['result.title'], { matchday: 5 }))
      await expect(page.getByTestId('result-label')).toHaveAttribute('data-kind', 'league')
      await expect(page.getByTestId('result-own')).toHaveAttribute('data-score', `${run.home}-${run.away}`)
      await expect(page.getByTestId('result-score')).toHaveText(`${run.home}–${run.away}`)
      await expect(page.getByTestId('screen-match-chronicle')).toHaveCount(0)
      await expect(page.getByTestId('screen-cup-result')).toHaveCount(0)
      await page.getByTestId('btn-result-continue').tap()
      await expect(page.getByTestId('screen-round-results')).toBeVisible()
      await page.getByTestId('btn-results-continue').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await homeSettled(page, 60_000)
      const phase = page.getByTestId('home-phase')
      await expect(phase).toContainText(en['phase.cup-day'])
      await expect(phase).toContainText(formatDate(cupDate(1, 5)))
      const first = card(page).locator('.next-game').first()
      await expect(first).toHaveAttribute('data-testid', 'next-cup-5')
      await expect(first).toHaveAttribute('data-score', '')
      await expect(page.getByTestId('tab-continue')).toHaveAttribute('data-action', 'play-cup-day')
      await page.getByTestId('tab-continue').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      await expect(page.getByTestId('prematch')).toHaveAttribute('data-cup', '5')
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
    })

    test(`UI-934: the cup match watched to its end on the cup day of date 5 is titled as the cup's, stops at half-time, opens its own summary with the page's score, the cup and the date, then the cup's round and the Home on matchday 6 (${deviceName})`, async () => {
      test.setTimeout(1_200_000)
      await toCupDay(page, 5)
      const tie = await cupTie(page, clubId, 5)
      const dateText = formatDate(cupDate(1, 5))
      await goKey(page, 'play-cup-day').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      await expect(page.getByTestId('prematch')).toHaveAttribute('data-cup', '5')
      const run = await watchToEnd(page, 'screen-cup-result', async () => {
        await expect(page.getByTestId('screen-match-chronicle').locator('h1')).toHaveText(en['match.title-cup'])
        const comp = page.frameLocator(FRAME).getByTestId('match-comp')
        await expect(comp).toBeVisible({ timeout: 60_000 })
        await expect(comp).toContainText(tie.cup)
      })
      expect(run.opened, 'the match page opened once').toBe(1)
      expect(run.causes, 'the match stopped at half-time').toContain('half-time')
      await expect(page.getByTestId('screen-cup-result')).toBeVisible()
      await expect(page.getByTestId('result-own')).toHaveAttribute('data-score', `${run.home}-${run.away}`)
      await expect(page.getByTestId('result-score')).toHaveText(`${run.home}–${run.away}`)
      await expect(page.getByTestId('result-label')).toContainText(tie.cup)
      await expect(page.getByTestId('result-date')).toHaveText(dateText)
      await page.getByTestId('btn-result-continue').tap()
      await expect(page.getByTestId('screen-round-results')).toBeVisible()
      await expect(page.getByTestId('screen-round-results').locator('h1')).toHaveText(en['round.cups'])
      await page.getByTestId('btn-results-continue').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await homeSettled(page, 60_000)
      await expect(page.getByTestId('home-phase')).toContainText('Matchday 6')
    })

    test(`UI-935: on matchday 6 the league match's summary and its round hold no cup match, the attendance shows only at home, and Continue leads to the Home of the cup day (${deviceName})`, async ({}, info) => {
      test.setTimeout(600_000)
      await toSunday(page, 6)
      await goKey(page, 'play-matchday').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      await expect(page.getByTestId('prematch')).toHaveAttribute('data-cup', '')
      await page.getByTestId('btn-result-only').tap()
      const summary = page.getByTestId('screen-matchday-result')
      await expect(summary).toBeVisible({ timeout: RUN_MS })
      await expectNoCup(page)
      const own = page.getByTestId('result-own')
      await expect(own).toBeVisible({ timeout: RUN_MS })
      const attendance = page.getByTestId('result-attendance')
      if (await own.getAttribute('data-home') === String(clubId)) await expect(attendance).toBeVisible()
      else await expect(attendance).toHaveCount(0)
      await atSizes(page, info, deviceName, device.viewport, '[data-testid="screen-matchday-result"]', [[`league-summary-${deviceName}`, () => page.evaluate(() => window.scrollTo(0, 0))]])
      await page.getByTestId('btn-result-continue').tap()
      await expect(page.getByTestId('screen-round-results')).toBeVisible()
      await expect(page.getByTestId('round-fixture')).toHaveCount(10)
      await expectNoCup(page)
      await expect(page.getByTestId('btn-round-table')).toBeVisible()
      await atSizes(page, info, deviceName, device.viewport, '[data-testid="screen-round-results"]', [[`league-round-${deviceName}`, () => page.evaluate(() => window.scrollTo(0, 0))]])
      await page.getByTestId('btn-results-continue').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await homeSettled(page, 60_000)
      const phase = page.getByTestId('home-phase')
      await expect(phase).toContainText(en['phase.cup-day'])
      await expect(phase).toContainText(formatDate(cupDate(1, 6)))
    })

    test(`UI-933, UI-936: the league cup match of date 6 opens its own summary with its label, date and report, then the cup's round with the user's tie first and a tie's report, and Continue lands on matchday 7 (${deviceName})`, async ({}, info) => {
      test.setTimeout(600_000)
      await toCupDay(page, 6)
      const tie = await cupTie(page, clubId, 6)
      const dateText = formatDate(cupDate(1, 6))
      await goKey(page, 'play-cup-day').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      await expect(page.getByTestId('prematch')).toHaveAttribute('data-cup', '6')
      await page.getByTestId('btn-result-only').tap()
      const summary = page.getByTestId('screen-cup-result')
      await expect(summary).toBeVisible({ timeout: RUN_MS })
      const h1 = summary.locator('h1')
      await expect(h1).toHaveText(en['phase.cup-day'])
      await expect(h1).not.toHaveText(/matchday/i)
      const label = page.getByTestId('result-label')
      await expect(label).toHaveAttribute('data-kind', tie.kind)
      await expect(label.getByTestId('comp-name')).toHaveText(tie.cup)
      await expect(label.getByTestId('comp-round')).toHaveText(tie.round)
      await expect(page.getByTestId('result-date')).toHaveText(dateText)
      await expect(page.getByTestId('result-attendance')).toHaveCount(0)
      const neutral = page.getByTestId('result-neutral')
      if (tie.venue === 'neutral') await expect(neutral).toHaveText(en['cups.neutral'])
      else await expect(neutral).toHaveCount(0)
      const own = page.getByTestId('result-own')
      await expect(own).toHaveAttribute('data-score', /^\d+-\d+$/)
      const score = (await own.getAttribute('data-score'))!
      const [home, away] = score.split('-').map(Number)
      const ownHome = (await own.getAttribute('data-home'))!
      const ownAway = (await own.getAttribute('data-away'))!
      expect([ownHome, ownAway], 'the user\'s club plays the tie').toContain(String(clubId))
      await expect(page.getByTestId('result-score')).toHaveText(`${home}–${away}`)
      await expect(page.getByTestId('goal-row')).toHaveCount(home + away)
      const report = page.getByTestId('match-report')
      await expect(report).toHaveAttribute('data-tab', 'summary')
      await page.getByTestId('report-tab-ratings').tap()
      await expect(report).toHaveAttribute('data-tab', 'ratings')
      await expect(page.getByTestId('result-ratings')).toBeVisible()
      await page.getByTestId('report-tab-stats').tap()
      await expect(report).toHaveAttribute('data-tab', 'stats')
      await expect(page.getByTestId('report-stat')).toHaveCount(20, { timeout: 30_000 })
      await page.getByTestId('report-tab-commentary').tap()
      await expect(report).toHaveAttribute('data-tab', 'commentary')
      await expect(page.getByTestId('report-line').first()).toBeVisible({ timeout: 30_000 })
      await showSummary(page)   // from 900 px the summary stands on the left with no key
      await expect(page.getByTestId('goal-row')).toHaveCount(home + away)
      await atSizes(page, info, deviceName, device.viewport, '[data-testid="screen-cup-result"]', [[`cup-result-${deviceName}`, () => page.evaluate(() => window.scrollTo(0, 0))]])
      await page.getByTestId('btn-result-continue').tap()
      await expect(page.getByTestId('screen-round-results')).toBeVisible()
      await expect(page.getByTestId('screen-round-results').locator('h1')).toHaveText(en['round.cups'])
      await expect(page.getByTestId('round-date')).toHaveText(dateText)
      const cups = page.getByTestId('round-cup')
      await expect(cups).toHaveCount(1)
      const cup = cups.first()
      await expect(cup).toHaveAttribute('data-stage', tie.stageId)
      await expect(cup.getByTestId('round-cup-label')).toContainText(tie.cup)
      const rows = cup.getByTestId('cup-result')
      const first = rows.first()
      await expect(first).toHaveAttribute('data-own', 'true')
      await expect(first).toHaveAttribute('data-home', ownHome)
      await expect(first).toHaveAttribute('data-away', ownAway)
      await expect(first).toHaveAttribute('data-score', score)
      await expect(page.locator('[data-testid="cup-result"][data-own="true"]')).toHaveCount(1)
      expect(await rows.count(), 'more than one tie').toBeGreaterThan(1)
      const ids = await rows.evaluateAll((els) => els.flatMap((e) => [e.getAttribute('data-home'), e.getAttribute('data-away')]))
      expect(new Set(ids).size, 'each club once').toBe(ids.length)
      await expect(page.getByTestId('round-fixture')).toHaveCount(0)
      await expect(page.getByTestId('btn-round-table')).toHaveCount(0)
      await atSizes(page, info, deviceName, device.viewport, '[data-testid="screen-round-results"]', [[`cup-round-${deviceName}`, () => page.evaluate(() => window.scrollTo(0, 0))]])
      const second = rows.nth(1)
      const secondScore = (await second.getAttribute('data-score'))!
      await second.getByTestId('btn-open-report').tap()
      await expect(page.getByTestId('screen-played-match')).toBeVisible()
      await expect(page.getByTestId('result-own')).toHaveAttribute('data-score', secondScore, { timeout: 30_000 })
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-round-results')).toBeVisible()
      await page.getByTestId('btn-results-continue').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await homeSettled(page, 60_000)
      await expect(page.getByTestId('home-phase')).toContainText('Matchday 7')
    })

    test(`UI-935: after the cup match of date 6, Home's Result key on matchday 7 opens matchday 6's summary with no cup match, and Continue twice returns to the Home (${deviceName})`, async () => {
      test.setTimeout(300_000)
      await toSunday(page, 7)
      const key = page.getByTestId('btn-open-result')
      await expect(key).toBeVisible({ timeout: 60_000 })
      await key.tap()
      const summary = page.getByTestId('screen-matchday-result')
      await expect(summary).toBeVisible()
      await expect(summary.locator('h1')).toHaveText(fill(en['result.title'], { matchday: 6 }))
      await expect(page.getByTestId('result-own')).toBeVisible({ timeout: RUN_MS })
      await expectNoCup(page)
      await page.getByTestId('btn-result-continue').tap()
      await expect(page.getByTestId('round-fixture')).toHaveCount(10)
      await expectNoCup(page)
      await page.getByTestId('btn-results-continue').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
    })

    test(`UI-937: from the cup day Tables › Fixtures Simulate to here plays the cup match and goes on to the matchday asked (${deviceName})`, async () => {
      test.setTimeout(1_200_000)
      await toCupDay(page, 8)
      await simulateToMatchday(page, 10)
      await expect(page.getByTestId('home-phase')).toContainText('Matchday 10')
      await expect(card(page).locator('.next-game').first()).toHaveAttribute('data-testid', 'next-league-10')
      await expect(card(page).getByTestId('next-cup-8')).toHaveCount(0)
    })

    test(`UI-938: a career left on the cup day is listed by its date, opens on the day, and the referee's card dates the cup match (${deviceName})`, async ({}, info) => {
      test.setTimeout(1_200_000)
      await toCupDay(page, 10)
      const dateText = formatDate(cupDate(1, 10))
      await expect.poll(() => savedPhase(page), { timeout: 60_000 }).toBe('1:cup-day:10')
      const starters = page.getByTestId('home-starters')
      await expect(starters).toBeVisible({ timeout: 60_000 })
      const rows = starters.locator('[data-testid^="starter-"]')
      await expect(rows).toHaveCount(11)
      const eleven = await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))
      const accept = (d: { accept(): Promise<void> }) => { void d.accept() }
      page.on('dialog', accept)
      await page.reload()
      page.off('dialog', accept)
      await bootReady(page)
      await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 30_000 })
      const row = page.locator('[data-testid^="career-row-"]').first()
      const rowId = (await row.getAttribute('data-testid'))!
      const id = rowId.replace('career-row-', '')
      await expect(row.getByTestId('career-phase')).toHaveText(`${fill(en['home.season-text'], { season: 1 })} · ${en['phase.cup-day']}`)
      await expect(row.getByTestId('career-date')).toHaveText(dateText)
      await atSizes(page, info, deviceName, device.viewport, `[data-testid="${rowId}"]`, [
        [`start-cup-day-${deviceName}`, () => page.evaluate(() => window.scrollTo(0, 0))],
      ])
      await page.getByTestId(`btn-resume-${id}`).tap()
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
      await homeSettled(page, 60_000)
      const phase = page.getByTestId('home-phase')
      await expect(phase).toContainText(en['phase.cup-day'])
      await expect(phase).toContainText(dateText)
      const again = page.getByTestId('home-starters')
      await expect(again).toBeVisible({ timeout: 60_000 })
      const againRows = again.locator('[data-testid^="starter-"]')
      await expect(againRows).toHaveCount(11)
      expect(await againRows.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).toEqual(eleven)
      await expect(card(page).locator('.next-game').first()).toHaveAttribute('data-testid', 'next-cup-10')
      await expect(page.getByTestId('tab-continue')).toHaveAttribute('data-action', 'play-cup-day')
      const tie = await cupTie(page, clubId, 10)
      await goKey(page, 'play-cup-day').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      await expect(page.getByTestId('prematch')).toHaveAttribute('data-cup', '10')
      await page.getByTestId('btn-result-only').tap()
      const summary = page.getByTestId('screen-cup-result')
      await expect(summary).toBeVisible({ timeout: RUN_MS })
      const own = page.getByTestId('result-own')
      await expect(own).toHaveAttribute('data-score', /^\d+-\d+$/)
      const home = (await own.getAttribute('data-home'))!
      const away = (await own.getAttribute('data-away'))!
      await page.getByTestId('result-referee').getByTestId('referee-key').tap()
      const person = page.getByTestId('dialog-referee')
      await expect(person).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
      const match = person.locator(`[data-testid="referee-card-match"][data-home="${home}"][data-away="${away}"]`)
      await expect(match).toHaveCount(1)
      await expect(match).toContainText(tie.cup)
      await expect(match).toContainText(dateText)
      await expect(match).not.toContainText(/matchday/i)
      await atSizes(page, info, deviceName, device.viewport, '[data-testid="dialog-referee"]', [
        [`referee-card-cup-${deviceName}`, () => page.evaluate(() => window.scrollTo(0, 0))],
      ])
      await page.getByTestId('btn-close-person').tap()
      await expect(person).toHaveCount(0)
    })

    test(`UI-941: the cup match's own summary, its Ratings and Commentary and a tie's report from the cup's round name each clone and each manager with the key to his card (${deviceName})`, async ({}, info) => {
      test.setTimeout(1_200_000)
      const screen = page.getByTestId('screen-cup-result')
      if (await page.getByTestId('dialog-referee').isVisible()) await page.getByTestId('btn-close-person').tap()
      if (!(await screen.isVisible())) {
        await toCupDay(page, 10)
        await goKey(page, 'play-cup-day').tap()
        await expect(page.getByTestId('screen-pre-match')).toBeVisible()
        await page.getByTestId('btn-result-only').tap()
        await expect(screen).toBeVisible({ timeout: RUN_MS })
      }
      const report = page.getByTestId('match-report')
      await showSummary(page)
      const summary = page.getByTestId('summary')
      if (await summary.getByTestId('goal-row').count() > 0) {
        await expect(summary.getByTestId('result-goals')).toHaveAttribute('data-assists', 'read', { timeout: 30_000 })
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
      const injuries = summary.locator('li[data-testid^="injury-"]')
      for (let i = 0; i < await injuries.count(); i++) {
        const row = injuries.nth(i)
        const id = (await row.getAttribute('data-testid'))!.replace('injury-', '')
        const key = keysIn(row)
        await expect(key, `injury-${id} holds one key`).toHaveCount(1)
        await expect(key).toHaveAttribute('data-clone', id)
      }
      await keysAtSizes(page, info, deviceName, device.viewport, summary, `cup-keys-summary-${deviceName}`)
      let opened = false
      for (const item of await summary.getByTestId('goal-scorer').all()) {
        if ((await item.innerText()).trim() === en['result.own-goal']) continue
        const key = keysIn(item).first()
        if (await key.count() > 0) { await openAndClose(page, key); opened = true; break }
      }
      if (!opened) await openAndClose(page, keysIn(summary.getByTestId('change-in')).first())
      await expect(report).toHaveAttribute('data-tab', 'summary')

      const managers = page.getByTestId('result-manager')
      await expect(managers).toHaveCount(2)
      for (let i = 0; i < 2; i++) {
        const manager = managers.nth(i)
        await manager.evaluate((el) => el.scrollIntoView({ block: 'center' }))
        await manager.tap()
        await expect(page.getByTestId('dialog-manager')).toBeVisible()
        await expect(page.getByTestId('dialog-card')).toHaveCount(0)
        await page.goBack()
        await expect(page.getByTestId('dialog-manager')).toHaveCount(0)
      }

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
        if (await forEl.count() > 0) await expect(keysIn(forEl), `rating-${id} replaced holds one key`).toHaveCount(1)
      }
      await keysAtSizes(page, info, deviceName, device.viewport, ratings, `cup-keys-ratings-${deviceName}`)
      const forKeys = keysIn(ratings.getByTestId('rating-for'))
      if (await forKeys.count() > 0) await openAndClose(page, forKeys.first())
      else await openAndClose(page, keysIn(ratings.getByTestId('rating-name')).first())
      await expect(report).toHaveAttribute('data-tab', 'ratings')

      await page.getByTestId('report-tab-commentary').tap()
      await expect(report).toHaveAttribute('data-tab', 'commentary')
      const lines = page.getByTestId('report-line')
      await expect(lines.first()).toBeVisible({ timeout: 30_000 })
      const raw = await lines.evaluateAll((els) => els
        .filter((e) => (e.textContent ?? '').includes('⟦'))
        .map((e) => (e.textContent ?? '').trim()))
      expect(raw, 'no raw name token in the commentary').toEqual([])
      const commentary = page.getByTestId('report-commentary')
      const commentaryKeys = keysIn(commentary)
      expect(await commentaryKeys.count(), 'the commentary holds name keys').toBeGreaterThanOrEqual(1)
      const clones = await commentaryKeys.evaluateAll((els) => els.map((e) => e.getAttribute('data-clone') ?? ''))
      expect(clones.every((c) => c !== ''), 'every commentary key names a clone').toBe(true)
      const unknown = [...new Set(clones)].filter((c) => !ratingClones.has(c))
      expect(unknown, 'commentary keys name only clones Ratings lists').toEqual([])
      await keysAtSizes(page, info, deviceName, device.viewport, commentary, `cup-keys-commentary-${deviceName}`)
      await openAndClose(page, commentaryKeys.last())
      await expect(report).toHaveAttribute('data-tab', 'commentary')

      await showSummary(page)
      await page.getByTestId('btn-result-continue').tap()
      await expect(page.getByTestId('screen-round-results')).toBeVisible()
      const nonOwn = page.locator('[data-testid="cup-result"][data-own="false"]')
      let picked: Locator | undefined
      for (const row of await nonOwn.all()) {
        if ((await row.getAttribute('data-score')) !== '0-0') { picked = row; break }
      }
      const tieRow = picked ?? nonOwn.first()
      const tieScore = (await tieRow.getAttribute('data-score'))!
      await tieRow.getByTestId('btn-open-report').tap()
      await expect(page.getByTestId('screen-played-match')).toBeVisible()
      await expect(page.getByTestId('result-own')).toHaveAttribute('data-score', tieScore, { timeout: 30_000 })
      const tieSummary = page.getByTestId('summary')
      // the report and its keys stand together; from 900 px a tie whose record is gone shows no keys, its Ratings beside the
      // summary
      await expect(page.getByTestId('match-report')).toBeVisible()
      await expect(page.getByTestId((page.viewportSize()?.width ?? 0) >= 900 ? 'result-ratings' : 'report-tab-ratings')).toBeVisible()
      if (await tieSummary.getByTestId('goal-row').count() > 0) {
        // a tie whose record the engine keeps has the Commentary tab and reads its assists; another tie's goals show without them, as a
        // league fixture's whose record is gone
        if (await page.getByTestId('report-tab-commentary').count() > 0) {
          await expect(tieSummary.getByTestId('result-goals')).toHaveAttribute('data-assists', 'read', { timeout: 30_000 })
        }
        for (const id of ['scorer-name', 'goal-scorer']) {
          const items = tieSummary.getByTestId(id)
          for (let i = 0; i < await items.count(); i++) {
            const item = items.nth(i)
            if ((await item.innerText()).trim() === en['result.own-goal']) continue
            await expect(keysIn(item), `${id} ${i}`).toHaveCount(1)
          }
        }
      }
      await expect(page.getByTestId('result-manager')).toHaveCount(2)
      await keysAtSizes(page, info, deviceName, device.viewport, tieSummary, `cup-keys-tie-${deviceName}`)
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-round-results')).toBeVisible()
      await page.getByTestId('btn-results-continue').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
    })
  })
}
