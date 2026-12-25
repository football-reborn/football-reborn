// Helpers shared by the Almanac's browser specs: the career set-up on a seed, the World's Coaches filter, the simulated season to
// season 2's summer window, and the layout checks and screenshots the manager and legend specs share.
import fs from 'node:fs'
import path from 'node:path'

import { expect, type Locator, type Page, type TestInfo } from '@playwright/test'

import { en } from '../src/i18n/en.ts'
import { answerDecisions, bootReady, goKey, homeAfter, offlineGitHub, openWorld, runStarted, takeJobOffer } from './flow.ts'

export const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

/** Start → the two-league world → the first coach → his first name → Draw all → the suggested club → Auto-complete → Home. */
export async function toHome(p: Page, seed: string): Promise<{ clubId: number; clubName: string }> {
  await p.goto(`/?seed=${seed}&pace=40`)
  await bootReady(p)
  await offlineGitHub(p)
  await p.getByTestId('btn-new-career').tap()
  await p.getByTestId('btn-almanac-continue').tap()
  await p.getByTestId('row-size-2').tap()
  await expect(p.getByTestId('size-foot')).toHaveAttribute('data-size', '2')
  await expect(p.getByTestId('btn-size-continue')).toBeEnabled()
  await p.getByTestId('btn-size-continue').tap()
  const first = p.locator('[data-testid^="row-coach-"]').first()
  await expect(p.getByTestId('list-coaches')).toHaveAttribute('data-mode', 'new')
  await first.tap()
  await p.getByTestId('btn-choose-coach').tap()
  await expect(p.getByTestId('input-first-name')).not.toHaveValue('')
  await p.getByTestId('btn-draw-world').tap()
  await p.getByTestId('btn-tt-continue').tap()
  await p.getByTestId('btn-draw-all').tap()
  const selected = p.locator('[data-testid^="row-club-"][aria-pressed="true"]')
  await expect(selected).toHaveCount(1)
  const clubId = Number((await selected.getAttribute('data-testid'))!.replace('row-club-', ''))
  const clubName = (await selected.getByTestId('club-name').innerText()).trim()
  await p.getByTestId('btn-start-career').tap()
  await expect(p.getByTestId('btn-auto-complete')).toBeEnabled({ timeout: 60_000 })
  await p.getByTestId('btn-auto-complete').tap()
  await expect(p.getByTestId('home-squad')).toContainText('goalkeepers', { timeout: 60_000 })
  return { clubId, clubName }
}

/** Home's Almanac, the World tab and its Coaches filter. */
export async function openCoaches(p: Page): Promise<void> {
  await openWorld(p)
  await p.getByTestId('world-filter-coaches').tap()
  await expect(p.getByTestId('almanac-coaches')).toBeVisible()
}

/**
 * Season 1 simulated to its end and on to season 2's summer window, day 1, with the decisions answered. A user whose board sacks
 * him takes the first offer, as one who goes on managing does; a test that needs him at his club picks a seed where he keeps it.
 */
export async function toSeason2Summer(p: Page): Promise<void> {
  for (let n = 0; n < 60; n++) {
    await homeAfter(p, 900_000, '[data-testid="screen-season-complete"]')
    if (await p.getByTestId('screen-season-complete').isVisible()) break
    await answerDecisions(p)
    if (await takeJobOffer(p)) continue
    if (await goKey(p, 'continue').isVisible()) break
    await p.getByTestId('btn-simulate').tap()
    await p.getByTestId('btn-simulate-season-end').tap()
    await runStarted(p)
  }
  if (await p.getByTestId('screen-season-complete').isVisible()) await p.getByTestId('btn-season-home').tap()
  await expect(p.getByTestId('screen-home')).toBeVisible()
  for (let n = 0; n < 60; n++) {
    await homeAfter(p, 600_000)
    if (await p.getByTestId('btn-auto-youth').isVisible()) { await p.getByTestId('btn-auto-youth').tap(); continue }
    if (await goKey(p, 'advance-window-day').isVisible()) break
    await answerDecisions(p)
    if (await takeJobOffer(p)) continue
    if (await goKey(p, 'continue').isVisible()) await goKey(p, 'continue').tap()
  }
  await expect(p.getByTestId('home-phase')).toContainText('Season 2')
  await expect(p.getByTestId('home-phase')).toContainText(fill(en['phase.summer-window'], { day: 1 }))
  await answerDecisions(p)
}

export async function expectNoSideways(p: Page, tag: string): Promise<void> {
  const [scroll, client] = await p.evaluate(() => [document.scrollingElement!.scrollWidth, document.scrollingElement!.clientWidth])
  expect(scroll, `${tag}: sideways`).toBeLessThanOrEqual(client)
}

/** No element of `scope` whose own text is visible has its box outside the screen's width. */
export async function expectNoTextOutside(p: Page, scope: Locator, tag: string): Promise<void> {
  const bad = await scope.evaluate((root) => {
    const width = document.documentElement.clientWidth
    const out: string[] = []
    for (const el of root.querySelectorAll<HTMLElement>('*')) {
      if (![...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim())) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      const cs = getComputedStyle(el)
      if (cs.visibility === 'hidden' || cs.display === 'none') continue
      if (r.left < -0.5 || r.right > width + 0.5) out.push(`${(el.textContent ?? '').trim().slice(0, 60)} [${r.left.toFixed(1)}, ${r.right.toFixed(1)}]`)
    }
    return out
  })
  expect(bad, `${tag}: text past the screen`).toEqual([])
}

/** Each element shows its whole text: inside the screen and not clipped or scrolled out of its box. */
export async function expectWhole(l: Locator, tag: string): Promise<void> {
  const bad = await l.evaluateAll((els) => els.flatMap((el) => {
    const width = document.documentElement.clientWidth
    const r = el.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) return []
    const text = (el.textContent ?? '').trim()
    const out: string[] = []
    if (r.left < -0.5 || r.right > width + 0.5) out.push(`out: ${text}`)
    if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) out.push(`cut: ${text}`)
    return out
  }))
  expect(bad, `${tag}: cut or outside`).toEqual([])
}

export async function screenshot(p: Page, info: TestInfo, name: string, tag: string): Promise<void> {
  await p.waitForFunction(() => document.getAnimations().every((a) => !(a instanceof CSSAnimation) || a.animationName !== 'tt-in' || a.playState === 'finished'))
  const file = info.outputPath(`${name}-${tag}.png`)
  await p.screenshot({ path: file })
  const dir = process.env.FR_SHOTS
  if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(file, path.join(dir, `${name}-${tag}.png`)) }
}
