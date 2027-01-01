// What the screens show is right and named (specs UI-268…UI-273): six displays at 360×780. One career on seed e2e-1 on the phone
// (360×780 at DPR 3, an Android browser, touch) from the season-1 draft through summer window day 2 to matchday 1, followed on the
// chronicle to its result, then Tables › Cups: no fit shirt where no slot is judged (UI-271), the date of page 100 once, in its
// header (UI-268), clubs named on Transfers (UI-273), the game's position codes in the chronicle's line-ups (UI-270), one line per
// scorer and no empty Injuries (UI-272), a cup's own progress (UI-269).
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

import { expect, test, type Locator, type Page } from '@playwright/test'

import { SLOTS } from '@football-reborn/engine'
import { en } from '../src/i18n/en.ts'
import { formatDate, formatStamp, summerDayDate } from '../src/i18n/t.ts'
import { bootReady, goKey, homeSettled, newCareer, nextWindowDay, openSection, openTransfers, pickCompetition, resumeStop, throughSummary, transfersToHome } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const MATCH_MS = 180_000
const ANDROID = {
  viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
}
const FRAME = '[data-testid="match-frame"]'
const CODES = new Set<string>(SLOTS)
/** The name of every fictional club of the runtime pack, as Tables prints it under Clones. */
const CLUB_NAMES: string[] = (() => {
  const pack = JSON.parse(gunzipSync(readFileSync(new URL('../../build/runtime-pack.json.gz', import.meta.url))).toString('utf8'))
  return (pack.fictionalClubs as { name: string }[]).map((c) => c.name)
})()
const WEEKDAYS = Array.from({ length: 7 }, (_, i) => en[`weekday.${i}` as 'weekday.0'])
const MONTHS = Array.from({ length: 12 }, (_, i) => en[`month.${i}` as 'month.0'])
/** A written date, as `Sunday 14 June`, in any case. */
const DATE = new RegExp(`\\b(${WEEKDAYS.join('|')}) \\d{1,2} (${MONTHS.join('|')})\\b`, 'i')

/** Page 100's rows as its reader gives them, all written. */
async function pageRows(p: Page, testId = 'tt-100'): Promise<{ key: string | null; text: string }[]> {
  if (testId === 'tt-100') await p.getByTestId('tt-100').getByTestId('tt-scroll').tap()
  return p.getByTestId(testId).locator('.sr-only p').evaluateAll((els) => els.map((e) => ({ key: e.getAttribute('data-row'), text: e.textContent ?? '' })))
}

/** No row of `rows` draws a fit shirt, and each names a main position by the game's code. */
async function noShirt(rows: Locator): Promise<void> {
  await expect(rows.first()).toBeVisible()
  const cells = rows.getByTestId('row-position')
  expect(await cells.count()).toBeGreaterThan(0)
  await expect(cells.locator('.role-shirt')).toHaveCount(0)
  for (const text of await cells.locator('[aria-hidden="true"]').allInnerTexts()) expect(CODES.has(text.trim()), text).toBe(true)
}

test.describe('what the screens show is right and named, on an Android phone at 360×780', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...ANDROID, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await p.goto(`/?seed=${SEED}&pace=40`)
    await bootReady(p)
    await newCareer(p)
    await p.locator('[data-testid^="row-coach-"]').first().tap()
    await p.getByTestId('btn-choose-coach').tap()
    await expect(p.getByTestId('input-first-name')).not.toHaveValue('')
    await p.getByTestId('btn-draw-world').tap()
    await p.getByTestId('btn-tt-continue').tap()
    await p.getByTestId('btn-draw-all').tap()
    await expect(p.locator('[data-testid^="row-club-"][aria-pressed="true"]')).toHaveCount(1)
    await p.getByTestId('btn-start-career').tap()
    await expect(p.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-271: no row of the draft, of Market › Search or of Finances › Contracts draws a fit shirt, each names the main position by the game\'s code; the lineup\'s starters keep the shirt of their fit', async () => {
    await p.getByTestId('btn-play-draft').tap()
    await noShirt(p.locator('[data-testid="draft-rows"] > li'))
    await p.getByTestId('btn-auto-complete').tap()
    await expect(p.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await noShirt(p.getByTestId('market-list').locator('[data-testid^="row-clone-"]'))
    await p.getByTestId('tab-market-finances').tap()
    await expect(p.getByTestId('finances-wage-room')).toBeVisible()
    await noShirt(p.getByTestId('contract-row'))
    await p.getByTestId('tab-squad').tap()
    await expect(p.getByTestId('lineup')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    const starters = p.locator('[data-testid="lineup-list"] li[data-section="starter"] [data-testid="row-position"]')
    await expect(starters).toHaveCount(11)
    await expect(starters.locator('.role-shirt')).toHaveCount(11)
    await p.getByTestId('tab-home').tap()
  })

  test('UI-268: on summer window day 2, page 100\'s header reads the game\'s date, the one the facts\' phase line names, and page 100 holds no other date line', async () => {
    await homeSettled(p, 60_000)
    await nextWindowDay(p)
    await expect(p.getByTestId('home-phase')).toContainText(en['phase.summer-window'].replace('{day}', '2'), { timeout: 60_000 })
    const day2 = summerDayDate(1, 2)
    await expect(p.getByTestId('home-phase')).toContainText(formatDate(day2))
    const [head, ...rest] = await pageRows(p)
    expect(head.text.endsWith(formatStamp(day2)), head.text).toBe(true)
    // a date line wraps over rows, so the rows after the header are read as one text
    expect(rest.filter((r) => r.key?.startsWith('dateline')).map((r) => r.text)).toEqual([])
    expect(rest.map((r) => r.text).join(' ').match(DATE)?.[0] ?? null).toBeNull()
  })

  test('UI-273: Transfers names each deal\'s club by its name as Tables prints it, whole, a deal longer than its row going on to the next row between its words; no row holds a three-letter club code', async () => {
    // the whole window's deals, read on matchday 1
    for (;;) {
      await homeSettled(p, 60_000)
      if (await goKey(p, 'play-matchday').isVisible()) break
      await nextWindowDay(p)
    }
    await openTransfers(p)
    await expect(p.getByTestId('screen-transfers')).toBeVisible()
    const deals = (await pageRows(p, 'tt-120')).filter((r) => r.key?.startsWith('deal:'))
    const rows = deals.filter((r) => !/:\d+$/.test(r.key!.slice(5)))
    expect(rows.length).toBeGreaterThan(5)
    expect(deals.map((r) => r.text).filter((t) => /\b(to|for|by|of|with|at|join) [A-Z]{3}\b/.test(t))).toEqual([])
    // a deal's rows after its first carry the rest of its line, the club's name whole
    const rest = (key: string) => deals.filter((r) => r.key !== key && r.key!.replace(/:\d+$/, '') === key).map((r) => r.text.trim())
    const purchases = rows.map((r) => ({ m: r.text.match(/^\S+ \S+ to (.+?) +−?₵\d+(?:\.\d)?[Mk]$/), key: r.key! }))
      .filter((x) => x.m !== null).map((x) => [x.m![1], ...rest(x.key)].join(' '))
    expect(purchases.length).toBeGreaterThan(0)
    expect(purchases.filter((club) => !CLUB_NAMES.includes(club))).toEqual([])
    expect(deals.map((r) => r.text).filter((t) => t.includes('…'))).toEqual([])
    await transfersToHome(p)
    await expect(p.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-270: the chronicle of matchday 1: every position code in the two line-ups is one of the game\'s slot codes, the codes Squad\'s lineup prints', async () => {
    await goKey(p, 'play-matchday').tap()
    await expect(p.getByTestId('screen-pre-match')).toBeVisible()
    await goKey(p, 'watch').tap()
    await expect(p.getByTestId('screen-match-chronicle')).toBeVisible()
    const codes = p.frameLocator(FRAME).locator('#xi0 .ro, #xi1 .ro')
    await expect.poll(() => codes.count(), { timeout: 60_000 }).toBeGreaterThanOrEqual(22)
    const texts = (await codes.allTextContents()).map((s) => s.trim())
    expect(texts.filter((c) => !CODES.has(c))).toEqual([])
  })

  test('UI-272: the result screen of matchday 1 lists each scorer on one line, the minute of each of his goals after the name, the goals adding up to the side\'s goals; with no injury it has no Injuries section', async () => {
    test.setTimeout(MATCH_MS + 60_000)
    const sheet = p.getByTestId('stop-sheet'), result = p.getByTestId('screen-matchday-result')
    const eight = p.frameLocator(FRAME).locator('#speed button[data-v="8"]')
    for (;;) {
      await expect(sheet.or(result).or(p.getByTestId('match-minute')).first()).toBeVisible({ timeout: MATCH_MS })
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
      await p.waitForTimeout(300)
    }
    const [home, away] = (await p.getByTestId('result-score').innerText()).split(/\D+/).filter(Boolean).map(Number)
    for (const [side, goals] of [['home', home], ['away', away]] as const) {
      const lines = p.getByTestId(`scorers-${side}`).getByTestId('scorer')
      const names = await lines.evaluateAll((els) => els.map((e) => (e.querySelector('[data-testid="scorer-name"]') ?? e).textContent!.trim()))
      expect(new Set(names).size, `${side}: ${names.join(', ')}`).toBe(names.length)
      const counts = await lines.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-goals') ?? '1')))
      expect(counts.reduce((a, b) => a + b, 0), side).toBe(goals)
      // the minute of each of his goals, "19', 39'", never a count
      for (const [i, n] of counts.entries()) {
        const text = await lines.nth(i).getByTestId('scorer-minutes').innerText()
        expect(text.split(', ').filter((x) => /^\d+(\+\d+)?'$/.test(x)).length, `${side}: ${text}`).toBe(n)
      }
    }
    if (await p.locator('[data-testid^="injury-"]').count() === 0) await expect(p.getByTestId('result-injuries')).toHaveCount(0)
  })

  test('UI-269: Competitions › National and International cups after matchday 1: no line under the cup\'s name counts the league\'s matchdays; on the group step the pager names the step and each group date\'s line its date, so no date shows twice', async () => {
    await throughSummary(p)   // the summary's Continue opens the round's results, whose Continue returns to Home
    await p.getByTestId('tab-league').tap()
    // Calix Victorum under International cups, the league cups under National cups
    for (const [section, key] of [['international', 'cup-continental-0'], ['national', 'cup-league-0']] as const) {
      await openSection(p, section)
      await pickCompetition(p, key)
      await expect(p.getByTestId('league-cups')).toBeVisible()
      const progress = p.getByTestId('league-progress')
      if (await progress.count()) await expect(progress).not.toContainText(en['league.progress'].split(' {played}')[0])
    }
    await openSection(p, 'international')
    await pickCompetition(p, 'cup-continental-0')
    await p.getByTestId('tab-cup-fixtures').tap()
    for (let n = 0; n < 3 && await p.getByTestId('league-cups').getAttribute('data-step') !== 'group'; n++) await p.getByTestId('btn-cup-previous').tap()
    await expect(p.getByTestId('league-cups')).toHaveAttribute('data-step', 'group')
    const dates = [await p.getByTestId('cup-step').innerText(), ...await p.getByTestId('cup-group-A').locator('h4').allInnerTexts()]
      .map((s) => s.match(DATE)?.[0].toLowerCase()).filter((d) => d !== undefined)
    expect(dates.length).toBe(6)
    expect(new Set(dates).size).toBe(dates.length)
  })
})
