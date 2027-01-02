// the game's phone UX (specs/game-ui-phone-ux.tsv): UI-2780 the decisions block first on Home at the phone and beside page 100 at
// the MatePad in landscape; UI-2784 a decision card's label and figure pairs two to a row and Wage budget free after red when negative;
// UI-2781 the sixth tab held by the decisions, with a line and key that brings them into view; UI-2782 the line of what a
// decision's answer did, gone after a few seconds or the next command; UI-2783 Simulate to… End of the window with talks off and
// its stop line gone once every decision is answered; UI-2787 Statistics in the pitch's place and Commentary back; UI-2788 End reading Skip to… and
// its sheet, Zones toggling its pressed state and text, the keys' band whole at both sizes in and out of full screen; UI-2789 the
// clock reading "…" from the tap of To full time until full time, never a minute before the end; UI-2786 the summary's scorer
// minutes and each goal and card row's club named as the head writes it. Seed e2e-1 at the phone, the first coach and the suggested
// club. `G278_SHOTS=<folder>` saves the named screenshots there.
import { expect, test, type BrowserContext, type Frame, type Page } from '@playwright/test'

import { t } from '../src/i18n/t.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { answerDecisions, goKey, homeOnSeed, homeSettled, lineupAutoPick, nextWindowDay, setSimulateSwitches, watchMatchday } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-2'   // e2e-1 before: no bid waits on its day 3 now
const FRAME = '[data-testid="match-frame"]'
const SHOTS = process.env.G278_SHOTS

const shot = async (page: Page, name: string): Promise<void> => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

const onPage = (page: Page) => page.frameLocator(FRAME)
async function pitch(page: Page): Promise<Frame> {
  const frame = await (await page.locator(FRAME).elementHandle())?.contentFrame()
  if (!frame) throw new Error('no match frame')
  return frame
}
const isFull = (frame: Frame) => frame.evaluate(() => document.body.classList.contains('full'))

/** A box on the screen. */
interface Box { left: number; top: number; right: number; bottom: number }
const overlaps = (a: Box, b: Box) => a.left < b.right - .5 && a.right > b.left + .5 && a.top < b.bottom - .5 && a.bottom > b.top + .5
const inside = (a: Box, b: Box) => a.left >= b.left - .5 && a.right <= b.right + .5 && a.top >= b.top - .5 && a.bottom <= b.bottom + .5

/** Home on to the matchday next to play, its lineup hold handled as match-end's toMatchday does. */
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

/** UI-2787: Statistics stands in the pitch's place, every statistic row inside the panel and nothing scrolling in it. */
async function expectStats(frame: Frame, minHeight: number): Promise<void> {
  const g = await frame.evaluate(() => {
    const box = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
    const pw = document.getElementById('pw')!, stat = document.getElementById('statBox')!, list = document.getElementById('statList')
    const pr = pw.getBoundingClientRect(), sr = stat.getBoundingClientRect(), scs = getComputedStyle(stat)
    return {
      pwDisplay: getComputedStyle(pw).display, pwHeight: pr.height,
      statHidden: (stat as HTMLElement).hidden || scs.display === 'none' || scs.visibility === 'hidden' || sr.width === 0 || sr.height === 0,
      statScroll: stat.scrollHeight, statClient: stat.clientHeight,
      stat: box(stat), height: sr.height,
      rows: [...(list?.querySelectorAll('.l') ?? [])].map((e) => box(e)),
    }
  })
  expect(g.pwDisplay === 'none' || g.pwHeight === 0, '#pw is not drawn').toBe(true)
  expect(g.statHidden, '#statBox is visible').toBe(false)
  expect(g.statScroll, 'nothing scrolls inside #statBox').toBeLessThanOrEqual(g.statClient + 1)
  expect(g.rows.length, 'the statistics rows are drawn').toBeGreaterThan(0)
  expect(g.height, '#statBox is tall enough').toBeGreaterThanOrEqual(minHeight)
  for (const r of g.rows) expect(inside(r, g.stat), 'every statistic row lies inside #statBox').toBe(true)
}

/** UI-2787: Commentary brings the pitch back at its height and hides the statistics panel. */
async function expectCommentary(frame: Frame): Promise<void> {
  const g = await frame.evaluate(() => {
    const pw = document.getElementById('pw')!, cv = document.getElementById('cv')!, stat = document.getElementById('statBox')!
    const cs = getComputedStyle(pw), pr = pw.getBoundingClientRect(), cr = cv.getBoundingClientRect(), scs = getComputedStyle(stat), sr = stat.getBoundingClientRect()
    return {
      pwShown: cs.display !== 'none' && cs.visibility !== 'hidden' && pr.height > 0,
      cvHeight: cr.height,
      statHidden: (stat as HTMLElement).hidden || scs.display === 'none' || scs.visibility === 'hidden' || sr.height === 0,
    }
  })
  expect(g.pwShown, '#pw is drawn').toBe(true)
  expect(g.cvHeight, '#cv is tall enough').toBeGreaterThanOrEqual(300)
  expect(g.statHidden, '#statBox is hidden').toBe(true)
}

/** UI-2788: every visible key of the keys' band is whole, inside the viewport, and clear of every other key. */
async function expectKeysFit(page: Page, frame: Frame, at: string): Promise<void> {
  await expect.poll(() => frame.evaluate(() => innerWidth)).toBe(page.viewportSize()!.width)
  await page.waitForTimeout(400)
  const g = await frame.evaluate(() => {
    const box = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
    return {
      w: innerWidth, h: innerHeight,
      keys: [...document.querySelectorAll<HTMLElement>('.ctl button')].filter((e) => e.offsetParent !== null)
        .map((e) => ({ id: e.id || e.getAttribute('data-v') || e.textContent || e.tagName, box: box(e), cut: e.scrollWidth > e.clientWidth + 1 })),
    }
  })
  const view = { left: 0, top: 0, right: g.w, bottom: g.h }
  expect(g.keys.length, `${at}: keys are drawn`).toBeGreaterThan(0)
  for (const k of g.keys) {
    expect(k.cut, `${at}: ${k.id}'s text whole`).toBe(false)
    expect(inside(k.box, view), `${at}: ${k.id} inside the viewport`).toBe(true)
  }
  for (let i = 0; i < g.keys.length; i++) for (let j = i + 1; j < g.keys.length; j++) {
    expect(overlaps(g.keys[i].box, g.keys[j].box), `${at}: ${g.keys[i].id} clear of ${g.keys[j].id}`).toBe(false)
  }
}

/** UI-2786: the summary's scorer minutes and the club of every goal and card row. Returns the number of goal rows. */
async function expectSummary(page: Page, at: string): Promise<number> {
  const res = await page.evaluate(() => {
    const out: string[] = []
    const own = document.querySelector('[data-testid="result-own"]')
    if (!own) return { out: ['no result-own'], goals: 0 }
    const home = own.getAttribute('data-home')!, away = own.getAttribute('data-away')!
    const homeName = document.querySelector('[data-testid="result-own"] .summary-head > span:nth-child(1)')?.textContent ?? ''
    const awayName = document.querySelector('[data-testid="result-own"] .summary-head > span:nth-child(3)')?.textContent ?? ''
    const goalRows = [...document.querySelectorAll('[data-testid="goal-row"]')]
    const labelOf = (r: Element) => {
      const m = Number(r.getAttribute('data-minute')), p = Number(r.getAttribute('data-plus') ?? '0')
      return `${m}${p > 0 ? `+${p}` : ''}'`
    }
    const expectedFor = (side: 'home' | 'away') => {
      const club = side === 'home' ? home : away
      return goalRows.filter((r) => r.getAttribute('data-club') === club).map(labelOf).sort()
    }
    for (const side of ['home', 'away'] as const) {
      const list = document.querySelector(`[data-testid="scorers-${side}"]`)
      if (!list) { out.push(`no scorers-${side}`); continue }
      const listed: string[] = []
      for (const li of list.querySelectorAll('[data-testid="scorer"]')) {
        const mins = li.querySelector('[data-testid="scorer-minutes"]')
        if (!mins) { out.push(`scorer without scorer-minutes in ${side}`); continue }
        const text = mins.textContent ?? ''
        if (!/^\d+(\+\d+)?'(, \d+(\+\d+)?')*$/.test(text)) out.push(`bad scorer minutes "${text}"`)
        const parts = text.split(', ')
        if (parts.length !== Number(li.getAttribute('data-goals'))) out.push(`${side}: ${parts.length} minutes for ${li.getAttribute('data-goals')} goals`)
        listed.push(...parts)
      }
      const expected = expectedFor(side)
      if (JSON.stringify([...listed].sort()) !== JSON.stringify(expected)) {
        out.push(`${side}: listed minutes ${JSON.stringify([...listed].sort())} vs goal rows ${JSON.stringify(expected)}`)
      }
    }
    for (const row of document.querySelectorAll('[data-testid="goal-row"], [data-testid="card-row"]')) {
      const club = row.getAttribute('data-club')
      const clubEl = row.querySelector('[data-testid="summary-club"]')
      if (!clubEl) { out.push(`${row.getAttribute('data-testid')} without summary-club`); continue }
      const name = club === home ? homeName : club === away ? awayName : null
      if (name === null) { out.push(`${row.getAttribute('data-testid')} club ${club} is neither home nor away`); continue }
      if (clubEl.textContent !== name) out.push(`${row.getAttribute('data-testid')} club "${clubEl.textContent}" vs head "${name}"`)
      if (/^[A-Z]{3}$/.test((clubEl.textContent ?? '').trim())) out.push(`${row.getAttribute('data-testid')} club is a three-letter code: ${clubEl.textContent}`)
      if (clubEl.querySelectorAll('svg.kit-chip').length !== 1) out.push(`${row.getAttribute('data-testid')} has ${clubEl.querySelectorAll('svg.kit-chip').length} kit-chips`)
    }
    return { out, goals: goalRows.length }
  })
  expect(res.out, `${at}: summary checks`).toEqual([])
  return res.goals
}

test.describe.serial('the game\'s phone UX', () => {
  let ctx: BrowserContext, page: Page
  let n = 0
  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(400_000)
    ctx = await newChosenContext(browser, { ...PHONE, baseURL })
    page = await ctx.newPage()
    await homeOnSeed(page, SEED)
    await homeSettled(page, 60_000)
    await nextWindowDay(page)
    await expect(page.getByTestId('home-phase')).toContainText('2 of', { timeout: 60_000 })
    await homeSettled(page, 60_000)
    await nextWindowDay(page)
    await expect(page.getByTestId('home-phase')).toContainText('3 of', { timeout: 60_000 })
    // bids the user leaves unanswered lapse the next day, so the count on day 3 is one or more
    await expect(page.getByTestId('btn-decisions-waiting')).toHaveAttribute('data-count', /^[1-9]\d*$/, { timeout: 60_000 })
    n = Number(await page.getByTestId('btn-decisions-waiting').getAttribute('data-count'))
  })
  test.afterAll(async () => { await ctx?.close() })

  test('UI-2780: the decisions block stands above page 100 at the phone and beside it at the MatePad in landscape, the news and the facts still on the page', async () => {
    test.setTimeout(60_000)
    await page.setViewportSize(PHONE.viewport)
    await page.evaluate(() => window.scrollTo(0, 0))
    const phone = await page.evaluate(() => {
      const box = (s: string) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
      return { decisions: box('[data-testid="decisions-block"]'), news: box('[data-testid="home-news"]'), vh: innerHeight }
    })
    expect(phone.decisions, 'decisions-block is on the page').not.toBeNull()
    expect(phone.news, 'home-news is on the page').not.toBeNull()
    expect(phone.decisions!.top, 'the decisions block stands above page 100').toBeLessThan(phone.news!.top)
    expect(phone.decisions!.top, 'the decisions block is inside the viewport').toBeGreaterThanOrEqual(0)
    expect(phone.decisions!.top).toBeLessThan(phone.vh)
    await expect(page.getByTestId('home-news')).toBeAttached()
    await expect(page.getByTestId('home-facts')).toBeAttached()
    await shot(page, 'home-decisions')
    await page.setViewportSize(MATEPAD_LANDSCAPE.viewport)
    await page.waitForTimeout(400)
    await page.evaluate(() => window.scrollTo(0, 0))
    const land = await page.evaluate(() => {
      const box = (s: string) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
      return { decisions: box('[data-testid="decisions-block"]'), news: box('[data-testid="home-news"]'), side: box('[data-testid="home-side"]') }
    })
    expect(land.decisions!.top, 'the decisions block top is in the first screen').toBeLessThan(673)
    expect(land.decisions!.left, 'the decisions block is in the column beside page 100').toBeGreaterThanOrEqual(land.news!.right - 1)
    expect(land.decisions!.top, 'the decisions block leads the side column').toBeLessThanOrEqual(land.side!.top + 1)
    await shot(page, 'home-decisions-landscape')
    await page.setViewportSize(PHONE.viewport)
  })

  test('UI-2784: a decision card\'s label and figure pairs stand two to a row, and Wage budget free after is red when negative', async () => {
    test.setTimeout(60_000)
    const cards = page.locator('[data-testid="decision"][data-side="seller"]')
    await expect.poll(() => cards.count()).toBeGreaterThanOrEqual(1)
    const sizes = [
      { width: 345, height: 780 },
      { width: 360, height: 780 },
      MATEPAD_LANDSCAPE.viewport,
    ]
    for (const size of sizes) {
      await page.setViewportSize(size)
      await page.waitForTimeout(400)
      const bad = await page.evaluate((afterLabel) => {
        const out: string[] = []
        for (const d of document.querySelectorAll('[data-testid="decision"][data-side="seller"]')) {
          for (const dl of d.querySelectorAll('dl.deal-money')) {
            const cells = [...dl.querySelectorAll(':scope > div')]
            for (let k = 0; k + 1 < cells.length; k += 2) {
              const a = cells[k].getBoundingClientRect().top, b = cells[k + 1].getBoundingClientRect().top
              if (Math.abs(a - b) > 1) out.push(`pair ${k}: ${a} vs ${b}`)
            }
          }
          const after = d.querySelector<HTMLElement>('[data-testid="deal-wage-room-after"]')
          if (!after) { out.push('no deal-wage-room-after'); continue }
          const dt = after.previousElementSibling
          if (!dt || dt.textContent?.trim() !== afterLabel) out.push(`dt "${dt?.textContent}"`)
          const raw = after.dataset.k
          const k = raw === undefined ? NaN : Number(raw)
          if (!Number.isInteger(k)) out.push(`data-k "${raw}" is not an integer`)
          if (after.classList.contains('text-danger') !== (k < 0)) out.push(`danger class with data-k ${raw}: "${after.className}"`)
        }
        return out
      }, t('deal.wage-room-after'))
      expect(bad, `at ${size.width}×${size.height}`).toEqual([])
      if (SHOTS) await cards.first().screenshot({ path: `${SHOTS}/decision-card-${size.width}.png` })
    }
    await page.setViewportSize(PHONE.viewport)
  })

  test('UI-2781: the sixth tab is held by the decisions, a line says so with a key that brings the decisions block into view', async () => {
    test.setTimeout(60_000)
    await page.getByTestId('tab-continue').tap()
    await expect(page.getByTestId('home-phase')).toContainText('3 of')
    await expect(page.getByTestId('decisions-block')).toBeFocused()
    const held = page.getByTestId('home-held')
    await expect(held).toBeVisible()
    const first = page.locator('[data-testid="decision"]').first()
    const named = n === 1 && (await first.getAttribute('data-kind')) === 'negotiation-reply' ? first.getByTestId('btn-decision-card') : null
    const expectedHeld = named && await named.count()
      ? t('home.waiting-talks', { name: (await named.innerText()).trim() })
      : t('home.held', { count: n })
    await expect(held).toContainText(expectedHeld)
    const show = held.getByTestId('btn-held-show')
    await expect(show).toHaveText('Show decisions')
    const phone = await page.evaluate(() => {
      const box = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
      const h = document.querySelector('[data-testid="home-held"]')!, s = h.querySelector('[data-testid="btn-held-show"]') as HTMLElement, tab = document.querySelector('[data-testid="tab-continue"]')!
      return { vw: innerWidth, vh: innerHeight, held: box(h), show: box(s), tab: box(tab), cut: s.scrollWidth > s.clientWidth + 1 }
    })
    expect(inside(phone.held, { left: 0, top: 0, right: phone.vw, bottom: phone.vh }), 'the line is inside the viewport').toBe(true)
    expect(phone.held.bottom, 'the line sits above the tabs').toBeLessThanOrEqual(phone.tab.top + 1)
    expect(phone.cut, 'the key\'s text is whole').toBe(false)
    await shot(page, 'home-held')
    await page.evaluate(() => window.scrollTo(0, document.scrollingElement!.scrollHeight))
    await show.tap()
    await expect(page.getByTestId('decisions-block')).toBeFocused()
    await expect(page.getByTestId('decisions-block')).toBeInViewport()
    await page.setViewportSize(MATEPAD_LANDSCAPE.viewport)
    await page.waitForTimeout(400)
    const land = await page.evaluate(() => {
      const box = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
      const h = document.querySelector('[data-testid="home-held"]')!, s = h.querySelector('[data-testid="btn-held-show"]') as HTMLElement
      return { vw: innerWidth, vh: innerHeight, held: box(h), show: box(s), cut: s.scrollWidth > s.clientWidth + 1 }
    })
    const view = { left: 0, top: 0, right: land.vw, bottom: land.vh }
    expect(inside(land.held, view), 'the line is inside the landscape viewport').toBe(true)
    expect(inside(land.show, view), 'the key is inside the landscape viewport').toBe(true)
    expect(land.cut, 'the key\'s text is whole at the MatePad').toBe(false)
    await shot(page, 'home-held-landscape')
    await page.setViewportSize(PHONE.viewport)
  })

  test('UI-2782: answering a decision leaves a line of what it did for a few seconds or until the next command', async () => {
    test.setTimeout(60_000)
    const decisions = page.locator('[data-testid="decision"]')
    await expect(decisions).toHaveCount(n)
    // the lower card answered first: its line stands above the card left, and still whole on screen
    await decisions.last().locator('[data-testid^="btn-walk-away-"]').first().tap()
    const done = page.getByTestId('decision-done')
    await expect(done).toBeVisible()
    await expect(done).toContainText(/^(You declined .+'s offer for .+|You ended the talks with .+)$/)
    await expect(page.getByTestId('home-held')).toHaveCount(0)
    await expect(decisions).toHaveCount(n - 1)
    await expect(done, 'the line is whole on screen').toBeInViewport({ ratio: 1 })
    await shot(page, 'decision-done')
    await page.waitForTimeout(3000)
    await expect(done).toBeVisible()
    await expect(done).toHaveCount(0, { timeout: 6000 })
  })

  test('UI-2783: Simulate to… End of the window with talks off stops on the next decision, and its stop line goes once every decision is answered', async () => {
    test.setTimeout(400_000)
    await homeSettled(page, 60_000)
    await page.getByTestId('btn-simulate').tap()
    await setSimulateSwitches(page, { talks: false })
    await page.getByTestId('btn-simulate-window-end').tap()
    const stop = page.getByTestId('simulate-stop')
    await expect(stop).toBeVisible({ timeout: 300_000 })
    await expect(stop).toHaveAttribute('data-reason', 'decision')
    await expect(stop).toContainText(t('home.stopped.decision'))
    await answerDecisions(page)
    await expect(stop).toHaveCount(0, { timeout: 10_000 })
    await expect(page.getByTestId('btn-decisions-waiting')).toHaveCount(0)
  })

  test('UI-2787: Statistics stands in the pitch\'s place with every statistic row inside its panel, and Commentary brings the pitch back', async () => {
    test.setTimeout(300_000)
    await toMatchday(page)
    await watchMatchday(page)
    const frame = await pitch(page)
    await expect.poll(() => frame.evaluate('!!T && T.built > 1 && playing'), { timeout: 60_000 }).toBe(true)
    // Pause before the half-time stop: UI-2788 still needs the first half's choices, and this test is about the layout.
    await onPage(page).locator('#play').tap()
    await expect.poll(() => frame.evaluate('playing')).toBe(false)
    await onPage(page).getByTestId('tab-stats').tap()
    const phoneStatsAll = onPage(page).getByTestId('btn-stats-all')
    if (await phoneStatsAll.isVisible()) { await phoneStatsAll.tap(); await page.waitForTimeout(300) }
    await page.waitForTimeout(500)
    await expectStats(frame, 300)
    if (await phoneStatsAll.isVisible() && (await phoneStatsAll.textContent())?.trim() === 'Fewer statistics') await phoneStatsAll.tap()
    await shot(page, 'live-stats')
    await onPage(page).getByTestId('tab-commentary').tap()
    await expectCommentary(frame)
    await page.setViewportSize(MATEPAD_LANDSCAPE.viewport)
    await page.waitForTimeout(400)
    await onPage(page).getByTestId('tab-stats').tap()
    const wideStatsAll = onPage(page).getByTestId('btn-stats-all')
    if (await wideStatsAll.isVisible()) { await wideStatsAll.tap(); await page.waitForTimeout(300) }
    await page.waitForTimeout(500)
    await expectStats(frame, 250)
    if (await wideStatsAll.isVisible() && (await wideStatsAll.textContent())?.trim() === 'Fewer statistics') await wideStatsAll.tap()
    await shot(page, 'live-stats-landscape')
    await onPage(page).getByTestId('tab-commentary').tap()
    await page.setViewportSize(PHONE.viewport)
  })

  test('UI-2788: End reads Skip to… and opens its sheet, Zones toggles its pressed state and text, and the keys\' band fits at both sizes in and out of full screen', async () => {
    test.setTimeout(120_000)
    const frame = await pitch(page)
    const end = onPage(page).locator('#end')
    await expect(end).toHaveText('Skip to…')
    await end.tap()
    const dialog = onPage(page).getByTestId('end-sheet')
    await expect(dialog).toBeVisible()
    for (const id of ['btn-end-half', 'btn-end-full', 'btn-end-cancel']) await expect(dialog.getByTestId(id)).toBeVisible()
    await dialog.getByTestId('btn-end-cancel').tap()
    await expect(dialog).toBeHidden()
    const zone = onPage(page).locator('#zone')
    const pressed = await zone.getAttribute('aria-pressed')
    expect(pressed === 'true' || pressed === 'false', 'the zones key has a pressed state').toBe(true)
    await expect(zone).toHaveText(pressed === 'true' ? 'Hide zones' : 'Show zones')
    const flipped = pressed === 'true' ? 'false' : 'true'
    await zone.tap()
    await expect(zone).toHaveAttribute('aria-pressed', flipped)
    await expect(zone).toHaveText(flipped === 'true' ? 'Hide zones' : 'Show zones')
    await zone.tap()
    await expect(zone).toHaveAttribute('aria-pressed', pressed!)
    await expect(zone).toHaveText(pressed === 'true' ? 'Hide zones' : 'Show zones')
    for (const [tag, vp] of [['phone', PHONE.viewport], ['landscape', MATEPAD_LANDSCAPE.viewport]] as const) {
      await page.setViewportSize(vp)
      await page.waitForTimeout(400)
      if (await isFull(frame)) {
        await onPage(page).locator('#full').tap()
        await expect.poll(() => isFull(frame), `${tag}: out of full screen`).toBe(false)
      }
      await expectKeysFit(page, frame, tag)
      await onPage(page).locator('#full').tap()
      await expect.poll(() => isFull(frame), `${tag}: full screen`).toBe(true)
      await expectKeysFit(page, frame, `${tag}-full`)
      await onPage(page).locator('#full').tap()
      await expect.poll(() => isFull(frame), `${tag}: out of full screen`).toBe(false)
    }
    await page.setViewportSize(PHONE.viewport)
    // UI-2789 plays the match on from here; UI-2787 paused it so UI-2788 kept the first half.
    if (!(await frame.evaluate('playing'))) {
      await onPage(page).locator('#play').tap()
      await expect.poll(() => frame.evaluate('playing')).toBe(true)
    }
  })

  test('UI-2789: from the tap of To full time until the summary opens, the clock shows no minute before the end', async () => {
    test.setTimeout(300_000)
    const frame = await pitch(page)
    await page.evaluate(() => {
      const w = window as unknown as { __g278: { mi: string | null; sc: string | null; shown: boolean; summary: boolean }[]; __g278tap: number }
      w.__g278 = []
      w.__g278tap = -1
      const tick = () => {
        const iframe = document.querySelector<HTMLIFrameElement>('[data-testid="match-frame"]')
        const doc = iframe?.contentDocument ?? null
        const mi = doc?.getElementById('mi')?.textContent ?? null
        const sc = doc?.getElementById('sc')?.textContent ?? null
        const cs = iframe ? getComputedStyle(iframe) : null
        const r = iframe?.getBoundingClientRect()
        const shown = !!iframe && !!r && r.height > 0 && !!cs && cs.visibility !== 'hidden' && cs.display !== 'none'
        const summary = !!document.querySelector('[data-testid="result-own"]')
        w.__g278.push({ mi, sc, shown, summary })
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    // the half-time stop, when the match stands at it, is resumed first, as UI-466 does: its sheet covers the page's keys
    const stopSheet = page.getByTestId('stop-sheet')
    if (await stopSheet.isVisible()) {
      await stopSheet.getByTestId('btn-stop-resume').tap()
      await expect(stopSheet).toHaveCount(0)
    }
    await onPage(page).locator('#end').tap()
    // the frames from the tap of To full time on: the tap marks where they start in the list
    await frame.evaluate(() => {
      document.querySelector('[data-testid="btn-end-full"]')!.addEventListener('click', () => {
        const w = parent as unknown as { __g278: unknown[]; __g278tap: number; __g278wait: string | null }
        w.__g278tap = w.__g278.length
        // the clock once To full time's own handler has run, before the game can have answered
        setTimeout(() => { w.__g278wait = document.getElementById('mi')?.textContent ?? null }, 0)
      }, { capture: true, once: true })
    })
    await onPage(page).getByTestId('btn-end-full').tap()
    await expect(page.getByTestId('result-own')).toBeVisible({ timeout: 120_000 })
    const { samples, tap, wait } = await page.evaluate(() => {
      const w = window as unknown as { __g278: { mi: string | null; sc: string | null; shown: boolean; summary: boolean }[]; __g278tap: number; __g278wait: string | null }
      return { samples: w.__g278, tap: w.__g278tap, wait: w.__g278wait }
    })
    expect(tap, 'the tap of To full time was seen').toBeGreaterThanOrEqual(0)
    const bad = samples.slice(tap).filter((s) => s.shown && !s.summary && s.mi !== null && /^\d/.test(s.mi.trim()))
    const seen = [...new Set(bad.map((s) => `${s.mi} ${s.sc}`))]
    expect(bad, `${bad.length} frames after To full time show a minute: ${JSON.stringify(seen)}`).toEqual([])
    // the clock right after the tap: the wait's mark, or full time when the game has already answered
    expect(wait, 'the clock right after the tap of To full time').toMatch(/^(…|FT)$/)
  })

  test('UI-2786: the summary lists each scorer\'s minutes and names each goal and card row\'s club as the head writes it', async () => {
    test.setTimeout(600_000)
    await expect(page.getByTestId('result-own')).toBeVisible()
    let goals = await expectSummary(page, 'phone')
    await shot(page, 'summary')
    await page.setViewportSize(MATEPAD_LANDSCAPE.viewport)
    await page.waitForTimeout(400)
    await expectSummary(page, 'landscape')
    await shot(page, 'summary-landscape')
    await page.setViewportSize(PHONE.viewport)
    await page.waitForTimeout(400)
    await page.getByTestId('btn-result-continue').tap()
    await expect(page.getByTestId('screen-round-results')).toBeVisible()
    await page.getByTestId('btn-results-continue').tap()
    await expect(page.locator('[data-testid="screen-home"], [data-testid="screen-season-complete"]').first()).toBeVisible()
    await toMatchday(page)
    await goKey(page, 'play-matchday').tap()
    await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 })
    await page.getByTestId('btn-result-only').tap()
    await expect(page.getByTestId('result-own')).toBeVisible({ timeout: 120_000 })
    goals += await expectSummary(page, 'result-only')
    await shot(page, 'result-only')
    expect(goals, 'the two summaries hold at least one goal').toBeGreaterThanOrEqual(1)
  })
})
