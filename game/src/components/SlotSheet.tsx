// SlotSheet: the clones who can play a slot, from SlotCandidatesView, highest level first, each with its RoleShirt there, red where
// he cannot play it, and the level learned there (WM-19, WM-193), its condition (WM-79), an injury, and the place he already holds
// (a slot or the bench). A tap puts the clone there, swapping him with his own place. A bench place (WM-180) lists the same clones
// by name, with no level. The rows that fit the sheet's first view are drawn on the tap, the rest a task later (useStaged, P6).
import { useEffect, useRef } from 'react'

import { useCard } from '../app/screens.ts'
import { cloneNameText } from '../i18n/names.ts'
import { cloneRowLabel } from '../i18n/row-label.ts'
import { positionName, t } from '../i18n/t.ts'
import { useNames } from '../stores/names.ts'
import type { CloneRowView, Level } from '../worker/protocol.ts'
import { CardGlyph } from './CardGlyph.tsx'
import { CloneName } from './CloneName.tsx'
import { ConditionBar } from './ConditionBar.tsx'
import { InjuryTag } from './InjuryTag.tsx'
import { PositionCode } from './PositionCode.tsx'
import { RoleShirt, roleLabel } from './RoleShirt.tsx'
import { useStaged } from './staged.ts'

/** The rows the sheet shows before it is scrolled; the rest are drawn a task later. */
const FIRST_VIEW = 8

export interface SheetRow { row: CloneRowView; level?: Level; learned?: Level | null }

export function SlotSheet({ place, title, rows, placeOf, current, onPick, onClose }: {
  place: string; title: string; rows: SheetRow[]; placeOf: (cloneId: number) => string | null; current: number | null
  onPick: (cloneId: number) => void; onClose: () => void
}) {
  const mode = useNames((s) => s.mode)
  const close = useRef<HTMLButtonElement>(null)
  const full = useStaged(rows)
  const openCard = useCard((s) => s.open)
  const cardOpen = useCard((s) => s.cloneId !== null)
  useEffect(() => { close.current?.focus() }, [])
  return (
    <div className="sheet-backdrop" onClick={onClose} onKeyDown={(e) => { if (e.key === 'Escape' && !cardOpen) onClose() }}>
      <div role="dialog" aria-modal="true" aria-labelledby="slot-title" className="sheet" data-testid="slot-sheet" data-slot={place} data-full={full || rows.length <= FIRST_VIEW ? 'true' : 'false'} onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center gap-3">
          <h2 id="slot-title" className="t-heading m-0 flex-1">{title}</h2>
          <button ref={close} type="button" className="btn-text" data-testid="btn-sheet-close" onClick={onClose}>{t('app.close')}</button>
        </div>
        <ul className="rows m-0 list-none p-0 -mx-4">
          {(full ? rows : rows.slice(0, FIRST_VIEW)).map(({ row, level, learned }) => {
            const at = placeOf(row.cloneId)
            const name = cloneNameText(row.name, mode)
            const label = `${cloneRowLabel({
              names: [name], shirt: row.shirt, position: positionName(row.mainPosition),
              fit: level !== undefined ? roleLabel(level, learned ?? null) : null, condition: row.condition,
              marks: [row.injuredFor > 0 && t('injury.out', { count: row.injuredFor }), at && t('tactics.sheet-in', { slot: at })],
            })}, ${t('tactics.sheet-pick', { name, slot: place })}`
            return (
              <li key={row.cloneId} className="pick-row">
                <button
                  type="button" className="row-btn squad-row pick-select" data-testid={`cand-${row.cloneId}`} data-level={level ?? 0} aria-pressed={row.cloneId === current}
                  aria-label={label} onClick={() => onPick(row.cloneId)}
                >
                  <span className="flex items-baseline gap-2">
                    <span className="shirt t-data">{row.shirt ?? ''}</span>
                    <span className="flex-1 font-semibold" data-testid="cand-name"><CloneName name={row.name} /></span>
                    <span className="t-label text-muted"><PositionCode id={row.mainPosition} /></span>
                    {level !== undefined && <RoleShirt level={level} learned={learned ?? null} placed />}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 t-label text-muted">
                    <ConditionBar value={row.condition} />
                    <InjuryTag matchdays={row.injuredFor} />
                    {at && <span className="tag tag-quiet" data-testid="cand-at">{t('tactics.sheet-in', { slot: at })}</span>}
                  </span>
                </button>
                {/* his card key beside the row, as the lineup's rows hold theirs; the card opens over the sheet */}
                <button
                  type="button" className="pick-card" data-testid={`cand-card-${row.cloneId}`} aria-label={t('squad.open', { name })}
                  onClick={() => openCard(row.cloneId)}
                >
                  <CardGlyph />
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
