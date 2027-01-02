// UI-1100…UI-1105; WM-270…WM-276: loans on the e2e career. On summer-window day 1 the user lists one of his bench clones for loan
// and asks another club's loan-listed clone on loan at 0%; the owner counters, accepted on day 2, and the loanee's card, the Squad,
// the Finances pane and the Market show the loan in. On a later day an AI club offers to take the listed clone on loan below 100%;
// the user counters with the next share, and the loan completes on the day after, shown on the card, the Squad, the Finances pane
// and the Market (`loan-plan.ts` finds the plan on this career). Every screen is checked at the phone (360×780) and the MatePad in
// landscape (1200×673) and portrait (789×1084); `G130_SHOTS=<folder>` saves each as `<screen>-<phone|landscape|portrait>.png`.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { formatCredits, formatMoney } from '../src/i18n/t.ts'
import { MATCHDAYS } from '../src/worker/protocol.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerDecisions, closeFilters, homeAfter, inWindow, lineupAutoPick, nextWindowDay, openEnded, openFilters, openOwnSquad, toLoanTab, toHome } from './flow.ts'
import { loanPlan } from './loan-plan.ts'
import { newChosenContext } from './context.ts'
import { resize, atSizesOf, expectShown, expectKeys } from './layout.ts'

const SEED = 'e2e-1'
const plan = loanPlan(SEED)
const SEASON = 1
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const
const SHOTS = process.env.G130_SHOTS
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

const atSizes = atSizesOf(SIZES, SHOTS)

/** The touch target (a label around a checkbox) is at least 44 × 44 px. */
async function expectTouch(el: Locator, where: string): Promise<void> {
  const r = await el.evaluate((e) => { const b = e.getBoundingClientRect(); return { w: b.width, h: b.height } })
  expect(Math.min(r.w, r.h), `${where} is at least 44 px`).toBeGreaterThanOrEqual(44)
}

/** The user's part of a loanee's wage a season, from the sheet's wage and share, as the sheet writes it. */
async function expectYouPay(sheet: Locator, share: number, selling: boolean): Promise<string> {
  const wageK = Math.round(Number(await sheet.getByTestId('loan-wage').getAttribute('data-k')) / MATCHDAYS)
  const borrowerPartK = Math.round((wageK * share) / 100)
  const userPartK = selling ? wageK - borrowerPartK : borrowerPartK
  const payK = userPartK * MATCHDAYS
  await expect(sheet.getByTestId('loan-you-pay')).toHaveAttribute('data-k', String(payK))
  return formatMoney(payK)
}

/** The Market's Search pane. */
async function toMarketSearch(p: Page): Promise<void> {
  await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  await p.getByTestId('tab-market-search').tap()
  await expect(p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').first()).toBeVisible({ timeout: 60_000 })
}

/** A clone's card from Market › Search, its body drawn at the career's version. */
async function openMarketCard(p: Page, id: number): Promise<void> {
  const row = p.getByTestId(`row-clone-${id}`)
  await row.scrollIntoViewIfNeeded()
  await row.tap()
  const card = p.getByTestId('dialog-card')
  await expect(card).toHaveAttribute('data-clone', String(id))
  await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
  await expect(card.getByTestId('card-name')).toBeVisible()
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

test.describe('loans on the e2e career', () => {
  let p: Page

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, SEED)
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-1100: on summer-window day 1 the user ticks a bench clone\'s For loan box on his card; the card and Market › Search mark him For loan, and the For loan filter keeps the plan\'s clone', async () => {
    test.setTimeout(600_000)
    await openOwnCard(p, plan.listed)
    const dialog = p.getByTestId('dialog-card')
    const list = dialog.getByTestId('btn-card-loan-list')
    await expect(list).not.toBeChecked()
    await expect(list).toHaveAttribute('data-listed', 'false')
    await expect(dialog.getByTestId('card-loan-listed')).toHaveCount(0)
    await atSizes(p, 'loan-list-button', list, async () => {
      await expectShown(list, dialog.getByTestId('card-name'), dialog.getByTestId('card-sub'))
      await expectTouch(dialog.getByTestId('card-loan-row'), 'loan list box')
    })
    await list.tap()
    await expect(list).toBeChecked()
    await expect(list).toHaveAttribute('data-listed', 'true')
    const mark = dialog.getByTestId('card-loan-listed')
    await expect(mark).toHaveText(en['squad.loan-listed'])
    await atSizes(p, 'loan-listed-card', mark, async () => {
      await expectShown(mark, list)
      await expectTouch(dialog.getByTestId('card-loan-row'), 'loan unlist box')
    })
    await p.getByTestId('btn-card-close').tap()
    await expect(dialog).toHaveCount(0)

    await toMarketSearch(p)
    await openFilters(p, 'market')
    const check = p.getByTestId('check-market-loan')
    await check.tap()
    await expect(check).toBeChecked()
    const row = p.locator(`[data-testid="market-list"] [data-testid="row-clone-${plan.ask}"]`)   // the first row may fit no plan
    await expect(row).toHaveCount(1)
    const rowMark = row.getByTestId('row-loan-listed')
    await expect(rowMark).toHaveText(en['squad.loan-listed'])
    // close the sheet for the row checks, then open it for the filter label's touch target
    await closeFilters(p, 'market')
    await atSizes(p, 'market-loan-filter', rowMark, async () => {
      await expectShown(rowMark, row.getByTestId('row-name'), p.getByTestId('market-count'))
      await openFilters(p, 'market')
      await expectTouch(p.locator('label').filter({ has: check }), 'the loan-listed filter')
      await closeFilters(p, 'market')
    })
  })

  test('UI-1101: another club\'s loan-listed clone is asked on loan at 0% from his card\'s Offer, on the sheet\'s Loan tab; the LoanSheet names his club, the season\'s end and the wage, sends the ask and the talk waits for the owner', async () => {
    test.setTimeout(600_000)
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await openMarketCard(p, plan.ask)
    const dialog = p.getByTestId('dialog-card')
    await expect(dialog.getByTestId('card-loan-listed')).toHaveText(en['squad.loan-listed'])
    const ask = dialog.getByTestId('btn-card-offer')
    await expect(ask).toHaveText(en['card.offer'])
    await ask.tap()
    await toLoanTab(p)
    const sheet = p.getByTestId('loan-dialog')
    await expect(sheet).toBeVisible()
    await expect(sheet).toHaveAttribute('data-clone', String(plan.ask))
    await expect(sheet).toHaveAttribute('data-side', 'buyer')
    await expect(sheet).toHaveAttribute('data-turn', 'user')
    await expect(sheet.locator('#loan-title')).toContainText('Loan talks:')
    await expect(sheet.getByTestId('loan-listed')).toHaveText(en['squad.loan-listed'])
    await expect(sheet.getByTestId('loan-until')).toHaveText(fill(en['loan.until-in'], { season: SEASON }))
    await expect(sheet.getByTestId('loan-until')).toHaveAttribute('data-season', String(SEASON))
    await expect(sheet.getByTestId('loan-sends')).toHaveAttribute('data-share', '0')
    await expect(sheet.getByTestId('loan-sends')).toHaveText(fill(en['loan.sends'], { share: 0, pay: formatMoney(0) }))
    await expect(sheet.getByTestId('loan-share-0')).toHaveAttribute('aria-pressed', 'true')
    await expectYouPay(sheet, 0, false)
    await atSizes(p, 'loan-ask-sheet', sheet.getByTestId('loan-until'), async () => {
      await expectShown(sheet.locator('#loan-title'), sheet.getByTestId('loan-until'), sheet.getByTestId('loan-wage'), sheet.getByTestId('loan-sends'), sheet.getByTestId('loan-you-pay'), sheet.getByTestId('loan-answer'))
      await expectKeys(sheet.locator('button'), 'loan ask sheet')
    })
    await sheet.getByTestId('btn-loan-ask').tap()
    await expect(sheet).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
    await expect(dialog).toHaveCount(0)

    await p.getByTestId('tab-market-negotiations').tap()
    const talk = p.locator(`[data-testid="negotiation"][data-kind="loan"][data-clone="${plan.ask}"][data-side="buyer"]`)
    await expect(talk).toBeVisible()
    await expect(talk).toContainText('on loan from')
    await expect(talk.getByTestId('negotiation-stage')).toHaveText(fill(en['negotiations.loan-offered'], { offer: 0 }))
    await nextDay(p)
  })

  test('UI-1102: on day 2 the owner\'s counter is on Home and accepted from the LoanSheet; the loanee\'s card, the Squad and the Finances pane show the loan in at that share until the season\'s end', async () => {
    test.setTimeout(900_000)
    const decision = p.locator(`[data-testid="decision"][data-clone="${plan.ask}"][data-deal="loan"]`)
    await expect(decision).toBeVisible()
    await expect(decision).toHaveAttribute('data-side', 'buyer')
    await expect(decision.getByTestId('deal-facts')).toHaveAttribute('data-direction', 'loan-in')
    await expect(decision.getByTestId('deal-stage')).toHaveText(en['deal.stage.loan'])
    await expect(decision.getByTestId('deal-theirs')).toHaveAttribute('data-share', String(plan.counter))
    await expect(decision.getByTestId('deal-mine')).toHaveAttribute('data-share', '0')
    const neg = Number(await decision.getAttribute('data-negotiation'))
    expect(neg).toBeGreaterThan(0)
    await expect(decision.getByTestId(`btn-accept-${neg}`)).toHaveText(fill(en['loan.accept-in'], { share: plan.counter }))
    await atSizes(p, 'loan-counter-decision', decision, async () => {
      await expectShown(decision.getByTestId('deal-direction'), decision.getByTestId('deal-theirs'), decision.getByTestId('deal-you-pay'), decision.getByTestId(`btn-accept-${neg}`))
      await expectKeys(decision.locator('button'), 'loan counter decision')
    })
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-negotiations').tap()
    await p.getByTestId(`btn-negotiate-${neg}`).tap()
    const sheet = p.getByTestId('loan-dialog')
    await expect(sheet).toBeVisible()
    await expect(sheet).toHaveAttribute('data-negotiation', String(neg))
    await expect(sheet).toHaveAttribute('data-side', 'buyer')
    await expect(sheet).toHaveAttribute('data-turn', 'user')
    await expect(sheet.getByTestId('loan-offer')).toHaveAttribute('data-share', '0')
    await expect(sheet.getByTestId('loan-counter')).toHaveAttribute('data-share', String(plan.counter))
    // the head's facts leave his wage and the user's part to the sheet's own lines, which follow the share picked
    await expect(sheet.getByTestId('deal-facts')).toBeVisible()
    await expect(sheet.getByTestId('deal-wage')).toHaveCount(0)
    await expect(sheet.getByTestId('deal-you-pay')).toHaveCount(0)
    await expect(sheet.getByTestId('loan-sends')).toHaveAttribute('data-share', String(plan.counter))
    const pay = await expectYouPay(sheet, plan.counter, false)
    await expect(sheet.getByTestId('loan-sends')).toHaveText(fill(en['loan.sends'], { share: plan.counter, pay }))
    await expect(sheet.getByTestId('btn-loan-accept')).toHaveText(fill(en['loan.accept-in'], { share: plan.counter }))
    await atSizes(p, 'loan-counter-sheet', sheet.getByTestId('loan-counter'), async () => {
      await expectShown(sheet.locator('#loan-title'), sheet.getByTestId('loan-offer'), sheet.getByTestId('loan-counter'), sheet.getByTestId('loan-sends'), sheet.getByTestId('loan-you-pay'), sheet.getByTestId('btn-loan-accept'))
      await expectKeys(sheet.locator('button'), 'loan counter sheet')
    })
    await sheet.getByTestId('btn-loan-accept').tap()
    await expect(sheet).toHaveCount(0)
    await settle(p)

    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-negotiations').tap()
    await openEnded(p)
    const ended = p.locator(`[data-testid="negotiation-ended"][data-negotiation="${neg}"]`)
    await expect(ended).toHaveAttribute('data-end', 'completed')
    await expect(ended.getByTestId('negotiation-end')).toHaveText(en['negotiations.end.loan-completed'])

    await openOwnSquad(p)
    const onLoan = p.locator('[data-testid="on-loan-tag"]')
    await expect(onLoan).toHaveAttribute('data-owner', String(plan.owner))
    await expect(onLoan).toHaveText(/^On loan from .+$/)
    await atSizes(p, 'loan-in-squad', onLoan, async () => { await expectShown(onLoan) })
    await p.getByTestId(`open-card-${plan.ask}`).scrollIntoViewIfNeeded()
    await p.getByTestId(`open-card-${plan.ask}`).tap()
    const dialog = p.getByTestId('dialog-card')
    await expect(dialog).toHaveAttribute('data-clone', String(plan.ask))
    await expect(dialog).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    const loan = dialog.getByTestId('card-loan')
    await expect(loan).toHaveAttribute('data-owner', String(plan.owner))
    await expect(loan).toHaveAttribute('data-borrower', String(plan.user))
    await expect(loan).toHaveAttribute('data-share', String(plan.counter))
    // the engine refuses to release a clone on loan, so his card offers no Release
    await expect(dialog.getByTestId('btn-card-release')).toHaveCount(0)
    await expect(loan).toHaveAttribute('data-until', String(SEASON))
    await expect(loan).toContainText('On loan at')
    await expect(loan).toContainText(`pays ${plan.counter}% of his wage`)
    await expect(loan).toContainText(`${100 - plan.counter}%`)
    await atSizes(p, 'loan-in-card', loan, async () => {
      await expectShown(loan, dialog.getByTestId('card-name'), dialog.getByTestId('card-sub'))
      await expectKeys(dialog.getByTestId('btn-card-close'), 'card close key')
    })
    await p.getByTestId('btn-card-close').tap()

    await p.getByTestId('tab-market').tap()
    await p.getByTestId('tab-market-finances').tap()
    await expect(p.getByTestId('market-finances')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
    const row = p.locator(`[data-testid="loan-row"][data-clone="${plan.ask}"][data-direction="in"]`)
    await expect(row).toBeVisible()
    await expect(row).toHaveAttribute('data-share', String(plan.counter))
    await expect(row).toHaveAttribute('data-owner', String(plan.owner))
    await expect(row).toHaveAttribute('data-borrower', String(plan.user))
    await expect(row).toHaveAttribute('data-until', String(SEASON))
    await expect(row).toContainText(`you pay ${plan.counter}% of his wage`)
    await expect(row.getByTestId('loan-part')).toBeVisible()
    const mark = row.getByTestId('row-mark')
    await atSizes(p, 'loan-in-finances', mark, async () => { await expectShown(mark, row.getByTestId('loan-part')) })
  })

  test('UI-1103: an AI club\'s loan offer for the listed clone is on Home; the LoanSheet sends the user\'s counter at the next share, and Market › Negotiations shows the talk waiting for the borrower', async () => {
    test.setTimeout(900_000)
    // the window's days to the one the club's offer comes on, every other reply walked away from, as the plan played them
    const offerDay = fill(en['phase.summer-window'], { day: plan.offerDay })
    await p.getByTestId('tab-home').tap()
    await homeAfter(p, 600_000)
    const today = async (): Promise<string> => (await p.getByTestId('home-phase').textContent()) ?? ''
    for (let n = 0; n < 6 && !(await today()).includes(offerDay); n++) await nextDay(p)
    await expect(p.getByTestId('home-phase')).toContainText(offerDay)
    const decision = p.locator(`[data-testid="decision"][data-clone="${plan.listed}"][data-deal="loan"]`)
    await expect(decision).toBeVisible()
    await expect(decision).toHaveAttribute('data-side', 'seller')
    await expect(decision.getByTestId('deal-facts')).toHaveAttribute('data-direction', 'loan-out')
    await expect(decision.getByTestId('deal-stage')).toHaveText(en['deal.stage.loan'])
    await expect(decision.getByTestId('deal-theirs')).toHaveAttribute('data-share', String(plan.offer))
    await expect(decision.getByTestId('deal-wage')).toBeVisible()
    const neg = Number(await decision.getAttribute('data-negotiation'))
    expect(neg).toBeGreaterThan(0)
    await expect(decision.getByTestId(`btn-accept-${neg}`)).toHaveText(fill(en['loan.accept-out'], { share: plan.offer }))
    await atSizes(p, 'loan-offer-decision', decision, async () => {
      await expectShown(decision.getByTestId('deal-direction'), decision.getByTestId('deal-theirs'), decision.getByTestId('deal-you-pay'), decision.getByTestId(`btn-accept-${neg}`))
      await expectKeys(decision.locator('button'), 'loan offer decision')
    })
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-negotiations').tap()
    if ((await p.getByTestId('btn-negotiations-open').getAttribute('aria-pressed')) !== 'true') await p.getByTestId('btn-negotiations-open').tap()
    await p.getByTestId(`btn-negotiate-${neg}`).tap()
    const sheet = p.getByTestId('loan-dialog')
    await expect(sheet).toBeVisible()
    await expect(sheet).toHaveAttribute('data-negotiation', String(neg))
    await expect(sheet).toHaveAttribute('data-side', 'seller')
    await expect(sheet).toHaveAttribute('data-turn', 'user')
    await expect(sheet.locator('#loan-title')).toContainText('A loan offer for')
    await expect(sheet.getByTestId('loan-until')).toHaveText(fill(en['loan.until-out'], { season: SEASON }))
    await expect(sheet.getByTestId('loan-may-return')).toHaveText('If he does not play there, they may send him back in January.')
    await expect(sheet.getByTestId('loan-offer')).toHaveAttribute('data-share', String(plan.offer))
    await expect(sheet.getByTestId('loan-counter')).toHaveCount(0)
    await expect(sheet.getByTestId(`loan-share-${plan.mine}`)).toHaveAttribute('aria-pressed', 'true')
    await expect(sheet.getByTestId('loan-sends')).toHaveAttribute('data-share', String(plan.mine))
    const pay = await expectYouPay(sheet, plan.mine, true)
    await expect(sheet.getByTestId('loan-sends')).toHaveText(new RegExp(`^You ask .+ to pay ${plan.mine}% of his wage; you pay ${pay.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} a season$`))
    await expect(sheet.getByTestId('btn-loan-accept')).toHaveText(fill(en['loan.accept-out'], { share: plan.offer }))
    await atSizes(p, 'loan-offer-sheet', sheet.getByTestId('loan-offer'), async () => {
      await expectShown(sheet.locator('#loan-title'), sheet.getByTestId('loan-until'), sheet.getByTestId('loan-offer'), sheet.getByTestId('loan-sends'), sheet.getByTestId('loan-you-pay'), sheet.getByTestId('btn-loan-accept'))
      await expectKeys(sheet.locator('button'), 'loan offer sheet')
    })
    await sheet.getByTestId('btn-loan-counter').tap()
    await expect(sheet).toHaveCount(0)
    await settle(p)

    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-negotiations').tap()
    if ((await p.getByTestId('btn-negotiations-open').getAttribute('aria-pressed')) !== 'true') await p.getByTestId('btn-negotiations-open').tap()
    const talk = p.locator(`[data-testid="negotiation"][data-negotiation="${neg}"]`)
    await expect(talk).toHaveAttribute('data-kind', 'loan')
    await expect(talk).toHaveAttribute('data-side', 'seller')
    await expect(talk.getByTestId('negotiation-stage')).toHaveText(fill(en['negotiations.loan-bid-countered'], { offer: plan.offer, counter: plan.mine }))
  })

  test('UI-1104: the next day the loan completes at the user\'s share; the card, the Squad, the Market and the Finances pane show the clone lent out at that share until the season\'s end, and both loans in and out', async () => {
    test.setTimeout(900_000)
    // WM-271: the borrower accepts the user's counter on the next day and the clone answers the agreed loan before the step after
    await nextDay(p)
    await settle(p)
    await nextDay(p)
    await settle(p)
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    const outCount = p.getByTestId('market-loans-out')
    await expect(outCount).toHaveAttribute('data-count', '1')
    // beside the squad's count, in brackets as the clones joining are
    await expect(outCount).toHaveText(`(${fill(en['market.loans-out'], { count: 1 })})`)
    await p.getByTestId('tab-market-negotiations').tap()
    await openEnded(p)
    // several clubs may hold his loan talks at once; one completes and the others end `lent`, but those the user
    // turned down on an earlier day, `rejected`
    const talks = p.locator(`[data-testid="negotiation-ended"][data-clone="${plan.listed}"][data-side="seller"]`)
    const ended = talks.and(p.locator('[data-end="completed"]'))
    await expect(ended).toHaveCount(1)
    await expect(talks.and(p.locator(':not([data-end="completed"]):not([data-end="lent"]):not([data-end="rejected"])'))).toHaveCount(0)
    await expect(ended.getByTestId('negotiation-end')).toHaveText(en['negotiations.end-sale.loan-completed'])

    await openOwnSquad(p)
    const section = p.getByTestId('section-loaned')
    await expect(section).toBeVisible()
    const tag = section.getByTestId('loaned-out-tag')
    await expect(tag).toHaveAttribute('data-borrower', String(plan.borrower))
    await expect(tag).toHaveAttribute('data-share', String(plan.mine))
    await expect(tag).toHaveText(new RegExp(`^At .+; they pay ${plan.mine}% of his wage$`))
    await atSizes(p, 'loan-out-squad', tag, async () => { await expectShown(tag) })
    await p.getByTestId(`open-card-${plan.listed}`).scrollIntoViewIfNeeded()
    await p.getByTestId(`open-card-${plan.listed}`).tap()
    const dialog = p.getByTestId('dialog-card')
    await expect(dialog).toHaveAttribute('data-clone', String(plan.listed))
    await expect(dialog).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    const loan = dialog.getByTestId('card-loan')
    await expect(loan).toHaveAttribute('data-owner', String(plan.user))
    await expect(loan).toHaveAttribute('data-borrower', String(plan.borrower))
    await expect(loan).toHaveAttribute('data-share', String(plan.mine))
    await expect(loan).toHaveAttribute('data-until', String(SEASON))
    await expect(dialog.getByTestId('btn-card-release')).toHaveCount(0)
    await expect(loan).toContainText('On loan at')
    await expect(loan).toContainText(`pays ${plan.mine}% of his wage`)
    await expect(loan).toContainText(`${100 - plan.mine}%`)
    await atSizes(p, 'loan-out-card', loan, async () => {
      await expectShown(loan, dialog.getByTestId('card-name'), dialog.getByTestId('card-sub'))
      await expectKeys(dialog.getByTestId('btn-card-close'), 'card close key')
    })
    await p.getByTestId('btn-card-close').tap()

    await p.getByTestId('tab-market').tap()
    await p.getByTestId('tab-market-finances').tap()
    await expect(p.getByTestId('market-finances')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
    const rowOut = p.locator(`[data-testid="loan-row"][data-clone="${plan.listed}"][data-direction="out"]`)
    await expect(rowOut).toBeVisible()
    await expect(rowOut).toHaveAttribute('data-share', String(plan.mine))
    await expect(rowOut).toHaveAttribute('data-owner', String(plan.user))
    await expect(rowOut).toHaveAttribute('data-borrower', String(plan.borrower))
    await expect(rowOut).toHaveAttribute('data-until', String(SEASON))
    await expect(rowOut).toContainText(`they pay ${plan.mine}% of his wage`)
    const rowIn = p.locator(`[data-testid="loan-row"][data-clone="${plan.ask}"][data-direction="in"]`)
    await expect(rowIn).toHaveAttribute('data-share', String(plan.counter))
    const mark = rowOut.getByTestId('row-mark')
    await atSizes(p, 'loan-out-finances', mark, async () => { await expectShown(mark, rowOut.getByTestId('loan-part'), rowIn.getByTestId('loan-part')) })
  })

  test('UI-3412: the Home\'s notice stands right under the decisions and lists the club\'s loans, and a loan says he may be sent back in January', async () => {
    test.setTimeout(600_000)
    await settle(p)
    await expect(p.getByTestId('screen-home')).toBeVisible()
    const order = await p.evaluate(() => {
      const block = document.querySelector('[data-testid="decisions-block"]')
      const moves = document.querySelector('[data-testid="club-moves"]')
      const facts = document.querySelector('[data-testid="home-facts"]')
      if (!moves || !facts) return ''
      const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
      // the decisions block is drawn only while a decision waits; when it is there the notice stands right under it
      return `${!block || before(block, moves)}|${before(moves, facts)}|${moves.closest('[data-testid="home-first"]') !== null}`
    })
    expect(order, 'the notice stands after the decisions and before the facts, in home-first').toBe('true|true|true')
    const notice = p.getByTestId('club-moves')
    await expect(notice, 'the notice').toBeVisible()
    const lent = notice.locator(`[data-testid="club-move"][data-kind="lent"][data-clone="${plan.listed}"]`)
    await expect(lent, 'the lent clone on the Home notice').toBeVisible()
    await expect.soft(lent.getByTestId('club-move-tag'), 'the lent tag').toHaveText('Lent')
    const lentClub = lent.getByTestId(`btn-move-club-${plan.borrower}`)
    await expect.soft(lentClub, 'the borrower on the lent line').toBeVisible()
    const lentClubName = ((await lentClub.allTextContents())[0] ?? '').trim()
    await expect.soft(lent, 'the borrower\'s share on the lent line').toContainText(`${lentClubName}They pay ${plan.mine}% of his wage.`)
    await expect.soft(lent.getByTestId('club-move-fee'), 'no Free on a loan').toHaveCount(0)

    await notice.getByTestId('btn-moves-all').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    const completed = p.getByTestId('negotiations-completed')
    await expect(completed, 'the Completed list').toBeVisible()
    const borrowed = completed.locator(`[data-testid="club-move"][data-kind="borrowed"][data-clone="${plan.ask}"]`)
    await expect(borrowed, 'the borrowed clone in Completed').toBeVisible()
    await expect.soft(borrowed.getByTestId('club-move-tag'), 'the borrowed tag').toHaveText('On loan')
    const borrowedClub = borrowed.getByTestId(`btn-move-club-${plan.owner}`)
    await expect.soft(borrowedClub, 'the owner on the borrowed line').toBeVisible()
    await expect.soft(borrowed, 'the user\'s share on the borrowed line').toContainText(`You pay ${plan.counter}% of his wage`)
    await expect.soft(borrowed.getByTestId('club-move-fee'), 'no Free on a borrowed loan').toHaveCount(0)
    await expect.soft(completed.locator(`[data-testid="club-move"][data-kind="lent"][data-clone="${plan.listed}"]`), 'the lent clone in Completed').toBeVisible()

    await borrowed.locator(`[data-testid="btn-decision-card"][data-clone="${plan.ask}"]`).tap()
    const dialog = p.getByTestId('dialog-card')
    await expect(dialog).toHaveAttribute('data-clone', String(plan.ask))
    await expect(dialog.getByTestId('card-loan')).toBeVisible()
    await expect(dialog.getByTestId('loan-may-return'), 'the borrowed clone\'s card says nothing of January').toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
    await expect(dialog).toHaveCount(0)

    await completed.locator(`[data-testid="club-move"][data-kind="lent"][data-clone="${plan.listed}"] [data-testid="btn-decision-card"][data-clone="${plan.listed}"]`).tap()
    await expect(dialog).toHaveAttribute('data-clone', String(plan.listed))
    await expect(dialog.getByTestId('card-loan')).toBeVisible()
    await expect(dialog.getByTestId('loan-may-return'), 'the lent clone\'s card says he may be sent back in January')
      .toHaveText('If he does not play there, they may send him back in January.')
    await p.getByTestId('btn-card-close').tap()
    await expect(dialog).toHaveCount(0)
  })

  test('UI-1105: both loan cards and the Finances pane show whole at the phone and the MatePad in landscape and portrait, with no sideways scroll and keys at least 44 px; G130_SHOTS saves each screen', async () => {
    test.setTimeout(600_000)
    const noSideways = async () => {
      const ok = await p.evaluate(() => document.scrollingElement!.scrollWidth <= document.scrollingElement!.clientWidth)
      expect(ok, 'the page has no sideways scroll').toBe(true)
    }
    await openOwnCard(p, plan.ask)
    let dialog = p.getByTestId('dialog-card')
    const inLoan = dialog.getByTestId('card-loan')
    await atSizes(p, 'final-loan-in-card', inLoan, async () => {
      await expectShown(inLoan, dialog.getByTestId('card-name'), dialog.getByTestId('card-sub'))
      await expectKeys(dialog.getByTestId('btn-card-close'), 'card close key')
      await noSideways()
    })
    await p.getByTestId('btn-card-close').tap()
    await expect(dialog).toHaveCount(0)

    await openOwnCard(p, plan.listed)
    dialog = p.getByTestId('dialog-card')
    const outLoan = dialog.getByTestId('card-loan')
    await atSizes(p, 'final-loan-out-card', outLoan, async () => {
      await expectShown(outLoan, dialog.getByTestId('card-name'), dialog.getByTestId('card-sub'))
      await expectKeys(dialog.getByTestId('btn-card-close'), 'card close key')
      await noSideways()
    })
    await p.getByTestId('btn-card-close').tap()
    await expect(dialog).toHaveCount(0)

    await p.getByTestId('tab-market').tap()
    await p.getByTestId('tab-market-finances').tap()
    await expect(p.getByTestId('market-finances')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
    const rows = p.getByTestId('finances-loans').getByTestId('loan-row')
    await expect(rows).toHaveCount(2)
    const inRow = p.locator(`[data-testid="loan-row"][data-clone="${plan.ask}"][data-direction="in"]`)
    const outRow = p.locator(`[data-testid="loan-row"][data-clone="${plan.listed}"][data-direction="out"]`)
    await atSizes(p, 'final-loans-finances', inRow, async () => {
      await expectShown(inRow, inRow.getByTestId('row-mark'), inRow.getByTestId('loan-part'), outRow, outRow.getByTestId('row-mark'), outRow.getByTestId('loan-part'))
      await expectKeys(p.locator('[data-testid^="tab-market-"]'), 'market tabs')
      await noSideways()
    })
  })

  test('UI-3086: each loan card shows the loan under Transfer status in place of the For sale and For loan boxes, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(300_000)
    const absent = ['card-sale-row', 'card-loan-row', 'btn-card-list', 'btn-card-loan-list', 'card-not-listed', 'card-transfer-line', 'card-asking-line'] as const
    const sizes = SIZES.filter((s) => s.tag === 'phone' || s.tag === 'landscape')
    for (const id of [plan.ask, plan.listed] as const) {
      await openOwnCard(p, id)
      const dialog = p.getByTestId('dialog-card')
      try {
        for (const s of sizes) {
          await resize(p, s.size)
          const transfer = dialog.getByTestId('card-transfer')
          await expect(transfer, `${s.tag}: one Transfer status block`).toHaveCount(1)
          await expect(transfer.getByTestId('card-transfer-label')).toHaveText(en['card.transfer-status'])
          await expect(transfer.getByTestId('card-loan')).toHaveCount(1)
          await expect(dialog.getByTestId('card-loan')).toHaveCount(1)
          for (const testId of absent) await expect(dialog.getByTestId(testId), `${s.tag}: no ${testId}`).toHaveCount(0)
          if (id === plan.ask) {
            const blocked = transfer.getByTestId('card-list-blocked')
            await expect(blocked).toHaveCount(1)
            await expect(blocked).toHaveAttribute('data-reason', 'on-loan')
            await expect(blocked).toHaveText(en['card.lists-blocked.on-loan'])
          } else {
            await expect(dialog.getByTestId('card-list-blocked')).toHaveCount(0)
          }
          await expectShown(dialog.getByTestId('card-loan'))
          if (process.env.G286J_SHOTS) {
            await dialog.getByTestId('card-transfer').scrollIntoViewIfNeeded()
            await p.screenshot({ path: `${process.env.G286J_SHOTS}/card-loan-${id === plan.ask ? 'in' : 'out'}-${s.tag}.png` })
          }
        }
      } finally {
        await resize(p, PHONE.viewport)
        await p.getByTestId('btn-card-close').tap()
        await expect(dialog).toHaveCount(0)
      }
    }
  })

  let endedCostK = 0   // UI-3166's cost, which UI-3413 reads on the Home

  test('UI-3166: the loanee\'s card ends his loan from End the loan: the confirmation names the owner, the cost and the budget left, Cancel keeps him on loan, and confirming returns him to his owner, clears the loan tags and rows and lowers the budget by the cost', async () => {
    test.setTimeout(600_000)
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-finances').tap()
    await expect(p.getByTestId('market-finances')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
    const inRow = p.locator(`[data-testid="loan-row"][data-clone="${plan.ask}"][data-direction="in"]`)
    await expect(inRow).toBeVisible()
    // the summer window has all 38 matchdays left, so the user's part a season is what ending the loan costs
    const cost = Number(await inRow.getByTestId('loan-part').getAttribute('data-k'))
    expect(cost).toBeGreaterThan(0)
    const budgetOf = async (): Promise<number> => {
      const closing = p.getByTestId('finances-closing')
      return Number(await (await closing.count() ? closing : p.getByTestId('market-budget')).getAttribute('data-k'))
    }
    const before = await budgetOf()

    const ids = await openOwnSquad(p)
    expect(ids).toContain(plan.ask)
    const onLoan = p.locator(`li:has([data-testid="pick-${plan.ask}"]) [data-testid="on-loan-tag"]`)
    await expect(onLoan).toBeVisible()
    const owner = (await onLoan.innerText()).slice(fill(en['lineup.on-loan'], { club: '' }).length).trim()
    const open = p.getByTestId(`open-card-${plan.ask}`)
    await open.scrollIntoViewIfNeeded()
    await open.tap()
    const dialog = p.getByTestId('dialog-card')
    await expect(dialog).toHaveAttribute('data-clone', String(plan.ask))
    await expect(dialog).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    const name = (await dialog.getByTestId('card-name').innerText()).trim()
    const key = dialog.getByTestId('btn-card-end-loan')
    await expect(key).toBeVisible()
    await expect(key).toBeEnabled()
    await expect(key).toHaveText(en['card.end-loan'])
    await atSizes(p, 'end-loan-card', key, async () => {
      await expectShown(key, dialog.getByTestId('card-name'), dialog.getByTestId('card-sub'))
      await expectKeys(dialog.getByTestId('card-keys').locator('button'), 'card keys')
    })

    await key.tap()
    const confirm = p.getByTestId('dialog-end-loan')
    await expect(confirm).toBeVisible()
    const title = confirm.locator('#end-loan-title')
    const text = confirm.getByTestId('end-loan-text')
    const cancel = confirm.getByTestId('btn-end-loan-cancel')
    const confirmKey = confirm.getByTestId('btn-end-loan-confirm')
    await expect(title).toHaveText(fill(en['end-loan.title'], { name }))
    await expect(text).toHaveText(fill(en['end-loan.text'], { owner, cost: formatCredits(cost), left: formatCredits(before - cost) }))
    await atSizes(p, 'end-loan-confirm', text, async () => {
      await expectShown(title, text, cancel, confirmKey)
      await expectKeys(confirm.locator('button'), 'end-loan confirm keys')
    })
    await cancel.tap()
    await expect(confirm).toHaveCount(0)
    await expect(dialog.getByTestId('card-loan')).toBeVisible()
    await expect(key).toBeVisible()

    await key.tap()
    await expect(confirm).toBeVisible()
    await confirmKey.tap()
    await expect(confirm).toHaveCount(0)
    const ended = dialog.getByTestId('card-loan-ended')
    await expect(ended).toBeVisible()
    await expect(ended).toHaveText(fill(en['card.loan-ended'], { name, owner }))
    await expect(dialog.getByTestId('card-loan')).toHaveCount(0)
    await expect(dialog.getByTestId('btn-card-end-loan')).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
    await expect(dialog).toHaveCount(0)

    await openOwnSquad(p)
    await expect(p.getByTestId('on-loan-tag')).toHaveCount(0)
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-finances').tap()
    await expect(p.getByTestId('market-finances')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
    await expect(p.locator(`[data-testid="loan-row"][data-clone="${plan.ask}"][data-direction="in"]`)).toHaveCount(0)
    const after = await budgetOf()
    expect(after).toBe(before - cost)
    endedCostK = cost
  })

  test('UI-3413: the Home lists the loanee the user sent back, with his club and what the user paid, at the phone and the MatePad in landscape and portrait', async () => {
    await p.getByTestId('tab-home').tap()
    const li = p.getByTestId('club-moves').locator(`[data-testid="club-move"][data-clone="${plan.ask}"][data-kind="sent-back"]`)
    await expect(li).toHaveCount(1)
    await expect(li.getByTestId('club-move-tag')).toHaveText(en['home.moves.sent-back'])
    await expect(li.getByTestId('club-move-paid')).toHaveAttribute('data-k', String(endedCostK))
    await expect(li.getByTestId('club-move-paid')).toHaveText(fill(en['home.moves.sent-back-paid'], { amount: formatMoney(endedCostK) }))
    await expect(li.getByTestId('club-move-fee')).toHaveCount(0)
    await expect(li.getByTestId('club-move-not-playing')).toHaveCount(0)
    await atSizes(p, 'home-sent-back', li, async () => { await expectShown(li.getByTestId('club-move-tag'), li.getByTestId('club-move-paid')) })
  })
})
