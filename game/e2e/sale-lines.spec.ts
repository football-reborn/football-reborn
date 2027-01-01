// UI-477, UI-478: a sale's lines are read from the user's side. One career on seed e2e-2 (on e2e-1 no bid accepted goes on to
// terms) on an Android phone (360×780, DPR 3, touch), at Home after the draft: on summer-window day 1 the user lists the clones of
// his bench and his stands from their cards, and plays Next window day. On day 2 the card of a club's bid on Market › Negotiations
// names the club as the bidder; countered from its dialog, it reads that the club offered and the user asked (UI-477). Another
// club's bid, for another clone, accepted from its dialog, goes on to the club's personal terms with the clone, which its card and
// its dialog read from the user's side; no line of a sale, on its card, the Home's decisions or its dialog, says the user offered,
// on day 2 and on day 3 (UI-478). Each card is checked at the phone and the MatePad in landscape (1200×673) and portrait
// (789×1084). `G17W_SHOTS=<folder>` saves each screen as `<screen>-<phone|landscape|portrait>.png`.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { formatCredits } from '../src/i18n/t.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerDecisions, fillFee, homeAfter, nextWindowDay, openEnded, openOwnSquad, toHome } from './flow.ts'
import { newChosenContext } from './context.ts'
import { resize, cut } from './layout.ts'

const SEED = 'e2e-2'
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const
const SHOTS = process.env.G17W_SHOTS
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))
/** The words of a template between its placeholders. */
const parts = (text: string) => text.split(/\{\w+\}/).map((s) => s.trim()).filter(Boolean)
/** The buyer's words: his own offer on the card, the fee stage and the terms sheet, and the amount he sends. */
const BUYERS = [parts(en['negotiations.fee-offered'])[0], en['fee.your-offer'], en['terms.your-offer'], en['deal.your-wage'], parts(en['fee.sends'])[0]]

/** At each size: `at` brought to the centre, each of `lines` whole, and with G17W_SHOTS the screen saved; the phone's size after. */
async function atSizes(p: Page, screen: string, at: Locator, lines: Locator[]): Promise<void> {
  for (const s of SIZES) {
    await resize(p, s.size)
    await at.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await p.waitForTimeout(150)
    for (const l of lines) expect(await cut(l), `${screen} at the ${s.tag}`).toBe('')
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/${screen}-${s.tag}.png` })
  }
  await resize(p, PHONE.viewport)
}

/** Lists each clone of the bench and the stands from his card (Squad › his row › List). */
async function listBenchAndStands(p: Page): Promise<number> {
  await openOwnSquad(p)
  const ids = (await p.locator('li[data-section="bench"] [data-testid^="open-card-"], li[data-section="stands"] [data-testid^="open-card-"]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!))).map((t) => Number(t.replace('open-card-', '')))
  for (const id of ids) {
    await p.getByTestId(`open-card-${id}`).tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    const list = p.getByTestId('btn-card-list')
    await list.scrollIntoViewIfNeeded()
    await list.tap()
    await expect(p.getByTestId('card-listed')).toHaveText(en['squad.listed'])
    await p.getByTestId('btn-card-close').tap()
  }
  return ids.length
}

/** Market › Negotiations. */
async function negotiations(p: Page): Promise<void> {
  await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  await p.getByTestId('tab-market-negotiations').tap()
  if ((await p.getByTestId('btn-negotiations-open').getAttribute('aria-pressed')) !== 'true') await p.getByTestId('btn-negotiations-open').tap()
  await expect(p.getByTestId('market-negotiations')).toBeVisible()
}

const saleCard = (p: Page, id: number) => p.locator(`[data-testid="negotiation"][data-negotiation="${id}"]`)
/** The club a sale's first line names: "<name> to <club>". */
const buyerOf = async (card: Locator): Promise<string> => {
  const line = (await card.locator('p').first().innerText()).trim()
  return line.slice(line.lastIndexOf(` ${parts(en['negotiations.sale'])[0]} `) + parts(en['negotiations.sale'])[0].length + 2)
}

/** Each sale's card, open and ended, and each open sale's dialog, opened from its card, hold no word of the buyer's. */
async function noBuyerLine(p: Page, day: string): Promise<void> {
  await negotiations(p)
  const openSales = p.locator('[data-testid="negotiation"][data-side="seller"]')
  expect(await openSales.count(), `${day}: the open sales on Negotiations`).toBeGreaterThan(0)
  for (const text of await openSales.allInnerTexts()) for (const w of BUYERS) expect(text, `${day}: a sale's card`).not.toContain(w)
  await openEnded(p)
  const endedSales = p.locator('[data-testid="negotiation-ended"][data-side="seller"]')
  for (const text of await endedSales.allInnerTexts()) for (const w of BUYERS) expect(text, `${day}: an ended sale's card`).not.toContain(w)
  await p.getByTestId('btn-negotiations-open').tap()
  const open = await openSales.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-negotiation'))))
  for (const id of open) {
    // brought to the centre first: a key half under the tab bar takes the tap on the bar's edge, which goes to the bar
    const key = p.getByTestId(`btn-negotiate-${id}`)
    await key.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await key.tap()
    const sheet = p.locator('[data-testid="negotiation-dialog"], [data-testid="terms-sheet"]')
    await expect(sheet).toHaveCount(1)
    const text = await sheet.innerText()
    for (const w of BUYERS) expect(text, `${day}: the dialog of sale ${id}`).not.toContain(w)
    await p.locator('[data-testid="btn-fee-back"], [data-testid="btn-terms-back"]').tap()
    await expect(sheet).toHaveCount(0)
  }
  // the Home's decisions on the sales: a bid's card, or two or more clubs' bids for one clone
  await p.getByTestId('tab-home').tap()
  await homeAfter(p, 60_000)
  const decisions = await p.locator('[data-testid="decision"][data-side="seller"]').allInnerTexts()
  if (day === 'day 2') expect(decisions.length, `${day}: the Home's decisions on the sales`).toBeGreaterThan(0)
  for (const text of decisions) {
    for (const w of BUYERS) expect(text, `${day}: a sale's decision on the Home`).not.toContain(w)
  }
}

test.describe('a club\'s bid for the user\'s clone read from the user\'s side, on an Android phone at 360×780', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let countered = 0

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(900_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, SEED)
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
    expect(await listBenchAndStands(p), 'the bench and the stands listed').toBeGreaterThan(4)
    await p.getByTestId('tab-home').tap()
    await homeAfter(p, 60_000)
    await answerDecisions(p)
    await nextWindowDay(p)
    await homeAfter(p, 60_000)
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 2 }), { timeout: 60_000 })
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-477: a club\'s bid for the user\'s clone names the club as the bidder on its card; countered, the card reads that the club offered and the user asked', async () => {
    test.setTimeout(600_000)
    await negotiations(p)
    const bid = p.locator('[data-testid="negotiations-waiting"] [data-testid="negotiation"][data-side="seller"][data-stage="fee"]').first()
    await expect(bid, 'a club bids for a listed clone on day 2').toBeVisible()
    const id = Number(await bid.getAttribute('data-negotiation'))
    const card = saleCard(p, id), stage = card.getByTestId('negotiation-stage'), club = await buyerOf(card)
    // the bid, as the dialog holds it
    await p.getByTestId(`btn-negotiate-${id}`).tap()
    await expect(p.getByTestId('negotiation-dialog')).toHaveAttribute('data-side', 'seller')
    const offerK = Number(await p.getByTestId('fee-offer').getAttribute('data-k'))
    expect(offerK).toBeGreaterThan(0)
    await p.getByTestId('btn-fee-back').tap()
    await expect(stage).toHaveText(fill(en['negotiations.fee-bid'], { club, offer: formatCredits(offerK) }))
    await atSizes(p, 'negotiations-bid', card, [card.locator('p').first(), stage])
    // the user's ask: 1.4 times the bid, sent from the dialog, whose line under the amount names it as his ask
    const askK = Math.ceil((offerK * 1.4) / 10) * 10
    await p.getByTestId(`btn-negotiate-${id}`).tap()
    await fillFee(p, askK)
    await expect(p.getByTestId('fee-sends')).toHaveAttribute('data-k', String(askK))
    await expect(p.getByTestId('fee-sends')).toContainText(parts(en['fee.sends-ask'])[0])
    await p.getByTestId('btn-fee-counter').tap()
    await expect(p.getByTestId('negotiation-dialog')).toHaveCount(0)
    await expect(p.locator(`[data-testid="negotiations-theirs"] [data-negotiation="${id}"]`)).toHaveCount(1)
    await expect(stage).toHaveText(fill(en['negotiations.fee-bid-countered'], { offer: formatCredits(offerK), counter: formatCredits(askK) }))
    await atSizes(p, 'negotiations-countered', card, [card.locator('p').first(), stage])
    countered = id
  })

  test('UI-478: no line of a sale, on its card, the Home\'s decisions or its dialog, says the user offered; a bid accepted goes on to the club\'s personal terms, read from the user\'s side', async () => {
    test.setTimeout(900_000)
    await negotiations(p)
    // the clone UI-477 countered for, left to its talks
    const taken = countered ? Number(await saleCard(p, countered).getAttribute('data-clone')) : -1
    // another club's bid, for another clone, accepted from its dialog until one goes on to personal terms
    const others = await p.locator(`[data-testid="negotiations-waiting"] [data-testid="negotiation"][data-side="seller"][data-stage="fee"]:not([data-clone="${taken}"])`)
      .evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-negotiation'))))
    let terms = 0
    for (const id of others) {
      if (!(await saleCard(p, id).count())) continue   // ended by an earlier acceptance for the same clone
      await p.getByTestId(`btn-negotiate-${id}`).tap()
      await p.getByTestId('btn-fee-accept').tap()
      await expect(p.getByTestId('negotiation-dialog')).toHaveCount(0)
      await expect(p.locator(`[data-testid="negotiations-waiting"] [data-negotiation="${id}"]`)).toHaveCount(0)
      // the clone may refuse the buyer (WM-97), which ends the talks
      if (await saleCard(p, id).count() && await saleCard(p, id).getAttribute('data-stage') === 'terms') { terms = id; break }
    }
    expect(terms, 'a bid accepted goes on to personal terms').toBeGreaterThan(0)
    const card = saleCard(p, terms), club = await buyerOf(card)
    await expect(card.getByTestId('negotiation-stage')).toContainText(parts(en['negotiations.terms-offered'])[0])
    await atSizes(p, 'negotiations-terms', card, [card.locator('p').first(), card.getByTestId('negotiation-stage')])
    // its dialog: the club's offer named as the club's, and the user waiting, with no wage, length or key of the buyer's
    await p.getByTestId(`btn-negotiate-${terms}`).tap()
    const sheet = p.getByTestId('terms-sheet')
    await expect(sheet).toContainText(fill(en['terms.their-offer'], { club }))
    await expect(p.getByTestId('terms-waiting-sale')).toHaveText(fill(en['terms.waiting-sale'], { club }))
    for (const key of ['input-terms-wage', 'btn-terms-counter', 'btn-terms-walk-away', 'btn-terms-accept']) await expect(p.getByTestId(key)).toHaveCount(0)
    await atSizes(p, 'terms-sale', sheet, [p.getByTestId('terms-waiting-sale')])
    await p.getByTestId('btn-terms-back').tap()
    await noBuyerLine(p, 'day 2')
    // day 3: the other bids walked away from, the clubs' answers to the ask and the terms
    await answerDecisions(p)
    await nextWindowDay(p)
    await homeAfter(p, 60_000)
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 3 }), { timeout: 60_000 })
    await noBuyerLine(p, 'day 3')
  })
})
