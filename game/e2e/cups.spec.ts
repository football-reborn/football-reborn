// The cups (specs/game-ui-cups.tsv UI-111…UI-114, WM-131, WM-136). One career on seed e2e-1 at 390×844, the suggested club, a Liga
// Prima club in a continental cup, on the manager's automatic lineup: matchdays 1–3 played one by one, then a simulation to the
// winter window, after the league cups' quarter-finals. On e2e-1 the board sacks the user after matchday 13; UI-113, which reads
// every cup's ties, takes the first offer and runs on to the winter window.
import fs from 'node:fs'

import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { cupDate, formatDate } from '../src/i18n/t.ts'
import { bootReady, expectSection, goalsOn, goKey, homeAfter, homeSettled, newCareer, nextWindowDay, openCompetitions, openSection, pickCompetition, playMatchday as playTab, runStarted, takeJobOffer } from './flow.ts'
import { expectWithinP6, measureTap, throttle, type Timing } from './p6.ts'
import { shots } from './shots.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const MATCH_MS = 180_000
const SHOTS = process.env.G205_SHOTS ?? ''
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true })
const SHOT_SIZES = [{ tag: 'phone', size: { width: 360, height: 780 } }, { tag: 'tablet', size: { width: 1200, height: 673 } }] as const

/** with G205_SHOTS set, the pane at 360×780 and 1200×673, then the viewport back to 390×844. */
async function paneShot(p: Page, name: string): Promise<void> {
  if (!SHOTS) return
  for (const s of SHOT_SIZES) {
    await p.setViewportSize(s.size)
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    await p.waitForTimeout(300)
    await p.screenshot({ path: `${SHOTS}/${name}-${s.tag}.png` })
  }
  await p.setViewportSize({ width: 390, height: 844 })
}

let page: Page
let clubId = 0

/** Start → the first coach → his first name → Draw all → the suggested club → Start career → Auto-complete → Home. */
async function toHome(p: Page): Promise<number> {
  await p.goto(`/?seed=${SEED}`)
  await bootReady(p)
  await newCareer(p)
  await p.locator('[data-testid^="row-coach-"]').first().tap()
  await p.getByTestId('btn-choose-coach').tap()
  await expect(p.getByTestId('input-first-name')).not.toHaveValue('')
  await p.getByTestId('btn-draw-world').tap()
  await p.getByTestId('btn-tt-continue').tap()
  await p.getByTestId('btn-draw-all').tap()
  const selected = p.locator('[data-testid^="row-club-"][aria-pressed="true"]')
  await expect(selected).toHaveCount(1)
  const id = Number((await selected.getAttribute('data-testid'))!.replace('row-club-', ''))
  await p.getByTestId('btn-start-career').tap()
  await expect(p.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await p.getByTestId('btn-auto-complete').tap()
  await expect(p.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  return id
}

async function playMatchday(p: Page): Promise<void> {
  for (;;) {
    await homeSettled(p, 60_000)
    if (await goKey(p, 'play-matchday').isVisible()) break
    await nextWindowDay(p)
  }
  await playTab(p)
  await expect(p.locator('[data-testid="btn-simulate"]:enabled:not([data-held])')).toBeVisible({ timeout: MATCH_MS })
}

const continental = [en['news.cup.continental-0'], en['news.cup.continental-1']]

test.describe('the cups through the first half of a season', () => {
  test.describe.configure({ mode: 'serial' })
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    page = await context.newPage()
    clubId = await toHome(page)
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-114: after matchday 1 Home\'s CUP row holds the next cup match\'s label and Next games names it: its cup, stage, the date and the opponent', async () => {
    test.setTimeout(MATCH_MS + 120_000)
    await playMatchday(page)
    // the CUP row holds the label alone, and Next games names the cup match: its cup, stage, date and opponent
    await expect(page.getByTestId('home-next-cup-text')).toHaveCount(0)
    const label = page.getByTestId('home-next-cup-label')
    await expect(label).toHaveAttribute('data-kind', 'international')
    // the label's text as written: innerText would read it in the label's capitals
    const labelText = ((await label.textContent()) ?? '').trim()
    expect(continental.some((c) => labelText.startsWith(c)), labelText).toBe(true)
    const entry = page.getByTestId('card-next-games').getByTestId('next-cup-3')
    await expect(entry).toBeVisible()
    await expect(entry.getByTestId('friendly-when')).toContainText(formatDate(cupDate(1, 3)))
    const comp = ((await entry.getByTestId('comp-name').textContent()) ?? '').trim()
    expect(continental.some((c) => comp.startsWith(c)), comp).toBe(true)
    const homeId = Number(await entry.getAttribute('data-home'))
    const other = entry.getByTestId(homeId === clubId ? 'friendly-away' : 'friendly-home')
    expect((await other.innerText()).trim(), 'the opponent\'s name').not.toBe('')
  })

  test('UI-112: on the cup day of date 3 the cup match\'s own summary shows the continental group match Home named, and the group table counts it', async () => {
    test.setTimeout(2 * MATCH_MS + 60_000)
    const entry = page.getByTestId('card-next-games').getByTestId('next-cup-3')
    await expect(entry).toBeVisible()
    const homeId = Number(await entry.getAttribute('data-home'))
    const expected = [
      '',
      ((await entry.getByTestId('comp-name').textContent()) ?? '').trim(),
      (await entry.getByTestId(homeId === clubId ? 'friendly-away' : 'friendly-home').innerText()).trim(),
    ]
    await playMatchday(page)
    await playMatchday(page)
    await homeSettled(page, 60_000)
    await goKey(page, 'play-cup-day').tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    await page.getByTestId('btn-result-only').tap()
    const summary = page.getByTestId('screen-cup-result')
    await expect(summary).toBeVisible({ timeout: MATCH_MS })
    // the cup and its round on the label of an international cup
    const label = page.getByTestId('result-label')
    await expect(label).toHaveAttribute('data-kind', 'international')
    await expect(label).toHaveText(`${expected[1]} · ${en['comp.stage.group']}`)
    await expect(page.getByTestId('result-date')).toHaveText(formatDate(cupDate(1, 3)))
    await expect(summary).toContainText(expected[2])
    const [home, away] = (await page.getByTestId('result-own').getAttribute('data-score'))!.split('-').map(Number)
    // one line per scorer, his count on it
    expect(await goalsOn(page.getByTestId('scorers-home').getByTestId('scorer'))).toBe(home)
    expect(await goalsOn(page.getByTestId('scorers-away').getByTestId('scorer'))).toBe(away)
    await expect(page.getByTestId('cup-result')).toHaveCount(0)
    // the date's other continental matches are on the cup's results, which Continue opens: the user's cup's other three and the
    // other cup's four, his own match marked and first in its cup's list
    await page.getByTestId('btn-result-continue').tap()
    await expect(page.getByTestId('screen-round-results')).toBeVisible()
    await expect(page.locator('[data-testid="cup-result"][data-own="false"]')).toHaveCount(7)
    await expect(page.locator('[data-testid="cup-result"][data-own="true"]')).toHaveCount(1)
    await expect(page.locator('[data-testid="round-cup"]:has([data-own="true"]) [data-testid="cup-result"]').first()).toHaveAttribute('data-own', 'true')
    await page.getByTestId('btn-results-continue').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await page.getByTestId('tab-league').tap()
    // the continental cups under International cups, which open on the user's cup
    await openSection(page, 'international')
    await page.getByTestId('tab-cup-table').tap()
    await expect(page.getByTestId('cups-name')).toHaveText(expected[1])
    await expect(page.getByTestId('league-cups')).toHaveAttribute('data-pane', 'table')
    await expect(page.getByTestId('league-cups')).toHaveAttribute('data-step', 'group')
    const row = page.getByTestId(`group-row-${clubId}`)
    await expect(row).toHaveAttribute('data-played', '1')
    await expect(row).toHaveAttribute('data-own', 'true')
    await expect(page.locator('[data-testid^="group-row-"]')).toHaveCount(8)
  })

  test('UI-111: the user\'s league cup opens on the round the user plays next, and its preliminary round shows 8 played ties', async () => {
    // the four league cups under National cups, the user's first
    await openSection(page, 'national')
    const sheet = await openCompetitions(page)
    const pick = sheet.getByTestId('comp-group-national').locator('[data-testid^="pick-cup-league-"]')
    await expect(pick).toHaveCount(4)
    await expect(pick.first()).toHaveAttribute('data-testid', /^pick-cup-league-\d$/)
    await pick.first().tap()
    await expect(sheet).toBeHidden()
    await page.getByTestId('tab-cup-fixtures').tap()
    const pane = page.getByTestId('league-cups')
    await expect(pane).toHaveAttribute('data-cup', /^league-\d$/)
    await expect(pane).toHaveAttribute('data-step', 'last-32')
    await expect(page.getByTestId('cup-undrawn')).toBeVisible()
    await page.getByTestId('btn-cup-previous').tap()
    await expect(pane).toHaveAttribute('data-step', 'preliminary')
    const ties = page.getByTestId('cup-tie')
    await expect(ties).toHaveCount(8)
    for (const s of await ties.evaluateAll((els) => els.map((e) => e.getAttribute('data-score')))) expect(s).toMatch(/^\d+-\d+$/)
    await expect(page.locator('[data-testid="cup-tie"][data-own="true"]')).toHaveCount(0)
    await page.getByTestId('tab-home').tap()
  })

  test('UI-874: after matchday 3 a continental cup has Table, Fixtures, Top scorers and Roll of honour, a league cup the last three, and the pane chosen stays', async () => {
    await page.getByTestId('tab-league').tap()
    await openSection(page, 'international')
    const intTabs = page.getByRole('tablist', { name: en['comp.section.international'] })
    await expect(intTabs.getByRole('tab')).toHaveText([en['league.tab.table'], en['league.tab.fixtures'], en['league.tab.scorers'], en['league.tab.honours']])
    await expect(page.getByTestId('tab-cup-table')).toHaveAttribute('aria-selected', 'true')
    const pane = page.getByTestId('league-cups')
    await expect(pane).toHaveAttribute('data-pane', 'table')
    await expect(pane).toHaveAttribute('data-step', 'group')
    for (const name of ['A', 'B']) {
      const group = page.getByTestId(`cup-group-${name}`)
      await expect(group.getByTestId('cup-group-table')).toBeVisible()
      await expect(group.locator('[data-testid^="group-row-"]')).toHaveCount(4)
    }
    await expect(page.getByTestId('btn-cup-previous')).toHaveCount(0)
    await expect(page.getByTestId('btn-cup-next')).toHaveCount(0)
    await paneShot(page, 'cup-table')
    await page.getByTestId('tab-cup-fixtures').tap()
    await expect(page.getByTestId('tab-cup-fixtures')).toHaveAttribute('aria-selected', 'true')
    await expect(pane).toHaveAttribute('data-pane', 'fixtures')
    await expect(page.getByTestId('btn-cup-previous')).toBeVisible()
    await expect(page.getByTestId('btn-cup-next')).toBeVisible()
    await expect(page.getByTestId('cup-group-table')).toHaveCount(0)
    await expect(page.locator('[data-testid^="group-row-"]')).toHaveCount(0)
    for (const name of ['A', 'B']) await expect(page.getByTestId(`cup-group-${name}`).getByTestId('cup-group-fixture')).toHaveCount(12)
    await expect(page.getByTestId('cup-group-fixture')).toHaveCount(24)
    await paneShot(page, 'cup-fixtures')
    await page.getByTestId('tab-cup-scorers').tap()
    await expect(page.getByTestId('tab-cup-scorers')).toHaveAttribute('aria-selected', 'true')
    await expect(pane).toHaveAttribute('data-pane', 'scorers')
    const scorers = page.getByTestId('cup-top-scorers')
    await expect(scorers).toBeVisible()
    const rows = scorers.locator('li[data-testid^="scorer-"]')
    const count = await rows.count()
    expect(count).toBeGreaterThan(0)
    expect(count).toBeLessThanOrEqual(20)
    const goals = await rows.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-goals'))))
    for (let i = 1; i < goals.length; i++) expect(goals[i], `goals at ${i}: ${goals.join(',')}`).toBeLessThanOrEqual(goals[i - 1])
    await paneShot(page, 'cup-scorers')
    await openSection(page, 'national')
    const natTabs = page.getByRole('tablist', { name: en['comp.section.national'] })
    await expect(natTabs.getByRole('tab')).toHaveText([en['league.tab.fixtures'], en['league.tab.scorers'], en['league.tab.honours']])
    await expect(page.getByTestId('tab-cup-scorers')).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('tab-cup-table')).toHaveCount(0)
    await expect(page.getByTestId('league-cups')).toHaveAttribute('data-pane', 'scorers')
    await expect(page.getByTestId('cup-top-scorers')).toBeVisible()
    await paneShot(page, 'national-cup-scorers')
    await openSection(page, 'international')
    await page.getByTestId('tab-cup-table').tap()
    await expect(page.getByTestId('tab-cup-table')).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('league-cups')).toHaveAttribute('data-pane', 'table')
    await openSection(page, 'national')
    await expect(natTabs.getByRole('tab')).toHaveText([en['league.tab.fixtures'], en['league.tab.scorers'], en['league.tab.honours']])
    await expect(page.getByTestId('tab-cup-fixtures')).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('league-cups')).toHaveAttribute('data-pane', 'fixtures')
    await expect(page.getByTestId('btn-cup-previous')).toBeVisible()
    await paneShot(page, 'national-cup-fixtures')
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByTestId('tab-home').tap()
  })

  test('UI-901: a played row of Fixtures and of a cup opens its match report, and Back keeps the place in Competitions', async () => {
    const shownScore = (raw: string | null) => { const [h, a] = (raw ?? '').split('-'); return en['league.score'].replace('{home}', h).replace('{away}', a) }
    const tabs = page.getByTestId('match-report').getByRole('tab')
    const back = async () => { await page.getByTestId('btn-back').tap(); await expect(page.getByTestId('screen-league')).toBeVisible() }

    // Leagues ▸ Fixtures: the next matchday has no row to open; every row of a played matchday has its report
    await page.getByTestId('tab-league').tap()
    await expect(page.getByTestId('league-table')).toBeVisible()
    await page.getByTestId('tab-league-fixtures').tap()
    await expect(page.getByTestId('league-fixtures')).toHaveAttribute('data-matchday', '4')
    await expect(page.getByTestId('btn-open-report')).toHaveCount(0)
    for (let i = 0; i < 3; i++) await page.getByTestId('btn-matchday-previous').tap()
    await expect(page.getByTestId('league-fixtures')).toHaveAttribute('data-matchday', '1')
    const rows = page.getByTestId('league-fixtures').locator('[data-testid^="fixture-"]')
    await expect(rows).toHaveCount(10)
    await expect(rows.getByTestId('btn-open-report')).toHaveCount(10)
    const division = await page.getByTestId('tables-division').getAttribute('data-division')
    // another club's match has no record, so its report has the Summary and the Ratings alone
    const otherDay1 = page.getByTestId('league-fixtures').locator('[data-testid^="fixture-"][data-own="false"]').first()
    const firstScore = shownScore(await otherDay1.getAttribute('data-score'))
    await otherDay1.getByTestId('btn-open-report').tap()
    await expect(page.getByTestId('screen-played-match')).toBeVisible()
    await expect(page.getByTestId('report-label')).toHaveAttribute('data-kind', 'league')
    await expect(page.getByTestId('report-label')).toContainText(en['comp.matchday'].replace('{matchday}', '1'))
    await expect(page.getByTestId('result-score')).toHaveText(firstScore)
    await expect(tabs).toHaveText([en['report.tab.summary'], en['report.tab.ratings']])
    await expect(page.getByTestId('report-tab-stats')).toHaveCount(0)
    await expect(page.getByTestId('report-tab-commentary')).toHaveCount(0)
    await page.getByTestId('report-tab-ratings').tap()
    await expect(page.getByTestId('match-report')).toHaveAttribute('data-tab', 'ratings')
    expect(await page.getByTestId('ratings-home').locator('li').count()).toBeGreaterThanOrEqual(11)
    expect(await page.getByTestId('ratings-away').locator('li').count()).toBeGreaterThanOrEqual(11)
    await back()
    await expect(page.getByTestId('league-fixtures')).toHaveAttribute('data-matchday', '1')
    await expect(rows.getByTestId('btn-open-report')).toHaveCount(10)
    // the user's own match of matchday 1 keeps its record, so all four tabs show
    const own1 = page.getByTestId('league-fixtures').locator('[data-testid^="fixture-"][data-own="true"]')
    await expect(own1).toHaveCount(1)
    const own1Score = shownScore(await own1.getAttribute('data-score'))
    await own1.getByTestId('btn-open-report').tap()
    await expect(page.getByTestId('result-score')).toHaveText(own1Score)
    await expect(tabs).toHaveText([en['report.tab.summary'], en['report.tab.ratings'], en['report.tab.stats'], en['report.tab.commentary']])
    await back()
    await expect(page.getByTestId('league-fixtures')).toHaveAttribute('data-matchday', '1')
    await expect(rows.getByTestId('btn-open-report')).toHaveCount(10)
    await expect(page.getByTestId('tables-division')).toHaveAttribute('data-division', division!)

    // another league's division, at matchday 2: Back keeps both the division and the matchday
    await pickCompetition(page, 'division-2')
    await expect(page.getByTestId('tables-division')).not.toHaveAttribute('data-division', division!)
    const other = await page.getByTestId('tables-division').getAttribute('data-division')
    await expect(rows.getByTestId('btn-open-report')).toHaveCount(10)
    await page.getByTestId('btn-matchday-next').tap()
    await expect(page.getByTestId('league-fixtures')).toHaveAttribute('data-matchday', '2')
    const otherRow = page.getByTestId('league-fixtures').locator('[data-testid^="fixture-"]').first()
    const otherScore = shownScore(await otherRow.getAttribute('data-score'))
    await otherRow.getByTestId('btn-open-report').tap()
    await expect(page.getByTestId('report-label')).toContainText(en['comp.matchday'].replace('{matchday}', '2'))
    await expect(page.getByTestId('result-score')).toHaveText(otherScore)
    await expect(tabs).toHaveText([en['report.tab.summary'], en['report.tab.ratings']])
    await back()
    await expect(page.getByTestId('tables-division')).toHaveAttribute('data-division', other!)
    await expect(page.getByTestId('league-fixtures')).toHaveAttribute('data-matchday', '2')
    await expect(rows.getByTestId('btn-open-report')).toHaveCount(10)

    // the user's division at matchday 3: his own match keeps its record, so all four tabs show
    await pickCompetition(page, 'division-0')
    await page.getByTestId('btn-matchday-next').tap()
    await expect(page.getByTestId('league-fixtures')).toHaveAttribute('data-matchday', '3')
    const own = page.getByTestId('league-fixtures').locator('[data-own="true"]')
    await expect(own).toHaveCount(1)
    const ownScore = shownScore(await own.getAttribute('data-score'))
    await own.getByTestId('btn-open-report').tap()
    await expect(page.getByTestId('result-score')).toHaveText(ownScore)
    await expect(tabs).toHaveText([en['report.tab.summary'], en['report.tab.ratings'], en['report.tab.stats'], en['report.tab.commentary']])
    await back()
    await expect(page.getByTestId('league-fixtures')).toHaveAttribute('data-matchday', '3')
    await expect(rows.getByTestId('btn-open-report')).toHaveCount(10)
    await page.getByTestId('btn-matchday-next').tap()
    await expect(page.getByTestId('league-fixtures')).toHaveAttribute('data-matchday', '4')
    await expect(page.getByTestId('btn-open-report')).toHaveCount(0)

    // National cups: the preliminary round's played ties open their reports, and Back keeps the section and the step
    await openSection(page, 'national')
    const cupPane = page.getByTestId('league-cups')
    await expect(cupPane).toHaveAttribute('data-pane', 'fixtures')
    await expect(cupPane).toHaveAttribute('data-step', 'last-32')
    await page.getByTestId('btn-cup-previous').tap()
    await expect(cupPane).toHaveAttribute('data-step', 'preliminary')
    const nationalCup = await cupPane.getAttribute('data-cup')
    const ties = page.getByTestId('cup-tie')
    await expect(ties).toHaveCount(8)
    await expect(ties.getByTestId('btn-open-report')).toHaveCount(8)
    const tie = ties.first()
    const tieScore = shownScore(await tie.getAttribute('data-score'))
    await tie.getByTestId('btn-open-report').tap()
    await expect(page.getByTestId('screen-played-match')).toBeVisible()
    await expect(page.getByTestId('report-label')).toHaveAttribute('data-kind', 'national')
    await expect(page.getByTestId('report-label')).toContainText(en['comp.stage.preliminary'])
    await expect(page.getByTestId('result-score')).toHaveText(tieScore)
    await expect(tabs).toHaveText([en['report.tab.summary'], en['report.tab.ratings']])
    await back()
    await expectSection(page, 'national')
    await expect(page.getByTestId('league-cups')).toHaveAttribute('data-cup', nationalCup!)
    await expect(page.getByTestId('league-cups')).toHaveAttribute('data-pane', 'fixtures')
    await expect(page.getByTestId('league-cups')).toHaveAttribute('data-step', 'preliminary')
    await expect(ties.getByTestId('btn-open-report')).toHaveCount(8)

    // International cups: a played group match of another club opens its report, and Back keeps the group step
    await openSection(page, 'international')
    await expect(page.getByTestId('league-cups')).toHaveAttribute('data-pane', 'fixtures')
    await expect(page.getByTestId('league-cups')).toHaveAttribute('data-step', 'group')
    const internationalCup = await page.getByTestId('league-cups').getAttribute('data-cup')
    const groupRow = page.locator('[data-testid="cup-group-fixture"][data-own="false"]:not([data-score=""])').first()
    await expect(groupRow).toBeVisible()
    const groupScore = shownScore(await groupRow.getAttribute('data-score'))
    await groupRow.getByTestId('btn-open-report').tap()
    await expect(page.getByTestId('screen-played-match')).toBeVisible()
    await expect(page.getByTestId('report-label')).toHaveAttribute('data-kind', 'international')
    await expect(page.getByTestId('report-label')).toContainText(en['comp.stage.group'])
    await expect(page.getByTestId('result-score')).toHaveText(groupScore)
    await expect(tabs).toHaveText([en['report.tab.summary'], en['report.tab.ratings']])
    await back()
    await expectSection(page, 'international')
    await expect(page.getByTestId('league-cups')).toHaveAttribute('data-cup', internationalCup!)
    await expect(page.getByTestId('league-cups')).toHaveAttribute('data-pane', 'fixtures')
    await expect(page.getByTestId('league-cups')).toHaveAttribute('data-step', 'group')
    await expect(groupRow).toBeVisible()
    // the user's own cup match of matchday 3 keeps its record too, so all four tabs show
    const ownGroup = page.locator('[data-testid="cup-group-fixture"][data-own="true"]').first()
    await expect(ownGroup).toBeVisible()
    await ownGroup.getByTestId('btn-open-report').tap()
    await expect(page.getByTestId('report-label')).toHaveAttribute('data-kind', 'international')
    await expect(tabs).toHaveText([en['report.tab.summary'], en['report.tab.ratings'], en['report.tab.stats'], en['report.tab.commentary']])
    await back()
    await expect(page.getByTestId('league-cups')).toHaveAttribute('data-cup', internationalCup!)
    await expect(page.getByTestId('league-cups')).toHaveAttribute('data-step', 'group')

    // a tab opened again starts plain on its Table
    await page.getByTestId('tab-home').tap()
    await page.getByTestId('tab-league').tap()
    await expectSection(page, 'leagues')
    await expect(page.getByTestId('tab-league-table')).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('league-table')).toBeVisible()
    await expect(page.getByTestId('league-fixtures')).toHaveCount(0)
    await page.getByTestId('tab-home').tap()
  })

  test('UI-920: after matchday 3 the user\'s matchday 1 match opens from Fixtures with Statistics, Commentary and its assists, also after a reload and resume', async () => {
    test.setTimeout(180_000)
    const openOwnDay1 = async (): Promise<void> => {
      await page.getByTestId('tab-league').tap()
      await expect(page.getByTestId('league-table')).toBeVisible()
      await page.getByTestId('tab-league-fixtures').tap()
      await expect(page.getByTestId('league-fixtures')).toHaveAttribute('data-matchday', '4')
      for (let i = 0; i < 3; i++) await page.getByTestId('btn-matchday-previous').tap()
      await expect(page.getByTestId('league-fixtures')).toHaveAttribute('data-matchday', '1')
      const own = page.getByTestId('league-fixtures').locator('[data-testid^="fixture-"][data-own="true"]')
      await expect(own).toHaveCount(1)
      await own.getByTestId('btn-open-report').tap()
      await expect(page.getByTestId('screen-played-match')).toBeVisible()
    }
    const check = async (): Promise<void> => {
      const tabs = page.getByTestId('match-report').getByRole('tab')
      await expect(tabs).toHaveText([en['report.tab.summary'], en['report.tab.ratings'], en['report.tab.stats'], en['report.tab.commentary']])
      const score = (await page.getByTestId('result-score').innerText()).match(/\d+/g)?.map(Number) ?? []
      if ((score[0] ?? 0) + (score[1] ?? 0) > 0) {
        await expect(page.getByTestId('result-goals'), 'the goals\' assists read from the kept record').toHaveAttribute('data-assists', 'read', { timeout: 30_000 })
        await expect(page.getByTestId('goal-row')).toHaveCount((score[0] ?? 0) + (score[1] ?? 0))
      }
      await page.getByTestId('report-tab-stats').tap()
      await expect(page.getByTestId('match-report')).toHaveAttribute('data-tab', 'stats')
      await expect(page.getByTestId('report-stat')).toHaveCount(20, { timeout: 30_000 })
      await shots(page, 'kept-statistics')
      await page.getByTestId('report-tab-commentary').tap()
      await expect(page.getByTestId('match-report')).toHaveAttribute('data-tab', 'commentary')
      await expect(page.getByTestId('report-line').first()).toBeVisible({ timeout: 30_000 })
      await shots(page, 'kept-commentary')
    }
    await openOwnDay1()
    await check()
    // the page reloaded and the career resumed: the kept report opens again
    const accept = (d: { accept(): Promise<void> }) => { void d.accept() }
    page.on('dialog', accept)
    await page.reload()
    page.off('dialog', accept)
    await bootReady(page)
    await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 30_000 })
    const row = page.locator('[data-testid^="career-row-"]').first()
    const id = (await row.getAttribute('data-testid'))!.replace('career-row-', '')
    await page.getByTestId(`btn-resume-${id}`).tap()
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    await homeSettled(page, 60_000)
    await openOwnDay1()
    await check()
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-league')).toBeVisible()
    await page.getByTestId('tab-home').tap()
  })

  test('P6: the International cups section, the National cups section, another cup and another round answer within 100 ms and show within 200 ms at 4× CPU throttling, at 390 px and on the tablet', async ({}, info) => {
    test.info().annotations.push({ type: 'cpu-throttle', description: '4' })
    const timings: Timing[] = []
    for (const size of [{ width: 390, height: 844 }, { width: 1200, height: 790 }]) {
      await page.setViewportSize(size)
      await page.getByTestId('tab-league').tap()
      await expect(page.getByTestId('league-table')).toBeVisible()
      await throttle(page)
      const tap = async (name: string, target: Locator, ready: string) => { await page.waitForTimeout(500); timings.push(await measureTap(page, info, `${name} (${size.width} px)`, target, ready)) }
      const phone = size.width < 1000
      const sheetKey = (section: 'national' | 'international') => page.getByTestId('comp-sheet').locator(`[data-section="${section}"][data-kept="true"]`)
      if (phone) await openCompetitions(page)
      await tap('Leagues → International cups', phone ? sheetKey('international') : page.getByTestId('tab-section-international'), '[data-testid="league-cups"][data-pane="table"] [data-testid="cup-group-table"]')
      // National cups opens on the user's league cup, at the round he plays next; another league cup opens on its first round
      if (phone) await openCompetitions(page)
      await tap('International → National cups', phone ? sheetKey('national') : page.getByTestId('tab-section-national'), '[data-testid="league-cups"][data-pane="fixtures"][data-cup^="league-"]')
      await tap('Cups → the previous round', page.getByTestId('btn-cup-previous'), '[data-testid="league-cups"][data-step="preliminary"] [data-testid="cup-tie"]')
      let other: Locator
      if (phone) {
        const sheet = await openCompetitions(page)
        other = sheet.getByTestId('comp-group-national').locator('[data-testid^="pick-cup-league-"]').nth(1)
      } else {
        other = page.locator('[data-testid^="rail-cup-league-"]').nth(1)
      }
      const key = (await other.getAttribute('data-testid'))!.replace(/^(pick|rail)-cup-/, '')
      await tap('National cups → another league cup', other, `[data-testid="league-cups"][data-cup="${key}"]`)
      await throttle(page, 1)
      await openSection(page, 'leagues')
      await page.getByTestId('tab-home').tap()
    }
    await page.setViewportSize({ width: 390, height: 844 })
    for (const t of timings) expectWithinP6(t)
  })

  test('UI-113: at the winter window a knockout tie level after 120 minutes shows its level score, after extra time and the club that won on penalties', async () => {
    test.setTimeout(900_000)
    for (let n = 0; n < 20; n++) {
      await takeJobOffer(page)
      await homeSettled(page, 600_000)
      if (await goKey(page, 'advance-window-day').isVisible()) break
      await page.getByTestId('btn-simulate').tap()
      await page.getByTestId('btn-simulate-next-window').tap()
      await runStarted(page)
      // the run ends on its last match's round results, whose Continue returns to Home
      await homeAfter(page, 600_000)
      await expect(page.getByTestId('simulate-stop')).toBeVisible()
    }
    await expect(page.getByTestId('home-phase')).toContainText('Winter window')
    await page.getByTestId('tab-league').tap()
    let found = false
    // the four league cups under National cups, then the two continental cups under International cups
    for (let c = 0; c < 6 && !found; c++) {
      const section = c < 4 ? 'national' : 'international'
      await openSection(page, section)
      const sheet = await openCompetitions(page)
      await sheet.getByTestId(`comp-group-${section}`).locator('[data-testid^="pick-cup-"]').nth(c < 4 ? c : c - 4).tap()
      await expect(sheet).toBeHidden()
      await page.getByTestId('tab-cup-fixtures').tap()
      const pane = page.getByTestId('league-cups')
      while (await page.getByTestId('btn-cup-previous').isEnabled()) await page.getByTestId('btn-cup-previous').tap()
      for (;;) {
        // One snapshot: the pane may move to another step while a cup's view is read again, so the seven reads must come from one tie
        const tie = await page.evaluate(() => {
          const el = document.querySelector('[data-testid="cup-tie"]:has([data-testid="cup-note"]:not([data-penalties=""]))')
          if (!el) return null
          const note = el.querySelector('[data-testid="cup-note"]')!
          const cols = el.querySelector('.fixture-cols')!
          return {
            score: el.getAttribute('data-score')!,
            home: el.getAttribute('data-home')!,
            away: el.getAttribute('data-away')!,
            extraTime: note.getAttribute('data-extra-time')!,
            penalties: note.getAttribute('data-penalties')!,
            note: note.textContent!,
            names: Array.from(cols.querySelectorAll('span'), (s) => (s as HTMLElement).innerText),
          }
        })
        if (tie) {
          const [h, a] = tie.score.split('-').map(Number)
          expect(h).toBe(a)
          expect(tie.extraTime).toBe('true')
          const winner = tie.note.replace(`${en['cups.extra-time']} · `, '').replace(en['cups.penalties'].replace('{club}', ''), '')
          expect([tie.names[0], tie.names[2]]).toContain(winner)
          expect([tie.home, tie.away]).toContain(tie.penalties)
          found = true
          break
        }
        if (!(await page.getByTestId('btn-cup-next').isEnabled())) break
        const step = await pane.getAttribute('data-step')
        await page.getByTestId('btn-cup-next').tap()
        await expect(pane).not.toHaveAttribute('data-step', step!)
      }
    }
    expect(found, 'a tie decided on penalties in the first half of the season').toBe(true)
    await page.getByTestId('tab-home').tap()
  })
})
