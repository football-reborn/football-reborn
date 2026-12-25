// The lineup, the lists and the transfer talks (specs UI-331…UI-340). One career on seed e2e-1 on an Android phone (360×780, DPR 3,
// touch) reaches Home after the draft; each row checks the phone, the MatePad in landscape (1200×673) and, where a list wraps, in
// portrait (789×1084), the page resized on the same career. `G13AA_RED=1` marks every row as expected to fail, for the run on
// main's code. `G13AA_SHOTS=<folder>` saves each screen changed as `<screen>-<phone|landscape|portrait>.png` there.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { formatMoney } from '../src/i18n/t.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { bootReady, closeFilters, fillFee, newCareer, openFilters, toTransfer } from './flow.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const SEED = 'e2e-1'
const RED = process.env.G13AA_RED === '1'
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const
const NO_PORTRAIT = SIZES.filter((s) => s.tag !== 'portrait')

/** Start → the first coach → his first name → Draw all → the suggested club → Start career → Auto-complete → Home. */
async function toHome(p: Page): Promise<void> {
  await p.goto(`/?seed=${SEED}&pace=40`)
  await bootReady(p)
  await newCareer(p)
  await p.locator('[data-testid^="row-coach-"]').first().tap()
  await p.getByTestId('btn-choose-coach').tap()
  await expect(p.getByTestId('input-first-name')).not.toHaveValue('')
  await p.getByTestId('btn-draw-world').tap()
  await p.getByTestId('btn-tt-continue').tap()
  await p.getByTestId('btn-draw-all').tap()
  await expect(p.locator('[data-testid^="row-club-"][aria-pressed="true"]')).toHaveCount(1)
  await p.getByTestId('btn-start-career').tap()
  await expect(p.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await p.getByTestId('btn-auto-complete').tap()
  await expect(p.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
}

async function openSquad(p: Page): Promise<void> {
  if (!(await p.getByTestId('screen-squad').isVisible())) await p.getByTestId('tab-squad').tap()
  await expect(p.getByTestId('lineup')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
  await expect(p.locator('[data-testid="lineup-list"] li[data-section="stands"]').first()).toBeVisible()
}

async function openSearch(p: Page): Promise<void> {
  if (!(await p.getByTestId('screen-market').isVisible())) await p.getByTestId('tab-market').tap()
  await p.getByTestId('tab-market-search').tap()
  await expect(p.getByTestId('market-list').locator('.dt-row').first()).toBeVisible({ timeout: 30_000 })
}

const SHOTS = process.env.G13AA_SHOTS
/** With G13AA_SHOTS, the screen at each size, `scrollTo` (a test id, or a locator's selector) brought to the top or `center`. */
async function shots(p: Page, screen: string, scrollTo?: string, block: 'start' | 'center' = 'start'): Promise<void> {
  if (!SHOTS) return
  for (const s of SIZES) {
    await resize(p, s.size)
    if (scrollTo) await p.locator(/^[[.#]/.test(scrollTo) ? scrollTo : `[data-testid="${scrollTo}"]`).first().evaluate((el, b) => el.scrollIntoView({ block: b }), block)
    else await p.evaluate(() => window.scrollTo(0, 0))
    await p.waitForTimeout(150)
    await p.screenshot({ path: `${SHOTS}/${screen}-${s.tag}.png` })
  }
  await resize(p, PHONE.viewport)
}

/** The lineup's sections: each with its own head under its title, each head label within 2 px of its figures' edge in that
 * section's rows (the left edge for text, the right edge for numbers). One line a failure. */
function sectionHeads(): string[] {
  const out: string[] = []
  const textBox = (el: Element): DOMRect | null => {
    const r = document.createRange(); r.selectNodeContents(el)
    const b = r.getBoundingClientRect()
    return b.width > 0 && b.height > 0 && (el.textContent ?? '').trim() ? b : null
  }
  const NUMERIC = /^[\s\d.,:₵+\-−%MkK]+$/
  for (const sec of document.querySelectorAll('[data-testid="lineup-list"] section[data-testid^="section-"]')) {
    const name = sec.getAttribute('data-testid')!.replace('section-', '')
    const heads = [...sec.querySelectorAll('.dt-head')]
    if (heads.length !== 1) { out.push(`${name}: ${heads.length} heads`); continue }
    const head = heads[0]
    if (head.getAttribute('data-testid') !== `lineup-head-${name}`) out.push(`${name}: the head is "${head.getAttribute('data-testid')}"`)
    const title = sec.querySelector('.pick-head')!.getBoundingClientRect(), hb = head.getBoundingClientRect()
    if (hb.top < title.bottom - 1) out.push(`${name}: the head starts above its title's foot`)
    const rows = [...sec.querySelectorAll('.dt-row')].slice(0, 12)
    if (rows.length && rows[0].getBoundingClientRect().top < hb.bottom - 1) out.push(`${name}: the first row starts above the head's foot`)
    // the starters, the bench and the clones joining keep their own order: their heads are labels; the stands', the unavailable
    // clones' and the academy's sort
    const sorts = head.querySelectorAll('[data-testid^="sort-"]').length
    if ((name === 'stands' || name === 'unavailable' || name === 'academy') !== sorts > 0) out.push(`${name}: ${sorts} sort keys`)
    for (const l of head.querySelectorAll('[data-col]')) {
      const key = l.getAttribute('data-col')!, lb = textBox(l)
      if (!lb) continue
      // UI-340: the name's figure is the name past the shirt number, which has its own label
      const figOf = (r: Element) => { const c = r.querySelector(`[data-col="${key}"]`); return key === 'name' && c?.querySelector('.shirt') ? c.querySelector('.dt-dna') : c }
      const figs = rows.map(figOf).filter((c): c is Element => !!c).map((c) => ({ c, b: textBox(c) })).filter((f) => f.b) as { c: Element; b: DOMRect }[]
      if (!figs.length) continue
      const edge = figs.filter((f) => NUMERIC.test((f.c as HTMLElement).innerText)).length >= figs.length * 0.6 ? 'right' : 'left'
      const off = figs.map((f) => lb[edge] - f.b[edge]).filter((d) => Math.abs(d) > 2)
      if (off.length) out.push(`${name}: "${l.textContent}" ${off.length} of ${figs.length} rows off by up to ${Math.max(...off.map(Math.abs)).toFixed(1)} px on the ${edge} edge`)
    }
  }
  return out
}

/** The head of each list in `root` that draws shirt numbers: a number label whose text is centred within 2 px over the rows'
 * number cells, in the head over the first row, before the name's label on its line and clear of the position's label (after
 * it where the position leads the line, as on the phone). One line a failure. */
function numberHeads(root: Element, args: { label: string; lists: string }): string[] {
  const out: string[] = []
  const textBox = (el: Element): DOMRect | null => {
    const r = document.createRange(); r.selectNodeContents(el)
    const b = r.getBoundingClientRect()
    return b.width > 0 && b.height > 0 && (el.textContent ?? '').trim() ? b : null
  }
  const sameLine = (a: DOMRect, b: DOMRect) => a.top < b.bottom - 1 && a.bottom > b.top + 1
  const lists = [...root.querySelectorAll(args.lists)]
  if (!lists.length) out.push(`no list matches ${args.lists}`)
  for (const list of lists) {
    const id = list.getAttribute('data-testid') ?? list.className
    const head = list.querySelector('.dt-head')
    const cells = [...list.querySelectorAll('.dt-row .dt-name .shirt')].slice(0, 12).map((c) => c.getBoundingClientRect()).filter((b) => b.width > 0)
    if (!head || !cells.length) { out.push(`${id}: ${head ? 'no number cells' : 'no head'}`); continue }
    const label = head.querySelector('[data-testid="head-shirt"]')
    const lb = label && textBox(label)
    if (!label || !lb) { out.push(`${id}: no number label in the head`); continue }
    if ((label.textContent ?? '').trim() !== args.label) out.push(`${id}: the number label reads "${label.textContent}"`)
    const mid = lb.left + lb.width / 2
    const off = cells.map((c) => c.left + c.width / 2 - mid).filter((d) => Math.abs(d) > 2)
    if (off.length) out.push(`${id}: the label's centre is off ${off.length} of ${cells.length} number cells by up to ${Math.max(...off.map(Math.abs)).toFixed(1)} px`)
    const first = list.querySelector('.dt-row')!.getBoundingClientRect()
    if (lb.bottom > first.top + 1) out.push(`${id}: the label's foot is under the first row's top`)
    const name = head.querySelector('[data-col="name"]'), pos = head.querySelector('[data-col="position"]')
    const nb = name && textBox(name), pb = pos && textBox(pos)
    if (!nb || !pb) { out.push(`${id}: no name or position label`); continue }
    if (!sameLine(lb, nb)) out.push(`${id}: the number label is not on the name label's line`)
    if (lb.right > nb.left + 0.5) out.push(`${id}: the number label ends ${(lb.right - nb.left).toFixed(1)} px past the name label's start`)
    if (sameLine(lb, pb) && lb.left < pb.right && lb.right > pb.left) out.push(`${id}: the number label overlaps the position label`)
    if (sameLine(pb, nb) && pb.right <= nb.left && lb.left < pb.right - 0.5) out.push(`${id}: the number label starts before the position label's end`)
  }
  return out
}

/** Every mark of every row of the lists on the screen: under the row's name, the first at the name's left edge within 1 px. */
function marksUnderName(): { marks: number; failures: string[] } {
  const failures: string[] = []
  let marks = 0
  for (const row of document.querySelectorAll('.dt-row')) {
    const found = [...row.querySelectorAll('[data-testid="row-mark"]')].map((m) => m.getBoundingClientRect()).filter((b) => b.width > 0)
    if (!found.length) continue
    marks += found.length
    const nameEl = row.querySelector('.dt-dna')
    if (!nameEl) continue
    const r = document.createRange(); r.selectNodeContents(nameEl)
    const name = r.getBoundingClientRect()
    const label = (nameEl.textContent ?? '').trim()
    for (const b of found) if (b.top < name.bottom - 1) failures.push(`${label}: a mark at ${b.top.toFixed(1)} beside the name, whose foot is at ${name.bottom.toFixed(1)}`)
    const left = Math.min(...found.map((b) => b.left))
    if (Math.abs(left - name.left) > 1) failures.push(`${label}: the marks start ${(left - name.left).toFixed(1)} px from the name's left edge`)
  }
  return { marks, failures }
}

test.describe('the lineup, the lists and the transfer talks, on the phone and the MatePad', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p)
  })
  test.afterAll(async () => { await p.context().close() })
  test.beforeEach(() => { test.fail(RED, 'red on main\'s code') })

  test('UI-331: Squad\'s lineup puts a head over each section, under its title, each label over its figures in that section\'s rows, at the phone and the MatePad in landscape and in portrait', async () => {
    await openSquad(p)
    for (const s of SIZES) {
      await resize(p, s.size)
      await p.evaluate(() => window.scrollTo(0, 0))
      expect.soft(await p.evaluate(sectionHeads), s.tag).toEqual([])
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-332: Squad has no "?" key beside Auto-pick, nor any hexagon help key, at the phone and the MatePad in landscape; Auto-pick is the key under the pitch', async () => {
    await openSquad(p)
    for (const s of NO_PORTRAIT) {
      await resize(p, s.size)
      // the "?" key went with Auto-pick's section; its text is in the sheet Auto-pick's key opens
      await expect.soft(p.getByTestId('btn-auto-help'), `${s.tag}: the "?" key`).toHaveCount(0)
      await expect.soft(p.locator('.help-key, .help-hex'), `${s.tag}: a hexagon help key`).toHaveCount(0)
      await expect.soft(p.getByTestId('btn-auto-open'), `${s.tag}: the Auto-pick key`).toBeVisible()
    }
    await resize(p, PHONE.viewport)
    await shots(p, 'auto-pick', 'btn-auto-open', 'center')
  })

  test('UI-333: on Squad\'s lineup a clone listed from his card shows For sale under his name, at the name\'s left edge, and so does every mark, at the phone and the MatePad in landscape and in portrait', async () => {
    await openSquad(p)
    const fit = Number(await p.locator('[data-section="stands"] [data-testid^="pick-"]:not([disabled])').first().getAttribute('data-clone'))
    await p.getByTestId(`open-card-${fit}`).tap()
    await p.getByTestId('btn-card-list').tap()
    await expect(p.getByTestId('btn-card-list')).toHaveAttribute('data-listed', 'true')
    await p.getByTestId('btn-card-close').tap()
    await expect(p.getByTestId('dialog-card')).toHaveCount(0)
    await expect(p.getByTestId(`pick-${fit}`).getByTestId('listed-tag')).toBeVisible()
    for (const s of SIZES) {
      await resize(p, s.size)
      const { marks, failures } = await p.getByTestId('lineup-list').evaluate(marksUnderName)
      expect.soft(marks, `${s.tag}: marks on the lineup`).toBeGreaterThan(0)
      expect.soft(failures, s.tag).toEqual([])
    }
    await resize(p, PHONE.viewport)
    await shots(p, 'lineup', `[data-testid="pick-${fit}"]`, 'center')
    await shots(p, 'lineup-top', 'lineup-list')
  })

  test('UI-334: Search with For sale ticked, and another club\'s squad, show every mark under the name at the name\'s left edge, at the phone and the MatePad in landscape and in portrait', async () => {
    await openSearch(p)
    await openFilters(p, 'market')
    const count = p.getByTestId('market-count')
    const before = await count.getAttribute('data-count')
    await p.getByTestId('check-market-listed').tap()
    await expect(count).not.toHaveAttribute('data-count', before!)
    await expect(p.getByTestId('market-list').getByTestId('row-listed').first()).toBeVisible()
    await closeFilters(p, 'market')
    for (const s of SIZES) {
      await resize(p, s.size)
      const { marks, failures } = await p.getByTestId('market-list').evaluate(marksUnderName)
      expect.soft(marks, `${s.tag}: marks on Search`).toBeGreaterThan(0)
      expect.soft(failures, `${s.tag}: Search`).toEqual([])
    }
    await resize(p, PHONE.viewport)
    await shots(p, 'transfers', 'market-list')
    await openFilters(p, 'market')
    await p.getByTestId('check-market-listed').tap()
    await expect(p.getByTestId('check-market-listed')).not.toBeChecked()
    await closeFilters(p, 'market')
    // another club's squad: its marks, where it has any, under the name too
    await p.getByTestId('tab-league').tap()
    await p.getByTestId('league-table').locator('li.table-row[data-own="false"] [data-testid^="btn-club-squad-"]').first().tap()
    await expect(p.getByTestId('squad-list').locator('.dt-row').first()).toBeVisible({ timeout: 30_000 })
    for (const s of SIZES) {
      await resize(p, s.size)
      expect.soft((await p.getByTestId('squad-list').evaluate(marksUnderName)).failures, `${s.tag}: another club's squad`).toEqual([])
    }
    await resize(p, PHONE.viewport)
    await p.getByTestId('btn-back').tap()
  })

  test('UI-335: Search\'s rows show no shirt number, the name first in its cell, at the phone and the MatePad in landscape and in portrait; another club\'s squad keeps it', async () => {
    await openSearch(p)
    for (const s of SIZES) {
      await resize(p, s.size)
      const rows = await p.getByTestId('market-list').evaluate((list) => [...list.querySelectorAll('.dt-row')].slice(0, 20).map((r) => ({
        shirt: r.querySelectorAll('[data-testid="row-shirt"], .shirt').length,
        first: (r.querySelector('.dt-name')?.textContent ?? '').trim().startsWith((r.querySelector('[data-testid="row-name"]')?.textContent ?? '\u0000').trim()),
      })))
      expect.soft(rows.length, `${s.tag}: rows`).toBeGreaterThan(0)
      expect.soft(rows.filter((r) => r.shirt > 0).length, `${s.tag}: rows with a shirt number`).toBe(0)
      expect.soft(rows.filter((r) => !r.first).length, `${s.tag}: rows whose name cell does not start with the name`).toBe(0)
    }
    await resize(p, PHONE.viewport)
    await p.getByTestId('tab-league').tap()
    await p.getByTestId('league-table').locator('li.table-row[data-own="false"] [data-testid^="btn-club-squad-"]').first().tap()
    await expect(p.getByTestId('squad-list').getByTestId('row-shirt').first()).toHaveText(/^\d+$/)
    await p.getByTestId('btn-back').tap()
  })

  test('UI-336: Search\'s filter group of For sale, For loan, Contract ending and Free agents is labelled "Transfer status", at the phone and the MatePad in landscape', async () => {
    await openSearch(p)
    for (const s of NO_PORTRAIT) {
      await resize(p, s.size)
      await openFilters(p, 'market')
      const group = p.locator('[role="group"]:has([data-testid="check-market-listed"])')
      await expect.soft(group.locator('#market-availability'), s.tag).toHaveText('Transfer status')
      await expect.soft(group, s.tag).toHaveAttribute('aria-labelledby', 'market-availability')
      await expect.soft(p.getByTestId('market-filters-panel'), s.tag).not.toContainText('Show only')
      await closeFilters(p, 'market')
    }
    await resize(p, PHONE.viewport)
    await shots(p, 'search', '#market-availability', 'center')
  })

  test('UI-337: the Market\'s summary names the budget "Your transfer budget" with its figure, at the phone and the MatePad in landscape', async () => {
    await openSearch(p)
    for (const s of NO_PORTRAIT) {
      await resize(p, s.size)
      const budget = p.getByTestId('market-budget')
      const k = Number(await budget.getAttribute('data-k'))
      await expect.soft(p.getByTestId('market-state'), s.tag).toContainText(en['market.budget'])
      await expect.soft(budget, s.tag).toContainText(formatMoney(k))
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-338: the transfer talks show the budget as one grey sentence, "Your transfer budget is ₵…", with no Budget label, at the phone and the MatePad in landscape', async () => {
    await openSearch(p)
    const budget = Number(await p.getByTestId('market-budget').getAttribute('data-k'))
    const dialog = p.getByTestId('negotiation-dialog')
    await p.getByTestId('market-list').locator('li:has([data-testid="row-club"]) [data-testid^="btn-market-offer-"]').first().tap()
    await toTransfer(p)
    await expect(dialog).toBeVisible()
    for (const s of NO_PORTRAIT) {
      await resize(p, s.size)
      const line = dialog.getByTestId('fee-budget')
      await expect.soft(line, s.tag).toHaveAttribute('data-k', String(budget))
      const got = await line.evaluate((el) => {
        const muted = getComputedStyle(document.documentElement).getPropertyValue('--color-muted').trim()
        const probe = document.createElement('span'); probe.style.color = muted; document.body.append(probe)
        const grey = getComputedStyle(probe).color; probe.remove()
        return { tag: el.tagName, text: (el.textContent ?? '').trim(), color: getComputedStyle(el).color, grey, glyphs: el.querySelectorAll('svg.credits').length }
      })
      expect.soft(got.tag, `${s.tag}: a sentence`).toBe('P')
      expect.soft(got.text, s.tag).toBe(`Your transfer budget is ${formatMoney(budget)}`)
      expect.soft(got.color, `${s.tag}: grey`).toBe(got.grey)
      expect.soft(got.glyphs, `${s.tag}: the credits glyph`).toBe(1)
      const labels = await dialog.locator('dt').allTextContents()
      expect.soft(labels.filter((l) => /budget/i.test(l)), `${s.tag}: a Budget label`).toEqual([])
    }
    await resize(p, PHONE.viewport)
    await p.getByTestId('btn-fee-back').tap()
    await expect(dialog).toHaveCount(0)
  })

  test('UI-339: in the transfer talks a fee above the budget brings one red line, "The fee is over your budget.", with no figure; an offer under half the market value brings no line, at the phone and the MatePad in landscape', async () => {
    await openSearch(p)
    const budget = Number(await p.getByTestId('market-budget').getAttribute('data-k'))
    const dialog = p.getByTestId('negotiation-dialog')
    await p.getByTestId('market-list').locator('li:has([data-testid="row-club"]) [data-testid^="btn-market-offer-"]').first().tap()
    await toTransfer(p)
    await expect(dialog).toBeVisible()
    const committed = await dialog.getByTestId('fee-committed').count() ? Number(await dialog.getByTestId('fee-committed').getAttribute('data-k')) : 0
    const value = Number(await dialog.getByTestId('fee-value').getAttribute('data-k'))
    for (const s of NO_PORTRAIT) {
      await resize(p, s.size)
      await fillFee(dialog, budget - committed + 5000)
      const over = dialog.getByTestId('fee-over-budget')
      await expect.soft(over, s.tag).toHaveText('The fee is over your budget.')
      await expect.soft(over, s.tag).toHaveClass(/text-danger/)
      expect.soft(await over.locator('svg.credits').count(), `${s.tag}: figures in the line`).toBe(0)
      expect.soft(/\d/.test((await over.textContent()) ?? ''), `${s.tag}: digits in the line`).toBe(false)
      await expect.soft(dialog.getByTestId('btn-fee-offer'), s.tag).toBeDisabled()
      await expect.soft(dialog.getByTestId('btn-fee-offer'), s.tag).toHaveAttribute('aria-describedby', 'fee-over-budget')
      const red = await dialog.locator('.text-danger:visible').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))
      expect.soft(red, `${s.tag}: one red line on the budget`).toEqual(['fee-over-budget'])
      // WM-93: an offer under half the market value, within the budget, brings no line, since no offer is refused on its size
      const low = Math.max(0, Math.min(Math.floor(value / 2) - 10, budget - committed))
      await fillFee(dialog, low)
      await expect.soft(dialog.getByTestId('fee-over-budget'), s.tag).toHaveCount(0)
      await expect.soft(dialog.getByTestId('fee-lowball'), s.tag).toHaveCount(0)
      expect.soft(await dialog.locator('.text-danger:visible').count(), `${s.tag}: a red line under half the market value`).toBe(0)
    }
    await resize(p, PHONE.viewport)
    await fillFee(dialog, budget - committed + 5000)
    await expect(dialog.getByTestId('fee-over-budget')).toBeVisible()
    await shots(p, 'talks', 'negotiation-dialog', 'center')
    await p.getByTestId('btn-fee-back').tap()
    await expect(dialog).toHaveCount(0)
  })

  test('UI-340: the lists that show the shirt number (Squad\'s lineup at every level, another club\'s squad) have a number label in the head over the rows\' numbers, after the position\'s label and before the name\'s, at the phone and the MatePad in landscape and in portrait; Search has none', async () => {
    const label = en['draft.col.shirt']
    await openSquad(p)
    for (const s of SIZES) {
      await resize(p, s.size)
      await p.evaluate(() => window.scrollTo(0, 0))
      expect.soft(await p.getByTestId('lineup-list').evaluate(numberHeads, { label, lists: 'section[data-testid^="section-"]' }), `${s.tag}: the lineup`).toEqual([])
    }
    await resize(p, PHONE.viewport)
    await shots(p, 'lineup-head', 'lineup-list')
    await openSearch(p)
    for (const s of SIZES) {
      await resize(p, s.size)
      await expect.soft(p.getByTestId('market-head').getByTestId('head-shirt'), `${s.tag}: Search`).toHaveCount(0)
    }
    await resize(p, PHONE.viewport)
    await p.getByTestId('tab-league').tap()
    await p.getByTestId('league-table').locator('li.table-row[data-own="false"] [data-testid^="btn-club-squad-"]').first().tap()
    await expect(p.getByTestId('squad-list').locator('.dt-row').first()).toBeVisible({ timeout: 30_000 })
    for (const s of SIZES) {
      await resize(p, s.size)
      await p.evaluate(() => window.scrollTo(0, 0))
      expect.soft(await p.getByTestId('screen-squad').evaluate(numberHeads, { label, lists: '[data-testid="squad-table"]' }), `${s.tag}: another club's squad`).toEqual([])
    }
    await resize(p, PHONE.viewport)
    await shots(p, 'club-squad-head')
    await p.getByTestId('btn-back').tap()
  })
})

// en is read so the copy of the lowball line stays the catalogue's (UI-339 asserts it as written)
void en
