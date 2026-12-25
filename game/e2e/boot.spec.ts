// The game's boot and New Career flow (specs/game-ui.tsv): Start, page 150, page 151, the world draw, page 300, the draft and Home
// on seed e2e-1 at 390×844, with the P6 timings of every screen's tap measured under 4× CPU throttling.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { bootReady, goKey, offlineGitHub, passIntro, pastSize } from './flow.ts'
import { CPU_THROTTLE, expectWithinP6, measureTap, throttle, type Timing } from './p6.ts'

const SEED = 'e2e-1'
const REPLAY = fileURLToPath(new URL('./replay.ts', import.meta.url))

interface Started { clubId: number; coachId: number; firstName: string; clubName: string }

/**
 * Start → New career → page 140's Continue → page 145's Continue → the first coach → his drawn first name → Draw all → the
 * suggested club → Start career → the draft.
 */
async function newCareer(page: Page, info: TestInfo, timings: Timing[] = []): Promise<Started> {
  const tap = async (name: string, target: string, ready: string) => timings.push(await measureTap(page, info, name, page.getByTestId(target), ready))
  await offlineGitHub(page)
  await tap('start → page 140', 'btn-new-career', '[data-testid="btn-almanac-continue"]')
  await tap('page 140 → page 145', 'btn-almanac-continue', '[data-testid="btn-size-continue"]')
  await tap('page 145 → page 150', 'btn-size-continue', '[data-testid^="row-coach-"]')   // the suggested size
  const coachRow = page.locator('[data-testid^="row-coach-"]').first()
  const coachId = Number((await coachRow.getAttribute('data-testid'))!.replace('row-coach-', ''))
  timings.push(await measureTap(page, info, 'page 150 → coach card', coachRow, '[data-testid="dialog-coach"]'))
  await tap('coach card → page 151', 'btn-choose-coach', '[data-testid="input-first-name"]')
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
  const firstName = await page.getByTestId('input-first-name').inputValue()
  await tap('page 151 → page 200', 'btn-draw-world', '[data-testid="draw-page-200"]')
  await tap('page 200 → page 201', 'btn-tt-continue', '[data-testid="draw-page-201"]')
  await tap('Draw all → page 300', 'btn-draw-all', '[data-testid^="row-club-"]')
  const selected = page.locator('[data-testid^="row-club-"][aria-pressed="true"]')
  await expect(selected).toHaveCount(1)
  const clubId = Number((await selected.getAttribute('data-testid'))!.replace('row-club-', ''))
  const clubName = (await selected.locator('span').first().innerText()).trim()
  await tap('Start career → Loading', 'btn-start-career', '[data-testid="screen-loading"]')
  await expect(page.getByTestId('screen-draft')).toBeVisible({ timeout: 60_000 })
  return { clubId, coachId, firstName, clubName }
}

test('UI-001: a fixed-seed new career reaches the draft, and Auto-complete reaches Home showing the club', async ({ page }, info) => {
  await page.goto(`/?seed=${SEED}`)
  await bootReady(page)
  await expect(page.getByTestId('screen-start')).toBeVisible()
  const { clubName } = await newCareer(page, info)
  await expect(page.getByTestId('btn-auto-complete')).toBeEnabled()
  await page.getByTestId('btn-auto-complete').tap()
  await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
  // page 100's title names the club; the facts name it only when there is none
  await expect(page.getByTestId('tt-100').locator('.sr-only p[data-row="club"]')).toHaveText(clubName.toUpperCase())
})

test('UI-002: with no runtime pack served, the PackError screen names make runtime-pack', async ({ page }) => {
  await page.route('**/data/runtime-pack.json.gz', (route) => route.fulfill({ status: 404, body: 'not found' }))
  await page.goto(`/?seed=${SEED}`)
  await expect(page.getByTestId('screen-pack-error')).toBeVisible()
  await expect(page.getByTestId('pack-error-body')).toContainText('make runtime-pack')
})

test('UI-003: the Loading screen shows while the pack loads and while the world is created', async ({ page }, info) => {
  let release!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  await page.route('**/data/runtime-pack.json.gz', async (route) => { await held; await route.continue() })
  await page.goto(`/?seed=${SEED}`)
  await passIntro(page) // the intro passes while the pack is held
  await offlineGitHub(page)
  await page.getByTestId('btn-new-career').tap()
  await page.getByTestId('btn-almanac-continue').tap()
  await expect(page.getByTestId('screen-loading')).toBeVisible()
  await expect(page.getByTestId('loading-stage')).toBeVisible()
  release()
  await pastSize(page, 'tap', 60_000)   // page 145
  await expect(page.getByTestId('screen-coach')).toBeVisible({ timeout: 60_000 })
  await page.getByTestId('btn-back').tap()
  await expect(page.getByTestId('screen-world-size')).toBeVisible()   // page 145 on the way back
  await page.getByTestId('btn-back').tap()
  await expect(page.getByTestId('screen-almanacs')).toBeVisible()
  await page.getByTestId('btn-back').tap()
  await bootReady(page)
  // the world: Start career shows Loading before the draft opens
  await page.goto(`/?seed=${SEED}`)
  await bootReady(page)
  const timings: Timing[] = []
  await newCareer(page, info, timings)
  expect(timings.find((t) => t.name === 'Start career → Loading')).toBeDefined()
})

test('UI-004: Home shows season 1, the summer-window phase and the next fixture', async ({ page }, info) => {
  await page.goto(`/?seed=${SEED}`)
  await bootReady(page)
  await newCareer(page, info)
  await page.getByTestId('btn-auto-complete').tap()
  await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 60_000 })
  // the Phase row names the season, and page 100's kick-off band the next fixture
  await expect(page.getByTestId('home-phase')).toContainText('Season 1 · Summer window, day 1 of 21')
  await expect(page.getByTestId('tt-100')).toContainText('KICK-OFF · MATCHDAY 1')
  await expect(goKey(page, 'advance-window-day')).toBeVisible()
})

test('UI-005: after Auto-complete the squad holds the WM-15 quota per role, as replay of auto-complete-draft does', async ({ page }, info) => {
  await page.goto(`/?seed=${SEED}`)
  await bootReady(page)
  const started = await newCareer(page, info)
  await page.getByTestId('btn-auto-complete').tap()
  await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  const shown = (await page.getByTestId('home-squad').innerText()).match(/\d+/g)!.map(Number)
  const ref = JSON.parse(execFileSync('node', [REPLAY, SEED, '0', String(started.clubId), String(started.coachId), started.firstName], { encoding: 'utf8' })) as
    { counts: Record<'P' | 'D' | 'M' | 'F', number>; need: Record<'P' | 'D' | 'M' | 'F', number> }
  expect(shown).toEqual([ref.counts.P, ref.counts.D, ref.counts.M, ref.counts.F])
  for (const r of ['P', 'D', 'M', 'F'] as const) expect(ref.counts[r], `role ${r}`).toBeGreaterThanOrEqual(ref.need[r])
})

// The machine running the suite is shared: a run under another job's load may miss the budget, so the row has two retries and
// every attempt's timings stay in the report.
test.describe(() => {
  test.describe.configure({ retries: 2 })
  test('UI-006: every tap of the flow answers within 100 ms and shows its screen within 200 ms at 4× CPU throttling (P6)', async ({ page }, info) => {
    test.info().annotations.push({ type: 'cpu-throttle', description: String(CPU_THROTTLE) })
    await page.goto(`/?seed=${SEED}`)
    await bootReady(page)
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    await throttle(page)
    const timings: Timing[] = []
    await newCareer(page, info, timings)
    await expect(page.getByTestId('btn-auto-complete')).toBeEnabled()
    // Auto-complete runs the rest of the draft in the engine: its P6 answer is the busy state, and the time to Home is recorded
    const start = Date.now()
    timings.push(await measureTap(page, info, 'Auto-complete → busy', page.getByTestId('btn-auto-complete'), '[data-testid="draft-busy"], [data-testid="screen-home"]'))
    await expect(page.getByTestId('home-squad')).not.toBeEmpty({ timeout: 60_000 })
    info.annotations.push({ type: 'p6-engine', description: JSON.stringify({ name: 'Auto-complete → Home', ms: Date.now() - start }) })
    console.log(`Auto-complete → Home (engine): ${Date.now() - start} ms`)
    console.log(timings.map((t) => `${t.name}: ${t.response} ms / ${t.ready} ms`).join('\n'))
    for (const t of timings) expectWithinP6(t)
  })
})
