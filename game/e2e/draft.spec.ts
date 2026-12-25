// The season-1 Draft screen (specs/game-ui.tsv UI-070…UI-075, specs/game-ui-identity.tsv UI-134, UI-135; specs/game-ui-draft.tsv
// UI-076, UI-077; UI-155…UI-157; UI-158; UI-191; UI-194, UI-195; UI-215, UI-216) on seed e2e-4 at 390×844 (on Made-Up Legends 1.0
// the user's club picks 12th in round 1 on e2e-1 and 69th on e2e-4; the ticker's rows need more than 20 picks before his turn). One
// career runs the rows in order through every round: the opening squad, the ticker of the picks before the user's first turn, the
// candidates, a legend's reveal in round 1, a lower pick in round 2, Auto-pick in round 3, picks in rounds 4 to 6 and Auto-complete
// for round 7, then the squad against `replay` of the same commands. UI-071 runs on its own career with the draft view's quota of
// the round's role made full on its way from the worker, the state a club with a full role reaches; UI-075's Auto-complete and
// UI-077's tablet width on their own too. The reveal levels come from game/e2e/draft-ref.ts, which reads the pack's stature on the
// Node side.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'

import { pickGaps } from '../src/components/ticker-pace.ts'
import { en } from '../src/i18n/en.ts'
import { bootReady, newCareer, openOwnSquad } from './flow.ts'
import { expectWithinP6, measureTap, throttle, type Timing } from './p6.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-4'
const REF = fileURLToPath(new URL('./draft-ref.ts', import.meta.url))
const ROLES = ['P', 'D', 'M', 'F'] as const
const CATEGORIES = ['technical', 'physical', 'mental', 'tactical', 'goalkeeping'] as const
const BASE = process.env.GAME_URL ?? 'http://127.0.0.1:2101'

interface Started { clubId: number; coachId: number; firstName: string }
type Cmd = { type: 'draft-pick'; cloneId: number } | { type: 'auto-draft-pick' } | { type: 'auto-complete-draft' }

/** Start → the first coach → his first name → Draw all → the suggested club → Start career → the draft's opening page. */
async function toDraft(page: Page): Promise<Started> {
  await page.goto(`/?seed=${SEED}`)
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
  await expect(page.getByTestId('draft-intro')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId('btn-auto-complete')).toBeEnabled()
  return { clubId, coachId, firstName }
}

const ref = <T>(mode: 'levels' | 'squad', s: Started, journal: Cmd[]): T =>
  JSON.parse(execFileSync('node', [REF, mode, SEED, '0', String(s.clubId), String(s.coachId), s.firstName, JSON.stringify(journal)], { encoding: 'utf8' })) as T

const candidates = (page: Page) => page.locator('[data-testid="draft-rows"] > li')
const candidateIds = async (page: Page) => (await candidates(page).evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-testid')!.replace('row-clone-', '')))))
const quota = async (page: Page, role: string) => ((await page.getByTestId(`places-${role}-count`).textContent()) ?? '').trim()
const have = async (page: Page, role: string) => Number((await quota(page, role)).split(' ')[0])
const roundTitle = (page: Page) => page.getByTestId('tt-500').locator('.tt-title')
/** page 500's title names the role, and the ticker's pager the round in play, said once. */
const roundIs = async (page: Page, round: number, role: string) => {
  await expect(roundTitle(page)).toContainText(role)
  await expect(page.getByTestId('ticker-round')).toHaveText(`Round ${round} of 7`)
}
/** The user's pick number in the round, from the round's story ("You pick 69 of 160."). */
const userPick = async (page: Page) => Number((await page.getByTestId('tt-500').innerText()).match(/pick\s+(\d+)\s+of/i)![1])
/** The round's turns, from the round's story. */
const turns = async (page: Page) => Number((await page.getByTestId('tt-500').innerText()).match(/pick\s+\d+\s+of\s+(\d+)/i)![1])
const tickerRows = (page: Page) => page.locator('[data-testid="ticker-rows"] > li')
const box = async (page: Page, id: string) => (await page.getByTestId(id).boundingBox())!
/** The user is on the clock again: the ticker has played and Auto-pick is enabled. */
const onClock = (page: Page) => expect(page.getByTestId('btn-auto-pick')).toBeEnabled({ timeout: 60_000 })

/** Records whether the reveal ever showed, from now on. */
const watchReveal = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { __reveal: number[] }
  w.__reveal = []
  new MutationObserver(() => {
    const el = document.querySelector('[data-testid="draft-reveal"]')
    if (el) w.__reveal.push(Number(el.getAttribute('data-level')))
  }).observe(document.body, { subtree: true, childList: true })
})
const revealsSeen = (page: Page) => page.evaluate(() => (window as unknown as { __reveal: number[] }).__reveal)

/** Taps Pick on the candidate row of `cloneId`, tapping Show more until the row is drawn. */
async function pickClone(page: Page, cloneId: number) {
  const row = page.getByTestId(`row-clone-${cloneId}`)
  while (!(await row.count())) await page.getByTestId('btn-draft-more').tap()
  await row.getByTestId('btn-pick').tap()
}
/** The first candidate in list order whose level is `want`, or else null. */
const firstAt = (ids: number[], levels: Record<string, number | null>, want: (l: number | null) => boolean): number | null =>
  ids.find((id) => want(levels[id] ?? null)) ?? null

let browser: Browser
let context: BrowserContext
let page: Page
let started: Started
const journal: Cmd[] = []
/** The clubs picking in round 1, read on the user's first turn. */
let round1Turns = 0
/** The gaps the pace plans for the picks before the user's first turn. */
let round1Planned: number[] = []

/** The ticker's rows of the round it shows: each pick's number, its planned gap and the time it played. */
const pacedRows = (page: Page) => page.locator('[data-testid="ticker-rows"] > li').evaluateAll((els) => els.map((e) => ({
  pick: Number(e.getAttribute('data-testid')!.split('-')[2]), gap: Number(e.getAttribute('data-gap')), at: Number(e.getAttribute('data-at')),
})))

test.describe('the draft on one career', () => {
  test.describe.configure({ mode: 'serial' })
  test.beforeAll(async ({ browser: b }) => {
    browser = b
    context = await newChosenContext(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: BASE })
    page = await context.newPage()
    started = await toDraft(page)
  })
  test.afterAll(async () => { await context.close() })

  test('UI-075: before the first pick the screen shows the user\'s 18 by role and the open places per role with the rounds that fill them', async () => {
    const own = page.locator('[data-testid^="row-own-"]')
    await expect(own).toHaveCount(18)
    // the columns named once, in the head over the four roles; a row's age is the number alone. The intro draws a head over each of
    // its two columns, the second hidden on the phone's one column
    await expect(page.locator('[data-testid="places-head"]:visible')).toHaveText([en['draft.sort.position'], en['draft.sort.name'], en['draft.sort.age']].join(''))
    expect((await own.locator('[data-testid="place-age"]').allTextContents()).every((x) => /^\d+$/.test(x))).toBe(true)
    await expect(own.locator('[data-testid="place-age"]')).toHaveCount(18)
    const opens: Record<string, number[]> = { P: [1], D: [2, 3], M: [4, 5], F: [6, 7] }
    for (const r of ROLES) {
      for (const round of opens[r]) await expect(page.getByTestId(`open-${r}-${round}`)).toContainText(en['draft.open-place'])
      const n = { P: 2, D: 6, M: 6, F: 4 }[r]
      await expect(page.getByTestId(`places-${r}`).locator('[data-testid^="row-own-"]')).toHaveCount(n)
      expect(await quota(page, r)).toBe(`${n} of ${n + opens[r].length}`)
    }
    await expect(page.getByTestId('btn-play-draft')).toBeVisible()
    await expect(page.getByTestId('btn-auto-complete')).toBeVisible()
    await expect(page.getByTestId('draft-list')).toHaveCount(0)
  })

  test('UI-076: Play the draft plays the other clubs\' picks before the user\'s turn one by one in the ticker, within a few seconds, then the user is on the clock', async () => {
    const t0 = Date.now()
    await page.getByTestId('btn-play-draft').tap()
    const ticker = page.getByTestId('draft-picks')
    await expect(ticker).toHaveAttribute('data-playing', 'true')
    await expect(page.getByTestId('ticker-clock')).not.toContainText(en['draft.on-clock-you'])
    await expect(page.getByTestId('btn-draft-skip')).toBeVisible()
    await expect(candidates(page).first().getByTestId('btn-pick')).toBeDisabled()
    // the picks come one or a few at a time, never all at once
    const seen = new Set<number>()
    while ((await ticker.getAttribute('data-playing')) === 'true') {
      seen.add(Number(await ticker.getAttribute('data-played')))
      await page.waitForTimeout(40)
    }
    await onClock(page)
    const waited = Date.now() - t0
    const before = (await userPick(page)) - 1
    expect(Number(await ticker.getAttribute('data-played'))).toBe(before)
    round1Planned = pickGaps(Array.from({ length: before }, (_, pick) => ({ round: 0, pick })))
    expect(seen.size, `distinct counts seen while ${before} picks played`).toBeGreaterThanOrEqual(Math.min(before, 10))
    // the pace's planned total, about 7 s for 68 picks, and two seconds for the taps and the timers
    const planned = round1Planned.reduce((a, b) => a + b, 0)
    expect(planned).toBeGreaterThan(5000)
    expect(waited, 'the wait for the user\'s turn').toBeLessThan(planned + 2000)
    await expect(page.getByTestId('ticker-clock')).toContainText(en['draft.on-clock-you'])
    await expect(page.getByTestId(`pick-0-${before - 1}`)).toBeVisible()
    round1Turns = await turns(page)
    // the phone keeps one column: the ticker, the candidates, then the squad
    const [tk, list, squad] = [await box(page, 'draft-picks'), await box(page, 'draft-list'), await box(page, 'draft-squad')]
    expect(tk.y).toBeLessThan(list.y)
    expect(list.y).toBeLessThan(squad.y)
    expect(Math.abs(tk.x - list.x)).toBeLessThan(2)
  })

  test('UI-194: the draft\'s first picks play at the slow gap, each no sooner than its gap after the one before, and the later ones at the fast gap', async () => {
    const rows = await pacedRows(page)
    const start = Number(await page.getByTestId('draft-picks').getAttribute('data-play-start'))
    expect(rows.map((r) => r.pick)).toEqual(round1Planned.map((_, k) => k))
    expect(rows.map((r) => r.gap)).toEqual(round1Planned)
    // slow at the start: the first three picks at 600 ms or more, the first at a second
    expect(rows[0].gap).toBe(1000)
    for (const r of rows.slice(0, 3)) expect(r.gap).toBeGreaterThanOrEqual(600)
    // then never slower, down to the fast gap: the steady pace, the playback's fast part within 3 s
    for (let k = 1; k < rows.length; k++) expect(rows[k].gap).toBeLessThanOrEqual(rows[k - 1].gap)
    const fast = Math.round(Math.min(250, 3000 / rows.length))
    expect(fast).toBeLessThanOrEqual(50)
    expect(rows.slice(-10).map((r) => r.gap)).toEqual(Array(10).fill(fast))
    // played as planned, read from the times the screen recorded: a pick slower than a frame shows its whole gap after the one
    // before; every pick no sooner than the sum of the gaps up to it since the playback began
    let due = start
    for (let k = 0; k < rows.length; k++) {
      due += rows[k].gap
      expect(rows[k].at, `pick ${k + 1} no sooner than planned`).toBeGreaterThanOrEqual(due - 1)
      if (rows[k].gap >= 50) expect(rows[k].at - (k ? rows[k - 1].at : start), `pick ${k + 1} after the one before`).toBeGreaterThanOrEqual(rows[k].gap - 1)
    }
    // the fast part plays several picks an update, not one a frame
    const fastRows = rows.filter((r) => r.gap === fast)
    expect(new Set(fastRows.map((r) => r.at)).size).toBeLessThan(fastRows.length)
  })

  test('UI-134: a candidate row leads with the DNA\'s name and the clone\'s name under it in both modes; a candidate\'s card shows no stature', async () => {
    await expect(page.getByTestId('draft-board')).toBeVisible()
    const first = candidates(page).first()
    await expect(first).toBeVisible()
    const lead = async () => [await first.getByTestId('row-dna-name').innerText(), await first.getByTestId('row-clone-name').innerText()]
    const clones = await lead()
    expect(clones[1]).toMatch(/ [A-Z]{3}-\d+$/)
    expect(clones[0]).not.toMatch(/ [A-Z]{3}-\d+$/)
    expect(clones[0]).toMatch(/ ’\d\d$/)
    await page.getByTestId('btn-name-switch').tap()
    expect(await lead()).toEqual(clones)
    await page.getByTestId('btn-name-switch').tap()
    expect(await lead()).toEqual(clones)
    // the card of a candidate: no stature, its close key returns to the board
    await first.getByTestId('btn-open').tap()
    await expect(page.getByTestId('card-name')).toBeVisible()
    await expect(page.getByTestId('card-cat-technical')).toBeVisible()
    await expect(page.getByTestId('card-stature-row')).toHaveCount(0)
    await page.getByTestId('btn-card-close').tap()
    await expect(page.getByTestId('draft-board')).toBeVisible()
  })

  test('UI-074: candidates show the five categories as numbers in current stars, with no range and no star symbol; every column sorts, a second tap the other way (P3)', async () => {
    const first = candidates(page).first()
    for (const c of CATEGORIES) await expect(first.getByTestId(`row-cat-${c}`)).toBeVisible()
    await expect(first.getByTestId('row-position')).toBeVisible()
    await expect(first.getByTestId('row-age')).toHaveText(await first.getAttribute('data-age') ?? '')
    await expect(page.getByTestId('draft-rows').locator('.star-range')).toHaveCount(0)
    expect(await page.getByTestId('draft-rows').innerText()).not.toMatch(/[★☆]/)
    const heads = await page.getByTestId('draft-head').locator('button').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))
    expect(heads).toEqual(['name', 'position', 'age', ...CATEGORIES].map((k) => `sort-${k}`))
    // a new order draws its rows again, a few a task: read them once the page of 40 is drawn
    const drawn = () => expect(candidates(page)).toHaveCount(40)
    const ages = () => candidates(page).evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-age'))))
    await page.getByTestId('sort-age').tap()
    await expect(page.getByTestId('draft-rows')).toHaveAttribute('data-sort', 'age')
    await expect(page.getByTestId('sort-age')).toHaveAttribute('aria-pressed', 'true')
    await drawn()
    let a = await ages()
    expect(a).toEqual([...a].sort((x, y) => x - y))
    await page.getByTestId('sort-age').tap()
    await expect(page.getByTestId('draft-head')).toHaveAttribute('data-desc', 'true')
    await drawn()
    a = await ages()
    expect(a).toEqual([...a].sort((x, y) => y - x))
    await page.getByTestId('sort-goalkeeping').tap()
    await expect(page.getByTestId('draft-rows')).toHaveAttribute('data-sort', 'goalkeeping')
    await drawn()
    const stars = await candidates(page).locator('[data-testid="row-cat-goalkeeping"]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-stars'))))
    expect(stars.length).toBeGreaterThan(0)
    expect(stars).toEqual([...stars].sort((x, y) => y - x))
    await page.getByTestId('sort-name').tap()
    await expect(page.getByTestId('draft-rows')).toHaveAttribute('data-sort', 'name')
    await drawn()
    const names = await candidates(page).getByTestId('row-dna-name').allInnerTexts()
    expect(names).toEqual([...names].sort((x, y) => x.localeCompare(y)))
    await page.getByTestId('sort-position').tap()
    await expect(page.getByTestId('draft-rows')).toHaveAttribute('data-sort', 'position')
  })

  test('UI-135: a pick of stature 6, 6.5 or 7 plays its level of the reveal and a tap skips it; a lower pick and Auto-complete play nothing (DEC-37)', async () => {
    await watchReveal(page)
    const levels = ref<Record<string, number | null>>('levels', started, journal)
    const legend = firstAt(await candidateIds(page), levels, (l) => l !== null)
    expect(legend, 'a free goalkeeper of stature 6 or more in round 1').not.toBeNull()
    await pickClone(page, legend!)
    journal.push({ type: 'draft-pick', cloneId: legend! })
    const reveal = page.getByTestId('draft-reveal')
    await expect(reveal).toBeVisible({ timeout: 60_000 })
    await expect(reveal).toHaveAttribute('data-level', String(levels[legend!]))
    await expect(page.getByTestId('reveal-level')).toHaveText(en[`reveal.level.${levels[legend!]}` as keyof typeof en])
    await reveal.tap()
    await expect(reveal).toHaveCount(0)
    await onClock(page)
    expect(await have(page, 'P')).toBe(3)
    // round 2: a pick below stature 6 plays nothing
    await watchReveal(page)
    const lower = ref<Record<string, number | null>>('levels', started, journal)
    const plain = firstAt(await candidateIds(page), lower, (l) => l === null)!
    const before = await have(page, 'D')
    await pickClone(page, plain)
    journal.push({ type: 'draft-pick', cloneId: plain })
    await expect.poll(() => have(page, 'D'), { timeout: 60_000 }).toBe(before + 1)
    await onClock(page)
    expect(await revealsSeen(page)).toEqual([])
  })

  test('UI-155: the round switch goes back to an earlier round and lists all its picks in pick order, forward returns to the round in play, and rounds not played yet are not reachable', async () => {
    // round 3, on the user's turn: rounds 1 and 2 are over
    await roundIs(page, 3, 'DEFENDERS')
    await expect(page.getByTestId('tt-500')).toContainText(/pick\s+\d+\s+of\s+\d+\./i)
    const sw = page.getByTestId('ticker-rounds')
    await expect(sw).toHaveAttribute('data-round', '3')
    await expect(page.getByTestId('ticker-round')).toHaveText('Round 3 of 7')
    await expect(page.getByTestId('btn-round-next')).toBeDisabled()
    await expect(page.getByTestId('btn-round-current')).toHaveCount(0)
    const inPlay = await tickerRows(page).count()
    expect(inPlay).toBe((await userPick(page)) - 1)
    await page.getByTestId('btn-round-prev').tap()
    await page.getByTestId('btn-round-prev').tap()
    await expect(sw).toHaveAttribute('data-round', '1')
    await expect(page.getByTestId('btn-round-prev')).toBeDisabled()
    await expect(page.getByTestId('ticker-rows')).toHaveAttribute('data-round', '1')
    await expect(tickerRows(page)).toHaveCount(round1Turns)
    const order = await tickerRows(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))
    expect(order).toEqual(Array.from({ length: round1Turns }, (_, k) => `pick-0-${k}`))
    // the user's own pick of round 1 in the own colour
    await expect(page.getByTestId('ticker-rows').locator('.ticker-own')).toHaveCount(1)
    // the panel keeps its height and scrolls inside
    const panel = await box(page, 'ticker-rows')
    expect(panel.height).toBeLessThan(200)
    expect(await page.getByTestId('ticker-rows').evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
    // forward: round 2 whole, then the round in play, which the switch follows again
    await page.getByTestId('btn-round-next').tap()
    await expect(sw).toHaveAttribute('data-round', '2')
    await expect(tickerRows(page)).toHaveCount(await turns(page))
    await expect(page.getByTestId('btn-round-current')).toBeVisible()
    await page.getByTestId('btn-round-next').tap()
    await expect(sw).toHaveAttribute('data-round', '3')
    await expect(tickerRows(page)).toHaveCount(inPlay)
    await expect(page.getByTestId('btn-round-current')).toHaveCount(0)
    // Current round returns from an earlier one
    await page.getByTestId('btn-round-prev').tap()
    await expect(sw).toHaveAttribute('data-round', '2')
    await page.getByTestId('btn-round-current').tap()
    await expect(sw).toHaveAttribute('data-round', '3')
  })

  test('UI-070: on the user\'s turn, picking a candidate raises that role\'s counter and the draft moves on to the next clubs', async () => {
    // round 3 (defenders): the pick raises the counter, the round's picks list the clubs after the user, and round 4 opens
    await roundIs(page, 3, 'DEFENDERS')
    const levels = ref<Record<string, number | null>>('levels', started, journal)
    const plain = firstAt(await candidateIds(page), levels, (l) => l === null)!
    const before = await have(page, 'D')
    await pickClone(page, plain)
    journal.push({ type: 'draft-pick', cloneId: plain })
    await expect.poll(() => have(page, 'D'), { timeout: 60_000 }).toBe(before + 1)
    await roundIs(page, 4, 'MIDFIELDERS')
    await onClock(page)
    await expect(page.getByTestId(`row-clone-${plain}`)).toHaveCount(0)
    await expect(page.getByTestId('places-M')).toBeVisible()
    await expect(page.getByTestId('draft-picks').locator('li').first()).toBeVisible()
  })

  test('UI-072: Auto-pick picks one candidate on the user\'s turn', async () => {
    await watchReveal(page)
    const before = await have(page, 'M')
    const ids = new Set(Object.keys(ref<Record<string, number | null>>('levels', started, journal)).map(Number))
    await page.getByTestId('btn-auto-pick').tap()
    journal.push({ type: 'auto-draft-pick' })
    await expect.poll(() => have(page, 'M'), { timeout: 60_000 }).toBe(before + 1)
    await roundIs(page, 5, 'MIDFIELDERS')
    await onClock(page)
    // the clone it took is in the user's squad and was a candidate of round 4
    const mine = await page.getByTestId('places-M').locator('[data-testid^="row-own-"]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-testid')!.replace('row-own-', ''))))
    expect(mine.filter((id) => ids.has(id))).toHaveLength(1)
    // a legend's reveal, if Auto-pick took one, closes on a key
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('draft-reveal')).toHaveCount(0)
  })

  test('UI-073: picks made on the screen give the same squad as replay of the same draft-pick commands', async () => {
    // rounds 5 and 6 by Pick below stature 6, then Auto-complete for round 7, which plays no reveal
    for (const role of ['M', 'F'] as const) {
      const levels = ref<Record<string, number | null>>('levels', started, journal)
      const plain = firstAt(await candidateIds(page), levels, (l) => l === null)!
      const before = await have(page, role)
      await pickClone(page, plain)
      journal.push({ type: 'draft-pick', cloneId: plain })
      await expect.poll(() => have(page, role), { timeout: 60_000 }).toBe(before + 1)
      await onClock(page)
    }
    await roundIs(page, 7, 'FORWARDS')
    await watchReveal(page)
    await page.getByTestId('btn-auto-complete').tap()
    journal.push({ type: 'auto-complete-draft' })
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
    expect(await revealsSeen(page), 'Auto-complete plays no reveal').toEqual([])
    // every clone of the club is a row of the Squad's lineup lists
    const shown = (await openOwnSquad(page)).sort((a, b) => a - b)
    expect(shown).toEqual(ref<number[]>('squad', started, journal))
  })
})

// The worker's draft view with the quota of the round's role full, as a club that holds its role's places reaches it.
const FULL_QUOTA = () => {
  const Native = Worker
  class Patched extends Native {
    set onmessage(cb: ((e: MessageEvent) => void) | null) {
      super.onmessage = cb && ((e: MessageEvent) => {
        const d = e.data as { ok?: boolean; result?: { kind?: string; role?: string; quota?: Record<string, { have: number; need: number }> } }
        if (d?.ok && d.result?.kind === 'draft' && d.result.role && d.result.quota) d.result.quota[d.result.role].have = d.result.quota[d.result.role].need
        cb(e)
      })
    }
    get onmessage() { return super.onmessage }
  }
  ;(window as unknown as { Worker: typeof Worker }).Worker = Patched
}

test('UI-071: candidates of a role whose quota is full are disabled and name the reason', async ({ browser: b }) => {
  const ctx = await newChosenContext(b, { viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: BASE })
  await ctx.addInitScript(FULL_QUOTA)
  const p = await ctx.newPage()
  await toDraft(p)
  await p.getByTestId('btn-play-draft').tap()
  const first = candidates(p).first()
  await expect(first).toBeVisible()
  await expect(first).toHaveAttribute('data-full', 'true')
  await expect(first.getByTestId('btn-pick')).toBeDisabled()
  await expect(first.getByTestId('row-full')).toHaveText('Your goalkeepers are full: 3 of 3')
  // its card still opens
  await first.getByTestId('btn-open').tap()
  await expect(p.getByTestId('card-name')).toBeVisible()
  await ctx.close()
})

// the worker's draft views as they reach the page, so the test knows the picks the ticker has still to play; and the free clones
// the engine holds after each command.
const RECORD_PICKS = () => {
  const Native = Worker
  class Recording extends Native {
    set onmessage(cb: ((e: MessageEvent) => void) | null) {
      super.onmessage = cb && ((e: MessageEvent) => {
        const d = e.data as { ok?: boolean; result?: { kind?: string; picks?: { pick: number; clubId: number; cloneId: number }[]; candidates?: { cloneId: number }[] } }
        if (d?.ok && d.result?.kind === 'draft') {
          const w = window as unknown as { __picks: unknown; __free: number[] }
          w.__picks = d.result.picks
          w.__free = (d.result.candidates ?? []).map((c) => c.cloneId)
        }
        cb(e)
      })
    }
    get onmessage() { return super.onmessage }
  }
  ;(window as unknown as { Worker: typeof Worker }).Worker = Recording
}
type RecordedPick = { pick: number; clubId: number; cloneId: number }
const recordedPicks = (p: Page) => p.evaluate(() => (window as unknown as { __picks: RecordedPick[] }).__picks)
const engineFree = (p: Page) => p.evaluate(() => (window as unknown as { __free: number[] }).__free)

/** from now on, each candidate row that turns taken (with its "→ club" line and whether a Pick key is left) and each row that leaves
 * the table, with the time; `rowEvents` reads them back. */
const watchRows = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { __rows: { taken: Record<number, { at: number; text: string; pick: number }>; left: Record<number, number> } }
  w.__rows = { taken: {}, left: {} }
  const list = document.querySelector('[data-testid="draft-rows"]')!
  const idOf = (el: Element) => Number(el.getAttribute('data-testid')!.replace('row-clone-', ''))
  const isRow = (n: Node): n is Element => n instanceof Element && n.matches('li[data-testid^="row-clone-"]')
  new MutationObserver((records) => {
    const now = performance.now()
    for (const r of records) {
      if (r.type === 'attributes' && isRow(r.target) && r.target.getAttribute('data-taken') === 'true') {
        w.__rows.taken[idOf(r.target)] ??= { at: now, text: r.target.querySelector('[data-testid="row-taken"]')?.textContent ?? '', pick: r.target.querySelectorAll('[data-testid="btn-pick"]').length }
      }
      if (r.target === list) for (const n of r.removedNodes) if (isRow(n)) w.__rows.left[idOf(n)] = now
    }
  }).observe(list, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-taken'] })
})
const rowEvents = (page: Page) => page.evaluate(() => (window as unknown as { __rows: { taken: Record<number, { at: number; text: string; pick: number }>; left: Record<number, number> } }).__rows)

/** samples, once a frame while the ticker plays, the ticker's played count, the head's count of free clones and the Pick keys left
 * enabled in the table, from the playback's start to its end; `samples` reads them back. */
const sampleBoard = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { __samples: { played: number; count: number; enabled: number }[] }
  w.__samples = []
  const until = performance.now() + 60_000
  const frame = () => {
    const ticker = document.querySelector('[data-testid="draft-picks"]')
    const playing = ticker?.getAttribute('data-playing') === 'true'
    if (playing) w.__samples.push({
      played: Number(ticker!.getAttribute('data-played')),
      count: Number(document.querySelector('[data-testid="draft-count"]')!.getAttribute('data-count')),
      enabled: document.querySelectorAll('[data-testid="draft-rows"] [data-testid="btn-pick"]:not([disabled])').length,
    })
    if ((playing || w.__samples.length === 0) && performance.now() < until) requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
})
const samples = (page: Page) => page.evaluate(() => (window as unknown as { __samples: { played: number; count: number; enabled: number }[] }).__samples)

test('UI-156: while the ticker plays, a clone picked later in the round is still among the candidates, turns taken with the club\'s name in place of Pick when his pick plays, and leaves the list a second later', async ({ browser: b }) => {
  const ctx = await newChosenContext(b, { viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: BASE })
  await ctx.addInitScript(RECORD_PICKS)
  const p = await ctx.newPage()
  await toDraft(p)
  const picks = await recordedPicks(p)
  expect(picks.length).toBeGreaterThan(20)
  await p.getByTestId('btn-play-draft').tap()
  const ticker = p.getByTestId('draft-picks')
  await expect(ticker).toHaveAttribute('data-playing', 'true')
  // by name, the picked clones stand among the free ones in the first rows
  await p.getByTestId('sort-name').tap()
  await expect(p.getByTestId('draft-rows')).toHaveAttribute('data-sort', 'name')
  await expect(candidates(p)).toHaveCount(40)
  await watchRows(p)
  const drawn = new Set(await candidateIds(p))
  const played = Number(await ticker.getAttribute('data-played'))
  const later = picks.filter((x) => x.pick > played + 5 && x.pick < picks.length - 3 && drawn.has(x.cloneId)).at(-1)
  expect(later, 'a clone picked later in the round among the first 40 rows').toBeDefined()
  const row = p.getByTestId(`row-clone-${later!.cloneId}`)
  await expect(row).toHaveAttribute('data-taken', 'false')
  await expect(row.getByTestId('btn-pick')).toBeDisabled()
  // his pick plays: taken, with the club that took him in place of Pick; a second later the row leaves, while the ticker plays on
  await expect(p.getByTestId(`pick-0-${later!.pick}`)).toBeAttached({ timeout: 15_000 })
  const club = await p.getByTestId(`pick-0-${later!.pick}`).locator('.ticker-club').innerText()
  const shownAt = Number(await p.getByTestId(`pick-0-${later!.pick}`).getAttribute('data-at'))
  await expect(row).toHaveCount(0, { timeout: 5_000 })
  const ev = await rowEvents(p)
  const seen = ev.taken[later!.cloneId]
  expect(seen, 'the row turned taken before it left').toBeDefined()
  expect(seen.text).toBe(`→ ${club}`)
  expect(seen.pick, 'no Pick key on a taken row').toBe(0)
  expect(seen.at - shownAt, 'taken as his pick plays').toBeLessThan(250)
  expect(ev.left[later!.cloneId] - shownAt, 'about a second taken').toBeGreaterThanOrEqual(950)
  expect(ev.left[later!.cloneId] - shownAt).toBeLessThan(2500)
  // the playback ends: no taken row is left and the free ones stay
  await onClock(p)
  await expect(p.locator('[data-testid="draft-rows"] > li[data-taken="true"]')).toHaveCount(0, { timeout: 2_000 })
  await ctx.close()
})

test('UI-215: in round 2\'s playback the count of free clones falls one by one as each pick of the round plays, Pick stays off, a picked clone\'s row shows taken then leaves, and at the user\'s turn the list is the engine\'s free clones', async ({ browser: b }) => {
  const ctx = await newChosenContext(b, { viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: BASE })
  await ctx.addInitScript(RECORD_PICKS)
  const p = await ctx.newPage()
  await toDraft(p)
  await p.getByTestId('btn-play-draft').tap()
  await p.getByTestId('btn-draft-skip').tap()
  await onClock(p)
  const round1 = await turns(p)
  // by tactical, the defenders the clubs take first stand in the first rows
  await p.getByTestId('sort-tactical').tap()
  await expect(p.getByTestId('draft-rows')).toHaveAttribute('data-sort', 'tactical')
  // the user's pick in round 1: the rest of round 1 (keepers) and round 2's picks before his turn (defenders) play in the ticker
  await candidates(p).first().getByTestId('btn-pick').tap()
  const reveal = p.getByTestId('draft-reveal')
  // round 2 is the defenders', the page's title naming the role
  await expect(roundTitle(p)).toContainText('DEFENDERS', { timeout: 60_000 })
  await sampleBoard(p)
  await watchRows(p)
  if (await reveal.count()) await reveal.tap()
  await expect(reveal).toHaveCount(0)
  await onClock(p)
  const round2 = await recordedPicks(p)
  const free = await engineFree(p)
  expect(round2.length, 'round 2\'s picks before the user\'s turn').toBeGreaterThan(5)
  const s = await samples(p)
  expect(s.length).toBeGreaterThan(10)
  // the count is the engine's free defenders plus round 2's picks not played yet; the keepers of round 1 leave it as it is
  for (const x of s) expect(x.count, `count at ${x.played} played`).toBe(free.length + round2.length - Math.max(0, x.played - round1))
  expect(new Set(s.filter((x) => x.played > round1).map((x) => x.count)).size, 'counts seen while round 2 played').toBeGreaterThanOrEqual(Math.min(round2.length, 5))
  expect(s.every((x) => x.enabled === 0), 'no Pick key enabled while the ticker plays').toBe(true)
  // every row that left was taken first, with "→ club" in place of Pick, for about a second
  await expect(p.locator('[data-testid="draft-rows"] > li[data-taken="true"]')).toHaveCount(0, { timeout: 2_000 })
  const ev = await rowEvents(p)
  const left = Object.keys(ev.left).map(Number)
  expect(left.length, 'rows that left the table').toBeGreaterThan(0)
  for (const id of left) {
    expect(ev.taken[id], `row ${id} taken before it left`).toBeDefined()
    expect(ev.taken[id].text).toMatch(/^→ \S/)
    expect(ev.taken[id].pick).toBe(0)
    expect(ev.left[id] - ev.taken[id].at, `row ${id} taken for about a second`).toBeGreaterThanOrEqual(900)
  }
  // at the user's turn the table is the engine's free clones, every one of them
  expect(Number(await p.getByTestId('draft-count').getAttribute('data-count'))).toBe(free.length)
  while (await p.getByTestId('btn-draft-more').count()) await p.getByTestId('btn-draft-more').tap()
  expect((await candidateIds(p)).sort((x, y) => x - y)).toEqual([...free].sort((x, y) => x - y))
  await expect(candidates(p).first().getByTestId('btn-pick')).toBeEnabled()
  await ctx.close()
})

test('UI-216: a candidate\'s card opened while the ticker plays shows him free with Pick disabled until his pick plays, then Taken by the club, with no Pick key', async ({ browser: b }) => {
  const ctx = await newChosenContext(b, { viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: BASE })
  await ctx.addInitScript(RECORD_PICKS)
  const p = await ctx.newPage()
  await toDraft(p)
  const picks = await recordedPicks(p)
  await p.getByTestId('btn-play-draft').tap()
  const ticker = p.getByTestId('draft-picks')
  await p.getByTestId('sort-name').tap()
  await expect(candidates(p)).toHaveCount(40)
  const drawn = new Set(await candidateIds(p))
  const played = Number(await ticker.getAttribute('data-played'))
  const later = picks.filter((x) => x.pick > played + 5 && x.pick < picks.length - 3 && drawn.has(x.cloneId)).at(-1)
  expect(later, 'a clone picked later in the round among the first 40 rows').toBeDefined()
  await p.getByTestId(`row-clone-${later!.cloneId}`).getByTestId('btn-open').tap()
  const card = p.getByTestId('dialog-card')
  await expect(p.getByTestId('card-name')).toBeVisible()
  expect(Number(await ticker.getAttribute('data-played'))).toBeLessThan(later!.pick)
  // before his pick plays: a free clone, as the list shows him
  await expect(p.getByTestId('card-sub')).toContainText('free agent')
  await expect(p.getByTestId('card-taken')).toHaveCount(0)
  // the card's Pick waits for the ticker, as the row's does
  await expect(card.getByTestId('btn-card-pick')).toBeDisabled()
  await expect(p.getByTestId('card-pick-reason')).toHaveText(en['card.pick-wait'])
  // his pick plays under the card
  await expect(p.getByTestId(`pick-0-${later!.pick}`)).toBeAttached({ timeout: 15_000 })
  const club = await p.getByTestId(`pick-0-${later!.pick}`).locator('.ticker-club').innerText()
  await expect(p.getByTestId('card-taken')).toHaveText(`Taken by ${club}`)
  await expect(p.getByTestId('card-sub')).toContainText(club)
  await expect(card.getByTestId('btn-card-pick')).toHaveCount(0)
  await p.getByTestId('btn-card-close').tap()
  await expect(p.getByTestId(`row-clone-${later!.cloneId}`)).toHaveCount(0, { timeout: 5_000 })
  await ctx.close()
})

test('Auto-complete from the opening page skips the draft to Home, with no reveal (DEC-32)', async ({ page: p }) => {
  await toDraft(p)
  await watchReveal(p)
  await p.getByTestId('btn-auto-complete').tap()
  await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
  await expect(p.getByTestId('home-squad')).toContainText('goalkeepers')
  expect(await revealsSeen(p)).toEqual([])
})

/** The primary button's right edge is the rightmost of the foot bar's buttons, and the bar has a primary and another button. */
async function primaryRightmost(p: Page, buttons: number) {
  const bar = p.locator('.foot-bar:has(.btn-primary)')
  await expect(bar.locator('button:visible')).toHaveCount(buttons)
  const primary = (await bar.locator('.btn-primary:visible').boundingBox())!
  for (const b of await bar.locator('button:visible').all()) {
    const o = (await b.boundingBox())!
    expect(o.x + o.width).toBeLessThanOrEqual(primary.x + primary.width + 0.5)
  }
  expect(primary.x + primary.width).toBeGreaterThan(await p.evaluate(() => window.innerWidth) - 40)
}

test('UI-158: in every state of the draft the primary button is the rightmost of the action bar, and Home after it has no action bar', async ({ page: p }) => {
  await toDraft(p)
  await primaryRightmost(p, 2) // Auto-complete, Play the draft
  await p.getByTestId('btn-play-draft').tap()
  await expect(p.getByTestId('btn-draft-skip')).toBeVisible()
  await primaryRightmost(p, 2) // Auto-complete, Skip
  await p.getByTestId('btn-draft-skip').tap()
  await onClock(p)
  await expect(p.getByTestId('btn-auto-complete')).toHaveClass(/btn-primary/)
  await primaryRightmost(p, 2) // Auto-pick, Auto-complete
  await p.getByTestId('btn-auto-complete').tap()
  await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
  // Home has no action bar; its foot holds the tabs, the sixth naming the window's day (a contract in its last season waits for
  // nothing)
  await expect(p.locator('[data-screen-foot] .btn')).toHaveCount(0)
  await expect(p.locator('[data-testid="tab-continue"][data-action="advance-window-day"]')).toHaveAttribute('data-hold', '')
})

test('UI-077: at the tablet\'s landscape width the squad, the candidates and the ticker stand side by side, and Skip puts the user on the clock at once', async ({ browser: b }) => {
  const ctx = await newChosenContext(b, { viewport: { width: 1400, height: 900 }, hasTouch: true, baseURL: BASE })
  const p = await ctx.newPage()
  await toDraft(p)
  // the opening page: the terminal beside the four roles
  const [head, squad0] = [await box(p, 'tt-500'), await box(p, 'draft-squad')]
  expect(head.x + head.width).toBeLessThanOrEqual(squad0.x)
  await p.getByTestId('btn-play-draft').tap()
  await expect(p.getByTestId('draft-picks')).toHaveAttribute('data-playing', 'true')
  const [squad, list, ticker] = [await box(p, 'draft-squad'), await box(p, 'draft-list'), await box(p, 'draft-picks')]
  expect(squad.x + squad.width).toBeLessThanOrEqual(list.x)
  expect(list.x + list.width).toBeLessThanOrEqual(ticker.x)
  expect(ticker.x + ticker.width).toBeLessThanOrEqual(1400)
  expect(list.width).toBeGreaterThan(560)
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1400)
  // a candidate's row is one line: its numbers beside its name
  const first = candidates(p).first()
  await expect(first).toBeVisible()
  const [name, tec] = [(await first.getByTestId('row-dna-name').boundingBox())!, (await first.getByTestId('row-cat-technical').boundingBox())!]
  expect(Math.abs(name.y - tec.y)).toBeLessThan(name.height)
  // Skip: every waiting pick shows and the user is on the clock
  await p.getByTestId('btn-draft-skip').tap()
  await expect(p.getByTestId('btn-auto-pick')).toBeEnabled({ timeout: 1000 })
  await expect(p.getByTestId('draft-picks')).toHaveAttribute('data-playing', 'false')
  expect(Number(await p.getByTestId('draft-picks').getAttribute('data-played'))).toBe((await userPick(p)) - 1)
  await expect(p.getByTestId('ticker-clock')).toContainText(en['draft.on-clock-you'])
  await ctx.close()
})

test('UI-195: Skip during the draft\'s first, slow picks shows every waiting pick and puts the user on the clock at once', async ({ browser: b }) => {
  const ctx = await newChosenContext(b, { viewport: { width: 390, height: 844 }, hasTouch: true, baseURL: BASE })
  const p = await ctx.newPage()
  await toDraft(p)
  await p.getByTestId('btn-play-draft').tap()
  const ticker = p.getByTestId('draft-picks')
  // the first pick plays a second after the tap, the next 0.8 s later: Skip lands among the slow picks
  await expect(p.getByTestId('pick-0-0')).toBeAttached({ timeout: 10_000 })
  const played = Number(await ticker.getAttribute('data-played'))
  expect(played).toBeLessThan(4)
  expect(Number(await p.getByTestId('pick-0-0').getAttribute('data-gap'))).toBe(1000)
  await p.getByTestId('btn-draft-skip').tap()
  await expect(p.getByTestId('btn-auto-pick')).toBeEnabled({ timeout: 1000 })
  await expect(ticker).toHaveAttribute('data-playing', 'false')
  const before = (await userPick(p)) - 1
  expect(before).toBeGreaterThan(20)
  expect(Number(await ticker.getAttribute('data-played'))).toBe(before)
  await expect(p.getByTestId(`pick-0-${before - 1}`)).toBeAttached()
  await expect(p.getByTestId('ticker-clock')).toContainText(en['draft.on-clock-you'])
  await ctx.close()
})

test('UI-153: at 390, 1200 (the MatePad) and 1440 px a candidate\'s names are readable and the head\'s NAME and POS labels do not overlap', async ({ browser: b }) => {
  for (const [w, h] of [[390, 844], [1200, 790], [1440, 900]] as const) {
    const ctx = await newChosenContext(b, { viewport: { width: w, height: h }, hasTouch: true, baseURL: BASE })
    const p = await ctx.newPage()
    await toDraft(p)
    await p.getByTestId('btn-play-draft').tap()
    await p.getByTestId('btn-draft-skip').tap()
    const first = candidates(p).first()
    await expect(first).toBeVisible()
    const rows = await candidates(p).count()
    for (let i = 0; i < Math.min(rows, 5); i++) {
      // the name's cell is at least 100 px wide, and the name itself is whole or at least 100 px (a short name is as wide as its text)
      const cell = candidates(p).nth(i).getByTestId('row-dna-name')
      expect((await cell.locator('xpath=ancestor::*[@data-col="name"][1]').boundingBox())!.width, `${w}: row ${i} name cell width`).toBeGreaterThanOrEqual(100)
      const [width, whole] = await cell.evaluate((el) => [el.getBoundingClientRect().width, el.scrollWidth <= el.clientWidth])
      expect(width >= 100 || whole, `${w}: row ${i} name is cut`).toBe(true)
      expect(width, `${w}: row ${i} name width`).toBeGreaterThan(20)
    }
    const [n, pos] = [(await p.getByTestId('sort-name').boundingBox())!, (await p.getByTestId('sort-position').boundingBox())!]
    const apart = n.x + n.width <= pos.x + 0.5 || pos.x + pos.width <= n.x + 0.5 || n.y + n.height <= pos.y + 0.5 || pos.y + pos.height <= n.y + 0.5
    expect(apart, `${w}: NAME and POS boxes are disjoint`).toBe(true)
    expect(await p.evaluate(() => document.documentElement.scrollWidth), `${w}: no horizontal scroll`).toBeLessThanOrEqual(w)
    await ctx.close()
  }
})

// at 390 px, and at 312 px (390 px with the phone's text at 125 %), each number of a candidate row is its own cell under its head
// label: the head's cell and the value's cell of age and every category share their x within 2 px, each value stays inside its cell
// and clear of Pick, and the next value starts at least 4 px after it. The number heads sit on one line. Also on an Android phone
// 1080 px wide at DPR 3 (360 CSS px, Chromium's Android user agent): the head and the rows are one grid, so POS and NAME start
// where the rows' position and name start, each number's label ends where its value ends (numbers right-aligned under right-aligned
// labels), the head's two lines of labels stand together, and the sorted column is marked in the rows too.
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const UI191_DEVICES = [
  ['390', { viewport: { width: 390, height: 844 } }],
  ['312', { viewport: { width: 312, height: 675 } }],
  ['Android 360', { viewport: { width: 360, height: 740 }, deviceScaleFactor: 3, isMobile: true, userAgent: ANDROID_UA }],
] as const
test('UI-191: at 390 and 312 px and on a 360 px Android phone the candidates\' position, name, age and ratings each sit under their head label, and the sorted column is marked in the rows', async ({ browser: b }) => {
  for (const [w, opts] of UI191_DEVICES) {
    const ctx = await newChosenContext(b, { ...opts, hasTouch: true, baseURL: BASE })
    const p = await ctx.newPage()
    await toDraft(p)
    await p.getByTestId('btn-play-draft').tap()
    await p.getByTestId('btn-draft-skip').tap()
    await expect(candidates(p).first()).toBeVisible()
    await p.getByTestId('sort-physical').tap()
    await expect(p.getByTestId('draft-rows')).toHaveAttribute('data-sort', 'physical')
    const cols = [['age', 'row-age'], ...CATEGORIES.map((c) => [c, `row-cat-${c}`])] as const
    const heads = await Promise.all(cols.map(([k]) => p.getByTestId(`sort-${k}`).boundingBox()))
    // the ink of a head's label (its text and the sort arrow), centred in its button
    const ink = (el: Element) => { const r = document.createRange(); r.selectNodeContents(el); const b = r.getBoundingClientRect(); return { x: b.x, right: b.right, top: b.top, bottom: b.bottom } }
    const headInk = await Promise.all(cols.map(([k]) => p.getByTestId(`sort-${k}`).evaluate(ink)))
    const headTops = heads.map((h) => Math.round(h!.y))
    expect(new Set(headTops).size, `${w}: the number heads sit on one line`).toBe(1)
    const [posHead, nameHead] = await Promise.all(['sort-position', 'sort-name'].map((id) => p.getByTestId(id).evaluate(ink)))
    expect(headInk[0].top - Math.max(posHead.bottom, nameHead.bottom), `${w}: the head's two lines of labels stand together`).toBeLessThanOrEqual(12)
    const sortedColour = await p.getByTestId('sort-physical').evaluate((e) => getComputedStyle(e).color)
    for (let i = 0; i < Math.min(await candidates(p).count(), 5); i++) {
      const row = candidates(p).nth(i)
      const [pos, name] = await Promise.all([row.getByTestId('row-position').boundingBox(), row.getByTestId('row-dna-name').boundingBox()])
      expect(Math.abs(pos!.x - posHead.x), `${w}: row ${i}: the position starts under POS`).toBeLessThanOrEqual(2)
      expect(Math.abs(name!.x - nameHead.x), `${w}: row ${i}: the name starts under NAME`).toBeLessThanOrEqual(2)
      const cells = await Promise.all(cols.map(([, id]) => row.getByTestId(id).evaluate((el) => {
        const cell = el.closest('.dt-num')!.getBoundingClientRect()
        const r = document.createRange(); r.selectNodeContents(el); const ink = r.getBoundingClientRect()
        return { x: cell.x, right: cell.right, inkX: ink.x, inkRight: ink.right, colour: getComputedStyle(el).color }
      })))
      cols.forEach(([k], j) => {
        const h = heads[j]!
        expect(Math.abs(cells[j].x - h.x), `${w}: row ${i} ${k}: the cell's left edge under its head`).toBeLessThanOrEqual(2)
        expect(Math.abs(cells[j].right - (h.x + h.width)), `${w}: row ${i} ${k}: the cell's right edge under its head`).toBeLessThanOrEqual(2)
        expect(cells[j].inkX, `${w}: row ${i} ${k}: the value stays inside its cell`).toBeGreaterThanOrEqual(cells[j].x - 0.5)
        // numbers right-aligned under right-aligned labels
        expect(Math.abs(headInk[j].right - cells[j].inkRight), `${w}: row ${i} ${k}: the label's right edge over its value's`).toBeLessThanOrEqual(2)
      })
      // the sorted column in the head's colour, the others not
      expect(cells[2].colour, `${w}: row ${i}: the sorted column marked`).toBe(sortedColour)
      expect(cells[1].colour, `${w}: row ${i}: another column unmarked`).not.toBe(sortedColour)
      const pick = (await row.getByTestId('btn-pick').boundingBox())!
      expect(cells[cells.length - 1].inkRight, `${w}: row ${i}: the last value clear of Pick`).toBeLessThanOrEqual(pick.x)
      for (let j = 1; j < cells.length; j++) {
        expect(cells[j].inkX - cells[j - 1].inkRight, `${w}: row ${i}: a gap between ${cols[j - 1][0]} and ${cols[j][0]}`).toBeGreaterThanOrEqual(4)
      }
    }
    expect(await p.evaluate(() => document.documentElement.scrollWidth), `${w}: no horizontal scroll`).toBeLessThanOrEqual(p.viewportSize()!.width)
    await ctx.close()
  }
})

// The machine running the suite is shared: a run under another job's load may miss the budget, so the test has two retries and
// every attempt's timings stay in the report.
test.describe(() => {
  test.describe.configure({ retries: 2 })
  test('P6: the draft\'s taps answer within 100 ms and show their content within 200 ms at 4× CPU throttling', async ({ page: p }, info) => {
    await toDraft(p)
    await p.evaluate(() => document.fonts.ready.then(() => undefined))
    await throttle(p)
    const timings: Timing[] = []
    timings.push(await measureTap(p, info, 'Play the draft → board', p.getByTestId('btn-play-draft'), '[data-testid="draft-rows"] > li'))
    // the ticker plays for about seven seconds from here; under a heavy load it may end before Skip takes the tap
    try {
      timings.push(await measureTap(p, info, 'Skip → your turn', p.getByTestId('btn-draft-skip'), '[data-testid="btn-auto-pick"]:not([disabled])', 1500))
    } catch (e) {
      if (!(e instanceof Error && e.name === 'TimeoutError')) throw e
    }
    await onClock(p)
    await expect(candidates(p)).toHaveCount(40)
    timings.push(await measureTap(p, info, 'candidate → card', candidates(p).first().getByTestId('btn-open'), '[data-testid="card-name"]'))
    timings.push(await measureTap(p, info, 'card → close', p.getByTestId('btn-card-close'), '[data-screen-root]:not([inert]) [data-testid="draft-rows"] > li'))
    await expect(candidates(p)).toHaveCount(40)
    timings.push(await measureTap(p, info, 'Pick → busy', candidates(p).first().getByTestId('btn-pick'), '[data-testid="draft-busy"], [data-testid="draft-reveal"]'))
    console.log(timings.map((t) => `${t.name}: ${t.response} ms / ${t.ready} ms`).join('\n'))
    for (const t of timings) expectWithinP6(t)
  })

  test('UI-157: in round 2 the round switch\'s back arrow shows round 1\'s picks within P6 at 4× CPU throttling', async ({ page: p }, info) => {
    await toDraft(p)
    await p.getByTestId('btn-play-draft').tap()
    await p.getByTestId('btn-draft-skip').tap()
    await onClock(p)
    await candidates(p).first().getByTestId('btn-pick').tap()
    const reveal = p.getByTestId('draft-reveal')
    await expect(reveal.or(p.getByTestId('btn-draft-skip'))).toBeVisible({ timeout: 60_000 })
    if (await reveal.count()) await reveal.tap()
    await expect(reveal).toHaveCount(0)
    if (await p.getByTestId('btn-draft-skip').count()) await p.getByTestId('btn-draft-skip').tap()
    await onClock(p)
    await expect(p.getByTestId('ticker-rounds')).toHaveAttribute('data-round', '2')
    await p.evaluate(() => document.fonts.ready.then(() => undefined))
    await throttle(p)
    const t = await measureTap(p, info, 'round ‹ → round 1', p.getByTestId('btn-round-prev'), '[data-testid="ticker-rows"][data-round="1"] > li')
    console.log(`${t.name}: ${t.response} ms / ${t.ready} ms`)
    expectWithinP6(t)
  })
})
