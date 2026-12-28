// DraftList (runtime-design §10.4): the draft's and the youth draft's candidates, drawn by PlayerTable. Each row leads with the
// DNA's name in both modes of the switch and the clone's name beside it (DEC-25), then the position, the age and the five
// categories in current stars as numbers (DEC-64), never an aggregate (P3).
//
// A candidate of a role whose quota is full keeps its card but its Pick (`draft-pick`) is disabled, with the reason. While a
// command runs the table is inert; while the ticker plays (`waiting`) the cards open and Pick waits. A candidate whose pick the
// ticker has played turns grey and shows "→ club" in place of its key (`taken`), and leaves the list a second later (`gone`); the
// head counts the free clones (`free`).
//
// The first rows draw a task after the head, the rest of a page of 40 a task later, and Show more adds a page (P6). The list sorts
// the candidates once and filters out the gone rows, so a played pick redraws one row.
import { memo, useEffect, useMemo, useRef, useState } from 'react'

import type { Key } from '../i18n/en.ts'
import { cloneNameText } from '../i18n/names.ts'
import { cloneRowLabel, withShown } from '../i18n/row-label.ts'
import { formatFixed, lowerNoun, positionCode, t } from '../i18n/t.ts'
import { sortRows, type DraftSort, type DraftSortKey } from '../stores/draft.ts'
import type { CloneRowView, Role } from '../worker/protocol.ts'
import { PlayerTable, TableCells } from './PlayerTable.tsx'
import { useWholeNames } from './useWholeNames.ts'

const Row = memo(function Row({ row, full, takenBy, waiting, onPick, onOpen }: {
  row: CloneRowView; full: string | null; takenBy: string | null; waiting: boolean; onPick: (row: CloneRowView) => void; onOpen: (cloneId: number) => void
}) {
  const dna = cloneNameText(row.name, 'dna'), clone = cloneNameText(row.name, 'clone')
  const label = cloneRowLabel({
    names: [dna, clone, ...(takenBy === null && full ? [full] : [])], position: positionCode(row.mainPosition), age: row.age,
    categories: row.categories.map((c) => ({ category: c.category, value: formatFixed(c.stars, 1) })),
  })
  // "→ club" too long for the Pick key's place goes on a line of its own under the row
  const li = useRef<HTMLLIElement>(null)
  useWholeNames(li, takenBy)
  return (
    <li ref={li} className={`dt-row${takenBy !== null ? ' dt-taken' : ''}`} data-testid={`row-clone-${row.cloneId}`} data-role={row.role} data-age={row.age}
      data-fit={takenBy !== null ? '' : undefined}
      data-full={full ? 'true' : 'false'} data-taken={takenBy !== null ? 'true' : 'false'}>
      <button type="button" className="row-btn dt-cells" data-testid="btn-open" aria-label={label} onClick={() => onOpen(row.cloneId)}>
        <TableCells row={row} name={<>
          <span className="dt-dna font-semibold" data-testid="row-dna-name">{dna}</span>
          <span className="dt-clone t-data text-muted" data-testid="row-clone-name">{clone}</span>
          {takenBy === null && full && <span className="t-label text-warning" data-testid="row-full">{full}</span>}
        </>} />
      </button>
      {takenBy !== null
        ? <span className="dt-taken-to" data-testid="row-taken" data-name="lines" title={t('draft.taken-by', { club: takenBy })}>{t('draft.taken-to', { club: takenBy })}</span>
        : <button
            type="button" className="btn btn-primary dt-pick draft-pick" data-testid="btn-pick" disabled={full !== null || waiting}
            aria-label={withShown(t('draft.pick'), t('draft.pick-name', { name: dna }))} onClick={() => onPick(row)}
          >{t('draft.pick')}</button>}
    </li>
  )
})

export function DraftList({ candidates, quota, sort, onSort, onPick, onOpen, disabled = false, waiting = false, taken, gone, free }: {
  candidates: readonly CloneRowView[]; quota: Record<Role, { have: number; need: number }>; sort: DraftSort; onSort: (key: DraftSortKey) => void
  onPick: (row: CloneRowView) => void; onOpen: (cloneId: number) => void; disabled?: boolean; waiting?: boolean
  /** the candidates whose pick the ticker has played, each with the name of the club that took him. */
  taken?: ReadonlyMap<number, string>
  /** the candidates no longer listed, and the count of free clones the head shows (by default the rows listed). */
  gone?: ReadonlySet<number>
  free?: number
}) {
  const [sorted, setSorted] = useState<{ from: readonly CloneRowView[]; sort: DraftSort; rows: CloneRowView[] }>({ from: candidates, sort, rows: sortRows(candidates, sort) })
  const all = sorted.from === candidates && sorted.sort === sort ? sorted.rows : sortRows(candidates, sort)
  useEffect(() => { if (all !== sorted.rows) setSorted({ from: candidates, sort, rows: all }) }, [candidates, sort, all, sorted.rows])
  const rows = useMemo(() => (gone && gone.size ? all.filter((r) => !gone.has(r.cloneId)) : all), [all, gone])
  const fullText = (role: Role): string | null => (quota[role].have >= quota[role].need
    ? t('draft.full', { role: lowerNoun(t(`role.${role}` as Key)), have: quota[role].have, need: quota[role].need }) : null)
  const full = { P: fullText('P'), D: fullText('D'), M: fullText('M'), F: fullText('F') }
  return (
    <PlayerTable
      rows={rows} sort={sort} onSort={onSort} action disabled={disabled}
      ids={{ section: 'draft-list', head: 'draft-head', rows: 'draft-rows', more: 'btn-draft-more' }} label={{ by: 'draft-candidates-h' }}
      heading={
        <h2 id="draft-candidates-h" className="t-label m-0 text-muted">
          {t('draft.candidates')} · <span data-testid="draft-count" data-count={free ?? rows.length}>{t('draft.candidates-count', { count: free ?? rows.length })}</span>
        </h2>
      }
      renderRow={(r) => <Row key={r.cloneId} row={r} full={full[r.role]} takenBy={taken?.get(r.cloneId) ?? null} waiting={waiting} onPick={onPick} onOpen={onOpen} />}
    />
  )
}
