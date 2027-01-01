// UI-3480: a screen reader says every position by its full name, while the screen still shows its code. One career on seed e2e-1
// at the phone (360×780) and the MatePad in landscape (1200×673): a starter row, his pitch slot and his card. `G441_SHOTS=<folder>`
// saves `squad-phone.png`, `squad-landscape.png`, `card-phone.png` and `card-landscape.png`.
import fs from 'node:fs'

import { expect, test, type Page } from '@playwright/test'

import { FORMATION_IDS } from '@football-reborn/engine'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { homeOnSeed, openOwnSquad } from './flow.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const SEED = 'e2e-1'
const SHOTS = process.env.G441_SHOTS
const SIZES = [
  { tag: 'phone', size: PHONE.viewport },
  { tag: 'landscape', size: MATEPAD_LANDSCAPE.viewport },
] as const

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The visible code of a position element, under its aria-hidden span. */
const visibleCode = (loc: ReturnType<Page['locator']>): Promise<string> => loc.locator('[aria-hidden="true"]').first().innerText().then((s) => s.trim())

test('UI-3480: a starter row, his pitch slot and his card are named by the full position name, not its code alone, and the code stays on screen', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  const ctx = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await ctx.newPage()
  try {
    await homeOnSeed(page, SEED)
    await openOwnSquad(page)
    const row = page.locator('[data-section="starter"] [data-testid^="pick-"]').first()
    const id = (await row.getAttribute('data-clone'))!
    const code = await visibleCode(row.locator('.pick-place'))
    const full = en[`position-name.${code as 'GK'}`]
    expect(full, `${code} has a full position name`).toBeTruthy()
    expect(full.length).toBeGreaterThan(code.length)
    await expect(row, 'the starter row names his full position').toHaveAccessibleName(new RegExp(escape(full)))
    expect(await row.getAttribute('aria-label'), 'the row is not named by the code alone').not.toBe(code)

    const main = (await row.getAttribute('data-main'))!
    const mainFull = en[`position-name.${main as 'GK'}`]
    const slot = page.locator(`.lineup-pitch .pitch-slot[data-clone="${id}"]`)
    await expect(slot, 'the pitch slot names his full position').toHaveAccessibleName(new RegExp(escape(full)))

    for (const { tag, size } of SIZES) {
      await resize(page, size)
      await page.waitForTimeout(300)
      if (SHOTS) {
        fs.mkdirSync(SHOTS, { recursive: true })
        await page.screenshot({ path: `${SHOTS}/squad-${tag}.png` })
      }
      await page.getByTestId(`open-card-${id}`).tap()
      const card = page.getByTestId('dialog-card')
      await expect(card).toBeVisible()
      await expect(card).toHaveAttribute('data-current', 'true', { timeout: 60_000 })
      const sub = card.getByTestId('card-sub')
      await expect(sub.locator('[aria-hidden="true"]').first(), 'the card still shows the code').toContainText(main)
      await expect(sub.locator('.sr-only'), 'the card names the full position to a reader').toContainText(mainFull)
      expect(await sub.ariaSnapshot(), 'the card\'s line is read by its full position name').toContain(mainFull)
      if (SHOTS) {
        await page.waitForTimeout(300)
        await page.screenshot({ path: `${SHOTS}/card-${tag}.png` })
      }
      await card.getByTestId('btn-card-close').tap()
      await expect(card).toHaveCount(0)
    }

    await page.getByTestId('tab-market').tap()
    await expect(page.getByTestId('screen-market')).toBeVisible()
    for (const r of ['P', 'D', 'M', 'F'] as const) {
      await expect(page.getByTestId(`btn-market-role-${r}`), `the ${r} chip is named in full`).toHaveAccessibleName(en[`role.${r}`])
      expect(await visibleCode(page.getByTestId(`btn-market-role-${r}`)), 'the chip still shows its code').toMatch(new RegExp(`^${en[`squad.role.${r}`]}$`, 'i'))
    }
  } finally {
    await ctx.close()
  }
})

test('UI-3481: the pitch of Tactics is read from the goalkeeper forward, each line from left to right, in every formation', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  const ctx = await newChosenContext(browser, { ...PHONE, baseURL })
  const page = await ctx.newPage()
  try {
    await homeOnSeed(page, SEED)
    await page.getByTestId('tab-tactics').tap()
    const pitch = page.getByTestId('tactics').getByTestId('pitch')
    await expect(pitch).toBeVisible()
    const select = page.getByTestId('select-formation')
    const formations = [
      ...await page.locator('[data-testid^="btn-formation-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-formation')!)),
      ...await select.locator('option').evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value).filter(Boolean)),
    ]
    expect(new Set(formations).size, 'every formation is offered').toBe(FORMATION_IDS.length)
    for (const f of formations) {
      const key = page.getByTestId(`btn-formation-${f}`)
      if (await key.count() > 0) await key.tap()
      else await select.selectOption(f)
      await expect(pitch).toHaveAttribute('data-formation', f)
      const places = await pitch.locator('.pitch-slot').evaluateAll((els) => els.map((e) => {
        const r = e.getBoundingClientRect()
        return { id: e.getAttribute('data-slot')!, name: e.getAttribute('aria-label')!, x: r.x + r.width / 2, y: r.y + r.height / 2 }
      }))
      expect(places.map((p) => p.name), `${f}: each place is named in full`).toEqual(places.map((p) => en[`position-name.${p.id as 'GK'}`]))
      expect(places, f).toHaveLength(11)
      expect(places[0]!.id, `${f}: the goalkeeper first`).toBe('GK')
      for (let i = 1; i < 11; i++) {
        const [a, b] = [places[i - 1]!, places[i]!]
        expect(b.y < a.y - 1 || (Math.abs(b.y - a.y) <= 1 && b.x > a.x), `${f}: after ${a.id}, ${b.id} stands further forward, or to his right on the same line`).toBe(true)
      }
      expect(places.filter((p) => p.id.endsWith('FW')).every((p) => p.y < places[0]!.y), `${f}: the forwards stand beyond the goalkeeper`).toBe(true)
    }
  } finally {
    await ctx.close()
  }
})
