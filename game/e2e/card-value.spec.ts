// The player card's market value under the name (specs UI-407…UI-409). One career on seed e2e-1 on an Android phone (360×780, DPR
// 3, touch) reaches Home after the draft; each row opens the cards at the phone and at the MatePad in landscape (1200×673) and in
// portrait (789×1084), the page resized on the same career. `G13AF_RED=1` marks every row as expected to fail, for the run on
// main's code. `G13AF_SHOTS=<folder>` saves the card of the user's clone and of another club's listed clone as
// `<card>-<phone|landscape|portrait>.png` there.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { bootReady, closeFilters, lineupCards, newCareer, openFilters, openOwnSquad } from './flow.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const SEED = 'e2e-1'
const RED = process.env.G13AF_RED === '1'
const SHOTS = process.env.G13AF_SHOTS
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const

/** Start → the first coach → his first name → Draw all → the suggested club → Start career → Auto-complete → Home. */
async function toHome(p: Page): Promise<void> {
  await p.goto(`/?seed=${SEED}&pace=40`)
  await bootReady(p)
  await newCareer(p)
  await p.locator('[data-testid^="row-coach-"]').first().tap()
  await p.getByTestId('btn-choose-coach').tap()
  await expect(p.getByTestId('input-first-name')).not.toHaveValue('')
  await p.getByTestId('btn-draw-world').tap()
  await p.getByTestId('btn-tt-continue').tap()
  await p.getByTestId('btn-draw-all').tap()
  await expect(p.locator('[data-testid^="row-club-"][aria-pressed="true"]')).toHaveCount(1)
  await p.getByTestId('btn-start-career').tap()
  await expect(p.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await p.getByTestId('btn-auto-complete').tap()
  await expect(p.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
}

/** Market › Search with its rows drawn, Transfer-listed and Free agents set as asked. */
async function openSearch(p: Page, only: { listed?: boolean; free?: boolean } = {}): Promise<void> {
  if (!(await p.getByTestId('screen-market').isVisible())) await p.getByTestId('tab-market').tap()
  await p.getByTestId('tab-market-search').tap()
  await expect(p.getByTestId('market-list').locator('.dt-row').first()).toBeVisible({ timeout: 30_000 })
  // the filter fields live in the sheet, so open it to read and set them, then close it
  await openFilters(p, 'market')
  for (const [id, on] of [['check-market-listed', only.listed ?? false], ['check-market-free', only.free ?? false]] as const) {
    if ((await p.getByTestId(id).isChecked()) === on) continue
    const count = await p.getByTestId('market-count').getAttribute('data-count')
    await p.getByTestId(id).tap()
    await expect(p.getByTestId('market-count')).not.toHaveAttribute('data-count', count!)
  }
  await closeFilters(p, 'market')
  await expect(p.getByTestId('market-search')).toHaveAttribute('data-current', 'true')
}

/** Opens a card by its row's button and waits for its first column. */
async function openCard(p: Page, button: ReturnType<Page['getByTestId']>): Promise<void> {
  await button.tap()
  await expect(p.getByTestId('card-name')).toBeVisible()
}
async function closeCard(p: Page): Promise<void> {
  await p.getByTestId('btn-card-close').tap()
  await expect(p.getByTestId('dialog-card')).toHaveCount(0)
}

/** The card's market value: its line labelled "Market value", the sum with the credits glyph, wholly inside the viewport. */
async function expectValueInView(p: Page, tag: string): Promise<number> {
  const line = p.getByTestId('card-value-line')
  await expect.soft(line, `${tag}: the value's line`).toBeVisible({ timeout: 5_000 })
  if (!(await line.isVisible())) return Number.NaN
  await expect.soft(line, `${tag}: the label`).toContainText(en['card.value'])
  const value = line.getByTestId('card-value')
  await expect.soft(value.locator('svg.credits polygon'), `${tag}: the credits glyph`).toHaveCount(2)
  await expect.soft(value, `${tag}: the sum`).toHaveText(/^\d+(\.\d)?[kM]$/)
  await expect.soft(line, `${tag}: in view on opening`).toBeInViewport({ ratio: 1 })
  // no details tab was tapped: the card opened on its first
  await expect.soft(p.getByTestId('card-contract'), `${tag}: the Contract tab`).toHaveCount(0)
  return Number(await value.getAttribute('data-k'))
}

test.describe('the player card shows the market value under the name, on the phone and the MatePad', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p)
  })
  test.afterAll(async () => { await p.context().close() })
  test.beforeEach(() => { test.fail(RED, 'red on main\'s code') })

  test('UI-407: on opening the card of the user\'s clone, of another club\'s clone and of a free agent the market value is in view under the name with no tab tapped, at the phone and the MatePad in landscape and in portrait, and equals the value on its Market › Search row', async () => {
    test.setTimeout(300_000)
    for (const s of SIZES) {
      await resize(p, s.size)
      await openOwnSquad(p)
      await openCard(p, lineupCards(p).first())
      expect.soft(await expectValueInView(p, `${s.tag}, the user's clone`)).toBeGreaterThan(0)
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/own-${s.tag}.png` })
      await closeCard(p)
      await openSearch(p)
      const club = p.getByTestId('market-list').locator('.dt-row:has([data-testid="row-club"]) [data-testid^="row-clone-"]').first()
      const clubValue = Number(await club.getAttribute('data-value'))
      await openCard(p, club)
      expect.soft(await expectValueInView(p, `${s.tag}, another club's clone`), `${s.tag}: another club's clone against his row`).toBe(clubValue)
      await closeCard(p)
      await openSearch(p, { free: true })
      const free = p.getByTestId('market-list').locator('[data-testid^="row-clone-"]').first()
      const freeValue = Number(await free.getAttribute('data-value'))
      await openCard(p, free)
      await expect(p.getByTestId('card-sub')).toContainText('free agent')
      expect.soft(await expectValueInView(p, `${s.tag}, a free agent`), `${s.tag}: the free agent against his row`).toBe(freeValue)
      await closeCard(p)
      await openSearch(p)
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-408: an academy clone\'s card shows no market value; a listed clone\'s shows a For sale line under the value\'s line, at the phone and the MatePad in landscape and in portrait', async () => {
    test.setTimeout(300_000)
    for (const s of SIZES) {
      await resize(p, s.size)
      await openOwnSquad(p)
      const academy = p.locator('[data-testid="lineup-list"] li[data-section="academy"] [data-testid^="open-card-"]').first()
      await openCard(p, academy)
      await expect(p.getByTestId('card-sub')).toBeVisible()
      await expect.soft(p.getByTestId('card-value-line'), `${s.tag}: an academy clone's value`).toHaveCount(0)
      await expect.soft(p.getByTestId('card-value'), `${s.tag}: an academy clone's value`).toHaveCount(0)
      await closeCard(p)
      await openSearch(p, { listed: true })
      await openCard(p, p.getByTestId('market-list').locator('[data-testid^="row-clone-"]').first())
      await expectValueInView(p, `${s.tag}, a listed clone`)
      const mark = p.getByTestId('card-listed')
      await expect.soft(mark, `${s.tag}: the For sale mark on its own line`).toBeVisible({ timeout: 5_000 })
      await expect.soft(mark, `${s.tag}: the For sale mark`).toHaveText(en['squad.listed'])
      await expect.soft(p.getByTestId('card-listed'), `${s.tag}: For sale said once`).toHaveCount(1)
      await expect.soft(p.getByTestId('card-value-line').getByTestId('card-listed'), `${s.tag}: no mark on the value's line`).toHaveCount(0)
      const [line, tag] = await mark.isVisible() ? [await p.getByTestId('card-value-line').boundingBox(), await mark.boundingBox()] : [null, null]
      if (line && tag) {
        expect.soft(tag.y, `${s.tag}: the mark under the value's line`).toBeGreaterThanOrEqual(line.y + line.height - 1)
      }
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/listed-${s.tag}.png` })
      await closeCard(p)
      await openSearch(p)
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-409: the Contract tab shows the wage and the contract\'s last season and no market value, at the phone and the MatePad in landscape', async () => {
    test.setTimeout(300_000)
    for (const s of SIZES.filter((x) => x.tag !== 'portrait')) {
      await resize(p, s.size)
      await openOwnSquad(p)
      await openCard(p, lineupCards(p).first())
      await p.getByTestId('tab-contract').tap()
      const tab = p.getByTestId('card-contract')
      await expect(tab).toBeVisible()
      await expect.soft(tab.getByTestId('card-wage'), `${s.tag}: the wage`).toBeVisible({ timeout: 5_000 })
      await expect.soft(tab.getByTestId('card-until'), `${s.tag}: the last season`).toHaveText(new RegExp(`^(30 )?${en['month.5']} \\d{4} · (season \\d+|expiring)$`))
      await expect.soft(tab.getByTestId('card-value'), `${s.tag}: a value in the tab`).toHaveCount(0)
      await expect.soft(tab, `${s.tag}: "Market value" in the tab`).not.toContainText(en['card.value'])
      await expect.soft(p.getByTestId('card-value'), `${s.tag}: the value said once`).toHaveCount(1, { timeout: 5_000 })
      await closeCard(p)
    }
    await resize(p, PHONE.viewport)
  })
})
