// Market › Search finds a clone by name (specs UI-416…UI-418). One career on seed e2e-1 on an Android phone (360×780, DPR 3,
// touch) reaches Home after the draft, in the summer window; UI-416 reads Market › Search at the phone and the MatePad in landscape
// (1200×673) and in portrait (789×1084), the page resized on the same career; UI-417 flips the Legends/Clones switch; UI-418 types
// a name nothing matches and resets. Each clone living has its own DNA code (WM-150), so a clone's code and generation ("oct-1")
// name him alone. `G17T_RED=1` marks every row as expected to fail, for the run on main's code. `G17T_SHOTS=<folder>` saves the
// narrowed search as `name-<size>.png` and the empty line as `none-phone.png` there.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { closeFilters, flipNames, openFilters, toHome } from './flow.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const SEED = 'e2e-1'
const RED = process.env.G17T_RED === '1'
const SHOTS = process.env.G17T_SHOTS
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const
/** The Name field's comparison, written again here: accents and case dropped. */
const key = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

const list = (p: Page) => p.getByTestId('market-list')
const count = async (p: Page) => Number(await p.getByTestId('market-count').getAttribute('data-count'))
/** The names of the rows drawn, as shown. */
const shownNames = (p: Page) => list(p).locator('[data-testid="row-name"]').allTextContents()
/** Search with its rows drawn and its count read at the career's version. */
async function openSearch(p: Page): Promise<void> {
  if (!(await p.getByTestId('market-search').isVisible())) {
    await p.getByTestId('tab-market').tap()
    await p.getByTestId('tab-market-search').tap()
  }
  await expect(p.getByTestId('market-search')).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
  await expect(list(p).locator('[data-testid^="row-clone-"]').first()).toBeVisible({ timeout: 30_000 })
}
/** The Name field, cleared and then filled as typed. */
async function typeName(p: Page, text: string): Promise<void> {
  const field = p.getByTestId('input-market-name')
  await field.fill('', { timeout: 10_000 })
  await field.pressSequentially(text)
}

test.describe('Market › Search finds a clone by name, on the phone and the MatePad', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  let all = 0
  /** A clone on Search's first rows: his id, role and the names he shows in each mode. */
  let target: { id: number; role: string; clone: string; legend: string; code: string }
  /** A clone on the first rows whose clone's name carries an accent. */
  let accented: { id: number; name: string } | null = null
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await toHome(p, SEED)
    await openSearch(p)
    all = await count(p)
    const rows = list(p).locator('[data-testid^="row-clone-"]')
    const first = rows.first()
    const clone = (await first.getByTestId('row-name').textContent())!.trim()
    for (const [i, name] of (await shownNames(p)).entries()) {
      if (key(name) !== name.toLowerCase()) {
        accented = { id: Number((await rows.nth(i).getAttribute('data-testid'))!.replace('row-clone-', '')), name: name.trim() }
        break
      }
    }
    const id = Number((await first.getAttribute('data-testid'))!.replace('row-clone-', ''))
    const role = (await first.getAttribute('data-role'))!
    await flipNames(p)
    const legend = (await p.getByTestId(`row-clone-${id}`).getByTestId('row-name').textContent())!.trim()
    await flipNames(p)
    await expect(p.getByTestId(`row-clone-${id}`).getByTestId('row-name')).toHaveText(clone)
    target = { id, role, clone, legend, code: clone.split(' ').pop()! }
  })
  test.afterAll(async () => { await p.context().close() })
  test.beforeEach(() => { test.fail(RED, 'red on main\'s code') })

  test('UI-416: a part of a clone\'s name, in either case and without its accents, leaves only the clones whose shown name holds it, under the role chip set, and the count line counts them, at the phone and the MatePad in landscape and in portrait', async () => {
    test.setTimeout(180_000)
    expect(all, 'Search\'s rows').toBeGreaterThan(100)
    for (const s of SIZES) {
      await resize(p, s.size)
      await openSearch(p)
      // his code and generation, in lower case: him alone
      await typeName(p, target.code.toLowerCase())
      await expect(p.getByTestId('market-count'), `${s.tag}: the count`).toHaveAttribute('data-count', '1', { timeout: 10_000 })
      await expect(list(p).locator('[data-testid^="row-clone-"]')).toHaveCount(1)
      await expect(p.getByTestId(`row-clone-${target.id}`)).toBeVisible()
      await expect(p.getByTestId('market-count')).toContainText(en['squad.count.one'].replace('{count}', '1'))
      // in upper case, under his role's chip: him; under another role's chip: none
      await typeName(p, target.code.toUpperCase())
      await p.getByTestId(`btn-market-role-${target.role}`).tap()
      await expect(p.getByTestId('market-count')).toHaveAttribute('data-count', '1')
      await expect(p.getByTestId(`row-clone-${target.id}`)).toBeVisible()
      await p.getByTestId(`btn-market-role-${target.role === 'P' ? 'F' : 'P'}`).tap()
      await expect(p.getByTestId('market-count')).toHaveAttribute('data-count', '0')
      await p.getByTestId('btn-market-role-all').tap()
      await expect(p.getByTestId('market-count')).toHaveAttribute('data-count', '1')
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/name-${s.tag}.png` })
      // an accented first name typed without its accents: every row left holds it, the accented clone among them
      if (accented) {
        const bare = key(accented.name.split(' ')[0])
        await typeName(p, bare)
        await expect(p.getByTestId(`row-clone-${accented.id}`), `${s.tag}: "${bare}" finds ${accented.name}`).toBeVisible({ timeout: 10_000 })
        const names = await shownNames(p)
        expect(names.length).toBeGreaterThan(0)
        for (const n of names) expect(key(n), `${s.tag}: "${n}" holds "${bare}"`).toContain(bare)
        expect(await count(p)).toBeGreaterThanOrEqual(names.length)
        expect(await count(p)).toBeLessThan(all)
      }
      await typeName(p, '')
      await expect(p.getByTestId('market-count')).toHaveAttribute('data-count', String(all))
    }
    await resize(p, PHONE.viewport)
    expect(accented, 'a clone with an accent on Search\'s first rows').not.toBeNull()
  })

  test('UI-417: after the Legends/Clones switch the field matches the names the switch shows: his clone\'s name no longer finds him, a part of his legend\'s name does, and back', async () => {
    test.setTimeout(120_000)
    expect(target.legend, 'his legend\'s name differs from his clone\'s').not.toBe(target.clone)
    await openSearch(p)
    await typeName(p, target.code.toLowerCase())
    await expect(p.getByTestId('market-count')).toHaveAttribute('data-count', '1', { timeout: 10_000 })
    await flipNames(p)
    await expect(p.getByTestId('market-count'), 'the clone\'s code under Legends').toHaveAttribute('data-count', '0')
    // the legend's surname, without its accents and in lower case
    const part = key(target.legend.replace(/\s*’\d\d$/, '')).split(' ').pop()!
    await typeName(p, part)
    await expect(p.getByTestId(`row-clone-${target.id}`), `"${part}" finds ${target.legend}`).toBeVisible({ timeout: 10_000 })
    for (const n of await shownNames(p)) expect(key(n), `"${n}" holds "${part}"`).toContain(part)
    await flipNames(p)
    await typeName(p, target.code.toLowerCase())
    await expect(p.getByTestId('market-count'), 'back under Clones').toHaveAttribute('data-count', '1')
    await typeName(p, '')
  })

  test('UI-418: a name nothing matches shows the line that says so with Reset beside it; Reset clears the name and every filter and brings back every row; the panel\'s Reset clears the name too', async () => {
    test.setTimeout(120_000)
    await openSearch(p)
    await p.getByTestId('btn-market-role-M').tap()
    await expect.poll(() => count(p)).toBeLessThan(all)
    await typeName(p, 'qqzzxx')
    const none = p.getByTestId('market-none')
    await expect(none).toBeVisible({ timeout: 10_000 })
    await expect(none).toContainText(en['market.none'])
    await expect(p.getByTestId('market-count')).toHaveAttribute('data-count', '0')
    await expect(list(p).locator('[data-testid^="row-clone-"]')).toHaveCount(0)
    if (SHOTS) { await none.scrollIntoViewIfNeeded(); await p.screenshot({ path: `${SHOTS}/none-phone.png` }) }
    await none.getByTestId('btn-market-reset-all').tap()
    await expect(p.getByTestId('input-market-name')).toHaveValue('')
    await expect(p.getByTestId('btn-market-role-all')).toHaveAttribute('aria-pressed', 'true')
    await expect(p.getByTestId('market-count')).toHaveAttribute('data-count', String(all), { timeout: 30_000 })
    await expect(none).toHaveCount(0)
    // a filter of the panel and a name, then the panel's Reset: both cleared
    await openFilters(p, 'market')
    await p.getByTestId('check-market-listed').check()
    await expect.poll(() => count(p)).toBeLessThan(all)
    // the sheet blocks the Name field, so close it before typing, then open it for Reset
    await closeFilters(p, 'market')
    await typeName(p, target.code.toLowerCase())
    await openFilters(p, 'market')
    await p.getByTestId('btn-market-filters-reset').tap()
    await expect(p.getByTestId('input-market-name')).toHaveValue('')
    await expect(p.getByTestId('check-market-listed')).not.toBeChecked()
    await closeFilters(p, 'market')
    await expect(p.getByTestId('market-count')).toHaveAttribute('data-count', String(all), { timeout: 30_000 })
  })
})
