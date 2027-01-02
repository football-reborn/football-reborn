// UI-801…UI-803, WM-148: a past season on the player card's Stats table keeps its average rating, with a dash in its won, drawn and
// lost, the Career row shows the career's average, and a retired clone's record in the Almanac of the world shows each season's
// average and the career's; an old save shows a dash where its rows hold no average. card-seasons.ts plays a career of seed e2e-1
// into season 2's matchday 4 and saves it twice, as this build writes it and as an old build wrote it; the spec places both on the
// device of an Android phone (360×780, DPR 3, touch), resumes each from Start, and opens the cards from Market › Search and the
// record from the Almanac, at the phone and the MatePad in landscape (1200×673), the page resized on the same career. UI-3492: the
// same career saved at season 2's summary before any answer; at the phone, Market › Search opens a clone's card on its Seasons tab,
// which shows the season just finished once, one past row for season 1 and each row's header a different year. UI-865: the same
// career played on into season 3's summer window and saved a fourth time; at the phone, a retired clone's record of one season and
// one of two, each opened from the Almanac, read their totals with the noun of each count. `G166_RED=1` marks the rows as
// expected to fail, for the run on main's code, and `G182_RED=1` UI-865 alone. `G166_SHOTS=<folder>` saves the card of the clone
// with starts in both seasons as `g166-card-<phone|landscape>.png` and `g166-card-old-<size>.png` there, the record as
// `g166-record-<size>.png` and `g166-record-old-<size>.png`, and UI-865's totals as `g182-record-<1|2>-phone.png`; with no folder
// they go to the test's output folder (fr-ci's artifact).
import { expect, test, type Locator, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { seasonsCareer, type Save, type SeasonsCareer, type Target, type Totals } from './card-seasons.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { bootReady } from './flow.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const RED = process.env.G166_RED === '1'
const SHOTS = process.env.G166_SHOTS
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
] as const
const DASH = en['card.no-rating']
/** An average as the card shows one: RatingBadge.tsx's halfPoint, to the half point with one decimal; a dash for none. */
const average = (v: number | null) => (v === null ? DASH : (Math.round(v * 2) / 2).toFixed(1))

/** Places the saves' records in the device's store, as the game's worker writes them (card-moves.spec.ts places one alike). */
async function place(p: Page, c: SeasonsCareer): Promise<void> {
  await p.evaluate((c) => new Promise<void>((resolve, reject) => {
    const req = indexedDB.open('football-reborn', 1)
    req.onupgradeneeded = () => { for (const s of ['snapshots', 'careers', 'counters']) req.result.createObjectStore(s) }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction(['snapshots', 'careers', 'counters'], 'readwrite')
      for (const save of [c.current, c.old, c.ended, c.later]) {
        const bytes = Uint8Array.from(atob(save.snapshot.bytes), (ch) => ch.charCodeAt(0))
        tx.objectStore('snapshots').put({ ...save.snapshot, bytes }, save.snapshotKey)
        tx.objectStore('careers').put(save.pointer, save.careerId)
      }
      for (const [k, v] of c.counters) tx.objectStore('counters').put(v, k)
      tx.oncomplete = () => { db.close(); resolve() }
      tx.onerror = () => reject(tx.error)
    }
  }), c)
}

async function resume(p: Page, save: Save, season = 2): Promise<void> {
  await p.goto('/')
  await bootReady(p)
  await p.getByTestId(`btn-resume-${save.careerId}`).tap()
  await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
  await expect(p.getByTestId('home-phase')).toContainText(`Season ${season}`)
}

/** Market › Search narrowed to the clone by his code and generation, his card opened on its Stats tab. */
async function openStats(p: Page, target: Target): Promise<void> {
  if (!(await p.getByTestId('market-search').isVisible())) {
    await p.getByTestId('tab-market').tap()
    await p.getByTestId('tab-market-search').tap()
  }
  await expect(p.getByTestId('market-search')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
  const field = p.getByTestId('input-market-name')
  await field.fill('', { timeout: 10_000 })
  await field.pressSequentially(target.code.toLowerCase())
  await expect(p.getByTestId('market-count')).toHaveAttribute('data-count', '1', { timeout: 10_000 })
  await p.getByTestId(`row-clone-${target.cloneId}`).tap()
  await expect(p.getByTestId('card-name')).toBeVisible()
  await p.getByTestId('tab-seasons').tap()
  await expect(p.getByTestId('card-stats')).toBeVisible()
}
async function closeCard(p: Page): Promise<void> {
  await p.getByTestId('btn-card-close').tap()
  await expect(p.getByTestId('dialog-card')).toHaveCount(0)
}

/** Home › Almanac › World narrowed to the retired clone by his code and generation, his record opened. */
async function openRecord(p: Page, target: { cloneId: number; code: string }): Promise<void> {
  await p.getByTestId('tab-home').tap()
  await p.getByTestId('btn-open-almanac').tap()
  await p.getByTestId('world-filter-players').tap()
  await p.getByTestId('input-almanac-world').fill(target.code.toLowerCase())
  await p.getByTestId(`world-row-${target.cloneId}`).tap({ timeout: 20_000 })
  await expect(p.getByTestId('screen-almanac-clone')).toBeVisible()
  await expect(p.getByTestId('record-table')).toBeVisible()
}
async function closeRecord(p: Page): Promise<void> {
  await p.getByTestId('btn-back').tap()
  await p.getByTestId('tab-home').tap()
  await expect(p.getByTestId('screen-home')).toBeVisible()
}

/** The cells of a row after its season: club, starts, goals, average, won, drawn and lost. */
const cells = (row: Locator) => row.locator('td')
/** The card's past rows show the target's averages and a dash in won, drawn and lost; the Career row its average and no result. */
async function expectCard(p: Page, target: Target, tag: string): Promise<void> {
  for (const r of target.seasons) {
    await expect.soft(p.getByTestId(`card-past-${r.season}-average`), `${tag}, season ${r.season}: the average`).toHaveText(average(r.averageRating))
    for (const k of [4, 5, 6]) await expect.soft(cells(p.getByTestId(`card-past-${r.season}`)).nth(k), `${tag}, season ${r.season}: no result kept`).toHaveText(DASH)
  }
  await expect.soft(p.getByTestId('card-career-average'), `${tag}, the career's average`).toHaveText(average(target.career))
  for (const k of [4, 5, 6]) await expect.soft(cells(p.locator('[data-testid="card-stats"] tfoot tr')).nth(k), `${tag}, the career: no result`).toHaveText('')
  // the season in play keeps its won, drawn and lost
  for (const k of ['won', 'drawn', 'lost']) await expect.soft(p.getByTestId(`card-season-${k}`), `${tag}, this season: ${k}`).toHaveText(/^\d+$/)
}
/** The record's season rows and Career row show the target's averages. */
async function expectRecord(p: Page, target: Target, tag: string): Promise<void> {
  for (const r of target.seasons) {
    const row = p.locator(`[data-testid="record-season"][data-season="${r.season}"]`)
    await expect.soft(row.getByTestId('record-season-average'), `${tag}, season ${r.season}: the average`).toHaveText(average(r.averageRating))
  }
  await expect.soft(p.getByTestId('record-career-average'), `${tag}, the career's average`).toHaveText(average(target.career))
}
/** a count with its noun, the noun in the singular at 1: "1 season", "2 seasons", "0 goals". */
const counted = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`
/** the record's totals line as the record's view gives them, each count with its noun. */
const totalsText = (r: Totals) => `${counted(r.seasons, 'season')}, ${counted(r.starts, 'start')}, ${counted(r.goals, 'goal')}`

async function shot(p: Page, testId: string, name: string): Promise<void> {
  await p.getByTestId(testId).scrollIntoViewIfNeeded()
  await p.screenshot({ path: SHOTS ? `${SHOTS}/${name}.png` : test.info().outputPath(`${name}.png`) })
}

test.describe('a past season keeps its average rating on the card and in the record, on the phone and the MatePad', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let career: SeasonsCareer
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(600_000)
    career = await seasonsCareer()
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await p.goto('/')
    await bootReady(p)
    await place(p, career)
  })
  test.afterAll(async () => { await p.context().close() })
  test.beforeEach(() => { test.fail(RED, 'red on main\'s code') })

  test('UI-801: on a save of this build, the card\'s past row of season 1 shows its average to the half point and a dash in won, drawn and lost, a season-1 row with no start a dash in all four, the Career row the career\'s average, and this season\'s row its won, drawn and lost, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(300_000)
    const { rated, idle } = career.now
    expect(typeof rated.seasons.find((r) => r.season === 1)!.averageRating, 'the row of season 1 holds its average').toBe('number')
    expect(typeof rated.career, 'the career\'s average').toBe('number')
    expect(idle.seasons.find((r) => r.season === 1)!.averageRating, 'a season 1 with no start').toBeNull()
    await resume(p, career.current)
    for (const s of SIZES) {
      await resize(p, s.size)
      await openStats(p, rated)
      await expectCard(p, rated, `${s.tag}, starts in both seasons`)
      await shot(p, 'card-stats', `g166-card-${s.tag}`)
      await closeCard(p)
      await openStats(p, idle)
      await expectCard(p, idle, `${s.tag}, no start in season 1`)
      await closeCard(p)
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-802: on a save written by an older version, saveVersion 2, the card\'s past row of season 1 with starts shows a dash in its average, and the Career row a dash, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(300_000)
    const { rated, idle } = career.before
    expect(rated.seasons.find((r) => r.season === 1)!.averageRating, 'the old row of season 1').toBeNull()
    expect(rated.career, 'the old career').toBeNull()
    await resume(p, career.old)
    for (const s of SIZES) {
      await resize(p, s.size)
      await openStats(p, rated)
      await expectCard(p, rated, `${s.tag}, the old save, starts in both seasons`)
      await shot(p, 'card-stats', `g166-card-old-${s.tag}`)
      await closeCard(p)
      await openStats(p, idle)
      await expectCard(p, idle, `${s.tag}, the old save, no start in season 1`)
      await closeCard(p)
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-803: a retired clone\'s record in the Almanac of the world shows the columns Starts, Goals and Avg, each season\'s average and the Career row\'s, and a dash in each on a save written by an older version, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(300_000)
    const now = career.now.retired, before = career.before.retired
    expect(now.seasons.some((r) => typeof r.averageRating === 'number'), 'a season of the record with its average').toBe(true)
    for (const [save, target, old] of [[career.current, now, ''], [career.old, before, '-old']] as const) {
      await resume(p, save)
      for (const s of SIZES) {
        await resize(p, s.size)
        await openRecord(p, target)
        const heads = p.getByTestId('record-table').locator('thead th')
        await expect.soft(heads, `${s.tag}: the columns`).toHaveText([en['almanac.head.season'], en['almanac.head.club'], en['almanac.head.starts'], en['almanac.head.goals'], en['card.col.average']])
        await expectRecord(p, target, `${s.tag}${old}`)
        await shot(p, 'record-table', `g166-record${old}-${s.tag}`)
        await closeRecord(p)
      }
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-865: on the save in season 3, a retired clone\'s record of one season reads "1 season" in its totals and one of two seasons "2 seasons", each count with its noun in the singular at 1, at the phone', async () => {
    test.setTimeout(300_000)
    test.fail(process.env.G182_RED === '1', 'red on main\'s code')
    const { one, two } = career.records
    expect([one.seasons, two.seasons], 'a record of one season and one of two').toEqual([1, 2])
    await resize(p, PHONE.viewport)
    await resume(p, career.later, 3)
    for (const [target, seasons] of [[one, '1 season, '], [two, '2 seasons, ']] as const) {
      await openRecord(p, target)
      const line = p.getByTestId('record-totals-text')
      await expect(line).toHaveAttribute('data-seasons', String(target.seasons))
      await expect.soft(line, `the record of ${target.seasons} season(s)`).toHaveText(totalsText(target))
      await expect(line).toContainText(seasons)
      await shot(p, 'record-totals-text', `g182-record-${target.seasons}-phone`)
      await closeRecord(p)
    }
  })

  test('UI-3492: on the save at season 2\'s summary, the card\'s Seasons tab shows the season just finished once, with one past row for season 1 and no past row for season 2, at the phone', async () => {
    test.setTimeout(300_000)
    const target = career.endedTarget
    expect(target.seasons.map((r) => r.season), 'a season row for seasons 1 and 2').toEqual([1, 2])
    await resize(p, PHONE.viewport)
    await resume(p, career.ended, 2)
    await openStats(p, target)
    await expect(p.getByTestId('card-season')).toHaveCount(1)
    await expect(p.getByTestId('card-past-2')).toHaveCount(0)
    await expect(p.getByTestId('card-past-1')).toHaveCount(1)
    const years = (await p.locator('[data-testid="card-stats"] tbody th[scope="row"]').allTextContents()).map((t) => t.trim())
    expect(years, 'the season rows\' years').toHaveLength(2)
    expect(new Set(years).size, 'each season row shows a different year').toBe(years.length)
    await closeCard(p)
  })
})
