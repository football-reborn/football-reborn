// Choose your club (specs/game-ui-draw.tsv UI-160…UI-163; UI-812): Back reads "To the draw" and returns to the draw already made,
// New draw takes a new seed and plays the four blocs again, the club table keeps its Popularity and Seats columns apart, and New
// draw's tap is inside P6. UI-677: New draw keeps the first name page 151 showed. `G157_RED=1` marks UI-677 as expected to fail,
// for the run on main's code.
import { expect, test, type Page } from '@playwright/test'

import { expectWithinP6, measureTap, throttle } from './p6.ts'
import { drawAll, newCareer, openSeed, toDraw, toNewCareer, worldOnPage } from './flow.ts'

const SEED = 'g13i-draw'
const seedOf = (page: Page) => page.locator('[data-boot]').getAttribute('data-seed')
const leagueOf = (world: number[][]) => new Map(world.flatMap((ids, i) => ids.map((id) => [id, Math.floor(i / 2)] as const)))

test('UI-160: New draw takes a new seed and draws the four blocs again, from page 300 and from page 200', async ({ page }) => {
  test.setTimeout(240_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await toNewCareer(page, SEED)
  const seed = await seedOf(page)
  const first = await worldOnPage(page)
  // page 300: New draw sits left of Start career, which is the rightmost button of the bar
  const newDraw = (await page.getByTestId('btn-new-draw').boundingBox())!
  const start = (await page.getByTestId('btn-start-career').boundingBox())!
  expect(newDraw.x + newDraw.width, 'New draw is left of Start career').toBeLessThanOrEqual(start.x)
  await page.getByTestId('btn-new-draw').click()
  await page.getByTestId('btn-new-draw-confirm').click()
  await expect(page.getByTestId('draw-page-200')).toBeVisible()
  expect(await seedOf(page), 'a new seed').not.toBe(seed)
  // the four blocs play again from the start
  await page.getByTestId('btn-tt-continue').click()
  await expect(page.getByTestId('draw-page-201')).toBeVisible()
  await expect(page.getByTestId('btn-redraw')).toBeVisible()
  await drawAll(page)
  const second = await worldOnPage(page)
  const before = leagueOf(first), after = leagueOf(second)
  const moved = [...after].filter(([id, l]) => before.get(id) !== l).length
  expect(moved, 'a club in another league, or a new club').toBeGreaterThan(0)
  // page 200's New draw takes a new seed too, and the page plays again from its top
  await openSeed(page, SEED)
  await toDraw(page)
  const seed2 = await seedOf(page)
  await page.getByTestId('btn-new-draw').click()
  await expect(page.getByTestId('draw-page-200')).toBeVisible()
  expect(await seedOf(page)).not.toBe(seed2)
  await page.getByTestId('btn-tt-continue').click()
  await expect(page.getByTestId('draw-page-201')).toBeVisible()
  expect(await page.locator('.tt-grid .tt-row-line').filter({ hasText: /^\s+\d+ \S/ }).count()).toBeLessThan(20)
})

test('UI-161: Back reads "To the draw" and shows the draw already made, whole, with its Redraw key', async ({ page }) => {
  test.setTimeout(240_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await toNewCareer(page, SEED)
  const first = await worldOnPage(page)
  const seed = await seedOf(page)
  await expect(page.getByTestId('btn-back')).toHaveText('To the draw')
  await page.getByTestId('tab-league-2').click()
  await page.getByTestId('btn-back').click()
  // the bloc being read, its 20 clubs in at the frame it opens, the key to redraw it present
  await expect(page.getByTestId('draw-page-203')).toBeVisible()
  await expect(page.locator('.tt-grid .tt-row-line').filter({ hasText: /^\s+\d+ \S/ })).toHaveCount(20, { timeout: 500 })
  await expect(page.getByTestId('btn-redraw')).toHaveText(/Redraw Septentrio/i)
  await page.getByTestId('btn-tt-continue').click()
  await expect(page.locator('.tt-grid .tt-row-line').filter({ hasText: /^\s+\d+ \S/ })).toHaveCount(20, { timeout: 500 })
  // the seed is the same and so is the world
  expect(await seedOf(page)).toBe(seed)
  await drawAll(page)
  expect(await worldOnPage(page)).toEqual(first)
})

test('UI-162: Popularity and Seats keep 12 px or more apart and right-aligned at 390 px, 1200×790 and 1440 px', async ({ page }) => {
  test.setTimeout(240_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await toNewCareer(page, SEED)
  for (const [width, height] of [[390, 844], [1200, 790], [1440, 900]]) {
    await page.setViewportSize({ width, height })
    const cells = await page.getByTestId('division-0').evaluate((section) => {
      const box = (el: Element) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right } }
      const rows = [...section.querySelectorAll('.club-cols')]
      return rows.slice(0, 8).map((row) => ({
        pop: box(row.children[3]), seats: box(row.children[4]), align: [getComputedStyle(row.children[3]).textAlign, getComputedStyle(row.children[4]).textAlign],
        text: (row.children[4].textContent ?? '').length,
        overflow: row.children[4].scrollWidth > row.children[4].clientWidth || row.children[3].scrollWidth > row.children[3].clientWidth,
      }))
    })
    for (const c of cells) {
      expect(c.seats.left - c.pop.right, `${width}: the gap between the Popularity and Seats cells`).toBeGreaterThanOrEqual(12)
      expect(c.align, `${width}: right-aligned`).toEqual(['right', 'right'])
      expect(c.overflow, `${width}: no clipped number`).toBe(false)
    }
    // the number itself ends at its cell's right edge, so the visible gap is no smaller than the cell's
    const texts = await page.getByTestId('division-0').locator('.club-cols').nth(1).evaluate((row) => {
      const r = (el: Element) => { const g = document.createRange(); g.selectNodeContents(el); return g.getBoundingClientRect() }
      return { pop: r(row.children[3]).right, seats: r(row.children[4]).left }
    })
    expect(texts.seats - texts.pop, `${width}: the numbers' gap`).toBeGreaterThanOrEqual(12)
  }
})

// New draw asks first, so the tap on it opens the question and the tap on Draw again opens page 200, each inside P6
test('UI-163: the New draw tap on page 300 and its Draw again are inside P6 at 390 px with 4× CPU throttling', async ({ page }, info) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await toNewCareer(page, SEED)
  await throttle(page)
  expectWithinP6(await measureTap(page, info, 'New draw → its question', page.getByTestId('btn-new-draw'), '[data-testid="dialog-new-draw"]'))
  expectWithinP6(await measureTap(page, info, 'Draw again → page 200', page.getByTestId('btn-new-draw-confirm'), '[data-testid="draw-page-200"]'))
  await throttle(page, 1)
})

// New draw is a fresh start as the draft's Restart is, so it keeps the coach and the first name the user saw on page 151, drawn or
// typed; only Start draws a new name
test('UI-677: New draw on page 200 and on page 300 keeps the drawn first name page 151 showed, with its line, and the career starts with it', async ({ page }) => {
  test.fail(process.env.G157_RED === '1', 'red on main\'s code')
  test.setTimeout(300_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await openSeed(page, SEED)
  await newCareer(page, 'click')
  await page.locator('[data-testid^="row-coach-"]').first().click()
  await page.getByTestId('btn-choose-coach').click()
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
  const name = await page.getByTestId('input-first-name').inputValue()
  const foot = await page.getByTestId('name-foot').innerText()
  const back151 = async (from: string) => {
    await page.getByTestId('btn-back').click()
    await expect(page.getByTestId('input-first-name'), `${from}: the name page 151 showed`).toHaveValue(name)
    await expect(page.getByTestId('name-foot'), `${from}: its line`).toHaveText(foot)
  }
  // page 200's New draw, then Back
  await page.getByTestId('btn-draw-world').click()
  await expect(page.getByTestId('draw-page-200')).toBeVisible()
  const seed = await seedOf(page)
  await page.getByTestId('btn-new-draw').click()
  await expect.poll(() => seedOf(page), 'a new seed').not.toBe(seed)
  await expect(page.getByTestId('draw-page-200')).toBeVisible()
  await back151('page 200')
  // page 300's New draw, then Back from page 200
  await page.getByTestId('btn-draw-world').click()
  await page.getByTestId('btn-tt-continue').click()
  await drawAll(page)
  const seed2 = await seedOf(page)
  await page.getByTestId('btn-new-draw').click()
  await page.getByTestId('btn-new-draw-confirm').click()
  await expect(page.getByTestId('draw-page-200')).toBeVisible()
  await expect.poll(() => seedOf(page), 'a new seed').not.toBe(seed2)
  await back151('page 300')
  // the career made after New draw is his manager's under that name
  await page.getByTestId('btn-draw-world').click()
  await page.getByTestId('btn-tt-continue').click()
  await drawAll(page)
  await page.getByTestId('btn-start-career').click()
  await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 120_000 })
  await page.getByTestId('btn-auto-complete').click()
  await expect(page.getByTestId('home-manager')).toContainText(name, { timeout: 120_000 })
})

test('UI-812: on a phone the club and its league read on one line over the two keys, and no league tab cuts its name', async ({ page }) => {
  test.setTimeout(240_000)
  await page.setViewportSize({ width: 360, height: 780 })
  await toNewCareer(page, SEED)
  const foot = () => page.evaluate(() => {
    const box = (id: string) => document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect()
    const text = document.querySelector<HTMLElement>('[data-testid="club-foot"]')!
    const range = document.createRange()
    range.selectNodeContents(text)
    const tabs = [...document.querySelectorAll<HTMLElement>('[data-testid^="tab-league-"]')]
    return {
      text: box('club-foot'), draw: box('btn-new-draw'), start: box('btn-start-career'), lines: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size,
      cut: tabs.filter((b) => {
        const r = document.createRange()
        r.selectNodeContents(b)
        const t = r.getBoundingClientRect(), e = b.getBoundingClientRect()
        return t.left < e.left + 6 || t.right > e.right - 6
      }).map((b) => b.textContent),
    }
  })
  for (const league of await page.locator('[data-testid^="tab-league-"]').all()) {
    await league.click()
    await page.locator('[data-testid^="club-row-"], [data-testid^="row-club-"]').first().click()
    const f = await foot()
    expect(f.lines, 'the club and its league on one line').toBe(1)
    expect(f.text.bottom, 'over the keys').toBeLessThanOrEqual(f.draw.top)
    expect(Math.abs(f.draw.top - f.start.top), 'the keys on one row').toBeLessThanOrEqual(1)
    expect(f.cut, 'no tab cuts its name').toEqual([])
  }
  await page.setViewportSize({ width: 1200, height: 673 })
  const wide = await foot()
  expect(wide.text.bottom, 'on a tablet the text stays beside the keys').toBeGreaterThan(wide.draw.top)
  expect(wide.text.right).toBeLessThanOrEqual(wide.draw.left)
  expect(wide.cut).toEqual([])
})
