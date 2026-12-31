// A vertical swipe that starts on a table, or on a list inside a page, scrolls the page (specs/game-ui-swipe.tsv UI-438…UI-441).
// the phone (360×780, DPR 3) and the MatePad in portrait (789×1084), each with one career on seed e2e-1 whose club is the one of
// the four leagues with the longest name, so that at the phone the card's career table is wider than the card. Every swipe is a
// finger's (e2e/swipe.ts): real touch through the DevTools protocol, which latches to the first scroller under the finger that can
// move its way. UI-441 runs in the draft before Auto-complete; UI-438 on the user's first clone's card; UI-439 on Market's Finances
// and a legend's page of the Almanac; UI-440 on the match page's Stats tab, watching matchday 1. The record pages of a retired
// clone and coach exist after a season only; their tables share the career table's class, whose rule reload.spec.ts's UI-169 checks
// in the stylesheet.
import { expect, test, type BrowserContext, type CDPSession, type Locator, type Page } from '@playwright/test'

import { MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { goKey, homeSettled, lineupCards, nextWindowDay, openOwnSquad, toNewCareer } from './flow.ts'
import { packPerson, partOfName } from './pack-people.ts'
import { scroller, swipeOn, windowScroller } from './swipe.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
/** A legend with 20 seasons in his block of the official almanac's Almanac, so his career table is longer than a screen's half. */
// on Made-Up Legends 1.0 the page of a legend with 20 seasons has 89 px to scroll at the MatePad in portrait, under the 100 the
// swipe needs; legend 4722 has 28
const LEGEND = packPerson(4722), SEASONS = 28
const SIZES = [['phone', PHONE], ['MatePad portrait', MATEPAD_PORTRAIT]] as const

/** The New career screen with the club of the four leagues whose name is the longest chosen; Start career, then the draft. On the
 *  official almanac the first league's longest name left the phone's table 10 px wider than the card, under the row's 20. */
async function toDraft(page: Page): Promise<void> {
  await toNewCareer(page, SEED)
  let longest = { id: '', name: '', league: 0 }
  for (const league of [0, 1, 2, 3]) {
    await page.getByTestId(`tab-league-${league}`).tap()
    const rows = page.locator('[data-testid^="division-"] [data-testid^="row-club-"]')
    await expect(rows).toHaveCount(40)
    const clubs = await rows.evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-testid')!, name: e.querySelector('[data-testid="club-name"]')!.getAttribute('title')! })))
    for (const c of clubs) if (c.name.length > longest.name.length) longest = { ...c, league }
  }
  await page.getByTestId(`tab-league-${longest.league}`).tap()
  await page.getByTestId(longest.id).tap()
  await expect(page.getByTestId(longest.id)).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('btn-start-career').tap()
  await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
}

/** Finishes the draft when the career is still in it, as after a failed test, whose worker Playwright restarts from `beforeAll`. */
async function draftDone(page: Page): Promise<void> {
  const auto = page.getByTestId('btn-auto-complete')
  if (!(await auto.isVisible())) return
  await auto.tap()
  await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
}

/** Puts the window where `target` stands in the middle of the viewport, as a thumb would; returns the window's room below and above. */
async function centreWindow(target: Locator): Promise<{ below: number; above: number }> {
  return target.evaluate((e) => {
    e.scrollIntoView({ block: 'center' })
    const root = document.scrollingElement!
    return { below: root.scrollHeight - root.clientHeight - root.scrollTop, above: root.scrollTop }
  })
}

type Reader = ReturnType<typeof scroller>

/**
 * A vertical swipe of 150 px on `target`, up when its page has room below and down otherwise; how far `pageReader` moved its way.
 * `list`, a scroller the target is or sits in, is first put at its end in the swipe's direction, and must stay there.
 */
async function pageMoves(cdp: CDPSession, target: Locator, pageReader: Reader, list?: Locator): Promise<number> {
  const room = await centreWindow(target)
  expect(Math.max(room.below, room.above), 'the page has room to scroll').toBeGreaterThan(100)
  const up = room.below > 100
  const readers = [pageReader]
  if (list) {
    await list.evaluate((e, up) => { e.scrollTop = up ? e.scrollHeight : 0 }, up)
    readers.push(scroller(list))
  }
  const [moved, inList] = await swipeOn(cdp, target, 0, up ? -150 : 150, ...readers)
  if (inList) expect(inList.top, 'the list stayed at its end').toBe(0)
  return up ? moved.top : -moved.top
}

for (const [size, device] of SIZES) {
  test.describe(`a swipe on a table or an inner list moves the page, ${size}`, () => {
    let context: BrowserContext
    let page: Page
    let cdp: CDPSession

    test.beforeAll(async ({ browser }) => {
      test.setTimeout(300_000)
      context = await newChosenContext(browser, device)
      page = await context.newPage()
      cdp = await context.newCDPSession(page)
      await toDraft(page)
    })
    test.afterAll(async () => { await context.close() })

    test(`UI-441: ${size}: the draft's ticker scrolls itself, and at its end a swipe on it moves the page`, async () => {
      test.setTimeout(240_000)
      await page.getByTestId('btn-play-draft').tap()
      const skip = page.getByTestId('btn-draft-skip')
      if (await skip.isVisible()) await skip.tap().catch(() => undefined)
      await expect(page.getByTestId('btn-auto-pick')).toBeEnabled({ timeout: 60_000 })
      // round 2 on the clock, so round 1 is whole in the ticker and its list longer than its panel
      await page.getByTestId('btn-auto-pick').tap()
      await expect(async () => {
        if (await page.getByTestId('draft-reveal').isVisible()) await page.keyboard.press('Escape')   // a legend's reveal
        await expect(page.getByTestId('ticker-rounds')).toHaveAttribute('data-live', '2', { timeout: 1_000 })
        await expect(page.getByTestId('btn-auto-pick')).toBeEnabled({ timeout: 1_000 })
        await expect(page.getByTestId('draft-reveal')).toHaveCount(0, { timeout: 1_000 })
      }).toPass({ timeout: 90_000 })
      await page.getByTestId('btn-round-prev').tap()
      const list = page.getByTestId('ticker-rows')
      await expect(list).toHaveAttribute('data-round', '1')
      const room = await list.evaluate((e) => e.scrollHeight - e.clientHeight)
      expect(room, 'round 1 is longer than the ticker\'s panel').toBeGreaterThan(150)
      await centreWindow(list)
      // at its top, a swipe up scrolls the list and leaves the page
      await list.evaluate((e) => { e.scrollTop = 0 })
      const [inList, pageFirst] = await swipeOn(cdp, list, 0, -150, scroller(list), windowScroller(page))
      expect(inList.top, 'the list scrolled').toBeGreaterThan(50)
      expect(pageFirst.top, 'the page stayed').toBe(0)
      // at its end, the same swipe moves the page and leaves the list
      await list.evaluate((e) => { e.scrollTop = e.scrollHeight })
      const [atEnd, pageAfter] = await swipeOn(cdp, list, 0, -150, scroller(list), windowScroller(page))
      expect(atEnd.top, 'the list stayed at its end').toBe(0)
      expect(pageAfter.top, 'the page moved').toBeGreaterThan(50)
      await page.getByTestId('btn-round-current').tap()
      await page.getByTestId('btn-auto-complete').tap()
      await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
    })

    test(`UI-438: ${size}: a vertical swipe on the card's career table moves the card, and a sideways swipe moves the table`, async () => {
      await draftDone(page)
      await openOwnSquad(page)
      await lineupCards(page).first().tap()
      await expect(page.getByTestId('card-name')).toBeVisible()
      await page.getByTestId('tab-seasons').tap()
      const table = page.getByTestId('card-stats')
      await expect(table).toBeVisible()
      const body = page.locator('.card-pop-body')
      const room = await body.evaluate((e) => e.scrollHeight - e.clientHeight)
      expect(room, 'the card is taller than its pop-up').toBeGreaterThan(150)
      // the card at its end, the table in view: a swipe down on the table brings the card back up
      await body.evaluate((e) => { e.scrollTop = e.scrollHeight })
      const [card] = await swipeOn(cdp, table, 0, 150, scroller(body))
      expect(card.top, 'the card moved up').toBeLessThan(-50)
      // sideways: the table moves when it is wider than the card (the phone), the card never
      const wider = await table.evaluate((e) => e.scrollWidth - e.clientWidth)
      if (size === 'phone') expect(wider, 'at the phone the table is wider than the card').toBeGreaterThan(20)
      await body.evaluate((e) => { e.scrollTop = e.scrollHeight })
      const [cardSide, tableSide] = await swipeOn(cdp, table, -120, 0, scroller(body), scroller(table))
      expect(cardSide, 'the card stayed').toEqual({ top: 0, left: 0 })
      if (wider > 20) expect(tableSide.left, 'the table moved sideways').toBeGreaterThan(10)
      else expect(tableSide.left, 'the table, as wide as the card, stayed').toBe(0)
      await page.getByTestId('btn-card-close').tap()
      await expect(page.getByTestId('dialog-card')).toHaveCount(0)
    })

    test(`UI-439: ${size}: a vertical swipe on Market's Finances contracts table moves the page`, async () => {
      await draftDone(page)
      await page.getByTestId('tab-market').tap()
      await page.getByTestId('tab-market-finances').tap()
      const table = page.getByTestId('finances-contracts-table')
      await expect(table).toBeVisible()
      // the table stands before its rows arrive, and without them the page is too short to scroll
      await expect(table.getByTestId('contract-row').first()).toBeVisible()
      // the table lists the contracts near their end, as many as the draft gave: on a window 200 px shorter the page scrolls with few
      const { width, height } = page.viewportSize()!
      await page.setViewportSize({ width, height: height - 200 })
      try {
        expect(await pageMoves(cdp, table, windowScroller(page)), 'the page moved').toBeGreaterThan(50)
      } finally {
        await page.setViewportSize({ width, height })
      }
    })

    test(`UI-439: ${size}: a vertical swipe on a legend's career table in the Almanac moves the page`, async () => {
      await draftDone(page)
      await page.getByTestId('tab-home').tap()
      await page.getByTestId('btn-open-almanac').tap()
      await expect(page.getByTestId('screen-almanac')).toBeVisible()
      await page.getByTestId('input-almanac-legends').fill(partOfName(LEGEND))
      await page.getByTestId(`legend-row-${LEGEND.id}`).tap()
      await expect(page.getByTestId('screen-almanac-legend')).toBeVisible()
      await expect(page.getByTestId('legend-career-row')).toHaveCount(SEASONS)
      const table = page.getByTestId('legend-career').locator('.stats-scroll')
      expect(await pageMoves(cdp, table, windowScroller(page)), 'the page moved').toBeGreaterThan(50)
    })

    test(`UI-440: ${size}: a vertical swipe on the match page's Stats panel moves the page once the panel is at its end`, async () => {
      test.setTimeout(300_000)
      await draftDone(page)
      for (let n = 0; n < 6 && !(await page.getByTestId('screen-home').isVisible()); n++) await page.getByTestId('btn-back').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      for (let n = 0; n < 40; n++) {
        await homeSettled(page, 60_000)
        if (await goKey(page, 'play-matchday').isVisible()) break
        await nextWindowDay(page)
      }
      await goKey(page, 'play-matchday').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      await goKey(page, 'watch').tap()
      const frame = page.frameLocator('[data-testid="match-frame"]')
      await expect(frame.locator('#stop')).toBeVisible({ timeout: 60_000 })
      await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: 60_000 })   // the page has the match
      await frame.getByTestId('tab-stats').tap()
      const panel = frame.getByTestId('panel-stats')
      await expect(panel).toBeVisible()
      // the page lays the panel out a moment after the tab opens it: its lines, then the page's height below the pitch
      await expect.poll(() => panel.evaluate((e) => e.scrollHeight), { message: 'the panel holds its lines' }).toBeGreaterThan(100)
      expect(await pageMoves(cdp, panel, scroller(frame.locator('html')), panel), 'the match page moved').toBeGreaterThan(50)
    })
  })
}
