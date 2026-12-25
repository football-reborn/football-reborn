// UI-1295: the Ratings/Contract key right of Auto-pick on Squad, one key that switches as Legends/Clones. One career on seed e2e-1
// on the phone (360×780, DPR 3, Android UA, touch) reaches Home after the draft; a tap turns the lists to Contract, which shows
// each row of the starters and the bench with the value, the wage and the contract's last season in place of the ratings and
// condition, the first starter's three texts equal his card's, and the choice stays after a reload and a resume. At the MatePad in
// landscape (1200×673) no contract cell or head label is cut; a tap turns the lists back to Ratings.
import { expect, test, type Page } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { MATEPAD_LANDSCAPE, PHONE } from './devices.ts'
import { bootReady, homeOnSeed, openOwnSquad, savedPhase } from './flow.ts'
import { resize } from './layout.ts'

const SEED = 'e2e-1'

test.use({ ...PHONE })

/** No contract cell or head label of the lineup's lists is cut. */
async function cutCells(p: Page): Promise<string[]> {
  return p.evaluate(() => {
    const out: string[] = []
    const els = document.querySelectorAll<HTMLElement>('[data-testid="row-value"], [data-testid="row-wage"], [data-testid="row-until"], [data-testid^="lineup-head-"] .dt-sort')
    for (const el of els) {
      if (el.getClientRects().length === 0) continue
      if (el.scrollWidth > el.clientWidth + 1) out.push(`${el.getAttribute('data-testid') ?? el.textContent}: ${el.scrollWidth} > ${el.clientWidth}`)
    }
    return out
  })
}

test.describe('the Ratings/Contract switch on Squad', () => {
  test('UI-1295: the switch right of Auto-pick turns the squad\'s lists to value, wage and last season, each as his card reads, and back; the choice kept after a reload', async ({ page }) => {
    test.setTimeout(600_000)
    await homeOnSeed(page, SEED)
    await openOwnSquad(page)

    const auto = (await page.getByTestId('btn-auto-open').boundingBox())!
    const key = page.getByTestId('btn-view-switch')
    await expect(key).toBeVisible()
    const sw = (await key.boundingBox())!
    expect(sw.x).toBeGreaterThanOrEqual(auto.x + auto.width - 0.5)
    expect(Math.abs((sw.y + sw.height / 2) - (auto.y + auto.height / 2))).toBeLessThanOrEqual(8)
    await expect(page.getByTestId('btn-view-ratings')).toHaveCount(0)
    await expect(page.getByTestId('btn-view-contract')).toHaveCount(0)
    await expect(key).toHaveAttribute('data-view', 'ratings')
    await expect(key).toContainText('Ratings')

    await key.tap()
    await expect(key).toHaveAttribute('data-view', 'contract')
    await expect(key).toContainText('Contract')
    for (const section of ['section-starter', 'section-bench'] as const) {
      const rows = page.getByTestId(section).locator('li[data-section]')
      await expect(rows.first()).toBeVisible()
      const n = await rows.count()
      expect(n).toBeGreaterThan(0)
      for (let i = 0; i < n; i++) {
        const row = rows.nth(i)
        await expect(row.getByTestId('row-value')).toHaveCount(1)
        await expect(row.getByTestId('row-wage')).toHaveCount(1)
        await expect(row.getByTestId('row-until')).toHaveCount(1)
        await expect(row.locator('[data-testid^="row-cat-"]')).toHaveCount(0)
        await expect(row.getByTestId('condition')).toHaveCount(0)
      }
      const head = page.getByTestId(section).locator('.dt-head')
      await expect(head.locator('[data-col="value"]')).toHaveText(en['lineup.col.value'])
      await expect(head.locator('[data-col="wage"]')).toHaveText(en['lineup.col.wage'])
      await expect(head.locator('[data-col="wage"]')).toHaveAttribute('title', en['lineup.col.wage-hint'])
      await expect(head.locator('[data-col="until"]')).toHaveText(en['lineup.col.until'])
    }
    expect(await cutCells(page)).toEqual([])
    // a contract that ends with season 1, the one under way, reads expiring in the danger colour, and no row names season 1
    const ending = page.locator('[data-testid="lineup"] [data-testid="row-until"]').filter({ hasText: 'expiring' })
    expect(await ending.count(), 'a starter or bench clone in his last season').toBeGreaterThan(0)
    await expect(ending.first()).toHaveText('June 7864 · expiring')
    await expect(ending.first().locator('.text-danger')).toHaveText('expiring')
    await expect(page.locator('[data-testid="row-until"]').filter({ hasText: /season 1$/ })).toHaveCount(0)

    // the first starter's figures read as his card does
    const first = page.getByTestId('section-starter').locator('li[data-section]').first()
    const rowTexts = [
      await first.getByTestId('row-value').innerText(),
      await first.getByTestId('row-wage').innerText(),
      await first.getByTestId('row-until').innerText(),
    ]
    await first.locator('[data-testid^="open-card-"]').tap()
    await expect(page.getByTestId('card-name')).toBeVisible()
    await page.getByTestId('tab-contract').tap()
    await expect(page.getByTestId('card-contract')).toBeVisible()
    const cardTexts = [
      await page.getByTestId('card-value').innerText(),
      await page.getByTestId('card-wage-season').innerText(),
      await page.getByTestId('card-until').innerText(),
    ]
    expect(rowTexts).toEqual(cardTexts)
    await page.getByTestId('btn-card-close').tap()
    await expect(page.getByTestId('dialog-card')).toHaveCount(0)

    // the page reloaded and the career resumed keeps the choice; once the draft's save is written, which on a busy runner came
    // after the reload of the first try of run 50561176395 (the resume then opened the career's earlier save, not Home)
    await expect.poll(() => savedPhase(page), { timeout: 60_000 }).toBe('1:summer-window:1')
    const accept = (d: { accept(): Promise<void> }) => { void d.accept() }
    page.on('dialog', accept)
    await page.reload()
    page.off('dialog', accept)
    await bootReady(page)
    await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 30_000 })
    const resume = page.locator('[data-testid^="btn-resume-"]').first()
    await expect(resume).toBeVisible()
    await resume.tap()
    await expect(page.getByTestId('screen-home')).toBeVisible({ timeout: 120_000 })
    await openOwnSquad(page)
    await expect(page.getByTestId('btn-view-switch')).toHaveAttribute('data-view', 'contract')
    await expect(page.getByTestId('btn-view-switch')).toContainText('Contract')
    await expect(page.getByTestId('section-starter').locator('li[data-section]').first().getByTestId('row-value')).toBeVisible()

    // at the MatePad in landscape no contract cell or head label is cut
    await resize(page, MATEPAD_LANDSCAPE.viewport)
    expect(await cutCells(page)).toEqual([])

    await page.getByTestId('btn-view-switch').tap()
    await expect(page.getByTestId('btn-view-switch')).toHaveAttribute('data-view', 'ratings')
    await expect(page.getByTestId('btn-view-switch')).toContainText('Ratings')
    const firstAgain = page.getByTestId('section-starter').locator('li[data-section]').first()
    await expect(firstAgain.getByTestId('row-cat-technical')).toBeVisible()
    await expect(firstAgain.getByTestId('row-value')).toHaveCount(0)
  })
})
