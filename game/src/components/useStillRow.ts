// a row of Squad's list tapped keeps its place on the screen while the rows above it change height, before paint and through the
// later redraws of the same tap (the row-fit lines, the candidates read a moment later). The anchor is the row's clone id and its
// top at the tap; after every redraw the window scrolls at once by the difference, the browser's own scroll anchoring off so it
// does not correct a second time. It lets go at the next pointerdown, touchstart, wheel or keydown, or when the row is gone; the
// gesture that set it is ignored.
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'

const INPUTS = ['pointerdown', 'touchstart', 'wheel', 'keydown'] as const
const LIST = '[data-testid="lineup-list"]'
const rowOf = (cloneId: number) => `${LIST} [data-testid="pick-${cloneId}"]`

interface Anchor { id: number; top: number }

/** The nearest row of the tapped row's section that takes no part in a swap of `tappedId` and `otherId`, preferring the row
 *  before it when both sides are equally near; null when the section holds none. */
export function swapAnchorId(tappedId: number, otherId: number): number | null {
  if (typeof document === 'undefined') return null
  const tapped = document.querySelector<HTMLElement>(rowOf(tappedId))
  const section = tapped?.closest<HTMLElement>('li[data-section]')?.dataset.section
  if (!section) return null
  const ids = [...document.querySelectorAll<HTMLElement>(`${LIST} li[data-section="${section}"] [data-testid^="pick-"]`)]
    .map((el) => Number(el.getAttribute('data-clone')))
  const at = ids.indexOf(tappedId)
  if (at < 0) return null
  for (let d = 1; d < ids.length; d++) {
    for (const i of [at - d, at + d]) {
      if (i < 0 || i >= ids.length) continue
      const id = ids[i]
      if (id !== tappedId && id !== otherId) return id
    }
  }
  return null
}

/** holds a row of Squad's list still on the screen through the tap's redraws. */
export function useStillRow(): { hold: (cloneId: number | null) => void } {
  const anchor = useRef<Anchor | null>(null)
  const since = useRef(0)
  const previousAnchor = useRef<string | null>(null)

  const release = useCallback(() => {
    if (!anchor.current) return
    anchor.current = null
    if (previousAnchor.current !== null) {
      document.documentElement.style.overflowAnchor = previousAnchor.current
      previousAnchor.current = null
    }
  }, [])

  const hold = useCallback((cloneId: number | null) => {
    release()
    if (cloneId === null || typeof document === 'undefined') return
    const row = document.querySelector<HTMLElement>(rowOf(cloneId))
    if (!row) return
    previousAnchor.current = document.documentElement.style.overflowAnchor
    document.documentElement.style.overflowAnchor = 'none'
    anchor.current = { id: cloneId, top: row.getBoundingClientRect().top }
    since.current = performance.now()
  }, [release])

  useEffect(() => {
    const onInput = (e: Event) => {
      if (!anchor.current) return
      // the pointerdown/touchstart/keydown of the gesture that set the anchor must not let it go
      if (e.timeStamp > 0 && e.timeStamp <= since.current) return
      release()
    }
    for (const name of INPUTS) addEventListener(name, onInput, { capture: true, passive: true })
    return () => {
      for (const name of INPUTS) removeEventListener(name, onInput, true)
      release()
    }
  }, [release])

  useLayoutEffect(() => {
    const a = anchor.current
    if (!a) return
    const row = document.querySelector<HTMLElement>(rowOf(a.id))
    if (!row) { release(); return }
    const dy = row.getBoundingClientRect().top - a.top
    if (Math.abs(dy) < 0.5) return
    window.scrollTo({ top: window.scrollY + dy, left: window.scrollX, behavior: 'instant' })
  })

  return { hold }
}
