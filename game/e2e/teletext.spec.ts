// Every teletext panel fits its width (specs/game-ui.tsv UI-007): on each page of the flow, at 360, 390 1280 and 1400 px (the
// MatePad's landscape width), in a browser that hides its scrollbars and in one that shows a desktop scrollbar, every row is 40
// cells of one line inside the glass and the viewport, and the page has no sideways scroll (the rule of
// docs/mockups/check-story.mjs). UI-973, on seed e2e-2 after the first matchday whose issue holds a half star, measures page
// 100's and the archived issue's rows of stars against a row of 40 letters at the phone and the MatePad in landscape and in
// portrait. UI-1271, on the same pages at the phone, checks that ⯪ is drawn with the game's own star font (a web font named
// Noto Sans Symbols 2).
import fs from 'node:fs'
import path from 'node:path'

import { chromium, expect, test, type Page } from '@playwright/test'

import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { drawAll, homeOnSeed, newCareer, openSeed, simulateToMatchday } from './flow.ts'
import { newChosenContext } from './context.ts'

const WIDTHS = [360, 390, 1280, 1400]

interface Fit { page: string; width: number; scrollbar: number; problems: string[] }

/** The rows of every terminal on screen measured against the glass, the viewport and the document's width. */
async function fitAt(page: Page, width: number): Promise<Fit> {
  await page.setViewportSize({ width, height: 844 })
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  return page.evaluate((width) => {
    const problems: string[] = []
    const doc = document.documentElement
    const view = doc.clientWidth
    if (doc.scrollWidth > view) problems.push(`sideways scroll: ${doc.scrollWidth} > ${view}`)
    const terminals = [...document.querySelectorAll<HTMLElement>('.terminal')]
    if (!terminals.length) problems.push('no terminal')
    for (const term of terminals) {
      const name = term.dataset.testid ?? '?'
      const grid = term.querySelector<HTMLElement>('.tt-grid')!.getBoundingClientRect()
      const glass = term.querySelector<HTMLElement>('.glass')!.getBoundingClientRect()
      if (glass.right > view + 0.5 || glass.left < -0.5) problems.push(`${name}: glass ${glass.left}–${glass.right} outside 0–${view}`)
      term.querySelectorAll<HTMLElement>('.tt-row-line').forEach((row, i) => {
        const cells = [...(row.textContent ?? '')].length
        if (cells !== 40) problems.push(`${name} row ${i}: ${cells} cells`)
        const range = document.createRange()
        range.selectNodeContents(row)
        const r = range.getBoundingClientRect()
        if (r.right > grid.right + 0.5) problems.push(`${name} row ${i}: text ends at ${r.right.toFixed(1)}, the grid at ${grid.right.toFixed(1)}`)
        if (r.right > view + 0.5) problems.push(`${name} row ${i}: text past the viewport (${r.right.toFixed(1)} > ${view})`)
        if (row.scrollWidth > row.clientWidth + 0.5) problems.push(`${name} row ${i}: overflows its row`)
        const lines = new Set([...range.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top)))
        // a title's letters are scaled to double height, so its boxes sit at two heights on one line
        if (lines.size > 1 && !row.classList.contains('tt-title')) problems.push(`${name} row ${i}: ${lines.size} lines`)
      })
    }
    return { page: terminals.map((t) => t.dataset.testid).join(','), width, scrollbar: window.innerWidth - view, problems }
  }, width)
}

async function walk(page: Page, scrollbar: boolean): Promise<Fit[]> {
  const fits: Fit[] = []
  const check = async () => { for (const w of WIDTHS) fits.push(await fitAt(page, w)); await page.setViewportSize({ width: 390, height: 844 }) }
  // a desktop page with a scrollbar: the root always scrolls, so the bar takes its width on every screen
  if (scrollbar) await page.addInitScript(() => addEventListener('DOMContentLoaded', () => { document.documentElement.style.overflowY = 'scroll' }))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openSeed(page, 'g13c-tt')
  await newCareer(page, 'click')
  await expect(page.locator('[data-testid^="row-coach-"]').first()).toBeVisible()
  await check()                                                               // 150
  await page.locator('[data-testid^="row-coach-"]').first().click()
  await page.getByTestId('btn-choose-coach').click()
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
  await check()                                                               // 151
  await page.getByTestId('btn-draw-world').click()
  await expect(page.getByTestId('draw-page-200')).toBeVisible()
  await check()                                                               // 200
  await page.getByTestId('btn-tt-continue').click()
  await expect(page.getByTestId('tt-201').locator('.tt-row-line')).toHaveCount(23)   // header, title, bar and the 20
  await check()                                                               // 201's Liga Prima
  await drawAll(page)
  await check()                                                               // 300
  await page.getByTestId('btn-start-career').click()
  await expect(page.getByTestId('screen-draft')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId('places-P')).toBeVisible()
  await check()                                                               // 500
  await page.getByTestId('btn-auto-complete').click()
  await expect(page.getByTestId('home-squad')).not.toBeEmpty({ timeout: 60_000 })
  await check()                                                               // 100
  return fits
}

test('UI-007: every teletext panel fits its width at 360, 390 and 1280 px, with and without a scrollbar', async ({ page, baseURL }) => {
  test.setTimeout(240_000)
  const plain = await walk(page, false)
  // Playwright's headless Chromium hides scrollbars; a browser started without that switch shows Chromium's desktop scrollbar
  const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] })
  try {
    const barred = await (await newChosenContext(browser, { baseURL, viewport: { width: 390, height: 844 } })).newPage()
    const withBar = await walk(barred, true)
    expect(withBar.every((f) => f.scrollbar >= 10), `scrollbar widths ${withBar.map((f) => f.scrollbar).join(',')}`).toBe(true)
    const all = [...plain, ...withBar]
    console.log(all.map((f) => `${f.page} @${f.width} bar ${f.scrollbar}: ${f.problems.length ? f.problems.join('; ') : 'fits'}`).join('\n'))
    expect(all.flatMap((f) => f.problems.map((p) => `${f.page} @${f.width} bar ${f.scrollbar}: ${p}`))).toEqual([])
  } finally {
    await browser.close()
  }
})

const SIZES: [string, { width: number; height: number }][] = [
  ['phone', PHONE.viewport],
  ['landscape', MATEPAD_LANDSCAPE.viewport],
  ['portrait', MATEPAD_PORTRAIT.viewport],
]

/** Copies a screenshot to FR_SHOTS when it is set. */
function copyShot(file: string): void {
  const dir = process.env.FR_SHOTS
  if (dir) {
    fs.mkdirSync(dir, { recursive: true })
    fs.copyFileSync(file, path.join(dir, path.basename(file)))
  }
}

/** Measures every row of stars on terminal `testId` against 40 letters at each size, and saves a screenshot of the rows. */
async function starRows(page: Page, testId: string, tag: string): Promise<string[]> {
  const problems: string[] = []
  for (const [sizeName, size] of SIZES) {
    await page.setViewportSize(size)
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    const { letters, rows } = await page.getByTestId(testId).evaluate((term) => {
      const grid = term.querySelector<HTMLElement>('.tt-grid')!
      const measure = (el: Element): number => {
        const range = document.createRange()
        range.selectNodeContents(el)
        return range.getBoundingClientRect().width
      }
      const probe = document.createElement('div')
      probe.className = 'tt-row-line'
      probe.style.whiteSpace = 'pre'
      probe.textContent = 'M'.repeat(40)
      grid.appendChild(probe)
      const letters = measure(probe)
      probe.remove()
      const rows: { text: string; width: number }[] = []
      for (const el of grid.querySelectorAll<HTMLElement>('.tt-row-line')) {
        const text = el.textContent ?? ''
        if (/[★☆⯪]/.test(text)) rows.push({ text, width: measure(el) })
      }
      return { letters, rows }
    })
    if (!rows.some((r) => r.text.includes('⯪'))) problems.push(`${tag} ${sizeName}: no row with ⯪`)
    for (const row of rows) {
      if (Math.abs(row.width - letters) > 0.1) problems.push(`${tag} ${sizeName}: "${row.text.trim()}" ${row.width.toFixed(2)} px, 40 letters ${letters.toFixed(2)} px`)
    }
    await page.getByTestId(testId).evaluate((term) => {
      const row = [...term.querySelectorAll<HTMLElement>('.tt-grid .tt-row-line')].find((el) => (el.textContent ?? '').includes('⯪'))
      row?.scrollIntoView({ block: 'center' })
    })
    const file = test.info().outputPath(`stars-${tag}-${sizeName}.png`)
    await page.getByTestId(testId).screenshot({ path: file })
    copyShot(file)
  }
  await page.setViewportSize(PHONE.viewport)
  return problems
}

/** Checks that the innermost element holding ⯪ on terminal `testId` is drawn with the game's own star font. */
async function halfStarFont(page: Page, testId: string, tag: string): Promise<string[]> {
  const problems: string[] = []
  await page.setViewportSize(PHONE.viewport)
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const cdp = await page.context().newCDPSession(page)
  try {
    await cdp.send('DOM.enable')
    await cdp.send('CSS.enable')
    const { root } = await cdp.send('DOM.getDocument')
    const marked = await page.getByTestId(testId).evaluate((term) => {
      const holds = (el: Element) => [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').includes('⯪'))
      const all = [...term.querySelectorAll<HTMLElement>('*')].filter(holds)
      const inner = all.find((el) => ![...el.querySelectorAll('*')].some(holds)) ?? all[all.length - 1]
      if (!inner) return false
      inner.setAttribute('data-ui-1271-half-star', '')
      return true
    })
    if (!marked) {
      problems.push(`${tag} phone: no element holds ⯪`)
      return problems
    }
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '[data-ui-1271-half-star]' })
    if (!nodeId) {
      problems.push(`${tag} phone: the element holding ⯪ was not found`)
      return problems
    }
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
    if (!fonts.some((f) => f.isCustomFont && /Symbols ?2/.test(f.familyName))) {
      problems.push(`${tag} phone: ⯪ is not drawn from the game's own star font; platform fonts returned: ${JSON.stringify(fonts)}`)
    }
    await page.getByTestId(testId).evaluate((term) => term.querySelector('[data-ui-1271-half-star]')?.removeAttribute('data-ui-1271-half-star'))
  } finally {
    await cdp.detach()
  }
  return problems
}

test.describe('stars on the teletext', () => {
  test.use(PHONE)

  test('UI-973, UI-1271: on page 100 and the newspaper\'s pages a row holding ★, ☆ and ⯪ is as wide as a row of 40 letters, at the phone and the MatePad in landscape and in portrait, and the half star is drawn from the game\'s own star font', async ({ page }) => {
    test.setTimeout(900_000)
    // reduced motion: page 100 written whole at once
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await homeOnSeed(page, 'e2e-2')
    // the first issue after a matchday whose Growth band holds a half star, by matchday 10
    const news = page.getByTestId('home-news')
    let issue = await news.getAttribute('data-issue')
    for (let md = 2; md <= 11; md++) {
      await simulateToMatchday(page, md)
      await page.getByTestId('tab-home').tap()
      await expect(news).not.toHaveAttribute('data-issue', issue!, { timeout: 30_000 })
      issue = await news.getAttribute('data-issue')
      // the page's rows arrive after its frame: the row of stars is waited for before it is measured
      if (await expect(page.getByTestId('tt-100')).toContainText('⯪', { timeout: 5_000 }).then(() => true, () => false)) break
    }
    await expect(page.getByTestId('tt-100')).toContainText('⯪')
    const problems: string[] = []
    problems.push(...await starRows(page, 'tt-100', 'home'))
    problems.push(...await halfStarFont(page, 'tt-100', 'home'))
    // the issue on the page once the days before the matchday are played: the loop may have read one of theirs
    issue = await news.getAttribute('data-issue')
    await page.getByTestId('btn-open-archive').tap()
    await expect(page.getByTestId('screen-newspaper-archive')).toBeVisible()
    await page.getByTestId(`archive-issue-1-${issue}`).tap()
    await expect(page.getByTestId('screen-newspaper-issue')).toBeVisible()
    await expect(page.getByTestId('tt-141')).toContainText('⯪', { timeout: 30_000 })
    problems.push(...await starRows(page, 'tt-141', 'issue'))
    problems.push(...await halfStarFont(page, 'tt-141', 'issue'))
    expect(problems).toEqual([])
  })
})
