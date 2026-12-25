// the checks a match report passes, shared by match-report.spec.ts (another club's friendly) and summary.spec.ts (the user's
// match): the four tabs, Summary first, inside the screen at the phone and the MatePad in landscape and in portrait; the score;
// Ratings for both sides; Statistics' goals equal to the score; Commentary from kick-off to full time in minute order.
// `G16AS_SHOTS=<folder>` saves each tab at the three sizes.
import { expect, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'

export const SHOTS = process.env.G16AS_SHOTS
const SIZES = [{ tag: 'phone', size: PHONE.viewport }, { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport }, { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport }]
export const TABS = ['summary', 'ratings', 'stats', 'commentary'] as const

/** Each tab key inside the screen's width, its label whole; from 900 px the summary stands on the left with no key, so three keys
 *  remain. */
async function tabsFit(page: Page, what: string): Promise<void> {
  const keys = page.getByTestId('match-report').getByRole('tab')
  const width = page.viewportSize()!.width
  await expect(keys).toHaveCount(width >= 900 ? 3 : 4)
  for (const k of await keys.all()) {
    const b = (await k.boundingBox())!
    expect(b.x, `${what}: inside the screen`).toBeGreaterThanOrEqual(0)
    expect(b.x + b.width, `${what}: inside the screen`).toBeLessThanOrEqual(width)
    expect(await k.evaluate((el) => el.scrollWidth <= el.clientWidth), `${what}: ${await k.innerText()} whole`).toBe(true)
  }
}

/** The report's tab `p` at each of the three sizes: its keys fit, and with G16AS_SHOTS the screen as `g16as-<name>-<p>-<size>.png`. */
async function atSizes(page: Page, name: string, p: string, also?: (page: Page, what: string) => Promise<void>): Promise<void> {
  for (const { tag, size } of SIZES) {
    await page.setViewportSize(size)
    await page.waitForTimeout(300)
    await tabsFit(page, `${name}, ${p}, ${tag}`)
    await also?.(page, `${name}, ${p}, ${tag}`)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/g16as-${name}-${p}-${tag}.png` })
  }
  await page.setViewportSize(PHONE.viewport)
}

/** each goal's assist sits under its scorer's name, its top below the name's bottom, whatever the width and the names. */
async function assistsUnderScorers(page: Page, what: string): Promise<void> {
  const rows = await page.getByTestId('goal-row').evaluateAll((els) => els.flatMap((e) => {
    const name = e.querySelector('[data-testid="goal-scorer"]')?.getBoundingClientRect()
    const assist = e.querySelector('[data-testid="goal-assist"]')?.getBoundingClientRect()
    return name && assist ? [{ minute: (e as HTMLElement).dataset.minute, nameBottom: name.bottom, assistTop: assist.top }] : []
  }))
  for (const r of rows) expect(r.assistTop, `${what}: the assist of the goal at ${r.minute}' under its scorer`).toBeGreaterThanOrEqual(r.nameBottom - 0.5)
}

/** One goal of the Summary: its minute, its club, the scorer's name (Own goal on an own goal) and the assist's, null with none. */
export interface SummaryGoal { minute: number; plus: number; club: string; scorer: string; assist: string | null }

/** The Summary's goals once the match's record gave their assists: `count` rows, none before a goal is scored. */
export async function summaryGoals(page: Page, count: number): Promise<SummaryGoal[]> {
  const rows = page.getByTestId('goal-row')
  await expect(rows).toHaveCount(count)
  if (count === 0) return []
  await expect(page.getByTestId('result-goals'), 'the assists read from the match\'s record').toHaveAttribute('data-assists', 'read', { timeout: 30_000 })
  return rows.evaluateAll((els) => els.map((e) => {
    const d = (e as HTMLElement).dataset
    const assist = e.querySelector('[data-testid="goal-assist"] span')
    return {
      minute: Number(d.minute), plus: Number(d.plus), club: d.club ?? '',
      scorer: (e.querySelector('[data-testid="goal-scorer"]')?.textContent ?? '').trim(), assist: assist ? (assist.textContent ?? '').trim() : null,
    }
  }))
}

/** The match report on screen for a match that ended `score` (`h-a`), checked tab by tab at the three sizes; back on Summary. */
export async function checkReport(page: Page, score: string, name: string): Promise<void> {
  const report = page.getByTestId('match-report')
  const [home, away] = score.split('-').map(Number)
  await expect(report).toHaveAttribute('data-tab', 'summary', { timeout: 30_000 })
  await expect(report.getByRole('tab')).toHaveText(TABS.map((p) => en[`report.tab.${p}`]))
  await expect(report.getByRole('tab').first()).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByTestId('result-score')).toHaveText(`${home}–${away}`)
  // Summary's goals: one row a goal, in the order scored, each with its minute and club, the assists read
  const goalRows = await summaryGoals(page, home + away)
  const own = page.getByTestId('result-own')
  for (const [s, n] of [[await own.getAttribute('data-home'), home], [await own.getAttribute('data-away'), away]] as const) {
    expect(goalRows.filter((g) => g.club === s).length, `the goals of club ${s}`).toBe(n)
  }
  const scored = goalRows.map((g) => g.minute * 100 + g.plus)
  expect(scored, 'the goals in the order scored').toEqual([...scored].sort((a, b) => a - b))
  for (const g of goalRows) expect(g.scorer, `${g.minute}': a scorer`).not.toBe('')
  for (const g of goalRows.filter((x) => x.assist !== null)) expect(g.assist, `${g.minute}': the assist is not the scorer`).not.toBe(g.scorer)
  await atSizes(page, name, 'summary', assistsUnderScorers)
  // Ratings: both line-ups, each clone named
  await page.getByTestId('report-tab-ratings').tap()
  await expect(report).toHaveAttribute('data-tab', 'ratings')
  for (const side of ['home', 'away']) {
    const list = page.getByTestId(`ratings-${side}`)
    expect(await list.getByTestId('rating').count(), `${side}: a rating for each clone who played`).toBeGreaterThanOrEqual(11)
    for (const n of await list.getByTestId('rating-name').allInnerTexts()) expect(n.trim(), `${side}: a named clone`).not.toBe('')
  }
  await atSizes(page, name, 'ratings')
  // Statistics: the page's twenty, Counter-attacks last, the goals the score
  await page.getByTestId('report-tab-stats').tap()
  const stats = page.getByTestId('report-stat')
  await expect(stats).toHaveCount(20, { timeout: 30_000 })
  await expect(stats.last(), 'Counter-attacks last').toHaveAttribute('data-key', 'counters')
  const goals = page.locator('[data-testid="report-stat"][data-key="goals"]')
  await expect(goals).toHaveAttribute('data-home', String(home))
  await expect(goals).toHaveAttribute('data-away', String(away))
  await atSizes(page, name, 'stats')
  // Commentary: kick-off first, full time last, in minute order, every name filled
  await page.getByTestId('report-tab-commentary').tap()
  const lines = page.getByTestId('report-line')
  await expect(lines.first()).toBeVisible({ timeout: 30_000 })
  const at = await lines.evaluateAll((els) => els.map((e) => ({
    minute: Number((e as HTMLElement).dataset.minute), plus: Number((e as HTMLElement).dataset.plus), kind: (e as HTMLElement).dataset.kind ?? '',
    text: (e.lastElementChild?.textContent ?? '').trim(),
  })))
  expect(at.length, 'a line for each minute of note').toBeGreaterThan(20)
  expect(at[0].minute, 'from kick-off').toBeLessThanOrEqual(1)
  expect(at.at(-1)!.minute, 'to full time').toBeGreaterThanOrEqual(90)
  const order = at.map((l) => l.minute * 100 + l.plus)
  expect(order, 'in minute order').toEqual([...order].sort((a, b) => a - b))
  for (const l of at) { expect(l.text, `${l.minute}': a line`).not.toBe(''); expect(l.text, `${l.minute}': its names filled`).not.toContain('⟦') }
  const goalLines = at.filter((l) => l.kind === 'goal').length
  if (home + away > 0) expect(goalLines, 'a goal line for each minute with a goal').toBeGreaterThanOrEqual(1)
  expect(goalLines).toBeLessThanOrEqual(home + away)
  await atSizes(page, name, 'commentary')
  await page.getByTestId('report-tab-summary').tap()
  await expect(report).toHaveAttribute('data-tab', 'summary')
}

/** The report's Statistics and Commentary as the screen shows them: each statistic's two values, each line's minute and text. */
export async function reportShown(page: Page): Promise<{ stats: string[][]; lines: string[][] }> {
  const squash = (s: string) => s.replace(/\s+/g, '')
  await page.getByTestId('report-tab-stats').tap()
  await expect(page.getByTestId('report-stat')).toHaveCount(20, { timeout: 30_000 })
  const stats = (await page.getByTestId('report-stat').evaluateAll((els) => els.map((e) => [
    (e as HTMLElement).dataset.key ?? '', e.querySelector('[data-testid="stat-home"]')?.textContent ?? '', e.querySelector('[data-testid="stat-away"]')?.textContent ?? '',
  ]))).map(([k, h, a]) => [k, squash(h), squash(a)])
  await page.getByTestId('report-tab-commentary').tap()
  await expect(page.getByTestId('report-line').first()).toBeVisible({ timeout: 30_000 })
  const lines = (await page.getByTestId('report-line').evaluateAll((els) => els.map((e) => [e.firstElementChild?.textContent ?? '', e.lastElementChild?.textContent ?? ''])))
    .map(([m, t]) => [squash(m), t.replace(/\s+/g, ' ').trim()])
  await page.getByTestId('report-tab-summary').tap()
  return { stats, lines }
}
