// The scroll rule, one place for every screen: - a screen opened (a push, a tab, a reset) shows its top, or its anchor
// (`data-scroll-anchor`) when the screen has one; so does the draft's board drawn in place of its intro by Play the draft, its
// anchor the ticker's top; - Back shows the screen underneath where the user left it, waiting for its content to be drawn again (a
// list drawn a task later, data read from the worker) and giving up when the user scrolls or taps first; - an action on the same
// screen keeps the place; when its result shows elsewhere on the screen, `reveal` brings it into view (after the user's pick in the
// draft the page's top, with the ticker whole, while the other clubs' picks play, and the candidates' head at the user's turn); -
// the player card closing leaves the screen under it at the spot it was opened from. Navigation jumps at once; `reveal` scrolls
// smoothly unless the user asks for reduced motion.

/** The window's scroll now; 0 outside a browser (the unit tests). */
export const scrollNow = (): number => (typeof window === 'undefined' ? 0 : Math.round(window.scrollY))

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** How long a restored or anchored position waits for the screen's content, in ms. */
const SETTLE_MS = 1500
const INPUTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
let settling: (() => void) | null = null

/**
 * Scrolls the window to `y()` once the screen is laid out, and again each time the document's size changes, for SETTLE_MS or
 * until the user acts. It reads no layout in the tap's task: the ResizeObserver's first call comes after the browser's own
 * layout and before the frame is painted, so the first frame shows the place and the tap's answer is not delayed (P6). The
 * screen underneath a Back draws its content again in stages (rows a task later, data read from the worker): the browser's
 * scroll anchoring would follow a row drawn early as the content above it grows, so it is off until the place is settled.
 */
function settle(y: () => number): void {
  settling?.()
  const root = document.documentElement
  const apply = () => {
    const to = Math.min(y(), Math.max(0, root.scrollHeight - innerHeight))
    if (Math.abs(scrollY - to) > 1) scrollTo(0, to)
  }
  root.style.overflowAnchor = 'none'
  const grown = new ResizeObserver(apply)
  const timer = setTimeout(() => stop(), SETTLE_MS)
  const stop = () => {
    grown.disconnect(); clearTimeout(timer); settling = null
    root.style.overflowAnchor = ''
    for (const e of INPUTS) removeEventListener(e, stop, true)
  }
  grown.observe(document.body)
  for (const e of INPUTS) addEventListener(e, stop, { capture: true, passive: true })
  settling = stop
}

/**
 * A push or a reset, called before the next screen renders: the window to the top while the screen it leaves is still laid
 * out, so the move costs no layout of the new screen. Nothing outside a browser (the unit tests).
 */
export function toTop(): void {
  settling?.()
  if (typeof scrollTo === 'function' && typeof document !== 'undefined' && document.documentElement.scrollTop !== 0) scrollTo(0, 0)
}

/**
 * A screen opened, after it rendered, or the draft's board in place of its intro: at its anchor when it has one (the draft's
 * ticker, from its head with the club on the clock), kept while it draws, with the browser's scroll anchoring off.
 */
export function openAtAnchor(): void {
  const anchor = () => document.querySelector('[data-scroll-anchor]')
  if (!anchor()) return
  settle(() => { const a = anchor(); return a ? Math.max(0, Math.round(a.getBoundingClientRect().top + scrollY) - 8) : 0 })
}

/** Back, after the screen underneath rendered: that screen at the place it was left. */
export const restoreTo = (y: number): void => settle(() => y)

/** The part of the viewport the sticky foot (the action bar, the tabs) leaves free, from the top. */
function freeBottom(): number {
  const foot = document.querySelector('[data-screen-foot]')
  return innerHeight - (foot ? foot.getBoundingClientRect().height : 0)
}

/**
 * A same-screen action whose result shows elsewhere on the screen: the result is scrolled into the free part of the viewport,
 * `start` at its top, `nearest` the least move; an element already in view does not move. `page-top` puts the window at the page's
 * top, or as near it as shows the element whole. `room` shows only the element's first `room` px, its head, so a long list whose
 * head is in view does not move; an element taller than the free part has its top at the top.
 */
export function reveal(el: Element | null | undefined, at: 'start' | 'nearest' | 'page-top' = 'nearest', room = Infinity): void {
  if (!el) return
  settling?.()
  const r = el.getBoundingClientRect(), bottom = freeBottom(), gap = 8, end = Math.min(r.bottom, r.top + room)
  let dy = 0
  // from the page's top, the least move down that brings the element whole into the free part, its head first
  if (at === 'page-top') dy = Math.max(-scrollY, Math.min(end - bottom + gap, r.top - gap))
  else if (at === 'start' || r.top < 0) dy = r.top - gap
  else if (end > bottom) dy = Math.min(end - bottom + gap, r.top - gap)
  if (Math.abs(dy) < 2) return
  scrollBy({ top: dy, behavior: reduced() ? 'auto' : 'smooth' })
}

/** The browser restores no scroll of its own: the card's history entry and a reload are the app's to place. */
if (typeof history !== 'undefined') history.scrollRestoration = 'manual'
