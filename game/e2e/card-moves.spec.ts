// UI-520, WM-113: the player card's Stats table shows each of a clone's moves under the row of its season, the current season's
// included, with the club he left, the club he joined and the fee, or free. card-moves.ts plays a career of seed e2e-1 into season
// 2 and saves it as the game does; the spec places the save on the device of an Android phone (360×780, DPR 3, touch), resumes it
// from Start and opens three cards from Market › Search, at the phone and the MatePad in landscape (1200×673) and in portrait
// (789×1084), the page resized on the same career. `G108_RED=1` marks the row as expected to fail, for the run on main's code.
// `G108_SHOTS=<folder>` saves the card of the clone with two moves in season 2 as `moves-<phone|landscape|portrait>.png` there, and
// the card of the clone who never moved as `none-<size>.png`.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { movesCareer, type MovesCareer, type Target } from './card-moves.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { bootReady } from './flow.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const RED = process.env.G108_RED === '1'
const SHOTS = process.env.G108_SHOTS
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const

/** Places the save's records in the device's store, as the game's worker writes them (careers.spec.ts opens it alike). */
async function place(p: Page, c: MovesCareer): Promise<void> {
  await p.evaluate((c) => new Promise<void>((resolve, reject) => {
    const req = indexedDB.open('football-reborn', 1)
    req.onupgradeneeded = () => { for (const s of ['snapshots', 'careers', 'counters']) req.result.createObjectStore(s) }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction(['snapshots', 'careers', 'counters'], 'readwrite')
      const bytes = Uint8Array.from(atob(c.snapshot.bytes), (ch) => ch.charCodeAt(0))
      tx.objectStore('snapshots').put({ ...c.snapshot, bytes }, c.snapshotKey)
      tx.objectStore('careers').put(c.pointer, c.careerId)
      for (const [k, v] of c.counters) tx.objectStore('counters').put(v, k)
      tx.oncomplete = () => { db.close(); resolve() }
      tx.onerror = () => reject(tx.error)
    }
  }), c)
}

/** Market › Search narrowed to the clone by his code and generation, his card opened on its Stats tab. */
async function openStats(p: Page, target: Pick<Target, 'cloneId' | 'code'>): Promise<void> {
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

/** The table's body rows by test id, in order. */
const bodyRows = (p: Page) => p.getByTestId('card-stats').locator('tbody > tr').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-testid') ?? ''))

/** The table's width and its columns' widths with its move rows and without them: the moves must change neither. */
const widths = (p: Page) => p.getByTestId('card-stats').evaluate((box) => {
  const moves = [...box.querySelectorAll<HTMLElement>('tr.stats-move')]
  const cols = () => [...box.querySelectorAll('thead th')].map((th) => Math.round(th.getBoundingClientRect().width))
  const withMoves = { width: box.scrollWidth, cols: cols() }
  for (const m of moves) m.style.display = 'none'
  const without = { width: box.scrollWidth, cols: cols() }
  for (const m of moves) m.style.display = ''
  return { withMoves, without }
})

/** Each of the clone's moves under its season's row, in order, with its clubs and its fee or free. */
async function expectMoves(p: Page, target: Target, season: number, tag: string): Promise<void> {
  const rows = await bodyRows(p)
  const seasons = [...new Set(target.moves.map((m) => m.season))]
  for (const n of seasons) {
    const own = target.moves.filter((m) => m.season === n)
    // a season played for two clubs has a row a club, the moves under the last (UI-3464)
    const id = n === season ? 'card-season' : `card-past-${n}`
    const head = rows.indexOf(id) + rows.filter((r) => r.startsWith(`${id}-club-`)).length
    expect.soft(rows.slice(head + 1, head + 1 + own.length), `${tag}: season ${n}'s moves under its row`).toEqual(own.map((_, i) => `card-move-${n}-${i}`))
    for (const [i, m] of own.entries()) {
      const row = p.getByTestId(`card-move-${n}-${i}`)
      await expect.soft(row, `${tag}: season ${n}, move ${i}: the club left`).toHaveAttribute('data-from', String(m.from ?? ''))
      await expect.soft(row, `${tag}: season ${n}, move ${i}: the club joined`).toHaveAttribute('data-to', String(m.to ?? ''))
      await expect.soft(row, `${tag}: season ${n}, move ${i}: the fee`).toHaveAttribute('data-fee', String(m.feeK))
      const fee = row.getByTestId(`card-move-${n}-${i}-fee`)
      if (m.feeK) await expect.soft(fee, `${tag}: season ${n}, move ${i}: the sum`).toHaveAttribute('data-k', String(m.feeK))
      else await expect.soft(fee, `${tag}: season ${n}, move ${i}: free`).toHaveText(en['card.move.free'])
      if (m.from === null) await expect.soft(row, `${tag}: season ${n}, move ${i}: no club left`).toContainText(`${en['card.no-club']} →`)
      if (m.to === null) await expect.soft(row, `${tag}: season ${n}, move ${i}: no club joined`).toContainText(`→ ${en['card.no-club']}`)
    }
  }
  expect.soft(rows.filter((r) => r.startsWith('card-move-')).length, `${tag}: no other move`).toBe(target.moves.length)
  const w = await widths(p)
  expect.soft(w.withMoves.width, `${tag}: the moves do not widen the table`).toBeLessThanOrEqual(w.without.width)
  expect.soft(w.withMoves.cols, `${tag}: the moves leave the columns' widths as they are`).toEqual(w.without.cols)
}

test.describe('the player card\'s Stats table shows each move in its season\'s row, on the phone and the MatePad', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let career: MovesCareer
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(600_000)
    career = await movesCareer()
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await p.goto('/')
    await bootReady(p)
    await place(p, career)
    await p.reload()
    await bootReady(p)
    await p.getByTestId(`btn-resume-${career.careerId}`).tap()
    await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
    await expect(p.getByTestId('home-phase')).toContainText('Season 2')
  })
  test.afterAll(async () => { await p.context().close() })
  test.beforeEach(() => { test.fail(RED, 'red on main\'s code') })

  test('UI-520: the Stats table shows each move of a clone under the row of its season, the current season\'s and a past one\'s, two moves of a season both in order, each with the club left, the club joined and the fee or free; a clone who never moved shows none; the moves change neither the table\'s width nor its columns\', at the phone and the MatePad in landscape and in portrait', async () => {
    test.setTimeout(300_000)
    expect(career.two.moves.filter((m) => m.season === 2).length, 'two moves in season 2').toBeGreaterThanOrEqual(2)
    expect(career.past.moves.some((m) => m.season === 1 && m.feeK > 0), 'a purchase in season 1').toBe(true)
    for (const s of SIZES) {
      await resize(p, s.size)
      await openStats(p, career.two)
      await expectMoves(p, career.two, 2, `${s.tag}, two moves in season 2`)
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/moves-${s.tag}.png` })
      await closeCard(p)
      await openStats(p, career.past)
      await expectMoves(p, career.past, 2, `${s.tag}, a purchase in season 1`)
      await closeCard(p)
      await openStats(p, career.none)
      await expect.soft(p.getByTestId('card-stats').locator('[data-testid^="card-move-"]'), `${s.tag}: a clone who never moved`).toHaveCount(0)
      await expect.soft(p.getByTestId('card-past-1'), `${s.tag}: his season 1`).toBeVisible()
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/none-${s.tag}.png` })
      await closeCard(p)
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-3464: a season played for two clubs has one row a club on the card, each with the starts and goals he had there, the season written once and its moves under the last', async () => {
    test.setTimeout(300_000)
    const { split } = career
    expect(split.clubs.reduce((n, c) => n + c.starts, 0), 'the starts of the clubs sum to the season').toBe(split.starts)
    expect(split.clubs.reduce((n, c) => n + c.goals, 0), 'the goals of the clubs sum to the season').toBe(split.goals)
    for (const s of SIZES) {
      await resize(p, s.size)
      await openStats(p, split)
      const ids = split.clubs.map((c, i) => (i === 0 ? 'card-past-1' : `card-past-1-club-${c.clubId}`))
      const all = await bodyRows(p), at = all.indexOf('card-past-1')
      expect.soft(all.slice(at, at + ids.length), `${s.tag}: a row a club, together`).toEqual(ids)
      expect.soft(all[at + ids.length] ?? '', `${s.tag}: the season's moves under the last`).toMatch(/^card-move-1-0$/)
      const names = new Set<string>()
      for (const [i, c] of split.clubs.entries()) {
        const row = p.getByTestId(ids[i])
        await expect.soft(row, `${s.tag}, row ${i}: the club`).toHaveAttribute('data-club', String(c.clubId))
        names.add((await row.locator('.stats-club').innerText()).trim())
        await expect.soft(row.locator('td').nth(1), `${s.tag}, row ${i}: the starts`).toHaveText(String(c.starts))
        await expect.soft(row.locator('td').nth(2), `${s.tag}, row ${i}: the goals`).toHaveText(String(c.goals))
        if (i === 0) continue
        // the season is written on the first row; a later row holds it for screen readers alone
        await expect.soft(row.locator('th > *'), `${s.tag}, row ${i}: the season for screen readers`).toHaveClass('sr-only')
        await expect.soft(row.locator('th'), `${s.tag}, row ${i}: the season`).toHaveText(await p.getByTestId(ids[0]).locator('th').innerText())
        expect.soft(await row.locator('th').evaluate((e) => [...e.childNodes].filter((n) => n.nodeType === 3).length), `${s.tag}, row ${i}: the season written once`).toBe(0)
      }
      expect.soft(names.size, `${s.tag}: each row names its own club`).toBe(split.clubs.length)
      if (SHOTS) { await p.getByTestId('card-past-1').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${SHOTS}/split-${s.tag}.png` }) }
      await closeCard(p)
    }
    await resize(p, PHONE.viewport)
  })
})
