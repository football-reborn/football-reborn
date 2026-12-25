// useWindow: the rows of a long list that are near the viewport, for lists of fixed-height rows scrolled with the page (page 150's
// 756 coaches). The list keeps its full height with padding, so the page scrolls as if every row were there.
import { useEffect, useRef, useState, type RefObject } from 'react'

export interface Window { from: number; to: number; padTop: number; padBottom: number }

export function useWindow(count: number, rowHeight: number, overscan = 10): [RefObject<HTMLUListElement | null>, Window] {
  const ref = useRef<HTMLUListElement | null>(null)
  const [range, setRange] = useState({ from: 0, to: Math.min(count, 30) })
  useEffect(() => {
    const update = () => {
      const top = ref.current ? ref.current.getBoundingClientRect().top : 0
      const from = Math.max(0, Math.floor(-top / rowHeight) - overscan)
      const to = Math.min(count, Math.ceil((innerHeight - top) / rowHeight) + overscan)
      setRange((r) => (r.from === from && r.to === to ? r : { from, to: Math.max(from, to) }))
    }
    // the first measure waits for the frame: read in the effect, getBoundingClientRect forces the new page's whole layout inside
    // the tap's task, before its first response (P6); the initial range already covers a phone's first view
    const first = requestAnimationFrame(update)
    addEventListener('scroll', update, { passive: true })
    addEventListener('resize', update)
    return () => { cancelAnimationFrame(first); removeEventListener('scroll', update); removeEventListener('resize', update) }
  }, [count, rowHeight, overscan])
  return [ref, { from: range.from, to: range.to, padTop: range.from * rowHeight, padBottom: (count - range.to) * rowHeight }]
}
