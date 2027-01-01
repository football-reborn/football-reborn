// a stop of the match's own opens at its moment, and Resume plays on without replaying it: specs/game-ui-stops.tsv UI-432…UI-434;
// at an injury of the user's: UI-479…UI-483. UI-508, the log at a sending-off inside its minute; UI-509, the libero of the first
// career's 1-3-3-3 drawn apart from the centre-backs. UI-790, two rows under "On the pitch" tapped one after the other at the
// phone, the sheet's pitch out of view, swap their places' slots, with substitutions left at the injury's sheet and with none left
// after UI-483. The seeds are found by the shared searches in career-seed.ts: the first of e2e-1…e2e-40 whose own-stop-ref.ts finds
// the stop within 12 matchdays (30 for UI-508's sending-off inside its minute) and meets the conditions the tests need: a libero
// coach's sending-off at minute 70 or earlier, first own stop, not the libero, the side in a formation with a libero and
// centre-backs, and no later injury or sending-off; a two-formation coach's injury, plain at minute 60 or earlier or inside its
// minute at minute 43 or earlier, first own stop, waiting with a midfielder on another slot for the stop inside its minute, and no
// later own stop; UI-508's before minute 90, whose screen reads 90 through the added time, and not at 45, after which the page
// stops on half-time's whistle. The searches take `known` first and are timed by _seeds-check.mts. Each plays with Result only up
// to the first matchday whose followed match stops for its cause (own-stop-ref.ts): the first for a sending-off of the user's, the
// second for an injury of the user's inside its minute (actions of it still to play at the stop), whose match then plays on to
// half-time. At each stop the page is read where it stands: its clock against the end of the action that caused the stop (the red
// card's action, the injured clone down, the interval's whistle). Two clones swapped on the sheet, or a formation picked at
// half-time, give the match new places (the store's `setLineup`), and the page builds it again; after Resume the page's clock is
// read on every frame until it has passed the stop's minute; and the rest of the minute plays as a row of its own, opening with the
// change made at the stop.
import { expect, test, type Frame, type Page } from '@playwright/test'

import { WM18, type FormationId, type Slot } from '@football-reborn/engine'

import { en } from '../src/i18n/en.ts'
import { findInjuryLater, findInjuryPlain, findLaterSendingOff, findSendingOff, injuryCoach, MID, sendingOffCoach, type FoundStop, type StopRef } from './career-seed.ts'
import { PHONE } from './devices.ts'
import { answerDecisions, answerStop, bootReady, goKey, homeAfter, homeOnSeed, homeSettled, newCareer, nextWindowDay, playMatchday, watchMatchday } from './flow.ts'

const DEF = /^([LCR]DF|LIB)$/
const MATCH_MS = 120_000
/** the beforeAll timeout for a search (UI-508's is 15 minutes). */
const SEARCH_MS = 10 * 60_000
const LATER_SEARCH_MS = 15 * 60_000
const FRAME = '[data-testid="match-frame"]'

const sheet = (page: Page) => page.getByTestId('stop-sheet')
const shownMinute = async (page: Page) => Number(await page.getByTestId('match-minute').getAttribute('data-minute'))
async function pitch(page: Page): Promise<Frame> {
  const frame = await (await page.locator(FRAME).elementHandle())?.contentFrame()
  if (!frame) throw new Error('no chronicle frame')
  return frame
}

let laterInjury: FoundStop | null = null
/** the later-action injury search, shared by UI-424's group and the half-time group. */
const injuryLater = () => laterInjury ??= findInjuryLater()

/** Start → the first coach (or `coach`, when given) → his first name → Draw all → the suggested club → Start career → Auto-complete →
 *  Home; then Result only up to the matchday `ref` names, whose Play the sixth tab then shows. */
async function toStopMatchday(page: Page, seed: string, ref: StopRef, coach?: number): Promise<StopRef> {
  await page.goto(`/?seed=${seed}&pace=40`)
  await bootReady(page)
  await newCareer(page)
  const coachRow = coach === undefined ? page.locator('[data-testid^="row-coach-"]').first() : page.getByTestId(`row-coach-${coach}`)
  await coachRow.tap()
  await page.getByTestId('btn-choose-coach').tap()
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
  await page.getByTestId('btn-draw-world').tap()
  await page.getByTestId('btn-tt-continue').tap()
  await page.getByTestId('btn-draw-all').tap()
  const selected = page.locator('[data-testid^="row-club-"][aria-pressed="true"]')
  await expect(selected).toHaveCount(1)
  await page.getByTestId('btn-start-career').tap()
  await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await page.getByTestId('btn-auto-complete').tap()
  await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  for (let md = 1; md <= ref.matchday; md++) {
    for (;;) {   // the window days, each friendly simulated, then the matchday; each bid declined as own-stop-ref.ts declines it
      await homeSettled(page, 60_000)
      await answerDecisions(page)
      if (await goKey(page, 'play-matchday').isVisible()) break
      await nextWindowDay(page)
    }
    if (md < ref.matchday) await playMatchday(page)
  }
  return ref
}

/** The sheets met on the way answered, until the sheet of a stop for `cause` (at `minute`, when given) is open and filled. */
async function toSheet(page: Page, cause: string, minute?: number): Promise<void> {
  for (;;) {
    await expect(sheet(page)).toBeVisible({ timeout: MATCH_MS })
    await expect(sheet(page)).toHaveAttribute('aria-busy', 'false')
    if (await sheet(page).getAttribute('data-cause') === cause && (minute === undefined || await sheet(page).getAttribute('data-minute') === String(minute))) return
    await answerStop(page)
  }
}

/** Where the page stands against the stop for `how` (the record's stop event): the stop's row, the end of the action that caused it
 *  (the red card's action, the injured clone's stop, the minute's whistle at half-time), the page's clock, the end of the minutes
 *  built, how many lines of the log tell the stop's minute, the stop row's actions, the rows on the page, and the row after the stop's
 *  when it has the same minute (`t`, `p`), with its actions and its changes at the stop (events with `n` -1). */
const AT_STOP = (how: string) => `(() => {
  const same = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
  const ri = m.rows.findIndex((r) => r.ev.some((e) => e.k === 'stop' && e.how === ${JSON.stringify(how)}));
  if (ri < 0) return null;
  const r = m.rows[ri], st = r.ev.find((e) => e.k === 'stop' && e.how === ${JSON.stringify(how)}), mine = T.segs.filter((s) => s.ri === ri);
  let end = ri + 1 < T.mstart.length && T.mstart[ri + 1] !== undefined ? T.mstart[ri + 1] : T.total;
  if (st.how === 'sending-off') { const card = mine.find((s) => s.type === 'card' && s.red && same(s.card.a, st.a)); end = card ? Math.max(...mine.filter((s) => s.n === card.n).map((s) => s.t1)) : NaN }
  if (st.how === 'injury') { const down = mine.find((s) => s.type === 'stop' && s.inj && same(s.inj.a, st.a)); end = down ? down.t1 : NaN }
  const lines = [...document.querySelectorAll('#list li')].filter((li) => { const e = T.lines[Number(li.dataset.i)]; return !!e && e.ri === ri && e.pi === -1 }).length;
  const nxt = m.rows[ri + 1];
  const rest = nxt && nxt.t === r.t && nxt.p === r.p ? { acts: nxt.acts.length, subs: nxt.ev.filter((e) => (e.k === 'sub' || e.k === 'injury-sub') && e.n === -1).length } : null;
  return { ri, end, tau, total: T.total, next: ri + 1 < T.mstart.length ? T.mstart[ri + 1] : null, lines, acts: r.acts.length, rows: m.rows.length, rest };
})()`
interface AtStop {
  ri: number; end: number; tau: number; total: number; next: number | null; lines: number
  acts: number; rows: number; rest: { acts: number; subs: number } | null
}

/** Records the page's clock on every frame from now: its lowest and highest values since the page last built the match, and how many
 *  times it built it again (a new timeline `T`). */
const RECORD = `(() => {
  const w = window; w.__run = { min: tau, max: tau, T, builds: 0 };
  if (!w.__runOn) { w.__runOn = true; const f = () => { const r = w.__run; if (r.T !== T) { r.T = T; r.min = r.max = tau; r.builds++ } r.min = Math.min(r.min, tau); r.max = Math.max(r.max, tau); requestAnimationFrame(f) }; requestAnimationFrame(f) }
})()`
const RUN = `({ min: window.__run.min, max: window.__run.max, builds: window.__run.builds })`
interface Run { min: number; max: number; builds: number }

/** At the sheet: the page stands at the end of the stop's action and stays there; when the stop falls inside its minute (`inside`),
 *  no action of the minute after the stop's is on the page and the stop's row ends with the action that caused it. */
async function expectAtCause(page: Page, how: string, inside: boolean): Promise<AtStop> {
  const frame = await pitch(page)
  const at = await frame.evaluate(AT_STOP(how)) as AtStop | null
  expect(at, 'the record holds the stop').not.toBeNull()
  expect(Number.isFinite(at!.end), 'the stop\'s action is on the page').toBe(true)
  if (inside) {
    expect(at!.rows, 'no action of the minute after the stop\'s is on the page').toBe(at!.ri + 1)
    expect(at!.acts, 'the stop\'s row ends with the action that caused it').toBeLessThan(3)
  }
  expect(Math.abs(at!.tau - at!.end), `the page stands at the end of the stop's action (${at!.end.toFixed(2)}), not at ${at!.tau.toFixed(2)}`).toBeLessThan(0.01)
  await page.waitForTimeout(600)
  const still = await frame.evaluate(AT_STOP(how)) as AtStop
  expect(Math.abs(still.tau - at!.end), 'the page draws nothing after it while the sheet is open').toBeLessThan(0.01)
  return at!
}

/** Two clones on the sheet's pitch swapped, neither the keeper: the match takes new places and the page builds it again, its play
 *  timed again for the new places; it stands at the end of the stop's action as the new build times it. Returns that point. */
async function swapTwo(page: Page, how: string): Promise<number> {
  const sp = sheet(page).getByTestId('stop-pitch')
  const now = await sp.locator('[data-testid^="slot-"][data-slot]').evaluateAll((els) => els.sort((x, y) => Number(x.getAttribute('data-testid')!.slice(5)) - Number(y.getAttribute('data-testid')!.slice(5))).map((e) => [e.getAttribute('data-slot')!, e.getAttribute('data-clone')!]))
  // the page draws a libero on a centre-back's slot (record.ts's `pageSlot`), so a libero swapped with a centre-back leaves the
  // page's places as they were; a 1-2-5-2 holds one
  const line = (x: string) => (x === 'LIB' ? 'CDF' : x)
  const filled = now.map(([x, c], k) => (x !== 'GK' && c ? k : -1)).filter((k) => k >= 0)
  const a = filled[0], b = filled.find((k) => line(now[k][0]) !== line(now[a][0]))!
  const frame = await pitch(page), before = await frame.evaluate('JSON.stringify(m.slots[m.stopSide])')
  await frame.evaluate(RECORD)
  await sp.getByTestId(`slot-${a}`).tap()
  await sp.getByTestId(`slot-${b}`).tap()
  await expect(sp.getByTestId(`slot-${a}`)).toHaveAttribute('data-slot', now[b][0])   // each clone keeps his place and takes the other's slot
  await expect(sp.getByTestId(`slot-${a}`)).toHaveAttribute('data-clone', now[a][1])
  await expect.poll(() => frame.evaluate('JSON.stringify(m.slots[m.stopSide])'), { message: 'the page takes the new places' }).not.toBe(before)
  await page.waitForTimeout(600)
  const at = await frame.evaluate(AT_STOP(how)) as AtStop, run = await frame.evaluate(RUN) as Run
  expect(run.builds, 'the page built the match again').toBeGreaterThan(0)
  expect(run.min, `built again, the page never goes back before the end of the stop's action (${at.end.toFixed(2)}) on any frame`).toBeGreaterThan(at.end - 0.01)
  expect(Math.abs(at.tau - at.end), `rebuilt with the new places, the page stays at the end of the stop's action (${at.end.toFixed(2)}), not at ${at.tau.toFixed(2)}`).toBeLessThan(0.01)
  return at.end
}

/** Resume, then the page's clock on every frame until the screen's minute passes the stop's: never back before the end of the stop's
 *  action, and past it; the log tells the stop's minute once. When the stop fell inside its minute (`inside`), the minute's other
 *  actions play after the stop in a row of the same minute, which opens with the change made at the stop when `change`. */
async function expectPlaysOn(page: Page, how: string, minute: number, end: number, inside = false, change = false): Promise<void> {
  const frame = await pitch(page)
  await frame.evaluate(RECORD)
  await sheet(page).getByTestId('btn-stop-resume').tap()
  await expect(sheet(page)).toHaveCount(0)
  await expect.poll(() => shownMinute(page), { timeout: 60_000 }).toBeGreaterThan(minute)
  const run = await frame.evaluate(RUN) as Run
  expect(run.min, `after Resume the page never goes back before the end of the stop's action (${end.toFixed(2)})`).toBeGreaterThan(end - 0.01)
  expect(run.max, 'the page plays on past it').toBeGreaterThan(end + 0.5)
  const at = await frame.evaluate(AT_STOP(how)) as AtStop
  expect(at.lines, 'the log tells the stop\'s minute once').toBe(1)
  if (inside) {
    expect(at.rest, 'the minute\'s other actions play after the stop, in a row of the same minute').not.toBeNull()
    expect(at.acts + at.rest!.acts, 'the minute plays its 3 actions').toBe(3)
    if (change) expect(at.rest!.subs, 'the change made at the stop opens that row, before its first action').toBeGreaterThan(0)
  }
}

/** A shot at the phone, then at the MatePad in landscape and in portrait, the page set back to the phone after. At the MatePad an
 *  open sheet's list stands at its top, so the shot shows its heading, hint and preview beside the pitch. */
async function shoot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: test.info().outputPath(`${name}-360.png`) })
  for (const [width, height] of [[1200, 673], [789, 1084]] as const) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => { const body = document.querySelector('[data-testid="stop-sheet"] .stop-body'); if (body) body.scrollTop = 0 })
    await page.waitForTimeout(500)
    await page.screenshot({ path: test.info().outputPath(`${name}-${width}x${height}.png`) })
  }
  await page.setViewportSize({ width: 360, height: 780 })
  await page.waitForTimeout(500)
}

/** The sheet's pitch: each place's slot and clone ('' on an empty place), by the place's number; the page holds them as they are read (UI-3481). */
const places = (page: Page) => sheet(page).getByTestId('stop-pitch').locator('[data-testid^="slot-"][data-slot]')
  .evaluateAll((els) => els.sort((x, y) => Number(x.getAttribute('data-testid')!.slice(5)) - Number(y.getAttribute('data-testid')!.slice(5))).map((e) => [e.getAttribute('data-slot')!, e.getAttribute('data-clone')!] as [string, string]))

/** the places of a side in its formation's slot order, keeper first, ties by place. */
function formationOrder(formation: string, slots: readonly string[]): number[] {
  const order = WM18.formations[formation as FormationId] as readonly Slot[]
  const at = (k: number) => { const p = order.indexOf(slots[k] as Slot); return p < 0 ? order.length : p }
  return slots.map((_, k) => k).sort((a, b) => at(a) - at(b) || a - b)
}

/** the rows under On the pitch stand in the formation's slot order, each naming his place's new slot. */
async function expectPitchOrder(page: Page): Promise<[string, string][]> {
  const after = await places(page)
  const formation = (await sheet(page).getByTestId('stop-pitch').getByTestId('pitch').getAttribute('data-formation'))!
  const rows = await sheet(page).locator('[data-place="pitch"]').evaluateAll((els) => els.map((e) => ({
    id: e.getAttribute('data-testid')!.replace('stop-clone-', ''), slot: e.querySelector('.stop-slot [aria-hidden="true"]')!.textContent!.trim(),
  })))
  const sorted = formationOrder(formation, after.map(([x]) => x)), ids = new Set(rows.map((r) => r.id))
  const expected = sorted.filter((k) => after[k][1] !== '' && ids.has(after[k][1])).map((k) => after[k][1])
  expect(rows.map((r) => r.id), 'the rows under On the pitch stand in the formation\'s slot order').toEqual(expected)
  for (const r of rows) {
    const k = after.findIndex(([, c]) => c === r.id)
    expect(r.slot, 'each row names its place\'s new slot').toBe(after[k][0])
  }
  return after
}

/** A sheet open as the page plays on: the user's Changes, or a stop of the match's own met on the way, its injury answered first. */
async function openChanges(page: Page): Promise<void> {
  await expect(async () => {
    if (!(await sheet(page).isVisible())) await page.frameLocator(FRAME).locator('#stop').tap({ timeout: 2_000 })
    await expect(sheet(page)).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 30_000 })
  await expect(sheet(page)).toHaveAttribute('aria-busy', 'false')
  if (await sheet(page).getAttribute('data-waits') === 'true') {
    await sheet(page).locator('[data-place="bench"]:enabled').first().tap()
    await sheet(page).getByTestId('btn-substitute').tap()
    await expect(sheet(page)).toHaveAttribute('data-waits', 'false')
  }
}

/** the user's own Changes, each sheet of the match's own met on the way answered and closed. */
async function userChanges(page: Page): Promise<void> {
  for (let k = 0; k < 8; k++) {
    await openChanges(page)
    if (await sheet(page).getAttribute('data-cause') === 'user') return
    await sheet(page).getByTestId('btn-stop-resume').tap()
    await expect(sheet(page)).toHaveCount(0)
  }
  throw new Error('no Changes of the user\'s')
}

interface Called { inId: string; outId: string; left: number }
/** at the user's Changes the first bench clone for the first outfield clone on the pitch, then Confirm: the change is called. */
async function callOne(page: Page): Promise<Called> {
  const left = Number(await sheet(page).getByTestId('subs-left').getAttribute('data-count'))
  const bench = sheet(page).locator('[data-place="bench"]:enabled').first()
  const inId = (await bench.getAttribute('data-testid'))!.replace('stop-clone-', '')
  const outId = (await places(page)).find(([x, c]) => x !== 'GK' && c)![1]
  await bench.tap()
  await sheet(page).getByTestId(`stop-clone-${outId}`).tap()
  await expect(sheet(page).getByTestId('sub-preview'), 'the preview says the change waits for a stoppage').toHaveAttribute('data-call', 'true')
  await sheet(page).getByTestId('btn-substitute').tap()
  const row = sheet(page).getByTestId(`called-${inId}`)
  await expect(row, 'the change is listed as called').toHaveAttribute('data-out', outId)
  await expect(row.getByTestId(`btn-withdraw-${inId}`)).toBeVisible()
  await expect(sheet(page).getByTestId('subs-left'), 'a called change counts among the substitutions').toHaveAttribute('data-count', String(left - 1))
  await expect(sheet(page).getByTestId(`stop-clone-${inId}`), 'the bench clone stays on the bench').toHaveAttribute('data-place', 'bench')
  await expect(sheet(page).getByTestId(`stop-clone-${inId}`)).toBeDisabled()
  await expect(sheet(page).getByTestId(`stop-clone-${outId}`), 'the clone called off stays on the pitch').toHaveAttribute('data-place', 'pitch')
  await expect(sheet(page).getByTestId(`stop-clone-${outId}`)).toBeDisabled()
  return { inId, outId, left: left - 1 }
}

/** the called row and its Withdraw key at the phone and the MatePad in landscape and portrait: in the view, clear of the bar, the
 *  key at least 44 px tall and its text whole. */
async function calledInView(page: Page, inId: string): Promise<void> {
  for (const [width, height] of [[360, 780], [1200, 673], [789, 1084]] as const) {
    await page.setViewportSize({ width, height }); await page.waitForTimeout(300)
    const key = sheet(page).getByTestId(`btn-withdraw-${inId}`), row = sheet(page).getByTestId(`called-${inId}`)
    await key.scrollIntoViewIfNeeded()
    const box = (await key.boundingBox())!, bar = (await sheet(page).getByTestId('stop-bar').boundingBox())!, line = (await row.boundingBox())!
    expect(box.height, `${width}×${height}: the key's height`).toBeGreaterThanOrEqual(44)
    const under = await row.evaluate((el) => !!(el.closest('.stop-body')!.querySelector('[data-testid="stop-pitch"]')!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING))
    expect(under, 'the called row stands after the pitch, so it never pushes it down (UI-425)').toBe(true)
    expect(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= height, `${width}×${height}: the key in the view`).toBe(true)
    expect(box.y + box.height <= bar.y + 0.5, `${width}×${height}: the key above the bar`).toBe(true)
    expect(box.x >= line.x && box.x + box.width <= line.x + line.width + 0.5, `${width}×${height}: the key inside its row`).toBe(true)
    expect(await key.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), `${width}×${height}: the key's text whole`).toBe(true)
  }
  await page.setViewportSize({ width: 360, height: 780 }); await page.waitForTimeout(300)
}

/** the page's k-th board for a change of the user's: when it goes up and comes down (-1 while up), the clone coming on and the one
 *  going off (his place on the sheet). */
const BOARD = (k: number) => `(() => { const c = T.calls.filter((x) => x.s === m.stopSide)[${k}]; return c ? { t0: c.t0, end: Number.isFinite(c.end) ? c.end : -1, on: c.on ? c.on.c : '', b: c.b } : null })()`
const BOARDS = 'T.calls.filter((x) => x.s === m.stopSide).length'
interface Board { t0: number; end: number; on: string; b: [number, number] }

/** the code each place of the user's side prints in the page's line-ups, in the places' order, an empty place's included. */
const XI_CODES = `(() => { renderXI(true); return [...document.getElementById('xi' + m.stopSide).querySelector('ol').children].map((li) => li.querySelector('.ro').textContent) })()`
interface Made { found: boolean; stopped: boolean; how: string; told: boolean; before: boolean; on: string }
/** the page's substitution of the clone on the sheet's place `b`: whether play stopped where it stands, and whether its minute's
 *  line tells it and no line before. */
const MADE = (b: [number, number]) => `(() => {
  const STOPS = ['goal', 'own-goal', 'foul', 'offside', 'wide', 'corner', 'throw-in', 'goal-kick', 'injury', 'red', 'second-yellow']
  for (let ri = 0; ri < m.rows.length; ri++) for (const e of m.rows[ri].ev) {
    const r = m.rows[ri]
    if (e.k !== 'sub' || !e.b || e.b[0] !== ${b[0]} || e.b[1] !== ${b[1]}) continue
    const a = e.n >= 0 ? r.acts[e.n] : null, evs = r.ev.filter((x) => x.n === e.n && x !== e).map((x) => x.k)
    const how = (a ? [a.k, ...evs] : evs).join(',')
    const stopped = a ? STOPS.includes(a.k) || evs.some((k) => STOPS.includes(k)) : evs.some((k) => ['second-half', 'extra-time', 'extra-second', 'injury', 'red', 'second-yellow'].includes(k))
    const tok = '\u27e6' + e.a[0] + ':' + e.a[1] + '\u27e7'
    return { found: true, stopped, how, told: r.text.includes(tok), before: m.rows.slice(0, ri).some((x) => x.text.includes(tok)), on: nameIn('c', e.a) }
  }
  return { found: false, stopped: false, how: '', told: false, before: false, on: '' }
})()`

/** Resume, then the page played on past the next minute, so the minutes after the change are played. */
async function resumeAndPlay(page: Page): Promise<void> {
  await sheet(page).getByTestId('btn-stop-resume').tap()
  await expect(sheet(page)).toHaveCount(0)
  const from = await shownMinute(page)
  await expect.poll(async () => {
    if (await sheet(page).isVisible()) await answerStop(page)
    return shownMinute(page)
  }, { timeout: 60_000 }).toBeGreaterThan(from + 1)
}

/** A substitution picked bench clone first: the bench row, then `place` (a pitch row or the place on the pitch), the preview naming
 *  the two, and Confirm bringing him on there, or at the user's own Changes calling him on for that place. */
async function benchFirst(page: Page, onPitch: boolean, shot?: string): Promise<void> {
  const now = await places(page), k = now.flatMap(([x, c], i) => (x !== 'GK' && c ? [i] : []))[onPitch ? 1 : 0]
  const bench = sheet(page).locator('[data-place="bench"]:enabled').first()
  const inId = (await bench.getAttribute('data-testid'))!.replace('stop-clone-', '')
  await bench.tap()
  await expect(sheet(page).getByTestId(`stop-clone-${inId}`)).toHaveAttribute('aria-pressed', 'true')
  await expect(sheet(page).getByTestId('stop-hint')).toHaveAttribute('data-step', 'sub')
  await expect(sheet(page).getByTestId('sub-preview')).toHaveCount(0)
  if (onPitch) await sheet(page).getByTestId('stop-pitch').getByTestId(`slot-${k}`).tap()
  else await sheet(page).getByTestId(`stop-clone-${now[k][1]}`).tap()
  const preview = sheet(page).getByTestId('sub-preview')
  await expect(preview, 'the preview names the bench clone on the place picked after him').toHaveAttribute('data-clone', inId)
  await expect(preview).toHaveAttribute('data-slot', now[k][0])
  await expect(sheet(page).getByTestId(`stop-clone-${inId}`), 'the bench clone stays chosen').toHaveAttribute('aria-pressed', 'true')
  if (shot) await shoot(page, shot)
  const left = Number(await sheet(page).getByTestId('subs-left').getAttribute('data-count'))
  await sheet(page).getByTestId('btn-substitute').tap()
  await expect(sheet(page).getByTestId('subs-left')).toHaveAttribute('data-count', String(left - 1))
  if (await sheet(page).getAttribute('data-cause') === 'user') {   // at the user's own Changes the change is called for that place
    await expect(sheet(page).getByTestId(`called-${inId}`)).toHaveAttribute('data-out', now[k][1])
    await expect(sheet(page).getByTestId(`stop-clone-${inId}`)).toHaveAttribute('data-place', 'bench')
    await expect(sheet(page).getByTestId('stop-pitch').getByTestId(`slot-${k}`)).toHaveAttribute('data-clone', now[k][1])
    return
  }
  await expect(sheet(page).getByTestId(`stop-clone-${inId}`)).toHaveAttribute('data-place', 'pitch')
  await expect(sheet(page).getByTestId(`stop-clone-${now[k][1]}`)).toHaveAttribute('data-place', 'off')
  await expect(sheet(page).getByTestId('stop-pitch').getByTestId(`slot-${k}`)).toHaveAttribute('data-clone', inId)
}

/** the libero of the user's side and its centre-backs, by the game's codes (`m.codes`): the place the page gives each of them at a
 *  kick-off (`shapeTarget`), and the distance in metres from the libero's to each centre-back's. */
const LIBERO = `(() => {
  const s = m.stopSide, codes = m.codes[s], live = (f) => f.s === s && onPitch(f, tau) && tau < f.exitStart, at = (f) => shapeTarget(f, C, s, true, tau);
  const lib = T.figs.find((f) => live(f) && codes[f.slot] === 'LIB');
  if (!lib) return null;
  const L = at(lib);
  return { lib: { x: +L.x.toFixed(2), y: +L.y.toFixed(2) }, cbs: T.figs.filter((f) => live(f) && codes[f.slot] === 'CDF').map((f) => +hypM(L, at(f)).toFixed(2)) };
})()`
interface Libero { lib: { x: number; y: number }; cbs: number[] }
/** the distance, in metres, at which two figures are drawn apart: more than a figure's height (the page's FIG_H, 5.4 field units). */
const LIBERO_APART_M = 6

test.describe.serial('a sending-off of the user\'s', () => {
  let page: Page
  let ref: StopRef
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(SEARCH_MS)
    page = await browser.newPage(PHONE)
    const found = findSendingOff()
    ref = await toStopMatchday(page, found.seed, found.ref, sendingOffCoach(found.seed))
  })
  test.afterAll(async () => { await page.close() })

  test('UI-509: a libero of the user\'s is drawn apart from each centre-back', async () => {
    test.setTimeout(MATCH_MS)
    await watchMatchday(page)
    const frame = await pitch(page)
    await expect.poll(() => frame.evaluate('typeof T !== "undefined" && !!T && T.figs.length > 0'), { message: 'the page has built the match' }).toBe(true)
    const at = await frame.evaluate(LIBERO) as Libero | null
    expect(at, 'a libero of the user\'s on the pitch').not.toBeNull()
    expect(at!.cbs.length, 'centre-backs of the user\'s on the pitch').toBeGreaterThan(0)
    for (const cb of at!.cbs) expect(cb, `the libero's place against a centre-back's, in metres (${JSON.stringify(at)})`).toBeGreaterThanOrEqual(LIBERO_APART_M)
  })

  test('UI-432: at a sending-off of the user\'s the page stops at the end of the red card\'s action and draws nothing after it, also when two clones are swapped on the sheet; after Resume it plays on from there and the log tells the minute once', async () => {
    test.setTimeout(MATCH_MS * 2)
    if (!(await page.getByTestId('screen-match-chronicle').isVisible())) await watchMatchday(page)   // run alone: UI-509 opens the match
    await toSheet(page, 'sending-off', ref.minute)
    await expect(sheet(page)).toHaveAttribute('data-minute', String(ref.minute))
    const at = await expectAtCause(page, 'sending-off', ref.inside)
    expect(at.lines, 'the log tells the sending-off\'s minute once at the sheet').toBe(1)
    await shoot(page, 'stop-sending-off')
    await expectPlaysOn(page, 'sending-off', ref.minute, await swapTwo(page, 'sending-off'), ref.inside)
  })

  test('UI-435: a bench clone tapped first, then a pitch clone in the list or, a second time, on the pitch, shows the preview with those two, and Confirm makes that substitution', async () => {
    test.setTimeout(MATCH_MS)
    await expect(page.frameLocator(FRAME).locator('#stop')).toHaveText('Changes')
    // the page at a twentieth of the test's pace until the sheet opens, as UI-403's: from a late sending-off the match reached full
    // time while the key was shot at the three devices
    const frame = await pitch(page), k = Number(await frame.evaluate('HOST.k'))
    await frame.evaluate(`HOST.k = ${k / 20}`)
    await shoot(page, 'match-changes-key')
    await openChanges(page)
    await frame.evaluate(`HOST.k = ${k}`)
    await benchFirst(page, false, 'stop-sheet-bench-then-place')
    await benchFirst(page, true)
  })

  test('UI-403: with a clone of the user\'s sent off, a midfielder moved into the empty place leaves his own slot empty, and the next minutes play with that layout', async () => {
    test.setTimeout(MATCH_MS * 2)
    await openChanges(page)
    const now = await places(page), empty = now.findIndex(([, c]) => !c)
    expect(empty, 'the sent-off clone\'s place stands empty').toBeGreaterThanOrEqual(0)
    // not a clone called off in a change still waiting (UI-435's at the user's own Changes), whom the change takes off at the next
    // stoppage
    const out = await sheet(page).locator('[data-testid^="called-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-out')))
    const mid = now.findIndex(([x, c], k) => k !== empty && c && !out.includes(c) && MID.test(x) && x !== now[empty][0])
    expect(mid, 'a midfielder on another slot').toBeGreaterThanOrEqual(0)
    const sp = sheet(page).getByTestId('stop-pitch')
    await sp.getByTestId(`slot-${mid}`).tap()
    await sp.getByTestId(`slot-${empty}`).tap()
    const moved = async () => {
      await expect(sp.getByTestId(`slot-${mid}`)).toHaveAttribute('data-slot', now[empty][0])
      await expect(sp.getByTestId(`slot-${mid}`)).toHaveAttribute('data-clone', now[mid][1])
      await expect(sp.getByTestId(`slot-${empty}`)).toHaveAttribute('data-slot', now[mid][0])
      await expect(sp.getByTestId(`slot-${empty}`)).toHaveAttribute('data-clone', '')
    }
    await moved()
    await shoot(page, 'stop-sheet-move-into-empty')
    // The page at a twentieth of the test's pace until the second Changes: at `pace=40` the minutes after the sending-off play in a few
    // seconds, and under load the match reached full time, and the screen its result, before the second tap on Changes.
    const frame = await pitch(page), k = Number(await frame.evaluate('HOST.k'))
    await frame.evaluate(`HOST.k = ${k / 20}`)
    await resumeAndPlay(page)
    expect(await frame.evaluate(`m.slots[m.stopSide][${mid}]`), 'the page plays the midfielder on the empty slot').toBe(now[empty][0])
    await openChanges(page)
    await moved()
    await frame.evaluate(`HOST.k = ${k}`)
  })

  test('UI-425: the keeper swapped with a defender on the sheet\'s pitch, each then shows on the other\'s place, and the page puts the defender in goal', async () => {
    test.setTimeout(MATCH_MS * 2)
    await openChanges(page)
    const now = await places(page), gk = now.findIndex(([x]) => x === 'GK'), def = now.findIndex(([x, c]) => c && DEF.test(x))
    expect(def, 'a defender on the pitch').toBeGreaterThanOrEqual(0)
    const sp = sheet(page).getByTestId('stop-pitch')
    await sp.getByTestId(`slot-${gk}`).tap()
    await sp.getByTestId(`slot-${def}`).tap()
    await expect(sp.getByTestId(`slot-${gk}`)).toHaveAttribute('data-slot', now[def][0])
    await expect(sp.getByTestId(`slot-${gk}`)).toHaveAttribute('data-clone', now[gk][1])
    await expect(sp.getByTestId(`slot-${def}`)).toHaveAttribute('data-slot', 'GK')
    await expect(sp.getByTestId(`slot-${def}`)).toHaveAttribute('data-clone', now[def][1])
    // at the MatePad every place of the sheet's pitch shows with no scrolling, the keeper's included: in landscape beside the list,
    // the list scrolled to its end; in portrait across the sheet, the list at its top
    for (const [width, height, end] of [[1200, 673, true], [789, 1084, false]] as const) {
      await page.setViewportSize({ width, height })
      // read until the sheet has taken the new size; a failure tells each row's top and height
      let seen = ''
      await expect.poll(async () => {
        const now = await sheet(page).evaluate((el, end) => {
          const body = el.querySelector('.stop-body')!
          body.scrollTop = end ? body.scrollHeight : 0
          const s = el.getBoundingClientRect(), bar = el.querySelector('[data-testid="stop-bar"]')!.getBoundingClientRect()
          const ps = [...el.querySelectorAll('[data-testid="stop-pitch"] [data-testid^="slot-"][data-slot]')]
          const out = ps.filter((p) => { const r = p.getBoundingClientRect(); return r.top < s.top - 1 || r.bottom > bar.top + 1 || r.left < s.left - 1 || r.right > s.right + 1 })
          const low = Math.max(...ps.map((p) => p.getBoundingClientRect().bottom))
          return {
            places: ps.length, gk: ps.some((p) => p.getAttribute('data-slot') === 'GK'), out: out.map((p) => p.getAttribute('data-slot')),
            rows: [...body.querySelectorAll(':scope > :not([role=tabpanel]), :scope > [role=tabpanel] > *')].slice(0, 14).map((c) => `${c.getAttribute('data-testid') ?? c.className.split(' ')[0]} ${Math.round(c.getBoundingClientRect().top)}+${Math.round(c.getBoundingClientRect().height)}: ${(c.textContent ?? '').slice(0, 60)}`),
            at: `window ${innerWidth}×${innerHeight}, sheet ${Math.round(s.width)}×${Math.round(s.height)}, lowest place ${Math.round(low)}, bar ${Math.round(bar.top)}`,
          }
        }, end)
        seen = [now.at, ...now.rows].join('\n  ')
        return { places: now.places, gk: now.gk, out: now.out }
      }, { timeout: 10_000, message: `${width}×${height}: the sheet's pitch holds the eleven places, the keeper's one of them, none outside the sheet or under its bar` })
        .toEqual({ places: 11, gk: true, out: [] })
        .catch((e: Error) => { throw new Error(`${e.message}\n${seen}`) })
      console.log(`UI-425 ${width}×${height}: ${seen}`)
    }
    await page.setViewportSize({ width: 360, height: 780 })
    await page.waitForTimeout(500)
    await shoot(page, 'stop-sheet-keeper-swap')
    await resumeAndPlay(page)
    const frame = await pitch(page)
    expect(await frame.evaluate(`m.slots[m.stopSide][${def}]`), 'the page holds the keeper\'s slot on the defender\'s place').toBe('GK')
    expect(await frame.evaluate(`keeperOf(m.stopSide, tau)?.slot ?? null`), 'the figure in goal is the defender\'s').toBe(def)
  })
})

/** the sending-off's row: the action, among the minute's, whose red card names the clone sent off, and the action the minute's line
 *  tells (the row's `fa`). */
const TOLD = `(() => {
  const ri = m.rows.findIndex((r) => r.ev.some((e) => e.k === 'stop' && e.how === 'sending-off'));
  if (ri < 0) return null;
  const r = m.rows[ri], st = r.ev.find((e) => e.k === 'stop' && e.how === 'sending-off');
  const card = r.ev.find((e) => (e.k === 'red' || e.k === 'second-yellow') && e.a && st.a && e.a[0] === st.a[0] && e.a[1] === st.a[1]);
  return { card: card ? card.n : -1, fa: r.fa };
})()`

test.describe.serial('a sending-off of the user\'s inside its minute', () => {
  let page: Page
  let ref: StopRef
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(LATER_SEARCH_MS)
    page = await browser.newPage(PHONE)
    const found = findLaterSendingOff()
    ref = await toStopMatchday(page, found.seed, found.ref)
  })
  test.afterAll(async () => { await page.close() })

  test('UI-508: at a sending-off of the user\'s at a minute\'s first or second action the sheet opens with no later action of the minute on the page and the log telling the minute\'s line up to the red card; after Resume the minute\'s other actions play on and the log tells the stop\'s row once', async () => {
    test.setTimeout(MATCH_MS * 2)
    await watchMatchday(page)
    await toSheet(page, 'sending-off', ref.minute)
    const told = await (await pitch(page)).evaluate(TOLD) as { card: number; fa: number } | null
    expect(told, 'the record holds the sending-off').not.toBeNull()
    expect(told!.card, 'the red card\'s action is on the record').toBeGreaterThanOrEqual(0)
    expect(told!.fa, 'the minute\'s line tells no action after the red card\'s').toBeLessThanOrEqual(told!.card)
    const at = await expectAtCause(page, 'sending-off', true)
    expect(told!.card, 'the red card\'s action is the last on the page').toBe(at.acts - 1)
    expect(at.lines, 'the log tells the sending-off\'s minute at the sheet').toBe(1)
    await shoot(page, 'stop-sending-off-later')
    await expectPlaysOn(page, 'sending-off', ref.minute, at.end, true)
  })
})

test.describe.serial('an injury of the user\'s, answered on another place', () => {
  let page: Page
  let ref: StopRef
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(SEARCH_MS)
    page = await browser.newPage(PHONE)
    const found = injuryLater()
    ref = await toStopMatchday(page, found.seed, found.ref, injuryCoach(found.seed))
  })
  test.afterAll(async () => { await page.close() })

  test('UI-424: at an injury of the user\'s the injured clone swapped with a midfielder keeps waiting on the midfielder\'s place, a bench clone replaces him there, and the next minutes play with that layout', async () => {
    test.setTimeout(MATCH_MS * 3)
    await watchMatchday(page)
    await toSheet(page, 'injury', ref.minute)
    const sp = sheet(page).getByTestId('stop-pitch'), now = await places(page)
    const inj = now.findIndex(([, c]) => c === String(ref.cloneId))
    await expect(sp, 'the injured clone\'s place opens selected').toHaveAttribute('data-selected', String(inj))
    const mid = now.findIndex(([x, c], k) => k !== inj && c && MID.test(x) && x !== now[inj][0])
    await sp.getByTestId(`slot-${mid}`).tap()
    await expect(sp.getByTestId(`slot-${inj}`)).toHaveAttribute('data-slot', now[mid][0])
    await expect(sp.getByTestId(`slot-${inj}`)).toHaveAttribute('data-clone', now[inj][1])
    await expect(sp.getByTestId(`slot-${mid}`)).toHaveAttribute('data-slot', now[inj][0])
    await expect(sp.getByTestId(`slot-${mid}`)).toHaveAttribute('data-clone', now[mid][1])
    await expect(sheet(page), 'the injured clone still waits for his answer').toHaveAttribute('data-waits', 'true')
    await sp.getByTestId(`slot-${inj}`).tap()
    const bench = sheet(page).locator('[data-place="bench"]:enabled').first()
    const inId = (await bench.getAttribute('data-testid'))!.replace('stop-clone-', '')
    await bench.tap()
    await expect(sheet(page).getByTestId('sub-preview')).toHaveAttribute('data-slot', now[mid][0])
    await sheet(page).getByTestId('btn-substitute').tap()
    await expect(sheet(page)).toHaveAttribute('data-waits', 'false')
    const laid = async () => {
      await expect(sp.getByTestId(`slot-${inj}`)).toHaveAttribute('data-slot', now[mid][0])
      await expect(sp.getByTestId(`slot-${inj}`)).toHaveAttribute('data-clone', inId)
      await expect(sp.getByTestId(`slot-${mid}`)).toHaveAttribute('data-slot', now[inj][0])
      await expect(sp.getByTestId(`slot-${mid}`)).toHaveAttribute('data-clone', now[mid][1])
    }
    await laid()
    // Changes asked for as soon as the match plays on: a later injury would change the clones on a slow machine
    await sheet(page).getByTestId('btn-stop-resume').tap()
    await expect(sheet(page)).toHaveCount(0)
    await openChanges(page)
    await laid()
  })
})

test.describe.serial('an injury of the user\'s, then half-time', () => {
  let page: Page
  let ref: StopRef
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(SEARCH_MS)
    page = await browser.newPage(PHONE)
    const found = injuryLater()
    ref = await toStopMatchday(page, found.seed, found.ref, injuryCoach(found.seed))
  })
  test.afterAll(async () => { await page.close() })

  test('UI-433: at an injury of the user\'s the page stops when the injured clone goes down and draws nothing after it; with a bench clone brought on and two clones swapped, Resume plays on from there and the log tells the minute once', async () => {
    test.setTimeout(MATCH_MS * 2)
    await watchMatchday(page)
    await toSheet(page, 'injury', ref.minute)
    await expect(sheet(page)).toHaveAttribute('data-minute', String(ref.minute))
    await expectAtCause(page, 'injury', true)
    await sheet(page).locator('[data-place="bench"]:enabled').first().tap()
    await sheet(page).getByTestId('btn-substitute').tap()
    await expect(sheet(page)).toHaveAttribute('data-waits', 'false')
    await expectPlaysOn(page, 'injury', ref.minute, await swapTwo(page, 'injury'), true, true)
  })

  test('UI-434: at half-time the page stops on the interval\'s whistle; a formation picked builds the match again where it stands, and Resume plays the second half on with no minute of the first drawn again', async () => {
    test.setTimeout(MATCH_MS * 2)
    if (!(await page.getByTestId('screen-match-chronicle').isVisible())) await watchMatchday(page)   // run alone: the injury's sheet is answered on the way
    await toSheet(page, 'half-time')
    await expectAtCause(page, 'half-time', false)
    const sp = sheet(page).getByTestId('stop-pitch'), select = sheet(page).getByTestId('stop-formation')
    const current = (await sp.getByTestId('pitch').getAttribute('data-formation'))!
    const to = (await select.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value))).find((f) => f !== current)!
    const frame = await pitch(page)
    await frame.evaluate(RECORD)
    await select.selectOption(to)
    await expect.poll(() => frame.evaluate('m.formations[m.stopSide]')).toBe(to)
    await page.waitForTimeout(600)
    const after = await frame.evaluate(AT_STOP('half-time')) as AtStop, run = await frame.evaluate(RUN) as Run
    expect(run.builds, 'the page built the match again').toBeGreaterThan(0)
    expect(run.min, `built again, the page never goes back before the whistle (${after.end.toFixed(2)}) on any frame`).toBeGreaterThan(after.end - 0.01)
    expect(Math.abs(after.tau - after.end), `rebuilt with the new formation, the page stays on the whistle (${after.end.toFixed(2)}), not at ${after.tau.toFixed(2)}`).toBeLessThan(0.01)
    await expectPlaysOn(page, 'half-time', await shownMinute(page), after.end)
  })

  let called: Called | null = null, board: Board | null = null, k = 0, pace = 0
  /** The page at a twentieth of the test's pace from the user's first Changes until UI-383's change is made, so the match does not
   *  reach its end before the taps land and the engine stays within a minute or two of the page for the user's Changes. */
  async function slow(): Promise<Frame> {
    const frame = await pitch(page)
    if (!pace) { pace = Number(await frame.evaluate('HOST.k')); await frame.evaluate(`HOST.k = ${pace / 20}`) }
    return frame
  }

  // UI-384 runs before UI-382: its Withdraw gives the substitution back, so the two rows need one substitution left after half-time
  // between them.
  test('UI-384: Withdraw on a called change takes it off the sheet, gives the substitution back and frees the two clones; after Resume no board goes up for it and the change is never made', async () => {
    test.setTimeout(MATCH_MS * 2)
    if (!(await page.getByTestId('screen-match-chronicle').isVisible())) await watchMatchday(page)
    const frame = await slow()
    await userChanges(page)
    const again = await callOne(page)
    const n = Number(await frame.evaluate(BOARDS))
    await sheet(page).getByTestId(`btn-withdraw-${again.inId}`).tap()
    await expect(sheet(page).getByTestId('stop-called')).toHaveCount(0)
    await expect(sheet(page).getByTestId('subs-left')).toHaveAttribute('data-count', String(again.left + 1))
    await expect(sheet(page).getByTestId(`stop-clone-${again.inId}`)).toBeEnabled()
    await expect(sheet(page).getByTestId(`stop-clone-${again.outId}`)).toBeEnabled()
    await resumeAndPlay(page)
    const gone = await frame.evaluate(BOARD(n)) as Board | null
    expect(gone === null || gone.end === gone.t0, 'no board stays up for it').toBe(true)
    if (gone) expect((await frame.evaluate(MADE(gone.b)) as Made).found, 'the change is never made').toBe(false)
    await userChanges(page)
    await expect(sheet(page).getByTestId(`stop-clone-${again.inId}`), 'the bench clone is still on the bench').toHaveAttribute('data-place', 'bench')
    await sheet(page).getByTestId('btn-stop-resume').tap()
    await expect(sheet(page)).toHaveCount(0)
  })

  test('UI-382: at the user\'s Changes a substitution confirmed is called: the sheet lists it with Withdraw, one substitution fewer is left and both clones stay where they are, at the phone and the MatePad in landscape and portrait; after Resume the page puts up the fourth official\'s board naming the two', async () => {
    test.setTimeout(MATCH_MS * 2)
    if (!(await page.getByTestId('screen-match-chronicle').isVisible())) await watchMatchday(page)
    const frame = await slow()
    await userChanges(page)
    called = await callOne(page)
    await calledInView(page, called.inId)
    await shoot(page, 'called-sheet')
    k = Number(await frame.evaluate(BOARDS))
    await sheet(page).getByTestId('btn-stop-resume').tap()
    await expect(sheet(page)).toHaveCount(0)
    await expect.poll(async () => { board = await frame.evaluate(BOARD(k)) as Board | null; return board !== null }, { timeout: 30_000, intervals: [50] }).toBe(true)
    expect(board!.on, 'the board names the clone coming on').not.toBe('')
    await frame.evaluate('setPlaying(false)')
    // the board read again once the page is paused: a stoppage that comes within 0.3 of a minute takes it down before t0 + 0.3, so
    // the page is drawn in the middle of such a board (a call at 55' and an injury in the same minute)
    const up = await frame.evaluate(BOARD(k)) as Board
    const at = up.end > up.t0 ? Math.min(up.t0 + 0.3, (up.t0 + up.end) / 2) : up.t0 + 0.3
    console.log(`UI-382: the board from ${up.t0.toFixed(2)} to ${up.end < 0 ? 'still up' : up.end.toFixed(2)}, drawn at ${at.toFixed(2)}`)
    await frame.evaluate(`__seek(${at})`)
    const now = await frame.evaluate('window.__calls()') as { out: string; on: string }[]
    expect(now.map((c) => c.on), 'the board is drawn with the clone coming on').toContain(board!.on)
    expect(now.length).toBeGreaterThan(0)
    await shoot(page, 'called-board')
    await frame.evaluate('setPlaying(true)')
  })

  test('UI-383: the called change is made at the first stoppage of play: the board comes down as the page brings the bench clone on where play stopped, the line of that minute tells the substitution and no line before it, and Changes then shows him on the pitch with nothing called', async () => {
    test.setTimeout(MATCH_MS * 2)
    const frame = await pitch(page)
    await expect.poll(async () => {
      if (await sheet(page).isVisible()) await answerStop(page)
      board = await frame.evaluate(BOARD(k)) as Board | null
      return board ? board.end : -1
    }, { timeout: 60_000, intervals: [100] }).toBeGreaterThan(0)
    const made = await frame.evaluate(MADE(board!.b)) as Made
    expect(made.found, 'the page holds the substitution').toBe(true)
    expect(made.on, 'of the clone the board named').toBe(board!.on)
    expect(made.stopped, `play stopped where it is made (${made.how})`).toBe(true)
    expect(made.told, 'the minute\'s line tells it').toBe(true)
    expect(made.before, 'no line before it').toBe(false)
    await frame.evaluate('setPlaying(false)')
    await frame.evaluate(`__seek(${board!.end + 0.3})`)
    expect(await frame.evaluate('window.__calls().length'), 'the board is down').toBe(0)
    await shoot(page, 'called-made')
    const codes = await frame.evaluate(XI_CODES) as string[]
    await userChanges(page)   // from the paused page, the engine a minute or two ahead of it
    const after = await places(page), formation = (await sheet(page).getByTestId('stop-pitch').getByTestId('pitch').getAttribute('data-formation'))!
    expect(codes, 'the line-ups give each place, the one left empty while the clone called off walks off included, in the formation\'s order, the slot it holds after half-time\'s formation')
      .toEqual(formationOrder(formation, after.map(([x]) => x)).map((k) => after[k][0]))
    await expect(sheet(page).getByTestId(`stop-clone-${called!.inId}`)).toHaveAttribute('data-place', 'pitch')
    await expect(sheet(page).getByTestId(`stop-clone-${called!.outId}`)).toHaveAttribute('data-place', 'off')
    await expect(sheet(page).getByTestId('stop-called')).toHaveCount(0)
    await expect(sheet(page).getByTestId('subs-left')).toHaveAttribute('data-count', String(called!.left))
    await frame.evaluate(`HOST.k = ${pace}`)
  })
})

// at an injury of the user's, the formations grouped as on Tactics, a clone's card from his row, a change made there taken back,
// the notice before the last substitution, and Resume never a dead end. Each test starts from the injury's sheet as the test before
// left it, or plays to it when its page is new.
test.describe('an injury of the user\'s: the formations, the cards, the changes taken back and Resume', () => {
  let page: Page
  let ref: StopRef
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(SEARCH_MS)
    page = await browser.newPage(PHONE)
    const found = findInjuryPlain()
    ref = await toStopMatchday(page, found.seed, found.ref, injuryCoach(found.seed))
  })
  test.afterAll(async () => { await page.close() })

  /** The injury's sheet: open already, or played to from the matchday's Play. */
  async function toInjury(): Promise<void> {
    if (await sheet(page).isVisible() && await sheet(page).getAttribute('data-cause') === 'injury') return
    await watchMatchday(page)
    await toSheet(page, 'injury', ref.minute)
  }
  const left = async () => Number(await sheet(page).getByTestId('subs-left').getAttribute('data-count'))
  /** Another clone than the injured one replaced: the first bench clone free, then the first outfield clone on the pitch who is not
   *  the injured one, then Confirm; `confirm` false stops at the preview. */
  async function otherChange(confirm = true): Promise<{ inId: string; outId: string; place: number; slot: string }> {
    const now = await places(page), k = now.findIndex(([x, c]) => x !== 'GK' && c !== '' && c !== String(ref.cloneId))
    const bench = sheet(page).locator('[data-place="bench"]:enabled').first(), row = sheet(page).getByTestId(`stop-clone-${now[k][1]}`)
    const inId = (await bench.getAttribute('data-testid'))!.replace('stop-clone-', '')
    await bench.tap()
    // a clone left chosen by a preview cancelled before keeps his place in the change, so he is not tapped again
    if (await row.getAttribute('aria-pressed') !== 'true') await row.tap()
    await expect(sheet(page).getByTestId('sub-preview')).toHaveAttribute('data-clone', inId)
    await expect(row).toHaveAttribute('aria-pressed', 'true')
    if (confirm) {
      const n = await left()
      await sheet(page).getByTestId('btn-substitute').tap()
      await expect(sheet(page).getByTestId('subs-left')).toHaveAttribute('data-count', String(n - 1))
    }
    return { inId, outId: now[k][1], place: k, slot: now[k][0] }
  }
  // a row's name cell also names his level for a selected place, on the line under the name
  const nameOf = async (id: string) => (await sheet(page).getByTestId(`stop-clone-${id}`).locator('.stop-name').innerText()).split('\n')[0].trim()
  /** at the phone, the sheet's selection cleared and its body scrolled to the list's head, so that its pitch is out of view; the row
   *  of an outfield clone under "On the pitch" tapped, then the row of another on another slot: the two places' slots swap as two
   *  taps on the sheet's pitch swap them. */
  async function swapRows(shot: string): Promise<void> {
    const sp = sheet(page).getByTestId('stop-pitch'), hint = sheet(page).getByTestId('stop-hint')
    const on = await sp.getAttribute('data-selected')
    if (on) await sp.getByTestId(`slot-${on}`).tap()   // the injured clone's place stands selected as the injury's sheet opens
    await expect(hint).toHaveAttribute('data-step', 'pick')
    const now = await places(page)
    const called = await sheet(page).locator('[data-testid^="called-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-out')))
    const free = (k: number) => now[k][0] !== 'GK' && now[k][1] !== '' && now[k][1] !== String(ref.cloneId) && !called.includes(now[k][1])
    const a = now.findIndex((_, k) => free(k)), b = now.findIndex(([x], k) => free(k) && x !== now[a][0])
    expect(a >= 0 && b >= 0, 'two outfield clones on two slots').toBe(true)
    const rowA = sheet(page).getByTestId(`stop-clone-${now[a][1]}`), rowB = sheet(page).getByTestId(`stop-clone-${now[b][1]}`)
    for (const row of [rowA, rowB]) {
      await expect(row, 'his row is under On the pitch').toHaveAttribute('data-place', 'pitch')
      await expect(row, 'his row can be tapped').toBeEnabled()
    }
    const body = sheet(page).locator('.stop-body')
    await body.evaluate((el) => { el.scrollTop += el.querySelector('[data-testid="stop-head"]')!.getBoundingClientRect().top - el.getBoundingClientRect().top })
    const view = (await body.boundingBox())!, field = (await sp.boundingBox())!
    expect(field.y + field.height, 'the sheet\'s pitch is out of view').toBeLessThanOrEqual(view.y + 1)
    await rowA.tap()
    await expect(rowA, 'the first row stands chosen').toHaveAttribute('aria-pressed', 'true')
    await expect(hint).toHaveAttribute('data-step', 'picked')
    await page.screenshot({ path: test.info().outputPath(`${shot}-chosen-360.png`) })
    await rowB.tap()
    await expect(sp.getByTestId(`slot-${a}`), 'the first clone\'s place takes the second\'s slot').toHaveAttribute('data-slot', now[b][0])
    await expect(sp.getByTestId(`slot-${a}`), 'each clone stays on his place').toHaveAttribute('data-clone', now[a][1])
    await expect(sp.getByTestId(`slot-${b}`)).toHaveAttribute('data-slot', now[a][0])
    await expect(sp.getByTestId(`slot-${b}`)).toHaveAttribute('data-clone', now[b][1])
    await expect(rowA.locator('.stop-slot [aria-hidden="true"]'), 'each row names his new slot').toHaveText(now[b][0])
    await expect(rowB.locator('.stop-slot [aria-hidden="true"]')).toHaveText(now[a][0])
    await expectPitchOrder(page)
    await expect(hint, 'nothing stays selected').toHaveAttribute('data-step', 'pick')
    await expect(rowB).toHaveAttribute('aria-pressed', 'false')
    await page.screenshot({ path: test.info().outputPath(`${shot}-swapped-360.png`) })
  }

  test('UI-479: Tactics puts the manager\'s preferred formation under a label of its own, the others he knows under another and the rest in the select; the injury\'s formation select lists them in that order under the same three labels', async () => {
    test.setTimeout(MATCH_MS * 3)
    await page.getByTestId('tab-tactics').tap()
    await expect(page.getByTestId('tactics')).toHaveAttribute('data-ready', 'true')
    const chips = (group: string) => page.getByTestId(`formations-${group}`).locator('[data-testid^="btn-formation-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-formation')!))
    await expect(page.getByTestId('formation-preferred')).toHaveText('Preferred by your manager')
    const preferred = await chips('preferred'), known = await page.getByTestId('formations-known').count() ? await chips('known') : []
    expect(preferred).toHaveLength(1)
    if (known.length) await expect(page.getByTestId('formations-known')).toContainText('Also known to your manager')
    await expect(page.getByTestId('formations-other')).toContainText('Other formations')
    const others = await page.getByTestId('select-formation').locator('option').evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value).filter(Boolean))
    await shoot(page, 'g16ay-tactics')
    await toInjury()
    const select = sheet(page).getByTestId('stop-formation')
    const groups = await select.locator('optgroup').evaluateAll((gs) => gs.map((g) => [g.getAttribute('label'), [...g.querySelectorAll('option')].map((o) => o.value)]))
    expect(groups).toEqual([['Preferred by your manager', preferred], ['Also known to your manager', known], ['Other formations', others]].filter(([, fs]) => fs.length > 0))
    const all = groups.flatMap(([, fs]) => fs as string[])
    expect(new Set(all).size).toBe(all.length)
    expect(all.length).toBeGreaterThanOrEqual(22)
    // the list drawn open in the page, with its labels, for the screenshots; the native picker is not drawn in the page
    await select.evaluate((s: HTMLSelectElement) => { s.size = s.options.length + s.querySelectorAll('optgroup').length })
    await select.scrollIntoViewIfNeeded()
    await shoot(page, 'g16ay-select')
    await select.evaluate((s: HTMLSelectElement) => { s.removeAttribute('size') })
  })

  test('UI-480: each clone\'s row on the sheet opens his card by a key of its own; closed, the sheet is as it was, the change in progress kept and the match still stopped', async () => {
    test.setTimeout(MATCH_MS * 3)
    await toInjury()
    const sp = sheet(page).getByTestId('stop-pitch'), selected = (await sp.getAttribute('data-selected'))!
    const bench = sheet(page).locator('[data-place="bench"]:enabled').first()
    const inId = (await bench.getAttribute('data-testid'))!.replace('stop-clone-', '')
    await bench.tap()
    await expect(sheet(page).getByTestId('sub-preview')).toHaveAttribute('data-clone', inId)
    const minute = (await sheet(page).getAttribute('data-minute'))!, shown = await shownMinute(page)
    const pitchId = (await sheet(page).locator('[data-testid^="stop-clone-"][data-place="pitch"]').first().getAttribute('data-testid'))!.replace('stop-clone-', '')
    for (const id of [inId, pitchId]) {
      const key = sheet(page).getByTestId(`stop-card-${id}`)
      await expect(key, 'the row holds a key to the card').toBeVisible()
      await key.tap()
      const card = page.getByTestId('dialog-card')
      await expect(card).toHaveAttribute('data-clone', id)
      await expect(card).toHaveAttribute('data-current', 'true')
      await expect(card.locator('[data-testid^="btn-card-"]:not([data-testid="btn-card-close"])'), 'no key changes the clone or leaves the match while it is open').toHaveCount(0)
      if (id === inId) await shoot(page, 'g16az-card')
      await card.getByTestId('btn-card-close').tap()
      await expect(card).toHaveCount(0)
      await expect(sheet(page)).toHaveAttribute('aria-busy', 'false')
      await expect(sheet(page).getByTestId('sub-preview'), 'the change in progress is kept').toHaveAttribute('data-clone', inId)
      await expect(sheet(page).getByTestId(`stop-clone-${inId}`)).toHaveAttribute('aria-pressed', 'true')
      await expect(sp).toHaveAttribute('data-selected', selected)
      await expect(sheet(page)).toHaveAttribute('data-minute', minute)
      expect(await shownMinute(page), 'the match is still stopped').toBe(shown)
    }
    await sheet(page).getByTestId('btn-sub-cancel').tap()
    await expect(sheet(page).getByTestId('sub-preview')).toHaveCount(0)
  })

  test('UI-790: at the phone, with substitutions left, two rows under On the pitch tapped one after the other swap their places\' slots', async () => {
    test.setTimeout(MATCH_MS * 3)
    await toInjury()
    expect(await left()).toBeGreaterThan(0)
    await swapRows('g171-rows')
  })

  test('UI-481: Resume while the injured clone waits asks first, naming him, and Cancel goes back; a change made there is listed with Take back, which puts the clone back and frees the substitution', async () => {
    test.setTimeout(MATCH_MS * 3)
    await toInjury()
    const hurt = String(ref.cloneId), name = await nameOf(hurt)
    await expect(sheet(page)).toHaveAttribute('data-waits', 'true')
    const resume = sheet(page).getByTestId('btn-stop-resume')
    await expect(resume, 'Resume is never a dead end').toBeEnabled()
    await resume.tap()
    await expect(page.getByTestId('short-text')).toContainText(name)
    await page.getByTestId('btn-short-cancel').tap()
    await expect(page.getByTestId('dialog-short')).toHaveCount(0)
    await expect(sheet(page)).toHaveAttribute('data-waits', 'true')
    expect(await left()).toBe(3)
    const before = await places(page), c = await otherChange()
    const made = sheet(page).getByTestId(`made-${c.inId}`)
    await expect(made).toHaveAttribute('data-out', c.outId)
    await expect(sheet(page).getByTestId(`stop-clone-${hurt}`), 'the injured clone is still on the sheet').toHaveAttribute('data-place', 'injured')
    await expect(sheet(page)).toHaveAttribute('data-waits', 'true')
    await made.scrollIntoViewIfNeeded()
    await shoot(page, 'g16ax-made')
    await made.getByTestId(`btn-take-back-${c.inId}`).tap()
    await expect(sheet(page).getByTestId('stop-made')).toHaveCount(0)
    await expect(sheet(page).getByTestId('subs-left')).toHaveAttribute('data-count', '3')
    await expect(sheet(page).getByTestId(`stop-clone-${c.outId}`)).toHaveAttribute('data-place', 'pitch')
    await expect(sheet(page).getByTestId(`stop-clone-${c.inId}`)).toHaveAttribute('data-place', 'bench')
    expect(await places(page), 'every clone back on his place and slot').toEqual(before)
    await expect(sheet(page)).toHaveAttribute('data-waits', 'true')
    await shoot(page, 'g16ax-taken-back')
  })

  test('UI-482: while the injured clone waits, the preview of a change that takes the last substitution says so, naming him; Cancel leaves the sheet as it was', async () => {
    test.setTimeout(MATCH_MS * 3)
    await toInjury()
    const name = await nameOf(String(ref.cloneId))
    while (await left() > 1) await otherChange()
    await otherChange(false)
    await expect(sheet(page).getByTestId('stop-last-sub')).toContainText(name)
    await shoot(page, 'g16ax-last-sub')
    await sheet(page).getByTestId('btn-sub-cancel').tap()
    await expect(sheet(page).getByTestId('stop-last-sub')).toHaveCount(0)
    expect(await left()).toBe(1)
    await expect(sheet(page)).toHaveAttribute('data-waits', 'true')
  })

  test('UI-483: three other changes made at the injury\'s stop leave the injured clone on the sheet with no substitution to replace him; Resume warns, naming him, Cancel goes back, and Play on short plays on with the side a clone short', async () => {
    test.setTimeout(MATCH_MS * 3)
    await toInjury()
    const hurt = String(ref.cloneId), name = await nameOf(hurt)
    while (await left() > 0) await otherChange()
    await expect(sheet(page).getByTestId(`stop-clone-${hurt}`), 'the injured clone is still on the sheet').toHaveAttribute('data-place', 'injured')
    await expect(sheet(page)).toHaveAttribute('data-waits', 'false')
    await expect(sheet(page).getByTestId('stop-injury')).toContainText('no substitution is left')
    const resume = sheet(page).getByTestId('btn-stop-resume')
    await expect(resume).toBeEnabled()
    await resume.tap()
    await expect(page.getByTestId('short-text')).toContainText(name)
    await shoot(page, 'g16ax-warning')
    await page.getByTestId('btn-short-cancel').tap()
    await expect(page.getByTestId('dialog-short')).toHaveCount(0)
    await expect(sheet(page)).toHaveAttribute('aria-busy', 'false')
    await expect(sheet(page).getByTestId(`stop-clone-${hurt}`)).toHaveAttribute('data-place', 'injured')
    await resume.tap()
    await page.getByTestId('btn-short-confirm').tap()
    await expect(sheet(page)).toHaveCount(0)
    await expect.poll(async () => {
      if (await sheet(page).isVisible()) await answerStop(page)
      return shownMinute(page)
    }, { timeout: 60_000 }).toBeGreaterThan(ref.minute + 1)
    await openChanges(page)
    const now = await places(page)
    expect(now.filter(([, c]) => c === '').length, 'one place left empty').toBe(1)
    expect(now.some(([, c]) => c === hurt)).toBe(false)
  })

  test('UI-790: at the phone, with no substitution left, two rows under On the pitch tapped one after the other swap their places\' slots', async () => {
    test.setTimeout(MATCH_MS * 3)
    if (!(await sheet(page).isVisible())) await toInjury()   // run alone: the injury's sheet, its substitutions then used
    if (await sheet(page).getAttribute('data-cause') === 'injury') while (await left() > 0) await otherChange()
    expect(await left(), 'no substitution left').toBe(0)
    await swapRows('g171-rows-none-left')
  })

  test('UI-3121: after the swap the sheet\'s On the pitch rows and, after Resume, the page\'s line-ups stand in the formation\'s slot order', async () => {
    test.setTimeout(MATCH_MS * 3)
    if (!(await sheet(page).isVisible())) {   // run alone: the injury's sheet, its substitutions used, then the swap
      await toInjury()
      if (await sheet(page).getAttribute('data-cause') === 'injury' && await left() > 0) while (await left() > 0) await otherChange()
      await swapRows('g296-rows')
    }
    const after = await expectPitchOrder(page)
    const formation = (await sheet(page).getByTestId('stop-pitch').getByTestId('pitch').getAttribute('data-formation'))!
    const frame = await pitch(page), side = await frame.evaluate('m.stopSide') as number
    const apps = await frame.evaluate('m.apps[m.stopSide].map((a) => a.id)') as number[]
    const hasInjured = await sheet(page).locator('[data-place="injured"]').count() > 0
    const injuredId = hasInjured ? (await sheet(page).locator('[data-place="injured"]').first().getAttribute('data-testid'))!.replace('stop-clone-', '') : null
    const expected = formationOrder(formation, after.map(([x]) => x)).map((k) => {
      const id = after[k][1] === injuredId ? '' : after[k][1]
      return { k: id === '' ? null : String(side * 100 + apps.indexOf(Number(id))), ro: after[k][0] }
    })
    await sheet(page).getByTestId('btn-stop-resume').tap()
    if (hasInjured) await page.getByTestId('btn-short-confirm').tap()
    await expect(sheet(page)).toHaveCount(0)
    await expect.poll(async () => frame.evaluate((s) => [...document.getElementById('xi' + s)!.querySelector('ol')!.children].map((li) => ({
      k: (li as HTMLElement).dataset.k ?? null, ro: li.querySelector('.ro')!.textContent,
    })), side), { timeout: 30_000 }).toEqual(expected)
    await page.screenshot({ path: test.info().outputPath('g296-xi-360.png') })
  })
})

// inside a window Simulate to's first choice is End of the window and runs to the window's close; on the matchday it is Next
// window.
test.describe('Simulate to › End of the window', () => {
  let page: Page
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    page = await browser.newPage(PHONE)
    await homeOnSeed(page, 'e2e-1')
  })
  test.afterAll(async () => { await page.close() })

  test('UI-1272: in a window the sheet\'s first choice is End of the window and runs to the window\'s close; on the matchday it is Next window', async () => {
    test.setTimeout(900_000)
    const dialog = page.getByTestId('dialog-simulate')
    // the four switches come first; the choices are the targets after them
    const first = () => dialog.locator('[data-testid^="btn-simulate-"]:not([data-testid="btn-simulate-close"])').first()
    const stop = page.getByTestId('simulate-stop')
    await expect(page.getByTestId('home-phase')).toContainText(en['phase.summer-window'].replace('{day}', '1'))
    await expect(page.getByTestId('btn-simulate')).toBeEnabled()
    await page.getByTestId('btn-simulate').tap()
    await expect(dialog).toBeVisible()
    await expect(first()).toHaveAttribute('data-testid', 'btn-simulate-window-end')
    await expect(first()).toHaveText('End of the window')
    await expect(first()).toBeFocused()
    await first().tap()
    for (let n = 0; n < 60; n++) {
      await homeAfter(page, 600_000)
      await expect(stop).toBeVisible()
      if (await stop.getAttribute('data-reason') === 'target-reached') break
      await answerDecisions(page)
      await homeSettled(page, 60_000)
      await page.getByTestId('btn-simulate').tap()
      await expect(dialog).toBeVisible()
      await expect(first()).toHaveAttribute('data-testid', 'btn-simulate-window-end')
      await first().tap()
    }
    await expect(stop).toHaveAttribute('data-reason', 'target-reached')
    await expect(stop).toHaveText(en['home.stopped.target-reached'])
    await expect(page.getByTestId('home-phase')).toContainText(en['phase.matchday'].replace('{matchday}', '1'))
    // no league result played: every club of the user's division shows 0 played
    await page.getByTestId('tab-league').tap()
    await page.getByTestId('tab-league-table').tap()
    await expect(page.getByTestId('tables-division')).toHaveAttribute('data-current', 'true')
    const rows = page.locator('[data-testid^="table-row-"]')
    await expect(rows).toHaveCount(20)
    for (const played of await rows.evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-played'))))) expect(played).toBe(0)
    await page.getByTestId('tab-home').tap()
    await expect(page.getByTestId('screen-home')).toBeVisible()
    // on that matchday the sheet's first choice reads Next window
    await page.getByTestId('btn-simulate').tap()
    await expect(dialog).toBeVisible()
    await expect(first()).toHaveAttribute('data-testid', 'btn-simulate-next-window')
    await expect(first()).toHaveText('Next window')
    await expect(first()).toBeFocused()
    await page.getByTestId('btn-simulate-close').tap()
    await expect(dialog).toHaveCount(0)
  })
})
