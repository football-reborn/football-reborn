// UI-530…UI-533, UI-3488, UI-3489; WM-253: pre-contracts on the e2e career. The renewal notice of summer day 1 says that another club may sign the
// user's clones in their last season from the winter window; a clone of another club in his last season has no pre-contract on his
// card in the summer window and one on winter-window day 1, whose Terms sheet says there is no fee and that he joins at the start
// of next season; signed, he is among the squad's arrivals and the market's moves, on a free in the summer window; and one of the
// user's own clones that another club signs is marked as leaving on a free while he still plays. The clone answers at or above his
// reservation wage with a yes (WM-97: at most 1.14 times his demand), so the offer at 1.2 times his demand for his preferred length
// is a yes unless he refuses the club as the talks open; a refusal tries the next clone. A board that sacks the user: the career
// takes the first offer, as a user who goes on managing does, and the winter window's pre-contracts are his new club's. Seed e2e-22's
// board keeps the user through season 1 and other clubs sign three of his clones on pre-contracts in the winter window (0.8.11).
// `G117_SHOTS=<folder>` saves each screen as `<screen>-<phone|landscape|portrait>.png`.
import { expect, test, type Page } from '@playwright/test'

import { WM98 } from '@football-reborn/engine'

import { en } from '../src/i18n/en.ts'
import { contractEnd, formatDate, winterDayDate } from '../src/i18n/t.ts'
import { MATCHDAYS, WINDOW_DAYS } from '../src/worker/protocol.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { answerDecisions, closeFilters, homeAfter, inWindow, lineupAutoPick, marketShows, nextWindowDay, openEnded, openFilters, openOwnSquad, playMatchday, runStarted, takeJobOffer, toHome } from './flow.ts'
import { newChosenContext } from './context.ts'
import { atSizesOf, cut } from './layout.ts'

const SEED = 'e2e-22'
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const
const SHOTS = process.env.G117_SHOTS
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))
/** The words of a template between its placeholders. */
const parts = (text: string) => text.split(/\{\w+\}/).map((s) => s.trim()).filter(Boolean)

const atSizes = atSizesOf(SIZES, SHOTS)

/**
 * Market › Search; with `oldest`, sorted by age, the oldest first: in season 1 every contract that ends with the season is a
 * clone's of 30 or more (WM-85), about half of them.
 */
async function toMarket(p: Page, oldest = false): Promise<void> {
  await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  await expect(p.getByTestId('market-counters')).toBeVisible()
  await p.getByTestId('tab-market-search').tap()
  await expect(p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').first()).toBeVisible()
  if (!oldest) return
  const list = p.getByTestId('market-list'), head = p.getByTestId('market-head')
  await head.getByTestId('sort-age').tap()
  await expect(list).toHaveAttribute('data-sort', 'age')
  if (await head.getAttribute('data-desc') !== 'true') await head.getByTestId('sort-age').tap()
  await expect(head).toHaveAttribute('data-desc', 'true')
  await expect(list.locator('[data-testid^="row-clone-"]').first()).toHaveAttribute('data-age', /^3\d$/)
}

/** The Market's Contract ending filter on: the list draws only the rows near the screen, so without it few of them are in their last season. */
async function onlyEnding(p: Page): Promise<void> {
  const all = p.getByTestId('btn-market-reach-all')
  if ((await all.getAttribute('aria-pressed')) !== 'true') await all.tap()   // the young are worth more than the budget
  await openFilters(p, 'market')
  const check = p.getByTestId('check-market-expiring'), count = p.getByTestId('market-count')
  if (!(await check.isChecked())) {
    const before = await count.getAttribute('data-count')
    await check.tap()
    await expect(check).toBeChecked()
    await expect(count).not.toHaveAttribute('data-count', before!)
    await marketShows(p, { expiringOnly: true })
  }
  await closeFilters(p, 'market')
  // the youngest first: the oldest mostly signed for one season this summer and cannot move again yet
  const list = p.getByTestId('market-list'), head = p.getByTestId('market-head')
  await head.getByTestId('sort-age').tap()
  await expect(list).toHaveAttribute('data-sort', 'age')
  if (await head.getAttribute('data-desc') !== 'false') await head.getByTestId('sort-age').tap()
  await expect(head).toHaveAttribute('data-desc', 'false')
}

/** The ids of the Market search's first rows of clones at a club, in the list's order. */
const atClubs = (p: Page): Promise<number[]> =>
  p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]:has([data-testid="row-club"])')
    .evaluateAll((rs) => rs.map((r) => Number(r.getAttribute('data-testid')!.replace('row-clone-', ''))))

/** His card from the Market's row, read at the career's version, on its Contract tab. */
async function openCard(p: Page, id: number): Promise<void> {
  await p.getByTestId(`row-clone-${id}`).tap()
  await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
  if (!(await p.getByTestId('card-until').isVisible())) await p.getByTestId('tab-contract').tap()
  await expect(p.getByTestId('card-until')).toBeVisible()
}

/** The Home after a step, a job offer taken, every decision answered the plain way but `keep`'s, a lineup the fill cannot mend
 * picked again. */
async function settle(p: Page, keep?: number): Promise<void> {
  await p.getByTestId('tab-home').tap()
  await homeAfter(p, 600_000)
  await takeJobOffer(p)
  await answerDecisions(p, keep)
  // the sixth tab shows one key at a time: the one this day holds on a lineup the fill cannot mend, if any
  const go = p.locator('[data-testid="tab-continue"]')
  if (await go.getAttribute('data-hold') === 'lineup') {
    await p.getByTestId('tab-squad').tap()
    await expect(p.getByTestId('lineup')).toHaveAttribute('data-ready', 'true')
    await lineupAutoPick(p)
    await expect(p.getByTestId('tactics-unsaved')).toHaveCount(0)
    await p.getByTestId('tab-home').tap()
  }
  await expect(p.locator('[data-testid="btn-simulate"]:enabled:not([data-held])')).toBeVisible({ timeout: 60_000 })
}

/** One step of the career from the Home: the next window day, or the next matchday played by its result. */
async function step(p: Page): Promise<void> {
  await settle(p)
  const phase = await p.getByTestId('home-phase').innerText()
  if (await inWindow(p)) await nextWindowDay(p)
  else await playMatchday(p)
  await homeAfter(p, 600_000)
  await expect(p.getByTestId('home-phase')).not.toHaveText(phase, { timeout: 60_000 })
}

/** Page 100's rows as its reader gives them, all written. */
async function pageRows(p: Page): Promise<{ key: string | null; text: string }[]> {
  await p.getByTestId('tab-home').tap()
  await p.getByTestId('tt-100').getByTestId('tt-scroll').tap()
  return p.getByTestId('tt-100').locator('.sr-only p').evaluateAll((els) => els.map((e) => ({ key: e.getAttribute('data-row'), text: e.textContent ?? '' })))
}
/** The text of the rows whose key starts with `prefix`, joined, the spaces squashed. */
const joined = (rows: { key: string | null; text: string }[], prefix: string) =>
  rows.filter((r) => r.key?.startsWith(prefix)).map((r) => r.text).join(' ').replace(/\s+/g, ' ').trim()

// Each test builds what it needs from the state the ones before it left: after a failed test Playwright starts a new worker, whose
// career is at summer day 1 again, so each row passes or fails on its own.
test.describe('pre-contracts on the e2e career', () => {
  let p: Page
  /** The season the career plays: the renewal notice's first list, the clones whose contracts end with it. */
  let season = 0
  /** The clone the user signs on a pre-contract and his talks. */
  let signed: { id: number; negotiationId: number } | null = null

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, SEED)
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
    season = Number(await p.getByTestId('contracts-notice').getByTestId('contracts-notice-season').first().getAttribute('data-season'))
  })
  test.afterAll(async () => { await p.context().close() })

  /** "Season <n>" of a card's contract in its last season. */
  const last = () => contractEnd(season, season)

  /**
   * To the winter window, each bid for the user's clones turned down: the summer window's days one by one (Simulate to stops at the
   * next window day), then the matchdays by Simulate to the next window; nothing once in the winter window.
   */
  async function toWinter(): Promise<void> {
    const winter = fill(en['phase.winter-window'], { day: 1 }).replace(/ 1 of .*/, '')
    for (let n = 0; n < 80; n++) {
      await settle(p)
      if ((await p.getByTestId('home-phase').innerText()).includes(winter)) return
      if (await inWindow(p)) await nextWindowDay(p)
      else {
        await p.getByTestId('btn-simulate').tap()
        await p.getByTestId('btn-simulate-next-window').tap()
        await runStarted(p)
      }
      await homeAfter(p, 600_000)
    }
    await expect(p.getByTestId('home-phase')).toContainText(winter)
  }

  /** The Market search row of `id`, loading more rows until it is drawn. */
  async function showRow(id: number): Promise<void> {
    const row = p.getByTestId(`row-clone-${id}`)
    for (let n = 0; n < 10 && !(await row.count()); n++) {
      const more = p.getByTestId('btn-market-more')
      if (await more.isVisible()) await more.tap()
      else break
    }
    await expect(row).toBeVisible()
  }

  /** With the Contract ending filter, the Market search's first clone of another club in his last season who may be bought now and whose Offer sheet has a Free in
   * summer tab that opens a pre-contract, not in `tried`; his card left open. A clone who moved this season reads Offer for next season, and is passed over; a
   * clone whose pre-contract is barred keeps the tab, but its panel has no Offer, so the next clone is tried. */
  async function offering(tried: ReadonlySet<number> = new Set()): Promise<number> {
    await toMarket(p, true)
    await onlyEnding(p)
    for (const id of (await atClubs(p)).filter((x) => !tried.has(x)).slice(0, 40)) {
      if (!(await p.getByTestId(`row-clone-${id}`).isVisible())) continue   // a row the list no longer draws
      await openCard(p, id)
      const offer = p.getByTestId('btn-card-offer')
      if (await p.getByTestId('card-until').innerText() === last() && await offer.isVisible() && await offer.textContent() === en['card.offer']) {
        await offer.tap()
        const sheet = p.getByTestId('offer-sheet')
        await expect(sheet).toBeVisible()
        if (await sheet.getByTestId('tab-offer-free').isVisible()) {
          await sheet.getByTestId('tab-offer-free').tap()
          const terms = p.getByTestId('terms-sheet')
          await expect(terms).toBeVisible()
          const canOffer = await terms.getByTestId('btn-terms-offer').isVisible()
          await terms.getByTestId('btn-terms-back').tap()
          await expect(sheet).toHaveCount(0)
          if (canOffer) return id
        } else {
          await p.getByTestId('btn-fee-back').tap()
          await expect(sheet).toHaveCount(0)
        }
      }
      await p.getByTestId('btn-card-close').tap()
    }
    throw new Error('no clone of another club in his last season with an offerable Free in summer tab among the first rows of the Contract ending filter')
  }

  /** A Contract ending row tagged In talks (another club's open purchase talks); his card and Offer sheet left open on Free in summer. */
  async function openInTalks(): Promise<number> {
    await toMarket(p, true)
    await onlyEnding(p)
    const seen = new Set<number>()
    for (let page = 0; page < 6; page++) {
      const ids = (await atClubs(p)).filter((x) => !seen.has(x))
      for (const id of ids) {
        seen.add(id)
        const row = p.getByTestId(`row-clone-${id}`)
        if (!(await row.isVisible()) || !(await row.getByTestId('row-in-talks').count())) continue
        await openCard(p, id)
        await expect(p.getByTestId('card-in-talks')).toHaveText(en['market.in-talks'])
        const offer = p.getByTestId('btn-card-offer')
        if (!(await offer.isVisible()) || await offer.textContent() !== en['card.offer']) { await p.getByTestId('btn-card-close').tap(); continue }
        await offer.tap()
        const sheet = p.getByTestId('offer-sheet')
        await expect(sheet).toBeVisible()
        if (!(await sheet.getByTestId('tab-offer-free').isVisible())) {
          await p.getByTestId('btn-fee-back').tap()
          await expect(sheet).toHaveCount(0)
          await p.getByTestId('btn-card-close').tap()
          continue
        }
        await sheet.getByTestId('tab-offer-free').tap()
        const terms = p.getByTestId('terms-sheet')
        await expect(terms).toBeVisible()
        if (!(await terms.getByTestId('btn-terms-offer').isVisible())) {
          await terms.getByTestId('btn-terms-back').tap()
          await expect(sheet).toHaveCount(0)
          await p.getByTestId('btn-card-close').tap()
          continue
        }
        await expect(sheet.getByTestId('tab-offer-transfer')).toHaveText(en['offer.tab.buy-now'])
        await expect(sheet.getByTestId('tab-offer-free')).toHaveText(en['offer.tab.free'])
        await expect(sheet.getByTestId('tab-offer-loan')).toHaveText(en['offer.tab.loan'])
        await expect(terms.getByTestId('terms-pre-contract')).toHaveText(en['terms.pre-contract'])
        return id
      }
      const more = p.getByTestId('btn-market-more')
      if (!(await more.isVisible())) break
      const before = (await atClubs(p)).length
      await more.tap()
      await expect.poll(async () => (await atClubs(p)).length).toBeGreaterThan(before)
    }
    throw new Error('no Contract ending row tagged In talks among the Market search rows')
  }

  /**
   * A clone of another club signed on a pre-contract: offered 1.2 times his demand for his preferred length, then Next day; after a
   * refusal as the talks open, or his club's renewal agreed first, the next clone. Returns the market's count of clones joining
   * before the signing.
   */
  async function signOne(): Promise<number> {
    const tried = new Set<number>()
    for (let attempt = 0; attempt < 6; attempt++) {
      const id = await offering(tried)
      tried.add(id)
      await p.getByTestId('btn-card-close').tap()
      const joining = Number(await p.getByTestId('market-squad').getAttribute('data-joining'))
      await openCard(p, id)
      await p.getByTestId('btn-card-offer').tap()
      const offer = p.getByTestId('offer-sheet')
      await expect(offer).toBeVisible()
      await offer.getByTestId('tab-offer-free').tap()
      const sheet = p.getByTestId('terms-sheet')
      await expect(sheet).toBeVisible()
      const demand = Number(await sheet.getByTestId('terms-demand').getAttribute('data-k'))
      const years = Number(await sheet.getByTestId('terms-demand').getAttribute('data-years'))
      // 1.2 × his demand a matchday, a whole k, as a season's wage: WM-97's reservation is at most 1.14 × the demand
      const wage = Math.ceil((demand / MATCHDAYS) * 1.2) * MATCHDAYS
      await sheet.getByTestId('input-terms-wage').fill(String(wage))
      await sheet.getByTestId(`btn-terms-years-${years}`).tap()
      await expect(sheet.getByTestId('btn-terms-offer')).toHaveAttribute('data-k', String(wage))
      await sheet.getByTestId('btn-terms-offer').tap()
      await expect(p.getByTestId('offer-sheet')).toHaveCount(0)
      await p.getByTestId('btn-card-close').tap()
      // the talks are the user's, a pre-contract by name
      await p.getByTestId('tab-market-negotiations').tap()
      if ((await p.getByTestId('btn-negotiations-open').getAttribute('aria-pressed')) !== 'true') await p.getByTestId('btn-negotiations-open').tap()
      const talks = p.locator(`[data-testid="negotiation"][data-kind="pre-contract"][data-clone="${id}"]`)
      await expect(talks).toBeVisible()
      await expect(talks).toContainText(parts(en['negotiations.pre-contract'])[0])
      const negotiationId = Number(await talks.getAttribute('data-negotiation'))
      // he hears other clubs for two window days before he answers (WM-253)
      const ended = p.locator(`[data-testid="negotiation-ended"][data-negotiation="${negotiationId}"]`)
      for (let day = 0; day < 3; day++) {
        await p.getByTestId('tab-home').tap()
        await settle(p, negotiationId)
        const phase = await p.getByTestId('home-phase').innerText()
        await nextWindowDay(p)
        await homeAfter(p, 600_000)
        await expect(p.getByTestId('home-phase')).not.toHaveText(phase, { timeout: 60_000 })
        await toMarket(p)
        await p.getByTestId('tab-market-negotiations').tap()
        await openEnded(p)
        if (await ended.count()) break
      }
      await expect(ended).toBeVisible()
      const end = await ended.getAttribute('data-end')
      if (end === 'completed') {
        signed = { id, negotiationId }
        return joining
      }
      expect(['refused', 'renewed', 'chose-other']).toContain(end)
    }
    throw new Error('no clone signed on a pre-contract within 6 tries')
  }

  test('UI-530: on summer day 1 the renewal notice has one list, the clones whose contracts end with the season, and says under them that from the winter window another club may sign them on a pre-contract with no fee; it shows whole at the phone and the MatePad', async () => {
    const notice = p.getByTestId('contracts-notice')
    await expect(notice).toBeVisible()
    expect(season).toBeGreaterThan(0)
    await expect(notice.getByTestId('contracts-notice-season')).toHaveCount(1)
    const now = notice.locator(`[data-testid="contracts-notice-season"][data-season="${season}"]`)
    const line = now.getByTestId('contracts-notice-pre-contract')
    await expect(line).toHaveText(en['home.contracts.pre-contract'])
    await expect(notice.getByTestId('contracts-notice-pre-contract')).toHaveCount(1)
    await atSizes(p, 'notice', line, async () => {
      expect(await cut(line)).toBe('')
      expect(await cut(now.locator('li').first())).toBe('')
    })
  })

  test('UI-531: a clone of another club in his last season has no Free in summer tab in the summer window; on winter-window day 1 his Offer sheet has Buy now, Free in summer and Loan, and the Free in summer tab\'s Terms sheet is titled Pre-contract and says there is no fee and that he joins at the start of next season', async () => {
    test.setTimeout(1_200_000)
    // the summer window: the clones in their last season the search shows first, none with a Free in summer tab
    await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
    await toMarket(p, true)
    let seen = 0
    for (const id of (await atClubs(p)).slice(0, 30)) {
      if (!(await p.getByTestId(`row-clone-${id}`).isVisible())) continue
      await openCard(p, id)
      if (await p.getByTestId('card-until').innerText() === last()) {
        seen++
        if (await p.getByTestId('btn-card-offer').isVisible()) {
          await p.getByTestId('btn-card-offer').tap()
          const offer = p.getByTestId('offer-sheet')
          await expect(offer).toBeVisible()
          await expect(offer.getByTestId('tab-offer-free')).toHaveCount(0)
          await p.getByTestId('btn-fee-back').tap()
          await expect(offer).toHaveCount(0)
        }
      }
      await p.getByTestId('btn-card-close').tap()
      if (seen >= 3) break
    }
    expect(seen, 'clones of other clubs in their last season among the first rows').toBeGreaterThan(0)
    // winter-window day 1: the first clone of another club in his last season whose Offer sheet has a Free in summer tab
    await toWinter()
    await offering()
    const button = p.getByTestId('btn-card-offer')
    await expect(button).toHaveText(en['card.offer'])
    await atSizes(p, 'card', button, async () => { expect(await cut(button)).toBe('') })
    await button.tap()
    const offer = p.getByTestId('offer-sheet')
    await expect(offer).toBeVisible()
    await expect(offer.getByTestId('tab-offer-transfer')).toHaveText(en['offer.tab.buy-now'])
    await expect(offer.getByTestId('tab-offer-free')).toHaveText(en['offer.tab.free'])
    await expect(offer.getByTestId('tab-offer-loan')).toHaveText(en['offer.tab.loan'])
    await offer.getByTestId('tab-offer-free').tap()
    const sheet = p.getByTestId('terms-sheet')
    await expect(sheet).toBeVisible()
    const [title] = parts(en['terms.title-pre-contract'])
    await expect(sheet.locator('#terms-title')).toContainText(title)
    const facts = sheet.getByTestId('terms-pre-contract')
    await expect(facts).toHaveText(en['terms.pre-contract'])
    await atSizes(p, 'terms', facts, async () => {
      expect(await cut(facts)).toBe('')
      expect(await cut(p.getByTestId('btn-terms-offer'))).toBe('')
    })
    await sheet.getByTestId('btn-terms-back').tap()
    await expect(p.getByTestId('offer-sheet')).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
  })

  test('UI-532: signed on a pre-contract, the clone of another club is told on page 100 as signing with the user\'s club for next season, free; the squad lists him among the arrivals, unpicked, joining on a free in the summer window; his card marks the move; the market counts him joining', async () => {
    test.setTimeout(1_200_000)
    await toWinter()
    const joining = await signOne()
    const { id, negotiationId } = signed!
    // the market counts him among the clones joining
    await p.getByTestId('tab-market-search').tap()
    await expect(p.getByTestId('market-squad')).toHaveAttribute('data-joining', String(joining + 1))
    // page 100: the clone's yes under Your offers, the club he leaves named, free on the right
    const rows = await pageRows(p)
    const answer = joined(rows, `answer:${negotiationId}-`)
    const [of, signs] = parts(en['news.answer.completed.pre-contract'])
    // a row ends on the fee column, "free"; a sentence longer than the row goes on in the next
    const free = new RegExp(` ${en['news.free']}( |$)`)
    expect(answer).toMatch(free)
    expect(answer.replace(free, ' ')).toMatch(new RegExp(`^\\S.* ${of} .+ ${signs}`))
    // the squad: among the arrivals, joining on a free in the summer window, no place for him yet
    await openOwnSquad(p)
    const arrivals = p.getByTestId('section-arrivals')
    const tag = arrivals.getByTestId(`pick-${id}`).getByTestId('joins-tag')
    await expect(tag).toHaveText(en['lineup.joins.free'])
    await expect(tag).toHaveAttribute('data-free', 'true')
    await expect(tag).toHaveAttribute('data-window', 'summer')
    await expect(arrivals.getByTestId(`pick-${id}`)).toBeDisabled()
    await atSizes(p, 'arrivals', tag, async () => { expect(await cut(tag)).toBe('') })
    // his card: the move in the summer window, from his club
    await arrivals.getByTestId(`open-card-${id}`).tap()
    const mark = p.getByTestId('card-pending')
    await expect(mark).toHaveAttribute('data-direction', 'in')
    await expect(mark).toHaveAttribute('data-window', 'summer')
    await expect(p.getByTestId('btn-card-offer')).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
  })

  test('UI-3488: a Contract ending row tagged In talks shows the tag on his card too, and his Offer sheet still offers Buy now, Free in summer and Loan with the pre-contract form', async () => {
    test.setTimeout(1_200_000)
    await toWinter()
    await openInTalks()
    const terms = p.getByTestId('terms-sheet')
    await expect(terms.getByTestId('terms-refusal')).toHaveCount(0)
    await atSizes(p, 'in-talks-sheet', p.getByTestId('tab-offer-free'), async () => {
      expect(await cut(p.getByTestId('tab-offer-free'))).toBe('')
      expect(await cut(terms.getByTestId('btn-terms-offer'))).toBe('')
    })
    await terms.getByTestId('btn-terms-back').tap()
    await expect(p.getByTestId('offer-sheet')).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
  })

  test('UI-3489: after the user walks away from a pre-contract, his card still opens the Free in summer tab, whose panel holds the refusal and the day it opens again, with Back and no Offer', async () => {
    test.setTimeout(1_200_000)
    await toWinter()
    const day = Number(/day (\d+)/i.exec(await p.getByTestId('home-phase').innerText())?.[1])
    expect(day, 'the winter window day the pre-contract opens on').toBeGreaterThan(0)
    const id = await offering()
    await p.getByTestId('btn-card-offer').tap()
    const offer = p.getByTestId('offer-sheet')
    await expect(offer).toBeVisible()
    await offer.getByTestId('tab-offer-free').tap()
    const sheet = p.getByTestId('terms-sheet')
    await expect(sheet).toBeVisible()
    const demand = Number(await sheet.getByTestId('terms-demand').getAttribute('data-k'))
    const years = Number(await sheet.getByTestId('terms-demand').getAttribute('data-years'))
    const wage = Math.ceil((demand / MATCHDAYS) * 1.2) * MATCHDAYS
    await sheet.getByTestId('input-terms-wage').fill(String(wage))
    await sheet.getByTestId(`btn-terms-years-${years}`).tap()
    await expect(sheet.getByTestId('btn-terms-offer')).toHaveAttribute('data-k', String(wage))
    await sheet.getByTestId('btn-terms-offer').tap()
    await expect(p.getByTestId('offer-sheet')).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
    // Market › Negotiations: the user's pre-contract talks, withdrawn
    await p.getByTestId('tab-market').tap()
    await p.getByTestId('tab-market-negotiations').tap()
    if ((await p.getByTestId('btn-negotiations-open').getAttribute('aria-pressed')) !== 'true') await p.getByTestId('btn-negotiations-open').tap()
    const talks = p.locator(`[data-testid="negotiation"][data-kind="pre-contract"][data-clone="${id}"]`)
    await expect(talks).toBeVisible()
    const negotiationId = Number(await talks.getAttribute('data-negotiation'))
    await p.getByTestId(`btn-negotiate-${negotiationId}`).tap()
    const openTerms = p.getByTestId('terms-sheet')
    await expect(openTerms).toBeVisible()
    await openTerms.getByTestId('btn-terms-walk-away').tap()
    await expect(openTerms).toHaveCount(0)
    // his card again: Free in summer keeps the tab, now with the refusal and the day it opens again
    await toMarket(p, true)
    await onlyEnding(p)
    await showRow(id)
    await openCard(p, id)
    await expect(p.getByTestId('btn-card-offer')).toHaveText(en['card.offer'])
    await p.getByTestId('btn-card-offer').tap()
    const blocked = p.getByTestId('offer-sheet')
    await expect(blocked).toBeVisible()
    await expect(blocked.getByTestId('tab-offer-transfer')).toHaveText(en['offer.tab.buy-now'])
    await expect(blocked.getByTestId('tab-offer-free')).toHaveText(en['offer.tab.free'])
    await expect(blocked.getByTestId('tab-offer-loan')).toHaveText(en['offer.tab.loan'])
    await blocked.getByTestId('tab-offer-free').tap()
    const refusalSheet = p.getByTestId('terms-sheet')
    await expect(refusalSheet).toBeVisible()
    const refusal = refusalSheet.getByTestId('terms-refusal')
    await expect(refusal).toHaveAttribute('data-reason', 'ended')
    const retryDay = day + WM98.retryDays
    const opens = retryDay <= WINDOW_DAYS.winter
      ? fill(en['card.renewal-opens.day.other'], { count: retryDay - day, date: formatDate(winterDayDate(season, retryDay)) })
      : en['card.renewal-opens.after-window']
    await expect(refusal).toContainText(`${en['offer.free-refusal.ended']} ${opens}`)
    await expect(refusalSheet.getByTestId('btn-terms-offer')).toHaveCount(0)
    await expect(refusalSheet.getByTestId('btn-terms-back')).toBeVisible()
    await refusalSheet.getByTestId('btn-terms-back').tap()
    await expect(blocked).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
  })

  test('UI-533: a clone of the user\'s that another club signs on a pre-contract is marked in the squad as leaving on a free in the summer window, still in the user\'s lists for the matches left; his card marks the move out', async () => {
    test.setTimeout(1_500_000)
    await toWinter()
    const leaving = p.locator('[data-testid="lineup-list"] [data-testid="leaves-tag"][data-free="true"]')
    // the window's days and the matchdays to the last, until another club has signed one of the user's clones
    for (let n = 0; n < 40; n++) {
      await openOwnSquad(p)
      if (await leaving.count()) break
      expect(await p.getByTestId('tab-continue').getAttribute('data-action'), 'a clone of the user\'s signed by another club before the season ends').not.toBe('continue')
      await step(p)
    }
    await openOwnSquad(p)
    const tag = leaving.first()
    await expect(tag).toHaveText(en['lineup.leaves.free'])
    await expect(tag).toHaveAttribute('data-window', 'summer')
    // the row's own tag: an inner locator is read inside each row
    const row = p.locator('[data-testid="lineup-list"] li:not([data-section="arrivals"])')
      .filter({ has: p.locator('[data-testid="leaves-tag"][data-free="true"]') }).first()
    const id = Number((await row.locator('[data-testid^="open-card-"]').getAttribute('data-testid'))!.replace('open-card-', ''))
    expect(await openOwnSquad(p)).toContain(id)
    await atSizes(p, 'departures', tag, async () => { expect(await cut(tag)).toBe('') })
    await p.getByTestId(`open-card-${id}`).tap()
    const mark = p.getByTestId('card-pending')
    await expect(mark).toHaveAttribute('data-direction', 'out')
    await expect(mark).toHaveAttribute('data-window', 'summer')
    await p.getByTestId('btn-card-close').tap()
  })
})
