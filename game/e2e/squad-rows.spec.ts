// specs/game-ui-selection.tsv UI-3080…UI-3082, specs/game-ui-economy.tsv UI-3083, specs/game-ui-card.tsv UI-3084: Squad's pitch
// names, each starter's level in his slot, the contract column and the card's labels at the phone (360×780) and the MatePad in
// landscape (1200×673), on one career of seed e2e-1.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { PHONE } from './devices.ts'
import { homeOnSeed, openOwnSquad } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const SIZES = [{ tag: 'phone', size: { width: 360, height: 780 } }, { tag: 'tablet', size: { width: 1200, height: 673 } }] as const
const SHOTS = process.env.G286J_SHOTS

async function resize(page: Page, size: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(size)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
}

const shot = async (page: Page, name: string, tag: string): Promise<void> => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${tag}.png` })
}

const noSideways = async (page: Page): Promise<void> => {
  const ok = await page.evaluate(() => document.scrollingElement!.scrollWidth <= document.scrollingElement!.clientWidth)
  expect(ok, 'the page has no sideways scroll').toBe(true)
}

const starterRows = (page: Page) => page.locator('[data-section="starter"] [data-testid^="pick-"]')
const selectableRows = '[data-section="starter"] [data-testid^="pick-"], [data-section="bench"] [data-testid^="pick-"], [data-section="stands"] [data-testid^="pick-"], [data-section="academy"] [data-testid^="pick-"]'

async function rowHeights(page: Page): Promise<Record<string, number>> {
  return page.evaluate(() => {
    const out: Record<string, number> = {}
    for (const li of document.querySelectorAll<HTMLElement>('[data-testid="lineup-list"] li[data-section]')) {
      const pick = li.querySelector<HTMLElement>('[data-testid^="pick-"]')
      const id = pick?.getAttribute('data-clone')
      if (id) out[id] = li.getBoundingClientRect().height
    }
    return out
  })
}

const wordOf: Record<string, string> = {
  '1': en['lineup.fit.1'], '2': en['lineup.fit.2'], '3': en['lineup.fit.3'], '4': en['lineup.fit.4'],
}

test.describe.serial('the squad rows at the phone and the MatePad', () => {
  let ctx: BrowserContext
  let page: Page

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(400_000)
    ctx = await newChosenContext(browser, { ...PHONE, baseURL })
    page = await ctx.newPage()
    await homeOnSeed(page, SEED)
    await openOwnSquad(page)
  })

  test.afterAll(async () => { await ctx?.close() })

  test('UI-3080: every slot of Squad\'s pitch names its clone whole, inside the screen and clear of the other names', async () => {
    try {
      for (const { tag, size } of SIZES) {
        await resize(page, size)
        const info = await page.evaluate(() => {
          const names = [...document.querySelectorAll<HTMLElement>('.lineup-pitch [data-testid="slot-name"]')]
          return {
            vw: innerWidth,
            boxes: names.map((el) => {
              const r = el.getBoundingClientRect()
              const spans = [...el.querySelectorAll<HTMLElement>('.pitch-name-ink > span')]
              return {
                text: el.textContent ?? '',
                fits: el.scrollWidth <= el.clientWidth + 0.5,
                words: (el.textContent ?? '').split(' '),
                spans: spans.map((s) => s.textContent ?? ''),
                spanRects: spans.map((s) => s.getClientRects().length),
                box: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
              }
            }),
          }
        })
        expect(info.boxes.length, 'the pitch has eleven slot names').toBe(11)
        for (const b of info.boxes) {
          expect(b.text, b.text).toMatch(/^\S.* [A-Z]{3}$/)
          expect(b.fits, `${b.text} is not cut`).toBe(true)
          expect(b.spans.length, `${b.text} words`).toBe(b.words.length)
          expect(b.spans, b.text).toEqual(b.words)
          for (let i = 0; i < b.spans.length; i++) expect(b.spanRects[i], `word ${b.spans[i]} on one line`).toBe(1)
          expect(b.box.left, `${b.text} inside the screen at the left`).toBeGreaterThanOrEqual(-0.5)
          expect(b.box.right, `${b.text} inside the screen at the right`).toBeLessThanOrEqual(info.vw + 0.5)
        }
        for (let i = 0; i < info.boxes.length; i++) {
          for (let j = i + 1; j < info.boxes.length; j++) {
            const a = info.boxes[i], c = info.boxes[j]
            const w = Math.min(a.box.right, c.box.right) - Math.max(a.box.left, c.box.left)
            const h = Math.min(a.box.bottom, c.box.bottom) - Math.max(a.box.top, c.box.top)
            expect(w > 0.5 && h > 0.5, `${a.text} overlaps ${c.text}`).toBe(false)
          }
        }
        await noSideways(page)
        await shot(page, 'squad-rows-pitch', tag)
      }
    } finally {
      await resize(page, { width: 360, height: 780 })
    }
  })

  test('UI-3081: each starter\'s row shows his level for his slot in his shirt\'s colour at the right end of his name\'s cell, never among the marks', async () => {
    try {
      for (const { tag, size } of SIZES) {
        await resize(page, size)
        await expect(page.locator('[data-testid^="pick-"][aria-pressed="true"]')).toHaveCount(0)
        const info = await page.evaluate(() => {
          const rect = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } }
          const colors: Record<string, string> = {}
          for (let n = 1; n <= 4; n++) {
            const probe = document.createElement('span')
            probe.style.color = `var(--color-shirt-${n})`
            document.body.appendChild(probe)
            colors[String(n)] = getComputedStyle(probe).color
            probe.remove()
          }
          const rows = [...document.querySelectorAll<HTMLElement>('[data-section="starter"] [data-testid^="pick-"]')]
          return {
            colors,
            rows: rows.map((row) => {
              const own = [...row.querySelectorAll<HTMLElement>('[data-testid="row-own-fit"]')]
              const fit = own[0] ?? null
              const name = row.querySelector<HTMLElement>('.dt-name')
              const dna = row.querySelector<HTMLElement>('.dt-dna')
              const pos = row.querySelector<HTMLElement>('[data-testid="row-position"]')
              const level = fit?.getAttribute('data-level') ?? ''
              return {
                id: row.getAttribute('data-clone') ?? '',
                count: own.length,
                level,
                text: fit?.textContent ?? '',
                color: fit ? getComputedStyle(fit).color : '',
                inName: !!(fit && name && name.contains(fit)),
                inMarks: !!(fit && fit.closest('.dt-marks')),
                fitBox: fit ? rect(fit) : null,
                nameBox: name ? rect(name) : null,
                dnaBox: dna ? rect(dna) : null,
                polygon: !!(pos && pos.querySelector(`polygon.role-shirt-${level}`)),
              }
            }),
            otherOwnFit: document.querySelectorAll('[data-section="bench"] [data-testid="row-own-fit"], [data-section="stands"] [data-testid="row-own-fit"], [data-section="academy"] [data-testid="row-own-fit"]').length,
          }
        })
        expect(info.rows.length, 'eleven starters').toBe(11)
        expect(info.otherOwnFit, 'no other section shows an own level').toBe(0)
        for (const r of info.rows) {
          expect(r.count, `starter ${r.id} own level`).toBe(1)
          expect(Object.keys(wordOf), `level ${r.level}`).toContain(r.level)
          expect(r.text, `starter ${r.id} level word`).toBe(wordOf[r.level])
          expect(r.color, `starter ${r.id} shirt colour`).toBe(info.colors[r.level])
          expect(r.inName, `starter ${r.id} level inside .dt-name`).toBe(true)
          expect(r.inMarks, `starter ${r.id} level among marks`).toBe(false)
          expect(r.polygon, `starter ${r.id} position shirt at level ${r.level}`).toBe(true)
          const f = r.fitBox, n = r.nameBox, d = r.dnaBox
          expect(f, `starter ${r.id} level box`).not.toBeNull()
          expect(n, `starter ${r.id} name box`).not.toBeNull()
          expect(d, `starter ${r.id} dna box`).not.toBeNull()
          if (!f || !n || !d) continue
          expect(f.left, `starter ${r.id} level inside .dt-name left`).toBeGreaterThanOrEqual(n.left - 0.5)
          expect(f.top, `starter ${r.id} level inside .dt-name top`).toBeGreaterThanOrEqual(n.top - 0.5)
          expect(f.right, `starter ${r.id} level inside .dt-name right`).toBeLessThanOrEqual(n.right + 0.5)
          expect(f.bottom, `starter ${r.id} level inside .dt-name bottom`).toBeLessThanOrEqual(n.bottom + 0.5)
          expect(Math.abs(f.right - n.right), `starter ${r.id} level at the right end of .dt-name`).toBeLessThanOrEqual(1)
          const cy = (f.top + f.bottom) / 2
          const onLine = cy >= d.top && cy <= d.bottom
          const below = f.top >= d.bottom - 1 && d.right + 8 + (f.right - f.left) > n.right
          if (tag === 'tablet') expect(onLine, `starter ${r.id} level on the name's line`).toBe(true)
          else expect(onLine || below, `starter ${r.id} level on the name's line or under it when the line has no room`).toBe(true)
        }
        await noSideways(page)
        await shot(page, 'squad-rows-fit', tag)
      }
    } finally {
      await resize(page, { width: 360, height: 780 })
    }
  })

  test('UI-3082: with a starter selected every other selectable row shows its level for his slot at the right end of its name\'s cell, and a second tap clears them', async () => {
    try {
      for (const { tag, size } of SIZES) {
        await resize(page, size)
        const chosen = starterRows(page).first()
        const id = (await chosen.getAttribute('data-clone'))!
        const before = tag === 'tablet' ? await rowHeights(page) : null
        await chosen.tap()
        await expect(page.getByTestId(`pick-${id}`)).toHaveAttribute('aria-pressed', 'true')
        const state = await page.evaluate((sel) => {
          const rect = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
          return [...document.querySelectorAll<HTMLElement>(sel)].map((row) => {
            const name = row.querySelector<HTMLElement>('.dt-name')
            const dna = row.querySelector<HTMLElement>('.dt-dna')
            return {
              id: row.getAttribute('data-clone') ?? '',
              section: row.closest('[data-section]')?.getAttribute('data-section') ?? '',
              ownCount: row.querySelectorAll('[data-testid="row-own-fit"]').length,
              fits: [...row.querySelectorAll<HTMLElement>('[data-testid="row-fit"]')].map((f) => ({
                inName: !!(name && name.contains(f)),
                inMarks: !!f.closest('.dt-marks'),
                box: rect(f),
                nameBox: name ? rect(name) : null,
                dnaBox: dna ? rect(dna) : null,
              })),
            }
          })
        }, selectableRows)
        expect(state.length, 'selectable rows').toBeGreaterThan(1)
        for (const r of state) {
          if (r.id === id) {
            expect(r.ownCount, 'the selected starter keeps his own level').toBe(1)
            expect(r.fits.length, 'the selected starter has no row-fit').toBe(0)
            continue
          }
          expect(r.fits.length, `row ${r.id} has one row-fit`).toBe(1)
          if (r.section === 'starter') expect(r.ownCount, `starter ${r.id} has no own level while another is selected`).toBe(0)
          const f = r.fits[0]
          expect(f.inName, `row ${r.id} row-fit inside .dt-name`).toBe(true)
          expect(f.inMarks, `row ${r.id} row-fit among marks`).toBe(false)
          const n = f.nameBox, d = f.dnaBox
          expect(n, `row ${r.id} .dt-name`).not.toBeNull()
          expect(d, `row ${r.id} .dt-dna`).not.toBeNull()
          if (!n || !d) continue
          expect(f.box.left, `row ${r.id} row-fit inside .dt-name left`).toBeGreaterThanOrEqual(n.left - 0.5)
          expect(f.box.top, `row ${r.id} row-fit inside .dt-name top`).toBeGreaterThanOrEqual(n.top - 0.5)
          expect(f.box.right, `row ${r.id} row-fit inside .dt-name right`).toBeLessThanOrEqual(n.right + 0.5)
          expect(f.box.bottom, `row ${r.id} row-fit inside .dt-name bottom`).toBeLessThanOrEqual(n.bottom + 0.5)
          expect(Math.abs(f.box.right - n.right), `row ${r.id} row-fit at the right end of .dt-name`).toBeLessThanOrEqual(1)
          if (tag === 'tablet') {
            const cy = (f.box.top + f.box.bottom) / 2
            expect(cy, `row ${r.id} row-fit on the name's line`).toBeGreaterThanOrEqual(d.top)
            expect(cy, `row ${r.id} row-fit on the name's line`).toBeLessThanOrEqual(d.bottom)
          }
        }
        if (before) {
          const after = await rowHeights(page)
          expect(Object.keys(after).sort(), 'the same rows').toEqual(Object.keys(before).sort())
          for (const [key, h] of Object.entries(before)) {
            expect(Math.abs(after[key] - h), `row ${key} height unchanged`).toBeLessThanOrEqual(0.5)
          }
        }
        await shot(page, 'squad-rows-select', tag)
        await chosen.tap()
        await expect(page.getByTestId(`pick-${id}`)).toHaveAttribute('aria-pressed', 'false')
        const cleared = await page.evaluate(() => ({
          fits: document.querySelectorAll('[data-testid="row-fit"]').length,
          own: [...document.querySelectorAll<HTMLElement>('[data-section="starter"] [data-testid^="pick-"]')].map((r) => r.querySelectorAll('[data-testid="row-own-fit"]').length),
        }))
        expect(cleared.fits, 'no row-fit after the second tap').toBe(0)
        expect(cleared.own.length, 'eleven starters').toBe(11)
        for (const n of cleared.own) expect(n, 'every starter shows his own level again').toBe(1)
      }
    } finally {
      await resize(page, { width: 360, height: 780 })
    }
  })

  test('UI-3084: the card\'s shirt number reads No. before it, its popularity reads over 7 and its figure is at most 40% as tall as wide at the phone', async () => {
    try {
      const first = starterRows(page).first()
      const id = (await first.getAttribute('data-clone'))!
      for (const { tag, size } of SIZES) {
        await resize(page, size)
        await page.getByTestId(`open-card-${id}`).tap()
        const card = page.getByTestId('dialog-card')
        await expect(card).toBeVisible()
        await expect(card).toHaveAttribute('data-current', 'true')
        await expect(card.getByTestId('card-shirt')).toHaveText(/^\d+$/)
        const no = card.getByTestId('card-shirt-no')
        await expect(no).toHaveCount(1)
        await expect(no).toHaveText('No.')
        const pop = card.getByTestId('card-popularity')
        await expect(pop).toHaveText(/^\d\.\d \/ 7$/)
        const stars = Number(await pop.getAttribute('data-stars'))
        await expect(pop).toHaveText(`${stars.toFixed(1)} / 7`)
        await expect(card.getByTestId('card-silhouette')).toBeVisible()
        const g = await card.evaluate((dialog, phone) => {
          const rect = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } }
          const q = (s: string) => dialog.querySelector<HTMLElement>(s)
          const shirt = q('[data-testid="card-shirt"]'), no = q('[data-testid="card-shirt-no"]')
          const art = q('.card-art'), code = q('[data-testid="card-code"]'), role = q('.card-role'), fig = q('[data-testid="card-silhouette"]')
          return {
            phone,
            shirt: shirt ? rect(shirt) : null,
            no: no ? rect(no) : null,
            art: art ? rect(art) : null,
            head: art ? rect(art.parentElement!) : null,
            code: code ? rect(code) : null,
            role: role ? rect(role) : null,
            fig: fig ? rect(fig) : null,
          }
        }, tag === 'phone')
        expect(g.no, 'card-shirt-no').not.toBeNull()
        expect(g.shirt, 'card-shirt').not.toBeNull()
        expect(g.no!.right, 'No. stands left of the number').toBeLessThanOrEqual(g.shirt!.left + 0.5)
        expect(Math.min(g.no!.bottom, g.shirt!.bottom) - Math.max(g.no!.top, g.shirt!.top), 'No. and the number share a line').toBeGreaterThan(0)
        expect(g.art, '.card-art').not.toBeNull()
        const items = [['card-code', g.code], ['card-role', g.role], ['card-shirt', g.shirt]] as const
        for (const [name, box] of items) {
          expect(box, name).not.toBeNull()
          expect(box!.left, `${name} inside .card-art left`).toBeGreaterThanOrEqual(g.art!.left - 0.5)
          expect(box!.top, `${name} inside .card-art top`).toBeGreaterThanOrEqual(g.art!.top - 0.5)
          expect(box!.right, `${name} inside .card-art right`).toBeLessThanOrEqual(g.art!.right + 0.5)
          expect(box!.bottom, `${name} inside .card-art bottom`).toBeLessThanOrEqual(g.art!.bottom + 0.5)
        }
        for (let i = 0; i < items.length; i++) {
          for (let j = i + 1; j < items.length; j++) {
            const a = items[i][1]!, b = items[j][1]!
            const w = Math.min(a.right, b.right) - Math.max(a.left, b.left)
            const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
            expect(w > 0.5 && h > 0.5, `${items[i][0]} overlaps ${items[j][0]}`).toBe(false)
          }
        }
        if (g.phone) {
          expect(g.fig, 'card-silhouette').not.toBeNull()
          expect(g.fig!.height, 'the figure is no higher than 40% of its width').toBeLessThanOrEqual(0.4 * g.fig!.width + 1)
        } else {
          // the 180 px column keeps the drawing whole (300 × 240) and level with the name's column
          expect(g.fig!.height, 'the figure is whole, 80% of its width').toBeGreaterThanOrEqual(0.8 * g.fig!.width - 1)
          expect(Math.abs(g.art!.top - g.head!.top), 'the figure starts at the top of the head, beside the name').toBeLessThanOrEqual(1)
        }
        await shot(page, 'squad-rows-card', tag)
        await page.getByTestId('btn-card-close').tap()
        await expect(card).toHaveCount(0)
      }
    } finally {
      await resize(page, { width: 360, height: 780 })
    }
  })

  test('UI-3083: the Contract view heads its last column Contract ends and writes each starter\'s and bench row\'s contract end on one line', async () => {
    try {
      const key = page.getByTestId('btn-view-switch')
      for (const { tag, size } of SIZES) {
        await resize(page, size)
        if (await key.getAttribute('data-view') === 'ratings') await key.tap()
        await expect(key).toHaveAttribute('data-view', 'contract')
        await expect(page.locator('[data-testid^="lineup-head-"] [data-col="until"]').first()).toHaveText('Contract ends')
        const rows = page.locator('[data-testid="lineup-list"] li[data-section="starter"], [data-testid="lineup-list"] li[data-section="bench"]')
        const count = await rows.count()
        expect(count, 'starter and bench rows').toBeGreaterThan(0)
        for (let i = 0; i < count; i++) {
          const row = rows.nth(i)
          const until = row.getByTestId('row-until')
          await expect(until).toHaveText(/^(30 June \d{4} · season \d+|June \d{4} · expiring)$/)
          const g = await row.evaluate((li) => {
            const u = li.querySelector<HTMLElement>('[data-testid="row-until"]')
            const v = li.querySelector<HTMLElement>('[data-testid="row-value"]')
            if (!u || !v) return null
            const box = (e: Element) => e.getBoundingClientRect()
            const w = li.querySelector<HTMLElement>('[data-testid="row-wage"]')
            const [vm, wm] = [v.querySelector('.money'), w?.querySelector('.money')]
            return {
              fits: u.scrollWidth <= u.clientWidth + 0.5,
              untilHeight: u.getBoundingClientRect().height,
              valueHeight: v.getBoundingClientRect().height,
              // the value's and the wage's figures each inside its own cell, so the two never run together
              moneyInside: !!(vm && wm && w) && box(vm!).left >= box(v).left - 0.5 && box(vm!).right <= box(v).right + 0.5
                && box(wm!).left >= box(w!).left - 0.5 && box(wm!).right <= box(w!).right + 0.5 && box(vm!).right < box(wm!).left,
            }
          })
          expect(g, 'row has row-until and row-value').not.toBeNull()
          expect(g!.fits, 'row-until is not cut').toBe(true)
          expect(g!.moneyInside, 'the value and the wage each inside its own cell').toBe(true)
          expect(g!.untilHeight, 'row-until on one line').toBeLessThanOrEqual(g!.valueHeight + 2)
        }
        await shot(page, 'squad-rows-contract', tag)
      }
      await key.tap()
      await expect(key).toHaveAttribute('data-view', 'ratings')
    } finally {
      await resize(page, { width: 360, height: 780 })
    }
  })
})
