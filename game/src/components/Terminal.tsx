// The terminal (style guide §4): a plate with a sliced corner round the glass, the rows coming in 65 ms apart (at once under
// reduced motion), and the page's keys on its last row as fastext words, one to a quarter or, with `span`, to several. The grid is
// hidden from screen readers, which read the page's text beside it; the keys are buttons. With `fill` the panel takes the height
// its parent gives and its rows scroll inside it, following the newest row until the user scrolls up by hand; with `follow` false
// it stays where the reader is, so a page read from the top (Home's news) keeps its first row in view. With `shown` the rows from
// that index on are laid out but not yet drawn (a page being written), and each row is drawn by a memoised line, so a row written
// draws only itself: the rows already on the page are neither rendered nor laid out again. A character the mono font does not hold
// (the stars) is drawn in a box one column wide, so a row keeps its 40 columns whatever font draws it.
import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'

import { openClone } from '../app/open-clone.ts'
import { currentScreen, useCard, useNav } from '../app/screens.ts'
import { useKept } from '../stores/kept.ts'
import { openRetiredManager } from './RetiredManagerKey.tsx'
import { monoPieces, rowText, type Person, type TtRow } from './terminal.ts'

export interface TtKey { id: string; label: string; colour: 'red' | 'green' | 'yellow' | 'cyan'; quarter: 0 | 1 | 2 | 3; span?: 1 | 2 | 3; onPress(): void }

const INK: Record<string, string> = {
  text: '', accent: 'tt-accent', own: 'tt-own', green: 'tt-green', ochre: 'tt-ochre', muted: 'tt-muted', bar: '',
  'comp-league': 'tt-comp tt-comp-league', 'comp-national': 'tt-comp tt-comp-national', 'comp-international': 'tt-comp tt-comp-international', 'comp-friendly': 'tt-comp tt-comp-friendly',
}

/** Two people that draw alike: the same clone id, or a manager's same name. */
const samePerson = (a: Person | undefined, b: Person | undefined): boolean => {
  if (a === b) return true
  if (!a || !b || a.kind !== b.kind) return false
  if (a.kind === 'clone' && b.kind === 'clone') return a.id === b.id
  if (a.kind === 'manager' && b.kind === 'manager') {
    const x = a.name, y = b.name
    return x === y || (x.firstName === y.firstName && x.dnaCode === y.dnaCode && x.generation === y.generation
      && x.dnaName === y.dnaName && x.dnaPrimeYear === y.dnaPrimeYear)
  }
  return false
}

/** Two rows that draw alike: the same kind, key and segments. Home builds its rows again on each of its renders. */
const sameRow = (a: TtRow, b: TtRow): boolean => a === b || (a.kind === b.kind && a.key === b.key && a.segments.length === b.segments.length
  && a.segments.every((s, j) => s.text === b.segments[j].text && s.ink === b.segments[j].ink && samePerson(s.person, b.segments[j].person) && s.more === b.segments[j].more))

/** a segment's text with each character the mono font does not hold in a box one column wide, `.tt-glyph`, so the row keeps its 40
 *  columns. */
function drawn(text: string): ReactNode {
  const pieces = monoPieces(text)
  if (pieces.length === 1) return text
  return pieces.map((p, k) => (k % 2 ? <span key={k} className="tt-glyph">{p}</span> : p))
}

/** One row of the grid; `wait` lays it out undrawn until the page's writing reaches it. `i` counts only while the rows come in, so a
 *  row that others push down on a settled page is not drawn again; its place is read from the grid (`rowAt`). */
const Line = memo(function Line({ row, i, animate, wait, whole, focusSeg }: { row: TtRow; i: number; animate: boolean; wait: boolean; whole: boolean; focusSeg: number | null }) {
  return (
    <div
      className={`tt-row-line ${animate ? 'tt-in' : ''} ${row.kind === 'bar' || row.kind === 'title' ? 'tt-bar' : ''} ${row.kind === 'title' ? 'tt-title' : ''}${wait ? ' tt-wait' : ''}`}
      style={animate ? { ['--i' as string]: i, whiteSpace: 'pre' } : { whiteSpace: 'pre' }}
    >
      {row.segments.map((s, j) => {
        const ink = INK[s.ink]
        if (whole && s.person) {
          return (
            <span
              key={j} className={ink ? `${ink} tt-name` : 'tt-name'} data-testid="tt-name"
              data-clone={s.person.kind === 'clone' ? s.person.id : undefined} data-seg-index={j}
              data-focus={focusSeg === j ? '' : undefined}
            >{drawn(s.text)}</span>
          )
        }
        return <span key={j} className={ink}>{drawn(s.text)}</span>
      })}
    </div>
  )
}, (a, b) => (a.i === b.i || !b.animate) && a.animate === b.animate && a.wait === b.wait && a.whole === b.whole && a.focusSeg === b.focusSeg && sameRow(a.row, b.row))

interface ReaderProps {
  rows: TtRow[]
  whole: boolean
  onFocusKey(row: number, seg: number, el: HTMLElement): void
  onBlurKey(row: number, seg: number): void
  onOpenKey(row: number, seg: number): void
  registerKey(id: string, el: HTMLElement | null): void
}

/** The page's text for screen readers, every row at once (the writing is for the eye). A whole page's names are buttons. */
const Reader = memo(function Reader({ rows, whole, onFocusKey, onBlurKey, onOpenKey, registerKey }: ReaderProps) {
  return (
    <div className="sr-only">
      {rows.map((r, i) => {
        const full = rowText(r)
        const from = full.length - full.trimStart().length
        const to = full.trimEnd().length
        let offset = 0
        const nodes: ReactNode[] = []
        r.segments.forEach((s, j) => {
          const start = offset
          offset += s.text.length
          const a = Math.max(start, from), b = Math.min(offset, to)
          if (b <= a) return
          const text = s.text.slice(a - start, b - start)
          if (whole && s.person && !s.more) {
            const id = `${i}:${j}`
            const clone = s.person.kind === 'clone' ? s.person.id : undefined
            nodes.push(
              <span
                key={j} ref={(el) => registerKey(id, el)} role="button" tabIndex={0} data-testid="name-key" data-clone={clone}
                onFocus={(e) => onFocusKey(i, j, e.currentTarget)} onBlur={() => onBlurKey(i, j)}
                onClick={() => onOpenKey(i, j)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenKey(i, j) } }}
              >{text}</span>,
            )
          } else {
            nodes.push(text)
          }
        })
        return <p key={i} data-row={r.key}>{nodes}</p>
      })}
    </div>
  )
}, (a, b) => (a.rows === b.rows || (a.rows.length === b.rows.length && a.rows.every((r, i) => sameRow(r, b.rows[i])))) && a.whole === b.whole)

/** The index of the grid's row that holds `el`. */
function rowAt(el: HTMLElement): number {
  const line = el.closest('.tt-row-line')
  return line?.parentElement ? Array.prototype.indexOf.call(line.parentElement.children, line) : -1
}

/** The client rectangles of a name's text. */
function textRects(el: HTMLElement): DOMRect[] {
  const range = document.createRange()
  range.selectNodeContents(el)
  return [...range.getClientRects()]
}

/** the point of the text rectangle nearest (x, y), taken 1 px inside it, is under the name's span (ckShows). */
function nameShows(el: HTMLElement, r: DOMRect, x: number, y: number): boolean {
  const at = (v: number, a: number, b: number): number => Math.min(Math.max(v, a + 1), b - 1)
  const top = document.elementFromPoint(at(x, r.left, r.right), at(y, r.top, r.bottom))
  return !!top && el.contains(top)
}

/** the.tt-name span whose text is nearest (x, y) among those whose 44 px tap area holds it and that show there. */
function nameAt(root: HTMLElement, x: number, y: number): HTMLElement | null {
  let best: HTMLElement | null = null
  let bestD = Infinity
  let bestC = Infinity
  for (const el of root.querySelectorAll<HTMLElement>('.tt-name')) {
    let holds = false
    let d = Infinity
    let c = Infinity
    for (const r of textRects(el)) {
      const cx = (r.left + r.right) / 2
      const cy = (r.top + r.bottom) / 2
      const halfW = Math.max(22, r.width / 2)
      const halfH = Math.max(22, r.height / 2)
      if (x < cx - halfW || x > cx + halfW || y < cy - halfH || y > cy + halfH || !nameShows(el, r, x, y)) continue
      holds = true
      const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0
      const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0
      d = Math.min(d, dx * dx + dy * dy)
      c = Math.min(c, (x - cx) * (x - cx) + (y - cy) * (y - cy))
    }
    if (!holds) continue
    if (d < bestD - 1e-9 || (Math.abs(d - bestD) <= 1e-9 && c < bestC)) { best = el; bestD = d; bestC = c }
  }
  return best
}

/** the first piece of the name that holds (row, seg), the one the reader's key is drawn for. */
function firstPiece(rows: TtRow[], row: number, seg: number): { row: number; seg: number } | null {
  let r = row
  let s = seg
  for (;;) {
    const piece = rows[r]?.segments[s]
    if (piece?.person && !piece.more) return { row: r, seg: s }
    s--
    if (s < 0) {
      r--
      if (r < 0) return null
      s = (rows[r]?.segments.length ?? 0) - 1
    }
  }
}

/** removes the saved scroll of a teletext page once a Back has placed it. */
function clearKeptTop(id: string): void {
  const lists = useKept.getState().lists
  const entry = lists[id]
  if (!entry || entry.top === undefined) return
  const next = { ...lists }
  const rest = { ...entry }
  delete rest.top
  if (Object.keys(rest).length) next[id] = rest
  else delete next[id]
  useKept.setState({ lists: next })
}

export function Terminal({ page, rows, keys = [], animate = true, fill = false, follow: following = true, shown = Infinity, lateReader = false, lines, onTap, children, after, className = '' }: {
  page: number; rows: TtRow[]; keys?: TtKey[]; animate?: boolean; fill?: boolean; follow?: boolean; shown?: number; lateReader?: boolean; lines?: number; onTap?: () => void; children?: ReactNode; after?: ReactNode; className?: string
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const follow = useRef({ on: true, page, count: rows.length })
  const whole = shown >= rows.length
  // with `lateReader` the rows added to a long page are drawn first and written for screen readers right after (P6)
  const lateRows = useDeferredValue(rows)
  const [focusAt, setFocusAt] = useState<{ row: number; seg: number } | null>(null)
  const keyRefs = useRef(new Map<string, HTMLElement>())
  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const keptId = `tt-${page}`
  // a Back from an Almanac page starts the page at the scroll it was left at, then forgets it
  const [restoreTop] = useState<number | null>(() => {
    if (!useNav.getState().move.back) return null
    return useKept.getState().lists[keptId]?.top ?? null
  })
  const pendingTop = useRef(restoreTop)
  useLayoutEffect(() => {
    const el = scroller.current
    const top = pendingTop.current
    if (top === null || !el) return
    el.scrollTop = top
    if (rows.length === 0) return
    if (top > 0 && el.scrollHeight - el.clientHeight < top) return
    pendingTop.current = null
    clearKeptTop(keptId)
  }, [rows.length, keptId])
  // a new page, or a page that starts again with fewer rows, follows its newest row again
  if (follow.current.page !== page || rows.length < follow.current.count) follow.current.on = true
  follow.current.page = page
  follow.current.count = rows.length
  useEffect(() => {
    const el = scroller.current
    if (fill && following && el && follow.current.on) el.scrollTop = el.scrollHeight
  }, [fill, following, page, rows.length])
  const onScroll = () => {
    const el = scroller.current
    if (el) follow.current.on = el.scrollTop + el.clientHeight >= el.scrollHeight - 4
  }
  const onFocusKey = useCallback((row: number, seg: number, el: HTMLElement) => {
    const apply = () => {
      if (document.activeElement === el && el.matches(':focus-visible')) {
        setFocusAt({ row, seg })
        scroller.current?.querySelector('.tt-grid')?.children[row]?.querySelector<HTMLElement>(`[data-testid="tt-name"][data-seg-index="${seg}"]`)?.scrollIntoView({ block: 'nearest' })
      } else setFocusAt((f) => (f && f.row === row && f.seg === seg ? null : f))
    }
    apply()
    requestAnimationFrame(apply)
  }, [])
  const onBlurKey = useCallback((row: number, seg: number) => {
    setFocusAt((f) => (f && f.row === row && f.seg === seg ? null : f))
  }, [])
  const registerKey = useCallback((id: string, el: HTMLElement | null) => {
    if (el) keyRefs.current.set(id, el)
    else keyRefs.current.delete(id)
  }, [])
  const focusAfterCard = useCallback((key: { row: number; seg: number } | null) => {
    if (!key) return
    const id = `${key.row}:${key.seg}`
    const unsubscribe = useCard.subscribe((s) => {
      if (s.cloneId !== null) return
      unsubscribe()
      requestAnimationFrame(() => {
        const el = keyRefs.current.get(id)
        if (el?.isConnected) el.focus({ preventScroll: true })
      })
    })
  }, [])
  const openPerson = useCallback((person: Person, key: { row: number; seg: number } | null) => {
    const top = scroller.current?.scrollTop ?? 0
    const keepTop = () => { useKept.getState().keep(`tt-${page}`, { top }) }
    if (person.kind === 'clone') {
      void openClone(person.id).then((opened) => {
        if (opened) { focusAfterCard(key); return }
        if (currentScreen(useNav.getState()).name === 'almanac-clone') keepTop()
      })
    } else {
      void openRetiredManager(person.name).then((opened) => {
        if (opened) keepTop()
      })
    }
  }, [page, focusAfterCard])
  const onOpenKey = useCallback((row: number, seg: number) => {
    const person = rowsRef.current[row]?.segments[seg]?.person
    if (person) openPerson(person, { row, seg })
  }, [openPerson])
  const onScrollerClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!whole) { onTap?.(); return }
    const root = scroller.current
    const el = root ? nameAt(root, e.clientX, e.clientY) : null
    if (!el) { onTap?.(); return }
    const row = rowAt(el)
    const seg = Number(el.dataset.segIndex)
    const person = rows[row]?.segments[seg]?.person
    if (!person) { onTap?.(); return }
    openPerson(person, firstPiece(rows, row, seg))
  }
  // a quarter a key spans is not drawn again as an empty cell
  const covered = (q: number) => keys.some((k) => k.quarter < q && q < k.quarter + (k.span ?? 1))
  const quarters = [0, 1, 2, 3].filter((q) => !covered(q)).map((q) => ({ q, k: keys.find((k) => k.quarter === q) ?? null }))
  return (
    <section className={`terminal ${fill ? 'terminal-fill' : ''} ${className}`} data-testid={`tt-${page}`}>
      <div className="glass">
        <div ref={scroller} className={fill ? 'tt-scroll' : undefined} data-testid={fill ? 'tt-scroll' : undefined} onScroll={fill ? onScroll : undefined} onClick={onScrollerClick}>
        <div className="tt-grid" aria-hidden="true" style={lines !== undefined ? { minHeight: `${lines * 1.3}em` } : undefined}>
          {rows.map((r, i) => <Line key={r.key ?? i} row={r} i={i} animate={animate} wait={i >= shown} whole={whole} focusSeg={focusAt?.row === i ? focusAt.seg : null} />)}
        </div>
        {after}
        </div>
        <Reader rows={lateReader ? lateRows : rows} whole={whole} onFocusKey={onFocusKey} onBlurKey={onBlurKey} onOpenKey={onOpenKey} registerKey={registerKey} />
        {children}
        {keys.length > 0 && (
          <div className="tt-keys">
            {quarters.map(({ q, k }) => k
              ? (
                  <button
                    key={k.id} type="button" data-testid={`btn-${k.id}`} className={`tt-key tt-key-${k.colour} ${k.span ? 'tt-key-wide' : ''}`} onClick={k.onPress}
                    style={k.span ? { gridColumn: `span ${k.span}` } : undefined}
                  >
                    {k.label}
                  </button>
                )
              : <span key={`q${q}`} />)}
          </div>
        )}
      </div>
    </section>
  )
}
