// New Career's world size, page 145 (specs/game-ui-world-size.tsv, WM-248): after the DNA bank and before the coach. On the
// official almanac the sizes read nothing of what the game invents, as the bank fills them, listed from 4 leagues to 2 with Liga
// Secunda first at each number of leagues, and the four-league world with its Liga Secunda is suggested; on a community almanac of
// a few clubs and people every size lists what the game invents, the smallest is suggested, and a career opens on two leagues
// without Liga Secunda. GitHub never answers (./github.ts). `G42B_SHOTS=<folder>` saves there, as each device shows them, page 145
// on the small almanac (`world-size-<device>.png`, then scrolled to its regions `world-size-<device>-regions.png`) and the club
// page of the world drawn on it (`new-career-<device>.png`).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { drawAll, offlineGitHub, openSeed } from './flow.ts'
import { github } from './github.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const STANDARD_FIXTURE = fs.readFileSync(path.join(ROOT, 'game/test/fixtures/standard-fixture-almanac.json'), 'utf8')
const SMALL = 'doodle-fc/cartoon-cup-almanac'
const SHOTS = process.env.G42B_SHOTS
// from the most clubs to the fewest (160, 120, 80, 80, 60, 40), the size with more leagues first at equal clubs
const SIZES = ['4s', '3s', '4', '2s', '3', '2']
const DEVICES = [{ tag: 'phone', device: PHONE }, { tag: 'matepad-landscape', device: MATEPAD_LANDSCAPE }, { tag: 'matepad-portrait', device: MATEPAD_PORTRAIT }]

const sizeRows = (page: Page) => page.getByTestId('list-sizes').locator('[data-testid^="row-size-"]')

/** The viewport saved to G42B_SHOTS once the terminal's lines have all come in (each 65 ms after the one above). */
async function shot(page: Page, name: string): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((a) => !(a instanceof CSSAnimation) || a.animationName !== 'tt-in' || a.playState === 'finished'))
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

/** Start to page 145 on the official almanac, or on the small community almanac. */
async function toSizes(page: Page, small: boolean): Promise<void> {
  if (small) await github(page, 'recorded', { [SMALL]: { body: STANDARD_FIXTURE } })
  else await offlineGitHub(page)
  await page.getByTestId('btn-new-career').click()
  if (small) await page.getByTestId(`row-almanac-github-${SMALL}`).click()
  await page.getByTestId('btn-almanac-continue').click()
  await expect(page.getByTestId('list-sizes')).toBeVisible()
}

/** a screenshot of the viewport once the terminal's lines are in, kept with the test's output and copied to FR_SHOTS. */
async function keepShot(page: Page, info: TestInfo, name: string): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((a) => !(a instanceof CSSAnimation) || a.animationName !== 'tt-in' || a.playState === 'finished'))
  const file = info.outputPath(`${name}.png`)
  await page.screenshot({ path: file })
  const dir = process.env.FR_SHOTS
  if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}.png`)) }
}

test('UI-505: on the official almanac page 145 lists the six sizes from the most clubs to the fewest, each filled by the almanac, the four-league world suggested and selected', async ({ page }) => {
  await openSeed(page, 'g42b-sizes')
  await toSizes(page, false)
  await expect(sizeRows(page)).toHaveCount(6)
  expect(await sizeRows(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice('row-size-'.length)))).toEqual(SIZES)
  for (const s of SIZES) await expect(page.getByTestId(`row-size-${s}`).getByTestId('size-invents')).toHaveCount(0)
  await expect(page.getByTestId('row-size-4s')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('row-size-4s').getByTestId('size-suggested')).toBeVisible()
  await expect(page.getByTestId('size-foot')).toHaveAttribute('data-areas', '0,1,2,3')
  await page.getByTestId('btn-size-continue').click()
  await expect(page.locator('[data-testid^="row-coach-"]').first()).toBeVisible()
})

test('UI-506: a regions choice must hold as many regions as the size has leagues before Continue', async ({ page }) => {
  await openSeed(page, 'g42b-sizes')
  await toSizes(page, false)
  await page.getByTestId('row-size-2').click()
  await expect(page.getByTestId('size-foot')).toHaveAttribute('data-size', '2')
  const areas = (await page.getByTestId('size-foot').getAttribute('data-areas'))!.split(',')
  expect(areas).toHaveLength(2)
  // the regions in the choice are drawn pressed, the others not
  for (const r of ['0', '1', '2', '3']) await expect(page.getByTestId(`btn-region-${r}`)).toHaveAttribute('aria-pressed', areas.includes(r) ? 'true' : 'false')
  await page.getByTestId(`btn-region-${areas[1]}`).click()
  await expect(page.getByTestId('size-regions-hint')).toHaveText(en['size.leagues-hint'].replace('{count}', '2'))
  await expect(page.getByTestId('btn-size-continue')).toBeDisabled()
  const other = ['0', '1', '2', '3'].find((a) => !areas.includes(a))!
  await page.getByTestId(`btn-region-${other}`).click()
  await expect(page.getByTestId('size-foot')).toHaveAttribute('data-areas', [areas[0], other].sort().join(','))
  await expect(page.getByTestId('btn-size-continue')).toBeEnabled()
})

for (const { tag, device } of DEVICES.filter((d) => d.tag !== 'matepad-portrait')) {
  test.describe(tag, () => {
    test.use(device)
    test(`UI-650: at ${tag} page 145 lists the sizes from the most clubs to the fewest, 4 leagues with Liga Secunda first and 2 leagues without it last, the suggested size chosen`, async ({ page }, info) => {
      await openSeed(page, 'g42b-sizes')
      await toSizes(page, false)
      await expect(sizeRows(page)).toHaveCount(6)
      expect(await sizeRows(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice('row-size-'.length)))).toEqual(SIZES)
      await expect(sizeRows(page).first()).toHaveAttribute('aria-pressed', 'true')
      await expect(sizeRows(page).first().getByTestId('size-suggested')).toBeVisible()
      await expect(page.getByTestId('size-foot')).toHaveAttribute('data-size', '4s')
      // the first row above the foot at the opening, and the last above it once the page is scrolled to its end
      const foot = (await page.locator('[data-screen-foot]').boundingBox())!
      const first = (await sizeRows(page).first().boundingBox())!
      expect(first.y + first.height).toBeLessThanOrEqual(foot.y + 0.5)
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      const last = (await sizeRows(page).last().boundingBox())!
      expect(last.y + last.height).toBeLessThanOrEqual(foot.y + 0.5)
      await page.evaluate(() => window.scrollTo(0, 0))
      await keepShot(page, info, `world-size-order-${tag}`)
    })
  })
}

for (const { tag, device } of DEVICES) {
  test.describe(tag, () => {
    test.use(device)
    test(`UI-507: a small almanac suggests two leagues without Liga Secunda, lists what the game invents, and a career opens on two leagues (${tag})`, async ({ page }) => {
      test.setTimeout(240_000)
      await openSeed(page, 'g42b-small')
      await toSizes(page, true)
      await expect(page.getByTestId('row-size-2')).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByTestId('row-size-2').getByTestId('size-suggested')).toBeVisible()
      for (const s of SIZES) await expect(page.getByTestId(`row-size-${s}`)).toHaveAttribute('data-alone', 'false')
      await expect(page.getByTestId('row-size-2').getByTestId('size-invents')).toContainText('The game invents')
      await expect(page.getByTestId('btn-region-0')).toContainText(en['size.area-clubs.one'].replace('{clubs}', '1'))
      if (SHOTS) {
        await shot(page, `world-size-${tag}`)
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
        await shot(page, `world-size-${tag}-regions`)
      }
      await page.getByTestId('btn-size-continue').tap()
      await page.locator('[data-testid^="row-coach-"]').first().tap()
      await page.getByTestId('btn-choose-coach').tap()
      await expect(page.getByTestId('input-first-name')).not.toHaveValue('')
      await page.getByTestId('btn-draw-world').tap()
      await expect(page.getByTestId('draw-page-200')).toBeVisible({ timeout: 120_000 })
      await drawAll(page)
      await expect(page.locator('[data-testid^="tab-league-"]')).toHaveCount(2)
      await expect(page.getByTestId('screen-new-career').locator('section[data-testid^="division-"]')).toHaveCount(1)
      if (SHOTS) await shot(page, `new-career-${tag}`)
    })
  })
}
