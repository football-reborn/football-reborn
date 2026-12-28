// (specs/game-ui-new-career.tsv UI-3100…UI-3111): New Career's pages and the drafts on the phone (360×780, DPR 3) and the MatePad
// in landscape (1200×673). UI-3100 checks page 140's chosen bank, UI-3101…UI-3103 page 145's sizes, regions and teletext,
// UI-3104…UI-3106 page 150's coach values, card and page 151, UI-3107…UI-3109 page 200's draw, page 300's keys and New draw's
// question, UI-3110 the season-1 draft's waiting line and dimmed Pick keys, and UI-3111 the youth draft's decision on Home.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { closeMoments, drawAll, offlineGitHub, openSeed, resumeSave } from './flow.ts'
import { github } from './github.ts'
import { seasonSaves } from './season-saves.ts'
import { newChosenContext } from './context.ts'

const SEED = 'g286-l'
const SIZES = [['phone', PHONE], ['landscape', MATEPAD_LANDSCAPE]] as const

/** Runs of whitespace read as one, trimmed. */
const norm = (text: string): string => text.replace(/\s+/g, ' ').trim()
/** `text` escaped for a regular expression. */
const esc = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

interface Box { x: number; y: number; width: number; height: number }

/** The element's box, asserted non-null. */
async function box(locator: Locator): Promise<Box> {
  const b = await locator.boundingBox()
  expect(b, 'the element has a box').not.toBeNull()
  return b!
}

/** Whether two boxes overlap by more than 0.5 px in both axes. */
const overlaps = (a: Box, b: Box): boolean =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.5 &&
  Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.5

/** Whether the element's text stands on one line: its text's height below 1.5 × its line-height (a key's own height is its padding's). */
const oneLine = (locator: Locator): Promise<boolean> => locator.evaluate((e) => {
  const range = document.createRange()
  range.selectNodeContents(e)
  const cs = getComputedStyle(e)
  const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.25
  return range.getBoundingClientRect().height < lh * 1.5
})

/** The teletext page's text, once written and its rows in. */
async function ttText(page: Page, no: number): Promise<string> {
  const tt = page.getByTestId(`tt-${no}`)
  await expect(tt).toBeVisible({ timeout: 120_000 })
  await expect(tt.locator('.tt-wait')).toHaveCount(0, { timeout: 30_000 })
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => (a as CSSAnimation).animationName === 'tt-in')
    .map((a) => a.finished.catch(() => undefined))))
  // every row of the grid is drawn once the page's writing has ended, the last ones included
  const hidden = await tt.locator('.tt-grid .tt-row-line').evaluateAll((els) => els
    .filter((e) => getComputedStyle(e).visibility !== 'visible').map((e) => (e.textContent ?? '').trim()))
  expect(hidden, `page ${no}: every row drawn`).toEqual([])
  return norm((await tt.textContent()) ?? '')
}

/** Start to page 140 on `seed` (the official bank, GitHub offline). */
async function toPage140(page: Page, seed = SEED): Promise<void> {
  await openSeed(page, seed)
  await closeMoments(page)
  await offlineGitHub(page)
  await page.getByTestId('btn-new-career').tap()
  await expect(page.getByTestId('list-almanacs')).toBeVisible()
}

/** Page 145, the world's size, its sizes read. */
async function toPage145(page: Page, seed = SEED): Promise<void> {
  await toPage140(page, seed)
  await page.getByTestId('btn-almanac-continue').tap()
  await expect(page.getByTestId('screen-world-size')).toBeVisible()
  await expect(page.getByTestId('btn-size-continue')).toBeEnabled()
}

/** Page 150, the coaches. */
async function toPage150(page: Page, seed = SEED): Promise<void> {
  await toPage145(page, seed)
  await page.getByTestId('btn-size-continue').tap()
  await expect(page.getByTestId('screen-coach')).toBeVisible()
  await expect(page.locator('[data-testid^="row-coach-"]').first()).toBeVisible({ timeout: 60_000 })
}

/** The first coach's card. */
async function toCard(page: Page, seed = SEED): Promise<void> {
  await toPage150(page, seed)
  await page.locator('[data-testid^="row-coach-"]').first().tap()
  await expect(page.getByTestId('btn-choose-coach')).toBeVisible()
}

/** Page 151, the first name. */
async function toPage151(page: Page, seed = SEED): Promise<void> {
  await toCard(page, seed)
  await page.getByTestId('btn-choose-coach').tap()
  await expect(page.getByTestId('screen-first-name')).toBeVisible()
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
}

/** Page 200, the world draw. */
async function toPage200(page: Page, seed = SEED): Promise<void> {
  await toPage151(page, seed)
  await page.getByTestId('btn-draw-world').tap()
  await expect(page.getByTestId('draw-page-200')).toBeVisible()
}

/** Page 300, the drawn world's clubs. */
async function toPage300(page: Page, seed = SEED): Promise<void> {
  await toPage200(page, seed)
  await drawAll(page)
  await expect(page.getByTestId('screen-new-career')).toBeVisible()
}

for (const [name, device] of SIZES) {
  test(`UI-3100: the chosen bank alone carries Chosen on its first line, and a tap moves it (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await openSeed(page, SEED)
      await closeMoments(page)
      await github(page, 'recorded')
      await page.getByTestId('btn-new-career').tap()
      const list = page.getByTestId('list-almanacs')
      await expect(list).toBeVisible()
      const official = page.getByTestId('row-almanac-official')
      await expect(official).toBeVisible()
      await expect(list.getByTestId('almanac-chosen')).toHaveCount(1)
      await expect(official.getByTestId('almanac-chosen')).toHaveCount(1)
      await expect(list.getByTestId('almanac-chosen')).toContainText('Chosen')
      const chosenBox = await box(list.getByTestId('almanac-chosen'))
      const rowBox = await box(official)
      expect(chosenBox.x).toBeGreaterThanOrEqual(rowBox.x - 0.5)
      expect(chosenBox.y).toBeGreaterThanOrEqual(rowBox.y - 0.5)
      expect(chosenBox.x + chosenBox.width).toBeLessThanOrEqual(rowBox.x + rowBox.width + 0.5)
      expect(chosenBox.y + chosenBox.height).toBeLessThanOrEqual(rowBox.y + rowBox.height + 0.5)
      const nameBox = await box(official.getByTestId('almanac-name'))
      const centre = chosenBox.y + chosenBox.height / 2
      expect(centre, 'Chosen on the name\'s first line').toBeGreaterThanOrEqual(nameBox.y)
      expect(centre, 'Chosen on the name\'s first line').toBeLessThanOrEqual(nameBox.y + nameBox.height)
      const unofficial = page.getByTestId('row-almanac-github-doodle-fc/cartoon-cup-almanac')
      await unofficial.tap()
      await expect(list.getByTestId('almanac-chosen')).toHaveCount(1)
      await expect(unofficial.getByTestId('almanac-chosen')).toHaveCount(1)
      await expect(official.getByTestId('almanac-chosen')).toHaveCount(0)
      const rowName = norm((await unofficial.getByTestId('almanac-name').textContent()) ?? '')
      await expect(page.getByTestId('almanac-foot')).toContainText(rowName)
    } finally {
      await context.close()
    }
  })

  test(`UI-3101: each size names its leagues and divisions on one line with no invented text (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await toPage145(page)
      const names: Record<string, string> = {
        '4s': '4 leagues · 2 divisions',
        '4': '4 leagues · 1 division',
        '3s': '3 leagues · 2 divisions',
        '3': '3 leagues · 1 division',
        '2s': '2 leagues · 2 divisions',
        '2': '2 leagues · 1 division',
      }
      for (const [s, text] of Object.entries(names)) {
        const row = page.getByTestId(`row-size-${s}`)
        await expect(row.getByTestId('size-name')).toHaveText(text)
        expect(await oneLine(row.getByTestId('size-name')), `${s}: the size's name on one line`).toBe(true)
        await expect(row.getByTestId('size-invents')).toHaveCount(0)
      }
      await expect(page.getByTestId('size-foot')).toHaveText('4 leagues · 2 divisions')
    } finally {
      await context.close()
    }
  })

  test(`UI-3102: page 145's teletext says what the two divisions are (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await toPage145(page)
      const text = await ttText(page, 145)
      expect(text).toContain("LIGA PRIMA each league’s first division, 20 clubs")
      expect(text).toContain("LIGA SECUNDA 20 more clubs; each season its top 3 go up and the Prima’s bottom 3 go down")
      expect(text).not.toContain('…')
    } finally {
      await context.close()
    }
  })

  test(`UI-3103: each region row holds a tick when chosen and sits above the foot (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await toPage145(page)
      const regions = page.locator('[data-testid^="btn-region-"]')
      const count = await regions.count()
      expect(count, 'the regions are listed').toBeGreaterThan(0)
      for (let i = 0; i < count; i++) {
        const btn = regions.nth(i)
        const cls = (await btn.getAttribute('class')) ?? ''
        expect(cls.split(/\s+/), 'no region drawn as a yellow key').not.toContain('btn-primary')
        const pressed = await btn.getAttribute('aria-pressed')
        expect(pressed, 'the region states whether it is chosen').not.toBeNull()
        await expect(btn.getByTestId('region-tick')).toHaveCount(pressed === 'true' ? 1 : 0)
        await expect(btn.getByTestId('size-region-clubs')).toHaveText(/^\d+ clubs? in the DNA bank$/)
        if (name === 'landscape') {
          const nb = await box(btn.getByTestId('size-region-name'))
          const cb = await box(btn.getByTestId('size-region-clubs'))
          const diff = Math.abs((nb.y + nb.height / 2) - (cb.y + cb.height / 2))
          expect(diff, 'the name and the clubs share a line at 1200 px').toBeLessThan(4)
        }
      }
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await page.waitForTimeout(300)
      const last = await box(regions.last())
      const foot = await box(page.locator('[data-screen-foot]'))
      expect(last.y + last.height, 'the last region sits whole above the foot').toBeLessThanOrEqual(foot.y + 0.5)
      expect(last.y, 'the last region sits whole below the top').toBeGreaterThanOrEqual(0)
    } finally {
      await context.close()
    }
  })

  test(`UI-3104: each coach row shows his four values under their heads, matching his card, sortable (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await toPage150(page)
      const rows = page.locator('[data-testid^="row-coach-"]')
      await expect(rows.first()).toBeVisible({ timeout: 60_000 })
      const heads = page.getByTestId('coach-heads')
      await expect(heads).toBeVisible()
      const sortIds = ['btn-coach-sort-name', 'btn-coach-sort-developing', 'btn-coach-sort-motivating', 'btn-coach-sort-discipline', 'btn-coach-sort-reading']
      for (const id of sortIds) await expect(heads.getByTestId(id)).toBeVisible()
      const keys = ['developing', 'motivating', 'discipline', 'reading'] as const
      await expect.poll(() => rows.count(), { timeout: 30_000 }).toBeGreaterThanOrEqual(8)
      for (let i = 0; i < 8; i++) {
        const row = rows.nth(i)
        const cells = [
          row.getByTestId('coach-name'), row.getByTestId('coach-nation'), row.getByTestId('coach-formation'),
          ...keys.map((k) => row.getByTestId(`coach-val-${k}`)),
        ]
        const boxes = await Promise.all(cells.map((c) => box(c)))
        const rb = await box(row)
        for (let a = 0; a < boxes.length; a++) {
          const ba = boxes[a]!
          expect(ba.x, `${i}: inside the row`).toBeGreaterThanOrEqual(rb.x - 0.5)
          expect(ba.y, `${i}: inside the row`).toBeGreaterThanOrEqual(rb.y - 0.5)
          expect(ba.x + ba.width, `${i}: inside the row`).toBeLessThanOrEqual(rb.x + rb.width + 0.5)
          expect(ba.y + ba.height, `${i}: inside the row`).toBeLessThanOrEqual(rb.y + rb.height + 0.5)
          for (let b = a + 1; b < boxes.length; b++) expect(overlaps(ba, boxes[b]!), `${i}: two cells overlap`).toBe(false)
        }
        for (const k of keys) {
          const vb = await box(row.getByTestId(`coach-val-${k}`))
          const hb = await box(heads.getByTestId(`btn-coach-sort-${k}`))
          expect(Math.abs((vb.x + vb.width / 2) - (hb.x + hb.width / 2)), `${i}: ${k} under its head`).toBeLessThanOrEqual(8)
        }
      }
      await rows.first().tap()
      const card = page.getByTestId('dialog-coach')
      await expect(card).toBeVisible()
      for (const k of keys) {
        const fromCard = await card.getByTestId(`coach-card-${k}`).getAttribute('data-value')
        const fromRow = await rows.first().getByTestId(`coach-val-${k}`).getAttribute('data-value')
        expect(fromCard, `${k}: the card shows the row's value`).toBe(fromRow)
      }
      await page.getByTestId('btn-close-card').tap()
      await expect(card).toHaveCount(0)
      const discipline = page.getByTestId('btn-coach-sort-discipline')
      await discipline.tap()
      await expect(discipline).toHaveAttribute('aria-pressed', 'true')
      await expect.poll(() => rows.count(), { timeout: 30_000 }).toBeGreaterThanOrEqual(15)
      const values = await rows.evaluateAll((els) => els.slice(0, 15).map((e) =>
        Number(e.querySelector('[data-testid="coach-val-discipline"]')?.getAttribute('data-value'))))
      for (let i = 1; i < values.length; i++) expect(values[i - 1]!, 'sorted by discipline, highest first').toBeGreaterThanOrEqual(values[i]!)
      const byName = page.getByTestId('btn-coach-sort-name')
      await byName.tap()
      await expect(byName).toHaveAttribute('aria-pressed', 'true')
      const names = await rows.evaluateAll((els) => els.slice(0, 15).map((e) => (e.querySelector('[data-testid="coach-name"]')?.textContent ?? '').trim()))
      for (let i = 1; i < names.length; i++) {
        expect(names[i - 1]!.localeCompare(names[i]!), `${names[i - 1]} before ${names[i]}`).toBeLessThanOrEqual(0)
      }
    } finally {
      await context.close()
    }
  })

  test(`UI-3105: the coach card names him once and its keys and headings read as specified (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await toCard(page)
      const card = page.getByTestId('dialog-coach')
      await expect(card).toBeVisible()
      const knownName = norm((await card.getByTestId('coach-card-name').textContent()) ?? '')
      expect(knownName.length, 'the card names the coach').toBeGreaterThan(0)
      const fullName = card.getByTestId('coach-card-full-name')
      if (await fullName.count() > 0) {
        expect(norm((await fullName.textContent()) ?? ''), 'the full name differs from the known name').not.toBe(knownName)
      } else {
        const inner = (await card.innerText()).toLowerCase()
        const times = inner.split(knownName.toLowerCase()).length - 1
        expect(times, 'the card names the coach once').toBe(1)
      }
      await expect(card.getByTestId('coach-card-legend-head')).toHaveText('His values (out of 7)')
      await expect(card.getByTestId('coach-card-formations-hint')).toHaveText('Tap one to see it on the pitch.')
      const choose = card.getByTestId('btn-choose-coach')
      await expect(choose).toHaveText('Choose this coach')
      expect(await oneLine(choose), 'Choose this coach on one line').toBe(true)
      await expect(choose).toHaveAccessibleName(`Choose this coach, Choose ${knownName}`)
    } finally {
      await context.close()
    }
  })

  test(`UI-3106: page 151's CODE fact names the coach's whole name with no ellipsis (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await toCard(page)
      const card = page.getByTestId('dialog-coach')
      const knownName = norm((await card.getByTestId('coach-card-name').textContent()) ?? '')
      await card.getByTestId('btn-choose-coach').tap()
      await expect(page.getByTestId('screen-first-name')).toBeVisible()
      const text = await ttText(page, 151)
      expect(text).toMatch(new RegExp(`CODE [A-Z]{3}, from ${esc(knownName)} GENERATION`))
      expect(text).not.toContain('…')
    } finally {
      await context.close()
    }
  })

  test(`UI-3107: page 200 lists each region's page and one key row in the key colours (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await toPage200(page)
      const text = await ttText(page, 200)
      expect(text).toMatch(/MARE NOSTRUM page 201/)
      expect(text).toMatch(/OCEANUS page 202/)
      expect(text).toMatch(/SEPTENTRIO page 203/)
      expect(text).toMatch(/NOVUS ORBIS page 204/)
      expect(text).toContain('DRAW ALL every club now, on page 300')
      expect(text).toContain('NEW DRAW draw every league again')
      expect(text).toContain('CONTINUE one league a page, from 201')
      const tt = page.getByTestId('tt-200')
      const inkOf = async (label: string): Promise<string> => {
        const classes = await tt.locator('span').evaluateAll((els, l) => els
          .filter((e) => !e.closest('button') && (e.textContent ?? '').trim() === l)
          .map((e) => e.getAttribute('class') ?? ''), label)
        expect(classes.length, `${label} on page 200`).toBeGreaterThan(0)
        return classes.join(' ')
      }
      expect(await inkOf('DRAW ALL')).toContain('tt-accent')
      expect(await inkOf('NEW DRAW')).toContain('tt-green')
      expect(await inkOf('CONTINUE')).toContain('tt-own')
    } finally {
      await context.close()
    }
  })

  test(`UI-3108: page 300's back key reads To the draw on one line and its facts are plain (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await toPage300(page)
      const back = page.getByTestId('btn-back')
      await expect(back).toHaveText('To the draw')
      expect(await oneLine(back), 'To the draw on one line').toBe(true)
      const title = page.getByTestId('screen-new-career').locator('h1')
      const size = await title.evaluate((e) => {
        const r = e.getBoundingClientRect()
        return { height: r.height, lineHeight: parseFloat(getComputedStyle(e).lineHeight) || 20 }
      })
      expect(size.height, 'the title takes at most two lines').toBeLessThan(2.5 * size.lineHeight)
      const text = await ttText(page, 300)
      expect(text).toContain("HERITAGE the club’s legends in the DNA bank")
      expect(text).toContain('POPULARITY fans: tickets sold, commercial income and a share of media money')
      expect(text).toContain("SEATS the stadium’s size")
      expect(text).not.toContain('…')
    } finally {
      await context.close()
    }
  })

  test(`UI-3109: New draw asks first, Cancel keeps the draw and Draw again opens a new seed (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await toPage300(page)
      const seedOf = () => page.locator('[data-boot]').getAttribute('data-seed')
      const firstRow = () => page.locator('[data-testid^="row-club-"]').first().getAttribute('data-testid')
      const seed = await seedOf()
      const rowId = await firstRow()
      await page.getByTestId('btn-new-draw').tap()
      const dialog = page.getByTestId('dialog-new-draw')
      await expect(dialog).toBeVisible()
      await expect(dialog.locator('h2')).toHaveText('Draw again?')
      await expect(dialog.getByTestId('new-draw-text')).toHaveText('This draw is lost: every league is drawn again.')
      await dialog.getByTestId('btn-new-draw-cancel').tap()
      await expect(page.getByTestId('dialog-new-draw')).toHaveCount(0)
      await expect(page.getByTestId('screen-new-career')).toBeVisible()
      expect(await seedOf()).toBe(seed)
      expect(await firstRow()).toBe(rowId)
      await page.getByTestId('btn-new-draw').tap()
      await expect(page.getByTestId('dialog-new-draw')).toBeVisible()
      await page.getByTestId('btn-new-draw-confirm').tap()
      await expect(page.getByTestId('draw-page-200')).toBeVisible()
      expect(await seedOf()).not.toBe(seed)
    } finally {
      await context.close()
    }
  })

  test(`UI-3110: while other clubs pick the Pick keys are dimmed and the foot counts down to your turn (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      await toPage300(page, 'uxl-shots')
      await page.getByTestId('btn-start-career').tap()
      const play = page.getByTestId('btn-play-draft')
      await expect(play).toBeEnabled({ timeout: 120_000 })
      await play.tap()
      const skip = page.getByTestId('btn-draft-skip')
      let skipVisible = true
      await skip.waitFor({ state: 'visible', timeout: 3_000 }).catch(() => { skipVisible = false })
      if (!skipVisible) {
        const auto = page.getByTestId('btn-auto-pick')
        await expect(auto).toBeEnabled({ timeout: 60_000 })
        await auto.tap()
      }
      await expect(skip).toBeVisible({ timeout: 60_000 })
      const turn = page.getByTestId('draft-turn-in')
      await expect(turn).toBeVisible()
      const turnText = norm((await turn.textContent()) ?? '')
      const match = /^Your turn in (\d+) picks?$/.exec(turnText)
      expect(match, `the foot reads "Your turn in <n> picks" (reads "${turnText}")`).not.toBeNull()
      const picks = Number(match![1])
      expect(Number(await turn.getAttribute('data-picks')), 'data-picks matches the line').toBe(picks)
      expect(turnText, 'pick for one, picks for more').toBe(`Your turn in ${picks} ${picks === 1 ? 'pick' : 'picks'}`)
      // the candidates may be drawn after the foot on a slow machine
      await expect(page.getByTestId('draft-rows').locator('[data-testid="btn-pick"]:visible').first()).toBeVisible({ timeout: 30_000 })
      const dimmed = await page.getByTestId('draft-rows').locator('[data-testid="btn-pick"]').evaluateAll((els) => els
        .filter((e) => {
          const r = e.getBoundingClientRect()
          const cs = getComputedStyle(e)
          return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'
        })
        .map((e) => parseFloat(getComputedStyle(e).opacity)))
      expect(dimmed.length, 'visible Pick keys while the others play').toBeGreaterThan(0)
      for (const o of dimmed) expect(o, 'Pick keys dimmed while the others play').toBeLessThanOrEqual(0.5)
      const vw = page.viewportSize()!.width
      const turnBox = await box(turn)
      expect(turnBox.x, 'the line lies inside the viewport').toBeGreaterThanOrEqual(0)
      expect(turnBox.x + turnBox.width, 'the line lies inside the viewport').toBeLessThanOrEqual(vw + 0.5)
      expect(overlaps(turnBox, await box(skip)), 'the line overlaps no key').toBe(false)
      expect(overlaps(turnBox, await box(page.getByTestId('btn-auto-complete'))), 'the line overlaps no key').toBe(false)
      await page.waitForTimeout(1_500)
      if (await turn.count() > 0) {
        expect(Number(await turn.getAttribute('data-picks')), 'the count never grows').toBeLessThanOrEqual(picks)
      }
      await skip.tap()
      await expect(page.getByTestId('draft-turn-in')).toHaveCount(0)
      await expect(page.getByTestId('btn-auto-pick')).toBeEnabled({ timeout: 60_000 })
      const pick = page.getByTestId('draft-rows').locator('[data-testid="btn-pick"]:enabled:visible').first()
      await expect(pick).toBeVisible({ timeout: 60_000 })
      expect(await pick.evaluate((e) => parseFloat(getComputedStyle(e).opacity)), 'Pick keys whole at the user\'s turn').toBe(1)
    } finally {
      await context.close()
    }
  })

  test(`UI-3111: the youth draft's decision on Home reads Open the draft on one line (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(900_000)
    const context = await newChosenContext(browser, { ...device, baseURL })
    const page = await context.newPage()
    try {
      const saves = await seasonSaves()
      await resumeSave(page, saves.draft)
      await expect(page.getByTestId('screen-home')).toBeVisible()
      const open = page.getByTestId('btn-open-youth-draft')
      await expect(open).toHaveText('Open the draft')
      expect(await oneLine(open), 'Open the draft on one line').toBe(true)
    } finally {
      await context.close()
    }
  })
}
