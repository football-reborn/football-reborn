// What the board's pages and Home's page check on Home: a row of page 100 and the summary panel's labels against its values.
import { expect, type Page } from '@playwright/test'

/** The first reader row of page 100 whose item is `key` (a text wraps over rows `<key>:0`, `<key>:1`…). */
export const row = (page: Page, key: string) => page.getByTestId('home-news').locator(`[data-row^="${key}:"]`).first()

/** measures Home's summary panel rows: each label's text, the vertical centre of the label's and its value's first line of text, and
 *  the value's first text left indent from the dd box. */
async function panelRows(page: Page): Promise<{ label: string; labelCentre: number; valueCentre: number | null; valueIndent: number | null }[]> {
  return page.evaluate(() => {
    // The first line's client rect of visible text in `el`: walk its text nodes, skip whitespace, `.sr-only` and empty elements.
    const firstLineRect = (el: Element): DOMRect | null => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node as Text
        if (!text.data.trim()) continue
        const parent = text.parentElement
        if (!parent || parent.closest('.sr-only') || parent.getClientRects().length === 0) continue
        const range = document.createRange()
        range.selectNodeContents(text)
        const rect = [...range.getClientRects()].find((r) => r.height > 0)
        if (rect) return rect
      }
      return null
    }
    // the left edge of the chip that holds the value's first text, if it sits in one
    const chipLeft = (dd: Element, text: DOMRect): number | null => {
      const chip = dd.querySelector('.comp-label')
      if (!chip) return null
      const box = chip.getBoundingClientRect()
      return text.left >= box.left && text.right <= box.right && text.top >= box.top && text.bottom <= box.bottom ? box.left : null
    }
    const dl = document.querySelector('[data-testid="home-facts"]')
    if (!dl) return []
    const rows: { label: string; labelCentre: number; valueCentre: number | null; valueIndent: number | null }[] = []
    for (const dt of dl.querySelectorAll('dt')) {
      const labelRect = firstLineRect(dt)
      if (!labelRect) continue
      const dd = dt.nextElementSibling
      const valueRect = dd ? firstLineRect(dd) : null
      rows.push({
        label: (dt.textContent ?? '').trim(),
        labelCentre: (labelRect.top + labelRect.bottom) / 2,
        valueCentre: valueRect ? (valueRect.top + valueRect.bottom) / 2 : null,
        // a chip (the cup's competition label) is a box with its own padding: its box, not its text, starts the value
        valueIndent: dd && valueRect ? (chipLeft(dd, valueRect) ?? valueRect.left) - dd.getBoundingClientRect().left : null,
      })
    }
    return rows
  })
}

/** every row of Home's summary panel has its label level with the first line of its value (within 4 px), and every value starts at
 *  the same left edge, keys included (within 2 px). */
export async function expectPanelAligned(page: Page): Promise<void> {
  await page.getByTestId('home-facts').scrollIntoViewIfNeeded()
  const rows = await panelRows(page)
  expect(rows.length, 'Home\'s summary panel has its rows').toBeGreaterThanOrEqual(5)
  const misaligned: string[] = []
  for (const r of rows) {
    if (r.valueCentre === null) continue
    const diff = Math.abs(r.labelCentre - r.valueCentre)
    if (diff > 4) misaligned.push(`${r.label}: label centre ${r.labelCentre.toFixed(1)} px, value centre ${r.valueCentre.toFixed(1)} px, ${diff.toFixed(1)} px apart`)
  }
  expect(misaligned).toEqual([])
  const indented: string[] = []
  for (const r of rows) {
    if (r.valueIndent === null) continue
    if (r.valueIndent > 2) indented.push(`${r.label}: value starts ${r.valueIndent.toFixed(1)} px right of the value box's left edge`)
  }
  expect(indented).toEqual([])
}
