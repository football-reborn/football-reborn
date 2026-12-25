// WM-280…WM-286; specs/game-ui-boards.tsv UI-1000…UI-1010: the boards' screens. On the phone of devices.ts a career on seed e2e-1
// holds the Board row, the Board page, the objectives band on page 100 and the managers' reputation cards; the saves of
// boards-saves.ts show an AI club's sacking and the user's board's worry in the news, the sheet of the board's sacking, the empty
// bench's offer, and Season complete's review panel with its league, cup, money and confidence outcomes, a sacking at the review
// included. UI-1010 checks the same screens fit the phone and the MatePad in landscape and portrait. `G131_SHOTS=<folder>` saves
// the UI-1010 screenshots there as `<screen>-<size>.png` (size phone, landscape or portrait). UI-1012 checks the board's confidence
// as a number out of 100 and Home's Season objectives row on the phone and the MatePad in landscape, and `G282_SHOTS=<folder>`
// saves their screenshots there as `home-<size>.png` and `board-<size>.png`. UI-1014 checks that every label of Home's summary
// panel lines up with the first line of its value, and every value starts at the same left edge, keys included, and `G282_SHOTS`
// saves `panel-<size>.png` there.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Page } from '@playwright/test'

import { boardAfterDraft, heldSaves, reviewSackSaves, reviewSaves } from './boards-saves.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerDecisions, expectFits, goKey, homeOnSeed, nextWindowDay, openWorld, playCupDay, playMatchday, resumeSave, simulateToMatchday } from './flow.ts'
import { newChosenContext } from './context.ts'
import { expectPanelAligned, row } from './home-panel.ts'

const SHOTS = process.env.G131_SHOTS
const SIZES = [['phone', PHONE], ['landscape', MATEPAD_LANDSCAPE], ['portrait', MATEPAD_PORTRAIT]] as const
/** the board's confidence C (0–255) as a number out of 100. */
const outOf100 = (c: number): number => Math.round(c * 100 / 255)
const OBJECTIVE_ROWS = ['board-objective-league', 'board-objective-cup', 'board-objective-money'] as const

/** Closes Home's sacking sheet (and the resumed notice under it when it shows) and expects the sheet gone. */
async function closeSackingSheet(page: Page): Promise<void> {
  const sheet = page.getByTestId('sacking-sheet')
  await expect(sheet).toBeVisible({ timeout: 60_000 })
  await sheet.getByTestId('btn-sacking-close').tap()
  await expect(sheet).toHaveCount(0)
  if (await page.getByTestId('btn-resumed-close').isVisible().catch(() => false)) await page.getByTestId('btn-resumed-close').tap()
}

test('UI-1000, UI-1001, UI-1002, UI-1009: Home\'s Board row, the Board page, the objectives band on page 100 and the managers\' reputation cards', async ({ browser, baseURL }) => {
  test.setTimeout(600_000)
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await context.newPage()
  try {
    await homeOnSeed(page, 'e2e-1')
    const want = boardAfterDraft('e2e-1')

    const boardKey = page.getByTestId('home-board').getByTestId('btn-open-board')
    await expect(boardKey).toBeVisible()
    await expect(boardKey).toHaveAttribute('data-confidence', String(outOf100(want.confidence)))
    await expect(boardKey).toHaveText(`${outOf100(want.confidence)} / 100`)
    await expect(page.getByTestId('home-board-term')).toHaveText(/^board confidence$/i)
    const objectives = page.getByTestId('home-objectives')
    await expect(objectives).toHaveAttribute('data-league', String(want.league))
    await expect(objectives).toHaveAttribute('data-place', String(want.place))
    await expect(objectives).toHaveAttribute('data-cup', want.cup ?? 'none')
    await expect(objectives).toHaveText(/^League: [^·]+( · Cup: (quarter|semi)-finals)?$/)
    const objectivesText = await objectives.innerText()
    expect(objectivesText.includes(' · Cup: '), 'the cup part only with a cup objective').toBe(want.cup !== null)
    expect(objectivesText, 'no "a place from"').not.toMatch(/place from/i)
    await expect(page.getByTestId('home-objectives-term')).toHaveText(/^season objectives$/i)
    for (const key of OBJECTIVE_ROWS) await expect(row(page, key)).toHaveCount(1)

    await boardKey.tap()
    await expect(page.getByTestId('screen-board')).toBeVisible()
    const league = page.getByTestId('board-league')
    await expect(league).toHaveAttribute('data-level', String(want.league))
    await expect(league).toHaveAttribute('data-place', String(want.place))
    await expect(page.getByTestId('board-cup')).toHaveAttribute('data-cup', want.cup ?? 'none')
    await expect(page.getByTestId('board-money')).toBeVisible()
    await expect(page.getByTestId('board-confidence')).toHaveAttribute('data-confidence', String(outOf100(want.confidence)))
    await expect(page.getByTestId('board-confidence')).toHaveText(`${outOf100(want.confidence)} / 100`)
    for (const id of ['board-term-results', 'board-term-place', 'board-term-fans', 'board-term-money']) {
      const term = page.getByTestId(id)
      await expect(term).toHaveAttribute('data-sign', /^(up|level|down)$/)
      expect(await term.innerText(), `${id}: no digit`).not.toMatch(/\d/)
    }
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()

    await answerDecisions(page)
    await nextWindowDay(page)
    await expect(page.getByTestId('screen-home')).toBeVisible()
    for (const key of OBJECTIVE_ROWS) await expect(row(page, key)).toHaveCount(1)

    const card = page.getByTestId('dialog-manager')
    await page.getByTestId('home-manager-key').tap()
    await expect(card).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
    await expect(card.getByTestId('manager-card-reputation')).toHaveAttribute('data-stars', String(want.reputation))
    await page.getByTestId('btn-close-person').tap()
    await expect(card).toHaveCount(0)

    await page.getByTestId('home-news').getByTestId('btn-opponent-squad').tap()
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    await page.getByTestId('squad-manager').getByTestId('manager-key').tap()
    await expect(card).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
    await expect(card.getByTestId('manager-card-reputation')).toHaveAttribute('data-stars', String(want.opponent.reputation))
    await page.getByTestId('btn-close-person').tap()
    await expect(card).toHaveCount(0)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()

    // a decision that waits holds Simulate
    await answerDecisions(page)
    await simulateToMatchday(page, 1)
    await expect(row(page, 'board-objective-league')).toHaveCount(0)
  } finally {
    await context.close()
  }
})

test('UI-1003: page 100\'s Boards band names an AI club\'s sacking and its reasons, with no text key left', async ({ browser, baseURL }) => {
  test.setTimeout(600_000)
  const save = (await heldSaves()).aiSacked
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await context.newPage()
  try {
    await resumeSave(page, save)
    await expect(row(page, `hl:${save.itemKey}`)).toHaveCount(1)
    await expect(row(page, `reasons:${save.itemKey}`)).toHaveCount(1)
    const text = await page.getByTestId('home-news').innerText()
    expect(text, 'no text key on page 100').not.toMatch(/\b(news|board|sacking)\.[a-z]/)
    expect(text, 'no placeholder on page 100').not.toContain('{')
  } finally {
    await context.close()
  }
})

test('UI-1004: page 100, Home\'s Board row and the Board page say the user\'s board is worried', async ({ browser, baseURL }) => {
  test.setTimeout(600_000)
  const save = (await heldSaves()).worried
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await context.newPage()
  try {
    await resumeSave(page, save)
    await expect(row(page, `hl:${save.itemKey}`)).toHaveCount(1)
    await expect(page.getByTestId('home-board').getByTestId('home-board-worried')).toBeVisible()
    await page.getByTestId('home-board').getByTestId('btn-open-board').tap()
    await expect(page.getByTestId('screen-board')).toBeVisible()
    await expect(page.getByTestId('board-worried')).toBeVisible()
  } finally {
    await context.close()
  }
})

test('UI-1005: the board\'s sacking opens a sheet on Home, Home then holds No club with no Board row, and the sheet opens again', async ({ browser, baseURL }) => {
  test.setTimeout(600_000)
  const save = (await heldSaves()).beforeSack
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await context.newPage()
  try {
    await resumeSave(page, save)
    // the day's Result opens the summary of his match at the club that sacks him: his league match, or his cup match when his
    // board's review follows the cup day that closes the matchday (WM-262); then the round's results
    await goKey(page, save.command).tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    await page.getByTestId('btn-result-only').tap()
    const summary = page.getByTestId(save.command === 'play-cup-day' ? 'screen-cup-result' : 'screen-matchday-result')
    await expect(summary).toBeVisible({ timeout: 60_000 })
    await expect(summary.getByTestId('result-label')).toBeVisible()
    await expect(page.getByTestId('sacking-sheet')).toHaveCount(0)
    await page.getByTestId('btn-result-continue').tap()
    await expect(page.getByTestId('screen-round-results')).toBeVisible()
    await page.getByTestId('btn-results-continue').tap()

    const sheet = page.getByTestId('sacking-sheet')
    await expect(sheet).toBeVisible({ timeout: 60_000 })
    await expect(sheet).toHaveAttribute('data-club', String(save.clubId))
    await expect(sheet).toHaveAttribute('data-matchday', String(save.record.matchday))
    await expect(sheet.getByTestId('sacking-when')).toBeVisible()
    await expect(sheet.getByTestId('sacking-confidence')).toHaveAttribute('data-confidence', String(outOf100(save.record.confidence)))
    await expect(sheet.getByTestId('sacking-confidence')).toHaveText(new RegExp(`^${outOf100(save.record.confidence)} / 100`))
    await expect(sheet.getByTestId('sacking-place')).toHaveAttribute('data-place', String(save.record.place))
    const kinds = await sheet.locator('[data-testid="sacking-reason"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-kind')))
    expect(kinds, 'the sacking\'s reasons in the record\'s order').toEqual(save.record.reasons)

    await sheet.getByTestId('btn-sacking-close').tap()
    await expect(sheet).toHaveCount(0)
    await expect(page.getByTestId('home-board')).toHaveCount(0)
    const open = page.getByTestId('home-club').getByTestId('btn-open-sacking')
    await expect(open).toBeVisible()
    await open.tap()
    await expect(sheet).toBeVisible()
    const offers = Number(await sheet.getByTestId('sacking-offers').getAttribute('data-count'))
    await sheet.getByTestId('btn-sacking-close').tap()
    await expect(sheet).toHaveCount(0)

    if (offers > 0) await expect(page.locator('[data-testid="decision"][data-kind="job-offer"]')).toHaveCount(offers)
    else await expect(page.locator('[data-testid="decision"][data-kind="job-offer"]')).toHaveCount(0)
    await expect(row(page, 'hl:lead:user-sacked')).toHaveCount(1)
  } finally {
    await context.close()
  }
})

test('UI-1006: the empty bench\'s offer is shown with Simulate held; Accept puts the user at the club and the next matchday plays', async ({ browser, baseURL }) => {
  test.setTimeout(600_000)
  const save = (await heldSaves()).benchOffer
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await context.newPage()
  try {
    await resumeSave(page, save)
    await closeSackingSheet(page)

    const offer = page.locator(`[data-testid="decision"][data-kind="job-offer"][data-bench="true"][data-club="${save.clubId}"]`)
    await expect(offer).toBeVisible()
    await expect(page.getByTestId('btn-simulate')).toBeDisabled()
    await page.getByTestId(`btn-accept-offer-${save.offerId}`).tap()

    const boardKey = page.getByTestId('home-board').getByTestId('btn-open-board')
    await expect(boardKey).toBeVisible({ timeout: 60_000 })
    await expect(boardKey).toHaveAttribute('data-confidence', String(outOf100(160)))
    await expect(boardKey).toHaveText('63 / 100')
    await expect(page.getByTestId('home-objectives')).toBeVisible()

    await answerDecisions(page)
    const action = await page.getByTestId('tab-continue').getAttribute('data-action')
    if (action === 'play-cup-day') await playCupDay(page)
    else await playMatchday(page)
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    await expect(page.locator('[role="alert"]')).toHaveCount(0)
  } finally {
    await context.close()
  }
})

test('UI-1007: Season complete\'s review panel gives the league, cup, money and confidence outcomes', async ({ browser, baseURL }) => {
  test.setTimeout(600_000)
  const save = (await reviewSaves()).summary
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await context.newPage()
  try {
    await resumeSave(page, save)
    await openWorld(page)
    await page.getByTestId('btn-open-season').tap()
    await expect(page.getByTestId('screen-season-complete')).toBeVisible()

    const review = page.getByTestId('season-review')
    await expect(review).toBeVisible()
    const league = review.getByTestId('season-review-league')
    await expect(league).toHaveAttribute('data-level', String(save.league))
    await expect(league).toHaveAttribute('data-reached', String(save.review.reached))
    const result = save.review.reached < save.league ? 'beaten' : save.review.reached === save.league ? 'met' : 'missed'
    await expect(league).toHaveAttribute('data-result', result)
    await expect(review.getByTestId('season-review-cup')).toHaveCount(save.cup !== null ? 1 : 0)
    await expect(review.getByTestId('season-review-money')).toHaveAttribute('data-result', /^(met|budget|wages|both)$/)
    const delta = save.review.delta > 0 ? 'up' : save.review.delta < 0 ? 'down' : 'level'
    const confidence = review.getByTestId('season-review-confidence')
    await expect(confidence).toHaveAttribute('data-delta', delta)
    await expect(confidence).toHaveAttribute('data-confidence', String(outOf100(save.confidence)))
    await expect(confidence).toHaveText(new RegExp(`^${outOf100(save.confidence)} / 100 · `))
  } finally {
    await context.close()
  }
})

test('UI-1008: a sacking at the season\'s review shows on Home\'s sheet and in Season complete\'s review panel', async ({ browser, baseURL }) => {
  test.setTimeout(600_000)
  const save = (await reviewSackSaves()).summary
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await context.newPage()
  try {
    await resumeSave(page, save)
    const sheet = page.getByTestId('sacking-sheet')
    await expect(sheet).toBeVisible({ timeout: 60_000 })
    await expect(sheet).toHaveAttribute('data-matchday', 'review')
    const sheetKinds = await sheet.locator('[data-testid="sacking-reason"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-kind')))
    expect(sheetKinds, 'the sacking\'s reasons on Home').toEqual(save.reasons)
    await closeSackingSheet(page)

    await openWorld(page)
    await page.getByTestId('btn-open-season').tap()
    await expect(page.getByTestId('screen-season-complete')).toBeVisible()
    const review = page.getByTestId('season-review')
    await expect(review).toBeVisible()
    await expect(review.getByTestId('season-review-sacked')).toBeVisible()
    const reviewKinds = await review.locator('[data-testid="season-review-reason"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-kind')))
    expect(reviewKinds, 'the sacking\'s reasons in Season complete').toEqual(save.reasons)
  } finally {
    await context.close()
  }
})

test('UI-1010: the boards\' screens fit the phone and the MatePad in landscape and portrait', async ({ browser, baseURL }) => {
  test.setTimeout(1_200_000)
  const held = await heldSaves()
  const summary = (await reviewSaves()).summary
  for (const [size, device] of SIZES) {
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      const shot = async (screen: string): Promise<void> => {
        const file = test.info().outputPath(`${screen}-${size}.png`)
        await page.screenshot({ path: file })
        if (SHOTS) {
          fs.mkdirSync(SHOTS, { recursive: true })
          fs.copyFileSync(file, path.join(SHOTS, path.basename(file)))
        }
      }

      await resumeSave(page, held.worried)
      await expectFits(page, '[data-testid="screen-home"]')
      await shot('home')

      await page.getByTestId('home-board').getByTestId('btn-open-board').tap()
      await expect(page.getByTestId('screen-board')).toBeVisible()
      await expectFits(page, '[data-testid="screen-board"]')
      await shot('board')

      await resumeSave(page, held.benchOffer)
      await expect(page.getByTestId('sacking-sheet')).toBeVisible({ timeout: 60_000 })
      await expectFits(page, '[data-testid="sacking-sheet"]')
      await shot('sacking')

      await resumeSave(page, summary)
      await openWorld(page)
      await page.getByTestId('btn-open-season').tap()
      await expect(page.getByTestId('screen-season-complete')).toBeVisible()
      await expectFits(page, '[data-testid="screen-season-complete"]')
      const review = page.getByTestId('season-review')
      await expect(review).toBeVisible()
      await review.scrollIntoViewIfNeeded()
      await shot('review')
    } finally {
      await context.close()
    }
  }
})

for (const [size, device, name] of [['phone', PHONE, 'phone'], ['landscape', MATEPAD_LANDSCAPE, 'MatePad in landscape']] as const) {
  test(`UI-1012: on the ${name}, Home's Board confidence and Season objectives rows, each label level with its value`, async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    const save = (await heldSaves()).worried
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await resumeSave(page, save)
      const n = outOf100(save.confidence)
      const boardRow = page.getByTestId('home-board')
      const boardKey = boardRow.getByTestId('btn-open-board')
      await expect(boardKey).toHaveAttribute('data-confidence', String(n))
      await expect(boardKey).toHaveText(`${n} / 100`)
      await expect(boardRow.getByTestId('home-board-worried')).toBeVisible()
      await expect(page.getByTestId('home-board-term')).toHaveText(/^board confidence$/i)

      const objectives = page.getByTestId('home-objectives')
      await expect(objectives).toHaveAttribute('data-league', String(save.league))
      await expect(objectives).toHaveAttribute('data-place', String(save.place))
      await expect(objectives).toHaveAttribute('data-cup', save.cup ?? 'none')
      await expect(objectives).toHaveText(/^League: [^·]+( · Cup: (quarter|semi)-finals)?$/)
      const objectivesText = await objectives.innerText()
      expect(objectivesText.includes(' · Cup: '), 'the cup part only with a cup objective').toBe(save.cup !== null)
      expect(objectivesText, 'no "a place from"').not.toMatch(/place from/i)
      await expect(page.getByTestId('home-objectives-term')).toHaveText(/^season objectives$/i)

      await boardRow.scrollIntoViewIfNeeded()
      await expectPanelAligned(page)
      const dt = await page.getByTestId('home-board-term').boundingBox()
      const dd = await boardRow.boundingBox()
      expect(dt && dd, 'the Board confidence row has its label and value boxes').toBeTruthy()
      const odt = await page.getByTestId('home-objectives-term').boundingBox()
      const odd = await objectives.boundingBox()
      expect(odt && odd, 'the Season objectives row has its label and value boxes').toBeTruthy()
      expect(odt!.y, 'the Season objectives row under the Board confidence row').toBeGreaterThanOrEqual(dd!.y + dd!.height - 1)
      await expectFits(page, '[data-testid="screen-home"]')

      const shots = process.env.G282_SHOTS
      if (shots) {
        fs.mkdirSync(shots, { recursive: true })
        await page.screenshot({ path: path.join(shots, `home-${size}.png`) })
      }
      await boardKey.tap()
      await expect(page.getByTestId('screen-board')).toBeVisible()
      await expect(page.getByTestId('board-confidence')).toHaveAttribute('data-confidence', String(n))
      await expectFits(page, '[data-testid="screen-board"]')
      if (shots) await page.screenshot({ path: path.join(shots, `board-${size}.png`) })
    } finally {
      await context.close()
    }
  })
}

for (const [size, device, name] of [['phone', PHONE, 'phone'], ['landscape', MATEPAD_LANDSCAPE, 'MatePad in landscape']] as const) {
  test(`UI-1014: on the ${name}, every label of Home's summary panel lines up with the first line of its value, and every value starts at the same left edge, keys included`, async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    const save = (await heldSaves()).worried
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await resumeSave(page, save)
      await expect(page.getByTestId('home-board')).toBeVisible()
      await expect(page.locator('[data-testid="home-manager"] button').first()).toBeVisible()
      await expectPanelAligned(page)
      for (const [what, loc] of [
        ['the manager\'s key', page.locator('[data-testid="home-manager"] button').first()],
        ['the Board confidence key', page.getByTestId('btn-open-board')],
        ['Simulate to…', page.getByTestId('btn-simulate')],
      ] as const) {
        const box = await loc.boundingBox()
        expect(box, `${what} has a box`).toBeTruthy()
        expect(box!.height, `${what} keeps its 44 px tap area`).toBeGreaterThanOrEqual(44)
      }
      const shots = process.env.G282_SHOTS
      if (shots) {
        fs.mkdirSync(shots, { recursive: true })
        await page.getByTestId('home-facts').screenshot({ path: path.join(shots, `panel-${size}.png`) })
      }
    } finally {
      await context.close()
    }
  })
}

for (const [size, device, name] of [['phone', PHONE, 'phone'], ['landscape', MATEPAD_LANDSCAPE, 'MatePad in landscape']] as const) {
  test(`UI-2967: on the ${name}, a value of Home's summary panel whose first line holds a key has no empty band under that line`, async ({ browser, baseURL }) => {
    test.setTimeout(600_000)
    const save = (await heldSaves()).worried
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await resumeSave(page, save)
      await expect(page.getByTestId('home-board')).toBeVisible()
      await expect(page.locator('[data-testid="home-manager"] button').first()).toBeVisible()
      await page.getByTestId('home-facts').scrollIntoViewIfNeeded()
      // each value cell's text line boxes: the rects of its text nodes, grouped into lines by their tops (within 2 px)
      const cells = await page.evaluate(() => {
        const cells: { cell: string; lines: { top: number; bottom: number; text: string }[] }[] = []
        for (const cell of ['home-manager', 'home-board']) {
          const el = document.querySelector(`[data-testid="${cell}"]`)
          if (!el) { cells.push({ cell, lines: [] }); continue }
          const rects: { top: number; bottom: number; text: string }[] = []
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const text = node as Text
            if (!text.data.trim()) continue
            const parent = text.parentElement
            if (!parent || parent.closest('.sr-only') || parent.getClientRects().length === 0) continue
            const range = document.createRange()
            range.selectNodeContents(text)
            for (const r of range.getClientRects()) {
              if (r.width <= 0 || r.height <= 0) continue
              rects.push({ top: r.top, bottom: r.bottom, text: text.data.trim() })
            }
          }
          rects.sort((a, b) => a.top - b.top)
          const lines: { top: number; bottom: number; text: string }[] = []
          for (const r of rects) {
            const line = lines.find((l) => Math.abs(l.top - r.top) <= 2)
            if (line) {
              line.top = Math.min(line.top, r.top)
              line.bottom = Math.max(line.bottom, r.bottom)
              if (!line.text.includes(r.text)) line.text = `${line.text} ${r.text}`.trim()
            } else lines.push({ ...r })
          }
          lines.sort((a, b) => a.top - b.top)
          cells.push({ cell, lines })
        }
        return cells
      })
      const multi = cells.filter((c) => c.lines.length >= 2)
      expect(multi.length, 'at least one value of Home\'s summary panel wraps to a second line').toBeGreaterThanOrEqual(1)
      for (const c of multi) {
        for (let i = 1; i < c.lines.length; i++) {
          const gap = c.lines[i].top - c.lines[i - 1].bottom
          expect(gap, `${c.cell}: ${gap.toFixed(1)} px empty band between "${c.lines[i - 1].text}" and "${c.lines[i].text}"`).toBeLessThanOrEqual(6)
        }
      }
      for (const [what, loc] of [
        ['the manager\'s key', page.locator('[data-testid="home-manager"] button').first()],
        ['the Board confidence key', page.getByTestId('btn-open-board')],
      ] as const) {
        const box = await loc.boundingBox()
        expect(box, `${what} has a box`).toBeTruthy()
        expect(box!.height, `${what} keeps its 44 px tap area`).toBeGreaterThanOrEqual(44)
      }
    } finally {
      await context.close()
    }
  })
}
