// UI-2660…UI-2666, WM-310: the asking price of a listed clone on the player card, the Squad and lineup rows, Market › Search and
// the bids on Home. One career on seed e2e-1 on the Android phone (360×780, DPR 3, touch): the user's eligible clone of median
// market value is listed, priced, changed, emptied and unlisted from his card; Save's validation and Cancel; an AI club's priced
// listed clone on Search and his card; a clone listed at 40% of his value draws a bid on the next window day whose card on Home and
// talks head show the asking price. The card shows Transfer status with the For sale and For loan boxes on one line, the Asking
// price line under it, and each row's For sale · asking mark on one line. UI-2664 checks the width, the field's touch heights and
// the bid card at the phone and the MatePad in landscape (1200×673); UI-2665 and UI-2666 check the one-line marks and the Transfer
// status and Asking price lines at both sizes; `G244_SHOTS=<folder>` saves each view as `<what>-<phone|landscape>.png` there.
import fs from 'node:fs'

import { expect, test, type Locator, type Page } from '@playwright/test'

import { WM39, ageOf, defaultAskingK, listingRefusal } from '../../packages/engine/src/index.ts'
import { en } from '../src/i18n/en.ts'
import { formatMoney } from '../src/i18n/t.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { answerDecisions, closeFilters, homeAfter, nextWindowDay, openFilters, openOwnSquad, toHome } from './flow.ts'
import { e2eCareer } from './one-sale.ts'
import { newChosenContext } from './context.ts'
import { resize, cut } from './layout.ts'

const SEED = 'e2e-1'
const SHOTS = process.env.G244_SHOTS
const TOUCH_MIN = 44
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
] as const
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))
const norm = (value: string): string => value.replace(/\s+/g, ' ').trim()

/** The user's eligible clone of median market value on summer-window day 1, as g17d-measure's --list-median picks him. */
function medianPick(seed: string): { cloneId: number; valueK: number; marketK: number; askingK: number } {
  const { s } = e2eCareer(seed)
  const w = s.world, user = w.userClubId!
  const squad = Object.values(w.clones)
    .filter((c) => c.clubId === user && ageOf(c, w.season) >= WM39.eligibleAge && listingRefusal(w, user, c) === null)
    .sort((a, b) => a.marketValueK - b.marketValueK || a.id - b.id)
  const pick = squad[(squad.length - 1) >> 1]
  return { cloneId: pick.id, valueK: pick.marketValueK, marketK: defaultAskingK(pick.marketValueK), askingK: Math.round(pick.marketValueK * 0.4) }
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

/** The card of the user's clone `cloneId` from his Squad, read at the career's version. */
async function openOwnCard(p: Page, cloneId: number): Promise<void> {
  await openOwnSquad(p)
  await p.getByTestId(`open-card-${cloneId}`).first().tap()
  await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
}

async function closeCard(p: Page): Promise<void> {
  await p.getByTestId('btn-card-close').tap()
  await expect(p.getByTestId('dialog-card')).toHaveCount(0)
}

/** The touch target (a label around a checkbox) is at least 44 × 44 px. */
async function expectTouch(el: Locator, where: string): Promise<void> {
  const r = await el.evaluate((e) => { const b = e.getBoundingClientRect(); return { w: b.width, h: b.height } })
  expect(Math.min(r.w, r.h), `${where} is at least 44 px`).toBeGreaterThanOrEqual(44)
}

/** A row's For sale mark with a price is one line of text, the words and the price sharing a top, and is not cut: it ends inside
 *  its row's cells, so no key of the row (Search's Buy and Loan) stands over the price. Soft, so one size's miss leaves the other's
 *  checks running. */
async function expectSaleMarkOneLine(mark: Locator, word: Locator, price: Locator, where: string): Promise<void> {
  const [w, pr, m] = [(await word.boundingBox())!, (await price.boundingBox())!, (await mark.boundingBox())!]
  expect.soft(Math.abs(w.y - pr.y), `${where}: the words and the price share one top`).toBeLessThanOrEqual(2)
  expect.soft(m.height, `${where}: the mark stays on one line`).toBeLessThan(w.height * 1.5)
  expect.soft(await cut(mark), `${where}: the mark is not cut`).toBe('')
  const room = await mark.evaluate((e) => {
    const cells = e.closest('.dt-cells')!.getBoundingClientRect()
    const keys = [...(e.closest('.dt-row')?.querySelectorAll(':scope > .dt-pick') ?? [])].map((k) => k.getBoundingClientRect().left)
    return Math.min(cells.right, ...keys)
  })
  expect.soft(m.x + m.width, `${where}: the mark (${Math.round(m.width)} px from x ${Math.round(m.x)}) ends before the row's keys or edge at x ${Math.round(room)}`)
    .toBeLessThanOrEqual(room + 1)
}

/** A card's Asking price line holds its label and price on one line, the label at the other fact labels' left. Soft, as above. */
async function expectAskingLine(card: Locator, where: string): Promise<void> {
  const line = card.getByTestId('card-asking-line')
  await expect(line).toBeVisible()
  const label = line.locator(':scope > *').first()
  const price = line.locator('[data-testid="card-asking"]').first()
  const valueLabel = card.getByTestId('card-value-line').locator(':scope > *').first()
  const [lb, fb, vb] = [(await label.boundingBox())!, (await price.boundingBox())!, (await valueLabel.boundingBox())!]
  expect.soft(Math.abs((lb.y + lb.height / 2) - (fb.y + fb.height / 2)), `${where}: the asking label and price on one line`).toBeLessThanOrEqual(6)
  expect.soft(fb.x, `${where}: the asking price right of its label`).toBeGreaterThanOrEqual(lb.x + lb.width - 1)
  expect.soft(Math.abs(lb.x - vb.x), `${where}: the asking label at the fact labels' left`).toBeLessThanOrEqual(1)
}

/** Waits until the search's list shows the rows read with `f` at the career's current version (as market.spec.ts reads it). */
async function showsFilter(p: Page, f: Record<string, unknown>): Promise<void> {
  const rows = p.getByTestId('market-list')
  await expect.poll(async () => ({
    current: await rows.getAttribute('data-current'),
    ...JSON.parse((await rows.getAttribute('data-filter')) || '{}') as Record<string, unknown>,
  })).toMatchObject({ current: 'true', ...f })
}

/** Market › Search with Transfer-listed ticked and its rows drawn. */
async function listedSearch(p: Page): Promise<void> {
  if (!(await p.getByTestId('screen-market').isVisible())) await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  await p.getByTestId('tab-market-search').tap()
  await expect(p.getByTestId('market-list').locator('.dt-row').first()).toBeVisible({ timeout: 30_000 })
  await openFilters(p, 'market')
  const check = p.getByTestId('check-market-listed')
  if (!(await check.isChecked())) {
    const before = await p.getByTestId('market-count').getAttribute('data-count')
    await check.tap()
    await expect(check).toBeChecked()
    await expect(p.getByTestId('market-count')).not.toHaveAttribute('data-count', before!)
  }
  await showsFilter(p, { listedOnly: true })
  // the filters stand in a sheet over the list; close it before the rows are read and tapped
  await closeFilters(p, 'market')
}

test.describe('the asking price of a listed clone, on the phone and the MatePad', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let pick: { cloneId: number; valueK: number; marketK: number; askingK: number }
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(600_000)
    pick = medianPick(SEED)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, SEED)
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-2660, UI-3430: Ticking For sale lists the user\'s median clone at once and opens the asking-price field holding his market value; Save sets and changes the price on the card and the Squad row, an emptied field leaves Save disabled, and unticking For sale clears it', async () => {
    test.setTimeout(300_000)
    const { cloneId, marketK } = pick
    await openOwnCard(p, cloneId)
    const list = p.getByTestId('btn-card-list')
    await expect(list).not.toBeChecked()
    await list.tap()
    await expect(list).toBeChecked()
    await expect(list).toHaveAttribute('data-listed', 'true')
    const form = p.getByTestId('card-price-form')
    await expect(form).toBeVisible()
    await expect(form.locator('label')).toHaveText(en['card.price'])
    const input = p.getByTestId('input-asking-price')
    await expect(input).toHaveValue(String(marketK / 1000))
    await expect(form).not.toContainText('No asking price')
    // while the form is open, "Asking price" stands once in the card's facts, and the keys read their step
    const factsText = (await p.getByTestId('card-facts').textContent()) ?? ''
    expect(factsText.split(en['card.asking']).length - 1, 'while the form is open, "Asking price" stands once in the card').toBe(1)
    const lessKey = p.getByTestId('btn-price-less'), moreKey = p.getByTestId('btn-price-more')
    const stepAttr = await moreKey.getAttribute('data-step')
    expect(stepAttr, 'data-step on the more key').not.toBeNull()
    expect(await lessKey.getAttribute('data-step'), 'data-step on the less key').toBe(stepAttr)
    const step = Number(stepAttr)
    expect(norm((await lessKey.textContent()) ?? ''), 'the less key reads its step').toBe(`−${formatMoney(step)}`)
    expect(norm((await moreKey.textContent()) ?? ''), 'the more key reads its step').toBe(`+${formatMoney(step)}`)
    expect(await lessKey.locator('svg.credits').count(), 'the less key holds the credits glyph').toBeGreaterThan(0)
    expect(await moreKey.locator('svg.credits').count(), 'the more key holds the credits glyph').toBeGreaterThan(0)
    const askingLine = p.getByTestId('card-asking-line')
    await expect(askingLine).toBeVisible()
    await expect(askingLine.locator(':scope > *').first()).toHaveText(en['card.asking'])
    await expect(askingLine.getByTestId('card-asking')).toHaveAttribute('data-k', String(marketK))
    await expect(askingLine.getByTestId('card-asking')).toHaveText(formatMoney(marketK))
    await expect(p.getByTestId('btn-card-price')).toHaveCount(0)
    const [tb, ab, fb] = [(await p.getByTestId('card-transfer').boundingBox())!, (await askingLine.boundingBox())!, (await form.boundingBox())!]
    expect(ab.y, 'the Asking price line stands right under Transfer status').toBeGreaterThanOrEqual(tb.y + tb.height - 1)
    expect(ab.y, 'the Asking price line stands right under Transfer status').toBeLessThanOrEqual(tb.y + tb.height + 8)
    expect(fb.y, 'the price form stands right under the Asking price line').toBeGreaterThanOrEqual(ab.y + ab.height - 1)
    expect(fb.y, 'the price form stands right under the Asking price line').toBeLessThanOrEqual(ab.y + ab.height + 12)
    await input.fill('0.3')
    await expect(form.getByTestId('card-price-sends')).toContainText(en['card.price-sends'].replace('{price}', '').trim())
    await p.getByTestId('btn-price-save').tap()
    await expect(form).toHaveCount(0)
    await expect(p.getByTestId('card-listed')).toHaveText(en['squad.listed'])
    await expect(askingLine.getByTestId('card-asking')).toHaveAttribute('data-k', '300')
    await expect(askingLine.getByTestId('card-asking')).toHaveText(formatMoney(300))
    await expect(askingLine).toContainText(en['card.asking'])
    await expect(askingLine.getByTestId('btn-card-price')).toHaveText(en['card.price-change'])
    await closeCard(p)
    const row = p.locator(`[data-testid="lineup-list"] li:has([data-testid="pick-${cloneId}"])`)
    const mark = row.getByTestId('listed-mark')
    await expect(mark).toHaveText(fill(en['squad.listed-asking'], { sale: en['squad.listed'], price: formatMoney(300) }))
    await expect(mark.getByTestId('listed-tag')).toHaveText(en['squad.listed'])
    await expect(mark.getByTestId('listed-asking')).toHaveAttribute('data-k', '300')
    await expect(mark.getByTestId('listed-asking')).toHaveText(formatMoney(300))
    // Change price, 450, Save
    await p.getByTestId(`open-card-${cloneId}`).first().tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    await p.getByTestId('btn-card-price').tap()
    await expect(p.getByTestId('card-price-form')).toBeVisible()
    await expect(p.getByTestId('input-asking-price')).toHaveValue('0.3')
    // UI-3430: typed with a comma and with a point, the amount is the same and shows the game's mark
    for (const typed of ['0,45', '0.45']) {
      await p.getByTestId('input-asking-price').fill('')
      await p.getByTestId('input-asking-price').pressSequentially(typed)
      await expect(p.getByTestId('input-asking-price')).toHaveValue('0.45')
      await expect(p.getByTestId('card-price-sends')).toHaveAttribute('data-k', '450')
    }
    await p.getByTestId('btn-price-save').tap()
    await expect(p.getByTestId('card-price-form')).toHaveCount(0)
    await expect(askingLine.getByTestId('card-asking')).toHaveAttribute('data-k', '450')
    await expect(askingLine.getByTestId('card-asking')).toHaveText(formatMoney(450))
    await closeCard(p)
    await expect(mark).toHaveText(fill(en['squad.listed-asking'], { sale: en['squad.listed'], price: formatMoney(450) }))
    await expect(mark.getByTestId('listed-asking')).toHaveAttribute('data-k', '450')
    // Change price, the field emptied: Save is disabled and no "No asking price" text shows; Cancel keeps the price
    await p.getByTestId(`open-card-${cloneId}`).first().tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    await p.getByTestId('btn-card-price').tap()
    await expect(p.getByTestId('input-asking-price')).toHaveValue('0.45')
    await p.getByTestId('input-asking-price').fill('')
    await expect(p.getByTestId('card-price-form')).not.toContainText('No asking price')
    await expect(p.getByTestId('card-price-sends')).toHaveCount(0)
    await expect(p.getByTestId('btn-price-save')).toBeDisabled()
    await p.getByTestId('btn-price-cancel').tap()
    await expect(p.getByTestId('card-price-form')).toHaveCount(0)
    await expect(askingLine.getByTestId('card-asking')).toHaveAttribute('data-k', '450')
    // Untick For sale: neither the Asking price line nor the field, and no For sale mark on his row
    await p.getByTestId('btn-card-list').tap()
    await expect(p.getByTestId('btn-card-list')).not.toBeChecked()
    await expect(p.getByTestId('card-listed')).toHaveCount(0)
    await expect(p.getByTestId('card-asking')).toHaveCount(0)
    await expect(p.getByTestId('card-asking-line')).toHaveCount(0)
    await expect(p.getByTestId('card-price-form')).toHaveCount(0)
    await expect(p.getByTestId('btn-card-price')).toHaveCount(0)
    await closeCard(p)
    await expect(row.getByTestId('listed-mark')).toHaveCount(0)
    await expect(row.getByTestId('listed-tag')).toHaveCount(0)
    await expect(row.getByTestId('listed-asking')).toHaveCount(0)
  })

  test('UI-2661: the asking-price field opens holding his market value; Cancel right after ticking leaves him for sale at his market value on the card and the Squad row; the emptied field and 0, 0.0025 and 1000.001 leave Save disabled and 0.25 enables it; Change opens it again with his price', async () => {
    test.setTimeout(300_000)
    const { cloneId, marketK } = pick
    await openOwnCard(p, cloneId)
    const list = p.getByTestId('btn-card-list')
    await expect(list).not.toBeChecked()
    await list.tap()
    await expect(list).toBeChecked()
    const form = p.getByTestId('card-price-form')
    await expect(form).toBeVisible()
    const input = p.getByTestId('input-asking-price')
    await expect(input).toHaveValue(String(marketK / 1000))
    await p.getByTestId('btn-price-cancel').tap()
    await expect(form).toHaveCount(0)
    await expect(p.getByTestId('card-listed')).toHaveText(en['squad.listed'])
    const askingLine = p.getByTestId('card-asking-line')
    await expect(askingLine).toBeVisible()
    await expect(askingLine.getByTestId('card-asking')).toHaveAttribute('data-k', String(marketK))
    await expect(askingLine.getByTestId('card-asking')).toHaveText(formatMoney(marketK))
    const priceKey = askingLine.getByTestId('btn-card-price')
    await expect(priceKey).toHaveText(en['card.price-change'])
    await closeCard(p)
    const row = p.locator(`[data-testid="lineup-list"] li:has([data-testid="pick-${cloneId}"])`)
    const mark = row.getByTestId('listed-mark')
    await expect(mark).toHaveText(fill(en['squad.listed-asking'], { sale: en['squad.listed'], price: formatMoney(marketK) }))
    await expect(mark.getByTestId('listed-asking')).toHaveAttribute('data-k', String(marketK))
    // Change opens the field again with his price
    await p.getByTestId(`open-card-${cloneId}`).first().tap()
    await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
    await p.getByTestId('btn-card-price').tap()
    await expect(form).toBeVisible()
    const changed = p.getByTestId('input-asking-price')
    await expect(changed).toHaveValue(String(marketK / 1000))
    const save = p.getByTestId('btn-price-save')
    await changed.fill('')
    await expect(save, 'the emptied field leaves Save disabled').toBeDisabled()
    await expect(form).not.toContainText('No asking price')
    for (const v of ['0', '0.0025', '1000.001']) {
      await changed.fill(v)
      await expect(save, `${v} leaves Save disabled`).toBeDisabled()
    }
    await changed.fill('0.25')
    await expect(save).toBeEnabled()
    await p.getByTestId('btn-price-cancel').tap()
    await expect(form).toHaveCount(0)
    await expect(askingLine.getByTestId('card-asking')).toHaveAttribute('data-k', String(marketK))
    await closeCard(p)
  })

  test('UI-2662: an AI club\'s priced listed clone shows For sale · asking with his price on the Search row and on his card, with no box, no price field and no price key', async () => {
    test.setTimeout(300_000)
    await listedSearch(p)
    const row = p.getByTestId('market-list').locator('li:has([data-testid="row-club"]):has([data-testid="row-asking"])').first()
    await expect(row).toBeVisible({ timeout: 30_000 })
    await expect(row.getByTestId('row-listed')).toHaveText(en['squad.listed'])
    const asking = row.getByTestId('row-asking')
    await expect(asking).toBeVisible()
    const k = (await asking.getAttribute('data-k'))!
    expect(Number(k)).toBeGreaterThan(0)
    await expect(asking).toHaveText(formatMoney(Number(k)))
    await expect(row.getByTestId('row-sale-mark')).toHaveText(fill(en['squad.listed-asking'], { sale: en['squad.listed'], price: formatMoney(Number(k)) }))
    await row.locator('[data-testid^="row-clone-"]').tap()
    const card = p.getByTestId('dialog-card')
    await expect(card).toHaveAttribute('data-current', 'true')
    const transferLine = card.getByTestId('card-transfer-line')
    await expect(transferLine).toBeVisible()
    await expect(transferLine.locator(':scope > *').first()).toHaveText(en['card.transfer-status'])
    await expect(transferLine.getByTestId('card-listed')).toHaveText(en['card.listed'])
    const askingLine = card.getByTestId('card-asking-line')
    await expect(askingLine).toBeVisible()
    await expect(askingLine.locator(':scope > *').first()).toHaveText(en['card.asking'])
    await expect(askingLine.getByTestId('card-asking')).toHaveAttribute('data-k', k)
    await expect(askingLine.getByTestId('card-asking')).toHaveText(formatMoney(Number(k)))
    const [tb, ab] = [(await transferLine.boundingBox())!, (await askingLine.boundingBox())!]
    expect(Math.abs(ab.y - (tb.y + tb.height)), 'the Asking price line stands right under Transfer status').toBeLessThanOrEqual(1)
    await expect(card.locator('input[type="checkbox"]')).toHaveCount(0)
    await expect(card.getByTestId('card-price-form')).toHaveCount(0)
    await expect(card.getByTestId('input-asking-price')).toHaveCount(0)
    await expect(card.getByTestId('btn-card-price')).toHaveCount(0)
    await closeCard(p)
  })

  test('UI-2667: the Offer sheet\'s fee starts at a listed clone\'s asking price', async () => {
    test.setTimeout(300_000)
    if (!(await p.getByTestId('market-list').isVisible())) await listedSearch(p)
    await closeFilters(p, 'market')
    const rows = p.getByTestId('market-list').locator('li:has([data-testid="row-club"]):has([data-testid="row-asking"])')
    await expect(rows.first()).toBeVisible({ timeout: 30_000 })
    const pickRow = () => rows.evaluateAll((lis) => {
      for (const li of lis) {
        const asking = li.querySelector('[data-testid="row-asking"]')?.getAttribute('data-k')
        const value = li.querySelector('[data-testid="row-value"]')?.getAttribute('data-k')
          ?? li.querySelector('[data-testid^="row-clone-"]')?.getAttribute('data-value')
        if (asking == null || value == null || Number(asking) >= Number(value)) continue
        const id = li.querySelector('[data-testid^="row-clone-"]')!.getAttribute('data-testid')!.replace('row-clone-', '')
        return { id, askingK: Number(asking) }
      }
      return null
    })
    let target = await pickRow()
    for (let n = 0; n < 15 && !target && await p.getByTestId('btn-market-more').isVisible(); n++) {
      const before = await rows.count()
      await p.getByTestId('btn-market-more').tap()
      await expect.poll(async () => rows.count(), { timeout: 10_000 }).toBeGreaterThan(before)
      target = await pickRow()
    }
    expect(target, 'a listed clone of another club asking under his market value').not.toBeNull()
    const { id, askingK } = target!
    await p.getByTestId(`btn-market-offer-${id}`).tap()
    const sheet = p.getByTestId('offer-sheet')
    await expect(sheet).toBeVisible()
    await expect(sheet.getByTestId('tab-offer-transfer')).toHaveAttribute('aria-selected', 'true')
    await expect(sheet.getByTestId('input-fee')).toHaveValue(String(askingK / 1000), { timeout: 10_000 })
    await sheet.getByTestId('btn-fee-back').tap()
    await expect(sheet).toHaveCount(0)
  })

  test('UI-3120: the Offer sheet names the clone\'s club in its heading on the Transfer tab and on the Loan tab, as a first offer, at the phone and the MatePad', async () => {
    test.setTimeout(300_000)
    try {
      for (const s of SIZES) {
        await resize(p, s.size)
        if (!(await p.getByTestId('market-list').isVisible())) await listedSearch(p)
        await closeFilters(p, 'market')
        const row = p.getByTestId('market-list').locator('li:has([data-testid="row-club"])').first()
        await expect(row).toBeVisible({ timeout: 30_000 })
        const club = (await row.getByTestId('row-club').innerText()).trim()
        const id = (await row.locator('[data-testid^="row-clone-"]').getAttribute('data-testid'))!.replace('row-clone-', '')
        await row.getByTestId(`btn-market-offer-${id}`).tap()
        const sheet = p.getByTestId('offer-sheet')
        await expect(sheet).toBeVisible()
        await expect(sheet.getByTestId('tab-offer-transfer')).toHaveAttribute('aria-selected', 'true')
        await expect(sheet.locator('#fee-title'), `${s.tag}: Transfer heading names the club`).toContainText(` from ${club}`)
        await sheet.getByTestId('tab-offer-loan').tap()
        await expect(sheet.locator('#loan-title'), `${s.tag}: Loan heading names the club`).toContainText(` from ${club}`)
        await sheet.getByTestId('btn-loan-back').tap()
        await expect(sheet).toHaveCount(0)
      }
    } finally {
      await resize(p, PHONE.viewport)
    }
  })

  test('UI-2663: a clone listed at 40% of his value draws a bid in the summer window; the bid card shows the asking price above every bid, and Negotiate\'s head shows the price beside the Listed tag', async () => {
    test.setTimeout(600_000)
    const { cloneId, askingK } = pick
    await openOwnCard(p, cloneId)
    const list = p.getByTestId('btn-card-list')
    if (!(await list.isChecked())) await list.tap()
    else await p.getByTestId('btn-card-price').tap()
    const form = p.getByTestId('card-price-form')
    await expect(form).toBeVisible()
    await p.getByTestId('input-asking-price').fill(String(askingK / 1000))
    await p.getByTestId('btn-price-save').tap()
    await expect(form).toHaveCount(0)
    await expect(p.getByTestId('card-listed')).toHaveText(en['squad.listed'])
    await expect(p.getByTestId('card-asking-line').getByTestId('card-asking')).toHaveAttribute('data-k', String(askingK))
    await closeCard(p)
    const decision = p.locator(`[data-testid="decision"][data-clone="${cloneId}"]`)
    let found = false
    for (let d = 0; d < 20 && !found; d++) {
      await nextDay(p)
      await p.getByTestId('tab-home').tap()
      await homeAfter(p, 60_000)
      found = (await decision.count()) > 0
    }
    expect(found, 'a bid for the listed clone within the summer window').toBe(true)
    await expect(p.getByTestId('home-phase')).toContainText(en['phase.summer-window'].split('{day}')[0].trim())
    const card = decision.first()
    await card.scrollIntoViewIfNeeded()
    await expect(card.getByTestId('deal-status')).toHaveText(`${en['card.transfer-status']}: ${en['squad.listed']}`)
    const asking = card.getByTestId('deal-asking')
    await expect(asking).toHaveAttribute('data-k', String(askingK))
    await expect(asking).toContainText(en['deal.asking'].replace('{price}', '').trim())
    await expect(asking).toContainText(formatMoney(askingK))
    const bidRows = card.locator('[data-testid="bid-row"]')
    const fees = (await bidRows.count()) > 0
      ? await bidRows.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-k'))))
      : [Number(await card.getByTestId('deal-theirs').getAttribute('data-k'))]
    expect(fees.length).toBeGreaterThan(0)
    for (const fee of fees) expect(fee, `bid ${fee} below asking ${askingK}`).toBeLessThan(askingK)
    const negId = (await card.locator('[data-testid^="btn-negotiate-n-"]').first().getAttribute('data-testid'))!.replace('btn-negotiate-n-', '')
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-negotiations').tap()
    await p.getByTestId(`btn-negotiate-${negId}`).tap()
    const dialog = p.getByTestId('negotiation-dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog.getByTestId('fee-listed')).toHaveText(en['card.listed'])
    const feeAsking = dialog.getByTestId('fee-asking')
    await expect(feeAsking).toHaveAttribute('data-k', String(askingK))
    await expect(feeAsking).toHaveText(formatMoney(askingK))
    await expect(dialog.locator('p:has([data-testid="fee-listed"])').getByTestId('fee-asking')).toBeVisible()
    await p.getByTestId('btn-fee-back').tap()
    await expect(dialog).toHaveCount(0)
  })

  test('UI-2664: the price field, the priced card, the Squad row, a Search row and the bid card fit the phone and the MatePad in landscape, the field\'s input and keys are 44 px tall, and G244_SHOTS saves each view', async () => {
    test.setTimeout(600_000)
    const { cloneId, askingK } = pick
    const shot = async (name: string, tag: string) => {
      if (!SHOTS) return
      fs.mkdirSync(SHOTS, { recursive: true })
      await p.screenshot({ path: `${SHOTS}/${name}-${tag}.png` })
    }
    const noScroll = async (what: string) => {
      const sideways = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(sideways, `${what}: no horizontal scroll`).toBeLessThanOrEqual(0)
    }
    const within = async (loc: Locator, width: number, what: string) => {
      const b = (await loc.boundingBox())!
      expect(b.x, `${what}: left`).toBeGreaterThanOrEqual(-0.5)
      expect(b.x + b.width, `${what}: right`).toBeLessThanOrEqual(width + 0.5)
    }
    try {
      for (const s of SIZES) {
        await resize(p, s.size)
        // the card's price field open
        await openOwnCard(p, cloneId)
        await expect(p.getByTestId('card-listed')).toHaveText(en['squad.listed'])
        await expect(p.getByTestId('card-asking')).toHaveAttribute('data-k', String(askingK))
        await p.getByTestId('btn-card-price').tap()
        const form = p.getByTestId('card-price-form')
        await expect(form).toBeVisible()
        await expect(p.getByTestId('input-asking-price')).toHaveValue(String(askingK / 1000))
        await noScroll(`${s.tag} price form`)
        await within(form, s.size.width, `${s.tag} price form`)
        // the value line, the transfer boxes, the asking line and Save, in view between the card's head and its foot
        const valueLine = p.getByTestId('card-value-line')
        const askingLine = p.getByTestId('card-asking-line')
        await expect(valueLine).toContainText(en['card.value'])
        await expect(askingLine).toContainText(en['card.asking'])
        await expect(askingLine.getByTestId('card-asking')).toHaveAttribute('data-k', String(askingK))
        await expect.poll(async () => {
          const [head, foot] = [(await p.locator('.card-pop-head').boundingBox())!, (await p.getByTestId('card-actions').boundingBox())!]
          const boxes = await Promise.all(['card-value-line', 'card-transfer-boxes', 'card-asking-line', 'btn-price-save']
            .map((id) => p.getByTestId(id).boundingBox()))
          return boxes.every((b) => b !== null && b.y >= head.y + head.height - 0.5 && b.y + b.height <= foot.y + 0.5)
        }, { message: `${s.tag}: the value line, the transfer boxes, the asking line and Save are in view between the card's head and its foot` }).toBe(true)
        for (const id of ['input-asking-price', 'btn-price-less', 'btn-price-more', 'btn-price-save', 'btn-price-cancel']) {
          const b = (await p.getByTestId(id).boundingBox())!
          expect(b.height, `${s.tag}: ${id} is ${TOUCH_MIN} px tall or more`).toBeGreaterThanOrEqual(TOUCH_MIN)
        }
        await shot('price-form', s.tag)
        // the card of a priced listed clone
        await p.getByTestId('btn-price-cancel').tap()
        await expect(form).toHaveCount(0)
        await expect(p.getByTestId('card-listed')).toBeVisible()
        await expect(p.getByTestId('card-asking')).toBeVisible()
        await noScroll(`${s.tag} listed card`)
        await within(p.getByTestId('dialog-card'), s.size.width, `${s.tag} listed card`)
        await shot('listed-card', s.tag)
        await closeCard(p)
        // his Squad row
        const row = p.locator(`[data-testid="lineup-list"] li:has([data-testid="pick-${cloneId}"])`)
        await expect(row.getByTestId('listed-tag')).toHaveText(en['squad.listed'])
        await expect(row.getByTestId('listed-asking')).toHaveAttribute('data-k', String(askingK))
        await row.scrollIntoViewIfNeeded()
        await noScroll(`${s.tag} squad row`)
        await within(row, s.size.width, `${s.tag} squad row`)
        await shot('squad-row', s.tag)
        // an AI club's priced clone on Search
        await listedSearch(p)
        const srow = p.getByTestId('market-list').locator('li:has([data-testid="row-club"]):has([data-testid="row-asking"])').first()
        await expect(srow).toBeVisible({ timeout: 30_000 })
        await srow.scrollIntoViewIfNeeded()
        await noScroll(`${s.tag} search row`)
        await within(srow, s.size.width, `${s.tag} search row`)
        await shot('search-row', s.tag)
        // the bid card on Home
        await p.getByTestId('tab-home').tap()
        const decision = p.locator(`[data-testid="decision"][data-clone="${cloneId}"]`).first()
        await expect(decision).toBeVisible({ timeout: 60_000 })
        await decision.scrollIntoViewIfNeeded()
        await noScroll(`${s.tag} bid card`)
        await within(decision, s.size.width, `${s.tag} bid card`)
        await shot('bid-card', s.tag)
      }
    } finally {
      await resize(p, PHONE.viewport)
    }
  })

  test('UI-2665: a listed clone\'s For sale · asking mark and his card\'s Asking price line stay on one line at the phone and the MatePad', async () => {
    test.setTimeout(600_000)
    const { cloneId, askingK } = pick
    const shot = async (name: string, tag: string) => {
      if (!SHOTS) return
      fs.mkdirSync(SHOTS, { recursive: true })
      await p.screenshot({ path: `${SHOTS}/${name}-${tag}.png` })
    }
    try {
      for (const s of SIZES) {
        await resize(p, s.size)
        await openOwnSquad(p)
        const row = p.locator(`[data-testid="lineup-list"] li:has([data-testid="pick-${cloneId}"])`)
        await row.scrollIntoViewIfNeeded()
        const mark = row.getByTestId('listed-mark')
        await expect(mark).toBeVisible()
        await expect(mark).toHaveText(fill(en['squad.listed-asking'], { sale: en['squad.listed'], price: formatMoney(askingK) }))
        await expectSaleMarkOneLine(mark, row.getByTestId('listed-tag'), row.getByTestId('listed-asking'), `${s.tag} Squad row`)
        await shot('asking-row', s.tag)
        await p.getByTestId(`open-card-${cloneId}`).first().tap()
        const card = p.getByTestId('dialog-card')
        await expect(card).toHaveAttribute('data-current', 'true')
        await expect(card.getByTestId('card-transfer-label')).toHaveText(en['card.transfer-status'])
        await expect(card.getByTestId('btn-card-list')).toBeChecked()
        await expect(card.getByTestId('btn-card-loan-list')).not.toBeChecked()
        await expect(card.getByTestId('card-asking-line').getByTestId('card-asking')).toHaveAttribute('data-k', String(askingK))
        await expectAskingLine(card, `${s.tag} user card`)
        await shot('asking-card', s.tag)
        await closeCard(p)
        await listedSearch(p)
        const srow = p.getByTestId('market-list').locator('li:has([data-testid="row-club"]):has([data-testid="row-asking"])').first()
        await expect(srow).toBeVisible({ timeout: 30_000 })
        await srow.scrollIntoViewIfNeeded()
        const k = (await srow.getByTestId('row-asking').getAttribute('data-k'))!
        const smark = srow.getByTestId('row-sale-mark')
        await expect(smark).toHaveText(fill(en['squad.listed-asking'], { sale: en['squad.listed'], price: formatMoney(Number(k)) }))
        await expectSaleMarkOneLine(smark, srow.getByTestId('row-listed'), srow.getByTestId('row-asking'), `${s.tag} Search row`)
        await shot('asking-search', s.tag)
        await srow.locator('[data-testid^="row-clone-"]').tap()
        const aiCard = p.getByTestId('dialog-card')
        await expect(aiCard).toHaveAttribute('data-current', 'true')
        await expect(aiCard.getByTestId('card-asking-line').getByTestId('card-asking')).toHaveAttribute('data-k', k)
        await expectAskingLine(aiCard, `${s.tag} AI card`)
        await shot('asking-ai-card', s.tag)
        await closeCard(p)
      }
    } finally {
      await resize(p, PHONE.viewport)
    }
  })

  test('UI-2666: the user\'s card shows Transfer status with For sale and For loan boxes on one line under it, and another club\'s unlisted clone reads Not listed with no box', async () => {
    test.setTimeout(600_000)
    const { cloneId, askingK } = pick
    const shot = async (name: string, tag: string) => {
      if (!SHOTS) return
      fs.mkdirSync(SHOTS, { recursive: true })
      await p.screenshot({ path: `${SHOTS}/${name}-${tag}.png` })
    }
    try {
      for (const s of SIZES) {
        await resize(p, s.size)
        await openOwnCard(p, cloneId)
        const dialog = p.getByTestId('dialog-card')
        const transfer = dialog.getByTestId('card-transfer')
        await expect(transfer).toBeVisible()
        const label = dialog.getByTestId('card-transfer-label')
        await expect(label).toHaveText(en['card.transfer-status'])
        const boxes = dialog.getByTestId('card-transfer-boxes')
        await expect(boxes).toBeVisible()
        const valueLabel = dialog.getByTestId('card-value-line').locator(':scope > *').first()
        const [lb, vb, bb, tb] = [(await label.boundingBox())!, (await valueLabel.boundingBox())!, (await boxes.boundingBox())!, (await transfer.boundingBox())!]
        expect(Math.abs(lb.x - vb.x), `${s.tag}: Transfer status at the other fact labels' left`).toBeLessThanOrEqual(1)
        expect(lb.y, `${s.tag}: Transfer status under Market value`).toBeGreaterThanOrEqual(vb.y + vb.height - 1)
        expect(lb.y + lb.height, `${s.tag}: Transfer status above the boxes' line`).toBeLessThanOrEqual(bb.y + 1)
        const saleRow = dialog.getByTestId('card-sale-row')
        const loanRow = dialog.getByTestId('card-loan-row')
        await expect(saleRow).toBeVisible()
        await expect(loanRow).toBeVisible()
        const [sb, lob] = [(await saleRow.boundingBox())!, (await loanRow.boundingBox())!]
        for (const [row, name] of [[sb, 'For sale'], [lob, 'For loan']] as const) {
          expect(row.x, `${s.tag}: ${name} inside the boxes' line`).toBeGreaterThanOrEqual(bb.x - 1)
          expect(row.x + row.width, `${s.tag}: ${name} inside the boxes' line`).toBeLessThanOrEqual(bb.x + bb.width + 1)
          expect(row.y, `${s.tag}: ${name} inside the boxes' line`).toBeGreaterThanOrEqual(bb.y - 1)
          expect(row.y + row.height, `${s.tag}: ${name} inside the boxes' line`).toBeLessThanOrEqual(bb.y + bb.height + 1)
        }
        expect(Math.abs(sb.y - lob.y), `${s.tag}: For sale and For loan share one top`).toBeLessThanOrEqual(1)
        expect(sb.x, `${s.tag}: For sale left of For loan`).toBeLessThan(lob.x)
        await expectTouch(saleRow, `${s.tag}: For sale row`)
        await expectTouch(loanRow, `${s.tag}: For loan row`)
        for (const [row, boxId, name] of [[saleRow, 'btn-card-list', 'For sale'], [loanRow, 'btn-card-loan-list', 'For loan']] as const) {
          const [wb, bxb] = [(await row.locator(':scope > *').first().boundingBox())!, (await row.getByTestId(boxId).boundingBox())!]
          expect(wb.x, `${s.tag}: the ${name} word is left of its box`).toBeLessThan(bxb.x)
          expect(wb.x + wb.width, `${s.tag}: the ${name} word ends left of its box`).toBeLessThanOrEqual(bxb.x + 1)
          expect(await cut(row), `${s.tag}: the ${name} row shows whole`).toBe('')
        }
        await expect(dialog.getByTestId('btn-card-list')).toBeChecked()
        await expect(dialog.getByTestId('btn-card-loan-list')).not.toBeChecked()
        const askingLine = dialog.getByTestId('card-asking-line')
        await expect(askingLine).toBeVisible()
        const ab = (await askingLine.boundingBox())!
        expect(ab.y, `${s.tag}: the Asking price line right under Transfer status`).toBeGreaterThanOrEqual(tb.y + tb.height - 1)
        expect(ab.y, `${s.tag}: the Asking price line right under Transfer status`).toBeLessThanOrEqual(tb.y + tb.height + 8)
        await shot('transfer-status', s.tag)
        // untick For sale: no Asking price line and no price form; tick it again and set the price back for later tests
        await dialog.getByTestId('btn-card-list').tap()
        await expect(dialog.getByTestId('btn-card-list')).not.toBeChecked()
        await expect(dialog.getByTestId('card-asking-line')).toHaveCount(0)
        await expect(dialog.getByTestId('card-price-form')).toHaveCount(0)
        await dialog.getByTestId('btn-card-list').tap()
        await expect(dialog.getByTestId('btn-card-list')).toBeChecked()
        const form = dialog.getByTestId('card-price-form')
        await expect(form).toBeVisible()
        // the days played since the pick was made move his market value: the field opens on today's
        const todayK = Number(await dialog.getByTestId('card-value').getAttribute('data-k'))
        await expect(dialog.getByTestId('input-asking-price')).toHaveValue(String(defaultAskingK(todayK) / 1000))
        await dialog.getByTestId('input-asking-price').fill(String(askingK / 1000))
        await dialog.getByTestId('btn-price-save').tap()
        await expect(form).toHaveCount(0)
        await expect(dialog.getByTestId('card-asking-line').getByTestId('card-asking')).toHaveAttribute('data-k', String(askingK))
        await closeCard(p)
        // Market › Search with every Transfer status filter off: another club's unlisted clone
        if (!(await p.getByTestId('screen-market').isVisible())) await p.getByTestId('tab-market').tap()
        await expect(p.getByTestId('screen-market')).toBeVisible()
        await p.getByTestId('tab-market-search').tap()
        await expect(p.getByTestId('market-list').locator('.dt-row').first()).toBeVisible({ timeout: 30_000 })
        await openFilters(p, 'market')
        for (const id of ['check-market-listed', 'check-market-loan', 'check-market-expiring', 'check-market-free']) {
          const check = p.getByTestId(id)
          if (await check.isChecked()) await check.tap()
          await expect(check).not.toBeChecked()
        }
        await showsFilter(p, { listedOnly: false, loanOnly: false, freeOnly: false, expiringOnly: false })
        // the filters' sheet stands over the list; close it before a row is tapped
        await closeFilters(p, 'market')
        const list = p.getByTestId('market-list')
        await expect.poll(async () => list.locator('li:has([data-testid="row-club"])').count(), { timeout: 60_000 }).toBeGreaterThan(0)
        const row = list.locator('li:has([data-testid="row-club"]):not(:has([data-testid="row-listed"])):not(:has([data-testid="row-loan-listed"])):not(:has([data-testid="row-not-for-sale"]))').first()
        await expect(row).toBeVisible({ timeout: 30_000 })
        await row.locator('[data-testid^="row-clone-"]').tap()
        const aiCard = p.getByTestId('dialog-card')
        await expect(aiCard).toHaveAttribute('data-current', 'true')
        const transferLine = aiCard.getByTestId('card-transfer-line')
        await expect(transferLine).toBeVisible()
        const lineLabel = transferLine.locator(':scope > *').first()
        const lineWords = transferLine.locator(':scope > *').nth(1)
        await expect(lineLabel).toHaveText(en['card.transfer-status'])
        await expect(transferLine.getByTestId('card-not-listed')).toHaveText(en['card.not-listed'])
        const [ll, lw] = [(await lineLabel.boundingBox())!, (await lineWords.boundingBox())!]
        expect(Math.abs((ll.y + ll.height / 2) - (lw.y + lw.height / 2)), `${s.tag}: Transfer status label and words on one line`).toBeLessThanOrEqual(6)
        await expect(aiCard.locator('input[type="checkbox"]')).toHaveCount(0)
        await expect(aiCard.getByTestId('card-asking-line')).toHaveCount(0)
        await shot('transfer-status-ai', s.tag)
        await closeCard(p)
        // put the filters back as later tests expect
        await openFilters(p, 'market')
        const listed = p.getByTestId('check-market-listed')
        if (!(await listed.isChecked())) await listed.tap()
        await expect(listed).toBeChecked()
        await showsFilter(p, { listedOnly: true, loanOnly: false, freeOnly: false, expiringOnly: false })
        await closeFilters(p, 'market')
      }
    } finally {
      await resize(p, PHONE.viewport)
    }
  })
})
