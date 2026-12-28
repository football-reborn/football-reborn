// UI-2643…UI-2648, UI-2487, UI-2488; WM-92, WM-245: a clone who moved this season can be bought for next season. The career of seed
// e2e-1 is played to the window day `next-season-plan.ts` finds, when an AI club's clone who joined his club this season is on the
// Market: his row and card name next season, his offer and terms sheets say the deal moves him next summer, and after the deal his
// row, card, the Squad, Transfers, Home's newspaper, Home's notice of the club's moves and Market's Completed list mark a pending
// transfer for next season. A second save, played to season 1's first matchday after the winter window, has an AI club's bid for
// the user's moved clone; Home's decision and the dialog name next season and Market › Negotiations tags the talk. Every screen is
// checked at the phone (360×780) and the MatePad in landscape (1200×673) with no sideways scroll; `G243_SHOTS=<folder>` saves each
// as `<screen>-<phone|landscape>.png`.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { formatCredits } from '../src/i18n/t.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { answerDecisions, bootReady, closeFilters, fillFee, homeAfter, homeSettled, inWindow, lineupAutoPick, nextWindowDay, openEnded, openFilters, openOwnSquad, openTransfers, toLoanTab, toTransfer, transfersToHome, toHome } from './flow.ts'
import { buyPlan, sellerSave, type SellerSave } from './next-season-plan.ts'
import { place } from './season-saves.ts'
import { newChosenContext } from './context.ts'
import { atSizesOf, expectNoSidewaysScroll, expectShown, expectKeys } from './layout.ts'

const SEED = 'e2e-1'
const plan = buyPlan(SEED)
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
] as const
const SHOTS = process.env.G243_SHOTS
const SHOTS285 = process.env.G285_SHOTS
/** A catalogue key's text. */
const T = (key: string): string => (en as Record<string, string>)[key]
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

const atSizes = atSizesOf(SIZES, SHOTS)

/** The Market's Search pane. */
async function toMarketSearch(p: Page): Promise<void> {
  if (!(await p.getByTestId('screen-market').isVisible())) await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  await p.getByTestId('tab-market-search').tap()
  await expect(p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').first()).toBeVisible({ timeout: 60_000 })
}

/** Search narrowed to `role`, `position` and at most `maxValueK`, its filters folded away again. */
async function filterTo(p: Page, role: string, position: string, maxValueK: number): Promise<void> {
  await toMarketSearch(p)
  const current = p.getByTestId('market-search')
  const settleFilter = async (change: () => Promise<unknown>): Promise<void> => {
    await change()
    await p.waitForTimeout(50)
    await expect(current).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
  }
  // the role chips stand outside the sheet, so tap the chip before opening it
  const roleKey = p.getByTestId(`btn-market-role-${role}`)
  if ((await roleKey.getAttribute('aria-pressed')) !== 'true') {
    await settleFilter(() => roleKey.tap())
    await expect(roleKey).toHaveAttribute('aria-pressed', 'true')
  }
  await openFilters(p, 'market')
  const pos = p.getByTestId('select-market-position')
  if ((await pos.inputValue()) !== position) {
    await expect(pos.locator(`option[value="${position}"]`)).toHaveCount(1, { timeout: 30_000 })
    await settleFilter(() => pos.selectOption(position))
  }
  const max = p.getByTestId('input-market-max-value')
  // the highest value field takes millions
  if ((await max.inputValue()) !== String(maxValueK / 1000)) await settleFilter(() => max.fill(String(maxValueK / 1000)))
  await closeFilters(p, 'market')
}

/** A clone's row in Search, tapping Show more until the list holds it. */
async function findRow(p: Page, id: number): Promise<Locator> {
  const row = p.getByTestId(`row-clone-${id}`)
  for (let i = 0; i < 60 && !(await row.count()); i++) {
    const more = p.getByTestId('btn-market-more')
    if (await more.isVisible()) await more.tap()
    else await p.waitForTimeout(250)
  }
  await expect(row).toHaveCount(1)
  await row.scrollIntoViewIfNeeded()
  return row
}

/** The Home after a step, every decision answered the plain way but `keep`'s, a lineup the fill cannot mend picked again. */
async function settle(p: Page, keep?: number): Promise<void> {
  await p.getByTestId('tab-home').tap()
  await homeAfter(p, 600_000)
  await answerDecisions(p, keep)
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

/** The next window day, the Home's decisions before it answered, and Home after it (its decisions left for the caller). */
async function nextDay(p: Page): Promise<void> {
  await settle(p)
  const phase = await p.getByTestId('home-phase').innerText()
  expect(await inWindow(p)).toBe(true)
  await nextWindowDay(p)
  await homeAfter(p, 600_000)
  await expect(p.getByTestId('home-phase')).not.toHaveText(phase, { timeout: 60_000 })
}

/** The rows of a teletext page whose key starts with `prefix`, joined over their wrapped rows, keyed by the deal's key. */
async function deals(p: Page, testId: string, prefix: string): Promise<Map<string, string>> {
  const rows = await p.getByTestId(testId).locator(`.sr-only p[data-row^="${prefix}"]`)
    .evaluateAll((els) => els.map((e) => [e.getAttribute('data-row')!, e.textContent ?? ''] as const))
  const out = new Map<string, string>()
  for (const [key, text] of rows) {
    const deal = key.replace(/:\d+$/, '')
    out.set(deal, `${out.get(deal) ?? ''} ${text}`.replace(/\s+/g, ' ').trim())
  }
  return out
}

test.describe('a clone who moved this season, bought for next season', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let p2: Page
  let seller: SellerSave
  let negId = 0
  let sellerName = ''
  let newsName = ''
  let userClubName = ''

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(1_200_000)
    seller = await sellerSave()
    const baseURL = process.env.GAME_URL ?? 'http://127.0.0.1:2101'
    const ctx = await newChosenContext(browser, { ...PHONE, baseURL })
    p = await ctx.newPage()
    await toHome(p, SEED)
    await expect(p.getByTestId('home-phase')).toContainText(fill(T('phase.summer-window'), { day: 1 }))
    const ctx2 = await newChosenContext(browser, { ...PHONE, baseURL })
    p2 = await ctx2.newPage()
    await p2.goto('/')
    await bootReady(p2)
    await place(p2, seller.saved)
    await p2.reload()
    await bootReady(p2)
    await p2.getByTestId(`btn-resume-${seller.saved.careerId}`).tap()
    await expect(p2.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
  })
  test.afterAll(async () => {
    await p?.context().close()
    await p2?.context().close()
  })

  test('UI-2643: the Market row and card of a clone who moved this season name next season and offer for next season, while another clone\'s row keeps Offer, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(900_000)
    for (let d = 1; d < plan.day; d++) await nextDay(p)
    await expect(p.getByTestId('home-phase')).toContainText(fill(T('phase.summer-window'), { day: plan.day }))
    await filterTo(p, plan.role, plan.position, plan.valueK)
    const row = await findRow(p, plan.cloneId)
    const rowName = (await row.getByTestId('row-name').innerText()).trim()
    newsName = rowName.replace(/-\d+$/, '')
    sellerName = (await row.getByTestId('row-club').innerText()).trim()
    const key = p.getByTestId(`btn-market-offer-${plan.cloneId}`)
    await expect(row.getByTestId('row-bar')).toHaveCount(0)
    await expect(key).toHaveAttribute('data-next', 'true')
    await expect(key).toHaveText(T('market.row-offer-next'))
    await expect(key).toHaveAttribute('aria-label', `${T('market.row-offer-next')}, ${fill(T('market.row-offer-next-label'), { name: rowName })}`)
    const control = await findRow(p, plan.control)
    const controlKey = p.getByTestId(`btn-market-offer-${plan.control}`)
    await expect(control.getByTestId('row-bar')).toHaveCount(0)
    await expect(controlKey).not.toHaveAttribute('data-next', 'true')
    await expect(controlKey).toHaveText(T('market.row-offer'))
    await atSizes(p, 'row', row, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(row, row.getByTestId('row-name'), key)
      await expectKeys(key, 'next-season row key')
      await expectKeys(controlKey, 'control row key')
    })
    await row.tap()
    const card = p.getByTestId('dialog-card')
    await expect(card).toHaveAttribute('data-clone', String(plan.cloneId))
    await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    const next = card.getByTestId('card-next-season')
    await expect(next).toHaveAttribute('data-next', 'true')
    await expect(next).toContainText(T('market.next-season'))
    await expect(next).toContainText(T('deal.next-season.buy'))
    const offer = card.getByTestId('btn-card-offer')
    await expect(offer).toHaveText(T('card.offer-next'))
    await expect(card.getByTestId('card-offer-reason')).toHaveCount(0)
    await atSizes(p, 'card', next, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(next, card.getByTestId('card-name'), offer)
      await expectKeys(offer, 'card offer key')
    })
  })

  test('UI-2854: the card of the clone who moved this season, its Offer, then the sheet\'s Loan tab (he can be asked on loan at once) and its Transfer tab (next summer\'s deal), at the phone and the MatePad in landscape', async () => {
    test.setTimeout(600_000)
    const card = p.getByTestId('dialog-card')
    await expect(card).toBeVisible()
    await expect(card).toHaveAttribute('data-clone', String(plan.cloneId))
    await card.getByTestId('btn-card-offer').tap()
    const sheet = p.getByTestId('offer-sheet')
    await expect(p.locator('.sheet-backdrop.sheet-over-card [data-testid="offer-sheet"]')).toBeVisible()
    await toLoanTab(p)
    const ask = p.getByTestId('btn-loan-ask')
    await expect(p.getByTestId('loan-refusal')).toHaveCount(0)
    await expect(ask).toBeVisible()
    await expect(ask).toBeEnabled()
    await expect(p.getByTestId('loan-sends')).toBeVisible()
    await toTransfer(p)
    const feeNext = p.getByTestId('fee-next-season')
    await expect(feeNext).toContainText(T('deal.next-season.buy'))
    await expect(p.getByTestId('input-fee')).toBeVisible()
    const tabs = p.locator('[data-testid="tab-offer-transfer"], [data-testid="tab-offer-loan"]')
    await atSizes(p, 'offer-tabs', tabs.first(), async () => {
      await expectNoSidewaysScroll(p)
      await expectKeys(tabs, 'offer sheet tabs')
      await toLoanTab(p)
      await expectShown(p.getByTestId('tab-offer-transfer'), p.getByTestId('tab-offer-loan'), ask, p.getByTestId('loan-sends'), p.getByTestId('btn-loan-back'))
      if (SHOTS285) await p.screenshot({ path: `${SHOTS285}/loan-ask-this-season-${p.viewportSize()!.width < 1000 ? 'phone' : 'landscape'}.png` })
      await toTransfer(p)
      await expectShown(p.getByTestId('tab-offer-transfer'), p.getByTestId('tab-offer-loan'), feeNext, p.getByTestId('input-fee'), p.getByTestId('btn-fee-back'))
    })
    await p.getByTestId('btn-fee-back').tap()
    await expect(sheet).toHaveCount(0)
    await expect(card).toBeVisible()
  })

  test('UI-2644: the offer and terms say the deal moves him next summer, the talk is marked next season and ends pre-agreed next season, and his row is pending for next season', async () => {
    test.setTimeout(900_000)
    const card = p.getByTestId('dialog-card')
    await card.getByTestId('btn-card-offer').tap()
    await toTransfer(p)
    const dialog = p.getByTestId('negotiation-dialog')
    await expect(dialog).toBeVisible()
    const feeNext = dialog.getByTestId('fee-next-season')
    await expect(feeNext).toContainText(T('market.next-season'))
    await expect(feeNext).toContainText(T('deal.next-season.buy'))
    await expect(dialog.getByTestId('fee-joins')).toHaveCount(0)
    await atSizes(p, 'offer', feeNext, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(feeNext, dialog.locator('#fee-title'), dialog.getByTestId('input-fee'))
      await expectKeys(dialog.getByTestId('btn-fee-offer'), 'offer key')
    })
    await fillFee(dialog, plan.feeK)
    await expect(dialog.getByTestId('fee-sends')).toHaveAttribute('data-k', String(plan.feeK))
    await dialog.getByTestId('btn-fee-offer').tap()
    await expect(dialog).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
    await expect(card).toHaveCount(0)

    await p.getByTestId('tab-market-negotiations').tap()
    if ((await p.getByTestId('btn-negotiations-open').getAttribute('aria-pressed')) !== 'true') await p.getByTestId('btn-negotiations-open').tap()
    const talk = p.locator(`[data-testid="negotiation"][data-clone="${plan.cloneId}"][data-side="buyer"]`)
    await expect(talk).toBeVisible()
    await expect(talk.getByTestId('negotiation-next-season')).toContainText(T('market.next-season'))
    negId = Number(await talk.getAttribute('data-negotiation'))

    await p.getByTestId('tab-home').tap()
    await homeAfter(p, 600_000)
    await answerDecisions(p)
    await nextWindowDay(p)
    await homeAfter(p, 600_000)
    await answerDecisions(p, negId)
    await expect(p.locator(`[data-testid="decision"][data-negotiation="${negId}"]`)).toBeVisible()

    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-negotiations').tap()
    if ((await p.getByTestId('btn-negotiations-open').getAttribute('aria-pressed')) !== 'true') await p.getByTestId('btn-negotiations-open').tap()
    const waiting = p.locator(`[data-testid="negotiation"][data-negotiation="${negId}"]`)
    await expect(waiting).toBeVisible()
    await waiting.getByTestId(`btn-negotiate-${negId}`).tap()
    const sheet = p.getByTestId('terms-sheet')
    await expect(sheet).toBeVisible()
    const termsNext = sheet.getByTestId('terms-next-season')
    const dealNext = sheet.getByTestId('deal-next-season')
    const mark = (await termsNext.count()) ? termsNext : dealNext
    await expect(mark).toBeVisible()
    await expect(mark).toContainText(T('market.next-season'))
    await expect(mark).toContainText(T('deal.next-season.buy'))
    await expect(sheet.getByTestId('terms-joins')).toHaveCount(0)
    await expect(sheet.getByTestId('deal-joins')).toHaveCount(0)
    await atSizes(p, 'terms', mark, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(mark, sheet.getByTestId('terms-demand'))
      await expectKeys(sheet.getByTestId('btn-terms-accept'), 'terms accept key')
    })
    await sheet.getByTestId('btn-terms-accept').tap()
    await expect(sheet).toHaveCount(0)
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await openEnded(p)
    const ended = p.locator(`[data-testid="negotiation-ended"][data-negotiation="${negId}"]`)
    await expect(ended).toBeVisible({ timeout: 30_000 })
    await expect(ended).toHaveAttribute('data-end', 'completed')
    const end = ended.getByTestId('negotiation-end')
    await expect(end).toHaveAttribute('data-next', 'true')
    await expect(end).toHaveText(T('negotiations.end.pre-agreed.next'))
    // his market value moves with the days, so the search's highest value is raised to keep him in the list
    await filterTo(p, plan.role, plan.position, plan.valueK * 4)
    const row = await findRow(p, plan.cloneId)
    await expect(row.getByTestId('row-pending')).toHaveText(T('market.pending.next'))
    await expect(p.getByTestId(`btn-market-offer-${plan.cloneId}`)).toHaveCount(0)
    await expect(p.getByTestId(`btn-market-negotiate-${plan.cloneId}`)).toHaveCount(0)
  })

  test('UI-2645: his card marks him joining next season from the seller and the Squad marks him joining next season, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(600_000)
    const row = await findRow(p, plan.cloneId)
    await row.tap()
    const card = p.getByTestId('dialog-card')
    await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    const pending = card.getByTestId('card-pending')
    await expect(pending).toHaveAttribute('data-next', 'true')
    await expect(pending).toHaveText(fill(T('card.pending.in.next'), { club: sellerName }))
    await expect(card.getByTestId('btn-card-offer')).toHaveCount(0)
    await atSizes(p, 'pending-card', pending, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(pending, card.getByTestId('card-name'))
    })
    await p.getByTestId('btn-card-close').tap()
    await expect(card).toHaveCount(0)
    await openOwnSquad(p)
    userClubName = (await p.getByTestId('screen-squad').locator('h1').textContent())!.trim()
    const pick = p.getByTestId(`pick-${plan.cloneId}`)
    await expect(pick).toBeVisible()
    await expect(pick).toBeDisabled()
    const joins = pick.getByTestId('joins-tag')
    await expect(joins).toHaveAttribute('data-next', 'true')
    await expect(joins).toHaveText(T('lineup.joins.next'))
    await atSizes(p, 'squad', joins, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(joins, pick)
    })
  })

  test('UI-2646: Transfers and Home\'s newspaper tell the pre-agreement for next season as a deal with his name, the user\'s club and the fee, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(600_000)
    const fee = formatCredits(plan.feeK)
    const expected = fill(T('news.deal.pre-agreement.next'), { name: newsName, to: userClubName })
    const plain = (text: string) => text.replace(fee, '').replace(/\s+/g, ' ').trim()
    await openTransfers(p)
    await expect(p.getByTestId('screen-transfers')).toBeVisible()
    await expect(p.getByTestId('transfers-deals')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    let transfers = await deals(p, 'tt-120', 'deal:')
    for (let n = 0; n < 40 && ![...transfers].some(([k, t]) => k.endsWith(`-${plan.cloneId}`) && plain(t) === expected); n++) {
      const more = p.getByTestId('btn-transfers-more')
      if (!(await more.isVisible())) break
      const before = [...transfers.values()].length
      await more.tap()
      await expect.poll(async () => [...(await deals(p, 'tt-120', 'deal:')).values()].length).toBeGreaterThan(before)
      transfers = await deals(p, 'tt-120', 'deal:')
    }
    const mine = [...transfers].filter(([k]) => k.endsWith(`-${plan.cloneId}`)).map(([, text]) => text)
    const matches = mine.filter((text) => plain(text) === expected)
    expect(matches, 'Transfers lists the next-season pre-agreement').toHaveLength(1)
    expect(matches[0]).toContain(fee)

    await transfersToHome(p)
    await homeSettled(p, 60_000)
    await p.getByTestId('tt-100').getByTestId('tt-scroll').tap()
    const home = await deals(p, 'tt-100', 'deal:')
    const agreed = [...home].find(([k, text]) => k.startsWith(`deal:pre-agreement-${plan.cloneId}-`) && plain(text) === expected)
    expect(agreed, 'Home lists the next-season pre-agreement as a deal').toBeDefined()
    expect(agreed![1]).toContain(fee)
    // the user's accept tells the deal, with no completed answer for it (NWS-029)
    await expect(p.getByTestId('tt-100').locator(`.sr-only p[data-row^="answer:${negId}-completed"]`)).toHaveCount(0)
    const line = p.getByTestId('tt-100').locator('.tt-row-line', { hasText: newsName }).first()
    await expect(line).toBeVisible()
    await atSizes(p, 'news', line, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(line)
    })
  })

  test('UI-2487: Home\'s notice of the club\'s moves tags the pre-agreement for next season Joins next season, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(300_000)
    await homeSettled(p, 60_000)
    const line = p.getByTestId('club-moves').locator(`[data-testid="club-move"][data-clone="${plan.cloneId}"]`)
    await expect(line).toBeVisible()
    await expect(line).toHaveAttribute('data-kind', 'agreed')
    await expect(line).toHaveAttribute('data-next', 'true')
    const tag = line.getByTestId('club-move-next')
    await expect(tag).toHaveText(T('lineup.joins.next'))
    await atSizes(p, 'moves-notice', line, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(tag, line.getByTestId('club-move-tag'))
    })
  })

  test('UI-2488: the notice\'s key opens Market › Negotiations › Completed, whose line for the pre-agreement carries the same tag, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(300_000)
    await homeSettled(p, 60_000)
    await p.getByTestId('club-moves').getByTestId('btn-moves-all').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await expect(p.getByTestId('btn-negotiations-completed')).toHaveAttribute('aria-pressed', 'true')
    const line = p.getByTestId('negotiations-completed').locator(`[data-testid="club-move"][data-clone="${plan.cloneId}"]`)
    await expect(line).toBeVisible()
    await expect(line).toHaveAttribute('data-next', 'true')
    const tag = line.getByTestId('club-move-next')
    await expect(tag).toHaveText(T('lineup.joins.next'))
    await atSizes(p, 'moves-completed', line, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(tag, line.getByTestId('club-move-tag'))
    })
    await p.getByTestId('btn-back').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-2647: on the seller\'s save Home\'s decision and the bid dialog say a deal moves his moved clone to the buying club next summer, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(600_000)
    const decision = p2.locator(`[data-testid="decision"][data-clone="${seller.cloneId}"][data-side="seller"]`)
    await expect(decision).toBeVisible({ timeout: 120_000 })
    const bid = Number(await decision.getAttribute('data-negotiation'))
    const deal = decision.getByTestId('deal-next-season')
    const line = fill(T('deal.next-season.sell'), { club: seller.buyerName })
    await expect(deal).toBeVisible()
    await expect(deal).toContainText(T('market.next-season'))
    await expect(deal).toContainText(line)
    await expect(decision.getByTestId('deal-joins')).toHaveCount(0)
    const direction = decision.getByTestId('deal-direction')
    await atSizes(p2, 'bid-home', deal, async () => {
      await expectNoSidewaysScroll(p2)
      await expectShown(direction, deal)
      await expectKeys(decision.locator('.deal-keys button'), 'bid decision keys')
    })
    await decision.getByTestId(`btn-negotiate-n-${bid}`).tap()
    const dialog = p2.getByTestId('negotiation-dialog')
    await expect(dialog).toBeVisible()
    await p2.getByTestId('btn-fee-back').tap()
    await expect(dialog).toHaveCount(0)
    await p2.getByTestId('tab-market').tap()
    await expect(p2.getByTestId('screen-market')).toBeVisible()
    await p2.getByTestId('tab-market-negotiations').tap()
    if ((await p2.getByTestId('btn-negotiations-open').getAttribute('aria-pressed')) !== 'true') await p2.getByTestId('btn-negotiations-open').tap()
    await p2.getByTestId(`btn-negotiate-${bid}`).tap()
    await expect(dialog).toBeVisible()
    const feeNext = dialog.getByTestId('fee-next-season')
    const dealNext = dialog.getByTestId('deal-next-season')
    const mark = (await feeNext.count()) ? feeNext : dealNext
    await expect(mark).toBeVisible()
    await expect(mark).toContainText(T('market.next-season'))
    await expect(mark).toContainText(line)
    await expect(dialog.getByTestId('fee-joins')).toHaveCount(0)
    await expect(dialog.getByTestId('deal-joins')).toHaveCount(0)
    await atSizes(p2, 'bid-dialog', mark, async () => {
      await expectNoSidewaysScroll(p2)
      await expectShown(mark, dialog.locator('#fee-title'), dialog.getByTestId('input-fee'))
      await expectKeys(dialog.getByTestId('btn-fee-back'), 'bid dialog key')
    })
    await dialog.getByTestId('btn-fee-back').tap()
    await expect(dialog).toHaveCount(0)
  })

  test('UI-2648: Market › Negotiations of the seller\'s save tags the bid next season, whole with no sideways scroll at the phone and the MatePad in landscape', async () => {
    test.setTimeout(600_000)
    await p2.getByTestId('tab-market').tap()
    await expect(p2.getByTestId('screen-market')).toBeVisible()
    await p2.getByTestId('tab-market-negotiations').tap()
    if ((await p2.getByTestId('btn-negotiations-open').getAttribute('aria-pressed')) !== 'true') await p2.getByTestId('btn-negotiations-open').tap()
    const talk = p2.locator(`[data-testid="negotiation"][data-clone="${seller.cloneId}"][data-side="seller"]`)
    await expect(talk).toBeVisible()
    const tag = talk.getByTestId('negotiation-next-season')
    await expect(tag).toContainText(T('market.next-season'))
    await atSizes(p2, 'negotiations', talk, async () => {
      await expectNoSidewaysScroll(p2)
      await expectShown(talk, tag)
    })
  })
})
