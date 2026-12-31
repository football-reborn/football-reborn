// specs/game-ui-deal-sheets.tsv UI-3050…UI-3055: the fee and loan sheets opened from a Home decision card, the Offer sheet's fee
// field on summer-window day 1, the weight of a decision card's keys, and the loan sheet's line of what the user pays, at the phone
// (360×780) and at the MatePad in landscape (1200×673). `UXC_SHOTS=<folder>` saves each state as `<state>-<phone|landscape>.png`.
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { formatMoney } from '../src/i18n/t.ts'
import { answersPlan, type PlanBid } from './answers.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import {
  answerDecisions, closeFilters, goKey, homeAfter, homeOnSeed, inWindow, lineupAutoPick, nextWindowDay, openFilters,
  openOwnSquad, toLoanTab, toTransfer, marketShows,
} from './flow.ts'
import { loanPlan } from './loan-plan.ts'
import { onBidSeed, twoBids } from './one-sale.ts'
import { severalBids } from './several-bids.ts'
import { newChosenContext } from './context.ts'

const PHONE_SIZE = PHONE.viewport
const LANDSCAPE = MATEPAD_LANDSCAPE.viewport
const SHOTS = process.env.UXC_SHOTS

/** Copy read as a plain string, so this file typechecks before the keys the code step adds exist. */
const text = (key: string): string => (en as Record<string, string>)[key] ?? ''
const fill = (template: string | undefined, params: Record<string, string | number>): string =>
  (template ?? '').replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))
const norm = (value: string): string => value.replace(/\s+/g, ' ').trim()

const shot = async (page: Page, name: string): Promise<void> => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

/** Runs `fn` at the phone and then at the MatePad in landscape, saving a screenshot of each, and leaves the viewport at the phone. */
async function atBoth(page: Page, name: string, fn: (size: 'phone' | 'landscape') => Promise<void>): Promise<void> {
  await page.setViewportSize(PHONE_SIZE)
  await page.waitForTimeout(300)
  await fn('phone')
  await shot(page, `${name}-phone`)
  await page.setViewportSize(LANDSCAPE)
  await page.waitForTimeout(300)
  await fn('landscape')
  await shot(page, `${name}-landscape`)
  await page.setViewportSize(PHONE_SIZE)
  await page.waitForTimeout(300)
}

interface Box { left: number; top: number; right: number; bottom: number; width: number; height: number }

async function box(locator: Locator): Promise<Box> {
  const b = await locator.boundingBox()
  if (!b) throw new Error('the element has no box')
  return { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height, width: b.width, height: b.height }
}

/** The number of lines the element's text stands on: distinct rounded tops of its text nodes, within 2 px one line. */
async function oneLine(locator: Locator): Promise<number> {
  return locator.evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const tops: number[] = []
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim()) continue
      const range = document.createRange()
      range.selectNodeContents(n)
      for (const r of range.getClientRects()) if (r.width > 0) tops.push(Math.round(r.top))
    }
    tops.sort((a, b) => a - b)
    const lines: number[] = []
    for (const top of tops) if (lines.length === 0 || top - lines[lines.length - 1] > 2) lines.push(top)
    return lines.length
  })
}

async function computedLineHeight(locator: Locator): Promise<number> {
  return locator.evaluate((el) => {
    const s = getComputedStyle(el)
    const lh = s.lineHeight === 'normal' ? parseFloat(s.fontSize) * 1.2 : parseFloat(s.lineHeight)
    return Number.isFinite(lh) ? lh : 0
  })
}

/** The element stands on one line: its height is at most 1.5 times its computed line-height. */
async function expectOneLineByHeight(locator: Locator, where: string): Promise<void> {
  const b = await box(locator)
  const lh = await computedLineHeight(locator)
  expect.soft(lh, `${where}: computed line-height`).toBeGreaterThan(0)
  expect.soft(b.height, `${where}: height ${b.height} is at most 1.5 x line-height ${lh}`).toBeLessThanOrEqual(lh * 1.5)
}

/** The placeholders of `template` filled by the text of `value`. */
function templateParams(value: string, template: string): Record<string, string> {
  const keys: string[] = []
  const src = template.split(/(\{\w+\})/).map((part) => {
    const m = /^\{(\w+)\}$/.exec(part)
    if (m) { keys.push(m[1]); return '(.+)' }
    return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }).join('')
  const m = new RegExp(`^${src}$`).exec(norm(value))
  if (!m) throw new Error(`the line does not match its template: ${value}`)
  const out: Record<string, string> = {}
  keys.forEach((k, i) => { out[k] = m[i + 1] })
  return out
}

async function styleOf(locator: Locator): Promise<{ bg: string; border: string; color: string }> {
  return locator.evaluate((el) => {
    const s = getComputedStyle(el)
    return { bg: s.backgroundColor, border: s.borderColor, color: s.color }
  })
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

test.describe('UI-3050: the fee sheet opened from a purchase counter decision (answers career)', () => {
  let ctx: BrowserContext, p: Page
  let plan: ReturnType<typeof answersPlan>
  const SEED = 'e2e-3'

  /** Market › Search filtered to the bid's role and up to his market value, his row brought into the list; his talks panel opened. */
  async function openTalks(page: Page, b: PlanBid): Promise<void> {
    await page.getByTestId('tab-market').tap()
    await expect(page.getByTestId('screen-market')).toBeVisible()
    // the Search opens on the clones within reach; the plan's bids go over the whole list
    const all = page.getByTestId('btn-market-reach-all')
    if ((await all.getAttribute('aria-pressed')) !== 'true') { await all.tap(); await expect(all).toHaveAttribute('aria-pressed', 'true'); await page.waitForTimeout(600) }
    const role = page.getByTestId(`btn-market-role-${b.role}`)
    if ((await role.getAttribute('aria-pressed')) !== 'true') {
      await role.tap()
      await expect(role).toHaveAttribute('aria-pressed', 'true')
    }
    await openFilters(page, 'market')
    // the highest value field takes millions
    await page.getByTestId('input-market-max-value').fill(String(b.valueK / 1000))
    await marketShows(page, { role: b.role, maxValueK: b.valueK })
    await closeFilters(page, 'market')
    const row = page.getByTestId(`row-clone-${b.cloneId}`)
    for (let i = 0; i < 40 && !(await row.count()); i++) {
      const more = page.getByTestId('btn-market-more')
      if (await more.isVisible()) await more.tap()
      else await page.waitForTimeout(250)
    }
    await expect(row).toHaveCount(1)
    await row.locator('xpath=ancestor::li[1]').getByTestId(`btn-market-offer-${b.cloneId}`).tap()
    await toTransfer(page)
    await expect(page.getByTestId('negotiation-dialog')).toBeVisible()
  }

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(900_000)
    plan = answersPlan(SEED)
    ctx = await newChosenContext(browser, { ...PHONE, baseURL: baseURL ?? process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await ctx.newPage()
    await homeOnSeed(p, SEED)
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
    for (const b of plan.bids) {
      await openTalks(p, b)
      const input = p.getByTestId('input-fee')
      await expect.poll(async () => Number(await input.inputValue()), { timeout: 10_000 }).toBeGreaterThan(0)
      const label = p.locator(`label[for="${await input.getAttribute('id')}"]`)
      const millions = /million/i.test(await label.innerText().catch(() => ''))
      await input.fill(String(millions ? b.feeK / 1000 : b.feeK))
      await expect(p.getByTestId('fee-sends')).toHaveAttribute('data-k', String(b.feeK))
      await p.getByTestId('btn-fee-offer').tap()
      await expect(p.getByTestId('negotiation-dialog')).toHaveCount(0)
    }
    await p.getByTestId('tab-home').tap()
    await homeAfter(p, 60_000)
    await answerDecisions(p)
    await goKey(p, 'advance-window-day').tap()
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 2 }), { timeout: 60_000 })
  })
  test.afterAll(async () => { await ctx?.close() })

  test('UI-3050: the purchase counter opens a fee sheet that holds only the counter, its title naming the club, the budget under the field and the send key disabled over budget', async () => {
    test.setTimeout(300_000)
    const over = plan.bids.find((b) => b.want === 'over')!
    const card = p.locator(`[data-testid="decision"][data-negotiation="${over.negotiationId}"]`)
    await expect(card).toBeVisible()
    await expect(card).toHaveAttribute('data-side', 'buyer')
    const params = templateParams(await card.getByTestId('deal-direction').innerText(), en['deal.purchase'])
    const askK = Number(await card.getByTestId('deal-theirs').getAttribute('data-k'))
    await card.getByTestId(`btn-negotiate-n-${over.negotiationId}`).tap()
    const sheet = p.getByTestId('negotiation-dialog')
    await expect(sheet).toBeVisible()
    await atBoth(p, 'fee-counter-purchase', async (size) => {
      const title = sheet.locator('#fee-title')
      await expect(title).toBeVisible()
      expect.soft(norm((await title.textContent()) ?? ''), `${size}: the counter title`).toBe(fill(text('fee.title-counter-ask'), { club: params.club }))
      await expectOneLineByHeight(title, `${size}: the counter title`)
      const line = sheet.getByTestId('fee-counter')
      await expect(line).toBeVisible()
      expect.soft(await oneLine(line), `${size}: fee-counter is one line`).toBe(1)
      const lineText = norm(await line.innerText())
      expect.soft(lineText, `${size}: fee-counter names the clone`).toContain(params.name)
      expect.soft(lineText, `${size}: fee-counter names the ask`).toContain(formatMoney(askK))
      for (const id of ['input-fee', 'btn-fee-back', 'btn-fee-counter']) {
        await expect.soft(sheet.getByTestId(id), `${size}: ${id} visible`).toBeVisible()
      }
      expect.soft(norm((await sheet.getByTestId('btn-fee-counter').textContent()) ?? ''), `${size}: the send-counter key`).toBe(text('fee.send-counter'))
      for (const id of ['btn-fee-accept', 'btn-fee-walk-away', 'deal-facts']) {
        expect.soft(await sheet.getByTestId(id).count(), `${size}: no ${id} in the sheet`).toBe(0)
      }
      const budget = sheet.getByTestId('fee-budget')
      expect.soft(await budget.count(), `${size}: one fee-budget`).toBe(1)
      const rowBottom = await sheet.getByTestId('input-fee').evaluate((el) => {
        let a: Element | null = el.parentElement
        while (a && !(a.querySelector('[data-testid="btn-fee-less"]') && a.querySelector('[data-testid="btn-fee-more"]'))) a = a.parentElement
        return (a ?? el.parentElement)!.getBoundingClientRect().bottom
      })
      const budgetBox = await box(budget)
      expect.soft(budgetBox.top, `${size}: fee-budget under the field's row`).toBeGreaterThanOrEqual(rowBottom - 0.5)
      expect.soft(budgetBox.top, `${size}: fee-budget within 40 px under the field's row`).toBeLessThanOrEqual(rowBottom + 40)
      await expect.soft(sheet.getByTestId('fee-over-budget'), `${size}: over-budget line`).toBeVisible()
      const send = sheet.getByTestId('btn-fee-counter')
      expect.soft(await send.isDisabled(), `${size}: send counter disabled over budget`).toBe(true)
      expect.soft(await send.getAttribute('aria-describedby'), `${size}: send counter described by the over-budget line`).toBe('fee-over-budget')
      expect.soft(await sheet.getByTestId('fee-budget-after').count(), `${size}: no budget after while over budget`).toBe(0)
    })
    await p.getByTestId('btn-fee-back').tap()
    await expect(sheet).toHaveCount(0)
  })
})

test.describe('UI-3050, UI-3053: a single bid for the user\'s listed clone (twoBids career)', () => {
  let ctx: BrowserContext, p: Page
  let bid: { id: number; feeK: number; club: string; name: string }

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(900_000)
    const sale = onBidSeed(twoBids)
    ctx = await newChosenContext(browser, { ...PHONE, baseURL: baseURL ?? process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await ctx.newPage()
    await homeOnSeed(p, sale.seed)
    await openOwnSquad(p)
    await p.getByTestId(`open-card-${sale.cloneId}`).first().tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    await p.getByTestId('btn-card-list').tap()
    await expect(p.getByTestId('card-listed')).toHaveText(en['squad.listed'])
    await p.getByTestId('btn-card-close').tap()
    for (let d = 1; d < sale.day; d++) await nextDay(p)
    await p.getByTestId('tab-home').tap()
    const group = p.locator(`[data-testid="decision"][data-kind="bids"][data-clone="${sale.cloneId}"]`)
    await expect(group).toHaveAttribute('data-count', '2', { timeout: 60_000 })
    const rows = await group.locator('[data-testid="bid-row"]').evaluateAll((els) => els.map((e) => ({
      id: Number(e.getAttribute('data-negotiation')), feeK: Number(e.getAttribute('data-k')),
    })))
    expect(rows).toHaveLength(2)
    // decline the best bid, leaving the other as a single bid on the Home
    await group.getByTestId(`btn-walk-away-${rows[0].id}`).tap()
    await expect(p.getByTestId(`btn-walk-away-${rows[0].id}`)).toHaveCount(0)
    const card = p.locator(`[data-testid="decision"][data-negotiation="${rows[1].id}"]`)
    await expect(card).toBeVisible()
    await expect(card).toHaveAttribute('data-side', 'seller')
    const params = templateParams(await card.getByTestId('deal-direction').innerText(), en['deal.sale'])
    bid = { id: rows[1].id, feeK: rows[1].feeK, club: params.club, name: params.name }
  })
  test.afterAll(async () => { await ctx?.close() })

  test('UI-3053: the single bid\'s Accept is the yellow key beside plain Decline and Negotiate, Accept names the fee and the bill cell reads the wage bill if he leaves', async () => {
    test.setTimeout(300_000)
    const card = p.locator(`[data-testid="decision"][data-negotiation="${bid.id}"]`)
    await expect(card).toBeVisible()
    await atBoth(p, 'single-bid-card', async (size) => {
      await card.scrollIntoViewIfNeeded()
      const keys = [`btn-walk-away-${bid.id}`, `btn-negotiate-n-${bid.id}`, `btn-accept-${bid.id}`].map((id) => card.getByTestId(id))
      for (const k of keys) await expect.soft(k, `${size}: a key of the card`).toBeVisible()
      // Accept alone is primary
      for (const [i, k] of keys.entries()) {
        const cls = expect.soft((await k.getAttribute('class')) ?? '', `${size}: key ${i} primary only for Accept`)
        if (i === 2) cls.toMatch(/\bbtn-primary\b/)
        else cls.not.toMatch(/\bbtn-primary\b/)
      }
      const styles = await Promise.all(keys.map(styleOf))
      expect.soft(styles[1], `${size}: Decline and Negotiate share one style`).toEqual(styles[0])
      expect.soft(styles[2].bg, `${size}: Accept stands out`).not.toBe(styles[0].bg)
      const boxes = await Promise.all(keys.map(box))
      for (let i = 1; i < boxes.length; i++) expect.soft(Math.abs(boxes[i].height - boxes[0].height), `${size}: key heights ${i}`).toBeLessThanOrEqual(1)
      expect.soft(norm((await keys[2].textContent()) ?? ''), `${size}: Accept names the fee`).toContain(formatMoney(bid.feeK))
      const billLabel = card.getByTestId('deal-bill-after').locator('xpath=preceding-sibling::dt[1]')
      const billText = norm((await billLabel.textContent()) ?? '')
      expect.soft(billText, `${size}: the bill cell label`).toBe(text('deal.bill-leaves'))
      expect.soft(billText, `${size}: the bill cell words`).toBe('Your wage bill a season if he leaves')
    })
  })

  test('UI-3050: the fee sheet opened from a sale decision holds only the counter, its title naming the club, with no budget line', async () => {
    test.setTimeout(300_000)
    const card = p.locator(`[data-testid="decision"][data-negotiation="${bid.id}"]`)
    await expect(card).toBeVisible()
    await card.getByTestId(`btn-negotiate-n-${bid.id}`).tap()
    const sheet = p.getByTestId('negotiation-dialog')
    await expect(sheet).toBeVisible()
    await atBoth(p, 'fee-counter-sale', async (size) => {
      const title = sheet.locator('#fee-title')
      await expect(title).toBeVisible()
      expect.soft(norm((await title.textContent()) ?? ''), `${size}: the counter title`).toBe(fill(text('fee.title-counter-bid'), { club: bid.club }))
      await expectOneLineByHeight(title, `${size}: the counter title`)
      const line = sheet.getByTestId('fee-counter')
      expect.soft(await line.count(), `${size}: fee-counter`).toBe(1)
      await expect.soft(line, `${size}: fee-counter visible`).toBeVisible()
      expect.soft(await oneLine(line), `${size}: fee-counter is one line`).toBe(1)
      expect.soft(await line.evaluate((e) => e.scrollWidth <= e.clientWidth), `${size}: fee-counter whole`).toBe(true)
      for (const id of ['btn-fee-back', 'btn-fee-counter']) {
        await expect.soft(sheet.getByTestId(id), `${size}: ${id} visible`).toBeVisible()
      }
      for (const id of ['btn-fee-accept', 'btn-fee-walk-away']) {
        expect.soft(await sheet.getByTestId(id).count(), `${size}: no ${id} in the sheet`).toBe(0)
      }
      expect.soft(await sheet.getByTestId('fee-budget').count(), `${size}: no fee-budget`).toBe(0)
    })
    await p.getByTestId('btn-fee-back').tap()
    await expect(sheet).toHaveCount(0)
  })
})

test.describe('UI-3054: the multi-bid decision group\'s Accept keys (severalBids career)', () => {
  let ctx: BrowserContext, p: Page
  let found: ReturnType<typeof severalBids> & { seed: string }
  let groupStyle: { bg: string; border: string; color: string } | null = null

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(900_000)
    found = onBidSeed(severalBids)
    ctx = await newChosenContext(browser, { ...PHONE, baseURL: baseURL ?? process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await ctx.newPage()
    await homeOnSeed(p, found.seed)
    await openOwnSquad(p)
    await p.getByTestId(`open-card-${found.cloneId}`).first().tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    await p.getByTestId('btn-card-list').tap()
    await expect(p.getByTestId('card-listed')).toHaveText(en['squad.listed'])
    await p.getByTestId('btn-card-close').tap()
    for (let d = 1; d < found.day; d++) await nextDay(p)
    await p.getByTestId('tab-home').tap()
    const group = p.locator(`[data-testid="decision"][data-kind="bids"][data-clone="${found.cloneId}"]`)
    await expect(group).toHaveAttribute('data-count', String(found.bids), { timeout: 60_000 })
  })
  test.afterAll(async () => { await ctx?.close() })

  test('UI-3054: every bid\'s Accept is primary, in the style of a single bid\'s Accept, and the Negotiate beside it is plain', async () => {
    test.setTimeout(300_000)
    const group = p.locator(`[data-testid="decision"][data-kind="bids"][data-clone="${found.cloneId}"]`)
    const ids = await group.locator('[data-testid="bid-row"]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-negotiation'))))
    expect(ids.length).toBeGreaterThanOrEqual(2)
    await atBoth(p, 'bids-group', async (size) => {
      await group.scrollIntoViewIfNeeded()
      for (const id of ids) {
        const accept = group.getByTestId(`btn-accept-${id}`)
        const negotiate = group.getByTestId(`btn-negotiate-n-${id}`)
        expect.soft((await accept.getAttribute('class')) ?? '', `${size}: bid ${id} Accept primary`).toMatch(/\bbtn-primary\b/)
        const [a, n] = [await styleOf(accept), await styleOf(negotiate)]
        expect.soft(a.bg, `${size}: bid ${id} Accept stands out from Negotiate`).not.toBe(n.bg)
        groupStyle ??= a
      }
    })
    // leave a single bid: decline every bid but the last
    for (const id of ids.slice(0, -1)) {
      await p.getByTestId(`btn-walk-away-${id}`).tap()
      await expect(p.getByTestId(`btn-walk-away-${id}`)).toHaveCount(0)
    }
    const last = ids[ids.length - 1]
    const single = p.locator(`[data-testid="decision"][data-negotiation="${last}"]`)
    await expect(single).toBeVisible()
    await atBoth(p, 'bids-single', async (size) => {
      await single.scrollIntoViewIfNeeded()
      const accept = single.getByTestId(`btn-accept-${last}`)
      const negotiate = single.getByTestId(`btn-negotiate-n-${last}`)
      expect.soft((await accept.getAttribute('class')) ?? '', `${size}: single Accept primary`).toMatch(/\bbtn-primary\b/)
      const [a, n] = [await styleOf(accept), await styleOf(negotiate)]
      expect.soft(a.bg, `${size}: single Accept stands out from Negotiate`).not.toBe(n.bg)
      if (groupStyle) {
        expect.soft(a.bg, `${size}: single Accept matches the group's background`).toBe(groupStyle.bg)
        expect.soft(a.border, `${size}: single Accept matches the group's border`).toBe(groupStyle.border)
        expect.soft(a.color, `${size}: single Accept matches the group's text colour`).toBe(groupStyle.color)
      }
    })
  })
})

test.describe('UI-3052: the Offer sheet\'s fee field on summer-window day 1', () => {
  interface Row { id: number; valueK: number; askingK: number | null }
  let ctx: BrowserContext, p: Page
  let targets: { over: Row; within: Row } | null = null

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    ctx = await newChosenContext(browser, { ...PHONE, baseURL: baseURL ?? process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await ctx.newPage()
    await homeOnSeed(p, 'e2e-1', undefined, 40, true)   // a poor club, so some clones cost over its budget
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-search').tap()
    await p.getByTestId('btn-market-reach-all').tap()   // the Search opens on the clones within reach
    const rowSel = '[data-testid="market-list"] [data-testid^="row-clone-"]'
    await expect(p.locator(rowSel).first()).toBeVisible({ timeout: 30_000 })
    const budgetK = Number(await p.getByTestId('market-budget').getAttribute('data-k'))
    const committedK = await p.getByTestId('market-committed').count()
      ? Number(await p.getByTestId('market-committed').getAttribute('data-k')) : 0
    const spendK = budgetK - committedK
    // the list starts, highest value first, a little above the budget: the clones over it and those within it are both near its top
    const maxValueK = Math.ceil(spendK / 1000 * 1.3) * 1000
    await openFilters(p, 'market')
    await p.getByTestId('input-market-max-value').fill(String(maxValueK / 1000))
    await marketShows(p, { maxValueK })
    await closeFilters(p, 'market')
    await expect(p.locator(rowSel).first()).toBeVisible({ timeout: 30_000 })
    const read = (): Promise<Row[]> => p.locator('[data-testid="market-list"] > li').evaluateAll((lis) => lis.flatMap((li) => {
      const row = li.querySelector('[data-testid^="row-clone-"]')
      if (!row) return []
      const asking = li.querySelector('[data-testid="row-asking"]')?.getAttribute('data-k')
      return [{
        id: Number(row.getAttribute('data-testid')!.replace('row-clone-', '')),
        valueK: Number(row.getAttribute('data-value')),
        askingK: asking != null ? Number(asking) : null,
      }]
    }))
    const startOf = (r: Row) => r.askingK ?? r.valueK
    const more = p.getByTestId('btn-market-more')
    let rows = await read()
    const over = () => rows.find((r) => startOf(r) > spendK), within = () => rows.find((r) => startOf(r) <= spendK)
    for (let n = 0; n < 40 && !(over() && within()) && await more.isVisible(); n++) {
      const count = rows.length
      await more.tap()
      await expect.poll(async () => p.locator(rowSel).count(), { timeout: 10_000 }).toBeGreaterThan(count)
      rows = await read()
    }
    expect(over(), 'a clone whose asking price or value is above the budget').toBeTruthy()
    expect(within(), 'a clone whose asking price or value is within the budget').toBeTruthy()
    targets = { over: over()!, within: within()! }
  })
  test.afterAll(async () => { await ctx?.close() })

  async function openOffer(id: number): Promise<Locator> {
    const li = p.locator(`[data-testid="market-list"] > li:has([data-testid="row-clone-${id}"])`)
    await li.scrollIntoViewIfNeeded()
    await li.getByTestId(`btn-market-offer-${id}`).tap()
    const sheet = p.getByTestId('offer-sheet')
    await expect(sheet).toBeVisible()
    await toTransfer(p)
    return sheet
  }

  async function checkOffer(row: Row, kind: 'over' | 'within'): Promise<void> {
    const startK = row.askingK ?? row.valueK
    const sheet = await openOffer(row.id)
    await atBoth(p, `offer-${kind}`, async (size) => {
      const input = sheet.getByTestId('input-fee')
      const less = sheet.getByTestId('btn-fee-less'), more = sheet.getByTestId('btn-fee-more')
      // the field settles at the asking price (else the market value), in k before the millions UI
      await expect.poll(async () => {
        const v = Number(await input.inputValue())
        return v === startK || Math.abs(v - startK / 1000) < 1e-9
      }, { timeout: 10_000 }).toBe(true)
      const startValue = await input.inputValue()
      const id = await input.getAttribute('id')
      const label = sheet.locator(`label[for="${id}"]`)
      expect.soft(norm((await label.textContent()) ?? ''), `${size}: the fee label`).toBe(text('fee.amount'))
      expect.soft(norm((await label.textContent()) ?? ''), `${size}: the fee label names millions`).toContain('millions')
      expect.soft(startValue, `${size}: the fee opens at the start figure`).toBe(String(startK / 1000))
      const stepAttr = await more.getAttribute('data-step')
      expect.soft(stepAttr, `${size}: data-step on the more key`).not.toBeNull()
      expect.soft(await less.getAttribute('data-step'), `${size}: data-step on the less key`).toBe(stepAttr)
      const step = stepAttr !== null ? Number(stepAttr) : Math.max(10, Math.round(startK / 20 / 10) * 10)
      expect.soft(norm((await less.textContent()) ?? ''), `${size}: the less key reads its step`).toBe(`−${formatMoney(step)}`)
      expect.soft(norm((await more.textContent()) ?? ''), `${size}: the more key reads its step`).toBe(`+${formatMoney(step)}`)
      expect.soft(await less.locator('svg.credits').count(), `${size}: the less key holds the credits glyph`).toBeGreaterThan(0)
      expect.soft(await more.locator('svg.credits').count(), `${size}: the more key holds the credits glyph`).toBeGreaterThan(0)
      await more.tap()
      await expect.poll(async () => await input.inputValue(), { timeout: 5_000 }).not.toBe(startValue)
      expect.soft(await input.inputValue(), `${size}: more moves the fee by the step`).toBe(String((startK + step) / 1000))
      await less.tap()
      await expect.poll(async () => await input.inputValue(), { timeout: 5_000 }).toBe(startValue)
      const rowBottom = await input.evaluate((el) => {
        let a: Element | null = el.parentElement
        while (a && !(a.querySelector('[data-testid="btn-fee-less"]') && a.querySelector('[data-testid="btn-fee-more"]'))) a = a.parentElement
        return (a ?? el.parentElement)!.getBoundingClientRect().bottom
      })
      const budget = sheet.getByTestId('fee-budget')
      expect.soft(await budget.count(), `${size}: fee-budget stands once`).toBe(1)
      const bb = await box(budget)
      expect.soft(bb.top, `${size}: fee-budget under the field's row`).toBeGreaterThanOrEqual(rowBottom - 0.5)
      expect.soft(bb.top, `${size}: fee-budget within 40 px under the field's row`).toBeLessThanOrEqual(rowBottom + 40)
      const offer = sheet.getByTestId('btn-fee-offer')
      if (kind === 'over') {
        expect.soft(await offer.isDisabled(), `${size}: Offer disabled over budget`).toBe(true)
        expect.soft(await offer.getAttribute('aria-describedby'), `${size}: Offer described by the over-budget line`).toBe('fee-over-budget')
        const overLine = sheet.getByTestId('fee-over-budget')
        expect.soft(await overLine.count(), `${size}: the over-budget line`).toBe(1)
        expect.soft(norm(await overLine.innerText()), `${size}: the over-budget words`).toBe(text('fee.over-your-budget'))
        expect.soft(await input.inputValue(), `${size}: the value stays the start figure`).toBe(String(startK / 1000))
      } else {
        expect.soft(await offer.isEnabled(), `${size}: Offer enabled within budget`).toBe(true)
      }
    })
    await p.getByTestId('btn-fee-back').tap()
    await expect(p.getByTestId('offer-sheet')).toHaveCount(0)
  }

  test('UI-3052: the Offer sheet\'s fee field is in millions, starts at the asking price or market value, steps by its keys, shows the budget under the field and disables Offer over budget', async () => {
    test.setTimeout(300_000)
    expect(targets).not.toBeNull()
    await checkOffer(targets!.over, 'over')
    await checkOffer(targets!.within, 'within')
  })
})

/** Home settled before the next window day, its lineup hold handled as loans.spec.ts does. */
async function loanSettle(p: Page): Promise<void> {
  await p.getByTestId('tab-home').tap()
  await homeAfter(p, 600_000)
  await answerDecisions(p)
  const go = p.locator('[data-testid="tab-continue"]')
  if (await go.getAttribute('data-hold') === 'lineup') {
    await p.getByTestId('tab-squad').tap()
    await expect(p.getByTestId('lineup')).toHaveAttribute('data-ready', 'true')
    await lineupAutoPick(p)
    await expect(p.getByTestId('tactics-unsaved')).toHaveCount(0)
    await p.getByTestId('tab-home').tap()
  }
  await expect(p.locator('[data-testid="btn-simulate"]:enabled:not([data-held])')).toBeVisible({ timeout: 60_000 })
}

async function loanNextDay(p: Page): Promise<void> {
  await loanSettle(p)
  const phase = await p.getByTestId('home-phase').innerText()
  expect(await inWindow(p)).toBe(true)
  await nextWindowDay(p)
  await homeAfter(p, 600_000)
  await expect(p.getByTestId('home-phase')).not.toHaveText(phase, { timeout: 60_000 })
}

/** Summer-window day 1 of the loan career: the bench clone listed for loan, another club's clone's Offer sheet on its Loan tab. */
async function openLoanAsk(p: Page, plan: ReturnType<typeof loanPlan>): Promise<void> {
  await homeOnSeed(p, 'e2e-1')
  await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
  await openOwnSquad(p)
  await p.getByTestId(`open-card-${plan.listed}`).first().tap()
  await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
  const list = p.getByTestId('btn-card-loan-list')
  if (!(await list.isChecked())) await list.tap()
  await expect(list).toBeChecked()
  await p.getByTestId('btn-card-close').tap()
  await expect(p.getByTestId('dialog-card')).toHaveCount(0)
  await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  await p.getByTestId('tab-market-search').tap()
  await expect(p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').first()).toBeVisible({ timeout: 30_000 })
  await openFilters(p, 'market')
  const check = p.getByTestId('check-market-loan')
  if (!(await check.isChecked())) {
    const before = await p.getByTestId('market-count').getAttribute('data-count')
    await check.tap()
    await expect(check).toBeChecked()
    await expect(p.getByTestId('market-count')).not.toHaveAttribute('data-count', before!)
  }
  await closeFilters(p, 'market')
  const row = p.getByTestId(`row-clone-${plan.ask}`)
  await row.scrollIntoViewIfNeeded()
  await expect(row).toHaveCount(1)
  await row.tap()
  const card = p.getByTestId('dialog-card')
  await expect(card).toHaveAttribute('data-clone', String(plan.ask))
  await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
  await card.getByTestId('btn-card-offer').tap()
  await toLoanTab(p)
  const sheet = p.getByTestId('loan-dialog')
  await expect(sheet).toBeVisible()
  await expect(sheet).toHaveAttribute('data-clone', String(plan.ask))
}

/** Sends the loan ask from day 1 and plays to the owner's counter decision on day 2; returns its negotiation id. */
async function sendLoanAskToDay2(p: Page, plan: ReturnType<typeof loanPlan>): Promise<number> {
  const sheet = p.getByTestId('loan-dialog')
  await sheet.getByTestId('btn-loan-ask').tap()
  await expect(sheet).toHaveCount(0)
  await p.getByTestId('btn-card-close').tap()
  await expect(p.getByTestId('dialog-card')).toHaveCount(0)
  await loanNextDay(p)
  const decision = p.locator(`[data-testid="decision"][data-clone="${plan.ask}"][data-deal="loan"]`)
  await expect(decision).toBeVisible({ timeout: 60_000 })
  const neg = Number(await decision.getAttribute('data-negotiation'))
  expect(neg).toBeGreaterThan(0)
  return neg
}

const checkLoanPay = async (sheet: Locator, size: string): Promise<void> => {
  const sends = sheet.getByTestId('loan-sends')
  const youPay = sheet.getByTestId('loan-you-pay')
  const shareAttr = await sends.getAttribute('data-share')
  const share = shareAttr !== null
    ? Number(shareAttr)
    : Number(((await sheet.locator('[data-testid^="loan-share-"][aria-pressed="true"]').getAttribute('data-testid')) ?? 'loan-share-0').replace('loan-share-', ''))
  const k = Number(await youPay.getAttribute('data-k'))
  expect.soft(norm(await sends.innerText()), `${size}: loan-sends text`).toBe(fill(text('loan.sends'), { share, pay: formatMoney(k) }))
  const sendsBox = await box(sends)
  const lh = await computedLineHeight(sends)
  expect.soft(lh, `${size}: loan-sends line-height`).toBeGreaterThan(0)
  expect.soft(sendsBox.height, `${size}: loan-sends on one line`).toBeLessThanOrEqual(lh * 1.5)
  expect.soft(await sends.getByTestId('loan-you-pay').count(), `${size}: loan-you-pay inside loan-sends`).toBe(1)
  expect.soft(await youPay.locator('svg.credits').count(), `${size}: loan-you-pay holds the credits glyph`).toBeGreaterThan(0)
  // no other element in the sheet starts with "You pay"
  const others = await sheet.evaluate((root) => {
    const s = root.querySelector('[data-testid="loan-sends"]')
    const out: string[] = []
    for (const el of root.querySelectorAll<HTMLElement>('*')) {
      if (!s || el === s || s.contains(el) || el.contains(s)) continue
      const t = (el.innerText ?? '').trim()
      if (t.startsWith('You pay')) out.push(t.slice(0, 80))
    }
    return out
  })
  expect.soft(others, `${size}: no other element starts with "You pay"`).toEqual([])
}

test.describe('UI-3055: the loan sheet\'s line of what the user pays (loan career)', () => {
  let ctx: BrowserContext, p: Page
  let plan: ReturnType<typeof loanPlan>

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(900_000)
    plan = loanPlan('e2e-1')
    ctx = await newChosenContext(browser, { ...PHONE, baseURL: baseURL ?? process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await ctx.newPage()
    await openLoanAsk(p, plan)
  })
  test.afterAll(async () => { await ctx?.close() })

  test('UI-3055: the loan sheet shows what the user pays on one line, at 0% and on the owner\'s counter, with no second line', async () => {
    test.setTimeout(600_000)
    const sheet = p.getByTestId('loan-dialog')
    await expect(sheet).toBeVisible()
    await atBoth(p, 'loan-ask-sheet', async (size) => {
      await checkLoanPay(sheet, size)
    })
    const neg = await sendLoanAskToDay2(p, plan)
    const decision = p.locator(`[data-testid="decision"][data-clone="${plan.ask}"][data-deal="loan"]`)
    await decision.getByTestId(`btn-negotiate-n-${neg}`).tap()
    const counterSheet = p.getByTestId('loan-dialog')
    await expect(counterSheet).toBeVisible()
    await expect(counterSheet).toHaveAttribute('data-negotiation', String(neg))
    await atBoth(p, 'loan-counter-sheet', async (size) => {
      await checkLoanPay(counterSheet, size)
    })
    await p.getByTestId('btn-loan-back').tap()
    await expect(counterSheet).toHaveCount(0)
  })
})

test.describe('UI-3051: the loan sheet opened from the owner\'s loan counter (loan career)', () => {
  let ctx: BrowserContext, p: Page
  let plan: ReturnType<typeof loanPlan>
  let counterNeg = 0

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(900_000)
    plan = loanPlan('e2e-1')
    ctx = await newChosenContext(browser, { ...PHONE, baseURL: baseURL ?? process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await ctx.newPage()
    await openLoanAsk(p, plan)
    counterNeg = await sendLoanAskToDay2(p, plan)
    const decision = p.locator(`[data-testid="decision"][data-clone="${plan.ask}"][data-deal="loan"]`)
    await decision.getByTestId(`btn-negotiate-n-${counterNeg}`).tap()
    const sheet = p.getByTestId('loan-dialog')
    await expect(sheet).toBeVisible()
    await expect(sheet).toHaveAttribute('data-negotiation', String(counterNeg))
  })
  test.afterAll(async () => { await ctx?.close() })

  test('UI-3051: the loan sheet from the owner\'s counter holds only Back, Send counter and the share chips', async () => {
    test.setTimeout(300_000)
    const sheet = p.getByTestId('loan-dialog')
    await expect(sheet).toBeVisible()
    await atBoth(p, 'loan-counter-keys', async (size) => {
      for (const id of ['btn-loan-back', 'btn-loan-counter']) {
        await expect.soft(sheet.getByTestId(id), `${size}: ${id} visible`).toBeVisible()
      }
      for (const id of ['btn-loan-accept', 'btn-loan-walk-away']) {
        expect.soft(await sheet.getByTestId(id).count(), `${size}: no ${id} in the sheet`).toBe(0)
      }
      expect.soft(await sheet.locator('[data-testid^="loan-share-"]').count(), `${size}: share chips`).toBeGreaterThan(0)
      for (const n of [0, 25, 50, 75, 100]) {
        await expect.soft(sheet.getByTestId(`loan-share-${n}`), `${size}: share chip ${n}`).toBeVisible()
      }
    })
    await p.getByTestId('btn-loan-back').tap()
    await expect(sheet).toHaveCount(0)
  })
})
