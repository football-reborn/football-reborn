// What the layout checks share: the screen's size, whether an element shows whole, the size of a touch target.
import { expect, test, type Locator, type Page } from '@playwright/test'

import { PHONE } from './devices.ts'

export async function resize(p: Page, size: { width: number; height: number }): Promise<void> {
  await p.setViewportSize(size)
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
}

/** For a file's sizes and its screenshots' folder, the function that at each size brings `at` to the centre, runs `check` and, with a
 *  folder, saves `<screen>-<size>.png` in it; the phone's size after. */
export const atSizesOf = (sizes: readonly { tag: string; size: { width: number; height: number } }[], shots: string | undefined) =>
  async (p: Page, screen: string, at: Locator, check: () => Promise<void>): Promise<void> => {
    for (const s of sizes) {
      await resize(p, s.size)
      await at.evaluate((e) => e.scrollIntoView({ block: 'center' }))
      await p.waitForTimeout(150)
      await test.step(`${screen} at the ${s.tag}`, check)
      if (shots) await p.screenshot({ path: `${shots}/${screen}-${s.tag}.png` })
    }
    await resize(p, PHONE.viewport)
  }

/** '' when `el` shows whole: its text not cut, and inside every ancestor that clips; else what cuts it. */
export const cut = (el: Locator): Promise<string> => el.evaluate((e) => {
  if (e.scrollWidth > e.clientWidth + 1) return 'its text is cut'
  const r = e.getBoundingClientRect()
  if (r.width === 0 || r.height === 0) return 'it has no size'
  if (r.left < -1 || r.right > window.innerWidth + 1) return 'it is outside the screen'
  for (let a = e.parentElement; a; a = a.parentElement) {
    const s = getComputedStyle(a)
    if (s.overflowX === 'visible' && s.overflowY === 'visible') continue
    const q = a.getBoundingClientRect()
    if (r.left < q.left - 1 || r.right > q.right + 1 || r.top < q.top - 1 || r.bottom > q.bottom + 1) return `it is outside .${a.className.split(' ')[0] || a.tagName}`
  }
  return ''
})

/** Every element shows whole, each scrolled into view first. */
export async function expectShown(...els: Locator[]): Promise<void> {
  for (const el of els) {
    await el.scrollIntoViewIfNeeded()
    expect(await cut(el), (await el.textContent()) ?? '').toBe('')
  }
}

/** Every matched key is at least 44 × 44 px. */
export async function expectKeys(keys: Locator, where: string): Promise<void> {
  const boxes = await keys.evaluateAll((els) => els.map((e) => {
    const r = e.getBoundingClientRect()
    return { w: r.width, h: r.height, text: (e.textContent ?? '').trim() }
  }))
  expect(boxes.length, `${where}: keys`).toBeGreaterThan(0)
  for (const b of boxes) expect(Math.min(b.w, b.h), `${where}: ${b.text || 'key'} is at least 44 px`).toBeGreaterThanOrEqual(44)
}

/** Nothing on the page scrolls sideways at the current size. */
export async function expectNoSidewaysScroll(p: Page): Promise<void> {
  const [scroll, client] = await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
  expect(scroll, 'no sideways scroll').toBeLessThanOrEqual(client)
}
