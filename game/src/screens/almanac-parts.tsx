// The Almanac's shared parts: a titled panel, a club's name in the switch's mode, and a trophy's competition named.
import type { ReactNode } from 'react'

import type { NameMode } from '../i18n/names.ts'
import { clubNameOf } from '../components/club-name.ts'
import { formatDecimal, t } from '../i18n/t.ts'
import type { ClubRowView } from '../worker/protocol.ts'

export function Panel({ title, id, children }: { title: string; id: string; children: ReactNode }) {
  return (
    <section className="panel flex flex-col gap-2" data-testid={id} aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`} className="t-label m-0 text-muted">{title}</h3>
      {children}
    </section>
  )
}

/** A fictional club's name in the switch's mode, or "without a club". */
export function clubText(clubs: readonly ClubRowView[], clubId: number | null, mode: NameMode): string {
  return clubNameOf(clubs, clubId, mode) || t('almanac.no-club')
}

export const dash = '—'
export const num = (x: number | null): string => (x === null ? dash : formatDecimal(x))
