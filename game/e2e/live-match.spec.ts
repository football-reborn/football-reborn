// specs/game-ui-live-match.tsv UI-3010…UI-3021: the followed match on the phone (360×780, DPR 3, touch) and on the MatePad in
// landscape (1200×673), seed e2e-1 at matchday 1 followed from the pre-match's Watch. UI-3010 Changes in the match page's keys'
// band as the primary key; UI-3011 the zones key on the pitch's bottom-right corner; UI-3012 the minute keys and the neutral Play
// key; UI-3013 the keys' band whole at both sizes in and out of full screen; UI-3014 the statistics labels whole, the main rows and
// All statistics at the phone and two columns at the MatePad; UI-3015 the keys' band on screen at the top and at the end of the
// statistics; UI-3016 the stop sheet's heading, clubs, score and changes line; UI-3017 the pitch names whole and clear of each
// other; UI-3018 the row names never broken inside a word; UI-3019 the Changes and Tactics tabs, the sheet's height and its bar;
// UI-3020 the half-time sheet; UI-3429 the scorers and cards under its score; UI-3021 the names' told row under the header, gone by
// 4 s. `G286H_SHOTS=<folder>` saves the named screenshots there.
import { expect, test, type BrowserContext, type Frame, type Locator, type Page } from '@playwright/test'

import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { goKey, homeOnSeed, homeSettled, lineupAutoPick, nextWindowDay, watchMatchday } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'
const FRAME = '[data-testid="match-frame"]'
const SHOTS = process.env.G286H_SHOTS
const MAIN_STATS = ['possession', 'shots', 'onTarget', 'saves', 'passesCompleted', 'corners', 'fouls', 'offsides', 'yellows', 'reds'] as const
const SLIDER_IDS = ['slider-tempo', 'slider-width', 'slider-pressing', 'slider-lineHeight', 'slider-passingStyle', 'slider-mentality'] as const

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
const inside = (a: Box, b: Box, tol = .5) => a.left >= b.left - tol && a.right <= b.right + tol && a.top >= b.top - tol && a.bottom <= b.bottom + tol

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

/** UI-3013: every visible key of the keys' band is whole, inside the viewport, at least 40 px tall and clear of every other key;
 * with `twoRows`, the keys lie on exactly two rows, the minute keys, Play and the speeds on the first and Skip to… and Changes on the second. */
async function expectKeysFit(page: Page, frame: Frame, at: string, twoRows = false): Promise<void> {
  await expect.poll(() => frame.evaluate(() => innerWidth)).toBe(page.viewportSize()!.width)
  await page.waitForTimeout(400)
  const g = await frame.evaluate(() => {
    const box = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
    return {
      w: innerWidth, h: innerHeight,
      keys: [...document.querySelectorAll<HTMLElement>('.ctl button')].filter((e) => e.offsetParent !== null)
        .map((e) => ({
          id: e.id ? `#${e.id}` : e.closest('#speed') ? `speed:${e.getAttribute('data-v')}` : (e.textContent ?? '').trim(),
          box: box(e), height: e.getBoundingClientRect().height, cut: e.scrollWidth > e.clientWidth + 1,
        })),
    }
  })
  const view = { left: 0, top: 0, right: g.w, bottom: g.h }
  expect(g.keys.length, `${at}: keys are drawn`).toBeGreaterThan(0)
  for (const k of g.keys) {
    expect(k.cut, `${at}: ${k.id}'s text whole`).toBe(false)
    expect(inside(k.box, view), `${at}: ${k.id} inside the viewport`).toBe(true)
    expect(k.height, `${at}: ${k.id} at least 40 px tall`).toBeGreaterThanOrEqual(40)
  }
  for (let i = 0; i < g.keys.length; i++) for (let j = i + 1; j < g.keys.length; j++) {
    expect(overlaps(g.keys[i].box, g.keys[j].box), `${at}: ${g.keys[i].id} clear of ${g.keys[j].id}`).toBe(false)
  }
  if (twoRows) {
    const rows = new Map<number, string[]>()
    for (const k of g.keys) {
      const top = Math.round(k.box.top)
      rows.set(top, [...(rows.get(top) ?? []), k.id])
    }
    const tops = [...rows.keys()].sort((a, b) => a - b)
    expect(tops.length, `${at}: the keys lie on two rows`).toBe(2)
    expect([...rows.get(tops[0])!].sort(), `${at}: the first row`).toEqual(['#next', '#play', '#prev', 'speed:1', 'speed:2', 'speed:4', 'speed:8'].sort())
    expect([...rows.get(tops[1])!].sort(), `${at}: the second row`).toEqual(['#end', '#stop'].sort())
  }
}

/** The words of `locator`'s text that break across two lines: a word's range has its client rects on more than one top (±3 px).
 *  A row's goals and card beside the name (`row-marks`) are no part of the name's last word. */
async function brokenWords(locator: Locator): Promise<string[]> {
  return locator.evaluate((el) => {
    const out: string[] = []
    const doc = el.ownerDocument
    const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const chars: { node: Text; offset: number }[] = []
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = n as Text
      if (t.parentElement?.closest('[data-testid="row-marks"]')) continue
      for (let i = 0; i < t.data.length; i++) chars.push({ node: t, offset: i })
    }
    const text = chars.map((c) => c.node.data[c.offset]).join('')
    for (const m of text.matchAll(/\S+/g)) {
      const start = m.index ?? 0
      const first = chars[start], last = chars[start + m[0].length - 1]
      if (!first || !last) continue
      const range = doc.createRange()
      range.setStart(first.node, first.offset)
      range.setEnd(last.node, last.offset + 1)
      const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0)
      if (!rects.length) continue
      const tops = rects.map((r) => r.top)
      if (Math.max(...tops) - Math.min(...tops) > 3) out.push(m[0])
    }
    return out
  })
}

/** UI-3016, UI-3018: every word of the element's text lies on one line. */
async function expectWordsWhole(locator: Locator, what: string): Promise<void> {
  const broken = await brokenWords(locator)
  expect(broken, `${what}: a word breaks across two lines`).toEqual([])
}

/** UI-3016, UI-3018: every visible element matched by `locator` has every word whole. */
async function expectAllWordsWhole(locator: Locator, what: string): Promise<void> {
  const n = await locator.count()
  for (let i = 0; i < n; i++) {
    const item = locator.nth(i)
    if (!(await item.isVisible())) continue
    await expectWordsWhole(item, what)
  }
}

const sheet = (page: Page) => page.getByTestId('stop-sheet')

/** Answers a sheet that is not the half-time one: an injury with the first bench clone or a man short, then Resume. */
async function answerStop(page: Page): Promise<void> {
  const s = sheet(page)
  await expect(s).toHaveAttribute('aria-busy', 'false')
  if (await s.getAttribute('data-waits') === 'true') {
    const bench = s.locator('[data-place="bench"]:enabled').first()
    if (await bench.count()) {
      await bench.tap()
      await expect(s.getByTestId('btn-substitute')).toBeEnabled()
      await s.getByTestId('btn-substitute').tap()
    } else await s.getByTestId('btn-play-short').tap()
    await expect(s).toHaveAttribute('data-waits', 'false')
  }
  await s.getByTestId('btn-stop-resume').tap()
  if (await s.locator('[data-place="injured"]').count()) {
    const confirm = page.getByTestId('btn-short-confirm')
    if (await confirm.isVisible()) await confirm.tap()
  }
  await expect(s).toHaveCount(0)
}

/** UI-3016…UI-3019, UI-3020: the stop sheet's head, clubs, score, names, tabs and bar, at `at` and for `cause`. */
async function expectSheet(page: Page, at: 'phone' | 'tablet', cause: 'user' | 'half-time'): Promise<void> {
  const s = sheet(page)
  await expect(s, `${at}: the sheet is filled`).toHaveAttribute('aria-busy', 'false')
  await expect(s.getByRole('heading', { level: 2 }), `${at}: the sheet's heading`).toHaveText(cause === 'half-time' ? 'Half-time' : 'Changes')

  const score = s.getByTestId('stop-score')
  const home = await page.getByTestId('match-score').getAttribute('data-home')
  const away = await page.getByTestId('match-score').getAttribute('data-away')
  expect(home, `${at}: the match score's home goals`).not.toBeNull()
  expect(away, `${at}: the match score's away goals`).not.toBeNull()
  await expect(score, `${at}: the sheet's home goals`).toHaveAttribute('data-home', home!)
  await expect(score, `${at}: the sheet's away goals`).toHaveAttribute('data-away', away!)
  await expect(s.getByTestId('stop-goals'), `${at}: the sheet's score text`).toHaveText(`${home}–${away}`)
  const frame = await pitch(page)
  const clubs = await frame.evaluate(() => ({ home: document.getElementById('hn')?.textContent ?? '', away: document.getElementById('an')?.textContent ?? '' }))
  await expect(s.getByTestId('stop-club-home'), `${at}: the home club's name`).toHaveText(clubs.home)
  await expect(s.getByTestId('stop-club-away'), `${at}: the away club's name`).toHaveText(clubs.away)

  await expectWordsWhole(s.getByTestId('stop-club-home'), `${at}: the home club's name`)
  await expectWordsWhole(s.getByTestId('stop-club-away'), `${at}: the away club's name`)
  await expectAllWordsWhole(s.locator('[data-testid="stop-pitch"] [data-testid="slot-name"]'), `${at}: the pitch name`)
  await expectAllWordsWhole(s.locator('[data-testid^="stop-clone-"] [data-name]'), `${at}: the row name`)

  // UI-3429: the scorers and the cards of each side under the score, as many goals as the score and the cards the page's statistics count
  const facts = await s.evaluate((el) => (['home', 'away'] as const).map((side) => {
    const lines = [...el.querySelectorAll<HTMLElement>(`[data-testid="stop-scorers-${side}"] [data-testid="stop-scorer"]`)]
    const cards = [...el.querySelectorAll<HTMLElement>(`[data-testid="stop-cards-${side}"] [data-testid="stop-card-line"]`)]
    return {
      goals: lines.reduce((n, l) => n + Number(l.dataset.goals), 0), cards: cards.length,
      minutes: [...lines, ...cards].every((l) => /\d+(\+\d+)?'$/.test((l.textContent ?? '').trim())),
      booked: cards.map((c) => c.dataset.clone!),
    }
  }))
  expect(facts.map((f) => String(f.goals)), `${at}: the scorers' goals are the score`).toEqual([home, away])
  expect(facts.every((f) => f.minutes), `${at}: every scorer and card carries its minute`).toBe(true)
  const rowMarks = await s.evaluate((el) => [...el.querySelectorAll<HTMLElement>('[data-testid="row-marks"]')].map((m) => ({ card: m.dataset.card, clone: m.closest('[data-testid^="stop-clone-"]')?.getAttribute('data-testid')?.replace('stop-clone-', '') })))
  for (const m of rowMarks) if (m.card) expect(facts.flatMap((f) => f.booked), `${at}: a card beside a row's name is under the score too`).toContain(m.clone)
  const wrapped = await s.evaluate((el) => [...el.querySelectorAll<HTMLElement>('.stop-row [data-testid="form"]')].filter((f) => f.offsetParent && f.getBoundingClientRect().height > 28).length)
  expect(wrapped, `${at}: each form and its arrow on one line`).toBe(0)

  const from = s.getByTestId('stop-from')
  const fromText = (await from.innerText()).replace(/\s+/g, ' ').trim()
  if (cause === 'half-time') expect(fromText.startsWith("Changes apply from 46'"), `${at}: the changes apply from 46'`).toBe(true)
  else expect(fromText, `${at}: the changes apply from a minute`).toMatch(/^Changes apply from \d+(\+\d+)?'/)
  await expect(from.getByTestId('subs-left'), `${at}: the substitutions left`).toBeVisible()
  const fromLine = await from.evaluate((el) => {
    const range = el.ownerDocument.createRange()
    range.selectNodeContents(el)
    const tops = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0).map((r) => r.top)
    return tops.length ? Math.max(...tops) - Math.min(...tops) : 0
  })
  expect(fromLine, `${at}: the changes apply line sits on one line`).toBeLessThanOrEqual(3)

  if (at === 'phone') {
    const g = await s.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, vh: innerHeight }
    })
    expect(g.top, `${at}: the sheet reaches the top of the screen`).toBeLessThanOrEqual(1)
    expect(g.bottom, `${at}: the sheet reaches the bottom of the screen`).toBeGreaterThanOrEqual(g.vh - 1)
  }

  // UI-3017: each pitch name is whole, has a first name and a code, lies inside the pitch and clear of the other names.
  const slots = await s.evaluate((el) => {
    const box = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
    const p = el.querySelector('[data-testid="stop-pitch"] [data-testid="pitch"]')
    if (!p) return { pitch: null, names: [] as { text: string; cut: boolean; box: Box }[] }
    const names = [...el.querySelectorAll<HTMLElement>('[data-testid="stop-pitch"] [data-testid="slot-name"]')]
      .filter((e) => e.offsetParent !== null && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden')
      .map((e) => ({ text: (e.textContent ?? '').trim(), cut: e.scrollWidth > e.clientWidth + 1, box: box(e) }))
    return { pitch: box(p), names }
  })
  expect(slots.pitch, `${at}: the sheet's pitch is drawn`).not.toBeNull()
  expect(slots.names.length, `${at}: the sheet's pitch names are drawn`).toBeGreaterThan(0)
  for (const n of slots.names) {
    expect(n.cut, `${at}: the pitch name "${n.text}" is not clipped`).toBe(false)
    expect(n.text.endsWith('…'), `${at}: the pitch name "${n.text}" has no ellipsis`).toBe(false)
    expect(n.text.split(/\s+/).filter(Boolean).length, `${at}: the pitch name "${n.text}" has a first name and a code`).toBeGreaterThanOrEqual(2)
    expect(inside(n.box, slots.pitch!, 1), `${at}: the pitch name "${n.text}" lies inside the pitch`).toBe(true)
  }
  for (let i = 0; i < slots.names.length; i++) for (let j = i + 1; j < slots.names.length; j++) {
    expect(overlaps(slots.names[i].box, slots.names[j].box), `${at}: "${slots.names[i].text}" clear of "${slots.names[j].text}"`).toBe(false)
  }

  // UI-3019: the two tabs, the sheet's height across them, and the bar under the body.
  const tabChanges = s.getByTestId('stop-tab-changes')
  const tabTactics = s.getByTestId('stop-tab-tactics')
  await expect(tabChanges, `${at}: the Changes tab has its role`).toHaveAttribute('role', 'tab')
  await expect(tabTactics, `${at}: the Tactics tab has its role`).toHaveAttribute('role', 'tab')
  await expect(tabChanges, `${at}: Changes chosen when the sheet opens`).toHaveAttribute('aria-selected', 'true')
  expect(await s.getByTestId('stop-sliders').isVisible(), `${at}: no slider under Changes`).toBe(false)
  await expect(s.getByTestId('stop-pitch'), `${at}: the pitch under Changes`).toBeVisible()
  const height0 = (await s.boundingBox())!.height
  await tabTactics.tap()
  await expect(tabTactics, `${at}: Tactics chosen`).toHaveAttribute('aria-selected', 'true')
  const sliders = s.getByTestId('stop-sliders')
  for (const id of SLIDER_IDS) await expect(sliders.getByTestId(id), `${at}: ${id} under Tactics`).toBeVisible()
  await expect(s.getByTestId('stop-pitch'), `${at}: no pitch under Tactics`).toBeHidden()
  expect(await s.locator('[data-testid^="stop-clone-"]').filter({ visible: true }).count(), `${at}: no rows under Tactics`).toBe(0)
  const height1 = (await s.boundingBox())!.height
  expect(Math.abs(height1 - height0), `${at}: the sheet keeps its height across the tabs`).toBeLessThanOrEqual(1)
  await shot(page, `stop-tactics-${at}`)
  await tabChanges.tap()
  await expect(tabChanges, `${at}: back on Changes`).toHaveAttribute('aria-selected', 'true')

  const bar = await s.getByTestId('stop-bar').evaluate((el) => {
    const box = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
    const cs = getComputedStyle(el)
    const btn = el.querySelector('[data-testid="btn-stop-resume"]')
    return { bg: cs.backgroundColor, border: parseFloat(cs.borderTopWidth), bar: box(el), btn: btn ? box(btn) : null }
  })
  expect(bar.bg, `${at}: the bar has an opaque plate`).not.toBe('transparent')
  const m = /^rgba?\(([^)]+)\)$/.exec(bar.bg)
  expect(m, `${at}: the bar's plate colour is readable`).not.toBeNull()
  const parts = m![1].split(/[,\s/]+/).filter(Boolean)
  expect(parts.length === 4 ? Number(parts[3]) : 1, `${at}: the bar's plate is opaque`).toBe(1)
  expect(bar.border, `${at}: the bar has a rule above it`).toBeGreaterThanOrEqual(1)
  expect(bar.btn, `${at}: the bar holds Resume`).not.toBeNull()
  expect(inside(bar.btn!, bar.bar), `${at}: Resume lies inside the bar`).toBe(true)
}

test.describe.serial('the live match', () => {
  let ctx: BrowserContext, page: Page
  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(400_000)
    ctx = await newChosenContext(browser, { ...PHONE, baseURL })
    page = await ctx.newPage()
    // a minute of 1.5 s at 1×: the band's play and pause checks and the user's Changes come well before the half-time stop,
    // which at the suite's 40 ms a minute can open in the middle of a check
    await homeOnSeed(page, SEED, undefined, 1500)
    await toMatchday(page)
    await watchMatchday(page)
    const frame = await pitch(page)
    await expect.poll(() => frame.evaluate('!!T && T.built > 1'), { timeout: 60_000 }).toBe(true)
    page.setDefaultTimeout(60_000) // a step that cannot act (a sheet over the key) fails with its name instead of running into the test's timeout
  })
  test.afterAll(async () => { await ctx?.close() })

  test('UI-3010, UI-3012, UI-3013: Changes is the keys\' band primary key after Skip to…, the minute keys and the neutral Play key, and the band fits at both sizes in and out of full screen', async () => {
    test.setTimeout(300_000)
    const frame = await pitch(page)
    // paused first: the layout checks below do not race the match's half-time stop
    if (await frame.evaluate('playing')) {
      await onPage(page).locator('#play').tap()
      await expect.poll(() => frame.evaluate('playing')).toBe(false)
    }
    const checkKeys = async (at: string, quick = false): Promise<void> => {
      const stop = onPage(page).locator('.ctl #stop')
      await expect(stop, `${at}: Changes stands in the keys' band`).toBeVisible()
      await expect(stop, `${at}: Changes reads its word`).toHaveText('Changes')
      await expect(onPage(page).locator('.top #stop'), `${at}: the header holds no Changes key`).toHaveCount(0)
      await expect(stop, `${at}: Changes is the primary key`).toHaveClass(/\bbtn-primary\b/)
      await expect(onPage(page).locator('#play'), `${at}: Play is not the primary key`).not.toHaveClass(/\bbtn-primary\b/)
      const accent = await frame.evaluate(() => {
        const plate = (el: Element) => getComputedStyle(el, '::before').backgroundColor
        const stopEl = document.querySelector('.ctl #stop')!
        return {
          stop: plate(stopEl),
          keys: [...document.querySelectorAll<HTMLElement>('#prev, #play, #next, #speed button')].map((e) => ({
            id: e.id ? `#${e.id}` : `speed:${e.getAttribute('data-v')}`, on: e.classList.contains('on'), plate: plate(e),
          })),
        }
      })
      const chosen = accent.keys.filter((k) => k.id.startsWith('speed:') && k.on)
      expect(chosen.length, `${at}: one speed is chosen`).toBe(1)
      expect(chosen[0].plate, `${at}: the chosen speed has the accent plate`).toBe(accent.stop)
      const wrong = accent.keys.filter((k) => k.plate === accent.stop && !(k.id.startsWith('speed:') && k.on))
      expect(wrong.map((k) => k.id), `${at}: only the chosen speed has the accent plate`).toEqual([])
      if (quick) return
      await expect(onPage(page).locator('#prev'), `${at}: the previous minute key`).toHaveText('−1 min')
      await expect(onPage(page).locator('#next'), `${at}: the next minute key`).toHaveText('+1 min')
      await expect(onPage(page).getByRole('button', { name: '−1 min', exact: true, includeHidden: true }), `${at}: the previous minute key's name`).toHaveCount(1)
      await expect(onPage(page).getByRole('button', { name: '+1 min', exact: true, includeHidden: true }), `${at}: the next minute key's name`).toHaveCount(1)
    }
    for (const [size, vp] of [['phone', PHONE.viewport], ['tablet', MATEPAD_LANDSCAPE.viewport]] as const) {
      await page.setViewportSize(vp)
      await page.waitForTimeout(400)
      for (const full of [false, true]) {
        if (await isFull(frame) !== full) {
          await onPage(page).locator('#full').tap()
          await expect.poll(() => isFull(frame), `${size}: full screen is ${full}`).toBe(full)
        }
        const at = `${size}${full ? '-full' : ''}`
        await checkKeys(`${at}-paused`)
        await expectKeysFit(page, frame, `${at}-paused`, size === 'phone' && !full)
        // UI-3012: once playing, then paused again
        await onPage(page).locator('#play').tap()
        await expect.poll(() => frame.evaluate('playing'), `${at}: playing`).toBe(true)
        await checkKeys(`${at}-playing`, true)
        await onPage(page).locator('#play').tap()
        await expect.poll(() => frame.evaluate('playing'), `${at}: paused`).toBe(false)
        await shot(page, `band-${size}${full ? '-full' : ''}`)
      }
      if (await isFull(frame)) {
        await onPage(page).locator('#full').tap()
        await expect.poll(() => isFull(frame), `${size}: left full screen`).toBe(false)
      }
    }
    await page.setViewportSize(PHONE.viewport)
    await page.waitForTimeout(400)
  })

  test('UI-3011: the zones key is a small neutral key on the pitch\'s bottom-right corner beside the full-screen key, not in the keys\' band, and hidden in full screen', async () => {
    test.setTimeout(300_000)
    const frame = await pitch(page)
    for (const [size, vp] of [['phone', PHONE.viewport], ['tablet', MATEPAD_LANDSCAPE.viewport]] as const) {
      await page.setViewportSize(vp)
      await page.waitForTimeout(400)
      if (await isFull(frame)) {
        await onPage(page).locator('#full').tap()
        await expect.poll(() => isFull(frame), `${size}: out of full screen`).toBe(false)
      }
      const zone = onPage(page).locator('#zone')
      await expect(zone, `${size}: the zones key is drawn`).toBeVisible()
      await expect(onPage(page).locator('.ctl #zone'), `${size}: the zones key is not in the keys' band`).toHaveCount(0)
      await expect(zone, `${size}: the zones key is neutral`).not.toHaveClass(/\bbtn-primary\b/)
      const g = await frame.evaluate(() => {
        const box = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
        const z = document.getElementById('zone')!, pw = document.getElementById('pw')!, cv = document.getElementById('cv')!, full = document.getElementById('full')!
        return { zone: box(z), pw: box(pw), cv: box(cv), full: box(full) }
      })
      expect(inside(g.zone, g.pw), `${size}: the zones key lies inside the pitch's wrap`).toBe(true)
      expect(inside(g.zone, g.cv), `${size}: the zones key lies inside the pitch`).toBe(true)
      expect(overlaps(g.zone, g.full), `${size}: the zones key is clear of the full-screen key`).toBe(false)
      expect(g.zone.bottom - g.zone.top, `${size}: the zones key is no taller than 44 px`).toBeLessThanOrEqual(44)
      expect(g.zone.right - g.zone.left, `${size}: the zones key is narrower than a third of the pitch`).toBeLessThan((g.pw.right - g.pw.left) / 3)
      expect(g.zone.right, `${size}: the zones key stands left of the full-screen key`).toBeLessThanOrEqual(g.full.left + 0.5)
      expect(Math.abs(g.zone.bottom - g.full.bottom), `${size}: the zones key's bottom is level with the full-screen key`).toBeLessThanOrEqual(12)
      const pressed = await zone.getAttribute('aria-pressed')
      expect(pressed === 'true' || pressed === 'false', `${size}: the zones key has a pressed state`).toBe(true)
      await expect(zone, `${size}: the zones key's text`).toHaveText(pressed === 'true' ? 'Hide zones' : 'Show zones')
      if (pressed === 'true') {
        await zone.tap()
        await expect(zone, `${size}: the zones key toggled`).toHaveAttribute('aria-pressed', 'false')
        await expect(zone, `${size}: the zones key's text toggled`).toHaveText('Show zones')
        await shot(page, `zones-${size}`)
        await zone.tap()
        await expect(zone, `${size}: the zones key restored`).toHaveAttribute('aria-pressed', 'true')
        await expect(zone, `${size}: the zones key's text restored`).toHaveText('Hide zones')
      } else {
        await shot(page, `zones-${size}`)
        await zone.tap()
        await expect(zone, `${size}: the zones key toggled`).toHaveAttribute('aria-pressed', 'true')
        await expect(zone, `${size}: the zones key's text toggled`).toHaveText('Hide zones')
        await zone.tap()
        await expect(zone, `${size}: the zones key restored`).toHaveAttribute('aria-pressed', 'false')
        await expect(zone, `${size}: the zones key's text restored`).toHaveText('Show zones')
      }
      await onPage(page).locator('#full').tap()
      await expect.poll(() => isFull(frame), `${size}: full screen`).toBe(true)
      await expect(zone, `${size}: the zones key is hidden in full screen`).toBeHidden()
      await onPage(page).locator('#full').tap()
      await expect.poll(() => isFull(frame), `${size}: back out of full screen`).toBe(false)
    }
    await page.setViewportSize(PHONE.viewport)
    await page.waitForTimeout(400)
  })

  test('UI-3021: the names\' told row stands under the header, clear of the competition label and the header keys, inside the screen, opaque until 2.9 s and gone by 4.5 s', async () => {
    test.setTimeout(300_000)
    const frame = await pitch(page)
    const checkTold = async (size: 'phone' | 'tablet'): Promise<void> => {
      await page.evaluate(() => localStorage.removeItem('fr-names-told'))
      await expect.poll(() => frame.evaluate(() => localStorage.getItem('fr-names-told')), `${size}: fr-names-told is unset`).toBeNull()
      const t0 = Date.now()
      await onPage(page).locator('#names').tap()
      const told = onPage(page).getByTestId('told-row')
      await expect(told, `${size}: the told row shows within 1.5 s`).toBeVisible({ timeout: 1500 })
      const g = await frame.evaluate(() => {
        const box = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
        const el = document.querySelector('[data-testid="told-row"]')
        if (!el) return null
        const top = document.querySelector('.top')!
        const others: { id: string; box: Box }[] = []
        const comp = document.getElementById('comp')
        if (comp && !comp.hidden && comp.getClientRects().length > 0 && getComputedStyle(comp).visibility !== 'hidden') others.push({ id: 'comp', box: box(comp) })
        document.querySelectorAll('#panel button, .top button').forEach((b, i) => {
          if (b.getClientRects().length > 0 && getComputedStyle(b).visibility !== 'hidden') others.push({ id: b.id || `button-${i}`, box: box(b) })
        })
        return { told: box(el), top: box(top), others, vw: innerWidth, vh: innerHeight }
      })
      expect(g, `${size}: the told row is in the frame`).not.toBeNull()
      expect(g!.told.top, `${size}: the told row stands under the header`).toBeGreaterThanOrEqual(g!.top.bottom - 1)
      expect(inside(g!.told, { left: 0, top: 0, right: g!.vw, bottom: g!.vh }), `${size}: the told row is inside the screen`).toBe(true)
      for (const o of g!.others) expect(overlaps(g!.told, o.box), `${size}: the told row is clear of ${o.id}`).toBe(false)
      await shot(page, `told-${size}`)
      const early: string[] = []
      let goneAt = 0
      while (Date.now() - t0 < 4500) {
        const state = await frame.evaluate(() => {
          const el = document.querySelector('[data-testid="told-row"]')
          return el ? { opacity: Number(getComputedStyle(el).opacity) } : null
        })
        if (!state) { goneAt = Date.now(); break }
        const elapsed = Date.now() - t0
        if (elapsed < 2900 && Math.abs(state.opacity - 1) > 0.001) early.push(`${elapsed} ms: opacity ${state.opacity}`)
        await page.waitForTimeout(100)
      }
      expect(early, `${size}: the told row stays opaque before 2.9 s`).toEqual([])
      expect(goneAt, `${size}: the told row is gone`).toBeGreaterThan(0)
      expect(goneAt - t0, `${size}: the told row lives at least 2.9 s`).toBeGreaterThanOrEqual(2900)
      expect(goneAt - t0, `${size}: the told row is gone by 4.5 s`).toBeLessThanOrEqual(4500)
      await expect(told, `${size}: the told row is gone`).toHaveCount(0)
      await onPage(page).locator('#names').tap()
      await page.waitForTimeout(500)
      await expect(told, `${size}: no told row on the second tap`).toHaveCount(0)
    }
    await page.setViewportSize(PHONE.viewport)
    await page.waitForTimeout(400)
    await checkTold('phone')
    await page.setViewportSize(MATEPAD_LANDSCAPE.viewport)
    await page.waitForTimeout(400)
    await checkTold('tablet')
    await page.setViewportSize(PHONE.viewport)
    await page.waitForTimeout(400)
  })

  test('UI-3014, UI-3015: the statistics labels are whole, the main rows show with All statistics at the phone and all twenty in two columns at the MatePad, and the keys stay on screen at the top and the end', async () => {
    test.setTimeout(300_000)
    const frame = await pitch(page)
    const statState = () => frame.evaluate(() => {
      const labels = [...document.querySelectorAll<HTMLElement>('#statList li .l')].map((e) => ({
        text: (e.textContent ?? '').trim(), visible: e.offsetParent !== null, cut: e.scrollWidth > e.clientWidth + 1,
      }))
      const rows = [...document.querySelectorAll<HTMLElement>('#statList li')].filter((e) => e.offsetParent !== null)
      const btn = document.querySelector<HTMLElement>('[data-testid="btn-stats-all"]')
      return {
        labels,
        keys: rows.map((e) => e.getAttribute('data-k') ?? ''),
        more: btn ? { visible: btn.offsetParent !== null, text: (btn.textContent ?? '').trim(), expanded: btn.getAttribute('aria-expanded') } : null,
      }
    })
    type StatState = Awaited<ReturnType<typeof statState>>
    const checkLabels = (st: StatState, at: string): void => {
      const visible = st.labels.filter((l) => l.visible)
      expect(visible.length, `${at}: the statistics labels are drawn`).toBeGreaterThan(0)
      for (const l of visible) {
        expect(l.cut, `${at}: "${l.text}" is whole`).toBe(false)
        expect(l.text.endsWith('…'), `${at}: "${l.text}" has no ellipsis`).toBe(false)
      }
      const texts = st.labels.map((l) => l.text)
      expect(texts, `${at}: "Blocked by the wall" is a label`).toContain('Blocked by the wall')
      expect(texts, `${at}: "Hit the woodwork" is a label`).toContain('Hit the woodwork')
    }
    const ctlBox = () => frame.evaluate(() => {
      const box = (e: Element) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom } }
      const ctl = document.querySelector('.ctl')!, last = document.querySelector('#statList li:last-child')!
      return { ctl: box(ctl), last: box(last), vw: innerWidth, vh: innerHeight }
    })
    await page.setViewportSize(PHONE.viewport)
    await page.waitForTimeout(400)
    await onPage(page).getByTestId('tab-stats').tap()
    await page.waitForTimeout(500)
    let st = await statState()
    checkLabels(st, 'phone')
    expect([...st.keys].sort(), 'phone: the ten main rows show').toEqual([...MAIN_STATS].sort())
    expect(st.more, 'phone: the All statistics key is drawn').not.toBeNull()
    expect(st.more!.visible, 'phone: the All statistics key is visible').toBe(true)
    expect(st.more!.text, 'phone: the All statistics key reads All statistics').toBe('All statistics')
    expect(st.more!.expanded, 'phone: the All statistics key is collapsed').toBe('false')
    await shot(page, 'stats-phone')
    await onPage(page).getByTestId('btn-stats-all').tap()
    await page.waitForTimeout(200)
    st = await statState()
    checkLabels(st, 'phone all')
    expect(st.keys.length, 'phone: all twenty rows show').toBe(20)
    expect(st.more!.text, 'phone: the key reads Fewer statistics').toBe('Fewer statistics')
    expect(st.more!.expanded, 'phone: the key is expanded').toBe('true')
    // UI-3015: the keys stay on screen at the top and with the last row scrolled into view
    await frame.evaluate(() => scrollTo(0, 0))
    await page.waitForTimeout(100)
    let g = await ctlBox()
    expect(inside(g.ctl, { left: 0, top: 0, right: g.vw, bottom: g.vh }), 'phone: the keys stay on screen at the top').toBe(true)
    await shot(page, 'stats-phone-all')
    await frame.evaluate(() => document.querySelector('#statList li:last-child')!.scrollIntoView({ block: 'end' }))
    await page.waitForTimeout(200)
    g = await ctlBox()
    expect(inside(g.ctl, { left: 0, top: 0, right: g.vw, bottom: g.vh }), 'phone: the keys stay on screen at the end').toBe(true)
    expect(g.last.bottom, 'phone: the last row stands above the keys').toBeLessThanOrEqual(g.ctl.top + 1)
    await shot(page, 'stats-phone-all-end')
    // the MatePad in landscape: all twenty rows in two columns, no All statistics key
    await page.setViewportSize(MATEPAD_LANDSCAPE.viewport)
    await page.waitForTimeout(400)
    await expect(onPage(page).getByTestId('panel-stats'), 'tablet: the statistics stand in two columns').toHaveClass(/\btwo\b/)
    st = await statState()
    checkLabels(st, 'tablet')
    expect(st.keys.length, 'tablet: all twenty rows show').toBe(20)
    expect(st.more?.visible ?? false, 'tablet: no All statistics key is shown').toBe(false)
    await expect(onPage(page).getByTestId('btn-stats-all'), 'tablet: the All statistics key is hidden').toBeHidden()
    await frame.evaluate(() => scrollTo(0, 0))
    await page.waitForTimeout(100)
    g = await ctlBox()
    expect(inside(g.ctl, { left: 0, top: 0, right: g.vw, bottom: g.vh }), 'tablet: the keys stay on screen at the top').toBe(true)
    await shot(page, 'stats-tablet')
    await frame.evaluate(() => document.querySelector('#statList li:last-child')!.scrollIntoView({ block: 'end' }))
    await page.waitForTimeout(200)
    g = await ctlBox()
    expect(inside(g.ctl, { left: 0, top: 0, right: g.vw, bottom: g.vh }), 'tablet: the keys stay on screen at the end').toBe(true)
    // back at the phone: fewer rows, Commentary and the page's top
    await page.setViewportSize(PHONE.viewport)
    await page.waitForTimeout(400)
    await onPage(page).getByTestId('btn-stats-all').tap()
    await page.waitForTimeout(200)
    st = await statState()
    expect(st.keys.length, 'phone: back to the ten main rows').toBe(10)
    await onPage(page).getByTestId('tab-commentary').tap()
    await frame.evaluate(() => scrollTo(0, 0))
  })

  test('UI-3016, UI-3017, UI-3018, UI-3019, UI-3429: the stop sheet\'s heading, clubs, score and changes line, the pitch names whole and clear, the row names whole, and the Changes and Tactics tabs with the bar', async () => {
    test.setTimeout(300_000)
    const frame = await pitch(page)
    await page.setViewportSize(PHONE.viewport)
    await page.waitForTimeout(400)
    if (!(await frame.evaluate('playing'))) {
      await onPage(page).locator('#play').tap()
      await expect.poll(() => frame.evaluate('playing')).toBe(true)
    }
    await page.waitForTimeout(1000)
    page.setDefaultTimeout(60_000) // a step that cannot act fails with its name instead of running into the test's timeout
    const s = sheet(page)
    // Changes opens the user's sheet; a stop of the match's own (an injury, a sending-off) may open first: it is answered and Changes
    // tapped again once the match plays on, never through an open sheet (as chronicle.spec.ts opens it)
    await expect(async () => {
      if (!(await s.isVisible())) await onPage(page).locator('#stop').tap({ timeout: 2_000 })
      await expect(s).toHaveAttribute('aria-busy', 'false', { timeout: 10_000 })
      const cause = await s.getAttribute('data-cause', { timeout: 2_000 })
      if (cause === 'user') return
      if (cause === 'half-time') throw new Error('half-time came before the user\'s Changes')
      await answerStop(page)
      await page.waitForTimeout(1500)
      throw new Error(`a stop of the match's own (${cause}) came first`)
    }).toPass({ timeout: 150_000 })
    await expect(s, 'the stop sheet is the user\'s Changes').toHaveAttribute('data-cause', 'user')
    for (const [tag, vp] of [['phone', PHONE.viewport], ['tablet', MATEPAD_LANDSCAPE.viewport]] as const) {
      await page.setViewportSize(vp)
      await page.waitForTimeout(400)
      await expectSheet(page, tag, 'user')
      const body = s.locator('.stop-body')
      await body.evaluate((el) => { el.scrollTop = 0 })
      await page.waitForTimeout(100)
      await shot(page, `stop-${tag}`)
      await s.getByTestId('stop-pitch').evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await page.waitForTimeout(100)
      await shot(page, `stop-pitch-${tag}`)
      await s.locator('[data-testid^="stop-clone-"]').nth(5).evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await page.waitForTimeout(100)
      await shot(page, `stop-rows-${tag}`)
    }
    await page.setViewportSize(PHONE.viewport)
    await page.waitForTimeout(400)
    await s.getByTestId('btn-stop-resume').tap()
    await expect(s, 'Resume closes the sheet').toHaveCount(0)
  })

  test('UI-3020, UI-3429: Skip to… → To half-time lands on the half-time sheet with its heading, clubs, score and changes line at both sizes', async () => {
    test.setTimeout(600_000)
    await page.setViewportSize(PHONE.viewport)
    page.setDefaultTimeout(60_000)
    const s = sheet(page)
    if (!(await s.isVisible())) { // a stop of the match's own may already stand open; it is answered in the loop below
      await onPage(page).locator('#end').tap()
      await expect(onPage(page).getByTestId('end-sheet'), 'the Skip to sheet opens').toBeVisible()
      await onPage(page).getByTestId('btn-end-half').tap()
    }
    const deadline = Date.now() + 600_000
    for (;;) {
      if (await s.isVisible()) {
        await expect(s, 'the stop sheet is filled').toHaveAttribute('aria-busy', 'false')
        if (await s.getAttribute('data-cause') === 'half-time') break
        await answerStop(page)
        continue
      }
      if (await page.getByTestId('screen-matchday-result').isVisible()) throw new Error('the match ended before half-time')
      if (Date.now() > deadline) throw new Error('the match did not reach half-time')
      await page.waitForTimeout(200)
    }
    for (const [tag, vp] of [['phone', PHONE.viewport], ['tablet', MATEPAD_LANDSCAPE.viewport]] as const) {
      await page.setViewportSize(vp)
      await page.waitForTimeout(400)
      await expectSheet(page, tag, 'half-time')
      await s.locator('.stop-body').evaluate((el) => { el.scrollTop = 0 })
      await page.waitForTimeout(100)
      await shot(page, `halftime-${tag}`)
      if (SHOTS) await s.locator('[data-testid="row-marks"]').first().evaluate((el) => el.scrollIntoView({ block: 'start' }))
      await page.waitForTimeout(100)
      await shot(page, `halftime-rows-${tag}`)
    }
    await page.setViewportSize(PHONE.viewport)
    await page.waitForTimeout(400)
  })
})
