// A finger's swipe on a touch screen, the one helper every swipe row uses. The input is real touch through the DevTools protocol
// (Input.dispatchTouchEvent: a touchStart, moves 16 ms apart, a still hold that leaves no fling, a touchEnd), which Chromium turns
// into a scroll gesture as it does a finger's; Playwright's mouse wheel is no touch and scrolls past what holds a finger. The
// context must have `hasTouch` and `isMobile` (game/e2e/devices.ts). A gesture latches to the first scroller under the finger that
// can move in its direction, so where the finger lands decides what moves.
import { expect, type CDPSession, type Locator, type Page } from '@playwright/test'

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** A finger's swipe from (x, y) by (dx, dy) px (negative: left or up), in moves 16 ms apart, held still before it lifts. */
export async function swipe(cdp: CDPSession, x: number, y: number, dx: number, dy: number): Promise<void> {
  const steps = 15
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }] })
    await pause(16)
  }
  for (let i = 0; i < 6; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y: y + dy }] })
    await pause(16)
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

/**
 * Where a finger lands on `target`: the middle of the part of it the viewport shows, inside every box that clips it (a scroller
 * it sits in) and clear of the screen's foot, checked to hit `target` itself or something inside it. A target in the match
 * page's frame lands in the page's coordinates, the frame's offset added, and is checked to stand under no layer of the page.
 */
export async function landing(target: Locator): Promise<{ x: number; y: number }> {
  const at = await target.evaluate((e) => {
    const r = e.getBoundingClientRect()
    let [top, bottom, left, right] = [Math.max(r.top, 0), Math.min(r.bottom, innerHeight), Math.max(r.left, 0), Math.min(r.right, innerWidth)]
    for (let a = e.parentElement; a; a = a.parentElement) {
      if (getComputedStyle(a).overflow === 'visible') continue
      const c = a.getBoundingClientRect()
      top = Math.max(top, c.top); bottom = Math.min(bottom, c.bottom); left = Math.max(left, c.left); right = Math.min(right, c.right)
    }
    const foot = document.querySelector('[data-screen-foot]')
    if (foot && !foot.contains(e)) bottom = Math.min(bottom, foot.getBoundingClientRect().top)
    let x = Math.round((left + right) / 2), y = Math.round((top + bottom) / 2)
    let hit = bottom - top >= 24 && e.contains(document.elementFromPoint(x, y))
    for (let w: Window = window; w.frameElement; w = w.parent) {
      const f = w.frameElement.getBoundingClientRect()
      x += Math.round(f.left); y += Math.round(f.top)
      hit &&= w.parent.document.elementFromPoint(x, y) === w.frameElement
    }
    return { x, y, hit }
  })
  expect(at.hit, `the finger lands on the target at ${at.x},${at.y}`).toBe(true)
  return { x: at.x, y: at.y }
}

/** The page's scroller, the window, as a locator-free reader. */
export const windowScroller = (p: Page) => ({ read: () => p.evaluate(() => ({ top: Math.round(scrollY), left: Math.round(scrollX) })) })

/** A scroller element's offsets. */
export const scroller = (l: Locator) => ({ read: () => l.evaluate((e) => ({ top: Math.round(e.scrollTop), left: Math.round(e.scrollLeft) })) })

type Reader = { read: () => Promise<{ top: number; left: number }> }

/** Waits until every reader has kept its offsets for 300 ms, a gesture's scroll settled. */
export async function settled(...readers: Reader[]): Promise<void> {
  let last = ''
  await expect.poll(async () => {
    const now = JSON.stringify(await Promise.all(readers.map((r) => r.read())))
    const same = now === last
    last = now
    return same
  }, { intervals: [300] }).toBe(true)
}

/**
 * A swipe by (dx, dy) that lands on `target`; returns how far each reader moved, settled after the gesture: `top` and `left` as
 * the offset after less the offset before (a swipe up moves a scroller's top down, so a positive `top`).
 */
export async function swipeOn(cdp: CDPSession, target: Locator, dx: number, dy: number, ...readers: Reader[]): Promise<{ top: number; left: number }[]> {
  await settled(...readers)
  const before = await Promise.all(readers.map((r) => r.read()))
  const { x, y } = await landing(target)
  await swipe(cdp, x, y, dx, dy)
  await settled(...readers)
  const after = await Promise.all(readers.map((r) => r.read()))
  return after.map((a, i) => ({ top: a.top - before[i].top, left: a.left - before[i].left }))
}
