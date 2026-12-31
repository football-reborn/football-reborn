// UI-253, WM-41, WM-99: a purchase that would leave the seller below the squad minimum waits until it signs a replacement. A career
// on seed e2e-1 on an Android phone (360×780, DPR 3): the user buys a listed clone whose club is at its squad minimum for his role;
// the fee and the terms are agreed as usual, the deal waits for the seller's replacement, and it completes once the replacement
// joined. An AI seller signs the best free agent of the role at once, so the test starts from a prepared save with no
// free agent of the role (waiting-sale.ts), which also finds the day, the clone and how many days the wait lasts.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { formatDate, summerDayDate } from '../src/i18n/t.ts'
import { WINDOW_DAYS, WM41 } from '../src/worker/protocol.ts'
import { answerDecisions, closeFilters, fillFee, homeAfter, nextWindowDay, openEnded, openFilters, openOwnSquad, resumeSave, toHome, toTransfer } from './flow.ts'
import { shots } from './shots.ts'
import { userWaitingSale, waitingSale, type UserWaitingSale, type WaitingSale } from './waiting-sale.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
let seed = SEED
const ANDROID = {
  viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
}
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

/** Home's Next window day, every reply but the talks `keep` walked away from first. */
async function nextDay(p: Page, keep?: number): Promise<void> {
  await p.getByTestId('tab-home').tap()
  await homeAfter(p, 60_000)
  await answerDecisions(p, keep)
  const day = await p.getByTestId('home-phase').innerText()
  await nextWindowDay(p)
  await expect(p.getByTestId('home-phase')).not.toHaveText(day, { timeout: 60_000 })
}

async function toNegotiations(p: Page): Promise<void> {
  await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  await p.getByTestId('tab-market-negotiations').tap()
  if ((await p.getByTestId('btn-negotiations-open').getAttribute('aria-pressed')) !== 'true') await p.getByTestId('btn-negotiations-open').tap()
  await expect(p.getByTestId('market-negotiations')).toBeVisible()
}

test.describe('a purchase at the seller\'s squad minimum on an Android phone at 360×780', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let sale: WaitingSale
  test.beforeAll(async ({ browser }) => {
    // the replay tries up to four purchases a day until the day one waits and completes within 10 days
    test.setTimeout(600_000)
    sale = await waitingSale(SEED)
    const context = await newChosenContext(browser, { ...ANDROID, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await resumeSave(p, sale.saved)
  })
  test.afterAll(async () => { await p.context().close() })

  /** The box of `l` lies inside the viewport. */
  async function inView(l: Locator): Promise<void> {
    const box = (await l.boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.y + box.height).toBeLessThanOrEqual(ANDROID.viewport.height)
  }

  test('UI-253: the user\'s purchase of a listed clone whose club is at its squad minimum is agreed, waits for the seller\'s replacement with the role and the window\'s end on the terms sheet and the Negotiations pane, offers only Back meanwhile, and completes once the replacement joined', async () => {
    test.setTimeout(900_000)
    for (let d = 1; d < sale.day; d++) await nextDay(p)
    // the listed clone at his club's minimum, from the search: listed only, up to his market value
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    const count = p.getByTestId('market-count')
    let before = await count.getAttribute('data-count')
    await openFilters(p, 'market')
    await p.getByTestId('check-market-listed').tap()
    await expect(count).not.toHaveAttribute('data-count', before!)
    before = await count.getAttribute('data-count')
    // the highest value field takes millions
    await p.getByTestId('input-market-max-value').fill(String(sale.valueK / 1000))
    await expect(count).not.toHaveAttribute('data-count', before!)
    await closeFilters(p, 'market')
    const row = p.getByTestId(`row-clone-${sale.cloneId}`).locator('xpath=ancestor::li[1]')
    await expect(row).toHaveCount(1)
    const club = (await row.getByTestId('row-club').textContent())!.trim()
    expect(club).not.toBe('')
    await row.getByTestId(`btn-market-offer-${sale.cloneId}`).tap()
    await toTransfer(p)
    const dialog = p.getByTestId('negotiation-dialog')
    await expect(dialog).toBeVisible()
    // a listed clone's offer starts at his asking price; the row offers his market value
    await fillFee(p, sale.valueK)
    await expect(p.getByTestId('fee-sends')).toHaveAttribute('data-k', String(sale.valueK))
    await p.getByTestId('btn-fee-offer').tap()
    await expect(dialog).toHaveCount(0)
    // the next day the seller agrees the fee, as with any club: the personal terms wait for the user, who offers the clone's ask
    await toNegotiations(p)
    const talk = p.locator(`[data-testid="negotiation"][data-clone="${sale.cloneId}"]`)
    const id = Number(await talk.getAttribute('data-negotiation'))
    await nextDay(p, id)
    await toNegotiations(p)
    await expect(p.getByTestId('negotiations-waiting').locator(`[data-negotiation="${id}"]`)).toBeVisible()
    await p.getByTestId(`btn-negotiate-${id}`).tap()
    const sheet = p.locator('[data-testid="terms-sheet"][data-turn="user"]')
    await expect(sheet).toBeVisible()
    await p.getByTestId('btn-terms-counter').tap()
    await expect(sheet).toHaveCount(0)
    // the day after, the clone agrees: the deal waits for the seller's replacement, named with the role and the window's end
    await nextDay(p)
    await p.getByTestId('tab-home').tap()
    await shots(p, 'waits-news', p.getByTestId('tt-100').getByText(/agrees terms/))
    await toNegotiations(p)
    const params = { club, role: en[`waits.role.${sale.role}` as keyof typeof en], min: WM41.roleMin[sale.role as keyof typeof WM41.roleMin], until: formatDate(summerDayDate(1, WINDOW_DAYS.summer)) }
    const stage = p.getByTestId('negotiations-theirs').locator(`[data-negotiation="${id}"] [data-testid="negotiation-stage"]`)
    await expect(stage).toHaveAttribute('data-waits', sale.role)
    await expect(stage).toHaveText(fill(en['negotiations.waits'], params))
    await p.getByTestId(`btn-negotiate-${id}`).tap()
    const waits = p.getByTestId('terms-waits')
    await expect(waits).toHaveText(fill(en['terms.waits'], params))
    await expect(waits).toHaveAttribute('data-window', 'summer')
    await inView(waits)
    await shots(p, 'waits-terms', waits)
    // nothing to send while it waits: no wage, no length, no walk-away, no offer
    for (const key of ['input-terms-wage', 'btn-terms-walk-away', 'btn-terms-counter', 'btn-terms-accept']) await expect(p.getByTestId(key)).toHaveCount(0)
    await p.getByTestId('btn-terms-back').tap()
    await expect(p.getByTestId('terms-sheet')).toHaveCount(0)
    // after the wait, the seller's replacement has joined: the deal completes and the clone is the user's
    for (let d = 0; d < sale.waitDays; d++) await nextDay(p)
    await toNegotiations(p)
    await openEnded(p)
    const ended = p.locator(`[data-testid="negotiation-ended"][data-negotiation="${id}"]`)
    await expect(ended).toHaveAttribute('data-end', 'completed')
    await expect(ended.getByTestId('negotiation-end')).toHaveText(en['negotiations.end.completed'])
  })
})

/** The squad line's count of `role`, as Home's squad line reads it. */
const WORDS = { P: 'goalkeepers', D: 'defenders', M: 'midfielders', F: 'forwards' } as const

test.describe('a sale at the user\'s squad minimum on an Android phone at 360×780', () => {
  test.describe.configure({ mode: 'serial' })
  const SEEDS = ['e2e-1', 'e2e-4', 'e2e-2', 'e2e-3', 'e2e-5', 'e2e-6']
  let p: Page
  let sale: UserWaitingSale
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(600_000)
    let found: UserWaitingSale | undefined
    for (const s of SEEDS) {
      try { found = userWaitingSale(s); seed = s; break } catch { /* no such sale on this seed: the next one */ }
    }
    if (!found) throw new Error(`waiting-sale.ts: no seed of ${SEEDS.join(', ')} holds the sale`)
    sale = found
    const context = await newChosenContext(browser, { ...ANDROID, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, seed)
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-659: Home\'s notice of a sale that waits names the role, the squad\'s count and the minimum, says the sale cannot go through until the user signs one, gives the last day as a date and that otherwise the sale falls through and the clone stays, and its key opens the Market on that role', async () => {
    test.setTimeout(600_000)
    // the clone listed from his card on day 1, the days to the one his bid waits
    await openOwnSquad(p)
    await p.getByTestId(`open-card-${sale.cloneId}`).first().tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    await p.getByTestId('btn-card-list').tap()
    await expect(p.getByTestId('card-listed')).toHaveText(en['squad.listed'])
    await p.getByTestId('btn-card-close').tap()
    for (let d = 1; d < sale.bidDay; d++) await nextDay(p)
    // the best bid accepted and the sale confirmed, then the days to the one the deal agreed waits
    await p.getByTestId('tab-home').tap()
    // a single bid is a negotiation-reply of its own, without the group's data-kind="bids"; a sale still takes two taps
    const group = p.locator(`[data-testid="decision"][data-kind="bids"][data-clone="${sale.cloneId}"]`)
    const single = p.locator(`[data-testid="decision"][data-kind="negotiation-reply"][data-clone="${sale.cloneId}"][data-side="seller"]`)
    await expect(group.or(single)).toBeVisible({ timeout: 60_000 })
    const id = await group.count()
      ? await group.locator('[data-testid="bid-row"]').first().getAttribute('data-negotiation')
      : await single.getAttribute('data-negotiation')
    const accept = p.getByTestId(`btn-accept-${id!}`)
    await accept.tap()
    await accept.tap()
    await expect(accept).toHaveCount(0)
    // his role brought down to its minimum with him, so his sale would leave it under: the clones the finder released, from their cards
    await openOwnSquad(p)
    for (const { id, academy } of sale.released) {
      await p.getByTestId(`open-card-${id}`).first().tap()
      await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
      await p.getByTestId('btn-card-release').tap()
      await p.getByTestId('btn-release-confirm').tap()
      // an academy clone's release discards him and closes his card (WM-40); any other's card says he is released
      if (!academy) {
        await expect(p.getByTestId('card-released')).toBeVisible()
        await p.getByTestId('btn-card-close').tap()
      }
      await expect(p.getByTestId('dialog-card')).toHaveCount(0)
    }
    for (let d = sale.bidDay; d < sale.waitDay; d++) await nextDay(p)
    // the notice: the role, the count and the minimum, the last day, the fall-through, and the key
    await p.getByTestId('tab-home').tap()
    const deal = p.locator(`[data-testid="waits-notice-deal"][data-clone="${sale.cloneId}"]`)
    await expect(deal).toBeVisible({ timeout: 60_000 })
    await expect(deal).toHaveAttribute('data-role', sale.role)
    const role = sale.role as keyof typeof WM41.roleMin
    const squad = (await p.getByTestId('home-squad').innerText()).replace(/\s+/g, ' ')
    const count = Number(new RegExp(`(\\d+) ${WORDS[role]}`).exec(squad)![1])
    const key = p.getByTestId(`btn-waits-find-${(await deal.getAttribute('data-negotiation'))!}`)
    const params = { role: en[`waits.role.${role}` as keyof typeof en], count, min: WM41.roleMin[role], until: formatDate(summerDayDate(1, WINDOW_DAYS.summer)) }
    const escape = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const line = escape(fill(en['home.waits.line'], { ...params, name: '@@name@@', club: '@@club@@' })).replace('@@name@@', '.+').replace('@@club@@', '.+')
    await expect(deal).toHaveText(new RegExp(`^${line}\\s*${escape(fill(en['home.waits.find'], params))}$`))
    await expect(key).toHaveText(fill(en['home.waits.find'], params))
    await shots(p, 'waits-home', deal)
    // the key opens the Market on that role
    await key.tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await expect(p.getByTestId(`btn-market-role-${role}`)).toHaveAttribute('aria-pressed', 'true')
  })
})
