// Every head sits over its column and every list keeps its order (specs UI-304…UI-312). One generic check runs over every list with a head on the screen: each head label's column edge (the left
// edge for text, the right edge for numbers) within 2 px of the same edge of its figures on every visible row; the cells of a row
// line on one baseline within 2 px; no head line holding one label while another holds several; the role sections in the game's
// order (top to bottom, then left to right) with a head over each column of them. On the MatePad a table list at least as wide as
// its one-line width shows each row and its head on one line (a row's mark that does not fit beside the name goes under it, and so
// do names that do not fit whole beside each other), and another club's squad, Search and the draft's candidates reach that width
// when the screen has room for it. One career on seed e2e-1 a size, from the draft through the summer window. `G13Y_RED=1` marks
// every row as expected to fail, for the run on main's code. `G13Y_SHOTS=<folder>` saves each screen checked as
// `<screen>-<phone|landscape|portrait>-<G13Y_SHOTS_TAG or after>.png` there, for the before and after pictures.
import { expect, test, type Page } from '@playwright/test'

import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { bootReady, homeSettled, newCareer, nextWindowDay, openTransfers, transfersToHome } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const RED = process.env.G13Y_RED === '1'

type Opts = { wide: boolean; fullWidth: readonly string[] }

/** The check, run in the page: one line a failure, naming the list. */
function checkLists(opts: Opts): string[] {
  const out: string[] = []
  const shown = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' }
  const textBox = (el: Element): DOMRect | null => {
    const r = document.createRange(); r.selectNodeContents(el)
    const b = r.getBoundingClientRect()
    return b.width > 0 && b.height > 0 && (el.textContent ?? '').trim() ? b : null
  }
  const ctx = document.createElement('canvas').getContext('2d')!
  /** The baseline of the cell's first text: the top of its text box and its font's ascent. */
  const baseline = (el: Element): number | null => {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => ((n.textContent ?? '').trim() ? 1 : 3) })
    const n = walk.nextNode()
    if (!n || !n.parentElement) return null
    const r = document.createRange(); r.selectNodeContents(n)
    const rect = r.getClientRects()[0]
    if (!rect) return null
    const cs = getComputedStyle(n.parentElement)
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
    return rect.top + ctx.measureText('Hg').fontBoundingBoxAscent
  }
  /** Boxes grouped into lines where they overlap in height. */
  const lines = <T extends { box: DOMRect }>(items: T[]): T[][] => {
    const groups: { top: number; bottom: number; items: T[] }[] = []
    for (const it of [...items].sort((a, b) => a.box.top - b.box.top)) {
      const g = groups.find((x) => it.box.top < x.bottom - 1 && it.box.bottom > x.top + 1)
      if (g) { g.items.push(it); g.top = Math.min(g.top, it.box.top); g.bottom = Math.max(g.bottom, it.box.bottom) } else groups.push({ top: it.box.top, bottom: it.box.bottom, items: [it] })
    }
    return groups.map((g) => g.items)
  }
  // a figure the head of main's code names with no column key of its own
  const LEGACY: Record<string, string> = {
    value: '[data-testid="row-value"]', club: '[data-testid="row-club"]', until: '[data-testid="contract-until"]', wage: '[data-testid="contract-wage"]', condition: '.dt-cell',
  }
  const NUMERIC = /^[\s\d.,:₵+\-−%MkK]+$/
  const heads = [...document.querySelectorAll('[data-list-head], .dt-head, [data-testid="places-head"], .table-head')].filter(shown)
  const seen = new Set<Element>()
  for (const head of heads) {
    const root = head.closest('[data-list], .dt-list, .places-col, [data-testid="draft-squad"], ul, ol') ?? head.parentElement!
    const name = (root as HTMLElement).dataset.testid ?? (head as HTMLElement).dataset.testid ?? root.className.split(' ')[0]
    // the head's labels: keyed by their column, or by their place in the head
    let labels = [...head.querySelectorAll('[data-col]')]
    if (!labels.length && head.classList.contains('dt-head')) labels = [...head.querySelectorAll('[data-testid^="sort-"], [data-testid^="head-"]')].filter((l) => l.getAttribute('data-testid') !== 'head-extra')
    const indexed = !labels.length
    if (indexed) labels = [...head.children]
    const keyOf = (l: Element, i: number) => (indexed ? String(i) : l.getAttribute('data-col') ?? l.getAttribute('data-testid')!.replace(/^(sort|head-extra|head)-/, ''))
    const keyed = labels.map((l, i) => ({ key: keyOf(l, i), el: l, box: textBox(l) })).filter((l) => l.box && shown(l.el)) as { key: string; el: Element; box: DOMRect }[]
    const rows = [...root.querySelectorAll('[data-list-row], .dt-row, [data-testid^="row-own-"], li.table-cols:not(.table-head)')].filter((r) => shown(r) && !head.contains(r)).slice(0, 40)
    const cellOf = (row: Element, key: string): Element | null => {
      if (indexed) return (row.matches('li.table-cols, [data-testid^="row-own-"]') ? row : row.querySelector('[data-testid^="row-own-"]') ?? row).children[Number(key)] ?? null
      // UI-340: the name's figure is the name past the shirt number, which has a label of its own in the head
      const cell = row.querySelector(`[data-col="${key}"]`)
      if (key === 'name' && cell?.querySelector('.shirt')) return cell.querySelector('.dt-dna')
      return cell ?? (LEGACY[key] ? row.querySelector(LEGACY[key]) : null)
    }
    // 1. each label over its figures
    for (const l of keyed) {
      const figs = rows.map((r) => cellOf(r, l.key)).filter((c): c is Element => !!c && shown(c)).map((c) => ({ c, box: textBox(c) })).filter((f) => f.box) as { c: Element; box: DOMRect }[]
      if (!figs.length) continue
      // the contract's end is a date and season, right-aligned under its label as the numbers are
      const numeric = l.key === 'until' || figs.filter((f) => NUMERIC.test((f.c as HTMLElement).innerText ?? '')).length >= figs.length * 0.6
      const edge = numeric ? 'right' : 'left'
      const off = figs.map((f) => l.box[edge] - f.box[edge]).filter((d) => Math.abs(d) > 2)
      if (off.length) out.push(`${name}: "${(l.el.textContent ?? '').trim()}" ${off.length} of ${figs.length} rows off by up to ${Math.max(...off.map(Math.abs)).toFixed(1)} px on the ${edge} edge`)
    }
    // 2. one baseline a row line
    let worst = 0, bad = 0
    for (const r of rows) {
      const cells = [...r.querySelectorAll('[data-col], .dt-extra-item, .dt-extra-fit, .dt-cell')].concat(r.matches('li.table-cols, [data-testid^="row-own-"]') ? [...r.children] : [])
        .filter(shown).map((c) => ({ c, box: textBox(c), base: baseline(c) })).filter((x) => x.box && x.base !== null) as { c: Element; box: DOMRect; base: number }[]
      const spread = Math.max(0, ...lines(cells).map((ln) => Math.max(...ln.map((x) => x.base)) - Math.min(...ln.map((x) => x.base))))
      if (spread > 2) { bad++; worst = Math.max(worst, spread) }
    }
    if (bad) out.push(`${name}: ${bad} of ${rows.length} rows with cells off one baseline by up to ${worst.toFixed(1)} px`)
    // 3. no label alone on a head line while another holds several
    const headLines = lines(keyed)
    if (headLines.some((ln) => ln.length === 1) && headLines.some((ln) => ln.length > 1)) {
      out.push(`${name}: a head line holds one label (${headLines.filter((ln) => ln.length === 1).map((ln) => `"${(ln[0].el.textContent ?? '').trim()}"`).join(', ')})`)
    }
    // 4. the head over its rows: the first row or section under it starts within 16 px of its foot
    const hb = head.getBoundingClientRect()
    const under = [...root.querySelectorAll('[data-list-row], .dt-row, [data-testid^="row-own-"], li.table-cols:not(.table-head), [data-testid^="places-"], .pick-head, .rows')]
      .filter((x) => shown(x) && !head.contains(x) && x !== head).map((x) => x.getBoundingClientRect())
      .filter((b) => b.top >= hb.bottom - 2 && Math.min(b.right, hb.right) - Math.max(b.left, hb.left) > hb.width / 2)
    const gap = under.length ? Math.min(...under.map((b) => b.top - hb.bottom)) : Infinity
    if (gap > 16) out.push(`${name}: the head stands ${Number.isFinite(gap) ? `${gap.toFixed(0)} px` : 'away'} over its first row`)
    // 5. the MatePad: a table list as wide as its one-line width takes one line a row and one for its head; the named lists not a strip
    if (opts.wide && root.matches('.dt-list') && !seen.has(root)) {
      seen.add(root)
      const oneLine = parseFloat(getComputedStyle(root).getPropertyValue('--dt-one-line')) || 42 * 16
      const w = root.getBoundingClientRect().width
      if (w >= oneLine) {
        if (headLines.length > 1) out.push(`${name}: at ${w.toFixed(0)} px the head takes ${headLines.length} lines`)
        // names that do not fit whole beside each other go on to the next line, alone; every other figure stays on the first
        const multi = rows.filter((r) => {
          const cells = r.querySelector('.dt-cells') ?? r
          const texts = [...cells.querySelectorAll('*')].filter((e) => shown(e) && !e.closest('.dt-mark') && [...e.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim())).map((e) => ({ e, box: textBox(e)! })).filter((x) => x.box)
          return lines(texts).slice(1).some((ln) => ln.some((x) => !x.e.closest('.dt-name')))
        }).length
        if (multi) out.push(`${name}: at ${w.toFixed(0)} px ${multi} of ${rows.length} rows take more than one line`)
      }
      // a list the screen has room to show on one line is not left a narrow strip
      if (opts.fullWidth.includes(name) && innerWidth - 32 >= oneLine && w < oneLine) out.push(`${name}: ${w.toFixed(0)} px wide on a ${innerWidth} px screen, under its one-line width of ${oneLine.toFixed(0)} px`)
    }
  }
  // 6. the role sections in order, a head over each column of them
  for (const root of document.querySelectorAll('[data-testid="draft-squad"]')) {
    const secs = [...root.querySelectorAll('[data-testid^="places-"]')].filter((s) => /^places-[PDMF]$/.test(s.getAttribute('data-testid')!) && shown(s))
      .map((s) => ({ role: s.getAttribute('data-testid')!.slice(-1), box: s.getBoundingClientRect() }))
    const cols: { left: number; secs: typeof secs }[] = []
    for (const s of secs) { const c = cols.find((x) => Math.abs(x.left - s.box.left) < 8); if (c) c.secs.push(s); else cols.push({ left: s.box.left, secs: [s] }) }
    cols.sort((a, b) => a.left - b.left).forEach((c) => c.secs.sort((a, b) => a.box.top - b.box.top))
    const order = cols.flatMap((c) => c.secs.map((s) => s.role)).join('')
    const name = `draft-squad (${root.closest('[data-testid="draft-board"]') ? 'board' : 'intro'})`
    if (order !== 'PDMF'.split('').filter((r) => order.includes(r)).join('')) out.push(`${name}: the roles read ${order}`)
    const placeHeads = [...root.querySelectorAll('[data-testid="places-head"]')].filter(shown).map((h) => h.getBoundingClientRect())
    for (const c of cols) {
      const top = c.secs[0].box
      if (!placeHeads.some((h) => top.top - h.bottom >= -2 && top.top - h.bottom <= 16 && Math.min(h.right, top.right) - Math.max(h.left, top.left) > top.width / 2)) {
        out.push(`${name}: no head over the column that starts with ${c.secs[0].role}`)
      }
    }
  }
  return out
}

const check = async (p: Page, wide: boolean): Promise<string[]> => {
  await p.evaluate(() => window.scrollTo(0, 0))
  await p.evaluate(() => document.fonts.ready.then(() => undefined))
  return p.evaluate(checkLists, { wide, fullWidth: ['squad-table', 'market-table', 'draft-list'] })
}

const SHOTS = process.env.G13Y_SHOTS
const shot = async (p: Page, screen: string, size: string, scrollTo?: string) => {
  if (!SHOTS) return
  if (scrollTo) await p.getByTestId(scrollTo).evaluate((el) => el.scrollIntoView({ block: 'start' }))
  await p.screenshot({ path: `${SHOTS}/${screen}-${size}-${process.env.G13Y_SHOTS_TAG ?? 'after'}.png` })
}

const SIZES = [
  { name: 'the phone at 360×780', tag: 'phone', use: PHONE, wide: false, ids: ['UI-304', 'UI-305', 'UI-306'] },
  { name: 'the MatePad in landscape at 1200×673', tag: 'landscape', use: MATEPAD_LANDSCAPE, wide: true, ids: ['UI-307', 'UI-308', 'UI-309'] },
  { name: 'the MatePad in portrait at 789×1084', tag: 'portrait', use: MATEPAD_PORTRAIT, wide: true, ids: ['UI-310', 'UI-311', 'UI-312'] },
] as const

for (const size of SIZES) {
  test.describe(`Every head over its column, every list in order, on ${size.name}`, () => {
    test.describe.configure({ mode: 'serial' })
    let p: Page
    const report = (screen: string, failures: string[]) => {
      console.log(`${size.ids[0]}… ${screen} on ${size.name}: ${failures.length ? `\n  ${failures.join('\n  ')}` : 'no failure'}`)
      expect.soft(failures, `${screen} on ${size.name}`).toEqual([])
    }
    test.beforeAll(async ({ browser }) => {
      test.setTimeout(300_000)
      const context = await newChosenContext(browser, { ...size.use, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
      p = await context.newPage()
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
    })
    test.afterAll(async () => { await p.context().close() })
    test.beforeEach(() => { test.fail(RED, 'red on main\'s code') })

    test(`${size.ids[0]}: on ${size.name}, the draft's intro and board: every head over its column, every row on one baseline, no label alone on a head line, the roles in order`, async () => {
      await expect(p.getByTestId('draft-squad')).toBeVisible()
      report('the draft\'s intro', await check(p, size.wide))
      await shot(p, 'draft-intro', size.tag)
      await p.getByTestId('btn-play-draft').tap()
      await expect(p.getByTestId('draft-picks')).toHaveAttribute('data-playing', 'false', { timeout: 60_000 })
      await expect(p.getByTestId('draft-list').locator('.dt-row').first()).toBeVisible()
      await expect(p.getByTestId('draft-squad').getByTestId('places-head')).toBeVisible()
      report('the draft board', await check(p, size.wide))
      await shot(p, 'draft-board', size.tag)
      await p.getByTestId('btn-auto-complete').tap()
      await expect(p.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
    })

    test(`${size.ids[1]}: on ${size.name}, Squad, Tables and another club's squad: every head over its column, every row on one baseline, no label alone on a head line`, async () => {
      await p.getByTestId('tab-squad').tap()
      await expect(p.getByTestId('lineup')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
      await expect(p.locator('[data-testid="lineup-list"] li[data-section="starter"]').first()).toBeVisible()
      report('Squad', await check(p, size.wide))
      if (size.tag === 'landscape') {
        // the pitch beside the list stands whole above the tab bar on the first screen, the goalkeeper's slot included
        const pitch = (await p.locator('.lineup-pitch [data-testid="pitch"]').boundingBox())!
        const tabs = (await p.getByTestId('tab-squad').locator('xpath=ancestor::*[contains(@class,"foot-bar")][1]').boundingBox())!
        const foot = pitch.y + pitch.height
        report('Squad\'s pitch', foot > tabs.y + 0.5 ? [`the pitch's foot at ${foot.toFixed(1)} under the tab bar's top at ${tabs.y.toFixed(1)}`] : [])
      }
      await shot(p, 'squad', size.tag)
      await p.getByTestId('tab-league').tap()
      const table = p.getByTestId('league-table')
      await expect(table.locator('li.table-row').first()).toBeVisible()
      report('Tables', await check(p, size.wide))
      await shot(p, 'tables', size.tag)
      await table.locator('li.table-row[data-own="false"] [data-testid^="btn-club-squad-"]').first().tap()
      await expect(p.getByTestId('squad-list').locator('.dt-row').first()).toBeVisible({ timeout: 30_000 })
      report('another club\'s squad', await check(p, size.wide))
      await shot(p, 'club-squad', size.tag)
      await p.getByTestId('btn-back').tap()
    })

    test(`${size.ids[2]}: on ${size.name}, Market's Search, Negotiations and Finances, Transfers and the Almanac: every head over its column, every row on one baseline, no label alone on a head line`, async () => {
      await p.getByTestId('tab-market').tap()
      await expect(p.getByTestId('market-list').locator('.dt-row').first()).toBeVisible({ timeout: 30_000 })
      report('Market › Search', await check(p, size.wide))
      await shot(p, 'search', size.tag)
      await p.getByTestId('tab-market-negotiations').tap()
      await expect(p.getByTestId('market-negotiations')).toBeVisible()
      report('Market › Negotiations', await check(p, size.wide))
      await p.getByTestId('tab-market-finances').tap()
      await expect(p.locator('[data-testid="contract-row"]').first()).toBeVisible({ timeout: 30_000 })
      report('Market › Finances', await check(p, size.wide))
      await shot(p, 'contracts', size.tag, 'finances-contracts-table')
      await p.getByTestId('tab-home').tap()
      await homeSettled(p, 60_000)
      await p.getByTestId('btn-open-almanac').tap()
      await expect(p.locator('[data-testid^="legend-row-"]').first()).toBeVisible()
      report('the Almanac', await check(p, size.wide))
      await p.getByTestId('btn-back').tap()
      await expect(p.getByTestId('screen-home')).toBeVisible()
      await nextWindowDay(p)
      await homeSettled(p, 60_000)
      await openTransfers(p)
      await expect(p.getByTestId('screen-transfers')).toBeVisible()
      report('Transfers', await check(p, size.wide))
      await transfersToHome(p)
    })
  })
}
