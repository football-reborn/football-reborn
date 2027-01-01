// UI-674…UI-676: a row of keys over the youth draft's prospects, All and the four roles, each with its count, lists one role at a
// time; the table keeps its sort, the choice stays while the board is left and opened again, and Auto-pick still drafts from every
// role. season-saves.ts plays a career of seed e2e-1 through season 1 to its youth draft, the user's club on the clock, and saves
// it as the game does; the spec places the save on the device of an Android phone (360×780, DPR 3, touch), resumes it from Start
// and opens the board from the Home, at the phone and the MatePad in landscape (1200×673), the page resized on the same career.
// `G146_RED=1` marks the rows as expected to fail, for the run on main's code. `G146_SHOTS=<folder>` saves the board as
// `youth-roles-<phone|landscape>.png` there, All and then Defenders.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { bootReady } from './flow.ts'
import { place, seasonSaves, type DraftSave, type Prospect } from './season-saves.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const RED = process.env.G146_RED === '1'
const SHOTS = process.env.G146_SHOTS
const KEYS = ['all', 'P', 'D', 'M', 'F'] as const
const SIZES = [
  { tag: 'phone', size: PHONE.viewport, label: { P: en['squad.role.P'], D: en['squad.role.D'], M: en['squad.role.M'], F: en['squad.role.F'] } },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport, label: { P: en['role.P'], D: en['role.D'], M: en['role.M'], F: en['role.F'] } },
] as const

const countOf = (ps: readonly Prospect[], key: (typeof KEYS)[number]) => (key === 'all' ? ps.length : ps.filter((x) => x.role === key).length)

/** The board's rows, every page of the table drawn: each row's clone id and role, in order. */
async function boardRows(p: Page): Promise<Prospect[]> {
  const more = p.getByTestId('btn-draft-more')
  while (await more.isVisible()) await more.tap()
  const count = Number(await p.getByTestId('draft-count').getAttribute('data-count'))
  const rows = p.locator('[data-testid="draft-rows"] > [data-testid^="row-clone-"]')
  await expect(rows).toHaveCount(count)
  return rows.evaluateAll((els) => els.map((e) => ({ cloneId: Number(e.getAttribute('data-testid')!.replace('row-clone-', '')), role: e.getAttribute('data-role') as Prospect['role'] })))
}
/** Each key's count and whether it is on, in the keys' order. */
const keyStates = (p: Page) => p.getByTestId('youth-roles').locator('button').evaluateAll((bs) => bs.map((b) => ({
  id: b.getAttribute('data-testid'), count: Number(b.getAttribute('data-count')), on: b.getAttribute('aria-pressed') === 'true',
})))
/** Polled: the board opened again draws its keys a moment after its screen shows (fr-ci run 49208015090). */
const expectKeys = async (p: Page, ps: readonly Prospect[], on: (typeof KEYS)[number], tag: string) =>
  expect.poll(() => keyStates(p), { message: `${tag}: the keys, their counts and the one on` }).toEqual(KEYS.map((k) => ({ id: `btn-youth-role-${k}`, count: countOf(ps, k), on: k === on })))
const ids = (ps: readonly Prospect[]) => ps.map((x) => x.cloneId)
/** The board scrolled back to its top, where the keys are. */
const toTop = (p: Page) => p.evaluate(() => window.scrollTo(0, 0))

test.describe('the youth draft\'s prospects listed one role at a time, on the phone and the MatePad', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let draft: DraftSave
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(900_000)
    draft = (await seasonSaves()).draft
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await p.goto('/')
    await bootReady(p)
    await place(p, draft)
    await p.reload()
    await bootReady(p)
    await p.getByTestId(`btn-resume-${draft.careerId}`).tap()
    await expect(p.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
    await expect(p.locator('[data-testid="decision"][data-kind="youth-pick"]')).toBeVisible({ timeout: 60_000 })
    await p.getByTestId('btn-open-youth-draft').tap()
    await expect(p.getByTestId('screen-youth-draft')).toBeVisible()
    await expect(p.getByTestId('youth-clock')).toHaveAttribute('data-own', 'true')
  })
  test.afterAll(async () => { await p.context().close() })
  test.beforeEach(() => { test.fail(RED, 'red on main\'s code') })

  test('UI-674: five keys over the prospects, All on at the start, each with its count; the roles by their code on the phone and in full on the MatePad, every key inside the screen', async () => {
    test.setTimeout(300_000)
    for (const s of SIZES) {
      await resize(p, s.size)
      await expectKeys(p, draft.prospects, 'all', s.tag)
      for (const r of ['P', 'D', 'M', 'F'] as const) {
        const key = p.getByTestId(`btn-youth-role-${r}`), label = key.locator(s.tag === 'phone' ? '.role-short [aria-hidden="true"]' : '.role-long')
        await expect.soft(label, `${s.tag}: the ${r} key's label`).toBeVisible()
        await expect.soft(label, `${s.tag}: the ${r} key's label`).toHaveText(s.label[r])
        await expect.soft(key.locator('.text-muted'), `${s.tag}: the ${r} key's count`).toHaveText(String(countOf(draft.prospects, r)))
        await expect.soft(key, `${s.tag}: the ${r} key is named by its role in full`).toHaveAccessibleName(`${en[`role.${r}`]} ${countOf(draft.prospects, r)}`)
      }
      await expect.soft(p.getByTestId('btn-youth-role-all')).toHaveText(`${en['squad.role.all']} ${draft.prospects.length}`, { ignoreCase: true, useInnerText: true })
      const fit = await p.getByTestId('youth-roles').locator('button').evaluateAll((bs) => ({
        right: Math.max(...bs.map((b) => b.getBoundingClientRect().right)), width: document.documentElement.clientWidth, page: document.documentElement.scrollWidth,
        rows: new Set(bs.map((b) => Math.round(b.getBoundingClientRect().top))).size,
      }))
      expect.soft(fit.right, `${s.tag}: every key inside the screen`).toBeLessThanOrEqual(fit.width)
      expect.soft(fit.page, `${s.tag}: the page no wider than the screen`).toBeLessThanOrEqual(fit.width)
      expect.soft(fit.rows, `${s.tag}: the keys on one line`).toBe(1)
      await toTop(p)
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/youth-roles-${s.tag}.png` })
      expect.soft(ids(await boardRows(p)).sort((a, b) => a - b), `${s.tag}: All lists every prospect`).toEqual(ids(draft.prospects).sort((a, b) => a - b))
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-675: a key lists its role\'s prospects alone in the order the table is sorted by; the choice stays when the board is left and opened again; All lists every prospect again', async () => {
    test.setTimeout(300_000)
    await expect(p.getByTestId('youth-roles'), 'the role keys').toBeVisible()
    await toTop(p)
    // the table sorted by age, from the oldest
    await p.getByTestId('draft-head').getByTestId('sort-age').tap()
    const all = await boardRows(p)
    for (const r of ['P', 'D', 'M', 'F'] as const) {
      await p.getByTestId(`btn-youth-role-${r}`).tap()
      await expectKeys(p, draft.prospects, r, r)
      await expect(p.getByTestId('draft-count')).toHaveAttribute('data-count', String(countOf(draft.prospects, r)))
      expect.soft(await boardRows(p), `${r}: its prospects alone, in the table's order`).toEqual(all.filter((x) => x.role === r))
    }
    await p.getByTestId('btn-youth-role-D').tap()
    if (SHOTS) {
      for (const s of SIZES) {
        await resize(p, s.size)
        await toTop(p)
        await p.screenshot({ path: `${SHOTS}/youth-roles-${s.tag}-defenders.png` })
      }
      await resize(p, PHONE.viewport)
    }
    await p.getByTestId('btn-back').tap()
    await expect(p.getByTestId('screen-home')).toBeVisible()
    await p.getByTestId('btn-open-youth-draft').tap()
    await expect(p.getByTestId('screen-youth-draft')).toBeVisible()
    await expectKeys(p, draft.prospects, 'D', 'opened again')
    expect.soft((await boardRows(p)).every((x) => x.role === 'D'), 'opened again: the defenders alone').toBe(true)
    await p.getByTestId('btn-youth-role-all').tap()
    await expectKeys(p, draft.prospects, 'all', 'All again')
    expect(ids(await boardRows(p)).sort((a, b) => a - b), 'All again: every prospect').toEqual(ids(draft.prospects).sort((a, b) => a - b))
  })

  test('UI-676: with another role\'s key on, Auto-pick drafts the prospect the engine chooses from every role; the board then lists the prospects left at the user\'s next turn, the AI clubs\' picks gone, the counts with them, the key still on', async () => {
    test.setTimeout(300_000)
    await expect(p.getByTestId('youth-roles'), 'the role keys').toBeVisible()
    await toTop(p)
    const other = (['P', 'D', 'M', 'F'] as const).find((r) => r !== draft.autoPick.role && countOf(draft.prospects, r) > 0)!
    await p.getByTestId(`btn-youth-role-${other}`).tap()
    await expect(p.getByTestId(`row-clone-${draft.autoPick.cloneId}`), 'the engine\'s pick is not listed under the key on').toHaveCount(0)
    await p.getByTestId('btn-youth-auto').tap()
    await expect(p.getByTestId('youth-clock')).toContainText(`Round ${draft.nextRound},`, { timeout: 120_000 })
    await expect(p.getByTestId('youth-clock')).toHaveAttribute('data-own', 'true')
    expect(draft.prospects.length - draft.afterAuto.length, 'the AI clubs picked too').toBeGreaterThan(1)
    await expectKeys(p, draft.afterAuto, other, 'after Auto-pick')
    expect.soft(ids(await boardRows(p)).sort((a, b) => a - b), 'the key\'s prospects left').toEqual(ids(draft.afterAuto.filter((x) => x.role === other)).sort((a, b) => a - b))
    await p.getByTestId('btn-youth-role-all').tap()
    expect(ids(await boardRows(p)).sort((a, b) => a - b), 'every prospect left, the engine\'s pick among the gone').toEqual(ids(draft.afterAuto).sort((a, b) => a - b))
  })
})
