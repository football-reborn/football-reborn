// (UI-361…UI-366, WM-90, WM-99, WM-113). One career on seed e2e-3 (e2e-1 before) on an Android phone (360×780, DPR 3, touch), at
// Home after the draft: on summer-window day 1 the user places the five bids answers.ts finds by playing the same career in the
// engine, each from Market › Search. On day 2 the Home's page 100 prints the seller's no and the clone's refusal with his reason
// under "Your offers", and none of the two counters waiting for the user, which stay decision cards; each card shows the budget
// now, equal to the Market screen's; the card whose ask is above the budget has Accept disabled with the line saying why, and the
// card within it is accepted. The fourth bid's terms, offered at the clone's demand, are agreed: on day 3 the page prints the
// purchase done once, under "Your offers" and not among the deals. `G17Q_SHOTS=<folder>` saves the talks panel, the card and the
// two pages at the phone and the MatePad in landscape (1200×673) and portrait (789×1084) as
// `<screen>-<phone|landscape|portrait>.png`.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { formatCredits, formatMoney } from '../src/i18n/t.ts'
import { answersPlan, type AnswersPlan, type PlanBid, type Want } from './answers.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerDecisions, closeFilters, fillFee, goKey, homeAfter, openFilters, toTransfer, toHome } from './flow.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

// on Made-Up Legends 1.1 with WM-184 at 0.218, e2e-1's plan tapped the Market's M after D at a max value of 15,902k, both 1,411
// clones, so the count the role's search waits on did not change; on e2e-3 every filter step changes it
const SEED = 'e2e-3'
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const
const SHOTS = process.env.G17Q_SHOTS
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))
/** The words of a template between its placeholders. */
const parts = (text: string) => text.split(/\{\w+\}/).map((s) => s.trim()).filter(Boolean)

/** Page 100's rows as its reader gives them, all written. */
async function pageRows(p: Page): Promise<{ key: string | null; text: string }[]> {
  await p.getByTestId('tab-home').tap()
  // a tap on page 100 writes the rows still to come at once
  await p.getByTestId('tt-100').getByTestId('tt-scroll').tap()
  return p.getByTestId('tt-100').locator('.sr-only p').evaluateAll((els) => els.map((e) => ({ key: e.getAttribute('data-row'), text: e.textContent ?? '' })))
}
/**
 * Each item whose key starts with `prefix`: its first row (the figure on its right included), its words joined over its rows with
 * that figure taken out, and the index of its first row.
 */
function items(rows: { key: string | null; text: string }[], prefix: string, right = ''): Map<string, { first: string; text: string; row: number }> {
  const out = new Map<string, { first: string; text: string; row: number }>()
  const squash = (t: string) => t.replace(/\s+/g, ' ').trim()
  rows.forEach((r, i) => {
    if (!r.key?.startsWith(prefix)) return
    const item = r.key.replace(/:\d+$/, ''), was = out.get(item)
    const words = was ? r.text : right && squash(r.text).endsWith(right) ? squash(r.text).slice(0, -right.length) : r.text
    out.set(item, { first: was?.first ?? squash(r.text), text: squash(`${was?.text ?? ''} ${words}`), row: was?.row ?? i })
  })
  return out
}

/** With G17Q_SHOTS, the screen at each size with `at` brought to the centre (page 100's row of that index, or a selector). */
async function shots(p: Page, screen: string, at?: number | string): Promise<void> {
  if (!SHOTS) return
  for (const s of SIZES) {
    await resize(p, s.size)
    const el = typeof at === 'number' ? p.getByTestId('tt-100').locator(`.tt-grid > div:nth-child(${at + 1})`) : at ? p.locator(at).first() : null
    if (el) await el.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await p.waitForTimeout(150)
    await p.screenshot({ path: `${SHOTS}/${screen}-${s.tag}.png` })
  }
  await resize(p, PHONE.viewport)
}

/** Home's Next window day, every reply left walked away from first; the phase's day is `day` after. */
async function nextDay(p: Page, day: number): Promise<void> {
  await p.getByTestId('tab-home').tap()
  await homeAfter(p, 60_000)
  await answerDecisions(p)
  await goKey(p, 'advance-window-day').tap()
  await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day }), { timeout: 60_000 })
}

/** Market › Search filtered to the bid's role and up to his market value, his row brought into the list; his talks panel opened. */
async function openTalks(p: Page, b: PlanBid): Promise<void> {
  await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  // each filter's search settled (the count changed) before the next is set and the row is looked for
  // the Search opens on the clones within reach; the plan's bids go over the whole list
  const all = p.getByTestId('btn-market-reach-all')
  if ((await all.getAttribute('aria-pressed')) !== 'true') { await all.tap(); await expect(all).toHaveAttribute('aria-pressed', 'true'); await p.waitForTimeout(600) }
  const count = p.getByTestId('market-count'), role = p.getByTestId(`btn-market-role-${b.role}`)
  // the role chips stand outside the sheet, so tap the chip before opening it
  if ((await role.getAttribute('aria-pressed')) !== 'true') {
    const before = await count.getAttribute('data-count')
    await role.tap()
    await expect(role).toHaveAttribute('aria-pressed', 'true')
    await expect(count).not.toHaveAttribute('data-count', before!, { timeout: 30_000 })
  }
  await openFilters(p, 'market')
  const before = await count.getAttribute('data-count')
  // the highest value field takes millions
  await p.getByTestId('input-market-max-value').fill(String(b.valueK / 1000))
  await expect(count).not.toHaveAttribute('data-count', before!, { timeout: 30_000 })
  await closeFilters(p, 'market')
  const row = p.getByTestId(`row-clone-${b.cloneId}`)
  for (let i = 0; i < 40 && !(await row.count()); i++) {
    const more = p.getByTestId('btn-market-more')
    if (await more.isVisible()) await more.tap()
    else await p.waitForTimeout(250)
  }
  await expect(row).toHaveCount(1)
  await row.locator('xpath=ancestor::li[1]').getByTestId(`btn-market-offer-${b.cloneId}`).tap()
  await toTransfer(p)
  await expect(p.getByTestId('negotiation-dialog')).toBeVisible()
}

test.describe('the answers to the user\'s own offers on the Home, on an Android phone at 360×780', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let plan: AnswersPlan
  const bid = (w: Want) => plan.bids.find((b) => b.want === w)!
  const card = (w: Want) => p.locator(`[data-testid="decision"][data-negotiation="${bid(w).negotiationId}"]`)
  let budgetK = 0

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(600_000)
    plan = answersPlan(SEED)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, SEED)
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
    // the five bids of the plan, in its order, each from the Market's search; the first talks panel saved before its offer
    for (const [i, b] of plan.bids.entries()) {
      await openTalks(p, b)
      if (i === 0) {
        await expect(p.getByTestId('fee-value')).toHaveAttribute('data-k', String(b.valueK))
        await expect(p.getByTestId('fee-likely')).toHaveCount(0)
        await shots(p, 'talks-panel')
      }
      await fillFee(p, b.feeK)
      await expect(p.getByTestId('fee-sends')).toHaveAttribute('data-k', String(b.feeK))
      await p.getByTestId('btn-fee-offer').tap()
      await expect(p.getByTestId('negotiation-dialog')).toHaveCount(0)
    }
    await nextDay(p, 2)
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-361: on the window day after the user\'s bid, the seller\'s no prints one line under Your offers: the club with a singular verb, the clone and the fee', async () => {
    const rows = await pageRows(p)
    const band = rows.findIndex((r) => r.text.trim() === en['news.answers'].toUpperCase())
    expect(band, 'the Your offers band').toBeGreaterThan(0)
    const b = bid('rejected'), lines = items(rows, `answer:${b.negotiationId}-`, formatCredits(b.feeK))
    expect([...lines.keys()]).toEqual([`answer:${b.negotiationId}-ended`])
    const line = lines.get(`answer:${b.negotiationId}-ended`)!
    expect(line.row).toBeGreaterThan(band)
    // the club's name, then "turns down your bid for", the clone and "and ends the talks"; the fee on the first row's right
    const [verb, end] = parts(en['news.answer.rejected'])
    expect(line.text).toMatch(new RegExp(`^\\S.* ${verb} .+ ${end}$`))
    expect(line.first.endsWith(formatCredits(b.feeK))).toBe(true)
    await shots(p, 'answers-day-2', band)
  })

  test('UI-362: the clone\'s refusal of the user\'s bid prints one line under Your offers with his main reason in plain words', async () => {
    const rows = await pageRows(p)
    const b = bid('refused'), lines = items(rows, `answer:${b.negotiationId}-`)
    expect([...lines.keys()]).toEqual([`answer:${b.negotiationId}-ended`])
    const text = lines.get(`answer:${b.negotiationId}-ended`)!.text
    expect(text).toContain(parts(en['news.answer.refused-why'])[0])
    expect(text).toContain(fill(en[`news.answer.refused.${plan.refusal}` as 'news.answer.refused.stay'], { seller: '' }).trim())
  })

  test('UI-364: a counter waiting for the user prints no line on the page and stays a decision card on the Home', async () => {
    const rows = await pageRows(p)
    for (const w of ['over', 'within'] as const) {
      expect(items(rows, `answer:${bid(w).negotiationId}-`).size, `${w}: no line`).toBe(0)
      await expect(card(w)).toBeVisible()
      await expect(card(w)).toHaveAttribute('data-side', 'buyer')
    }
    // the seller's yes to the fifth bid is an answer, the terms it opens a card
    expect([...items(rows, `answer:${bid('agreed').negotiationId}-`).keys()]).toEqual([`answer:${bid('agreed').negotiationId}-fee-agreed`])
    await expect(card('agreed')).toBeVisible()
  })

  test('UI-366: each purchase card shows the budget now beside the budget after, equal to the Market screen\'s, at the phone and the MatePad in landscape and portrait', async () => {
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('market-budget')).toBeVisible()
    budgetK = Number(await p.getByTestId('market-budget').getAttribute('data-k'))
    expect(budgetK).toBe(plan.budgetK)
    await p.getByTestId('tab-home').tap()
    for (const s of SIZES) {
      await resize(p, s.size)
      for (const w of ['over', 'within', 'agreed'] as const) {
        const now = card(w).getByTestId('deal-budget-now')
        await now.scrollIntoViewIfNeeded()
        await expect(now, `${w} at ${s.tag}`).toBeVisible()
        await expect(now).toHaveAttribute('data-k', String(budgetK))
        await expect(now).toHaveText(formatMoney(budgetK))
        await expect(now.locator('xpath=preceding-sibling::dt[1]')).toHaveText(en['deal.budget-now'])
        // beside Budget after: the next cell of the facts
        const after = card(w).getByTestId('deal-budget-after')
        if (await after.count()) {
          expect(await now.evaluate((el, a) => el.parentElement!.nextElementSibling === a!.parentElement, await after.elementHandle())).toBe(true)
        }
        const box = (await now.boundingBox())!, cardBox = (await card(w).boundingBox())!
        expect(box.x + box.width, `${w} at ${s.tag}: inside the card`).toBeLessThanOrEqual(cardBox.x + cardBox.width + 0.5)
      }
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-365: a purchase card whose ask is above the budget has Accept disabled and the line under the keys with both figures, Negotiate and End talks enabled; the card whose ask the budget covers is accepted', async () => {
    const over = bid('over'), c = card('over')
    const accept = c.getByTestId(`btn-accept-${over.negotiationId}`)
    await expect(accept).toBeDisabled()
    await expect(c.getByTestId(`btn-negotiate-n-${over.negotiationId}`)).toBeEnabled()
    await expect(c.getByTestId(`btn-walk-away-${over.negotiationId}`)).toBeEnabled()
    const line = c.getByTestId('deal-accept-refused')
    await expect(line).toBeVisible()
    await expect(line).toHaveAttribute('data-code', 'insufficient-budget')
    const fee = Number(await line.getAttribute('data-fee'))
    expect(fee).toBeGreaterThan(budgetK)
    expect(Number(await c.getByTestId('deal-theirs').getAttribute('data-k'))).toBe(fee)
    await expect(line).toHaveText(fill(en['deal.accept-refused.insufficient-budget'], { fee: formatMoney(fee), budget: formatMoney(budgetK) }))
    await expect(accept).toHaveAttribute('aria-describedby', `accept-refused-${over.negotiationId}`)
    // the line sits under the keys
    const keys = (await accept.boundingBox())!, under = (await line.boundingBox())!
    expect(under.y).toBeGreaterThanOrEqual(keys.y + keys.height - 0.5)
    await shots(p, 'card-over-budget', `[data-testid="decision"][data-negotiation="${over.negotiationId}"]`)
    // the counter within the budget: no line, Accept enabled, and the talks move to the personal terms
    const within = bid('within'), w = card('within')
    await expect(w.getByTestId('deal-accept-refused')).toHaveCount(0)
    const ok = w.getByTestId(`btn-accept-${within.negotiationId}`)
    await expect(ok).toBeEnabled()
    await ok.tap()
    await expect(w.getByTestId('deal-fee-agreed')).toBeVisible({ timeout: 30_000 })
  })

  test('UI-363: the purchase whose terms the clone agrees prints one line under Your offers on the next window day, with the fee, and no line among the deals', async () => {
    // the fifth bid's terms offered at the clone's demand
    const agreed = bid('agreed')
    await p.getByTestId(`btn-negotiate-n-${agreed.negotiationId}`).tap()
    const sheet = p.locator('[data-testid="terms-sheet"][data-turn="user"]')
    await expect(sheet).toBeVisible()
    await expect(p.getByTestId('btn-terms-counter')).toHaveAttribute('data-years', String(plan.years))
    await p.getByTestId('btn-terms-counter').tap()
    await expect(sheet).toHaveCount(0)
    await nextDay(p, 3)
    const rows = await pageRows(p)
    const lines = items(rows, `answer:${agreed.negotiationId}-`, formatCredits(agreed.feeK))
    expect([...lines.keys()]).toEqual([`answer:${agreed.negotiationId}-completed`])
    const line = lines.get(`answer:${agreed.negotiationId}-completed`)!
    const band = rows.findIndex((r) => r.text.trim() === en['news.answers'].toUpperCase())
    expect(line.row).toBeGreaterThan(band)
    expect(line.text).toMatch(new RegExp(`^\\S.* ${parts(en['news.answer.completed.purchase'])[0]} \\S.*$`))
    expect(line.first.endsWith(formatCredits(agreed.feeK))).toBe(true)
    const deal = new RegExp(`^(deal|day):[a-z-]+-${agreed.cloneId}-`)
    expect(rows.filter((r) => r.key && deal.test(r.key)).map((r) => r.key)).toEqual([])
    // the walked-away talks print nothing
    for (const w of ['over', 'within'] as const) expect(items(rows, `answer:${bid(w).negotiationId}-`).size).toBe(0)
    await shots(p, 'answers-day-3', band)
  })
})
