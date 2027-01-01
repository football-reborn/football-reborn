// Every match of the user's played by Result only or Watch ends on its summary, then on the round's results, while a Simulate to
// run ends on the round's results directly (specs/game-ui-matchdays.tsv UI-393…UI-398). One career on seed e2e-1 on the phone of
// devices.ts, the chronicle's clock at a minute every 40 ms: the friendly of window day 5 by the pre-match's Result only (UI-396);
// matchday 1 by Result only (UI-393), its summary's Continue, the results' Back and Continue (UI-398); matchday 2 watched to its
// end at 8× (UI-394); matchday 3 by Result only, after which the user's continental group match is played (UI-395); Tables ›
// Fixtures' Simulate to here two matchdays on, which ends on the last matchday's round results (UI-397). The summary is the
// report's first tab; matchday 1's report and another fixture's from the round's results, tab by tab at three sizes (UI-467); the
// next matchday after UI-397 watched to its end with the page held at full time, whose statistics and commentary the report then
// shows (UI-468). Matchday 1's Ratings, the starting eleven, then the substitutes with their arrows, minutes and the clone each
// replaced (UI-723).
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { cupDate, formatDate } from '../src/i18n/t.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerDecisions, bootReady, goalsOn, goKey, homeSettled, lineupAutoPick, newCareer, nextWindowDay, openSection, resumeStop } from './flow.ts'
import { checkReport, reportShown, summaryGoals } from './report-checks.ts'

const SEED = 'e2e-1'
const MATCH_MS = 180_000
const FRAME = '[data-testid="match-frame"]'
const fill = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(p[k]))

/** Start → the first coach → Draw all → the suggested club → Start career → Auto-complete → Home on summer-window day 1; the club's id. */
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
  const club = page.locator('[data-testid^="row-club-"][aria-pressed="true"]')
  await expect(club).toHaveCount(1)
  const id = Number((await club.getAttribute('data-testid'))!.replace('row-club-', ''))
  await page.getByTestId('btn-start-career').tap()
  await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await page.getByTestId('btn-auto-complete').tap()
  await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  await homeSettled(page, 60_000)
  return id
}

const windowDay = async (page: Page): Promise<number> => Number((await page.getByTestId('home-phase').innerText()).match(/day (\d+) of 21/)![1])
const matchdayOn = async (page: Page): Promise<number> => Number((await page.getByTestId('home-phase').innerText()).match(/Matchday (\d+)/)![1])

/** The Home settled on a matchday with Play free: the decisions answered, a lineup the fill cannot mend picked again. */
async function toPlay(page: Page): Promise<void> {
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

/** The sixth tab's Play, then the pre-match's Result only. */
async function resultOnly(page: Page, action: 'play-matchday' | 'play-friendly'): Promise<void> {
  await goKey(page, action).tap()
  await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
  // every screen shown from the tap on, in order, read by screensShown
  await page.evaluate(() => {
    const w = window as unknown as { __screens: string[], __screensObs?: MutationObserver }
    w.__screensObs?.disconnect()
    w.__screens = []
    const look = () => {
      const shown = [...document.querySelectorAll<HTMLElement>('[data-testid^="screen-"]')].filter((e) => e.getClientRects().length > 0)
      for (const e of shown) if (w.__screens.at(-1) !== e.dataset.testid) w.__screens.push(e.dataset.testid!)
    }
    look()
    w.__screensObs = new MutationObserver(look)
    w.__screensObs.observe(document.body, { subtree: true, childList: true, attributes: true })
  })
  await page.getByTestId('btn-result-only').tap()
}

/** the screens shown since Result only, the pre-match first and the summary `summary` last, with nothing between. */
async function onlyPreMatchBefore(page: Page, summary: string): Promise<void> {
  const shown = await page.evaluate(() => {
    const w = window as unknown as { __screens: string[], __screensObs?: MutationObserver }
    w.__screensObs?.disconnect()
    return w.__screens
  })
  expect(shown, 'the screens from Result only to the summary').toEqual(['screen-pre-match', summary])
}

/**
 * The summary on screen: the score with one scorer line per scorer, the counts adding up to each side; a rating for each of the
 * user's starters and substitutes; the cards, changes and injuries of both sides in minute order, each naming one of the two clubs;
 * no other result. The score, as `h-a`.
 */
async function checkSummary(page: Page): Promise<string> {
  const own = page.getByTestId('result-own')
  await expect(own).toHaveAttribute('data-score', /^\d+-\d+$/, { timeout: MATCH_MS })
  const score = (await own.getAttribute('data-score'))!
  const [home, away] = score.split('-').map(Number)
  await expect(page.getByTestId('result-score')).toHaveText(`${home}–${away}`)
  expect(await goalsOn(page.getByTestId('scorers-home').getByTestId('scorer'))).toBe(home)
  expect(await goalsOn(page.getByTestId('scorers-away').getByTestId('scorer'))).toBe(away)
  // the report opens on Summary; the ratings are on its Ratings tab, the user's side's list among the two
  await expect(page.getByTestId('match-report')).toHaveAttribute('data-tab', 'summary')
  await page.getByTestId('report-tab-ratings').tap()
  await expect(page.getByTestId('result-ratings')).toBeVisible()
  expect(await page.getByTestId('result-ratings').locator('ul[data-own="true"]').getByTestId('rating').count()).toBeGreaterThanOrEqual(11)
  await page.getByTestId('report-tab-summary').tap()
  const sides = [await own.getAttribute('data-home'), await own.getAttribute('data-away')]
  for (const list of ['result-cards', 'result-changes', 'result-injuries']) {
    const rows = page.getByTestId(list).locator('li')
    const minutes = await rows.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-minute')) * 100 + Number(e.getAttribute('data-plus'))))
    expect(minutes, `${list} in minute order`).toEqual([...minutes].sort((a, b) => a - b))
    for (const m of minutes) expect(Math.floor(m / 100)).toBeGreaterThanOrEqual(1)
    const named = await rows.evaluateAll((els) => els.map((e) => [e.getAttribute('data-club'), (e.lastElementChild?.textContent ?? '').trim()]))
    for (const [club, name] of named) { expect(sides, list).toContain(club); expect(name, `${list}: the club named`).not.toBe('') }
  }
  for (const id of ['round-fixture', 'round-friendly', 'cup-result', 'result-cup-block', 'round-cup', 'other-result', 'other-cup-result']) await expect(page.getByTestId(id)).toHaveCount(0)
  return score
}

test.describe.serial('every match the user plays ends on its summary or, after a Simulate to run, on the round\'s results', () => {
  let page: Page
  let clubId = 0

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    page = await browser.newPage(PHONE)
    clubId = await toHome(page)
  })
  test.afterAll(async () => { await page.close() })

  test('UI-396: a friendly played by Result only opens its summary, whose Continue opens the day\'s friendlies of the user\'s league, his first and marked', async () => {
    test.setTimeout(300_000)
    for (let n = 0; n < 10 && (await windowDay(page)) < 5; n++) {
      const day = await windowDay(page)
      await goKey(page, 'advance-window-day').tap()
      await expect.poll(() => windowDay(page), { timeout: 60_000 }).toBeGreaterThan(day)
      await homeSettled(page, 60_000)
    }
    expect(await windowDay(page)).toBe(5)
    await resultOnly(page, 'play-friendly')
    await expect(page.getByTestId('screen-friendly-result')).toBeVisible({ timeout: MATCH_MS })
    await expect(page.getByTestId('screen-friendly-result').locator('h1')).toHaveText(fill(en['result.friendly-title'], { day: 5 }))
    await expect(page.getByTestId('screen-match-chronicle')).toHaveCount(0)
    await onlyPreMatchBefore(page, 'screen-friendly-result')
    const score = await checkSummary(page)
    await page.getByTestId('btn-result-continue').tap()
    await expect(page.getByTestId('screen-round-results').locator('h1')).toHaveText(fill(en['round.friendly-title'], { day: 5 }))
    const rows = page.getByTestId('round-friendly')
    await expect(rows).toHaveCount(40)
    await expect(rows.first()).toHaveAttribute('data-own', 'true')
    await expect(rows.first()).toHaveAttribute('data-score', score)
    await expect(page.locator('[data-testid="round-friendly"][data-own="true"]')).toHaveCount(1)
    await page.getByTestId('btn-results-continue').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(page.getByTestId('card-next-games').getByTestId('next-friendly-5')).toHaveCount(0)   // a played friendly leaves the card
  })

  test('UI-393: a league match played by the pre-match\'s Result only opens its summary, with no other result on it', async () => {
    test.setTimeout(900_000)
    await toPlay(page)
    const md = await matchdayOn(page)
    expect(md).toBe(1)
    await resultOnly(page, 'play-matchday')
    await expect(page.getByTestId('screen-matchday-result')).toBeVisible({ timeout: MATCH_MS })
    await expect(page.getByTestId('screen-matchday-result').locator('h1')).toHaveText(fill(en['result.title'], { matchday: md }))
    await expect(page.getByTestId('screen-home')).toHaveCount(0)
    await onlyPreMatchBefore(page, 'screen-matchday-result')
    await checkSummary(page)
    // a home match shows the attendance under the score, never above the seats
    const gate = page.getByTestId('result-attendance')
    if (await page.getByTestId('result-own').getAttribute('data-home') === String(clubId)) {
      await expect(gate).toBeVisible()
      expect(Number(await gate.getAttribute('data-attendance'))).toBeLessThanOrEqual(Number(await gate.getAttribute('data-capacity')))
    } else await expect(gate).toHaveCount(0)
  })

  test('UI-467: the report of the user\'s match opens on Summary with each goal\'s minute and assist, its four tabs inside the screen at the phone and the MatePad; a fixture of two other clubs on the round\'s results opens its own report', async () => {
    test.setTimeout(180_000)
    const score = (await page.getByTestId('result-own').getAttribute('data-score'))!
    await checkReport(page, score, 'own-result-only')
    await page.getByTestId('btn-result-continue').tap()
    const rows = page.getByTestId('round-league').getByTestId('round-fixture')
    await expect(rows).toHaveCount(10)
    for (let i = 0; i < 10; i++) await expect(rows.nth(i), `row ${i}: opens its report`).toHaveAttribute('data-report', 'true')
    const other = rows.nth(1)
    await expect(other).toHaveAttribute('data-own', 'false')
    const pair = [await other.getAttribute('data-home'), await other.getAttribute('data-away')]
    const otherScore = (await other.getAttribute('data-score'))!
    await other.getByTestId('btn-open-report').tap()
    await expect(page.getByTestId('screen-match-report').locator('h1')).toHaveText(fill(en['result.title'], { matchday: 1 }))
    const own = page.getByTestId('result-own')
    await expect(own).toHaveAttribute('data-score', otherScore, { timeout: 30_000 })
    expect([await own.getAttribute('data-home'), await own.getAttribute('data-away')]).toEqual(pair)
    await checkReport(page, otherScore, 'other-fixture')
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-round-results')).toBeVisible()
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('result-own')).toHaveAttribute('data-score', score)
  })

  test('UI-723: the report\'s Ratings list each side\'s starting eleven, then under a divider the substitutes in the order they came on, each change\'s arrows with its minute and the clone each replaced, inside the screen at the phone and the MatePad', async ({}, info) => {
    // the Summary's changes, by club in the order made, against the Ratings tab's lines
    const changes = await page.getByTestId('change-row').evaluateAll((els) => els.map((e) => {
      const d = (e as HTMLElement).dataset
      return {
        minute: Number(d.minute), plus: Number(d.plus), club: d.club ?? '',
        inName: (e.querySelector('[data-testid="change-in"]')?.textContent ?? '').trim(), outName: (e.querySelector('[data-testid="change-out"]')?.textContent ?? '').trim(),
      }
    }))
    expect(changes.length, 'the match has changes').toBeGreaterThan(0)
    await page.getByTestId('report-tab-ratings').tap()
    await expect(page.getByTestId('match-report')).toHaveAttribute('data-tab', 'ratings')
    for (const side of ['home', 'away'] as const) {
      const list = page.getByTestId(`ratings-${side}`)
      const club = (await list.getAttribute('data-club'))!
      const made = changes.filter((c) => c.club === club)
      const lines = await list.locator(':scope > li').evaluateAll((els) => els.map((e) => ({
        id: (e as HTMLElement).dataset.testid ?? '', starter: (e as HTMLElement).dataset.starter ?? '', slot: (e.firstElementChild?.querySelector('[aria-hidden="true"]')?.textContent ?? '').trim(),
        name: (e.querySelector('[data-testid="rating-name"]')?.textContent ?? '').trim(),
        replaced: (e.querySelector('[data-testid="rating-for"] span')?.textContent ?? '').trim(),
        marks: [...e.querySelectorAll<HTMLElement>('[data-testid="change-mark"]')].map((m) => ({ kind: m.dataset.kind, minute: Number(m.dataset.minute), plus: Number(m.dataset.plus) })),
      })))
      const starters = lines.slice(0, 11)
      for (const l of starters) expect(l.starter, `${side}: the first eleven lines are the starters`).toBe('true')
      expect(starters[0].slot, `${side}: the eleven in the formation's order, the goalkeeper first`).toBe('GK')
      for (const l of starters) expect(l.marks.filter((m) => m.kind === 'on'), `${side}: ${l.name} started`).toEqual([])
      if (made.length === 0) { expect(lines.length, `${side}: no change, no divider`).toBe(11); continue }
      expect(lines[11].id, `${side}: the divider after the eleven`).toBe(`ratings-subs-${side}`)
      const subs = lines.slice(12)
      expect(subs.map((l) => l.name), `${side}: the substitutes in the order they came on`).toEqual(made.map((c) => c.inName))
      for (const [i, c] of made.entries()) {
        expect(subs[i].starter).toBe('false')
        expect(subs[i].replaced, `${side}: ${c.inName} for ${c.outName}`).toBe(c.outName)
        expect(subs[i].marks, `${side}: ${c.inName}'s in arrow at ${c.minute}'`).toContainEqual({ kind: 'on', minute: c.minute, plus: c.plus })
        const out = lines.find((l) => l.name === c.outName && l.id !== `ratings-subs-${side}`)
        expect(out?.marks, `${side}: ${c.outName}'s out arrow at ${c.minute}'`).toContainEqual({ kind: 'off', minute: c.minute, plus: c.plus })
      }
    }
    // each line inside the screen and its row, its name whole, at the phone and the MatePad
    for (const [tag, size] of [['phone', PHONE.viewport], ['landscape', MATEPAD_LANDSCAPE.viewport], ['portrait', MATEPAD_PORTRAIT.viewport]] as const) {
      await page.setViewportSize(size)
      await page.waitForTimeout(300)
      const bad = await page.locator('[data-testid^="ratings-"] > li').evaluateAll((els) => els.flatMap((li) => {
        const box = li.getBoundingClientRect(), width = document.documentElement.clientWidth, out: string[] = []
        if (box.right > width + 0.5 || box.left < -0.5) out.push(`${li.textContent}: out of the screen`)
        for (const el of li.querySelectorAll<HTMLElement>('*')) {
          // a name's key is 44 px high and passes its line; its text is what stays inside
          const text = document.createRange()
          text.selectNodeContents(el)
          const r = (el.classList.contains('name-key') ? text : el).getBoundingClientRect()
          if (r.width === 0 || el.closest('.sr-only')) continue
          if (r.right > box.right + 0.5 || r.left < box.left - 0.5 || r.bottom > box.bottom + 0.5) out.push(`${li.textContent}: ${el.textContent} out of its line`)
        }
        for (const el of li.querySelectorAll<HTMLElement>('[data-testid="rating-name"], [data-testid="rating-for"]')) if (el.scrollWidth > el.clientWidth + 1) out.push(`${el.textContent} cut`)
        return out
      }))
      expect(bad, tag).toEqual([])
      await page.screenshot({ path: info.outputPath(`g140-ratings-${tag}.png`), fullPage: true })
    }
    await page.setViewportSize(PHONE.viewport)
    await page.getByTestId('report-tab-summary').tap()
  })

  test('UI-398: Continue on the summary opens the round\'s results, whose Back returns to the summary and whose Continue returns to the Home', async () => {
    const own = await page.getByTestId('result-own').getAttribute('data-score')
    await page.getByTestId('btn-result-continue').tap()
    await expect(page.getByTestId('screen-round-results').locator('h1')).toHaveText(fill(en['round.title'], { matchday: 1 }))
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('result-own')).toHaveAttribute('data-score', own!)
    await page.getByTestId('btn-result-continue').tap()
    await expect(page.getByTestId('screen-round-results')).toBeVisible()
    await page.getByTestId('btn-results-continue').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(page.getByTestId('home-phase')).toContainText(fill(en['phase.matchday'], { matchday: 2 }))
    await homeSettled(page, 60_000)
  })

  test('UI-394: a league match watched to its end opens the same summary, then the round\'s results', async () => {
    test.setTimeout(MATCH_MS * 2)
    await toPlay(page)
    const md = await matchdayOn(page)
    await goKey(page, 'play-matchday').tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    await goKey(page, 'watch').tap()
    await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
    const sheet = page.getByTestId('stop-sheet'), result = page.getByTestId('screen-matchday-result')
    const eight = page.frameLocator(FRAME).locator('#speed button[data-v="8"]')
    for (;;) {
      await expect(sheet.or(result).or(page.getByTestId('match-minute')).first()).toBeVisible({ timeout: MATCH_MS })
      if (await result.isVisible()) break
      if (await sheet.isVisible()) {
        await expect(sheet).toHaveAttribute('aria-busy', 'false')
        if (await sheet.getAttribute('data-waits') === 'true') {
          const bench = sheet.locator('[data-place="bench"]:enabled').first()
          if (await bench.count()) { await bench.tap(); await sheet.getByTestId('btn-substitute').tap() } else await sheet.getByTestId('btn-play-short').tap()
          await expect(sheet).toHaveAttribute('data-waits', 'false')
        }
        await resumeStop(sheet)
        continue
      }
      if (!(await eight.evaluate((b) => b.classList.contains('on')).catch(() => true))) await eight.tap({ timeout: 2_000 }).catch(() => {})
      await page.waitForTimeout(300)
    }
    await expect(result.locator('h1')).toHaveText(fill(en['result.title'], { matchday: md }))
    const score = await checkSummary(page)
    await page.getByTestId('btn-result-continue').tap()
    await expect(page.getByTestId('screen-round-results').locator('h1')).toHaveText(fill(en['round.title'], { matchday: md }))
    await expect(page.getByTestId('round-fixture').first()).toHaveAttribute('data-score', score)
    await page.getByTestId('btn-results-continue').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-395: the round\'s results list every fixture of the division\'s matchday, the user\'s first and marked, with the Table key, and hold no cup match; Continue leads to the Home of the cup day', async () => {
    test.setTimeout(MATCH_MS * 2)
    await toPlay(page)
    const md = await matchdayOn(page)
    expect(md, 'the user\'s continental group match follows matchday 3 on this seed').toBe(3)
    await resultOnly(page, 'play-matchday')
    const score = await checkSummary(page)
    await expect(page.getByTestId('result-cup')).toHaveCount(0)
    await page.getByTestId('btn-result-continue').tap()
    await expect(page.getByTestId('screen-round-results').locator('h1')).toHaveText(fill(en['round.title'], { matchday: md }))
    const rows = page.getByTestId('round-league').getByTestId('round-fixture')
    await expect(rows).toHaveCount(10)
    await expect(rows.first()).toHaveAttribute('data-own', 'true')
    await expect(rows.first()).toHaveAttribute('data-score', score)
    await expect(rows.first()).toHaveClass(/\bown-row\b/)
    await expect(rows.first()).toContainText(en['round.you'])
    await expect(page.locator('[data-testid="round-fixture"][data-own="true"]')).toHaveCount(1)
    const ids = await rows.evaluateAll((els) => els.flatMap((e) => [e.getAttribute('data-home'), e.getAttribute('data-away')]))
    expect(new Set(ids).size, 'each club of the division once').toBe(20)
    // no cup match is on the league matchday's results
    await expect(page.getByTestId('round-cups')).toHaveCount(0)
    await expect(page.getByTestId('cup-result')).toHaveCount(0)
    // the Table key opens Tables on his division; Back returns to the results
    await page.getByTestId('btn-round-table').tap()
    await expect(page.getByTestId('screen-league')).toBeVisible()
    await expect(page.locator(`[data-testid="table-row-${clubId}"]`)).toHaveAttribute('data-played', String(md))
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-round-results')).toBeVisible()
    await page.getByTestId('btn-results-continue').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(page.getByTestId('home-phase')).toContainText(en['phase.cup-day'])
  })

  test('UI-397: Simulate to a matchday two on ends on the results of the last match it played, a league match\'s or a cup match\'s, then the Home', async () => {
    test.setTimeout(900_000)
    await toPlay(page)
    let target = (await matchdayOn(page)) + 2
    const fixtures = page.getByTestId('league-fixtures')
    const stop = page.getByTestId('simulate-stop')
    for (let n = 0; n < 9; n++) {
      await page.getByTestId('tab-league').tap()
      // on a cup day Competitions opens on the cup; the fixtures are under Leagues
      await openSection(page, 'leagues')
      await page.getByTestId('tab-league-fixtures').tap()
      await expect(fixtures).toBeVisible()
      for (let m = Number(await fixtures.getAttribute('data-matchday')); m < target; m++) {
        await page.getByTestId('btn-matchday-next').tap()
        await expect(fixtures).toHaveAttribute('data-matchday', String(m + 1))
      }
      await page.getByTestId('btn-simulate-here').tap()
      await page.getByTestId('btn-simulate-matchday').tap()
      // a decision on the way stops the run too: it ends on the results of the last match it played, a league match's or a cup
      // match's
      const results = page.getByTestId('screen-round-results')
      const leagueRound = page.getByTestId('round-league'), cupRound = page.getByTestId('round-cups')
      await expect(results).toBeVisible({ timeout: 600_000 })
      await expect(page.locator('[data-testid="screen-matchday-result"], [data-testid="screen-cup-result"]')).toHaveCount(0)
      await expect(leagueRound.or(cupRound).first()).toBeVisible()
      const cup = await cupRound.isVisible()
      const played = cup ? 0 : Number(await leagueRound.getAttribute('data-matchday'))
      if (cup) {
        await expect(results.locator('h1')).toHaveText(en['round.cups'])
        await expect(page.getByTestId('round-fixture')).toHaveCount(0)
        const row = page.locator('[data-testid="cup-result"][data-own="true"]')
        await expect(row).toHaveCount(1)
        await row.getByTestId('btn-open-report').tap()
        await expect(page.getByTestId('screen-played-match')).toBeVisible()
        await checkSummary(page)
        await expect(page.getByTestId('result-attendance')).toHaveCount(0)
        await page.getByTestId('btn-back').tap()
        await expect(results).toBeVisible()
        await page.getByTestId('btn-results-continue').tap()
        await expect(page.getByTestId('screen-home')).toBeVisible()
        await expect(stop).toBeVisible()
        expect(await matchdayOn(page), 'the cup match played, Home on a matchday').toBeGreaterThan(0)
      } else {
        await expect(results.locator('h1')).toHaveText(fill(en['round.title'], { matchday: played }))
        const rows = page.getByTestId('round-fixture')
        await expect(rows).toHaveCount(10)
        await expect(rows.first()).toHaveAttribute('data-own', 'true')
        const row = page.locator('[data-testid="round-fixture"][data-own="true"]')
        await expect(row).toHaveCount(1)
        const ownHome = await row.getAttribute('data-home') === String(clubId)
        await row.getByTestId('btn-open-report').tap()
        await expect(page.getByTestId('screen-match-report')).toBeVisible()
        await checkSummary(page)
        await page.getByTestId('btn-back').tap()
        await expect(results).toBeVisible()
        await page.getByTestId('btn-results-continue').tap()
        await expect(page.getByTestId('screen-home')).toBeVisible()
        await expect(stop).toBeVisible()
        const phase = page.getByTestId('home-phase')
        if ((await phase.innerText()).includes(en['phase.cup-day'])) await expect(phase).toContainText(formatDate(cupDate(1, played)))
        else expect(await matchdayOn(page), 'the results are the last matchday played').toBe(played + 1)
        if (ownHome) {
          await page.getByTestId('btn-open-result').tap()
          await expect(page.getByTestId('screen-matchday-result')).toBeVisible()
          await expect(page.getByTestId('result-attendance')).toBeVisible()
          await page.getByTestId('btn-result-continue').tap()
          await expect(results).toBeVisible()
          await page.getByTestId('btn-results-continue').tap()
          await expect(page.getByTestId('screen-home')).toBeVisible()
        }
      }
      if (await stop.getAttribute('data-reason') === 'target-reached') break
      await answerDecisions(page)
      await homeSettled(page, 60_000)
      // a decision that waits on the target's own matchday stops the run there: no run is left to it, so the next goes one on
      const phase = await page.getByTestId('home-phase').innerText()
      if (!phase.includes(en['phase.cup-day']) && await matchdayOn(page) >= target) target = (await matchdayOn(page)) + 1
    }
    await expect(stop).toHaveAttribute('data-reason', 'target-reached')
    expect(await matchdayOn(page)).toBe(target)
  })

  test('UI-468: a match watched to its end opens its report on Summary, whose goals and assists, Statistics and Commentary are the page\'s at full time', async () => {
    test.setTimeout(MATCH_MS * 3)
    await answerDecisions(page)
    await toPlay(page)
    const md = await matchdayOn(page)
    await goKey(page, 'play-matchday').tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    await goKey(page, 'watch').tap()
    await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
    await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: 60_000 })
    const frame = await (await page.locator(FRAME).elementHandle())?.contentFrame()
    if (!frame) throw new Error('no match frame')
    // the page holds at full time, before the report takes its place (as match-marks.spec.ts holds it): the host opens the report once
    // the page says it waits at the last minute with the match ended, so until the hold is taken off it never says so but at a stop
    await frame.evaluate(`(() => { const post = HOST.post; HOST.__post = post; HOST.post = (msg) => post(msg && msg.fr === 'at' && msg.wait && !HOST.hold ? { ...msg, wait: false } : msg) })()`)
    const AT_END = 'HOST.end && tau >= T.total - 1e-3'
    const sheet = page.getByTestId('stop-sheet'), result = page.getByTestId('screen-matchday-result')
    const eight = page.frameLocator(FRAME).locator('#speed button[data-v="8"]')
    for (;;) {
      if (await frame.evaluate(AT_END)) break
      expect(await result.isVisible(), 'the page held at full time').toBe(false)
      if (await sheet.isVisible()) {
        await expect(sheet).toHaveAttribute('aria-busy', 'false')
        if (await sheet.getAttribute('data-waits') === 'true') {
          const bench = sheet.locator('[data-place="bench"]:enabled').first()
          if (await bench.count()) { await bench.tap(); await sheet.getByTestId('btn-substitute').tap() } else await sheet.getByTestId('btn-play-short').tap()
          await expect(sheet).toHaveAttribute('data-waits', 'false')
        }
        await resumeStop(sheet)
        continue
      }
      if (!(await eight.evaluate((b) => b.classList.contains('on')).catch(() => true))) await eight.tap({ timeout: 2_000 }).catch(() => {})
      await frame.evaluate(`if (!(${AT_END}) && !playing) document.getElementById('play').click()`)
      await page.waitForTimeout(300)
    }
    // the page at full time: its statistics (its Statistics tab) and its commentary, kick-off first
    const squash = (s: string) => s.replace(/\s+/g, '')
    const pageStats = (await frame.evaluate(`(() => { sayTab(true); renderStats(); return [...document.querySelectorAll('#statList li')].map((li) => [li.dataset.k, li.querySelector('.v.h').textContent, li.querySelector('.v.a').textContent]) })()`) as string[][])
      .map(([k, h, a]) => [k, squash(h), squash(a)])
    const pageLines = (await frame.evaluate(`[...document.querySelectorAll('#list li')].reverse().map((li) => [li.querySelector('.m').textContent, li.querySelector('.t').textContent])`) as string[][])
      .map(([m, t]) => [squash(m), t.replace(/\s+/g, ' ').trim()])
    // each goal as the page's marks read it: the scorer the shooter, else the clone, the assist the maker when not the scorer
    const pageGoals = (await frame.evaluate(`(() => {
      const nm = (x) => (x ? m.apps[x[0]][x[1]][mode] : null), key = (x) => x[0] * 100 + x[1], out = [];
      for (const r of m.rows) for (const a of r.acts) if (a.k === 'goal' || a.k === 'own-goal') {
        const by = a.k === 'goal' ? (a.sh || a.a) : null, og = a.k === 'own-goal' && a.og ? a.og : null;
        out.push({ minute: r.t, plus: r.p || 0, scorer: nm(by || og), assist: by && a.x && key(a.x) !== key(by) ? nm(a.x) : null });
      }
      return out;
    })()`) as { minute: number; plus: number; scorer: string | null; assist: string | null }[])
      .map((g) => ({ ...g, scorer: g.scorer ?? en['result.own-goal'] }))
    // the match the page held at its end: the date's league match
    const held = (await frame.evaluate('m.title') as string).match(/^\d+-(-?\d+)-(\d+)$/)
    if (!held) throw new Error('no match title on the page')
    await frame.evaluate(`(() => { sayTab(false); HOST.post = HOST.__post; HOST.at = null })()`)
    await expect(result).toBeVisible({ timeout: 60_000 })
    await expect(result.locator('h1')).toHaveText(fill(en['result.title'], { matchday: md }))
    await expect(page.getByTestId('match-report')).toHaveAttribute('data-tab', 'summary', { timeout: 30_000 })
    const score = (await page.getByTestId('result-own').getAttribute('data-score'))!
    await checkReport(page, score, 'own-watched')
    const report = page.getByTestId('match-report')
    await expect(report).toHaveAttribute('data-competition', held[1])
    await expect(report).toHaveAttribute('data-fixture', held[2])
    const goals = (await summaryGoals(page, pageGoals.length)).map(({ minute, plus, scorer, assist }) => ({ minute, plus, scorer, assist }))
    expect(goals, 'the Summary\'s goals and assists are the page\'s').toEqual(pageGoals)
    const shown = await reportShown(page)
    expect(shown.stats, 'the page\'s statistics at full time').toEqual(pageStats)
    expect(shown.lines, 'the page\'s commentary at full time').toEqual(pageLines)
  })
})
