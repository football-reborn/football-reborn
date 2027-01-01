// a clone's name on a screen whose rows must keep their height and text its place is a key to his card. It is a span, not a button:
// a button is one block and would move a whole name to the next line where today it breaks at its space. In a flex or grid line it
// needs a span of its own around it: as an item of the line it would be a block, its padding part of the row.
import { Fragment, useRef, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from 'react'

import { openClone } from '../app/open-clone.ts'
import { useCard } from '../app/screens.ts'
import { cloneNameText } from '../i18n/names.ts'
import { useNames } from '../stores/names.ts'
import type { CloneNameView } from '../worker/protocol.ts'

const CONTROLS = 'button, a[href], input, select, textarea, summary, [role="button"]'

/** The distance from a point to a key's text: the nearest of the client rectangles of a Range over its contents, 0 inside one. */
function textDistance(el: HTMLElement, x: number, y: number): number {
  const range = document.createRange()
  range.selectNodeContents(el)
  let best = Infinity
  for (const r of [...range.getClientRects()]) {
    const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0
    const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0
    const d = dx * dx + dy * dy
    if (d < best) best = d
  }
  return best
}

/**
 * the element a tap at (`x`, `y`) is for, within `own`'s dialog or the page. A control that is not a name key and does not contain
 * `own` keeps its tap; otherwise the name key whose text is nearest the point wins, `own` when none is hit.
 */
export function keyAt(x: number, y: number, own: HTMLElement): HTMLElement {
  const root = own.closest('[role="dialog"]') ?? document.body
  const hit = document.elementsFromPoint(x, y).filter((el) => root.contains(el))
  for (const el of hit) {
    if (el instanceof HTMLElement && el.matches(CONTROLS) && !el.classList.contains('name-key') && !el.contains(own)) return el
  }
  let best = own
  let bestD = Infinity
  for (const el of hit) {
    if (!(el instanceof HTMLElement) || !el.classList.contains('name-key')) continue
    const d = textDistance(el, x, y)
    if (d < bestD) { bestD = d; best = el }
  }
  return best
}

/**
 * the name-key span and its tap, shared by the keys to a clone's card and a retired manager's Almanac page. It is an inline span,
 * its 44 px tap area made by its padding without moving its line; a tap that overlaps another key opens the nearer one.
 */
export function NameKeySpan({ text, onOpen, cloneId, spanRef }: {
  text: string; onOpen: () => void; cloneId?: number; spanRef?: RefObject<HTMLSpanElement | null>
}) {
  const onClick = (e: MouseEvent<HTMLSpanElement>) => {
    if (e.detail === 0) { onOpen(); return }
    const target = keyAt(e.clientX, e.clientY, e.currentTarget)
    if (target === e.currentTarget) onOpen()
    else target.click()
  }
  const onKeyDown = (e: KeyboardEvent<HTMLSpanElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    onOpen()
  }
  return (
    <span
      ref={spanRef} role="button" tabIndex={0} className="name-key" data-testid="name-key" data-clone={cloneId}
      data-short={text.length < 8 ? '' : undefined}
      onClick={onClick} onKeyDown={onKeyDown}
    >{text}</span>
  )
}

export function NameKey({ cloneId, name }: { cloneId: number; name: CloneNameView | string }) {
  const mode = useNames((s) => s.mode)
  const ref = useRef<HTMLSpanElement>(null)
  const text = typeof name === 'string' ? name : cloneNameText(name, mode)
  const open = () => {
    void openClone(cloneId).then((opened) => {
      if (!opened) return
      // one subscription for this key, made when its card opens, gives focus back once the card closes
      const unsubscribe = useCard.subscribe((s) => {
        if (s.cloneId !== null) return
        unsubscribe()
        requestAnimationFrame(() => {
          const el = ref.current
          if (el?.isConnected) el.focus({ preventScroll: true })
        })
      })
    })
  }
  return <NameKeySpan text={text} onOpen={open} cloneId={cloneId} spanRef={ref} />
}

/**
 * a catalogue line with each person's name as a key to his card. `text` receives one private mark per extra node, in `nodes`'s
 * order, then one per person, in `people`'s order, and the result is split at the marks so each piece falls wherever the line puts
 * it. An extra node is not a person's key: a position code's hidden pair, for instance.
 */
export function lineWithKeys(text: (...names: string[]) => string, people: { cloneId: number; name: CloneNameView | string | null }[], nodes: readonly ReactNode[] = []): ReactNode {
  const marks = Array.from({ length: nodes.length + people.length }, (_, i) => String.fromCharCode(i))
  const line = text(...marks)
  const at = new Map(marks.map((m, i) => [m, i]))
  const out: ReactNode[] = []
  let buf = ''
  let n = 0
  const flush = () => { if (buf !== '') { out.push(buf); buf = '' } }
  for (const ch of line) {
    const i = at.get(ch)
    if (i === undefined) { buf += ch; continue }
    flush()
    if (i < nodes.length) out.push(<Fragment key={n++}>{nodes[i]}</Fragment>)
    else {
      const p = people[i - nodes.length]
      if (p.name !== null && p.name !== '') out.push(<NameKey key={n++} cloneId={p.cloneId} name={p.name} />)
    }
  }
  flush()
  return out
}
