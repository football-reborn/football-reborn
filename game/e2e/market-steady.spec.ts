// UI-923 (specs/game-ui-nav.tsv): the Market's tab Finances takes one top only, from the first frame it is visible, after a career
// is resumed and on a matchday. Seed e2e-1 at 360×780, one career from the draft.
import { expect, test, type Page } from '@playwright/test'

import { bootReady, goKey, homeSettled, nextWindowDay, toNewCareer } from './flow.ts'

const SEED = 'e2e-1'

/** The phases of the careers saved on the device (runtime-design §13: the draft's end is saved once the window day ahead is computed). */
const savedPhases = (page: Page): Promise<string[]> =>
  page.evaluate(() => new Promise<string[]>((resolve, reject) => {
    const req = indexedDB.open('football-reborn', 1)
    req.onupgradeneeded = () => { for (const s of ['snapshots', 'careers', 'counters']) req.result.createObjectStore(s) }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction('careers'), all = tx.objectStore('careers').getAll()
      tx.oncomplete = () => { db.close(); resolve((all.result as { meta: { phase: string } }[]).map((p) => p.meta.phase)) }
      tx.onerror = () => reject(tx.error)
    }
  }))

/** The page loaded again once the career is saved past its draft, and the career opened from Start's list. */
async function reloadCareer(page: Page): Promise<void> {
  await expect.poll(async () => (await savedPhases(page)).some((p) => p !== 'draft'), { timeout: 60_000 }).toBe(true)
  await page.reload()
  await bootReady(page)
  await expect(page.getByTestId('careers-list')).toBeVisible({ timeout: 30_000 })
  await page.locator('[data-testid^="btn-resume-"]').first().tap()
  await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
}

/**
 * Before the tap, installs a requestAnimationFrame loop that records the top of the visible Finances tab whenever it changes; a
 * second call stops the loop and returns the tops recorded.
 */
async function tops(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    interface State { raf: number; tops: number[]; stop: boolean }
    const w = window as unknown as { __ui923?: State }
    if (!w.__ui923) {
      const state: State = { raf: 0, tops: [], stop: false }
      const tick = () => {
        if (state.stop) return
        const tab = document.querySelector<HTMLElement>('[data-testid="tab-market-finances"]')
        if (tab && tab.checkVisibility({ visibilityProperty: true })) {
          const top = Math.round(tab.getBoundingClientRect().top)
          if (state.tops[state.tops.length - 1] !== top) state.tops.push(top)
        }
        state.raf = requestAnimationFrame(tick)
      }
      state.raf = requestAnimationFrame(tick)
      w.__ui923 = state
      return []
    }
    const s = w.__ui923
    s.stop = true
    cancelAnimationFrame(s.raf)
    delete w.__ui923
    return s.tops
  })
}

test.describe.serial('the Market\'s tabs appear once, in their place', () => {
  let page: Page

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(300_000)
    page = await browser.newPage({ hasTouch: true, baseURL })
    page.on('dialog', (d) => { void d.accept() })
    await page.setViewportSize({ width: 360, height: 780 })
    await toNewCareer(page, SEED)
    await page.getByTestId('btn-start-career').tap()
    await expect(page.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
    await page.getByTestId('btn-auto-complete').tap()
    await expect(page.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
    await reloadCareer(page)
  })
  test.afterAll(async () => { await page.close() })

  test('UI-923: the Market\'s tabs appear once, in their place, after a resume and on a matchday', async () => {
    test.setTimeout(300_000)
    // on window day 1, the Market opened as soon as Home shows the squad
    await tops(page)
    await page.getByTestId('tab-market').tap()
    await expect(page.getByTestId('market-search')).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    await page.waitForTimeout(300)
    const atWindow = await tops(page)
    expect(atWindow, 'the top of the visible Finances tab on a window day').toHaveLength(1)

    // reloaded and resumed again: a tap on Finances as soon as it is visible opens Finances
    await reloadCareer(page)
    await page.getByTestId('tab-market').tap()
    await page.getByTestId('tab-market-finances').tap()
    await expect(page.getByTestId('tab-market-finances')).toHaveAttribute('aria-selected', 'true')

    // the first matchday after the window, where Home does not read the market ahead
    await page.getByTestId('tab-home').tap()
    for (let n = 0; n < 40; n++) {
      await homeSettled(page, 60_000)
      if (await goKey(page, 'play-matchday').isVisible()) break
      await nextWindowDay(page)
    }
    await expect(goKey(page, 'play-matchday')).toBeVisible()
    await tops(page)
    await page.getByTestId('tab-market').tap()
    await expect(page.getByTestId('market-search')).toHaveAttribute('data-current', 'true', { timeout: 30_000 })
    await page.waitForTimeout(300)
    const atMatchday = await tops(page)
    expect(atMatchday, 'the top of the visible Finances tab on a matchday').toHaveLength(1)
  })
})
