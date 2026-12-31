// A career without a club (specs/game-ui-no-club.tsv UI-120…UI-122, UI-183; WM-134, WM-135). The career comes from
// game/e2e/prepared-saves.ts at 390×844: its club is last of Mare Nostrum's Liga Secunda with every match lost by matchday 25 or
// so, so it finishes in the exit places whatever the engine's results, and season 2 opens with the user sacked and 3 job offers.
// The tabs that act for a club say so; the offers are declined, a matchday is played without a club and the winter window brings 3
// new offers; the first is accepted and the next matchday is the new club's.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { answerDecisions, expectGoHold, goKey, homeAfter, homeSettled, nextWindowDay, playMatchday, resumeSave, runStarted, setSimulateSwitches } from './flow.ts'
import { expectWithinP6, measureTap, throttle, type Timing } from './p6.ts'
import { leavingSave } from './prepared-saves.ts'
import { newChosenContext } from './context.ts'

const MATCH_MS = 180_000
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

let page: Page
let clubId = 0

async function simulate(p: Page, target: 'next-window' | 'season-end'): Promise<void> {
  await p.getByTestId('btn-simulate').tap()
  await expect(p.getByTestId('dialog-simulate')).toBeVisible()
  // Season end hands everything to the manager; Next window keeps the talks off so a bid stops the run
  if (await p.getByTestId('switch-simulate-talks').count()) {
    await setSimulateSwitches(p, target === 'season-end'
      ? { lineup: true, captains: true, tactics: true, talks: true }
      : { talks: false })
  }
  await p.getByTestId(`btn-simulate-${target}`).tap()
  await runStarted(p)
}

const offers = (p: Page) => p.locator('[data-testid="decision"][data-kind="job-offer"]')

/** The 3 offers on the Home: each names its club's division, budget and squad stars (P7), the clubs drawn by the manager's
 *  reputation (WM-135). */
async function checkOffers(p: Page): Promise<void> {
  await expect(offers(p)).toHaveCount(3)
  for (const offer of await offers(p).all()) {
    const facts = offer.getByTestId('offer-facts')
    await expect(facts).toContainText(/^Liga (Prima|Secunda) .+ · budget −?₵\d+(\.\d)?[Mk] · squad \d\.\d$/)
    const stars = Number(await facts.getAttribute('data-stars'))
    expect(stars).toBeGreaterThanOrEqual(0.5)
    expect(stars).toBeLessThanOrEqual(7)
  }
}

/** Window days until Play matchday shows. */
async function toMatchday(p: Page): Promise<void> {
  for (let n = 0; n < 40; n++) {
    await homeSettled(p, 120_000)
    if (await goKey(p, 'play-matchday').isVisible()) return
    await nextWindowDay(p)
  }
  throw new Error('no matchday after 40 window days')
}

test.describe('a career without a club: sacked, offers declined, a matchday played, an offer accepted', () => {
  test.describe.configure({ mode: 'serial' })
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(900_000)
    const save = await leavingSave()
    const context = await newChosenContext(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    page = await context.newPage()
    await resumeSave(page, save)
    clubId = save.clubId
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-120: a club that finishes in the Liga Secunda\'s exit places leaves the user sacked in season 2 with 3 offers above the newspaper', async () => {
    test.setTimeout(1_500_000)
    // season 1 to the summary, each decision answered the plain way
    for (let n = 0; n < 60; n++) {
      await homeAfter(page, 900_000, '[data-testid="screen-season-complete"]')
      if (await page.getByTestId('screen-season-complete').isVisible()) break
      await answerDecisions(page)
      if (await goKey(page, 'continue').isVisible()) break
      await simulate(page, 'season-end')
    }
    await expect(page.getByTestId('screen-season-complete')).toBeVisible()
    await expect(page.getByTestId('mark-leaves')).toHaveCount(3)
    const own = page.locator('[data-testid^="table-row-"][data-own="true"]')
    await expect(own).toHaveAttribute('data-testid', `table-row-${clubId}`)
    const rows = await page.locator('[data-testid^="table-row-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))
    expect(rows.indexOf(`table-row-${clubId}`), 'the user\'s club finishes in the exit places').toBeGreaterThanOrEqual(17)
    await page.getByTestId('btn-season-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    // Continue, the youth draft and the rollover
    for (let n = 0; n < 60; n++) {
      await homeAfter(page, 600_000)
      if (await goKey(page, 'advance-window-day').isVisible()) break
      if (await page.getByTestId('btn-auto-youth').isVisible()) { await page.getByTestId('btn-auto-youth').tap(); continue }
      await answerDecisions(page)
      if (await goKey(page, 'continue').isVisible()) await goKey(page, 'continue').tap()
      else await simulate(page, 'next-window')
    }
    await expect(page.getByTestId('home-phase')).toContainText('Season 2')
    await expect(page.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
    await expect(page.getByTestId('home-club')).toHaveText(en['home.no-club'])
    await checkOffers(page)
    // the offers come before the newspaper, and the pacing waits on them
    const side = (await page.getByTestId('home-side').boundingBox())!
    const news = (await page.getByTestId('tt-100').boundingBox())!
    expect(side.y).toBeLessThan(news.y)
    await expectGoHold(page, 'advance-window-day', 'decisions')
    await expect(page.getByTestId('btn-simulate')).toBeDisabled()
  })

  test('UI-183: without a club Squad, Tactics and Market show the no-club panel with the tab bar, See the offers returns to the Home, and the Home has no Follow the match', async () => {
    for (const tab of ['squad', 'tactics', 'market'] as const) {
      await page.getByTestId(`tab-${tab}`).tap()
      await expect(page.getByTestId(`screen-${tab}`)).toBeVisible()
      await expect(page.getByTestId('no-club')).toBeVisible()
      await expect(page.getByTestId(`tab-${tab}`)).toHaveAttribute('aria-current', 'page')
      await page.getByTestId('btn-no-club-offers').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await expect(offers(page)).toHaveCount(3)
    }
    await expect(page.getByTestId('btn-follow-match')).toHaveCount(0)
    // an offer's club opens its squad, and Back returns to the offers
    const offer = offers(page).first()
    const club = page.getByTestId(`btn-offer-club-${await offer.getAttribute('data-club')}`)
    expect((await club.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    const name = (await club.textContent())!
    await club.tap()
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    await expect(page.getByTestId('screen-squad')).toContainText(name, { ignoreCase: true })
    await expect(page.getByTestId('no-club')).toHaveCount(0)
    await expect(page.getByTestId('squad-count')).toHaveText(/^\D*[1-9]\d/)   // ten clones or more
    await page.getByTestId('btn-back').tap()
    await expect(offers(page)).toHaveCount(3)
  })

  test('P6: the club tabs without a club answer within 100 ms and show within 200 ms at 4× CPU throttling, at 390 px and on the tablet', async ({}, info) => {
    test.info().annotations.push({ type: 'cpu-throttle', description: '4' })
    const timings: Timing[] = []
    for (const size of [{ width: 390, height: 844 }, { width: 1200, height: 790 }]) {
      await page.setViewportSize(size)
      await throttle(page)
      const tap = async (name: string, target: Locator, ready: string) => { await page.waitForTimeout(500); timings.push(await measureTap(page, info, `${name} (${size.width} px)`, target, ready)) }
      await tap('Home → Squad', page.getByTestId('tab-squad'), '[data-testid="screen-squad"] [data-testid="no-club"]')
      await tap('Squad → Tactics', page.getByTestId('tab-tactics'), '[data-testid="screen-tactics"] [data-testid="no-club"]')
      await tap('Tactics → Market', page.getByTestId('tab-market'), '[data-testid="screen-market"] [data-testid="no-club"]')
      await tap('Market → the offers', page.getByTestId('btn-no-club-offers'), '[data-testid="decision"][data-kind="job-offer"]')
      await throttle(page, 1)
    }
    await page.setViewportSize({ width: 390, height: 844 })
    for (const t of timings) expectWithinP6(t)
  })

  test('UI-121: declining every offer leaves the user without a club; Play matchday plays the round, and the winter window brings 3 new offers', async () => {
    test.setTimeout(1_200_000)
    for (let n = 0; n < 3; n++) {
      const decline = page.locator('[data-testid^="btn-decline-offer-"]').first()
      const id = (await decline.getAttribute('data-testid'))!
      await decline.tap()
      await expect(page.getByTestId(id)).toHaveCount(0)
    }
    await expect(offers(page)).toHaveCount(0)
    await expect(page.getByTestId('home-club')).toHaveText(en['home.no-club'])
    await toMatchday(page)
    await expect(page.getByTestId('home-next-fixture')).toHaveText(en['home.next-no-club'])
    // without a club Play plays the round at once, with no pre-match
    await expect(goKey(page, 'play-matchday')).toHaveAttribute('data-opens', '')
    await playMatchday(page)
    await expect(page.getByTestId('screen-pre-match')).toHaveCount(0)
    await expect(page.getByTestId('home-phase')).toContainText(fill(en['phase.matchday'], { matchday: 2 }), { timeout: MATCH_MS })
    await page.getByTestId('tab-league').tap()
    const rows = page.locator('[data-testid^="table-row-"]')
    await expect(rows).toHaveCount(20)
    for (const played of await rows.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-played'))))) expect(played).toBe(1)
    await page.getByTestId('tab-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await homeSettled(page, 120_000)
    // the empty benches' offers met on the way (WM-285) stop the run and are declined, as a player answers them before the game
    // goes on; the winter window's 3 drawn offers (WM-135) come beside any bench offer of the matchday that opens it
    const w1 = fill(en['phase.winter-window'], { day: 1 }), w10 = fill(en['phase.winter-window'], { day: 10 })
    const bench = page.locator('[data-testid="decision"][data-kind="job-offer"][data-bench="true"] [data-testid^="btn-decline-offer-"]')
    for (let n = 0; n < 20; n++) {
      await simulate(page, 'next-window')
      await homeAfter(page, 900_000)
      while (await bench.count() > 0) {
        const id = (await bench.first().getAttribute('data-testid'))!
        await bench.first().tap()
        await expect(page.getByTestId(id)).toHaveCount(0)
      }
      const phase = (await page.getByTestId('home-phase').textContent()) ?? ''
      if (phase.includes(w1) && !phase.includes(w10)) break
    }
    await expect(page.getByTestId('home-phase')).toContainText(w1)
    await checkOffers(page)
  })

  test('UI-122: accepting an offer opens the Home of the new club with its squad, and the next matchday is played with it', async () => {
    test.setTimeout(900_000)
    const first = offers(page).first()
    const offered = Number(await first.getAttribute('data-club'))
    await first.locator('[data-testid^="btn-accept-offer-"]').tap()
    await expect(offers(page)).toHaveCount(0)
    // with a club the facts hold no Club row; page 100's title and the Squad name the club
    await expect(page.getByTestId('home-club')).toHaveCount(0)
    await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
    await expect(page.getByTestId('tt-100').locator('.sr-only p[data-row="club"]')).toHaveCount(1)
    await page.getByTestId('tab-squad').tap()
    const name = (await page.getByTestId('screen-squad').locator('h1').textContent())!.trim()
    expect(name.length).toBeGreaterThan(0)
    await expect(page.getByTestId('no-club')).toHaveCount(0)
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    await page.getByTestId('tab-home').tap()
    await toMatchday(page)
    // with a club the tab opens his pre-match (Home has no Follow match)
    await expect(goKey(page, 'play-matchday')).toHaveAttribute('data-opens', 'pre-match')
    await playMatchday(page)
    await expect(page.locator('[data-testid="btn-simulate"]:enabled:not([data-held])')).toBeVisible({ timeout: MATCH_MS })
    await page.getByTestId('btn-open-result').tap()
    await expect(page.getByTestId('result-own')).toBeVisible({ timeout: MATCH_MS })
    await expect(page.getByTestId('result-own')).toContainText(name)
    await expect(page.locator(`[data-testid="decision"][data-club="${offered}"]`)).toHaveCount(0)
  })
})
