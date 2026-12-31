// The sixth tab moves the game forward (specs/game-ui-nav.tsv UI-197, UI-199): from Squad it plays the matchday under Home's guards
// and shows Home with the result; the Almanac opens from Home's head and Back returns to Home. UI-198 (a reply waiting opens Home
// at the decisions block) runs on the countered renewal of newspaper.spec.ts. UI-217…UI-219: Home has no key of its own for the
// action and no empty band over the tabs; Simulate to… sits in Home's Next row, and Tables › Fixtures has Simulate to here on the
// user's later matchdays. Seed e2e-1, 390×844.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { answerDecisions, goKey, homeAfter, homeSettled, openCompetitions, openSection, playMatchday, throughSummary, toNewCareer } from './flow.ts'
import { expectWithinP6, measureTap, throttle } from './p6.ts'

const MATCH_MS = 180_000

test.describe.serial('the Continue tab', () => {
  let page: Page

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    page = await browser.newPage()
    await toNewCareer(page, 'e2e-1')
    await page.getByTestId('btn-start-career').tap()
    await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
    await page.getByTestId('btn-auto-complete').tap()
    await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  })
  test.afterAll(async () => { await page.close() })

  test('UI-199: the Almanac opens from Home\'s head, Back returns to Home, and the sixth tab is no longer More', async () => {
    await expect(page.getByTestId('tab-more')).toHaveCount(0)
    await page.getByTestId('btn-open-almanac').tap()
    await expect(page.getByTestId('screen-almanac')).toBeVisible()
    await expect(page.locator('[data-testid^="legend-row-"]').first()).toBeVisible()
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-922: at 360 px each label of the bottom bar stands on one line inside its key, with every word the sixth tab can show', async ({}, info) => {
    await page.setViewportSize({ width: 360, height: 780 })
    const words = (['continue', 'next-day', 'play', 'match', 'draft'] as const).map((k) => en[`tab.${k}`])
    /** For each tab: the room in px between its text and its key on each side, and the lines the text takes. */
    const measured = await page.locator('nav.tabs').evaluate((nav, list) => {
      const room = (tab: Element) => {
        const range = document.createRange(), key = tab.getBoundingClientRect()
        range.selectNodeContents(tab.querySelector('.t-label')!)
        const box = range.getBoundingClientRect()
        return { word: range.toString(), left: box.left - key.left, right: key.right - box.right, lines: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size }
      }
      const go = nav.querySelector('.tab-go')!, label = go.querySelector('.t-label')!.firstChild as Text, was = label.data
      const out = [...nav.querySelectorAll('.tab:not(.tab-go)')].map(room)
      for (const w of list) { label.data = w; out.push(room(go)) }
      label.data = was
      return out
    }, words)
    expect(measured).toHaveLength(5 + words.length)
    if (process.env.G167_SHOTS) await page.screenshot({ path: `${process.env.G167_SHOTS}/tabs-360.png` })
    info.annotations.push({ type: 'room', description: JSON.stringify(measured) })
    await page.setViewportSize({ width: 390, height: 844 })
    for (const m of measured) {
      expect(m.lines, m.word).toBe(1)
      expect(Math.min(m.left, m.right), m.word).toBeGreaterThanOrEqual(2)
    }
  })

  test('UI-197: from Squad the sixth tab passes the window days, then plays the matchday and shows Home with its result', async () => {
    test.setTimeout(600_000)
    const go = page.getByTestId('tab-continue')
    await page.getByTestId('tab-squad').tap()
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    await expect(go).toHaveAttribute('data-action', 'advance-window-day')
    await expect(go).toHaveText(en['tab.next-day'])
    const before = await page.getByTestId('tab-continue').getAttribute('title')
    expect(before).toBe(en['home.advance-window-day'])
    // the tab from Squad: Home opens and the window day passes
    await go.tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(page.getByTestId('home-phase')).toContainText('day 2 of', { timeout: 60_000 })
    for (let n = 0; n < 40; n++) {
      await homeSettled(page, 60_000)
      const action = await go.getAttribute('data-action')
      if (action === 'play-matchday') break
      await go.tap()
      // on a friendly day the tab opens the friendly's pre-match, whose Result only plays it; then its summary and the day's
      // friendlies, whose Continue returns to Home
      if (action === 'play-friendly') {
        await expect(page.getByTestId('screen-pre-match')).toBeVisible()
        await page.getByTestId('btn-result-only').tap()
        await throughSummary(page)
        await expect(go).toHaveAttribute('data-action', 'advance-window-day', { timeout: 60_000 })
      }
    }
    await expect(go).toHaveAttribute('data-action', 'play-matchday')
    await expect(go).toHaveText(en['tab.play'])
    // on this seed the lineup the draft left is legal; a lineup that is not would hold the tab
    await expect(go).toHaveAttribute('data-hold', '')
    const md = Number((await page.getByTestId('home-phase').innerText()).match(/Matchday (\d+)/)![1])
    await page.getByTestId('tab-squad').tap()
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    // the tab opens the user's pre-match, whose Result only plays the matchday; it opens the match's summary, whose Continue opens
    // the round's results, whose Continue returns to Home
    await go.tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    await page.getByTestId('btn-result-only').tap()
    await expect(page.getByTestId('screen-matchday-result')).toBeVisible({ timeout: MATCH_MS })
    await throughSummary(page)
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(page.getByTestId('home-phase')).toContainText(`Matchday ${md + 1}`, { timeout: MATCH_MS })
    // the news leads with the result, and its Result key opens the matchday just played
    await page.getByTestId('btn-open-result').tap()
    await expect(page.getByTestId('screen-matchday-result')).toBeVisible()
    await expect(page.getByTestId('result-own')).toBeVisible({ timeout: MATCH_MS })
    await expect(page.getByTestId('screen-matchday-result')).toContainText(String(md))
  })

  test('UI-217: Home has no key of its own for the phase\'s action and no empty band over the tabs; from Home the sixth tab plays the matchday', async () => {
    test.setTimeout(MATCH_MS * 2)
    // UI-197 left the result screen open; its Continue opens the round's results, whose Continue returns to Home
    await throughSummary(page)
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await homeSettled(page, 60_000)
    for (const id of ['btn-play-matchday', 'btn-advance-window-day', 'btn-continue']) await expect(page.getByTestId(id)).toHaveCount(0)
    // the foot holds the tabs alone
    const foot = page.locator('[data-screen-foot]')
    await expect(foot.locator('.btn')).toHaveCount(0)
    const [band, tabs] = [(await foot.boundingBox())!, (await foot.locator('nav.tabs').boundingBox())!]
    expect(Math.abs(band.y - tabs.y)).toBeLessThanOrEqual(1)
    expect(Math.abs(band.height - tabs.height)).toBeLessThanOrEqual(1)
    // Simulate to… sits in the Next row; Home has no Follow match
    await expect(page.getByTestId('home-next-keys').getByTestId('btn-simulate')).toBeVisible()
    await expect(page.getByTestId('btn-follow-match')).toHaveCount(0)
    const go = goKey(page, 'play-matchday')
    await expect(go).toHaveAttribute('data-hold', '')
    const md = Number((await page.getByTestId('home-phase').innerText()).match(/Matchday (\d+)/)![1])
    await playMatchday(page)
    await expect(page.getByTestId('home-phase')).toContainText(`Matchday ${md + 1}`, { timeout: MATCH_MS })
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-218: Simulate to… in Home\'s Next row opens the Simulate sheet on its four switches and two targets within the P6 budgets, and Close leaves the day as it was', async ({}, info) => {
    await homeSettled(page, 60_000)
    const phase = await page.getByTestId('home-phase').innerText()
    await throttle(page)
    const timing = await measureTap(page, info, 'Simulate to… on Home', page.getByTestId('home-next-keys').getByTestId('btn-simulate'), '[data-testid="dialog-simulate"]')
    await throttle(page, 1)
    for (const part of ['lineup', 'captains', 'tactics', 'talks'] as const) {
      const sw = page.getByTestId(`switch-simulate-${part}`)
      await expect(sw).toBeVisible()
      await expect(page.getByTestId(`simulate-part-${part}`)).toContainText(en[`simulate.part.${part}`])
      await expect(sw).toHaveText(/^(On|Off)$/)
    }
    for (const target of ['next-window', 'season-end']) await expect(page.getByTestId(`btn-simulate-${target}`)).toBeVisible()
    await expect(page.getByTestId('btn-simulate-next-decision')).toHaveCount(0)
    await expect(page.getByTestId('btn-simulate-matchday')).toHaveCount(0)
    await expect(page.getByTestId('btn-simulate-next-window')).toBeFocused()
    const [lastSwitch, firstTarget] = [(await page.getByTestId('switch-simulate-talks').boundingBox())!, (await page.getByTestId('btn-simulate-next-window').boundingBox())!]
    expect(firstTarget.y).toBeGreaterThan(lastSwitch.y + lastSwitch.height - 0.5)
    await page.getByTestId('btn-simulate-close').tap()
    await expect(page.getByTestId('dialog-simulate')).toHaveCount(0)
    await expect(page.getByTestId('home-phase')).toHaveText(phase)
    expectWithinP6(timing)
  })

  test('UI-219: Tables › Fixtures offers Simulate to here on the user\'s later matchdays; on matchday N it opens Simulate to with Matchday N first, which stops with N next to play', async ({}, info) => {
    test.setTimeout(900_000)
    await homeSettled(page, 60_000)
    const next = Number((await page.getByTestId('home-phase').innerText()).match(/Matchday (\d+)/)![1])
    const target = next + 2
    const fixtures = page.getByTestId('league-fixtures')
    const here = page.getByTestId('btn-simulate-here')
    /** Tables › Fixtures on the user's division, stepped from the matchday to play to `md`. */
    const toFixtures = async (md: number) => {
      await page.getByTestId('tab-league').tap()
      // on a cup day Competitions opens on the cup; the fixtures are under Leagues
      await openSection(page, 'leagues')
      await page.getByTestId('tab-league-fixtures').tap()
      await expect(fixtures).toBeVisible()
      const now = Number(await fixtures.getAttribute('data-matchday'))
      for (let m = now; m < md; m++) { await page.getByTestId('btn-matchday-next').tap(); await expect(fixtures).toHaveAttribute('data-matchday', String(m + 1)) }
    }
    await toFixtures(next)
    // the matchday to play has no key; the next one has
    await expect(fixtures).toHaveAttribute('data-matchday', String(next))
    await expect(here).toHaveCount(0)
    await toFixtures(target)
    await expect(here).toHaveAttribute('data-matchday', String(target))
    // another division's matchday has none
    const sheet = await openCompetitions(page)
    await sheet.locator('[data-testid^="pick-division-"][data-own="false"]').first().tap()
    await expect(sheet).toBeHidden()
    await expect(here).toHaveCount(0)
    const ownSheet = await openCompetitions(page)
    await ownSheet.locator('[data-testid^="pick-division-"][data-own="true"]').tap()
    await expect(ownSheet).toBeHidden()
    await toFixtures(target)
    await expect(here).toHaveAttribute('data-matchday', String(target))
    await throttle(page)
    const timing = await measureTap(page, info, 'Simulate to here', here, '[data-testid="dialog-simulate"]')
    await throttle(page, 1)
    const first = page.getByTestId('dialog-simulate').locator('[data-testid^="btn-simulate-"]:not([data-testid="btn-simulate-close"])').first()
    await expect(first).toHaveAttribute('data-testid', 'btn-simulate-matchday')
    await expect(first).toHaveAttribute('data-matchday', String(target))
    await expect(first).toContainText(`Matchday ${target} · `)
    await expect(first).toBeFocused()
    for (const t of ['next-window', 'season-end']) await expect(page.getByTestId(`btn-simulate-${t}`)).toBeVisible()
    await expect(page.getByTestId('btn-simulate-next-decision')).toHaveCount(0)
    expectWithinP6(timing)
    await first.tap()
    // the run shows on Home; a decision on the way stops it as it stops every target, and the key runs it on once answered
    await expect(page.getByTestId('screen-home')).toBeVisible()
    const stop = page.getByTestId('simulate-stop')
    for (let n = 0; n < 5; n++) {
      // the run ends on its last match's round results, whose Continue returns to Home
      await homeAfter(page, 600_000)
      await expect(stop).toBeVisible()
      if (await stop.getAttribute('data-reason') === 'target-reached') break
      await answerDecisions(page)
      await homeSettled(page, 60_000)
      await toFixtures(target)
      await here.tap()
      await page.getByTestId('btn-simulate-matchday').tap()
    }
    await expect(stop).toHaveAttribute('data-reason', 'target-reached')
    await expect(page.getByTestId('home-phase')).toContainText(`Matchday ${target}`)
    // the matchdays before N are played, N is not
    await page.getByTestId('tab-league').tap()
    await expect(page.getByTestId('tables-division')).toHaveAttribute('data-current', 'true')
    const rows = page.locator('[data-testid^="table-row-"]')
    await expect(rows).toHaveCount(20)
    for (const played of await rows.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-played'))))) expect(played).toBe(target - 1)
    await page.getByTestId('tab-league-fixtures').tap()
    await expect(fixtures).toHaveAttribute('data-matchday', String(target))
    await expect(here).toHaveCount(0)
  })
})
