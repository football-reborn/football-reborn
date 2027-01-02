// UI-3130…UI-3134: the user buys a clone he has on loan, from his card opened in the Squad. On seed e2e-1 the career is played to
// summer-window day 1, the plan's loan-listed clone is asked on loan at the plan's share, the owner's counter is accepted on day 2,
// and the loan completes. His card in the Squad then shows the loan and the next-season note with Offer for next season; its key
// opens the offer sheet on the Transfer tab named for his owner, with the deal for next season and the Loan tab refused for a clone
// already here on loan. The plan's fee is sent, Market › Negotiations lists the talk, and on the next window day the terms sheet
// shows the next-season note and his ask is accepted. After the deal his card shows the pending move next season from his owner
// with the loan still in, the Squad lists him once in his place with both the loan and joins tags (not among the arrivals), Market
// › Transfers lists the pre-agreement with the fee, and the Finances pane keeps his loan at the same share. Every screen is checked
// at the phone (360×780) and the MatePad in landscape (1200×673); `G292_SHOTS=<folder>` saves each as
// `<screen>-<phone|landscape>.png`.
//
// UI-3493, UI-3494: a clone on loan at a third club, not the user's, from the prepared saves of loan-buy-plan.ts. In the summer
// window his card and offer sheet name the owner and the borrower, the fee opens a next-season purchase talk, and the Loan tab
// refuses with on-loan; in the winter window his offer sheet has Transfer, Free in summer and Loan, and Free in summer opens the
// pre-contract form and sends it. `G465_SHOTS=<folder>` saves their screens as `<screen>-<phone|landscape>.png`.
import fs from 'node:fs'
import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { formatCredits } from '../src/i18n/t.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { openEnded, answerDecisions, closeFilters, homeAfter, inWindow, lineupAutoPick, nextWindowDay, openFilters, openOwnSquad, openTransfers, resumeSave, toLoanTab, toTransfer, toHome } from './flow.ts'
import { loanBuyPlan, thirdClubLoanPlan, thirdClubPreContractPlan, type ThirdClubLoanPlan, type ThirdClubPreContractPlan } from './loan-buy-plan.ts'
import { newChosenContext } from './context.ts'
import { resize, expectNoSidewaysScroll, expectShown } from './layout.ts'

const SEED = 'e2e-1'
const plan = loanBuyPlan(SEED)
const SEASON = 1
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
] as const
const SHOTS = process.env.G292_SHOTS
const SHOTS_465 = process.env.G465_SHOTS
/** A catalogue key's text. */
const T = (key: string): string => (en as Record<string, string>)[key]
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

/** At each size: `at` brought to the centre, `check` run, and with `shots` and a `screen` the screen saved as `<screen>-<size>.png`; the phone's size after. */
async function atSizes(p: Page, screen: string | null, at: Locator, check: () => Promise<void>, shots = SHOTS): Promise<void> {
  for (const s of SIZES) {
    await resize(p, s.size)
    await at.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await p.waitForTimeout(150)
    await test.step(`${screen ?? 'check'} at the ${s.tag}`, check)
    if (shots && screen) {
      fs.mkdirSync(shots, { recursive: true })
      await p.screenshot({ path: `${shots}/${screen}-${s.tag}.png` })
    }
  }
  await resize(p, PHONE.viewport)
}

/** The Market's Search pane. */
async function toMarketSearch(p: Page): Promise<void> {
  if (!(await p.getByTestId('screen-market').isVisible())) await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  await p.getByTestId('tab-market-search').tap()
  await expect(p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').first()).toBeVisible({ timeout: 60_000 })
}

/** waits until the search's list shows the rows read with `f` at the career's current version. */
async function showsFilter(p: Page, f: Record<string, unknown>): Promise<void> {
  const rows = p.getByTestId('market-list')
  await expect.poll(async () => ({
    current: await rows.getAttribute('data-current'),
    ...JSON.parse((await rows.getAttribute('data-filter')) || '{}') as Record<string, unknown>,
  })).toMatchObject({ current: 'true', ...f })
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

/** A clone's row in Search found by his code, the target the prepared save gives. */
async function findCode(p: Page, target: { cloneId: number; code: string }): Promise<Locator> {
  await toMarketSearch(p)
  const field = p.getByTestId('input-market-name')
  await field.fill('', { timeout: 10_000 })
  await field.pressSequentially(target.code.toLowerCase())
  await expect(p.getByTestId('market-count')).toHaveAttribute('data-count', '1', { timeout: 10_000 })
  const row = p.getByTestId(`row-clone-${target.cloneId}`)
  await expect(row).toHaveCount(1)
  await row.scrollIntoViewIfNeeded()
  return row
}

/** A clone's card from the user's Squad, its body drawn at the career's version. */
async function openOwnCard(p: Page, id: number): Promise<void> {
  const ids = await openOwnSquad(p)
  expect(ids).toContain(id)
  const open = p.getByTestId(`open-card-${id}`)
  await open.scrollIntoViewIfNeeded()
  await open.tap()
  const card = p.getByTestId('dialog-card')
  await expect(card).toHaveAttribute('data-clone', String(id))
  await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
  await expect(card.getByTestId('card-name')).toBeVisible()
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

test.describe('buying a clone on loan for next season', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let ownerName = ''
  let newsName = ''
  let userClubName = ''

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(1_200_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, SEED)
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: plan.loanDay }))
  })
  test.afterAll(async () => { await p?.context().close() })

  test('UI-3130: on day 1 the user asks the plan\'s loan-listed clone on loan and accepts the owner\'s counter on day 2; in the Squad his card shows the loan and card-next-season with the loan-buy text and Offer for next season, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(1_200_000)
    await toMarketSearch(p)
    await openFilters(p, 'market')
    const check = p.getByTestId('check-market-loan')
    await check.tap()
    await expect(check).toBeChecked()
    await showsFilter(p, { loanOnly: true })
    await closeFilters(p, 'market')
    const row = await findRow(p, plan.ask)
    ownerName = (await row.getByTestId('row-club').innerText()).trim()
    newsName = (await row.getByTestId('row-name').innerText()).trim().replace(/-\d+$/, '')
    await row.tap()
    const marketCard = p.getByTestId('dialog-card')
    await expect(marketCard).toHaveAttribute('data-clone', String(plan.ask))
    await expect(marketCard).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    await marketCard.getByTestId('btn-card-offer').tap()
    const offerSheet = p.getByTestId('offer-sheet')
    await expect(offerSheet).toBeVisible()
    await toLoanTab(p)
    const shareKey = offerSheet.getByTestId(`loan-share-${plan.askShare}`)
    await shareKey.scrollIntoViewIfNeeded()
    await shareKey.tap()
    await expect(shareKey).toHaveAttribute('aria-pressed', 'true')
    await offerSheet.getByTestId('btn-loan-ask').tap()
    await expect(offerSheet).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
    await expect(marketCard).toHaveCount(0)

    await nextDay(p)
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: plan.day }))
    if (plan.counter !== null) {
      const decision = p.locator(`[data-testid="decision"][data-clone="${plan.ask}"][data-deal="loan"]`)
      await expect(decision).toBeVisible()
      await expect(decision).toHaveAttribute('data-side', 'buyer')
      await expect(decision.getByTestId('deal-theirs')).toHaveAttribute('data-share', String(plan.counter))
      const neg = Number(await decision.getAttribute('data-negotiation'))
      expect(neg).toBeGreaterThan(0)
      const accept = decision.getByTestId(`btn-accept-${neg}`)
      await accept.scrollIntoViewIfNeeded()
      await accept.tap()
      await expect(decision).toHaveCount(0)
    }
    await settle(p)

    const ids = await openOwnSquad(p)
    expect(ids).toContain(plan.ask)
    userClubName = (await p.getByTestId('screen-squad').locator('h1').textContent())!.trim()
    // in the contract view his row reads the loan's end, not his contract with his owner
    const view = p.getByTestId('btn-view-switch')
    await view.tap()
    const until = p.getByTestId(`pick-${plan.ask}`).getByTestId('row-until')
    await atSizes(p, 'squad-loan-end', until, async () => {
      await expect(until).toHaveText(`June ${7863 + SEASON} · loan ends`)
      await expect(until.locator('.text-accent')).toHaveText('loan ends')
      expect(await until.evaluate((el) => el.scrollWidth - el.clientWidth), 'the cell is whole').toBeLessThanOrEqual(1)
    })
    await view.tap()
    const open = p.getByTestId(`open-card-${plan.ask}`)
    await open.scrollIntoViewIfNeeded()
    await open.tap()
    const card = p.getByTestId('dialog-card')
    await expect(card).toHaveAttribute('data-clone', String(plan.ask))
    await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    const loan = card.getByTestId('card-loan')
    await expect(loan).toBeVisible()
    await expect(loan).toHaveAttribute('data-owner', String(plan.owner))
    await expect(loan).toHaveAttribute('data-borrower', String(plan.user))
    await expect(loan).toHaveAttribute('data-share', String(plan.share))
    await expect(loan).toHaveAttribute('data-until', String(SEASON))
    const next = card.getByTestId('card-next-season')
    await expect(next).toHaveAttribute('data-next', 'true')
    await expect(next).toContainText(en['market.next-season'])
    await expect(next).toContainText(T('deal.next-season.buy-loan'))
    const offer = card.getByTestId('btn-card-offer')
    await expect(offer).toHaveText(en['card.offer-next'])
    await atSizes(p, 'card', next, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(next, loan, offer, card.getByTestId('card-name'))
      const box = await offer.boundingBox()
      expect(box, 'the offer key has a box').not.toBeNull()
      expect(box!.height, 'the offer key is at least 44 px high').toBeGreaterThanOrEqual(44)
    })
    await p.getByTestId('btn-card-close').tap()
    await expect(card).toHaveCount(0)

    await openOwnCard(p, plan.control)
    const controlCard = p.getByTestId('dialog-card')
    await expect(controlCard).toHaveAttribute('data-clone', String(plan.control))
    await expect(controlCard.getByTestId('btn-card-offer')).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
    await expect(controlCard).toHaveCount(0)
  })

  test('UI-3131: his card\'s Offer opens the offer sheet on the Transfer tab named for his owner, with the loan-buy note, and its Loan tab refuses the loan here with no share form, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(600_000)
    await openOwnCard(p, plan.ask)
    const card = p.getByTestId('dialog-card')
    await card.getByTestId('btn-card-offer').tap()
    const sheet = p.getByTestId('offer-sheet')
    await expect(p.locator('.sheet-backdrop.sheet-over-card [data-testid="offer-sheet"]')).toBeVisible()
    await expect(sheet).toHaveAttribute('data-clone', String(plan.ask))
    await expect(sheet).toHaveAttribute('data-tab', 'transfer')
    const title = sheet.locator('#fee-title')
    await expect(title).toBeVisible()
    await expect(title).toContainText(ownerName)
    await expect(title).not.toContainText(userClubName)
    const feeNext = sheet.getByTestId('fee-next-season')
    await expect(feeNext).toHaveAttribute('data-next', 'true')
    await expect(feeNext).toContainText(en['market.next-season'])
    await expect(feeNext).toContainText(T('deal.next-season.buy-loan'))
    await expect(sheet.getByTestId('input-fee')).toBeVisible()
    await atSizes(p, 'offer-sheet', feeNext, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(title, feeNext, sheet.getByTestId('input-fee'), sheet.getByTestId('btn-fee-offer'))
    })
    await toLoanTab(p)
    const refusal = p.getByTestId('loan-refusal')
    await expect(refusal).toBeVisible()
    await expect(refusal).toHaveText(T('offer.loan-refusal.on-loan-here'))
    const loanTitle = sheet.locator('#loan-title')
    await expect(loanTitle).toContainText(ownerName)
    await expect(loanTitle).not.toContainText(userClubName)
    await expect(sheet.locator('[data-testid^="loan-share-"]')).toHaveCount(0)
    await expect(sheet.getByTestId('btn-loan-ask')).toHaveCount(0)
    await atSizes(p, 'offer-loan-tab', refusal, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(sheet.getByTestId('tab-offer-transfer'), sheet.getByTestId('tab-offer-loan'), refusal, sheet.getByTestId('btn-loan-back'))
    })
    await toTransfer(p)
  })

  test('UI-3132: the plan\'s fee is sent, Market › Negotiations lists the talk with the owner and next season, and on the next window day the terms sheet shows the loan-buy note and his ask is accepted', async () => {
    test.setTimeout(900_000)
    await toTransfer(p)
    const sheet = p.getByTestId('offer-sheet')
    await expect(sheet).toBeVisible()
    await sheet.getByTestId('input-fee').fill(String(plan.feeK / 1000))
    await expect(sheet.getByTestId('fee-sends')).toHaveAttribute('data-k', String(plan.feeK))
    await sheet.getByTestId('btn-fee-offer').tap()
    await expect(sheet).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
    await expect(p.getByTestId('dialog-card')).toHaveCount(0)

    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-negotiations').tap()
    const talk = p.locator(`[data-testid="negotiation"][data-clone="${plan.ask}"][data-side="buyer"]`)
    await expect(talk).toBeVisible()
    await expect(talk).toContainText(ownerName)
    const tag = talk.getByTestId('negotiation-next-season')
    await expect(tag).toContainText(en['market.next-season'])
    const negId = Number(await talk.getAttribute('data-negotiation'))
    expect(negId).toBeGreaterThan(0)
    await atSizes(p, 'negotiations', talk, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(talk, tag)
    })

    await p.getByTestId('tab-home').tap()
    await homeAfter(p, 600_000)
    await answerDecisions(p)
    expect(await inWindow(p)).toBe(true)
    await nextWindowDay(p)
    await homeAfter(p, 600_000)
    await answerDecisions(p, negId)
    await expect(p.locator(`[data-testid="decision"][data-negotiation="${negId}"]`)).toBeVisible()

    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-negotiations').tap()
    const waiting = p.locator(`[data-testid="negotiation"][data-negotiation="${negId}"]`)
    await expect(waiting).toBeVisible()
    await waiting.getByTestId(`btn-negotiate-${negId}`).tap()
    const terms = p.getByTestId('terms-sheet')
    await expect(terms).toBeVisible()
    const termsNext = terms.getByTestId('terms-next-season')
    await expect(termsNext).toHaveAttribute('data-next', 'true')
    await expect(termsNext).toContainText(en['market.next-season'])
    await expect(termsNext).toContainText(T('deal.next-season.buy-loan'))
    await atSizes(p, 'terms', termsNext, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(termsNext, terms.getByTestId('terms-demand'), terms.getByTestId('btn-terms-accept'))
    })
    // with the sheet scrolled to its top, every key of the talks is whole in the screen
    await terms.evaluate((e) => { e.scrollTop = 0 })
    for (const key of ['btn-terms-back', 'btn-terms-walk-away', 'btn-terms-accept', 'btn-terms-counter']) await expect(terms.getByTestId(key)).toBeInViewport({ ratio: 0.99 })
    await terms.getByTestId('btn-terms-accept').tap()
    await expect(terms).toHaveCount(0)
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await openEnded(p)
    const ended = p.locator(`[data-testid="negotiation-ended"][data-negotiation="${negId}"]`)
    await expect(ended).toBeVisible({ timeout: 30_000 })
    await expect(ended).toHaveAttribute('data-end', 'completed')
  })

  test('UI-3133: after the deal his card shows card-pending next season from his owner with the loan still in and no offer key, and the Squad lists him once in his place with both the loan and joins tags, not among the arrivals, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(600_000)
    await openOwnCard(p, plan.ask)
    const card = p.getByTestId('dialog-card')
    await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    const pending = card.getByTestId('card-pending')
    await expect(pending).toHaveAttribute('data-next', 'true')
    await expect(pending).toHaveText(fill(T('card.pending.in.next'), { club: ownerName }))
    const loan = card.getByTestId('card-loan')
    await expect(loan).toBeVisible()
    await expect(loan).toHaveAttribute('data-share', String(plan.share))
    await expect(card.getByTestId('btn-card-offer')).toHaveCount(0)
    await atSizes(p, 'agreed-card', pending, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(pending, loan, card.getByTestId('card-name'))
    })
    await p.getByTestId('btn-card-close').tap()
    await expect(card).toHaveCount(0)

    const ids = await openOwnSquad(p)
    expect(ids.filter((id) => id === plan.ask), 'the Squad lists him once').toHaveLength(1)
    const pick = p.getByTestId(`pick-${plan.ask}`)
    await expect(pick).toHaveCount(1)
    const row = p.locator(`li:has([data-testid="pick-${plan.ask}"])`)
    await expect(row).toBeVisible()
    await expect(row).not.toHaveAttribute('data-section', 'arrivals')
    await expect(p.getByTestId('section-arrivals').locator(`[data-testid="pick-${plan.ask}"]`)).toHaveCount(0)
    const onLoan = row.getByTestId('on-loan-tag')
    await expect(onLoan).toBeVisible()
    await expect(onLoan).toHaveAttribute('data-owner', String(plan.owner))
    await expect(onLoan).toHaveText(fill(T('lineup.on-loan'), { club: ownerName }))
    const joins = row.getByTestId('joins-tag')
    await expect(joins).toBeVisible()
    await expect(joins).toHaveAttribute('data-next', 'true')
    await expect(joins).toHaveText(T('lineup.joins.next'))
    await atSizes(p, 'agreed-squad', joins, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(joins, onLoan, pick)
    })
  })

  test('UI-3134: Market › Transfers lists his pre-agreement from his owner with the fee and the Finances pane keeps his loan at the same share, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(600_000)
    const fee = formatCredits(plan.feeK)
    const expected = fill(T('news.deal.pre-agreement.next'), { name: newsName, to: userClubName })
    const plain = (text: string) => text.replace(fee, '').replace(/\s+/g, ' ').trim()
    await openTransfers(p)
    await expect(p.getByTestId('screen-transfers')).toBeVisible()
    await expect(p.getByTestId('transfers-deals')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    let transfers = await deals(p, 'tt-120', 'deal:')
    for (let n = 0; n < 40 && ![...transfers].some(([k, t]) => k.endsWith(`-${plan.ask}`) && plain(t) === expected); n++) {
      const more = p.getByTestId('btn-transfers-more')
      if (!(await more.isVisible())) break
      const before = [...transfers.values()].length
      await more.tap()
      await expect.poll(async () => [...(await deals(p, 'tt-120', 'deal:')).values()].length).toBeGreaterThan(before)
      transfers = await deals(p, 'tt-120', 'deal:')
    }
    const mine = [...transfers].filter(([k]) => k.endsWith(`-${plan.ask}`)).map(([, text]) => text)
    const matches = mine.filter((text) => plain(text) === expected)
    expect(matches, 'Transfers lists the next-season pre-agreement').toHaveLength(1)
    expect(matches[0]).toContain(fee)
    for (const s of SIZES) {
      await resize(p, s.size)
      await expectNoSidewaysScroll(p)
    }
    await resize(p, PHONE.viewport)

    await p.getByTestId('btn-back').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-finances').tap()
    await expect(p.getByTestId('market-finances')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
    const loanRow = p.locator(`[data-testid="loan-row"][data-clone="${plan.ask}"][data-direction="in"]`)
    await expect(loanRow).toBeVisible()
    await expect(loanRow).toHaveAttribute('data-share', String(plan.share))
    await expect(loanRow).toHaveAttribute('data-owner', String(plan.owner))
    await expect(loanRow).toHaveAttribute('data-borrower', String(plan.user))
    await expect(loanRow).toHaveAttribute('data-until', String(SEASON))
    await expect(loanRow).toContainText(`you pay ${plan.share}% of his wage`)
    await atSizes(p, null, loanRow, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(loanRow, loanRow.getByTestId('row-mark'), loanRow.getByTestId('loan-part'))
    })
  })
})

test.describe('a clone on loan at a third club in the summer window', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let plan: ThirdClubLoanPlan

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    plan = await thirdClubLoanPlan(SEED)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await resumeSave(p, plan)
    await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: plan.day }))
  })
  test.afterAll(async () => { await p?.context().close() })

  test('UI-3493: a third-club loanee\'s card and offer sheet name the borrower and his owner, his next-season purchase talk opens, and the Loan tab refuses with on-loan, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(600_000)
    const row = await findCode(p, plan)
    await row.tap()
    const card = p.getByTestId('dialog-card')
    await expect(card).toHaveAttribute('data-clone', String(plan.cloneId))
    await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    await expect(card.getByTestId('card-name')).toBeVisible()
    const loan = card.getByTestId('card-loan')
    await expect(loan).toBeVisible()
    await expect(loan).toHaveAttribute('data-owner', String(plan.owner))
    await expect(loan).toHaveAttribute('data-borrower', String(plan.borrower))
    const note = card.getByTestId('card-next-season')
    await expect(note).toHaveAttribute('data-next', 'true')
    await expect(note).toContainText(en['market.next-season'])
    await expect(note).toContainText(fill(T('deal.next-season.buy-lent'), { club: plan.borrowerName }))
    const offer = card.getByTestId('btn-card-offer')
    await expect(offer).toHaveText(en['card.offer-next'])
    await atSizes(p, 'third-card', note, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(note, loan, offer, card.getByTestId('card-name'))
      const box = await offer.boundingBox()
      expect(box, 'the offer key has a box').not.toBeNull()
      expect(box!.height, 'the offer key is at least 44 px high').toBeGreaterThanOrEqual(44)
    }, SHOTS_465)
    await offer.tap()
    const sheet = p.getByTestId('offer-sheet')
    await expect(sheet).toBeVisible()
    await expect(sheet).toHaveAttribute('data-clone', String(plan.cloneId))
    await expect(sheet).toHaveAttribute('data-tab', 'transfer')
    const title = sheet.locator('#fee-title')
    await expect(title).toContainText(plan.ownerName)
    await expect(title).not.toContainText(plan.borrowerName)
    const feeNext = sheet.getByTestId('fee-next-season')
    await expect(feeNext).toHaveAttribute('data-next', 'true')
    await expect(feeNext).toContainText(en['market.next-season'])
    await expect(feeNext).toContainText(fill(T('deal.next-season.buy-lent'), { club: plan.borrowerName }))
    await expect(sheet.getByTestId('input-fee')).toBeVisible()
    await atSizes(p, 'third-offer-sheet', feeNext, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(title, feeNext, sheet.getByTestId('input-fee'), sheet.getByTestId('btn-fee-offer'))
    }, SHOTS_465)
    await toLoanTab(p)
    const refusal = p.getByTestId('loan-refusal')
    await expect(refusal).toBeVisible()
    await expect(refusal).toHaveAttribute('data-reason', 'on-loan')
    await expect(refusal).toHaveText(T('offer.loan-refusal.on-loan'))
    const loanTitle = sheet.locator('#loan-title')
    await expect(loanTitle).toContainText(plan.ownerName)
    await expect(loanTitle).not.toContainText(plan.borrowerName)
    await expect(sheet.locator('[data-testid^="loan-share-"]')).toHaveCount(0)
    await expect(sheet.getByTestId('btn-loan-ask')).toHaveCount(0)
    await atSizes(p, 'third-offer-loan', refusal, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(sheet.getByTestId('tab-offer-transfer'), sheet.getByTestId('tab-offer-loan'), refusal, sheet.getByTestId('btn-loan-back'))
    }, SHOTS_465)
    await toTransfer(p)
    await sheet.getByTestId('input-fee').fill(String(plan.feeK / 1000))
    await expect(sheet.getByTestId('fee-sends')).toHaveAttribute('data-k', String(plan.feeK))
    await sheet.getByTestId('btn-fee-offer').tap()
    await expect(sheet).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
    await expect(card).toHaveCount(0)

    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-negotiations').tap()
    const talk = p.locator(`[data-testid="negotiation"][data-clone="${plan.cloneId}"][data-side="buyer"]`)
    await expect(talk).toBeVisible()
    await expect(talk).toContainText(plan.ownerName)
    const tag = talk.getByTestId('negotiation-next-season')
    await expect(tag).toContainText(en['market.next-season'])
    await atSizes(p, null, talk, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(talk, tag)
    }, SHOTS_465)
  })
})

test.describe('a clone on loan at a third club in his last season', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let plan: ThirdClubPreContractPlan

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    plan = await thirdClubPreContractPlan(SEED)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await resumeSave(p, plan)
    await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.winter-window'], { day: plan.day }))
  })
  test.afterAll(async () => { await p?.context().close() })

  test('UI-3494: a third-club loanee in his last season has Transfer, Free in summer and Loan in his offer sheet, and the Free in summer tab opens the pre-contract form and sends it, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(600_000)
    const row = await findCode(p, plan)
    await row.tap()
    const card = p.getByTestId('dialog-card')
    await expect(card).toHaveAttribute('data-clone', String(plan.cloneId))
    await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    await expect(card.getByTestId('card-name')).toBeVisible()
    const loan = card.getByTestId('card-loan')
    await expect(loan).toBeVisible()
    await expect(loan).toHaveAttribute('data-owner', String(plan.owner))
    await expect(loan).toHaveAttribute('data-borrower', String(plan.borrower))
    const offer = card.getByTestId('btn-card-offer')
    await expect(offer).toBeVisible()
    await atSizes(p, 'third-winter-card', offer, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(offer, loan, card.getByTestId('card-name'))
    }, SHOTS_465)
    await offer.tap()
    const sheet = p.getByTestId('offer-sheet')
    await expect(sheet).toBeVisible()
    await expect(sheet).toHaveAttribute('data-clone', String(plan.cloneId))
    await expect(sheet).toHaveAttribute('data-tab', 'transfer')
    await expect(sheet.getByTestId('tab-offer-transfer')).toHaveText(en['offer.tab.transfer'])
    await expect(sheet.getByTestId('tab-offer-free')).toHaveText(en['offer.tab.free'])
    await expect(sheet.getByTestId('tab-offer-loan')).toHaveText(en['offer.tab.loan'])
    const title = sheet.locator('#fee-title')
    await expect(title).toContainText(plan.ownerName)
    await expect(title).not.toContainText(plan.borrowerName)
    const feeNext = sheet.getByTestId('fee-next-season')
    await expect(feeNext).toHaveAttribute('data-next', 'true')
    await expect(feeNext).toContainText(fill(T('deal.next-season.buy-lent'), { club: plan.borrowerName }))
    await atSizes(p, 'third-winter-offer-sheet', feeNext, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(title, feeNext, sheet.getByTestId('tab-offer-transfer'), sheet.getByTestId('tab-offer-free'), sheet.getByTestId('tab-offer-loan'))
    }, SHOTS_465)
    await sheet.getByTestId('tab-offer-free').tap()
    const terms = p.getByTestId('terms-sheet')
    await expect(terms).toBeVisible()
    const pre = terms.getByTestId('terms-pre-contract')
    await expect(pre).toHaveText(en['terms.pre-contract'])
    await expect(terms.getByTestId('terms-next-season')).toHaveCount(0)
    await expect(terms.getByTestId('btn-terms-offer')).toBeVisible()
    await atSizes(p, 'third-winter-terms', pre, async () => {
      await expectNoSidewaysScroll(p)
      await expectShown(pre, terms.getByTestId('btn-terms-offer'))
    }, SHOTS_465)
    await terms.getByTestId('btn-terms-offer').tap()
    await expect(terms).toHaveCount(0)
    await expect(sheet).toHaveCount(0)
    await expect(card).toBeVisible()
    await p.getByTestId('btn-card-close').tap()
    await expect(card).toHaveCount(0)

    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-negotiations').tap()
    if ((await p.getByTestId('btn-negotiations-open').getAttribute('aria-pressed')) !== 'true') await p.getByTestId('btn-negotiations-open').tap()
    const talk = p.locator(`[data-testid="negotiation"][data-kind="pre-contract"][data-clone="${plan.cloneId}"]`)
    await expect(talk).toBeVisible()
  })
})
