// Home, the decisions and the talks say each thing once (specs UI-274…UI-281). One career on seed e2e-1 on the phone (360×780 at
// DPR 3, an Android browser, touch) from summer window day 1, through a purchase answered on day 2, to matchday 1 played: Home's
// facts (UI-274), the lead's standfirst (UI-275), the contracts ending (UI-276), the card's radar sentence (UI-281), the window day
// and the role word on a decision and in the talks (UI-278), the categories' head line (UI-279), the talks' title and the terms'
// offer line (UI-280), the Starters block's condition head (UI-277).
import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { bootReady, closeFilters, fillFee, goKey, homeSettled, newCareer, nextWindowDay, openFilters, playMatchday, toTransfer } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const ANDROID = {
  viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
}
const CODES = ['TEC', 'PHY', 'MEN', 'TAC', 'GK']
const ROLE_WORDS = ['Goalkeeper', 'Defender', 'Midfielder', 'Forward']
const num = async (l: Locator, attr: string): Promise<number> => Number(await l.getAttribute(attr))

/** Page 100's rows as its reader gives them, all written. */
async function pageRows(p: Page): Promise<{ key: string | null; text: string }[]> {
  await p.getByTestId('tt-100').getByTestId('tt-scroll').tap()
  return p.getByTestId('tt-100').locator('.sr-only p').evaluateAll((els) => els.map((e) => ({ key: e.getAttribute('data-row'), text: e.textContent ?? '' })))
}

/** Market › Negotiations, the full talks `id` opened. */
async function openMarketTalks(p: Page, id: number): Promise<void> {
  await p.getByTestId('tab-market').tap()
  await expect(p.getByTestId('screen-market')).toBeVisible()
  await p.getByTestId('tab-market-negotiations').tap()
  if ((await p.getByTestId('btn-negotiations-open').getAttribute('aria-pressed')) !== 'true') await p.getByTestId('btn-negotiations-open').tap()
  await p.getByTestId(`btn-negotiate-${id}`).tap()
}

/** The five category codes of a deal's facts stand once each on one head line, each above its own figure. */
async function headLine(facts: Locator): Promise<void> {
  const cats = facts.getByTestId('deal-cats')
  await cats.scrollIntoViewIfNeeded()
  const labels = await cats.locator('.t-label').evaluateAll((els) => els.map((e) => ({ text: (e.querySelector('[aria-hidden="true"]')?.textContent ?? '').trim(), box: e.getBoundingClientRect().toJSON() as DOMRect })))
  const values = await cats.locator('[data-testid^="deal-cat-"]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect))
  expect.soft(labels.map((l) => l.text)).toEqual(CODES)
  expect.soft(values).toHaveLength(5)
  const top = labels[0]?.box.top ?? 0
  for (const [i, l] of labels.entries()) {
    const v = values[i]
    expect.soft(Math.abs(l.box.top - top), `${l.text} on the head line`).toBeLessThan(2)
    expect.soft(l.box.bottom, `${l.text} above its figure`).toBeLessThanOrEqual(v.top + 1)
    expect.soft(l.box.left < v.right && v.left < l.box.right, `${l.text} over its figure`).toBe(true)
  }
}

test.describe('Home, the decisions and the talks say each thing once, on an Android phone at 360×780', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  /** The purchase answered by the seller's counter on day 2. */
  let deal: { cloneId: number; negotiationId: number; club: string } | null = null
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...ANDROID, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await p.goto(`/?seed=${SEED}&pace=40`)
    await bootReady(p)
    await newCareer(p)
    await p.locator('[data-testid^="row-coach-"]').first().tap()
    await p.getByTestId('btn-choose-coach').tap()
    await expect(p.getByTestId('input-first-name')).not.toHaveValue('')
    await p.getByTestId('btn-draw-world').tap()
    await p.getByTestId('btn-tt-continue').tap()
    await p.getByTestId('btn-draw-all').tap()
    await expect(p.locator('[data-testid^="row-club-"][aria-pressed="true"]')).toHaveCount(1)
    await p.getByTestId('btn-start-career').tap()
    await expect(p.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
    await p.getByTestId('btn-auto-complete').tap()
    await expect(p.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  })
  test.afterAll(async () => { await p.context().close() })
  // E2E_RED=1 runs the rows on main's code before the cuts, each expected to fail, so the serial career reaches every row
  test.beforeEach(() => { test.fail(!!process.env.E2E_RED, 'red on the code before the change') })

  test('UI-276: on summer window day 1 the clones whose contracts end are named once, in the Contracts ending block, each opening his card; page 100 holds no contracts-ending row; the block holds no instruction line', async () => {
    const block = p.getByTestId('contracts-notice')
    await expect(block).toBeVisible()
    const named = block.locator('li[data-clone]')
    expect(await named.count()).toBeGreaterThan(0)
    await expect(named.getByTestId('btn-decision-card')).toHaveCount(await named.count())
    expect.soft((await pageRows(p)).filter((r) => r.key?.startsWith('hl:contracts-ending')).map((r) => r.text)).toEqual([])
    // the block: its title, then each season's label and names, and no line after them
    await expect.soft(block.locator(':scope > p')).toHaveCount(0)
  })

  test('UI-274: on summer window day 1 the facts hold no Club or Season row and no next-fixture text while page 100\'s kick-off band names the match; the title names the club; League names the division; Phase names the season; page 100\'s Opponent key opens the next opponent\'s squad', async () => {
    test.setTimeout(300_000)
    const news = p.getByTestId('tt-100')
    await expect(news).toContainText(en['news.kickoff'].replace('{matchday}', '1').toUpperCase())
    await expect.soft(p.getByTestId('home-club')).toHaveCount(0)
    await expect.soft(p.getByTestId('home-season')).toHaveCount(0)
    await expect.soft(p.getByTestId('home-next-fixture')).toHaveCount(0)
    await expect(p.getByTestId('home-next').getByTestId('btn-simulate')).toBeVisible()
    await expect.soft(p.getByTestId('home-phase')).toContainText('Season 1')
    await expect(p.getByTestId('home-phase')).toContainText(en['phase.summer-window'].replace('{day}', '1'))
    await expect.soft(p.getByTestId('home-league')).toHaveText(/^Liga \S+ [\w ]+$/)
    // the club: page 100's title, as its Squad names it
    const title = (await news.locator('.sr-only p[data-row="club"]').allTextContents()).map((s) => s.trim())
    await p.getByTestId('tab-squad').tap()
    const club = (await p.getByTestId('screen-squad').locator('h1').textContent())!.trim()
    await p.getByTestId('tab-home').tap()
    expect.soft(title).toEqual([club.toUpperCase()])
    // the opponent's squad, from page 100's key
    const key = news.getByTestId('btn-opponent-squad')
    await expect.soft(key).toBeVisible()
    if (!(await key.isVisible())) return
    await key.tap()
    await expect(p.getByTestId('screen-squad')).toBeVisible()
    const opponent = (await p.getByTestId('screen-squad').locator('h1').textContent())!.trim()
    expect(opponent).not.toBe(club)
    await p.getByTestId('btn-back').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
    await expect(news).toContainText(opponent.slice(0, 20))
  })

  test('UI-281: a clone\'s card shows its radar and no sentence on the highest and lowest category', async () => {
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    const row = p.getByTestId('market-list').locator('[data-testid^="row-clone-"]').first()
    await row.tap()
    const section = p.getByTestId('card-categories')
    await expect(section.getByTestId('card-radar')).toBeVisible()
    await expect.soft(p.getByTestId('card-profile-text')).toHaveCount(0)
    await expect.soft(section.locator('p')).toHaveCount(0)
    await p.getByTestId('btn-card-close').tap()
  })

  test('UI-278: on summer window day 2 a purchase answer on Home and its talks hold no window day line, the facts\' Phase row naming the day; the clone line names the position by its code and the age, with no role word', async () => {
    test.setTimeout(600_000)
    // four offers at 70% of the market value on day 1, which sellers counter or agree
    await p.getByTestId('tab-market').tap()
    await expect(p.getByTestId('screen-market')).toBeVisible()
    const count = p.getByTestId('market-count')
    const before = await count.getAttribute('data-count')
    await openFilters(p, 'market')
    // the highest value field takes millions
    await p.getByTestId('input-market-max-value').fill('2.5')
    await expect(count).not.toHaveAttribute('data-count', before!)
    await closeFilters(p, 'market')
    const ids = await p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').evaluateAll((rs) => rs.slice(0, 4).map((r) => Number(r.getAttribute('data-testid')!.replace('row-clone-', ''))))
    for (const x of ids) {
      await p.getByTestId(`row-clone-${x}`).tap()
      await p.getByTestId('btn-card-offer').tap()
      await toTransfer(p)
      await fillFee(p, Math.ceil(await num(p.getByTestId('fee-value'), 'data-k') * 0.7))
      await p.getByTestId('btn-fee-offer').tap()
      await expect(p.getByTestId('negotiation-dialog')).toHaveCount(0)
      await p.getByTestId('btn-card-close').tap()
    }
    await p.getByTestId('tab-home').tap()
    await homeSettled(p, 60_000)
    await nextWindowDay(p)
    await expect(p.getByTestId('home-phase')).toContainText(en['phase.summer-window'].replace('{day}', '2'), { timeout: 60_000 })
    await expect(p.getByTestId('decisions-block')).toBeVisible()
    for (const x of ids) {
      const item = p.locator(`[data-testid="decision"][data-clone="${x}"]`)
      if (!(await item.count()) || await item.getByTestId('deal-facts').getAttribute('data-stage') !== 'fee') continue
      const direction = (await item.getByTestId('deal-direction').textContent())!.trim()
      deal = { cloneId: x, negotiationId: Number(await item.getAttribute('data-negotiation')), club: direction.slice(direction.lastIndexOf(' from ') + 6) }
      break
    }
    expect(deal, 'a seller counters an offer at 70% of the market value').not.toBeNull()
    const item = p.locator(`[data-testid="decision"][data-clone="${deal!.cloneId}"]`)
    const dialog = p.getByTestId('negotiation-dialog')
    // the decision on Home, then the full talks on Market › Negotiations (Home's Negotiate holds the counter alone)
    for (const where of ['Home', 'talks'] as const) {
      if (where === 'talks') {
        await openMarketTalks(p, deal!.negotiationId)
        await expect(dialog).toBeVisible()
      }
      const f = (where === 'Home' ? item : dialog).getByTestId('deal-facts')
      await expect.soft(f.getByTestId('deal-deadline')).toHaveCount(0)
      const player = f.getByTestId('deal-player')
      const text = (await player.locator('[aria-hidden="true"]').textContent())!.trim()
      expect.soft(text).toBe(`${await player.getAttribute('data-position')} · age ${await player.getAttribute('data-age')}`)
      for (const w of ROLE_WORDS) expect.soft(text).not.toContain(w)
    }
    await p.getByTestId('btn-fee-back').tap()
    await expect(dialog).toHaveCount(0)
    await p.getByTestId('tab-home').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-279: the decision and its talks write TEC, PHY, MEN, TAC and GK once each, on one head line above the figures, each above its own figure', async () => {
    expect(deal, 'UI-278 found a counter').not.toBeNull()
    const item = p.locator(`[data-testid="decision"][data-clone="${deal!.cloneId}"]`)
    await headLine(item.getByTestId('deal-facts'))
    await openMarketTalks(p, deal!.negotiationId)
    const dialog = p.getByTestId('negotiation-dialog')
    await expect(dialog).toBeVisible()
    await headLine(dialog.getByTestId('deal-facts'))
  })

  test('UI-280: the talks\' title names the clone and the selling club and the head holds no "You are buying" line; the terms sheet holds no "The offer" line, its Offer or Counter carrying the wage and years it sends', async () => {
    expect(deal, 'UI-278 found a counter').not.toBeNull()
    const dialog = p.getByTestId('negotiation-dialog')
    await expect(dialog).toBeVisible()
    await expect.soft(dialog.locator('#fee-title')).toContainText(` ${deal!.club}`)
    await expect.soft(dialog.getByTestId('deal-direction')).toHaveCount(0)
    // the fee agreed, the personal terms wait for the user (or the clone refuses to talk and the talks end, WM-97)
    await p.getByTestId('btn-fee-accept').tap()
    await expect(dialog).toHaveCount(0)
    await p.getByTestId('tab-home').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
    const item = p.locator(`[data-testid="decision"][data-clone="${deal!.cloneId}"]`)
    await expect.poll(async () => ((await item.count()) === 0 ? 'ended' : await item.getByTestId('deal-facts').getAttribute('data-stage'))).not.toBe('fee')
    test.skip(!(await item.count()), 'the clone refused to talk once the fee was agreed')
    await p.getByTestId(`btn-negotiate-n-${deal!.negotiationId}`).tap()
    const sheet = p.getByTestId('terms-sheet')
    await expect(sheet).toBeVisible()
    await expect.soft(sheet.locator('#terms-title')).toContainText(` ${deal!.club}`)
    await expect.soft(sheet.getByTestId('deal-direction')).toHaveCount(0)
    await expect.soft(sheet.getByTestId('terms-sends')).toHaveCount(0)
    const send = sheet.locator('[data-testid="btn-terms-counter"], [data-testid="btn-terms-offer"]')
    const pressed = Number(await sheet.locator('[data-testid^="btn-terms-years-"][aria-pressed="true"]').textContent())
    await expect.soft(send).toHaveAttribute('data-years', String(pressed))
    expect.soft(await num(send, 'data-k')).toBeGreaterThan(0)
    await p.getByTestId('btn-terms-back').tap()
    await expect(sheet).toHaveCount(0)
  })

  test('UI-275: page 100\'s lead holds no standfirst under the window\'s opening headline (day 1\'s issue, on day 2) or under the user\'s result headline (after matchday 1)', async () => {
    test.setTimeout(900_000)
    const lead = async () => (await pageRows(p)).filter((r) => r.key?.startsWith('hl:lead:') || r.key?.startsWith('sf:lead:'))
    const day1 = await lead()
    expect(day1.filter((r) => r.key!.startsWith('hl:lead:')).map((r) => r.text).join(' ')).toMatch(/window/i)
    expect.soft(day1.filter((r) => r.key!.startsWith('sf:')).map((r) => r.text)).toEqual([])
    for (;;) {
      await homeSettled(p, 60_000)
      if (await goKey(p, 'play-matchday').isVisible()) break
      await nextWindowDay(p)
    }
    await playMatchday(p)
    await expect(p.getByTestId('home-phase')).toContainText(en['phase.matchday'].replace('{matchday}', '2'), { timeout: 180_000 })
    const md1 = await lead()
    expect(md1.some((r) => r.key!.startsWith('hl:lead:'))).toBe(true)
    expect.soft(md1.filter((r) => r.key!.startsWith('sf:')).map((r) => r.text)).toEqual([])
  })

  test('UI-277: with matchday 2 waiting, the Starters block names its condition column once, in a head row above the bars', async () => {
    const block = p.getByTestId('home-starters')
    await expect(block.locator('[data-testid^="starter-"]').first()).toBeVisible({ timeout: 60_000 })
    await block.scrollIntoViewIfNeeded()
    const head = block.getByText(en['card.condition'], { exact: true })
    await expect(head).toHaveCount(1)
    await expect(block.getByTestId('home-starters-head')).toContainText(en['card.condition'])
    const h = (await head.boundingBox())!, bar = (await block.locator('[data-testid^="starter-"]').first().getByTestId('condition').boundingBox())!
    expect(h.y + h.height).toBeLessThanOrEqual(bar.y + 1)
    expect(h.x < bar.x + bar.width && bar.x < h.x + h.width).toBe(true)
  })
})
