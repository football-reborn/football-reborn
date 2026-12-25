// The lineup's Unavailable section (specs UI-540, UI-541). UI-540 reads Squad's lineup on a career of seed e2e-4 with nobody
// injured or suspended, at the phone and the MatePad in landscape (1200×673) and in portrait (789×1084), the page resized on the
// same career. UI-541 resumes the prepared save of game/e2e/prepared-saves.ts, on the eve of an early matchday with an academy
// clone and one outside the academy injured and a third suspended for it, all three out of the eleven and the bench, and reads the
// lineup there at the three sizes. `G120_RED=1` marks UI-541 as expected to fail, for the run on main's code. `G120_SHOTS=<folder>`
// saves the page with the academy's head in the middle, nobody unavailable, as `none-<size>.png`, and with the Unavailable
// section's head in the middle as `unavailable-<size>.png` there.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, MATEPAD_PORTRAIT, PHONE } from './devices.ts'
import { homeOnSeed, openOwnSquad, resumeSave } from './flow.ts'
import { unavailableSave } from './prepared-saves.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const SEED = 'e2e-4'
const RED = process.env.G120_RED === '1'
const SHOTS = process.env.G120_SHOTS
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
  { tag: 'portrait', size: MATEPAD_PORTRAIT.viewport },
] as const

/** The lineup's sections in the page's order, the clones joining left out. */
const sectionsShown = (p: Page) => p.getByTestId('lineup-list').locator('section[data-testid^="section-"]:not([data-testid="section-arrivals"])')
  .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.replace('section-', '')))
/** The clones of one section, in its order. */
const clonesOf = (p: Page, section: string) => p.locator(`[data-testid="lineup-list"] li[data-section="${section}"] [data-testid^="pick-"]`)
  .evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-clone'))))
/** The rows of the stands and the academy that carry an injury or a red card. */
const outInStandsOrAcademy = (p: Page) => p.locator('[data-testid="lineup-list"] li[data-section="stands"], [data-testid="lineup-list"] li[data-section="academy"]')
  .filter({ has: p.locator('[data-testid="injury-tag"], [data-testid="suspended-tag"]') }).count()

/** The page scrolled so that a section's head is in the middle of the viewport, the section before it above. */
async function atCentre(p: Page, section: string): Promise<void> {
  await p.getByTestId(`section-${section}`).locator('.pick-head').evaluate((e) => e.scrollIntoView({ block: 'center' }))
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
}

test.describe('the lineup lists the unavailable clones in a section of their own, before the academy, on the phone and the MatePad', () => {
  test.describe.configure({ mode: 'serial' })
  let p: Page
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    p = await context.newPage()
    await homeOnSeed(p, SEED)
  })
  test.afterAll(async () => { await p.context().close() })

  test('UI-540: with nobody injured or suspended the lineup shows Starters, Bench, Stands and Academy, and no Unavailable section, at the phone and the MatePad in landscape and in portrait', async () => {
    for (const s of SIZES) {
      await resize(p, s.size)
      await openOwnSquad(p)
      await expect(p.locator('[data-testid="lineup-list"] [data-testid="injury-tag"], [data-testid="lineup-list"] [data-testid="suspended-tag"]'), `${s.tag}: nobody out`).toHaveCount(0)
      expect(await sectionsShown(p), `${s.tag}: the sections`).toEqual(['starter', 'bench', 'stands', 'academy'])
      await expect(p.getByTestId('section-unavailable')).toHaveCount(0)
      if (SHOTS) { await atCentre(p, 'academy'); await p.screenshot({ path: `${SHOTS}/none-${s.tag}.png` }) }
    }
    await resize(p, PHONE.viewport)
  })

  test('UI-541: an injured academy clone, an injured clone and a suspended one out of the eleven and the bench are listed under Unavailable, between the stands and the academy, and in neither; their rows select nothing; its head orders it with the stands and the academy, at the phone and the MatePad in landscape and in portrait', async ({ browser }) => {
    test.fail(RED, 'red on main\'s code')
    test.setTimeout(900_000)
    const un = await unavailableSave()
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    const old = p
    p = await context.newPage()
    await old.context().close()
    await resumeSave(p, un)
    await expect(p.getByTestId('home-phase')).toContainText(`Matchday ${un.matchday}`)
    const kid = p.getByTestId(`pick-${un.kid}`)
    const out = [...un.injured, ...un.suspended].sort((a, b) => a - b)
    for (const s of SIZES) {
      await resize(p, s.size)
      await openOwnSquad(p)
      expect(await sectionsShown(p), `${s.tag}: the sections`).toEqual(['starter', 'bench', 'stands', 'unavailable', 'academy'])
      await expect(p.getByTestId('section-unavailable').locator('.pick-head')).toHaveText(new RegExp(`^${en['lineup.section.unavailable']}\\s*${out.length}$`))
      expect([...await clonesOf(p, 'unavailable')].sort((a, b) => a - b), `${s.tag}: the Unavailable section's clones`).toEqual(out)
      expect(await outInStandsOrAcademy(p), `${s.tag}: injured or suspended rows in the stands or the academy`).toBe(0)
      // the academy clone with his injury and his Academy mark; the other injured with an injury; the suspended with the red card
      await expect.soft(kid.getByTestId('injury-tag'), `${s.tag}: the academy clone's injury`).toBeVisible()
      await expect.soft(kid.getByTestId('academy-tag'), `${s.tag}: the academy clone's Academy mark`).toHaveText(en['squad.academy'])
      for (const id of un.injured) {
        await expect.soft(p.getByTestId(`pick-${id}`).getByTestId('injury-tag'), `${s.tag}: ${id}'s injury`).toBeVisible()
        await expect.soft(p.getByTestId(`pick-${id}`), `${s.tag}: ${id} cannot be selected`).toBeDisabled()
      }
      for (const id of un.suspended) {
        await expect.soft(p.getByTestId(`pick-${id}`).getByTestId('suspended-tag'), `${s.tag}: ${id}'s red card`).toBeVisible()
        await expect.soft(p.getByTestId(`pick-${id}`), `${s.tag}: ${id} refused`).toHaveAttribute('aria-disabled', 'true')
      }
      if (SHOTS) { await atCentre(p, 'unavailable'); await p.screenshot({ path: `${SHOTS}/unavailable-${s.tag}.png` }) }
    }
    await resize(p, PHONE.viewport)
    // a tap on the suspended clone selects nothing and says why, as in the stands before
    const sus = p.getByTestId(`pick-${un.suspended[0]}`)
    await sus.tap({ force: true })
    await expect(sus).toHaveAttribute('aria-pressed', 'false')
    await expect(p.getByTestId('swap-hint')).toHaveAttribute('data-refused', 'true')
    // the head's keys order the three alike: age on the stands' head orders the Unavailable section by age, then back on position
    await p.getByTestId('lineup-head-stands').getByTestId('sort-age').tap()
    await expect(p.getByTestId('section-unavailable').locator('ul')).toHaveAttribute('data-sort', 'age')
    const ages = (await p.getByTestId('section-unavailable').locator('[data-testid="row-age"]').allInnerTexts()).map(Number)
    expect(ages, 'the Unavailable section by age').toEqual([...ages].sort((a, b) => a - b))
    await p.getByTestId('lineup-head-unavailable').getByTestId('sort-position').tap()
    await expect(p.getByTestId('section-stands').locator('ul')).toHaveAttribute('data-sort', 'position')
  })
})
