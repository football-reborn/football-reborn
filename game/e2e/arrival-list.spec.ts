// UI-679, WM-95, WM-97: the user may list a clone who joined his club this season, and a sale then leaves next summer. On an Android
// phone (360×780, DPR 3, touch), a career of seed e2e-1 signs the Market's first free agent at his demand on summer-window day 1; on
// day 3, when he answers, the new clone's card shows the For sale and For loan boxes enabled and unticked, the line that a sale
// leaves next summer, and no For sale mark, while a drafted clone's For sale box is enabled with no such line. `G147_RED=1` marks
// the row as expected to fail, for the run on main's code. `G147_SHOTS=<folder>` saves the card at the phone and at the MatePad in
// landscape as `arrival-list-phone.png` and `arrival-list-landscape.png` there.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { answerDecisions, closeFilters, homeAfter, nextWindowDay, openFilters, openOwnSquad, toHome } from './flow.ts'
import { newChosenContext } from './context.ts'
import { resize } from './layout.ts'

const SEED = 'e2e-1'
const RED = process.env.G147_RED === '1'
const SHOTS = process.env.G147_SHOTS

/** Home's Next window day, every reply walked away from first. */
async function nextDay(p: Page): Promise<void> {
  await p.getByTestId('tab-home').tap()
  await homeAfter(p, 60_000)
  await answerDecisions(p)
  const day = await p.getByTestId('home-phase').innerText()
  await nextWindowDay(p)
  await expect(p.getByTestId('home-phase')).not.toHaveText(day, { timeout: 60_000 })
}

/** The card of clone `id` from the user's Squad, read at the career's version. */
async function openCard(p: Page, id: number): Promise<void> {
  await openOwnSquad(p)
  await p.getByTestId(`open-card-${id}`).first().tap()
  await expect(p.getByTestId('dialog-card')).toHaveAttribute('data-current', 'true')
}

test.describe('The For sale box on the card of a clone who joined the user\'s club this season, on an Android phone at 360×780', () => {
  test.beforeEach(() => { test.fail(RED, 'red on main\'s code') })

  test('UI-679: the card of a free agent the user signed this season shows the For sale and For loan boxes enabled and unticked with the line that a sale leaves next summer, and no For sale mark; a drafted clone\'s For sale box is enabled with no such line', async ({ browser }) => {
    test.setTimeout(600_000)
    const context = await newChosenContext(browser, { ...PHONE, baseURL: process.env.GAME_URL ?? 'http://127.0.0.1:2101' })
    const p = await context.newPage()
    try {
      await toHome(p, SEED)
      const drafted = await openOwnSquad(p)
      // a clone drafted to the club: List for sale enabled, no reason line
      await openCard(p, drafted[0])
      await expect(p.getByTestId('btn-card-list')).toBeEnabled()
      await expect(p.getByTestId('card-list-blocked')).toHaveCount(0)
      await p.getByTestId('btn-card-close').tap()
      // the Market's first free agent signed at his demand on day 1
      await p.getByTestId('tab-market').tap()
      await expect(p.getByTestId('screen-market')).toBeVisible()
      const count = p.getByTestId('market-count'), before = await count.getAttribute('data-count')
      await openFilters(p, 'market')
      await p.getByTestId('check-market-free').tap()
      await expect(count).not.toHaveAttribute('data-count', before!)
      await closeFilters(p, 'market')
      const row = p.locator('[data-testid="market-list"] [data-testid^="row-clone-"]').first()
      await expect(row).toBeVisible()
      const id = Number((await row.getAttribute('data-testid'))!.replace('row-clone-', ''))
      await row.tap()
      await p.getByTestId('btn-card-sign').tap()
      await expect(p.getByTestId('terms-sheet')).toBeVisible()
      await p.getByTestId('btn-terms-offer').tap()
      await expect(p.getByTestId('terms-sheet')).toHaveCount(0)
      await p.getByTestId('btn-card-close').tap()
      // WM-97: the free agent answers two window days after the offer
      await nextDay(p)
      await nextDay(p)
      // day 3: he is the user's clone, joined this season
      expect(await openOwnSquad(p), `clone ${id} signed`).toContain(id)
      await openCard(p, id)
      const list = p.getByTestId('btn-card-list'), loanList = p.getByTestId('btn-card-loan-list')
      await expect(list).toBeVisible()
      await expect(list).toBeEnabled()
      await expect(list).not.toBeChecked()
      await expect(loanList).toBeVisible()
      await expect(loanList).toBeEnabled()
      await expect(loanList).not.toBeChecked()
      const line = p.getByTestId('card-sale-next-season')
      await expect(line).toHaveText(en['card.sale-next-season'])
      await expect(p.getByTestId('card-list-blocked')).toHaveCount(0)
      await expect(p.getByTestId('card-listed')).toHaveCount(0)
      // the line and the boxes inside the screen at the phone and at the MatePad in landscape
      for (const [tag, size] of [['phone', PHONE.viewport], ['landscape', MATEPAD_LANDSCAPE.viewport]] as const) {
        await resize(p, size)
        const [l, k, b] = [(await line.boundingBox())!, (await list.boundingBox())!, (await loanList.boundingBox())!]
        expect(l.x, `${tag}: the line's left`).toBeGreaterThanOrEqual(0)
        expect(l.x + l.width, `${tag}: the line's right`).toBeLessThanOrEqual(size.width + 0.5)
        expect(k.x + k.width, `${tag}: the key's right`).toBeLessThanOrEqual(size.width + 0.5)
        expect(k.y + k.height, `${tag}: the key's foot`).toBeLessThanOrEqual(size.height + 0.5)
        expect(b.x + b.width, `${tag}: the loan box's right`).toBeLessThanOrEqual(size.width + 0.5)
        if (SHOTS) await p.screenshot({ path: `${SHOTS}/arrival-list-${tag}.png` })
      }
    } finally {
      await context.close()
    }
  })
})
