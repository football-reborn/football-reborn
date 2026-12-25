// WM-124, WM-248, WM-251, WM-144: an almanac with two areas of its own and a club kept out, opened from a file on page 140
// (specs/game-ui-almanac-file.tsv UI-3440, UI-3441). The file is the standard's fixture at format 1.2, named Two Coasts, with a
// northern area and one name of 40 characters, and Greywater Town kept out under its clone name Vetus Portus. Page 145 offers only
// the sizes of two leagues and names the areas; the draw, New Career, Home, the League page and its competition sheet show those
// names, never the game's four, and the kept-out club is on none of the draw's pages; a reload resumes on the same names. The
// career then plays to matchday 1: the pre-match, the followed match's frame and Home's news page name the league's area. No
// screen scrolls sideways and no visible element showing the 40-character name reaches past the right edge. GitHub never answers
// (./github.ts); screenshots are kept with the test's output and copied to FR_SHOTS when it is set.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { cut, lineRoom } from '../src/components/terminal.ts'
import { t, upper } from '../src/i18n/t.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { answerDecisions, bootReady, goKey, simulateToMatchday, throughSummary } from './flow.ts'
import { github } from './github.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const STANDARD = JSON.parse(fs.readFileSync(path.join(ROOT, 'game/test/fixtures/standard-fixture-almanac.json'), 'utf8')) as {
  formatVersion: string
  fingerprint: string
  manifest: { formatVersion?: string; name: string; areas?: { id: string; name: string }[] }
  clubs: Record<string, { area?: string; playable?: false }>
  extensions?: Record<string, unknown>
}
const NORTH = 'Northern Coast League'
const LONG = 'Overlongnameofaleaguewithoutasinglespace'
const AREAS = [{ id: 'north', name: NORTH }, { id: 'long', name: LONG }]
const FINGERPRINT = `sha256:${'5'.repeat(64)}`
const ROW = `row-almanac-file-${FINGERPRINT.slice(7, 15)}`
const KEPT_OUT = 'Vetus Portus'
const KEPT_OUT_REAL = 'Greywater Town'
const GAME_AREAS = ['Mare Nostrum', 'Oceanus', 'Septentrio', 'Novus Orbis']
const DIVISION = t('division.0', { league: LONG })
const FRAME = '[data-testid="match-frame"]'
const stopSheet = (p: Page) => p.locator('[data-testid="stop-sheet"][aria-busy="false"]')

/** The standard's fixture at format 1.2 with two areas, a 40-character name and Greywater Town kept out under its clone name. */
function twoCoasts(): string {
  const d = structuredClone(STANDARD)
  d.formatVersion = '1.2'
  d.manifest.formatVersion = '1.2'
  d.fingerprint = FINGERPRINT
  d.manifest.name = 'Two Coasts'
  d.manifest.areas = AREAS
  d.clubs['brackwater-rovers-1889']!.area = 'north'
  d.clubs['fc-northolm-1904']!.area = 'north'
  d.clubs['greywater-town']!.area = 'north'
  d.clubs['greywater-town']!.playable = false
  d.clubs['sporting-valdenza-1921']!.area = 'long'
  d.extensions = {
    ...(d.extensions ?? {}),
    footballReborn: { clubs: { cloneName: { 'greywater-town': KEPT_OUT }, cloneShortName: { 'greywater-town': 'VPT' } } },
  }
  return JSON.stringify(d)
}

/** A screenshot of the viewport once the terminal's lines are in, kept with the test's output and copied to FR_SHOTS. */
async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((a) => !(a instanceof CSSAnimation) || a.animationName !== 'tt-in' || a.playState === 'finished'))
  const file = info.outputPath(`${name}.png`)
  await page.screenshot({ path: file })
  const dir = process.env.FR_SHOTS
  if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}.png`)) }
}

/** The page reloaded with the leave dialog accepted. */
async function reload(page: Page): Promise<void> {
  const accept = (d: { accept(): Promise<void> }) => { void d.accept() }
  page.on('dialog', accept)
  await page.reload()
  page.off('dialog', accept)
  await bootReady(page)
}

async function openFile(page: Page, file: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser')
  await page.getByTestId('btn-open-almanac').tap()
  await (await chooser).setFiles(file)
}

const textOf = (page: Page, testid: string): Promise<string> => page.getByTestId(testid).evaluate((el) => el.textContent ?? '')

/** No text of the page names one of the game's four areas. */
async function expectNoGameAreas(page: Page, where: string): Promise<void> {
  const text = (await page.evaluate(() => document.body.textContent ?? '')).toLowerCase()
  for (const name of GAME_AREAS) expect(text, `${where}: the game's area ${name}`).not.toContain(name.toLowerCase())
}

/** No sideways scroll, and no visible element showing the 40-character name reaches past the right edge. */
async function expectNoOverflow(page: Page, where: string): Promise<void> {
  const bad = await page.evaluate((needle) => {
    const width = document.documentElement.clientWidth
    const out: string[] = []
    if (document.documentElement.scrollWidth - width > 0) out.push(`sideways scroll: ${document.documentElement.scrollWidth} > ${width}`)
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      if (!el.textContent?.includes(needle) || el.closest('.sr-only')) continue
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el)
      if (r.width === 0 || r.height === 0 || cs.display === 'none' || cs.visibility === 'hidden') continue
      if (r.right > width + 0.5) out.push(`past the right edge: <${el.tagName.toLowerCase()} class="${String(el.className)}"> right ${Math.round(r.right)} > ${width}`)
    }
    return out
  }, LONG)
  expect(bad, where).toEqual([])
}

/** The same checks inside the match frame, against its own width. */
async function expectFrameFits(page: Page): Promise<void> {
  const bad = await page.frameLocator(FRAME).locator('body').evaluate((_, needle) => {
    const width = innerWidth
    const out: string[] = []
    if (document.documentElement.scrollWidth - document.documentElement.clientWidth > 0) out.push(`sideways scroll: ${document.documentElement.scrollWidth} > ${innerWidth}`)
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      if (!el.textContent?.includes(needle) || el.closest('.sr-only')) continue
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el)
      if (r.width === 0 || r.height === 0 || cs.display === 'none' || cs.visibility === 'hidden') continue
      if (r.right > width + 0.5) out.push(`past the right edge: <${el.tagName.toLowerCase()} class="${String(el.className)}"> right ${Math.round(r.right)} > ${width}`)
    }
    return out
  }, LONG)
  expect(bad, 'match frame').toEqual([])
}

for (const [tag, device] of [['phone', PHONE], ['matepad-landscape', MATEPAD_LANDSCAPE]] as const) {
  test.describe(tag, () => {
    test.use(device)
    test(`UI-3440, UI-3441: an almanac's own areas and its kept-out club on every page, then matchday 1 (${tag})`, async ({ page }, info) => {
      test.setTimeout(1_200_000)
      await github(page, 'offline')
      await page.goto('/?seed=g357-own-areas&pace=1500')
      await bootReady(page)
      const file = info.outputPath('two-coasts.json')
      fs.writeFileSync(file, twoCoasts())

      // page 140: the file listed under its name and selected
      await page.getByTestId('btn-new-career').tap()
      await openFile(page, file)
      const row = page.getByTestId(ROW)
      await expect(row).toHaveAttribute('aria-pressed', 'true', { timeout: 60_000 })
      await expect(row.getByTestId('almanac-name')).toHaveText('Two Coasts')
      await page.evaluate(() => window.scrollTo(0, 0))
      await shot(page, info, `own-areas-140-${tag}`)

      // page 145: only the two sizes of 2 leagues, the two areas named as written
      await page.getByTestId('btn-almanac-continue').tap()
      await expect(page.getByTestId('list-sizes')).toBeVisible({ timeout: 60_000 })
      const sizes = page.getByTestId('list-sizes').locator('[data-testid^="row-size-"]')
      await expect(sizes).toHaveCount(2)
      expect(await sizes.evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice('row-size-'.length)))).toEqual(['2s', '2'])
      for (const id of ['row-size-2s', 'row-size-2']) await expect(page.getByTestId(id).getByTestId('size-name')).toContainText('2 leagues')
      await expect(page.getByTestId('row-size-2')).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByTestId('row-size-2').getByTestId('size-suggested')).toBeVisible()
      await expect(page.getByTestId('size-foot')).toHaveAttribute('data-size', '2')
      await expect(page.getByTestId('size-foot')).toHaveAttribute('data-areas', '0,1')
      expect(await page.getByTestId('size-region-name').allInnerTexts()).toEqual([NORTH, LONG])
      for (const a of ['0', '1']) await expect(page.getByTestId(`btn-region-${a}`)).toHaveAttribute('aria-pressed', 'true')
      await expectNoGameAreas(page, 'page 145')
      await expectNoOverflow(page, 'page 145')
      await page.evaluate(() => window.scrollTo(0, 0))
      await shot(page, info, `own-areas-145-${tag}`)

      // the coach, his name and the draw
      await page.getByTestId('btn-size-continue').tap()
      await expect(page.locator('[data-testid^="row-coach-"]').first()).toBeVisible({ timeout: 120_000 })
      await page.locator('[data-testid^="row-coach-"]').first().tap()
      await page.getByTestId('btn-choose-coach').tap()
      await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
      await page.getByTestId('btn-draw-world').tap()
      await expect(page.getByTestId('draw-page-200')).toBeVisible({ timeout: 120_000 })

      // page 200: both areas' names, cut where the terminal cuts them
      const page200 = await textOf(page, 'tt-200')
      expect(page200).toContain(cut(upper(NORTH), lineRoom(t('draw.page', { no: 201 }))))
      expect(page200).toContain(cut(upper(LONG), lineRoom(t('draw.page', { no: 202 }))))
      await expectNoGameAreas(page, 'draw page 200')
      await expectNoOverflow(page, 'draw page 200')
      await shot(page, info, `own-areas-200-${tag}`)

      // page 201: the northern league, its division and its clubs, without the kept-out club
      await page.getByTestId('btn-tt-continue').tap()
      await expect(page.getByTestId('draw-page-201')).toBeVisible({ timeout: 60_000 })
      await page.getByTestId('tt-201').getByTestId('tt-scroll').tap()
      await expect(page.getByTestId('tt-201').locator('.sr-only p[data-row^="club-"]')).toHaveCount(20)
      const page201 = await textOf(page, 'tt-201')
      expect(page201).toContain(cut(upper(NORTH), 37))
      expect(page201).toContain(cut(upper(t('division.0', { league: NORTH })), 37))
      expect(page201).not.toContain(KEPT_OUT)
      expect(page201).not.toContain(KEPT_OUT_REAL)
      await expect(page.getByTestId('tt-201').locator('.sr-only [data-row="club-3"]')).toHaveCount(0)
      for (const id of [1, 2]) await expect(page.getByTestId('tt-201').locator(`.sr-only [data-row="club-${id}"]`)).toHaveCount(1)
      await expectNoGameAreas(page, 'draw page 201')
      await expectNoOverflow(page, 'draw page 201')
      await shot(page, info, `own-areas-201-${tag}`)

      // page 202: the 40-character league, cut in its title, its division and the Redraw key
      await page.getByTestId('btn-tt-continue').tap()
      await expect(page.getByTestId('draw-page-202')).toBeVisible({ timeout: 60_000 })
      await page.getByTestId('tt-202').getByTestId('tt-scroll').tap()
      await expect(page.getByTestId('tt-202').locator('.sr-only p[data-row^="club-"]')).toHaveCount(20)
      const page202 = await textOf(page, 'tt-202')
      expect(page202).toContain(cut(upper(LONG), 37))
      expect(page202).toContain(cut(upper(DIVISION), 37))
      expect(page202).not.toContain(KEPT_OUT)
      expect(page202).not.toContain(KEPT_OUT_REAL)
      await expect(page.getByTestId('tt-202').locator('.sr-only [data-row="club-3"]')).toHaveCount(0)
      await expect(page.getByTestId('tt-202').locator('.sr-only [data-row="club-4"]')).toHaveCount(1)
      expect(await page.getByTestId('btn-redraw').textContent()).toBe(cut(t('tt.redraw', { bloc: LONG }), 19))
      await expectNoGameAreas(page, 'draw page 202')
      await expectNoOverflow(page, 'draw page 202')
      await shot(page, info, `own-areas-202-${tag}`)

      // page 300: both names as written, a club of the 40-character league chosen
      await page.getByTestId('btn-tt-continue').tap()
      await expect(page.getByTestId('screen-new-career')).toBeVisible({ timeout: 60_000 })
      await expect(page.getByTestId('tab-league-0')).toHaveText(NORTH)
      await expect(page.getByTestId('tab-league-1')).toHaveText(LONG)
      await page.getByTestId('tab-league-1').tap()
      const division = page.getByTestId('division-1')
      await expect(division.getByRole('heading')).toHaveText(DIVISION)
      await expect(division.locator('[data-testid^="row-club-"]')).toHaveCount(20)
      const club = division.locator('[data-testid^="row-club-"]').first()
      await club.tap()
      await expect(club).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByTestId('club-foot')).toContainText(LONG)
      await expectNoGameAreas(page, 'page 300')
      await expectNoOverflow(page, 'page 300')
      await page.evaluate(() => window.scrollTo(0, 0))
      await shot(page, info, `own-areas-300-${tag}`)

      // the career: the draft, Home and the League page name the 40-character league
      await page.getByTestId('btn-start-career').tap()
      await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 120_000 })
      await page.getByTestId('btn-auto-complete').tap()
      await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 120_000 })
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await expect(page.getByTestId('home-league')).toContainText(LONG)
      await expectNoGameAreas(page, 'Home')
      await expectNoOverflow(page, 'Home')
      await page.evaluate(() => window.scrollTo(0, 0))
      await shot(page, info, `own-areas-home-${tag}`)

      await page.getByTestId('tab-league').tap()
      await expect(page.getByTestId('screen-league')).toBeVisible()
      await expect(page.getByTestId('tables-division')).toContainText(LONG)
      await expectNoGameAreas(page, 'League page')
      await expectNoOverflow(page, 'League page')
      await page.evaluate(() => window.scrollTo(0, 0))
      await shot(page, info, `own-areas-league-${tag}`)
      if (tag === 'phone') {
        await page.getByTestId('comp-select').tap()
        const sheet = page.getByTestId('comp-sheet')
        await expect(sheet).toBeVisible()
        expect(await sheet.getByTestId('comp-sheet-league-name').allInnerTexts()).toEqual([NORTH, LONG])
        await expectNoGameAreas(page, 'competition sheet')
        await expectNoOverflow(page, 'competition sheet')
        await shot(page, info, `own-areas-sheet-${tag}`)
        await page.getByTestId('btn-comp-cancel').tap()
        await expect(sheet).toBeHidden()
      } else {
        expect(await page.getByTestId('tables-rail').locator('h2').evaluateAll((els) => els.map((e) => e.textContent ?? ''))).toEqual([NORTH, LONG])
      }

      // the reload: the career saved from Start resumes on the same names
      await page.getByTestId('tab-home').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()
      await page.getByTestId('btn-to-start').tap()
      await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 60_000 })
      await reload(page)
      const resume = page.locator('[data-testid^="btn-resume-"]').first()
      await expect(resume).toBeVisible({ timeout: 60_000 })
      await resume.tap()
      await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 240_000 })
      if (await page.getByTestId('btn-resumed-close').isVisible().catch(() => false)) await page.getByTestId('btn-resumed-close').tap()
      await expect(page.getByTestId('home-league')).toContainText(LONG)
      await expectNoGameAreas(page, 'Home after reload')
      await expectNoOverflow(page, 'Home after reload')
      await page.evaluate(() => window.scrollTo(0, 0))
      await shot(page, info, `own-areas-home-reload-${tag}`)
      await page.getByTestId('tab-league').tap()
      await expect(page.getByTestId('tables-division')).toContainText(LONG)
      if (tag === 'phone') {
        await page.getByTestId('comp-select').tap()
        expect(await page.getByTestId('comp-sheet').getByTestId('comp-sheet-league-name').allInnerTexts()).toEqual([NORTH, LONG])
        await page.getByTestId('btn-comp-cancel').tap()
        await expect(page.getByTestId('comp-sheet')).toBeHidden()
      } else {
        expect(await page.getByTestId('tables-rail').locator('h2').evaluateAll((els) => els.map((e) => e.textContent ?? ''))).toEqual([NORTH, LONG])
      }
      await page.getByTestId('tab-home').tap()
      await expect(page.getByTestId('screen-home')).toBeVisible()

      // UI-3441: to matchday 1, the pre-match, the followed match and Home's news page
      await simulateToMatchday(page, 1)
      await answerDecisions(page)
      await goKey(page, 'play-matchday').tap()
      await expect(page.getByTestId('screen-pre-match')).toBeVisible()
      const label = page.getByTestId('prematch-label')
      await expect(label).toHaveAttribute('data-kind', 'league')
      await expect(label).toContainText(LONG)
      await expect(page.getByTestId('prematch-where')).toContainText(LONG)
      await expectNoGameAreas(page, 'pre-match')
      await expectNoOverflow(page, 'pre-match')
      await page.evaluate(() => window.scrollTo(0, 0))
      await shot(page, info, `own-areas-prematch-${tag}`)

      await page.addLocatorHandler(stopSheet(page), async (sheet) => {
        if (await sheet.getAttribute('data-waits') === 'true') await sheet.getByTestId('btn-play-short').tap()
        await sheet.getByTestId('btn-stop-resume').tap()
      })
      await goKey(page, 'watch').tap()
      await expect(page.getByTestId('screen-match-chronicle')).toBeVisible()
      const comp = page.frameLocator(FRAME).getByTestId('match-comp')
      await expect(comp).toBeVisible({ timeout: 60_000 })
      await expect(comp).toHaveAttribute('data-kind', 'league')
      await expect(comp).toContainText(LONG)
      for (const name of GAME_AREAS) await expect(comp).not.toContainText(name)
      await expectFrameFits(page)
      await shot(page, info, `own-areas-match-${tag}`)

      await page.frameLocator(FRAME).locator('#end').tap()
      await page.frameLocator(FRAME).getByTestId('end-sheet').getByTestId('btn-end-full').tap()
      await expect(page.getByTestId('screen-matchday-result')).toBeVisible({ timeout: 300_000 })
      await page.removeLocatorHandler(stopSheet(page))
      await throughSummary(page)

      // Home's news page names the league's area where it names the league
      const labelRows = page.getByTestId('tt-100').locator('.sr-only p[data-row="result-label"], .sr-only p[data-row^="result-label:"]')
      await expect(labelRows.first()).toBeAttached({ timeout: 60_000 })
      const labelText = async () => (await labelRows.allTextContents()).map((x) => x.trim()).join(' ')
      await expect.poll(labelText, { timeout: 30_000 }).toContain(upper(LONG))
      await expectNoGameAreas(page, 'Home news')
      await expectNoOverflow(page, 'Home news')
      const chip = page.getByTestId('tt-100').locator('.tt-comp-league').filter({ hasText: LONG }).first()
      await chip.scrollIntoViewIfNeeded()
      await shot(page, info, `own-areas-news-${tag}`)
    })
  })
}
