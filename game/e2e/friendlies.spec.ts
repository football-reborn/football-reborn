// The summer friendlies on the game's screens (specs/game-ui-friendlies.tsv UI-367…UI-374; WM-214, WM-218) and the Home's Next
// games card (UI-426…UI-428). One career on seed e2e-1 on the phone, the chronicle's clock at a minute every 40 ms: the card on
// window day 1; on day 5 the sixth tab opens the friendly's pre-match, whose Watch plays it on the match screen to its end, then
// its summary and the day's friendlies before Home; the pre-match's Result only on day 9; the card on day 10 with the first league
// matchdays; page 100's Friendlies section; the matchday-1 opponent's friendlies on its page; Result only on day 13; Simulate to
// matchday 1 over the friendly of day 17. UI-374 and UI-428 run a career at each of the three screens of devices.ts, keep the
// screenshots of each state (in FR_SHOTS too when it is set) and check that no text is cut and that the names follow the switch.
// The Home's card of the user's club's played friendlies, under Next games (UI-2521…UI-2524); at matchday 1 the page of the club
// met on window day 9 lists that friendly with its Match report key, since a friendly of the user's club keeps its report all
// season however it is played (UI-2525).
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { formatDate, matchdayDate, summerDayDate } from '../src/i18n/t.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerDecisions, bootReady, goKey, homeAfter, homeSettled, newCareer, nextWindowDay, openCompetitions, pickCompetition, resumeStop, throughSummary } from './flow.ts'

const SEED = 'e2e-1'
const MATCH_MS = 180_000
const DAYS = [5, 9, 13, 17]
const FRAME = '[data-testid="match-frame"]'
const fill = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(p[k]))

/** Start → the first coach → Draw all → the suggested club → Start career → Auto-complete → Home on summer-window day 1. */
async function toHome(page: Page): Promise<void> {
  await page.goto(`/?seed=${SEED}&pace=40`)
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

/** The summer window's day on Home. */
const windowDay = async (page: Page): Promise<number> => Number((await page.getByTestId('home-phase').innerText()).match(/day (\d+) of 21/)![1])

/** Next window day, each decision answered the plain way, until the Home shows window day `day`. */
async function toDay(page: Page, day: number): Promise<void> {
  for (let n = 0; n < 25 && (await windowDay(page)) < day; n++) {
    await homeSettled(page, 60_000)
    await nextWindowDay(page)
    await homeSettled(page, 60_000)
  }
  expect(await windowDay(page)).toBe(day)
}

const CARD = '[data-testid="card-next-games"]'
const card = (page: Page) => page.getByTestId('card-next-games')
const played = (page: Page) => page.getByTestId('home-friendlies-played')
const entry = (page: Page, day: number) => card(page).getByTestId(`next-friendly-${day}`)
/** Tap a friendly's Match report key, check its score and Commentary from kick-off to full time, and leave the report open. */
async function openFriendlyReport(page: Page, key: Locator, day: number, score: string): Promise<void> {
  await key.tap()
  await expect(page.getByTestId('screen-match-report').locator('h1')).toHaveText(fill(en['result.friendly-title'], { day }))
  await expect(page.getByTestId('result-own')).toHaveAttribute('data-score', score, { timeout: 30_000 })
  await page.getByTestId('report-tab-commentary').tap()
  const lines = page.getByTestId('report-line')
  await expect(lines.first()).toBeVisible({ timeout: 30_000 })
  const minutes = await lines.evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.minute)))
  expect(minutes.length, 'a line for each minute of note').toBeGreaterThan(0)
  expect(minutes[0], 'from kick-off').toBeLessThanOrEqual(1)
  expect(minutes.at(-1)!, 'to full time').toBeGreaterThanOrEqual(90)
}
/** A friendly's date line on the Next games card (the competition and its round on the label over it). */
const when = (day: number, tail?: string) => [formatDate(summerDayDate(1, day)), ...(tail ? [tail] : [])].join(' · ')
/** A friendly's competition label on the Next games card. */
const friendlyLabel = (day: number) => `${en['comp.friendly']} · ${fill(en['comp.window-day'], { day })}`
/** A friendly's line on a club's page. */
const clubWhen = (day: number, tail?: string) => [fill(en['friendlies.day'], { day, date: formatDate(summerDayDate(1, day)) }), ...(tail ? [tail] : [])].join(' · ')
/** A league matchday's date line on the Next games card. */
const leagueWhen = (matchday: number, tail?: string) => [formatDate(matchdayDate(1, matchday)), ...(tail ? [tail] : [])].join(' · ')
/** A league matchday's competition label on the Next games card: the user's division and the matchday. */
const leagueLabel = (division: string, matchday: number) => `${division} · ${fill(en['comp.matchday'], { matchday })}`
/** The card's entries in order, each `<kind>-<window day, matchday or the league matchday a cup date follows>`. */
const listed = (page: Page) => card(page).locator('.next-game').evaluateAll((els) => els.map((e) => `${e.getAttribute('data-kind')}-${e.getAttribute('data-at')}`))
/** An entry's place in time: a friendly before every matchday, a cup date after the league matchday it follows. */
const dateOrder = (id: string): number => {
  const [kind, at] = [id.slice(0, id.lastIndexOf('-')), Number(id.slice(id.lastIndexOf('-') + 1))]
  return kind === 'friendly' ? at - 100 : kind === 'league' ? 2 * at : 2 * at + 1
}
/** No text of `scope` is cut or runs out of the viewport, and the page has no sideways scroll. */
async function expectFits(page: Page, scope: string): Promise<void> {
  const bad = await page.evaluate((sel) => {
    const width = document.documentElement.clientWidth
    const out: string[] = []
    if (document.documentElement.scrollWidth > width) out.push(`page ${document.documentElement.scrollWidth} > ${width}`)
    for (const el of document.querySelectorAll<HTMLElement>(`${sel} .friendly-name > *, ${sel} [data-testid="friendly-when"], ${sel} button, ${sel} [data-testid="friendly-score"]`)) {
      const r = el.getBoundingClientRect()
      if (el.scrollWidth > el.clientWidth + 1) out.push(`cut: ${el.textContent}`)
      if (r.right > width + 0.5 || r.left < -0.5) out.push(`out: ${el.textContent}`)
    }
    return out
  }, scope)
  expect(bad).toEqual([])
}

/** A screenshot of the viewport, kept with the test's output and copied to FR_SHOTS when it is set. */
async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  const file = info.outputPath(`${name}.png`)
  await page.screenshot({ path: file })
  const dir = process.env.FR_SHOTS
  if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}.png`)) }
}

/** Page 100's Friendlies section scrolled to the top of the page. */
async function showFriendliesSection(page: Page): Promise<void> {
  const news = page.getByTestId('home-news')
  await news.scrollIntoViewIfNeeded()
  await news.evaluate((root) => {
    const i = [...root.querySelectorAll('.sr-only p')].findIndex((p) => (p as HTMLElement).dataset.row === 'friendlies')
    const row = root.querySelectorAll('.tt-grid .tt-row-line')[i] as HTMLElement | undefined
    if (row) window.scrollBy(0, row.getBoundingClientRect().top)
  })
}

/** The followed match played to its end at 8×, each stop resumed or answered with the first bench clone, until `done` shows. */
async function playToEnd(page: Page, done: string): Promise<void> {
  const sheet = page.getByTestId('stop-sheet'), end = page.getByTestId(done)
  const eight = page.frameLocator(FRAME).locator('#speed button[data-v="8"]')
  for (;;) {
    await expect(sheet.or(end).or(page.getByTestId('match-minute')).first()).toBeVisible({ timeout: MATCH_MS })
    if (await end.isVisible()) return
    if (await sheet.isVisible()) {
      await expect(sheet).toHaveAttribute('aria-busy', 'false')
      if (await sheet.getAttribute('data-waits') === 'true') {
        const bench = sheet.locator('[data-place="bench"]:enabled').first()
        if (await bench.count()) { await bench.tap(); await sheet.getByTestId('btn-substitute').tap() } else await sheet.getByTestId('btn-play-short').tap()
      }
      await resumeStop(sheet)
      continue
    }
    if (!(await eight.evaluate((b) => b.classList.contains('on')).catch(() => true))) await eight.tap({ timeout: 2_000 }).catch(() => {})
    await page.waitForTimeout(300)
  }
}

/** Tables › Fixtures, Simulate to here on matchday 1, each decision on the way answered and the run resumed, until matchday 1 is next. */
async function simulateToMatchdayOne(page: Page): Promise<void> {
  const fixtures = page.getByTestId('league-fixtures')
  const run = async () => {
    await page.getByTestId('tab-league').tap()
    await page.getByTestId('tab-league-fixtures').tap()
    await expect(fixtures).toBeVisible()
    for (let m = Number(await fixtures.getAttribute('data-matchday')); m > 1; m--) await page.getByTestId('btn-matchday-previous').tap()
    await expect(fixtures).toHaveAttribute('data-matchday', '1')
    await page.getByTestId('btn-simulate-here').tap()
    await page.getByTestId('btn-simulate-matchday').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
  }
  await run()
  const stop = page.getByTestId('simulate-stop')
  for (let n = 0; n < 10; n++) {
    // a run that played a friendly of the user's ends on the day's friendlies, then Home
    await homeAfter(page, 600_000)
    await expect(stop).toBeVisible()
    if (await stop.getAttribute('data-reason') === 'target-reached') break
    await answerDecisions(page)
    await homeSettled(page, 60_000)
    await run()
  }
  await expect(stop).toHaveAttribute('data-reason', 'target-reached')
  await expect(page.getByTestId('home-phase')).toContainText('Matchday 1')
}

test.describe.serial('the summer friendlies', () => {
  let page: Page
  let ownScore5 = ''
  // the club the user's club met on window day 9 and that friendly's score, read on the Home's card in UI-2523 for UI-2525
  let opponent9 = 0
  let score9 = ''
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    page = await browser.newPage(PHONE)
    await toHome(page)
  })
  test.afterAll(async () => { await page.close() })

  test('UI-367: on window day 1 the Home\'s Next games card lists the four friendlies, each with its window day and date, the user\'s venue and the opponent of another league; the first says in 4 days', async () => {
    await expect(card(page)).toBeVisible()
    await expect(card(page).locator('h2')).toHaveText(en['next-games.title'], { ignoreCase: true })
    const entries = card(page).locator('.next-game')
    await expect(entries).toHaveCount(4)
    expect(await entries.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-at'))))).toEqual(DAYS)
    const own = (await page.getByTestId('home-league').innerText()).replace(/^Liga (Prima|Secunda) /, '')
    const opponents = new Set<string>()
    for (const day of DAYS) {
      const e = entry(page, day)
      await expect(e.getByTestId('friendly-when')).toHaveText(when(day, day === 5 ? fill(en['friendlies.in-days'], { days: 4 }) : undefined))
      await expect(e.getByTestId('comp-label')).toHaveText(friendlyLabel(day))
      await expect(e.getByTestId('comp-label')).toHaveAttribute('data-kind', 'friendly')
      await expect(e.getByTestId('friendly-score')).toHaveText(en['friendlies.v'])
      const notes = await e.locator('.friendly-name small').allInnerTexts()
      const mine: string[] = notes.filter((n) => n === en['friendlies.you-home'] || n === en['friendlies.you-away'])
      expect(mine, `day ${day}: one side is the user's`).toHaveLength(1)
      // the home side on the left: You · home is the left side's note
      expect(notes.indexOf(en['friendlies.you-home']) <= 0, `day ${day}: You · home on the left`).toBe(true)
      const theirs = notes.find((n) => !mine.includes(n))!
      expect(theirs, `day ${day}: the opponent's division and league`).toMatch(/^Liga (Prima|Secunda) .+ · .+$/)
      expect(theirs.split(' · ')[0].endsWith(own), `day ${day}: an opponent of another league`).toBe(false)
      const ids = [await e.getAttribute('data-home'), await e.getAttribute('data-away')]
      opponents.add(notes[0] === mine[0] ? ids[1]! : ids[0]!)
    }
    expect(opponents.size, 'no opponent twice').toBe(4)
    await expect(card(page).locator('button')).toHaveCount(0)
    await expect(goKey(page, 'advance-window-day')).toHaveText(en['tab.next-day'])
  })

  test('UI-368: on window day 5 the friendly is today and the card holds no key; the sixth tab reads Play and opens the friendly\'s pre-match', async () => {
    test.setTimeout(300_000)
    await toDay(page, 5)
    await expect(entry(page, 5).getByTestId('friendly-when')).toHaveText(when(5, en['friendlies.today']))
    await expect(card(page).locator('button')).toHaveCount(0)
    const go = goKey(page, 'play-friendly')
    await expect(go).toHaveText(en['tab.play'])
    await expect(go).toHaveAttribute('data-opens', 'pre-match')
    await go.tap()
    const pre = page.getByTestId('prematch')
    await expect(pre).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    await expect(pre).toHaveAttribute('data-friendly', '5')
    await expect(page.getByTestId('screen-pre-match').locator('h1')).toHaveText(en['prematch.title-friendly'])
    const where = await page.getByTestId('prematch-where').innerText(), prefix = fill(en['prematch.where-friendly'], { day: 5, club: '' })
    expect(where.startsWith(prefix) && where.length > prefix.length, where).toBe(true)
    for (const s of ['own', 'opponent']) {
      await expect(page.getByTestId(`prematch-${s}`).getByTestId('prematch-eleven').getByTestId('prematch-player')).toHaveCount(11)
      await expect(page.getByTestId(`prematch-${s}`).getByTestId('prematch-place')).toHaveCount(0)
      await expect(page.getByTestId(`prematch-${s}`).getByTestId('prematch-last')).toHaveCount(0)
    }
    await expect(page.getByTestId('screen-pre-match')).not.toContainText(en['prematch.out'])
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(entry(page, 5)).toHaveAttribute('data-score', '')
  })

  test('UI-2521: on window day 5, before the day\'s friendly is played, the Home holds no card of the user\'s club\'s played friendlies', async () => {
    await expect(card(page)).toBeVisible()
    await homeSettled(page, 60_000)
    await expect(played(page)).toHaveCount(0)
  })

  test('UI-369: the sixth tab\'s Play and the pre-match\'s Watch play the friendly on the match screen to its end, then its summary, the day\'s friendlies and Home, where it has left the card', async () => {
    test.setTimeout(MATCH_MS * 2)
    await goKey(page, 'play-friendly').tap()
    await expect(page.getByTestId('prematch')).toHaveAttribute('data-friendly', '5')
    await goKey(page, 'watch').tap()
    await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
    await expect(page.getByTestId('screen-match-chronicle').locator('h1')).toHaveText(en['match.title-friendly'])
    await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: 30_000 })
    // the friendly's summary, then the day's friendlies, then Home
    await playToEnd(page, 'screen-friendly-result')
    await expect(page.getByTestId('screen-matchday-result')).toHaveCount(0)
    const own = page.getByTestId('result-own')
    await expect(own).toHaveAttribute('data-score', /^\d+-\d+$/, { timeout: 30_000 })
    const score = await own.getAttribute('data-score')
    ownScore5 = score!
    await page.getByTestId('btn-result-continue').tap()
    await expect(page.getByTestId('round-friendly').first()).toHaveAttribute('data-score', score!)
    await expect(page.getByTestId('round-friendly').first()).toHaveAttribute('data-own', 'true')
    await page.getByTestId('btn-results-continue').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(entry(page, 5)).toHaveCount(0, { timeout: 30_000 })
    expect((await listed(page))[0]).toBe('friendly-9')
    await expect(card(page).locator('button')).toHaveCount(0)
    expect(await windowDay(page)).toBe(5)
    await expect(goKey(page, 'advance-window-day')).toBeVisible()
  })

  test('UI-2522: back on the Home after the day-5 friendly, the card at the foot of the side column lists that friendly alone, with its score, its sides\' notes and its Match report key', async () => {
    await expect(played(page)).toBeVisible({ timeout: 30_000 })
    await expect(played(page).locator('h2')).toHaveText(en['friendlies.played-title'], { ignoreCase: true })
    await expect(played(page).locator('.friendly')).toHaveCount(1)
    const e = played(page).getByTestId('friendly-5')
    await expect(e).toHaveAttribute('data-score', ownScore5)
    await expect(e.getByTestId('friendly-when')).toHaveText(clubWhen(5, en['friendlies.full-time']))
    const notes = await e.locator('.friendly-name small').allInnerTexts()
    expect(notes, 'day 5: the two sides\' notes').toHaveLength(2)
    expect(notes.filter((n) => n === en['friendlies.you-home'] || n === en['friendlies.you-away']), 'day 5: one side is the user\'s').toHaveLength(1)
    expect(await page.getByTestId('home-side').evaluate((el) => el.lastElementChild?.getAttribute('data-testid')), 'the card is the side column\'s last block').toBe('home-friendlies-played')
    const [cardBox, nextBox] = [(await played(page).boundingBox())!, (await card(page).boundingBox())!]
    expect(cardBox.y, 'the card under Next games').toBeGreaterThanOrEqual(nextBox.y + nextBox.height - 1)
    const report = e.getByTestId('btn-friendly-report')
    await expect(report).toHaveText(en['report.open'])
    await report.tap()
    await expect(page.getByTestId('screen-match-report').locator('h1')).toHaveText(fill(en['result.friendly-title'], { day: 5 }))
    await expect(page.getByTestId('result-own')).toHaveAttribute('data-score', ownScore5, { timeout: 30_000 })
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(played(page).getByTestId('friendly-5')).toHaveAttribute('data-score', ownScore5)
  })

  test('UI-370: on day 6 the day-9 friendly comes first; on day 9 the pre-match\'s Result only opens its summary and the day\'s friendlies, then it has left the card with the window day unchanged', async () => {
    test.setTimeout(300_000)
    await toDay(page, 6)
    expect((await listed(page))[0]).toBe('friendly-9')
    await expect(entry(page, 9).getByTestId('friendly-when')).toHaveText(when(9, fill(en['friendlies.in-days'], { days: 3 })))
    await toDay(page, 9)
    await goKey(page, 'play-friendly').tap()
    await expect(page.getByTestId('prematch')).toHaveAttribute('data-friendly', '9')
    await page.getByTestId('btn-result-only').tap()
    await expect(page.getByTestId('screen-friendly-result')).toBeVisible({ timeout: 60_000 })
    await throughSummary(page)   // the friendly's summary, then the day's friendlies, then Home
    await expect(entry(page, 9)).toHaveCount(0, { timeout: 30_000 })
    await expect(goKey(page, 'advance-window-day')).toBeVisible()
    expect(await windowDay(page)).toBe(9)
    await toDay(page, 10)
    expect((await listed(page))[0]).toBe('friendly-13')
    await expect(entry(page, 13).getByTestId('friendly-when')).toHaveText(when(13, fill(en['friendlies.in-days'], { days: 3 })))
  })

  test('UI-426: on day 10 the card is titled Next games and lists the friendlies of days 13 and 17, then the user\'s league matchdays 1 and 2, the played friendlies gone', async () => {
    await expect(card(page).locator('h2')).toHaveText(en['next-games.title'], { ignoreCase: true })
    expect(await listed(page)).toEqual(['friendly-13', 'friendly-17', 'league-1', 'league-2'])
    await expect(card(page).getByTestId('next-friendly-5')).toHaveCount(0)
    await expect(card(page).getByTestId('next-friendly-9')).toHaveCount(0)
    await expect(entry(page, 17).getByTestId('friendly-when')).toHaveText(when(17))
    const division = await page.getByTestId('home-league').innerText()
    const user = new Set([await entry(page, 13).getAttribute('data-home'), await entry(page, 13).getAttribute('data-away')])
    for (const md of [1, 2]) {
      const e = card(page).getByTestId(`next-league-${md}`)
      await expect(e.getByTestId('friendly-when')).toHaveText(leagueWhen(md))
      await expect(e.getByTestId('comp-label')).toHaveText(leagueLabel(division, md))
      await expect(e.getByTestId('comp-label')).toHaveAttribute('data-kind', 'league')
      await expect(e.getByTestId('friendly-score')).toHaveText(en['friendlies.v'])
      const sides = [await e.getAttribute('data-home'), await e.getAttribute('data-away')]
      expect(sides.filter((id) => user.has(id)), `matchday ${md}: the user's fixture`).toHaveLength(1)
      const notes = await e.locator('.friendly-name small').allInnerTexts()
      // the home side on the left: You · home is the left side's note
      expect(notes.indexOf(en['friendlies.you-home']) <= 0 && notes.filter((n) => n === en['friendlies.you-home'] || n === en['friendlies.you-away']).length === 1, notes.join(' | ')).toBe(true)
      expect(notes.find((n) => n !== en['friendlies.you-home'] && n !== en['friendlies.you-away']), `matchday ${md}: the opponent's division`).toMatch(new RegExp(`^${division} · `))
    }
    await expect(card(page).locator('button')).toHaveCount(0)
  })

  test('UI-372: page 100 holds the day\'s friendlies before the market: the user\'s friendly as its report, then at most four others and the line naming the Friendlies key, still there the day after', async () => {
    // the career of UI-370 on day 10: the section names day 9
    const rows = page.getByTestId('home-news').locator('.sr-only p')
    const read = () => rows.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.row ?? ''))
    // a tap on page 100 writes the rows still to come at once
    await page.getByTestId('home-news').getByTestId('tt-scroll').tap()
    await expect.poll(read, { message: 'the Friendlies section' }).toContain('friendlies-all')
    const keys = await read()
    const head = keys.indexOf('friendlies')
    expect(head, 'the Friendlies section').toBeGreaterThan(0)
    await expect(rows.nth(head)).toContainText(fill(en['news.friendlies'], { day: 9 }), { ignoreCase: true })
    // the user's friendly as its report first, under its label, then at most four other friendlies, then the line naming the key
    expect(keys.slice(head + 1, head + 4)).toEqual(['friendly-label', 'friendly:home', 'friendly:away'])
    const lines = keys.filter((k) => /^friendly:\d+-\d+$/.test(k))
    expect(lines.length).toBeGreaterThan(0)
    expect(lines.length).toBeLessThanOrEqual(4)
    expect(keys.indexOf('friendlies-all')).toBeGreaterThan(keys.indexOf(lines.at(-1)!))
    const market = keys.findIndex((k) => k.startsWith('deal:'))
    if (market >= 0) expect(head).toBeLessThan(market)
    // the user's club's line of the report in his club's colour: its name, left of its goals
    const own = [(await rows.nth(head + 2).textContent()) ?? '', (await rows.nth(head + 3).textContent()) ?? ''].map((l) => l.trim().replace(/\s+\d+$/, ''))
    const counts = await Promise.all(own.map((l) => page.getByTestId('home-news').locator('.tt-own').filter({ hasText: l }).count()))
    expect(counts.some((n) => n > 0), own.join(' | ')).toBe(true)
  })

  test('UI-373: the matchday-1 opponent\'s page lists its four friendlies with their dates, its played ones with their scores', async () => {
    await page.getByTestId('home-news').getByTestId('btn-opponent-squad').tap()
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    const list = page.getByTestId('club-friendlies')
    await expect(list).toBeVisible()
    const entries = list.locator('.friendly')
    await expect(entries).toHaveCount(4)
    expect(await entries.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-day'))))).toEqual(DAYS)
    for (const day of DAYS) {
      const e = list.getByTestId(`friendly-${day}`)
      if (day <= 9) {
        await expect(e).toHaveAttribute('data-score', /^\d+-\d+$/)
        await expect(e.getByTestId('friendly-when')).toHaveText(clubWhen(day, en['friendlies.full-time']))
      } else {
        await expect(e).toHaveAttribute('data-score', '')
        await expect(e.getByTestId('friendly-when')).toHaveText(clubWhen(day))
        await expect(e.getByTestId('friendly-score')).toHaveText(en['friendlies.v'])
      }
      for (const n of await e.locator('.friendly-name small').allInnerTexts()) {
        expect(n === en['friendlies.you-home'] || n === en['friendlies.you-away'] || /^Liga (Prima|Secunda) .+ · .+$/.test(n), n).toBe(true)
      }
    }
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-427: on day 13 the card holds no button; the sixth tab opens the friendly\'s pre-match, where Watch and Result only stand as on a league matchday, and Result only plays it', async () => {
    test.setTimeout(300_000)
    await toDay(page, 13)
    await expect(entry(page, 13).getByTestId('friendly-when')).toHaveText(when(13, en['friendlies.today']))
    await expect(card(page).locator('button')).toHaveCount(0)
    const go = goKey(page, 'play-friendly')
    await expect(go).toHaveText(en['tab.play'])
    await expect(go).toHaveAttribute('data-opens', 'pre-match')
    await go.tap()
    await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    await expect(page.getByTestId('prematch')).toHaveAttribute('data-friendly', '13')
    await expect(goKey(page, 'watch')).toHaveText(en['tab.watch'])
    await expect(goKey(page, 'watch')).toBeEnabled()
    await expect(page.getByTestId('btn-result-only')).toHaveText(en['prematch.result-only'])
    await expect(page.getByTestId('btn-result-only')).toBeEnabled()
    await page.getByTestId('btn-result-only').tap()
    await throughSummary(page)   // the friendly's summary, then the day's friendlies, then Home
    await expect(entry(page, 13)).toHaveCount(0, { timeout: 30_000 })
    expect(await windowDay(page)).toBe(13)
    expect((await listed(page))[0]).toBe('friendly-17')
    await expect(goKey(page, 'advance-window-day')).toHaveText(en['tab.next-day'])
  })

  test('UI-2523: on window day 13 the card lists the played friendlies of days 13, 9 and 5 newest first, at the foot of the side column on the phone and the MatePad in landscape', async ({}, info) => {
    const entries = played(page).locator('.friendly')
    await expect(entries).toHaveCount(3, { timeout: 30_000 })
    expect(await entries.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-day')))), 'newest first').toEqual([13, 9, 5])
    for (const day of [13, 9, 5]) {
      const e = played(page).getByTestId(`friendly-${day}`)
      await expect(e, `day ${day}: a score`).toHaveAttribute('data-score', /^\d+-\d+$/)
      await expect(e.getByTestId('friendly-when'), `day ${day}: full time on its line`).toHaveText(clubWhen(day, en['friendlies.full-time']))
    }
    const day9 = played(page).getByTestId('friendly-9')
    score9 = (await day9.getAttribute('data-score'))!
    const youHome = (await day9.getByTestId('friendly-home').locator('xpath=following-sibling::small').innerText()) === en['friendlies.you-home']
    opponent9 = Number(await day9.getAttribute(youHome ? 'data-away' : 'data-home'))
    expect(opponent9, 'day 9: the club met').toBeGreaterThan(0)
    // a friendly of the user's club keeps its report all season however it is played, as his league fixtures do
    for (const day of [13, 9, 5]) await expect(played(page).getByTestId(`friendly-${day}`).getByTestId('btn-friendly-report'), `day ${day}: its Match report key`).toHaveText(en['report.open'])
    await openFriendlyReport(page, day9.getByTestId('btn-friendly-report'), 9, score9)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(played(page).locator('.friendly')).toHaveCount(3)
    await expect(played(page).getByTestId('friendly-9')).toHaveAttribute('data-score', score9)
    await expect(played(page).getByTestId('friendly-5'), 'day 5: the score the day\'s friendlies listed').toHaveAttribute('data-score', ownScore5)
    try {
      for (const [name, viewport] of [['phone', PHONE.viewport], ['matepad-landscape', MATEPAD_LANDSCAPE.viewport]] as const) {
        await page.setViewportSize(viewport)
        await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
        expect(await page.getByTestId('home-side').evaluate((el) => el.lastElementChild?.getAttribute('data-testid')), `${name}: the card is the side column's last block`).toBe('home-friendlies-played')
        const [cardBox, nextBox, newsBox] = [(await played(page).boundingBox())!, (await card(page).boundingBox())!, (await page.getByTestId('home-news').boundingBox())!]
        expect(cardBox.y, `${name}: the card under Next games`).toBeGreaterThanOrEqual(nextBox.y + nextBox.height - 1)
        if (name === 'phone') expect(cardBox.y, `${name}: the card under page 100`).toBeGreaterThanOrEqual(newsBox.y + newsBox.height - 1)
        else expect(cardBox.x, `${name}: the card beside page 100`).toBeGreaterThanOrEqual(newsBox.x + newsBox.width - 1)
        await played(page).scrollIntoViewIfNeeded()
        await expectFits(page, '[data-testid="home-friendlies-played"]')
        await shot(page, info, `home-friendlies-played-${name}-${viewport.width}x${viewport.height}`)
      }
    } finally { await page.setViewportSize(PHONE.viewport) }
  })

  test('UI-371: Simulate to matchday 1 passes the friendly of day 17; the card then lists matchday 1, today, and the next three matches', async () => {
    test.setTimeout(900_000)
    await simulateToMatchdayOne(page)
    // the Home reads the season's fixtures after it opens: until then the card holds the cup tie alone
    await expect(card(page).locator('.next-game')).toHaveCount(4, { timeout: 30_000 })
    const ids = await listed(page)
    expect(ids[0]).toBe('league-1')
    expect(ids.some((id) => id.startsWith('friendly-')), ids.join(' ')).toBe(false)
    expect([...ids].sort((a, b) => dateOrder(a) - dateOrder(b))).toEqual(ids)
    const division = await page.getByTestId('home-league').innerText()
    await expect(card(page).getByTestId('next-league-1').getByTestId('friendly-when')).toHaveText(leagueWhen(1, en['friendlies.today']))
    await expect(card(page).getByTestId('next-league-1').getByTestId('comp-label')).toHaveText(leagueLabel(division, 1))
  })

  test('UI-2524: at matchday 1, its four friendlies played, the Home holds no card of played friendlies', async () => {
    await expect(card(page)).toBeVisible()
    await expect(played(page)).toHaveCount(0)
  })

  test('UI-2525: at matchday 1 the page of the club met on window day 9 lists that friendly, played with Result only, with its score and Match report key, and the key opens its report with its commentary', async () => {
    test.setTimeout(300_000)
    // the user's own page draws the lineup editor; the friendly is listed on the page of the club it was played against
    await page.getByTestId('tab-league').tap()
    await page.getByTestId('tab-league-table').tap()   // Simulate left the Fixtures pane open
    const heading = page.getByTestId('tables-division')
    const link = page.getByTestId(`btn-club-squad-${opponent9}`)
    const sheet = await openCompetitions(page)
    const leagues = sheet.locator('[data-testid^="comp-league-"][data-own="false"]')
    const leagueNums: number[] = []
    for (let l = 0, n = await leagues.count(); l < n; l++) leagueNums.push(Number((await leagues.nth(l).getAttribute('data-testid'))!.replace('comp-league-', '')))
    await page.getByTestId('btn-comp-cancel').tap()
    await expect(sheet).toBeHidden()
    let found = false
    for (const league of leagueNums) {
      for (const d of [2 * league, 2 * league + 1]) {
        await pickCompetition(page, `division-${d}`)
        await expect(heading).toHaveAttribute('data-division', String(d))
        await expect(page.getByTestId('league-table').locator('li.table-row').first()).toBeVisible()
        if (await link.count() > 0) { found = true; break }
      }
      if (found) break
    }
    expect(found, `club ${opponent9} in another league's table`).toBe(true)
    await link.tap()
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    const list = page.getByTestId('club-friendlies')
    await expect(list).toBeVisible({ timeout: 30_000 })
    await expect(list.locator('.friendly')).toHaveCount(4)
    const day9 = list.getByTestId('friendly-9')
    expect([await day9.getAttribute('data-home'), await day9.getAttribute('data-away')], 'day 9: the club met').toContain(String(opponent9))
    await expect(day9, 'day 9: the score the Home\'s card listed').toHaveAttribute('data-score', score9)
    await expect(day9.getByTestId('friendly-when'), 'day 9: full time on its line').toHaveText(clubWhen(9, en['friendlies.full-time']))
    await expect(day9.getByTestId('btn-friendly-report'), 'day 9: its Match report key').toHaveText(en['report.open'])
    await openFriendlyReport(page, day9.getByTestId('btn-friendly-report'), 9, score9)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    await expect(list.locator('.friendly')).toHaveCount(4)
    await expect(list.getByTestId('friendly-9')).toHaveAttribute('data-score', score9)
  })
})

test.describe('the friendlies at each screen', () => {
  // one test for the row (the adapter takes one test an ID), the three screens one after the other, each on a career of its own
  test('UI-374: the card, page 100\'s Friendlies section and another club\'s friendlies fit the phone and the MatePad in landscape and in portrait, and follow the name switch', async ({ browser }, info) => {
    test.setTimeout(3 * 900_000)
    for (const [name, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE], ['matepad-portrait', MATEPAD_PORTRAIT]] as const) {
      await test.step(name, async () => {
        const page = await browser.newPage(device)
        await page.emulateMedia({ reducedMotion: 'reduce' })
        try {
          await toHome(page)
          const at = `${name}-${device.viewport.width}x${device.viewport.height}`
          await expect(card(page)).toBeVisible()
          await card(page).scrollIntoViewIfNeeded()
          await expectFits(page, CARD)
          await shot(page, info, `card-day-1-${at}`)
          await toDay(page, 5)
          await card(page).scrollIntoViewIfNeeded()
          await expectFits(page, CARD)
          await shot(page, info, `card-day-5-${at}`)
          // the day-5 friendly played from its pre-match's Result only, as nextWindowDay plays it
          await toDay(page, 6)
          await card(page).scrollIntoViewIfNeeded()
          await expectFits(page, CARD)
          await shot(page, info, `card-day-6-${at}`)
          // the name switch: the card's names change to the legends' clubs where a club has one, and back
          const names = () => card(page).locator('[data-testid="friendly-home"], [data-testid="friendly-away"]').allInnerTexts()
          const clones = await names()
          await page.getByTestId('btn-name-switch').tap()
          await expect.poll(names).not.toEqual(clones)
          await expectFits(page, CARD)
          await shot(page, info, `card-day-6-legends-${at}`)
          await page.getByTestId('btn-name-switch').tap()
          await expect.poll(names).toEqual(clones)
          await showFriendliesSection(page)
          await shot(page, info, `news-friendlies-${at}`)
          await page.getByTestId('home-news').getByTestId('btn-opponent-squad').tap()
          await expect(page.getByTestId('club-friendlies')).toBeVisible()
          await page.getByTestId('club-friendlies').scrollIntoViewIfNeeded()
          await expectFits(page, '[data-testid="club-friendlies"]')
          await shot(page, info, `club-friendlies-${at}`)
        } finally { await page.close() }
      })
    }
  })
})

test.describe('the Next games card at each screen', () => {
  test('UI-428: the Next games card on window day 14 and at matchday 1 fits the phone and the MatePad in landscape and in portrait, in date order and with no button', async ({ browser }, info) => {
    test.setTimeout(3 * 900_000)
    for (const [name, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE], ['matepad-portrait', MATEPAD_PORTRAIT]] as const) {
      await test.step(name, async () => {
        const page = await browser.newPage(device)
        await page.emulateMedia({ reducedMotion: 'reduce' })
        try {
          await toHome(page)
          const at = `${name}-${device.viewport.width}x${device.viewport.height}`
          await expect(card(page)).toBeVisible()
          await toDay(page, 14)
          await expect(card(page).locator('.next-game')).toHaveCount(4, { timeout: 30_000 })
          await card(page).scrollIntoViewIfNeeded()
          const window = await listed(page)
          expect(window.slice(0, 3), window.join(' ')).toEqual(['friendly-17', 'league-1', 'league-2'])
          expect([...window].sort((a, b) => dateOrder(a) - dateOrder(b))).toEqual(window)
          await expect(card(page).locator('button')).toHaveCount(0)
          await expectFits(page, CARD)
          await shot(page, info, `next-games-day-14-${at}`)
          await simulateToMatchdayOne(page)
          await expect(card(page).locator('.next-game')).toHaveCount(4, { timeout: 30_000 })
          await card(page).scrollIntoViewIfNeeded()
          const season = await listed(page)
          expect(season).toHaveLength(4)
          expect(season[0]).toBe('league-1')
          expect([...season].sort((a, b) => dateOrder(a) - dateOrder(b))).toEqual(season)
          for (const id of season.filter((x) => x.startsWith('cup-'))) {
            // a cup tie's label names its cup and round, a national or international one; its line, the date
            const tie = card(page).getByTestId(`next-${id}`)
            await expect(tie.getByTestId('comp-label')).toHaveText(/^.+ · .+$/)
            await expect(tie.getByTestId('comp-label')).toHaveAttribute('data-kind', /^(national|international)$/)
            await expect(tie.getByTestId('friendly-when')).toHaveText(/^\S+ \d+ \S+ \d+$/)
          }
          await expect(card(page).locator('button')).toHaveCount(0)
          await expectFits(page, CARD)
          await shot(page, info, `next-games-matchday-1-${at}`)
        } finally { await page.close() }
      })
    }
  })
})
