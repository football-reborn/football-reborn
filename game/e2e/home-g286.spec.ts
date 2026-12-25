// (specs/game-ui-boards.tsv UI-2960, specs/game-ui-phone-ux.tsv UI-2961, UI-2962, UI-2966, specs/game-ui-people.tsv UI-2963,
// specs/game-ui-stops.tsv UI-2964): Home on the phone (360×780, DPR 3) and on the MatePad in landscape (1200×673). UI-2960 checks
// the board's worry reads its confidence now, on the worried save and on its copy at 255; UI-2961 checks Home names the next match
// once, in Next games; UI-2962 the summary panel's place under the decisions block; UI-2963 the manager card's values with their
// scale; UI-2964 the line under each Simulate choice; UI-2966 the season review's Season summary key, NEXT reading Youth draft and
// Simulate hidden. `G286F_SHOTS=<folder>` saves the screenshots there as `<name>-<size>.png`; otherwise none are taken.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { heldSaves } from './boards-saves.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { expectFits, resumeSave } from './flow.ts'
import { cupSave } from './home-saves.ts'
import { seasonSaves } from './season-saves.ts'
import { newChosenContext } from './context.ts'
import { expectPanelAligned, row } from './home-panel.ts'

const SHOTS = process.env.G286F_SHOTS
const SIZES = [['phone', PHONE], ['landscape', MATEPAD_LANDSCAPE]] as const

/** Nothing in the Simulate to sheet is cut or wider than the screen. */
async function sheetFits(p: Page): Promise<void> {
  const dialog = p.getByTestId('dialog-simulate')
  await expect(dialog).toBeVisible()
  const fit = await dialog.evaluate((el) => {
    const vw = document.documentElement.clientWidth
    const r = el.getBoundingClientRect()
    const parts = [...el.querySelectorAll('h2, p, button')].map((k) => {
      const b = k.getBoundingClientRect()
      return { text: (k.textContent ?? '').trim().slice(0, 60), left: b.left, right: b.right, sw: k.scrollWidth, cw: k.clientWidth }
    })
    return { left: r.left, right: r.right, sw: el.scrollWidth, cw: el.clientWidth, vw, docW: document.documentElement.scrollWidth, docCw: document.documentElement.clientWidth, parts }
  })
  expect(fit.docW).toBeLessThanOrEqual(fit.docCw)
  expect(fit.left).toBeGreaterThanOrEqual(-0.5)
  expect(fit.right).toBeLessThanOrEqual(fit.vw + 0.5)
  expect(fit.sw).toBeLessThanOrEqual(fit.cw + 1)
  for (const k of fit.parts) {
    expect(k.left, k.text).toBeGreaterThanOrEqual(-0.5)
    expect(k.right, k.text).toBeLessThanOrEqual(fit.vw + 0.5)
    expect(k.sw, k.text).toBeLessThanOrEqual(k.cw + 1)
  }
}

/** Page 100's rows as its reader gives them, all written. */
async function pageRows(p: Page): Promise<{ key: string | null; text: string }[]> {
  await p.getByTestId('tt-100').getByTestId('tt-scroll').tap()
  return p.getByTestId('tt-100').locator('.sr-only p').evaluateAll((els) => els.map((e) => ({ key: e.getAttribute('data-row'), text: e.textContent ?? '' })))
}

/** with G286F_SHOTS set, the viewport (fullPage) saved there as `name` after page 100 is written; otherwise nothing. */
async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return
  if (await page.getByTestId('tt-100').count() > 0) {
    await expect(page.locator('[data-testid="tt-100"] .tt-wait')).toHaveCount(0, { timeout: 30_000 })
    await page.evaluate(() => Promise.all(document.getAnimations()
      .filter((a) => (a as CSSAnimation).animationName === 'tt-in')
      .map((a) => a.finished.catch(() => undefined))))
  }
  fs.mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: path.join(SHOTS, name), fullPage: true })
}

/** with G286F_SHOTS set, `locator` saved there as `name`; otherwise nothing. */
async function elementShot(locator: Locator, name: string): Promise<void> {
  if (!SHOTS) return
  fs.mkdirSync(SHOTS, { recursive: true })
  await locator.screenshot({ path: path.join(SHOTS, name) })
}

for (const [name, device] of SIZES) {
  test(`UI-2960: the board's worry reads its confidence now: worried on the worried save, not on its copy at 255, page 100 keeping the news (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      const held = await heldSaves()
      await resumeSave(page, held.worried)
      const board = page.getByTestId('home-board')
      const worried = board.getByTestId('home-board-worried')
      await expect(worried).toBeVisible()
      await expect(worried).toHaveText(en['home.board-worried'])
      await shot(page, `home-worried-${name}.png`)
      await board.getByTestId('btn-open-board').tap()
      await expect(page.getByTestId('screen-board')).toBeVisible()
      await expect(page.getByTestId('board-worried')).toBeVisible()
      await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()

      const recovered = held.recovered
      await resumeSave(page, recovered)
      await expect(page.getByTestId('home-board').getByTestId('btn-open-board')).toHaveAttribute('data-confidence', '100')
      await expect(page.getByTestId('home-board-worried')).toHaveCount(0)
      await expect(row(page, `hl:${recovered.itemKey}`)).toHaveCount(1)
      await shot(page, `home-recovered-${name}.png`)
      await page.getByTestId('home-board').getByTestId('btn-open-board').tap()
      await expect(page.getByTestId('screen-board')).toBeVisible()
      await expect(page.getByTestId('board-worried')).toHaveCount(0)
    } finally {
      await context.close()
    }
  })

  test.describe(`Home mid-season (${name})`, () => {
    test.describe.configure({ mode: 'serial' })
    let page: Page
    let save: Awaited<ReturnType<typeof cupSave>>
    test.beforeAll(async ({ browser }) => {
      test.setTimeout(600_000)
      const context = await newChosenContext(browser, { ...device, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
      page = await context.newPage()
      save = await cupSave()
      await resumeSave(page, save)
    })
    test.afterAll(async () => { await page.context().close() })

    test(`UI-2961: Home names the next match once, in Next games (${name})`, async () => {
      const rows = await pageRows(page)
      const band = en['news.kickoff'].replace('{matchday}', String(save.matchday)).toUpperCase()
      const at = rows.findIndex((r) => r.text.includes(band))
      expect(at, 'page 100 carries the kick-off band').toBeGreaterThanOrEqual(0)
      const next = (rows[at + 1]?.text ?? '').trimEnd()
      expect(next).not.toMatch(/\b(home|away|neutral)$/)

      const cupValue = page.getByTestId('home-next-cup')
      await expect(cupValue).toBeVisible()
      const label = cupValue.getByTestId('home-next-cup-label')
      await expect(label).toBeVisible()
      await expect(page.getByTestId('home-next-cup-text')).toHaveCount(0)
      expect((await cupValue.innerText()).trim()).toBe((await label.innerText()).trim())

      // where the CUP row is narrower than the label, its words wrap as a sentence: in reading order, none cut
      const words = await label.evaluate((el) => {
        const out: { word: string; rects: number; top: number }[] = []
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const text = node as Text
          for (const m of text.data.matchAll(/\S+/g)) {
            const range = document.createRange()
            range.setStart(text, m.index)
            range.setEnd(text, m.index + m[0].length)
            const rects = range.getClientRects()
            out.push({ word: m[0], rects: rects.length, top: rects.length ? rects[0].top : 0 })
          }
        }
        return out
      })
      expect(words.length, 'the label has words').toBeGreaterThan(0)
      for (const [i, w] of words.entries()) {
        expect(w.rects, `${w.word} stands whole on one line`).toBe(1)
        if (i > 0) expect(w.top, `the label's words read in order: ${words.map((x) => x.word).join(' ')}`).toBeGreaterThanOrEqual(words[i - 1].top - 2)
      }

      const first = page.getByTestId('card-next-games').locator('.next-game').first()
      await expect(first).toHaveAttribute('data-testid', `next-league-${save.matchday}`)
      const homeId = Number(await first.getAttribute('data-home'))
      const awayId = Number(await first.getAttribute('data-away'))
      expect([homeId, awayId]).toContain(save.userClubId)
      const other = first.getByTestId(homeId === save.userClubId ? 'friendly-away' : 'friendly-home')
      expect((await other.innerText()).trim(), 'the other side\'s name').not.toBe('')
      await shot(page, `home-midseason-${name}.png`)
    })

    test(`UI-2962: Home's summary panel stands directly under the decisions block (${name})`, async () => {
      const nested = await page.evaluate(() => {
        const first = document.querySelector('[data-testid="home-first"]')
        const facts = document.querySelector('[data-testid="home-facts"]')
        return !!first && !!facts && facts.parentElement === first && first.lastElementChild === facts
      })
      expect(nested, 'home-facts is home-first\'s last element child').toBe(true)
      const follows = await page.evaluate(() => {
        const block = document.querySelector('[data-testid="decisions-block"]')
        const facts = document.querySelector('[data-testid="home-facts"]')
        return block === null || block.nextElementSibling === facts
      })
      expect(follows, 'home-facts stands directly under the decisions block').toBe(true)
      const factsBox = await page.getByTestId('home-facts').boundingBox()
      const newsBox = await page.getByTestId('home-news').boundingBox()
      expect(factsBox && newsBox, 'the facts and page 100 have boxes').toBeTruthy()
      if (name === 'phone') {
        expect(factsBox!.y + factsBox!.height, 'the facts stand above page 100 on the phone').toBeLessThanOrEqual(newsBox!.y + 0.5)
      } else {
        expect(factsBox!.x, 'the facts stand beside page 100 in landscape').toBeGreaterThanOrEqual(newsBox!.x + newsBox!.width - 1)
        const nextBox = await page.getByTestId('card-next-games').boundingBox()
        expect(nextBox, 'Next games has a box').toBeTruthy()
        expect(factsBox!.y + factsBox!.height, 'the facts stand above Next games in landscape').toBeLessThanOrEqual(nextBox!.y + 0.5)
      }
      await expectPanelAligned(page)
    })

    test(`UI-2963: the manager card's values carry their scale (${name})`, async () => {
      await page.getByTestId('home-manager').getByTestId('home-manager-key').tap()
      const card = page.getByTestId('dialog-manager')
      await expect(card).toBeVisible()
      for (const k of ['developing', 'motivating', 'discipline', 'reading']) {
        const value = card.getByTestId(`manager-card-${k}`)
        const dataValue = await value.getAttribute('data-value')
        expect(dataValue, `manager-card-${k} has a data-value`).not.toBeNull()
        await expect(value).toHaveText(`${Number(dataValue).toFixed(1)} / 7`)
      }
      const reputation = card.getByTestId('manager-card-reputation')
      await expect(reputation).toBeVisible()
      expect(await reputation.innerText()).not.toContain('/')
      await expectFits(page, '[data-testid="dialog-manager"]')
      await elementShot(card, `manager-card-${name}.png`)
      await page.getByTestId('btn-close-person').tap()
    })

    test(`UI-2964: under each Simulate choice one line says what it plays (${name})`, async () => {
      await page.getByTestId('btn-simulate').tap()
      const dialog = page.getByTestId('dialog-simulate')
      await expect(dialog).toBeVisible()
      const m = save.matchday
      const DECIDE = ', or sooner when a decision waits.'
      const lines: Record<string, string> = {
        'next-window': `Plays ${20 - m} matchdays; stops on the winter window’s first day${DECIDE}`,
        'next-decision': `Stops before your next match${DECIDE}`,
        'season-end': `Plays ${39 - m} matchdays and the winter window; stops at the season review. Your manager picks the lineups and answers the bids and talks; Stop ends the run sooner.`,
      }
      for (const target of ['next-window', 'next-decision', 'season-end'] as const) {
        const line = page.getByTestId(`simulate-line-${target}`)
        const btn = page.getByTestId(`btn-simulate-${target}`)
        await expect(line).toHaveText(lines[target])
        await expect(btn).toHaveAttribute('aria-describedby', `simulate-line-${target}`)
        const [btnBox, lineBox] = [(await btn.boundingBox())!, (await line.boundingBox())!]
        expect(lineBox.y).toBeGreaterThanOrEqual(btnBox.y + btnBox.height - 0.5)
      }
      await sheetFits(page)
      await elementShot(dialog, `simulate-sheet-${name}.png`)
      await page.getByTestId('btn-simulate-close').tap()
    })
  })

  test(`UI-2966: at the season review Home opens the season summary, NEXT reads Youth draft and Simulate is hidden (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    const save = (await seasonSaves()).summary
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await resumeSave(page, save)
      await expect(page.getByTestId('home-phase')).toContainText(en['phase.summary'])
      const key = page.getByTestId('home-first').getByTestId('btn-home-season-summary')
      await expect(key).toBeVisible()
      await expect(key).toHaveText(en['season.open'])
      await expect(page.getByTestId('home-next')).toContainText('Youth draft')
      await expect(page.getByTestId('btn-simulate')).toHaveCount(0)
      await expectFits(page, '[data-testid="screen-home"]')
      await shot(page, `home-review-${name}.png`)
      await key.tap()
      await expect(page.getByTestId('screen-season-complete')).toBeVisible()
      await page.getByTestId('btn-season-home').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
    } finally {
      await context.close()
    }
  })
}
