// a club's or a clone's name breaks only between its words. A list whose rows set their names in narrow cells marks each such cell
// `data-name` and its row `data-fit`; a row in which a name holds a word wider than its cell takes `data-long`, and the screen's
// CSS gives that row its other layout, in which the name has the row's width. A cell that shows a set number of lines is marked
// `data-name="lines"`, and its row takes `data-long` also when the name needs more lines. The rows are measured again when the
// list's width changes, when the fonts load and when `key` changes (the names shown); a `key` of null measures nothing.
import { useLayoutEffect, type RefObject } from 'react'

/** The rows at and under `root` with a name cell whose words do not fit its width, measured with every row in its usual layout. */
export function fitWholeNames(root: HTMLElement): void {
  const rows = [...(root.matches('[data-fit]') ? [root] : []), ...root.querySelectorAll<HTMLElement>('[data-fit]')]
  for (const row of rows) row.removeAttribute('data-long')
  // a word past the cell's box by more than half a pixel: scrollWidth and clientWidth are whole pixels, and a word that runs past by
  // less than one is still past
  const past = (n: HTMLElement) => {
    const b = n.getBoundingClientRect(), r = document.createRange()
    r.selectNodeContents(n)
    return [...r.getClientRects()].some((q) => q.width > 0 && (q.right > b.right + 0.5 || q.left < b.left - 0.5))
  }
  const over = (n: HTMLElement) => n.clientWidth > 0 && (past(n) || (n.dataset.name === 'lines' && n.scrollHeight > n.clientHeight + 1))
  const long = rows.filter((row) => [...row.querySelectorAll<HTMLElement>('[data-name]')].some(over))
  for (const row of long) row.setAttribute('data-long', '')
}

/** Keeps `fitWholeNames` true of the list `ref` holds. */
export function useWholeNames(ref: RefObject<HTMLElement | null>, key: unknown): void {
  useLayoutEffect(() => {
    const root = ref.current
    if (!root || key === null) return
    let width = -1, live = true
    const fit = () => { if (!live) return; width = root.clientWidth; fitWholeNames(root) }
    // measured in a microtask, after the commit's DOM changes have been observed and before the task ends, so the screen is painted
    // once, already fitted; the fonts are asked for there too, because asking for them makes the browser work out the page's style. A
    // tap's first response (P6 times it by the first DOM change after the tap) waits for neither
    queueMicrotask(() => {
      fit()
      if (live && document.fonts && document.fonts.status !== 'loaded') void document.fonts.ready.then(fit)
    })
    const seen = new ResizeObserver(() => { if (root.clientWidth !== width) fit() })
    seen.observe(root)
    return () => { live = false; seen.disconnect() }
  }, [ref, key])
}
