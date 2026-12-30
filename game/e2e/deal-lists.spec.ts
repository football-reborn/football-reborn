// specs/game-ui-deal-sheets.tsv UI-3060…UI-3069: what a declined or ended answer says, the Negotiations Ended tab and its lines,
// Transfers' fee and terms rows and scope chips, Finances' wage-room sentence, empty ledger and contracts list, and the credits
// sign on every amount written as text, at the phone (360×780) and the MatePad in landscape (1200×673). `UXC_SHOTS=<folder>` saves
// each state as `<state>-<phone|landscape>.png`.
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { formatMoney } from '../src/i18n/t.ts'
import { answersPlan, type PlanBid } from './answers.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import {
  answerDecisions, closeFilters, goKey, homeAfter, homeOnSeed, nextWindowDay, openFilters, openOwnSquad, openTransfers, playMatchday,
  simulateToMatchday, toTransfer, transfersToHome,
} from './flow.ts'
import { onBidSeed, twoBids } from './one-sale.ts'
import { newChosenContext } from './context.ts'

const PHONE_SIZE = PHONE.viewport
const LANDSCAPE = MATEPAD_LANDSCAPE.viewport
const SHOTS = process.env.UXC_SHOTS

const fill = (template: string, params: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))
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

/** Home's Next window day, every reply walked away from first. */
async function nextDay(p: Page): Promise<void> {
  await p.getByTestId('tab-home').tap()
  await homeAfter(p, 60_000)
  await answerDecisions(p)
  const day = await p.getByTestId('home-phase').innerText()
  await nextWindowDay(p)
  await expect(p.getByTestId('home-phase')).not.toHaveText(day, { timeout: 60_000 })
}

/** Market › Search filtered to the bid's role and up to his market value, his row brought into the list; his talks panel opened. */
async function openTalks(page: Page, b: PlanBid): Promise<void> {
  await page.getByTestId('tab-market').tap()
  await expect(page.getByTestId('screen-market')).toBeVisible()
  await page.getByTestId('btn-market-reach-all').tap()
  const count = page.getByTestId('market-count'), role = page.getByTestId(`btn-market-role-${b.role}`)
  if ((await role.getAttribute('aria-pressed')) !== 'true') {
    const before = await count.getAttribute('data-count')
    await role.tap()
    await expect(role).toHaveAttribute('aria-pressed', 'true')
    await expect(count).not.toHaveAttribute('data-count', before!, { timeout: 30_000 })
  }
  await openFilters(page, 'market')
  const before = await count.getAttribute('data-count')
  await page.getByTestId('input-market-max-value').fill(String(b.valueK / 1000))
  await expect(count).not.toHaveAttribute('data-count', before!, { timeout: 30_000 })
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

async function toMarket(p: Page): Promise<void> {
  await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
}

async function toNegotiations(p: Page): Promise<void> {
  await toMarket(p)
  await p.getByTestId('tab-market-negotiations').tap()
  await expect(p.getByTestId('market-negotiations')).toBeVisible()
}

async function toFinances(p: Page): Promise<void> {
  await toMarket(p)
  await p.getByTestId('tab-market-finances').tap()
  await expect(p.getByTestId('market-finances')).toBeVisible()
  await expect(p.getByTestId('market-finances')).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
}

async function toTransfers(p: Page): Promise<void> {
  await openTransfers(p)
  await expect(p.getByTestId('screen-transfers')).toBeVisible()
  await expect(p.getByTestId('transfers-deals')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
}

interface TeleRow { key: string; text: string }

/** The rows of a teletext page as its screen reader gives them. */
async function teleRows(p: Page, testId: string): Promise<TeleRow[]> {
  return p.getByTestId(testId).locator('.sr-only p').evaluateAll((els) => els.map((e) => ({ key: e.getAttribute('data-row') ?? '', text: e.textContent ?? '' })))
}

/** Page 100's rows, all written. */
async function pageRows(p: Page): Promise<TeleRow[]> {
  const sc = p.getByTestId('tt-100').getByTestId('tt-scroll')
  if (await sc.count()) await sc.tap()
  await expect(p.locator('[data-testid="tt-100"] .tt-wait')).toHaveCount(0, { timeout: 30_000 })
  return teleRows(p, 'tt-100')
}

/**
 * Every amount written as text that carries no credits sign: a figure followed by M or k not preceded by `₵` in its text node and
 * not a `.money` node whose `svg.credits` stands before it.
 */
async function bareAmounts(locator: Locator): Promise<string[]> {
  return locator.evaluateAll((roots) => {
    const out: string[] = []
    for (const root of roots) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const t = n as Text
        const s = t.textContent ?? ''
        if (!s) continue
        const re = /\d+(?:\.\d)?[Mk]\b/g
        for (let m = re.exec(s); m; m = re.exec(s)) {
          if (s[m.index - 1] === '₵') continue
          const money = t.parentElement?.closest('.money')
          const svg = money?.querySelector('svg.credits')
          if (svg && (svg.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)) continue
          out.push(`${m[0]} in "${s.trim().slice(0, 60)}"`)
        }
      }
    }
    return out
  })
}

/** Each line's height against the height of its own text: no gap the size of a key inside it. */
async function lineHeightProblems(lines: Locator): Promise<string[]> {
  return lines.evaluateAll((els) => {
    const out: string[] = []
    for (const el of els) {
      const cs = getComputedStyle(el)
      const fs = parseFloat(cs.fontSize)
      const lh = cs.lineHeight === 'normal' ? fs * 1.2 : parseFloat(cs.lineHeight)
      if (!Number.isFinite(lh) || lh <= 0) continue
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      const tops: number[] = []
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent?.trim()) continue
        const range = document.createRange()
        range.selectNodeContents(n)
        for (const r of range.getClientRects()) if (r.width > 0 && r.height > 0) tops.push(Math.round(r.top))
      }
      tops.sort((a, b) => a - b)
      const rows: number[] = []
      for (const top of tops) if (rows.length === 0 || top - rows[rows.length - 1] > 2) rows.push(top)
      const n = Math.max(1, rows.length)
      const h = el.getBoundingClientRect().height
      if (h > n * lh + 6) out.push(`height ${h.toFixed(1)} for ${n} line(s) at ${lh.toFixed(1)}: ${(el.textContent ?? '').trim().slice(0, 50)}`)
    }
    return out
  })
}

/** The clones whose lines do not form one contiguous run. */
async function cloneRunProblems(lines: Locator): Promise<string[]> {
  return lines.evaluateAll((els) => {
    const seq = els.map((e) => e.getAttribute('data-clone')).filter((x): x is string => x !== null)
    const runs = new Map<string, number>()
    let prev: string | null = null
    for (const c of seq) {
      if (c !== prev) runs.set(c, (runs.get(c) ?? 0) + 1)
      prev = c
    }
    return [...runs].filter(([, n]) => n > 1).map(([c, n]) => `${c}: ${n} runs`)
  })
}

interface DealState { total: number; own: number; keys: string[] }

/** Transfers' deals: how many, how many under the user's club heading, and their keys. */
async function dealState(p: Page, testId = 'tt-120'): Promise<DealState> {
  const rows = await teleRows(p, testId)
  const out: DealState = { total: 0, own: 0, keys: [] }
  const ownText = norm(en['transfers.own']).toUpperCase()
  let own = false
  for (const r of rows) {
    if (r.key === 'own-head' || norm(r.text).toUpperCase() === ownText) { own = true; continue }
    if (r.key.startsWith('window:')) { own = false; continue }
    if (/^deal:\d+-\d+$/.test(r.key)) {
      out.total++
      out.keys.push(r.key)
      if (own) out.own++
    }
  }
  return out
}

type Scope = 'club' | 'league' | 'all'
const SCOPES: Record<Scope, { key: keyof typeof en; id: string }> = {
  club: { key: 'transfers.scope.club', id: 'btn-transfers-scope-club' },
  league: { key: 'transfers.scope.league', id: 'btn-transfers-scope-league' },
  all: { key: 'transfers.scope.all', id: 'btn-transfers-scope-all' },
}
const scopeLabel = (s: Scope): string => en[SCOPES[s].key]

async function scopeChip(p: Page, s: Scope): Promise<Locator | null> {
  const l = p.getByTestId(SCOPES[s].id)
  return (await l.count()) ? l.first() : null
}

async function scopeChips(p: Page): Promise<Record<Scope, Locator> | null> {
  const club = await scopeChip(p, 'club'), league = await scopeChip(p, 'league'), all = await scopeChip(p, 'all')
  return club && league && all ? { club, league, all } : null
}

const NEG_CHIPS = ['btn-negotiations-open', 'btn-negotiations-ended', 'btn-negotiations-completed'] as const
const negotiationChips = (p: Page) => p.getByTestId('negotiations-view-switch').locator('button')

/** The Negotiations chips read Open · Ended · Completed and stand in that order; true when the Ended chip is there. */
async function expectNegChips(p: Page, size: string): Promise<boolean> {
  const chips = negotiationChips(p)
  const ids = await chips.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))
  expect.soft(ids, `${size}: the Negotiations chips`).toEqual([...NEG_CHIPS])
  const labels = await chips.evaluateAll((els) => els.map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()))
  expect.soft(labels, `${size}: the chip words`).toEqual([en['negotiations.view.open'], en['negotiations.view.ended'], en['negotiations.view.completed']])
  return ids.includes('btn-negotiations-ended')
}

test.describe('UI-3060, UI-3061, UI-3062, UI-3069: the answers career\'s ended talks on summer-window day 2', () => {
  let ctx: BrowserContext, p: Page
  let plan: ReturnType<typeof answersPlan>
  const SEED = 'e2e-3'
  const bid = (want: PlanBid['want']) => plan.bids.find((b) => b.want === want)!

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
    // day 2: accept the counter within the budget, counter the agreed one's terms at his demand, and leave the over-budget counter
    const within = bid('within'), agreed = bid('agreed')
    const withinCard = p.locator(`[data-testid="decision"][data-negotiation="${within.negotiationId}"]`)
    await expect(withinCard).toBeVisible()
    await withinCard.getByTestId(`btn-accept-${within.negotiationId}`).tap()
    await expect(withinCard.getByTestId('deal-fee-agreed')).toBeVisible({ timeout: 30_000 })
    const agreedCard = p.locator(`[data-testid="decision"][data-negotiation="${agreed.negotiationId}"]`)
    await agreedCard.getByTestId(`btn-negotiate-n-${agreed.negotiationId}`).tap()
    const sheet = p.locator('[data-testid="terms-sheet"][data-turn="user"]')
    await expect(sheet).toBeVisible()
    await expect(sheet.getByTestId('btn-terms-counter')).toHaveAttribute('data-years', String(plan.years))
    await sheet.getByTestId('btn-terms-counter').tap()
    await expect(sheet).toHaveCount(0)
  })
  test.afterAll(async () => { await ctx?.close() })

  test('UI-3060: ending purchase talks reads "You ended the talks with <club> for <clone>", naming the club and the clone', async () => {
    test.setTimeout(300_000)
    const over = bid('over')
    const card = p.locator(`[data-testid="decision"][data-negotiation="${over.negotiationId}"]`)
    await expect(card).toBeVisible()
    await expect(card).toHaveAttribute('data-side', 'buyer')
    const params = templateParams(await card.getByTestId('deal-direction').innerText(), en['deal.purchase'])
    await card.getByTestId(`btn-walk-away-${over.negotiationId}`).tap()
    await expect(p.getByTestId('decision-done')).toBeVisible()
    await atBoth(p, 'decision-done-ended', async (size) => {
      const done = norm(await p.getByTestId('decision-done').innerText())
      expect.soft(done, `${size}: the answer line`).toBe(fill(en['decisions.done.ended'], { club: params.club, name: params.name }))
      expect.soft(done, `${size}: names the club`).toContain(params.club)
      expect.soft(done, `${size}: names the clone`).toContain(params.name)
    })
  })

  test('UI-3061: the Negotiations chips read Open · Ended · Completed, Open lists no ended talk and Ended lists the talks ended in this window', async () => {
    test.setTimeout(300_000)
    await toNegotiations(p)
    const rejected = bid('rejected'), refused = bid('refused')
    await atBoth(p, 'negotiations-open', async (size) => {
      const ok = await expectNegChips(p, size)
      expect.soft(ok, `${size}: the Ended chip`).toBe(true)
      const open = p.getByTestId('btn-negotiations-open')
      if (await open.count()) {
        if ((await open.getAttribute('aria-pressed')) !== 'true') await open.tap()
        expect.soft(await open.getAttribute('aria-pressed'), `${size}: Open pressed`).toBe('true')
      }
      expect.soft(await p.locator('[data-testid="negotiations-view-switch"] button[aria-pressed="true"]').count(), `${size}: one chip pressed`).toBe(1)
      expect.soft(await p.locator('[data-testid="negotiations-ended"], [data-testid="negotiation-ended"]').count(), `${size}: Open lists no ended talk`).toBe(0)
    })
    await atBoth(p, 'negotiations-ended', async (size) => {
      const ended = p.getByTestId('btn-negotiations-ended')
      if (!(await ended.count())) {
        expect.soft(await ended.count(), `${size}: the Ended chip`).toBe(1)
        return
      }
      if ((await ended.getAttribute('aria-pressed')) !== 'true') await ended.tap()
      expect.soft(await ended.getAttribute('aria-pressed'), `${size}: Ended pressed`).toBe('true')
      expect.soft(await p.getByTestId('btn-negotiations-open').getAttribute('aria-pressed'), `${size}: Open off`).toBe('false')
      const list = p.getByTestId('negotiations-ended')
      await expect.soft(list, `${size}: the ended list`).toBeVisible()
      for (const b of [rejected, refused]) {
        expect.soft(await list.locator(`[data-testid="negotiation-ended"][data-negotiation="${b.negotiationId}"]`).count(), `${size}: ${b.want} ended in this window`).toBe(1)
      }
      expect.soft(await p.locator('[data-testid="negotiation"]').count(), `${size}: no open talk under Ended`).toBe(0)
    })
  })

  test('UI-3062: a purchase turned down reads "You offered ₵<fee> for <clone> (<club>) · they said no", with the credits glyph and no gap the size of a key', async () => {
    test.setTimeout(300_000)
    const rejected = bid('rejected')
    await p.getByTestId('tab-home').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
    const rows = await pageRows(p)
    const key = `answer:${rejected.negotiationId}-ended`
    const rr = rows.filter((r) => r.key === key || r.key.startsWith(`${key}:`))
    expect(rr.length, 'the page 100 answer row').toBeGreaterThan(0)
    const feeText = formatMoney(rejected.feeK)
    let first = norm(rr[0].text)
    if (first.endsWith(`₵${feeText}`)) first = first.slice(0, -`₵${feeText}`.length).trim()
    else if (first.endsWith(feeText)) first = first.slice(0, -feeText.length).trim()
    const params = templateParams(norm([first, ...rr.slice(1).map((r) => r.text)].join(' ')), en['news.answer.rejected'])
    const club = params.seller
    const name = params.name   // page 100 writes the name without the clone's generation, the Market with it
    expect(club, 'the seller').toBeTruthy()
    expect(name, 'the clone').toBeTruthy()
    await toNegotiations(p)
    const endedChip = p.getByTestId('btn-negotiations-ended')
    if (await endedChip.count() && (await endedChip.getAttribute('aria-pressed')) !== 'true') await endedChip.tap()
    const line = p.locator(`[data-testid="negotiation-ended"][data-negotiation="${rejected.negotiationId}"]`)
    await expect(line).toHaveCount(1)
    await atBoth(p, 'negotiations-ended-purchase', async (size) => {
      const lines = p.locator('[data-testid="negotiation-ended"]')
      const row = p.locator(`[data-testid="negotiation-ended"][data-negotiation="${rejected.negotiationId}"]`)
      await expect.soft(row, `${size}: the ended purchase line`).toHaveCount(1)
      if (await row.count()) {
        const want = norm(`${fill(en['negotiations.ended-offered'], { fee: feeText, name, club })} · ${en['negotiations.end.rejected']}`)
        const got = norm(await row.innerText()).replace(new RegExp(`(${name})-\\d+`), '$1')
        expect.soft(got, `${size}: the ended purchase words`).toBe(want)
        expect.soft(got, `${size}: names the club`).toContain(club)
        expect.soft(got, `${size}: names the clone`).toContain(name)
        expect.soft(await row.locator('svg.credits').count(), `${size}: the credits glyph`).toBeGreaterThan(0)
      }
      expect.soft(await cloneRunProblems(lines), `${size}: each clone's ended lines stand together`).toEqual([])
      expect.soft(await lineHeightProblems(lines), `${size}: an ended line keeps its text's line height`).toEqual([])
    })
  })

  test('UI-3069: page 100\'s amounts and the open talks\' stage lines carry the credits sign at the phone and the MatePad in landscape', async () => {
    test.setTimeout(300_000)
    await atBoth(p, 'home-page100-amounts', async (size) => {
      await p.getByTestId('tab-home').tap()
      await expect(p.getByTestId('screen-home')).toBeVisible()
      await pageRows(p)
      const bare = await bareAmounts(p.getByTestId('tt-100').locator('.sr-only'))
      expect.soft(bare, `${size}: page 100 amounts carry the credits sign`).toEqual([])
    })
    await toNegotiations(p)
    await atBoth(p, 'negotiations-open-amounts', async (size) => {
      const open = p.getByTestId('btn-negotiations-open')
      if (await open.count() && (await open.getAttribute('aria-pressed')) !== 'true') await open.tap()
      const stages = p.locator('[data-testid="negotiation-stage"]')
      await expect.soft(stages.first(), `${size}: a stage line`).toBeVisible()
      expect.soft(await stages.count(), `${size}: stage lines stand`).toBeGreaterThan(0)
      const bare = await bareAmounts(stages)
      expect.soft(bare, `${size}: stage amounts carry the credits sign`).toEqual([])
    })
  })
})

test.describe('UI-3060, UI-3062: declining a bid for the user\'s clone (twoBids career)', () => {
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

  test('UI-3060: declining a bid reads "You declined <club>\'s offer for <clone>", naming the club and the clone', async () => {
    test.setTimeout(300_000)
    const card = p.locator(`[data-testid="decision"][data-negotiation="${bid.id}"]`)
    await expect(card).toBeVisible()
    await card.getByTestId(`btn-walk-away-${bid.id}`).tap()
    await expect(p.getByTestId('decision-done')).toBeVisible()
    await atBoth(p, 'decision-done-declined', async (size) => {
      const done = norm(await p.getByTestId('decision-done').innerText())
      expect.soft(done, `${size}: the answer line`).toBe(fill(en['decisions.done.declined'], { club: bid.club, name: bid.name }))
      expect.soft(done, `${size}: names the club`).toContain(bid.club)
      expect.soft(done, `${size}: names the clone`).toContain(bid.name)
    })
  })

  test('UI-3062: a bid for the user\'s clone declined reads "<club> offered ₵<fee> for your <clone> · you said no", its clone\'s lines together and no gap the size of a key', async () => {
    test.setTimeout(300_000)
    const card = p.locator(`[data-testid="decision"][data-negotiation="${bid.id}"]`)
    if (await card.count()) {
      await card.getByTestId(`btn-walk-away-${bid.id}`).tap()
      await expect(card).toHaveCount(0)
    }
    await toNegotiations(p)
    await atBoth(p, 'negotiations-ended-sale', async (size) => {
      const endedChip = p.getByTestId('btn-negotiations-ended')
      if (await endedChip.count()) {
        if ((await endedChip.getAttribute('aria-pressed')) !== 'true') await endedChip.tap()
        expect.soft(await endedChip.getAttribute('aria-pressed'), `${size}: Ended pressed`).toBe('true')
      } else {
        expect.soft(await endedChip.count(), `${size}: the Ended chip`).toBe(1)
      }
      const lines = p.locator('[data-testid="negotiation-ended"]')
      const line = p.locator(`[data-testid="negotiation-ended"][data-negotiation="${bid.id}"]`)
      await expect.soft(line, `${size}: the ended sale line`).toHaveCount(1)
      if (await line.count()) {
        expect.soft(await line.getAttribute('data-side'), `${size}: the sale's side`).toBe('seller')
        const want = norm(`${fill(en['negotiations.ended-bid'], { club: bid.club, fee: formatMoney(bid.feeK), name: bid.name })} · ${en['negotiations.end-sale.rejected']}`)
        const got = norm(await line.innerText())
        expect.soft(got, `${size}: the ended sale words`).toBe(want)
        expect.soft(got, `${size}: names the club`).toContain(bid.club)
        expect.soft(got, `${size}: names the clone`).toContain(bid.name)
        expect.soft(await line.locator('svg.credits').count(), `${size}: the credits glyph`).toBeGreaterThan(0)
      }
      expect.soft(await cloneRunProblems(lines), `${size}: each clone's ended lines stand together`).toEqual([])
      expect.soft(await lineHeightProblems(lines), `${size}: an ended line keeps its text's line height`).toEqual([])
    })
  })
})

test.describe('UI-3063, UI-3064, UI-3065, UI-3069: Transfers after the summer window\'s first days', () => {
  let ctx: BrowserContext, p: Page

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(900_000)
    ctx = await newChosenContext(browser, { ...PHONE, baseURL: baseURL ?? process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await ctx.newPage()
    await homeOnSeed(p, 'e2e-1')
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
    for (let d = 1; d < 4; d++) await nextDay(p)
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 4 }), { timeout: 60_000 })
  })
  test.afterAll(async () => { await ctx?.close() })

  test('UI-3063: a deal reads "<clone> to <club>" with its fee as ₵<fee> under the head Fee, and the row under it ₵<wage> a season for <n> seasons; no head names the wage and the years', async () => {
    test.setTimeout(300_000)
    await toTransfers(p)
    await atBoth(p, 'transfers-deals', async (size) => {
      const rows = await teleRows(p, 'tt-120')
      const base = rows.filter((r) => /^deal:\d+-\d+$/.test(r.key))
      const terms = rows.filter((r) => /^terms:\d+-\d+$/.test(r.key))
      const head = rows.find((r) => r.key === 'terms-head')
      expect.soft(head, `${size}: the head row`).toBeTruthy()
      if (head) expect.soft(norm(head.text), `${size}: the head names the fee`).toContain(en['transfers.head-fee'])
      expect.soft(rows.filter((r) => /Wage a season · Years/i.test(r.text)).length, `${size}: no head names the wage and the years`).toBe(0)
      const withFee = base.filter((r) => /\d+(?:\.\d)?[Mk]$/.test(norm(r.text)))
      expect.soft(withFee.length, `${size}: deals with a fee`).toBeGreaterThan(0)
      for (const r of withFee) expect.soft(norm(r.text), `${size}: the fee carries the credits sign (${r.key})`).toMatch(/₵\d+(?:\.\d)?[Mk]$/)
      expect.soft(terms.length, `${size}: terms rows`).toBeGreaterThan(0)
      for (const r of terms) expect.soft(norm(r.text), `${size}: the terms row (${r.key})`).toMatch(/^₵\d+(?:\.\d)?[Mk] a season for \d+ seasons?$/)
      const joined = new Map<string, string>()
      for (const r of rows) {
        const m = /^deal:(\d+-\d+)(?::\d+)?$/.exec(r.key)
        if (!m) continue
        joined.set(m[1], norm(`${joined.get(m[1]) ?? ''} ${r.text}`))
      }
      const feeKeys = new Set(withFee.map((r) => /^deal:(\d+-\d+)$/.exec(r.key)![1]))
      for (const [k, v] of joined) if (feeKeys.has(k)) expect.soft(v, `${size}: the deal ${k} reads <clone> to <club>`).toContain(' to ')
    })
    await transfersToHome(p)
  })

  test('UI-3064: the chips My club · My league · All stand over the page; My club lists only the user\'s club\'s deals, My league his division\'s, All every deal, and the choice is kept', async () => {
    test.setTimeout(300_000)
    await toTransfers(p)
    const all0 = await dealState(p)
    expect.soft(all0.total, 'deals on the All view').toBeGreaterThan(0)
    let allTotal = 0, allOwn = 0, clubTotal = 0, leagueTotal = 0
    let leagueKeys: string[] = []
    await atBoth(p, 'transfers-scope-all', async (size) => {
      const chips = await scopeChips(p)
      if (!chips) { expect.soft(chips, `${size}: the scope chips`).not.toBeNull(); return }
      for (const s of ['club', 'league', 'all'] as const) expect.soft(norm((await chips[s].textContent()) ?? ''), `${size}: the ${s} chip`).toBe(scopeLabel(s))
      const cb = await box(chips.club), lb = await box(chips.league), ab = await box(chips.all)
      expect.soft(cb.left, `${size}: My club first`).toBeLessThan(lb.left)
      expect.soft(lb.left, `${size}: My league second`).toBeLessThan(ab.left)
      expect.soft(Math.max(cb.bottom, lb.bottom, ab.bottom), `${size}: the chips stand over the page`).toBeLessThanOrEqual((await box(p.getByTestId('tt-120'))).top + 1)
      await expect.soft(chips.all, `${size}: All is the default`).toHaveAttribute('aria-pressed', 'true')
      await expect.soft(chips.club, `${size}: My club off`).toHaveAttribute('aria-pressed', 'false')
      await expect.soft(chips.league, `${size}: My league off`).toHaveAttribute('aria-pressed', 'false')
      const st = await dealState(p)
      allTotal = st.total
      allOwn = st.own
      expect.soft(st.total, `${size}: All lists every deal`).toBe(all0.total)
      expect.soft(st.keys, `${size}: All lists the same deals`).toEqual(all0.keys)
    })
    await atBoth(p, 'transfers-scope-club', async (size) => {
      const chips = await scopeChips(p)
      if (!chips) { expect.soft(chips, `${size}: the scope chips`).not.toBeNull(); return }
      if ((await chips.club.getAttribute('aria-pressed')) !== 'true') await chips.club.tap()
      await expect.soft(chips.club, `${size}: My club pressed`).toHaveAttribute('aria-pressed', 'true')
      await expect.soft(chips.all, `${size}: All off`).toHaveAttribute('aria-pressed', 'false')
      const st = await dealState(p)
      clubTotal = st.total
      expect.soft(st.total, `${size}: My club lists only the user's club's deals`).toBe(allOwn)
      expect.soft(st.total, `${size}: My club is within All`).toBeLessThanOrEqual(allTotal)
      await p.evaluate(() => window.scrollTo(0, 0))
      await shot(p, `transfers-scope-club-pressed-${size}`)
      await chips.all.tap()
      await expect.soft(chips.all, `${size}: All restored`).toHaveAttribute('aria-pressed', 'true')
    })
    await atBoth(p, 'transfers-scope-league', async (size) => {
      const chips = await scopeChips(p)
      if (!chips) { expect.soft(chips, `${size}: the scope chips`).not.toBeNull(); return }
      if ((await chips.league.getAttribute('aria-pressed')) !== 'true') await chips.league.tap()
      await expect.soft(chips.league, `${size}: My league pressed`).toHaveAttribute('aria-pressed', 'true')
      await expect.soft(chips.all, `${size}: All off`).toHaveAttribute('aria-pressed', 'false')
      const st = await dealState(p)
      leagueTotal = st.total
      leagueKeys = st.keys
      expect.soft(st.total, `${size}: My league holds some deals`).toBeGreaterThan(0)
      expect.soft(st.total, `${size}: My league holds at least My club's deals`).toBeGreaterThanOrEqual(clubTotal)
      expect.soft(st.total, `${size}: My league is within All`).toBeLessThanOrEqual(allTotal)
      await p.evaluate(() => window.scrollTo(0, 0))
      await shot(p, `transfers-scope-league-pressed-${size}`)
      await chips.all.tap()
      await expect.soft(chips.all, `${size}: All restored`).toHaveAttribute('aria-pressed', 'true')
    })
    const chips = await scopeChips(p)
    if (!chips) { expect.soft(chips, 'the scope chips').not.toBeNull(); return }
    if ((await chips.league.getAttribute('aria-pressed')) !== 'true') await chips.league.tap()
    const before = await dealState(p)
    expect.soft(before.total, 'My league before leaving').toBe(leagueTotal)
    expect.soft(before.keys, 'My league keys before leaving').toEqual(leagueKeys)
    await transfersToHome(p)
    await toTransfers(p)
    const again = await scopeChips(p)
    expect.soft(again, 'the scope chips after returning').not.toBeNull()
    if (again) {
      await expect.soft(again.league, 'My league kept after returning').toHaveAttribute('aria-pressed', 'true')
      await expect.soft(again.all, 'All off after returning').toHaveAttribute('aria-pressed', 'false')
      const after = await dealState(p)
      expect.soft(after.keys, 'My league lists the same deals after returning').toEqual(before.keys)
      await again.all.tap()
      await expect.soft(again.all, 'All restored after returning').toHaveAttribute('aria-pressed', 'true')
    }
    await transfersToHome(p)
  })

  test('UI-3065: Show more stands inside the page\'s frame after its last row and shows more deals, and My club with no deal says so', async () => {
    test.setTimeout(300_000)
    await toTransfers(p)
    await atBoth(p, 'transfers-more', async (size) => {
      const more = p.getByTestId('tt-120').getByTestId('btn-transfers-more')
      const n = await more.count()
      expect.soft(n, `${size}: Show more stands inside the page's frame`).toBe(1)
      if (!n) return
      const scroll = p.getByTestId('tt-120').getByTestId('tt-scroll')
      if (await scroll.count()) await scroll.evaluate((el) => { el.scrollTop = el.scrollHeight })
      await more.scrollIntoViewIfNeeded()
      const mb = await box(more), frame = await box(p.getByTestId('tt-120'))
      const last = await box(p.getByTestId('tt-120').locator('.tt-row-line').last())
      expect.soft(mb.top, `${size}: Show more after the last row`).toBeGreaterThanOrEqual(last.bottom - 1)
      expect.soft(mb.bottom, `${size}: Show more inside the frame`).toBeLessThanOrEqual(frame.bottom + 1)
      expect.soft(mb.top, `${size}: Show more inside the frame`).toBeGreaterThanOrEqual(frame.top - 1)
    })
    const before = (await teleRows(p, 'tt-120')).filter((r) => /^deal:\d+-\d+$/.test(r.key)).length
    const more = p.getByTestId('btn-transfers-more')
    if (await more.count()) {
      await more.scrollIntoViewIfNeeded()
      await more.tap()
      await expect.poll(async () => (await teleRows(p, 'tt-120')).filter((r) => /^deal:\d+-\d+$/.test(r.key)).length, { timeout: 15_000 }).toBeGreaterThan(before)
    } else {
      expect.soft(await more.count(), 'the Show more key').toBe(1)
    }
    await atBoth(p, 'transfers-none-club', async (size) => {
      const chips = await scopeChips(p)
      if (!chips) { expect.soft(chips, `${size}: the scope chips`).not.toBeNull(); return }
      if ((await chips.club.getAttribute('aria-pressed')) !== 'true') await chips.club.tap()
      await expect.soft(chips.club, `${size}: My club pressed`).toHaveAttribute('aria-pressed', 'true')
      const body = norm(await p.getByTestId('screen-transfers').innerText())
      expect.soft(en['transfers.none-club'], `${size}: the My club empty text key`).not.toBe('')
      expect.soft(body, `${size}: My club with no deal says so`).toContain(en['transfers.none-club'])
      await chips.all.tap()
      await expect.soft(chips.all, `${size}: All restored`).toHaveAttribute('aria-pressed', 'true')
    })
    await transfersToHome(p)
  })

  test('UI-3069: every amount on Transfers carries the credits sign at the phone and the MatePad in landscape', async () => {
    test.setTimeout(300_000)
    await toTransfers(p)
    await atBoth(p, 'transfers-amounts', async (size) => {
      const bare = await bareAmounts(p.getByTestId('tt-120').locator('.sr-only'))
      expect.soft(bare, `${size}: Transfers amounts carry the credits sign`).toEqual([])
    })
  })
})

test.describe('UI-3061, UI-3065, UI-3066, UI-3067, UI-3068: Market\'s Finances, Contracts and Transfers on summer-window day 1', () => {
  let ctx: BrowserContext, p: Page

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(900_000)
    ctx = await newChosenContext(browser, { ...PHONE, baseURL: baseURL ?? process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await ctx.newPage()
    await homeOnSeed(p, 'e2e-1')
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
  })
  test.afterAll(async () => { await ctx?.close() })

  test('UI-3066: the sentence on what the board would add to the wage bill stands directly under the Wage room value', async () => {
    test.setTimeout(300_000)
    await toFinances(p)
    await atBoth(p, 'finances-wage-room', async (size) => {
      const room = p.getByTestId('finances-wage-room'), how = p.getByTestId('finances-wage-room-how')
      await expect.soft(room, `${size}: the Wage room value`).toBeVisible()
      await expect.soft(how, `${size}: the sentence`).toBeVisible()
      if (!(await room.count()) || !(await how.count())) return
      const rb = await box(room), hb = await box(how)
      expect.soft(hb.top, `${size}: the sentence under the value`).toBeGreaterThanOrEqual(rb.bottom - 0.5)
      expect.soft(hb.top, `${size}: the sentence directly under the value`).toBeLessThanOrEqual(rb.bottom + 12)
      expect.soft(Math.abs(hb.left - rb.left), `${size}: the sentence aligned with the value`).toBeLessThanOrEqual(2)
    })
  })

  test('UI-3068: Contracts lists only the clones whose contract ends this season or next, with the wage, the end, and in the last season his ask beside a Renew key that opens the terms at his ask; All contracts opens Squad on its contract view', async () => {
    test.setTimeout(300_000)
    await toFinances(p)
    const table = p.getByTestId('finances-contracts-table')
    await expect(table).toBeVisible()
    await atBoth(p, 'contracts-list', async (size) => {
      expect.soft(await table.getAttribute('data-season'), `${size}: the contracts table names its season`).toBe('1')
      const rows = p.getByTestId('finances-contracts').getByTestId('contract-row')
      await expect.poll(async () => rows.count(), { timeout: 10_000 }).toBeGreaterThan(6)
      const list = await rows.evaluateAll((els) => els.map((e) => ({
        clone: e.getAttribute('data-clone'), until: e.getAttribute('data-until'), last: e.getAttribute('data-last-season'),
        demandK: e.querySelector('[data-testid="contract-demand"]')?.getAttribute('data-k') ?? null,
        renew: !!e.querySelector(`[data-testid="btn-contract-renew-${e.getAttribute('data-clone')}"]`),
        wage: !!e.querySelector('[data-testid="contract-wage"]'), end: !!e.querySelector('[data-testid="contract-until"]'),
      })))
      expect.soft(list.length, `${size}: the rows`).toBeGreaterThan(0)
      for (const r of list) {
        expect.soft(r.until, `${size}: clone ${r.clone} has an end`).not.toBeNull()
        expect.soft(Number(r.until), `${size}: clone ${r.clone} ends this season or next`).toBeLessThanOrEqual(2)
        expect.soft(r.wage, `${size}: clone ${r.clone} shows his wage`).toBe(true)
        expect.soft(r.end, `${size}: clone ${r.clone} shows his end`).toBe(true)
        if (r.last === 'true') {
          expect.soft(r.renew, `${size}: clone ${r.clone} has a Renew key`).toBe(true)
          expect.soft(r.demandK, `${size}: clone ${r.clone} shows his ask`).not.toBeNull()
          expect.soft(Number(r.demandK), `${size}: clone ${r.clone} ask`).toBeGreaterThan(0)
        } else {
          expect.soft(r.renew, `${size}: clone ${r.clone} has no Renew key`).toBe(false)
        }
      }
      expect.soft(list.some((r) => r.last === 'true'), `${size}: a clone in his last season`).toBe(true)
    })
    await atBoth(p, 'contracts-renew', async (size) => {
      const row = p.locator('[data-testid="contract-row"][data-last-season="true"]').first()
      if (!(await row.count())) { expect.soft(await row.count(), `${size}: a last-season row`).toBe(1); return }
      const clone = await row.getAttribute('data-clone')
      const renew = row.getByTestId(`btn-contract-renew-${clone}`)
      if (!(await renew.count())) { expect.soft(await renew.count(), `${size}: the Renew key`).toBe(1); return }
      const demandK = Number(await row.getByTestId('contract-demand').getAttribute('data-k'))
      await row.scrollIntoViewIfNeeded()
      const kb = await box(renew), rb = await box(row), ask = await box(row.getByTestId('contract-demand'))
      expect.soft(kb.left, `${size}: the Renew key stands right of the ask`).toBeGreaterThanOrEqual(ask.right)
      expect.soft(kb.bottom, `${size}: the Renew key inside its row`).toBeLessThanOrEqual(rb.bottom + 1)
      await renew.tap()
      const sheet = p.getByTestId('terms-sheet')
      await expect.soft(sheet, `${size}: the renewal's terms`).toBeVisible()
      if (await sheet.count()) {
        await expect.soft(sheet.getByTestId('terms-demand'), `${size}: the terms at his ask`).toHaveAttribute('data-k', String(demandK))
        await sheet.getByTestId('btn-terms-back').tap()
        await expect.soft(sheet, `${size}: the terms closed`).toHaveCount(0)
      }
    })
    await atBoth(p, 'contracts-squad', async (size) => {
      if (!(await p.getByTestId('screen-squad').isVisible())) {
        const all = p.getByTestId('btn-all-contracts')
        if (!(await all.count())) { expect.soft(await all.count(), `${size}: the All contracts key`).toBe(1); return }
        await all.scrollIntoViewIfNeeded()
        await all.tap()
      }
      await expect.soft(p.getByTestId('screen-squad'), `${size}: Squad open`).toBeVisible()
      await expect.soft(p.getByTestId('lineup'), `${size}: the lineup`).toBeVisible()
      await expect.soft(p.getByTestId('btn-view-switch'), `${size}: the contract view`).toHaveAttribute('data-view', 'contract')
    })
  })

  test('UI-3065: with no deal in the window the Transfers page says "No deals yet in this window" and its chips stand with All default', async () => {
    test.setTimeout(300_000)
    await toTransfers(p)
    await atBoth(p, 'transfers-none', async (size) => {
      const chips = await scopeChips(p)
      if (!chips) { expect.soft(chips, `${size}: the scope chips`).not.toBeNull(); return }
      for (const s of ['club', 'league', 'all'] as const) expect.soft(norm((await chips[s].textContent()) ?? ''), `${size}: the ${s} chip`).toBe(scopeLabel(s))
      await expect.soft(chips.all, `${size}: All is the default`).toHaveAttribute('aria-pressed', 'true')
      const body = norm(await p.getByTestId('screen-transfers').innerText())
      expect.soft(en['transfers.none'], `${size}: the empty text key`).not.toBe('')
      expect.soft(body, `${size}: the empty line`).toContain(en['transfers.none'])
      expect.soft(body, `${size}: no deals yet in this window`).toContain('No deals yet in this window')
    })
    await transfersToHome(p)
  })

  test('UI-3061: with no talks ended in the window the Ended chip says "No talks ended in this window"', async () => {
    test.setTimeout(300_000)
    await toNegotiations(p)
    await atBoth(p, 'negotiations-ended-none', async (size) => {
      const ok = await expectNegChips(p, size)
      if (!ok) { expect.soft(ok, `${size}: the Ended chip`).toBe(true); return }
      const ended = p.getByTestId('btn-negotiations-ended')
      if ((await ended.getAttribute('aria-pressed')) !== 'true') await ended.tap()
      await expect.soft(ended, `${size}: Ended pressed`).toHaveAttribute('aria-pressed', 'true')
      const none = p.getByTestId('negotiations-ended-none')
      await expect.soft(none, `${size}: the no-ended line`).toBeVisible()
      if (await none.count()) {
        expect.soft(en['negotiations.ended-none'], `${size}: the no-ended key`).not.toBe('')
        expect.soft(norm(await none.innerText()), `${size}: the no-ended words`).toBe(en['negotiations.ended-none'])
      }
      expect.soft(await p.locator('[data-testid="negotiation-ended"]').count(), `${size}: no ended line`).toBe(0)
    })
  })

  test('UI-3067: before any money has moved the pane says "Nothing earned or spent yet this season" in place of a table of zeros, and once money moves it shows the table', async () => {
    test.setTimeout(600_000)
    await toFinances(p)
    await atBoth(p, 'finances-empty', async (size) => {
      const empty = p.getByTestId('finances-empty'), table = p.getByTestId('finances-table')
      const n = await empty.count()
      expect.soft(n, `${size}: the empty line`).toBe(1)
      if (n) {
        expect.soft(en['finances.empty'], `${size}: the empty key`).not.toBe('')
        expect.soft(norm(await empty.innerText()), `${size}: the empty words`).toBe(en['finances.empty'])
      }
      expect.soft(await table.count(), `${size}: no table of zeros`).toBe(0)
    })
    if (!(await p.getByTestId('finances-empty').count())) return
    await simulateToMatchday(p, 1)
    await playMatchday(p)
    await homeAfter(p, 60_000)
    await toFinances(p)
    await atBoth(p, 'finances-table', async (size) => {
      await expect.soft(p.getByTestId('finances-table'), `${size}: the table once money moves`).toBeVisible()
      expect.soft(await p.getByTestId('finances-empty').count(), `${size}: no empty line`).toBe(0)
    })
  })
})
