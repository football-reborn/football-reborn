// The squad's familiarity with the formation on Tactics (specs/game-ui-familiarity.tsv UI-740, UI-741; WM-254). One career on seed
// e2e-1 at the phone size (360×780, DPR 3) reaches Home at New Career, where the user's club knows its manager's preferred
// formation at 128 (50%) and each other he knows at 102 (40%), and every other formation at 77 (30%). The bar stands under the
// formation's keys across the column, follows each key tapped, keeps the saved formation's value when Tactics is opened again, and
// rises once the summer's friendlies are played in a formation. `FR_SHOTS=<folder>` copies the screenshots there.
import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { coachKnowing } from './coaches.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { homeOnSeed, simulateToMatchday } from './flow.ts'
import { newChosenContext } from './context.ts'

const SEED = 'e2e-1'

let page: Page

/** A screenshot of the viewport, kept with the test's output and copied to FR_SHOTS when it is set; also at the MatePad in landscape. */
async function shot(p: Page, info: TestInfo, name: string): Promise<void> {
  const save = async (tag: string) => {
    await p.getByTestId('familiarity').scrollIntoViewIfNeeded()
    const file = info.outputPath(`${name}-${tag}.png`)
    await p.screenshot({ path: file })
    const dir = process.env.FR_SHOTS
    if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}-${tag}.png`)) }
  }
  await save('phone')
  await p.setViewportSize(MATEPAD_LANDSCAPE.viewport)
  await expectAcross(p)
  await save('matepad-landscape')
  await p.setViewportSize(PHONE.viewport)
}

async function openTactics(p: Page) {
  if (!(await p.getByTestId('screen-tactics').isVisible())) await p.getByTestId('tab-tactics').tap()
  await expect(p.getByTestId('tactics')).toHaveAttribute('data-ready', 'true')
}

/** The bar stands under the formation's select and spans the formation column's width. */
async function expectAcross(p: Page) {
  const bar = await p.getByTestId('familiarity').locator('.progress').boundingBox()
  const column = await p.getByTestId('formations').boundingBox()
  const select = await p.getByTestId('formations-other').boundingBox()
  expect(bar && column && select).toBeTruthy()
  expect(Math.abs(bar!.width - column!.width)).toBeLessThanOrEqual(1)
  expect(bar!.y).toBeGreaterThanOrEqual(select!.y + select!.height)
}

/** The bar reads `percent` on `formation`. */
async function expectBar(p: Page, formation: string, percent: number) {
  const bar = p.getByTestId('familiarity')
  await expect(bar).toHaveAttribute('data-formation', formation)
  await expect(bar).toHaveAttribute('data-percent', String(percent))
  await expect(p.getByTestId('familiarity-value')).toHaveText(`${percent}%`)
  await expect(bar.getByRole('meter')).toHaveAttribute('aria-valuenow', String(percent))
  await expect(bar.locator('.progress > div')).toHaveAttribute('style', `width: ${percent}%;`)
}

const keyOf = async (p: Page, group: 'preferred' | 'known'): Promise<string | null> => {
  const key = p.getByTestId(`formations-${group}`).locator('[data-testid^="btn-formation-"]').first()
  return (await key.count()) ? key.getAttribute('data-formation') : null
}
const othersOf = (p: Page) => p.getByTestId('select-formation').locator('option').evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value).filter(Boolean))

let unknown = ''

test.describe('the squad\'s familiarity on Tactics, on one career', () => {
  test.describe.configure({ mode: 'serial' })
  test.beforeAll(async ({ browser }) => {
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    page = await context.newPage()
    // the first coach now knows one formation only; UI-740 and UI-741 need a preferred and another known one
    await homeOnSeed(page, SEED, coachKnowing(SEED, (f) => f.length >= 2))
  })
  test.afterAll(async () => { await page.context().close() })

  test('UI-740: under the formation\'s keys a bar across the column shows the squad\'s familiarity with the formation shown, 50% on the manager\'s preferred, 40% on another he knows and 30% on one he does not at New Career, with no word of the manager, at the phone and the MatePad in landscape', async ({}, info) => {
    await openTactics(page)
    const preferred = await keyOf(page, 'preferred'), known = await keyOf(page, 'known')
    expect(preferred, 'the manager has a preferred formation').toBeTruthy()
    expect(known, 'the manager knows another formation').toBeTruthy()
    await page.getByTestId(`btn-formation-${preferred}`).tap()
    await expectBar(page, preferred!, 50)
    await expectAcross(page)
    await expect(page.getByTestId('familiarity')).not.toContainText(/manager|coach/i)
    await expect(page.getByTestId('familiarity')).toContainText(`Squad's familiarity with ${preferred}`)
    await shot(page, info, 'tactics-familiarity-preferred')
    await page.getByTestId(`btn-formation-${known}`).tap()
    await expectBar(page, known!, 40)
    await shot(page, info, 'tactics-familiarity-known')
    unknown = (await othersOf(page))[0]
    await page.getByTestId('select-formation').selectOption(unknown)
    await expectBar(page, unknown, 30)
    await shot(page, info, 'tactics-familiarity-unknown')
  })

  test('UI-741: the bar follows each key tapped and the formation saved: Squad opened and Tactics again show the saved one\'s; after the summer\'s friendlies played in a formation the manager does not know, its bar reads more than 30%', async () => {
    await openTactics(page)
    const preferred = (await keyOf(page, 'preferred'))!, known = (await keyOf(page, 'known'))!
    for (const [f, percent] of [[known, 40], [preferred, 50], [known, 40]] as const) {
      await page.getByTestId(`btn-formation-${f}`).tap()
      await expect(page.getByTestId(`btn-formation-${f}`)).toHaveAttribute('aria-pressed', 'true')
      await expectBar(page, f, percent)
    }
    await page.getByTestId('select-formation').selectOption(unknown)
    await expectBar(page, unknown, 30)
    await page.getByTestId('tab-squad').tap()
    await expect(page.getByTestId('pitch')).toHaveAttribute('data-formation', unknown)
    await openTactics(page)
    await expectBar(page, unknown, 30)
    // the saved formation picked again right after another key, before the engine answers the key: the pick is the one kept
    await page.getByTestId(`btn-formation-${known}`).tap()
    await page.getByTestId('select-formation').selectOption(unknown)
    await expect(page.getByTestId('tactics')).toHaveAttribute('data-busy', 'false')
    await expectBar(page, unknown, 30)
    await expect(page.getByTestId('pitch')).toHaveAttribute('data-formation', unknown)
    await simulateToMatchday(page, 1, { tactics: false })   // the user's formation is played, not the manager's
    await openTactics(page)
    await expect(page.getByTestId('familiarity')).toHaveAttribute('data-formation', unknown)
    expect(Number(await page.getByTestId('familiarity').getAttribute('data-percent'))).toBeGreaterThan(30)
  })
})
