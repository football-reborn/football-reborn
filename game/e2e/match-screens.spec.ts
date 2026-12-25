// specs/game-ui-match-screens.tsv UI-2990…UI-2997: the pre-match, the match summary, the round's results and the match page at the
// phone (360×780) and at the MatePad in landscape (1200×673). Seed `e2e-1` at the phone, the first coach and the suggested club.
// `G286I_SHOTS=<folder>` saves the named screenshots there.
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { PHONE } from './devices.ts'
import { goKey, homeOnSeed, homeSettled, lineupAutoPick, nextWindowDay } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const TABLET = { width: 1200, height: 673 }
const PHONE_SIZE = { width: 360, height: 780 }
const SHOTS = process.env.G286I_SHOTS

const shot = async (page: Page, name: string): Promise<void> => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

type Size = 'phone' | 'tablet'

/** A box on the screen. */
interface Box { left: number; top: number; right: number; bottom: number; width: number; height: number }

async function box(locator: Locator): Promise<Box> {
  const b = await locator.boundingBox()
  if (!b) throw new Error('the element has no box')
  return { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height, width: b.width, height: b.height }
}

/** The number of lines the element's contents stand on: distinct rounded tops of the text nodes' rects, within 2 px one line. */
async function oneLine(locator: Locator): Promise<number> {
  return locator.evaluate((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const tops: number[] = []
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim()) continue
      const range = document.createRange()
      range.selectNodeContents(n)
      for (const r of range.getClientRects()) if (r.width > 0) tops.push(Math.round(r.top))
    }
    tops.sort((a, b) => a - b)
    const lines: number[] = []
    for (const top of tops) if (lines.length === 0 || top - lines[lines.length - 1] > 2) lines.push(top)
    return lines.length
  })
}

/** Runs `fn` at the phone and then at the tablet, saving a screenshot of each, and leaves the viewport at the phone. */
async function atBoth(page: Page, name: string, fn: (size: Size) => Promise<void>): Promise<void> {
  await page.setViewportSize(PHONE_SIZE)
  await page.waitForTimeout(300)
  await fn('phone')
  await shot(page, `${name}-phone`)
  await page.setViewportSize(TABLET)
  await page.waitForTimeout(300)
  await fn('tablet')
  await shot(page, `${name}-tablet`)
  await page.setViewportSize(PHONE_SIZE)
  await page.waitForTimeout(300)
}

/** Home on to a friendly day, its lineup hold handled as `toMatchday` does. */
async function toFriendly(page: Page): Promise<void> {
  for (let n = 0; n < 30; n++) {
    await homeSettled(page, 60_000)
    const tab = page.getByTestId('tab-continue')
    const action = await tab.getAttribute('data-action')
    if (action === 'play-friendly') {
      if (await tab.getAttribute('data-hold') === 'lineup') {
        await page.getByTestId('tab-squad').tap()
        await expect(page.getByTestId('lineup')).toHaveAttribute('data-ready', 'true')
        await lineupAutoPick(page)
        await page.getByTestId('tab-home').tap()
      }
      await expect(goKey(page, 'play-friendly')).toHaveAttribute('data-hold', '')
      return
    }
    if (action !== 'advance-window-day') throw new Error(`toFriendly: unexpected sixth-tab action ${action}`)
    await goKey(page, 'advance-window-day').tap()
  }
  throw new Error('toFriendly: no friendly day reached')
}

/** Home on to the matchday next to play, its lineup hold handled as phone-ux's `toMatchday` does. */
async function toMatchday(page: Page): Promise<void> {
  for (let n = 0; n < 30; n++) {
    await homeSettled(page, 60_000)
    if (await goKey(page, 'play-matchday').isVisible()) break
    await nextWindowDay(page)
  }
  if (await goKey(page, 'play-matchday').getAttribute('data-hold') === 'lineup') {
    await page.getByTestId('tab-squad').tap()
    await expect(page.getByTestId('lineup')).toHaveAttribute('data-ready', 'true')
    await lineupAutoPick(page)
    await page.getByTestId('tab-home').tap()
  }
  await expect(goKey(page, 'play-matchday')).toHaveAttribute('data-hold', '')
}

/** UI-2993: the foot's Watch and Result only on one row, Squad and Tactics above, every key inside the screen. */
async function expectFoot(page: Page): Promise<void> {
  const squad = page.getByTestId('btn-prematch-squad')
  const tactics = page.getByTestId('btn-prematch-tactics')
  const only = page.getByTestId('btn-result-only')
  const watch = page.getByTestId('btn-watch')
  await expect(page.locator('nav.tabs'), 'the pre-match has no tab bar').toHaveCount(0)
  await expect(watch, 'the foot holds the one Watch').toHaveCount(1)
  for (const [name, key] of [['Squad', squad], ['Tactics', tactics], ['Result only', only], ['Watch', watch]] as const) {
    await expect(key, `${name} is visible`).toBeVisible()
    await expect(key, `${name} is enabled`).toBeEnabled()
  }
  await expect(watch, 'Watch is in the primary colour').toHaveClass(/\bbtn-primary\b/)
  await expect(only, 'Result only is in the plain colour').not.toHaveClass(/\bbtn-primary\b/)
  const squadBox = await box(squad), tacticsBox = await box(tactics)
  const onlyBox = await box(only), watchBox = await box(watch)
  const centre = (b: Box) => (b.top + b.bottom) / 2
  expect(Math.abs(centre(watchBox) - centre(onlyBox)), 'Watch and Result only share a row').toBeLessThanOrEqual(2)
  expect(Math.abs(watchBox.height - onlyBox.height), 'Watch and Result only have the same height').toBeLessThanOrEqual(1)
  expect(watchBox.left, 'Watch stands to the right of Result only').toBeGreaterThanOrEqual(onlyBox.right - 1)
  expect(squadBox.right, 'Squad stands to the left of Tactics').toBeLessThanOrEqual(tacticsBox.left + 1)
  expect(squadBox.bottom, 'Squad stands above Result only').toBeLessThanOrEqual(onlyBox.top + 1)
  expect(tacticsBox.bottom, 'Tactics stands above Result only').toBeLessThanOrEqual(onlyBox.top + 1)
  expect(squadBox.width, 'Squad is narrower than Result only').toBeLessThan(onlyBox.width)
  expect(squadBox.width, 'Squad is narrower than Watch').toBeLessThan(watchBox.width)
  expect(tacticsBox.width, 'Tactics is narrower than Result only').toBeLessThan(onlyBox.width)
  expect(tacticsBox.width, 'Tactics is narrower than Watch').toBeLessThan(watchBox.width)
  const vp = page.viewportSize()!
  for (const [name, b] of [['Squad', squadBox], ['Tactics', tacticsBox], ['Result only', onlyBox], ['Watch', watchBox]] as const) {
    expect(b.left, `${name} inside the screen's left edge`).toBeGreaterThanOrEqual(0)
    expect(b.right, `${name} inside the screen's right edge`).toBeLessThanOrEqual(vp.width)
    expect(b.bottom, `${name} inside the screen's bottom edge`).toBeLessThanOrEqual(vp.height)
  }
}

/** UI-2997: each club's name on its own line and its shirt under it, 144 px wide or as wide as its column, both from the side's left
 * edge; each lineup head on one line with its dot. */
async function expectShirts(page: Page): Promise<void> {
  for (const sideId of ['prematch-own', 'prematch-opponent'] as const) {
    const side = page.getByTestId(sideId)
    const sideBox = await box(side)
    const shirtBox = await box(side.getByTestId('prematch-shirt').first()), nameBox = await box(side.locator('h2').first())
    const width = Math.min(144, sideBox.right - sideBox.left)
    expect(Math.abs(shirtBox.width - width), `${sideId}: the shirt's width, ${shirtBox.width}, is ${width}`).toBeLessThanOrEqual(1)
    expect(shirtBox.top, `${sideId}: the shirt stands under the club name`).toBeGreaterThanOrEqual(nameBox.bottom - 0.5)
    expect(Math.abs(shirtBox.left - sideBox.left), `${sideId}: the shirt starts at the side's left edge`).toBeLessThanOrEqual(1)
    expect(Math.abs(nameBox.left - sideBox.left), `${sideId}: the club name starts at the side's left edge`).toBeLessThanOrEqual(1)
    const head = side.getByTestId('prematch-lineup-head')
    expect(await oneLine(head), `${sideId}: the lineup head stands on one line`).toBe(1)
    expect(await head.innerText(), `${sideId}: the lineup head names the formation`).toContain('·')
  }
}

/** Whether the report has Statistics (read at the phone for the tablet's layout). */
let reportHasStats = false

/** UI-2990: the report's columns and tabs at the phone (one column) and at the tablet (summary left, chosen tab right). */
async function expectReport(page: Page, size: Size, name: string): Promise<void> {
  const report = page.getByTestId('match-report')
  const summary = page.getByTestId('summary')
  const ratings = page.getByTestId('result-ratings')
  if (size === 'phone') {
    await expect(report, 'no split at the phone').not.toHaveAttribute('data-split')
    reportHasStats = (await page.getByTestId('report-tab-stats').count()) > 0
    const tabs = report.getByRole('tab')
    await expect(tabs.first(), 'Summary is the first key').toHaveAttribute('data-testid', 'report-tab-summary')
    if ((await page.getByTestId('report-tab-summary').getAttribute('aria-selected')) !== 'true') await page.getByTestId('report-tab-summary').tap()
    await expect(summary, 'the Summary shows').toBeVisible()
    await expect(ratings, 'the Ratings stay off the Summary tab').toHaveCount(0)
    await shot(page, `${name}-summary-phone`)
    await page.getByTestId('report-tab-ratings').tap()
    await expect(ratings, 'the Ratings show').toBeVisible()
    await expect(summary, 'the Summary leaves the Ratings tab').toHaveCount(0)
    await shot(page, `${name}-ratings-phone`)
    if (reportHasStats) {
      await page.getByTestId('report-tab-stats').tap()
      await expect(page.getByTestId('report-stats'), 'the Statistics show').toBeVisible({ timeout: 30_000 })
      await shot(page, `${name}-stats-phone`)
      await page.getByTestId('report-tab-commentary').tap()
      await expect(page.getByTestId('report-commentary'), 'the Commentary shows').toBeVisible({ timeout: 30_000 })
      await shot(page, `${name}-commentary-phone`)
    }
    await page.getByTestId('report-tab-summary').tap()
    await expect(summary, 'the Summary shows again').toBeVisible()
    return
  }
  await expect(report, 'the report splits in two columns at the tablet').toHaveAttribute('data-split', 'true')
  await expect(page.getByTestId('report-tab-summary'), 'no Summary key at the tablet').toHaveCount(0)
  await expect(summary, 'the Summary stands in the left column').toBeVisible()
  await expect(ratings, 'the Ratings stand in the right column').toBeVisible()
  const summaryBox = await box(summary), ratingsBox = await box(ratings)
  expect(summaryBox.right, 'the Summary is left of the Ratings column').toBeLessThanOrEqual(ratingsBox.left)
  expect(ratingsBox.top, 'the Ratings column stands beside the Summary').toBeLessThan(summaryBox.bottom)
  await shot(page, `${name}-summary-tablet`)
  if (reportHasStats) {
    await expect(report.getByRole('tab'), 'the right column keys').toHaveText([
      en['report.tab.ratings'], en['report.tab.stats'], en['report.tab.commentary'],
    ])
    await page.getByTestId('report-tab-stats').tap()
    await expect(page.getByTestId('report-stats'), 'the Statistics show in the right column').toBeVisible({ timeout: 30_000 })
    await expect(summary, 'the Summary stays beside the Statistics').toBeVisible()
    await expect(ratings, 'the Ratings leave for the Statistics').toHaveCount(0)
    await shot(page, `${name}-stats-tablet`)
    await page.getByTestId('report-tab-commentary').tap()
    await expect(page.getByTestId('report-commentary'), 'the Commentary shows in the right column').toBeVisible({ timeout: 30_000 })
    await expect(summary, 'the Summary stays beside the Commentary').toBeVisible()
    await shot(page, `${name}-commentary-tablet`)
    await page.getByTestId('report-tab-ratings').tap()
    await expect(ratings, 'the Ratings show again in the right column').toBeVisible()
    await shot(page, `${name}-ratings-tablet`)
  } else {
    await expect(report.getByRole('tab'), 'no keys when the report has Summary and Ratings alone').toHaveCount(0)
  }
}

/** UI-2995: the user's club's ratings list comes first; returns its test id (`ratings-home` or `ratings-away`). */
async function expectOwnFirst(page: Page): Promise<'ratings-home' | 'ratings-away'> {
  const ratings = page.getByTestId('result-ratings')
  if (!(await ratings.isVisible())) await page.getByTestId('report-tab-ratings').tap()
  await expect(ratings).toBeVisible()
  const first = ratings.locator('ul[data-own]').first()
  await expect(first, "the user's club's ratings come first").toHaveAttribute('data-own', 'true')
  const id = await first.getAttribute('data-testid')
  expect(id === 'ratings-home' || id === 'ratings-away', 'the first list is a side of the ratings').toBe(true)
  return id as 'ratings-home' | 'ratings-away'
}

let clubNames: string[] = []

/** The two club names read from the h2 before each ul[data-own] in the Ratings. */
async function readClubNames(page: Page): Promise<string[]> {
  return page.getByTestId('result-ratings').evaluate((root) => {
    const out: string[] = []
    let last = ''
    for (const el of root.querySelectorAll('h2, ul[data-own]')) {
      if (el.tagName === 'H2') last = (el.textContent ?? '').trim()
      else out.push(last)
    }
    return out
  })
}

/** UI-2994: each change row has one green arrow up before the clone brought on and one red arrow down before the one taken off, no "for", and its club's kit and name. */
async function expectChanges(page: Page): Promise<number> {
  const ratings = page.getByTestId('result-ratings')
  const summary = page.getByTestId('summary')
  if (!(await ratings.isVisible())) {
    await page.getByTestId('report-tab-ratings').tap()
    await expect(ratings).toBeVisible()
  }
  clubNames = await readClubNames(page)
  expect(clubNames.length, 'the two clubs of the Ratings').toBeGreaterThanOrEqual(2)
  if (!(await summary.isVisible())) {
    await page.getByTestId('report-tab-summary').tap()
    await expect(summary).toBeVisible()
  }
  const rows = page.getByTestId('change-row')
  const count = await rows.count()
  for (let i = 0; i < count; i++) {
    const row = rows.nth(i)
    const on = row.locator('[data-testid="change-arrow"][data-kind="on"]')
    const off = row.locator('[data-testid="change-arrow"][data-kind="off"]')
    await expect(on, `change row ${i}: one arrow up`).toHaveCount(1)
    await expect(off, `change row ${i}: one arrow down`).toHaveCount(1)
    const inBox = await box(row.getByTestId('change-in'))
    const outBox = await box(row.getByTestId('change-out'))
    const onBox = await box(on), offBox = await box(off)
    expect(onBox.right, `change row ${i}: the arrow up stands before the clone brought on`).toBeLessThanOrEqual(inBox.left + 1)
    expect(offBox.right, `change row ${i}: the arrow down stands before the clone taken off`).toBeLessThanOrEqual(outBox.left + 1)
    expect(await row.innerText(), `change row ${i}: no word "for"`).not.toMatch(/\bfor\b/i)
    const club = row.getByTestId('summary-club')
    // the club cell is set in the label's capitals, so its rendered text is read as the Ratings' heading text is, from the DOM
    const text = (await club.textContent() ?? '').trim()
    expect(text, `change row ${i}: the club is named`).not.toBe('')
    expect(clubNames, `change row ${i}: the club is one of the two`).toContain(text)
    expect(await club.locator('.kit-chip').count(), `change row ${i}: the club shows its kit chip`).toBeGreaterThan(0)
  }
  return count
}

/** UI-2991: the results' rows in two columns at the tablet, one under another at the phone, the user's first. */
async function expectRoundColumns(page: Page, rowId: string, size: Size): Promise<void> {
  const rows = page.getByTestId(rowId)
  const count = await rows.count()
  expect(count, `${rowId}: the round has at least two rows`).toBeGreaterThanOrEqual(2)
  await expect(rows.first(), `${rowId}: the user's row comes first`).toHaveAttribute('data-own', 'true')
  const a = await box(rows.nth(0)), b = await box(rows.nth(1))
  if (size === 'tablet') {
    expect(Math.abs(b.top - a.top), `${rowId}: the first two rows share a height`).toBeLessThanOrEqual(1)
    expect(b.left, `${rowId}: the second row stands to the right of the first`).toBeGreaterThanOrEqual(a.right - 1)
  } else {
    expect(b.top, `${rowId}: the second row stands under the first`).toBeGreaterThanOrEqual(a.bottom - 1)
  }
}

/** UI-2996: the league's label and "Matchday 1" each on one line, the Table key clear of them, and the label inside the phone. */
async function expectChip(page: Page): Promise<void> {
  const label = page.getByTestId('round-league-label')
  expect(await oneLine(label), 'the league label stands on one line').toBe(1)
  const round = page.getByTestId('comp-round')
  await expect(round, 'the round is Matchday 1').toHaveText(/matchday 1/i)
  expect(await oneLine(round), 'Matchday 1 stands on one line').toBe(1)
  const labelBox = await box(label), tableBox = await box(page.getByTestId('btn-round-table'))
  const overlap = labelBox.left < tableBox.right - 0.5 && tableBox.left < labelBox.right - 0.5
    && labelBox.top < tableBox.bottom - 0.5 && tableBox.top < labelBox.bottom - 0.5
  expect(overlap, 'the Table key does not stand over the label').toBe(false)
  const vp = page.viewportSize()!
  if (vp.width === PHONE_SIZE.width) expect(labelBox.right, 'the label stands inside the phone').toBeLessThanOrEqual(vp.width)
}

/** UI-2992: each side's shirt above its eleven, and at the tablet the two sides side by side with each eleven's first row above the foot. */
async function expectSides(page: Page, size: Size): Promise<void> {
  const sides = page.getByTestId('prematch-sides')
  if (size === 'tablet') {
    const boxes = await sides.evaluate((el) => [...el.children].map((c) => {
      const r = c.getBoundingClientRect()
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
    }))
    expect(boxes.length, 'the pre-match has two sides').toBe(2)
    expect(Math.abs(boxes[1].top - boxes[0].top), 'the two sides share a top').toBeLessThanOrEqual(1)
    expect(boxes[0].right, 'the first side stands to the left of the second').toBeLessThanOrEqual(boxes[1].left + 1)
  }
  // the page foot (the pre-match draws no tab bar)
  const footTop = size === 'tablet' ? (await box(page.locator('div.foot-bar'))).top : 0
  for (const sideId of ['prematch-own', 'prematch-opponent'] as const) {
    const side = page.getByTestId(sideId)
    const shirt = await box(side.getByTestId('prematch-shirt').first())
    const eleven = side.getByTestId('prematch-eleven')
    const listBox = await box(eleven)
    expect(shirt.bottom, `${sideId}: the shirt stands above the eleven`).toBeLessThanOrEqual(listBox.top + 0.5)
    if (size === 'tablet') {
      const firstPlayer = await box(eleven.getByTestId('prematch-player').first())
      expect(firstPlayer.bottom, `${sideId}: the eleven's first row stands above the foot`).toBeLessThanOrEqual(footTop + 0.5)
    }
  }
  if (size === 'phone') {
    const scroll = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
    expect(scroll[0], 'the phone page has no sideways scroll').toBeLessThanOrEqual(scroll[1])
  }
}

const venues: ('ratings-home' | 'ratings-away')[] = []
let changeRows = 0

test.describe.serial('the match screens at the phone and the MatePad', () => {
  let ctx: BrowserContext, page: Page

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(400_000)
    ctx = await newChosenContext(browser, { ...PHONE, baseURL })
    page = await ctx.newPage()
    await homeOnSeed(page, SEED)
    await homeSettled(page, 60_000)
  })

  test.afterAll(async () => {
    await ctx?.close()
  })

  test('UI-2993, UI-2997: the friendly\'s pre-match shows the foot\'s Watch, and each shirt under its club\'s name', async () => {
    test.setTimeout(600_000)
    await toFriendly(page)
    await goKey(page, 'play-friendly').tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
    await atBoth(page, 'prematch-friendly', async () => {
      await expectFoot(page)
      await expectShirts(page)
    })
    await page.getByTestId('btn-result-only').tap()
  })

  test('UI-2990, UI-2994, UI-2995: the friendly\'s summary stands in two columns on the tablet, its changes and the user\'s ratings first', async () => {
    test.setTimeout(600_000)
    await expect(page.getByTestId('screen-friendly-result')).toBeVisible({ timeout: 60_000 })
    await atBoth(page, 'summary-friendly', async (size) => {
      await expectReport(page, size, 'summary-friendly')
      venues.push(await expectOwnFirst(page))
      changeRows += await expectChanges(page)
    })
    await page.getByTestId('btn-result-continue').tap()
  })

  test('UI-2991: the day\'s friendlies stand in two columns on the tablet and one on the phone', async () => {
    test.setTimeout(120_000)
    await expect(page.getByTestId('screen-round-results')).toBeVisible()
    await atBoth(page, 'round-friendly', async (size) => {
      await expectRoundColumns(page, 'round-friendly', size)
    })
    await page.getByTestId('btn-results-continue').tap()
  })

  test('UI-2992, UI-2993, UI-2997: matchday 1\'s pre-match puts the sides side by side and the foot\'s Watch in primary', async () => {
    test.setTimeout(600_000)
    await toMatchday(page)
    await goKey(page, 'play-matchday').tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
    await atBoth(page, 'prematch-md1', async (size) => {
      await expectFoot(page)
      await expectShirts(page)
      await expectSides(page, size)
    })
    await page.getByTestId('btn-result-only').tap()
  })

  test('UI-2990, UI-2994, UI-2995: matchday 1\'s summary stands in two columns on the tablet, its changes and the user\'s ratings first', async () => {
    test.setTimeout(600_000)
    await expect(page.getByTestId('screen-matchday-result')).toBeVisible({ timeout: 60_000 })
    await atBoth(page, 'summary-md1', async (size) => {
      await expectReport(page, size, 'summary-md1')
      venues.push(await expectOwnFirst(page))
      changeRows += await expectChanges(page)
    })
    await page.getByTestId('btn-result-continue').tap()
  })

  test('UI-2991, UI-2996: matchday 1\'s results stand in two columns and its label on one line', async () => {
    test.setTimeout(120_000)
    await expect(page.getByTestId('screen-round-results')).toBeVisible()
    await atBoth(page, 'round-md1', async (size) => {
      await expectRoundColumns(page, 'round-fixture', size)
      await expectChip(page)
    })
    await page.getByTestId('btn-results-continue').tap()
  })

  test('UI-2994, UI-2995: matchday 2\'s summary adds its changes and the user\'s ratings first', async () => {
    test.setTimeout(600_000)
    await toMatchday(page)
    await goKey(page, 'play-matchday').tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
    await atBoth(page, 'prematch-md2', async () => {})
    await page.getByTestId('btn-result-only').tap()
    await expect(page.getByTestId('screen-matchday-result')).toBeVisible({ timeout: 60_000 })
    await atBoth(page, 'summary-md2', async (size) => {
      await expectReport(page, size, 'summary-md2')
      venues.push(await expectOwnFirst(page))
      changeRows += await expectChanges(page)
    })
    expect(changeRows, 'the three summaries hold at least one change').toBeGreaterThan(0)
    expect(venues, 'at least one of the three matches was played away').toContain('ratings-away')
    await page.getByTestId('btn-result-continue').tap()
    await expect(page.getByTestId('screen-round-results')).toBeVisible()
    await atBoth(page, 'round-md2', async (size) => {
      await expectRoundColumns(page, 'round-fixture', size)
    })
    await page.getByTestId('btn-results-continue').tap()
  })

  test('UI-2993: matchday 3\'s pre-match: the foot\'s Watch opens the match page', async () => {
    test.setTimeout(600_000)
    await toMatchday(page)
    await goKey(page, 'play-matchday').tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
    await page.getByTestId('btn-watch').tap()
    await expect(page.getByTestId('screen-match-chronicle')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: 30_000 })
  })
})
