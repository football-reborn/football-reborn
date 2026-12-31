// (UI-341…UI-343, WM-93, WM-94, WM-97). Two careers on seed e2e-1 on an Android phone (360×780, DPR 3, touch), at Home after the
// draft. As the buyer: the talks panel for a listed clone shows the market value and the Listed mark only, at the phone and the
// MatePad in landscape (1200×673) and portrait (789×1084), with no line on the offer's size; an offer at 35% of the market value
// gets the seller's answer on the next window day. As the seller: a bench clone listed on day 1 refuses the best bid the user
// accepts (one-sale.ts), and Home's page 100 names his main reason. `G17N_SHOTS=<folder>` saves each screen as
// `<screen>-<phone|landscape|portrait>.png` there.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { formatMoney } from '../src/i18n/t.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerDecisions, closeFilters, fillFee, homeAfter, nextWindowDay, openEnded, openFilters, openOwnSquad, toTransfer, toHome, marketShows } from './flow.ts'
import { oneRefusal, type OneRefusal } from './one-sale.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const SEED = 'e2e-1'
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const
const SHOTS = process.env.G17N_SHOTS

/** With G17N_SHOTS, the screen at each size, `scrollTo` (a selector) brought to the centre; back to the phone after. */
async function shots(p: Page, screen: string, scrollTo?: string): Promise<void> {
  if (!SHOTS) return
  for (const s of SIZES) {
    await resize(p, s.size)
    if (scrollTo) await p.locator(scrollTo).first().evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await p.waitForTimeout(150)
    await p.screenshot({ path: `${SHOTS}/${screen}-${s.tag}.png` })
  }
  await resize(p, PHONE.viewport)
}

/** Market › Search with only the transfer-listed clones worth at most the user's transfer budget. */
async function listedSearch(p: Page): Promise<void> {
  if (!(await p.getByTestId('screen-market').isVisible())) await p.getByTestId('tab-market').tap()
  await p.getByTestId('tab-market-search').tap()
  await expect(p.getByTestId('market-list').locator('.dt-row').first()).toBeVisible({ timeout: 30_000 })
  // every clone whatever his price, so the filter by value below is the only limit
  if ((await p.getByTestId('btn-market-reach-all').getAttribute('aria-pressed')) !== 'true') await p.getByTestId('btn-market-reach-all').tap()
  await openFilters(p, 'market')
  const count = p.getByTestId('market-count'), check = p.getByTestId('check-market-listed')
  if (!(await check.isChecked())) {
    const before = await count.getAttribute('data-count')
    await check.tap()
    await expect(check).toBeChecked()
    await expect(count).not.toHaveAttribute('data-count', before!)
  }
  const budget = String(Number(await p.getByTestId('market-budget').getAttribute('data-k')))
  const max = p.getByTestId('input-market-max-value')
  // the highest value field takes millions
  if ((await max.inputValue()) !== String(Number(budget) / 1000)) {
    await max.fill(String(Number(budget) / 1000))
    await marketShows(p, { listedOnly: true, maxValueK: Number(budget) })   // no listed clone may be worth more than the budget
  }
  await closeFilters(p, 'market')
}

/** The listed clones of a club in Search, in the list's order. */
const listedOffers = (p: Page) => p.getByTestId('market-list').locator('li:has([data-testid="row-club"]) [data-testid^="btn-market-offer-"]')

/** Home's Next window day, every reply walked away from first. */
async function nextDay(p: Page): Promise<void> {
  await p.getByTestId('tab-home').tap()
  await homeAfter(p, 60_000)
  await answerDecisions(p)
  const day = await p.getByTestId('home-phase').innerText()
  await nextWindowDay(p)
  await expect(p.getByTestId('home-phase')).not.toHaveText(day, { timeout: 60_000 })
}

test.describe('the talks panel and a low offer for a listed clone on an Android phone at 360×780', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, SEED)
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-341: before an offer for a listed clone the talks panel shows the market value and the For sale mark only, no likely fee and no other estimate of the price, and no line on the offer\'s size, at the phone and the MatePad in landscape and portrait', async () => {
    await listedSearch(p)
    const dialog = p.getByTestId('negotiation-dialog')
    await listedOffers(p).first().tap()
    await toTransfer(p)
    await expect(dialog).toBeVisible()
    // the market value is the panel's one fact before an offer, and no line names a likely fee
    await expect(dialog.getByTestId('fee-value')).toBeVisible()
    const value = Number(await dialog.getByTestId('fee-value').getAttribute('data-k'))
    await expect(dialog.getByTestId('fee-value')).toHaveText(formatMoney(value))
    const labels = await dialog.locator('dl.contract-facts dt').allTextContents()
    expect(labels).toEqual([en['fee.value']])
    await expect(dialog.getByTestId('fee-likely')).toHaveCount(0)
    await expect(dialog).not.toContainText(/likely/i)
    await expect(dialog.getByTestId('fee-listed')).toHaveText(en['card.listed'])
    for (const s of SIZES) {
      await resize(p, s.size)
      await expect.soft(dialog.getByTestId('fee-value'), s.tag).toBeVisible()
      await expect.soft(dialog.getByTestId('fee-listed'), s.tag).toBeVisible()
      // an offer at a third of the market value: no line on its size, and no red line within the budget
      const value = Number(await dialog.getByTestId('fee-value').getAttribute('data-k'))
      await fillFee(dialog, Math.floor(value / 3))
      await expect.soft(dialog.getByTestId('fee-lowball'), s.tag).toHaveCount(0)
      if (!(await dialog.getByTestId('fee-over-budget').count())) expect.soft(await dialog.locator('.text-danger:visible').count(), `${s.tag}: a red line`).toBe(0)
      // the market value on one line, inside the panel
      const box = await dialog.getByTestId('fee-value').evaluate((el) => {
        const r = el.getBoundingClientRect(), d = el.closest('[role="dialog"]')!.getBoundingClientRect()
        return { oneLine: r.height < 2 * parseFloat(getComputedStyle(el).fontSize), inside: r.left >= d.left && r.right <= d.right }
      })
      expect.soft(box.oneLine, `${s.tag}: the value on one line`).toBe(true)
      expect.soft(box.inside, `${s.tag}: the value inside the panel`).toBe(true)
    }
    await resize(p, PHONE.viewport)
    await fillFee(dialog, Number(await dialog.getByTestId('fee-value').getAttribute('data-k')))
    await shots(p, 'talks-listed')
    await p.getByTestId('btn-fee-back').tap()
    await expect(dialog).toHaveCount(0)
  })

  test('UI-342: an offer at 35% of the market value for a listed clone is sent with no warning and gets the seller\'s answer on the next window day: the talks ended with the reason in plain words, or his reply waiting for the user', async ({}, info) => {
    test.setTimeout(300_000)
    await listedSearch(p)
    const dialog = p.getByTestId('negotiation-dialog')
    const offers = listedOffers(p)
    // the first listed clone whose 35% fits the budget less the fees committed
    let id = 0
    for (let i = 0; i < Math.min(10, await offers.count()) && !id; i++) {
      await offers.nth(i).tap()
      await toTransfer(p)
      await expect(dialog).toBeVisible()
      await expect(dialog.getByTestId('fee-value')).toBeVisible()
      const value = Number(await dialog.getByTestId('fee-value').getAttribute('data-k'))
      await fillFee(dialog, Math.floor(value * 0.35))
      if (await dialog.getByTestId('fee-over-budget').count()) { await p.getByTestId('btn-fee-back').tap(); continue }
      await expect(dialog.getByTestId('fee-lowball')).toHaveCount(0)
      id = Number(await dialog.getAttribute('data-clone'))
      await dialog.getByTestId('btn-fee-offer').tap()
      await expect(dialog).toHaveCount(0)
    }
    expect(id, 'a listed clone whose 35% fits the budget').toBeGreaterThan(0)
    await p.getByTestId('tab-market-negotiations').tap()
    await expect(p.getByTestId('negotiations-theirs').locator(`[data-testid="negotiation"][data-clone="${id}"]`)).toBeVisible()
    await nextDay(p)
    await homeAfter(p, 60_000)
    const reply = p.locator(`[data-testid="decision"][data-clone="${id}"]`)
    if (await reply.count()) {
      // a yes (the terms open) or a counter, waiting for the user
      info.annotations.push({ type: 'answer', description: 'reply' })
      await expect(reply).toBeVisible()
      await shots(p, 'low-offer-answer', `[data-testid="decision"][data-clone="${id}"]`)
      return
    }
    if (!(await p.getByTestId('screen-market').isVisible())) await p.getByTestId('tab-market').tap()
    await p.getByTestId('tab-market-negotiations').tap()
    await openEnded(p)
    const ended = p.locator(`[data-testid="negotiation-ended"][data-clone="${id}"]`)
    await expect(ended).toHaveAttribute('data-end', /^(rejected|refused)$/)
    const end = (await ended.getAttribute('data-end')) as 'rejected' | 'refused'
    info.annotations.push({ type: 'answer', description: end })
    await expect(ended.getByTestId('negotiation-end')).toHaveText(en[`negotiations.end.${end}`])
    await shots(p, 'low-offer-answer', `[data-testid="negotiation-ended"][data-clone="${id}"]`)
  })
})

/** Page 100's fell-through lines for clone `id`, newest first, each line's wrapped rows joined (as one-sale.spec.ts reads them). */
async function fellThrough(p: Page, id: number): Promise<string[]> {
  const rows = await p.getByTestId('tt-100').locator(`.sr-only p[data-row^="deal:fell-through-${id}-"]`)
    .evaluateAll((els) => els.map((e) => ({ key: e.getAttribute('data-row')!, text: (e.textContent ?? '').trim() })))
  const lines = new Map<string, string[]>()
  for (const r of rows) {
    const k = r.key.replace(/:\d+$/, '')
    lines.set(k, [...(lines.get(k) ?? []), r.text])
  }
  return [...lines.values()].map((l) => l.join(' '))
}

test.describe('a clone of the user\'s club refuses the bid the user accepts, on an Android phone at 360×780', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let sale: OneRefusal
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    sale = oneRefusal(SEED)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, SEED)
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-343: when the clone refuses the buyer whose bid the user accepted, Home\'s page 100 says so in one line naming the buyer and his main reason, and he stays at the user\'s club', async () => {
    test.setTimeout(600_000)
    await openOwnSquad(p)
    await p.getByTestId(`open-card-${sale.cloneId}`).first().tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    await p.getByTestId('btn-card-list').tap()
    await expect(p.getByTestId('card-listed')).toHaveText(en['squad.listed'])
    await p.getByTestId('btn-card-close').tap()
    for (let d = 1; d < sale.day; d++) await nextDay(p)
    await p.getByTestId('tab-home').tap()
    const bids = p.locator(`[data-testid="decision"][data-clone="${sale.cloneId}"]`)
    await expect(bids).toBeVisible({ timeout: 60_000 })
    // the best bid: Accept, then Confirm the sale
    const row = bids.locator('[data-testid="bid-row"]').first()
    const accept = sale.bids > 1 ? p.getByTestId(`btn-accept-${await row.getAttribute('data-negotiation')}`) : bids.locator('[data-testid^="btn-accept-"]').first()
    await accept.tap()
    await expect(accept).toHaveText(new RegExp(`^${en['decisions.confirm-sale-amount'].replace('{amount}', '').trim()}`))
    await accept.tap()
    await expect(accept).toHaveCount(0)
    const reason = en[`news.fell-through.refused.${sale.refusal}` as keyof typeof en]
    await expect.poll(async () => {
      const lines = await fellThrough(p, sale.cloneId)
      return lines.length === 1 && lines[0].endsWith(`fell through: ${reason}`)
    }, { timeout: 30_000 }).toBe(true)
    const [line] = await fellThrough(p, sale.cloneId)
    expect(/^(.+)'s deal for (.+) fell through: (.+)$/.exec(line)?.[3], line).toBe(reason)
    await shots(p, 'refusal-line', '[data-testid="tt-100"]')
    // he is still the user's, listed
    await openOwnSquad(p)
    await expect(p.locator(`li:has([data-testid="pick-${sale.cloneId}"]) [data-testid="listed-tag"]`)).toHaveText(en['squad.listed'])
  })
})
