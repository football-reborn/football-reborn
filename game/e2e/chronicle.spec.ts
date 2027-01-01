// The followed match on the chronicle's page, which the screen hosts in a frame (/match-page.html): specs/game-ui-match.tsv
// UI-123…UI-126, UI-186, UI-225…UI-229, UI-230 and UI-232, UI-251 and UI-252, UI-265…UI-267 (the sheet's sticky bar, the score
// header's names). Three careers on seed e2e-1 on the phone, 360×780 at DPR 3 with an Android browser. A match is followed from the
// pre-match's Watch. The first follows matchday 1 to its end and stops matchday 2 for a substitution, a minute every 40 ms, reads
// the sheet's figures, leaves the match midway and comes back to it; the second plays with Result only up to the first matchday
// whose followed match stops for an injury of the user's (chronicle-ref.ts), follows it to that stop, answers it and plays it to
// its end at 8×; the third follows matchday 1 at the page's own pace from the pre-match's Watch, timed at 4× CPU throttling, stops
// it, moves through it with the page's minute and pace keys, and last measures its frames at 2× (UI-227), so a slow machine fails
// that row alone.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

import { devices, expect, test, type Frame, type Page, type TestInfo } from '@playwright/test'

import { roleLabel } from '../src/components/RoleShirt.tsx'
import { en } from '../src/i18n/en.ts'
import { bootReady, goKey, homeSettled, newCareer, nextWindowDay, playMatchday, throughSummary, watchMatchday } from './flow.ts'
import { TAP_BUDGET_MS, expectWithinP6, measureTap, throttle, type Timing } from './p6.ts'

const SEED = 'e2e-1'
const REF = fileURLToPath(new URL('./chronicle-ref.ts', import.meta.url))
const MATCH_MS = 180_000
/** the phone: 360×780 at DPR 3, an Android browser. */
const PHONE = { viewport: { width: 360, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: devices['Pixel 7'].userAgent }
const FRAME = '[data-testid="match-frame"]'
const SHEET = '[data-testid="stop-sheet"]'
/** the sheet's sticky bar, painted with the sheet's frame at Stop's tap (UI-124). */
const BAR = '[data-testid="stop-sheet"] [data-testid="stop-bar"]'
/** The codes of the pack's people who are referees alone (WM-236), read from the runtime pack the game loads. */
const REFEREE_CODES: Set<string> = (() => {
  const pack = JSON.parse(gunzipSync(readFileSync(fileURLToPath(new URL('../../build/runtime-pack.json.gz', import.meta.url)))).toString('utf8'))
  const byId = new Map<number, string>(pack.people.map((p: { id: number; dnaCode: string }) => [p.id, p.dnaCode]))
  return new Set((pack.referees ?? []).map((r: { person: number }) => byId.get(r.person)!))
})()
/** Each fictional club of the runtime pack by name, with its kits and colours as the match's record carries them. */
interface PackClub { name: string; homeKit?: unknown; awayKit?: unknown; primaryColour: string; secondaryColour: string }
const CLUBS: Map<string, PackClub> = (() => {
  const pack = JSON.parse(gunzipSync(readFileSync(fileURLToPath(new URL('../../build/runtime-pack.json.gz', import.meta.url)))).toString('utf8'))
  return new Map((pack.fictionalClubs as PackClub[]).map((c) => [c.name, c]))
})()

interface Started { clubId: number; coachId: number; firstName: string }

/** Start → the first coach → his first name → Draw all → the suggested club → Start career → Auto-complete → Home; the clock at `pace` ms a minute, or the page's own. */
async function toHome(page: Page, pace: number | null = 40): Promise<Started> {
  await page.goto(`/?seed=${SEED}${pace ? `&pace=${pace}` : ''}`)
  await bootReady(page)
  await newCareer(page)
  const coachRow = page.locator('[data-testid^="row-coach-"]').first()
  const coachId = Number((await coachRow.getAttribute('data-testid'))!.replace('row-coach-', ''))
  await coachRow.tap()
  await page.getByTestId('btn-choose-coach').tap()
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
  const firstName = await page.getByTestId('input-first-name').inputValue()
  await page.getByTestId('btn-draw-world').tap()
  await page.getByTestId('btn-tt-continue').tap()
  await page.getByTestId('btn-draw-all').tap()
  const selected = page.locator('[data-testid^="row-club-"][aria-pressed="true"]')
  await expect(selected).toHaveCount(1)
  const clubId = Number((await selected.getAttribute('data-testid'))!.replace('row-club-', ''))
  await page.getByTestId('btn-start-career').tap()
  await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await page.getByTestId('btn-auto-complete').tap()
  await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  return { clubId, coachId, firstName }
}

/** Next window day until Play matchday shows. */
async function toMatchday(page: Page): Promise<void> {
  for (;;) {
    await homeSettled(page, 60_000)
    if (await goKey(page, 'play-matchday').isVisible()) return
    await nextWindowDay(page)
  }
}

const sheet = (page: Page) => page.getByTestId('stop-sheet')
const result = (page: Page) => page.getByTestId('screen-matchday-result')
/** The chronicle page's own controls, in the screen's frame. */
const onPage = (page: Page) => page.frameLocator(FRAME)
/** The chronicle page's frame, to read the page's state; a new screen mounts a new one. */
async function pitch(page: Page): Promise<Frame> {
  const frame = await (await page.locator(FRAME).elementHandle())?.contentFrame()
  if (!frame) throw new Error('no chronicle frame')
  return frame
}
/** The minute the page shows, as the screen mirrors it. */
const shownMinute = async (page: Page) => Number(await page.getByTestId('match-minute').getAttribute('data-minute'))

/** no Result: the date's matches of the user's played to their end at 8×, each stop answered, until the result screen opens. */
async function toFullTime(page: Page): Promise<void> {
  const eight = onPage(page).locator('#speed button[data-v="8"]')
  for (;;) {
    await expect(sheet(page).or(result(page)).or(page.getByTestId('match-minute')).first()).toBeVisible({ timeout: MATCH_MS })
    if (await result(page).isVisible()) return
    if (await sheet(page).isVisible()) { await answerStop(page); continue }
    if (!(await eight.evaluate((b) => b.classList.contains('on')).catch(() => true))) await eight.tap({ timeout: 2_000 }).catch(() => {})
    await page.waitForTimeout(300)
  }
}

/** the sheet's sticky bar holds Confirm and Cancel while a substitution's preview is open, Resume otherwise, each key in the
 * screen's view and not covered, so that no scroll is needed to reach it. */
async function expectBar(page: Page, holds: 'confirm' | 'resume'): Promise<void> {
  const bar = page.locator(BAR)
  const keys = holds === 'confirm' ? ['btn-sub-cancel', 'btn-substitute'] : ['btn-stop-resume']
  const absent = holds === 'confirm' ? ['btn-stop-resume'] : ['btn-sub-cancel', 'btn-substitute']
  for (const id of absent) await expect(bar.getByTestId(id)).toHaveCount(0)
  for (const id of keys) await expect(bar.getByTestId(id)).toBeVisible()
  if (holds === 'confirm') await expect(bar.getByTestId('btn-substitute')).toHaveText(en['match.confirm'])
  const seen = await bar.evaluate((el, ids) => ids.map((id) => {
    const b = el.querySelector<HTMLElement>(`[data-testid="${id}"]`)!, r = b.getBoundingClientRect()
    const inside = r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight + 0.5 && r.right <= innerWidth + 0.5
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return inside && !!hit && b.contains(hit) ? '' : `${id} at ${Math.round(r.top)}–${Math.round(r.bottom)} of ${innerHeight}, ${hit === b || (hit && b.contains(hit)) ? 'on top' : 'covered'}`
  }).filter(Boolean), keys)
  expect(seen, 'the bar\'s keys in view').toEqual([])
}

/** Answers a stop, once the sheet holds the engine's stop: an injury with the first bench clone (or a man short), then Resume. */
async function answerStop(page: Page): Promise<void> {
  await expect(sheet(page)).toHaveAttribute('aria-busy', 'false')
  if (await sheet(page).getAttribute('data-waits') === 'true') {
    const bench = sheet(page).locator('[data-place="bench"]:enabled').first()
    if (await bench.count()) {
      await bench.tap()
      await expectBar(page, 'confirm')   // at every injury answered this way, Confirm stands in the sticky bar
      await sheet(page).getByTestId('btn-substitute').tap()
    } else await sheet(page).getByTestId('btn-play-short').tap()
    await expect(sheet(page)).toHaveAttribute('data-waits', 'false')
  }
  await expectBar(page, 'resume')   // half-time's sheet and every other holds Resume in the sticky bar
  await sheet(page).getByTestId('btn-stop-resume').tap()
  await expect(sheet(page)).toHaveCount(0)
  await expect(onPage(page).locator('#stop')).toHaveAttribute('aria-pressed', 'false')
}

/** Waits for the page's minute to pass the one it shows, answering a stop met on the way (half-time). */
async function playsOn(page: Page): Promise<void> {
  const from = await shownMinute(page)
  await expect.poll(async () => {
    if (await sheet(page).isVisible()) await answerStop(page)
    return shownMinute(page)
  }, { timeout: 60_000 }).toBeGreaterThan(from)
}

/** Taps the page's Stop and returns its timing from the tap to the stop sheet on the screen. The page keeps its clock at the tap's
 * pointerdown and click in `__tap`, and the screen the time the sheet fills with the engine's stop in `__filled`. A stop of the
 * match's own (half-time, an injury) whose sheet opens before the tap lands is answered, and Stop is tapped again in the play that
 * follows; on a loaded machine the match reached half-time between the minute read and the tap, and the tap waited behind the
 * half-time sheet until the test's timeout. */
async function tapStop(page: Page, info: TestInfo, name: string) {
  for (;;) {
    await expect(onPage(page).locator('#stop')).toHaveAttribute('aria-pressed', 'false')
    const frame = await pitch(page)
    await frame.evaluate(`(() => {
      const w = window, at = (k) => (e) => { if ($('stop').contains(e.target)) { w.__tap[k] = tau; w.__tap[k + 'At'] = performance.timeOrigin + performance.now() } }
      w.__tap = {}
      if (!w.__tapOn) { w.__tapOn = true; addEventListener('pointerdown', at('down'), { capture: true }); addEventListener('click', at('click'), { capture: true }) }
    })()`)
    await page.evaluate((sel) => {
      const w = window as unknown as { __filled: number | null }
      w.__filled = null
      const seen = new MutationObserver(() => {
        if (!document.querySelector(`${sel}:not([aria-busy="true"])`)) return
        w.__filled = performance.timeOrigin + performance.now()
        seen.disconnect()
      })
      seen.observe(document.body, { subtree: true, childList: true, attributes: true })
    }, SHEET)
    let t: Timing
    try {
      t = await measureTap(frame, info, name, onPage(page).locator('#stop'), { top: BAR }, 30_000)
    } catch (e) {
      if (!(await sheet(page).isVisible()) || (await sheet(page).getAttribute('data-cause')) === 'user') throw e
      await answerStop(page)
      continue
    }
    await expect(page.locator(`${SHEET}:not([aria-busy="true"])`)).toBeVisible()
    const down = await frame.evaluate('__tap.downAt') as number, filled = await page.evaluate('__filled') as number
    info.annotations.push({ type: 'p6', description: JSON.stringify({ name: `${name}: tap to the sheet filled`, ready: Math.round(filled - down) }) })
    return t
  }
}

/** The page's play: its clock, whether it plays, the clock at Stop's tap, and where every clone and the ball stand. */
const STILL = `({ tau, playing, tap: window.__tap, figs: T.figs.map((f) => [f.x, f.y]), ball: [B.x, B.y] })`
interface Still { tau: number; playing: boolean; tap: { down: number; click: number }; figs: number[][]; ball: number[] }

/** The page's state: every clone placed, the camera set, and the shirts, shorts and socks it draws each side in. */
const DRAWN = `(() => ({
  figs: T.figs.length, placed: T.figs.every((f) => Number.isFinite(f.x) && Number.isFinite(f.y)), cam: Number.isFinite(cam.s) && Number.isFinite(cam.x),
  names: [$('hn').title, $('an').title], kit: M[0].kit.slice(0, 2).map((k) => [k.shirt, k.shorts, k.socks]),
}))()`
/** The kits the page's rule (kits.mjs) gives two clubs of the runtime pack. */
const KITS_OF = (h: PackClub, a: PackClub) => `E_KITS.matchKit(${[h, a].map((c) => JSON.stringify({ home: c.homeKit ?? null, away: c.awayKit ?? null, colours: [c.primaryColour, c.secondaryColour] })).join(', ')}).kit.slice(0, 2).map((k) => [k.shirt, k.shorts, k.socks])`

test.describe.serial('the followed match', () => {
  let page: Page
  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage(PHONE)
    await toHome(page)
    await toMatchday(page)
  })
  test.afterAll(async () => { await page.close() })

  test('UI-225: a followed match plays on the chronicle page, which draws both sides\' clones in their clubs\' kits from the runtime pack', async ({}, info) => {
    test.setTimeout(MATCH_MS)
    // Simulate to… sits in the Next row and Home has no Follow match; the sixth tab opens the pre-match, whose Watch follows it
    await expect(page.getByTestId('home-next-keys').getByTestId('btn-simulate')).toBeVisible()
    await expect(page.getByTestId('btn-follow-match')).toHaveCount(0)
    await expect(goKey(page, 'play-matchday')).toHaveAttribute('data-opens', 'pre-match')
    await watchMatchday(page)
    await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: 30_000 })
    const frame = await pitch(page)
    await frame.waitForFunction('T.figs.length >= 22')
    const drawn = await frame.evaluate(DRAWN) as { figs: number; placed: boolean; cam: boolean; names: string[]; kit: string[][] }
    expect(drawn.placed, 'every clone on the pitch has a place').toBe(true)
    expect(drawn.cam, 'the camera is set').toBe(true)
    const clubs = drawn.names.map((n) => CLUBS.get(n)!)
    expect(clubs.every(Boolean), drawn.names.join(' v ')).toBe(true)
    expect(clubs.some((c) => c.homeKit), 'a side whose club has its kit in the pack').toBe(true)
    expect(drawn.kit).toEqual(await frame.evaluate(KITS_OF(clubs[0], clubs[1])))
    await page.screenshot({ path: info.outputPath('chronicle-360.png') })
  })

  test('UI-266: the score header fits each club\'s name on whole words: no word breaks across two lines, the type no smaller than the label size, and every name whole (a name too long beside the score puts the clubs one under the other)', async ({}, info) => {
    const frame = await pitch(page)
    const names = [...CLUBS.keys()]
    const longest = names.reduce((a, b) => (b.length > a.length ? b : a))
    const wordOf = (n: string) => Math.max(...n.split(' ').map((w) => w.length))
    const longWord = names.reduce((a, b) => (wordOf(b) > wordOf(a) ? b : a))
    const kept = await frame.evaluate('[...m.names]') as string[]
    const label = await frame.evaluate(`parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fr-type-label'))`) as number
    for (const pair of [[longest, longWord], [longWord, longest], kept]) {
      await frame.evaluate(`m.names = ${JSON.stringify(pair)}; clubText()`)
      const seen = await frame.evaluate(`['hn', 'an'].map((id) => {
        const e = $(id), text = e.textContent, words = [], node = e.firstChild
        let at = 0
        for (const w of text.split(' ')) { if (w) { const r = document.createRange(); r.setStart(node, at); r.setEnd(node, at + w.length); words.push({ w, tops: new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size }) } at += w.length + 1 }
        const all = document.createRange(); all.selectNodeContents(e)
        return { full: e.title, text, size: parseFloat(getComputedStyle(e).fontSize), words, lines: new Set([...all.getClientRects()].map((q) => Math.round(q.top))).size, over: e.scrollWidth - e.clientWidth }
      })`) as { full: string; text: string; size: number; words: { w: string; tops: number }[]; lines: number; over: number }[]
      for (const n of seen) {
        expect(n.words.filter((w) => w.tops > 1).map((w) => w.w), `${n.full}: no word on two lines`).toEqual([])
        expect(n.size, `${n.full}: the type`).toBeGreaterThanOrEqual(label)
        expect(n.lines, `${n.full}: lines`).toBeLessThanOrEqual(2)
        expect(n.over, `${n.full}: nothing runs out of its box`).toBeLessThanOrEqual(1)
        // never an ellipsis; a name too long beside the score has the board's width less the score's (`.board.long`)
        expect(n.text, `${n.full}: whole`).toBe(n.full)
      }
      if (pair[0] === longest) await page.screenshot({ path: info.outputPath('header-longest-360.png'), clip: { x: 0, y: 0, width: 360, height: 140 } })
    }
  })

  test('UI-123: the followed match runs on the page to its end, its minute and score mirrored by the screen, and the end opens the result screen with that score', async () => {
    test.setTimeout(MATCH_MS * 2)
    let lastScore = ''
    for (;;) {
      await expect(sheet(page).or(result(page)).or(page.getByTestId('match-minute')).first()).toBeVisible()
      if (await result(page).isVisible()) break
      if (await sheet(page).isVisible()) { await answerStop(page); continue }
      const board = page.getByTestId('match-score')
      if (await board.count()) {
        // the board leaves with the match's end between count and its read; a read that finds no board goes round again
        const home = await board.getAttribute('data-home', { timeout: 1_000 }).catch(() => null)
        const away = await board.getAttribute('data-away', { timeout: 1_000 }).catch(() => null)
        if (home === null || away === null) continue
        lastScore = `${home}–${away}`
        const frame = await pitch(page).catch(() => null)
        const now = await frame?.evaluate(`({ placed: T.figs.every((f) => Number.isFinite(f.x) && Number.isFinite(f.y)), say: $('say').textContent })`).catch(() => null) as { placed: boolean; say: string } | null
        if (now) {
          expect(now.placed, 'every clone on the pitch has a place').toBe(true)
          expect(now.say, 'the line names its clones').not.toMatch(/[⟦{]/)
        }
      }
      await page.waitForTimeout(300)
    }
    await expect(page.getByTestId('result-score')).toBeVisible({ timeout: MATCH_MS })
    if (lastScore) expect((await page.getByTestId('result-score').innerText()).split('–').map(Number).reduce((a, b) => a + b))
      .toBeGreaterThanOrEqual(lastScore.split('–').map(Number).reduce((a, b) => a + b))
    await throughSummary(page)   // the summary's Continue opens the round's results, whose Continue returns to Home
    await expect(page.getByTestId('screen-home')).toBeVisible()
  })

  test('UI-252: every rating and form on the sheet is on the half-point, under one head naming the columns', async ({}, info) => {
    test.setTimeout(MATCH_MS * 2)
    await toMatchday(page)
    await watchMatchday(page)
    // in a world where every club played its friendlies an injury of the user's stops matchday 2 at 11'; an engine stop of the
    // first quarter hour is answered first, so the Stop below opens the user's own sheet
    const minute = page.getByTestId('match-minute')
    await expect.poll(async () => (await sheet(page).isVisible()) || Number(await minute.getAttribute('data-minute')) >= 12, { timeout: 30_000, intervals: [50] }).toBe(true)
    if (await sheet(page).isVisible()) await answerStop(page)
    await expect(minute).toHaveAttribute('data-minute', /^([3-9]|[1-3]\d)$/, { timeout: 30_000 })
    await tapStop(page, info, 'Stop → the sheet, untimed')
    await expect(sheet(page)).toHaveAttribute('aria-busy', 'false')
    const figures = async (id: string) => (await sheet(page).getByTestId(id).evaluateAll((els) => els.map((e) => e.getAttribute('data-value') ?? ''))).filter(Boolean)
    const ratings = await figures('rating'), forms = await figures('form')
    expect(ratings.length).toBeGreaterThanOrEqual(11)
    expect(forms.length, 'the clones who played matchday 1 have a form').toBeGreaterThanOrEqual(1)
    for (const v of [...ratings, ...forms]) expect(v, 'a figure on the half-point').toMatch(/^\d+\.[05]$/)
    // the columns are named once, over the rows
    const head = sheet(page).getByTestId('stop-head')
    await expect(head).toHaveCount(1)
    await expect(head).toHaveText([en['prematch.col.pos'], en['prematch.col.player'], en['match.col.rating'], en['match.col.condition'], en['match.col.form']].join(''))
    expect(await sheet(page).locator('[data-testid^="stop-clone-"]').first().innerText()).not.toContain(en['match.col.rating'])
  })

  test('UI-254: at the user\'s Stop the sheet shows the formation on the pitch and the bench under one head; a pitch clone selected names each bench clone\'s and each other pitch clone\'s level for his slot, and his own row his level in his slot; a bench clone shows on the slot with his level and condition before Confirm, which brings him on', async () => {
    const sp = sheet(page).getByTestId('stop-pitch'), words = [1, 2, 3, 4].map((l) => en[`lineup.fit.${l}` as keyof typeof en])
    await expect(sp.locator('[data-testid^="slot-"][data-slot]:not([data-clone=""])')).toHaveCount(11)
    await expect(sp.getByTestId('pitch')).toHaveAttribute('data-formation', /^\d(-\d)+$/)
    await expect(sheet(page).getByTestId('stop-head')).toHaveCount(1)
    await expect(sheet(page).getByTestId('bench-fit')).toHaveCount(0)
    const slot5 = sp.getByTestId('slot-5'), outId = (await slot5.getAttribute('data-clone'))!, at = (await slot5.getAttribute('data-slot'))!
    await slot5.tap()
    await expect(sp).toHaveAttribute('data-selected', '5')
    const bench = sheet(page).locator('[data-place="bench"]')
    expect(await bench.count()).toBeGreaterThan(0)
    await expect(sheet(page).getByTestId('bench-fit')).toHaveCount(await bench.count())
    for (const w of await sheet(page).getByTestId('bench-fit').allTextContents()) expect(words).toContain(w)
    // every bench row and every other pitch row (not sent off) names his level for the selected slot; the selected clone's row
    // names his own level in his slot
    const fitRows = sheet(page).locator('[data-place="bench"], [data-place="pitch"], [data-place="injured"]')
    const fitCount = await fitRows.count()
    expect(fitCount).toBeGreaterThan(await bench.count())
    await expect(fitRows.getByTestId('row-fit')).toHaveCount(fitCount)
    for (const row of await fitRows.all()) {
      const fit = row.getByTestId('row-fit')
      const level = Number(await fit.getAttribute('data-level'))
      const word = await fit.innerText()
      expect([1, 2, 3, 4]).toContain(level)
      expect(words).toContain(word)
      expect(word, `row-fit of ${await row.getAttribute('data-testid')}`).toBe(roleLabel(level, null))
      // the role shirt in the level's colour before the word, the two on one line that ends before the rating
      await expect(fit.locator('svg polygon')).toHaveClass(`role-shirt-${level}`)
      const at = (await fit.boundingBox())!, rating = (await row.getByTestId('rating').boundingBox())!
      expect(at.height, 'one line').toBeLessThan(24)
      expect(at.x + at.width, 'clear of the rating').toBeLessThanOrEqual(rating.x)
    }
    if (process.env.G206_SHOTS) {
      for (const [name, width, height] of [['phone', 360, 780], ['tablet', 1200, 673]] as const) {
        await page.setViewportSize({ width, height })
        for (const place of ['pitch', 'bench']) {
          await sheet(page).locator(`[data-place="${place}"]`).first().evaluate((e) => e.scrollIntoView({ block: 'start' }))
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
          await page.screenshot({ path: `${process.env.G206_SHOTS}/${name}-${place}.png` })
        }
      }
      await page.setViewportSize(PHONE.viewport)
    }
    await expect(sheet(page).getByTestId(`stop-clone-${outId}`).getByTestId('row-fit')).toHaveCount(1)
    const inId = (await bench.first().getAttribute('data-testid'))!.replace('stop-clone-', '')
    await bench.first().tap()
    const preview = sheet(page).getByTestId('sub-preview')
    await expect(preview).toHaveAttribute('data-clone', inId)
    await expect(preview).toHaveAttribute('data-slot', at)
    await expect(preview).toContainText(new RegExp(`(${words.join('|')}), condition \\d+`))
    await expect(slot5).toHaveAttribute('data-clone', inId)
    await expect(sheet(page).getByTestId('btn-substitute')).toHaveText(en['match.confirm'])
    await sheet(page).getByTestId('stop-formation').scrollIntoViewIfNeeded()
    await page.screenshot({ path: test.info().outputPath('stop-sheet-preview-360.png') })
    const left = Number(await sheet(page).getByTestId('subs-left').getAttribute('data-count'))
    await sheet(page).getByTestId('btn-substitute').tap()
    await expect(sheet(page).getByTestId('subs-left')).toHaveAttribute('data-count', String(left - 1))
    if (await sheet(page).getAttribute('data-cause') === 'user') {   // called at the user's own Changes, made at the first stoppage of play
      await expect(sheet(page).getByTestId(`called-${inId}`)).toHaveAttribute('data-out', outId)
      await expect(sheet(page).getByTestId(`stop-clone-${inId}`)).toHaveAttribute('data-place', 'bench')
      await expect(sheet(page).getByTestId(`stop-clone-${inId}`)).toBeDisabled()
      await expect(slot5).toHaveAttribute('data-clone', outId)
    } else {
      await expect(sheet(page).getByTestId(`stop-clone-${inId}`)).toHaveAttribute('data-place', 'pitch')
      await expect(sheet(page).getByTestId(`stop-clone-${outId}`)).toHaveAttribute('data-place', 'off')
      await expect(slot5).toHaveAttribute('data-clone', inId)
    }
    await expect(preview).toHaveCount(0)
  })

  test('UI-265: the sheet\'s sticky bar holds Confirm and Cancel while a substitution\'s preview is open, in view with no scroll, and Resume otherwise; Cancel puts the slot\'s clone back', async ({}, info) => {
    const sp = sheet(page).getByTestId('stop-pitch'), slot = sp.getByTestId('slot-6')
    await expectBar(page, 'resume')
    const was = (await slot.getAttribute('data-clone'))!
    await slot.tap()
    await expect(sp).toHaveAttribute('data-selected', '6')
    await expectBar(page, 'resume')
    const bench = sheet(page).locator('[data-place="bench"]:enabled').first()
    const inId = (await bench.getAttribute('data-testid'))!.replace('stop-clone-', '')
    await bench.tap()
    await expect(sheet(page).getByTestId('sub-preview')).toHaveAttribute('data-clone', inId)
    await expectBar(page, 'confirm')
    await page.screenshot({ path: info.outputPath('stop-sheet-confirm-360.png') })
    await page.locator(BAR).getByTestId('btn-sub-cancel').tap()
    await expect(sheet(page).getByTestId('sub-preview')).toHaveCount(0)
    await expect(slot).toHaveAttribute('data-clone', was)
    await expect(sp).toHaveAttribute('data-selected', '6')
    await expectBar(page, 'resume')
    await slot.tap()
    await expect(sp).toHaveAttribute('data-selected', '')
  })

  test('UI-255: at a stop two pitch clones tapped swap their positions, a formation picked carries the eleven onto it, and after Resume the page draws the new places', async ({}, info) => {
    const sp = sheet(page).getByTestId('stop-pitch'), frame = await pitch(page)
    const before = await frame.evaluate('JSON.stringify(m.slots[m.stopSide])')
    const now = await sp.locator('[data-testid^="slot-"][data-slot]').evaluateAll((els) => els.sort((x, y) => Number(x.getAttribute('data-testid')!.slice(5)) - Number(y.getAttribute('data-testid')!.slice(5))).map((e) => [e.getAttribute('data-slot')!, e.getAttribute('data-clone')!]))
    const a = 1, b = now.findIndex(([x], k) => k > 1 && x !== now[1][0])
    await sp.getByTestId(`slot-${a}`).tap()
    await sp.getByTestId(`slot-${b}`).tap()
    await expect(sp.getByTestId(`slot-${a}`)).toHaveAttribute('data-slot', now[b][0])
    await expect(sp.getByTestId(`slot-${a}`)).toHaveAttribute('data-clone', now[a][1])
    await expect(sp.getByTestId(`slot-${b}`)).toHaveAttribute('data-slot', now[a][0])
    await expect(sp.getByTestId(`slot-${b}`)).toHaveAttribute('data-clone', now[b][1])
    const current = (await sp.getByTestId('pitch').getAttribute('data-formation'))!
    const select = sheet(page).getByTestId('stop-formation')
    const to = (await select.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value))).find((f) => f !== current)!
    await select.selectOption(to)
    await expect(sp.getByTestId('pitch')).toHaveAttribute('data-formation', to)
    await expect(sp.locator('[data-testid^="slot-"][data-slot]:not([data-clone=""])')).toHaveCount(11)
    await page.screenshot({ path: test.info().outputPath('stop-sheet-formation-360.png') })
    const shown = JSON.stringify(await sp.locator('[data-testid^="slot-"][data-slot]').evaluateAll((els) => els.sort((x, y) => Number(x.getAttribute('data-testid')!.slice(5)) - Number(y.getAttribute('data-testid')!.slice(5))).map((e) => e.getAttribute('data-slot'))))
    expect(shown).not.toBe(before)
    await sheet(page).getByTestId('btn-stop-resume').tap()
    await expect(sheet(page)).toHaveCount(0)
    await expect.poll(() => frame.evaluate('m.formations[m.stopSide]')).toBe(to)
    expect(await frame.evaluate('JSON.stringify(m.slots[m.stopSide])'), 'the page draws the sheet\'s places').toBe(shown)
    await playsOn(page)
    // Changes opens the sheet for UI-251; a stop of the match's own may open it first, and either sheet carries the places
    await expect(async () => {
      if (!(await sheet(page).isVisible())) await onPage(page).locator('#stop').click({ timeout: 2_000 })
      await expect(sheet(page)).toBeVisible({ timeout: 2_000 })
    }).toPass({ timeout: 60_000 })
    await expect(sheet(page)).toHaveAttribute('aria-busy', 'false')
    await expect(sheet(page).getByTestId('stop-pitch').getByTestId('pitch')).toHaveAttribute('data-formation', to)
  })

  test('UI-251: no Result on the page or its sheet and no Back on the page; the back gesture leaves the chronicle on screen, playing on from the minute it showed, to full time', async () => {
    test.setTimeout(MATCH_MS * 2)
    await expect(sheet(page).getByTestId('btn-stop-result')).toHaveCount(0)
    await expect(onPage(page).getByTestId('btn-match-result')).toHaveCount(0)
    await answerStop(page)
    await playsOn(page)
    // the half-time sheet can open over the page as Play is tapped: it is answered and Play tapped again
    await expect(async () => {
      if (await sheet(page).isVisible()) await answerStop(page)
      await onPage(page).locator('#play').tap({ timeout: 5_000 })
    }).toPass({ timeout: 60_000 })
    await (await pitch(page)).waitForFunction('!playing')
    const left = await shownMinute(page)
    // the page has no Back; the phone's back gesture leaves the match on screen
    await expect(onPage(page).getByTestId('btn-match-back')).toHaveCount(0)
    await page.goBack()
    await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
    await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: 30_000 })
    expect(await shownMinute(page), 'the page plays on from the minute left').toBeGreaterThanOrEqual(left)
    expect(await shownMinute(page), 'not from the start').toBeGreaterThan(2)
    await onPage(page).locator('#play').tap()
    await playsOn(page)
    await toFullTime(page)
    await expect(page.getByTestId('result-score')).toHaveText(/^\d+–\d+$/)
    await throughSummary(page)   // the summary's Continue opens the round's results, whose Continue returns to Home
    await expect(page.getByTestId('screen-home')).toBeVisible()
    await expect(goKey(page, 'match')).toHaveCount(0)
  })

  // UI-124 runs last in its block: its timed Stop, failing under the shared machine's load, leaves UI-252 and UI-251 run
  test('UI-124: Stop opens the sheet with rating, condition and form for every clone, no percentage anywhere; a substitution applies from the next minute', async ({}, info) => {
    test.setTimeout(MATCH_MS * 2)
    await toMatchday(page)
    await watchMatchday(page)
    await expect(page.getByTestId('match-minute')).toHaveAttribute('data-minute', /^([3-9]|[1-3]\d)$/, { timeout: 30_000 })
    await throttle(page)
    const t = await tapStop(page, info, 'Stop → the sheet')
    await throttle(page, 1)
    expectWithinP6(t)
    expect(t.ready, 'Stop: tap to the sheet').toBeLessThanOrEqual(TAP_BUDGET_MS)
    await expect(sheet(page)).toHaveAttribute('aria-busy', 'false')
    const rows = sheet(page).locator('[data-testid^="stop-clone-"]')
    expect(await rows.count()).toBeGreaterThanOrEqual(11)
    for (const row of await rows.all()) {
      const place = await row.getAttribute('data-place')
      const rating = await row.getByTestId('rating').getAttribute('data-value')
      if (place === 'bench') expect(rating).toBe('')
      else expect(Number(rating)).toBeGreaterThanOrEqual(3)
      await expect(row.getByTestId('condition')).toBeVisible()
      await expect(row.getByTestId('form')).toBeVisible()
    }
    expect(await page.locator('body').innerText()).not.toContain('%')
    const left = Number(await sheet(page).getByTestId('subs-left').getAttribute('data-count'))
    const out = sheet(page).locator('[data-place="pitch"]').nth(5)
    const outId = (await out.getAttribute('data-testid'))!
    const inn = sheet(page).locator('[data-place="bench"]').first()
    const inId = (await inn.getAttribute('data-testid'))!
    await out.tap()
    await inn.tap()
    await sheet(page).getByTestId('btn-substitute').tap()
    if (await sheet(page).getAttribute('data-cause') === 'user') {   // called at the user's own Changes, made at the first stoppage of play
      await expect(sheet(page).getByTestId(`called-${inId.replace('stop-clone-', '')}`)).toHaveAttribute('data-out', outId.replace('stop-clone-', ''))
      await expect(sheet(page).getByTestId(outId)).toHaveAttribute('data-place', 'pitch')
      await expect(sheet(page).getByTestId(inId)).toHaveAttribute('data-place', 'bench')
    } else {
      await expect(sheet(page).getByTestId(outId)).toHaveAttribute('data-place', 'off')
      await expect(sheet(page).getByTestId(inId)).toHaveAttribute('data-place', 'pitch')
    }
    await expect(sheet(page).getByTestId('subs-left')).toHaveAttribute('data-count', String(left - 1))
    const at = Number(await sheet(page).getAttribute('data-minute'))
    await sheet(page).getByTestId('btn-stop-resume').tap()
    await expect.poll(async () => (await sheet(page).isVisible()) || await shownMinute(page) > at + 1, { timeout: 30_000 }).toBe(true)
    // a stop of the match's own (half-time, an injury) may open the sheet before the tap lands
    if (!(await sheet(page).isVisible())) await onPage(page).locator('#stop').tap({ timeout: 5_000 }).catch(() => {})
    await expect(sheet(page)).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 })
    await expect(sheet(page).getByTestId(inId)).toHaveAttribute('data-place', 'pitch')
    expect(Number(await sheet(page).getByTestId(inId).getByTestId('rating').getAttribute('data-value'))).toBeGreaterThanOrEqual(3)
    await page.screenshot({ path: info.outputPath('stop-360.png') })
  })
})

test.describe.serial('an injury of the user\'s', () => {
  let page: Page
  let ref: { matchday: number; minute: number; plus: number; cloneId: number; replaced: boolean; followed: [number, number]; score: [number, number] }
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(MATCH_MS * 4)
    page = await browser.newPage(PHONE)
    const started = await toHome(page)
    ref = JSON.parse(execFileSync('node', [REF, SEED, '0', String(started.clubId), String(started.coachId), started.firstName], { encoding: 'utf8' }))
    for (let md = 1; md < ref.matchday; md++) {
      await toMatchday(page)
      await playMatchday(page)
      await expect(page.locator('[data-testid="btn-simulate"]:enabled:not([data-held])')).toBeVisible({ timeout: MATCH_MS })
    }
    await toMatchday(page)
  })
  test.afterAll(async () => { await page.close() })

  test('UI-125: an injured clone of the user\'s stops the match and opens the sheet at that minute', async () => {
    test.setTimeout(MATCH_MS)
    await expect(page.getByTestId('home-phase')).toContainText(`Matchday ${ref.matchday}`)
    await watchMatchday(page)
    for (;;) {
      await expect(sheet(page)).toBeVisible({ timeout: MATCH_MS })
      if (await sheet(page).getAttribute('data-cause') === 'injury') break
      await answerStop(page)   // half-time comes first when the injury is in the second half
    }
    await expect(sheet(page)).toHaveAttribute('data-minute', String(ref.minute))
    await expect(sheet(page)).toHaveAttribute('data-plus', String(ref.plus))
    await expect(sheet(page).getByTestId(`stop-clone-${ref.cloneId}`)).toHaveAttribute('data-place', 'injured')
    // Resume is never a dead end; it asks before playing on short (UI-481)
    await expect(sheet(page).getByTestId('btn-stop-resume')).toBeEnabled()
  })

  test('UI-261: at the injury stop the injured clone leads the sheet and stands selected on his place with the injury mark; the sheet fits 360×780 with no row name or key cut', async () => {
    await expect(sheet(page).locator('[data-testid^="stop-clone-"]').first()).toHaveAttribute('data-testid', `stop-clone-${ref.cloneId}`)
    const sp = sheet(page).getByTestId('stop-pitch'), mine = sp.locator(`[data-testid^="slot-"][data-slot][data-clone="${ref.cloneId}"]`)
    await expect(mine.getByTestId('slot-injured')).toHaveCount(1)
    await expect(sp).toHaveAttribute('data-selected', (await mine.getAttribute('data-testid'))!.replace('slot-', ''))
    await expect(sheet(page).getByTestId('bench-fit').first()).toBeVisible()
    const bad = await page.evaluate(() => {
      const width = document.documentElement.clientWidth, out: string[] = []
      if (document.documentElement.scrollWidth > width) out.push(`page ${document.documentElement.scrollWidth} > ${width}`)
      // the rows name each clone in full; so do the pitch's names, which wrap between words and stand past their place's box inside
      // the pitch, so a place's key is not read as cut, its name is
      for (const el of document.querySelectorAll<HTMLElement>('[data-testid="stop-sheet"] .stop-name, [data-testid="stop-sheet"] .pitch-name, [data-testid="stop-sheet"] button')) {
        const r = el.getBoundingClientRect()
        const place = el.matches('button') && el.querySelector('.pitch-name') !== null
        if (!place && el.scrollWidth > el.clientWidth + 1) out.push(`cut: ${el.textContent}`)
        if (r.right > width + 0.5 || r.left < -0.5) out.push(`out: ${el.textContent}`)
      }
      // no cell of a row runs over the next: the rating, the condition and the form each stand clear. A row whose name holds a word
      // wider than its cell sets the name on a line of its own over the figures (`data-long`), so only cells on one line can meet
      for (const row of document.querySelectorAll<HTMLElement>('[data-testid="stop-sheet"] .stop-row')) {
        const cells = [...row.children].map((c) => c.getBoundingClientRect())
        cells.slice(1).forEach((c, k) => {
          const a = cells[k], oneLine = a.bottom > c.top + 0.5 && c.bottom > a.top + 0.5
          if (oneLine && a.right > c.left + 0.5) out.push(`overlap in ${row.dataset.testid}: cell ${k + 1} over cell ${k + 2}`)
        })
      }
      return out
    })
    expect(bad).toEqual([])
    await page.screenshot({ path: test.info().outputPath('stop-sheet-injury-360.png') })
  })

  test('UI-267: at the injury stop a bench clone picked for the injured clone\'s place puts Confirm and Cancel in the sticky bar, in view; Cancel leaves the injured clone selected and Resume in the bar', async () => {
    const sp = sheet(page).getByTestId('stop-pitch'), selected = (await sp.getAttribute('data-selected'))!
    await expectBar(page, 'resume')
    await expect(page.locator(BAR).getByTestId('btn-stop-resume')).toBeEnabled()
    await sheet(page).locator('[data-place="bench"]:enabled').first().tap()
    await expectBar(page, 'confirm')
    await page.locator(BAR).getByTestId('btn-sub-cancel').tap()
    await expect(sheet(page).getByTestId('sub-preview')).toHaveCount(0)
    await expect(sp).toHaveAttribute('data-selected', selected)
    await expectBar(page, 'resume')
    await expect(page.locator(BAR).getByTestId('btn-stop-resume')).toBeEnabled()
  })

  test('UI-186: the chronicle page names the match\'s referee', async () => {
    const line = onPage(page).getByTestId('match-referee')
    await expect(line).toBeAttached()
    const code = (await line.getAttribute('data-code'))!
    expect(REFEREE_CODES.has(code), code).toBe(true)
    const name = (await line.textContent())!
    const prefix = en['match.referee'].replace('{name}', '')
    expect(name.startsWith(prefix)).toBe(true)
    expect(name.slice(prefix.length)).toMatch(new RegExp(`^\\S.* ${code}-\\d+$`))
  })

  test('UI-126: the injury stop answered with the first bench clone, the match played to its end at 8× shows the result the followed match gives in a replay of the same commands', async () => {
    test.setTimeout(MATCH_MS * 2)
    expect(ref.replaced).toBe(true)
    await answerStop(page)
    await toFullTime(page)
    await expect(result(page)).toBeVisible({ timeout: MATCH_MS })
    await expect(page.getByTestId('result-score')).toHaveText(`${ref.followed[0]}–${ref.followed[1]}`, { timeout: MATCH_MS })
  })
})

test.describe.serial('the page at its own pace', () => {
  let page: Page
  let stopAt = 0
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(MATCH_MS)
    page = await browser.newPage(PHONE)
    await toHome(page, null)
    await toMatchday(page)
  })
  test.afterAll(async () => { await page.close() })

  test('UI-229: Watch on the pre-match shows the chronicle page within P6 at 4× CPU throttling', async ({}, info) => {
    test.setTimeout(MATCH_MS)
    // the sixth tab opens the pre-match; Home and the pre-match stage the page on a matchday while idle
    await goKey(page, 'play-matchday').tap()
    await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true')
    await expect(page.locator(FRAME)).toBeAttached({ timeout: 30_000 })
    await (await pitch(page)).waitForFunction('typeof HOST === "object"')
    await page.waitForTimeout(500)
    await throttle(page)
    const t = await measureTap(page, info, 'Watch → the chronicle page', goKey(page, 'watch'), { frame: FRAME, sel: '.ctl #stop' })
    await throttle(page, 1)
    expectWithinP6(t)
    await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: 30_000 })
  })

  test('UI-230: Stop pauses the page at the tap: no clone and no ball moves while the sheet is open', async ({}, info) => {
    const frame = await pitch(page)
    await frame.waitForFunction('T.figs.length >= 22 && playing')
    stopAt = await shownMinute(page)
    await tapStop(page, info, 'Stop → the sheet at 1×')
    const before = await frame.evaluate(STILL) as Still
    await page.waitForTimeout(1500)
    const after = await frame.evaluate(STILL) as Still
    expect(before.playing).toBe(false)
    expect(before.tau, 'the clock stops at the tap').toBe(before.tap.down)   // Stop answers the press
    expect(after).toEqual(before)
  })

  test('UI-226: the sheet opened by Stop names the minute after the last the engine played; a substitution made there walks on in that minute, and Resume plays the page on from where it paused', async ({}, info) => {
    test.setTimeout(MATCH_MS)
    await expect(sheet(page)).toHaveAttribute('aria-busy', 'false')
    const at = { minute: Number(await sheet(page).getAttribute('data-minute')), plus: Number(await sheet(page).getAttribute('data-plus')) }
    const from = { minute: Number(await sheet(page).getAttribute('data-from-minute')), plus: Number(await sheet(page).getAttribute('data-from-plus')) }
    // the engine plays a minute ahead of the page, two near a minute's end: the stop comes after the minute it had played at the tap
    expect(at.minute).toBeGreaterThanOrEqual(stopAt)
    expect(at.minute).toBeLessThanOrEqual(stopAt + 2)
    expect(from).toEqual(from.minute === at.minute ? { minute: at.minute, plus: at.plus + 1 } : { minute: at.minute + 1, plus: 0 })
    await expect(sheet(page).getByTestId('stop-from')).toContainText(en['match.stop-title'].replace('{minute}', `${from.minute}${from.plus ? `+${from.plus}` : ''}'`))
    const frame = await pitch(page)
    const end = await frame.evaluate(`({ ri: M[0].rows.length - 1, t: M[0].rows.at(-1).t, hold: HOST.hold, tau, playing })`) as { ri: number; t: number; hold: boolean; tau: number; playing: boolean }
    expect(end).toEqual({ ri: end.ri, t: at.minute, hold: true, tau: end.tau, playing: false })
    // at the user's own Changes the change is called, and made at the first stoppage of play
    const called = await sheet(page).getAttribute('data-waits') !== 'true' && await sheet(page).getAttribute('data-cause') === 'user'
    if (await sheet(page).getAttribute('data-waits') !== 'true') {
      await sheet(page).locator('[data-place="pitch"]').nth(5).tap()
      await sheet(page).locator('[data-place="bench"]').first().tap()
      await sheet(page).getByTestId('btn-substitute').tap()
    }
    await answerStop(page)
    // Resume plays on from the moment the page paused at
    await frame.waitForFunction('playing && tau > ' + end.tau, null, { timeout: 30_000 })
    expect(await frame.evaluate('tau') as number).toBeLessThan(end.tau + 2)
    await page.screenshot({ path: info.outputPath('substitution-360.png') })
    await frame.waitForFunction(`T.mstart.length > ${end.ri + 1} && T.figs.some((f) => f.s === M[0].stopSide && f.k === M[0].apps[M[0].stopSide].length - 1)`, null, { timeout: 60_000 })
    const on = await frame.evaluate(`(() => {
      const s = M[0].stopSide, k = M[0].apps[s].length - 1, f = T.figs.find((x) => x.s === s && x.k === k), row = M[0].rows[${end.ri + 1}]
      const c = T.calls.find((x) => x.s === s && x.t0 >= T.mstart[${end.ri + 1}])
      return { enter: f.enter, from: T.mstart[${end.ri + 1}], to: T.mstart[${end.ri + 2}] ?? T.total, early: row.ev.filter((e) => e.n === -1).map((e) => e.k), minute: { minute: row.t, plus: row.p }, board: c ? { t0: c.t0, end: c.end } : null }
    })()`) as { enter: number; from: number; to: number; early: string[]; minute: { minute: number; plus: number }; board: { t0: number; end: number } | null }
    expect(on.minute, 'the minute the sheet named').toEqual(from)
    expect(on.enter).toBeGreaterThanOrEqual(on.from)
    if (called) {
      expect(on.early, 'the minute opens with the change called').toContain('called')
      expect(on.board, 'the board goes up in that minute').not.toBe(null)
      expect(on.board!.t0).toBeLessThan(on.to)
      expect(on.enter, 'he walks on when the board comes down').toBeGreaterThanOrEqual(on.board!.end - 0.05)
    } else {
      expect(on.early).toContain('sub')
      expect(on.enter).toBeLessThan(on.to)
    }
    // the MatePad's landscape width: Stop puts the sheet on the screen within P6 too
    await page.setViewportSize({ width: 1200, height: 790 })
    await page.screenshot({ path: info.outputPath('chronicle-1200.png') })
    await throttle(page)
    const wide = await tapStop(page, info, 'Stop at 1200 px → the sheet')
    await throttle(page, 1)
    expect(wide.ready, 'Stop at 1200 px: tap to the sheet').toBeLessThanOrEqual(TAP_BUDGET_MS)
    await page.screenshot({ path: info.outputPath('stop-1200.png') })
    await answerStop(page)
    await page.setViewportSize(PHONE.viewport)
  })

  test('UI-232: in a live match the page\'s minute keys and pace keys keep it within the minutes the engine has played, with the engine\'s minute and score', async () => {
    test.setTimeout(MATCH_MS)
    const frame = await pitch(page)
    // the minute the page shows is a row of the engine's record, the score shown lies between that minute's start and end in the record,
    // and the screen mirrors both
    const AT = `(() => {
      const ri = curSeg.ri, r = M[0].rows[ri], prev = ri ? M[0].rows[ri - 1].g : [0, 0], g = scoreAt(tau)
      return { ri, rows: M[0].rows.length, built: T.built, t: r.t, g, within: g.every((x, s) => x >= prev[s] && x <= r.g[s]) }
    })()`
    type At = { ri: number; rows: number; built: number; t: number; g: number[]; within: boolean }
    const check = async (mirror: boolean) => {
      const a = await frame.evaluate(AT) as At
      expect(a.ri).toBeLessThan(a.rows)
      expect(a.built).toBeLessThanOrEqual(a.rows)
      expect(a.within, `score ${a.g} at row ${a.ri}`).toBe(true)
      if (mirror) {
        await expect(page.getByTestId('match-minute')).toHaveAttribute('data-minute', String(a.t))
        await expect(page.getByTestId('match-score')).toHaveAttribute('data-home', String(a.g[0]))
        await expect(page.getByTestId('match-score')).toHaveAttribute('data-away', String(a.g[1]))
      }
      return a
    }
    // paused, 1' › runs to the last minute the page has built and no further; the page asks the engine for the next as it nears it
    await onPage(page).locator('#play').tap()
    await frame.waitForFunction('!playing')
    for (let n = 0; n < 10; n++) {
      const a = await frame.evaluate(AT) as At
      await onPage(page).locator('#next').tap()
      const b = await check(true)
      expect(b.ri).toBeLessThanOrEqual(a.ri + 1)
    }
    await onPage(page).locator('#prev').tap()
    await check(true)
    // 8× and back to 1×, playing
    await onPage(page).locator('#play').tap()
    await frame.waitForFunction('playing')
    await onPage(page).locator('#speed button[data-v="8"]').tap()
    for (let n = 0; n < 8; n++) { await page.waitForTimeout(500); await check(false) }
    if (await sheet(page).isVisible()) await answerStop(page)   // a stop of the match's own reached meanwhile
    await onPage(page).locator('#speed button[data-v="1"]').tap()
    await check(false)
  })

  test('UI-227: at 2× CPU throttling the page draws at least 30 frames a second at the median over 10 s of play at 1×, none over 100 ms; the pace buttons answer and Stop puts the sheet on the screen within 100 ms', async ({}, info) => {
    test.setTimeout(MATCH_MS)
    // run alone (its rows before it not run), Home holds the staged page, which has no match until Watch sends one: the row opens
    // the followed match from the pre-match's Watch itself
    if (!(await page.getByTestId('screen-match-chronicle').count())) {
      await goKey(page, 'play-matchday').tap()
      await expect(page.getByTestId('prematch')).toHaveAttribute('data-ready', 'true')
      await goKey(page, 'watch').tap()
      await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: 30_000 })
    }
    const frame = await pitch(page)
    // it runs last, so a frame median over budget on a loaded machine leaves UI-230, UI-226 and UI-232 run
    if (await sheet(page).isVisible()) await answerStop(page)
    // the page's timeline is null until the page has its match, so the row waits for the match and its 22 figures first
    await frame.waitForFunction('T !== null && T.figs.length >= 22 && playing')
    await throttle(page, 2)   // 2×, what the phone does; 4× stood for a slower phone
    // a stop the engine sends within the 10 s (an injury of the user's, half-time) pauses the page and covers the pace keys, so it
    // is answered and the 10 s of play are measured again
    let gaps: number[] = []
    for (let tries = 0; tries < 3; tries++) {
      gaps = (await frame.evaluate(`new Promise((done) => {
        const gaps = []; let last = performance.now(); const end = last + 10_000
        const step = (t) => { gaps.push(t - last); last = t; if (t < end) requestAnimationFrame(step); else done(gaps) }
        requestAnimationFrame(step)
      })`) as number[]).slice(1).sort((a, b) => a - b)
      if (!(await sheet(page).isVisible())) break
      await throttle(page, 1)
      await answerStop(page)
      await throttle(page, 2)
    }
    expect(await sheet(page).isVisible(), 'no stop over the measured 10 s').toBe(false)
    const median = gaps[Math.floor(gaps.length / 2)], p90 = gaps[Math.floor(gaps.length * .9)], longest = gaps.at(-1)!
    info.annotations.push({ type: 'p6', description: JSON.stringify({ name: 'frames over 10 s at 1×', frames: gaps.length, median: Math.round(median * 10) / 10, p90: Math.round(p90 * 10) / 10, longest: Math.round(longest) }) })
    const taps = []
    for (const v of ['2', '1']) taps.push(await measureTap(frame, info, `${v}×`, onPage(page).locator(`#speed button[data-v="${v}"]`), `#speed button[data-v="${v}"].on`))
    taps.push(await tapStop(page, info, 'Stop → the sheet'))
    await throttle(page, 1)
    expect(median, 'median frame').toBeLessThanOrEqual(1000 / 30)
    // six redraws of the screen are 100.0 ms, which the browser's clock reads as 99.9 to 100.1
    expect(Math.round(longest), 'longest frame').toBeLessThanOrEqual(100)
    for (const t of taps) expect(t.ready, `${t.name}: tap to its answer on the screen`).toBeLessThanOrEqual(TAP_BUDGET_MS)
  })
})
