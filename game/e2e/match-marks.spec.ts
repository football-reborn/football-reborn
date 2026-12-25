// the match page's marks (game/pages/match/page.html in the game's frame): UI-449 each clone's row of the line-ups with his
// goals, assists, cards, injury and change, each with its minute; UI-450 each side's scorers with their minutes under the score.
// The first seed of SEEDS whose matchday 1 gives every mark (marks-ref.ts), e2e-3 today, at the phone, matchday 1 followed from the
// pre-match's Watch at the page's own pace and played at 8×, each stop answered. The page is checked against the record the game
// sent it (`m.rows`): what each action and event of the match says, minute by minute. At the end the page is held at full time,
// before the result screen takes its place, and checked at the phone and at the MatePad in landscape and in portrait, in and out of
// full screen. `G16AH_SHOTS=<folder>` saves the screen there at each size and mode. UI-473: each On, Off and Injury mark against
// what happened to that clone, over the followed matches of matchday 1 on e2e-1, e2e-2 and e2e-3, of matchday 6 on e2e-1 (the first
// match of e2e-1 with an injury of the user's whose empty slot is filled at the stop) and of matchday 1 on e2e-6 (the first seed
// whose matchday 1 holds one whose slot is never filled), each record sent to the match page as the game sends it.
// `G16AU_SHOTS=<folder>` saves the line-ups of the last at full time at the phone and the MatePad.
import { expect, test, type Browser, type BrowserContext, type Frame, type Page } from '@playwright/test'

import type { PageMatch } from '../src/components/match/record.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { goKey, homeSettled, nextWindowDay, watchMatchday, toHome } from './flow.ts'
import { holdsMarks, marksMatch, marksPlan, type MarksPlan } from './marks-ref.ts'
import { newChosenContext } from './context.ts'

/** The seeds tried in order, the one whose matchday 1 gave every mark last first. */
const SEEDS = ['e2e-3', 'e2e-1', 'e2e-2', 'e2e-4', 'e2e-5', 'e2e-6']
let seed = SEEDS[0]
const FRAME = '[data-testid="match-frame"]'
const MATCH_MS = 600_000
const SHOTS = process.env.G16AH_SHOTS

/** A mark the record gives a clone: its kind and the minute's label (45+2 in added time). */
interface Mark { k: string; min: string }
/** One goal of the record: the side it counts for, the scorer as `s*100+k` (null for an own goal), its author as `s*100+k` (null when none), the minute, and whether a penalty. */
interface Goal { side: number; by: number | null; og: number | null; min: string; pen: boolean }
/** What the record says up to its last row: the goals in order and each clone's marks. */
interface Record { goals: Goal[]; marks: { [key: string]: Mark[] }; names: string[][] }
/** A side's scorers as the page lists them under the score: who (`s*100+k`, or `og`), his name and each goal's minute and kind. */
interface Listed { k: string; name: string; mins: { min: string; how: string }[] }

async function toMatchday(page: Page): Promise<void> {
  for (;;) {
    await homeSettled(page, 60_000)
    if (await goKey(page, 'play-matchday').isVisible()) return
    await nextWindowDay(page)
  }
}
const sheet = (page: Page) => page.getByTestId('stop-sheet')
const result = (page: Page) => page.getByTestId('screen-matchday-result')
const onPage = (page: Page) => page.frameLocator(FRAME)
async function pitch(page: Page): Promise<Frame> {
  const frame = await (await page.locator(FRAME).elementHandle())?.contentFrame()
  if (!frame) throw new Error('no match frame')
  return frame
}
async function answerStop(page: Page): Promise<void> {
  await expect(sheet(page)).toHaveAttribute('aria-busy', 'false')
  if (await sheet(page).getAttribute('data-waits') === 'true') {
    const bench = sheet(page).locator('[data-place="bench"]:enabled').first()
    if (await bench.count()) { await bench.tap(); await sheet(page).getByTestId('btn-substitute').tap() }
    else await sheet(page).getByTestId('btn-play-short').tap()
    await expect(sheet(page)).toHaveAttribute('data-waits', 'false')
  }
  await sheet(page).getByTestId('btn-stop-resume').tap()
  await expect(sheet(page)).toHaveCount(0)
}

/** The record the page was sent, read from its rows: the goals in order, and per clone his goals, assists, cards, injury and
 * changes. A `short` takes its clone off with nobody for him (`a` in the game's record, `b` in the samples' older export, as the
 * page reads it); a change brings `a` on and takes `b` off, unless `b` already left at an injury, the slot he left empty being
 * filled at the stop. */
const RECORD = `(() => {
  const lbl = (r) => (r.p ? r.t + '+' + r.p : String(r.t)), key = (x) => x[0] * 100 + x[1], goals = [], marks = {}, gone = new Set();
  const add = (x, k, min) => { if (x) (marks[key(x)] ??= []).push({ k, min }) };
  for (const r of m.rows) {
    const min = lbl(r);
    for (const a of r.acts) if (a.k === 'goal' || a.k === 'own-goal') {
      const by = a.k === 'goal' ? (a.sh || a.a) : null;
      goals.push({ side: a.s, by: by ? key(by) : null, og: a.og ? key(a.og) : null, min, pen: a.how === 'penalty' });
      if (by) add(by, 'goal', min);
      if (by && a.x && key(a.x) !== key(by)) add(a.x, 'assist', min);
    }
    for (const e of r.ev) {
      if (e.k === 'yellow' || e.k === 'second-yellow' || e.k === 'red' || e.k === 'injury') add(e.a, e.k, min);
      // a side down to ten, the engine names the clone going off in a (the samples' older export in b); a change that fills
      // the slot after it names that clone in b, and he is not marked off twice
      else if (e.k === 'short') { const x = e.a || e.b; add(x, 'off', min); if (x) gone.add(key(x)) }
      else if (e.k === 'sub' || e.k === 'injury-sub') { if (e.b && !gone.has(key(e.b))) { add(e.b, 'off', min); gone.add(key(e.b)) } add(e.a, 'on', min) }
    }
  }
  return { goals, marks, names: m.apps.map((l) => l.map((ap) => ap[mode])) };
})()`

/** The scorers the page lists under the score, side by side, and the score it shows. */
const LISTED = `(() => ({
  score: document.getElementById('sc').textContent.split('–').map((x) => Number(x.trim())),
  sides: [0, 1].map((s) => [...document.querySelectorAll('#sg' + s + ' > li')].map((li) => ({
    k: li.dataset.k, name: li.querySelector('.snm') ? li.querySelector('.snm').textContent : '',
    mins: [...li.querySelectorAll('[data-min]')].map((b) => ({ min: b.dataset.min, how: b.dataset.how || '' })) }))),
}))()`

/** The goals of `side` the page lists, in the order of each scorer's first goal, each as `who@minute`. */
const listedGoals = (l: Listed[]) => l.flatMap((x) => x.mins.map((g) => `${x.k}@${g.min}${g.how ? `(${g.how})` : ''}`))
/** The first `n` goals of `side` in the record, grouped as the page lists them: by scorer, in the order of each one's first goal. */
function expectedGoals(rec: Record, side: number, n: number): string[] {
  const mine = rec.goals.filter((g) => g.side === side).slice(0, n), order: string[] = [], by = new Map<string, string[]>()
  for (const g of mine) {
    const k = g.by !== null ? String(g.by) : g.og !== null ? 'og' + g.og : 'og'
    if (!by.has(k)) { by.set(k, []); order.push(k) }
    by.get(k)!.push(`${k}@${g.min}${g.pen ? '(pen)' : ''}`)
  }
  return order.flatMap((k) => by.get(k)!)
}
/** UI-450: where the scorers under the score differ from the score shown and the record's goals of each side up to it; empty when they agree. */
function scorersOff(rec: Record, now: { score: number[]; sides: Listed[][] }, at: string): string[] {
  const off: string[] = []
  for (const s of [0, 1]) {
    const got = listedGoals(now.sides[s]), want = expectedGoals(rec, s, now.score[s])
    if (got.join() !== want.join()) off.push(`${at}, side ${s}, at ${now.score.join('–')}: listed [${got.join(' ')}], the record's goals [${want.join(' ')}]`)
    for (const x of now.sides[s]) {
      let name: string
      if (x.k === 'og') name = 'Own goal'
      else if (x.k.startsWith('og')) { const n = Number(x.k.slice(2)); name = rec.names[Math.floor(n / 100)][n % 100] }
      else name = rec.names[Math.floor(Number(x.k) / 100)][Number(x.k) % 100]
      if (x.name !== name) off.push(`${at}, side ${s}: the scorer ${x.k} named "${x.name}", not "${name}"`)
    }
  }
  return off
}
function expectScorers(rec: Record, now: { score: number[]; sides: Listed[][] }, at: string): void {
  expect(scorersOff(rec, now, at), 'the scorers under the score, as the score and the record have them').toEqual([])
}
/** Runs each check and fails with every one that failed, so one size's test reports the line-ups and the scorers alike. */
async function each(...checks: (() => Promise<void>)[]): Promise<void> {
  const errs: string[] = []
  for (const c of checks) { try { await c() } catch (e) { errs.push((e as Error).message) } }
  if (errs.length) throw new Error(errs.join('\n\n'))
}

interface Box { left: number; top: number; right: number; bottom: number }
const overlaps = (a: Box, b: Box) => a.left < b.right - .5 && a.right > b.left + .5 && a.top < b.bottom - .5 && a.bottom > b.top + .5
const inside = (a: Box, b: Box) => a.left >= b.left - .5 && a.right <= b.right + .5 && a.top >= b.top - .5 && a.bottom <= b.bottom + .5

/** The line-ups' rows as the page shows them: each clone's marks in order, and every mark's box against its row's and its column's. */
const ROWS = `(() => {
  const box = (e) => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom } };
  return [...document.querySelectorAll('#xi li[data-k]')].map((li) => ({ k: li.dataset.k, row: box(li), col: box(li.closest('.col')),
    rating: box(li.querySelector('.rt')), name: li.querySelector('.nm').textContent,
    marks: [...li.querySelectorAll('.mk')].map((e) => ({ k: e.dataset.k, min: e.dataset.min, box: box(e) })) }));
})()`

/** UI-449 at the size the page has now, at full time: each clone's row holds the marks the record gives him, each inside its row. */
async function expectMarks(frame: Frame, rec: Record, at: string): Promise<void> {
  const rows = await frame.evaluate(ROWS) as { k: string; row: Box; col: Box; rating: Box; name: string; marks: (Mark & { box: Box })[] }[]
  const order = ['goal', 'assist', 'yellow', 'second-yellow', 'red', 'injury', 'off', 'on']
  const sorted = (ms: Mark[]) => ms.map((x) => `${x.k}@${x.min}`).sort((a, b) => order.indexOf(a.split('@')[0]) - order.indexOf(b.split('@')[0]) || a.localeCompare(b))
  const keys = new Set(rows.map((r) => r.k))
  for (const k of Object.keys(rec.marks)) expect(keys.has(k), `${at}: clone ${k} of the record has a row`).toBe(true)
  for (const r of rows) {
    expect(sorted(r.marks), `${at}: the marks of ${r.name} (${r.k})`).toEqual(sorted(rec.marks[r.k] ?? []))
    for (const x of r.marks) {
      expect(inside(x.box, r.row), `${at}: ${r.name}'s ${x.k} at ${x.min}' inside his row`).toBe(true)
      expect(inside(x.box, r.col), `${at}: ${r.name}'s ${x.k} at ${x.min}' inside his side's column`).toBe(true)
      expect(overlaps(x.box, r.rating), `${at}: ${r.name}'s ${x.k} clear of his rating`).toBe(false)
    }
    expect(inside(r.rating, r.row), `${at}: ${r.name}'s rating inside his row`).toBe(true)
  }
}

/** UI-450 at the size and mode the page has now: the lists match the goals, and no scorer's box meets the clock, the score or the key. */
async function expectScorersClear(frame: Frame, rec: Record, at: string): Promise<void> {
  expectScorers(rec, await frame.evaluate(LISTED) as { score: number[]; sides: Listed[][] }, at)
  const g = await frame.evaluate(`(() => {
    const box = (e) => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom } };
    return { w: innerWidth, mi: box(document.getElementById('mi')), sc: box(document.getElementById('sc')), full: box(document.getElementById('full')),
      lines: [...document.querySelectorAll('#scorers li > *')].map(box) };
  })()`) as { w: number; mi: Box; sc: Box; full: Box; lines: Box[] }
  expect(g.lines.length, `${at}: the scorers are on the page`).toBeGreaterThan(0)
  for (const b of g.lines) {
    expect(overlaps(b, g.mi), `${at}: a scorer clear of the clock`).toBe(false)
    expect(overlaps(b, g.sc), `${at}: a scorer clear of the score`).toBe(false)
    expect(overlaps(b, g.full), `${at}: a scorer clear of the full-screen key`).toBe(false)
    expect(b.left >= -.5 && b.right <= g.w + .5, `${at}: a scorer whole across the screen`).toBe(true)
  }
}

test.describe.serial('the line-ups\' marks and the scorers under the score', () => {
  let ctx: BrowserContext, page: Page, rec: Record
  const polls: string[] = [], seen = [new Set<string>(), new Set<string>()]
  let polled = 0
  // the match is played in the hook, each poll's differences kept, so each size's test below reports the line-ups and the scorers alike
  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(400_000 + MATCH_MS + 120_000 * SEEDS.length) // each seed's reference, a new career to matchday 1 through the summer window's friendlies, then the match
    const found = SEEDS.find((s) => holdsMarks(marksMatch(s)))
    if (!found) throw new Error(`marks-ref.ts: no seed of ${SEEDS.join(', ')} gives matchday 1 two goals, a yellow card and a change`)
    seed = found
    ctx = await newChosenContext(browser, { ...PHONE, baseURL })
    page = await ctx.newPage()
    await toHome(page, seed)
    await toMatchday(page)
    await watchMatchday(page)
    await expect(page.getByTestId('match-minute')).toBeAttached({ timeout: 60_000 })
    const frame = await pitch(page)
    // the page holds at full time, before the result screen takes its place. The host opens the result once the page says it waits at the
    // last minute with the match ended, so the page never says it waits except at a stop's hold, whose sheet waits for it; it plays on to
    // its last moment and stops there by itself
    await frame.evaluate(`(() => { const post = HOST.post; HOST.post = (msg) => post(msg && msg.fr === 'at' && msg.wait && !HOST.hold ? { ...msg, wait: false } : msg) })()`)
    const AT_END = 'HOST.end && tau >= T.total - 1e-3'
    const eight = onPage(page).locator('#speed button[data-v="8"]')
    for (;;) {
      if (await frame.evaluate(AT_END)) break
      expect(await result(page).isVisible(), 'the page held at full time').toBe(false)
      if (await sheet(page).isVisible()) { await answerStop(page); continue }
      if (!(await eight.evaluate((b) => b.classList.contains('on')).catch(() => true))) await eight.tap({ timeout: 2_000 }).catch(() => {})
      // Play again when paused, in the page and in one step, so it never undoes the hold at full time
      await frame.evaluate(`if (!(${AT_END}) && !playing) document.getElementById('play').click()`)
      const now = await frame.evaluate(`({ rec: ${RECORD}, listed: ${LISTED}, minute: $('mi').textContent })`) as { rec: Record; listed: { score: number[]; sides: Listed[][] }; minute: string }
      polls.push(...scorersOff(now.rec, now.listed, `at ${now.minute}`)); polled++
      for (const s of [0, 1]) for (const g of listedGoals(now.listed.sides[s])) seen[s].add(g)
      await page.waitForTimeout(200)
    }
    await frame.evaluate('setPlaying(false); window.__seek(T.total - .3)')
    await expect(onPage(page).locator('#mi')).toHaveText('FT')
    rec = await frame.evaluate(RECORD) as Record
    console.log(`on ${seed} the match ends ${await onPage(page).locator('#sc').textContent()} after ${polled} polls; goals ${JSON.stringify(rec.goals)}; marks ${JSON.stringify(rec.marks)}`)
  })
  test.afterAll(async () => { await ctx?.close() })

  for (const [size, dims] of [['the phone', PHONE.viewport], ['the MatePad in landscape', MATEPAD_LANDSCAPE.viewport], ['the MatePad in portrait', MATEPAD_PORTRAIT.viewport]] as const) {
    test(`UI-449, UI-450: at ${size}, at full time, each clone's row holds his goals, assists, cards, injury and change with their minutes, inside the row; each side's scorers under the score, clear of the clock and the key, in and out of full screen`, async () => {
      expect(rec.goals.length, 'a match with several goals').toBeGreaterThanOrEqual(2)
      const kinds = new Set(Object.values(rec.marks).flat().map((x) => x.k))
      for (const k of ['goal', 'yellow', 'off', 'on']) expect(kinds.has(k), `the match has a ${k}`).toBe(true)
      await page.setViewportSize(dims)
      const frame = await pitch(page)
      await expect.poll(() => frame.evaluate(() => innerWidth)).toBe(dims.width)
      await page.waitForTimeout(400) // the page lays itself out again 120 ms after a change of size
      const tag = size.replace(/^the /, '').replace(/ /g, '-')
      const scorers = async () => {
        for (const full of [false, true]) {
          const on = await frame.evaluate(() => document.body.classList.contains('full'))
          if (on !== full) { await onPage(page).locator('#full').tap(); await expect.poll(() => frame.evaluate(() => document.body.classList.contains('full'))).toBe(full); await page.waitForTimeout(400) }
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/g16ah-${tag}-${full ? 'full' : 'top'}.png`, timeout: 30_000 })
          await expectScorersClear(frame, rec, `${size}, ${full ? 'in' : 'out of'} full screen`)
        }
      }
      const rows = async () => {
        if (await frame.evaluate(() => document.body.classList.contains('full'))) {
          await onPage(page).locator('#full').tap()
          await expect.poll(() => frame.evaluate(() => document.body.classList.contains('full'))).toBe(false)
          await page.waitForTimeout(400)
        }
        if (SHOTS) {
          // the line-ups' heading at the top of the screen, under the head where the head stays on top
          await onPage(page).locator('#xiHead').evaluate((el) => {
            el.scrollIntoView({ block: 'start' })
            window.scrollBy(0, -Math.max(0, document.querySelector('.top')!.getBoundingClientRect().bottom + 4))
          })
          await page.screenshot({ path: `${SHOTS}/g16ah-${tag}-lineups.png`, timeout: 30_000 })
          await frame.evaluate(() => window.scrollTo(0, 0))
        }
        await expectMarks(frame, rec, size)
      }
      await each(scorers, rows)
    })
  }

  test('UI-450: at the phone, while the match played, after each goal the scorer\'s name and minute were under the score on his side, as the record has them', async () => {
    expect(polled, 'the page polled while the match played').toBeGreaterThan(20)
    expect(polls, 'at every poll, each side\'s scorers as the score shown and the record have them').toEqual([])
    for (const s of [0, 1]) expect([...seen[s]].sort(), `side ${s}: each goal seen under the score while the match played`).toEqual(expectedGoals(rec, s, 99).sort())
  })
})

// ── UI-473 ──
const AU_SHOTS = process.env.G16AU_SHOTS
/** A page of the game's origin holding the match page in a frame over the whole viewport, as the game holds it. */
const HOST_PATH = '/g16au-host.html'
const HOST_HTML = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;overflow:hidden}iframe{border:0;width:100%;height:100%;display:block}</style>
<script>addEventListener('message', (e) => { if (e.data && e.data.fr === 'ready') window.__ready = true })</script>
<iframe id="f" src="/match-page"></iframe>`
const KINDS = new Set(['injury', 'off', 'on'])

/** Opens the match page in the host page and sends it `match` whole and ended, as the game sends a match; the page stands at full time. */
async function sendMatch(page: Page, match: PageMatch): Promise<Frame> {
  await page.route(`**${HOST_PATH}`, (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: HOST_HTML }))
  await page.goto(HOST_PATH)
  await expect.poll(() => page.evaluate('window.__ready === true'), { timeout: 60_000 }).toBe(true)
  await page.evaluate((msg) => (document.getElementById('f') as HTMLIFrameElement).contentWindow!.postMessage(msg, location.origin),
    { fr: 'match', match, end: true, hold: false, legends: false, pace: 2000, at: 0, again: false, watch: false })
  const frame = page.frames().find((f) => /\/match-page(\.html)?$/.test(f.url()))!
  await expect.poll(() => frame.evaluate('!!T && T.built === m.rows.length'), { timeout: 60_000 }).toBe(true)
  await frame.evaluate('setPlaying(false); window.__seek(T.total - .3)')
  await expect(page.frameLocator('#f').locator('#mi')).toHaveText('FT')
  return frame
}

/** What the page shows at full time: each row's On, Off and Injury marks and whether it is listed off; each figure's entry and exit on the
 * pitch (null: never); the moment of each mark. */
const SHOWN = `(() => {
  const kinds = new Set(['injury', 'off', 'on']), fin = (x) => (Number.isFinite(x) ? x : null), rows = {}, figs = {}, taus = {};
  for (const li of document.querySelectorAll('#xi li[data-k]')) rows[li.dataset.k] = { gone: li.classList.contains('gone'),
    marks: [...li.querySelectorAll('.mk')].map((e) => e.dataset.k + '@' + e.dataset.min).filter((x) => kinds.has(x.split('@')[0])) };
  for (const f of T.figs) figs[f.s * 100 + f.k] = { enter: fin(f.enter), exit: fin(f.exitStart) };
  for (const [k, xs] of T.marks) taus[k] = xs.filter((x) => kinds.has(x.k)).map((x) => ({ k: x.k, tau: x.tau }));
  return { rows, figs, taus };
})()`
interface Shown {
  rows: { [key: string]: { gone: boolean; marks: string[] } }
  figs: { [key: string]: { enter: number | null; exit: number | null } }
  taus: { [key: string]: { k: string; tau: number }[] }
}

/** The record of `match` read by RECORD, in Node: the same reading as the page's line-ups get checked against in UI-449. */
const recordOf = (match: PageMatch): Record => new Function('m', 'mode', `return ${RECORD}`)(match, 'c') as Record

/** UI-473 on one match: where the page's On, Off and Injury marks, its line-ups' Off part or its figures differ from the rule; empty when
 * they agree. The record's marks are checked against the sheet first: a starter never comes on, a clone of the bench comes on once,
 * a clone whose time on the pitch ended before the last minute with no red card goes off once, each at the minute it happened. */
function ruleOff(match: PageMatch, shown: Shown, at: string): string[] {
  const rec = recordOf(match), bad: string[] = [], last = match.rows.at(-1)!.t
  const mins = (ms: Mark[], k: string) => ms.filter((x) => x.k === k).map((x) => Number(x.min.split('+')[0]))
  match.apps.forEach((side, s) => side.forEach((ap, k) => {
    const key = s * 100 + k, who = `${at}: ${ap.c} (${key})`, mine = (rec.marks[key] ?? []).filter((x) => KINDS.has(x.k))
    const ons = mins(mine, 'on'), offs = mins(mine, 'off')
    if (ons.length !== (ap.st ? 0 : 1)) bad.push(`${who}, ${ap.st ? 'a starter' : 'from the bench'}: the record gives ${ons.length} On`)
    if (ons.length === 1 && (ons[0] < ap.from || ons[0] > ap.from + 1)) bad.push(`${who}: On at ${ons[0]}', on the pitch from ${ap.from}'`)
    const left = !ap.off && ap.to >= 0 && ap.to < last, maybe = !ap.off && ap.to === last
    if (left ? offs.length !== 1 : maybe ? offs.length > 1 : offs.length !== 0) bad.push(`${who}, on the pitch to ${ap.to}'${ap.off ? ', sent off' : ''}: the record gives ${offs.length} Off`)
    if (offs.length === 1 && (offs[0] < ap.to || offs[0] > ap.to + 1)) bad.push(`${who}: Off at ${offs[0]}', on the pitch to ${ap.to}'`)
    const want = mine.map((x) => `${x.k}@${x.min}`).sort(), row = shown.rows[key], got = [...(row?.marks ?? [])].sort()
    if (want.length && !row) bad.push(`${who}: no row in the line-ups`)
    if (got.join() !== want.join()) bad.push(`${who}: the line-ups show [${got.join(' ')}], the record [${want.join(' ')}]`)
    if (row && row.gone !== (offs.length > 0 || ap.off)) bad.push(`${who}: ${row.gone ? 'listed' : 'not listed'} in the line-ups' Off part at full time`)
    const fig = shown.figs[key], tau = (x: string) => shown.taus[key]?.find((y) => y.k === x)?.tau ?? -Infinity
    if (offs.length && !(fig?.exit != null && fig.exit <= tau('off') + 1e-6)) bad.push(`${who}: his figure ${fig?.exit == null ? 'never leaves' : 'leaves after his Off'}`)
    if (ons.length && !(fig?.enter != null && fig.enter <= tau('on') + 1e-6)) bad.push(`${who}: his figure ${fig?.enter == null ? 'never comes on' : 'comes on after his On'}`)
    if (!offs.length && !ap.off && fig?.exit != null) bad.push(`${who}: his figure leaves the pitch with no Off and no red card`)
  }))
  return bad
}

async function shootLineups(browser: Browser, baseURL: string | undefined, match: PageMatch): Promise<void> {
  for (const [tag, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE], ['matepad-portrait', MATEPAD_PORTRAIT]] as const) {
    const ctx = await newChosenContext(browser, { ...device, baseURL })
    const page = await ctx.newPage(), frame = await sendMatch(page, match)
    await page.waitForTimeout(400) // the page lays itself out again 120 ms after a change of size
    // the user's side's Off part in view
    await frame.evaluate((s) => document.querySelector(`#xi${s} .offh`)!.scrollIntoView({ block: 'center' }), match.stopSide)
    await page.waitForTimeout(200)
    await page.screenshot({ path: `${AU_SHOTS}/g16au-${tag}-lineups.png`, timeout: 30_000 })
    await ctx.close()
  }
}

test.describe('each On, Off and Injury mark in the line-ups matches what happened to that clone', () => {
  let plan: MarksPlan
  test.beforeAll(() => {
    test.setTimeout(10 * 60_000) // the Node search over RULE_MATCHES and any extra matchday-1 seeds
    const t = Date.now()
    plan = marksPlan()
    console.log(`UI-473: ${plan.matches.length} matches (${plan.extra.length} extra) in ${((Date.now() - t) / 1000).toFixed(1)} s; open from ${plan.openFrom}, filled from ${plan.filledFrom}`)
  })
  test('UI-473: over the followed matches of matchday 1 on e2e-1, e2e-2, e2e-3 and e2e-6 and of matchday 6 on e2e-1, at full time each clone\'s On, Off and Injury marks are the record\'s by the rule, a starter has no On, a clone off the bench one, a clone who left one Off at the minute he left; each clone who left is in the line-ups\' Off part and his figure leaves the pitch, an injured clone whose short is never filled included', async ({ browser, baseURL }) => {
    test.setTimeout(900_000) // each match played to its end in Node first, as marks-ref.ts plays it
    const ctx = await newChosenContext(browser, { ...PHONE, baseURL })
    const page = await ctx.newPage()
    const bad: string[] = []
    let shot: PageMatch | null = null
    const t = Date.now()
    for (const { seed, md, match, sh } of plan.matches) {
      if (sh.filled) shot = match
      const frame = await sendMatch(page, match)
      bad.push(...ruleOff(match, await frame.evaluate(SHOWN) as Shown, `${seed} matchday ${md}`))
    }
    console.log(`UI-473: checked ${plan.matches.length} matches (${plan.extra.length} extra) in ${((Date.now() - t) / 1000).toFixed(1)} s`)
    await ctx.close()
    expect(plan.seen.filled, 'the matches hold an injury whose empty slot is filled at the stop').toBeGreaterThan(0)
    expect(plan.seen.open, 'the matches hold an injury whose empty slot is never filled').toBeGreaterThan(0)
    expect(bad, 'each clone\'s On, Off and Injury marks, his place in the line-ups and his figure, by the rule').toEqual([])
    if (AU_SHOTS && shot) await shootLineups(browser, baseURL, shot)
  })
})
