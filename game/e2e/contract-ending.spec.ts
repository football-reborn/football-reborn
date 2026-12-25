// Market › Search's Contract ending filter, the row's tag, and the Offer sheet on a clone in his contract's last season. On the
// e2e-10 career, at the phone (360×780) and the MatePad in landscape (1200×673): in the winter window the filtered row says
// Contract ending and his Offer sheet has Buy now, Free in summer and Loan; after the winter window, on a matchday after matchday
// 19, the Offer sheet is the Free in summer panel alone with no tab row. `G348_SHOTS=<folder>` saves each screen as
// `<screen>-<phone|landscape>.png`.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { WINTER_AFTER_MATCHDAY } from '../src/worker/protocol.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { answerDecisions, closeFilters, homeAfter, inWindow, lineupAutoPick, nextWindowDay, openFilters, playMatchday, runStarted, takeJobOffer, toHome } from './flow.ts'
import { newChosenContext } from './context.ts'
import { atSizesOf, expectNoSidewaysScroll, cut } from './layout.ts'

const SEED = 'e2e-10'
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
] as const
const SHOTS = process.env.G348_SHOTS
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

const atSizes = atSizesOf(SIZES, SHOTS)

/** The Home after a step, a job offer taken, every decision answered the plain way but `keep`'s, a lineup the fill cannot mend
 * picked again. */
async function settle(p: Page, keep?: number): Promise<void> {
  await p.getByTestId('tab-home').tap()
  await homeAfter(p, 600_000)
  await takeJobOffer(p)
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

/** To the winter window, each bid for the user's clones turned down. */
async function toWinter(p: Page): Promise<void> {
  const winter = fill(en['phase.winter-window'], { day: 1 }).replace(/ 1 of .*/, '')
  for (let n = 0; n < 80; n++) {
    await settle(p)
    if ((await p.getByTestId('home-phase').innerText()).includes(winter)) return
    if (await inWindow(p)) await nextWindowDay(p)
    else {
      await p.getByTestId('btn-simulate').tap()
      await p.getByTestId('btn-simulate-next-window').tap()
      await runStarted(p)
    }
    await homeAfter(p, 600_000)
  }
  await expect(p.getByTestId('home-phase')).toContainText(winter)
}

/** To the first matchday after the winter window (matchday 20). */
async function toMatchdayAfterWinter(p: Page): Promise<number> {
  for (let n = 0; n < 80; n++) {
    await settle(p)
    const text = await p.getByTestId('home-phase').innerText()
    const m = /matchday (\d+)/i.exec(text)
    if (m && Number(m[1]) > WINTER_AFTER_MATCHDAY) return Number(m[1])
    if (await inWindow(p)) await nextWindowDay(p)
    else await playMatchday(p)
    await homeAfter(p, 600_000)
  }
  throw new Error('no matchday after the winter window')
}

/** Market › Search with its rows drawn. */
async function toMarket(p: Page): Promise<void> {
  if (!(await p.getByTestId('screen-market').isVisible())) await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  await p.getByTestId('tab-market-search').tap()
  await expect(p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').first()).toBeVisible({ timeout: 60_000 })
}

/** Ticks Contract ending when it is not ticked, then closes the filters. */
async function ensureExpiring(p: Page): Promise<void> {
  await openFilters(p, 'market')
  const check = p.getByTestId('check-market-expiring'), count = p.getByTestId('market-count')
  await expect(p.locator('label:has([data-testid="check-market-expiring"])')).toContainText(en['market.expiring'])
  if (!(await check.isChecked())) {
    const before = await count.getAttribute('data-count')
    await check.tap()
    await expect(check).toBeChecked()
    await expect(count).not.toHaveAttribute('data-count', before!)
  }
  await expect(p.getByTestId('market-filters-count')).toHaveText('1')
  await closeFilters(p, 'market')
}

/** The visible back key of the Offer sheet, whichever tab is active. */
async function closeOffer(p: Page): Promise<void> {
  const sheet = p.getByTestId('offer-sheet')
  const back = sheet.locator('[data-testid="btn-fee-back"]:visible, [data-testid="btn-loan-back"]:visible, [data-testid="btn-terms-back"]:visible').first()
  await expect(back).toBeVisible()
  await back.tap()
  await expect(sheet).toHaveCount(0)
}

test.describe('the Contract ending filter and the Offer sheet on a clone in his last season', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, SEED)
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-3431: in the winter window the Contract ending filter lists clones at clubs in their last season, each row tagged, and his Offer sheet has Buy now, Free in summer and Loan tabs, at the phone and the MatePad', async () => {
    test.setTimeout(1_500_000)
    await toWinter(p)
    await toMarket(p)
    await ensureExpiring(p)
    const rows = p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]')
    const first = rows.first()
    await expect(first.getByTestId('expiring-mark')).toHaveText(en['market.expiring'])
    await expect(first.getByTestId('row-club')).toHaveCount(1)
    await atSizes(p, 'contract-ending-row', first.getByTestId('expiring-mark'), async () => {
      await expectNoSidewaysScroll(p)
      expect(await cut(first.getByTestId('expiring-mark'))).toBe('')
    })
    const count = Math.min(await rows.count(), 40)
    for (let i = 0; i < count; i++) {
      const row = rows.nth(i)
      if (!(await row.isVisible())) continue
      await row.scrollIntoViewIfNeeded()
      await expect(row.getByTestId('expiring-mark')).toHaveText(en['market.expiring'])
      await row.tap()
      const card = p.getByTestId('dialog-card')
      await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
      const offer = card.getByTestId('btn-card-offer')
      if (!(await offer.isVisible())) { await p.getByTestId('btn-card-close').tap(); continue }
      await offer.tap()
      const sheet = p.getByTestId('offer-sheet')
      await expect(sheet).toBeVisible()
      if (!(await sheet.getByTestId('tab-offer-free').isVisible())) {
        await closeOffer(p)
        await p.getByTestId('btn-card-close').tap()
        continue
      }
      await expect(sheet.locator('[role="tablist"]')).toBeVisible()
      await expect(sheet.getByTestId('tab-offer-transfer')).toHaveText(en['offer.tab.buy-now'])
      await expect(sheet.getByTestId('tab-offer-free')).toHaveText(en['offer.tab.free'])
      await expect(sheet.getByTestId('tab-offer-loan')).toHaveText(en['offer.tab.loan'])
      await atSizes(p, 'contract-ending-tabs', sheet.getByTestId('tab-offer-free'), async () => {
        await expectNoSidewaysScroll(p)
        await expect(sheet.getByTestId('tab-offer-transfer')).toBeVisible()
        await expect(sheet.getByTestId('tab-offer-free')).toBeVisible()
        await expect(sheet.getByTestId('tab-offer-loan')).toBeVisible()
      })
      await sheet.getByTestId('tab-offer-free').tap()
      const terms = p.getByTestId('terms-sheet')
      await expect(terms).toBeVisible()
      await expect(terms.getByTestId('terms-pre-contract')).toHaveText(en['terms.pre-contract'])
      await atSizes(p, 'contract-ending-free-tab', terms.getByTestId('terms-pre-contract'), async () => {
        await expectNoSidewaysScroll(p)
        expect(await cut(terms.getByTestId('terms-pre-contract'))).toBe('')
        expect(await cut(terms.getByTestId('btn-terms-offer'))).toBe('')
      })
      await closeOffer(p)
      await p.getByTestId('btn-card-close').tap()
      return
    }
    throw new Error('no clone in his last season with Buy now, Free in summer and Loan tabs among the first rows')
  })

  test('UI-3432: after the winter window the Contract ending filter still tags such a clone, and on a matchday after matchday 19 his Offer sheet is the Free in summer panel alone with no tab row, at the phone and the MatePad', async () => {
    test.setTimeout(1_500_000)
    const md = await toMatchdayAfterWinter(p)
    expect(md).toBeGreaterThan(WINTER_AFTER_MATCHDAY)
    await toMarket(p)
    await ensureExpiring(p)
    const rows = p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]')
    const first = rows.first()
    await expect(first.getByTestId('expiring-mark')).toHaveText(en['market.expiring'])
    const count = Math.min(await rows.count(), 40)
    for (let i = 0; i < count; i++) {
      const row = rows.nth(i)
      if (!(await row.isVisible())) continue
      await row.scrollIntoViewIfNeeded()
      await row.tap()
      const card = p.getByTestId('dialog-card')
      await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
      const offer = card.getByTestId('btn-card-offer')
      if (!(await offer.isVisible())) { await p.getByTestId('btn-card-close').tap(); continue }
      await offer.tap()
      const sheet = p.getByTestId('offer-sheet')
      await expect(sheet).toBeVisible()
      if (await sheet.locator('[role="tablist"]').count() || !(await p.getByTestId('terms-sheet').isVisible())) {
        await closeOffer(p)
        await p.getByTestId('btn-card-close').tap()
        continue
      }
      const terms = p.getByTestId('terms-sheet')
      await expect(terms.getByTestId('terms-pre-contract')).toHaveText(en['terms.pre-contract'])
      await expect(sheet.getByTestId('tab-offer-transfer')).toHaveCount(0)
      await expect(sheet.getByTestId('tab-offer-free')).toHaveCount(0)
      await expect(sheet.getByTestId('tab-offer-loan')).toHaveCount(0)
      await atSizes(p, 'contract-ending-free-only', terms.getByTestId('terms-pre-contract'), async () => {
        await expectNoSidewaysScroll(p)
        expect(await cut(terms.getByTestId('terms-pre-contract'))).toBe('')
        expect(await cut(terms.getByTestId('btn-terms-offer'))).toBe('')
      })
      await closeOffer(p)
      await p.getByTestId('btn-card-close').tap()
      return
    }
    throw new Error('no clone in his last season with the Free in summer panel alone among the first rows')
  })
})
