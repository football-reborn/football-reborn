// specs/game-ui-nav.tsv UI-442, UI-443, UI-444, UI-474, UI-475, UI-1270: the Simulate sheet's switches (WM-259) and the
// pre-matches they lead to. UI-442: on a device that never chose, the four switches have their defaults, say what they switch and
// On or Off, keep the two taps when the sheet opens again and after a reload and resume, every key is at least 44 × 44 px, the
// sheet fits the screen and its last key scrolls into view. UI-443: the days and friendlies are played one by one by the sixth
// tab; Play opens matchday 1's pre-match, a stands clone put in the eleven from Squad shows there and is rated by Result only.
// UI-444: End of the window with the first three switches on and Bids and talks off plays the friendlies, stops with a decision
// or at matchday 1, gives the user's own formation and sliders back, and While you were away says for how many matches the
// manager picked the side. UI-474: Simulate to here two matchdays on from Tables › Fixtures with all four switches off plays the
// user's matches in his own tactics, stops at decisions and the matchday asked, and shows no While you were away. UI-475: on a
// window day with a bid waiting, Simulate to… opens held, every target off with Bids and talks off, all on at once with it on, off
// again, and Close leaves the bid and the day as they were. UI-1270: on the day-5 and day-9 friendlies and matchdays 1 and 2, each
// pre-match opened by the sixth tab, the home club's side stands first (left, or on top when the two stack), the away club's second.
import { expect, test, type Browser, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import {
  answerDecisions, bootReady, goKey, homeAfter, homeSettled, inWindow, newCareer, nextWindowDay, openSection, runStarted, savedPhase,
  setSimulateSwitches, showSummary, simulate, standsIntoEleven, throughSummary, type SimulateSwitch,
} from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
/** A career whose first summer brings a bid for one of the user's clones: on e2e-1 none comes. */
const BID_SEED = 'e2e-3'
const SERVED = process.env.GAME_URL ?? 'http://127.0.0.1:2101'
const RUN_MS = 600_000
const SLIDERS = ['tempo', 'width', 'pressing', 'lineHeight', 'passingStyle', 'mentality'] as const
const SWITCHES = [
  ['lineup', 'simulate.part.lineup'],
  ['captains', 'simulate.part.captains'],
  ['tactics', 'simulate.part.tactics'],
  ['talks', 'simulate.part.talks'],
] as const
const fill = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(p[k]))
const stop = (page: Page) => page.getByTestId('simulate-stop')
const card = (page: Page) => page.getByTestId('card-next-games')
const bidWaiting = (page: Page) => page.locator('[data-testid="decision"][data-side="seller"]')

interface Fixture { opponent: number; home: boolean; homeId: number; awayId: number }

/** A context on `device`, with the notice declined, and its page. */
async function openDevice(browser: Browser, device: typeof PHONE): Promise<{ context: Awaited<ReturnType<typeof newChosenContext>>; page: Page }> {
  const context = await newChosenContext(browser, { ...device, baseURL: SERVED })
  const page = await context.newPage()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  return { context, page }
}

/** Start → the first coach → Draw all → the suggested club → Start career → Auto-complete → Home on summer-window day 1. */
async function toHome(page: Page, seed = SEED): Promise<void> {
  await page.goto(`/?seed=${seed}`)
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
  await homeSettled(page, 60_000)
}

/** Where the career stands, from Home's phase line: a summer-window day as day − 100, a league matchday as its number. */
async function at(page: Page): Promise<number> {
  const phase = (await page.getByTestId('home-phase').textContent()) ?? ''
  const day = phase.match(/day (\d+) of 21/), md = phase.match(/Matchday (\d+)/)
  return day ? Number(day[1]) - 100 : md ? Number(md[1]) : NaN
}

/** The four switches as `expected` says: their state, label, On/Off text and accessible name. */
async function assertSwitches(page: Page, expected: Record<SimulateSwitch, boolean>): Promise<void> {
  for (const [part, key] of SWITCHES) {
    const sw = page.getByTestId(`switch-simulate-${part}`)
    const on = expected[part]
    const state = en[on ? 'delegation.on' : 'delegation.off']
    await expect(sw).toHaveAttribute('aria-checked', String(on))
    await expect(page.getByTestId(`simulate-part-${part}`)).toContainText(en[key])
    await expect(sw).toHaveText(state)
    await expect(sw).toHaveAttribute('aria-label', `${en[key]}, ${state}`)
  }
}

/** Nothing in the Simulate sheet is cut or wider than the screen, every key measures at least 44 × 44 px, and its last key can be scrolled into view. */
async function sheetFits(page: Page): Promise<void> {
  const dialog = page.getByTestId('dialog-simulate')
  await expect(dialog).toBeVisible()
  const fit = await dialog.evaluate((el) => {
    const vw = document.documentElement.clientWidth
    const r = el.getBoundingClientRect()
    const parts = [...el.querySelectorAll('h2, h3, p, button, .delegate-switch-label')].map((k) => {
      const b = k.getBoundingClientRect()
      return { text: (k.textContent ?? '').trim().slice(0, 60), left: b.left, right: b.right, sw: k.scrollWidth, cw: k.clientWidth }
    })
    return { left: r.left, right: r.right, sw: el.scrollWidth, cw: el.clientWidth, vw, docW: document.documentElement.scrollWidth, docCw: document.documentElement.clientWidth, parts }
  })
  expect(fit.docW).toBeLessThanOrEqual(fit.docCw)
  expect(fit.left).toBeGreaterThanOrEqual(-0.5)
  expect(fit.right).toBeLessThanOrEqual(fit.vw + 0.5)
  expect(fit.sw).toBeLessThanOrEqual(fit.cw + 1)
  for (const k of fit.parts) {
    expect(k.left, k.text).toBeGreaterThanOrEqual(-0.5)
    expect(k.right, k.text).toBeLessThanOrEqual(fit.vw + 0.5)
    if (k.cw > 0) expect(k.sw, k.text).toBeLessThanOrEqual(k.cw + 1)
  }
  const keys = await dialog.locator('button, [role="switch"]').evaluateAll((els) => els.map((e) => {
    const r = e.getBoundingClientRect()
    return { text: (e.textContent ?? '').trim().slice(0, 40), w: r.width, h: r.height }
  }))
  expect(keys.length).toBeGreaterThan(0)
  for (const k of keys) {
    expect(k.w, k.text).toBeGreaterThanOrEqual(44 - 0.5)
    expect(k.h, k.text).toBeGreaterThanOrEqual(44 - 0.5)
  }
  const close = page.getByTestId('btn-simulate-close')
  await close.scrollIntoViewIfNeeded()
  await expect(close).toBeInViewport({ ratio: 1 })
}

/** The user's opponent in the Next games card's entry `id`, and which side of it is home. */
async function fixtureOf(page: Page, id: string): Promise<Fixture> {
  const e = card(page).getByTestId(id)
  await expect(e).toBeVisible()
  const home = (await e.locator('.friendly-side').first().locator('small').textContent()) === en['friendlies.you-home']
  const homeId = Number(await e.getAttribute('data-home')), awayId = Number(await e.getAttribute('data-away'))
  return { opponent: home ? awayId : homeId, home, homeId, awayId }
}

/** the pre-match on screen is that of the friendly of window day `day`, or of league matchday `matchday`, against the card's fixture. */
async function expectPreMatch(page: Page, when: { day: number } | { matchday: number }, fixture: Fixture): Promise<void> {
  const pm = page.getByTestId('prematch')
  await expect(pm).toHaveAttribute('data-ready', 'true')
  await expect(pm).toHaveAttribute('data-cup', '')
  if ('day' in when) await expect(pm).toHaveAttribute('data-friendly', String(when.day))
  else {
    await expect(pm).toHaveAttribute('data-friendly', '')
    await expect(pm).toHaveAttribute('data-matchday', String(when.matchday))
  }
  await expect(page.getByTestId('prematch-opponent')).toHaveAttribute('data-club', String(fixture.opponent))
  await expect(page.getByTestId('prematch-own')).toHaveAttribute('data-club', String(fixture.home ? fixture.homeId : fixture.awayId))
}

/** UI-1270: the home club's side stands first (left, or on top when the two stack), the away club's second. */
async function expectSides(page: Page, fixture: Fixture): Promise<void> {
  const sides = page.getByTestId('prematch-sides')
  const first = sides.locator(':scope > section').first(), second = sides.locator(':scope > section').nth(1)
  const homeSide = fixture.home ? 'own' : 'opponent', awaySide = fixture.home ? 'opponent' : 'own'
  await expect(first).toHaveAttribute('data-testid', `prematch-${homeSide}`)
  await expect(second).toHaveAttribute('data-testid', `prematch-${awaySide}`)
  await expect(first).toHaveAttribute('data-club', String(fixture.homeId))
  await expect(second).toHaveAttribute('data-club', String(fixture.awayId))
  const [a, b] = [(await first.boundingBox())!, (await second.boundingBox())!]
  expect(a.x + a.width <= b.x + 1 || a.y + a.height <= b.y + 1, 'the home club\'s side stands left of or above the away club\'s').toBe(true)
}

/** Passes the summer window's days one by one, playing the user's friendlies by Result only and advancing each day. */
async function walkToMatchday1(page: Page, onFriendly?: (day: number, fixture: Fixture) => Promise<void>): Promise<void> {
  for (let n = 0; n < 60; n++) {
    const now = await at(page)
    if (now === 1) return
    expect(now, 'the career is still in the summer window before matchday 1').toBeLessThan(1)
    expect(await inWindow(page), 'a summer-window day is on the sixth tab').toBe(true)
    const friendlyTab = goKey(page, 'play-friendly')
    if (await friendlyTab.isVisible().catch(() => false)) {
      const day = now + 100
      const fixture = await fixtureOf(page, `next-friendly-${day}`)
      await friendlyTab.tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible({ timeout: RUN_MS })
      await expectPreMatch(page, { day }, fixture)
      if (onFriendly) await onFriendly(day, fixture)
      await page.getByTestId('btn-result-only').tap()
      await throughSummary(page, RUN_MS)
      await homeSettled(page, 60_000)
      await nextWindowDay(page)
      await homeSettled(page, 60_000)
    } else {
      await nextWindowDay(page)
      await homeSettled(page, 60_000)
    }
  }
  throw new Error('the summer window did not reach matchday 1')
}

async function openTactics(page: Page): Promise<void> {
  if (!(await page.getByTestId('screen-tactics').isVisible().catch(() => false))) await page.getByTestId('tab-tactics').tap()
  await expect(page.getByTestId('tactics')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
}

/** The user's own formation and sliders set on Tactics, saved before returning them. */
async function setOwnTactics(page: Page): Promise<{ formation: string; sliders: number[] }> {
  await openTactics(page)
  const current = (await page.getByTestId('formations').getAttribute('data-formation')) ?? ''
  const other = page.locator('[data-testid^="btn-formation-"]:not([aria-pressed="true"])').first()
  let formation = current
  if (await other.count()) {
    await other.tap()
    formation = (await other.getAttribute('data-formation'))!
  } else {
    const select = page.getByTestId('select-formation')
    const options = await select.locator('option').evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value).filter(Boolean))
    expect(options.length, 'a formation to choose').toBeGreaterThan(0)
    const pick = options.find((f) => f !== current) ?? options[0]
    await select.selectOption(pick)
    formation = pick
  }
  await expect(page.getByTestId('tactics')).toHaveAttribute('data-busy', 'false')
  await expect(page.getByTestId('formations')).toHaveAttribute('data-formation', formation)
  for (const k of SLIDERS) {
    await page.getByTestId(`btn-slider-${k}-1`).tap()
    await expect(page.getByTestId('tactics')).toHaveAttribute('data-busy', 'false')
    await expect(page.getByTestId(`slider-${k}`)).toHaveAttribute('data-value', '1')
  }
  return { formation, sliders: SLIDERS.map(() => 1) }
}

/** Tactics, opened from wherever the test is, shows the user's own formation and sliders. */
async function expectOwnTactics(page: Page, own: { formation: string; sliders: number[] }): Promise<void> {
  await openTactics(page)
  await expect(page.getByTestId('formations')).toHaveAttribute('data-formation', own.formation)
  for (let i = 0; i < SLIDERS.length; i++) await expect(page.getByTestId(`slider-${SLIDERS[i]}`)).toHaveAttribute('data-value', String(own.sliders[i]))
}

/** Tables › Fixtures at matchday `md`, Simulate to here, all four switches off, and the run started. */
async function startHere(page: Page, md: number): Promise<void> {
  await page.getByTestId('tab-league').tap()
  await expect(page.getByTestId('screen-league')).toBeVisible()
  await openSection(page, 'leagues')
  await page.getByTestId('tab-league-fixtures').tap()
  const fixtures = page.getByTestId('league-fixtures')
  await expect(fixtures).toBeVisible()
  for (let m = Number(await fixtures.getAttribute('data-matchday')); m !== md; ) {
    const next = m + (m < md ? 1 : -1)
    await page.getByTestId(m < md ? 'btn-matchday-next' : 'btn-matchday-previous').tap()
    await expect(fixtures).toHaveAttribute('data-matchday', String(next))
    m = next
  }
  await page.getByTestId('btn-simulate-here').tap()
  await expect(page.getByTestId('dialog-simulate')).toBeVisible()
  await setSimulateSwitches(page, { lineup: false, captains: false, tactics: false, talks: false })
  await page.getByTestId('btn-simulate-matchday').tap()
  await runStarted(page)
}

/** Passes the summer window's days until a bid for one of the user's clones waits on Home, answering no bid. */
async function reachWaitingBid(page: Page): Promise<void> {
  for (let n = 0; n < 21; n++) {
    await homeAfter(page, 60_000)
    if (await bidWaiting(page).count()) return
    if (await page.locator('[data-testid="decision"]').count()) {
      await answerDecisions(page)
      await homeSettled(page, 60_000)
      continue
    }
    if (!(await inWindow(page))) break
    await nextWindowDay(page)
  }
  await homeAfter(page, 60_000)
  await expect(bidWaiting(page).first()).toBeVisible()
}

for (const [name, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE], ['matepad-portrait', MATEPAD_PORTRAIT]] as const) {
  test(`UI-442, UI-443, UI-1270: the Simulate sheet's switches persist, the days pass to matchday 1's pre-match, a stands clone plays there, and the pre-matches put the home side first (${name} ${device.viewport.width}×${device.viewport.height})`, async ({ browser }) => {
    test.setTimeout(1_200_000)
    const { context, page } = await openDevice(browser, device)
    try {
      await toHome(page)

      // UI-442: the sheet on a device that never chose, then after the two taps, a reopen and a reload with resume
      const dialog = page.getByTestId('dialog-simulate')
      await page.getByTestId('btn-simulate').tap()
      await expect(dialog).toBeVisible()
      await assertSwitches(page, { lineup: true, captains: true, tactics: true, talks: false })
      await sheetFits(page)
      await setSimulateSwitches(page, { lineup: false, talks: true })
      await assertSwitches(page, { lineup: false, captains: true, tactics: true, talks: true })
      await page.getByTestId('btn-simulate-close').tap()
      await expect(dialog).toHaveCount(0)
      await page.getByTestId('btn-simulate').tap()
      await expect(dialog).toBeVisible()
      await assertSwitches(page, { lineup: false, captains: true, tactics: true, talks: true })
      await sheetFits(page)
      await page.getByTestId('btn-simulate-close').tap()
      await expect(dialog).toHaveCount(0)
      await expect.poll(() => savedPhase(page), { timeout: 60_000 }).toBe('1:summer-window:1')
      const accept = (d: { accept(): Promise<void> }) => { void d.accept() }
      page.on('dialog', accept)
      await page.reload()
      page.off('dialog', accept)
      await bootReady(page)
      await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 30_000 })
      await page.locator('[data-testid^="btn-resume-"]').first().tap()
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
      if (await page.getByTestId('btn-resumed-close').isVisible().catch(() => false)) await page.getByTestId('btn-resumed-close').tap()
      await homeSettled(page, 60_000)
      await page.getByTestId('btn-simulate').tap()
      await expect(dialog).toBeVisible()
      await assertSwitches(page, { lineup: false, captains: true, tactics: true, talks: true })
      await sheetFits(page)
      await page.getByTestId('btn-simulate-close').tap()
      await expect(dialog).toHaveCount(0)

      // UI-443 / UI-1270: the days and friendlies one by one, then matchday 1's pre-match
      await walkToMatchday1(page, async (day, fixture) => { if (day === 5 || day === 9) await expectSides(page, fixture) })
      expect(await at(page)).toBe(1)
      const fixture1 = await fixtureOf(page, 'next-league-1')
      await expect(goKey(page, 'play-matchday')).toHaveAttribute('data-opens', 'pre-match')
      await goKey(page, 'play-matchday').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible({ timeout: RUN_MS })
      await expectPreMatch(page, { matchday: 1 }, fixture1)
      await expectSides(page, fixture1)
      const { inId, outId } = await standsIntoEleven(page)
      const eleven = page.getByTestId('prematch-own').getByTestId('prematch-eleven')
      await expect(eleven.locator(`[data-testid="prematch-player"][data-clone="${inId}"]`)).toHaveCount(1)
      await expect(eleven.locator(`[data-testid="prematch-player"][data-clone="${outId}"]`)).toHaveCount(0)
      await page.getByTestId('btn-result-only').tap()
      await expect(page.getByTestId('screen-matchday-result')).toBeVisible({ timeout: RUN_MS })
      await page.getByTestId('report-tab-ratings').tap()
      await expect(page.getByTestId(`rating-${inId}`)).toHaveCount(1)
      await expect(page.getByTestId(`rating-${outId}`)).toHaveCount(0)
      await showSummary(page)
      await throughSummary(page)
      await homeSettled(page, 60_000)

      // UI-1270: matchday 2's pre-match, opened by the sixth tab from the Home before it
      expect(await at(page)).toBe(2)
      const fixture2 = await fixtureOf(page, 'next-league-2')
      await goKey(page, 'play-matchday').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible({ timeout: RUN_MS })
      await expectPreMatch(page, { matchday: 2 }, fixture2)
      await expectSides(page, fixture2)
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      expect(await at(page)).toBe(2)
    } finally { await context.close() }
  })
}

test('UI-444: End of the window with the first three switches on and Bids and talks off plays the friendlies, gives the user\'s tactics back and reports the matches the manager picked the side for', async ({ browser }) => {
  test.setTimeout(RUN_MS * 2)
  const { context, page } = await openDevice(browser, PHONE)
  try {
    await toHome(page)
    const own = await setOwnTactics(page)
    await page.getByTestId('tab-home').tap()
    await homeSettled(page, 60_000)
    let reportSeen = false
    for (let n = 0; n < 30; n++) {
      await simulate(page, 'window-end', { lineup: true, captains: true, tactics: true, talks: false })
      await homeAfter(page, RUN_MS)
      await expect(stop(page)).toBeVisible()
      const reason = await stop(page).getAttribute('data-reason')
      expect(['decision', 'target-reached'], `the run stopped with ${reason}`).toContain(reason)
      await expectOwnTactics(page, own)
      await page.getByTestId('tab-home').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      const report = page.getByTestId('manager-report')
      if (await report.isVisible()) {
        await expect(report).toContainText(en['home.report.title'])
        const matches = page.getByTestId('report-matches')
        await expect(matches).toBeVisible()
        const text = await matches.innerText()
        const count = Number(text.match(/(\d+)/)?.[1] ?? 0)
        expect(count).toBeGreaterThan(0)
        expect(text).toBe(fill(en[count === 1 ? 'home.report.matches.one' : 'home.report.matches.other'], { count }))
        reportSeen = true
        break
      }
      if (reason === 'target-reached') break
      await answerDecisions(page)
      await homeSettled(page, 60_000)
    }
    expect(reportSeen, 'While you were away says for how many matches the manager picked the side').toBe(true)
  } finally { await context.close() }
})

test('UI-474: Simulate to here two matchdays on from Tables › Fixtures with all four switches off plays the user\'s matches in his own tactics, stops at decisions and the matchday asked, and shows no While you were away', async ({ browser }) => {
  test.setTimeout(RUN_MS * 2)
  const { context, page } = await openDevice(browser, PHONE)
  try {
    await toHome(page)
    const own = await setOwnTactics(page)
    await page.getByTestId('tab-home').tap()
    await homeSettled(page, 60_000)
    await walkToMatchday1(page)
    expect(await at(page)).toBe(1)
    await expect(page.getByTestId('manager-report')).toHaveCount(0)
    let reached = false
    for (let n = 0; n < 20; n++) {
      await startHere(page, 3)
      await homeAfter(page, RUN_MS)
      await expect(stop(page)).toBeVisible()
      const reason = await stop(page).getAttribute('data-reason')
      expect(['decision', 'target-reached'], `the run stopped with ${reason}`).toContain(reason)
      if (reason === 'target-reached') { reached = true; break }
      await answerDecisions(page)
      await homeSettled(page, 60_000)
    }
    expect(reached, 'Simulate to here reached matchday 3').toBe(true)
    await expect(page.getByTestId('home-phase')).toContainText(fill(en['phase.matchday'], { matchday: 3 }))
    await expect(page.getByTestId('manager-report')).toHaveCount(0)
    await expectOwnTactics(page, own)
    await page.getByTestId('tab-home').tap()
    await page.getByTestId('tab-league').tap()
    await expect(page.getByTestId('screen-league')).toBeVisible()
    await page.getByTestId('tab-league-table').tap()
    await expect(page.getByTestId('tables-division')).toHaveAttribute('data-current', 'true')
    const rows = page.locator('[data-testid^="table-row-"]')
    await expect(rows).toHaveCount(20)
    for (const played of await rows.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-played'))))) expect(played).toBe(2)
  } finally { await context.close() }
})

test('UI-475: on a window day with a bid waiting Simulate to… opens held, every target off with Bids and talks off, all on at once with it on, off again, and Close leaves the bid and the day as they were', async ({ browser }) => {
  test.setTimeout(RUN_MS)
  const { context, page } = await openDevice(browser, PHONE)
  try {
    await toHome(page, BID_SEED)
    await reachWaitingBid(page)
    const day = await page.getByTestId('home-phase').innerText()
    await expect(bidWaiting(page).first()).toBeVisible()
    const bidCount = await bidWaiting(page).count()
    await expect(page.getByTestId('btn-simulate')).toHaveAttribute('data-held', 'true')
    await page.getByTestId('btn-simulate').tap()
    const dialog = page.getByTestId('dialog-simulate')
    await expect(dialog).toBeVisible()
    await expect(page.getByTestId('simulate-held')).toHaveText(en['simulate.held'])
    const targets = () => dialog.locator('[data-testid^="btn-simulate-"]:not([data-testid="btn-simulate-close"])')
    await expect(targets().first()).toBeVisible()
    expect(await targets().count()).toBeGreaterThan(0)
    for (const t of await targets().all()) await expect(t).toBeDisabled()
    const talks = page.getByTestId('switch-simulate-talks')
    await expect(talks).toHaveAttribute('aria-checked', 'false')
    await expect(talks).toBeFocused()
    await talks.tap()
    await expect(talks).toHaveAttribute('aria-checked', 'true')
    for (const t of await targets().all()) await expect(t).toBeEnabled()
    await talks.tap()
    await expect(talks).toHaveAttribute('aria-checked', 'false')
    for (const t of await targets().all()) await expect(t).toBeDisabled()
    await page.getByTestId('btn-simulate-close').tap()
    await expect(dialog).toHaveCount(0)
    expect(await bidWaiting(page).count()).toBe(bidCount)
    await expect(bidWaiting(page).first()).toBeVisible()
    expect(await page.getByTestId('home-phase').innerText()).toBe(day)
  } finally { await context.close() }
})
