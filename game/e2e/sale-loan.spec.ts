// UI-2760…UI-2766: one vocabulary — For sale / For loan — on the card's boxes, the rows, the filters and the row keys. On seed
// e2e-1 at summer-window day 1, checked at the phone (360×780) and the MatePad in landscape (1200×673); `G276_SHOTS=<folder>` saves
// each screen as `<screen>-<phone|landscape>.png`. UI-2850…UI-2854: one Offer key opens a sheet with Transfer and Loan tabs, on the
// right tab for the clone's listings; `G285_SHOTS=<folder>` saves the sheet screens as `<screen>-<phone|landscape>.png`.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { loanRefusalText } from '../src/app/offer.ts'
import { en } from '../src/i18n/en.ts'
import { formatDate, formatMoney, winterDayDate } from '../src/i18n/t.ts'
import { WINTER_AFTER_MATCHDAY } from '../src/worker/protocol.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { closeFilters, fillFee, openFilters, openOwnSquad, simulateToMatchday, toTransfer, toHome } from './flow.ts'
import { newChosenContext } from './context.ts'
import { resize, cut } from './layout.ts'

const SEED = 'e2e-1'
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
] as const
const SHOTS = process.env.G276_SHOTS
const SHOTS285 = process.env.G285_SHOTS
const SHOTS313 = process.env.G313_SHOTS
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

async function shot(p: Page, screen: string, tag: string): Promise<void> {
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/${screen}-${tag}.png` })
}

async function shot285(p: Page, screen: string, tag: string): Promise<void> {
  if (SHOTS285) await p.screenshot({ path: `${SHOTS285}/${screen}-${tag}.png` })
}

async function shot313(p: Page, screen: string, tag: string): Promise<void> {
  if (SHOTS313) await p.screenshot({ path: `${SHOTS313}/${screen}-${tag}.png` })
}

/** The touch target (a label around a checkbox) is at least 44 × 44 px. */
async function expectTouch(el: Locator, where: string): Promise<void> {
  const r = await el.evaluate((e) => { const b = e.getBoundingClientRect(); return { w: b.width, h: b.height } })
  expect(Math.min(r.w, r.h), `${where} is at least 44 px`).toBeGreaterThanOrEqual(44)
}

/** The Market's Search pane. */
async function toMarketSearch(p: Page): Promise<void> {
  await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  await p.getByTestId('tab-market-search').tap()
  await expect(p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').first()).toBeVisible({ timeout: 60_000 })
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

/** waits until the search's list shows the rows read with `f` at the career's current version. */
async function showsFilter(p: Page, f: Record<string, unknown>): Promise<void> {
  const rows = p.getByTestId('market-list')
  await expect.poll(async () => ({
    current: await rows.getAttribute('data-current'),
    ...JSON.parse((await rows.getAttribute('data-filter')) || '{}') as Record<string, unknown>,
  })).toMatchObject({ current: 'true', ...f })
}

/** Sets one Search filter, tapping only when its state differs. */
async function setFilter(p: Page, id: string, on: boolean): Promise<void> {
  const check = p.getByTestId(id)
  if ((await check.isChecked()) !== on) await check.tap()
  await expect(check).toBeChecked({ checked: on })
}

/** A card's fact lines: the label's left, and each other child's offset from the label's line and right of it. */
async function factLines(dialog: Locator): Promise<{ labelLeft: number; kids: { dy: number; rightOfLabel: boolean }[] }[]> {
  return dialog.evaluate((root) => {
    const out: { labelLeft: number; kids: { dy: number; rightOfLabel: boolean }[] }[] = []
    for (const line of [...root.querySelectorAll('.card-fact')]) {
      const r = line.getBoundingClientRect()
      if (r.height <= 0 || getComputedStyle(line).visibility === 'hidden' || getComputedStyle(line).display === 'none') continue
      const label = line.firstElementChild
      if (!label) continue
      const l = label.getBoundingClientRect()
      const kids = [...line.children].slice(1).map((c) => {
        // the asking price's figure holds the price and its Change key, which goes under the price in a narrow column
        const b = (c.classList.contains('card-asking-figure') ? c.firstElementChild! : c).getBoundingClientRect()
        return {
          dy: Math.abs((b.top + b.height / 2) - (l.top + l.height / 2)),
          rightOfLabel: b.left >= l.right - 1,
        }
      })
      out.push({ labelLeft: l.left, kids })
    }
    return out
  })
}

/** A card's checkbox row: at least 44 px tall, label ends left of the box, both on one line. */
async function expectBoxRow(row: Locator, where: string): Promise<void> {
  await expectTouch(row, where)
  const m = await row.evaluate((el) => {
    const label = el.firstElementChild
    const box = el.querySelector<HTMLInputElement>('input[type="checkbox"]')
    if (!label || !box) return null
    const l = label.getBoundingClientRect(), b = box.getBoundingClientRect()
    return {
      labelRight: l.right,
      boxLeft: b.left,
      dy: Math.abs((l.top + l.height / 2) - (b.top + b.height / 2)),
    }
  })
  expect(m, `${where}: a label and a box`).not.toBeNull()
  expect(m!.labelRight, `${where}: the label ends left of the box`).toBeLessThanOrEqual(m!.boxLeft + 1)
  expect(m!.dy, `${where}: the label and the box on one line`).toBeLessThanOrEqual(6)
}

/** The facts of a card: at least 3 lines, each figure on its label's line and right of it, labels aligned. */
async function expectFactLines(dialog: Locator, where: string): Promise<void> {
  const lines = await factLines(dialog)
  expect(lines.length, `${where}: fact lines`).toBeGreaterThanOrEqual(3)
  for (const line of lines) {
    for (const kid of line.kids) {
      expect(kid.dy, `${where}: a fact figure on its label's line`).toBeLessThanOrEqual(6)
      expect(kid.rightOfLabel, `${where}: a fact figure right of its label`).toBe(true)
    }
  }
  const lefts = lines.map((l) => l.labelLeft)
  expect(Math.max(...lefts) - Math.min(...lefts), `${where}: fact labels aligned`).toBeLessThanOrEqual(1)
}

const STANDING_KINDS = ['window-closed', 'squad-minimum', 'open', 'no-place', 'not-keen', 'wage', 'either'] as const

/** the copy the line must show for its kind, with the count an `open` line carries. */
function standingCopy(kind: string, text: string): string {
  if (kind === 'window-closed') return loanRefusalText('window-closed', { name: 'summer-window', day: 1, matchday: null }, 1)
  if (kind === 'open') {
    const m = /^(\d+)/.exec(text)
    if (!m) throw new Error(`open standing without a count: ${JSON.stringify(text)}`)
    const count = Number(m[1])
    return fill(en[count === 1 ? 'card.loan-standing.open.one' : 'card.loan-standing.open.other'], { count })
  }
  return en[`card.loan-standing.${kind}` as keyof typeof en]
}

test.describe('sale and loan on the card, the rows and the keys', () => {
  let p: Page
  let benchId: number
  let loanStandingId = 0

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, SEED)
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-2760: the user\'s clone\'s card lists him for sale and for loan with two boxes on one line under Transfer status, and his lineup row follows', async () => {
    test.setTimeout(300_000)
    await openOwnSquad(p)
    const bench = p.locator('li[data-section="bench"] [data-testid^="open-card-"]').first()
    await expect(bench).toBeVisible()
    benchId = Number((await bench.getAttribute('data-testid'))!.replace('open-card-', ''))

    for (const s of SIZES) {
      await resize(p, s.size)
      await openOwnCard(p, benchId)
      const dialog = p.getByTestId('dialog-card')
      const saleRow = dialog.getByTestId('card-sale-row')
      const loanRow = dialog.getByTestId('card-loan-row')
      const list = dialog.getByTestId('btn-card-list')
      const loanList = dialog.getByTestId('btn-card-loan-list')
      await expect(saleRow).toBeVisible()
      await expect(loanRow).toBeVisible()

      const value = (await dialog.getByTestId('card-value-line').boundingBox())!
      const label = dialog.getByTestId('card-transfer-label')
      await expect(label).toHaveText(en['card.transfer-status'])
      const lb = (await label.boundingBox())!
      const sale = (await saleRow.boundingBox())!
      const loan = (await loanRow.boundingBox())!
      const boxes = (await dialog.getByTestId('card-transfer-boxes').boundingBox())!
      expect(lb.y, `${s.tag}: Transfer status under the value line`).toBeGreaterThanOrEqual(value.y + value.height - 1)
      expect(lb.y + lb.height, `${s.tag}: Transfer status above For sale`).toBeLessThanOrEqual(sale.y + 1)
      expect(lb.y + lb.height, `${s.tag}: Transfer status above For loan`).toBeLessThanOrEqual(loan.y + 1)
      expect(Math.abs(sale.y - loan.y), `${s.tag}: For sale and For loan share one top`).toBeLessThanOrEqual(1)
      expect(sale.x, `${s.tag}: For sale left of For loan`).toBeLessThan(loan.x)
      for (const [row, name] of [[sale, 'For sale'], [loan, 'For loan']] as const) {
        expect(row.x, `${s.tag}: ${name} inside the boxes' line`).toBeGreaterThanOrEqual(boxes.x - 1)
        expect(row.x + row.width, `${s.tag}: ${name} inside the boxes' line`).toBeLessThanOrEqual(boxes.x + boxes.width + 1)
        expect(row.y, `${s.tag}: ${name} inside the boxes' line`).toBeGreaterThanOrEqual(boxes.y - 1)
        expect(row.y + row.height, `${s.tag}: ${name} inside the boxes' line`).toBeLessThanOrEqual(boxes.y + boxes.height + 1)
      }

      await expectBoxRow(saleRow, `${s.tag}: For sale row`)
      await expectBoxRow(loanRow, `${s.tag}: For loan row`)
      await expect(list).toBeEnabled()
      await expect(loanList).toBeEnabled()
      await expect(list).not.toBeChecked()
      await expect(loanList).not.toBeChecked()
      const actions = dialog.getByTestId('card-actions')
      await expect(actions.locator('[data-testid="btn-card-list"]')).toHaveCount(0)
      await expect(actions.locator('[data-testid="btn-card-loan-list"]')).toHaveCount(0)
      await expect(actions).not.toContainText(/List for|Remove from/)

      await list.tap()
      await expect(list).toBeChecked()
      await expect(list).toHaveAttribute('data-listed', 'true')
      await dialog.getByTestId('btn-price-cancel').tap()
      await expect(dialog.getByTestId('card-price-form')).toHaveCount(0)
      await expect(saleRow.getByTestId('card-listed')).toHaveText(en['squad.listed'])
      await shot(p, 'card-sale', s.tag)
      await loanList.tap()
      await expect(loanList).toBeChecked()
      await expect(loanRow.getByTestId('card-loan-listed')).toHaveText(en['squad.loan-listed'])
      await shot(p, 'card-boxes', s.tag)
      await p.getByTestId('btn-card-close').tap()
      await expect(dialog).toHaveCount(0)

      const row = p.locator(`li:has([data-testid="pick-${benchId}"])`)
      await expect(row.getByTestId('listed-tag')).toHaveText(en['squad.listed'])
      await expect(row.getByTestId('loan-listed-tag')).toHaveText(en['squad.loan-listed'])
      await expect(p.getByTestId('lineup-list')).not.toContainText(/\bListed\b|Loan-listed/)
      await shot(p, 'squad-marks', s.tag)

      await openOwnCard(p, benchId)
      const card = p.getByTestId('dialog-card')
      await card.getByTestId('btn-card-list').tap()
      await expect(card.getByTestId('btn-card-list')).not.toBeChecked()
      await expect(card.getByTestId('btn-card-loan-list')).toBeChecked()
      await shot(p, 'card-loan', s.tag)
      await card.getByTestId('btn-card-loan-list').tap()
      await expect(card.getByTestId('btn-card-loan-list')).not.toBeChecked()
      await expect(card.getByTestId('card-listed')).toHaveCount(0)
      await expect(card.getByTestId('card-loan-listed')).toHaveCount(0)
      await p.getByTestId('btn-card-close').tap()
      await expect(card).toHaveCount(0)
      await expect(row.getByTestId('listed-tag')).toHaveCount(0)
      await expect(row.getByTestId('loan-listed-tag')).toHaveCount(0)
    }
    await resize(p, PHONE.viewport)
    await openOwnCard(p, benchId)
    const dialog = p.getByTestId('dialog-card')
    await dialog.getByTestId('btn-card-list').tap()
    await dialog.getByTestId('btn-card-loan-list').tap()
    await expect(dialog.getByTestId('btn-card-list')).toBeChecked()
    await expect(dialog.getByTestId('btn-card-loan-list')).toBeChecked()
    await p.getByTestId('btn-card-close').tap()
    await expect(dialog).toHaveCount(0)
  })

  test('UI-2761: an academy clone\'s boxes are disabled with the reason under them', async () => {
    test.setTimeout(300_000)
    for (const s of SIZES) {
      await resize(p, s.size)
      await openOwnSquad(p)
      const open = p.locator('li[data-section="academy"] [data-testid^="open-card-"]').first()
      await open.scrollIntoViewIfNeeded()
      await open.tap()
      const card = p.getByTestId('dialog-card')
      await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
      const list = card.getByTestId('btn-card-list')
      const loanList = card.getByTestId('btn-card-loan-list')
      await expect(list).toBeDisabled()
      await expect(loanList).toBeDisabled()
      await expect(list).not.toBeChecked()
      await expect(loanList).not.toBeChecked()
      const blocked = card.getByTestId('card-list-blocked')
      await expect(blocked).toHaveText(en['card.lists-blocked.academy'])
      await expect(blocked).toHaveAttribute('data-reason', 'academy')
      const row = (await card.getByTestId('card-loan-row').boundingBox())!
      const line = (await blocked.boundingBox())!
      expect(line.y, `${s.tag}: the reason under For loan`).toBeGreaterThanOrEqual(row.y + row.height - 1)
      expect(await cut(blocked), `${s.tag}: the reason shows whole`).toBe('')
      await shot(p, 'card-academy', s.tag)
      await p.getByTestId('btn-card-close').tap()
      await expect(card).toHaveCount(0)
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-2762: Search\'s filters and row marks read For sale and For loan', async () => {
    test.setTimeout(300_000)
    await toMarketSearch(p)
    await openFilters(p, 'market')
    const listed = p.getByTestId('check-market-listed')
    const loan = p.getByTestId('check-market-loan')
    await expect(p.locator('label').filter({ has: listed })).toHaveText(en['market.listed'])
    await expect(p.locator('label').filter({ has: loan })).toHaveText(en['market.loan-listed'])

    await setFilter(p, 'check-market-listed', true)
    await setFilter(p, 'check-market-free', false)
    await setFilter(p, 'check-market-loan', false)
    await showsFilter(p, { listedOnly: true, freeOnly: false, loanOnly: false })
    const list = p.getByTestId('market-list')
    const rows = list.locator('li:has([data-testid^="row-clone-"])')
    await expect.poll(async () => rows.count(), { timeout: 60_000 }).toBeGreaterThan(0)
    expect(await list.locator('li:has([data-testid="row-listed"])').count(), 'every row marks For sale').toBe(await rows.count())
    const saleTexts = await list.locator('[data-testid="row-listed"]').evaluateAll((els) => els.map((e) => (e.textContent ?? '').trim()))
    expect(saleTexts.length).toBeGreaterThan(0)
    for (const t of saleTexts) expect(t).toBe(en['squad.listed'])
    const listedRows = list.locator('li:has([data-testid="row-listed"])')
    expect(await listedRows.count(), 'every row marks For sale').toBe(await rows.count())
    const marks = await listedRows.evaluateAll((els) => els.map((li) => {
      const mark = li.querySelector<HTMLElement>('[data-testid="row-sale-mark"]')
      const word = li.querySelector<HTMLElement>('[data-testid="row-listed"]')
      const asking = li.querySelector<HTMLElement>('[data-testid="row-asking"]')
      const top = (e: HTMLElement | null) => (e ? e.getBoundingClientRect().top : null)
      return {
        markText: (mark?.textContent ?? '').trim(),
        hasAsking: asking !== null,
        askingK: asking?.getAttribute('data-k') ?? null,
        wordTop: top(word),
        askingTop: top(asking),
      }
    }))
    expect(marks.some((m) => m.hasAsking), 'at least one row holds an asking price').toBe(true)
    for (const m of marks) {
      if (m.hasAsking) {
        expect(m.markText, 'For sale and his price on one line').toBe(fill(en['squad.listed-asking'], { sale: en['squad.listed'], price: formatMoney(Number(m.askingK)) }))
        expect(Math.abs(m.wordTop! - m.askingTop!), 'For sale and the asking price share one top').toBeLessThanOrEqual(2)
      } else {
        expect(m.markText, 'For sale alone with no price').toBe(en['squad.listed'])
      }
    }
    await expect(list).not.toContainText(/\bListed\b|Loan-listed/)

    await setFilter(p, 'check-market-listed', false)
    await setFilter(p, 'check-market-loan', true)
    await showsFilter(p, { listedOnly: false, loanOnly: true })
    await expect.poll(async () => rows.count(), { timeout: 60_000 }).toBeGreaterThan(0)
    expect(await list.locator('li:has([data-testid="row-loan-listed"])').count(), 'every row marks For loan').toBe(await rows.count())
    const loanTexts = await list.locator('[data-testid="row-loan-listed"]').evaluateAll((els) => els.map((e) => (e.textContent ?? '').trim()))
    expect(loanTexts.length).toBeGreaterThan(0)
    for (const t of loanTexts) expect(t).toBe(en['squad.loan-listed'])
    await expect(list).not.toContainText(/\bListed\b|Loan-listed/)

    // the sheet closes by its own key
    await closeFilters(p, 'market')
  })

  test('UI-2763: each row of another club\'s clone offers with one key, reading Offer, and no row has a Loan key; a free agent\'s row reads Sign', async () => {
    test.setTimeout(300_000)
    const list = p.getByTestId('market-list')
    const checkRows = async (where: string): Promise<void> => {
      const rows = await list.evaluate((ul) => [...ul.querySelectorAll('li')]
        .filter((li) => li.querySelector('[data-testid="row-club"]') && li.querySelector('button[data-testid^="btn-market-"]'))
        .slice(0, 10)
        .map((li) => {
          const keys = [...li.querySelectorAll('button[data-testid^="btn-market-"]')]
          return { count: keys.length, kind: keys[0]?.getAttribute('data-kind') ?? '', text: (keys[0]?.textContent ?? '').trim() }
        }))
      expect(rows.length, `${where}: rows with a key`).toBeGreaterThan(0)
      for (const row of rows) {
        expect(row.count, `${where}: one key in the row`).toBe(1)
        expect(['offer', 'negotiate'], `${where}: the key kind`).toContain(row.kind)
        if (row.kind === 'offer') expect(row.text, `${where}: the key reads Offer`).toBe(en['market.row-offer'])
      }
      await expect(list.locator('[data-testid^="btn-market-loan"]')).toHaveCount(0)
    }

    await openFilters(p, 'market')
    await setFilter(p, 'check-market-listed', false)
    await setFilter(p, 'check-market-free', false)
    await setFilter(p, 'check-market-loan', true)
    await showsFilter(p, { listedOnly: false, freeOnly: false, loanOnly: true })
    await expect(list.locator('li:has([data-testid="row-club"]) button[data-testid^="btn-market-"]').first()).toBeVisible({ timeout: 60_000 })
    await checkRows('For loan ticked alone')

    await setFilter(p, 'check-market-loan', false)
    await showsFilter(p, { listedOnly: false, freeOnly: false, loanOnly: false })
    await expect(list.locator('li:has([data-testid="row-club"]) button[data-testid^="btn-market-"]').first()).toBeVisible({ timeout: 60_000 })
    await checkRows('no box ticked')

    await setFilter(p, 'check-market-free', true)
    await showsFilter(p, { listedOnly: false, freeOnly: true, loanOnly: false })
    const sign = list.locator('[data-testid^="btn-market-offer-"]').first()
    await expect(sign).toBeVisible({ timeout: 60_000 })
    await expect(sign).toHaveAttribute('data-kind', 'sign')
    await expect(sign).toHaveText(en['market.row-sign'])

    await setFilter(p, 'check-market-free', false)
    await setFilter(p, 'check-market-loan', true)
    await showsFilter(p, { listedOnly: false, freeOnly: false, loanOnly: true })
    // the sheet closes by its own key
    await closeFilters(p, 'market')
  })

  test('UI-2764: a row\'s one key is at least 44 px tall and wide and stands inside the row with its label whole at each size', async () => {
    test.setTimeout(300_000)
    for (const s of SIZES) {
      await resize(p, s.size)
      const rows = p.locator('[data-testid="market-list"] li:has([data-testid^="btn-market-offer-"])')
      await expect.poll(async () => rows.count(), { timeout: 60_000 }).toBeGreaterThan(0)
      const items = await rows.evaluateAll((els) => els.slice(0, 5).map((li) => {
        const box = (e: Element) => {
          const r = e.getBoundingClientRect()
          const h = e as HTMLElement
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, scrollWidth: h.scrollWidth, clientWidth: h.clientWidth }
        }
        const keys = [...li.querySelectorAll<HTMLElement>('button[data-testid^="btn-market-"]')]
        return { li: box(li), keys: keys.map(box), keyCount: keys.length }
      }))
      expect(items.length, `${s.tag}: rows with an Offer key`).toBeGreaterThan(0)
      for (const item of items) {
        expect(item.keyCount, `${s.tag}: one key in the row`).toBe(1)
        for (const key of item.keys) {
          expect(key.height, `${s.tag}: the key is at least 44 px tall`).toBeGreaterThanOrEqual(44)
          expect(key.width, `${s.tag}: the key is at least 44 px wide`).toBeGreaterThanOrEqual(44)
          expect(key.left, `${s.tag}: key left inside the row`).toBeGreaterThanOrEqual(item.li.left - 1)
          expect(key.right, `${s.tag}: key right inside the row`).toBeLessThanOrEqual(item.li.right + 1)
          expect(key.top, `${s.tag}: key top inside the row`).toBeGreaterThanOrEqual(item.li.top - 1)
          expect(key.bottom, `${s.tag}: key bottom inside the row`).toBeLessThanOrEqual(item.li.bottom + 1)
          expect(key.scrollWidth, `${s.tag}: key text not cut`).toBeLessThanOrEqual(key.clientWidth + 1)
        }
      }
      const [scroll, inner] = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
      expect(scroll, `${s.tag}: no sideways scroll`).toBeLessThanOrEqual(inner + 1)
      await shot(p, 'market-keys', s.tag)
      await shot285(p, 'market-row', s.tag)
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-2765: each fact line holds its label and figure on one line; another club\'s card reads For sale and For loan with no box and one deal key, Offer', async () => {
    test.setTimeout(300_000)
    for (const s of SIZES) {
      await resize(p, s.size)
      await toMarketSearch(p)
      await openFilters(p, 'market')
      await setFilter(p, 'check-market-listed', true)
      await setFilter(p, 'check-market-loan', true)
      await setFilter(p, 'check-market-free', false)
      await showsFilter(p, { listedOnly: true, loanOnly: true, freeOnly: false })
      const row = p.locator('[data-testid="market-list"] li:has([data-testid^="btn-market-offer-"]) [data-testid^="row-clone-"]').first()
      await expect(row).toBeVisible({ timeout: 60_000 })
      await closeFilters(p, 'market')
      await row.tap()
      const card = p.getByTestId('dialog-card')
      await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
      await expect(card.getByTestId('card-name')).toBeVisible()
      await expectFactLines(card, `${s.tag}, another club's clone`)
      await expect(card.locator('input[type="checkbox"]')).toHaveCount(0)
      const transferLine = card.getByTestId('card-transfer-line')
      await expect(transferLine).toBeVisible()
      await expect(transferLine.locator(':scope > *').first()).toHaveText(en['card.transfer-status'])
      const words = transferLine.locator(':scope > *').nth(1)
      const listed = words.getByTestId('card-listed')
      const loanListed = words.getByTestId('card-loan-listed')
      await expect(listed.or(loanListed).first()).toBeVisible({ timeout: 5_000 })
      expect((await listed.count()) + (await loanListed.count()), `${s.tag}: For sale or For loan words`).toBeGreaterThan(0)
      if ((await listed.count()) > 0) {
        const askingLine = card.getByTestId('card-asking-line')
        await expect(askingLine).toBeVisible()
        await expect(askingLine.getByTestId('card-asking')).toBeVisible()
        const [tb, ab] = [(await transferLine.boundingBox())!, (await askingLine.boundingBox())!]
        expect(Math.abs(ab.y - (tb.y + tb.height)), `${s.tag}: the Asking price line right under Transfer status`).toBeLessThanOrEqual(1)
      }
      const offer = card.getByTestId('btn-card-offer')
      await expect(offer).toHaveText(en['card.offer'])
      await expectTouch(offer, `${s.tag}: the offer key`)
      expect(await cut(offer), `${s.tag}: the offer key whole`).toBe('')
      await expect(card.locator('[data-testid^="btn-card-loan"]')).toHaveCount(0)
      await shot285(p, 'card', s.tag)
      await p.getByTestId('btn-card-close').tap()
      await expect(card).toHaveCount(0)

      await openOwnCard(p, benchId)
      const own = p.getByTestId('dialog-card')
      await expectFactLines(own, `${s.tag}, the user's clone`)
      const transferLabel = own.getByTestId('card-transfer-label')
      await expect(transferLabel).toHaveText(en['card.transfer-status'])
      const [tl, vl] = [(await transferLabel.boundingBox())!, (await own.getByTestId('card-value-line').locator(':scope > *').first().boundingBox())!]
      expect(Math.abs(tl.x - vl.x), `${s.tag}: Transfer status at the fact labels' left`).toBeLessThanOrEqual(1)
      const ownAsking = own.getByTestId('card-asking-line')
      await expect(ownAsking).toBeVisible()
      const ownPrice = ownAsking.getByTestId('card-asking')
      await expect(ownPrice).toBeVisible()
      expect(Number(await ownPrice.getAttribute('data-k'))).toBeGreaterThan(0)
      await expect(ownAsking.getByTestId('btn-card-price')).toHaveText(en['card.price-change'])
      await expect(own.getByTestId('btn-card-list')).toBeChecked()
      await expect(own.getByTestId('btn-card-loan-list')).toBeChecked()
      await shot(p, 'card-own', s.tag)
      await p.getByTestId('btn-card-close').tap()
      await expect(own).toHaveCount(0)
    }
    await resize(p, PHONE.viewport)
  })

  let saleOnly = 0, loanOnly = 0, both = 0, neither = 0

  const onlyFilter = async (listed: boolean, loan: boolean): Promise<void> => {
    await openFilters(p, 'market')
    await setFilter(p, 'check-market-listed', listed)
    await setFilter(p, 'check-market-loan', loan)
    await setFilter(p, 'check-market-free', false)
    await showsFilter(p, { listedOnly: listed, loanOnly: loan, freeOnly: false })
    // close the sheet before the next tap outside it
    await closeFilters(p, 'market')
  }

  const idOf = async (li: Locator): Promise<number> => {
    const testid = (await li.locator('[data-testid^="btn-market-offer-"]').first().getAttribute('data-testid'))!
    return Number(testid.replace('btn-market-offer-', ''))
  }

  test('UI-2850: the Offer of another club\'s clone for sale, for loan, for both or for neither opens one sheet on the right tab, and Back closes it, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(600_000)
    await resize(p, PHONE.viewport)
    await toMarketSearch(p)
    const list = p.getByTestId('market-list')
    const eligible = 'li:has([data-testid^="btn-market-offer-"]):not(:has([data-testid="row-in-talks"]))'

    await onlyFilter(true, false)
    const saleLi = list.locator(`${eligible}:has([data-testid="row-listed"]):not(:has([data-testid="row-loan-listed"]))`).first()
    await expect(saleLi).toBeVisible({ timeout: 60_000 })
    saleOnly = await idOf(saleLi)
    const bothLi = list.locator(`${eligible}:has([data-testid="row-listed"]):has([data-testid="row-loan-listed"])`).first()
    await expect(bothLi).toBeVisible({ timeout: 60_000 })
    both = await idOf(bothLi)

    await onlyFilter(false, true)
    const loanLi = list.locator(`${eligible}:has([data-testid="row-loan-listed"]):not(:has([data-testid="row-listed"]))`).first()
    await expect(loanLi).toBeVisible({ timeout: 60_000 })
    loanOnly = await idOf(loanLi)

    await onlyFilter(false, false)
    const neitherLi = list.locator(`${eligible}:has([data-testid="row-club"]):not(:has([data-testid="row-listed"])):not(:has([data-testid="row-loan-listed"]))`).first()
    await expect(neitherLi).toBeVisible({ timeout: 60_000 })
    neither = await idOf(neitherLi)
    for (const id of [saleOnly, loanOnly, both, neither]) expect(id, 'a clone of each listing').toBeGreaterThan(0)

    const cases = [
      { id: saleOnly, listed: true, loan: false, tab: 'transfer' as const, shot: 'sheet-transfer-sale' },
      { id: loanOnly, listed: false, loan: true, tab: 'loan' as const, shot: 'sheet-loan-only' },
      { id: both, listed: true, loan: false, tab: 'transfer' as const, shot: 'sheet-both' },
      { id: neither, listed: false, loan: false, tab: 'transfer' as const, shot: '' },
    ]
    for (const s of SIZES) {
      await resize(p, s.size)
      for (const c of cases) {
        await onlyFilter(c.listed, c.loan)
        const key = p.getByTestId(`btn-market-offer-${c.id}`)
        await expect(key).toBeVisible({ timeout: 60_000 })
        await key.scrollIntoViewIfNeeded()
        await key.tap()
        const sheet = p.getByTestId('offer-sheet')
        await expect(sheet).toBeVisible()
        await expect(sheet).toHaveAttribute('data-clone', String(c.id))
        await expect(sheet).toHaveAttribute('data-tab', c.tab)
        const transferTab = p.getByTestId('tab-offer-transfer')
        const loanTab = p.getByTestId('tab-offer-loan')
        await expect(transferTab).toHaveText(en['offer.tab.transfer'])
        await expect(loanTab).toHaveText(en['offer.tab.loan'])
        for (const [tab, selected] of [[transferTab, c.tab === 'transfer'], [loanTab, c.tab === 'loan']] as const) {
          const box = (await tab.boundingBox())!
          expect(box.height, `${s.tag}, ${c.tab}: the tab is at least 44 px tall`).toBeGreaterThanOrEqual(44)
          await expect(tab).toHaveAttribute('aria-selected', selected ? 'true' : 'false')
        }
        const fee = p.getByTestId('negotiation-dialog')
        const loan = p.getByTestId('loan-dialog')
        if (c.tab === 'transfer') {
          await expect(fee).toBeVisible()
          await expect(loan).toBeHidden()
          await expect(p.getByTestId('input-fee')).toBeVisible()
        } else {
          await expect(loan).toBeVisible()
          await expect(fee).toBeHidden()
          await expect(p.getByTestId('loan-share-0')).toBeVisible()
          await expect(p.getByTestId('btn-loan-ask')).toBeVisible()
        }
        const box = (await sheet.boundingBox())!
        const inner = await p.evaluate(() => window.innerWidth)
        expect(box.x, `${s.tag}: the sheet left inside the screen`).toBeGreaterThanOrEqual(-1)
        expect(box.x + box.width, `${s.tag}: the sheet right inside the screen`).toBeLessThanOrEqual(inner + 1)
        const [scroll, innerW] = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
        expect(scroll, `${s.tag}: no sideways scroll`).toBeLessThanOrEqual(innerW + 1)
        if (c.shot) await shot285(p, c.shot, s.tag)
        await p.getByTestId(c.tab === 'transfer' ? 'btn-fee-back' : 'btn-loan-back').tap()
        await expect(sheet).toHaveCount(0)
      }
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-2851: each card\'s Offer opens the sheet over the card on the right tab, a tap on the other tab selects it, and Back leaves the card open, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(600_000)
    for (const s of SIZES) {
      await resize(p, s.size)
      await toMarketSearch(p)
      await onlyFilter(false, true)
      const loanRow = p.getByTestId(`row-clone-${loanOnly}`)
      await loanRow.scrollIntoViewIfNeeded()
      await loanRow.tap()
      const card = p.getByTestId('dialog-card')
      await expect(card).toHaveAttribute('data-clone', String(loanOnly))
      await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
      const offer = card.getByTestId('btn-card-offer')
      await expect(offer).toHaveText(en['card.offer'])
      await expectTouch(offer, `${s.tag}: the card offer key`)
      await expect(card.locator('[data-testid^="btn-card-loan"]')).toHaveCount(0)
      await offer.tap()
      const sheet = p.getByTestId('offer-sheet')
      await expect(p.locator('.sheet-backdrop.sheet-over-card [data-testid="offer-sheet"]')).toBeVisible()
      await expect(sheet).toHaveAttribute('data-tab', 'loan')
      await shot285(p, 'card-sheet-loan', s.tag)
      await p.getByTestId('tab-offer-transfer').tap()
      await expect(sheet).toHaveAttribute('data-tab', 'transfer')
      await expect(p.getByTestId('negotiation-dialog')).toBeVisible()
      await expect(p.getByTestId('loan-dialog')).toBeHidden()
      await p.getByTestId('btn-fee-back').tap()
      await expect(sheet).toHaveCount(0)
      await expect(card).toBeVisible()
      await p.getByTestId('btn-card-close').tap()
      await expect(card).toHaveCount(0)

      await onlyFilter(true, false)
      const saleRow = p.getByTestId(`row-clone-${saleOnly}`)
      await saleRow.scrollIntoViewIfNeeded()
      await saleRow.tap()
      const saleCard = p.getByTestId('dialog-card')
      await expect(saleCard).toHaveAttribute('data-clone', String(saleOnly))
      await expect(saleCard).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
      await saleCard.getByTestId('btn-card-offer').tap()
      await expect(sheet).toBeVisible()
      await expect(sheet).toHaveAttribute('data-tab', 'transfer')
      await p.getByTestId('tab-offer-loan').tap()
      await expect(sheet).toHaveAttribute('data-tab', 'loan')
      await expect(p.getByTestId('loan-dialog')).toBeVisible()
      await expect(p.getByTestId('negotiation-dialog')).toBeHidden()
      await p.getByTestId('btn-loan-back').tap()
      await expect(sheet).toHaveCount(0)
      await expect(saleCard).toBeVisible()
      await p.getByTestId('btn-card-close').tap()
      await expect(saleCard).toHaveCount(0)
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-2852: a fee sent from the Transfer tab and a loan ask sent from the Loan tab close the sheet and list their talks in Market \u203a Negotiations', async () => {
    test.setTimeout(600_000)
    await toMarketSearch(p)
    await onlyFilter(true, false)
    const saleKey = p.getByTestId(`btn-market-offer-${saleOnly}`)
    await expect(saleKey).toBeVisible({ timeout: 60_000 })
    await saleKey.scrollIntoViewIfNeeded()
    await saleKey.tap()
    await toTransfer(p)
    // a fee within the budget the sheet names, so the offer can be sent whatever the clone's value
    const valueK = Number(await p.getByTestId('fee-value').getAttribute('data-k'))
    const budgetK = Number(await p.getByTestId('fee-budget').getAttribute('data-k'))
    await fillFee(p, Math.floor(Math.min(valueK, budgetK) / 10) * 10)
    await expect(p.getByTestId('btn-fee-offer')).toBeEnabled()
    await p.getByTestId('btn-fee-offer').tap()
    await expect(p.getByTestId('offer-sheet')).toHaveCount(0)

    await onlyFilter(false, true)
    const loanKey = p.getByTestId(`btn-market-offer-${loanOnly}`)
    await expect(loanKey).toBeVisible({ timeout: 60_000 })
    await loanKey.scrollIntoViewIfNeeded()
    await loanKey.tap()
    const sheet = p.getByTestId('offer-sheet')
    await expect(sheet).toHaveAttribute('data-tab', 'loan')
    await p.getByTestId('loan-share-0').tap()
    await expect(p.getByTestId('btn-loan-ask')).toBeEnabled()
    await p.getByTestId('btn-loan-ask').tap()
    await expect(sheet).toHaveCount(0)

    await p.getByTestId('tab-market-negotiations').tap()
    await expect(p.locator(`[data-testid="negotiation"][data-clone="${saleOnly}"][data-side="buyer"]:not([data-kind="loan"])`)).toBeVisible()
    await expect(p.locator(`[data-testid="negotiation"][data-kind="loan"][data-clone="${loanOnly}"][data-side="buyer"]`)).toBeVisible()
    await p.getByTestId('tab-market-search').tap()
  })

  test('UI-2766: a refused Release has its reason under the key', async () => {
    test.setTimeout(300_000)
    await openOwnSquad(p)
    const keepers = p.locator('[data-testid="lineup-list"] [data-testid^="pick-"][data-role="P"]:not([data-age="14"]):not([data-age="15"])')
    const cardOf = async (row: Locator) => p.getByTestId(`open-card-${await row.getAttribute('data-clone')}`)
    const count = await keepers.count()
    expect(count).toBeGreaterThanOrEqual(3)
    let left = count
    for (; left > 0; left--) {
      await (await cardOf(keepers.first())).tap()
      await expect(p.getByTestId('btn-card-release')).toBeVisible()
      if (await p.getByTestId('card-release-blocked').isVisible()) break
      await p.getByTestId('btn-card-release').tap()
      await p.getByTestId('btn-release-confirm').tap()
      await expect(p.getByTestId('card-released')).toBeVisible()
      await p.getByTestId('btn-card-close').tap()
      await expect(keepers).toHaveCount(left - 1)
    }
    await expect(p.getByTestId('card-release-blocked')).toBeVisible()

    const card = p.getByTestId('dialog-card')
    const cell = card.locator('.card-key').filter({ has: p.getByTestId('btn-card-release') })   // the inner locator is read inside each cell
    const button = cell.getByTestId('btn-card-release')
    const reason = cell.getByTestId('card-release-blocked')
    const plural = en['role.P'].toLowerCase()
    await expect(reason).toHaveAttribute('data-reason', 'role-min')
    await expect(reason).toContainText(`${plural}.`)                // the role's plural once, as the role label gives it
    await expect(reason).not.toContainText(`${plural}s`)
    for (const s of SIZES) {
      await resize(p, s.size)
      await expect(reason).toBeVisible()
      const [cb, bb, rb] = [(await cell.boundingBox())!, (await button.boundingBox())!, (await reason.boundingBox())!]
      expect(rb.y, `${s.tag}: the reason under the key`).toBeGreaterThanOrEqual(bb.y + bb.height - 1)
      expect(rb.x, `${s.tag}: the reason left inside its cell`).toBeGreaterThanOrEqual(cb.x - 1)
      expect(rb.x + rb.width, `${s.tag}: the reason right inside its cell`).toBeLessThanOrEqual(cb.x + cb.width + 1)
      expect(rb.x + rb.width, `${s.tag}: the reason inside the viewport`).toBeLessThanOrEqual(p.viewportSize()!.width + 0.5)
      await shot(p, 'card-release', s.tag)
    }
    await p.getByTestId('btn-card-close').tap()
    await expect(card).toHaveCount(0)
    await resize(p, PHONE.viewport)
  })

  test('UI-3313: the card of a non-starter listed for loan says how he stands under the boxes, whole at both sizes, and the line goes when he is unlisted', async () => {
    test.setTimeout(300_000)
    await resize(p, PHONE.viewport)
    const ids = await openOwnSquad(p)
    expect(ids.length).toBeGreaterThan(0)
    const bench = p.locator('li[data-section="bench"] [data-testid^="open-card-"]')
    let opened = false
    for (let i = 0; i < await bench.count() && !opened; i++) {
      const id = Number((await bench.nth(i).getAttribute('data-testid'))!.replace('open-card-', ''))
      const open = p.getByTestId(`open-card-${id}`)
      await open.scrollIntoViewIfNeeded()
      await open.tap()
      const card = p.getByTestId('dialog-card')
      await expect(card).toHaveAttribute('data-clone', String(id))
      await expect(card).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
      if (await card.getByTestId('btn-card-loan-list').isEnabled()) { loanStandingId = id; opened = true; break }
      await p.getByTestId('btn-card-close').tap()
      await expect(card).toHaveCount(0)
    }
    expect(loanStandingId, 'a bench clone who can be listed for loan').toBeGreaterThan(0)
    const card = p.getByTestId('dialog-card')
    const loanList = card.getByTestId('btn-card-loan-list')
    if (!(await loanList.isChecked())) await loanList.tap()
    await expect(loanList).toBeChecked()
    for (const s of SIZES) {
      await resize(p, s.size)
      const line = card.getByTestId('card-loan-standing')
      await expect(line).toBeVisible({ timeout: 30_000 })
      const kind = (await line.getAttribute('data-standing'))!
      expect(STANDING_KINDS).toContain(kind)
      const text = (await line.innerText()).trim()
      expect(text, `${s.tag}: the copy of ${kind}`).toBe(standingCopy(kind, text))
      const boxes = (await card.getByTestId('card-transfer-boxes').boundingBox())!
      const lb = (await line.boundingBox())!
      expect(lb.y, `${s.tag}: the standing under the boxes`).toBeGreaterThanOrEqual(boxes.y + boxes.height - 1)
      expect(await cut(line), `${s.tag}: the standing shows whole`).toBe('')
      const [scroll, inner] = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
      expect(scroll, `${s.tag}: no sideways scroll`).toBeLessThanOrEqual(inner + 1)
      await shot313(p, 'loan-standing', s.tag)
    }
    await resize(p, PHONE.viewport)
    await loanList.tap()
    await expect(loanList).not.toBeChecked()
    await expect(card.getByTestId('card-loan-standing')).toHaveCount(0)
    await loanList.tap()
    await expect(loanList).toBeChecked()
    await expect(card.getByTestId('card-loan-standing')).toBeVisible({ timeout: 30_000 })
    await p.getByTestId('btn-card-close').tap()
    await expect(card).toHaveCount(0)
  })

  test('UI-3314: at matchday 1 the line of the same listed clone reads the winter window\'s date, whole at both sizes', async () => {
    test.setTimeout(600_000)
    expect(loanStandingId).toBeGreaterThan(0)
    await resize(p, PHONE.viewport)
    await simulateToMatchday(p, 1)
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.matchday'], { matchday: 1 }))
    await openOwnCard(p, loanStandingId)
    const card = p.getByTestId('dialog-card')
    const expected = fill(en['offer.loan-refusal.window-closed.winter'], { date: formatDate(winterDayDate(1, 1)), matchday: WINTER_AFTER_MATCHDAY })
    for (const s of SIZES) {
      await resize(p, s.size)
      const line = card.getByTestId('card-loan-standing')
      await expect(line).toBeVisible({ timeout: 30_000 })
      await expect(line).toHaveAttribute('data-standing', 'window-closed')
      await expect(line).toHaveText(expected)
      expect(await cut(line), `${s.tag}: the closed standing shows whole`).toBe('')
      const [scroll, inner] = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
      expect(scroll, `${s.tag}: no sideways scroll`).toBeLessThanOrEqual(inner + 1)
      await shot313(p, 'loan-standing-closed', s.tag)
    }
    await resize(p, PHONE.viewport)
    await p.getByTestId('btn-card-close').tap()
    await expect(card).toHaveCount(0)
  })
})
