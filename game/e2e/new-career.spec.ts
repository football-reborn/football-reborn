// New Career's league and club (specs/game-ui.tsv): page 300's four leagues of two divisions of 20 clubs, a career started on a
// Liga Secunda club, and a Redraw of one bloc against a fresh load of the same seed, at 390×844.
import { expect, test } from '@playwright/test'

import { drawAll, toNewCareer, worldOnPage } from './flow.ts'

const SEED = 'g13c-e2e'

test('UI-100: NewCareer shows four league tabs, each with a Liga Prima and a Liga Secunda of 20 clubs', async ({ page }) => {
  await toNewCareer(page, SEED)
  await expect(page.locator('[role="tab"]')).toHaveCount(4)
  for (let l = 0; l < 4; l++) {
    const tab = page.getByTestId(`tab-league-${l}`)
    expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await tab.click()
    await expect(tab).toHaveAttribute('aria-selected', 'true')
    for (const [tier, name] of [[0, 'Liga Prima'], [1, 'Liga Secunda']] as const) {
      const division = page.getByTestId(`division-${2 * l + tier}`)
      await expect(division.locator('h2')).toContainText(name)
      const rows = division.locator('[data-testid^="row-club-"]')
      await expect(rows).toHaveCount(20)
      for (const id of ['club-heritage', 'club-popularity', 'club-seats', 'club-budget']) await expect(rows.first().getByTestId(id)).not.toBeEmpty()
      await expect(rows.first().getByTestId('club-popularity')).toHaveText(/^\d\.\d$/)
      await expect(rows.first().getByTestId('club-seats')).toHaveText(/^\d{1,3}(,\d{3})*$/)
      await expect(rows.first().getByTestId('club-budget')).toHaveText(/^₵\d+M$/)
    }
  }
  // no sentence about the manager above the clubs
  await expect(page.getByTestId('tt-300')).not.toContainText('Your manager')
  // the column heads never run into each other, at 360, 390 and 1400 px
  for (const width of [360, 390, 1400]) {
    await page.setViewportSize({ width, height: 844 })
    const boxes = await page.evaluate(() => [...document.querySelector('.club-head')!.children].map((c) => {
      const r = document.createRange()
      r.selectNodeContents(c)
      const b = r.getBoundingClientRect()
      return { text: c.textContent ?? '', left: b.left, right: b.right, cell: c.getBoundingClientRect().right }
    }).filter((b) => b.text))
    for (const [i, b] of boxes.entries()) {
      expect(b.right, `${width} px: ${b.text} inside its cell`).toBeLessThanOrEqual(b.cell + 0.5)
      if (i) expect(b.left, `${width} px: ${b.text} after ${boxes[i - 1].text}`).toBeGreaterThan(boxes[i - 1].right)
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })
  // no sideways scroll at 360 px
  await page.setViewportSize({ width: 360, height: 780 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  // a club name wraps only between words and is never cut, the whole name in its title (a row whose name holds a word wider than
  // its cell gives the name the row's width, the figures under their heads)
  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 })
    for (let l = 0; l < 4; l++) {
      await page.getByTestId(`tab-league-${l}`).click()
      const bad = await page.evaluate(() => {
        const problems: string[] = []
        const view = document.documentElement.clientWidth
        for (const name of document.querySelectorAll<HTMLElement>('[data-testid="club-name"]')) {
          const cell = name.getBoundingClientRect()
          if (cell.width === 0) continue
          if (cell.right > view + 0.5) problems.push(`${name.title}: cell past the viewport`)
          if (name.title !== [...name.querySelectorAll('.club-word')].map((w) => w.textContent).join(' ')) problems.push(`${name.title}: title differs from the words`)
          for (const w of name.querySelectorAll<HTMLElement>('.club-word')) {
            const rects = [...w.getClientRects()].filter((r) => r.width > 0)
            if (rects.some((r) => r.right > cell.right + 0.5)) problems.push(`${name.title}: ${w.textContent} runs past its cell`)
            if (new Set(rects.map((r) => Math.round(r.top))).size > 1) problems.push(`${name.title}: ${w.textContent} on several lines`)
            if (getComputedStyle(w).textOverflow === 'ellipsis') problems.push(`${name.title}: ${w.textContent} may be cut`)
          }
        }
        return problems
      })
      expect(bad, `${width} px, league ${l}`).toEqual([])
    }
    // a league's name breaks only between its words
    const cut = await page.evaluate(() => [...document.querySelectorAll('[role="tab"]')].filter((t) => {
      const r = document.createRange(), text = t.firstChild!, lines = (from: number, to: number) => { r.setStart(text, from); r.setEnd(text, to); return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size }
      return [...text.textContent!.matchAll(/\S+/g)].some((w) => lines(w.index, w.index + w[0].length) > 1)
    }).map((t) => t.textContent))
    expect(cut, `${width} px: league names broken inside a word`).toEqual([])
    // a single word of 32 letters, Constantinopolis twice, on one line inside its row, whole: on the phone the name always has the
    // row's width, on a wider screen the row gives it that width when the word needs it
    await page.getByTestId('tab-league-0').click()
    const was = await page.evaluate(() => {
      const name = document.querySelector<HTMLElement>('[data-testid="club-name"]')!, word = name.querySelector<HTMLElement>('.club-word')!
      const old = { text: word.textContent, title: name.title }
      word.textContent = 'Constantinopolis'.repeat(2)
      name.title = name.title.replace(old.text!, word.textContent)
      return old
    })
    // the list is measured again when its width changes
    await page.setViewportSize({ width: width > 400 ? 450 : width - 1, height: 844 })
    if (width > 400) {
      // the narrow width is drawn before the page widens again: two changes in one frame are no change to the list
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
      await page.setViewportSize({ width, height: 844 })
      await expect.poll(() => page.locator('[data-testid^="row-club-"]').first().getAttribute('data-long')).toBe('')
    }
    const long = await page.evaluate(() => {
      const name = document.querySelector<HTMLElement>('[data-testid="club-name"]')!, word = name.querySelector<HTMLElement>('.club-word')!
      const row = name.parentElement!.getBoundingClientRect(), cell = name.getBoundingClientRect(), rects = [...word.getClientRects()]
      return { inside: rects.every((r) => r.right <= cell.right + 0.5 && r.right <= row.right + 0.5), lines: new Set(rects.map((r) => Math.round(r.top))).size, whole: word.scrollWidth <= word.offsetWidth + 1 }
    })
    expect(long.inside, `${width} px: the long word inside its row`).toBe(true)
    expect(long.lines).toBe(1)
    expect(long.whole).toBe(true)
    await page.evaluate((old) => {
      const name = document.querySelector<HTMLElement>('[data-testid="club-name"]')!, word = name.querySelector<HTMLElement>('.club-word')!
      word.textContent = old.text
      name.title = old.title
    }, was)
  }
})

test('UI-101: a career started on a Liga Secunda club opens the Draft with that club, and Home names its division', async ({ page }) => {
  await toNewCareer(page, SEED)
  await page.getByTestId('tab-league-2').click()
  const row = page.getByTestId('division-5').locator('[data-testid^="row-club-"]').nth(3)
  await row.click()
  await expect(row).toHaveAttribute('aria-pressed', 'true')
  const name = (await row.locator('.club-name').innerText()).trim()
  await expect(page.getByTestId('club-foot')).toContainText('Liga Secunda Septentrionis')
  await page.getByTestId('btn-start-career').click()
  await expect(page.getByTestId('screen-draft')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId('draft-club-name')).toHaveText(name)
  await expect(page.getByTestId('draft-club')).toContainText('Liga Secunda Septentrionis')
  await page.getByTestId('btn-auto-complete').click()
  await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
  // page 100's title names the club and its masthead the bloc; the facts' League row names the division alone
  await expect(page.getByTestId('tt-100').locator('.sr-only p[data-row="club"]')).toHaveText(name.toUpperCase())
  await expect(page.getByTestId('home-league')).toHaveText('Liga Secunda Septentrionis')
})

test('UI-102: a Redraw draws that bloc again and keeps the other three; the career starts in that world; a fresh load gives the first world', async ({ page }) => {
  await toNewCareer(page, SEED)
  const first = await worldOnPage(page)
  // Redraw Oceanus on its Liga Prima's page, once its 20 clubs are in Back returns to the draw already made, on the bloc being
  // read, its 20 clubs in
  await page.getByTestId('tab-league-1').click()
  await page.getByTestId('btn-back').click()
  await expect(page.getByTestId('draw-page-202')).toBeVisible()
  await expect(page.getByTestId('btn-redraw')).toHaveText(/Redraw Oceanus/i)
  await page.getByTestId('btn-redraw').click()
  await expect(page.getByTestId('draw-page-202')).toBeVisible()
  await drawAll(page)
  const second = await worldOnPage(page)
  expect(second.slice(2, 4)).not.toEqual(first.slice(2, 4))
  expect([...second.slice(0, 2), ...second.slice(4)]).toEqual([...first.slice(0, 2), ...first.slice(4)])
  // the career is created in the world on screen: a redrawn Oceanus club
  await page.getByTestId('tab-league-1').click()
  const id = second[2].find((c) => !first[2].includes(c))!
  const row = page.getByTestId(`row-club-${id}`)
  const name = (await row.locator('.club-name').innerText()).trim()
  await row.click()
  await page.getByTestId('btn-start-career').click()
  await expect(page.getByTestId('screen-draft')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId('draft-club-name')).toHaveText(name)
  // a fresh load of the seed draws the first world again
  await toNewCareer(page, SEED)
  expect(await worldOnPage(page)).toEqual(first)
})
