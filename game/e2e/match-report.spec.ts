// Another club's friendly opens its match report (specs/game-ui-friendlies.tsv UI-387…UI-391, UI-469…UI-471). One career on seed
// e2e-1 on the phone of devices.ts, on window day 5: the matchday-1 opponent's page holds its friendly of the day with no key until
// the day is played; the user's friendly by Result only, then the day's friendlies, every row of which opens its report; a report
// of two other clubs' friendly, its tabs at the three sizes, Back to the list and page 100's score; the opponent's friendly opens
// the same report from the list and from its club's page; the day after, no report key. `G16AS_SHOTS=<folder>` saves the list, each
// tab of the report at the three sizes and the club's page.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { bootReady, goKey, homeSettled, newCareer, nextWindowDay } from './flow.ts'
import { checkReport, reportShown, SHOTS } from './report-checks.ts'

const SEED = 'e2e-1'
const FRIENDLY = 14   // the friendlies' competition (FRIENDLY_COMPETITION)
const SIZES = [{ tag: 'phone', size: PHONE.viewport }, { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport }, { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport }]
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

/** With G16AS_SHOTS, the screen at each of the three sizes as `g16as-<name>-<size>.png`, `focus` brought into view; back to the phone. */
async function shots(page: Page, name: string, focus?: string): Promise<void> {
  if (!SHOTS) return
  for (const { tag, size } of SIZES) {
    await page.setViewportSize(size)
    await page.waitForTimeout(300)
    if (focus) await page.locator(focus).first().evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await page.screenshot({ path: `${SHOTS}/g16as-${name}-${tag}.png` })
  }
  await page.setViewportSize(PHONE.viewport)
}

/** The matchday-1 opponent's page from Home's page 100, with its friendly of window day 5. */
async function opponentFriendly(page: Page) {
  await page.getByTestId('home-news').getByTestId('btn-opponent-squad').tap()
  await expect(page.getByTestId('screen-squad')).toBeVisible()
  const e = page.getByTestId('club-friendlies').getByTestId('friendly-5')
  await expect(e).toBeVisible()
  return e
}

/** No key on screen reads Watch. */
async function noWatch(page: Page, where: string): Promise<void> {
  await expect(page.getByTestId('btn-watch-friendly'), `${where}: no Watch key`).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Watch$/ }), `${where}: no key reads Watch`).toHaveCount(0)
}

test.describe.serial('another club\'s friendly opens its match report', () => {
  let page: Page
  /** The first friendly on the list of two clubs other than the user's and the opponent's: its row, its two clubs and its score. */
  let first: { at: number; home: string; away: string; score: string }
  /** The matchday-1 opponent's friendly of the day: its two clubs, its row on the list, and its report as the list opens it. */
  let opp: { pair: string; at: number; fixture: string; score: string; shown: { stats: string[][]; lines: string[][] } | null }
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(420_000)
    page = await browser.newPage(PHONE)
    await toHome(page)
    await toDay(page, 5)
  })
  test.afterAll(async () => { await page.close() })

  test('UI-390: before the day is played another club\'s friendly of the day has no key; after the user\'s friendly by Result only the day\'s friendlies list 40 rows, his first, each opening its report', async () => {
    test.setTimeout(300_000)
    const e = await opponentFriendly(page)
    await expect(e).toHaveAttribute('data-score', '')
    opp = { pair: `${await e.getAttribute('data-home')}-${await e.getAttribute('data-away')}`, at: -1, fixture: '', score: '', shown: null }
    await expect(e.getByTestId('btn-friendly-report')).toHaveCount(0)
    await noWatch(page, 'the club\'s page before the day')
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await goKey(page, 'play-friendly').tap()
    await expect(page.getByTestId('prematch')).toHaveAttribute('data-friendly', '5')
    await page.getByTestId('btn-result-only').tap()
    await expect(page.getByTestId('screen-friendly-result')).toBeVisible({ timeout: 60_000 })
    await expect(page.getByTestId('match-report')).toHaveAttribute('data-tab', 'summary', { timeout: 30_000 })
    await page.getByTestId('btn-result-continue').tap()
    const list = page.getByTestId('round-friendlies')
    await expect(list).toBeVisible()
    const rows = list.getByTestId('round-friendly')
    await expect(rows).toHaveCount(40)
    await expect(rows.first()).toHaveAttribute('data-own', 'true')
    for (let i = 0; i < 40; i++) await expect(rows.nth(i), `row ${i}: opens its report`).toHaveAttribute('data-report', 'true')
    await expect(list.getByTestId('btn-open-report')).toHaveCount(40)
    const pairs = await rows.evaluateAll((els) => els.map((el) => `${(el as HTMLElement).dataset.home}-${(el as HTMLElement).dataset.away}`))
    const at = pairs.findIndex((p, i) => i > 0 && p !== opp.pair)
    const row = rows.nth(at)
    first = { at, home: (await row.getAttribute('data-home'))!, away: (await row.getAttribute('data-away'))!, score: (await row.getAttribute('data-score'))! }
    opp.at = pairs.indexOf(opp.pair)
    expect(opp.at, 'the opponent\'s friendly on the list').toBeGreaterThan(0)
    await shots(page, 'list', `[data-testid="round-friendly"]:nth-child(${at + 1})`)
  })

  test('UI-470: no Watch key on the day\'s friendlies or on the user\'s friendly\'s report; each row of the list is one key that opens its report', async () => {
    await noWatch(page, 'the day\'s friendlies')
    const rows = page.getByTestId('round-friendly')
    for (const i of [0, first.at, opp.at]) await expect(rows.nth(i).getByTestId('btn-open-report'), `row ${i}`).toHaveAccessibleName(/, score \d+–\d+, /)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-friendly-result')).toBeVisible()
    await noWatch(page, 'the user\'s friendly\'s report')
    await page.getByTestId('btn-result-continue').tap()
    await expect(page.getByTestId('round-friendlies')).toBeVisible()
  })

  test('UI-387: a row of two other clubs opens its report, titled by the window day, with the row\'s two clubs and score', async () => {
    await page.getByTestId('round-friendly').nth(first.at).getByTestId('btn-open-report').tap()
    const screen = page.getByTestId('screen-match-report')
    await expect(screen).toBeVisible()
    await expect(screen.locator('h1')).toHaveText(fill(en['result.friendly-title'], { day: 5 }))
    const own = page.getByTestId('result-own')
    await expect(own).toHaveAttribute('data-home', first.home, { timeout: 30_000 })
    await expect(own).toHaveAttribute('data-away', first.away)
    await expect(own).toHaveAttribute('data-score', first.score)
    await expect(page.getByTestId('match-report')).toHaveAttribute('data-competition', String(FRIENDLY))
  })

  test('UI-388: the report is no match screen: no pitch, no Changes key and no Stop sheet; it opens on Summary', async () => {
    await expect(page.getByTestId('screen-match-chronicle')).toHaveCount(0)
    // the match page's frame stays staged by Home, hidden while no match screen shows it
    await expect(page.locator('[data-testid="match-frame"]')).toBeHidden()
    await expect(page.getByTestId('stop-sheet')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Changes$/ })).toHaveCount(0)
    await expect(page.getByTestId('match-report')).toHaveAttribute('data-tab', 'summary')
    await expect(page.getByTestId('report-tab-summary')).toHaveAttribute('aria-selected', 'true')
  })

  test('UI-469: the friendly\'s report holds four tabs inside the screen at the phone and the MatePad: Summary with the score and each goal with its minute and assist, Ratings for both sides, Statistics whose goals are the score, Commentary from kick-off to full time', async () => {
    test.setTimeout(120_000)
    await checkReport(page, first.score, 'friendly')
  })

  test('UI-471: from the day\'s friendlies the opponent\'s friendly opens its report, the one its club\'s page opens', async () => {
    await page.getByTestId('btn-back').tap()
    const rows = page.getByTestId('round-friendly')
    await expect(rows.nth(first.at)).toBeVisible()
    await rows.nth(opp.at).getByTestId('btn-open-report').tap()
    const report = page.getByTestId('match-report')
    await expect(report).toHaveAttribute('data-competition', String(FRIENDLY), { timeout: 30_000 })
    opp.fixture = (await report.getAttribute('data-fixture'))!
    opp.score = (await page.getByTestId('result-own').getAttribute('data-score'))!
    expect(`${await page.getByTestId('result-own').getAttribute('data-home')}-${await page.getByTestId('result-own').getAttribute('data-away')}`).toBe(opp.pair)
    opp.shown = await reportShown(page)
    expect(opp.shown.lines.length).toBeGreaterThan(20)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('round-friendlies')).toBeVisible()
  })

  test('UI-389: Back returns to the day\'s friendlies with the score unchanged; page 100 prints the same score where it lists it, its Friendlies key opening the same', async () => {
    await expect(page.getByTestId('round-friendly').nth(first.at)).toHaveAttribute('data-score', first.score)
    await expect(page.getByTestId('round-friendly').nth(first.at)).toHaveAttribute('data-home', first.home)
    await page.getByTestId('btn-results-continue').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    // page 100's Friendlies section prints the friendly's score when it lists it, and its Friendlies key opens the day's friendlies
    // with the same score on its row
    const lines = page.getByTestId('home-news').locator('.sr-only p')
    await page.getByTestId('home-news').getByTestId('tt-scroll').tap()
    await expect.poll(() => lines.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.row ?? '')), { message: 'the Friendlies section' }).toContain('friendlies-all')
    const listed = page.getByTestId('home-news').locator(`.sr-only p[data-row="friendly:${first.home}-${first.away}"], .sr-only p[data-row^="friendly:${first.home}-${first.away}:"]`)
    if (await listed.count()) {
      const line = (await listed.allTextContents()).map((t) => t.trim()).join(' ')
      expect(line.match(/(\d+)–(\d+)/)?.slice(1).join('-'), line).toBe(first.score)
    }
    await page.getByTestId('btn-open-friendlies').tap()
    await expect(page.getByTestId('round-friendly').nth(first.at)).toHaveAttribute('data-score', first.score)
    await page.getByTestId('btn-results-continue').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-391, UI-470, UI-471: the opponent\'s page opens its day-5 report, the list\'s, with no Watch key; the day after, its entry shows that score and no report key', async () => {
    test.setTimeout(300_000)
    await homeSettled(page, 60_000)
    const e = await opponentFriendly(page)
    await expect(e).toHaveAttribute('data-score', opp.score)
    expect(`${await e.getAttribute('data-home')}-${await e.getAttribute('data-away')}`).toBe(opp.pair)
    await noWatch(page, 'the club\'s page')
    await expect(e.getByTestId('btn-friendly-report')).toHaveText(en['report.open'])
    await shots(page, 'club', '[data-testid="friendly-5"]')
    await e.getByTestId('btn-friendly-report').tap()
    await expect(page.getByTestId('screen-match-report').locator('h1')).toHaveText(fill(en['result.friendly-title'], { day: 5 }))
    const report = page.getByTestId('match-report')
    await expect(report).toHaveAttribute('data-fixture', opp.fixture, { timeout: 30_000 })
    await expect(page.getByTestId('result-own')).toHaveAttribute('data-score', opp.score)
    expect(await reportShown(page), 'the report the list opened').toEqual(opp.shown)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await toDay(page, 6)
    const after = await opponentFriendly(page)
    await expect(after).toHaveAttribute('data-score', opp.score)
    await expect(after.getByTestId('btn-friendly-report')).toHaveCount(0)
    await noWatch(page, 'the club\'s page the day after')
  })
})
