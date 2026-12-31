// UI-445…UI-447, WM-92, WM-93, WM-109: a bid for a clone in another club's talks. One career on seed e2e-3 on an Android phone
// (360×780, DPR 3, touch), at Home after the draft: the user plays the bid in-talks.ts finds by playing the same career in the
// engine. On summer-window day 1 he bids from Market › Search; each day he accepts the seller's counter or counters the clone's ask
// with the same wage from Market › Negotiations, every other reply walked away from, and Next window day, until another club's
// higher bid ends his personal terms: the Home's page 100 says so under "Your offers" (UI-447). On that day a clone in another
// club's personal terms shows "In talks" on his Market row, his offer sheet says how many clubs are in talks and that one agreed a
// fee, and the user's bid opens (UI-445); a clone the Market bars shows why on his row and on his card, with no Offer key (UI-446).
// Each check runs at the phone and the MatePad in landscape (1200×673) and portrait (789×1084). `G17U_SHOTS=<folder>` saves each
// screen as `<screen>-<phone|landscape|portrait>.png`.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATCHDAYS } from '../src/worker/protocol.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerDecisions, closeFilters, fillFee, homeAfter, nextWindowDay, openFilters, toTransfer, toHome } from './flow.ts'
import { inTalksPlan, type Found, type InTalksPlan, type Move } from './in-talks.ts'
import { newChosenContext } from './context.ts'
import { atSizesOf, cut } from './layout.ts'

// e2e-1 before, on which 0.6.7's market holds no such take-over and the search played every candidate for over an hour
const SEED = 'e2e-3'
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const
const SHOTS = process.env.G17U_SHOTS
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))
/** The words of a template between its placeholders. */
const parts = (text: string) => text.split(/\{\w+\}/).map((s) => s.trim()).filter(Boolean)

const atSizes = atSizesOf(SIZES, SHOTS)

/** Page 100's rows as its reader gives them, all written. */
async function pageRows(p: Page): Promise<{ key: string | null; text: string }[]> {
  await p.getByTestId('tab-home').tap()
  await p.getByTestId('tt-100').getByTestId('tt-scroll').tap()
  return p.getByTestId('tt-100').locator('.sr-only p').evaluateAll((els) => els.map((e) => ({ key: e.getAttribute('data-row'), text: e.textContent ?? '' })))
}

/** Home's Next window day, every reply left walked away from first; the phase's day is `day` after. */
async function nextDay(p: Page, day: number): Promise<void> {
  await p.getByTestId('tab-home').tap()
  await homeAfter(p, 60_000)
  await answerDecisions(p)
  await nextWindowDay(p)
  await homeAfter(p, 60_000)
  await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day }), { timeout: 60_000 })
}

/** Market › Search filtered to the clone's role and up to a tenth over his market value; his row brought into the list. */
async function marketRow(p: Page, c: Found): Promise<Locator> {
  await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  await p.getByTestId('tab-market-search').tap()
  // a clone the list Within your reach leaves out stands in All clones
  const all = p.getByTestId('btn-market-reach-all')
  if ((await all.getAttribute('aria-pressed')) !== 'true') await all.tap()
  await expect(all).toHaveAttribute('aria-pressed', 'true')
  // the role chips stand outside the sheet, so tap the chip before opening it
  const role = p.getByTestId(`btn-market-role-${c.role}`)
  if ((await role.getAttribute('aria-pressed')) !== 'true') await role.tap()
  await expect(role).toHaveAttribute('aria-pressed', 'true')
  await openFilters(p, 'market')
  // the highest value field takes millions; a tenth over his value on the window's first day, which moves from day to day
  await p.getByTestId('input-market-max-value').fill(String(Math.ceil(c.valueK * 1.1) / 1000))
  await closeFilters(p, 'market')
  const row = p.getByTestId(`row-clone-${c.cloneId}`)
  for (let i = 0; i < 80 && !(await row.count()); i++) {
    const more = p.getByTestId('btn-market-more')
    if (await more.isVisible()) await more.tap()
    else await p.waitForTimeout(250)
  }
  await expect(row).toHaveCount(1)
  return row.locator('xpath=ancestor::li[1]')
}

/** Market › Negotiations, the talks `id` opened. */
async function openNegotiation(p: Page, id: number): Promise<void> {
  await p.getByTestId('tab-market').tap()
  await p.getByTestId('tab-market-negotiations').tap()
  await p.getByTestId(`btn-negotiate-${id}`).tap()
}

/** The user's move of one window day, as in-talks.ts plays it. */
async function play(p: Page, plan: InTalksPlan, m: Move): Promise<void> {
  const t = plan.taken
  if (m.move === 'open') {
    await (await marketRow(p, t)).getByTestId(`btn-market-offer-${t.cloneId}`).tap()
    await toTransfer(p)
    await fillFee(p, m.feeK)
    await expect(p.getByTestId('fee-sends')).toHaveAttribute('data-k', String(m.feeK))
    await p.getByTestId('btn-fee-offer').tap()
    await expect(p.getByTestId('negotiation-dialog')).toHaveCount(0)
  } else if (m.move === 'accept') {
    await openNegotiation(p, t.negotiationId)
    await p.getByTestId('btn-fee-accept').tap()
    await expect(p.getByTestId('negotiation-dialog')).toHaveCount(0)
  } else {
    await openNegotiation(p, t.negotiationId)
    await expect(p.getByTestId('terms-sheet')).toHaveAttribute('data-turn', 'user')
    await p.getByTestId('input-terms-wage').fill(String(m.wageK * MATCHDAYS))
    await p.getByTestId(`btn-terms-years-${m.years}`).tap()
    await expect(p.getByTestId('btn-terms-counter')).toHaveAttribute('data-k', String(m.wageK * MATCHDAYS))
    await p.getByTestId('btn-terms-counter').tap()
    await expect(p.getByTestId('terms-sheet')).toHaveCount(0)
  }
}

test.describe('a bid for a clone in another club\'s talks, on an Android phone at 360×780', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let plan: InTalksPlan

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(900_000)
    plan = inTalksPlan(SEED)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, SEED)
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
    for (let day = 1; day < plan.taken.day; day++) {
      for (const m of plan.taken.moves.filter((x) => x.day === day)) await play(p, plan, m)
      await nextDay(p, day + 1)
    }
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-447: a clone who agrees another club\'s terms while the user is in personal terms ends the user\'s talks, and page 100 says so under Your offers in one line', async () => {
    const t = plan.taken, rows = await pageRows(p)
    const band = rows.findIndex((r) => r.text.trim() === en['news.answers'].toUpperCase())
    expect(band, 'the Your offers band').toBeGreaterThan(0)
    const mine = rows.map((r, i) => ({ ...r, i })).filter((r) => r.key?.startsWith(`answer:${t.negotiationId}-`))
    expect(new Set(mine.map((r) => r.key!.replace(/:\d+$/, '')))).toEqual(new Set([`answer:${t.negotiationId}-ended`]))
    expect(mine[0].i).toBeGreaterThan(band)
    // "Your talks for", the clone, "end: the player agreed terms with another club", over whole rows
    const text = mine.map((r) => r.text).join(' ').replace(/\s+/g, ' ').trim()
    const [before, after] = parts(en['news.answer.end-why'])
    expect(text.startsWith(`${before} `), text).toBe(true)
    expect(text.endsWith(` ${after} ${en['news.answer.end.chose-other']}`), text).toBe(true)
    for (const r of mine) expect(r.text.length, 'a row of the page').toBeLessThanOrEqual(39)
    // his talks are over: none is left in Market › Negotiations
    await p.getByTestId('tab-market').tap()
    await p.getByTestId('tab-market-negotiations').tap()
    await expect(p.locator(`[data-testid="negotiation"][data-negotiation="${t.negotiationId}"]`)).toHaveCount(0)
    await p.getByTestId('tab-home').tap()
    const at = p.getByTestId('tt-100').locator(`.tt-grid > div:nth-child(${mine[0].i + 1})`)
    await atSizes(p, 'inbox-chose-other', at, async () => { expect(await cut(at)).toBe('') })
  })

  test('UI-445: a clone in another club\'s personal terms shows In talks on his Market row; his offer sheet says one club agreed a fee, and the user\'s bid opens', async () => {
    const x = plan.inTalks, li = await marketRow(p, x)
    const tag = li.getByTestId('row-in-talks')
    await expect(tag).toHaveText(en['market.in-talks'])
    await expect(li.getByTestId('row-bar')).toHaveCount(0)
    await atSizes(p, 'list-in-talks', li, async () => { expect(await cut(tag)).toBe('') })
    await li.getByTestId(`btn-market-offer-${x.cloneId}`).tap()
    await toTransfer(p)
    const line = p.getByTestId('fee-talks')
    await expect(line).toHaveAttribute('data-others', String(x.others))
    await expect(line).toHaveAttribute('data-agreed', 'true')
    await expect(line).toHaveText(x.others === 1 ? en['talks.one-agreed'] : fill(en['talks.many-agreed'], { count: x.others }))
    // no hint of any answer: the line says who is in talks, never what the seller would say, and no likely fee shows
    await expect(p.getByTestId('fee-likely')).toHaveCount(0)
    await atSizes(p, 'offer-talks', line, async () => {
      expect(await cut(line)).toBe('')
      expect(await cut(p.getByTestId('btn-fee-offer'))).toBe('')
    })
    await fillFee(p, x.feeK)
    await p.getByTestId('btn-fee-offer').tap()
    await expect(p.getByTestId('negotiation-dialog')).toHaveCount(0)
    await p.getByTestId('tab-market-negotiations').tap()
    await expect(p.locator(`[data-testid="negotiation"][data-clone="${x.cloneId}"]`)).toHaveCount(1)
  })

  test('UI-446: a clone the Market bars shows why on his row with no Offer key, and his card gives the reason in place of Offer', async () => {
    const y = plan.barred, li = await marketRow(p, y)
    const bar = li.getByTestId('row-bar')
    await expect(bar).toHaveAttribute('data-bar', y.bar)
    await expect(bar).toHaveText(en[`market.bar.${y.bar}` as 'market.bar.move-agreed'])
    await expect(li.getByTestId(`btn-market-offer-${y.cloneId}`)).toHaveCount(0)
    await expect(li.getByTestId('row-in-talks')).toHaveCount(0)
    await atSizes(p, 'list-barred', li, async () => { expect(await cut(bar)).toBe('') })
    await li.getByTestId(`row-clone-${y.cloneId}`).tap()
    const card = p.getByTestId('dialog-card'), reason = card.getByTestId('card-offer-reason')
    await expect(reason).toHaveAttribute('data-reason', y.bar)
    await expect(card.getByTestId('btn-card-offer')).toHaveCount(0)
    await atSizes(p, 'card-barred', reason, async () => { expect(await cut(reason)).toBe('') })
    await card.getByTestId('btn-card-close').tap()
  })
})
