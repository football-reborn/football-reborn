// UI-3350…UI-3355, WM-95: the Not for sale box on the user's own player card, beside For sale and For loan, its note and the mark
// on his lineup row; then an AI club's marked clone in Market ▸ Search, on his card and offer sheet, and a bid at his market value
// refused the next day with no amount shown. One career on seed e2e-1 at summer-window day 1: the user's eligible clone of median
// market value is marked, lent, listed, unmarked and unlisted from his card; the boxes are checked at the phone (360×780), the
// MatePad in portrait (789×1084) and in landscape (1200×673); `G321_SHOTS=<folder>` saves each view as
// `<screen>-<phone|portrait|landscape>.png`.
import fs from 'node:fs'

import { expect, test, type Locator, type Page } from '@playwright/test'

import { WM39, ageOf, committedK, defaultAskingK, listingRefusal, managersOf, marketDay, notForSaleFloorK } from '../../packages/engine/src/index.ts'
import { en } from '../src/i18n/en.ts'
import { formatCredits } from '../src/i18n/t.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { closeFilters, fillFee, nextWindowDay, openEnded, openFilters, openOwnSquad, toTransfer, toHome } from './flow.ts'
import { e2eCareer } from './one-sale.ts'
import { newChosenContext } from './context.ts'
import { resize, cut } from './layout.ts'

const SEED = 'e2e-1'
const SHOTS = process.env.G321_SHOTS
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
] as const
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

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

interface MarkedPick { cloneId: number; unmarkedId: number; position: string; age: number; marketK: number; floorK: number }

/** The cheapest marked clone of an AI club the user can pay on summer-window day 1, and an unmarked clone of his position and age. */
function markedPick(seed: string): MarkedPick {
  const { s } = e2eCareer(seed)
  const w = s.world, user = w.userClubId!
  const day = marketDay(w, s.derived, false, managersOf(w, s.pack), s.exPlayers)
  const budget = w.clubs[user].finance.budgetK - committedK(w, user)
  const pick = Object.values(w.clones)
    .filter((c) => c.clubId !== null && c.clubId !== user && day.marked(c))
    .sort((a, b) => a.marketValueK - b.marketValueK || a.id - b.id)
    .find((c) => c.marketValueK <= budget)
  if (!pick) throw new Error(`seed ${seed}: no affordable marked clone of an AI club`)
  const age = ageOf(pick, w.season)
  const unmarked = Object.values(w.clones)
    .filter((c) => c.clubId !== null && c.clubId !== user && c.mainPosition === pick.mainPosition && ageOf(c, w.season) === age && !day.marked(c))
    .sort((a, b) => a.id - b.id)
    .at(0)
  if (!unmarked) throw new Error(`seed ${seed}: no unmarked clone of ${pick.mainPosition} age ${age}`)
  return { cloneId: pick.id, unmarkedId: unmarked.id, position: pick.mainPosition, age, marketK: pick.marketValueK, floorK: notForSaleFloorK(pick.marketValueK) }
}

/** The card of the user's clone `cloneId` from his Squad, read at the career's version. */
async function openOwnCard(p: Page, cloneId: number): Promise<void> {
  await openOwnSquad(p)
  const open = p.getByTestId(`open-card-${cloneId}`).first()
  await open.scrollIntoViewIfNeeded()
  await open.tap()
  await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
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

interface Rect { x: number; y: number; width: number; height: number }

async function rectOf(el: Locator, where: string): Promise<Rect> {
  const b = await el.boundingBox()
  expect(b, `${where}: has a box`).not.toBeNull()
  return b!
}

const overlaps = (a: Rect, b: Rect): boolean =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 &&
  Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1

async function shot(p: Page, name: string, tag: string): Promise<void> {
  if (!SHOTS) return
  fs.mkdirSync(SHOTS, { recursive: true })
  await p.screenshot({ path: `${SHOTS}/${name}-${tag}.png` })
}

/** The three transfer boxes: whole, inside the card, each touch target at least 44 px, none overlapping, For sale left of
 * For loan on one line. Returns their rects. */
async function expectBoxes(dialog: Locator, tag: string): Promise<{ sale: Rect; loan: Rect; nfs: Rect }> {
  const saleRow = dialog.getByTestId('card-sale-row')
  const loanRow = dialog.getByTestId('card-loan-row')
  const nfsRow = dialog.getByTestId('card-not-for-sale-row')
  await expect(saleRow).toBeVisible()
  await expect(loanRow).toBeVisible()
  await expect(nfsRow).toBeVisible()
  const card = await rectOf(dialog, `${tag}: the card`)
  const sale = await rectOf(saleRow, `${tag}: For sale row`)
  const loan = await rectOf(loanRow, `${tag}: For loan row`)
  const nfs = await rectOf(nfsRow, `${tag}: Not for sale row`)
  for (const [name, row, r] of [['For sale', saleRow, sale], ['For loan', loanRow, loan], ['Not for sale', nfsRow, nfs]] as const) {
    expect(await cut(row), `${tag}: ${name} row shows whole`).toBe('')
    expect(r.x, `${tag}: ${name} left inside the card`).toBeGreaterThanOrEqual(card.x - 1)
    expect(r.x + r.width, `${tag}: ${name} right inside the card`).toBeLessThanOrEqual(card.x + card.width + 1)
    expect(r.y, `${tag}: ${name} top inside the card`).toBeGreaterThanOrEqual(card.y - 1)
    expect(r.y + r.height, `${tag}: ${name} bottom inside the card`).toBeLessThanOrEqual(card.y + card.height + 1)
    await expectTouch(row.locator('.card-box-hit'), `${tag}: ${name} touch target`)
  }
  expect(overlaps(sale, loan), `${tag}: For sale and For loan do not overlap`).toBe(false)
  expect(overlaps(sale, nfs), `${tag}: For sale and Not for sale do not overlap`).toBe(false)
  expect(overlaps(loan, nfs), `${tag}: For loan and Not for sale do not overlap`).toBe(false)
  expect(Math.abs(sale.y - loan.y), `${tag}: For sale and For loan share one line`).toBeLessThanOrEqual(1)
  expect(sale.x, `${tag}: For sale left of For loan`).toBeLessThan(loan.x)
  return { sale, loan, nfs }
}

const rowOf = (p: Page, cloneId: number): Locator =>
  p.locator(`[data-testid="lineup-list"] li:has([data-testid="pick-${cloneId}"])`)

/** The lineup row's Not for sale tag shows whole and the row is no wider than the screen. */
async function expectRowMarked(p: Page, cloneId: number, tag: string): Promise<void> {
  const row = rowOf(p, cloneId)
  await row.scrollIntoViewIfNeeded()
  const mark = row.getByTestId('not-for-sale-tag')
  await expect(mark).toBeVisible()
  await expect(mark).toHaveText(en['squad.not-for-sale'])
  expect(await cut(mark), `${tag}: the row's tag shows whole`).toBe('')
  const b = await rectOf(row, `${tag}: the lineup row`)
  const inner = await p.evaluate(() => window.innerWidth)
  expect(b.x, `${tag}: the row starts inside the screen`).toBeGreaterThanOrEqual(-1)
  expect(b.x + b.width, `${tag}: the row ends inside the screen`).toBeLessThanOrEqual(inner + 1)
  const [scroll, width] = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
  expect(scroll, `${tag}: no sideways scroll`).toBeLessThanOrEqual(width + 1)
}

const noAmount = (text: string, where: string): void => {
  expect(/[0-9₵×]/.test(text), `${where}: no digit, ₵ or × in "${text}"`).toBe(false)
}

/** The Market's Search pane. */
async function toMarketSearch(p: Page): Promise<void> {
  await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  await p.getByTestId('tab-market-search').tap()
  await expect(p.getByTestId('market-counters')).toBeVisible()
  await expect(p.getByTestId('market-search')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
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

/** Sets one Search filter, tapping only when its state differs. */
async function setCheck(p: Page, id: string, on: boolean): Promise<void> {
  const check = p.getByTestId(id)
  if ((await check.isChecked()) !== on) await check.tap()
  await expect(check).toBeChecked({ checked: on })
}

/** Market ▸ Search narrowed to `at`'s position and age, with his row drawn (as market.spec.ts's rowAt does). */
async function rowAt(p: Page, at: { position: string; age: number }, id: number): Promise<Locator> {
  await toMarketSearch(p)
  await openFilters(p, 'market')
  await setCheck(p, 'check-market-listed', false)
  await setCheck(p, 'check-market-free', false)
  await setCheck(p, 'check-market-loan', false)
  await p.getByTestId('input-market-max-value').fill('')
  await p.getByTestId('select-market-position').selectOption(at.position)
  await p.getByTestId('select-market-min-age').selectOption(String(at.age))
  await p.getByTestId('select-market-max-age').selectOption(String(at.age))
  await closeFilters(p, 'market')
  await showsFilter(p, { position: at.position, minAge: at.age, maxAge: at.age, listedOnly: false, freeOnly: false, loanOnly: false, maxValueK: null })
  const row = p.getByTestId(`row-clone-${id}`)
  for (let n = 0; n < 5 && !(await row.isVisible()); n++) await p.getByTestId('btn-market-more').tap()
  await expect(row).toBeVisible()
  return row
}

test.describe('Not for sale on the user\'s card and his row', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let pick: { cloneId: number; valueK: number; marketK: number; askingK: number }
  let marked: MarkedPick | null = null

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(600_000)
    pick = medianPick(SEED)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, SEED)
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-3350: ticking Not for sale marks him with no asking price, For loan is independent, For sale takes the mark off and opens the price form, and the row follows', async () => {
    test.setTimeout(300_000)
    const { cloneId } = pick
    await resize(p, PHONE.viewport)
    await openOwnCard(p, cloneId)
    let card = p.getByTestId('dialog-card')
    const nfs = card.getByTestId('btn-card-not-for-sale')
    const sale = card.getByTestId('btn-card-list')
    const loan = card.getByTestId('btn-card-loan-list')
    await expect(nfs).toBeVisible()
    await expect(nfs).not.toBeChecked()
    await expect(sale).not.toBeChecked()
    await expect(card.getByTestId('card-not-for-sale-note')).toHaveText(en['card.not-for-sale-note'])

    await nfs.tap()
    await expect(nfs).toBeChecked()
    await expect(sale).not.toBeChecked()
    await expect(card.getByTestId('card-asking-line')).toHaveCount(0)
    await expect(card.getByTestId('card-not-for-sale')).toHaveText(en['squad.not-for-sale'])
    await expect(card.getByTestId('card-not-for-sale-note')).toBeVisible()

    await closeCard(p)
    const row = rowOf(p, cloneId)
    await row.scrollIntoViewIfNeeded()
    await expect(row.getByTestId('not-for-sale-tag')).toHaveText(en['squad.not-for-sale'])

    await openOwnCard(p, cloneId)
    card = p.getByTestId('dialog-card')
    await card.getByTestId('btn-card-loan-list').tap()
    await expect(card.getByTestId('btn-card-loan-list')).toBeChecked()
    await expect(card.getByTestId('btn-card-not-for-sale')).toBeChecked()
    await expect(card.getByTestId('card-not-for-sale')).toHaveText(en['squad.not-for-sale'])

    await card.getByTestId('btn-card-list').tap()
    await expect(card.getByTestId('btn-card-list')).toBeChecked()
    await expect(card.getByTestId('btn-card-not-for-sale')).not.toBeChecked()
    await expect(card.getByTestId('card-not-for-sale')).toHaveCount(0)
    await expect(card.getByTestId('card-price-form')).toBeVisible()
    await expect(card.getByTestId('btn-card-loan-list')).toBeChecked()

    await card.getByTestId('btn-price-cancel').tap()
    await expect(card.getByTestId('card-price-form')).toHaveCount(0)
    await expect(card.getByTestId('btn-card-list')).toBeChecked()

    await card.getByTestId('btn-card-not-for-sale').tap()
    await expect(card.getByTestId('btn-card-not-for-sale')).toBeChecked()
    await expect(card.getByTestId('btn-card-list')).not.toBeChecked()
    await expect(card.getByTestId('card-asking-line')).toHaveCount(0)
    await expect(card.getByTestId('card-not-for-sale')).toHaveText(en['squad.not-for-sale'])

    await card.getByTestId('btn-card-not-for-sale').tap()
    await expect(card.getByTestId('btn-card-not-for-sale')).not.toBeChecked()
    await expect(card.getByTestId('card-not-for-sale')).toHaveCount(0)
    if (await card.getByTestId('btn-card-loan-list').isChecked()) await card.getByTestId('btn-card-loan-list').tap()
    await expect(card.getByTestId('btn-card-loan-list')).not.toBeChecked()
    await closeCard(p)
    await expect(row.getByTestId('not-for-sale-tag')).toHaveCount(0)
  })

  test('UI-3351: at the phone, the MatePad in portrait and in landscape the three boxes fit with no jump when marked and the row\'s tag shows whole', async () => {
    test.setTimeout(600_000)
    const { cloneId } = pick
    try {
      for (const s of SIZES) {
        await resize(p, s.size)
        await openOwnCard(p, cloneId)
        let card = p.getByTestId('dialog-card')
        await expect(card.getByTestId('btn-card-not-for-sale')).not.toBeChecked()
        await expect(card.getByTestId('btn-card-list')).not.toBeChecked()
        await shot(p, 'card-unmarked', s.tag)
        const before = await expectBoxes(card, s.tag)

        await closeCard(p)
        const row = rowOf(p, cloneId)
        await row.scrollIntoViewIfNeeded()
        await expect(row.getByTestId('not-for-sale-tag')).toHaveCount(0)
        await shot(p, 'row-unmarked', s.tag)

        await openOwnCard(p, cloneId)
        card = p.getByTestId('dialog-card')
        await card.getByTestId('btn-card-not-for-sale').tap()
        await expect(card.getByTestId('btn-card-not-for-sale')).toBeChecked()
        const after = await expectBoxes(card, s.tag)
        for (const k of ['sale', 'loan', 'nfs'] as const) {
          for (const field of ['x', 'y', 'width', 'height'] as const) {
            expect(Math.abs(after[k][field] - before[k][field]), `${s.tag}: ${k} ${field} does not jump when marked`)
              .toBeLessThanOrEqual(1)
          }
        }
        await shot(p, 'card-marked', s.tag)

        await closeCard(p)
        await expectRowMarked(p, cloneId, s.tag)
        await shot(p, 'row-marked', s.tag)

        await openOwnCard(p, cloneId)
        card = p.getByTestId('dialog-card')
        await card.getByTestId('btn-card-list').tap()
        await expect(card.getByTestId('btn-card-list')).toBeChecked()
        await expect(card.getByTestId('btn-card-not-for-sale')).not.toBeChecked()
        await expect(card.getByTestId('card-price-form')).toBeVisible()
        await shot(p, 'card-for-sale', s.tag)
        await card.getByTestId('btn-price-cancel').tap()
        await expect(card.getByTestId('card-price-form')).toHaveCount(0)
        await closeCard(p)
        await expect(row.getByTestId('not-for-sale-tag')).toHaveCount(0)
        await expect(row.getByTestId('listed-tag')).toBeVisible()
        await shot(p, 'row-for-sale', s.tag)

        await openOwnCard(p, cloneId)
        card = p.getByTestId('dialog-card')
        await card.getByTestId('btn-card-list').tap()
        await expect(card.getByTestId('btn-card-list')).not.toBeChecked()
        await expect(card.getByTestId('card-asking-line')).toHaveCount(0)
        await closeCard(p)
        await expect(row.getByTestId('listed-tag')).toHaveCount(0)
      }
    } finally {
      await resize(p, PHONE.viewport)
    }
  })

  test('UI-3352: with him marked neither the card\'s transfer block, its attributes, his row\'s tag nor the words show an amount or a multiple', async () => {
    test.setTimeout(300_000)
    const { cloneId } = pick
    noAmount(en['squad.not-for-sale'], 'en[squad.not-for-sale]')
    noAmount(en['card.not-for-sale-note'], 'en[card.not-for-sale-note]')
    await resize(p, PHONE.viewport)
    await openOwnCard(p, cloneId)
    const card = p.getByTestId('dialog-card')
    const box = card.getByTestId('btn-card-not-for-sale')
    if (!(await box.isChecked())) await box.tap()
    await expect(box).toBeChecked()
    const block = card.getByTestId('card-transfer')
    await expect(block).toBeVisible()
    noAmount(await block.innerText(), 'the card-transfer block')
    const attrs = await block.evaluate((el) => {
      const out: string[] = []
      for (const e of [el, ...el.querySelectorAll('*')]) {
        for (const name of ['title', 'aria-label']) {
          const v = e.getAttribute(name)
          if (v !== null) out.push(`${name}="${v}"`)
        }
      }
      return out
    })
    for (const a of attrs) noAmount(a, 'a title or aria-label inside the block')
    await closeCard(p)
    const row = rowOf(p, cloneId)
    const tag = row.getByTestId('not-for-sale-tag')
    await expect(tag).toBeVisible()
    noAmount(await tag.innerText(), 'the row\'s tag')

    await openOwnCard(p, cloneId)
    const again = p.getByTestId('dialog-card')
    await again.getByTestId('btn-card-not-for-sale').tap()
    await expect(again.getByTestId('btn-card-not-for-sale')).not.toBeChecked()
    await closeCard(p)
  })

  test('UI-3353: an academy clone\'s Not for sale box is disabled as For sale is and its note does not show', async () => {
    test.setTimeout(300_000)
    await resize(p, PHONE.viewport)
    await openOwnSquad(p)
    const open = p.locator('li[data-section="academy"] [data-testid^="open-card-"]').first()
    await open.scrollIntoViewIfNeeded()
    await open.tap()
    const card = p.getByTestId('dialog-card')
    await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    const sale = card.getByTestId('btn-card-list')
    const nfs = card.getByTestId('btn-card-not-for-sale')
    await expect(sale).toBeDisabled()
    await expect(nfs).toBeDisabled()
    await expect(nfs).not.toBeChecked()
    const row = card.getByTestId('card-not-for-sale-row')
    await expect(row).toBeVisible()
    await expect(row).toContainText(en['squad.not-for-sale'])
    await expect(card.getByTestId('card-not-for-sale-note')).toHaveCount(0)
    await closeCard(p)
  })

  test('UI-3354: an AI club\'s marked clone shows Not for sale on his Market row, card and offer sheet at the three sizes, and an unmarked row holds none', async () => {
    test.setTimeout(600_000)
    marked = markedPick(SEED)
    const { cloneId, unmarkedId, position, age, marketK, floorK } = marked
    const floorText = formatCredits(floorK)
    await resize(p, PHONE.viewport)
    const row = await rowAt(p, { position, age }, cloneId)
    const unmarkedRow = p.getByTestId(`row-clone-${unmarkedId}`)
    await expect(unmarkedRow).toBeVisible()
    for (const s of SIZES) {
      await resize(p, s.size)
      await row.scrollIntoViewIfNeeded()
      const tag = row.getByTestId('row-not-for-sale')
      await expect(tag).toHaveText(en['squad.not-for-sale'])
      expect(await cut(tag), `${s.tag}: the market row's Not for sale tag shows whole`).toBe('')
      const [scroll, width] = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
      expect(scroll, `${s.tag}: no sideways scroll`).toBeLessThanOrEqual(width + 1)
      await expect(unmarkedRow.getByTestId('row-not-for-sale')).toHaveCount(0)
      expect(await row.innerText(), `${s.tag}: the row names no floor`).not.toContain(floorText)
      await shot(p, 'market-row', s.tag)

      await row.tap()
      const card = p.getByTestId('dialog-card')
      await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
      const line = card.getByTestId('card-transfer-line')
      await expect(line).toBeVisible()
      await expect(line.getByTestId('card-not-for-sale')).toHaveText(en['squad.not-for-sale'])
      await expect(card.getByTestId('card-not-listed')).toHaveCount(0)
      expect(await line.innerText(), `${s.tag}: the card's transfer line names no floor`).not.toContain(floorText)
      await shot(p, 'market-card', s.tag)
      await card.getByTestId('btn-card-close').tap()
      await expect(card).toHaveCount(0)

      const offer = p.getByTestId(`btn-market-offer-${cloneId}`)
      await offer.scrollIntoViewIfNeeded()
      await offer.tap()
      const sheet = p.getByTestId('offer-sheet')
      await expect(sheet).toBeVisible()
      await toTransfer(p)
      await expect(p.getByTestId('fee-value')).toHaveAttribute('data-k', String(marketK))
      const nfs = sheet.getByTestId('fee-not-for-sale')
      await expect(nfs).toBeVisible()
      await expect(nfs).toHaveText(en['squad.not-for-sale'])
      await expect(sheet.getByTestId('fee-listed')).toHaveCount(0)
      expect(await cut(nfs), `${s.tag}: fee-not-for-sale shows whole`).toBe('')
      expect(await sheet.innerText(), `${s.tag}: the offer sheet names no floor`).not.toContain(floorText)
      await shot(p, 'market-offer', s.tag)
      await p.getByTestId('btn-fee-back').tap()
      await expect(sheet).toHaveCount(0)
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-3355: an offer at his market value is refused the next day with Not for sale and no amount shown on the row, card, sheet or ended line', async () => {
    test.setTimeout(600_000)
    if (!marked) throw new Error('UI-3354 did not pick the marked clone')
    const { cloneId, position, age, marketK, floorK } = marked
    const floorText = formatCredits(floorK)
    noAmount(en['negotiations.end.not-for-sale'], 'en[negotiations.end.not-for-sale]')
    noAmount(en['news.answer.end.not-for-sale'], 'en[news.answer.end.not-for-sale]')
    await resize(p, PHONE.viewport)
    await rowAt(p, { position, age }, cloneId)
    const offer = p.getByTestId(`btn-market-offer-${cloneId}`)
    await offer.scrollIntoViewIfNeeded()
    await offer.tap()
    const sheet = p.getByTestId('offer-sheet')
    await expect(sheet).toBeVisible()
    await toTransfer(p)
    await expect(sheet.getByTestId('fee-not-for-sale')).toBeVisible()
    await expect(p.getByTestId('fee-value')).toHaveAttribute('data-k', String(marketK))
    await fillFee(p, marketK)
    await expect(p.getByTestId('fee-sends')).toHaveAttribute('data-k', String(marketK))
    await expect(p.getByTestId('btn-fee-offer')).toBeEnabled()
    await p.getByTestId('btn-fee-offer').tap()
    await expect(sheet).toHaveCount(0)

    await p.getByTestId('tab-home').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
    const day = await p.getByTestId('home-phase').innerText()
    await nextWindowDay(p)
    await expect(p.getByTestId('home-phase')).not.toHaveText(day, { timeout: 60_000 })

    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    await p.getByTestId('tab-market-negotiations').tap()
    await openEnded(p)
    const ended = p.locator(`[data-testid="negotiation-ended"][data-clone="${cloneId}"][data-end="not-for-sale"]`)
    await expect(ended).toBeVisible()
    const reason = ended.getByTestId('negotiation-end')
    await expect(reason).toHaveText(en['negotiations.end.not-for-sale'])
    noAmount(await reason.innerText(), 'the ended line\'s reason')
    expect(await ended.innerText(), 'the ended line names no floor').not.toContain(floorText)

    await p.getByTestId('tab-market-search').tap()
    const after = await rowAt(p, { position, age }, cloneId)
    const status = after.getByTestId('row-status')
    await expect(status).toBeVisible()
    await expect(status).toHaveAttribute('data-state', 'refused')
    await expect(status).toContainText(en['negotiations.end.not-for-sale'])
    noAmount(await status.innerText(), 'the row status line')
    await expect(after.getByTestId('row-not-for-sale'), 'the status line already says it').toHaveCount(0)
    expect(await after.innerText(), 'the row names no floor').not.toContain(floorText)
    await after.scrollIntoViewIfNeeded()
    await shot(p, 'market-refused', 'phone')

    await after.tap()
    const card = p.getByTestId('dialog-card')
    await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    const line = card.getByTestId('card-transfer-line')
    await expect(line).toBeVisible()
    await expect(line.getByTestId('card-not-for-sale')).toHaveText(en['squad.not-for-sale'])
    await expect(card.getByTestId('card-not-listed')).toHaveCount(0)
    expect(await line.innerText(), 'the card transfer line names no floor').not.toContain(floorText)
    await card.getByTestId('btn-card-close').tap()
    await expect(card).toHaveCount(0)

    const offer2 = p.getByTestId(`btn-market-offer-${cloneId}`)
    await offer2.scrollIntoViewIfNeeded()
    await offer2.tap()
    const sheet2 = p.getByTestId('offer-sheet')
    await expect(sheet2).toBeVisible()
    await toTransfer(p)
    await expect(sheet2.getByTestId('fee-not-for-sale')).toBeVisible()
    expect(await sheet2.innerText(), 'the offer sheet names no floor').not.toContain(floorText)
    await p.getByTestId('btn-fee-back').tap()
    await expect(sheet2).toHaveCount(0)
  })
})
