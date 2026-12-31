// The newspaper (specs/game-ui-news.tsv UI-093, UI-096…UI-098, UI-164, UI-165, UI-170…UI-172, UI-176; UI-099 runs on season 2 in
// matchdays.spec.ts). One career on seed e2e-1 at 390×844 in the summer window of season 1: the renewal notice on the Home with
// nothing waiting, the player card from a name in the notice and Renew contract on it, a renewal agreed at the demand through the
// personal-terms sheet, the window issues of days 1–5, Transfers and the archive with an issue opened read-only; UI-171, UI-097,
// UI-198 (the sixth tab opens Home at the reply) and UI-164 (a renewal countered, the day blocked until it ends, then agreed at the
// clone’s ask) and UI-165 (a refusal, on seed e2e-2) play on careers of their own. UI-094, UI-095, UI-137, UI-177 and UI-178 run on
// the careers of matchdays.spec.ts, which reach an injury in a fixed eleven, the winter window and the next summer.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { formatCredits, formatMoney } from '../src/i18n/t.ts'
import { answerDecisions, bootReady, expectGoHold, newCareer, nextWindowDay, openOwnSquad, openTransfers, setSimulateSwitches } from './flow.ts'
import { expectWithinP6, measureTap, throttle } from './p6.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
/** UI-165's career: its largest renewal demand is 56k a matchday, so half of it stays under 60% above the 3k floor (WM-97). */
const REFUSAL_SEED = 'e2e-2'
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

/** Start → the first coach → his first name → Draw all → the suggested club → Start career → Auto-complete → Home. */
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
}

/** Page 100's rows as its reader gives them, all written. */
async function pageRows(page: Page, testId = 'tt-100'): Promise<{ key: string | null; text: string }[]> {
  // a tap on page 100 writes the rows still to come at once; on its top line, since a clone's name lower on the page is the key to
  // his card
  if (testId === 'tt-100') await page.getByTestId('tt-100').getByTestId('tt-scroll').tap({ position: { x: 4, y: 4 } })
  return page.getByTestId(testId).locator('.sr-only p').evaluateAll((els) => els.map((e) => ({ key: e.getAttribute('data-row'), text: e.textContent ?? '' })))
}
/** The text of the rows whose key starts with `prefix`, joined per item (a headline wraps over several rows). */
async function texts(page: Page, prefix: string, testId = 'tt-100'): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  for (const r of await pageRows(page, testId)) {
    if (!r.key?.startsWith(prefix)) continue
    const item = r.key.replace(/:\d+$/, '')
    out.set(item, `${out.get(item) ?? ''} ${r.text}`.trim())
  }
  return out
}
/** the tag of the issue Home's page 100 shows (`s1` for summer day 1's), since the page has no date line of its own. */
const shownIssue = (page: Page) => page.getByTestId('home-news')

async function nextDay(page: Page, day: number): Promise<void> {
  await nextWindowDay(page)
  await expect(page.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day }))
  // the day settled: the next one free (on a friendly day its friendly), or a decision of the day (a reply) waiting
  await expect(page.locator([
    '[data-testid="tab-continue"][data-action="advance-window-day"][data-hold=""]:enabled',
    '[data-testid="tab-continue"][data-action="play-friendly"][data-hold=""]:enabled',
    '[data-testid="btn-decisions-waiting"]',
  ].join(', ')).first()).toBeVisible()
}

/** The k a matchday of a demand, as the wage a season Transfers writes: `WAGE 2.9M a season`. */
/** a deal's terms row on Transfers, the figures alone under the page's head line: the wage a season and the years. */
const termsText = (wageK: number, years: number) => `${formatCredits(wageK * 38)} a season for ${years} ${years === 1 ? 'season' : 'seasons'}`

/** The clones the renewal notice on the Home lists, in its order. */
const noticed = (page: Page) => page.getByTestId('contracts-notice').locator('li[data-clone]').evaluateAll((els) => els.map((e) => e.getAttribute('data-clone')!))

/** The name in the renewal notice → the card → Renew contract: the terms sheet over the card, and the demand it opens at. */
async function renew(page: Page, cloneId: string): Promise<{ wageK: number; years: number }> {
  await page.getByTestId('contracts-notice').locator(`[data-testid="btn-decision-card"][data-clone="${cloneId}"]`).tap()
  await expect(page.getByTestId('dialog-card')).toHaveAttribute('data-clone', cloneId)
  await page.getByTestId('btn-card-renew').tap()
  const demand = page.getByTestId('terms-demand')
  await expect(demand).toBeVisible()
  return { wageK: Number(await demand.getAttribute('data-k')) / 38, years: Number(await demand.getAttribute('data-years')) }
}

/** Renew contract on the clone's card, type `season` k a season, Offer: the sheet goes, the card has no Renew left, the card closes. */
async function offer(page: Page, cloneId: string, season: number): Promise<void> {
  await renew(page, cloneId)
  const sheet = page.getByTestId('terms-sheet')
  await expect(sheet).toContainText(en['terms.answer-next-day'])
  await page.getByTestId('input-terms-wage').fill(String(season))
  // Offer carries the wage a season it sends (the sheet's "The offer" line went)
  await expect(page.getByTestId('btn-terms-offer')).toHaveAttribute('data-k', String(Math.max(3, Math.round(season / 38)) * 38))
  await page.getByTestId('btn-terms-offer').tap()
  await expect(sheet).toHaveCount(0)
  await expect(page.getByTestId('btn-card-renew')).toHaveCount(0)
  await page.getByTestId('btn-card-close').tap()
  await expect(page.getByTestId('dialog-card')).toHaveCount(0)
}

/** The noticed clone with the largest demand, so a share of it stays above the smallest wage. */
async function largest(page: Page): Promise<{ cloneId: string; wageK: number; years: number }> {
  const ids = await noticed(page)
  expect(ids.length).toBeGreaterThan(0)
  const out: { cloneId: string; wageK: number; years: number }[] = []
  for (const cloneId of ids) {
    out.push({ cloneId, ...(await renew(page, cloneId)) })
    await page.getByTestId('btn-terms-back').tap()
    await page.getByTestId('btn-card-close').tap()
    await expect(page.getByTestId('dialog-card')).toHaveCount(0)
  }
  return out.reduce((a, b) => (b.wageK > a.wageK ? b : a))
}

/** Transfers' terms rows of the clone's renewal, every deal written. */
async function renewalTerms(page: Page, cloneId: string) {
  await openTransfers(page)
  await expect(page.getByTestId('screen-transfers')).toBeVisible()
  const tt = page.getByTestId('tt-120')
  const terms = tt.locator(`.sr-only p[data-row$="-${cloneId}"][data-row^="terms:"]`)
  // the deals drawn are the ones read at the career's version, never an earlier day's drawn late on a loaded machine
  await expect(page.getByTestId('transfers-deals')).toHaveAttribute('data-ready', 'true')
  // the page writes the newest deals first and the rest on demand: More until the row is written or no More is left, each tap's
  // rows drawn before the next look
  const more = page.getByTestId('btn-transfers-more')
  for (let n = 0; n < 40 && await terms.count() === 0 && await more.isVisible(); n++) {
    const drawn = await tt.locator('.sr-only p').count()
    await more.tap()
    await expect.poll(() => tt.locator('.sr-only p').count()).toBeGreaterThan(drawn)
  }
  return terms
}
async function home(page: Page): Promise<void> {
  await page.getByTestId('btn-back').tap()
  // Transfers opens from the Market, so its Back ends there and the Home tab returns home
  await expect(page.getByTestId('screen-market').or(page.getByTestId('screen-home')).first()).toBeVisible()
  if (await page.getByTestId('screen-market').isVisible()) await page.getByTestId('tab-home').tap()
  await expect(page.getByTestId('screen-home')).toBeVisible()
}

let page: Page
/** The clone UI-093 renews, whose renewal UI-463 looks for. */
let renewed = ''

test.describe('the newspaper in the summer window of season 1', () => {
  test.describe.configure({ mode: 'serial' })
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    page = await context.newPage()
    await toHome(page)
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-170: a contract in its last season is no decision: the Continue tab\'s Next day runs and Simulate is enabled, no decision waits, and no Let him go is anywhere', async () => {
    await expectGoHold(page, 'advance-window-day', '')
    await expect(page.locator('[data-testid="btn-simulate"]:enabled:not([data-held])')).toBeVisible()
    await expect(page.getByTestId('btn-decisions-waiting')).toHaveCount(0)
    await expect(page.getByTestId('decisions-block')).toHaveCount(0)
    await expect(page.locator('[data-kind="renewal"], [data-testid^="btn-let-go-"]')).toHaveCount(0)
    expect(await page.content()).not.toContain('Let him go')
  })

  test('UI-176: summer day 1\'s issue carries the renewal notice: the Home\'s notice names each clone whose contract ends this season, and the issue in the archive lists them; page 100 leaves them to the notice', async () => {
    const ids = await noticed(page)
    expect(ids.length).toBeGreaterThan(0)
    await expect(page.getByTestId('contracts-notice-season')).toHaveCount(1)
    await expect(page.getByTestId('contracts-notice-season')).toHaveAttribute('data-season', '1')
    expect([...(await texts(page, 'hl:contracts-ending')).keys()]).toEqual([])
    const names = await page.getByTestId('contracts-notice').getByTestId('btn-decision-card').allInnerTexts()
    await page.getByTestId('btn-open-archive').tap()
    await page.getByTestId('archive-issue-1-s1').tap()
    await expect(page.getByTestId('screen-newspaper-issue')).toBeVisible()
    const rows = await texts(page, 'hl:contracts-ending', 'tt-141')
    expect([...rows.keys()]).toEqual(['hl:contracts-ending:1'])
    // the issue writes each name without the generation (first name and code)
    for (const n of names) expect(rows.get('hl:contracts-ending:1')).toContain(n.replace(/-\d+$/, ''))
    await page.getByTestId('btn-back').tap()
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-172: a name in the renewal notice opens the player card within the P6 budgets; Renew contract, primary on the card\'s action bar, opens the terms sheet over the card; Back and Close give the focus back to the name', async ({}, info) => {
    const [id] = await noticed(page)
    const name = page.getByTestId('contracts-notice').locator(`[data-testid="btn-decision-card"][data-clone="${id}"]`)
    const box = (await name.boundingBox())!
    expect(box.width).toBeGreaterThanOrEqual(44)
    expect(box.height).toBeGreaterThanOrEqual(44)
    await throttle(page)
    const timing = await measureTap(page, info, 'notice name → card', name, '[data-testid="dialog-card"] .card-pop-body > *')
    await throttle(page, 1)
    await expect(page.getByTestId('dialog-card')).toHaveAttribute('data-clone', id)
    const renewKey = page.getByTestId('btn-card-renew')
    await expect(renewKey).toHaveText(en['card.renew'])
    await expect(renewKey).toHaveClass(/btn-primary/)
    await renewKey.tap()
    const sheet = page.getByTestId('terms-sheet')
    await expect(sheet).toBeVisible()
    await page.getByTestId('input-terms-wage').fill('1234')
    await expect(page.getByTestId('input-terms-wage')).toHaveValue('1234')
    await page.getByTestId('btn-terms-back').tap()
    await expect(sheet).toHaveCount(0)
    await expect(page.getByTestId('dialog-card')).toHaveAttribute('data-clone', id)
    await page.getByTestId('btn-card-close').tap()
    await expect(page.getByTestId('dialog-card')).toHaveCount(0)
    expect(await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).toBe('btn-decision-card')
    expectWithinP6(timing)
  })

  test('UI-093: Renew contract opens the terms sheet at the demand; an offer at the demand takes Renew off the card, and on the next window day Transfers lists the renewal at that wage a season and length', async () => {
    const [cloneId] = await noticed(page)
    renewed = cloneId
    const { wageK, years } = await renew(page, cloneId)
    // the sheet opens at the demand, with no one-tap agreement
    await expect(page.getByTestId('input-terms-wage')).toHaveValue(String(wageK * 38))
    await expect(page.getByTestId(`btn-terms-years-${years}`)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('btn-terms-accept')).toHaveCount(0)
    await page.getByTestId('btn-terms-back').tap()
    await page.getByTestId('btn-card-close').tap()
    await offer(page, cloneId, wageK * 38)
    await nextDay(page, 2)
    const terms = await renewalTerms(page, cloneId)
    await expect(terms).toHaveCount(1)
    await expect(terms).toContainText(termsText(wageK, years))
    await home(page)
  })

  test('UI-463: on summer day 2 Transfers writes the user\'s renewal in its first rows, under the heading of his club\'s deals and before every window\'s deals, with no More tapped', async () => {
    expect(renewed).not.toBe('')
    await openTransfers(page)
    await expect(page.getByTestId('screen-transfers')).toBeVisible()
    const tt = page.getByTestId('tt-120')
    const head = tt.locator('.sr-only p[data-row="own-head"]')
    await expect(head).toHaveCount(1)
    await expect(page.getByTestId('transfers-deals')).toHaveAttribute('data-ready', 'true')
    await expect(head).toHaveText(en['transfers.own'].toUpperCase())
    const keys = await tt.locator('.sr-only p').evaluateAll((ps) => ps.map((p) => p.getAttribute('data-row') ?? ''))
    const at = keys.indexOf('own-head')
    // the page's header, the head line naming the figures, a gap, then the heading of the user's club's deals
    expect(at).toBe(keys.indexOf('terms-head') + 2)
    const deal = keys.findIndex((k) => k.startsWith('deal:') && k.endsWith(`-${renewed}`))
    const terms = keys.findIndex((k) => k.startsWith('terms:') && k.endsWith(`-${renewed}`))
    // his renewal is the newest of his club's deals: the first under the heading, its terms row under the deal's last row (a deal
    // longer than its row goes on to the next row between its words)
    expect(deal).toBe(at + 1)
    let last = deal
    while (keys[last + 1]?.startsWith(`${keys[deal]}:`)) last++
    expect(terms).toBe(last + 1)
    const firstWindow = keys.findIndex((k) => k.startsWith('window:'))
    expect(firstWindow).toBeGreaterThan(terms)
    await home(page)
  })

  test('UI-096: window issues appear on summer days 1, 3 and 5; on days 2 and 4 the Home keeps the last issue and shows the current day', async () => {
    // day 2 (reached by UI-093): the issue of day 1, the phase of day 2
    await expect(shownIssue(page)).toHaveAttribute('data-issue', 's1')
    await expect(page.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 2 }))
    // an AI club's bid for a bench clone of the user's club waits on day 3; each day's decisions are answered first
    await answerDecisions(page)
    await nextDay(page, 3)
    await expect(shownIssue(page)).toHaveAttribute('data-issue', 's3')
    await answerDecisions(page)
    await nextDay(page, 4)
    await expect(shownIssue(page)).toHaveAttribute('data-issue', 's3')
    await expect(page.getByTestId('tt-100')).toContainText(fill(en['phase.summer-window'], { day: 4 }))
    await answerDecisions(page)
    await nextDay(page, 5)
    await expect(shownIssue(page)).toHaveAttribute('data-issue', 's5')
  })

  test('UI-098: the archive lists this season\'s issues; an archived issue opens read-only, with the same headlines it had as the latest issue', async () => {
    const lead = [...(await texts(page, 'hl:lead')).values()]
    const shown = await texts(page, 'hl:')
    await page.getByTestId('btn-open-archive').tap()
    await expect(page.getByTestId('screen-newspaper-archive')).toBeVisible()
    const rows = page.locator('[data-testid^="archive-issue-1-"]')
    await expect(rows).toHaveCount(4)
    expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).toEqual(['s5', 's3', 's1', 'd0'].map((tag) => `archive-issue-1-${tag}`))
    await page.getByTestId('archive-issue-1-s5').tap()
    await expect(page.getByTestId('screen-newspaper-issue')).toBeVisible()
    await expect(page.getByTestId('decisions-block')).toHaveCount(0)
    await expect(page.getByTestId('btn-simulate')).toHaveCount(0)
    await expect(page.getByTestId('tab-home')).toHaveCount(0)
    const archived = await texts(page, 'hl:', 'tt-141')
    expect([...(await texts(page, 'hl:lead', 'tt-141')).values()]).toEqual(lead)
    for (const [key, text] of shown) expect(archived.get(key), key).toBe(text)
    await page.getByTestId('btn-back').tap()
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })
})

test.describe('a renewal countered on a career of its own', () => {
  test.describe.configure({ mode: 'serial' })
  let page: Page
  let target: { cloneId: string; wageK: number; years: number }
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    page = await context.newPage()
    await toHome(page)
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-171: the clone\'s counter to an offer holds the Continue tab\'s Next day and Simulate until the negotiation ends; the name in the reply opens his card within the P6 budgets', async ({}, info) => {
    target = await largest(page)
    await offer(page, target.cloneId, Math.round(target.wageK * 38 * 0.75))
    await nextDay(page, 2)
    const reply = page.locator(`[data-kind="negotiation-reply"][data-clone="${target.cloneId}"]`)
    await expect(reply).toHaveCount(1)
    // on Made-Up Legends 1.0 an AI club's bid for a clone of the user's waits beside the reply; every other decision is answered
    const keep = Number((await reply.locator('[data-testid^="btn-walk-away-"]').first().getAttribute('data-testid'))!.replace('btn-walk-away-', ''))
    await answerDecisions(page, keep)
    await expect(reply).toHaveCount(1)
    await expectGoHold(page, 'advance-window-day', 'decisions')
    // a reply waits, so Simulate to… is on and held; its sheet is held with Bids and talks off
    await expect(page.getByTestId('btn-simulate')).toBeEnabled()
    await expect(page.getByTestId('btn-simulate')).toHaveAttribute('data-held', 'true')
    await page.getByTestId('btn-simulate').tap()
    await expect(page.getByTestId('dialog-simulate')).toBeVisible()
    await expect(page.getByTestId('simulate-held')).toHaveText(en['simulate.held'])
    await expect(page.getByTestId('btn-simulate-window-end')).toBeDisabled()
    await expect(page.getByTestId('btn-simulate-season-end')).toBeDisabled()
    await expect(page.getByTestId('btn-simulate-next-decision')).toHaveCount(0)
    await expect(page.getByTestId('switch-simulate-talks')).toBeFocused()
    await setSimulateSwitches(page, { talks: true })
    await expect(page.getByTestId('btn-simulate-window-end')).toBeEnabled()
    await expect(page.getByTestId('btn-simulate-season-end')).toBeEnabled()
    await setSimulateSwitches(page, { talks: false })
    await expect(page.getByTestId('btn-simulate-window-end')).toBeDisabled()
    await expect(page.getByTestId('btn-simulate-season-end')).toBeDisabled()
    await page.getByTestId('btn-simulate-close').tap()
    await expect(page.getByTestId('dialog-simulate')).toHaveCount(0)
    // GQ-9: the one negotiation waiting is named
    const named = (await reply.getByTestId('btn-decision-card').innerText()).trim()
    await expect(page.getByTestId('btn-decisions-waiting')).toHaveText(fill(en['home.waiting-talks'], { name: named }))
    await throttle(page)
    const card = await measureTap(page, info, 'reply name → card', reply.getByTestId('btn-decision-card'), '[data-testid="dialog-card"] .card-pop-body > *')
    await throttle(page, 1)
    await expect(page.getByTestId('dialog-card')).toHaveAttribute('data-clone', target.cloneId)
    await page.getByTestId('btn-card-close').tap()
    await expect(page.getByTestId('dialog-card')).toHaveCount(0)
    await expect(reply).toHaveCount(1)
    expectWithinP6(card)
  })

  test('UI-097: the decisions block is a region named with its count, and its inline actions measure at least 44 × 44 px', async () => {
    const items = page.getByTestId('decision')
    await expect(items.first()).toBeVisible()
    const n = await items.count()
    await expect(page.getByRole('region', { name: fill(en[n === 1 ? 'decisions.region.one' : 'decisions.region.other'], { count: n }) })).toBeVisible()
    const actions = page.getByTestId('decisions-block').locator('button')
    expect(await actions.count()).toBeGreaterThan(0)
    for (const b of await actions.all()) {
      const box = (await b.boundingBox())!
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.height).toBeGreaterThanOrEqual(44)
    }
  })

  test('UI-198: with the reply waiting, the sixth tab on Squad opens Home at the decisions block and the day does not pass', async () => {
    const phase = await page.getByTestId('home-phase').innerText()
    await page.getByTestId('tab-squad').tap()
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    const go = page.getByTestId('tab-continue')
    await expect(go).toHaveAttribute('data-hold', 'decisions')
    await expect(go).toBeEnabled()
    await expect(go).toHaveAttribute('title', fill(en['tab.go.held'], { action: en['home.advance-window-day'] }))
    await go.tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(page.getByTestId('decisions-block')).toBeFocused()
    await expect(page.getByTestId('decisions-block')).toBeInViewport()
    await expect(page.getByTestId('home-phase')).toHaveText(phase)
  })

  test('UI-164: an offer at 75% of the demand is countered on the next window day; Negotiate shows the ask, Accept agrees at it and Transfers lists the renewal at that wage a season', async () => {
    const { cloneId, wageK, years } = target
    const reply = page.locator(`[data-kind="negotiation-reply"][data-clone="${cloneId}"]`)
    const ask = Number(await reply.getAttribute('data-ask'))
    expect(ask).toBeGreaterThan(Math.round(wageK * 0.75))
    expect(ask).toBeLessThanOrEqual(wageK)
    await expect(reply).toContainText(`${formatMoney(ask * 38)} ${en['money.a-season']}`)
    await page.getByTestId(`btn-negotiate-n-${await reply.getAttribute('data-negotiation')}`).tap()
    await expect(page.getByTestId('terms-ask')).toHaveAttribute('data-k', String(ask * 38))
    await expect(page.getByTestId('terms-offer')).toBeVisible()
    await page.getByTestId('btn-terms-accept').tap()
    await expect(page.getByTestId('terms-sheet')).toHaveCount(0)
    await expect(reply).toHaveCount(0)
    // the negotiation ended: the day moves on again (UI-171)
    await expectGoHold(page, 'advance-window-day', '')
    const terms = await renewalTerms(page, cloneId)
    await expect(terms).toHaveCount(1)
    await expect(terms).toContainText(termsText(ask, years))
    await home(page)
  })
})

test('UI-165: an offer under 60% of the demand is refused on the next window day: the card offers no Renew for the rest of the window, no decision waits and Transfers lists no renewal', async ({ browser }) => {
  test.setTimeout(300_000)
  const context = await newChosenContext(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
  const page = await context.newPage()
  await toHome(page, REFUSAL_SEED)
  const { cloneId, wageK } = await largest(page)
  await offer(page, cloneId, Math.round(wageK * 38 * 0.5))
  await nextDay(page, 2)
  await expect(page.locator(`[data-kind="negotiation-reply"][data-clone="${cloneId}"]`)).toHaveCount(0)
  await openOwnSquad(page)
  await page.getByTestId(`open-card-${cloneId}`).tap()
  await expect(page.getByTestId('dialog-card')).toHaveAttribute('data-clone', cloneId)
  await expect(page.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
  await expect(page.getByTestId('btn-card-renew')).toHaveCount(0)
  await page.getByTestId('btn-card-close').tap()
  await page.getByTestId('tab-home').tap()
  await expect(page.getByTestId('terms-sheet')).toHaveCount(0)
  const terms = await renewalTerms(page, cloneId)
  await expect(terms).toHaveCount(0)
  await home(page)
  await context.close()
})
