// specs/game-ui-nav.tsv UI-442…UI-444: Simulate to › Next decision stops before each match of the user's club, and the stop panel
// names it. UI-474, UI-475: the stop lands on that match's pre-match, and Next decision plays none of his matches; Result only on
// the pre-match does. One test a screen of devices.ts (the phone, the MatePad in landscape and in portrait), each on a career of
// its own on seed e2e-1: the run from window day 1 lands on the pre-match of the day-5 friendly, and the Home under it names the
// friendly; a new run from that Home opens the same pre-match with nothing played; Result only plays it, and the next run stops
// before the day-9 one; on through the friendlies to matchday 1's pre-match; Play opens it too, where a stands clone put in the
// eleven from Squad plays the match; from the Home before matchday 2, Next decision opens matchday 2's pre-match with nothing
// played. The stop panel and the pre-matches are kept as screenshots (in FR_SHOTS too when it is set) and checked for cut text.
// UI-1270: on each pre-match the home club's side comes first in prematch-sides, the away club's second, so an away match shows the
// opponent first and the user's club second.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerDecisions, bootReady, expectFits, goKey, homeSettled, newCareer, runStarted, showSummary, standsIntoEleven, throughSummary } from './flow.ts'

const SEED = 'e2e-1'
const RUN_MS = 600_000
const fill = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(p[k]))
const stop = (page: Page) => page.getByTestId('simulate-stop')
const card = (page: Page) => page.getByTestId('card-next-games')

/** Start → the first coach → Draw all → the suggested club → Start career → Auto-complete → Home on summer-window day 1. */
async function toHome(page: Page): Promise<void> {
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
  await homeSettled(page, 60_000)
}

/** Where the career stands, from Home's phase line: a summer-window day as day − 100, a league matchday as its number. */
async function at(page: Page): Promise<number> {
  const phase = (await page.getByTestId('home-phase').textContent()) ?? ''
  const day = phase.match(/day (\d+) of 21/), md = phase.match(/Matchday (\d+)/)
  return day ? Number(day[1]) - 100 : md ? Number(md[1]) : NaN
}

async function nextDecision(page: Page): Promise<void> {
  await page.getByTestId('btn-simulate').tap()
  await page.getByTestId('btn-simulate-next-decision').tap()
  await runStarted(page)
}

/**
 * Next decision until it lands on a pre-match, each decision on the way answered the plain way and the run started again, never
 * past `target` (`at`'s scale). No run plays a match of the user's, so none ends on a summary. A decision may wait on the match's
 * own day, before the match (on the pack with the legends' sourced positions a bench clone of the user's draws a bid on every
 * window day); the pre-match the next run lands on is still that day's, as `expectPreMatch` checks.
 */
async function toPreMatch(page: Page, target: number): Promise<void> {
  for (let n = 0; n < 12; n++) {
    await nextDecision(page)
    await expect(page.locator('[data-testid="screen-pre-match"], [data-testid="btn-simulate"]:enabled:not([data-held]), [data-testid="btn-decisions-waiting"]').first()).toBeVisible({ timeout: RUN_MS })
    if (await page.getByTestId('screen-pre-match').isVisible()) break
    const reason = await stop(page).getAttribute('data-reason')
    expect(reason, `the run toward ${target} stopped at ${await at(page)}`).toBe('decision')
    expect(await at(page), `a decision before ${target} or on its day`).toBeLessThanOrEqual(target)
    await answerDecisions(page)
    await homeSettled(page, 60_000)
  }
  await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true')
}

/** the pre-match on screen is that of the friendly of window day `day`, or of league matchday `matchday`, against `opponent`. */
async function expectPreMatch(page: Page, at: { day: number } | { matchday: number }, opponent: { opponent: number; home: boolean }): Promise<void> {
  const pm = page.getByTestId('prematch')
  await expect(pm).toHaveAttribute('data-ready', 'true')
  if ('day' in at) await expect(pm).toHaveAttribute('data-friendly', String(at.day))
  else {
    await expect(pm).toHaveAttribute('data-friendly', '')
    await expect(pm).toHaveAttribute('data-matchday', String(at.matchday))
  }
  await expect(page.getByTestId('prematch-opponent')).toHaveAttribute('data-club', String(opponent.opponent))
  // UI-1270: the home club's side first, the away club's second
  await expect(page.getByTestId('prematch-sides').locator(':scope > section').first()).toHaveAttribute('data-testid', opponent.home ? 'prematch-own' : 'prematch-opponent')
}

/** Back from the pre-match to the Home, its action ready. */
async function backHome(page: Page): Promise<void> {
  await page.getByTestId('btn-back').tap()
  await expect(page.getByTestId('screen-home')).toBeVisible()
  await expect(page.locator('[data-testid="btn-simulate"]:enabled:not([data-held])')).toBeVisible({ timeout: 60_000 })
}

/** The pre-match's Result only: the match played, its summary and the round's results walked through to the Home. */
async function resultOnly(page: Page): Promise<void> {
  await page.getByTestId('btn-result-only').tap()
  await throughSummary(page, RUN_MS)
  await homeSettled(page, 60_000)
}

/** The stop line for the Next games card's entry `id` (next-friendly-<day>, next-league-<matchday>) with its `competition`. */
async function lineFor(page: Page, id: string, competition: string): Promise<string> {
  const e = card(page).getByTestId(id)
  await expect(e).toBeVisible()
  const home = (await e.locator('.friendly-side').first().locator('small').textContent()) === en['friendlies.you-home']
  const club = (await e.getByTestId(home ? 'friendly-away' : 'friendly-home').textContent())!
  return fill(en['home.stopped.match-at'], { venue: en[home ? 'home.stopped.venue.home' : 'home.stopped.venue.away'], club, competition })
}
const friendly = (day: number) => fill(en['home.stopped.friendly'], { day })
const league = async (page: Page, matchday: number) => fill(en['home.stopped.league'], { division: (await page.getByTestId('home-league').textContent())!, matchday })
/** The user's opponent in the Next games card's entry `id` (next-friendly-<day>, next-league-<matchday>), and whether the user is home. */
async function opponentOf(page: Page, id: string): Promise<{ opponent: number; home: boolean }> {
  const e = card(page).getByTestId(id)
  const home = (await e.locator('.friendly-side').first().locator('small').textContent()) === en['friendlies.you-home']
  return { opponent: Number(await e.getAttribute(home ? 'data-away' : 'data-home')), home }
}

/** The sentence the stop line adds for the card's cup tie after matchday `md` (next-cup-<md>), with its date; '' when none follows. */
async function cupLineFor(page: Page, md: number): Promise<string> {
  const e = card(page).getByTestId(`next-cup-${md}`)
  if ((await e.count()) === 0) return ''
  // the cup and its round are on the tie's label, the date alone on its line
  const date = (await e.getByTestId('friendly-when').textContent())!.split(' · ')[0]
  const cup = (await e.getByTestId('comp-label').getByTestId('comp-name').textContent())!
  const round = (await e.getByTestId('comp-label').getByTestId('comp-round').textContent())!
  const stageKey = (Object.keys(en) as (keyof typeof en)[]).find((k) => k.startsWith('comp.stage.') && en[k] === round)!
  const stage = en[stageKey.replace('comp.stage.', 'cups.match.') as keyof typeof en]
  const notes = await e.locator('.friendly-side small').allTextContents()
  const home = notes[0] === en['friendlies.you-home'] || notes[0] === en['next-games.you-neutral']
  const club = (await e.getByTestId(home ? 'friendly-away' : 'friendly-home').textContent())!
  if (club === en['next-games.undrawn']) return fill(en['home.stopped.cup-undrawn'], { cup, stage, date })
  const venue = notes.includes(en['next-games.you-neutral']) ? 'neutral' : home ? 'home' : 'away'
  return fill(en['home.stopped.cup'], { cup, stage, club, venue: en[`home.stopped.cup-venue.${venue}`], date })
}

/** The stop line as the panel shows it for the match of matchday `md`: the league sentence, then the cup tie of its date if any. */
async function expectLeagueStop(page: Page, md: number, line: string, cup: string): Promise<void> {
  await expect(stop(page)).toHaveText(cup ? `${line} ${cup}` : line)
  expect(await at(page)).toBe(md)
}

/** The stop panel in the middle of the viewport, clear of the head and of the tab bar. */
const showStop = (page: Page) => stop(page).evaluate((el) => el.scrollIntoView({ block: 'center' }))

/** A screenshot of the viewport, kept with the test's output and copied to FR_SHOTS when it is set. */
async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  const file = info.outputPath(`${name}.png`)
  await page.screenshot({ path: file })
  const dir = process.env.FR_SHOTS
  if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}.png`)) }
}

for (const [name, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE], ['matepad-portrait', MATEPAD_PORTRAIT]] as const) {
  test(`UI-442, UI-443, UI-444, UI-474, UI-475, UI-1270: Next decision stops before each match of the user's and lands on its pre-match, the Home's line naming the venue, the opponent and the competition; it plays none of his matches, from the Home before one it opens that one's pre-match; a line-up change on the pre-match holds for the match (${name} ${device.viewport.width}×${device.viewport.height})`, async ({ browser }, info) => {
    test.setTimeout(1_200_000)
    const page = await browser.newPage(device)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const size = `${name}-${device.viewport.width}x${device.viewport.height}`
    try {
      await toHome(page)
      // UI-474: from window day 1 the run lands on the pre-match of the day-5 friendly, nothing of it played
      const day5 = await lineFor(page, 'next-friendly-5', friendly(5))
      const day9 = await lineFor(page, 'next-friendly-9', friendly(9))
      const opponent5 = await opponentOf(page, 'next-friendly-5'), opponent9 = await opponentOf(page, 'next-friendly-9')
      await toPreMatch(page, 5 - 100)
      await expectPreMatch(page, { day: 5 }, opponent5)
      await expectFits(page, '[data-testid="prematch"]')
      await shot(page, info, `prematch-friendly-day-5-${size}`)
      // UI-442: Back gives the Home, whose stop line names the friendly
      await backHome(page)
      await expect(stop(page)).toHaveAttribute('data-reason', 'match')
      await expect(stop(page)).toHaveText(day5)
      expect(await at(page)).toBe(5 - 100)
      await showStop(page)
      await expectFits(page, '[data-testid="simulate-stop"]')
      await shot(page, info, `stop-friendly-day-5-${size}`)

      // UI-475: from the Home before the friendly, Next decision opens its pre-match again and plays nothing
      await nextDecision(page)
      await expect(page.getByTestId('screen-pre-match')).toBeVisible({ timeout: RUN_MS })
      await expectPreMatch(page, { day: 5 }, opponent5)
      await backHome(page)
      expect(await at(page)).toBe(5 - 100)
      await expect(goKey(page, 'play-friendly')).toBeEnabled()
      // UI-444: Play and Result only play the friendly, its summary first; the next run stops before the day-9 one
      await goKey(page, 'play-friendly').tap()
      await expectPreMatch(page, { day: 5 }, opponent5)
      await page.getByTestId('btn-result-only').tap()
      await expect(page.getByTestId('screen-friendly-result')).toBeVisible({ timeout: RUN_MS })
      await throughSummary(page)
      await homeSettled(page, 60_000)
      await toPreMatch(page, 9 - 100)
      await expectPreMatch(page, { day: 9 }, opponent9)
      await backHome(page)
      await expect(stop(page)).toHaveAttribute('data-reason', 'match')
      await expect(stop(page)).toHaveText(day9)
      expect(await at(page)).toBe(9 - 100)

      // UI-474: on through the friendlies of days 9, 13 and 17, each played by Result only, to matchday 1's pre-match
      await goKey(page, 'play-friendly').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      await resultOnly(page)
      for (const day of [13, 17]) {
        await toPreMatch(page, day - 100)
        await expect(page.getByTestId('prematch')).toHaveAttribute('data-friendly', String(day))
        await resultOnly(page)
      }
      const opponent1 = await opponentOf(page, 'next-league-1')
      const md1 = await lineFor(page, 'next-league-1', await league(page, 1))
      const cup1 = await cupLineFor(page, 1)
      await toPreMatch(page, 1)
      await expectPreMatch(page, { matchday: 1 }, opponent1)
      await expectFits(page, '[data-testid="prematch"]')
      await shot(page, info, `prematch-matchday-1-${size}`)
      await backHome(page)
      await expectLeagueStop(page, 1, md1, cup1)
      await showStop(page)
      await expectFits(page, '[data-testid="simulate-stop"]')
      await shot(page, info, `stop-matchday-1-${size}`)

      // UI-443: Play opens the same pre-match; a stands clone put in the eleven from Squad shows there and plays the match
      await expect(goKey(page, 'play-matchday')).toHaveAttribute('data-opens', 'pre-match')
      await goKey(page, 'play-matchday').tap()
      await expectPreMatch(page, { matchday: 1 }, opponent1)
      const { inId, outId } = await standsIntoEleven(page)
      const eleven = page.getByTestId('prematch-own').getByTestId('prematch-eleven')
      await expect(eleven.locator(`[data-testid="prematch-player"][data-clone="${inId}"]`)).toHaveCount(1)
      await expect(eleven.locator(`[data-testid="prematch-player"][data-clone="${outId}"]`)).toHaveCount(0)
      await page.getByTestId('btn-result-only').tap()
      await expect(page.getByTestId('screen-matchday-result')).toBeVisible({ timeout: RUN_MS })
      // the ratings are on the match report's Ratings tab
      await page.getByTestId('report-tab-ratings').tap()
      await expect(page.getByTestId(`rating-${inId}`)).toHaveCount(1)
      await expect(page.getByTestId(`rating-${outId}`)).toHaveCount(0)
      await showSummary(page)
      await throughSummary(page)
      await homeSettled(page, 60_000)

      // UI-475: from the Home before matchday 2, with no stop line, Next decision opens matchday 2's pre-match and plays nothing
      expect(await at(page)).toBe(2)
      await expect(stop(page)).toHaveCount(0)
      const opponent2 = await opponentOf(page, 'next-league-2')
      const md3 = await lineFor(page, 'next-league-3', await league(page, 3))
      const cup3 = await cupLineFor(page, 3)
      await nextDecision(page)
      await expect(page.getByTestId('screen-pre-match')).toBeVisible({ timeout: RUN_MS })
      await expectPreMatch(page, { matchday: 2 }, opponent2)
      await expectFits(page, '[data-testid="prematch"]')
      await shot(page, info, `prematch-matchday-2-${size}`)
      await backHome(page)
      expect(await at(page)).toBe(2)
      // UI-444: Play and Result only play matchday 2 against the card's opponent; the next run stops before matchday 3
      await goKey(page, 'play-matchday').tap()
      await expectPreMatch(page, { matchday: 2 }, opponent2)
      await page.getByTestId('btn-result-only').tap()
      const result = page.getByTestId('screen-matchday-result')
      await expect(result).toBeVisible({ timeout: RUN_MS })
      const own = page.getByTestId('result-own')
      await expect(own).toBeVisible()
      expect([await own.getAttribute('data-home'), await own.getAttribute('data-away')]).toContain(String(opponent2.opponent))
      await throughSummary(page)
      await homeSettled(page, 60_000)
      await toPreMatch(page, 3)
      await expect(page.getByTestId('prematch')).toHaveAttribute('data-matchday', '3')
      await backHome(page)
      await expect(stop(page)).toHaveAttribute('data-reason', 'match')
      await expectLeagueStop(page, 3, md3, cup3)
      await showStop(page)
      await expectFits(page, '[data-testid="simulate-stop"]')
      await shot(page, info, `stop-matchday-3-${size}`)
    } finally { await page.close() }
  })
}
