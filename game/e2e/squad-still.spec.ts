// the row tapped in Squad's list keeps its vertical place on the screen while rows above it change height. One career on seed e2e-1
// reaches Home after the draft, on the phone (360×780, DPR 3, Android UA, touch) and the MatePad in landscape (1200×673), the page
// resized on the same career. UI-3140: a starter in the middle of the starters' section, then a bench row, tapped; his row's top
// moves at most 1 px after two animation frames and again 300 ms later, and on the phone the rows above him really grew; tapping
// him again keeps it too; a selection moved and dropped in the stands does too. UI-3141: a starter selected and a bench clone
// tapped swap; the bench row before the tapped place moves at most 1 px; after a manual scroll the next redraw does not pull the
// page back.
import { expect, test, type Page } from '@playwright/test'

import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { homeOnSeed, openOwnSquad } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
] as const

const frames = (p: Page) => p.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))

async function resize(p: Page, size: { width: number; height: number }): Promise<void> {
  await p.setViewportSize(size)
  await frames(p)
}

const pick = (p: Page, id: number) => p.getByTestId(`pick-${id}`)

/** The clone ids of one section of the lineup's list, in the DOM's order. */
const sectionIds = (p: Page, section: string): Promise<number[]> =>
  p.locator(`[data-testid="lineup-list"] li[data-section="${section}"] [data-testid^="pick-"]`)
    .evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-clone'))))

/** The top of a row on the screen. */
const rowTop = (p: Page, id: number): Promise<number> => p.evaluate((id) => {
  const el = document.querySelector(`[data-testid="lineup-list"] [data-testid="pick-${id}"]`)
  return el ? el.getBoundingClientRect().top : NaN
}, id)

/** The sum of the heights of the rows before `id` in its section. */
const heightsAbove = (p: Page, id: number): Promise<number> => p.evaluate((id) => {
  const el = document.querySelector(`[data-testid="lineup-list"] [data-testid="pick-${id}"]`)
  const li = el?.closest('li[data-section]')
  const section = li?.getAttribute('data-section')
  if (!li || !section) return NaN
  const rows = [...document.querySelectorAll(`[data-testid="lineup-list"] li[data-section="${section}"]`)]
  const at = rows.indexOf(li)
  return rows.slice(0, at).reduce((sum, r) => sum + r.getBoundingClientRect().height, 0)
}, id)

/** Scrolls the window with the wheel until `id` stands in the middle of the screen, with room to scroll both ways unless `room` is false. */
async function scrollToMiddle(p: Page, id: number, needRoom = true): Promise<void> {
  const viewport = p.viewportSize()!
  const mid = Math.round(viewport.height / 2)
  for (let i = 0; i < 40; i++) {
    const top = await rowTop(p, id)
    const dy = Math.round(top - mid)
    if (Math.abs(dy) <= 2) break
    await p.mouse.move(8, mid)
    await p.mouse.wheel(0, dy)
    await frames(p)
    if (i === 39) throw new Error(`pick-${id} did not come to the middle of the screen (top ${top}, middle ${mid})`)
  }
  if (!needRoom) return
  const room = await p.evaluate(() => ({ y: scrollY, max: document.documentElement.scrollHeight - innerHeight }))
  expect(room.y, `pick-${id}: room above`).toBeGreaterThan(50)
  expect(room.max - room.y, `pick-${id}: room below`).toBeGreaterThan(50)
}

/** Asserts that row `id` stands within 1 px of `before` after two animation frames and again 300 ms later. */
async function stillAt(p: Page, id: number, before: number, label: string): Promise<void> {
  await frames(p)
  const first = await rowTop(p, id)
  await p.waitForTimeout(300)
  const later = await rowTop(p, id)
  expect(Math.abs(first - before), `${label}: after two frames (${first} vs ${before})`).toBeLessThanOrEqual(1)
  expect(Math.abs(later - before), `${label}: 300 ms later (${later} vs ${before})`).toBeLessThanOrEqual(1)
}

test.describe('the tapped clone in the squad list stays still on the screen', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await homeOnSeed(p, SEED)
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-3140: the row tapped to select, drop or move the selection keeps its top within 1 px while rows above it change height, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(600_000)
    for (const s of SIZES) {
      await resize(p, s.size)
      await openOwnSquad(p)
      await expect(p.locator('[data-testid^="pick-"][aria-pressed="true"]'), `${s.tag}: no selection at the start`).toHaveCount(0)

      // a starter in the middle of the starters' section: selecting him gives every other selectable row its row-fit line
      const starters = await sectionIds(p, 'starter')
      expect(starters.length, `${s.tag}: the starters`).toBeGreaterThan(4)
      const starterId = starters[Math.min(starters.length - 2, Math.floor(starters.length / 2) + 1)]
      await scrollToMiddle(p, starterId)
      const beforeSelect = await rowTop(p, starterId)
      const heightsBefore = await heightsAbove(p, starterId)
      await pick(p, starterId).tap()
      await expect(pick(p, starterId)).toHaveAttribute('aria-pressed', 'true')
      await expect(p.getByTestId('row-fit').first()).toBeVisible()
      await stillAt(p, starterId, beforeSelect, `${s.tag}: starter selected`)
      const heightsAfter = await heightsAbove(p, starterId)
      // on the MatePad a row holds the level on its own line, selected or not, so only the phone's rows grow
      if (s.tag === 'phone') expect(heightsAfter, `${s.tag}: the rows above him grew (${heightsBefore} to ${heightsAfter})`).toBeGreaterThan(heightsBefore)

      // tapping him again drops the selection and takes the row-fit lines away
      const beforeDrop = await rowTop(p, starterId)
      await pick(p, starterId).tap()
      await expect(pick(p, starterId)).toHaveAttribute('aria-pressed', 'false')
      await expect(p.getByTestId('row-fit')).toHaveCount(0)
      await stillAt(p, starterId, beforeDrop, `${s.tag}: starter dropped`)

      // a bench row, in turn, stands mid-screen: selecting and dropping him keep his place too
      const bench = await sectionIds(p, 'bench')
      expect(bench.length, `${s.tag}: the bench`).toBeGreaterThan(2)
      const benchId = bench[Math.floor(bench.length / 2)]
      await scrollToMiddle(p, benchId)
      const beforeBench = await rowTop(p, benchId)
      await pick(p, benchId).tap()
      await expect(pick(p, benchId)).toHaveAttribute('aria-pressed', 'true')
      await stillAt(p, benchId, beforeBench, `${s.tag}: bench row selected`)
      const beforeBenchDrop = await rowTop(p, benchId)
      await pick(p, benchId).tap()
      await expect(pick(p, benchId)).toHaveAttribute('aria-pressed', 'false')
      await stillAt(p, benchId, beforeBenchDrop, `${s.tag}: bench row dropped`)

      // a selection moved between two clones of the stands, and then dropped, keeps the tapped row still
      const stands = await sectionIds(p, 'stands')
      expect(stands.length, `${s.tag}: the stands`).toBeGreaterThan(1)
      const fromId = stands[Math.min(1, stands.length - 2)]
      const toId = stands[Math.min(2, stands.length - 1)]
      await scrollToMiddle(p, fromId)
      await pick(p, fromId).tap()
      await expect(pick(p, fromId)).toHaveAttribute('aria-pressed', 'true')
      await scrollToMiddle(p, toId)
      const beforeMove = await rowTop(p, toId)
      await pick(p, toId).tap()
      await expect(pick(p, fromId)).toHaveAttribute('aria-pressed', 'false')
      await expect(pick(p, toId)).toHaveAttribute('aria-pressed', 'true')
      await stillAt(p, toId, beforeMove, `${s.tag}: selection moved in the stands`)
      const beforeStandsDrop = await rowTop(p, toId)
      await pick(p, toId).tap()
      await expect(pick(p, toId)).toHaveAttribute('aria-pressed', 'false')
      await stillAt(p, toId, beforeStandsDrop, `${s.tag}: stands selection dropped`)
    }
  })

  test('UI-3141: a starter selected and a bench clone tapped swap, the row before the tapped place moves at most 1 px, and a manual scroll is not pulled back by the next redraw, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(600_000)
    for (const s of SIZES) {
      await resize(p, s.size)
      await openOwnSquad(p)
      await expect(p.locator('[data-testid^="pick-"][aria-pressed="true"]'), `${s.tag}: no selection at the start`).toHaveCount(0)

      const starters = await sectionIds(p, 'starter')
      const starterId = starters[Math.floor(starters.length / 2)]
      await scrollToMiddle(p, starterId, false)   // only selected: his row stands near the page's top in landscape
      await pick(p, starterId).tap()
      await expect(pick(p, starterId)).toHaveAttribute('aria-pressed', 'true')
      await expect(p.getByTestId('row-fit').first()).toBeVisible()

      const bench = await sectionIds(p, 'bench')
      expect(bench.length, `${s.tag}: the bench`).toBeGreaterThan(2)
      const benchId = bench[Math.floor(bench.length / 2)]
      await scrollToMiddle(p, benchId)
      await expect(pick(p, benchId).getByTestId('row-fit')).toBeVisible()
      const benchNow = await sectionIds(p, 'bench')
      const at = benchNow.indexOf(benchId)
      expect(at, `${s.tag}: a bench row before the tapped one`).toBeGreaterThan(0)
      const anchorId = benchNow[at - 1]
      const before = await rowTop(p, anchorId)

      await pick(p, benchId).tap()
      await expect(p.locator(`[data-testid="lineup-list"] li[data-section="starter"] [data-testid="pick-${benchId}"]`), `${s.tag}: the bench clone in the eleven`).toHaveCount(1)
      await expect(p.locator(`[data-testid="lineup-list"] li[data-section="bench"] [data-testid="pick-${starterId}"]`), `${s.tag}: the starter on the bench`).toHaveCount(1)
      await expect(p.locator('[data-testid^="pick-"][aria-pressed="true"]')).toHaveCount(0)
      await expect(p.getByTestId('row-fit')).toHaveCount(0)
      await stillAt(p, anchorId, before, `${s.tag}: the row before the tapped bench clone`)
      await expect(p.getByTestId('lineup')).toHaveAttribute('data-busy', 'false', { timeout: 60_000 })
      await expect(p.getByTestId('lineup-list')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
      await stillAt(p, anchorId, before, `${s.tag}: after the swap settled`)

      // a manual scroll lets the anchor go; the next redraw, from a programmatic click (no pointer, touch or key), does not pull it back
      const room = await p.evaluate(() => ({ y: scrollY, max: document.documentElement.scrollHeight - innerHeight }))
      const delta = room.max - room.y > 150 ? 120 : -120
      await p.mouse.move(8, Math.round(s.size.height / 2))
      await p.mouse.wheel(0, delta)
      await frames(p)
      const scrolled = await p.evaluate(() => scrollY)
      expect(Math.abs(scrolled - room.y), `${s.tag}: the manual scroll moved the page`).toBeGreaterThan(50)
      const startersBefore = await sectionIds(p, 'starter')
      await p.getByTestId('btn-auto-open').evaluate((el) => (el as HTMLElement).click())
      await expect(p.getByTestId('auto-policy-best')).toBeVisible()
      await p.getByTestId('auto-policy-best').evaluate((el) => (el as HTMLElement).click())
      await p.getByTestId('btn-auto-now').evaluate((el) => (el as HTMLElement).click())
      await expect(p.getByTestId('auto-sheet')).toHaveCount(0)
      await expect.poll(() => sectionIds(p, 'starter'), { timeout: 60_000 }).not.toEqual(startersBefore)
      await expect(p.getByTestId('lineup')).toHaveAttribute('data-busy', 'false', { timeout: 60_000 })
      await frames(p)
      await p.waitForTimeout(300)
      const afterRedraw = await p.evaluate(() => scrollY)
      expect(Math.abs(afterRedraw - scrolled), `${s.tag}: the page pulled back on the redraw (${afterRedraw} vs ${scrolled})`).toBeLessThanOrEqual(2)
    }
  })
})
