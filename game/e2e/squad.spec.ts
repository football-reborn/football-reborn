// The Squad and the PlayerCard (specs/game-ui.tsv UI-010…UI-019, specs/game-ui-identity.tsv UI-130…UI-133, specs/game-ui-card.tsv
// UI-140…UI-144, UI-184 and UI-193): one career on seed e2e-1 at 390×844 reaches Home once, and the rows run on it in order; UI-018
// then plays the summer window's days and three matchdays, so the later rows read a squad that has played. UI-013 serves the real
// runtime pack with every person's knownAs made hostile through a Playwright route, so the app needs no test-only switch. The
// user's Squad is his lineup, whose rows open the cards; the list of clones with its filters and sort is another club's, the next
// opponent's.
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'

import { COUNTRY_NAMES } from '../src/i18n/countries.ts'
import { en } from '../src/i18n/en.ts'
import { bootReady, flipNames, goKey, headTopWhenScrolled, homeSettled, labelsInRows, lineupCards, nextWindowDay, openFilters, openOwnSquad, playMatchday, toHome } from './flow.ts'
import { expectWithinP6, measureTap, throttle, type Timing } from './p6.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const HOSTILE = '<img src=x onerror=alert(1)>'
const PACK = new URL('../../build/runtime-pack.json.gz', import.meta.url)
const CATEGORIES = ['technical', 'physical', 'mental', 'tactical', 'goalkeeping'] as const
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

/** Counts the messages the page posts to its worker, so a row can show that the name switch sends none. */
const COUNT_POSTS = () => {
  const w = window as unknown as { __posts: number }
  w.__posts = 0
  const post = Worker.prototype.postMessage
  Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) { w.__posts++; return (post as (...a: unknown[]) => void).apply(this, args) } as Worker['postMessage']
}
const posts = (page: Page) => page.evaluate(() => (window as unknown as { __posts: number }).__posts)
/** Waits until the worker has had no request for half a second: the cards of the list on screen, read in the background (useSquad), are in. */
async function quiet(page: Page): Promise<void> {
  let last = -1
  await expect.poll(async () => { const now = await posts(page); const same = now === last; last = now; return same }, { intervals: [500], timeout: 60_000 }).toBe(true)
}

const rows = (page: Page) => page.locator('[data-testid^="row-clone-"]')
const rowIds = async (page: Page) => (await rows(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-testid'))))
/** The card buttons of the user's lineup rows. */
const cards = lineupCards

/** The user's Squad, his lineup, from another club's Squad by Back or from any screen with the tab bar. */
async function openSquad(page: Page) {
  if (await page.getByTestId('lineup').isVisible()) return
  if (await page.getByTestId('btn-back').isVisible() && !(await page.getByTestId('screen-home').isVisible())) await page.getByTestId('btn-back').tap()
  await openOwnSquad(page)
}
/** The next opponent's Squad from the Home: the list of its clones with the filters and the sort (the user's has none). */
async function openOther(page: Page) {
  if (await page.getByTestId('squad-list').isVisible()) return
  if (await page.getByTestId('lineup').isVisible()) await page.getByTestId('tab-home').tap()
  await page.getByTestId('btn-opponent-squad').tap()
  await expect(page.getByTestId('screen-squad')).toBeVisible()
  await expect(rows(page).first()).toBeVisible()
}
/** The card button of the user's lineup row of the youngest (`min`) or oldest (`max`) clone. */
async function byAge(page: Page, end: 'min' | 'max'): Promise<Locator> {
  const ages = await page.locator('[data-testid="lineup-list"] [data-testid^="pick-"][data-age]').evaluateAll((els) =>
    els.map((e) => ({ id: e.getAttribute('data-clone')!, age: Number(e.getAttribute('data-age')) })))
  const pick = ages.reduce((a, b) => (end === 'min' ? (b.age < a.age ? b : a) : (b.age > a.age ? b : a)))
  return page.getByTestId(`open-card-${pick.id}`)
}
async function openCard(page: Page, row: Locator) {
  await row.tap()
  await expect(page.getByTestId('card-name')).toBeVisible()
}
/** The card's seasons or contract tab, its panel shown. */
async function cardTab(page: Page, tab: 'seasons' | 'contract') {
  await page.getByTestId(`tab-${tab}`).tap()
  await expect(page.getByTestId(`card-${tab === 'seasons' ? 'stats' : 'contract'}`)).toBeVisible()
}
/** The card's close key; the popup goes and the screen under it takes taps again. */
async function closeCard(page: Page) {
  await page.getByTestId('btn-card-close').tap()
  await expect(page.getByTestId('dialog-card')).toHaveCount(0)
}

/** From Home: the window's days are advanced one by one, then `n` matchdays are played. */
async function playMatchdays(page: Page, n: number) {
  for (let played = 0; played < n;) {
    await homeSettled(page, 60_000)
    const play = goKey(page, 'play-matchday')
    if (await play.isVisible()) {
      // Play matchday stays on the Home, whose news leads with the result
      await playMatchday(page); played++
    } else await nextWindowDay(page)
    await homeSettled(page, 180_000)
  }
}

let browser: Browser
let page: Page

test.describe('the squad and the card on one career', () => {
  test.describe.configure({ mode: 'serial' })
  test.beforeAll(async ({ browser: b }) => {
    browser = b
    const context = await newChosenContext(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    await context.addInitScript(COUNT_POSTS)
    page = await context.newPage()
    await toHome(page, SEED)
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-010: filtering by DEF lists only DEF clones; an empty result names the filter that emptied it', async () => {
    await openOther(page)
    // the rows past the first screenful are drawn a task later (useStaged): the count is taken once they are
    await expect.poll(() => rows(page).count()).toBeGreaterThan(6)
    const all = await rows(page).count()
    await page.getByTestId('btn-role-D').tap()
    await expect(page.getByTestId('btn-role-D')).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => rows(page).count()).toBeLessThan(all)
    const roles = await rows(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-role')))
    expect(roles.length).toBeGreaterThan(0)
    expect(new Set(roles)).toEqual(new Set(['D']))
    await openFilters(page, 'squad')
    await page.getByTestId('select-position').selectOption('GK')
    await expect(page.getByTestId('empty-state')).toContainText(fill(en['squad.empty.role-position'], { role: en['role.D'].toLowerCase(), position: 'GK' }))
    await page.getByTestId('btn-clear-filters').tap()
    await expect.poll(() => rows(page).count()).toBe(all)
  })

  test('UI-015: the opponent\'s Squad sorts on its table\'s heads: the name, the position, the age and the five categories, never an aggregate, a rating, a stature or an economic figure (P3); a tap on Age orders the rows by age and a second tap the other way', async () => {
    await openOther(page)
    await expect(page.getByTestId('select-sort')).toHaveCount(0)
    await expect(page.getByTestId('btn-sort-dir')).toHaveCount(0)
    const head = page.getByTestId('squad-head')
    const keys = await head.locator('[data-testid^="sort-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.replace('sort-', '')))
    expect(keys).toEqual(['name', 'position', 'age', ...CATEGORIES])
    for (const banned of ['rating', 'averageRating', 'overall', 'stature', 'statureScore', 'condition', 'marketValue', 'wage', 'contractEnd']) expect(keys).not.toContain(banned)
    const ages = () => rows(page).evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-age'))))
    await head.getByTestId('sort-age').tap()
    await expect(head).toHaveAttribute('data-sort', 'age')
    await expect.poll(async () => { const a = await ages(); return a.length > 1 && a.every((x, i) => i === 0 || a[i - 1] <= x) }).toBe(true)
    await head.getByTestId('sort-age').tap()
    await expect(head).toHaveAttribute('data-desc', 'true')
    await expect.poll(async () => { const a = await ages(); return a.length > 1 && a.every((x, i) => i === 0 || a[i - 1] >= x) }).toBe(true)
    await head.getByTestId('sort-position').tap()
    await expect(head).toHaveAttribute('data-sort', 'position')
  })

  test('UI-017: the opponent\'s rows show no condition', async () => {
    await openOther(page)
    await expect.poll(() => rows(page).count()).toBeGreaterThan(6)
    await expect(page.getByTestId('squad-list').getByTestId('condition')).toHaveCount(0)
  })

  test('UI-236: the opponent\'s Squad lists its clones in the draft\'s table: the position, the name and the age lead, the five values stand on one line under their heads with the value in the line\'s last cell, and Tables opens another club\'s Squad on the same table; the labels stand once, in the head, which stays at the top while the list scrolls', async () => {
    await openOther(page)
    const first = rows(page).first()
    await expect(first.getByTestId('row-position')).toBeVisible()
    await expect(first.getByTestId('row-age')).toHaveText(/^\d+$/)
    const ys: number[] = []
    for (const c of CATEGORIES) {
      // each value's right edge under its label's
      const head = (await page.getByTestId('squad-head').getByTestId(`sort-${c}`).locator('[data-col]').boundingBox())!
      const cell = (await first.getByTestId(`row-cat-${c}`).boundingBox())!
      expect(Math.abs(head.x + head.width - (cell.x + cell.width))).toBeLessThan(3)
      ys.push(cell.y)
    }
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(2)
    // the row's own figure, the value, in the last cell of the numbers' line, its right edge under the head's Value
    const value = (await first.getByTestId('row-value').boundingBox())!
    const valueHead = (await page.getByTestId('squad-head').getByTestId('head-extra-value').locator('[data-col]').boundingBox())!
    expect(Math.abs(value.y - Math.min(...ys))).toBeLessThan(4)
    expect(Math.abs(value.x + value.width - (valueHead.x + valueHead.width))).toBeLessThan(3)
    // the labels once, in the head, which stays at the top of the screen while the list scrolls
    expect(await labelsInRows(rows(page), (['technical', 'physical', 'mental', 'tactical'] as const).map((c) => en[`cat.short.${c}`]))).toEqual([])
    expect(Math.abs(await headTopWhenScrolled(page, page.getByTestId('squad-list'), page.getByTestId('squad-head'), 300))).toBeLessThanOrEqual(1)
    await page.evaluate(() => window.scrollTo(0, 0))
    // Tables: another club's name opens its Squad, the same table (another club's Squad has Back and no tab bar)
    await page.getByTestId('btn-back').tap()
    await page.getByTestId('tab-league').tap()
    const club = page.getByTestId('league-table').locator('[data-testid^="btn-club-squad-"]').first()
    const id = Number((await club.getAttribute('data-testid'))!.replace('btn-club-squad-', ''))
    await club.tap()
    await expect(page.getByTestId('screen-squad')).toBeVisible()
    await expect(page.getByTestId('squad-head')).toBeVisible()
    await expect(rows(page).first()).toBeVisible()
    await rows(page).first().tap()
    await expect(page.getByTestId('card-name')).toBeVisible()
    expect(id).toBeGreaterThan(0)
    await page.getByTestId('btn-card-close').tap()
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('league-table')).toBeVisible()
    await page.getByTestId('tab-home').tap()
  })

  test('UI-133: each squad row shows the shirt number, and rows sort by the same order in both name modes', async () => {
    await openOther(page)
    for (const row of await rows(page).all()) await expect(row.getByTestId('row-shirt')).toHaveText(/^\d+$/)
    const before = await rowIds(page)
    await page.getByTestId('btn-name-switch').tap()
    await expect(page.getByTestId('btn-name-switch')).toHaveAttribute('aria-pressed', 'true')
    expect(await rowIds(page)).toEqual(before)
    await page.getByTestId('btn-name-switch').tap()
    await expect(page.getByTestId('btn-name-switch')).toHaveAttribute('aria-pressed', 'false')
  })

  test('UI-011: a card shows the name, shirt number, the five categories in a radar, the 50 sub-attributes in five tabs and a shirt on each slot he plays', async () => {
    await openSquad(page)
    await openCard(page, cards(page).first())
    await expect(page.getByTestId('card-name')).not.toBeEmpty()
    await expect(page.getByTestId('card-shirt')).toHaveText(/^\d+$/)
    await expect(page.getByTestId('card-radar').locator('polygon')).not.toHaveCount(0)
    for (const c of CATEGORIES) await expect(page.getByTestId(`card-cat-${c}`)).toHaveAttribute('data-stars', /^\d(\.\d)?$/)
    const seen = new Set<string>()
    for (const c of CATEGORIES) {
      await page.getByTestId(`tab-attr-${c}`).tap()
      await expect(page.getByTestId(`tab-attr-${c}`)).toHaveAttribute('aria-selected', 'true')
      const attrs = page.locator('[data-testid^="card-attr-"]')
      await expect(attrs).toHaveCount(10)
      for (const a of await attrs.all()) {
        seen.add((await a.getAttribute('data-testid'))!)
        const v = Number(await a.getAttribute('data-stars'))
        expect(v * 2).toBe(Math.round(v * 2))
        expect(v).toBeGreaterThanOrEqual(0.5)
        expect(v).toBeLessThanOrEqual(7)
        await expect(a).toHaveText(v.toFixed(1))
      }
    }
    expect(seen.size).toBe(50)
    const slots = page.locator('[data-testid^="card-slot-"]')
    expect(await slots.count()).toBeGreaterThan(0)
    for (const s of await slots.all()) {
      const level = Number(await s.getAttribute('data-level'))
      expect(level).toBeGreaterThanOrEqual(2)
      await expect(s.locator('polygon')).toHaveCount(1)
      await expect(s.locator(`polygon.role-shirt-${level}`)).toHaveCount(1)
    }
    await expect(page.locator('[data-testid^="card-slot-"] .role-shirt-4')).not.toHaveCount(0)
    await expect(page.getByTestId('card-positions')).not.toContainText(/\d/)
    await closeCard(page)
  })

  test('UI-012: a young clone\'s card shows each category\'s current value alone, with no range', async () => {
    await openSquad(page)
    const young = await byAge(page, 'min')
    expect(Number(await page.getByTestId(`pick-${(await young.getAttribute('data-testid'))!.replace('open-card-', '')}`).getAttribute('data-age'))).toBeLessThanOrEqual(21)
    await openCard(page, young)
    const radar = page.getByTestId('card-radar')
    await expect(radar.locator('polygon')).toHaveCount(5)   // the four rings and the current values
    for (const c of CATEGORIES) {
      const cat = page.getByTestId(`card-cat-${c}`)
      await expect(cat.locator('tspan')).toHaveCount(2)
      await expect(cat.locator('.radar-num')).toHaveText(Number(await cat.getAttribute('data-stars')).toFixed(1))
    }
    await closeCard(page)
  })

  test('UI-131: no card shows a stature, neither of the user\'s squad nor of another club', async () => {
    await openSquad(page)
    await openCard(page, cards(page).first())
    await expect(page.getByTestId('card-categories')).toBeVisible()
    await expect(page.getByTestId('dialog-card')).not.toContainText(/stature/i)
    await closeCard(page)
    await openOther(page)
    await expect(page.getByTestId('tab-squad')).toHaveCount(0)
    await openCard(page, rows(page).first())
    await expect(page.getByTestId('card-categories')).toBeVisible()
    await expect(page.getByTestId('dialog-card')).not.toContainText(/stature/i)
    await closeCard(page)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-144: the cards of the youngest and the oldest clones hold no stature and no range in their DOM, on every tab', async () => {
    await openSquad(page)
    for (const end of ['min', 'max'] as const) {
      await openCard(page, await byAge(page, end))
      const card = page.getByTestId('dialog-card')
      for (const tab of ['technical', 'seasons', 'contract'] as const) {
        await page.getByTestId(tab === 'technical' ? 'tab-attr-technical' : `tab-${tab}`).tap()
        const dom = await card.evaluate((e) => e.outerHTML)
        expect(dom).not.toMatch(/stature/i)
        expect(dom).not.toMatch(/\brange\b|projected|data-low|data-high/i)
        expect(dom).not.toMatch(/learned/i)
        // a value is one number, never two joined by a dash
        expect(await card.innerText()).not.toMatch(/\d\.\d\s*[–-]\s*\d\.\d/)
      }
      await expect(card.locator('svg.stars')).toHaveCount(0)
      await closeCard(page)
    }
  })

  test('UI-184: the card\'s header names the DNA\'s nation beside position and age, on one card line at 390 px and at 1200 × 790', async () => {
    const pack = JSON.parse(gunzipSync(readFileSync(PACK)).toString('utf8')) as { people: { dnaCode: string; nationality: string }[] }
    const check = async () => {
      const code = (await page.getByTestId('card-code').innerText()).split('-')[0]
      const nation = pack.people.find((p) => p.dnaCode === code)!.nationality
      const sub = page.getByTestId('card-sub')
      await expect(sub).toHaveAttribute('data-nation', nation)
      await expect(sub).toContainText(` · ${COUNTRY_NAMES[nation]} · age `)
      // the line stays inside the card, with no horizontal scroll
      const fit = await sub.evaluate((e) => ({ inside: e.getBoundingClientRect().right <= document.documentElement.clientWidth + 0.5, fits: e.scrollWidth <= e.clientWidth + 0.5 }))
      expect(fit).toEqual({ inside: true, fits: true })
    }
    await openSquad(page)
    for (const row of (await cards(page).all()).slice(0, 4)) { await openCard(page, row); await check(); await closeCard(page) }
    await page.setViewportSize({ width: 1200, height: 790 })
    try {
      await openCard(page, cards(page).first()); await check(); await closeCard(page)
    } finally { await page.setViewportSize({ width: 390, height: 844 }) }
  })

  test('UI-193: the card\'s header shows the clone\'s popularity as a number of stars from 0.5 to 7.0 over 7, on one line at 390 px and at 1200 × 790', async () => {
    const check = async () => {
      const pop = page.getByTestId('card-popularity')
      await expect(pop).toBeVisible()
      const stars = Number(await pop.getAttribute('data-stars'))
      expect(stars * 2).toBe(Math.round(stars * 2))
      expect(stars).toBeGreaterThanOrEqual(0.5)
      expect(stars).toBeLessThanOrEqual(7)
      await expect(pop).toHaveText(`${stars.toFixed(1)} / 7`)
      await expect(pop).toHaveAttribute('aria-label', fill(en['stars.label'], { stars: String(stars) }))
      await expect(page.getByText(en['card.popularity'], { exact: true })).toBeVisible()
      const fit = await pop.evaluate((e) => e.getBoundingClientRect().right <= document.documentElement.clientWidth + 0.5)
      expect(fit).toBe(true)
    }
    await openSquad(page)
    const seen = new Set<number>()
    for (const row of (await cards(page).all()).slice(0, 6)) {
      await openCard(page, row); await check()
      seen.add(Number(await page.getByTestId('card-popularity').getAttribute('data-stars')))
      await closeCard(page)
    }
    expect(seen.size).toBeGreaterThan(1)   // popularity differs from clone to clone
    await page.setViewportSize({ width: 1200, height: 790 })
    try {
      await openCard(page, cards(page).first()); await check(); await closeCard(page)
    } finally { await page.setViewportSize({ width: 390, height: 844 }) }
  })

  test('UI-132: the card\'s categories show the radar, with no sentence on the highest and lowest category, and hold no text of the legend\'s prose', async () => {
    const pack = JSON.parse(gunzipSync(readFileSync(PACK)).toString('utf8')) as {
      people: { id: number; dnaCode: string }[]; players: { person?: number; id: number; playingStyle: string | null; career: string | null }[]
    }
    await openSquad(page)
    for (const row of (await cards(page).all()).slice(0, 4)) {
      const id = (await row.getAttribute('data-testid'))!.replace('open-card-', '')
      const keeper = (await page.getByTestId(`pick-${id}`).getAttribute('data-role')) === 'P'
      await openCard(page, row)
      // the radar draws every visible category, and no sentence restates its longest and shortest axes
      for (const c of CATEGORIES.filter((x) => keeper || x !== 'goalkeeping')) await expect(page.getByTestId(`card-cat-${c}`)).toHaveAttribute('data-stars', /\d/)
      await expect(page.getByTestId('card-profile-text')).toHaveCount(0)
      const text = await page.getByTestId('card-categories').innerText()
      const code = (await page.getByTestId('card-code').innerText()).split('-')[0]
      const person = pack.people.find((p) => p.dnaCode === code)!
      const player = pack.players.find((p) => (p.person ?? p.id) === person.id)
      for (const prose of [player?.playingStyle, player?.career]) {
        if (!prose) continue
        for (const words of prose.match(/\S+(\s+\S+){3}/g) ?? []) expect(text).not.toContain(words)
      }
      await closeCard(page)
    }
  })

  test('UI-019: the card shows market value under the name, and its Contract tab the wage a season and the contract\'s last season and no market value', async () => {
    await openSquad(page)
    await openCard(page, cards(page).first())
    await expect(page.getByTestId('card-value-line').getByTestId('card-value')).toHaveText(/^\d+(\.\d)?[kM]$/)
    await cardTab(page, 'contract')
    await expect(page.getByTestId('card-contract').getByTestId('card-value')).toHaveCount(0)
    const k = async (id: string) => Number(await page.getByTestId(id).getAttribute('data-k'))
    // the engine pays a wage on each of the 38 matchdays (WM-83); the card shows it a season and no wage a matchday
    expect(await k('card-wage-season') % 38).toBe(0)
    expect(await k('card-wage-season')).toBeGreaterThanOrEqual(3 * 38)
    await expect(page.getByTestId('card-wage')).toContainText(en['money.a-season'])
    await expect(page.getByTestId('card-wage')).not.toContainText('matchday')
    await expect(page.getByTestId('card-until')).toHaveText(new RegExp(`^(30 )?${en['month.5']} \\d{4} · (season \\d+|expiring)$`))
    await expect(page.getByTestId('card-free')).toHaveCount(0)
    await closeCard(page)
  })

  test('UI-016: every interactive element on Squad and PlayerCard measures at least 44 × 44 px; a table head\'s number key on the phone at least 28 × 28 px, as the draft\'s, and the lineup head\'s Pos and Name keys too', async () => {
    // the lineup's lists are the draft's table, whose number keys on the phone are 2rem × 28 px (above WCAG 2.5.8's 24 px); the
    // lineup head's Pos and Name keys take a line of 28 px as well, so the head starts at the swap note
    const small = (p: Page) => p.locator('button, select, a[href], input, [role="button"]').evaluateAll((els) => els
      .filter((e) => (e as HTMLElement).getClientRects().length > 0)
      .map((e) => ({ id: e.getAttribute('data-testid') ?? e.tagName, r: e.getBoundingClientRect(), key: e.matches('.dt-head .dt-sort:not(.dt-sort-left), .lineup-list .dt-head .dt-sort-left') }))
      .filter(({ r, key }) => (key ? r.width < 28 || r.height < 28 : r.width < 44 || r.height < 44)).map(({ id, r }) => `${id} ${Math.round(r.width)}×${Math.round(r.height)}`))
    await openSquad(page)
    expect(await small(page)).toEqual([])
    await openCard(page, cards(page).first())
    expect(await small(page)).toEqual([])
    await closeCard(page)
  })

  test('UI-140: the card opens over the Squad, which keeps its filter; a tap outside, Escape and the system Back each close it', async () => {
    await openOther(page)
    await page.getByTestId('btn-role-M').tap()
    await expect(page.getByTestId('squad-list')).toHaveAttribute('data-role', 'M')
    const backdrop = page.getByTestId('card-backdrop')
    for (const close of ['outside', 'escape', 'back'] as const) {
      await openCard(page, rows(page).first())
      await expect(page.getByTestId('screen-squad')).toBeAttached()
      await expect(page.locator('[data-screen-root]')).toHaveAttribute('inert', '')
      if (close === 'outside') await backdrop.tap({ position: { x: 20, y: 10 } })
      else if (close === 'escape') await page.keyboard.press('Escape')
      else await page.goBack()
      await expect(page.getByTestId('dialog-card')).toHaveCount(0)
      await expect(page.getByTestId('squad-list')).toHaveAttribute('data-role', 'M')
      await expect(page.locator('[data-screen-root]')).not.toHaveAttribute('inert', '')
    }
    await page.getByTestId('btn-role-all').tap()
  })

  test('UI-141: the squad rows and the card show every star value as a number, with no star symbol anywhere', async () => {
    for (const own of [true, false]) {
      if (own) await openSquad(page); else await openOther(page)
      const list = page.getByTestId(own ? 'lineup-list' : 'squad-list')
      await expect(list.locator('svg.stars, .star-lit')).toHaveCount(0)
      await expect(list).not.toContainText(/[★⯪☆]/)
      for (const c of await list.locator('[data-testid^="row-cat-"]').all()) {
        await expect(c).toHaveText(Number(await c.getAttribute('data-stars')).toFixed(1))
      }
    }
    await openSquad(page)
    await openCard(page, cards(page).first())
    const card = page.getByTestId('dialog-card')
    await expect(card.locator('svg.stars')).toHaveCount(0)
    await expect(card).not.toContainText(/[★⯪☆]/)
    await closeCard(page)
  })

  test('UI-142: every money value on the Squad and the card carries the credits glyph, and no text names Cr', async () => {
    await openOther(page)
    const check = async (scope: Locator) => {
      const sums = scope.locator('.money')
      await expect(sums.first()).toBeVisible()
      for (const m of await sums.all()) await expect(m.locator('svg.credits polygon')).toHaveCount(2)
      await expect(scope).not.toContainText(/\bCr\b/)
    }
    await check(page.getByTestId('squad-list'))
    await openSquad(page)
    await openCard(page, cards(page).first())
    await cardTab(page, 'contract')
    await check(page.getByTestId('card-contract'))
    await closeCard(page)
  })

  test('UI-143: the card\'s table holds the current season first with its year, each past season under it and the career in the foot', async () => {
    await openSquad(page)
    await openCard(page, cards(page).first())
    await cardTab(page, 'seasons')
    const table = page.getByTestId('card-stats').locator('table')
    await expect(table.locator('tbody tr').first()).toHaveAttribute('data-testid', 'card-season')
    await expect(table.locator('tbody tr').first().locator('th')).toHaveText(/^\d{4}–\d{2}$/)
    const past = await table.locator('tbody tr[data-testid^="card-past-"]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-testid')!.slice(10))))
    expect(past).toEqual([...past].sort((a, b) => b - a))
    await expect(table.locator('tfoot th')).toHaveText(en['card.career'])
    await closeCard(page)
  })

  test('UI-018: the card shows the season\'s starts, goals, average and results and the career figures; a dash before the first start', async () => {
    test.setTimeout(240_000)
    await openSquad(page)
    await openCard(page, cards(page).first())
    await cardTab(page, 'seasons')
    await expect(page.getByTestId('card-season-starts')).toHaveText('0')
    await expect(page.getByTestId('card-season-average')).toHaveText(en['card.no-rating'])
    await expect(page.getByTestId('card-season').locator('th')).toHaveText('7863–64')
    await closeCard(page)
    await page.getByTestId('tab-home').tap()
    await playMatchdays(page, 3)
    await openSquad(page)
    let found = false
    for (const row of await cards(page).all()) {
      await openCard(page, row)
      await cardTab(page, 'seasons')
      const starts = Number(await page.getByTestId('card-season-starts').innerText())
      if (starts > 0) {
        await expect(page.getByTestId('card-season-average')).toHaveText(/^\d\.\d$/)
        await expect(page.getByTestId('card-season-goals')).toHaveText(/^\d+$/)
        const [w, d, l] = await Promise.all(['won', 'drawn', 'lost'].map(async (r) => Number(await page.getByTestId(`card-season-${r}`).innerText())))
        expect(w + d + l).toBe(starts)
        expect(Number(await page.getByTestId('card-career-starts').innerText())).toBeGreaterThanOrEqual(starts)
        await expect(page.getByTestId('card-career-goals')).toHaveText(/^\d+$/)
        found = true
      }
      await closeCard(page)
      if (found) break
    }
    expect(found, 'a clone of the squad started a match').toBe(true)
  })

  test('UI-014: an injured clone shows an icon and the injury text, not colour alone', async () => {
    test.setTimeout(240_000)
    await openSquad(page)
    const list = page.getByTestId('lineup-list')
    let tag = list.getByTestId('injury-tag').first()
    // the squad may be fit at the window; matchdays are played until a clone of it is injured
    for (let i = 0; i < 12 && !(await tag.isVisible()); i++) {
      await page.getByTestId('tab-home').tap()
      await playMatchdays(page, 1)
      await openSquad(page)
      tag = list.getByTestId('injury-tag').first()
    }
    await expect(tag).toBeVisible()
    await expect(tag.locator('svg polygon')).toHaveCount(1)
    await expect(tag).toHaveText(/^Injured, out \d+ matchdays?$/)
    await openCard(page, list.locator('li').filter({ has: page.getByTestId('injury-tag') }).first().getByTestId(/^open-card-/))
    await expect(page.getByTestId('dialog-card').getByTestId('injury-tag')).toHaveText(/^Injured, out \d+ matchdays?$/)
    await closeCard(page)
  })

  test('UI-3085: an injured clone\'s card shows his injury on the Condition line in place of the condition bar, at 360×780 and 1200×673', async () => {
    await openSquad(page)
    const injured = page.getByTestId('lineup-list').locator('li').filter({ has: page.getByTestId('injury-tag') }).first()
    await expect(injured).toHaveCount(1)
    await injured.getByTestId(/^open-card-/).tap()
    const card = page.getByTestId('dialog-card')
    await expect(card).toBeVisible()
    await expect(card).toHaveAttribute('data-current', 'true')
    try {
      for (const size of [{ width: 360, height: 780 }, { width: 1200, height: 673 }]) {
        await page.setViewportSize(size)
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
        const condition = card.getByTestId('card-condition')
        await expect(condition).toHaveCount(1)
        const tag = condition.getByTestId('injury-tag')
        await expect(tag).toHaveCount(1)
        await expect(tag).toHaveText(/^Injured, out \d+ matchdays?$/)
        await expect(condition.getByTestId('condition')).toHaveCount(0)
        await expect(card.getByTestId('condition')).toHaveCount(0)
        await tag.scrollIntoViewIfNeeded()
        const inside = await card.evaluate((dialog) => {
          const t = dialog.querySelector<HTMLElement>('[data-testid="injury-tag"]')
          if (!t) return false
          const a = dialog.getBoundingClientRect(), b = t.getBoundingClientRect()
          return b.left >= a.left - 0.5 && b.top >= a.top - 0.5 && b.right <= a.right + 0.5 && b.bottom <= a.bottom + 0.5
        })
        expect(inside, 'the injury tag lies inside the card').toBe(true)
        if (process.env.G286J_SHOTS) await page.screenshot({ path: `${process.env.G286J_SHOTS}/card-injured-${size.width}.png` })
      }
    } finally {
      if (await page.getByTestId('dialog-card').count() > 0) await closeCard(page)
      await page.setViewportSize({ width: 390, height: 844 })
    }
  })

  test('UI-130: the name switch turns every clone name into the DNA\'s name and prime year once its scramble settles, with no worker request, and survives a reload', async () => {
    await openOther(page)
    const names = () => rows(page).getByTestId('row-name').allInnerTexts()
    const clone = await names()
    expect(clone.every((n) => /^\S.* [A-Z]{3,4}-\d+$/.test(n))).toBe(true)
    // another club's cards are read in the background once its list is drawn (the list is the opponent's)
    await quiet(page)
    const sent = await posts(page)
    await flipNames(page)
    const dna = await names()
    expect(dna.every((n) => /’\d\d$/.test(n))).toBe(true)
    expect(dna).not.toEqual(clone)
    await openCard(page, rows(page).first())
    await expect(page.getByTestId('card-name')).toHaveText(/’\d\d$/)
    expect(await posts(page)).toBe(sent)
    page.once('dialog', (d) => void d.accept()) // the leave dialog
    await page.reload()
    await bootReady(page)
    await toHome(page, SEED)
    await openOther(page)
    expect((await names()).every((n) => /’\d\d$/.test(n))).toBe(true)
    await flipNames(page)
  })

  test('UI-871: on Squad at 360×780 a pitch clone tapped names every other selectable row\'s level for his slot in the card\'s four words; tapping him again clears the words; no sideways scroll at 360×780 or 1200×673', async () => {
    test.setTimeout(120_000)
    const wordOf: Record<string, string> = { '4': en['lineup.fit.4'], '3': en['lineup.fit.3'], '2': en['lineup.fit.2'], '1': en['lineup.fit.1'] }
    const words = Object.values(wordOf)
    const selectable = '[data-section="starter"] [data-testid^="pick-"], [data-section="bench"] [data-testid^="pick-"], [data-section="stands"] [data-testid^="pick-"], [data-section="academy"] [data-testid^="pick-"]'
    await page.setViewportSize({ width: 360, height: 780 })
    try {
      await openSquad(page)
      const chosen = page.locator('[data-section="starter"] [data-testid^="pick-"]').first()
      const id = (await chosen.getAttribute('data-clone'))!
      await chosen.tap()
      await expect(page.getByTestId(`pick-${id}`)).toHaveAttribute('aria-pressed', 'true')
      const slot = await page.locator(`.pitch-slot[data-clone="${id}"]`).getAttribute('data-slot')
      expect(slot).toBeTruthy()
      const ids = await page.locator(selectable).evaluateAll((els) => els.map((e) => e.getAttribute('data-clone')!))
      const others = ids.filter((x) => x !== id)
      expect(others.length).toBeGreaterThan(0)
      for (const other of others) {
        const fit = page.getByTestId(`pick-${other}`).getByTestId('row-fit')
        await expect(fit, `row-fit of ${other} for slot ${slot}`).toHaveCount(1)
        const level = (await fit.getAttribute('data-level'))!
        const word = await fit.innerText()
        expect(Object.keys(wordOf)).toContain(level)
        expect(words).toContain(word)
        expect(word, `word of ${other} at level ${level}`).toBe(wordOf[level])
      }
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      await page.getByTestId(`pick-${id}`).tap()
      await expect(page.getByTestId(`pick-${id}`)).toHaveAttribute('aria-pressed', 'false')
      await expect(page.getByTestId('row-fit')).toHaveCount(0)
      await page.setViewportSize({ width: 1200, height: 673 })
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    } finally {
      await page.setViewportSize({ width: 390, height: 844 })
    }
  })

})

test('UI-013: a pack name <img src=x onerror=alert(1)> renders as literal text (T5)', async ({ page: p }) => {
  test.setTimeout(180_000)
  const pack = JSON.parse(gunzipSync(readFileSync(PACK)).toString('utf8')) as { people: { knownAs: string }[] }
  for (const person of pack.people) person.knownAs = HOSTILE
  const body = JSON.stringify(pack)
  await p.route('**/data/runtime-pack.json.gz', (route) => route.fulfill({ status: 200, contentType: 'application/octet-stream', body }))
  let dialogs = 0
  p.on('dialog', (d) => { dialogs++; void d.dismiss() })
  await toHome(p, SEED)
  await openOther(p)
  await p.getByTestId('btn-name-switch').tap()
  await expect(rows(p).first().getByTestId('row-name')).toContainText(HOSTILE)
  await openCard(p, rows(p).first())
  await expect(p.getByTestId('card-name')).toContainText(HOSTILE)
  expect(await p.locator('img[src="x"]').count()).toBe(0)
  expect(dialogs).toBe(0)
})

test.describe(() => {
  test.describe.configure({ retries: 2 })
  test('P6: the Squad tab, a filter, a row\'s card and Back answer within 100 ms and show within 200 ms at 4× CPU throttling', async ({ page: p }, info) => {
    await toHome(p, SEED)
    await openSquad(p)
    await p.getByTestId('tab-home').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
    await p.waitForTimeout(2000)   // the squad's cards are read in the background while the user reads the Home
    await throttle(p)
    const timings: Timing[] = []
    // a user's taps come a moment apart: each waits for the screen the tap before it drew to settle
    const tap = async (name: string, target: Locator, ready: string) => { await p.waitForTimeout(500); timings.push(await measureTap(p, info, name, target, ready)) }
    // the user's Squad is the lineup, the pitch drawn at once; the filters are another club's list's
    await tap('Home → Squad', p.getByTestId('tab-squad'), '[data-testid="slot-10"][data-clone]')
    await expect(cards(p).first()).toBeVisible()
    await tap('Squad → card', cards(p).first(), '[data-testid="card-categories"]')
    await tap('card → Squad', p.getByTestId('btn-card-close'), '[data-screen-root]:not([inert]) [data-testid^="open-card-"]')
    await tap('Squad → Home', p.getByTestId('tab-home'), '[data-testid="home-facts"]')
    await throttle(p, 1)
    await openOther(p)
    await p.waitForTimeout(1000)
    await throttle(p)
    await tap('filter MID', p.getByTestId('btn-role-M'), '[data-testid="squad-list"][data-role="M"]')
    await tap('filter all', p.getByTestId('btn-role-all'), '[data-testid="squad-list"][data-role="all"]')
    await throttle(p, 1)
    console.log(timings.map((t) => `${t.name}: ${t.response} ms / ${t.ready} ms`).join('\n'))
    for (const t of timings) expectWithinP6(t)
  })
})

test.describe(() => {
  test.describe.configure({ retries: 2 })
  test('P6: at the MatePad\'s landscape width a row\'s card, a tab and its close answer within 100 ms and show within 200 ms at 4× CPU throttling', async ({ browser: b }, info) => {
    const ctx = await newChosenContext(b, { viewport: { width: 1400, height: 900 }, hasTouch: true, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    const p = await ctx.newPage()
    await toHome(p, SEED)
    await openSquad(p)
    await p.waitForTimeout(2000)   // the squad's cards are read in the background
    await expect(p.locator('.card-cols')).toHaveCount(0)
    await throttle(p)
    const timings: Timing[] = []
    const tap = async (name: string, target: Locator, ready: string) => { await p.waitForTimeout(500); timings.push(await measureTap(p, info, name, target, ready)) }
    await tap('Squad → card', cards(p).first(), '[data-testid="card-categories"]')
    await tap('card tab', p.getByTestId('tab-attr-mental'), '#card-attr-panel[data-category="mental"]')
    await tap('seasons tab', p.getByTestId('tab-seasons'), '[data-testid="card-stats"]')
    await tap('card → Squad', p.getByTestId('btn-card-close'), '[data-screen-root]:not([inert]) [data-testid^="open-card-"]')
    await throttle(p, 1)
    // the two columns side by side
    await openCard(p, cards(p).first())
    await expect(p.locator('.card-col')).toHaveCount(2)
    const cols = await p.locator('.card-col').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left))
    expect(cols.length).toBe(2)
    expect(cols[1]).toBeGreaterThan(cols[0] + 300)
    console.log(timings.map((t) => `${t.name}: ${t.response} ms / ${t.ready} ms`).join('\n'))
    for (const t of timings) expectWithinP6(t)
    await ctx.close()
  })
})
