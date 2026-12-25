// New Career's DNA banks (specs/game-ui-almanacs.tsv UI-484, UI-486…UI-494, UI-515, UI-516, UI-780…UI-784): New career opens page
// 140, the DNA bank every clone of the career is grown from, then page 150; the bank chosen last is preselected and named in the
// foot, and Continue goes on with it. Page 140 lists the official almanac, then GitHub's search by stars, labelled unofficial, less
// the blocklist and the repositories with no published release, each with its version and its description cut to three lines; with
// no network or a refused search, the official almanac alone with the reason; a broken almanac refused with its reason; a community
// one played. GitHub never answers: its search is the answer recorded in game/test/fixtures/github-search.json, the releases and
// manifests those of game/test/fixtures/github-releases.json, and each almanac's build at its release's commit is served here from
// the official build, the standard's fixture and a broken copy of it (./github.ts). The build serves no local almanac, so none is
// listed.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { LOCAL_EN } from '../src/i18n/local-almanac.ts'
import { TEST_ENV } from '../test/settings.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { bootReady, drawAll, openSeed, passIntro, pastSize } from './flow.ts'
import { COMMIT, github, tagOf } from './github.ts'
import { newChosenContext } from './context.ts'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const STANDARD_FIXTURE = JSON.parse(fs.readFileSync(path.join(ROOT, 'game/test/fixtures/standard-fixture-almanac.json'), 'utf8'))
const OFFICIAL_BUILD = path.join(ROOT, 'build/official-almanac.json')
const PIN = JSON.parse(fs.readFileSync(path.join(ROOT, 'game/official-almanac.json'), 'utf8')) as { name: string; version: string; description: string }
const LONG_NOTE = (JSON.parse(fs.readFileSync(path.join(ROOT, 'game/test/fixtures/github-releases.json'), 'utf8'))
  .manifests['pitchside-archive/amateur-league-almanac@v2.1'] as { description: string }).description
const BROKEN = (() => {
  const d = structuredClone(STANDARD_FIXTURE)
  d.people['ansel-morrowby-1931'].player.attributes.technical.ballControl = 999
  return JSON.stringify(d)
})()
const SEED = 'g42-almanacs'
const AMATEUR = 'pitchside-archive/amateur-league-almanac'
const STORY_END = en['almanacs.story'].split(' ').at(-1)!
/** The device's last choice as the game keeps it (game/src/stores/last-almanac.ts). */
const LAST_KEY = 'fr-almanac'

const rows = (page: Page) => page.getByTestId('list-almanacs').locator('[data-testid^="row-almanac-"]')
/** New career from Start: page 140 with its list. */
async function openList(page: Page): Promise<void> {
  await page.getByTestId('btn-new-career').click()
  await expect(page.getByTestId('list-almanacs')).toBeVisible()
}
const pressed = (page: Page) => page.getByTestId('list-almanacs').locator('[data-testid^="row-almanac-"][aria-pressed="true"]')
const foot = (page: Page) => page.getByTestId('almanac-foot')

test('UI-486: page 140 holds the official almanac first, preselected, then the community almanacs by stars, labelled unofficial, less the blocklist', async ({ page }) => {
  const seen = await github(page, 'recorded')
  await openSeed(page, SEED)
  await openList(page)
  await expect(rows(page)).toHaveCount(4)
  expect(await rows(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')))).toEqual([
    'row-almanac-official', `row-almanac-github-${AMATEUR}`,
    'row-almanac-github-doodle-fc/cartoon-cup-almanac', 'row-almanac-github-quiet-keeper/broken-almanac',
  ])
  expect(await rows(page).getByTestId('almanac-label').allTextContents()).toEqual(['Official', 'Unofficial', 'Unofficial', 'Unofficial'])
  expect(await rows(page).getByTestId('almanac-stars').allTextContents()).toEqual(['27 stars', '12 stars', '2 stars'])
  await expect(pressed(page)).toHaveCount(1)
  await expect(page.getByTestId('row-almanac-official')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('row-almanac-local')).toHaveCount(0)
  expect(seen.searches).toBe(1)
  await page.getByTestId('btn-back').click()
  await openList(page)
  await expect(rows(page)).toHaveCount(4)
  expect(seen.searches).toBe(2)
})

test('UI-487: with no network, then with a refused search, page 140 holds the official almanac alone and says why', async ({ page }) => {
  await github(page, 'offline')
  await openSeed(page, SEED)
  await openList(page)
  await expect(rows(page)).toHaveCount(1)
  await expect(page.getByTestId('almanacs-search')).toHaveAttribute('data-search', 'offline')
  await expect(page.getByTestId('almanacs-search')).toHaveText(en['almanacs.search.offline'])
  await page.unrouteAll()
  await github(page, 'refused')
  await page.getByTestId('btn-back').click()
  await openList(page)
  await expect(rows(page)).toHaveCount(1)
  await expect(page.getByTestId('almanacs-search')).toHaveAttribute('data-search', 'refused')
  await expect(page.getByTestId('almanacs-search')).toHaveText(en['almanacs.search.refused'])
})

test('UI-488: a broken almanac is refused with its reason and first problem, the official almanac selected again, and one too small for four leagues opens page 145', async ({ page }) => {
  const seen = await github(page, 'recorded', {
    'quiet-keeper/broken-almanac': { body: BROKEN },
    'doodle-fc/cartoon-cup-almanac': { body: JSON.stringify(STANDARD_FIXTURE) },
  })
  await openSeed(page, SEED)
  await openList(page)
  await page.getByTestId('row-almanac-github-quiet-keeper/broken-almanac').click()
  await expect(page.getByTestId('row-almanac-github-quiet-keeper/broken-almanac')).toHaveAttribute('aria-pressed', 'true')
  await expect(foot(page)).toHaveAttribute('data-repo', 'quiet-keeper/broken-almanac')
  await page.getByTestId('btn-almanac-continue').click()
  const refusal = page.getByTestId('almanac-refusal')
  await expect(refusal).toHaveAttribute('data-reason', 'invalid')
  await expect(refusal).toContainText('quiet-keeper/broken-almanac cannot be played: its build breaks a rule of the format.')
  await expect(page.getByTestId('almanac-refusal-detail')).toHaveText('First problem: player 1 ballControl=999 is not an integer 0–255')
  expect(seen.builds).toEqual([`https://raw.githubusercontent.com/quiet-keeper/broken-almanac/${COMMIT}/build/almanac.json`])
  await expect(page.getByTestId('row-almanac-official')).toHaveAttribute('aria-pressed', 'true')
  await expect(foot(page)).toHaveAttribute('data-kind', 'official')
  await page.getByTestId('row-almanac-github-doodle-fc/cartoon-cup-almanac').click()
  await page.getByTestId('btn-almanac-continue').click()
  // the game generates what a size lacks, so page 145 opens
  await expect(page.getByTestId('list-sizes')).toBeVisible()
  expect(seen.heads).toEqual([
    `https://api.github.com/repos/quiet-keeper/broken-almanac/commits/${tagOf('quiet-keeper/broken-almanac')}`,
    `https://api.github.com/repos/doodle-fc/cartoon-cup-almanac/commits/${tagOf('doodle-fc/cartoon-cup-almanac')}`,
  ])
  await page.getByTestId('btn-back').click()
  await expect(page.getByTestId('screen-almanacs')).toBeVisible()
  await page.getByTestId('btn-back').click()
  await expect(page.getByTestId('screen-start')).toBeVisible()
})

test('UI-489: a community almanac is downloaded at its latest release\'s commit, page 150 opens on it, and a career starts on it', async ({ page }) => {
  test.setTimeout(360_000)
  const seen = await github(page, 'recorded', { [AMATEUR]: { body: { path: OFFICIAL_BUILD } } })
  await openSeed(page, SEED)
  await openList(page)
  await page.getByTestId(`row-almanac-github-${AMATEUR}`).click()
  await page.getByTestId('btn-almanac-continue').click()
  await expect(page.getByTestId('almanacs-busy')).toBeVisible()
  await pastSize(page, 'click', 180_000)   // page 145
  await expect(page.getByTestId('screen-coach')).toBeVisible({ timeout: 180_000 })
  expect(seen.builds).toEqual([`https://raw.githubusercontent.com/${AMATEUR}/${COMMIT}/build/almanac.json`])
  // Back to page 140: the almanac in force is selected, and Continue goes on with no download
  await page.getByTestId('btn-back').click()
  await expect(page.getByTestId('screen-world-size')).toBeVisible()   // page 145 on the way back
  await page.getByTestId('btn-back').click()
  await expect(page.getByTestId(`row-almanac-github-${AMATEUR}`)).toHaveAttribute('aria-pressed', 'true')
  await expect(foot(page)).toHaveAttribute('data-repo', AMATEUR)
  await expect(foot(page).getByTestId('almanac-label')).toHaveText('Unofficial')
  await page.getByTestId('btn-almanac-continue').click()
  await pastSize(page, 'click')   // page 145
  await expect(page.getByTestId('screen-coach')).toBeVisible()
  expect(seen.builds).toHaveLength(1)
  await page.locator('[data-testid^="row-coach-"]').first().click()
  await page.getByTestId('btn-choose-coach').click()
  await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
  await page.getByTestId('btn-draw-world').click()
  await expect(page.getByTestId('draw-page-200')).toBeVisible()
  await drawAll(page)
  await page.getByTestId('btn-start-career').click()
  await expect(page.getByTestId('screen-draft')).toBeVisible({ timeout: 120_000 })
})

/** A screenshot of the viewport, kept with the test's output and copied to FR_SHOTS when it is set. */
async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  const file = info.outputPath(`${name}.png`)
  await page.screenshot({ path: file })
  const dir = process.env.FR_SHOTS
  if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}.png`)) }
}

/** True when the element lies whole inside the viewport, the page scrolled to its top. */
async function inView(page: Page, testId: string): Promise<boolean> {
  return page.getByTestId(testId).evaluate((el) => {
    const r = el.getBoundingClientRect()
    return window.scrollY === 0 && r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth
  })
}

test('UI-490: Start and page 140 fit the phone and the MatePad in both orientations, the preselected bank and Continue in view, and a refusal too', async ({ browser, baseURL }, info) => {
  test.setTimeout(240_000)
  for (const [name, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE], ['matepad-portrait', MATEPAD_PORTRAIT]] as const) {
    const context = await newChosenContext(browser, { ...device, baseURL })
    await github(context, 'recorded', { 'quiet-keeper/broken-almanac': { body: BROKEN } })
    const page = await context.newPage()
    await page.goto(`/?seed=${SEED}`)
    await bootReady(page)
    await expect(page.getByTestId('btn-new-career')).toBeVisible()
    await shot(page, info, `start-${name}`)
    await openList(page)
    await expect(rows(page)).toHaveCount(4)
    // page 140 draws its rows one by one (laid out at once, shown in turn): the screenshots wait for the row with the story's last word
    await expect(page.getByTestId('tt-140').locator('.tt-grid .tt-row-line').filter({ hasText: STORY_END })).toBeVisible()
    const width = await page.evaluate(() => window.innerWidth)
    expect(await page.evaluate(() => document.scrollingElement!.scrollWidth), name).toBeLessThanOrEqual(width)
    // the bank preselected and the key that goes on with it, seen with no scrolling
    expect(await inView(page, 'almanac-foot'), `${name}: the foot naming the bank in view`).toBe(true)
    expect(await inView(page, 'btn-almanac-continue'), `${name}: Continue in view`).toBe(true)
    expect(await inView(page, 'row-almanac-official'), `${name}: the official row in view`).toBe(true)
    for (const label of await rows(page).getByTestId('almanac-label').all()) {
      const box = (await label.boundingBox())!
      expect(box.x + box.width, `${name}: a label inside the screen`).toBeLessThanOrEqual(width)
    }
    // every name keeps one line: the stars and the label sit on the version's line, so owner/repo is not broken at its hyphens
    for (const label of await rows(page).getByTestId('almanac-name').all()) {
      const lines = await label.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)))
      expect(lines, `${name}: ${await label.textContent()} on one line`).toBe(1)
    }
    // every community description is on three lines at most, and the long one is cut there; the official one is whole
    for (const note of await page.getByTestId('list-almanacs').locator('[data-testid^="row-almanac-"][data-kind="github"]').getByTestId('almanac-note').all()) {
      const lines = await note.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)))
      expect(lines, `${name}: a description on three lines at most`).toBeLessThanOrEqual(3)
    }
    const long = page.getByTestId(`row-almanac-github-${AMATEUR}`).getByTestId('almanac-note')
    expect(await long.evaluate((el) => el.scrollHeight > el.clientHeight), `${name}: the long description is cut`).toBe(true)
    await shot(page, info, `list-${name}`)
    await page.getByTestId('row-almanac-github-quiet-keeper/broken-almanac').click()
    await page.getByTestId('btn-almanac-continue').click()
    await expect(page.getByTestId('almanac-refusal')).toBeVisible()
    // the refusal answers Continue in the foot, whole inside the screen with no scrolling
    expect(await page.getByTestId('almanac-refusal').evaluate((el) => {
      const r = el.getBoundingClientRect()
      return r.top >= 0 && r.bottom <= window.innerHeight && el.closest('[data-screen-foot]') !== null
    }), `${name}: the refusal in the foot, in view`).toBe(true)
    expect(await page.evaluate(() => document.scrollingElement!.scrollWidth), name).toBeLessThanOrEqual(width)
    await shot(page, info, `refusal-${name}`)
    await context.close()
  }
})

test('UI-484: each almanac shows its version and its description under its name; one with no published release is not listed; the releases are asked at every opening', async ({ page }) => {
  const seen = await github(page, 'recorded')
  await openSeed(page, SEED)
  await openList(page)
  await expect(rows(page)).toHaveCount(4)
  expect(await rows(page).getByTestId('almanac-name').allTextContents()).toEqual([
    PIN.name, AMATEUR, 'doodle-fc/cartoon-cup-almanac', 'quiet-keeper/broken-almanac',
  ])
  expect(await rows(page).getByTestId('almanac-version').allTextContents()).toEqual([PIN.version, 'Amateur League 2.1', 'v0.3', 'First draft'])
  expect(await rows(page).getByTestId('almanac-note').allTextContents()).toEqual([
    PIN.description, LONG_NOTE, 'Cartoon players of a schoolyard cup.', 'A build whose people break the format.',
  ])
  await expect(page.getByTestId('row-almanac-github-stray-boots/unreleased-almanac')).toHaveCount(0)
  expect(seen.releases.map((u) => u.split('/').slice(4, 6).join('/'))).toEqual([
    AMATEUR, 'doodle-fc/cartoon-cup-almanac', 'stray-boots/unreleased-almanac', 'quiet-keeper/broken-almanac',
  ])
  await page.getByTestId('btn-back').click()
  await openList(page)
  await expect(rows(page)).toHaveCount(4)
  expect(seen.searches).toBe(2)
  expect(seen.releases.length, 'the releases asked again at the second opening').toBe(8)
})

test('UI-491: New career opens page 140, the DNA bank, then page 150; Back returns to page 140, then to Start, which names no almanac', async ({ page }) => {
  await github(page, 'recorded')
  await openSeed(page, SEED)
  await expect(page.getByTestId('start-almanac')).toHaveCount(0)
  await expect(page.getByTestId('btn-almanacs')).toHaveCount(0)
  await page.getByTestId('btn-new-career').click()
  await expect(page.getByTestId('screen-almanacs')).toBeVisible()
  const tt = page.getByTestId('tt-140')
  await expect(page.getByTestId('screen-almanacs').locator('h1'), 'page 140\'s screen title names the DNA bank').toHaveText(en['almanacs.title'])
  await expect(tt.locator('.sr-only p').first(), 'page 140 opens with its header').toHaveText(/^140\s+\S/)
  await expect(tt.locator('.tt-grid .tt-row-line').filter({ hasText: STORY_END })).toBeVisible()
  // the rows read once the story is written whole
  const gridRows = await tt.locator('.tt-grid .tt-row-line').allInnerTexts()
  expect(gridRows.map((r) => r.toUpperCase()).filter((r) => r.includes(en['almanacs.title'].toUpperCase())), 'no grid row repeats the screen title').toEqual([])
  expect(gridRows.join(' ').replace(/\s+/g, ' ')).toContain(en['almanacs.story'])
  await expect(page.getByTestId('row-almanac-official')).toHaveAttribute('aria-pressed', 'true')
  await expect(foot(page)).toHaveAttribute('data-kind', 'official')
  await expect(foot(page)).toContainText(PIN.name)
  await page.getByTestId('btn-almanac-continue').click()
  await pastSize(page, 'click')   // page 145
  await expect(page.getByTestId('screen-coach')).toBeVisible()
  await expect(page.locator('[data-testid^="row-coach-"]').first()).toBeVisible()
  await page.getByTestId('btn-back').click()
  await expect(page.getByTestId('screen-world-size')).toBeVisible()   // page 145 on the way back
  await page.getByTestId('btn-back').click()
  await expect(page.getByTestId('screen-almanacs')).toBeVisible()
  await page.getByTestId('btn-back').click()
  await expect(page.getByTestId('screen-start')).toBeVisible()
})

test('UI-492: the bank chosen last is preselected at the next New career, in view on the phone, and one tap goes on with it', async ({ browser, baseURL }) => {
  test.setTimeout(480_000)
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  const seen = await github(context, 'recorded', { [AMATEUR]: { body: { path: OFFICIAL_BUILD } } })
  const page = await context.newPage()
  await openSeed(page, SEED)
  await openList(page)
  // a first run: the official bank is the default
  await expect(page.getByTestId('row-almanac-official')).toHaveAttribute('aria-pressed', 'true')
  await expect(foot(page)).toHaveAttribute('data-kind', 'official')
  await page.getByTestId(`row-almanac-github-${AMATEUR}`).click()
  await page.getByTestId('btn-almanac-continue').click()
  await pastSize(page, 'click', 180_000)   // page 145
  await expect(page.getByTestId('screen-coach')).toBeVisible({ timeout: 180_000 })
  // the game opened again on the device: its worker starts on the official almanac
  await openSeed(page, SEED)
  await openList(page)
  await expect(pressed(page)).toHaveCount(1)
  await expect(page.getByTestId(`row-almanac-github-${AMATEUR}`)).toHaveAttribute('aria-pressed', 'true')
  await expect(foot(page)).toHaveAttribute('data-repo', AMATEUR)
  await expect(foot(page)).toContainText(AMATEUR)
  expect(await inView(page, 'almanac-foot'), 'the foot naming the bank in view').toBe(true)
  expect(await inView(page, 'btn-almanac-continue'), 'Continue in view').toBe(true)
  await page.getByTestId('btn-almanac-continue').tap()
  await pastSize(page, 'tap', 180_000)   // page 145
  await expect(page.getByTestId('screen-coach')).toBeVisible({ timeout: 180_000 })
  expect(seen.builds).toEqual([1, 2].map(() => `https://raw.githubusercontent.com/${AMATEUR}/${COMMIT}/build/almanac.json`))
  await context.close()
})

test('UI-493: a last choice refused falls back to the official almanac with the refusal\'s words', async ({ page }) => {
  await page.addInitScript(([key, repo]) => localStorage.setItem(key, JSON.stringify({ kind: 'github', repo })), [LAST_KEY, AMATEUR])
  await github(page, 'recorded', { [AMATEUR]: { body: BROKEN } })
  await openSeed(page, SEED)
  await openList(page)
  await expect(page.getByTestId(`row-almanac-github-${AMATEUR}`)).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('btn-almanac-continue').click()
  const refusal = page.getByTestId('almanac-refusal')
  await expect(refusal).toHaveAttribute('data-reason', 'invalid')
  await expect(refusal).toContainText(`${AMATEUR} cannot be played: ${en['almanac.invalid']}`)
  await expect(page.getByTestId('almanac-refusal-detail')).toHaveText('First problem: player 1 ballControl=999 is not an integer 0–255')
  await expect(page.getByTestId('row-almanac-official')).toHaveAttribute('aria-pressed', 'true')
  await expect(foot(page)).toHaveAttribute('data-kind', 'official')
  await page.getByTestId('btn-almanac-continue').click()
  await pastSize(page, 'click')   // page 145
  await expect(page.getByTestId('screen-coach')).toBeVisible()
})

test('UI-494: a last choice GitHub no longer lists, and the local almanac in a build that serves none, fall back to the official almanac with the refusal\'s words', async ({ page }) => {
  await github(page, 'recorded', {}, [AMATEUR])
  await page.addInitScript(([key, repo]) => localStorage.setItem(key, JSON.stringify({ kind: 'github', repo })), [LAST_KEY, AMATEUR])
  await openSeed(page, SEED)
  await openList(page)
  await expect(rows(page)).toHaveCount(3)
  const refusal = page.getByTestId('almanac-refusal')
  await expect(refusal).toHaveAttribute('data-reason', 'unlisted')
  await expect(refusal).toContainText(`${AMATEUR} cannot be played: ${en['almanac.unlisted']}`)
  await expect(page.getByTestId('row-almanac-official')).toHaveAttribute('aria-pressed', 'true')
  await expect(foot(page)).toHaveAttribute('data-kind', 'official')
  await page.getByTestId('btn-almanac-continue').click()
  await pastSize(page, 'click')   // page 145
  await expect(page.getByTestId('screen-coach')).toBeVisible()
  // the local almanac kept as the last choice, in a build that serves none
  await page.addInitScript((key) => localStorage.setItem(key, JSON.stringify({ kind: 'local' })), LAST_KEY)
  await openSeed(page, SEED)
  await openList(page)
  await expect(refusal).toHaveAttribute('data-reason', 'local')
  await expect(refusal).toContainText(`${LOCAL_EN['almanacs.local-name']} cannot be played: ${LOCAL_EN['almanac.local']}`)
  await expect(page.getByTestId('row-almanac-official')).toHaveAttribute('aria-pressed', 'true')
})

test('UI-515: at 360×780 the official row shows the bank\'s description whole and no other text than its name, version, tag and description', async ({ browser, baseURL }) => {
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  await github(context, 'recorded')
  const page = await context.newPage()
  await page.goto(`/?seed=${SEED}`)
  await bootReady(page)
  await openList(page)
  await expect(rows(page)).toHaveCount(4)
  await expect(page.getByTestId('tt-140').locator('.tt-grid .tt-row-line').filter({ hasText: STORY_END })).toBeVisible()
  expect(await page.evaluate(() => window.innerWidth)).toBe(360)
  const row = page.getByTestId('row-almanac-official')
  const note = row.getByTestId('almanac-note')
  await expect(note).toHaveText(PIN.description)
  // whole: nothing hidden below the box (a pixel of rounding aside) and no line limit in force
  expect(await note.evaluate((el) => el.scrollHeight - el.clientHeight <= 1 && getComputedStyle(el).overflow === 'visible'), 'the description is not clipped').toBe(true)
  // the row's text is those parts in the order they are drawn (name, Chosen while it is the chosen bank, tag, version, description)
  // and nothing else
  const text = (loc: ReturnType<Page['getByTestId']>) => loc.evaluate((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim())
  await expect(row.getByTestId('almanac-chosen')).toHaveText(en['almanacs.chosen'])
  const parts = [await text(row.getByTestId('almanac-name')), en['almanacs.chosen'], await text(row.getByTestId('almanac-label')), await text(row.getByTestId('almanac-version')), PIN.description]
  expect(await text(row), 'the row holds its name, Chosen, tag, version and description only').toBe(parts.join(''))
  await context.close()
})

test('UI-516: at 360×780 a community description of four lines or more stops at three, a shorter one stays whole', async ({ browser, baseURL }) => {
  const context = await newChosenContext(browser, { ...PHONE, baseURL })
  await github(context, 'recorded')
  const page = await context.newPage()
  await page.goto(`/?seed=${SEED}`)
  await bootReady(page)
  await openList(page)
  await expect(rows(page)).toHaveCount(4)
  await expect(page.getByTestId('tt-140').locator('.tt-grid .tt-row-line').filter({ hasText: STORY_END })).toBeVisible()
  const lines = (id: string) => page.getByTestId(id).getByTestId('almanac-note').evaluate((el) => ({
    lines: Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)), cut: el.scrollHeight - el.clientHeight > 1,
  }))
  expect(await lines(`row-almanac-github-${AMATEUR}`), 'the long description: three lines, cut').toEqual({ lines: 3, cut: true })
  expect(await lines('row-almanac-github-doodle-fc/cartoon-cup-almanac'), 'a short description whole').toMatchObject({ cut: false })
  await context.close()
})

// the chosen row opens to its whole description, and the search shows its progress
const CORS = { 'access-control-allow-origin': '*' }
const SEARCH = 'https://api.github.com/search/repositories**'
const ids = (els: Element[]) => els.map((e) => e.getAttribute('data-testid'))
const COMMUNITY = [`row-almanac-github-${AMATEUR}`, 'row-almanac-github-doodle-fc/cartoon-cup-almanac', 'row-almanac-github-quiet-keeper/broken-almanac']
/** The sheet of the (i) beside the unofficial heading: its lines, in the order they are drawn. */
const INFO_LINES = [
  'They are public repositories on GitHub that carry the topic open-football-almanac and have published a release.',
  'Anyone can make one.',
  'The game downloads each bank\'s latest release and checks that it follows the format. It does not check or vouch for what a bank holds.',
  `How to make one is explained on ${new URL(TEST_ENV.SITE_URL!).host}.`,
]

test('UI-780: page 140 lists the official bank under its own heading, then the unofficial banks under theirs, which carries an (i) key', async ({ page }) => {
  await github(page, 'recorded')
  await openSeed(page, SEED)
  await openList(page)
  await expect(rows(page)).toHaveCount(4)
  const official = page.getByTestId('almanacs-official'), unofficial = page.getByTestId('almanacs-unofficial')
  await expect(official.getByRole('heading')).toHaveText('Official DNA bank')
  await expect(unofficial.getByRole('heading')).toHaveText('Unofficial DNA banks')
  expect(await official.locator('[data-testid^="row-almanac-"]').evaluateAll(ids)).toEqual(['row-almanac-official'])
  expect(await unofficial.locator('[data-testid^="row-almanac-"]').evaluateAll(ids)).toEqual(COMMUNITY)
  // the official group above the unofficial one, each heading over its rows, and the (i) on the unofficial heading's line
  const box = async (l: ReturnType<Page['getByTestId']>) => (await l.boundingBox())!
  const [o, u] = [await box(official), await box(unofficial)]
  expect(o.y + o.height, 'the official group above the unofficial one').toBeLessThanOrEqual(u.y + 1)
  const head = await box(unofficial.getByRole('heading')), info = await box(unofficial.getByTestId('btn-almanacs-info'))
  expect(head.y + head.height, 'the heading over the first unofficial row').toBeLessThanOrEqual((await box(page.getByTestId(COMMUNITY[0]!))).y + 1)
  expect(info.y < head.y + head.height && head.y < info.y + info.height, 'the (i) on the heading\'s line').toBe(true)
  expect(Math.min(info.width, info.height), 'the (i) a 44 px key').toBeGreaterThanOrEqual(44)
  await expect(unofficial.getByTestId('btn-almanacs-info')).toHaveAttribute('aria-label', 'Where the unofficial DNA banks come from')
  // the labels stay as they were: Official, then Unofficial on each community row
  expect(await rows(page).getByTestId('almanac-label').allTextContents()).toEqual(['Official', 'Unofficial', 'Unofficial', 'Unofficial'])
})

test('UI-781: the (i) opens a sheet on where the unofficial banks come from; OK, Escape and a tap outside close it, the selection kept', async ({ page }) => {
  await github(page, 'recorded')
  await openSeed(page, SEED)
  await openList(page)
  await page.getByTestId(`row-almanac-github-${AMATEUR}`).click()
  const sheet = page.getByTestId('almanacs-info-sheet')
  for (const close of ['ok', 'escape', 'outside'] as const) {
    await page.getByTestId('btn-almanacs-info').click()
    await expect(sheet).toBeVisible()
    await expect(sheet).toHaveAttribute('role', 'dialog')
    await expect(sheet.getByRole('heading')).toHaveText('Unofficial DNA banks')
    expect(await sheet.getByTestId('almanacs-info-line').allTextContents()).toEqual(INFO_LINES)
    // the tag the game searches for is named; nothing is said of the official bank
    await expect(sheet).toContainText('open-football-almanac')
    expect(await sheet.innerText()).not.toMatch(/\bofficial\b/i)
    await expect(page.getByTestId('btn-almanacs-info-ok')).toBeFocused()
    if (close === 'ok') await page.getByTestId('btn-almanacs-info-ok').click()
    if (close === 'escape') await page.keyboard.press('Escape')
    if (close === 'outside') await page.mouse.click(8, 8)
    await expect(sheet).toHaveCount(0)
    await expect(page.getByTestId('screen-almanacs')).toBeVisible()
    await expect(page.getByTestId(`row-almanac-github-${AMATEUR}`)).toHaveAttribute('aria-pressed', 'true')
    await expect(foot(page)).toHaveAttribute('data-repo', AMATEUR)
  }
})

test('UI-782: the unofficial group keeps its heading and (i) while the search runs, when it finds none and with no network, its line saying which', async ({ page }) => {
  await github(page, 'recorded')
  let release!: () => void
  const held = new Promise<void>((resolve) => { release = resolve })
  let search: 'held' | 'none' = 'held'
  await page.route(SEARCH, async (route) => {
    if (search === 'none') return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify({ total_count: 0, incomplete_results: false, items: [] }) })
    await held
    return route.fallback()
  })
  await openSeed(page, SEED)
  await page.getByTestId('btn-new-career').click()
  const unofficial = page.getByTestId('almanacs-unofficial')
  const headed = async () => {
    await expect(unofficial.getByRole('heading')).toHaveText('Unofficial DNA banks')
    await expect(unofficial.getByTestId('btn-almanacs-info')).toBeVisible()
    await expect(page.getByTestId('almanacs-official').getByTestId('row-almanac-official')).toBeVisible()
  }
  // while the search runs: the official row under its heading, and the unofficial group's line says the search is on
  await expect(unofficial.getByTestId('almanacs-searching')).toHaveText('Searching online for DNA banks')
  await headed()
  await expect(unofficial.locator('[data-testid^="row-almanac-"]')).toHaveCount(0)
  release()
  await expect(rows(page)).toHaveCount(4)
  await expect(unofficial.getByTestId('almanacs-searching')).toHaveCount(0)
  // the search finds no repository
  search = 'none'
  await page.getByTestId('btn-back').click()
  await openList(page)
  await expect(rows(page)).toHaveCount(1)
  await headed()
  await expect(unofficial.getByTestId('almanacs-search')).toHaveText('No unofficial DNA bank was found online.')
  // no network
  await page.unrouteAll()
  await github(page, 'offline')
  await page.getByTestId('btn-back').click()
  await openList(page)
  await expect(rows(page)).toHaveCount(1)
  await headed()
  await expect(unofficial.getByTestId('almanacs-search')).toHaveAttribute('data-search', 'offline')
  await expect(unofficial.getByTestId('almanacs-search')).toHaveText('There is no network to search online, so only the official bank is listed.')
})

test('UI-872: page 140 shows the official bank before the pack is loaded and while another bank is in force with the search held', async ({ page }) => {
  test.setTimeout(360_000)
  let releasePack!: () => void
  const packHeld = new Promise<void>((resolve) => { releasePack = resolve })
  let searchGate: Promise<void> | null = null
  let releaseSearch!: () => void
  const holdSearch = () => { searchGate = new Promise<void>((resolve) => { releaseSearch = resolve }) }
  const letSearch = () => { releaseSearch(); searchGate = null }
  holdSearch()
  await github(page, 'recorded', { [AMATEUR]: { body: { path: OFFICIAL_BUILD } } })
  await page.route('**/data/runtime-pack.json.gz', async (route) => { await packHeld; return route.fallback() })
  await page.route(SEARCH, async (route) => {
    const gate = searchGate
    if (gate) await gate
    return route.fallback()
  })
  await page.goto(`/?seed=${SEED}`)
  await passIntro(page)
  await page.getByTestId('btn-new-career').click()
  const officialRow = page.getByTestId('almanacs-official').getByTestId('row-almanac-official')
  // part A: the pack held, the official row is there at once
  await expect(officialRow).toBeVisible({ timeout: 5_000 })
  const name = (await officialRow.getByTestId('almanac-name').textContent())!
  const version = (await officialRow.getByTestId('almanac-version').textContent())!
  const note = (await officialRow.getByTestId('almanac-note').textContent())!
  expect(name.trim(), 'the official row names the bank').not.toBe('')
  expect(version.trim(), 'the official row shows a version').not.toBe('')
  expect(note.trim(), 'the official row shows a description').not.toBe('')
  await expect(foot(page)).toHaveAttribute('data-kind', 'official')
  await expect(foot(page)).toContainText(name.trim())
  await expect(page.getByTestId('almanacs-unofficial').getByTestId('almanacs-searching')).toBeVisible()
  releasePack()
  letSearch()
  await expect(rows(page)).toHaveCount(4)
  // part B: another bank in force, the search held, Back to page 140
  await page.getByTestId(`row-almanac-github-${AMATEUR}`).click()
  await page.getByTestId('btn-almanac-continue').click()
  await expect(page.getByTestId('screen-world-size')).toBeVisible({ timeout: 180_000 })
  holdSearch()
  await page.getByTestId('btn-back').click()
  await expect(page.getByTestId('screen-almanacs')).toBeVisible()
  await expect(officialRow).toBeVisible({ timeout: 5_000 })
  await expect(officialRow.getByTestId('almanac-name')).toHaveText(name)
  await expect(officialRow.getByTestId('almanac-version')).toHaveText(version)
  await expect(officialRow.getByTestId('almanac-note')).toHaveText(note)
  // the foot, and so Continue, stays on the bank chosen last while the list loads
  await expect(foot(page)).toHaveAttribute('data-kind', 'github')
  await expect(foot(page)).toContainText(AMATEUR)
  await expect(page.getByTestId('almanacs-unofficial').getByTestId('almanacs-searching')).toBeVisible()
  letSearch()
  await expect(rows(page)).toHaveCount(4)
})

test('UI-783: the chosen row shows its whole description and every other community row three lines, on the phone and the MatePad, the page not scrolled', async ({ browser, baseURL }, info) => {
  test.setTimeout(240_000)
  for (const [name, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE], ['matepad-portrait', MATEPAD_PORTRAIT]] as const) {
    const context = await newChosenContext(browser, { ...device, baseURL })
    await github(context, 'recorded')
    const page = await context.newPage()
    await page.goto(`/?seed=${SEED}`)
    await bootReady(page)
    await openList(page)
    await expect(rows(page)).toHaveCount(4)
    await expect(page.getByTestId('tt-140').locator('.tt-grid .tt-row-line').filter({ hasText: STORY_END })).toBeVisible()
    const note = (row: string) => page.getByTestId(row).getByTestId('almanac-note')
    const measure = (row: string) => note(row).evaluate((el) => ({
      lines: Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)),
      cut: el.scrollHeight - el.clientHeight > 1, wide: el.scrollWidth - el.clientWidth > 1,
    }))
    const top = async (row: string) => (await page.getByTestId(row).boundingBox())!.y
    const scrollY = () => page.evaluate(() => window.scrollY)
    const [long, short] = [COMMUNITY[0]!, COMMUNITY[1]!]
    expect(await measure(long), `${name}: unchosen, the long description on three lines, cut`).toEqual({ lines: 3, cut: true, wide: false })
    // chosen: its whole description, every word wrapped inside the row, the row's top where it was and the page not scrolled
    await page.getByTestId(long).scrollIntoViewIfNeeded()
    const [before, scrolled] = [await top(long), await scrollY()]
    await page.getByTestId(long).tap()
    await expect(page.getByTestId(long)).toHaveAttribute('aria-pressed', 'true')
    await expect(note(long)).toHaveText(LONG_NOTE)
    const whole = await measure(long)
    expect(whole.cut, `${name}: the chosen description whole`).toBe(false)
    expect(whole.wide, `${name}: no word past the row's edge`).toBe(false)
    expect(whole.lines, `${name}: the chosen description past three lines`).toBeGreaterThan(3)
    expect(await top(long), `${name}: the chosen row grows downward`).toBeCloseTo(before, 0)
    expect(await scrollY(), `${name}: the page not scrolled`).toBe(scrolled)
    expect(await page.evaluate(() => document.scrollingElement!.scrollWidth), name).toBeLessThanOrEqual(device.viewport.width)
    await shot(page, info, `chosen-${name}`)
    // another row chosen: the row left goes back to three lines, the row tapped shows its whole (short) description
    await page.getByTestId(short).tap()
    await expect(page.getByTestId(short)).toHaveAttribute('aria-pressed', 'true')
    expect(await measure(long), `${name}: the row left back on three lines, cut`).toEqual({ lines: 3, cut: true, wide: false })
    expect((await measure(short)).cut, `${name}: the row tapped whole`).toBe(false)
    await shot(page, info, `left-${name}`)
    await context.close()
  }
})

test('UI-784: no line of the game\'s copy names GitHub but the (i) on the unofficial banks, and page 140 and a refusal there say online', async ({ browser, baseURL }, info) => {
  test.setTimeout(240_000)
  // the catalogue: GitHub only in the (i)'s sheet
  expect(Object.entries(en).filter(([k, v]) => /github/i.test(v) && !k.startsWith('almanacs.info.')).map(([k]) => k)).toEqual([])
  for (const [name, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE]] as const) {
    const context = await newChosenContext(browser, { ...device, baseURL })
    await github(context, 'recorded')
    const page = await context.newPage()
    await page.goto(`/?seed=${SEED}`)
    await bootReady(page)
    // the search running, then the list
    let release!: () => void
    const held = new Promise<void>((resolve) => { release = resolve })
    await page.route(SEARCH, async (route) => { await held; return route.fallback() })
    await page.getByTestId('btn-new-career').click()
    await expect(page.getByTestId('almanacs-searching')).toHaveText('Searching online for DNA banks')
    await shot(page, info, `searching-${name}`)
    release()
    await expect(rows(page)).toHaveCount(4)
    await expect(page.getByTestId('tt-140').locator('.tt-grid .tt-row-line').filter({ hasText: STORY_END })).toBeVisible()
    expect((await page.getByTestId('tt-140').locator('.tt-grid .tt-row-line').allInnerTexts()).join(' ').replace(/\s+/g, ' '))
      .toContain('The official bank ships with the game; the others are found online.')
    expect(await page.getByTestId('screen-almanacs').innerText(), `${name}: page 140 names no GitHub`).not.toMatch(/github/i)
    // a bank whose latest release cannot be read at the choice: the refusal and its first problem name no GitHub
    await page.route('https://api.github.com/repos/quiet-keeper/broken-almanac/releases/latest', (route) => route.fulfill({ status: 500, headers: CORS, contentType: 'application/json', body: '{}' }))
    await page.getByTestId('row-almanac-github-quiet-keeper/broken-almanac').tap()
    await page.getByTestId('btn-almanac-continue').tap()
    const refusal = page.getByTestId('almanac-refusal')
    await expect(refusal).toHaveAttribute('data-reason', 'unreachable')
    await expect(refusal).toContainText('quiet-keeper/broken-almanac cannot be played: it could not be reached online.')
    await expect(page.getByTestId('almanac-refusal-detail')).toHaveText('First problem: quiet-keeper/broken-almanac\'s latest release could not be read (HTTP 500)')
    expect(await page.getByTestId('screen-almanacs').innerText(), `${name}: the refusal names no GitHub`).not.toMatch(/github/i)
    await shot(page, info, `refusal-online-${name}`)
    // the (i)'s sheet, the one place that names GitHub
    await page.getByTestId('btn-almanacs-info').tap()
    await expect(page.getByTestId('almanacs-info-sheet')).toContainText('open-football-almanac')
    await shot(page, info, `info-${name}`)
    await context.close()
  }
})
