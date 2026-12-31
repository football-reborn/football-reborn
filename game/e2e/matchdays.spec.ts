// Matchdays (specs/game-ui-matchdays.tsv UI-030…UI-038, UI-3446, specs/game-ui-identity.tsv UI-136; specs/game-ui-news.tsv UI-090…UI-092,
// UI-094, UI-095, UI-099 and specs/game-ui-identity.tsv UI-137; UI-175 and UI-180 on the retired clones of its season; UI-190 on
// its retired coaches; specs/game-ui-market.tsv UI-213 on an AI club's bid in season 2's summer window; specs/game-ui-season.tsv
// UI-050…UI-055, UI-057 and specs/game-ui-identity.tsv UI-138, UI-139; specs/game-ui-sponsors.tsv UI-859 on the season summary's
// champion and cup winners with no sponsor beside them, and UI-860 on the user's sponsor news of season 2).
//
// Two careers at 390×844. The first is on the seed findFirstCareerSeed finds, the first whose fixed-lineup career stays at its club
// to the winter window. It fixes its lineup on Squad (Auto-pick), plays matchdays 1–3 one by one and is compared with `replay` of
// the same commands (league-ref.ts); then it simulates on, the engine replacing each clone of its eleven injured or suspended.
//
// The second is on e2e-4, whose board keeps the user through season 1 (the game's new-career cannot set boardKeepsUser) and whose
// run needs no decision to the winter window. It keeps the lineup the auto-pick left at the draft's end and simulates to the winter
// window, where the renewal notice lists the contracts ending this season and next (UI-177), is stopped on a matchday, renews a
// contract there from the player's card with the answer on the matchday played (UI-178), and runs to the season's end.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import fs from 'node:fs'
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'

import { WM147 } from '@football-reborn/engine'

import { en } from '../src/i18n/en.ts'
import { formatCredits, formatMoney } from '../src/i18n/t.ts'
import { answerDecisions, backHome, bootReady, expectDecisionFits, expectGoHold, flipNames, goalsOn, goKey, homeAfter, homeSettled, inWindow, lineupAutoPick, newCareer, nextWindowDay, openCompetitions, openOwnSquad, openSection, openTransfers, openWorld, pickCompetition, playCupDay, playMatchday, runStarted, setSimulateSwitches, throughSummary, transfersToHome } from './flow.ts'
import { findFirstCareerSeed } from './career-seed.ts'
import { expectWithinP6, measureTap, throttle, type Timing } from './p6.ts'
import { newChosenContext } from './context.ts'
import { buildSponsors } from './sponsors-list.ts'

let seed1 = ''
const SEED2 = 'e2e-8'   // the second career's (the board sacks the user after matchday 13 of e2e-3's; e2e-8's runs to the season's end)
const REF = fileURLToPath(new URL('./league-ref.ts', import.meta.url))
const MATCH_MS = 180_000
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))
const esc = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** the missing-player line as a regex, its `{name}` any clone and `{count}` left out. */
const missingLine = (template: string) => template.split('{count}')[0].split('{name}').map(esc).join('.+?')

interface Started { clubId: number; coachId: number; firstName: string }

/** Start → the first coach → his first name → Draw all → the suggested club → Start career → Auto-complete → Home. */
async function toHome(page: Page, seed: string): Promise<Started> {
  await page.goto(`/?seed=${seed}`)
  await bootReady(page)
  await newCareer(page)
  const coachRow = page.locator('[data-testid^="row-coach-"]').first()
  const coachId = Number((await coachRow.getAttribute('data-testid'))!.replace('row-coach-', ''))
  await coachRow.tap()
  await page.getByTestId('btn-choose-coach').tap()
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
  const firstName = await page.getByTestId('input-first-name').inputValue()
  await page.getByTestId('btn-draw-world').tap()
  await page.getByTestId('btn-tt-continue').tap()
  await page.getByTestId('btn-draw-all').tap()
  const selected = page.locator('[data-testid^="row-club-"][aria-pressed="true"]')
  await expect(selected).toHaveCount(1)
  const clubId = Number((await selected.getAttribute('data-testid'))!.replace('row-club-', ''))
  await page.getByTestId('btn-start-career').tap()
  await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await page.getByTestId('btn-auto-complete').tap()
  await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  return { clubId, coachId, firstName }
}

/** Next window day until Play matchday shows. */
async function toMatchday(page: Page): Promise<void> {
  for (;;) {
    await homeSettled(page, 60_000)
    if (await goKey(page, 'play-matchday').isVisible()) return
    await nextWindowDay(page)
  }
}

/** Squad → Auto-pick → Home: the user's eleven fixed (auto-pick-lineup with rotation off). */
async function autoPick(page: Page): Promise<void> {
  await page.getByTestId('tab-squad').tap()
  await expect(page.getByTestId('lineup')).toHaveAttribute('data-ready', 'true')
  await lineupAutoPick(page)
  await expect(page.getByTestId('tactics-unsaved')).toHaveCount(0)
  await page.getByTestId('tab-home').tap()
  await expect(page.getByTestId('home-starters')).toBeVisible()
}

const starters = (page: Page) => page.locator('[data-testid^="starter-"]')

/** The lowest condition of the starters Home lists, after checking there are 11, each with a condition bar. */
async function checkStarters(page: Page): Promise<number> {
  await expect(starters(page)).toHaveCount(11)
  const values: number[] = []
  for (const row of await starters(page).all()) {
    const bar = row.getByTestId('condition')
    await expect(bar.locator('.condition-track')).toBeVisible()
    const v = Number(await bar.getAttribute('data-value'))
    await expect(bar).toContainText(String(v))
    values.push(v)
  }
  return Math.min(...values)
}

interface Played { matchday: number; home: boolean; attendance: number | null; capacity: number | null }

/**
 * Before the matchday, the starters (UI-036); Play matchday and Result only; the summary's sections (UI-033) and attendance
 * (UI-3446); the round's results its Continue opens, and Back to the summary.
 */
async function playOne(page: Page): Promise<Played> {
  if (await page.getByTestId('btn-fix-lineup').isVisible()) await autoPick(page)
  await checkStarters(page)
  const matchday = Number((await page.getByTestId('home-phase').innerText()).match(/Matchday (\d+)/)![1])
  await goKey(page, 'play-matchday').tap()
  await expect(page.getByTestId('screen-pre-match')).toBeVisible()
  await page.getByTestId('btn-result-only').tap()
  // Result only opens the match's summary
  await expect(page.getByTestId('screen-matchday-result')).toContainText(String(matchday), { timeout: MATCH_MS })
  await expect(page.getByTestId('result-own')).toBeVisible({ timeout: MATCH_MS })
  const [home, away] = (await page.getByTestId('result-score').innerText()).split('–').map(Number)
  // one line per scorer, his count on it
  expect(await goalsOn(page.getByTestId('scorers-home').getByTestId('scorer'))).toBe(home)
  expect(await goalsOn(page.getByTestId('scorers-away').getByTestId('scorer'))).toBe(away)
  // the ratings on the report's Ratings tab, the user's side's list among the two
  await page.getByTestId('report-tab-ratings').tap()
  const ratings = page.getByTestId('result-ratings').locator('ul[data-own="true"]').getByTestId('rating')
  await expect(page.getByTestId('result-ratings')).toBeVisible()
  expect(await ratings.count()).toBeGreaterThanOrEqual(11)
  for (const r of await ratings.all()) {
    const v = Number(await r.getAttribute('data-value'))
    expect(v).toBeGreaterThanOrEqual(3)
    expect(v).toBeLessThanOrEqual(9.5)
    expect(v * 2).toBe(Math.round(v * 2))
  }
  await page.getByTestId('report-tab-summary').tap()
  // the Injuries section only when the match injured someone
  await expect(page.getByTestId('result-injuries')).toHaveCount(await page.getByTestId('summary').locator('[data-testid^="injury-"]').count() > 0 ? 1 : 0)
  const gate = page.getByTestId('result-attendance')
  const shown = await gate.isVisible()
  const attendance = shown ? Number(await gate.getAttribute('data-attendance')) : null
  const capacity = shown ? Number(await gate.getAttribute('data-capacity')) : null
  // the division's other results are on the round's results, which Continue opens: its 10 fixtures, the user's first and marked
  await expect(page.getByTestId('round-fixture')).toHaveCount(0)
  await page.getByTestId('btn-result-continue').tap()
  const rows = page.getByTestId('round-fixture')
  await expect(rows).toHaveCount(10)
  await expect(rows.first()).toHaveAttribute('data-own', 'true')
  await expect(page.locator('[data-testid="round-fixture"][data-own="true"]')).toHaveCount(1)
  await page.getByTestId('btn-back').tap()
  await expect(page.getByTestId('result-own')).toBeVisible()
  return { matchday, home: shown, attendance, capacity }
}

async function continueHome(page: Page): Promise<void> {
  await throughSummary(page)   // the summary's Continue opens the round's results, whose Continue returns to Home
  await expect(page.getByTestId('screen-home')).toBeVisible()
}

async function simulate(page: Page, target: 'next-window' | 'season-end'): Promise<void> {
  await page.getByTestId('btn-simulate').tap()
  await expect(page.getByTestId('dialog-simulate')).toBeVisible()
  // Season end hands everything to the manager, so it runs on without stopping on a bid; Next window keeps the talks off, so
  // a bid stops the run as the caller's loop expects (and the saved switches cannot leak talks on from an earlier Season end)
  if (await page.getByTestId('switch-simulate-talks').count()) {
    await setSimulateSwitches(page, target === 'season-end'
      ? { lineup: true, captains: true, tactics: true, talks: true }
      : { talks: false })
  }
  await page.getByTestId(`btn-simulate-${target}`).tap()
  await runStarted(page)
}
/** the run's end: its last match's round results walked through, then its stop on Home. */
async function stopped(page: Page): Promise<void> {
  await homeAfter(page, 600_000)
  await expect(page.getByTestId('simulate-stop')).toBeVisible()
}
/**
 * Simulate to `target` until `reached` shows. Next window stops on a decision (§7.4): the career walks away from each bid, as the
 * Home's plain answer does, and simulates on. Season end hands everything to the manager and does not stop on bids.
 */
async function simulateOn(page: Page, target: 'next-window' | 'season-end', reached: Locator, timeout: number): Promise<void> {
  // the decisions block shows only while no run is going, so an answer on it is a stop of this run
  const decision = page.locator('[data-testid^="btn-walk-away-"], [data-testid^="btn-decline-all-"], [data-testid="btn-auto-sign"]').first()
  // a run ends on its last match's round results, whose Continue leads to Home, or to Season complete after the last matchday
  const results = page.getByTestId('btn-results-continue')
  for (let runs = 0; runs < 20; runs++) {
    await simulate(page, target)
    await expect(reached.or(decision).or(results).first()).toBeVisible({ timeout })
    if (await reached.isVisible()) return
    if (await results.isVisible()) {
      await results.tap()
      await expect(page.locator('[data-testid="screen-home"], [data-testid="screen-season-complete"]').first()).toBeVisible()
    }
    if (await reached.isVisible()) return
    await expect(page.getByTestId('simulate-stop')).toHaveAttribute('data-reason', 'decision')
    await homeSettled(page, 60_000)
  }
  throw new Error(`simulate-to ${target} stopped on a decision 20 times`)
}

/** Every row of the League table: its club, played and points. */
async function tableRows(page: Page): Promise<{ clubId: number; played: number; points: number; own: boolean }[]> {
  // Competitions keeps the table it last read until the new one comes, so the rows are read once it is the career's
  await expect(page.locator('[data-testid="tables-division"][data-current="false"]')).toHaveCount(0)
  const rows = page.locator('[data-testid^="table-row-"]')
  await expect(rows).toHaveCount(20)
  return rows.evaluateAll((els) => els.map((e) => ({
    clubId: Number(e.getAttribute('data-testid')!.replace('table-row-', '')), played: Number(e.getAttribute('data-played')),
    points: Number(e.getAttribute('data-points')), own: e.getAttribute('data-own') === 'true',
  })))
}

const names = (page: Page, testId: string) => page.getByTestId(testId).allInnerTexts()

/** the user's squad on the Squad tab's lineup lists, each clone's shirt number and academy flag, then back to the Home. */
async function squadShirts(page: Page): Promise<Map<number, { shirt: number | null; academy: boolean; main: string }>> {
  // the lists drawn at the career's version, every clone of the club a row (P6)
  const ids = await openOwnSquad(page)
  const rows = page.getByTestId('lineup-list').locator('[data-testid^="pick-"]')
  await expect(rows).toHaveCount(ids.length)
  const out = new Map((await rows.evaluateAll((els) => els.map((e) => [
    Number(e.getAttribute('data-clone')),
    { shirt: e.getAttribute('data-shirt') ? Number(e.getAttribute('data-shirt')) : null, academy: e.getAttribute('data-academy') === 'true', main: e.getAttribute('data-main') ?? '' },
  ] as const))))
  await page.getByTestId('tab-home').tap()
  await expect(page.getByTestId('screen-home')).toBeVisible()
  return out
}

/** what the season summary of season 1 showed, read again by History and season 2. */
const season1 = { champion: 0, position: 0, cups: [] as number[], shirts: new Map<number, { shirt: number | null; academy: boolean; main: string }>(), picked: 0, sponsor: -1, sponsorUntil: 0, moved: false }

/** the build's own sponsors list (game/e2e/sponsors/list.json), which the suite's careers show: no row answers the list's
 *  address. */
const defaultSponsor = (brand: number): { name: string; link?: string } =>
  buildSponsors().sponsors.find((e) => e.slot === brand)!

/** a sponsor shown with its brand, the default list's name, and its logo drawn or its name in text. */
async function expectSponsor(mark: Locator): Promise<number> {
  const brand = Number(await mark.getAttribute('data-brand'))
  expect(brand).toBeGreaterThanOrEqual(0)
  expect(brand).toBeLessThan(48)
  await expect(mark).toHaveAttribute('data-name', defaultSponsor(brand).name)
  const logo = mark.getByTestId('sponsor-logo')
  if (await logo.count()) await expect.poll(() => logo.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true)
  else await expect(mark.getByTestId('sponsor-name')).toHaveText(defaultSponsor(brand).name)
  return brand
}

/** the screen at the phone (360×780) and the MatePad landscape (1200×673): no page wider than the window and no sponsor outside it,
 * and a screenshot of each in the row's output folder; the suite's 390×844 after. */
async function sponsorsInside(page: Page, where: string): Promise<void> {
  for (const size of [{ name: 'phone', width: 360, height: 780 }, { name: 'matepad', width: 1200, height: 673 }]) {
    await page.setViewportSize({ width: size.width, height: size.height })
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))))
    const out = await page.evaluate(() => {
      const width = document.documentElement.clientWidth, found: string[] = []
      if (document.documentElement.scrollWidth > width) found.push(`page ${document.documentElement.scrollWidth} > ${width}`)
      for (const el of document.querySelectorAll<HTMLElement>('[data-brand]')) {
        const r = el.getBoundingClientRect()
        if (r.width && (r.right > width + 0.5 || r.left < -0.5)) found.push(`${el.dataset.testid}: ${Math.round(r.left)}…${Math.round(r.right)} of ${width}`)
      }
      return found
    })
    expect(out, `${where} at ${size.width}×${size.height}`).toEqual([])
    await page.screenshot({ path: test.info().outputPath(`${where}-${size.name}.png`), fullPage: true })
  }
  await page.setViewportSize({ width: 390, height: 844 })
}

/** The text of a teletext page's rows whose key starts with `prefix`, joined per item (a headline wraps over several rows). */
async function rowTexts(page: Page, prefix: string, testId: string): Promise<Map<string, string>> {
  // a tap on page 100 writes the rows still to come at once
  if (testId === 'tt-100') await page.getByTestId('tt-100').getByTestId('tt-scroll').tap()
  const rows = await page.getByTestId(testId).locator('.sr-only p').evaluateAll((els) => els.map((e) => ({ key: e.getAttribute('data-row'), text: e.textContent ?? '' })))
  const out = new Map<string, string>()
  for (const r of rows) {
    if (!r.key?.startsWith(prefix)) continue
    const item = r.key.replace(/:\d+$/, '')
    out.set(item, `${out.get(item) ?? ''} ${r.text}`.trim())
  }
  return out
}

let browser: Browser
/** UI-177: the clones whose contracts end in season 1, then those whose contracts end in season 2, as the winter notice lists them. */
let ending: string[] = []
let page: Page
let started: Started
const played: Played[] = []

test.describe('three matchdays on a fixed lineup, then a simulation to the season end', () => {
  test.describe.configure({ mode: 'serial' })
  test.beforeAll(async ({ browser: b }) => {
    test.setTimeout(600_000)
    browser = b
    const context = await newChosenContext(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    page = await context.newPage()
    seed1 = findFirstCareerSeed()
    started = await toHome(page, seed1)
    await toMatchday(page)
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-090: before matchday 1 page 100 carries the kick-off news of the user\'s match in a panel that grows with its rows and lets the page scroll', async () => {
    const news = page.getByTestId('tt-100')
    await expect(news).toContainText(fill(en['news.kickoff'], { matchday: 1 }).toUpperCase())
    // the facts leave the next match to page 100, whose Opponent key opens the opponent's squad
    await news.getByTestId('btn-opponent-squad').tap()
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    const opponent = (await page.getByTestId('screen-squad').locator('h1').textContent())!.trim()
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    const nextLeague = page.getByTestId('card-next-games').getByTestId('next-league-1')
    await expect(nextLeague).toBeVisible()
    await expect(nextLeague).toContainText(opponent.slice(0, 24))
    // the user's missing players: the no-one-missing line, or each injured or banned in words (which the seed's friendlies decide)
    const missing = new RegExp([
      missingLine(en['news.missing.injured.one']), missingLine(en['news.missing.injured.other']),
      missingLine(en['news.missing.banned.one']), missingLine(en['news.missing.banned.other']),
      esc(en['news.out-none']),
    ].join('|'))
    await expect(news).toContainText(missing)
    const box = await news.boundingBox()
    const scroll = news.getByTestId('tt-scroll')
    expect(await scroll.evaluate((e) => e.scrollHeight - e.clientHeight), 'the panel holds its rows with no scroll of its own').toBeLessThanOrEqual(1)
    // no Show all key; Table and Archive keep the second and fourth quarters; the third holds the Opponent key
    await expect(page.getByTestId('btn-news-all')).toHaveCount(0)
    const cells = news.locator('.tt-keys > *')
    await expect(cells).toHaveCount(4)
    await expect(cells.nth(1)).toHaveAttribute('data-testid', 'btn-open-table')
    await expect(cells.nth(2)).toHaveAttribute('data-testid', 'btn-opponent-squad')
    await expect(cells.nth(3)).toHaveAttribute('data-testid', 'btn-open-archive')
    // a tap on the page writes the rows still to come at once: no row is added after it
    await scroll.tap()
    const written = await news.locator('.sr-only p').count()
    await page.waitForTimeout(300)
    expect(await news.locator('.sr-only p').count()).toBe(written)
    expect((await news.boundingBox())!.height).toBeCloseTo(box!.height, 0)
  })

  test('UI-036: before each matchday Home lists the user\'s starters with their condition', async () => {
    // the career starts with the auto-pick's eleven (WM-24): Home lists it before any Auto-pick
    await expect(page.getByTestId('home-starters')).not.toContainText(en['home.starters-auto'])
    expect(await checkStarters(page)).toBeGreaterThan(0)
    await autoPick(page)
    expect(await checkStarters(page)).toBeGreaterThan(0)
  })

  test('UI-033: the summary lists the own match\'s scorers, each starter\'s rating and the injuries; its Continue opens the round\'s results with the division\'s 10', async () => {
    test.setTimeout(MATCH_MS + 60_000)
    played.push(await playOne(page))
    expect(played[0].matchday).toBe(1)
  })

  test('UI-136: the name switch changes the scorers and ratings of the result and every row of Top scorers once its scramble settles', async () => {
    const scorers = await names(page, 'scorer')
    // the ratings are on the report's Ratings tab, both sides'
    await page.getByTestId('report-tab-ratings').tap()
    await expect(page.getByTestId('result-ratings')).toBeVisible()
    const before = await names(page, 'rating-name')
    expect(before.length).toBeGreaterThanOrEqual(22)
    await flipNames(page)
    await expect(page.getByTestId('btn-name-switch')).toHaveAttribute('aria-pressed', 'true')
    const after = await names(page, 'rating-name')
    expect(after.length).toBe(before.length)
    after.forEach((n, i) => { expect(n).not.toBe(before[i]); expect(n).toMatch(/’\d\d$/) })
    await page.getByTestId('report-tab-summary').tap()
    const scorersAfter = await names(page, 'scorer')
    scorersAfter.forEach((n, i) => { if (scorers[i] !== en['result.own-goal']) expect(n).not.toBe(scorers[i]) })
    await flipNames(page)
    await expect(page.getByTestId('btn-name-switch')).toHaveAttribute('aria-pressed', 'false')
    await page.getByTestId('report-tab-ratings').tap()
    expect(await names(page, 'rating-name')).toEqual(before)
    await page.getByTestId('report-tab-summary').tap()
    await continueHome(page)
    await page.getByTestId('tab-league').tap()
    await page.getByTestId('tab-league-scorers').tap()
    await expect(page.getByTestId('scorer-name').first()).toBeVisible()
    const top = await names(page, 'scorer-name')
    expect(top.length).toBeGreaterThan(0)
    await flipNames(page)
    const dna = await names(page, 'scorer-name')
    expect(dna.length).toBe(top.length)
    dna.forEach((n, i) => { expect(n).not.toBe(top[i]); expect(n).toMatch(/’\d\d$/) })
    await flipNames(page)
    expect(await names(page, 'scorer-name')).toEqual(top)
    await page.getByTestId('tab-home').tap()
  })

  test('UI-091: after Play matchday, its summary and its results, the Home\'s news leads with the result, the round\'s other results and the table; Result opens the same score', async () => {
    await expect(page.getByTestId('screen-home')).toBeVisible()
    const news = page.getByTestId('tt-100')
    await expect(news).toContainText(fill(en['news.result'], { matchday: 1 }).toUpperCase())
    await expect(news).toContainText(fill(en['news.round'], { matchday: 1 }).toUpperCase())
    await expect(news).toContainText(fill(en['news.table'], { matchday: 1 }).toUpperCase())
    await expect(news).toContainText(fill(en['news.kickoff'], { matchday: 2 }).toUpperCase())
    const text = await news.textContent()
    expect(text!.indexOf(fill(en['news.result'], { matchday: 1 }).toUpperCase())).toBeLessThan(text!.indexOf(fill(en['news.kickoff'], { matchday: 2 }).toUpperCase()))
    // page 100's rows as its screen-reader text gives them: the band, the label of the division and matchday (the label may wrap
    // over rows), the home club with its goals, the away club with its goals
    const rows = await page.getByTestId('tt-100').locator('.sr-only p').evaluateAll((els) => Object.fromEntries(els.map((e) => [
      (e as HTMLElement).dataset.row ?? '', (e.textContent ?? '').trim(),
    ])))
    await page.getByTestId('btn-open-result').tap()
    const [h, a] = (await page.getByTestId('result-score').innerText()).split('–').map((x) => x.trim())
    const label = Object.entries(rows).filter(([k]) => k === 'result-label' || k.startsWith('result-label:')).map(([, t]) => t).join(' ')
    const matchday = fill(en['comp.matchday'], { matchday: 1 }).toUpperCase()
    expect(label.endsWith(` · ${matchday}`) || label.endsWith(` ${matchday}`), `the result label "${label}" ends with ${matchday}`).toBe(true)
    expect(rows['result:home'] ?? '', 'page 100 gives the home club the result screen\'s goals').toMatch(new RegExp(`\\s${h}$`))
    expect(rows['result:away'] ?? '', 'page 100 gives the away club the result screen\'s goals').toMatch(new RegExp(`\\s${a}$`))
    await continueHome(page)
  })

  test('UI-030: after 3 played matchdays every club shows 3 played and the scores equal replay of the same commands', async () => {
    test.setTimeout(3 * MATCH_MS)
    for (let i = 0; i < 2; i++) {
      played.push(await playOne(page))
      await continueHome(page)
    }
    // matchday 3 on a cup week leaves the Home on the cup day; play the cup match to reach matchday 4
    if (await page.getByTestId('tab-continue').getAttribute('data-action') === 'play-cup-day') await playCupDay(page)
    expect(played.map((p) => p.matchday)).toEqual([1, 2, 3])
    await page.getByTestId('tab-league').tap()
    const rows = await tableRows(page)
    for (const r of rows) expect(r.played, `club ${r.clubId}`).toBe(3)
    const ref = JSON.parse(execFileSync('node', [REF, seed1, '0', String(started.clubId), String(started.coachId), started.firstName, '3', 'fixed'], { encoding: 'utf8' })) as
      { table: { clubId: number; played: number; points: number }[]; scores: Record<string, string> }
    expect(rows.map(({ clubId, played: p, points }) => ({ clubId, played: p, points }))).toEqual(ref.table)
    await page.getByTestId('tab-league-fixtures').tap()
    await expect(page.getByTestId('league-fixtures')).toHaveAttribute('data-matchday', '4')
    const seen: Record<string, string> = {}
    for (const md of [3, 2, 1]) {
      await page.getByTestId('btn-matchday-previous').tap()
      await expect(page.getByTestId('league-fixtures')).toHaveAttribute('data-matchday', String(md))
      const fixtures = page.locator('[data-testid^="fixture-"]')
      await expect(fixtures).toHaveCount(10)
      await expect(fixtures.first()).not.toHaveAttribute('data-score', '')
      for (const f of await fixtures.evaluateAll((els) => els.map((e) => [`${e.getAttribute('data-home')}-${e.getAttribute('data-away')}`, e.getAttribute('data-score')!]))) seen[f[0]] = f[1]
    }
    expect(seen).toEqual(ref.scores)
  })

  test('UI-3446: the result of a home match shows its attendance, never above the stadium capacity', () => {
    // matchdays 1–3, whose results playOne read
    const home = played.filter((p) => p.home)
    expect(home.length).toBeGreaterThan(0)
    for (const p of home) {
      expect(p.attendance!).toBeGreaterThan(0)
      expect(p.attendance!).toBeLessThanOrEqual(p.capacity!)
    }
  })

  test('UI-032: the own club row is highlighted and labelled You; progress shows the matchday number', async () => {
    await page.getByTestId('tab-league-table').tap()
    const own = (await tableRows(page)).filter((r) => r.own)
    expect(own.map((r) => r.clubId)).toEqual([started.clubId])
    await expect(page.getByTestId(`table-row-${started.clubId}`).getByTestId('you')).toHaveText(en['league.you'])
    await expect(page.getByTestId('you')).toHaveCount(1)
    await expect(page.getByTestId(`table-row-${started.clubId}`)).toHaveClass(/own-row/)
    await expect(page.getByTestId('league-progress')).toHaveText(fill(en['league.progress'], { played: 3, total: 38 }))
    await page.getByTestId('tab-league-fixtures').tap()
    await expect(page.getByTestId('fixtures-matchday')).toContainText('Matchday 4 · Sunday 20 September 7863')
    await page.getByTestId('btn-matchday-next').tap()
    await expect(page.getByTestId('league-fixtures')).toHaveAttribute('data-matchday', '5')
    await expect(page.locator('[data-testid^="fixture-"][data-own="true"]')).toHaveCount(1)
    await page.getByTestId('tab-home').tap()
  })

  test('UI-145: Tables opens on the user\'s division and shows another league\'s table, fixtures and scorers once picked', async () => {
    await page.getByTestId('tab-league').tap()
    const heading = page.getByTestId('tables-division')
    const own = Number(await heading.getAttribute('data-division'))
    await expect(page.getByTestId(`table-row-${started.clubId}`)).toBeVisible()
    const sheet = await openCompetitions(page)
    await expect(sheet.locator('[data-testid^="comp-league-"]')).toHaveCount(4)
    const other = sheet.locator('[data-testid^="comp-league-"][data-own="false"]').first()
    const league = Number((await other.getAttribute('data-testid'))!.replace('comp-league-', ''))
    await page.getByTestId('btn-comp-cancel').tap()
    await expect(sheet).toBeHidden()
    await pickCompetition(page, `division-${2 * league + 1}`)
    await expect(heading).toHaveAttribute('data-division', String(2 * league + 1))
    await expect(heading).toHaveText(fill(en['division.1'], { league: en[`league.genitive.${league}` as keyof typeof en] }))
    const rows = await tableRows(page)
    expect(rows.map((r) => r.clubId)).not.toContain(started.clubId)
    for (const r of rows) { expect(r.played, `club ${r.clubId}`).toBe(3); expect(r.own).toBe(false) }
    await expect(page.getByTestId('you')).toHaveCount(0)
    await expect(page.getByTestId('league-progress')).toHaveText(fill(en['league.progress'], { played: 3, total: 38 }))
    const ids = new Set(rows.map((r) => String(r.clubId)))
    await page.getByTestId('tab-league-fixtures').tap()
    await expect(page.getByTestId('league-fixtures')).toHaveAttribute('data-matchday', '4')
    await page.getByTestId('btn-matchday-previous').tap()
    const fixtures = page.locator('[data-testid^="fixture-"]')
    await expect(fixtures).toHaveCount(10)
    await expect(fixtures.first()).not.toHaveAttribute('data-score', '')
    for (const [home, away] of await fixtures.evaluateAll((els) => els.map((e) => [e.getAttribute('data-home')!, e.getAttribute('data-away')!]))) {
      expect(ids.has(home) && ids.has(away), `${home}-${away}`).toBe(true)
    }
    await page.getByTestId('tab-league-scorers').tap()
    const scorers = page.locator('[data-testid^="scorer-"][data-club]')
    await expect(scorers.first()).toBeVisible()
    for (const club of await scorers.evaluateAll((els) => els.map((e) => e.getAttribute('data-club')!))) expect(ids.has(club), club).toBe(true)
    await page.getByTestId('tab-home').tap()
    await page.getByTestId('tab-league').tap()
    await expect(heading).toHaveAttribute('data-division', String(own))
    await expect(page.getByTestId(`table-row-${started.clubId}`)).toBeVisible()
    await page.getByTestId('tab-home').tap()
  })

  let lowest = 100
  test('UI-035: simulate-to does not stop when an injury or a suspension hits the user\'s eleven: the engine replaces the clone and no lineup decision is raised (GQ-6)', async () => {
    test.setTimeout(600_000)
    if (await page.getByTestId('btn-fix-lineup').isVisible()) await autoPick(page)
    lowest = await checkStarters(page)
    await simulate(page, 'next-window')
    await stopped(page)
    await expect(page.locator('[data-testid="decision"][data-kind="lineup-invalid"]')).toHaveCount(0)
    await expect(page.getByTestId('home-lineup-problem')).toHaveCount(0)
    await expect(page.getByTestId('btn-fix-lineup')).toHaveCount(0)
  })

  test('UI-092: after the run the Home\'s starters are 11 clones fit to play, and the decisions block names no lineup item', async () => {
    if (await page.getByTestId('home-starters').isVisible()) {
      await expect(starters(page)).toHaveCount(11)
      await expect(page.getByTestId('home-starters').getByTestId('injury-tag')).toHaveCount(0)
    }
    await expect(page.getByTestId('btn-auto-lineup')).toHaveCount(0)
    await expect(page.locator('[data-testid="decision"][data-kind="lineup-invalid"]')).toHaveCount(0)
  })

  test('UI-037: simulate-to does not stop when a starter\'s condition is low', async () => {
    // the eleven started the run below full condition, and the run played on to the window
    expect(lowest).toBeLessThan(90)
    await page.getByTestId('tab-league').tap()
    const rows = await tableRows(page)
    expect(rows[0].played).toBeGreaterThan(3)
    await page.getByTestId('tab-home').tap()
  })

  test('UI-094: Squad, opened after the run, holds a full eleven and bench with no injured clone, and lists no lineup problem', async () => {
    await page.getByTestId('tab-squad').tap()
    await expect(page.getByTestId('lineup')).toHaveAttribute('data-ready', 'true')
    await expect(page.locator('[data-section="starter"] [data-testid^="pick-"]')).toHaveCount(11)
    await expect(page.locator('[data-section="bench"] [data-testid^="pick-"]')).toHaveCount(7)
    await expect(page.locator('[data-section="starter"] [data-testid="injury-tag"], [data-section="bench"] [data-testid="injury-tag"]')).toHaveCount(0)
    await expect(page.getByTestId('tactics-problems')).toHaveCount(0)
    await page.getByTestId('tab-home').tap()
  })

  test('UI-3411: the line that says why the simulation stopped goes with the next window day', async () => {
    await expect(page.getByTestId('simulate-stop')).toHaveAttribute('data-reason', 'target-reached')
    await nextWindowDay(page)
    await homeAfter(page, 60_000)
    await expect(page.getByTestId('home-phase')).toContainText('Winter window, day 2 of 10')
    await expect(page.getByTestId('simulate-stop')).toHaveCount(0)
  })

  test('UI-3170: a Simulate to run over a matchday of the user\'s ends on the round\'s results, and Result only on the next match still opens its summary', async () => {
    test.setTimeout(600_000)
    await toMatchday(page)
    await expect(page.getByTestId('home-phase')).toContainText('Matchday 20')
    const fixtures = page.getByTestId('league-fixtures')
    await page.getByTestId('tab-league').tap()
    await page.getByTestId('tab-league-fixtures').tap()
    await expect(fixtures).toBeVisible()
    for (let m = Number(await fixtures.getAttribute('data-matchday')); m < 21; m++) {
      await page.getByTestId('btn-matchday-next').tap()
      await expect(fixtures).toHaveAttribute('data-matchday', String(m + 1))
    }
    await expect(fixtures).toHaveAttribute('data-matchday', '21')
    // no summary screen shows during the run
    await page.evaluate(() => {
      const w = window as unknown as { __g314: string[], __g314Obs?: MutationObserver }
      w.__g314Obs?.disconnect()
      w.__g314 = []
      const look = () => {
        for (const id of ['screen-matchday-result', 'screen-cup-result', 'screen-friendly-result']) {
          const el = document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
          if (el && el.getClientRects().length > 0 && !w.__g314.includes(id)) w.__g314.push(id)
        }
      }
      look()
      w.__g314Obs = new MutationObserver(look)
      w.__g314Obs.observe(document.body, { subtree: true, childList: true, attributes: true })
    })
    await page.getByTestId('btn-simulate-here').tap()
    await page.getByTestId('btn-simulate-matchday').tap()
    await expect(page.getByTestId('screen-round-results')).toBeVisible({ timeout: 600_000 })
    const shown = await page.evaluate(() => {
      const w = window as unknown as { __g314: string[], __g314Obs?: MutationObserver }
      w.__g314Obs?.disconnect()
      return w.__g314
    })
    expect(shown, 'no summary screen shown during the run').toEqual([])
    await expect(page.locator('[data-testid="screen-matchday-result"], [data-testid="screen-cup-result"], [data-testid="screen-friendly-result"]')).toHaveCount(0)
    await expect(page.getByTestId('round-league')).toHaveAttribute('data-matchday', '20')
    const rows = page.getByTestId('round-fixture')
    await expect(rows).toHaveCount(10)
    await expect(rows.first()).toHaveAttribute('data-own', 'true')
    await expect(page.locator('[data-testid="round-fixture"][data-own="true"]')).toHaveCount(1)
    const shots = process.env.G314_SHOTS
    if (shots) {
      fs.mkdirSync(shots, { recursive: true })
      for (const [name, size] of [['g314-results-phone.png', { width: 360, height: 780 }], ['g314-results-landscape.png', { width: 1200, height: 673 }]] as const) {
        await page.setViewportSize(size)
        await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
        await page.screenshot({ path: `${shots}/${name}` })
      }
      await page.setViewportSize({ width: 390, height: 844 })
    }
    await rows.first().getByTestId('btn-open-report').tap()
    await expect(page.getByTestId('screen-match-report')).toBeVisible()
    await expect(page.getByTestId('result-own')).toBeVisible({ timeout: MATCH_MS })
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-round-results')).toBeVisible()
    await page.getByTestId('btn-results-continue').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await homeSettled(page, 60_000)
    await expect(page.getByTestId('home-phase')).toContainText('Matchday 21')
    if (await page.getByTestId('btn-fix-lineup').isVisible()) await autoPick(page)
    await goKey(page, 'play-matchday').tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    await page.getByTestId('btn-result-only').tap()
    await expect(page.getByTestId('screen-matchday-result')).toBeVisible({ timeout: MATCH_MS })
    await expect(page.getByTestId('screen-matchday-result')).toContainText('21')
    await throughSummary(page)
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })
})

test.describe('the lineup the auto-pick left, through a season', () => {
  test.describe.configure({ mode: 'serial' })
  let p2: Page
  test.beforeAll(async ({ browser: b }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(b, { viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p2 = await context.newPage()
    await toHome(p2, SEED2)
    await toMatchday(p2)
  })
  test.afterAll(async () => { await p2.context().close() })

  test('UI-038: simulate-to stops at the next window day', async () => {
    test.setTimeout(600_000)
    // a bid for one of his clones may stop the run before the window: he walks away from it and simulates on
    await simulateOn(p2, 'next-window', p2.locator('[data-testid="simulate-stop"][data-reason="target-reached"]'), 600_000)
    await expect(p2.getByTestId('home-phase')).toContainText('Winter window, day 1 of 10')
  })

  test('UI-177: the issue that opens the winter window carries the renewal notice again, with the contracts ending this season and those ending next season, in the Home\'s notice, which page 100 leaves them to', async () => {
    await expect(p2.getByTestId('contracts-notice')).toBeVisible()   // Home is back from the run's round results
    const seasons = await p2.getByTestId('contracts-notice-season').evaluateAll((els) => els.map((e) => e.getAttribute('data-season')))
    expect(seasons.length).toBeGreaterThan(0)
    expect(seasons.every((x) => x === '1' || x === '2')).toBe(true)
    expect(seasons).toEqual([...seasons].sort())
    expect([...(await rowTexts(p2, 'hl:contracts-ending', 'tt-100')).keys()]).toEqual([])
    // WM-253: from the winter window another club may sign a season-1 clone on a pre-contract, which ends his renewal, so UI-178
    // falls back on the season-2 list, which the user may renew as well
    const list = (n: 1 | 2) => p2.getByTestId('contracts-notice').locator(`[data-testid="contracts-notice-season"][data-season="${n}"] li[data-clone]`)
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-clone')!))
    ending = [...await list(1), ...await list(2)]
  })

  test('UI-034: simulate-to shows progress and Cancel stops it between matchdays', async () => {
    test.setTimeout(600_000)
    // a bid that waits before the run or during it is the manager's to answer, so one run reaches the matchday
    await simulateOn(p2, 'season-end', p2.getByTestId('simulate-progress').filter({ hasText: /Matchday (2[0-9]) of 38/ }), 300_000)
    await p2.getByTestId('btn-cancel').tap()
    await stopped(p2)
    await expect(p2.getByTestId('simulate-stop')).toHaveAttribute('data-reason', 'cancelled')
    await expect(p2.getByTestId('simulate-stop')).toContainText(/after matchday \d+/)
    // the run is cancelled where the machine's speed puts it, which may be the day of a cup match
    await expect(p2.getByTestId('home-phase')).toContainText(/Matchday|Cup match/)
    await p2.getByTestId('tab-league').tap()
    // on a cup day Tables opens on that cup's Fixtures (UI-652)
    await openSection(p2, 'leagues')
    await p2.getByTestId('tab-league-table').tap()
    const rows = await tableRows(p2)
    const counts = new Set(rows.map((r) => r.played))
    expect(counts.size).toBe(1)
    const n = [...counts][0]
    expect(n).toBeGreaterThan(19)
    expect(n).toBeLessThan(38)
    await p2.getByTestId('tab-home').tap()
  })

  test('UI-178: on a matchday Renew contract on the card opens the terms sheet; an offer at the demand is answered when the matchday is played, and Transfers lists the renewal under During the season', async () => {
    test.setTimeout(300_000)
    await homeSettled(p2, 60_000)
    expect(ending.length).toBeGreaterThan(0)
    if (await p2.getByTestId('tab-continue').getAttribute('data-action') === 'play-cup-day') await playCupDay(p2)
    await homeSettled(p2, 60_000)
    await openOwnSquad(p2)
    // a clone may refuse at his own demand (WM-96, WM-98), and which one does depends on the matchday the run was cancelled on, so
    // up to three are offered theirs and the deal read is one of those who signed
    const offers: { id: string; wageK: number }[] = []
    for (const id of ending) {
      if (offers.length === 3) break
      const row = p2.getByTestId(`open-card-${id}`)
      if (!(await row.isVisible())) continue
      await row.tap()
      // the card read at the career's version, so its action bar follows the engine
      await expect(p2.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
      if (await p2.getByTestId('btn-card-renew').isVisible()) {
        await p2.getByTestId('btn-card-renew').tap()
        const demand = p2.getByTestId('terms-demand')
        const wageK = Number(await demand.getAttribute('data-k')) / 38
        await expect(p2.getByTestId('terms-sheet')).toContainText(en['terms.answer-matchday'])
        await p2.getByTestId('btn-terms-offer').tap()
        await expect(p2.getByTestId('terms-sheet')).toHaveCount(0)
        await expect(p2.getByTestId('btn-card-renew')).toHaveCount(0)
        offers.push({ id, wageK })
      }
      await p2.getByTestId('btn-card-close').tap()
    }
    expect(offers.length).toBeGreaterThan(0)
    await p2.getByTestId('tab-home').tap()
    // the talks wait on the clone, so nothing blocks the matchday
    await expectGoHold(p2, 'play-matchday', '')
    const md = Number((await p2.getByTestId('home-phase').innerText()).match(/Matchday (\d+)/)![1])
    await playMatchday(p2)
    // the next date is the following matchday, or a cup match before it
    await expect(p2.getByTestId('home-phase')).toContainText(new RegExp(`Matchday ${md + 1}\\b|Cup match`), { timeout: MATCH_MS })
    await openTransfers(p2)
    await expect(p2.getByTestId('screen-transfers')).toBeVisible()
    for (let n = 0; n < 20 && await p2.getByTestId('btn-transfers-more').isVisible(); n++) await p2.getByTestId('btn-transfers-more').tap()
    const termsOf = (id: string) => p2.getByTestId('tt-120').locator(`.sr-only p[data-row$="-${id}"][data-row^="terms:"]`)
    const signed: { id: string; wageK: number }[] = []
    await expect.poll(async () => {
      for (const o of offers) if (await termsOf(o.id).count()) { signed.push(o); break }
      return signed.length > 0
    }, { message: 'one of the clones offered his demand signed' }).toBe(true)
    const { id: cloneId, wageK } = signed[0]
    const terms = termsOf(cloneId)
    await expect(terms).toHaveCount(1)
    // the terms row says the wage a season and the seasons in words
    await expect(terms).toContainText(`${formatCredits(wageK * 38)} ${en['money.a-season']} for `)
    await expect(p2.getByTestId('tt-120')).toContainText(new RegExp(en['transfers.window.season'], 'i'))
    await transfersToHome(p2)
    await expect(p2.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-031: "Simulate to season end" reaches the Season complete screen with the final table', async () => {
    test.setTimeout(600_000)
    // Season end runs on autopilot, so one run reaches the results of the user's last match of the season: matchday 38's, or a cup
    // final's when his club plays one after it
    await simulate(p2, 'season-end')
    await expect(p2.getByTestId('screen-round-results')).toBeVisible({ timeout: 600_000 })
    await expect(p2.getByTestId('screen-matchday-result')).toHaveCount(0)
    const last = p2.locator('[data-testid="round-league"][data-matchday="38"], [data-testid="round-cup"][data-stage="final"]:has([data-own="true"])')
    await expect(last).toHaveCount(1)
    await expect(last.locator('[data-own="true"]')).toHaveCount(1)
    await p2.getByTestId('btn-results-continue').tap()
    await expect(p2.getByTestId('screen-season-complete')).toBeVisible()
    const rows = await tableRows(p2)
    for (const r of rows) expect(r.played).toBe(38)
    expect(rows.filter((r) => r.own)).toHaveLength(1)
    const prima = (await p2.getByTestId('mark-champion').count()) === 1
    if (prima) await expect(p2.getByTestId('mark-relegated')).toHaveCount(3)
    else {
      await expect(p2.getByTestId('mark-promoted')).toHaveCount(3)
      await expect(p2.getByTestId('mark-leaves')).toHaveCount(3)
    }
    await expect(p2.getByTestId('season-position')).toBeVisible()
    await p2.getByTestId('btn-season-home').tap()
    await expect(p2.getByTestId('screen-home')).toBeVisible()
  })

  test('P6: the Tables tab, its Fixtures and Top scorers, another league\'s table, and Home answer within 100 ms and show within 200 ms at 4× CPU throttling', async ({}, info) => {
    test.info().annotations.push({ type: 'cpu-throttle', description: '4' })
    await throttle(p2)
    const timings: Timing[] = []
    const tap = async (name: string, target: Locator, ready: string) => { await p2.waitForTimeout(500); timings.push(await measureTap(p2, info, name, target, ready)) }
    await tap('Home → Tables', p2.getByTestId('tab-league'), '[data-testid="league-table"]')
    await tap('Table → Fixtures', p2.getByTestId('tab-league-fixtures'), '[data-testid^="fixture-"]')
    await tap('Fixtures → Top scorers', p2.getByTestId('tab-league-scorers'), '[data-testid="league-scorers"]')
    await tap('Top scorers → Table', p2.getByTestId('tab-league-table'), '[data-testid="league-table"]')
    const own = await p2.getByTestId('tables-division').getAttribute('data-division')
    const sheet = await openCompetitions(p2)
    const other = sheet.locator('[data-testid^="comp-league-"][data-own="false"]').first().locator('[data-testid^="pick-division-"]').first()
    await tap('Table → another league', other, `[data-testid="tables-division"]:not([data-division="${own}"]) ~ ul [data-testid^="table-row-"]`)
    await tap('Tables → Home', p2.getByTestId('tab-home'), '[data-testid="home-facts"]')
    await throttle(p2, 1)
    for (const t of timings) expectWithinP6(t)
  })

  test('P6: Transfers with the season\'s deals opens, scrolls and shows more within 100 ms at 4× CPU throttling', async ({}, info) => {
    test.info().annotations.push({ type: 'cpu-throttle', description: '4' })
    await throttle(p2)
    const timings: Timing[] = []
    // Transfers opens from the Market's head
    await p2.getByTestId('tab-market').tap()
    await expect(p2.getByTestId('screen-market')).toBeVisible()
    await p2.waitForTimeout(500)
    timings.push(await measureTap(p2, info, 'Market → Transfers', p2.getByTestId('btn-open-transfers'), '[data-testid="tt-120"] .tt-grid > div'))
    const grid = p2.getByTestId('tt-120').locator('.tt-grid > div')
    const before = await grid.count()
    // the season holds more deals than the first page writes
    await expect(p2.getByTestId('btn-transfers-more')).toBeVisible()
    const scroll = await p2.evaluate(() => new Promise<number>((done) => {
      const t0 = performance.now()
      window.scrollTo(0, document.documentElement.scrollHeight)
      requestAnimationFrame(() => requestAnimationFrame(() => done(Math.round(performance.now() - t0))))
    }))
    const scrolled = { name: 'Transfers scroll to the end', response: scroll, ready: scroll }
    info.annotations.push({ type: 'p6', description: JSON.stringify(scrolled) })
    timings.push(scrolled)
    await p2.waitForTimeout(500)
    timings.push(await measureTap(p2, info, 'Transfers → more deals', p2.getByTestId('btn-transfers-more'), `[data-testid="tt-120"] .tt-grid > div:nth-child(${before + 1})`))
    await throttle(p2, 1)
    await transfersToHome(p2)
    await expect(p2.getByTestId('screen-home')).toBeVisible()
    for (const t of timings) expectWithinP6(t)
  })


  test('UI-050: after a simulated season, the summary opened from the Home shows the champion, every clone tied for the most goals as top scorer and each club\'s merit and popularity shares and popularity change', async () => {
    season1.shirts = await squadShirts(p2)
    await expect(goKey(p2, 'continue')).toBeVisible()
    await openWorld(p2)
    await p2.getByTestId('btn-open-season').tap()
    await expect(p2.getByTestId('screen-season-complete')).toBeVisible()
    const summary = p2.getByTestId('season-summary')
    await expect(summary).toBeVisible()
    const own = await summary.getAttribute('data-division')
    season1.champion = Number(await p2.getByTestId('season-champion').getAttribute('data-club'))
    const rows = await tableRows(p2)
    expect(season1.champion).toBe(rows[0].clubId)
    const ownIndex = rows.findIndex((r) => r.own)
    const position = p2.getByTestId('season-position')
    season1.position = Number((await position.innerText()).match(/finished (\d+)/)![1])
    expect(ownIndex + 1).toBe(season1.position)
    // G368: the sentence names the adjacent club level on points and the criterion, or says only the position; the note is for
    // any other tie on points in the table shown
    const above = ownIndex > 0 && rows[ownIndex - 1].points === rows[ownIndex].points ? rows[ownIndex - 1] : null
    const below = ownIndex + 1 < rows.length && rows[ownIndex + 1].points === rows[ownIndex].points ? rows[ownIndex + 1] : null
    const tie = above ?? below
    if (tie) {
      const tieBy = await position.getAttribute('data-tie')
      expect(tieBy).not.toBeNull()
      expect(['head-to-head', 'goal-difference', 'goals-scored', 'lots']).toContain(tieBy)
      await expect(position).toHaveAttribute('data-tie-club', String(tie.clubId))
      const tiedName = (await p2.getByTestId(`table-row-${tie.clubId}`).locator('.club-name > *').first().innerText()).trim()
      expect((await position.innerText()).trim()).toBe(fill(en['season.position-tied'], {
        position: season1.position, clubs: rows.length, club: tiedName,
        reason: en[`season.tie.${tieBy}` as keyof typeof en],
      }))
    } else {
      await expect(position).not.toHaveAttribute('data-tie')
      expect((await position.innerText()).trim()).toBe(fill(en['season.position'], { position: season1.position, clubs: rows.length }))
    }
    const groups = new Map<number, number[]>()
    for (const r of rows) groups.set(r.points, [...(groups.get(r.points) ?? []), r.clubId])
    const otherTie = [...groups.values()].some((g) => g.length >= 2 && !(tie && g.length === 2 && g.includes(rows[ownIndex].clubId) && g.includes(tie.clubId)))
    await expect(p2.getByTestId('season-ties-note')).toHaveCount(otherTie ? 1 : 0)
    if (otherTie) await expect(p2.getByTestId('season-ties-note')).toHaveText(en['season.ties-note'])
    // every scorer listed has the same goals, the most (GQ-8)
    const goals = await p2.locator('[data-testid^="season-scorer-"]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-goals'))))
    expect(goals.length).toBeGreaterThan(0)
    expect(new Set(goals).size).toBe(1)
    // each club once, in table order, with its merit share and popularity before and after
    const clubs = await p2.locator('[data-testid^="season-club-"]').evaluateAll((els) => els.map((e) => ({
      clubId: Number(e.getAttribute('data-testid')!.replace('season-club-', '')), merit: Number(e.getAttribute('data-merit')),
      share: Number(e.getAttribute('data-popularity-share')),
      from: Number(e.getAttribute('data-from')), to: Number(e.getAttribute('data-to')),
    })))
    expect(clubs.map((c) => c.clubId)).toEqual(rows.map((r) => r.clubId))
    for (let i = 1; i < clubs.length; i++) expect(clubs[i].merit).toBeLessThan(clubs[i - 1].merit)
    for (const c of clubs) expect(c.share).toBeGreaterThan(0)
    expect(clubs.some((c) => c.from !== c.to)).toBe(true)
    await expect(p2.getByTestId('season-clubs-note')).toHaveText(en['season.clubs-note'])
    await expect(p2.getByTestId('ledger-budget')).toBeVisible()
    await expect(p2.getByTestId('ledger-media-merit')).toBeVisible()
    const mine = clubs[rows.findIndex((r) => r.own)]
    expect(mine.merit).toBe(Number(await p2.getByTestId('ledger-media-merit').locator('[data-k]').first().getAttribute('data-k')))
    expect(mine.share).toBe(Number(await p2.getByTestId('ledger-media-popularity').locator('[data-k]').first().getAttribute('data-k')))
    // another division through the picker: its own 20 clubs
    const other = await p2.getByTestId('season-division').locator('option').evaluateAll((els, mine) => els.map((e) => (e as HTMLOptionElement).value).find((v) => v !== mine)!, own)
    await p2.getByTestId('season-division').selectOption(other)
    await expect(p2.getByTestId('season-summary')).toHaveAttribute('data-division', other)
    const theirs = await tableRows(p2)
    expect(theirs.some((r) => r.own)).toBe(false)
    // G368: another division has no user tie, so the note shows when any two clubs are level on points
    const otherTied = new Set(theirs.map((r) => r.points)).size < theirs.length
    await expect(p2.getByTestId('season-ties-note')).toHaveCount(otherTied ? 1 : 0)
    if (otherTied) await expect(p2.getByTestId('season-ties-note')).toHaveText(en['season.ties-note'])
    await expect(p2.getByTestId('season-finances')).toHaveCount(0)
    await p2.getByTestId('btn-season-home').tap()
    await expect(p2.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-057: the summary marks the promotion, relegation and exit places of the user\'s division, and History lists the season\'s cup winners', async () => {
    await openWorld(p2)
    await p2.getByTestId('btn-open-season').tap()
    await expect(p2.getByTestId('season-summary')).toBeVisible()
    if ((await p2.getByTestId('mark-champion').count()) === 1) await expect(p2.getByTestId('mark-relegated')).toHaveCount(3)
    else {
      await expect(p2.getByTestId('mark-promoted')).toHaveCount(3)
      await expect(p2.getByTestId('mark-leaves')).toHaveCount(3)
    }
    const winners = p2.getByTestId('season-cup-winner')
    await expect(winners).toHaveCount(6)
    season1.cups = (await winners.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-club'))))).sort((a, b) => a - b)
    await p2.getByTestId('btn-season-home').tap()
    await openWorld(p2)
    await p2.getByTestId('btn-open-history').tap()
    await expect(p2.getByTestId('screen-history')).toBeVisible()
    await expect(p2.getByTestId('history-season-1').getByTestId('history-cup-winner')).toHaveCount(6)
    const listed = await p2.getByTestId('history-season-1').getByTestId('history-cup-winner').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-club'))))
    expect(listed.sort((a, b) => a - b)).toEqual(season1.cups)
    await backHome(p2)
  })

  test('UI-859: the season summary names the champion and each cup winner with no sponsor beside them', async () => {
    await openWorld(p2)   // the season summary opens from the Almanac's World tab
    await p2.getByTestId('btn-open-season').tap()
    await expect(p2.getByTestId('season-summary')).toBeVisible()
    await expect(p2.getByTestId('season-champion')).toBeVisible()
    await expect(p2.getByTestId('season-cup-winner')).toHaveCount(6)
    // the clubs' brands, which the old screen read before drawing a sponsor, have answered
    await p2.waitForTimeout(1000)
    await expect(p2.getByTestId('season-champion-sponsor')).toHaveCount(0)
    await expect(p2.getByTestId('season-cup-sponsor')).toHaveCount(0)
    await expect(p2.getByTestId('season-summary').locator('[data-brand]')).toHaveCount(0)
    expect(await p2.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await sponsorsInside(p2, 'season-summary')
    // for UI-860: whether the rollover moves the user's club to another division, and when his sponsor's contract ends
    season1.moved = await p2.locator('[data-testid^="table-row-"][data-own="true"]').locator('[data-testid="mark-promoted"], [data-testid="mark-relegated"]').count() > 0
    await p2.getByTestId('btn-season-home').tap()
    await expect(p2.getByTestId('screen-home')).toBeVisible()
    await p2.getByTestId('tab-market').tap()
    await p2.getByTestId('tab-market-finances').tap()
    season1.sponsor = Number(await p2.getByTestId('finances-sponsor').getAttribute('data-brand'))
    season1.sponsorUntil = Number(await p2.getByTestId('finances-sponsor-until').getAttribute('data-season'))
    await p2.getByTestId('tab-home').tap()
    await expect(p2.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-055: History lists the season-1 champion of every division and the user\'s finish', async () => {
    await openWorld(p2)
    await p2.getByTestId('btn-open-history').tap()
    const s1 = p2.getByTestId('history-season-1')
    await expect(s1).toHaveAttribute('data-champion', String(season1.champion))
    await expect(s1).toHaveAttribute('data-position', String(season1.position))
    await expect(s1.getByTestId('history-champion')).toHaveCount(8)
    await expect(s1.locator(`[data-testid="history-champion"][data-club="${season1.champion}"]`)).toHaveCount(1)
    await expect(s1.getByTestId('history-finish')).toContainText(String(season1.position))
    await backHome(p2)
  })

  test('P6: the season summary and History open from the Almanac\'s World tab, and the Home again, within 100 ms and show within 200 ms at 4× CPU throttling, at 390 px and on the tablet', async ({}, info) => {
    test.info().annotations.push({ type: 'cpu-throttle', description: '4' })
    const timings: Timing[] = []
    for (const size of [{ width: 390, height: 844 }, { width: 1200, height: 790 }]) {
      await p2.setViewportSize(size)
      await throttle(p2)
      const tap = async (name: string, target: Locator, ready: string) => { await p2.waitForTimeout(500); timings.push(await measureTap(p2, info, `${size.width}: ${name}`, target, ready)) }
      // the career's seasons stand under the Almanac's World tab
      await openWorld(p2)
      await tap('World → Season summary', p2.getByTestId('btn-open-season'), '[data-testid="season-champion"]')
      await tap('Season summary → Home', p2.getByTestId('btn-season-home'), '[data-testid="home-facts"]')
      await openWorld(p2)
      await tap('World → History', p2.getByTestId('btn-open-history'), '[data-testid="history-season-1"]')
      await tap('History → World', p2.getByTestId('btn-back'), '[data-testid="almanac-world-keys"]')
      await throttle(p2, 1)
      await backHome(p2)
    }
    await p2.setViewportSize({ width: 390, height: 844 })
    for (const t of timings) expectWithinP6(t)
  })

  test('UI-053: Continue opens the youth draft; the newspaper\'s youth-draft item opens the board, a Pick there drafts the prospect, the draft continues, and Back returns to the newspaper', async () => {
    test.setTimeout(300_000)
    await answerDecisions(p2)
    await goKey(p2, 'continue').tap()
    await expect(p2.locator('[data-testid="decision"][data-kind="youth-pick"]')).toBeVisible({ timeout: 120_000 })
    await p2.getByTestId('btn-open-youth-draft').tap()
    await expect(p2.getByTestId('screen-youth-draft')).toBeVisible()
    await expect(p2.getByTestId('youth-clock')).toHaveAttribute('data-own', 'true')
    await expect(p2.getByTestId('youth-clock')).toContainText('Round 1')
    const row = p2.locator('[data-testid^="row-clone-"]').first()
    await expect(row).toBeVisible()
    season1.picked = Number((await row.getAttribute('data-testid'))!.replace('row-clone-', ''))
    await row.getByTestId('btn-pick').tap()
    // the AI clubs pick up to the user's second turn, and the board shows it without the prospect drafted
    await expect(p2.getByTestId('youth-clock')).toContainText('Round 2', { timeout: 120_000 })
    await expect(p2.getByTestId('youth-clock')).toHaveAttribute('data-own', 'true')
    await expect(p2.getByTestId(`row-clone-${season1.picked}`)).toHaveCount(0)
    await p2.getByTestId('btn-back').tap()
    await expect(p2.getByTestId('screen-home')).toBeVisible()
    await expect(p2.locator('[data-testid="decision"][data-kind="youth-pick"]')).toBeVisible()
  })

  test('UI-051: the retirements list, opened from the Almanac\'s World tab in the youth draft, shows the season each DNA returns', async () => {
    await openWorld(p2)
    await p2.getByTestId('btn-open-retirements').tap()
    await expect(p2.getByTestId('screen-retirements')).toBeVisible()
    const rows = p2.locator('[data-testid^="retired-"][data-returns]')
    await expect(rows.first()).toBeVisible()
    for (const r of await rows.all()) {
      const returns = Number(await r.getAttribute('data-returns'))
      expect(returns).toBeGreaterThan(1)
      await expect(r.getByTestId('retired-returns')).toContainText(`season ${returns}`)
    }
    await backHome(p2)
  })

  test('UI-139: Retirements shows each clone\'s name, age, clubs and the season its DNA returns; YouthDraft rows lead with the DNA\'s name in both modes of the switch', async () => {
    await openWorld(p2)
    await p2.getByTestId('btn-open-retirements').tap()
    const rows = p2.locator('[data-testid^="retired-"][data-returns]')
    await expect(rows.first()).toBeVisible()
    for (const r of await rows.all()) {
      expect((await r.getByTestId('retired-name').innerText()).trim()).not.toBe('')
      await expect(r.getByTestId('retired-record')).toContainText(`Age ${await r.getAttribute('data-age')}`)
      await expect(r.getByTestId('retired-returns')).toContainText(String(await r.getAttribute('data-returns')))
    }
    expect(await p2.getByTestId('retired-clubs').count()).toBeGreaterThan(0)
    // the name switch shows the legend's name in the DNA view (DEC-25)
    const first = rows.first().getByTestId('retired-name')
    const clone = await first.innerText()
    await p2.getByTestId('btn-name-switch').tap()
    await expect(first).not.toHaveText(clone)
    await p2.getByTestId('btn-name-switch').tap()
    await expect(first).toHaveText(clone)
    await backHome(p2)
    await p2.getByTestId('btn-open-youth-draft').tap()
    const row = p2.locator('[data-testid^="row-clone-"]').first()
    const dna = await row.getByTestId('row-dna-name').innerText()
    await p2.getByTestId('btn-name-switch').tap()
    await expect(p2.getByTestId('btn-name-switch')).toHaveAttribute('aria-pressed', 'true')
    await expect(row.getByTestId('row-dna-name')).toHaveText(dna)
    await p2.getByTestId('btn-name-switch').tap()
    await expect(p2.getByTestId('btn-name-switch')).toHaveAttribute('aria-pressed', 'false')
    await expect(row.getByTestId('row-dna-name')).toHaveText(dna)
    await p2.getByTestId('btn-back').tap()
    await expect(p2.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-095: on the user\'s youth-draft turn the item\'s Auto-pick drafts a prospect, and the summer day-1 issue names the pick', async () => {
    test.setTimeout(900_000)
    // UI-053 left the career on the user's second youth pick
    if (!(await p2.getByTestId('btn-auto-youth').isVisible())) await simulate(p2, 'next-window')
    let picks = 0
    for (let n = 0; n < 60; n++) {
      // the youth pick waits like any decision, so Simulate stays disabled until it is made
      await homeAfter(p2, 600_000)
      if (await goKey(p2, 'advance-window-day').isVisible()) break
      const auto = p2.getByTestId('btn-auto-youth')
      if (await auto.isVisible()) {
        await expect(p2.locator('[data-testid="decision"][data-kind="youth-pick"]')).toBeVisible()
        await auto.tap()
        picks++
        continue
      }
      await answerDecisions(p2)
      if (await goKey(p2, 'continue').isVisible()) await goKey(p2, 'continue').tap()
      else await simulate(p2, 'next-window')
    }
    expect(picks).toBeGreaterThan(0)
    await expect(p2.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
    await expect(p2.getByTestId('home-phase')).toContainText('Season 2')
    expect((await rowTexts(p2, 'hl:youth-pick:', 'tt-100')).size).toBeGreaterThan(0)
  })

  test('UI-137: the first issue of a summer prints a farewell article with the retired clone\'s career, and the name switch changes the names in every item of the issue', async () => {
    const farewells = await rowTexts(p2, 'hl:retired:', 'tt-100')
    expect(farewells.size).toBeGreaterThan(0)
    for (const text of farewells.values()) expect(text).toMatch(/\d+ (season|seasons)\b.*\d+ (start|starts)\b.*\d+ (goal|goals)\b|\d+ (goal|goals)\b.*\d+ (start|starts)\b.*\d+ (season|seasons)\b/)
    await p2.getByTestId('btn-open-archive').tap()
    await p2.getByTestId('archive-issue-2-s1').tap()
    await expect(p2.getByTestId('screen-newspaper-issue')).toBeVisible()
    const named = /^hl:(?:lead:)?(retired|stars|youth-pick|transfer|legend|injury):/
    const before = await rowTexts(p2, 'hl:', 'tt-141')
    await flipNames(p2)
    await expect(p2.getByTestId('btn-name-switch')).toHaveAttribute('aria-pressed', 'true')
    const after = await rowTexts(p2, 'hl:', 'tt-141')
    const keys = [...before.keys()].filter((k) => named.test(k))
    expect(keys.length).toBeGreaterThan(0)
    for (const k of keys) expect(after.get(k), k).not.toBe(before.get(k))
    await flipNames(p2)
    await expect(p2.getByTestId('btn-name-switch')).toHaveAttribute('aria-pressed', 'false')
    await p2.getByTestId('btn-back').tap()
    await p2.getByTestId('btn-back').tap()
    await expect(p2.getByTestId('screen-home')).toBeVisible()
  })


  test('UI-860: the first issue of season 2 carries the user\'s sponsor news, with its logo or name and its link, when his contract ended with season 1 or his club changed division', async () => {
    // WM-239: a contract that ended, or a club in another division, signs again at the rollover; the seed decides which holds
    const notice = p2.getByTestId('sponsor-notice')
    if (season1.sponsorUntil === 1 || season1.moved) {
      await expect(notice).toBeVisible()
      await expect(notice).toHaveAttribute('data-brand', String(season1.sponsor))
      await expectSponsor(notice)
      const link = defaultSponsor(season1.sponsor).link
      if (link) await expect(notice.getByTestId('sponsor-link')).toHaveAttribute('href', link)
      else await expect(notice.getByTestId('sponsor-link')).toHaveCount(0)
      await sponsorsInside(p2, 'sponsor-notice')
    } else await expect(notice).toHaveCount(0)
  })

  test('UI-054: season 2 opens on the summer window and shows matchday-1 fixtures', async () => {
    // the Phase row names the season, and page 100's kick-off band the next match
    await expect(p2.getByTestId('home-phase')).toContainText('Season 2')
    await expect(p2.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
    await expect(p2.getByTestId('tt-100')).toContainText(fill(en['news.kickoff'], { matchday: 1 }).toUpperCase())
    await p2.getByTestId('tab-league').tap()
    await p2.getByTestId('tab-league-fixtures').tap()
    await expect(p2.locator('[data-testid^="fixture-"]').first()).toBeVisible()
    await p2.getByTestId('tab-home').tap()
    await expect(p2.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-180: after a simulated season the Almanac of the world lists a retired clone with its clubs, seasons, goals and trophies', async () => {
    await p2.getByTestId('btn-open-almanac').tap()
    await p2.getByTestId('world-filter-players').tap()
    const rows = p2.locator('[data-testid^="world-row-"]')
    await expect(rows.first()).toBeVisible()
    const shown = await rows.count()
    expect(shown).toBeLessThanOrEqual(50)
    expect(Number(await p2.getByTestId('almanac-count').getAttribute('data-total'))).toBeGreaterThanOrEqual(shown)
    const row = rows.first()
    const seasons = await row.getAttribute('data-seasons'), goals = await row.getAttribute('data-goals'), trophies = await row.getAttribute('data-trophies')
    await row.tap()
    await expect(p2.getByTestId('screen-almanac-clone')).toBeVisible()
    await expect(p2.getByTestId('record-club').first()).toBeVisible()
    await expect(p2.getByTestId('record-totals-text')).toHaveAttribute('data-seasons', seasons!)
    await expect(p2.getByTestId('record-totals-text')).toHaveAttribute('data-goals', goals!)
    await expect(p2.getByTestId('record-season')).toHaveCount(Number(seasons))
    if (trophies === '0') await expect(p2.getByTestId('record-trophy')).toHaveCount(0)
    else await expect(p2.getByTestId('record-trophy')).toHaveCount(Number(trophies))
    await p2.getByTestId('btn-back').tap()
  })

  test('UI-175: a legend\'s page lists the clones of its DNA with their generations, and a retired clone\'s row opens its record', async () => {
    const row = p2.locator('[data-testid^="world-row-"]').first()
    const cloneId = (await row.getAttribute('data-testid'))!.replace('world-row-', '')
    await row.tap()
    await p2.getByTestId('btn-record-legend').tap()
    await expect(p2.getByTestId('screen-almanac-legend')).toBeVisible()
    const clone = p2.getByTestId(`legend-clone-${cloneId}`)
    await expect(clone).toHaveAttribute('data-living', 'false')
    const generations = await p2.locator('[data-testid^="legend-clone-"][data-generation]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-generation'))))
    expect(generations).toEqual([...generations].sort((a, b) => a - b))
    await clone.tap()
    await expect(p2.getByTestId('screen-almanac-clone')).toBeVisible()
    await p2.getByTestId('btn-back').tap()
    await p2.getByTestId('btn-back').tap()
    await p2.getByTestId('btn-back').tap()
    await p2.getByTestId('tab-home').tap()
    await expect(p2.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-190: the Almanac of the world lists the managers at work before the retired coaches, and a retired coach\'s row opens his clubs, seasons and trophies', async () => {
    await p2.getByTestId('btn-open-almanac').tap()
    await p2.getByTestId('world-filter-coaches').tap()
    const working = p2.locator('[data-testid^="manager-row-"]')
    const rows = p2.locator('[data-testid^="coach-row-"]')
    await expect(working.first()).toBeVisible()
    await expect(rows.first()).toBeVisible()
    const order = await p2.locator('[data-testid^="manager-row-"], [data-testid^="coach-row-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!))
    const firstRetired = order.findIndex((id) => id.startsWith('coach-row-'))
    expect(firstRetired, 'a retired coach follows the managers at work').toBeGreaterThan(0)
    expect(order.slice(firstRetired).every((id) => id.startsWith('coach-row-')), 'the managers at work stand before the retired').toBe(true)
    const shown = await rows.count()
    expect(shown).toBeLessThanOrEqual(50)
    expect(Number(await p2.getByTestId('almanac-count').getAttribute('data-total'))).toBeGreaterThanOrEqual(order.length)
    const row = rows.first()
    const seasons = await row.getAttribute('data-seasons'), clubs = await row.getAttribute('data-clubs'), trophies = await row.getAttribute('data-trophies')
    await row.tap()
    await expect(p2.getByTestId('screen-almanac-coach')).toBeVisible()
    await expect(p2.getByTestId('coach-record-name')).not.toBeEmpty()
    await expect(p2.locator('[data-testid="coach-record-club"]:not([data-club=""])')).toHaveCount(Number(clubs))
    await expect(p2.getByTestId('coach-record-season')).toHaveCount(Number(seasons))
    await expect(p2.getByTestId('coach-record-trophy')).toHaveCount(Number(trophies))
    await p2.getByTestId('btn-back').tap()
    await expect(p2.getByTestId('almanac-coaches')).toBeVisible()
    await p2.getByTestId('world-filter-players').tap()
    await p2.getByTestId('tab-home').tap()
    await expect(p2.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-052: a prospect drafted on the user\'s turn is in the academy in season 2', async () => {
    const squad = await squadShirts(p2)
    expect(squad.get(season1.picked)?.academy).toBe(true)
  })

  test('UI-138: after a rollover a clone that stayed shows the same shirt number, and a clone that joined shows a number of his role', async () => {
    const now = await squadShirts(p2)
    const stayed = [...now.keys()].filter((id) => season1.shirts.has(id))
    expect(stayed.length).toBeGreaterThan(10)
    for (const id of stayed) expect(now.get(id)!.shirt, `clone ${id}`).toBe(season1.shirts.get(id)!.shirt)
    // WM-147: the clones with no number at the rollover's last step, in ascending clone id, each take a number of his role: the
    // first free number of his main position's row, else the lowest free number from WM147.rest
    const joined = [...now.keys()].filter((id) => !season1.shirts.has(id)).sort((a, b) => a - b)
    expect(joined.length).toBeGreaterThan(0)
    const taken = new Set(stayed.map((id) => now.get(id)!.shirt))
    const rows: Readonly<Record<string, readonly number[]>> = WM147.classic
    const expected = joined.map((id) => {
      let n = rows[now.get(id)!.main]?.find((x) => !taken.has(x))
      if (n === undefined) for (n = WM147.rest; taken.has(n); n++);
      taken.add(n)
      return n
    })
    expect(joined.map((id) => now.get(id)!.shirt)).toEqual(expected)
  })

  test('UI-099: Transfers, opened from the button under page 100, lists the window\'s deals, each with its wage and length and a purchase with its fee', async () => {
    // the AI clubs buy from season 2 (WM-96); a purchase is listed by day 3 of its summer window
    let purchase = 0
    for (let day = 1; day <= 6 && purchase === 0; day++) {
      if (day > 1) {
        // from season 2 the AI clubs bid for the user's clones; a bid or a renewal prompt waiting for an answer holds the day
        // (GQ-9), so the user walks away and lets the clones go
        await answerDecisions(p2)
        await expectGoHold(p2, 'advance-window-day', '')
        await nextWindowDay(p2)
        await expect(p2.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day }), { timeout: 30_000 })
      }
      await openTransfers(p2)
      const tt = p2.getByTestId('tt-120')
      await expect(tt.locator('.sr-only p[data-row^="deal:"]').first()).toBeAttached()
      const terms = await tt.locator('.sr-only p[data-row^="terms:"]').allTextContents()
      // the wage a season and the seasons in words; the head line names the fee alone
      for (const row of terms) expect(row.trim()).toMatch(/^₵\d+(\.\d)?[kM] a season for \d+ seasons?$/)
      expect(await tt.locator('.sr-only p[data-row="terms-head"]').allTextContents()).toHaveLength(1)
      // a purchase's fee stands on the right of its deal's row
      const deals = await tt.locator('.sr-only p[data-row^="deal:"]').allTextContents()
      purchase = deals.filter((row) => /\s−?₵\d+(\.\d)?[kM]\s*$/.test(row)).length
      await transfersToHome(p2)
      await expect(p2.getByTestId('screen-home')).toBeVisible()
    }
    expect(purchase).toBeGreaterThan(0)
    await openTransfers(p2)
    await expect(p2.getByTestId('tt-120')).toContainText(en['transfers.window.summer'].toUpperCase())
    await transfersToHome(p2)
  })

  // from season 2 the AI clubs bid for the user's clones; the bid names the bidder and shows the fee and whether the clone starts,
  // at 360×780
  test('UI-213: a bid for the user\'s clone on Home names the bidder and shows the fee, his wage and whether he starts, with the clone who would take his slot as the Squad has them; Accept names the fee and its second tap too; it fits 360 px', async () => {
    test.setTimeout(900_000)
    await p2.setViewportSize({ width: 360, height: 780 })
    // a bid alone for its clone; two or more bids for one clone are one decision (UI-224)
    const bids = p2.locator('[data-testid="decision"][data-side="seller"]:not([data-kind="bids"])')
    // the next window days until an AI club bids, every other decision answered the plain way
    for (let n = 0; n < 20 && !(await bids.count()); n++) {
      await answerDecisions(p2)
      if (!(await inWindow(p2))) break
      const day = await p2.getByTestId('home-phase').innerText()
      await nextWindowDay(p2)
      await expect(p2.getByTestId('home-phase')).not.toHaveText(day, { timeout: 60_000 })
      await homeAfter(p2, 60_000)
    }
    await expect(bids.first(), 'an AI club bids for one of the user\'s clones in the summer window of season 2').toBeVisible()
    const negotiationId = Number(await bids.first().getAttribute('data-negotiation'))
    const item = p2.locator(`[data-testid="decision"][data-negotiation="${negotiationId}"]`)
    const cloneId = Number(await item.getAttribute('data-clone'))
    await item.scrollIntoViewIfNeeded()
    await expect(item.getByTestId('deal-facts')).toHaveAttribute('data-direction', 'sale')
    // the first line: "<bidder> wants to buy your <clone>", the clone's name opening his card
    const direction = item.getByTestId('deal-direction')
    await expect(direction.getByTestId('btn-decision-card')).toHaveAttribute('data-clone', String(cloneId))
    const name = (await direction.getByTestId('btn-decision-card').textContent())!.trim()
    const tail = fill(en['deal.sale'], { club: '', name }).trim()
    const line = (await direction.textContent())!.trim()
    expect(line.endsWith(tail)).toBe(true)
    expect(line.length).toBeGreaterThan(tail.length)
    await expect(direction).not.toHaveAttribute('data-club', '')
    // the fee bid, his wage a season and the market value
    const fee = Number(await item.getByTestId('deal-theirs').getAttribute('data-k'))
    expect(fee).toBeGreaterThan(0)
    await expect(item.getByTestId('deal-theirs')).toHaveText(formatMoney(fee))
    await expect(item.getByTestId('deal-money')).toContainText(en['deal.they-bid'])
    await expect(item.getByTestId('deal-wage')).toBeVisible()
    await expect(item.getByTestId('deal-value')).toBeVisible()
    // whether he starts, and who would take his slot
    const own = item.getByTestId('deal-own')
    const starter = (await own.getAttribute('data-starter')) === 'true'
    const cover = await own.getAttribute('data-cover')
    if (!starter) await expect(own).toHaveText(en['deal.not-starter'])
    else await expect(own).toContainText(en['deal.starter'].split('{slot}')[0] + (await own.getAttribute('data-slot')))
    // Accept names the fee; its second tap confirms the sale at that fee
    const accept = p2.getByTestId(`btn-accept-${negotiationId}`)
    await expect(accept).toHaveText(fill(en['decisions.accept-amount'], { amount: formatMoney(fee) }))
    await expectDecisionFits(p2, item)
    // the Squad lists the eleven first: the clone starts there when the bid says so, and the cover is outside the eleven
    const ids = await openOwnSquad(p2)
    expect(ids.slice(0, 11).includes(cloneId)).toBe(starter)
    if (starter && cover) expect(ids.slice(11)).toContain(Number(cover))
    await p2.getByTestId('tab-home').tap()
    await expect(item).toHaveCount(1)
    await accept.tap()
    await expect(accept).toHaveText(fill(en['decisions.confirm-sale-amount'], { amount: formatMoney(fee) }))
    await p2.getByTestId(`btn-walk-away-${negotiationId}`).tap()
    await expect(item).toHaveCount(0)
    await p2.setViewportSize({ width: 390, height: 844 })
  })

})
