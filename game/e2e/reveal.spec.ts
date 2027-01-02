// UI-413…UI-415, DEC-37. One career on seed e2e-1 on an Android phone (360×780, DPR 3, touch), at Home after the draft: on
// summer-window day 1 the user offers a free agent of stature 6 or more his demand; on day 2 he bids for a clone of stature 6 or
// more and for one below 6, the three reveal.ts finds by playing the same career in the engine. Next window day: the free agent
// signs as day 3 begins and his reveal plays at his level over Home, and a tap skips it. The bids' sellers agreed, so each waits
// for the user's personal terms: Accept on the first one's decision card plays its reveal, and Accept on the second one's terms
// sheet plays none. The reveal's own end is held while it is checked, so the tap is what ends it. `G17S_SHOTS=<folder>` saves the
// purchase's reveal at the phone and the MatePad in landscape (1200×673) and portrait (789×1084) as
// `reveal-purchase-<phone|landscape|portrait>.png`.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { cloneNameText } from '../src/i18n/names.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerDecisions, closeFilters, fillFee, goKey, openFilters, toTransfer, toHome } from './flow.ts'
import { revealPlan, type RevealDeal, type RevealPlan } from './reveal.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const SEED = 'e2e-1'
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const
const SHOTS = process.env.G17S_SHOTS
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

/** Market › Search filtered to the clone's role and up to his market value, his row brought into the list; his row's offer key. */
async function offerFrom(p: Page, d: RevealDeal, fee = true): Promise<void> {
  await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  const count = p.getByTestId('market-count'), role = p.getByTestId(`btn-market-role-${d.role}`)
  // the role chips stand outside the sheet, so tap the chip before opening it
  if ((await role.getAttribute('aria-pressed')) !== 'true') {
    const before = await count.getAttribute('data-count')
    await role.tap()
    await expect(role).toHaveAttribute('aria-pressed', 'true')
    await expect(count).not.toHaveAttribute('data-count', before!, { timeout: 30_000 })
  }
  await openFilters(p, 'market')
  const max = p.getByTestId('input-market-max-value')
  // the highest value field takes millions
  if ((await max.inputValue()) !== String(d.valueK / 1000)) {
    const before = await count.getAttribute('data-count')
    await max.fill(String(d.valueK / 1000))
    await expect(count).not.toHaveAttribute('data-count', before!, { timeout: 30_000 })
  }
  await closeFilters(p, 'market')
  const row = p.getByTestId(`row-clone-${d.cloneId}`)
  for (let i = 0; i < 40 && !(await row.count()); i++) {
    const more = p.getByTestId('btn-market-more')
    if (await more.isVisible()) await more.tap()
    else await p.waitForTimeout(250)
  }
  await expect(row).toHaveCount(1)
  await row.locator('xpath=ancestor::li[1]').getByTestId(`btn-market-offer-${d.cloneId}`).tap()
  if (fee) await toTransfer(p)
}

/** Records each reveal that shows from now on, once: its level and the name on its band. One observer for the page. */
const watchReveals = (p: Page) => p.evaluate(() => {
  const w = window as unknown as { __reveals: { level: number; name: string }[]; __revealSeen?: WeakSet<Element> }
  w.__reveals = []
  if (w.__revealSeen) return
  const seen = (w.__revealSeen = new WeakSet<Element>())
  new MutationObserver(() => {
    const el = document.querySelector('[data-testid="draft-reveal"]')
    if (!el || seen.has(el)) return
    seen.add(el)
    w.__reveals.push({ level: Number(el.getAttribute('data-level')), name: el.querySelector('[data-testid="reveal-name"]')?.textContent ?? '' })
  }).observe(document.body, { subtree: true, childList: true })
})
const revealsSeen = (p: Page) => p.evaluate(() => (window as unknown as { __reveals: { level: number; name: string }[] }).__reveals)
/** Holds the reveal's own end (its 1.6, 2.4 or 3.2 s timer), so that only a tap or a key ends it; `false` lets it end again. */
const holdRevealEnd = (p: Page, hold: boolean) => p.evaluate((on) => {
  const w = window as unknown as { setTimeout: typeof setTimeout; __setTimeout?: typeof setTimeout }
  w.__setTimeout ??= w.setTimeout
  const real = w.__setTimeout
  w.setTimeout = (on
    ? (f: () => void, ms?: number, ...a: unknown[]) => ([1600, 2400, 3200].includes(ms ?? 0) ? 0 : real(f, ms, ...a))
    : real) as typeof setTimeout
}, hold)

/** The reveal on screen at `d`'s level with his names on the band; a tap skips it. */
async function revealPlaysAndSkips(p: Page, d: RevealDeal, shot?: string): Promise<void> {
  const reveal = p.getByTestId('draft-reveal')
  await expect(reveal).toBeVisible({ timeout: 60_000 })
  await expect(reveal).toHaveAttribute('data-level', String(d.level))
  await expect(p.getByTestId('reveal-level')).toHaveText(en[`reveal.level.${d.level}` as keyof typeof en])
  await expect(p.getByTestId('reveal-name')).toHaveText(cloneNameText(d.name, 'dna'))
  await expect(reveal).toContainText(cloneNameText(d.name, 'clone'))
  if (SHOTS && shot) {
    await p.waitForTimeout(1500)   // the band, the shards and the names drawn
    for (const s of SIZES) {
      await resize(p, s.size)
      await p.screenshot({ path: `${SHOTS}/${shot}-${s.tag}.png` })
    }
    await resize(p, PHONE.viewport)
  }
  await reveal.tap()
  await expect(reveal).toHaveCount(0)
}

test.describe('a purchase or a signing of a legend of stature 6 or more plays the draft\'s reveal, on an Android phone at 360×780', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let plan: RevealPlan
  const card = (d: RevealDeal) => p.locator(`[data-testid="decision"][data-negotiation="${d.negotiationId}"]`)

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(900_000)
    plan = revealPlan(SEED)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, SEED)
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
    // day 1: the free agent's terms at his demand, who answers as day 3 begins (WM-97)
    await offerFrom(p, plan.free, false)
    const sheet = p.getByTestId('terms-sheet')
    await expect(sheet).toBeVisible()
    const offer = p.getByTestId('btn-terms-offer')
    await expect(offer).toHaveAttribute('data-years', String(plan.free.years))
    await expect(offer).toHaveAttribute('data-k', (await p.getByTestId('terms-demand').getAttribute('data-k'))!)
    await offer.tap()
    await expect(sheet).toHaveCount(0)
    await p.getByTestId('tab-home').tap()
    await expect(p.locator('[data-testid="btn-simulate"]:enabled:not([data-held]), [data-testid="btn-decisions-waiting"]').first()).toBeVisible({ timeout: 60_000 })
    await answerDecisions(p)
    await goKey(p, 'advance-window-day').tap()
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 2 }), { timeout: 60_000 })
    // day 2: the two bids at the plan's fees, whose sellers agree as day 3 begins
    for (const d of [plan.high, plan.low]) {
      await offerFrom(p, d)
      await expect(p.getByTestId('negotiation-dialog')).toBeVisible()
      await fillFee(p, d.feeK)
      await expect(p.getByTestId('fee-sends')).toHaveAttribute('data-k', String(d.feeK))
      await p.getByTestId('btn-fee-offer').tap()
      await expect(p.getByTestId('negotiation-dialog')).toHaveCount(0)
    }
    // no reveal before a deal is agreed
    await expect(p.getByTestId('draft-reveal')).toHaveCount(0)
    await p.getByTestId('tab-home').tap()
    await expect(p.locator('[data-testid="btn-simulate"]:enabled:not([data-held]), [data-testid="btn-decisions-waiting"]').first()).toBeVisible({ timeout: 60_000 })
    await answerDecisions(p)
    await watchReveals(p)
    await holdRevealEnd(p, true)
    await goKey(p, 'advance-window-day').tap()
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 3 }), { timeout: 60_000 })
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-414: a free agent of stature 6 or more who signs two window days after his offer plays the reveal at his level over Home, and a tap skips it', async () => {
    await revealPlaysAndSkips(p, plan.free)
    // the free agent's alone: the two purchases waiting for the user's terms play nothing yet
    expect(await revealsSeen(p)).toEqual([{ level: plan.free.level, name: cloneNameText(plan.free.name, 'dna') }])
    await expect(p.getByTestId('home-phase')).toBeVisible()
  })

  test('UI-413: Accept on a purchase of a clone of stature 6 or more completes it and plays the reveal at his level, and a tap skips it', async () => {
    await watchReveals(p)
    const accept = card(plan.high).getByTestId(`btn-accept-${plan.high.negotiationId}`)
    await accept.scrollIntoViewIfNeeded()
    await expect(accept).toBeEnabled()
    await accept.tap()
    await revealPlaysAndSkips(p, plan.high, 'reveal-purchase')
    expect(await revealsSeen(p)).toEqual([{ level: plan.high.level, name: cloneNameText(plan.high.name, 'dna') }])
    await expect(card(plan.high)).toHaveCount(0)
  })

  test('UI-415: Accept on the terms sheet of a purchase of a clone below stature 6 completes it and plays no reveal', async () => {
    await watchReveals(p)
    const negotiate = p.getByTestId(`btn-negotiate-n-${plan.low.negotiationId}`)
    await negotiate.scrollIntoViewIfNeeded()
    await negotiate.tap()
    const sheet = p.getByTestId('terms-sheet')
    await expect(sheet).toBeVisible()
    await p.getByTestId('btn-terms-accept').tap()
    await expect(sheet).toHaveCount(0)
    await expect(card(plan.low)).toHaveCount(0)
    await p.waitForTimeout(500)
    expect(await revealsSeen(p)).toEqual([])
    await expect(p.getByTestId('draft-reveal')).toHaveCount(0)
    await holdRevealEnd(p, false)
  })
})
