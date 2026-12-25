// The pre-match (specs/game-ui-match.tsv UI-246…UI-250 and UI-375). One career on seed e2e-1 on the phone, 360×780 at DPR 3 with an
// Android browser, the chronicle's clock at a minute every 40 ms. Matchday 1: the sixth tab's Play opens the pre-match, timed at 4×
// CPU throttling; Tactics changes the formation and Back shows it; Watch follows the match, played to its end at 8×. The foot's
// Squad and Tactics (UI-720, specs/game-ui-nav.tsv); the pre-match draws no tab bar and the foot holds the one Watch. Matchday 2:
// Result only plays it and opens its summary. Matchday 3: a lineup the engine judges illegal holds both keys on the pre-match until
// Squad fixes it. The engine mends an eleven an injury or a ban leaves short (WM-24), so no seed reaches that state in a few
// matchdays: the test wraps the page's Worker (an init script, no switch in the app) to add a `lineup-invalid` decision to the
// career views the worker sends while `__frHold` is set, as the engine sends it when the fill cannot mend the eleven. On both sides
// the manager's name on the line under "Manager:", close to it, and the formation never split (UI-2526, UI-2527).
import { devices, expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { bootReady, goKey, homeSettled, lineupAutoPick, newCareer, nextWindowDay, resumeStop, throughSummary } from './flow.ts'
import { expectWithinP6, measureTap, throttle } from './p6.ts'

import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT } from './devices.ts'

const SEED = 'e2e-1'
const MATCH_MS = 180_000
/** the phone: 360×780 at DPR 3, an Android browser. */
const PHONE = { viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: devices['Pixel 7'].userAgent }
const FRAME = '[data-testid="match-frame"]'

/** Start → the first coach → Draw all → the suggested club → Start career → Auto-complete → Home, the chronicle a minute every 40 ms. */
async function toHome(page: Page): Promise<void> {
  await page.goto(`/?seed=${SEED}&pace=40`)
  await bootReady(page)
  await newCareer(page)
  await page.locator('[data-testid^="row-coach-"]').first().tap()
  await page.getByTestId('btn-choose-coach').tap()
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
  await page.getByTestId('btn-draw-world').tap()
  await page.getByTestId('btn-tt-continue').tap()
  await page.getByTestId('btn-draw-all').tap()
  await expect(page.locator('[data-testid^="row-club-"][aria-pressed="true"]')).toHaveCount(1)
  await page.getByTestId('btn-start-career').tap()
  await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await page.getByTestId('btn-auto-complete').tap()
  await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
}

/** Next window day until Play matchday shows. */
async function toMatchday(page: Page): Promise<void> {
  for (;;) {
    await homeSettled(page, 60_000)
    if (await goKey(page, 'play-matchday').isVisible()) return
    await nextWindowDay(page)
  }
}

/** Adds the engine's `lineup-invalid` decision to every career view the worker sends while `window.__frHold` is set. */
const HOLD_SCRIPT = `(() => {
  const Native = window.Worker
  const edit = (d) => {
    if (!d || typeof d !== 'object') return
    if (d.kind === 'probable-lineup') { window.__frProbable = d; return }
    if (Array.isArray(d.decisions) && d.phase && 'nextFixture' in d) {
      if (window.__frHold && !d.decisions.some((x) => x.kind === 'lineup-invalid')) d.decisions.push({ kind: 'lineup-invalid', problems: [{ code: 'size', count: 10 }] })
      return
    }
    for (const v of Object.values(d)) edit(v)
  }
  window.Worker = class extends Native {
    set onmessage(fn) { super.onmessage = fn ? (e) => { edit(e.data); fn(e) } : null }
    get onmessage() { return super.onmessage }
  }
})()`

const pre = (page: Page) => page.getByTestId('prematch')
const side = (page: Page, s: 'own' | 'opponent') => page.getByTestId(`prematch-${s}`)
const frames = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))))

/** No text of the screen is cut or runs out of the viewport: every name wraps inside its box. */
async function expectFits(page: Page): Promise<void> {
  const out = await page.evaluate(() => {
    const width = document.documentElement.clientWidth
    const bad: string[] = []
    if (document.documentElement.scrollWidth > width) bad.push(`page ${document.documentElement.scrollWidth} > ${width}`)
    for (const el of document.querySelectorAll<HTMLElement>('[data-testid="screen-pre-match"] .pm-name, [data-testid="screen-pre-match"] button')) {
      const r = el.getBoundingClientRect()
      if (el.scrollWidth > el.clientWidth + 1) bad.push(`cut: ${el.textContent}`)
      if (r.right > width + 0.5 || r.left < -0.5) bad.push(`out: ${el.textContent}`)
    }
    return bad
  })
  expect(out).toEqual([])
}

test.describe.serial('the pre-match', () => {
  let page: Page
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    page = await browser.newPage(PHONE)
    await page.addInitScript(HOLD_SCRIPT)
    await toHome(page)
    await toMatchday(page)
  })
  test.afterAll(async () => { await page.close() })

  test('UI-247: a formation changed on Tactics from the pre-match shows on the pre-match after Back', async () => {
    test.setTimeout(MATCH_MS)
    // the timed Play is UI-246's, last in this block; here Play only opens the pre-match
    await expect(page.getByTestId('btn-follow-match')).toHaveCount(0)
    await goKey(page, 'play-matchday').tap()
    await expect(pre(page)).toHaveAttribute('data-ready', 'true')
    const before = await side(page, 'own').getByTestId('prematch-formation').innerText()
    await page.getByTestId('btn-prematch-tactics').tap()
    await expect(page.getByTestId('tactics')).toHaveAttribute('data-ready', 'true')
    const known = await page.locator('[data-testid^="btn-formation-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-formation') ?? ''))
    const others = await page.getByTestId('select-formation').locator('option').evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value).filter(Boolean))
    const target = known.find((f) => f !== before) ?? others.find((f) => f !== before)!
    if (known.includes(target)) await page.getByTestId(`btn-formation-${target}`).tap()
    else await page.getByTestId('select-formation').selectOption(target)
    await expect(page.getByTestId('pitch')).toHaveAttribute('data-formation', target)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    await expect(side(page, 'own').getByTestId('prematch-formation')).toHaveText(target)
    await expect(side(page, 'own').getByTestId('prematch-eleven').getByTestId('prematch-player')).toHaveCount(11)
    // Squad opens from the pre-match too, and Back returns to it
    await page.getByTestId('btn-prematch-squad').tap()
    await expect(page.getByTestId('lineup')).toHaveAttribute('data-ready', 'true')
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
  })

  test("UI-720: the pre-match has no tab bar; its foot reads Squad, then Tactics, on the row over Result only and Watch", async ({}, info) => {
    // Squad, then Tactics; on their own row, over Result only and Watch; the pre-match draws no tab bar and its foot holds the one
    // Watch
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    await expect(page.locator('nav.tabs'), 'the pre-match has no tab bar').toHaveCount(0)
    const box = async (id: string) => (await page.getByTestId(id).boundingBox())!
    const [squad, tactics, only, watch] = [await box('btn-prematch-squad'), await box('btn-prematch-tactics'), await box('btn-result-only'), await box('btn-watch')]
    expect(squad.x, "the foot's Squad before its Tactics").toBeLessThan(tactics.x)
    expect(squad.y + squad.height, 'Squad over Result only').toBeLessThanOrEqual(only.y + 1)
    expect(tactics.y + tactics.height, 'Tactics over Result only').toBeLessThanOrEqual(only.y + 1)
    expect(watch.x, "the foot's Watch on the right of Result only").toBeGreaterThanOrEqual(only.x + only.width - 1)
    expect(Math.abs(watch.y - only.y), "the foot's Watch on Result only's row").toBeLessThanOrEqual(2)
    await expect(page.getByTestId('btn-prematch-squad')).toHaveText(en['prematch.squad'])
    await expect(page.getByTestId('btn-prematch-tactics')).toHaveText(en['prematch.tactics'])
    await expect(page.getByTestId('btn-watch')).toHaveText(en['tab.watch'])
    await page.screenshot({ path: info.outputPath('g143-prematch-phone.png') })
  })

  test("UI-248: the pre-match has no tab bar and its foot holds the one Watch, in the primary colour on the right of Result only; Watch follows the match on the chronicle page, playing", async ({}, info) => {
    test.setTimeout(MATCH_MS * 2)
    const watch = goKey(page, 'watch'), only = page.getByTestId('btn-result-only')
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    for (const viewport of [PHONE.viewport, MATEPAD_LANDSCAPE.viewport]) {
      await page.setViewportSize(viewport)
      await frames(page)
      await expect(page.locator('nav.tabs'), 'the pre-match has no tab bar').toHaveCount(0)
      await expect(page.getByTestId('btn-watch'), 'the foot holds the one Watch').toHaveCount(1)
      await expect(watch).toHaveText(en['tab.watch'])
      await expect(watch).toHaveClass(/\bbtn-primary\b/)
      await expect(only).not.toHaveClass(/\bbtn-primary\b/)
      await expect(watch).toBeEnabled()
      await expect(only).toBeEnabled()
      const [w, o] = [(await watch.boundingBox())!, (await only.boundingBox())!]
      expect(w.x, "the foot's Watch on the right of Result only").toBeGreaterThanOrEqual(o.x + o.width - 1)
      expect(Math.abs(w.y - o.y), "the foot's Watch on Result only's row").toBeLessThanOrEqual(2)
      expect(w.x + w.width, 'Watch inside the right edge').toBeLessThanOrEqual(viewport.width + 0.5)
      expect(w.y + w.height, 'Watch inside the bottom edge').toBeLessThanOrEqual(viewport.height + 0.5)
      expect(o.x, 'Result only inside the left edge').toBeGreaterThanOrEqual(-0.5)
    }
    await page.setViewportSize(PHONE.viewport)
    await frames(page)
    await watch.tap()
    await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
    await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: 30_000 })
    const frame = await (await page.locator(FRAME).elementHandle())!.contentFrame()
    await frame!.waitForFunction('T.figs.length >= 22 && playing')
    await page.screenshot({ path: info.outputPath('chronicle-after-watch-360.png') })
    // the match plays to its end at 8×, each stop resumed or answered with the first bench clone
    const sheet = page.getByTestId('stop-sheet'), result = page.getByTestId('screen-matchday-result')
    const eight = page.frameLocator(FRAME).locator('#speed button[data-v="8"]')
    for (;;) {
      await expect(sheet.or(result).or(page.getByTestId('match-minute')).first()).toBeVisible({ timeout: MATCH_MS })
      if (await result.isVisible()) break
      if (await sheet.isVisible()) {
        await expect(sheet).toHaveAttribute('aria-busy', 'false')
        if (await sheet.getAttribute('data-waits') === 'true') {
          const bench = sheet.locator('[data-place="bench"]:enabled').first()
          if (await bench.count()) { await bench.tap(); await sheet.getByTestId('btn-substitute').tap() } else await sheet.getByTestId('btn-play-short').tap()
        }
        await resumeStop(sheet)
        continue
      }
      if (!(await eight.evaluate((b) => b.classList.contains('on')).catch(() => true))) await eight.tap({ timeout: 2_000 }).catch(() => {})
      await page.waitForTimeout(300)
    }
    await expect(page.getByTestId('result-score')).toHaveText(/^\d+–\d+$/, { timeout: MATCH_MS })
    await throughSummary(page)   // the summary's Continue opens the round's results, whose Continue returns to Home
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-249: Result only plays the matchday without the chronicle and opens its summary, then the round\'s results and Home, whose Result key opens it again', async () => {
    test.setTimeout(MATCH_MS)
    await toMatchday(page)
    const md = Number((await page.getByTestId('home-phase').innerText()).match(/Matchday (\d+)/)![1])
    await goKey(page, 'play-matchday').tap()
    await expect(pre(page)).toHaveAttribute('data-ready', 'true')
    await page.getByTestId('btn-result-only').tap()
    // the match's summary, no chronicle on the way
    await expect(page.getByTestId('screen-matchday-result')).toContainText(String(md), { timeout: MATCH_MS })
    await expect(page.getByTestId('result-own')).toBeVisible()
    await expect(page.getByTestId('screen-match-chronicle')).toHaveCount(0)
    await throughSummary(page)
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(page.getByTestId('home-phase')).toContainText(`Matchday ${md + 1}`, { timeout: MATCH_MS })
    await page.getByTestId('btn-open-result').tap()
    await expect(page.getByTestId('screen-matchday-result')).toContainText(String(md))
    await expect(page.getByTestId('result-own')).toBeVisible({ timeout: MATCH_MS })
    await throughSummary(page)   // the summary's Continue opens the round's results, whose Continue returns to Home
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-250: an illegal lineup disables Watch and Result only on the pre-match with its reason, and the fix key opens Squad', async ({}, info) => {
    test.setTimeout(MATCH_MS)
    await toMatchday(page)
    // the engine judges the lineup illegal: the next career view carries the decision (a formation set on Tactics sends one)
    await page.evaluate(() => { (window as unknown as { __frHold: boolean }).__frHold = true })
    await page.getByTestId('tab-tactics').tap()
    await expect(page.getByTestId('tactics')).toHaveAttribute('data-ready', 'true')
    const now = await page.getByTestId('pitch').getAttribute('data-formation')
    const known = await page.locator('[data-testid^="btn-formation-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-formation') ?? ''))
    const others = await page.getByTestId('select-formation').locator('option').evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value).filter(Boolean))
    const target = known.find((f) => f !== now) ?? others.find((f) => f !== now)!
    if (known.includes(target)) await page.getByTestId(`btn-formation-${target}`).tap()
    else await page.getByTestId('select-formation').selectOption(target)
    const go = page.getByTestId('tab-continue')
    await expect(go).toHaveAttribute('data-hold', 'lineup')
    await expect(go).toHaveAttribute('data-opens', 'pre-match')
    // the tab opens the pre-match, which names the reason and holds both keys
    await go.tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    const hold = page.getByTestId('prematch-hold')
    await expect(hold).toHaveAttribute('data-hold', 'lineup')
    await expect(hold).toContainText(en['decision.lineup-invalid'])
    await expect(hold.locator('li[data-code="size"]')).toHaveCount(1)
    const watch = goKey(page, 'watch')
    await expect(watch).toBeDisabled()
    await expect(page.getByTestId('btn-result-only')).toBeDisabled()
    await expectFits(page)
    await page.screenshot({ path: info.outputPath('prematch-held-360.png'), fullPage: true })
    // the fix key opens Squad; a lineup set there that the engine takes clears the hold, and Back returns to the pre-match
    await page.getByTestId('btn-prematch-fix').tap()
    await expect(page.getByTestId('lineup')).toHaveAttribute('data-ready', 'true')
    await page.evaluate(() => { (window as unknown as { __frHold: boolean }).__frHold = false })
    await lineupAutoPick(page)
    await expect(page.getByTestId('tactics-unsaved')).toHaveCount(0)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-pre-match')).toBeVisible()
    await expect(hold).toHaveCount(0)
    await expect(watch).toBeEnabled()
    await expect(page.getByTestId('btn-result-only')).toBeEnabled()
  })

  // UI-246 runs last: a timed tap that fails under the shared machine's load leaves the rows above run (as UI-227 in chronicle.spec.ts)
  test('UI-246: Play opens the pre-match within P6 at 4× CPU throttling, with both sides face to face and no Follow match', async ({}, info) => {
    test.setTimeout(MATCH_MS)
    await page.getByTestId('btn-back').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await homeSettled(page, 60_000)
    const go = goKey(page, 'play-matchday')
    await expect(go).toHaveAttribute('data-opens', 'pre-match')
    // Home reads the opponent's lineup ahead while it is idle
    await page.waitForTimeout(1_000)
    await throttle(page)
    const t = await measureTap(page, info, 'Play → the pre-match', go, '[data-testid="prematch"][data-ready="true"]')
    await throttle(page, 1)
    expectWithinP6(t)
    const md = await pre(page).getAttribute('data-matchday')
    await expect(page.getByTestId('screen-pre-match').getByRole('heading', { level: 1 })).toHaveText(en['prematch.title'].replace('{matchday}', md!))
    // the subtitle leaves the matchday to the title; a side's table place shows once it has played
    await expect(page.getByTestId('prematch-where')).not.toContainText(`matchday ${md}`)
    await expect(page.getByTestId('prematch-where')).toContainText(' at ')
    for (const s of ['own', 'opponent'] as const) {
      await expect(side(page, s).getByRole('heading', { level: 2 })).not.toBeEmpty()
      await expect(side(page, s).getByTestId('prematch-place')).toHaveCount(md === '1' ? 0 : 1)
      await expect(side(page, s).getByTestId('prematch-formation')).toHaveText(/^\d(-\d)+$/)
      const eleven = side(page, s).getByTestId('prematch-eleven').getByTestId('prematch-player')
      await expect(eleven).toHaveCount(11)
      for (const p of await eleven.all()) {
        await expect(p).toHaveAttribute('data-pos', /^[A-Z]{2,3}$/)
        await expect(p.locator('.pm-name')).not.toBeEmpty()
      }
      await expect(side(page, s).getByTestId('prematch-out').or(side(page, s).getByTestId('prematch-out-none'))).toBeVisible()
      // the missing are headed Unavailable, and an empty list says No one injured or suspended
      await expect(side(page, s).getByTestId('prematch-out-head')).toHaveText(en['prematch.out'])
      const none = side(page, s).getByTestId('prematch-out-none')
      if (await none.count()) await expect(none).toHaveText(en['prematch.out-none'])
    }
    // the opponent's eleven is its auto-pick now, headed as probable; both benches are listed
    await expect(side(page, 'opponent').getByTestId('prematch-lineup-head')).toContainText(en['prematch.probable'])
    await expect(side(page, 'own').getByTestId('prematch-lineup-head')).toContainText(en['prematch.lineup'])
    for (const s of ['own', 'opponent'] as const) {
      expect(await side(page, s).getByTestId('prematch-bench').getByTestId('prematch-player').count()).toBeGreaterThanOrEqual(1)   // the opponent's too
    }
    // each list's columns are named once, in a head over its rows
    for (const list of await page.locator('[data-testid="prematch-eleven"], [data-testid="prematch-bench"]').all()) {
      await expect(list.locator('.table-head')).toHaveCount(1)
      await expect(list.locator('.table-head')).toHaveText(`${en['prematch.col.pos']}${en['prematch.col.player']}`)
    }
    await expect(page.locator('body')).not.toContainText(/follow/i)
    await expectFits(page)
    await page.screenshot({ path: info.outputPath('prematch-360.png'), fullPage: true })
  })

  // UI-375 runs after UI-246, on the pre-match it leaves open; the same page is resized to each screen
  test("UI-375: the opponent's bench is listed under its eleven with as many rows as the engine's bench, at the phone and the MatePad in landscape and portrait", async ({}, info) => {
    test.setTimeout(MATCH_MS)
    await expect(pre(page)).toHaveAttribute('data-ready', 'true')
    const probable = await page.evaluate(() => (window as unknown as { __frProbable?: { bench: { cloneId: number; pos: string }[] } }).__frProbable ?? null)
    expect(probable, 'the engine\'s probable-lineup view').not.toBeNull()
    const engineBench = probable!.bench
    expect(engineBench.length).toBeGreaterThanOrEqual(1)
    const screens = [['phone', PHONE.viewport], ['matepad-landscape', MATEPAD_LANDSCAPE.viewport], ['matepad-portrait', MATEPAD_PORTRAIT.viewport]] as const
    for (const [name, viewport] of screens) {
      await page.setViewportSize(viewport)
      const bench = side(page, 'opponent').getByTestId('prematch-bench')
      await expect(bench).toBeVisible()
      const rows = bench.getByTestId('prematch-player')
      await expect(rows, `${name}: the opponent's bench rows`).toHaveCount(engineBench.length)
      expect(await rows.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-clone'))))).toEqual(engineBench.map((b) => b.cloneId))
      expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-pos')))).toEqual(engineBench.map((b) => b.pos))
      for (const p of await rows.all()) await expect(p.locator('.pm-name')).not.toBeEmpty()
      // the same head as the user's bench: the label, then the columns named once
      const heads = side(page, 'opponent').getByRole('heading', { level: 3 })
      await expect(heads.filter({ hasText: en['prematch.bench'] })).toHaveCount(1)
      await expect(bench.locator('.table-head')).toHaveText(`${en['prematch.col.pos']}${en['prematch.col.player']}`)
      // it sits under the eleven and above the players out
      const y = async (id: string) => (await side(page, 'opponent').getByTestId(id).boundingBox())!.y
      expect(await y('prematch-bench')).toBeGreaterThan(await y('prematch-eleven'))
      const out = side(page, 'opponent').getByTestId('prematch-out').or(side(page, 'opponent').getByTestId('prematch-out-none'))
      expect((await out.boundingBox())!.y).toBeGreaterThan(await y('prematch-bench'))
      await expectFits(page)
      await page.screenshot({ path: info.outputPath(`prematch-both-benches-${name}.png`), fullPage: true })
    }
    await page.setViewportSize(PHONE.viewport)
  })

  test('UI-2527: on both sides the lineup head\'s formation and the dot before it sit on one line at every width from 320 to 440 px and at the MatePad and 1280 px', async () => {
    test.setTimeout(MATCH_MS)
    const screens: { width: number; height: number }[] = []
    for (let w = 320; w <= 440; w += 2) screens.push({ width: w, height: 780 })
    screens.push(MATEPAD_LANDSCAPE.viewport, { width: 1280, height: 800 })
    const lines = (s: 'own' | 'opponent') => side(page, s).getByTestId('prematch-lineup-head').evaluate((h) => {
      const walker = document.createTreeWalker(h, NodeFilter.SHOW_TEXT)
      let dot: Node | null = null
      let at = -1
      let n = walker.nextNode()
      while (n) {
        const i = (n.textContent ?? '').indexOf('·')
        if (i >= 0) { dot = n; at = i; break }
        n = walker.nextNode()
      }
      const f = h.querySelector('[data-testid="prematch-formation"]')
      if (!dot || !f) return -1
      const r = document.createRange()
      r.setStart(dot, at)
      r.setEnd(f, f.childNodes.length)
      const rects = Array.from(r.getClientRects()).filter((x) => x.width > 0)
      if (rects.length === 0) return 0
      const sorted = rects.sort((a, b) => (a.top + a.height / 2) - (b.top + b.height / 2))
      let count = 1
      let prev = sorted[0]!.top + sorted[0]!.height / 2
      for (const rect of sorted.slice(1)) {
        const centre = rect.top + rect.height / 2
        if (centre - prev > rect.height / 2) count++
        prev = centre
      }
      return count
    })
    const split: [number, string, number][] = []
    try {
      for (const viewport of screens) {
        await page.setViewportSize(viewport)
        await frames(page)
        for (const s of ['own', 'opponent'] as const) {
          const count = await lines(s)
          if (count !== 1) split.push([viewport.width, s, count])
        }
      }
    } finally { await page.setViewportSize(PHONE.viewport) }
    expect(split, 'formation split from its dot or onto two lines').toEqual([])
  })

  test('UI-2526: on both sides the manager\'s name sits one text line under "Manager:", as a second line of text, the two sides alike, at the phone and the MatePad in landscape', async ({}, info) => {
    test.setTimeout(MATCH_MS)
    await expect(pre(page)).toHaveAttribute('data-ready', 'true')
    const label = en['people.manager'].split('{name}')[0].trim()
    const measure = (s: 'own' | 'opponent') => side(page, s).getByTestId('prematch-manager').evaluate((p, label) => {
      const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT)
      let node: Node | null = null
      while ((node = walker.nextNode())) {
        if ((node.textContent ?? '').includes(label)) break
      }
      if (!node) return null
      const at = (node.textContent ?? '').indexOf(label)
      const range = document.createRange()
      range.setStart(node, at)
      range.setEnd(node, at + label.length)
      const box = range.getBoundingClientRect()
      const key = p.querySelector('[data-testid="manager-key"]')
      if (!key) return null
      const keyWalker = document.createTreeWalker(key, NodeFilter.SHOW_TEXT)
      let nameTop = Infinity
      let n = keyWalker.nextNode()
      while (n) {
        const r = document.createRange()
        r.selectNodeContents(n)
        for (const rect of Array.from(r.getClientRects())) {
          if (rect.width > 0 && rect.height > 0) nameTop = Math.min(nameTop, rect.top)
        }
        n = keyWalker.nextNode()
      }
      if (!Number.isFinite(nameTop)) return null
      // the paragraph's line height: the font's text box (24 px at 15 px) is taller than the 21 px line, so the text boxes of two
      // lines overlap and the name's place is read from one top to the other
      return { labelTop: box.top, nameTop, line: parseFloat(getComputedStyle(p).lineHeight) }
    }, label)
    try {
      for (const [name, viewport] of [['phone', PHONE.viewport], ['phone-412', { width: 412, height: 915 }], ['matepad-landscape', MATEPAD_LANDSCAPE.viewport], ['matepad-1280', { width: 1280, height: 800 }]] as const) {
        await page.setViewportSize(viewport)
        await frames(page)
        const steps: number[] = []
        for (const s of ['own', 'opponent'] as const) {
          const m = await measure(s)
          expect(m, `${name} ${s}: the manager line`).not.toBeNull()
          expect(m!.line, `${name} ${s}: the paragraph's line height`).toBeGreaterThan(0)
          const step = m!.nameTop - m!.labelTop
          expect(Math.abs(step - m!.line), `${name} ${s}: the name ${step} px under the label's top, a line being ${m!.line} px`).toBeLessThanOrEqual(1)
          steps.push(step)
        }
        expect(Math.abs(steps[0]! - steps[1]!), `${name}: the two sides alike`).toBeLessThanOrEqual(1)
        await expectFits(page)
        await side(page, 'own').getByTestId('prematch-manager').scrollIntoViewIfNeeded()
        await page.screenshot({ path: info.outputPath(`prematch-manager-${name}.png`) })
      }
    } finally { await page.setViewportSize(PHONE.viewport) }
  })
})
