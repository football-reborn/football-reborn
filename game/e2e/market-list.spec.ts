// specs/game-ui-market-list.tsv UI-2870…UI-2877: the Market's list at the phone (360×780) and at the MatePad in landscape
// (1200×673). One career on seed e2e-1, at the summer window's first day, serves UI-2870, UI-2873, UI-2874, UI-2875, UI-2876 and
// then UI-2871, which moves the day; the cup save's closed window serves UI-2877. Each state is read at both sizes, ending at the
// phone's. `G286_SHOTS=<folder>` saves a screenshot of each state at each size.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'

import { formatMoney } from '../src/i18n/t.ts'
import { PHONE } from './devices.ts'
import { closeFilters, fillFee, homeOnSeed, homeSettled, nextWindowDay, openFilters, toTransfer, resumeSave } from './flow.ts'
import { cupSave } from './home-saves.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const PHONE_SIZE = { width: 360, height: 780 }
const TABLET = { width: 1200, height: 673 }
const SIZES = [['tablet', TABLET], ['phone', PHONE_SIZE]] as const
const SHOTS = process.env.G286_SHOTS

/** A box on the screen. */
interface Box { left: number; top: number; right: number; bottom: number }

const shot = async (p: Page, name: string, tag: string): Promise<void> => {
  if (!SHOTS) return
  fs.mkdirSync(SHOTS, { recursive: true })
  await p.screenshot({ path: path.join(SHOTS, `${name}-${tag}.png`) })
}

/** Sets the viewport, scrolls the page to its top and waits for the layout to settle. */
async function size(p: Page, viewport: { width: number; height: number }): Promise<void> {
  await p.setViewportSize(viewport)
  await p.evaluate(() => window.scrollTo(0, 0))
  await p.waitForTimeout(300)
}

/** Market ▸ Search, its rows read at the career's current version. */
async function toSearch(p: Page): Promise<void> {
  await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  await p.getByTestId('tab-market-search').tap()
  await expect(p.getByTestId('market-list')).toHaveAttribute('data-current', 'true')
  await expect(p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').first()).toBeVisible()
}

/** The transfer budget less the fees committed now. */
async function budgetK(p: Page): Promise<number> {
  const budget = Number(await p.getByTestId('market-budget').getAttribute('data-k'))
  const committed = await p.getByTestId('market-committed').count() ? Number(await p.getByTestId('market-committed').getAttribute('data-k')) : 0
  return budget - committed
}

/** The row of `id` in the search's list. */
const rowOfId = (p: Page, id: number): Locator =>
  p.locator(`[data-testid="market-list"] > li:has([data-testid="row-clone-${id}"])`)

/** Loads more rows (up to `max`) until the row of `id` is drawn; null when it is not among them. */
async function findRow(p: Page, id: number, max = 300): Promise<Locator | null> {
  const rows = p.locator('[data-testid="market-list"] > li')
  const more = p.getByTestId('btn-market-more')
  let count = await rows.count()
  for (let i = 0; i < max; i++) {
    if (i >= count) {
      if (!(await more.isVisible())) break
      await more.tap()
      await expect.poll(async () => rows.count(), { timeout: 5_000 }).toBeGreaterThan(count)
      count = await rows.count()
      if (i >= count) break
    }
    if (await rows.nth(i).locator(`[data-testid="row-clone-${id}"]`).count()) return rows.nth(i)
  }
  return null
}

/** Whether a row's status line stands inside its box, left of its key and whole. */
async function statusBox(li: Locator): Promise<{ inside: boolean; leftOfKey: boolean; cut: boolean; hasKey: boolean }> {
  return li.evaluate((el) => {
    const status = el.querySelector<HTMLElement>('[data-testid="row-status"]')
    if (!status) return { inside: false, leftOfKey: false, cut: false, hasKey: false }
    const key = el.querySelector<HTMLElement>('[data-testid^="btn-market-negotiate-"], [data-testid^="btn-market-offer-"]')
    const lr = el.getBoundingClientRect(), sr = status.getBoundingClientRect(), kr = key?.getBoundingClientRect() ?? null
    return {
      inside: sr.left >= lr.left - 0.5 && sr.top >= lr.top - 0.5 && sr.right <= lr.right + 0.5 && sr.bottom <= lr.bottom + 0.5,
      leftOfKey: kr === null ? true : sr.right <= kr.left + 1,
      cut: status.scrollWidth <= status.clientWidth + 1,
      hasKey: kr !== null,
    }
  })
}

/** The text of the label enclosing `id`'s field, its credits glyphs and the text after the field. */
async function labelOf(p: Page, id: string): Promise<{ text: string; credits: number; after: string; afterVisible: boolean } | null> {
  return p.getByTestId(id).evaluate((input) => {
    const label = input.closest('label')
    if (!label) return null
    const credits = label.querySelectorAll('svg.credits').length
    const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT)
    let after = '', afterVisible = false
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node as Text
      if (!text.data.trim()) continue
      if (!(input.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING)) continue
      after += text.data
      const parent = text.parentElement
      if (parent && parent.getClientRects().length > 0) afterVisible = true
    }
    return {
      text: (label.textContent ?? '').replace(/\s+/g, ' ').trim(),
      credits,
      after: after.replace(/\s+/g, ' ').trim(),
      afterVisible,
    }
  })
}

test.describe.serial('the Market\'s list on the window', () => {
  let ctx: BrowserContext, p: Page

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(300_000)
    ctx = await newChosenContext(browser, { ...PHONE, baseURL })
    p = await ctx.newPage()
    await homeOnSeed(p, SEED, undefined, 40, true)   // a poor club, so some clones are out of its reach
  })

  test.afterAll(async () => {
    await ctx?.close()
  })

  test('UI-2870: Search stands in a column beside its list at the MatePad and its first row stands whole above the tab bar at the phone', async () => {
    await toSearch(p)
    await size(p, TABLET)
    const m = await p.evaluate(() => {
      const box = (sel: string) => {
        const el = document.querySelector(sel)
        if (!el) return null
        const r = el.getBoundingClientRect()
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
      }
      const head = document.querySelector('header.screen-head')
      const tabs = document.querySelector('nav.tabs')
      const top = head ? head.getBoundingClientRect().bottom : null
      const bottom = tabs ? tabs.getBoundingClientRect().top : null
      const rows = [...document.querySelectorAll('[data-testid="market-list"] > li')]
      const first = rows.length ? rows[0].getBoundingClientRect() : null
      const full = top !== null && bottom !== null
        ? rows.filter((li) => { const r = li.getBoundingClientRect(); return r.top >= top - 0.5 && r.bottom <= bottom + 0.5 }).length
        : 0
      return {
        top, bottom, full, scrollY: window.scrollY,
        boxes: {
          state: box('[data-testid="market-state"]'),
          search: box('[data-testid="tab-market-search"]'),
          finances: box('[data-testid="tab-market-finances"]'),
          name: box('[data-testid="input-market-name"]'),
          roleAll: box('[data-testid="btn-market-role-all"]'),
          filters: box('[data-testid="btn-market-filters"]'),
          list: box('[data-testid="market-list"]'),
          count: box('[data-testid="market-count"]'),
          head: box('[data-testid="market-head"]'),
        },
        firstRow: first ? { left: first.left, top: first.top, right: first.right, bottom: first.bottom } : null,
      }
    })
    expect.soft(m.full, 'tablet: at least nine result rows stand whole between the header and the tab bar').toBeGreaterThanOrEqual(9)
    expect.soft(m.scrollY, 'tablet: the page is at its top').toBe(0)
    const listLeft = m.boxes.list?.left ?? null
    const left = (name: string, b: Box | null): void => {
      if (!b || listLeft === null) { expect.soft(false, `tablet: ${name} stands left of the list`).toBe(true); return }
      expect.soft(b.right, `tablet: ${name} stands left of the list`).toBeLessThanOrEqual(listLeft + 1)
    }
    left('the summary', m.boxes.state)
    left('the Search tab', m.boxes.search)
    left('the Finances tab', m.boxes.finances)
    left('the Name field', m.boxes.name)
    left('the All role chip', m.boxes.roleAll)
    left('the Filters key', m.boxes.filters)
    if (m.boxes.count && m.boxes.head && m.firstRow) {
      expect.soft(m.boxes.count.top, 'tablet: the count line stands above the head').toBeLessThan(m.boxes.head.top)
      expect.soft(m.boxes.head.top, 'tablet: the head stands above the first row').toBeLessThan(m.firstRow.top)
      if (m.top !== null) expect.soft(m.boxes.count.top, 'tablet: the count line stands at the top of the content').toBeLessThanOrEqual(m.top + 40)
    } else {
      expect.soft(false, 'tablet: the count line, the head and the first row have boxes').toBe(true)
    }
    await shot(p, 'market-search', 'tablet')

    await size(p, PHONE_SIZE)
    const phone = await p.evaluate(() => {
      const rows = document.querySelectorAll('[data-testid="market-list"] > li')
      const first = rows.length ? rows[0].getBoundingClientRect() : null
      const tabs = document.querySelector('nav.tabs')?.getBoundingClientRect() ?? null
      return { firstBottom: first ? first.bottom : null, tabsTop: tabs ? tabs.top : null, scrollY: window.scrollY }
    })
    expect.soft(phone.scrollY, 'phone: the page is at its top').toBe(0)
    expect.soft(
      phone.firstBottom !== null && phone.tabsTop !== null && phone.firstBottom <= phone.tabsTop + 0.5,
      'phone: the first row stands whole above the tab bar',
    ).toBe(true)
    await shot(p, 'market-search', 'phone')
    await size(p, PHONE_SIZE)
  })

  test('UI-2873: Search opens with Within your reach pressed and no head marked, its first 60 rows within reach by value highest first; Age sorts the rows within reach, All sorts the whole search, and Within your reach again restores the count; a typed name hides both buttons', async () => {
    await toSearch(p)   // each row starts on Search, so it runs alone too
    await size(p, PHONE_SIZE)
    const budget = await budgetK(p)
    const count = p.getByTestId('market-count')
    const reach = p.getByTestId('btn-market-reach')
    const all = p.getByTestId('btn-market-reach-all')
    const head = p.getByTestId('market-head')
    const more = p.getByTestId('btn-market-more')
    // a row's asking price when he has one, else his market value; a loan-listed clone needs no fee
    const readRows = () => p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').evaluateAll((els) => els.map((e) => {
      const asking = e.querySelector('[data-testid="row-asking"]')?.getAttribute('data-k')
      const value = Number(e.getAttribute('data-value'))
      return {
        value,
        price: Number(asking ?? value),
        loanListed: e.querySelector('[data-testid="row-loan-listed"]') !== null,
        age: Number(e.getAttribute('data-age')),
      }
    }))
    const read60 = async () => {
      let rows = await readRows()
      for (let n = 0; n < 20 && rows.length < 60 && await more.isVisible(); n++) {
        const before = rows.length
        await more.tap()
        await expect.poll(async () => (await readRows()).length, { timeout: 5_000 }).toBeGreaterThan(before)
        rows = await readRows()
      }
      return rows
    }
    // a change to the reach filter or the head's sort starts the pages again, so the rows read are the new order's
    const readNew60 = async () => {
      await expect.poll(async () => (await readRows()).length, { timeout: 5_000 }).toBeLessThanOrEqual(20)
      return read60()
    }
    const withinReach = (r: { price: number; loanListed: boolean }): boolean => r.loanListed || r.price <= budget
    const asc = (xs: number[]): boolean => xs.every((v, i) => i === 0 || v >= xs[i - 1])
    const desc = (xs: number[]): boolean => xs.every((v, i) => i === 0 || v <= xs[i - 1])

    await expect(reach).toHaveAttribute('aria-pressed', 'true')
    await expect(all).toHaveAttribute('aria-pressed', 'false')
    await expect(head.locator('[data-testid^="sort-"][aria-pressed="true"]')).toHaveCount(0)
    const nReach = Number(await count.getAttribute('data-count'))
    const opening = await read60()
    const first60 = opening.slice(0, 60)
    expect.soft(first60.length, 'phone: the first 60 rows, or all when fewer').toBeGreaterThanOrEqual(Math.min(60, nReach))
    expect.soft(first60.every(withinReach), 'phone: the first 60 rows are each within reach or loan-listed').toBe(true)
    expect.soft(desc(first60.map((r) => r.value)), 'phone: the rows are by value, highest first').toBe(true)

    // a tap on Age marks Age and keeps Within your reach pressed: the rows within reach sorted by age
    await head.getByTestId('sort-age').tap()
    await expect(p.getByTestId('market-list')).toHaveAttribute('data-sort', 'age')
    await expect(head.getByTestId('sort-age')).toHaveAttribute('aria-pressed', 'true')
    await expect(reach).toHaveAttribute('aria-pressed', 'true')
    const byAge = await readNew60()
    expect.soft(byAge.every(withinReach), 'phone: with Within your reach pressed, every row read is within reach').toBe(true)
    expect.soft(asc(byAge.map((r) => r.age)), 'phone: with Within your reach pressed, the rows are sorted by age').toBe(true)

    // All keeps Age marked, shows more rows and sorts the whole search by age
    await all.tap()
    await expect(all).toHaveAttribute('aria-pressed', 'true')
    await expect(reach).toHaveAttribute('aria-pressed', 'false')
    await expect(head.getByTestId('sort-age')).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(async () => Number(await count.getAttribute('data-count')), { timeout: 5_000 }).toBeGreaterThan(nReach)
    const whole = await readNew60()
    const whole60 = whole.slice(0, 60)
    expect.soft(whole60.length, 'phone: the first 60 rows with All').toBeGreaterThanOrEqual(60)
    expect.soft(asc(whole60.map((r) => r.age)), 'phone: with All chosen, the first 60 rows are sorted by age').toBe(true)

    // Within your reach again restores the count with Age still marked
    await reach.tap()
    await expect(reach).toHaveAttribute('aria-pressed', 'true')
    await expect(all).toHaveAttribute('aria-pressed', 'false')
    await expect(head.getByTestId('sort-age')).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(async () => Number(await count.getAttribute('data-count')), { timeout: 5_000 }).toBe(nReach)

    for (const [tag, viewport] of SIZES) {
      await size(p, viewport)
      await expect.soft(count, `${tag}: the count line names Within your reach`).toContainText('Within your reach')
      for (const [id, btn] of [['btn-market-reach', reach], ['btn-market-reach-all', all]] as const) {
        const box = await btn.boundingBox()
        expect.soft(box?.height ?? 0, `${tag}: ${id} is at least 44 px high`).toBeGreaterThanOrEqual(44)
      }
      await shot(p, 'market-order', tag)
    }
    await size(p, PHONE_SIZE)

    // a typed name hides both buttons, and clearing it brings them back
    const name = ((await p.locator('[data-testid="market-list"] > li').first().getByTestId('row-name').textContent()) ?? '').trim()
    const field = p.getByTestId('input-market-name')
    await field.fill(name)
    await expect(reach).toHaveCount(0)
    await expect(all).toHaveCount(0)
    await field.fill('')
    await expect(reach).toHaveCount(1)
    await expect(all).toHaveCount(1)
    await size(p, PHONE_SIZE)
  })

  test('UI-3165: with All chosen, Price sorts the whole search by asking price when a clone has one and by his market value otherwise, cheapest then dearest first; with Within your reach chosen, every row read is within reach and sorted dearest then cheapest first; Price stands over the value column on the one-line head', async () => {
    await toSearch(p)   // each row starts on Search, so it runs alone too
    await size(p, PHONE_SIZE)
    const head = p.getByTestId('market-head')
    const priceBtn = head.getByTestId('sort-price')
    await expect(priceBtn).toBeVisible()
    const reach = p.getByTestId('btn-market-reach')
    const all = p.getByTestId('btn-market-reach-all')
    const readRows = () => p.locator('[data-testid="market-list"] > li').evaluateAll((lis) => lis.map((li) => {
      const asking = li.querySelector('[data-testid="row-asking"]')?.getAttribute('data-k')
      const value = li.querySelector('[data-testid="row-value"]')?.getAttribute('data-k')
        ?? li.querySelector('[data-testid^="row-clone-"]')?.getAttribute('data-value')
      const clone = li.querySelector('[data-testid^="row-clone-"]')
      return {
        price: Number(asking ?? value),
        value: Number(clone?.getAttribute('data-value')),
        loanListed: li.querySelector('[data-testid="row-loan-listed"]') !== null,
        free: li.querySelector('[data-testid="row-club"]') === null,
      }
    }))
    const more = p.getByTestId('btn-market-more')
    const first40 = async (): Promise<{ price: number; value: number; loanListed: boolean; free: boolean }[]> => {
      // a change to the reach filter or the head's sort starts the pages again, so the rows read are the new order's
      await expect.poll(async () => (await readRows()).length, { timeout: 5_000 }).toBeLessThanOrEqual(20)
      let rows = await readRows()
      for (let n = 0; n < 20 && rows.length < 40 && await more.isVisible(); n++) {
        const before = rows.length
        await more.tap()
        await expect.poll(async () => (await readRows()).length, { timeout: 5_000 }).toBeGreaterThan(before)
        rows = await readRows()
      }
      expect.soft(rows.length, 'phone: at least 40 rows were read').toBeGreaterThanOrEqual(40)
      return rows.slice(0, 40)
    }
    const nonDecreasing = (xs: number[]): boolean => xs.every((v, i) => i === 0 || v >= xs[i - 1])
    const nonIncreasing = (xs: number[]): boolean => xs.every((v, i) => i === 0 || v <= xs[i - 1])
    const room = await budgetK(p)
    const withinReach = (r: { price: number; loanListed: boolean; free: boolean }): boolean => r.loanListed || r.free || r.price <= room

    // with All chosen, Price's two taps sort the whole search
    if (await all.getAttribute('aria-pressed') !== 'true') await all.tap()
    await expect(all).toHaveAttribute('aria-pressed', 'true')
    await expect(reach).toHaveAttribute('aria-pressed', 'false')
    await priceBtn.tap()
    await expect(p.getByTestId('market-list')).toHaveAttribute('data-sort', 'price')
    await expect(priceBtn).toHaveAttribute('aria-pressed', 'true')
    await expect(head).toHaveAttribute('data-desc', 'false')
    const asc = await first40()
    expect.soft(nonDecreasing(asc.map((r) => r.price)), 'phone: with All chosen, a tap on Price puts the cheapest first').toBe(true)

    await priceBtn.tap()
    await expect(head).toHaveAttribute('data-desc', 'true')
    const desc = await first40()
    expect.soft(nonIncreasing(desc.map((r) => r.price)), 'phone: with All chosen, a second tap on Price puts the dearest first').toBe(true)

    // with Within your reach chosen, every row read is within reach and sorted by price
    await reach.tap()
    await expect(reach).toHaveAttribute('aria-pressed', 'true')
    await expect(all).toHaveAttribute('aria-pressed', 'false')
    await expect(head).toHaveAttribute('data-desc', 'true')
    const reachDesc = await first40()
    expect.soft(reachDesc.every(withinReach), 'phone: with Within your reach chosen, every row read is within reach').toBe(true)
    expect.soft(nonIncreasing(reachDesc.map((r) => r.price)), 'phone: with Within your reach chosen, the rows are sorted by price, dearest first').toBe(true)

    await priceBtn.tap()
    await expect(head).toHaveAttribute('data-desc', 'false')
    const reachAsc = await first40()
    expect.soft(reachAsc.every(withinReach), 'phone: with Within your reach chosen, every row read is within reach').toBe(true)
    expect.soft(nonDecreasing(reachAsc.map((r) => r.price)), 'phone: with Within your reach chosen, the rows are sorted by price, cheapest first').toBe(true)
    await expect(head.getByTestId('sort-price')).toHaveAttribute('aria-pressed', 'true')

    await size(p, PHONE_SIZE)
    const phone = await p.evaluate(() => {
      const box = (el: Element | null) => {
        if (!el) return null
        const r = el.getBoundingClientRect()
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
      }
      const head = document.querySelector('[data-testid="market-head"]')
      const price = document.querySelector('[data-testid="sort-price"]')
      const name = document.querySelector('[data-testid="sort-name"]')
      const label = price?.querySelector('[data-col="price"]') ?? null
      return {
        head: box(head), price: box(price), name: box(name),
        priceCut: price ? price.scrollWidth > price.clientWidth + 1 : true,
        labelCut: label ? label.scrollWidth > label.clientWidth + 1 : true,
      }
    })
    expect.soft(Boolean(phone.head && phone.price && phone.name), 'phone: the head, Price and Name have boxes').toBe(true)
    if (phone.head && phone.price && phone.name) {
      expect.soft(Math.abs(phone.price.top - phone.name.top), "phone: Price is on Name's line").toBeLessThanOrEqual(4)
      expect.soft(phone.price.height, 'phone: Price is at least 44 px high').toBeGreaterThanOrEqual(44)
      expect.soft(
        phone.price.left >= phone.head.left - 0.5 && phone.price.right <= phone.head.right + 0.5
          && phone.price.top >= phone.head.top - 0.5 && phone.price.bottom <= phone.head.bottom + 0.5,
        'phone: Price stands inside the head',
      ).toBe(true)
      expect.soft(phone.price.left >= phone.name.right - 0.5 || phone.price.right <= phone.name.left + 0.5, 'phone: Price does not overlap Name').toBe(true)
    }
    expect.soft(phone.priceCut, 'phone: Price is not cut').toBe(false)
    expect.soft(phone.labelCut, 'phone: the Price label is not cut').toBe(false)

    await shot(p, 'market-price', 'phone')
    await size(p, TABLET)
    const tablet = await p.evaluate(() => {
      const price = document.querySelector('[data-testid="sort-price"]')?.getBoundingClientRect() ?? null
      const value = document.querySelector('[data-testid="market-list"] [data-testid="row-value"]')?.getBoundingClientRect() ?? null
      const label = document.querySelector('[data-testid="market-head"] [data-testid="head-extra-value"]')
      return { priceRight: price?.right ?? null, valueRight: value?.right ?? null, valueLabelShown: label ? label.getClientRects().length > 0 : false }
    })
    expect.soft(tablet.priceRight !== null && tablet.valueRight !== null, "tablet: Price and the row's value have boxes").toBe(true)
    if (tablet.priceRight !== null && tablet.valueRight !== null) {
      expect.soft(Math.abs(tablet.priceRight - tablet.valueRight), 'tablet: Price right-aligns over the value column').toBeLessThanOrEqual(2)
    }
    expect.soft(tablet.valueLabelShown, 'tablet: the Value label yields its place to Price').toBe(false)
    await shot(p, 'market-price', 'landscape')
    await size(p, PHONE_SIZE)
  })

  test('UI-2874: the summary names the budget, wage budget, still free, squad and open talks, and the count line only the clones and the order', async () => {
    await toSearch(p)   // each row starts on Search, so it runs alone too
    for (const [tag, viewport] of SIZES) {
      await size(p, viewport)
      const state = p.getByTestId('market-state')
      await expect.soft(state, `${tag}: the summary section is visible`).toBeVisible()
      for (const id of ['market-budget', 'market-wage-budget', 'market-wage-room', 'market-squad', 'market-open']) {
        await expect.soft(state.getByTestId(id), `${tag}: ${id} stands in the summary`).toHaveCount(1)
        await expect.soft(p.getByTestId(id), `${tag}: ${id} stands once on the page`).toHaveCount(1)
      }
      await expect.soft(state, `${tag}: the summary names the wage budget a season`).toContainText('Wage budget a season')
      await expect.soft(state, `${tag}: the summary names what is still free`).toContainText('Still free')
      expect.soft(await p.getByTestId('screen-market').innerText(), `${tag}: no text on the Market reads Wage room`).not.toMatch(/wage room/i)
      const count = p.getByTestId('market-count')
      const text = ((await count.textContent()) ?? '').replace(/\s+/g, ' ').trim()
      expect.soft(text, `${tag}: the count line reads the clones and the reach filter`).toMatch(/^\d[\d,]* clones\s*Within your reach\s*All$/)
      await expect.soft(count.locator('[data-k]'), `${tag}: the count line holds no figure`).toHaveCount(0)
      if (tag === 'phone') {
        // the head keeps POS and NAME over the rows' first line and the figures' labels over the second (UI-306), with no third line
        const head = await p.getByTestId('market-head').evaluate((el) => {
          const top = (col: string): number | null => {
            const c = el.querySelector<HTMLElement>(`[data-col="${col}"]`)
            return c && c.getClientRects().length > 0 ? c.getBoundingClientRect().top : null
          }
          const extra = [...el.querySelectorAll('[data-testid="head-extra"]')].some((e) => e.getClientRects().length > 0)
          return { pos: top('position'), name: top('name'), figures: ['age', 'technical', 'physical', 'mental', 'tactical', 'goalkeeping'].map(top), extra }
        })
        expect.soft(head.extra, 'phone: the head has no line naming the club and the value').toBe(false)
        const figures = head.figures.filter((t): t is number => t !== null)
        expect.soft(figures.length, 'phone: the six figures have their labels').toBe(6)
        if (head.pos !== null && head.name !== null && figures.length) {
          expect.soft(Math.abs(head.pos - head.name), 'phone: POS and NAME on one line').toBeLessThanOrEqual(4)
          expect.soft(Math.max(...figures) - Math.min(...figures), 'phone: the six figures\' labels on one line').toBeLessThanOrEqual(4)
          expect.soft(Math.min(...figures) - head.pos, 'phone: the figures\' labels on the line under POS and NAME').toBeGreaterThan(8)
        } else {
          expect.soft(false, 'phone: POS and NAME are shown').toBe(true)
        }
      }
      await shot(p, 'market-summary', tag)
    }
    await size(p, PHONE_SIZE)
  })

  test('UI-2875: the Filters key stands beside the Name field and opens a sheet whose value and wage fields take millions and thousands', async () => {
    await toSearch(p)   // each row starts on Search, so it runs alone too
    for (const [tag, viewport] of SIZES) {
      await size(p, viewport)
      const filters = p.getByTestId('btn-market-filters')
      await expect.soft(filters, `${tag}: the Filters key is visible`).toBeVisible()
      const [filterBox, nameBox] = [await filters.boundingBox(), await p.getByTestId('input-market-name').boundingBox()]
      if (filterBox && nameBox) {
        const cy = filterBox.y + filterBox.height / 2
        expect.soft(cy, `${tag}: the Filters key stands beside the Name field`).toBeGreaterThanOrEqual(nameBox.y - 0.5)
        expect.soft(cy, `${tag}: the Filters key stands beside the Name field`).toBeLessThanOrEqual(nameBox.y + nameBox.height + 0.5)
      } else {
        expect.soft(false, `${tag}: the Filters key and the Name field have boxes`).toBe(true)
      }
    }

    await size(p, PHONE_SIZE)
    const list = p.getByTestId('market-list')
    const topBefore = (await list.boundingBox())?.y ?? NaN
    await p.getByTestId('btn-market-filters').tap()
    await expect(p.getByTestId('market-filters-sheet')).toBeVisible()
    await expect(p.getByTestId('market-filters-sheet').getByTestId('market-filters-panel')).toBeVisible()
    const topAfter = (await list.boundingBox())?.y ?? NaN
    expect.soft(Math.abs(topAfter - topBefore), 'phone: the list stays where it was under the sheet').toBeLessThanOrEqual(1)
    for (const [id, title, unit] of [
      ['input-market-max-value', 'Highest value', 'M'],
      ['input-market-max-wage', 'Highest wage a season', 'k'],
    ] as const) {
      const label = await labelOf(p, id)
      if (!label) { expect.soft(false, `phone: ${id} stands in a label`).toBe(true); continue }
      expect.soft(label.text, `phone: ${id}'s label names the field`).toContain(title)
      expect.soft(label.text, `phone: ${id}'s label does not read in k`).not.toMatch(/in k/i)
      expect.soft(label.credits, `phone: ${id}'s label carries the credits glyph`).toBe(1)
      expect.soft(label.after, `phone: ${id}'s label shows ${unit} after the field`).toContain(unit)
      expect.soft(label.afterVisible, `phone: ${id}'s ${unit} after the field is visible`).toBe(true)
    }
    await shot(p, 'market-filters', 'phone')
    const count = p.getByTestId('market-count')
    const before = await count.getAttribute('data-count')
    await p.getByTestId('input-market-max-value').fill('2.5')
    await expect(count).not.toHaveAttribute('data-count', before!)
    const maxRowValue = await p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').evaluateAll((els) =>
      els.reduce((m, e) => Math.max(m, Number(e.getAttribute('data-value'))), 0))
    expect.soft(maxRowValue, 'phone: every row\'s value is within 2.5M').toBeLessThanOrEqual(2500)
    const afterValue = Number(await count.getAttribute('data-count'))
    await p.getByTestId('input-market-max-wage').fill('300')
    await expect.poll(async () => Number(await count.getAttribute('data-count')), { timeout: 10_000 }).toBeLessThanOrEqual(afterValue)
    const n = await count.getAttribute('data-count')
    const done = p.getByTestId('btn-market-filters-done')
    await expect(done).toHaveText(`Show ${n} clones`)
    await done.tap()
    await expect(p.getByTestId('market-filters-sheet')).toBeHidden()
    await expect(p.getByTestId('market-filters-count')).toHaveText('2')
    await expect(p.getByTestId('market-filters-summary')).toHaveText('Value up to ₵2.5M · Wage up to ₵300k a season')

    await size(p, TABLET)
    await p.getByTestId('btn-market-filters').tap()
    await expect(p.getByTestId('market-filters-sheet')).toBeVisible()
    await shot(p, 'market-filters', 'tablet')
    await closeFilters(p, 'market')
    await expect(p.getByTestId('market-filters-sheet')).toBeHidden()

    await size(p, PHONE_SIZE)
    await openFilters(p, 'market')
    const beforeClear = Number(await count.getAttribute('data-count'))
    await p.getByTestId('input-market-max-value').fill('')
    await p.getByTestId('input-market-max-wage').fill('')
    await expect.poll(async () => Number(await count.getAttribute('data-count')), { timeout: 10_000 }).toBeGreaterThan(beforeClear)
    await closeFilters(p, 'market')
    await size(p, PHONE_SIZE)
  })

  test('UI-2876: with Free agents set the list names no club and every row keeps its value; off, a free agent\'s row reads Free agent', async () => {
    await toSearch(p)   // each row starts on Search, so it runs alone too
    await size(p, PHONE_SIZE)
    const count = p.getByTestId('market-count')
    const before = await count.getAttribute('data-count')
    await openFilters(p, 'market')
    const free = p.getByTestId('check-market-free')
    await expect(free).not.toBeChecked()
    // the two listings, the clones in their contract's last season, then the clones with no club
    const boxes = p.locator('[aria-labelledby="market-availability"] input')
    expect(await boxes.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).toEqual(['check-market-listed', 'check-market-loan', 'check-market-expiring', 'check-market-free'])
    await free.tap()
    await expect(free).toBeChecked()
    await expect(count).not.toHaveAttribute('data-count', before!)
    await closeFilters(p, 'market')

    for (const [tag, viewport] of SIZES) {
      await size(p, viewport)
      expect.soft(await p.getByTestId('market-list').innerText(), `${tag}: no row reads Free agent`).not.toContain('Free agent')
      const text = ((await count.textContent()) ?? '').replace(/\s+/g, ' ').trim()
      expect.soft(text, `${tag}: the count line reads N free agents`).toMatch(/^\d[\d,]* free agents?/)
      await expect.soft(p.getByTestId('market-head').getByTestId('head-extra-club'), `${tag}: the head names no club`).toHaveCount(0)
      const missing = await p.locator('[data-testid="market-list"] > li').evaluateAll((els) =>
        els.filter((li) => !li.querySelector('[data-testid="row-value"]')).length)
      expect.soft(missing, `${tag}: every row shows its value`).toBe(0)
      await shot(p, 'market-free-agents', tag)
    }

    await size(p, PHONE_SIZE)
    // the first free agent's name, searched with the filter off: free agents are worth little, so in the market value's order
    // they stand far down the whole search (a typed name keeps every matching clone, whatever the reach)
    const agent = p.locator('[data-testid="market-list"] > li').first()
    const agentId = (await agent.locator('[data-testid^="row-clone-"]').getAttribute('data-testid'))!
    const agentName = ((await agent.getByTestId('row-name').textContent()) ?? '').trim()
    const beforeOff = await count.getAttribute('data-count')
    await openFilters(p, 'market')
    await free.tap()
    await expect(free).not.toBeChecked()
    await expect(count).not.toHaveAttribute('data-count', beforeOff!)
    await closeFilters(p, 'market')

    const field = p.getByTestId('input-market-name')
    await field.fill(agentName)
    const li = p.locator('[data-testid="market-list"] > li').filter({ has: p.getByTestId(agentId) })
    await expect(li, 'phone: the free agent\'s row among the search').toHaveCount(1)
    await expect(li.getByTestId('row-club'), 'phone: the free agent\'s row names no club').toHaveCount(0)
    await expect(li.getByTestId('row-extra'), 'phone: a free agent\'s row reads Free agent').toContainText('Free agent')
    await shot(p, 'market-free-agents-off', 'phone')
    await field.fill('')
    await size(p, PHONE_SIZE)
  })

  test('UI-2871: an offer at the market value leaves the row reading Offered … waiting, and the next day names what the talks hold', async () => {
    test.setTimeout(300_000)
    await toSearch(p)   // each row starts on Search, so it runs alone too
    await size(p, PHONE_SIZE)
    const budget = await budgetK(p)
    const rows = p.locator('[data-testid="market-list"] > li')
    const more = p.getByTestId('btn-market-more')
    // the rows drawn read in one pass, a page more at a time, up to 300 rows: the first club clone within the budget with an Offer key
    const pick = () => rows.evaluateAll((lis, cap) => {
      for (const li of lis) {
        const row = li.querySelector('[data-testid^="row-clone-"]')
        if (!row || !li.querySelector('[data-testid="row-club"]')) continue
        const id = Number(row.getAttribute('data-testid')!.replace('row-clone-', '')), value = Number(row.getAttribute('data-value'))
        const key = li.querySelector<HTMLElement>(`[data-testid="btn-market-offer-${id}"]`)
        if (value <= cap && key && key.offsetParent !== null) return { id, value }
      }
      return null
    }, budget * 0.9)
    let target = await pick()
    for (let n = 0; n < 15 && !target && await rows.count() < 300 && await more.isVisible(); n++) {
      const before = await rows.count()
      await more.tap()
      await expect.poll(async () => rows.count(), { timeout: 10_000 }).toBeGreaterThan(before)
      target = await pick()
    }
    expect(target, 'phone: an affordable club clone with an Offer key').not.toBeNull()
    const { id, value } = target!
    const key = p.getByTestId(`btn-market-offer-${id}`)
    await key.scrollIntoViewIfNeeded()
    await key.tap()
    await toTransfer(p)
    await expect(p.getByTestId('offer-sheet')).toBeVisible()
    // the sheet starts a listed clone at his asking price, which may be above the budget; the offer is his market value
    await fillFee(p, value)
    await p.getByTestId('btn-fee-offer').tap()
    const dismissed = async (): Promise<boolean> => {
      const sheet = p.getByTestId('offer-sheet'), dialog = p.getByTestId('negotiation-dialog')
      return (await sheet.count() === 0 || await sheet.isHidden()) && (await dialog.count() === 0 || await dialog.isHidden())
    }
    try {
      await expect.poll(dismissed, { timeout: 30_000 }).toBe(true)
    } catch {
      const back = p.locator('[data-testid="btn-fee-back"]:visible').first()
      if (await back.count()) await back.tap()
      await expect.poll(dismissed, { timeout: 30_000 }).toBe(true)
    }

    const negotiate = p.getByTestId(`btn-market-negotiate-${id}`)
    await expect(negotiate).toBeVisible({ timeout: 30_000 })
    const row = rowOfId(p, id)
    await expect(row).toHaveCount(1)
    const status = row.getByTestId('row-status')
    await expect(status).toHaveAttribute('data-state', 'waiting')
    const text = (await status.innerText()).replace(/\s+/g, ' ').trim()
    expect(text, 'phone: the status line names the fee offered').toBe(`Offered ${formatMoney(value)} · waiting for their answer`)
    await expect(status.locator('svg.credits')).toHaveCount(1)
    for (const [tag, viewport] of SIZES) {
      await size(p, viewport)
      await row.evaluate((e) => e.scrollIntoView({ block: 'center' }))
      const m = await statusBox(row)
      expect.soft(m.hasKey, `${tag}: the row keeps its Negotiate key`).toBe(true)
      expect.soft(m.inside, `${tag}: the status line stands inside its row`).toBe(true)
      expect.soft(m.leftOfKey, `${tag}: the status line stands left of the row's key`).toBe(true)
      expect.soft(m.cut, `${tag}: the status line is not cut`).toBe(true)
      await shot(p, 'market-offer-sent', tag)
    }

    await size(p, PHONE_SIZE)
    await p.getByTestId('tab-home').tap()
    await homeSettled(p, 60_000)
    await nextWindowDay(p)
    await homeSettled(p, 60_000)
    await toSearch(p)
    const after = await findRow(p, id)
    if (after) {
      const status2 = after.getByTestId('row-status')
      await expect(status2).toBeVisible()
      const state = await status2.getAttribute('data-state')
      expect(['waiting', 'counter', 'terms', 'agreed', 'refused', 'ended'], 'phone: the status line names the state of the talks').toContain(state)
      expect((await status2.innerText()).trim(), 'phone: the status line has text').not.toBe('')
      for (const [tag, viewport] of SIZES) {
        await size(p, viewport)
        await after.evaluate((e) => e.scrollIntoView({ block: 'center' }))
        const m = await statusBox(after)
        expect.soft(m.inside, `${tag}: the status line stands inside its row`).toBe(true)
        expect.soft(m.leftOfKey, `${tag}: the status line stands left of the row's key`).toBe(true)
        expect.soft(m.cut, `${tag}: the status line is not cut`).toBe(true)
        await shot(p, 'market-offer-answered', tag)
      }
    }
    await size(p, PHONE_SIZE)
  })
})

test.describe.serial('the Market\'s list on a closed window', () => {
  let ctx: BrowserContext, p: Page

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    ctx = await newChosenContext(browser, { ...PHONE, baseURL })
    p = await ctx.newPage()
    const save = await cupSave()
    await resumeSave(p, save)
  })

  test.afterAll(async () => {
    await ctx?.close()
  })

  test('UI-2877: the closed window names the next one above the tabs, and Why shows and hides the sentences on each tab', async () => {
    await toSearch(p)
    const closed = p.getByTestId('market-closed')
    const why = p.getByTestId('btn-market-why')
    const joins = p.getByTestId('market-joins')
    for (const [tag, viewport] of SIZES) {
      await size(p, viewport)
      await expect.soft(closed, `${tag}: the closed-window line is visible`).toBeVisible()
      await expect(closed).toHaveAttribute('data-next', 'winter')
      await expect.soft(closed, `${tag}: the closed-window line names the next window`).toContainText('Window closed · next: the winter window, after matchday 19')
      await expect.soft(why, `${tag}: the Why key is visible`).toBeVisible()
      await expect(why).toHaveAttribute('aria-expanded', 'false')
      await expect.soft(joins, `${tag}: the sentences stay hidden before Why`).toBeHidden()
      await expect.soft(closed, `${tag}: one closed-window line on the page`).toHaveCount(1)
      if (tag === 'phone') {
        const [cb, tb] = [await closed.boundingBox(), await p.getByTestId('tab-market-search').boundingBox()]
        if (cb && tb) expect.soft(cb.y + cb.height, 'phone: the closed-window line stands above the tabs').toBeLessThanOrEqual(tb.y + 0.5)
        else expect.soft(false, 'phone: the closed-window line and the Search tab have boxes').toBe(true)
      }
      await shot(p, 'market-closed', tag)
    }

    await size(p, PHONE_SIZE)
    await why.tap()
    await expect(why).toHaveAttribute('aria-expanded', 'true')
    await expect(p.getByTestId('market-why')).toBeVisible()
    await expect(joins).toBeVisible()
    await expect(joins).toHaveText('Purchases and signings agreed now take effect on the first day of the winter window.')
    await shot(p, 'market-why', 'phone')
    await why.tap()
    await expect(joins).toBeHidden()

    for (const [tag, viewport] of SIZES) {
      await size(p, viewport)
      for (const tab of ['tab-market-negotiations', 'tab-market-finances'] as const) {
        await p.getByTestId(tab).tap()
        await expect.soft(closed, `${tag} ${tab}: one closed-window line on the page`).toHaveCount(1)
        await expect.soft(closed, `${tag} ${tab}: the closed-window line is visible`).toBeVisible()
        await expect.soft(joins, `${tag} ${tab}: the sentences stay hidden`).toBeHidden()
        await shot(p, `market-${tab.replace('tab-market-', '')}`, tag)
      }
    }

    await size(p, PHONE_SIZE)
    await p.getByTestId('tab-market-search').tap()
    await expect(p.getByTestId('market-list')).toHaveAttribute('data-current', 'true')
    await p.getByTestId('btn-market-reach-all').tap()
    await p.evaluate(() => window.scrollTo(0, 0))
    await p.waitForTimeout(300)
    // the place of the first row, with the height of a row without marks: the dearest clone may be for sale or injured, and each
    // mark takes a line
    const [rows, tabs] = await Promise.all([
      p.locator('[data-testid="market-list"] > li').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { y: r.y, height: r.height } })),
      p.locator('nav.tabs').boundingBox(),
    ])
    if (rows.length > 0 && tabs) expect.soft(rows[0].y + Math.min(...rows.map((r) => r.height)), 'phone: a first row without marks stands whole above the tab bar').toBeLessThanOrEqual(tabs.y + 0.5)
    else expect.soft(false, 'phone: the first row and the tab bar have boxes').toBe(true)
    await size(p, PHONE_SIZE)
  })
})
