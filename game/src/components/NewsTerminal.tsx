// Home's news page (page 100) written one row every 65 ms from the top. The panel grows with its rows, with no fixed height and no
// inner scroll, so the page scrolls; `lines` gives the grid the height of the whole page from its first row. A tap on the page
// writes the rest at once, as reduced motion does from the start; the page has no key for it, so its third quarter stays empty and
// the parent's keys keep their places. The parent keys it by issue, so a new issue starts again from the top. Writing a row draws
// only that row. The rows are laid out ahead of the writing, LAID_STEP at a time, undrawn until it reaches them (Terminal's
// `shown`), so a row written neither renders nor lays out the rows before it again, and the page is laid out once every LAID_STEP
// rows instead of once a row. A step of 8 keeps each layout short of a tap's budget (one of 48 took 107 ms at 4× CPU throttle), so
// a tap waits on the writing for no longer than a step.
import { useEffect, useMemo, useState } from 'react'

import { useNav } from '../app/screens.ts'
import { useKept } from '../stores/kept.ts'
import { Terminal, type TtKey } from './Terminal.tsx'
import type { TtRow } from './terminal.ts'

const STEP_MS = 65
/** The rows laid out ahead of the writing at a time; each step lays out the page again. */
const LAID_STEP = 8
const reduced = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

export function NewsTerminal({ rows, keys, page = 100 }: { rows: TtRow[]; keys: TtKey[]; page?: number }) {
  // Back from an Almanac page shows the page whole again instead of writing it from the top
  const [shown, setShown] = useState(() => {
    if (reduced()) return Infinity
    if (useNav.getState().move.back && useKept.getState().lists[`tt-${page}`]?.top !== undefined) return Infinity
    return 0
  })
  useEffect(() => {
    if (shown >= rows.length) return
    const id = setTimeout(() => setShown((n) => n + 1), STEP_MS)
    return () => clearTimeout(id)
  }, [shown, rows.length])
  const all = () => setShown(Infinity)
  const done = shown >= rows.length
  const laid = done ? rows.length : Math.min(rows.length, (Math.floor(shown / LAID_STEP) + 1) * LAID_STEP)
  const page100 = useMemo(() => (laid < rows.length ? rows.slice(0, laid) : rows), [rows, laid])
  return (
    <Terminal
      page={page} rows={page100} shown={done ? Infinity : shown} keys={keys} animate={false} fill follow={false} onTap={all} className="home-news"
      lines={rows.length + rows.filter((r) => r.kind === 'title').length}
    />
  )
}
