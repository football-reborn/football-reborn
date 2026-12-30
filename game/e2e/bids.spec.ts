// UI-356…UI-359, UI-3461, DEC-99, a card of two bids for one keeper with Accept, Decline and Negotiate on each bid and Decline all under
// them. A career on seed e2e-1 on an Android phone (360×780, DPR 3, touch): the bench clone one-sale.ts' twoBids finds, listed from
// his card on day 1, draws two bids on one window day. The card's head names no club and no bid; each bid row carries its own
// Accept, Negotiate and Decline, laid out at the phone and the MatePad in landscape (1200×673) and portrait (789×1084); a row's
// Negotiate opens that club's talks; Decline on a row ends that bid alone. The tests share one career and run in order; after a
// failure Playwright starts a new worker, whose beforeAll plays the career to the day again. `G17P_SHOTS=<folder>` saves the card
// as `<screen>-<phone|landscape|portrait>.png`.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerDecisions, bootReady, homeAfter, newCareer, nextWindowDay, openOwnSquad } from './flow.ts'
import { onBidSeed, twoBids } from './one-sale.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const
const SHOTS = process.env.G17P_SHOTS
const TOUCH_MIN = 44

/** Start → the first coach → his first name → Draw all → the suggested club → Start career → Auto-complete → Home. */
async function toHome(p: Page, seed: string): Promise<void> {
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

/** Home's Next window day, every reply walked away from first. */
async function nextDay(p: Page): Promise<void> {
  await p.getByTestId('tab-home').tap()
  await homeAfter(p, 60_000)
  await answerDecisions(p)
  const day = await p.getByTestId('home-phase').innerText()
  await nextWindowDay(p)
  await expect(p.getByTestId('home-phase')).not.toHaveText(day, { timeout: 60_000 })
}

/** With G17P_SHOTS, `card` at each size; back to the phone after. */
async function shots(p: Page, screen: string, card: Locator): Promise<void> {
  if (!SHOTS) return
  for (const s of SIZES) {
    await resize(p, s.size)
    await card.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await p.waitForTimeout(150)
    await card.screenshot({ path: `${SHOTS}/${screen}-${s.tag}.png` })
  }
  await resize(p, PHONE.viewport)
}

interface Bid { id: number; club: number; k: number; name: string }

/** The card's bid rows in order, each with its negotiation, its club, its fee and the club's name as the row writes it. */
async function bidsOf(card: Locator): Promise<Bid[]> {
  const head = en['deal.bid-row'].replace('{club}', '').trim()
  return card.locator('[data-testid="bid-row"]').evaluateAll((els, word) => els.map((e) => ({
    id: Number(e.getAttribute('data-negotiation')), club: Number(e.getAttribute('data-club')), k: Number(e.getAttribute('data-k')),
    name: ((e as HTMLElement).innerText.split(` ${word}`)[0] ?? '').trim(),
  })), head)
}

type Box = { x: number; y: number; width: number; height: number }
const box = async (l: Locator): Promise<Box> => (await l.boundingBox())!
const apart = (a: Box, b: Box) => a.x + a.width <= b.x + 0.5 || b.x + b.width <= a.x + 0.5 || a.y + a.height <= b.y + 0.5 || b.y + b.height <= a.y + 0.5
const inside = (a: Box, o: Box) => a.x >= o.x - 0.5 && a.y >= o.y - 0.5 && a.x + a.width <= o.x + o.width + 0.5 && a.y + a.height <= o.y + o.height + 0.5

test.describe('two bids for one of the user\'s clones, each answered on its own, on an Android phone at 360×780', () => {
  let p: Page
  let sale: ReturnType<typeof twoBids> & { seed: string }
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(600_000)
    sale = onBidSeed(twoBids)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, sale.seed)
    await openOwnSquad(p)
    await p.getByTestId(`open-card-${sale.cloneId}`).first().tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    await p.getByTestId('btn-card-list').tap()
    await expect(p.getByTestId('card-listed')).toHaveText(en['squad.listed'])
    await p.getByTestId('btn-card-close').tap()
    for (let d = 1; d < sale.day; d++) await nextDay(p)
    await p.getByTestId('tab-home').tap()
    await expect(p.locator(`[data-testid="decision"][data-kind="bids"][data-clone="${sale.cloneId}"]`)).toHaveAttribute('data-count', '2', { timeout: 60_000 })
  })
  test.afterAll(async () => { await p.context().close() })
  const card = () => p.locator(`[data-testid="decision"][data-kind="bids"][data-clone="${sale.cloneId}"]`)

  test('UI-358: with two bids the card\'s head names no club and no bid; each row names its club and bid with its own Accept, Negotiate and Decline; a fact that differs between the bids stands on the rows; Decline all under the rows', async () => {
    const group = card()
    await group.scrollIntoViewIfNeeded()
    await shots(p, 'two-bids', group)
    const bids = await bidsOf(group)
    expect(bids).toHaveLength(2)
    const head = group.getByTestId('deal-facts')
    await expect(head.getByTestId('deal-status')).toHaveText(`${en['card.transfer-status']}: ${en['squad.listed']}`)
    // the first line says how many clubs want him, no club named
    const first = head.getByTestId('deal-direction')
    await expect(first).toHaveAttribute('data-club', '')
    await expect(first).toContainText(en['deal.sale-bids'].split('{count}')[1].split('{name}')[0].trim())
    for (const b of bids) await expect(head).not.toContainText(b.name)
    // no bid in the head, no line on other clubs bidding
    await expect(head.getByTestId('deal-theirs')).toHaveCount(0)
    await expect(head.getByTestId('deal-other-bids')).toHaveCount(0)
    // what every bid shares, once
    for (const id of ['deal-stage', 'deal-wage', 'deal-value', 'deal-bill-after']) await expect(head.getByTestId(id)).toHaveCount(1)
    // the budget after the sale: once in the head when both bids leave it reading the same, else on each row with its own figure
    const rows = group.locator('[data-testid="bid-row"]')
    const after = await rows.getByTestId('bid-budget-after').evaluateAll((els) => els.map((e) => ({ k: Number(e.getAttribute('data-k')), text: e.textContent })))
    if (after.length === 0) await expect(head.getByTestId('deal-budget-after')).toHaveCount(1)
    else {
      expect(after).toHaveLength(2)
      await expect(head.getByTestId('deal-budget-after')).toHaveCount(0)
      expect(after[0].k - after[1].k).toBe(bids[0].k - bids[1].k)
      expect(after[0].text).not.toBe(after[1].text)
    }
    for (const [i, b] of bids.entries()) {
      const row = rows.nth(i)
      await expect(row.getByTestId('bid-club')).toContainText(b.name)
      for (const key of [`btn-accept-${b.id}`, `btn-negotiate-n-${b.id}`, `btn-walk-away-${b.id}`]) await expect(row.getByTestId(key)).toBeVisible()
      await expect(row.getByTestId(`btn-walk-away-${b.id}`)).toHaveText(en['decisions.decline-bid'])
      await expect(row.getByTestId(`btn-negotiate-n-${b.id}`)).toHaveText(en['decisions.negotiate'])
    }
    const all = group.getByTestId(`btn-decline-all-${sale.cloneId}`)
    await expect(all).toHaveText(en['deal.decline-all'])
    expect((await box(all)).y).toBeGreaterThanOrEqual((await box(rows.last())).y + (await box(rows.last())).height - 0.5)
  })

  test('UI-359: at the phone and the MatePad in landscape and portrait each bid row\'s keys are 44 px tall or more, inside the card, apart, and clear of the row\'s club and bid; nothing scrolls sideways', async () => {
    const group = card()
    const bids = await bidsOf(group)
    try {
      for (const s of SIZES) {
        await resize(p, s.size)
        await group.scrollIntoViewIfNeeded()
        const frame = await box(group)
        for (const b of bids) {
          const row = group.locator(`[data-testid="bid-row"][data-negotiation="${b.id}"]`)
          const line = await box(row.getByTestId('bid-club'))
          const keys = [`btn-decline-all-${sale.cloneId}`, `btn-accept-${b.id}`, `btn-negotiate-n-${b.id}`, `btn-walk-away-${b.id}`]
          const boxes = await Promise.all(keys.map((k) => box(group.getByTestId(k))))
          for (const [i, k] of boxes.entries()) {
            expect.soft(k.height, `${s.tag}: ${keys[i]} is ${TOUCH_MIN} px tall or more`).toBeGreaterThanOrEqual(TOUCH_MIN)
            expect.soft(inside(k, frame), `${s.tag}: ${keys[i]} lies inside the card`).toBe(true)
            expect.soft(apart(k, line), `${s.tag}: ${keys[i]} clears the row's club and bid`).toBe(true)
            for (const [j, o] of boxes.entries()) if (j > i) expect.soft(apart(k, o), `${s.tag}: ${keys[i]} and ${keys[j]} are apart`).toBe(true)
          }
        }
        const sideways = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        expect.soft(sideways, `${s.tag}: the page does not scroll sideways`).toBeLessThanOrEqual(0)
      }
    } finally {
      await resize(p, PHONE.viewport)
    }
  })

  test('UI-357: Negotiate on the second bid\'s row opens the talks with that row\'s club; Back returns to the card with both bids', async () => {
    const group = card()
    const [, second] = await bidsOf(group)
    await group.getByTestId(`btn-negotiate-n-${second.id}`).tap()
    const dialog = p.getByTestId('negotiation-dialog')
    await expect(dialog).toHaveAttribute('data-negotiation', String(second.id))
    await expect(dialog.locator('#fee-title')).toContainText(second.name)
    await p.getByTestId('btn-fee-back').tap()
    await expect(dialog).toHaveCount(0)
    await expect(group).toHaveAttribute('data-count', '2')
  })

  test('UI-3461: his card lists both bids under Open negotiations, each with its Negotiate, which opens that club\'s talks over the card; Back returns to the card', async () => {
    const bids = await bidsOf(card())
    await openOwnSquad(p)
    await p.getByTestId(`open-card-${sale.cloneId}`).first().tap()
    const dialog = p.getByTestId('dialog-card')
    await expect(dialog).toHaveAttribute('data-current', 'true')
    const talks = dialog.getByTestId('card-talks')
    await expect(talks.getByRole('heading')).toHaveText(en['market.open'])
    await expect(talks.getByTestId('card-talk')).toHaveCount(2)
    await shots(p, 'card-talks', dialog)
    await shots(p, 'card-talks-list', talks)
    for (const bid of bids) {
      const talk = talks.locator(`[data-negotiation="${bid.id}"]`)
      await expect(talk).toContainText(bid.name)
      const key = talk.getByTestId(`btn-card-talk-${bid.id}`)
      await key.scrollIntoViewIfNeeded()
      expect((await box(key)).height).toBeGreaterThanOrEqual(TOUCH_MIN)
      await key.tap()
      const sheet = p.getByTestId('negotiation-dialog')
      await expect(sheet).toHaveAttribute('data-negotiation', String(bid.id))
      await p.getByTestId('btn-fee-back').tap()
      await expect(sheet).toHaveCount(0)
      await expect(dialog).toBeVisible()
    }
    await p.getByTestId('btn-card-close').tap()
    await p.getByTestId('tab-home').tap()
    await expect(card()).toHaveAttribute('data-count', '2')
  })

  test('UI-356: Decline on the best bid\'s row ends that bid alone; the other club\'s bid stays as his one decision, its talks open', async () => {
    const group = card()
    const [best, other] = await bidsOf(group)
    await group.getByTestId(`btn-walk-away-${best.id}`).tap()
    await expect(p.getByTestId(`btn-walk-away-${best.id}`)).toHaveCount(0)
    await expect(group).toHaveCount(0)
    const left = p.locator(`[data-testid="decision"][data-clone="${sale.cloneId}"]`)
    await expect(left).toHaveCount(1)
    await expect(left).toHaveAttribute('data-negotiation', String(other.id))
    await expect(left.getByTestId('deal-direction')).toHaveAttribute('data-club', String(other.club))
    await expect(left.getByTestId('deal-direction')).toContainText(other.name)
    await expect(left.getByTestId('deal-theirs')).toHaveAttribute('data-k', String(other.k))
    await left.scrollIntoViewIfNeeded()
    await shots(p, 'one-declined', left)
    // its talks are open: its Negotiate opens them with that club
    await left.getByTestId(`btn-negotiate-n-${other.id}`).tap()
    const dialog = p.getByTestId('negotiation-dialog')
    await expect(dialog).toHaveAttribute('data-negotiation', String(other.id))
    await expect(dialog.locator('#fee-title')).toContainText(other.name)
    await p.getByTestId('btn-fee-back').tap()
    await expect(dialog).toHaveCount(0)
    await expect(left).toHaveCount(1)
  })
})
