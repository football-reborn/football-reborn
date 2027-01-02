// The Market (specs/game-ui-market.tsv UI-040…UI-047, WM-88, WM-91…WM-99, GQ-2, GQ-9). One career on seed e2e-1 at 390×844, the
// suggested club, through season 1's summer window: a free agent signed, a lowball and a fair offer, the reply answered from the
// newspaper, the limit of three talks, a release, the deadline day and the closed window after it. A second career at 360×780: a
// purchase's answer on Home with its facts and Accept (UI-212, UI-214), and the personal terms' first offer (UI-203). A third
// career, on seed e2e-2, emulating an Android phone at 360×780: the card's action bar in view (UI-221), the search's own Offer and
// Negotiate keys (UI-220), a bench clone listed for sale who draws a bid (UI-224), the deadline day's offer answered at once
// (UI-223) and the Sign key a free agent's row and card give on a matchday, with the winter window he would join in (UI-222).
// WM-245: on the matchdays that follow, the offer for another club's clone and its line on when the deal takes effect (UI-233), a
// purchase agreed on a matchday that waits for the winter window, marked on the card and in Squad, and moves the clone with its fee
// on the window's first day (UI-234), and the pre-agreement in the news (UI-235).
import fs from 'node:fs'
import { gunzipSync } from 'node:zlib'

import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { contractEnd, formatCredits, formatDate, formatMoney, winterDayDate } from '../src/i18n/t.ts'
import { OPEN_NEGOTIATIONS_MAX } from '../src/worker/protocol.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { answerDecisions, bootReady, closeFilters, expectDecisionFits, expectGoHold, fillFee, goKey, homeAfter, homeSettled, inWindow, labelsInRows, lineupAutoPick, newCareer, nextWindowDay, openEnded, openFilters, openOwnSquad, openTransfers, playMatchday, runStarted, toTransfer, transfersToHome } from './flow.ts'
import { expectWithinP6, measureTap, throttle, type Timing } from './p6.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
/** the Android career of UI-221…UI-235 plays seed e2e-1. On e2e-2 the first purchase of UI-234 waits for its seller to sign a
 * replacement, so no fee is committed; e2e-3 draws no bid for UI-224's clone, and on e2e-4 UI-234 is still waiting after eight
 * minutes. */
const OFFER_SEED = 'e2e-5'

/** How a purchase's talks end with no answer of the user's: turned down, refused by the clone, or another club's deal for him. */
const TALKS_LOST = /^(refused|rejected|outbid|chose-other|lent|sold)$/

let page: Page

/** Start → the first coach → his first name → Draw all → the suggested club → Start career → Auto-complete → Home. */
async function toHome(p: Page, seed = SEED): Promise<void> {
  await p.goto(`/?seed=${seed}`)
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
  await p.getByTestId('btn-auto-complete').tap()
  await expect(p.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
}

const num = async (l: Locator, attr: string): Promise<number> => Number(await l.getAttribute(attr))

async function toMarket(p: Page): Promise<void> {
  await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  await expect(p.getByTestId('market-counters')).toBeVisible()
}

/** Home's Next window day, the day's decisions answered the plain way before and after. */
async function nextDay(p: Page): Promise<void> {
  await p.getByTestId('tab-home').tap()
  await homeSettled(p, 60_000)
  const day = await p.getByTestId('home-phase').innerText()
  await nextWindowDay(p)
  await expect(p.getByTestId('home-phase')).not.toHaveText(day, { timeout: 60_000 })
}

/** waits until the search's list shows the rows read with `f` at the career's current version, as the list names them
 * (`data-filter`, `data-current`); a changed count alone does not say the rows drawn are the filter's. */
async function showsFilter(p: Page, f: Record<string, unknown>): Promise<void> {
  const rows = p.getByTestId('market-list')
  await expect.poll(async () => ({
    current: await rows.getAttribute('data-current'),
    ...JSON.parse((await rows.getAttribute('data-filter')) || '{}') as Record<string, unknown>,
  })).toMatchObject({ current: 'true', ...f })
}

/** Types a highest market value and waits for the list the filter answers. */
async function maxValue(p: Page, k: number): Promise<void> {
  await openFilters(p, 'market')
  // the highest value field takes millions
  await p.getByTestId('input-market-max-value').fill(String(k / 1000))
  await showsFilter(p, { maxValueK: k })
  await closeFilters(p, 'market')
}

/** Sets the search's listed-only filter and waits for the list it answers. */
async function listedOnly(p: Page, on: boolean): Promise<void> {
  await openFilters(p, 'market')
  const check = p.getByTestId('check-market-listed')
  if ((await check.isChecked()) !== on) await check.tap()
  await expect(check).toBeChecked({ checked: on })
  await showsFilter(p, { listedOnly: on })
  await closeFilters(p, 'market')
}

/** the search's Free agents switch, beside Listed only; waits for the list it answers. */
async function freeAgents(p: Page, on: boolean): Promise<void> {
  await openFilters(p, 'market')
  const check = p.getByTestId('check-market-free')
  if ((await check.isChecked()) !== on) await check.tap()
  await expect(check).toBeChecked({ checked: on })
  await showsFilter(p, { freeOnly: on })
  await closeFilters(p, 'market')
}

/** The rows of the search with a filter set; the first row's clone id. */
async function firstRow(p: Page): Promise<number> {
  const row = p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').first()
  await expect(row).toBeVisible()
  return Number((await row.getAttribute('data-testid'))!.replace('row-clone-', ''))
}

test.describe('the summer transfer window on the Market', () => {
  test.describe.configure({ mode: 'serial' })
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    page = await context.newPage()
    await toHome(page)
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-040: signing a free agent at his demand lowers what is still free and raises the squad counter, and the wage budget and the budget stay the career\'s', async () => {
    await toMarket(page)
    await expect(page.getByTestId('market-window')).toHaveAttribute('data-window', 'summer')
    const squad = await num(page.getByTestId('market-squad'), 'data-count')
    const still = await num(page.getByTestId('market-wage-room'), 'data-k')
    const wageBudget = await num(page.getByTestId('market-wage-budget'), 'data-k')
    const budget = await num(page.getByTestId('market-budget'), 'data-k')
    await freeAgents(page, true)
    await expect(page.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').first()).toBeVisible()
    // every row is a free agent
    await expect(page.locator('[data-testid="market-list"] [data-testid="row-club"]')).toHaveCount(0)
    const id = await firstRow(page)
    await page.getByTestId(`row-clone-${id}`).tap()
    await page.getByTestId('btn-card-sign').tap()
    const sheet = page.getByTestId('terms-sheet')
    await expect(sheet).toBeVisible()
    const demand = await num(page.getByTestId('terms-demand'), 'data-k')
    // Offer carries the wage a season it sends (the sheet's "The offer" line went)
    await expect(page.getByTestId('btn-terms-offer')).toHaveAttribute('data-k', String(demand))
    await page.getByTestId('btn-terms-offer').tap()
    await expect(sheet).toHaveCount(0)
    await page.getByTestId('btn-card-close').tap()
    await expect(page.getByTestId('market-open')).toHaveAttribute('data-count', '1')   // WM-92 counts a free agent's talks
    // WM-97: a free agent hears the offer two window days before he answers
    await nextDay(page)
    await nextDay(page)
    await toMarket(page)
    await expect(page.getByTestId('market-squad')).toHaveAttribute('data-count', String(squad + 1))
    // the finances arrive after the squad counter: the last day's figures stay until then
    await expect.poll(() => num(page.getByTestId('market-wage-room'), 'data-k')).toBeLessThan(still)
    expect(await num(page.getByTestId('market-wage-budget'), 'data-k')).toBe(wageBudget)
    expect(await num(page.getByTestId('market-budget'), 'data-k')).toBeLessThanOrEqual(budget)
    await page.getByTestId('tab-market-negotiations').tap()
    await openEnded(page)
    await expect(page.locator(`[data-testid="negotiation-ended"][data-clone="${id}"]`)).toHaveAttribute('data-end', 'completed')
    await page.getByTestId('tab-market-search').tap()
    await freeAgents(page, false)
    await expect(page.locator('[data-testid="market-list"] [data-testid="row-club"]').first()).toBeVisible()
  })

  test('UI-041: an offer at 30% of the market value brings no warning and gets the seller\'s answer; a fair offer gets the seller\'s reply on the next window day', async () => {
    test.setTimeout(300_000)
    await toMarket(page)
    await maxValue(page, 3000)
    // the rows that take a plain offer at the market value now: a clone whose offer is for next season, or one with an asking price, is left out
    const rows = page.locator('[data-testid="market-list"] li:has([data-testid^="btn-market-offer-"][data-kind="offer"]:not([data-next="true"])):not(:has([data-testid="row-asking"])) [data-testid^="row-clone-"]')
    const offered = () => rows.evaluateAll((rs) => rs.map((r) => Number(r.getAttribute('data-testid')!.replace('row-clone-', ''))))
    await expect(rows.first()).toBeVisible()
    const [low] = await offered()
    await page.getByTestId(`row-clone-${low}`).tap()
    await page.getByTestId('btn-card-offer').tap()
    await toTransfer(page)
    const value = await num(page.getByTestId('fee-value'), 'data-k')
    await fillFee(page, Math.floor(value * 0.3))
    // WM-93: no offer is turned down on its size, so no line warns of it; the market value stands alone, no likely fee
    await expect(page.getByTestId('fee-lowball')).toHaveCount(0)
    await expect(page.getByTestId('fee-value')).toBeVisible()
    await expect(page.getByTestId('fee-likely')).toHaveCount(0)
    await page.getByTestId('btn-fee-offer').tap()
    await expect(page.getByTestId('negotiation-dialog')).toHaveCount(0)
    await page.getByTestId('btn-card-close').tap()
    // a fair offer at the market value to the next row; the seller may end the talks, for another club's deal too (WM-93), or the
    // clone refuse the move once the fee is agreed (WM-97), and then the offer goes to the row after him on the next window day, until
    // a seller's reply waits
    const tried = new Set([low])
    let fair = 0
    for (let n = 0; n < 8 && !fair; n++) {
      if (n > 0) {
        await toMarket(page)
        await page.getByTestId('tab-market-search').tap()
        // the highest value field lives in the sheet, so open it to read it and close it again
        await openFilters(page, 'market')
        if ((await page.getByTestId('input-market-max-value').inputValue()) !== '3') await maxValue(page, 3000)
        else await closeFilters(page, 'market')
        // the rows of the day before stand until the search is the current version's
        await expect(page.getByTestId('market-search')).toHaveAttribute('data-current', 'true')
        await expect(rows.first()).toBeVisible()
      }
      const id = (await offered()).find((x) => !tried.has(x))!
      tried.add(id)
      await page.getByTestId(`row-clone-${id}`).tap()
      await page.getByTestId('btn-card-offer').tap()
      await toTransfer(page)
      await expect(page.getByTestId('fee-lowball')).toHaveCount(0)
      await expect(page.getByTestId('fee-sends')).toHaveAttribute('data-k', String(await num(page.getByTestId('fee-value'), 'data-k')))
      await page.getByTestId('btn-fee-offer').tap()
      await page.getByTestId('btn-card-close').tap()
      if (n === 0) {
        await expect(page.getByTestId('market-open')).toHaveAttribute('data-count', '2')
        await page.getByTestId('tab-market-negotiations').tap()
        if ((await page.getByTestId('btn-negotiations-open').getAttribute('aria-pressed')) !== 'true') await page.getByTestId('btn-negotiations-open').tap()
        await expect(page.getByTestId('negotiations-theirs').getByTestId('negotiation')).toHaveCount(2)
      }
      // the next window day: both offers answered (the talks ended, a counter, or the fee agreed and the terms open); a reply to
      // the lowball that waits for the user is walked away from, so that the fair offer's reply is the decision left
      await page.getByTestId('tab-home').tap()
      // on Made-Up Legends 1.0 an AI club's bid for a clone of the user's waits on window day 2 and holds Next day; the user's own
      // offers have no reply yet, so every decision on Home is answered first
      if (n === 0) await answerDecisions(page)
      const day = await page.getByTestId('home-phase').innerText()
      await nextWindowDay(page)
      await expect(page.getByTestId('home-phase')).not.toHaveText(day, { timeout: 60_000 })
      await homeAfter(page, 60_000)
      const lowReply = page.locator(`[data-testid="decision"][data-clone="${low}"] [data-testid^="btn-walk-away-"]`)
      if (n === 0 && await lowReply.count()) {
        await lowReply.tap()
        await expect(lowReply).toHaveCount(0)
      }
      if (await page.locator(`[data-testid="decision"][data-clone="${id}"]`).count()) { fair = id; continue }
      await toMarket(page)
      await page.getByTestId('tab-market-negotiations').tap()
      await openEnded(page)
      await expect(page.locator(`[data-testid="negotiation-ended"][data-clone="${id}"]`)).toHaveAttribute('data-end', TALKS_LOST)
      await page.getByTestId('tab-home').tap()
      await answerDecisions(page)
    }
    expect(fair, 'a seller\'s reply waits for one of the fair offers').toBeGreaterThan(0)
    await expect(page.locator(`[data-testid="decision"][data-clone="${fair}"]`)).toBeVisible()
    await toMarket(page)
    await page.getByTestId('tab-market-negotiations').tap()
    await openEnded(page)
    // the lowball ended: turned down, refused by the clone, or walked away from after the seller's yes or counter
    const ended = page.locator(`[data-testid="negotiation-ended"][data-clone="${low}"]`)
    await expect(ended).toHaveAttribute('data-end', /^(rejected|refused|walked-away)$/)
    const end = (await ended.getAttribute('data-end')) as 'rejected' | 'refused' | 'walked-away'
    await expect(ended.getByTestId('negotiation-end')).toHaveText(en[`negotiations.end.${end}`])
    test.info().annotations.push({ type: 'lowball', description: end })
    await page.getByTestId('btn-negotiations-open').tap()
    await expect(page.getByTestId('negotiations-waiting').locator(`[data-testid="negotiation"][data-clone="${fair}"]`)).toBeVisible()
    await page.getByTestId('tab-market-search').tap()
    test.info().annotations.push({ type: 'fair', description: String(fair) })
  })

  test('UI-046: with a negotiation waiting for the user, the Continue tab\'s Next day is held and the waiting line names it', async () => {
    await page.getByTestId('tab-home').tap()
    // the window day UI-041 ends on may hold a friendly, whose Play stands in the tab before Next day and is held the same way
    await expect(page.getByTestId('tab-continue')).toHaveAttribute('data-hold', 'decisions')
    expect(await inWindow(page), 'the tab acts on a window day').toBe(true)
    const waiting = page.getByTestId('btn-decisions-waiting')
    await expect(waiting).toBeVisible()
    if (await num(waiting, 'data-count') === 1) await expect(waiting).toHaveText(/^Answer the talks on .+ first$/)
  })

  test('UI-044: the Negotiate link of a negotiation in the newspaper\'s decisions block opens the NegotiationDialog; Negotiations lists it as waiting; Back returns to the newspaper', async () => {
    const item = page.locator('[data-testid="decision"][data-kind="negotiation-reply"][data-side="buyer"]').first()
    await expect(item).toBeVisible()
    const id = await item.getAttribute('data-negotiation')
    await page.getByTestId(`btn-negotiate-n-${id}`).tap()
    const dialog = page.locator(`[data-negotiation="${id}"][role="dialog"]`)
    await expect(dialog).toBeVisible()
    await page.locator('[data-testid="btn-fee-back"], [data-testid="btn-terms-back"]').first().tap()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(page.getByTestId('decisions-block')).toBeVisible()
    await toMarket(page)
    await page.getByTestId('tab-market-negotiations').tap()
    if ((await page.getByTestId('btn-negotiations-open').getAttribute('aria-pressed')) !== 'true') await page.getByTestId('btn-negotiations-open').tap()
    await expect(page.getByTestId('tab-market-negotiations')).toContainText('waiting')
    await expect(page.getByTestId('negotiations-waiting').locator(`[data-testid="negotiation"][data-negotiation="${id}"]`)).toBeVisible()
    // the pane's Negotiate opens the same dialog; End talks (Walk away until then) ends the talks
    await page.getByTestId(`btn-negotiate-${id}`).tap()
    await expect(dialog).toBeVisible()
    await page.locator('[data-testid="btn-fee-walk-away"], [data-testid="btn-terms-walk-away"]').first().tap()
    await expect(dialog).toHaveCount(0)
    await openEnded(page)
    await expect(page.locator(`[data-testid="negotiation-ended"][data-negotiation="${id}"]`)).toHaveAttribute('data-end', 'walked-away')
    await page.getByTestId('tab-market-search').tap()
  })

  test('UI-045: with twelve purchase negotiations open, the thirteenth clone\'s card and the search show the negotiation-limit reason', async () => {
    // the user holds 12 open negotiations (WM-92)
    const max = OPEN_NEGOTIATIONS_MAX
    expect(max).toBe(12)
    await page.getByTestId('tab-home').tap()
    await answerDecisions(page)
    await toMarket(page)
    await page.getByTestId('btn-market-reach-all').tap()   // the Search opens on the clones within reach
    await maxValue(page, 2000)
    // clubs' clones only, past the rows the earlier offers may have used; a row that says why no offer opens (a move agreed, a
    // renewal, a move this season) is passed over, as its card has no Make an offer
    const rows = page.locator('[data-testid="market-list"] [data-testid^="row-clone-"]:has([data-testid="row-club"]):not(:has([data-testid="row-bar"]))')
    // the window's history differs with the sellers' and the clones' draws; an offer the engine still refuses on the dialog (WM-92,
    // WM-99) leaves the row for the next
    let row = 4
    // the list is drawn again after an offer, from its first rows
    const drawn = () => expect(async () => {
      if (await rows.count() > row) return
      await page.getByTestId('btn-market-more').tap({ timeout: 2_000 })
      expect(await rows.count()).toBeGreaterThan(row)
    }).toPass({ timeout: 30_000 })
    for (let i = 0; i < max; row++) {
      expect(row, 'twelve clubs\' clones open to an offer').toBeLessThan(45)
      await drawn()
      await rows.nth(row).tap()
      await page.getByTestId('btn-card-offer').tap()
      await toTransfer(page)
      await page.getByTestId('btn-fee-offer').tap()
      const refused = page.locator('[data-testid="negotiation-dialog"] [data-testid^="fee-rejection-"]')
      // the dialog closes on an offer sent, or stays with the engine's rejection
      await expect(refused.or(page.locator('body:not(:has([data-testid="negotiation-dialog"]))'))).toBeVisible()
      if (await refused.count()) {
        await expect(refused).toHaveAttribute('data-testid', /^fee-rejection-clone-in-talks$/)
        await page.getByTestId('btn-fee-back').tap()
        await page.getByTestId('btn-card-close').tap()
        continue
      }
      await expect(page.getByTestId('negotiation-dialog')).toHaveCount(0)
      await page.getByTestId('btn-card-close').tap()
      await expect(page.getByTestId('market-open')).toHaveAttribute('data-count', String(++i))
    }
    await expect(page.getByTestId('market-open')).toHaveText(fill(en['market.of'], { count: max, max }))
    // the thirteenth clone's card names the limit on its action bar in place of Make an offer
    await drawn()
    await rows.nth(row).tap()
    await expect(page.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    const reason = page.getByTestId('card-offer-reason')
    await expect(reason).toHaveAttribute('data-reason', 'negotiation-limit')
    await expect(reason).toHaveText(fill(en['card.offer-reason.negotiation-limit'], { max }))
    await expect(page.getByTestId('btn-card-offer')).toHaveCount(0)
    await page.getByTestId('btn-card-close').tap()
    await expect(page.getByTestId('market-open')).toHaveAttribute('data-count', String(max))
    // and the search says so above its rows, whose Offer waits
    await expect(page.getByTestId('market-offer-reason')).toHaveText(fill(en['card.offer-reason.negotiation-limit'], { max }))
    await expect(page.locator('[data-testid="market-list"] [data-testid^="btn-market-offer-"]').first()).toBeDisabled()
  })

  test('UI-043: Release shows the cost and asks first; Cancel keeps the clone; a confirmed release takes him off the squad and his card shows no contract; a release breaking a minimum shows the reason', async () => {
    // the user's Squad is the lineup, whose rows open the cards
    await openOwnSquad(page)
    // the keepers of the first team, 16 and older (WM-39): an academy clone's release discards him instead
    const keepers = page.locator('[data-testid="lineup-list"] [data-testid^="pick-"][data-role="P"]:not([data-age="14"]):not([data-age="15"])')
    const cardOf = async (row: Locator) => page.getByTestId(`open-card-${await row.getAttribute('data-clone')}`)
    const count = await keepers.count()
    expect(count).toBeGreaterThanOrEqual(3)
    const first = keepers.first()
    const id = Number(await first.getAttribute('data-clone'))
    await (await cardOf(first)).tap()
    await page.getByTestId('btn-card-release').tap()
    await expect(page.getByTestId('release-text')).toContainText('cannot be undone')
    await expect(page.getByTestId('release-text')).toContainText(/\d/)
    await page.getByTestId('btn-release-cancel').tap()
    await expect(page.getByTestId('dialog-release')).toHaveCount(0)
    await expect(page.getByTestId('btn-card-release')).toBeVisible()
    await page.getByTestId('btn-card-release').tap()
    await page.getByTestId('btn-release-confirm').tap()
    await expect(page.getByTestId('card-released')).toBeVisible()
    await expect(page.getByTestId('btn-card-release')).toHaveCount(0)
    // a free agent now: the contract tab says so, with no wage or end
    await page.getByTestId('tab-contract').tap()
    await expect(page.getByTestId('card-free')).toHaveText(en['card.free'])
    await expect(page.getByTestId('card-until')).toHaveCount(0)
    await page.getByTestId('btn-card-close').tap()
    await expect(page.getByTestId(`pick-${id}`)).toHaveCount(0)
    // release keepers until one's release would break a minimum of WM-41: his card names it
    let left = count - 1
    for (; left > 0; left--) {
      await (await cardOf(keepers.first())).tap()
      await expect(page.getByTestId('btn-card-release')).toBeVisible()
      if (await page.getByTestId('card-release-blocked').isVisible()) break
      await page.getByTestId('btn-card-release').tap()
      await page.getByTestId('btn-release-confirm').tap()
      await expect(page.getByTestId('card-released')).toBeVisible()
      await page.getByTestId('btn-card-close').tap()
      await expect(keepers).toHaveCount(left - 1)
    }
    await expect(page.getByTestId('card-release-blocked')).toHaveAttribute('data-reason', /^(role-min|squad-min)$/)
    await expect(page.getByTestId('btn-card-release')).toBeDisabled()
    await page.getByTestId('btn-card-close').tap()
  })

  test('UI-047: on the deadline day the Home and the Market say so', async () => {
    test.setTimeout(600_000)
    for (let n = 0; n < 25; n++) {
      await page.getByTestId('tab-home').tap()
      await homeSettled(page, 60_000)
      if (await page.getByTestId('home-deadline').isVisible()) break
      await nextDay(page)
    }
    await expect(page.getByTestId('home-deadline')).toContainText(en['market.deadline'])
    await toMarket(page)
    await expect(page.getByTestId('market-deadline')).toBeVisible()
    await expect(page.getByTestId('market-window')).toHaveAttribute('data-deadline', 'true')
  })

  test('UI-042: outside the windows the Market shows the closed state naming the next window', async () => {
    await nextDay(page)
    await toMarket(page)
    const closed = page.getByTestId('market-closed')
    await expect(closed).toHaveAttribute('data-next', 'winter')
    // the closed line names the next window, with a Why key after it
    await expect(closed).toContainText(en['market.closed-line.winter'])
    await expect(page.getByTestId('market-window')).toHaveCount(0)
  })

  test('P6: the Market tab and its Negotiations and Search panes answer within 100 ms and show within 200 ms at 4× CPU throttling, at 390 px and on the tablet', async ({}, info) => {
    test.info().annotations.push({ type: 'cpu-throttle', description: '4' })
    const timings: Timing[] = []
    // the search the Home reads ahead (P6), on hand as after any time spent on the Home
    await toMarket(page)
    await expect(page.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').first()).toBeVisible()
    for (const size of [{ width: 390, height: 844 }, { width: 1200, height: 790 }]) {
      await page.setViewportSize(size)
      await page.getByTestId('tab-home').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await page.waitForTimeout(2000)   // the Home's reads ahead finish while the user reads it, as in the Squad's P6
      await throttle(page)
      const tap = async (name: string, target: Locator, ready: string) => { await page.waitForTimeout(500); timings.push(await measureTap(page, info, `${name} (${size.width} px)`, target, ready)) }
      await tap('Home → Market', page.getByTestId('tab-market'), '[data-testid="market-list"] [data-testid^="row-clone-"]')
      await tap('Market → Negotiations', page.getByTestId('tab-market-negotiations'), '[data-testid="market-negotiations"]')
      await tap('Negotiations → Search', page.getByTestId('tab-market-search'), '[data-testid="market-list"] [data-testid^="row-clone-"]')
      await throttle(page, 1)
    }
    await page.setViewportSize({ width: 390, height: 844 })
    for (const t of timings) expectWithinP6(t)
  })
})

const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))
/** A catalogue key's text. */
const T = (key: string): string => (en as Record<string, string>)[key]

// a career of its own on seed e2e-1 at 360×780, on Home's decisions: a purchase's answer names the direction of the deal and shows
// the clone, the money and the deadline, and Accept names the amount it agrees. The seller agrees the fee and the personal terms
// open on the user's turn with no offer yet; the sheet's primary key sends his first offer.
test.describe('a purchase\'s talks on Home at 360×780', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { viewport: { width: 360, height: 780 }, hasTouch: true, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p)
  })
  test.afterAll(async () => { await p.context().close() })
  // the purchase UI-212 finds answered by the seller's counter, which UI-214 accepts
  let deal: { cloneId: number; negotiationId: number; theirs: number } | null = null

  test('UI-212: a purchase answer on Home names the buyer and the seller and shows the clone, the stage, the offer, the counter and the market value, the window day left to the Phase row; it fits 360 px; Negotiate opens the dialog on the same facts', async () => {
    test.setTimeout(600_000)
    await toMarket(p)
    await maxValue(p, 2500)
    // an offer at 70% of the market value, which a seller counters; a seller who agrees it instead opens the personal terms, and
    // then the next row, up to five
    const listed = () => p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').evaluateAll((rs) => rs.map((r) => Number(r.getAttribute('data-testid')!.replace('row-clone-', ''))))
    const tried = new Set<number>()
    let offer = 0
    for (let n = 0; n < 5 && !deal; n++) {
      if (n > 0) {
        await toMarket(p)
        await p.getByTestId('tab-market-search').tap()
        // the search the new window day answers: until it arrives the pane holds the last day's list, whose rows go
        await expect(p.getByTestId('market-search')).toHaveAttribute('data-current', 'true')
        await expect(p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').first()).toBeVisible()
      }
      const x = (await listed()).find((c) => !tried.has(c))!
      tried.add(x)
      await p.getByTestId(`row-clone-${x}`).tap()
      await p.getByTestId('btn-card-offer').tap()
      await toTransfer(p)
      offer = Math.ceil(await num(p.getByTestId('fee-value'), 'data-k') * 0.7)
      await fillFee(p, offer)
      await p.getByTestId('btn-fee-offer').tap()
      await expect(p.getByTestId('negotiation-dialog')).toHaveCount(0)
      await p.getByTestId('btn-card-close').tap()
      await nextDay(p)
      await homeAfter(p, 60_000)
      const item = p.locator(`[data-testid="decision"][data-clone="${x}"]`)
      if (!(await item.count())) continue
      await expect(item.getByTestId('deal-facts')).toBeVisible()
      if ((await item.getByTestId('deal-facts').getAttribute('data-stage')) !== 'fee') continue
      deal = { cloneId: x, negotiationId: Number(await item.getAttribute('data-negotiation')), theirs: await num(item.getByTestId('deal-theirs'), 'data-k') }
    }
    expect(deal, 'a seller counters an offer at 70% of the market value').not.toBeNull()
    const { cloneId, negotiationId, theirs } = deal!
    const item = p.locator(`[data-testid="decision"][data-clone="${cloneId}"]`)
    await item.scrollIntoViewIfNeeded()
    // the first line: "You are buying <clone> from <seller>", the clone's name opening his card
    await expect(item.getByTestId('deal-facts')).toHaveAttribute('data-direction', 'purchase')
    const direction = item.getByTestId('deal-direction')
    await expect(direction.getByTestId('btn-decision-card')).toHaveAttribute('data-clone', String(cloneId))
    const name = (await direction.getByTestId('btn-decision-card').textContent())!.trim()
    const opening = fill(en['deal.purchase'], { name, club: '' })
    await expect(direction).toContainText(opening)
    expect((await direction.textContent())!.trim().length).toBeGreaterThan(opening.length)
    const club = (await direction.textContent())!.trim().slice(opening.length).trim()
    await expect(direction).not.toHaveAttribute('data-club', '')
    // the clone: position and age, and the five categories (the position's code alone, with no role word)
    const player = item.getByTestId('deal-player')
    await expect(player.locator('[aria-hidden="true"]')).toHaveText(`${await player.getAttribute('data-position')} · age ${await player.getAttribute('data-age')}`)
    await expect(item.getByTestId('deal-cats').locator('.deal-cat')).toHaveCount(5)
    await expect(item.getByTestId('deal-own')).toHaveCount(0)
    // the money: the stage, the user's offer, the seller's counter above it, the market value
    await expect(item.getByTestId('deal-stage')).toHaveText(en['deal.stage.fee'])
    await expect(item.getByTestId('deal-mine')).toHaveAttribute('data-k', String(offer))
    await expect(item.getByTestId('deal-mine')).toHaveText(formatMoney(offer))
    expect(theirs).toBeGreaterThan(offer)
    await expect(item.getByTestId('deal-theirs')).toHaveText(formatMoney(theirs))
    await expect(item.getByTestId('deal-money')).toContainText(en['deal.they-ask'])
    const value = await num(item.getByTestId('deal-value'), 'data-k')
    expect(value).toBeGreaterThan(0)
    await expect(item.getByTestId('deal-value')).toHaveText(formatMoney(value))
    await expect(item.getByTestId('deal-bill-after')).toBeVisible()
    // the window day: Home's Phase row names it, and the deal names it only on the deadline day
    await expect(item.getByTestId('deal-deadline')).toHaveCount(0)
    await expect(p.getByTestId('home-phase')).toContainText(' of 21')
    // Accept names the counter it agrees
    await expect(p.getByTestId(`btn-accept-${negotiationId}`)).toHaveText(fill(en['decisions.accept-amount'], { amount: formatMoney(theirs) }))
    await expectDecisionFits(p, item)
    // Negotiate opens the counter-only dialog, naming the club and showing the counter
    await p.getByTestId(`btn-negotiate-n-${negotiationId}`).tap()
    const dialog = p.getByTestId('negotiation-dialog')
    await expect(dialog.locator('#fee-title')).toHaveText(fill(en['fee.title-counter-ask'], { club }))
    await expect(dialog.getByTestId('fee-counter')).toHaveAttribute('data-k', String(theirs))
    await expect(dialog.getByTestId('input-fee')).toBeVisible()
    await expect(dialog.getByTestId('deal-facts')).toHaveCount(0)
    await p.getByTestId('btn-fee-back').tap()
    await expect(dialog).toHaveCount(0)
    await expect(item).toHaveCount(1)
  })

  test('UI-214: Accept on a purchase answer agrees the fee its label names; Accept on the personal terms that follow names his ask a season and completes the deal at the budget the decision showed', async () => {
    expect(deal, 'UI-212 found a counter').not.toBeNull()
    const { cloneId, negotiationId, theirs } = deal!
    const item = p.locator(`[data-testid="decision"][data-clone="${cloneId}"]`)
    const accept = p.getByTestId(`btn-accept-${negotiationId}`)
    await expect(accept).toHaveText(fill(en['decisions.accept-amount'], { amount: formatMoney(theirs) }))
    await accept.tap()
    // the fee is agreed: the personal terms wait for the user, or the clone refuses to talk (WM-97) and the talks end
    await expect.poll(async () => ((await item.count()) === 0 ? 'ended' : await item.getByTestId('deal-facts').getAttribute('data-stage'))).not.toBe('fee')
    if (!(await item.count())) return
    await expect(item.getByTestId('deal-stage')).toHaveText(en['deal.stage.terms'])
    await expect(item.getByTestId('deal-fee-agreed')).toHaveAttribute('data-k', String(theirs))
    const ask = await num(item.getByTestId('deal-theirs'), 'data-k')
    await expect(accept).toHaveText(fill(en['decisions.accept-amount'], { amount: `${formatMoney(ask)} ${en['money.a-season']}` }))
    const budget = await num(item.getByTestId('deal-budget-after'), 'data-k')
    await accept.tap()
    await expect(item).toHaveCount(0)
    await toMarket(p)
    await expect(p.getByTestId('market-budget')).toHaveAttribute('data-k', String(budget))
  })

  test('UI-203: with the fee agreed and the terms on the user\'s turn, the sheet\'s Offer is enabled and sends; the deal completes or the clone answers', async () => {
    test.setTimeout(600_000)
    await toMarket(p)
    const budget = await num(p.getByTestId('market-budget'), 'data-k')
    await maxValue(p, Math.min(3000, Math.floor(budget / 1.5)))
    // an offer at 1.5 × the market value, which the seller agrees or counters; a counter is accepted on the dialog. An ambitious
    // clone who would not start refuses to talk once the fee is agreed (WM-97): then the next row, up to five
    const listed = () => p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').evaluateAll((rs) => rs.map((r) => Number(r.getAttribute('data-testid')!.replace('row-clone-', ''))))
    const tried = new Set<number>()
    let id = 0
    for (let n = 0; n < 5 && !id; n++) {
      if (n > 0) {
        await toMarket(p)
        await p.getByTestId('tab-market-search').tap()
        await expect(p.getByTestId('market-search')).toHaveAttribute('data-current', 'true')   // the new day's search
        await expect(p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').first()).toBeVisible()
      }
      const x = (await listed()).find((c) => !tried.has(c))!
      tried.add(x)
      await p.getByTestId(`row-clone-${x}`).tap()
      await p.getByTestId('btn-card-offer').tap()
      await toTransfer(p)
      const value = await num(p.getByTestId('fee-value'), 'data-k')
      await fillFee(p, Math.floor(value * 1.5))
      await p.getByTestId('btn-fee-offer').tap()
      await expect(p.getByTestId('negotiation-dialog')).toHaveCount(0)
      await p.getByTestId('btn-card-close').tap()
      await nextDay(p)
      await homeAfter(p, 60_000)
      const item = p.locator(`[data-testid="decision"][data-clone="${x}"]`)
      if (!(await item.count())) continue
      // the dialog on the user's turn, once the negotiations read after the day has reached the Home
      const negId = await item.getAttribute('data-negotiation')
      const open = p.locator('[role="dialog"][data-turn="user"]')
      await p.getByTestId(`btn-negotiate-n-${negId}`).tap()
      await expect(open).toBeVisible()
      if (await open.getAttribute('data-testid') === 'negotiation-dialog') {
        await p.getByTestId('btn-fee-back').tap()
        await expect(open).toHaveCount(0)
        // a counter above what the talks before it left of the budget cannot be accepted: it is declined for the next row
        if (await p.getByTestId(`btn-accept-${negId}`).isDisabled()) {
          await p.getByTestId(`btn-walk-away-${negId}`).tap()
          await expect(item).toHaveCount(0)
          continue
        }
        await p.getByTestId(`btn-accept-${negId}`).tap()
        await expect.poll(async () => ((await item.count()) === 0 ? 'ended' : await item.getByTestId('deal-facts').getAttribute('data-stage'))).not.toBe('fee')
        if (!(await item.count())) continue
        await p.getByTestId(`btn-negotiate-n-${negId}`).tap()
        await expect(p.locator('[data-testid="terms-sheet"][data-turn="user"]')).toBeVisible()
      }
      id = x
    }
    expect(id, 'a purchase reaches the personal terms on the user\'s turn').toBeGreaterThan(0)
    const sheet = p.getByTestId('terms-sheet')
    await expect(sheet).toBeVisible()
    await expect(sheet).toHaveAttribute('data-countered', 'false')
    await expect(p.getByTestId('terms-offer')).toHaveCount(0)
    const offer = p.getByTestId('btn-terms-counter')
    await expect(offer).toBeEnabled()
    await expect(offer).toHaveText(en['terms.offer'])
    // Accept agrees his ask for the length he asked, named on the key
    const years = await num(p.getByTestId('terms-demand'), 'data-years')
    await expect(p.getByTestId('btn-terms-accept')).toBeEnabled()
    await expect(p.getByTestId('btn-terms-accept')).toContainText(`${en['money.a-season']} for ${years} ${years === 1 ? 'year' : 'years'}`)
    await offer.tap()
    await expect(sheet).toHaveCount(0)
    await expect(p.locator(`[data-testid="decision"][data-clone="${id}"]`)).toHaveCount(0)
    // the next window day the clone answers: the deal completes, or his counter waits for the user
    await nextDay(p)
    await homeAfter(p, 60_000)
    if (await p.locator(`[data-testid="decision"][data-clone="${id}"]`).count()) return
    await toMarket(p)
    await p.getByTestId('tab-market-negotiations').tap()
    await openEnded(p)
    await expect(p.locator(`[data-testid="negotiation-ended"][data-clone="${id}"]`)).toHaveAttribute('data-end', 'completed')
  })
})

// a career of its own on seed e2e-5 (OFFER_SEED) on an Android phone (360×780, DPR 3): the card's action bar stays at its foot,
// every row of the search has its own Offer, and outside a window the card says why no offer can be made.
const ANDROID = {
  viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
}

/**
 * the runtime pack with the clubs' three longest single words after every club's name (as names-whole.spec.ts serves its own), so a
 * club's name is too long for Search's line at the phone; Made-Up Legends 1.0's longest club name has 22 letters and fits.
 */
const LONG_CLUBS_PACK = (() => {
  const pack = JSON.parse(gunzipSync(fs.readFileSync(new URL('../../build/runtime-pack.json.gz', import.meta.url))).toString('utf8')) as { fictionalClubs: { name: string }[] }
  const words = [...new Set(pack.fictionalClubs.flatMap((c) => c.name.split(/[\s-]+/)))].sort((a, b) => b.length - a.length || (a < b ? -1 : 1)).slice(0, 3)
  pack.fictionalClubs.forEach((c) => { c.name = [c.name, ...words].join(' ') })
  return JSON.stringify(pack)
})()

test.describe('an offer from the card and from the search on an Android phone at 360×780', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...ANDROID, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, OFFER_SEED)
  })
  test.afterAll(async () => { await p.context().close() })

  const list = () => p.getByTestId('market-list')
  /** The box of `l` lies inside the viewport. */
  async function inView(l: Locator): Promise<void> {
    const box = (await l.boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.y + box.height).toBeLessThanOrEqual(ANDROID.viewport.height)
  }

  test('UI-221: on window day 4, the card of a listed club clone opened from the search shows its action bar in view, and it stays there with the body scrolled to Positions', async () => {
    for (let n = 0; n < 3; n++) await nextDay(p)
    await toMarket(p)
    await expect(p.getByTestId('market-window')).toHaveAttribute('data-day', '4')
    await listedOnly(p, true)
    await closeFilters(p, 'market')
    const rows = list().locator('[data-testid^="row-clone-"]:has([data-testid="row-club"])')
    const row = rows.nth(Math.min(9, (await rows.count()) - 1))
    await row.scrollIntoViewIfNeeded()
    await row.tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    const bar = p.getByTestId('card-actions')
    await expect(bar).toBeVisible()
    await inView(bar)
    await inView(p.getByTestId('btn-card-offer'))
    await p.getByTestId('card-positions').scrollIntoViewIfNeeded()
    expect(await p.locator('.card-pop-body').evaluate((b) => b.scrollTop)).toBeGreaterThan(0)
    await inView(bar)
    await inView(p.getByTestId('btn-card-offer'))
    await p.getByTestId('btn-card-close').tap()
  })

  test('UI-220: every row of the search has its own Offer or Sign; a club clone\'s opens the NegotiationDialog and then reads Negotiate, a free agent\'s opens the terms sheet', async () => {
    await toMarket(p)
    await listedOnly(p, false)
    await maxValue(p, 2000)
    await closeFilters(p, 'market')
    await expect(list().locator('[data-testid^="row-clone-"]').first()).toBeVisible()
    // a row that says why no offer opens (a move agreed, a renewal, a move this season) has no key; every other row has one
    await expect.poll(() => list().evaluate((ul) => {
      const rows = ul.querySelectorAll('li:not(:has([data-testid="row-bar"])) > [data-testid^="row-clone-"]').length
      const barred = ul.querySelectorAll('li:has([data-testid="row-bar"]) > [data-testid^="btn-market-"]').length
      return rows > 0 && barred === 0 && rows === ul.querySelectorAll('li > [data-testid^="btn-market-offer-"], li > [data-testid^="btn-market-negotiate-"]').length
    })).toBe(true)
    // a club clone's row: Offer opens the fee stage on that clone, with no card under it; the offer at his market value opens the
    // talks, unless the engine refuses it, then the next row's
    const clubs = list().locator('li:has([data-testid="row-club"]) [data-testid^="btn-market-offer-"]')
    const dialog = p.getByTestId('negotiation-dialog')
    let id = 0
    for (let n = 0; n < 5 && !id; n++) {
      // the key of the clone read, not whichever row is at n when the tap comes
      const x = Number((await clubs.nth(n).getAttribute('data-testid'))!.replace('btn-market-offer-', ''))
      const club = p.getByTestId(`btn-market-offer-${x}`)
      await expect(club).toHaveText(en['market.row-offer'])
      await club.tap()
      await toTransfer(p)
      await expect(dialog).toHaveAttribute('data-clone', String(x))
      expect(await num(p.getByTestId('fee-value'), 'data-k')).toBeGreaterThan(0)
      await expect(p.getByTestId('dialog-card')).toHaveCount(0)
      await p.getByTestId('btn-fee-offer').tap()
      await expect.poll(async () => await dialog.count() === 0 || await p.locator('[data-testid^="fee-rejection-"]').count() > 0).toBe(true)
      if (await dialog.count()) await p.getByTestId('btn-fee-back').tap()
      else id = x
    }
    expect(id, 'an offer from a row opens talks').toBeGreaterThan(0)
    await expect(p.getByTestId('market-open')).toHaveAttribute('data-count', '1')
    // the talks open: the row's key reads Negotiate and opens the same talks
    const negotiate = p.getByTestId(`btn-market-negotiate-${id}`)
    await expect(negotiate).toHaveText(en['decisions.negotiate'])
    await negotiate.tap()
    await expect(dialog).toHaveAttribute('data-clone', String(id))
    await expect(p.getByTestId('fee-waiting')).toBeVisible()
    await p.getByTestId('btn-fee-back').tap()
    await expect(dialog).toHaveCount(0)
    // a free agent's row: Offer opens the terms sheet at his demand
    await freeAgents(p, true)
    await expect(list().locator('[data-testid="row-club"]')).toHaveCount(0)
    await closeFilters(p, 'market')
    const free = list().locator('[data-testid^="btn-market-offer-"]').first()
    const agent = (await free.getAttribute('data-testid'))!.replace('btn-market-offer-', '')
    await expect(free).toHaveAttribute('data-kind', 'sign')
    await free.tap()
    const sheet = p.getByTestId('terms-sheet')
    await expect(sheet).toHaveAttribute('data-clone', agent)
    expect(await num(p.getByTestId('terms-demand'), 'data-k')).toBeGreaterThan(0)
    await p.getByTestId('btn-terms-back').tap()
    await expect(sheet).toHaveCount(0)
    await freeAgents(p, false)
    // the sheet is closed, so open it to clear the highest value, then close it
    await openFilters(p, 'market')
    await p.getByTestId('input-market-max-value').fill('')
    await closeFilters(p, 'market')
  })

  // Search is the draft's table: sortable, each row's values on one line
  const CATS = ['technical', 'physical', 'mental', 'tactical', 'goalkeeping'] as const
  test('UI-237: Search lists the clones in the draft\'s table: it opens in the market value\'s order, highest first, with no head marked and every row within reach; with All chosen, a tap on a head sorts the whole search and a second the other way; each row leads with the position, the name and the age, the five values on one line under their heads, the club and the value on the line under it, For sale on the name\'s line, no condition, and Offer at the row\'s end; the head line shows the clones\' count and the budget', async () => {
    await toMarket(p)
    await openFilters(p, 'market')
    if (await p.getByTestId('check-market-listed').isChecked()) await listedOnly(p, false)
    await closeFilters(p, 'market')
    const head = p.getByTestId('market-head')
    for (const k of ['position', 'name', 'age', ...CATS]) await expect(head.getByTestId(`sort-${k}`)).toHaveAttribute('aria-pressed', 'false')
    await expect(list()).toHaveAttribute('data-sort', '')
    const rowsOf = () => list().locator('[data-testid^="row-clone-"]')
    const read = (attr: string) => rowsOf().evaluateAll((els, a) => els.map((e) => Number(e.getAttribute(a))), attr)
    const readRows = () => rowsOf().evaluateAll((els) => els.map((e) => {
      const asking = e.querySelector('[data-testid="row-asking"]')?.getAttribute('data-k')
      const value = Number(e.getAttribute('data-value'))
      return {
        value,
        price: Number(asking ?? value),
        loanListed: e.querySelector('[data-testid="row-loan-listed"]') !== null,
      }
    }))
    await expect.poll(async () => (await read('data-value')).length).toBeGreaterThanOrEqual(20)
    // Search opens in the market value's order, highest first, with Within your reach on: every row is within the budget less the
    // fees committed (his asking price, or his value with none) or one on the loan list
    const budget = Number(await p.getByTestId('market-budget').getAttribute('data-k'))
    const committed = await p.getByTestId('market-committed').count() ? Number(await p.getByTestId('market-committed').getAttribute('data-k')) : 0
    const room = budget - committed
    const opening = await readRows()
    const values = opening.map((r) => r.value)
    expect(values).toEqual([...values].sort((x, y) => y - x))
    expect(opening.every((r) => r.loanListed || r.price <= room), 'each row is within reach or loan-listed').toBe(true)
    // the budget is in the summary above the tabs, named "Your transfer budget"
    await expect(p.getByTestId('market-budget')).toBeVisible()
    await expect(p.getByTestId('market-state')).toContainText(en['market.budget'])
    // a row: the lead, the five values under their heads on one line, the line under it, no condition, the key at the row's end
    const li = list().locator('li:has([data-testid="row-club"])').first()
    const row = li.locator('[data-testid^="row-clone-"]')
    await expect(row.getByTestId('row-position')).toBeVisible()
    await expect(row.getByTestId('row-age')).toHaveText(/^\d+$/)
    const ys: number[] = []
    for (const c of CATS) {
      // each value's right edge under its label's
      const label = (await head.getByTestId(`sort-${c}`).locator('[data-col]').boundingBox())!
      const cell = (await row.getByTestId(`row-cat-${c}`).boundingBox())!
      expect(Math.abs(label.x + label.width - (cell.x + cell.width)), c).toBeLessThan(3)
      ys.push(cell.y)
    }
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(2)
    const extra = row.getByTestId('row-extra')
    // the club and the value under the row, which no head line names at the phone (UI-256); the wage and the contract's end are on
    // the card
    await expect(extra.getByTestId('row-value')).toBeVisible()
    await expect(extra.getByTestId('row-club')).toBeVisible()
    await expect(extra.getByTestId('row-wage')).toHaveCount(0)
    expect((await extra.boundingBox())!.y).toBeGreaterThan(Math.max(...ys))
    await expect(list().getByTestId('condition')).toHaveCount(0)
    expect(await labelsInRows(list().locator('li'), (['technical', 'physical', 'mental', 'tactical'] as const).map((c) => en[`cat.short.${c}`]))).toEqual([])
    const key = (await li.locator('[data-testid^="btn-market-"]').first().boundingBox())!
    expect(key.x).toBeGreaterThanOrEqual((await row.boundingBox())!.x + (await row.boundingBox())!.width - 1)
    // with All chosen, a tap on Age sorts the whole search, not the page: the first row is the youngest (then the
    // oldest) of every clone, at least as young (as old) as any on the value order's first page, and the order runs on past the page
    // into the next
    const ages = await read('data-age')
    const reach = p.getByTestId('btn-market-reach')
    const all = p.getByTestId('btn-market-reach-all')
    await expect(reach).toHaveAttribute('aria-pressed', 'true')
    await all.tap()
    await expect(all).toHaveAttribute('aria-pressed', 'true')
    await expect(reach).toHaveAttribute('aria-pressed', 'false')
    let first: boolean | null = null
    for (let pass = 0; pass < 2; pass++) {
      await head.getByTestId('sort-age').tap()
      await expect(list()).toHaveAttribute('data-sort', 'age')
      const desc = (await head.getAttribute('data-desc')) === 'true'
      if (first === null) first = desc
      else expect(desc, 'a second tap the other way').toBe(!first)
      await expect.poll(async () => (await read('data-age')).length).toBeGreaterThanOrEqual(20)
      await p.getByTestId('btn-market-more').tap()
      await expect.poll(async () => (await read('data-age')).length).toBeGreaterThan(20)
      const sorted = await read('data-age')
      expect(sorted).toEqual([...sorted].sort((x, y) => (desc ? y - x : x - y)))
      expect(sorted[0]).toBe(desc ? Math.max(...sorted, ...ages) : Math.min(...sorted, ...ages))
    }
  })

  test('UI-238: Search has no club filter and Free agents is a switch under For sale; Tables › a club › its clones › a clone\'s card offers for him', async () => {
    await toMarket(p)
    await openFilters(p, 'market')
    await expect(p.getByTestId('select-market-club')).toHaveCount(0)
    // four switches in two lines, For sale and For loan, then Contract ending and Free agents
    const y = async (id: string) => (await p.getByTestId(`check-market-${id}`).boundingBox())!.y
    expect(Math.abs(await y('loan') - await y('listed')), 'For loan on the line of For sale').toBeLessThan(4)
    expect(Math.abs(await y('free') - await y('expiring')), 'Free agents on the line of Contract ending').toBeLessThan(4)
    await freeAgents(p, true)
    // the summary names Free agents once the panel folds
    await closeFilters(p, 'market')
    await expect(p.getByTestId('market-filters-summary')).toContainText(en['market.club.free'])
    await openFilters(p, 'market')
    await expect(list().locator('[data-testid^="row-clone-"]').first()).toBeVisible()
    await expect(list().locator('[data-testid="row-club"]')).toHaveCount(0)
    await freeAgents(p, false)
    await expect(list().locator('[data-testid="row-club"]').first()).toBeVisible()
    await closeFilters(p, 'market')
    // the path Tables › another club › its clones › a clone's card, with Offer in the window
    await p.getByTestId('tab-league').tap()
    await p.getByTestId('league-table').locator('[data-testid^="btn-club-squad-"]').first().tap()
    await expect(p.getByTestId('squad-head')).toBeVisible()
    const clones = p.getByTestId('squad-list').locator('[data-testid^="row-clone-"]:not([data-academy="true"])')
    let offered = false
    for (let n = 0; n < 5 && !offered; n++) {
      await clones.nth(n).tap()
      await expect(p.getByTestId('card-name')).toBeVisible()
      offered = await p.getByTestId('btn-card-offer').isVisible()
      await p.getByTestId('btn-card-close').tap()
    }
    expect(offered, 'a card opened from another club\'s Squad on Tables offers for him').toBe(true)
    await p.getByTestId('btn-back').tap()
    await expect(p.getByTestId('league-table')).toBeVisible()
  })

  test('UI-245: the fee stage shows the budget under the market value and the budget after the offer; a fee above the budget brings a line under the offer saying so, with no figures, and disables Offer with that line; every amount carries the credits glyph', async () => {
    await toMarket(p)
    const budget = await num(p.getByTestId('market-budget'), 'data-k')
    const dialog = p.getByTestId('negotiation-dialog')
    const row = list().locator('li:has([data-testid="row-club"]):has([data-testid^="btn-market-offer-"])').first()
    // the asking price the row shows, of a clone for sale at one (WM-310)
    const asking = await row.getByTestId('row-asking').count() ? await num(row.getByTestId('row-asking'), 'data-k') : null
    await row.locator('[data-testid^="btn-market-offer-"]').tap()
    await toTransfer(p)
    await expect(dialog).toBeVisible()
    // the budget beside the market value: the Finances' budget, the one Search's head line shows
    const value = await num(p.getByTestId('fee-value'), 'data-k')
    await expect(p.getByTestId('fee-budget')).toHaveAttribute('data-k', String(budget))
    const committed = await p.getByTestId('fee-committed').count() ? await num(p.getByTestId('fee-committed'), 'data-k') : 0
    const spend = budget - committed
    // under the offer, what the budget would be after it: the fee starts at the asking price of a clone for sale at one, else at
    // the market value
    const start = asking ?? value
    await expect(p.getByTestId('fee-sends')).toHaveAttribute('data-k', String(start))
    // a fee above the budget shows the line naming the budget in place of a budget after it below zero (UI-260)
    if (start <= spend) await expect(p.getByTestId('fee-budget-after')).toHaveAttribute('data-k', String(spend - start))
    else await expect(p.getByTestId('fee-budget-after')).toHaveCount(0)
    // a fee above the budget: the budget and how far the fee is above it under the offer, and Offer disabled with that line
    await fillFee(p, spend + 5000)
    const over = p.getByTestId('fee-over-budget')
    await expect(over).toBeVisible()
    await expect(over).toHaveAttribute('data-budget', String(spend))
    await expect(over).toHaveAttribute('data-over', '5000')
    // the line says the fee is over the budget, whose figure is a line above
    await expect(over).toHaveText(en['fee.over-your-budget'])
    // above the budget the line naming it stands alone, with no budget after the fee (UI-260)
    await expect(p.getByTestId('fee-budget-after')).toHaveCount(0)
    const offer = p.getByTestId('btn-fee-offer')
    await expect(offer).toBeDisabled()
    await expect(offer).toHaveAttribute('aria-describedby', 'fee-over-budget')
    await inView(over)
    await inView(offer)
    // one currency sign: every amount in the dialog carries the credits glyph; the over-budget line has no amount
    for (const id of ['fee-value', 'fee-sends']) await expect(p.getByTestId(id).locator('svg.credits')).toHaveCount(1)
    await expect(p.getByTestId('fee-budget').locator('svg.credits')).toHaveCount(committed > 0 ? 2 : 1)
    await expect(over.locator('svg.credits')).toHaveCount(0)
    // a fee within the budget again: the line goes and Offer is back
    await fillFee(p, spend)
    await expect(over).toHaveCount(0)
    await expect(offer).toBeEnabled()
    await expect(p.getByTestId('fee-budget-after')).toHaveAttribute('data-k', '0')
    await expect(p.getByTestId('fee-budget-after').locator('svg.credits')).toHaveCount(1)
    await p.getByTestId('btn-fee-back').tap()
    await expect(dialog).toHaveCount(0)
  })

  // the labels stand once, in the head
  const WORDS = /\bValue\b|a season|to season/
  /** The line under a row stands on one line: its items share a top and it is no taller than the tallest of them. */
  const oneLine = (extra: Locator) => extra.evaluate((e) => {
    const items = [...e.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width > 0)
    return items.every((r) => Math.abs(r.top - items[0].top) < 2) && e.getBoundingClientRect().height <= Math.max(...items.map((r) => r.height)) + 1
  })
  /** The line's marks that may take a line of their own: an injury, a deal waiting for a window. */
  const MARKS = '[data-testid="injury-tag"], [data-testid="row-pending"]'

  test('UI-256: at the phone, Search\'s line under each row is one line high and holds the club and the market value with no word naming them, and no head line names them; a long club name wraps whole between its words and the value shows whole', async ({ browser }) => {
    test.setTimeout(420_000)
    /** Market ▸ Search with every filter off. */
    const search = async (q: Page): Promise<void> => {
      await toMarket(q)
      await openFilters(q, 'market')
      if (await q.getByTestId('check-market-listed').isChecked()) await listedOnly(q, false)
      await freeAgents(q, false)
      await closeFilters(q, 'market')
    }
    await search(p)
    const head = p.getByTestId('market-head')
    // at the phone the head has no line naming the club and the value; the credits glyph names the value
    await expect(head.getByTestId('head-extra')).toBeHidden()
    const extras = list().locator('[data-testid="row-extra"]')
    await expect.poll(() => extras.count()).toBeGreaterThanOrEqual(20)
    /** The row's checks; whether its club name stands on two lines. */
    const check = async (extra: Locator): Promise<boolean> => {
      const text = await extra.innerText()
      expect(text, 'no word the head names').not.toMatch(WORDS)
      await expect(extra.getByTestId('row-value')).toHaveCount(1)
      await expect(extra.getByTestId('row-wage')).toHaveCount(0)
      // the value whole, inside the line; a club too long for the line wraps between its words, whole, never cut
      const fit = await extra.evaluate((e) => {
        const value = e.querySelector('[data-testid="row-value"]')!, club = e.querySelector<HTMLElement>('.dt-extra-fit')
        const line = e.getBoundingClientRect(), v = value.getBoundingClientRect()
        const tops = club ? new Set([...club.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size : 0
        const r = document.createRange()
        if (club) r.selectNodeContents(club)
        return {
          value: v.right <= line.right + 1 && value.scrollWidth <= value.clientWidth + 1,
          whole: club ? club.scrollWidth <= club.clientWidth + 1 && getComputedStyle(club).textOverflow !== 'ellipsis' : true,
          wraps: club ? new Set([...r.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top))).size > 1 || tops > 1 : false,
        }
      })
      if (await extra.locator(MARKS).count() === 0 && !fit.wraps) expect(await oneLine(extra), `one line: ${text}`).toBe(true)
      expect(fit.value, `the value whole: ${text}`).toBe(true)
      expect(fit.whole, `the club whole: ${text}`).toBe(true)
      return fit.wraps
    }
    for (const extra of (await extras.all()).slice(0, 20)) await check(extra)
    // no club name of Made-Up Legends 1.0 is too long for the line, so a second career at the same phone is served the pack with
    // three long words after each club's name, and its first 20 rows are checked the same way
    const q = await (await newChosenContext(browser, { ...ANDROID, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })).newPage()
    await q.route('**/data/runtime-pack.json.gz', (route) => route.fulfill({ status: 200, contentType: 'application/octet-stream', body: LONG_CLUBS_PACK }))
    await toHome(q)
    await search(q)
    const long = q.getByTestId('market-list').locator('[data-testid="row-extra"]')
    await expect.poll(() => long.count()).toBeGreaterThanOrEqual(20)
    let wrapped = 0
    for (const extra of (await long.all()).slice(0, 20)) if (await check(extra)) wrapped++
    expect(wrapped, 'a long club name among the rows, on two lines').toBeGreaterThan(0)
    await q.context().close()
  })

  test('UI-257: at the phone, Search\'s first frame marks no head and shows Within your reach pressed on the count line; a tap on Age marks Age and keeps it, All clears it with Age still marked, and Within your reach presses it again with Age still marked', async () => {
    await p.getByTestId('tab-home').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
    // the head's state on the first frame that draws it, read before that frame paints
    await p.evaluate(() => {
      const w = window as unknown as { g13rMark?: string | null }
      delete w.g13rMark
      const read = () => {
        const head = document.querySelector('[data-testid="market-head"]')
        if (!head) { requestAnimationFrame(read); return }
        w.g13rMark = head.querySelector('[data-testid^="sort-"][aria-pressed="true"]')?.getAttribute('data-testid') ?? null
      }
      requestAnimationFrame(read)
    })
    await p.getByTestId('tab-market').tap()
    await expect.poll(() => p.evaluate(() => (window as unknown as { g13rMark?: string | null }).g13rMark)).toBeNull()
    const head = p.getByTestId('market-head')
    const reach = p.getByTestId('btn-market-reach')
    const all = p.getByTestId('btn-market-reach-all')
    await expect(reach).toHaveAttribute('aria-pressed', 'true')
    await expect(all).toHaveAttribute('aria-pressed', 'false')
    await expect(p.getByTestId('market-count')).toContainText('Within your reach')
    await head.getByTestId('sort-age').tap()
    await expect(head.getByTestId('sort-age')).toHaveAttribute('aria-pressed', 'true')
    await expect(reach).toHaveAttribute('aria-pressed', 'true')
    await all.tap()
    await expect(all).toHaveAttribute('aria-pressed', 'true')
    await expect(reach).toHaveAttribute('aria-pressed', 'false')
    await expect(head.getByTestId('sort-age')).toHaveAttribute('aria-pressed', 'true')
    await reach.tap()
    await expect(reach).toHaveAttribute('aria-pressed', 'true')
    await expect(all).toHaveAttribute('aria-pressed', 'false')
    await expect(head.getByTestId('sort-age')).toHaveAttribute('aria-pressed', 'true')
  })

  test('UI-258: at the phone, another club\'s Squad holds no label in the value\'s cell at the end of the numbers\' line and Finances › Contracts none on the line under a row, each one line high; their heads name its fields once; a signed amount reads its sign before the credits glyph', async () => {
    await p.getByTestId('tab-league').tap()
    await p.getByTestId('league-table').locator('[data-testid^="btn-club-squad-"]').first().tap()
    const head = p.getByTestId('squad-head')
    await expect(head.getByTestId('head-extra-value')).toHaveText(en['table.extra.value'])
    await expect(head.getByTestId('head-extra-club')).toHaveCount(0)
    // another club's value in the last cell of the numbers' line, under the head's Value; no line under the row
    await expect(p.getByTestId('squad-list').locator('[data-testid="row-extra"]')).toHaveCount(0)
    const extras = p.getByTestId('squad-list').locator('.dt-row .dt-cell')
    await expect(extras.first()).toBeVisible()
    for (const extra of await extras.all()) {
      const text = await extra.innerText()
      expect(text).not.toMatch(WORDS)
      await expect(extra.getByTestId('row-value')).toHaveCount(1)
      expect(await oneLine(extra), `one line: ${text}`).toBe(true)
    }
    await p.getByTestId('btn-back').tap()
    // Contracts: the contract's last season and the wage a season, named once in the head
    await toMarket(p)
    await p.getByTestId('tab-market-finances').tap()
    const contracts = p.getByTestId('contracts-head')
    // in the engine's order, the shortest contract first: the contract's end carries the sort's mark
    await expect(contracts.getByTestId('head-extra-until')).toContainText(en['table.extra.until'])
    await expect(contracts.getByTestId('head-extra-until')).toHaveAttribute('data-sorted', 'asc')
    await expect(contracts.getByTestId('head-extra-wage')).toContainText(en['table.extra.wage'])
    const rows = p.getByTestId('finances-contracts').getByTestId('contract-row')
    await expect(rows.first()).toBeVisible()
    for (const row of await rows.all()) {
      const until = row.getByTestId('contract-until')
      const u = await row.getAttribute('data-until')
      await expect(until).toHaveText(u ? contractEnd(Number(u), 1) : en['card.academy'])
      if (await row.getByTestId('contract-wage').count()) expect(await row.getByTestId('contract-wage').innerText()).not.toMatch(WORDS)
      if (await row.getByTestId('contract-demand').count() === 0) expect(await oneLine(row.getByTestId('row-extra')), await row.innerText()).toBe(true)
    }
    // the Finances' signed amounts: the sign, then the credits glyph, with no space between them
    for (const id of ['finances-change', 'finances-wage-room']) {
      const amount = p.getByTestId(id)
      if (await amount.count() === 0) continue
      const k = await num(amount, 'data-k')
      // the change is a row of the table, with a cell a season
      const sign = amount.locator('.money-sign').first()
      await expect(sign).toHaveText(k < 0 ? '−' : '+')
      const gap = await sign.evaluate((s) => s.nextElementSibling!.matches('svg.credits') ? s.nextElementSibling!.getBoundingClientRect().left - s.getBoundingClientRect().right : 99)
      expect(gap, `${id}: the glyph right after the sign`).toBeLessThanOrEqual(1)
    }
  })

  test('UI-259: at the phone, the lineup scrolled until the stands reach the top shows the stands\' head first; a head never stands at the top over no row', async () => {
    await openOwnSquad(p)
    /** The lineup's heads in view, each with whether it stands at the screen's top and whether a row shows under it (one head over
     * the sections). */
    const heads = () => p.getByTestId('lineup-list').evaluate((list) => {
      const foot = document.querySelector('.foot-bar')?.getBoundingClientRect().top ?? window.innerHeight
      return [...list.querySelectorAll('.dt-head')].flatMap((head) => {
        const h = head.getBoundingClientRect()
        if (h.bottom <= 0 || h.top >= foot) return []
        const rows = [...list.querySelectorAll('section ul > li')].map((li) => li.getBoundingClientRect())
        return [{ section: head.getAttribute('data-testid')!, atTop: h.top <= 1, rowUnder: rows.some((r) => Math.min(r.bottom, foot) - Math.max(r.top, h.bottom) > 4) }]
      })
    })
    const scrollTo = (y: number) => p.evaluate((to) => { window.scrollTo(0, to); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))) }, y)
    const top = (id: string) => p.getByTestId(id).evaluate((e) => e.getBoundingClientRect().top + window.scrollY)
    const [bench, stands] = [await top('section-bench'), await top('section-stands')]
    // from the bench at the top to the stands at the top (or the page's foot), every 15 px: a head in view has its rows under it
    for (let y = bench; y <= stands + 15; y += 15) {
      await scrollTo(y)
      for (const h of (await heads()).filter((x) => x.atTop)) expect(h.rowUnder, `${h.section}'s head at the top over no row of its own, ${y - bench} px past the bench`).toBe(true)
    }
    await scrollTo(stands)
    const shown = await heads()
    // a head over each section, under its title; at the stands' top, theirs is the first in view
    expect(shown[0]?.section, 'the first head in view, the stands\'').toBe('lineup-head-stands')
    await scrollTo(0)
  })

  test('UI-260: at the phone, the fee stage with a fee above the budget shows one red line, saying the fee is over the budget with no figures, and no budget after the fee; below the budget, the budget after the fee', async () => {
    await toMarket(p)
    const budget = await num(p.getByTestId('market-budget'), 'data-k')
    const dialog = p.getByTestId('negotiation-dialog')
    await list().locator('li:has([data-testid="row-club"]) [data-testid^="btn-market-offer-"]').first().tap()
    await toTransfer(p)
    await expect(dialog).toBeVisible()
    const committed = await p.getByTestId('fee-committed').count() ? await num(p.getByTestId('fee-committed'), 'data-k') : 0
    const spend = budget - committed
    const after = p.getByTestId('fee-budget-after')
    // below the budget: the budget after the fee, not red
    await fillFee(p, Math.max(0, spend - 5000))
    await expect(after).toHaveAttribute('data-k', String(spend - Math.max(0, spend - 5000)))
    await expect(after).not.toHaveClass(/text-danger/)
    // above it: one red line about the budget, the one naming it; the lowball line, when the fee is below half the value, is its own
    await fillFee(p, spend + 5000)
    const over = p.getByTestId('fee-over-budget')
    await expect(over).toHaveText(en['fee.over-your-budget'])
    await expect(after).toHaveCount(0)
    const red = await dialog.locator('.text-danger:visible').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))
    expect(red.filter((id) => id !== 'fee-lowball'), 'one red line on the budget').toEqual(['fee-over-budget'])
    await p.getByTestId('btn-fee-back').tap()
    await expect(dialog).toHaveCount(0)
  })

  test('P6: on the Android phone at 360 × 780, Home → Market draws Search\'s first rows and a tap on a head sorts the whole search, each answering within 100 ms and showing within 200 ms at 4× CPU throttling', async ({}, info) => {
    test.info().annotations.push({ type: 'cpu-throttle', description: '4' })
    const timings: Timing[] = []
    await toMarket(p)
    await expect(list().locator('[data-testid^="row-clone-"]').first()).toBeVisible()
    await p.getByTestId('tab-home').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
    await p.waitForTimeout(2000)   // the Home's reads ahead finish while the user reads it, as in the Market's P6 at 390 px
    await throttle(p)
    const tap = async (name: string, target: Locator, ready: string) => { await p.waitForTimeout(500); timings.push(await measureTap(p, info, `${name} (Android, 360 px)`, target, ready)) }
    await tap('Home → Market', p.getByTestId('tab-market'), '[data-testid="market-list"] [data-testid^="row-clone-"]')
    await tap('Search: a tap on Age', p.getByTestId('market-head').getByTestId('sort-age'), '[data-testid="market-list"][data-sort="age"] [data-testid^="row-clone-"]')
    await throttle(p, 1)
    for (const t of timings) expectWithinP6(t)
  })

  test('UI-224: a bench clone listed from his card\'s For sale box shows For sale on the card and the lineup; the window days bring a bid for him to Home, whose Negotiate opens the talks', async () => {
    test.setTimeout(900_000)
    await openOwnSquad(p)
    // the bench's last clone: on seed e2e-5 he draws a bid within the window when listed alone on day 4 (WM-109's need (4) asks a
    // gain over the buyer's bench cover within its bid limit; for a clone on the user's list any gain, whether or not he would
    // start there).
    const first = p.locator('li[data-section="bench"] [data-testid^="open-card-"]').last()
    const id = Number((await first.getAttribute('data-testid'))!.replace('open-card-', ''))
    await p.getByTestId(`open-card-${id}`).tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    const list = p.getByTestId('btn-card-list')
    await inView(list)
    await expect(list).not.toBeChecked()
    await list.tap()
    await expect(p.getByTestId('card-listed')).toHaveText(en['squad.listed'])
    await expect(list).toBeChecked()
    await p.getByTestId('btn-card-close').tap()
    await expect(p.locator(`li:has([data-testid="pick-${id}"]) [data-testid="listed-tag"]`)).toHaveText(en['squad.listed'])
    // the next window days until a club bids for him, every other decision answered the plain way
    await p.getByTestId('tab-home').tap()
    const bid = p.locator(`[data-testid="decision"][data-side="seller"][data-clone="${id}"]`)
    for (let n = 0; n < 25; n++) {
      await homeAfter(p, 60_000)
      if (await bid.count()) break
      await answerDecisions(p)
      if (!(await inWindow(p))) break
      const day = await p.getByTestId('home-phase').innerText()
      await nextWindowDay(p)
      await expect(p.getByTestId('home-phase')).not.toHaveText(day, { timeout: 60_000 })
    }
    await expect(bid.first(), 'a club bids for the listed bench clone within the summer window').toBeVisible()
    await bid.first().scrollIntoViewIfNeeded()
    await expect(bid.first().getByTestId('btn-decision-card')).toHaveAttribute('data-clone', String(id))
    // two or more clubs' bids for him are one card whose head names no bid; each bid stands on its row with its own keys
    const group = (await bid.first().getAttribute('data-kind')) === 'bids'
    const best = group ? bid.first().locator('[data-testid="bid-row"]').first() : bid.first()
    expect(group ? Number(await best.getAttribute('data-k')) : await num(bid.first().getByTestId('deal-theirs'), 'data-k')).toBeGreaterThan(0)
    await best.locator('[data-testid^="btn-negotiate-n-"]').tap()
    await expect(p.getByTestId('negotiation-dialog')).toHaveAttribute('data-clone', String(id))
    await p.getByTestId('btn-fee-back').tap()
    await bid.first().locator(group ? '[data-testid^="btn-decline-all-"]' : '[data-testid^="btn-walk-away-"]').tap()
    await expect(bid).toHaveCount(0)
  })

  test('UI-223: on the deadline day a row\'s Offer opens talks, the seller answers at once and the talks show the answers left today', async () => {
    test.setTimeout(600_000)
    for (let n = 0; n < 25; n++) {
      await p.getByTestId('tab-home').tap()
      await homeSettled(p, 60_000)
      if (await p.getByTestId('home-deadline').isVisible()) break
      await nextDay(p)
    }
    await toMarket(p)
    await expect(p.getByTestId('market-window')).toHaveAttribute('data-deadline', 'true')
    await expect(p.getByTestId('market-deadline-text')).toHaveText(en['market.deadline-text'])
    await freeAgents(p, false)
    await listedOnly(p, true)
    await maxValue(p, 2000)   // a fee within the user's budget
    await closeFilters(p, 'market')
    // the rows read with the three filters at the current version, then the key of the clone read, not whichever row is first then
    await showsFilter(p, { freeOnly: false, listedOnly: true, maxValueK: 2000 })
    const clubs = list().locator('li:has([data-testid="row-club"]) [data-testid^="btn-market-offer-"]')
    await expect(clubs.first()).toBeVisible()
    const dialog = p.getByTestId('negotiation-dialog')
    let id = 0
    for (let n = 0; n < 5 && !id; n++) {
      const x = Number((await clubs.nth(n).getAttribute('data-testid'))!.replace('btn-market-offer-', ''))
      const read = Number(await list().getAttribute('data-version'))
      await p.getByTestId(`btn-market-offer-${x}`).tap()
      await toTransfer(p)
      await expect(dialog).toHaveAttribute('data-clone', String(x))
      await expect(dialog.getByText(en['fee.answer-now'])).toBeVisible()
      await p.getByTestId('btn-fee-offer').tap()
      await expect.poll(async () => await dialog.count() === 0 || await p.locator('[data-testid^="fee-rejection-"]').count() > 0).toBe(true)
      if (await dialog.count()) await p.getByTestId('btn-fee-back').tap()
      else {
        // the offer was a command, so the row is read once the list holds the rows read after it: Negotiate when the talks wait for
        // the user, Offer when the other club's answer at once ended them
        await expect.poll(async () => await list().getAttribute('data-current') === 'true' && Number(await list().getAttribute('data-version')) > read).toBe(true)
        if (await p.getByTestId(`btn-market-negotiate-${x}`).count()) id = x
      }
    }
    expect(id, 'an offer from a row opens talks on the deadline day').toBeGreaterThan(0)
    // the seller answered within the command: the talks wait for the user, with his 3 answers of the day left (the opening offer
    // is not an answer, WM-91)
    await p.getByTestId(`btn-market-negotiate-${id}`).tap()
    await expect(p.getByTestId('fee-waiting')).toHaveCount(0)
    await expect(p.getByTestId('deal-answers-left')).toHaveAttribute('data-count', '3')
    await p.locator('[data-testid="btn-fee-back"], [data-testid="btn-terms-back"]').first().tap()
  })

  test('UI-222: outside a window a club clone\'s row keeps Offer and a free agent\'s row and card offer him with the winter window he would join in', async () => {
    test.setTimeout(600_000)
    for (let n = 0; n < 25; n++) {
      await p.getByTestId('tab-home').tap()
      await homeSettled(p, 60_000)
      if (!(await inWindow(p))) break
      await nextDay(p)
    }
    await toMarket(p)
    await expect(p.getByTestId('market-closed')).toHaveAttribute('data-next', 'winter')
    await listed(false)
    // a club clone's row keeps its Offer on a matchday
    const clubRows = list().locator('[data-testid^="row-clone-"]:has([data-testid="row-club"])')
    await expect(clubRows.first()).toBeVisible()
    await expect(list().locator('li:has([data-testid="row-club"]) [data-testid^="btn-market-offer-"]').first()).toHaveAttribute('data-kind', 'offer')
    // a free agent's signing opens on a matchday too, and his row says when he would join
    await freeAgents(p, true)
    await expect(list().locator('[data-testid="row-club"]')).toHaveCount(0)
    await closeFilters(p, 'market')
    const free = list().locator('[data-testid^="row-clone-"]')
    await expect(free.first()).toBeVisible()
    const freeId = Number((await free.first().getAttribute('data-testid'))!.replace('row-clone-', ''))
    const sign = p.getByTestId(`btn-market-offer-${freeId}`)
    await expect(sign).toHaveAttribute('data-kind', 'sign')
    await expect(free.first().getByTestId('row-joins')).toHaveText(T('signing.joins.winter'))
    await free.first().tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    await expect(p.getByTestId('card-offer-reason')).toHaveCount(0)
    await inView(p.getByTestId('card-actions'))
    await expect(p.getByTestId('btn-card-sign')).toBeVisible()
    await expect(p.getByTestId('card-signing-joins')).toHaveText(T('signing.joins.winter'))
    await expect(p.locator('[data-testid="btn-card-offer"]')).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
    await freeAgents(p, false)
    await closeFilters(p, 'market')
    await expect(clubRows.first()).toBeVisible()
  })

  /** Sets the search's listed-only filter, and when it changed waits for the list it answers. */
  async function listed(on: boolean): Promise<void> {
    await openFilters(p, 'market')
    const check = p.getByTestId('check-market-listed')
    if ((await check.isChecked()) !== on) {
      const before = await p.getByTestId('market-count').getAttribute('data-count')
      await check.tap()
      await expect(p.getByTestId('market-count')).not.toHaveAttribute('data-count', before!)
    }
    await expect(check).toBeChecked({ checked: on })
    await closeFilters(p, 'market')
  }

  test('UI-233: on a matchday a club clone\'s Offer, from the search, and Offer, from his card, opens the dialog saying the deal agreed now joins on the winter window\'s first day and the club answers when the next matchday is played', async () => {
    await toMarket(p)
    // outside the windows the joins line stands inside Why, opened by its key
    const why = p.getByTestId('btn-market-why')
    if ((await why.getAttribute('aria-expanded')) === 'false') await why.tap()
    await expect(p.getByTestId('market-joins')).toHaveText(fill(en['market.joins.winter'], { season: 1 }))
    const dialog = p.getByTestId('negotiation-dialog')
    const lines = async (x: number) => {
      await expect(dialog).toHaveAttribute('data-clone', String(x))
      await expect(p.getByTestId('fee-joins')).toHaveText(en['fee.joins.winter'])
      await expect(p.getByTestId('fee-joins')).toHaveAttribute('data-window', 'winter')
      await expect(p.getByTestId('fee-answer')).toHaveText(en['fee.answer-matchday'])
      await expect(p.getByTestId('btn-fee-offer')).toBeEnabled()
      await p.getByTestId('btn-fee-back').tap()
      await expect(dialog).toHaveCount(0)
    }
    // the search row's own key
    // a clone who joined his club this season is offered for next season (WM-92), with other lines: the first row that is not his
    const offer = list().locator('li:has([data-testid="row-club"]) [data-testid^="btn-market-offer-"]:not([data-next="true"])').first()
    const x = Number((await offer.getAttribute('data-testid'))!.replace('btn-market-offer-', ''))
    await expect(offer).toHaveText(en['market.row-offer'])
    await offer.tap()
    await toTransfer(p)
    await lines(x)
    // his card's action bar, in view, makes the offer instead of naming the next window
    await p.getByTestId(`row-clone-${x}`).tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    await expect(p.getByTestId('card-offer-reason')).toHaveCount(0)
    await inView(p.getByTestId('btn-card-offer'))
    await p.getByTestId('btn-card-offer').tap()
    await toTransfer(p)
    await lines(x)
    await p.getByTestId('btn-card-close').tap()
  })

  test('UI-2853: UI-233\'s career on matchday 1 of season 1: the Offer of Search\'s first row of another club\'s clone not for loan alone, then the sheet\'s Loan tab, at 360×780 and 1200×673', async () => {
    test.setTimeout(600_000)
    const sizes = [
      { tag: 'phone', size: PHONE.viewport },
      { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
    ] as const
    for (const s of sizes) {
      await p.setViewportSize(s.size)
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
      // a row whose clone the Market bars (in talks, a move pending) has no key, so the row is one with its Offer, for this season
      const li = list().locator('li:has([data-testid="row-club"]):has([data-testid^="btn-market-offer-"][data-kind="offer"]:not([data-next="true"])):not(:has([data-testid="row-loan-listed"]))').first()
      await expect(li).toBeVisible({ timeout: 60_000 })
      const key = li.locator('[data-testid^="btn-market-offer-"]').first()
      await expect(key).toBeVisible()
      await key.tap()
      const sheet = p.getByTestId('offer-sheet')
      await expect(sheet).toBeVisible()
      await expect(sheet).toHaveAttribute('data-tab', 'transfer')
      await expect(p.getByTestId('fee-joins')).toHaveText(en['fee.joins.winter'])
      await p.getByTestId('tab-offer-loan').tap()
      await expect(sheet).toHaveAttribute('data-tab', 'loan')
      const refusal = p.getByTestId('loan-refusal')
      await expect(refusal).toBeVisible()
      await expect(refusal).toHaveAttribute('data-reason', 'window-closed')
      await expect(refusal).toHaveText(fill(en['offer.loan-refusal.window-closed.winter'], { date: formatDate(winterDayDate(1, 1)), matchday: 19 }))
      await expect(p.getByTestId('loan-share-0')).toHaveCount(0)
      await expect(p.getByTestId('btn-loan-ask')).toHaveCount(0)
      await expect(p.getByTestId('btn-loan-back')).toBeVisible()
      const box = await refusal.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return {
          cut: el.scrollWidth > el.clientWidth + 1,
          inside: r.left >= -1 && r.right <= window.innerWidth + 1 && r.top >= -1 && r.bottom <= window.innerHeight + 1,
        }
      })
      expect(box.cut, `${s.tag}: the refusal not cut`).toBe(false)
      expect(box.inside, `${s.tag}: the refusal inside the viewport`).toBe(true)
      const [scroll, inner] = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
      expect(scroll, `${s.tag}: no sideways scroll`).toBeLessThanOrEqual(inner + 1)
      if (process.env.G285_SHOTS) await p.screenshot({ path: `${process.env.G285_SHOTS}/loan-refusal-window-${s.tag}.png` })
      await p.getByTestId('btn-loan-back').tap()
      await expect(sheet).toHaveCount(0)
    }
    await p.setViewportSize(ANDROID.viewport)
  })

  // shared by UI-234 and UI-235: the clone bought on a matchday, his seller, the fee agreed and the matchday it was agreed on
  let bought: { id: number; club: string; feeK: number } | null = null

  /** Home settled on a matchday: a bid for the user's clones says when a deal agreed now takes effect, and is turned down; `keep` stays. */
  async function answerMatchday(keep?: number): Promise<void> {
    await p.getByTestId('tab-home').tap()
    await homeAfter(p, 600_000)
    if (await goKey(p, 'play-matchday').isVisible()) {
      for (const bid of await p.locator('[data-testid="decision"][data-side="seller"]').all()) {
        await expect(bid.getByTestId('deal-joins').first()).toHaveText(en['deal.joins.winter'])
      }
    }
    await answerDecisions(p, keep)
    // a lineup the fill cannot mend is picked again
    if (await goKey(p, 'play-matchday').getAttribute('data-hold') === 'lineup') {
      await p.getByTestId('tab-squad').tap()
      await expect(p.getByTestId('lineup')).toHaveAttribute('data-ready', 'true')
      await lineupAutoPick(p)
      await expect(p.getByTestId('tactics-unsaved')).toHaveCount(0)
      await p.getByTestId('tab-home').tap()
    }
  }

  /**
   * The search narrowed to the clones of `at`'s position and age (the search has no club filter), every one, and his row drawn.
   * With no highest market value, which the clone's value may have passed on the matchday that agreed his fee.
   */
  async function rowAt(at: { position: string; age: number }, id: number): Promise<Locator> {
    await toMarket(p)
    await listed(false)
    await openFilters(p, 'market')
    const count = p.getByTestId('market-count')
    const before = await count.getAttribute('data-count')
    await p.getByTestId('input-market-max-value').fill('')
    await p.getByTestId('select-market-position').selectOption(at.position)
    await p.getByTestId('select-market-min-age').selectOption(String(at.age))
    await p.getByTestId('select-market-max-age').selectOption(String(at.age))
    await expect(count).not.toHaveAttribute('data-count', before!)
    await closeFilters(p, 'market')
    const row = p.getByTestId(`row-clone-${id}`)
    for (let n = 0; n < 5 && !(await row.isVisible()); n++) await p.getByTestId('btn-market-more').tap()
    await expect(row).toBeVisible()
    return row
  }

  /** Market ▸ Finances: the fees paid this season, read once the pane shows the fees committed now (`committed`, 0 for none). */
  async function feesOut(committed: number): Promise<number> {
    await toMarket(p)
    await p.getByTestId('tab-market-finances').tap()
    // the fees committed show in the Market's counters above the panes, the Finances' balance block gone
    const line = p.getByTestId('market-committed')
    if (committed > 0) await expect(line).toHaveAttribute('data-k', String(committed))
    else await expect(line).toHaveCount(0)
    // read once the pane shows the current version's finances, not the last version's the store held
    await expect(p.getByTestId('market-finances')).toHaveAttribute('data-current', 'true')
    const k = await p.getByTestId('finances-empty').count() ? 0 : await num(p.getByTestId('finances-feesOutK'), 'data-k')
    await p.getByTestId('tab-market-search').tap()
    return k
  }

  test('UI-234: a purchase agreed on a matchday waits for the winter window: the card and Squad mark him, the fee is committed, and on the window\'s first day he joins the user\'s club with the fee paid then', async () => {
    test.setTimeout(1_500_000)
    const paidBefore = await feesOut(0)
    const budget = await num(p.getByTestId('market-budget'), 'data-k')
    await listed(true)
    // a fee of 1.5 × the value within the budget, with some left for the wage
    const cap = String(Math.min(2000, Math.floor(budget / 1.6)))
    await openFilters(p, 'market')
    // the highest value field takes millions
    const capM = String(Number(cap) / 1000)
    if (await p.getByTestId('input-market-max-value').inputValue() !== capM) {
      const before = await p.getByTestId('market-count').getAttribute('data-count')
      await p.getByTestId('input-market-max-value').fill(capM)
      await expect(p.getByTestId('market-count')).not.toHaveAttribute('data-count', before!, { timeout: 5_000 }).catch(() => {})
    }
    await closeFilters(p, 'market')
    const dialog = p.getByTestId('negotiation-dialog')
    const tried = new Set<number>()
    let deal: { id: number; club: string; negotiation: number; at: { position: string; age: number } } | null = null
    // an offer at 1.5 × the market value of a listed clone, which his seller agrees when the next matchday is played (WM-94: a listed
    // clone's reservation is 0.8 × his value); an ambitious clone who would not start refuses to talk once the fee is agreed, the
    // seller may turn the offer down or fall below its squad minimum: then the next row, up to six
    for (let n = 0; n < 6 && !deal; n++) {
      await toMarket(p)
      // the rows are read once the search and the talks are the current version's; until then the Market shows the last version's,
      // and a clone listed before the matchday may be gone from them after it
      await expect(p.getByTestId('market-search')).toHaveAttribute('data-current', 'true')
      const offers = list().locator('li:has([data-testid="row-club"]):not(:has([data-testid="row-pending"])) [data-testid^="btn-market-offer-"]:not([data-next="true"])')
      await expect(offers.first()).toBeVisible()
      const ids = (await offers.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-testid')!.replace('btn-market-offer-', '')))))
      const x = ids.find((c) => !tried.has(c))
      expect(x, 'a listed club clone not tried yet').toBeDefined()
      tried.add(x!)
      const club = await p.getByTestId(`row-clone-${x}`).getByTestId('row-club').textContent() ?? ''
      const at = { position: (await p.getByTestId(`row-clone-${x}`).getAttribute('data-position'))!, age: await num(p.getByTestId(`row-clone-${x}`), 'data-age') }
      await p.getByTestId(`btn-market-offer-${x}`).tap()
      await toTransfer(p)
      await expect(dialog).toHaveAttribute('data-clone', String(x))
      const value = await num(p.getByTestId('fee-value'), 'data-k')
      if (value * 1.5 > budget) { await p.getByTestId('btn-fee-back').tap(); continue }
      await fillFee(p, Math.floor(value * 1.5))
      await p.getByTestId('btn-fee-offer').tap()
      await expect.poll(async () => await dialog.count() === 0 || await p.locator('[data-testid^="fee-rejection-"]').count() > 0).toBe(true)
      if (await dialog.count()) { await p.getByTestId('btn-fee-back').tap(); continue }
      // the talks wait for the seller, who answers when the next matchday is played
      await p.getByTestId(`btn-market-negotiate-${x}`).tap()
      await expect(p.getByTestId('fee-waiting')).toHaveText(fill(en['fee.waiting-matchday'], { club }))
      const negotiation = Number(await dialog.getAttribute('data-negotiation'))
      await p.getByTestId('btn-fee-back').tap()
      // the matchday: the seller agrees the fee and the personal terms wait for the user, which holds Play
      await answerMatchday(negotiation)
      const matchday = await p.getByTestId('home-phase').innerText()
      await playMatchday(p)
      await expect(p.getByTestId('home-phase')).not.toHaveText(matchday, { timeout: 120_000 })
      await answerMatchday(negotiation)
      const item = p.locator(`[data-testid="decision"][data-negotiation="${negotiation}"]`)
      if (!(await item.count())) continue
      await expectGoHold(p, 'play-matchday', 'decisions')
      // a counter under the offer is accepted as named; then the terms, the clone's ask accepted
      if (await item.getByTestId('deal-facts').getAttribute('data-stage') === 'fee') {
        await p.getByTestId(`btn-accept-${negotiation}`).tap()
        await expect.poll(async () => ((await item.count()) === 0 ? 'ended' : await item.getByTestId('deal-facts').getAttribute('data-stage'))).not.toBe('fee')
        if (!(await item.count())) continue
      }
      await expect(item.getByTestId('deal-stage')).toHaveText(en['deal.stage.terms'])
      await expect(item.getByTestId('deal-joins')).toHaveText(en['deal.joins.winter'])
      deal = { id: x!, club, negotiation, at }
    }
    expect(deal, 'a purchase on a matchday reaches the personal terms').not.toBeNull()
    const { id, club, negotiation, at } = deal!
    const item = p.locator(`[data-testid="decision"][data-negotiation="${negotiation}"]`)
    const feeK = await num(item.getByTestId('deal-fee-agreed'), 'data-k')
    await p.getByTestId(`btn-accept-${negotiation}`).tap()
    await expect(item).toHaveCount(0)
    await expect(goKey(p, 'play-matchday')).not.toHaveAttribute('data-hold', 'decisions')
    bought = { id, club, feeK }
    // the Market: the talks ended agreed, joining in the winter window; the fee committed, not yet paid; one clone joining
    await toMarket(p)
    await expect(p.getByTestId('market-committed')).toHaveAttribute('data-k', String(feeK))
    await expect(p.getByTestId('market-squad')).toHaveAttribute('data-joining', '1')
    await p.getByTestId('tab-market-negotiations').tap()
    await openEnded(p)
    const ended = p.locator(`[data-testid="negotiation-ended"][data-negotiation="${negotiation}"]`)
    await expect(ended).toHaveAttribute('data-end', 'completed')
    await expect(ended.getByTestId('negotiation-end')).toHaveText(en['negotiations.end.pre-agreed.winter'])
    await p.getByTestId('tab-market-search').tap()
    expect(await feesOut(feeK)).toBe(paidBefore)
    // his row is marked with no key; his card says he joins in the winter window from his club, and offers nothing for him
    const row = await rowAt(at, id)
    await expect(row.getByTestId('row-pending')).toHaveText(en['market.pending.winter'])
    await expect(p.locator(`[data-testid="btn-market-offer-${id}"], [data-testid="btn-market-negotiate-${id}"]`)).toHaveCount(0)
    await row.tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    const mark = p.getByTestId('card-pending')
    await expect(mark).toHaveAttribute('data-direction', 'in')
    await expect(mark).toHaveText(fill(en['card.pending.in.winter'], { club }))
    await expect(p.locator('[data-testid="btn-card-offer"], [data-testid="btn-card-negotiate"], [data-testid="card-offer-reason"]')).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
    // Squad lists him after the club's clones, marked and with no place for him; his card opens
    const squad = await openOwnSquad(p)
    expect(squad).not.toContain(id)
    const joining = p.getByTestId('section-arrivals')
    await expect(joining.getByTestId(`pick-${id}`)).toBeDisabled()
    await expect(joining.getByTestId('joins-tag')).toHaveText(en['lineup.joins.winter'])
    await joining.getByTestId(`open-card-${id}`).tap()
    await expect(p.getByTestId('card-pending')).toHaveAttribute('data-direction', 'in')
    await p.getByTestId('btn-card-close').tap()
    // the matchdays to the winter window, each bid for the user's clones turned down
    for (let n = 0; n < 60 && !(await goKey(p, 'advance-window-day').isVisible()); n++) {
      await answerMatchday()
      if (await goKey(p, 'advance-window-day').isVisible()) break
      await p.getByTestId('btn-simulate').tap()
      await p.getByTestId('btn-simulate-next-window').tap()
      await runStarted(p)
      await homeAfter(p, 600_000)
    }
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.winter-window'], { day: 1 }))
    // on the window's first day he is the user's, unmarked and fieldable, and the fee is paid then
    expect(await openOwnSquad(p)).toContain(id)
    await expect(p.getByTestId('section-arrivals')).toHaveCount(0)
    const pick = p.getByTestId(`pick-${id}`)
    await expect(pick.getByTestId('joins-tag')).toHaveCount(0)
    // he takes a place as any clone of the club does: a pick unless an injury or a ban carried from his old club keeps him out
    if (!(await pick.locator('[data-testid="injury-tag"], [data-testid="suspended-tag"]').count())) await expect(pick).toBeEnabled()
    await p.getByTestId(`open-card-${id}`).tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    await expect(p.getByTestId('card-pending')).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
    expect(await feesOut(0)).toBe(paidBefore + feeK)
    await expect(p.getByTestId('market-squad')).toHaveAttribute('data-joining', '0')
  })

  test('UI-235: the pre-agreement is in the news: Transfers and Home\'s page name the clone agreeing to join the user\'s club in January with the fee, and the window\'s first day lists his move as a purchase', async () => {
    expect(bought, 'UI-234 agreed a purchase').not.toBeNull()
    const { id, feeK } = bought!
    const fee = formatCredits(feeK)
    /** A deal's text without its fee, which the page writes on the right of its first row. */
    const plain = (text: string) => text.replace(fee, '').replace(/\s+/g, ' ').trim()
    /** The rows of the page `testId` whose key starts with `prefix`, joined by deal. */
    const deals = async (testId: string, prefix: string) => {
      const rows = await p.getByTestId(testId).locator(`.sr-only p[data-row^="${prefix}"]`).evaluateAll((els) => els.map((e) => [e.getAttribute('data-row')!, e.textContent ?? ''] as const))
      const out = new Map<string, string>()
      for (const [key, text] of rows) {
        const deal = key.replace(/:\d+$/, '')
        out.set(deal, `${out.get(deal) ?? ''} ${text}`.replace(/\s+/g, ' ').trim())
      }
      return out
    }
    await p.getByTestId('tab-home').tap()
    await homeSettled(p, 60_000)
    // a tap on page 100 writes the rows still to come at once
    await p.getByTestId('tt-100').getByTestId('tt-scroll').tap()
    // page 100: the user's deals, the newest first: his move on the window's first day, then the agreement made on a matchday
    const home = await deals('tt-100', 'deal:')
    const agreed = [...home].find(([k]) => k.startsWith(`deal:pre-agreement-${id}-`))
    expect(agreed, 'page 100 lists the pre-agreement').toBeDefined()
    expect(plain(agreed![1])).toMatch(/ agrees to join .+ in January$/)
    expect(agreed![1]).toContain(fee)
    const moved = [...home].find(([k]) => k.startsWith(`deal:purchase-${id}-winter-1`))
    expect(moved, 'page 100 lists the move on the window\'s first day').toBeDefined()
    expect(moved![1]).not.toContain('agrees')
    expect(moved![1].endsWith(fee)).toBe(true)
    // Transfers: the agreement in the season's band, the move among the winter window's deals, both with the fee
    await openTransfers(p)
    await expect(p.getByTestId('screen-transfers')).toBeVisible()
    for (let n = 0; n < 20 && await p.getByTestId('btn-transfers-more').isVisible(); n++) await p.getByTestId('btn-transfers-more').tap()
    const list = [...(await deals('tt-120', 'deal:'))].filter(([k]) => k.endsWith(`-${id}`)).map(([, text]) => text)
    expect(list.filter((text) => text.includes(fee) && / agrees to join .+ in January$/.test(plain(text)))).toHaveLength(1)
    expect(list.filter((text) => !text.includes('agrees') && text.endsWith(fee))).toHaveLength(1)
    await transfersToHome(p)
    await expect(p.getByTestId('screen-home')).toBeVisible()
  })
})
