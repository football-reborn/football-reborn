// a clone's name in a decision is a tap target of at least 44 px that opens his PlayerCard popup over the block or the sheet;
// closing the card gives the focus back to the name, so the decision is as it was.
import { Fragment, useEffect, useRef, type ReactNode } from 'react'

import { useCard } from '../app/screens.ts'
import { t } from '../i18n/t.ts'

/** `className`: the key's look where the name is not a decision's (`club-link row-link`, whose tap target is its whole row). `open`
 *  opens the clone by the caller's rule (a clone gone from the world opens his Almanac page), the card by default. */
export function CardName({ cloneId, name, className = 'btn-text name-link', open: openBy }: { cloneId: number; name: string; className?: string; open?: (cloneId: number) => unknown }) {
  const open = useCard((s) => s.open)
  const shown = useCard((s) => s.cloneId)
  const ref = useRef<HTMLButtonElement>(null)
  const opened = useRef(false)
  useEffect(() => {
    if (shown === null && opened.current) { opened.current = false; ref.current?.focus() }
  }, [shown, cloneId])
  return (
    <button
      ref={ref} type="button" className={className} data-testid="btn-decision-card" data-clone={cloneId}
      aria-label={t('decisions.open-card', { name })} onClick={() => { opened.current = true; (openBy ?? open)(cloneId) }}
    >{name}</button>
  )
}

/** A catalogue line whose `{name}` is the clone's CardName; the rest stays text. `open` is the CardName's opener. */
export function lineWithName(text: (name: string) => string, cloneId: number | null, name: string, open?: (cloneId: number) => unknown): ReactNode {
  if (cloneId === null || !name) return text(name)
  const mark = '\u0000'
  const parts = text(mark).split(mark)
  return parts.map((p, i) => <Fragment key={i}>{p}{i < parts.length - 1 && <CardName cloneId={cloneId} name={name} open={open} />}</Fragment>)
}
