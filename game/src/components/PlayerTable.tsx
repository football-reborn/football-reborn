// PlayerTable (runtime-design §10.4): the one table of every list of clones. Each row leads with the main position on its role
// shirt, the name the list gives and the age, then the five categories in current stars as numbers (DEC-64), never an aggregate
// (P3) and no star symbol. A tap on a column's head sorts on it, a second tap the other way, and the sorted column is marked in the
// rows too; a list whose order is its own (the lineup's starters) draws the heads as plain labels.
//
// On the phone a row takes two lines, the position and the name over the numbers; from the tablet's landscape width one line, when
// the list is wide enough for a name (a container query). The head and the rows are one grid with the same template, so each label
// stands over its value at any width and text size.
//
// A list's own figures (a value, a wage, a club) go on one more line under the row, never as columns and never sorted; the head
// names them once, and a club's name is cut before the figures after it. One figure may stand in the last cell of the numbers' line
// instead (the lineup's condition). The row's action (Pick, Offer) stands at its end, its marks on a line of their own under the
// name. A list whose rows lead the name with the shirt number heads that number "No.".
//
// The first rows draw a task after the head, the rest of a page of 40 a task later, and Show more adds a page (P6).
import { useEffect, useState, type ReactNode } from 'react'

import type { Key } from '../i18n/en.ts'
import { withShown } from '../i18n/row-label.ts'
import { t } from '../i18n/t.ts'
import type { CloneRowView } from '../worker/protocol.ts'
import { ContractEndText } from './ContractEndText.tsx'
import { Money } from './Money.tsx'
import { PositionCode } from './PositionCode.tsx'
import { CONTRACT_SORT_KEYS, PRICE_SORT_KEY, TABLE_SORT_KEYS, type TableSort, type TableSortKey } from './player-table.ts'
import { CatValue } from './Stars.tsx'
import { seasonK } from './wage.ts'

/** The rows a 390 × 844 screen shows under the head, drawn a task after the table's head; the rest of a page come a task
 *  later, and Show more adds a page. */
const FIRST_VIEW = 6
export const TABLE_PAGE = 40

/** The count of rows to draw: none on the render that shows a new list, so the tap's answer paints first, then FIRST_VIEW, then a
 *  page, each a task later; a page more a tap. `key` is the sort, not the rows, so the rows read again after a pick keep the rows
 *  drawn, and the list neither empties for a frame nor moves the screen. */
export function usePaged(key: unknown, total: number, start = 0, page = TABLE_PAGE, kept?: Kept): { shown: number; more: () => void } {
  // a list drawn again under the key it opened with draws, a task after its first view, the rows it held when it was left
  const [state, setState] = useState<{ key: unknown; n: number; to: number }>(() => ({ key, n: start, to: Math.max(page, kept?.n ?? 0) }))
  const same = Object.is(state.key, key)
  const n = same ? state.n : start
  const to = same ? state.to : page
  useEffect(() => {
    if (n >= to || n >= total) return
    const id = setTimeout(() => setState({ key, n: n === 0 ? FIRST_VIEW : to, to }), 0)
    return () => clearTimeout(id)
  }, [key, n, to, total])
  const keep = kept?.set
  useEffect(() => { keep?.(n) }, [keep, key, n])
  return { shown: Math.min(n, total), more: () => { const m = Math.max(n, page) + page; setState({ key, n: m, to: m }) } }
}

/** the rows a list held when it was left (`n`, read when it is drawn again) and where it keeps the count as it changes. */
export interface Kept { n: number; set: (n: number) => void }

/** the two views of a list's numbers: the clone's ratings and condition, or his contract's figures. */
export type TableMode = 'ratings' | 'contract'

/** The head's label of a column. */
const headKey = (k: TableSortKey): Key => (
  k === 'name' ? 'draft.col.name' : k === 'position' ? 'draft.col.position' : k === 'age' ? 'draft.col.age'
  : k === PRICE_SORT_KEY ? 'draft.col.price'
  : k === 'value' ? 'lineup.col.value' : k === 'wage' ? 'lineup.col.wage' : k === 'until' ? 'lineup.col.until'
  : `cat.short.${k}` as Key
)
/** The column's name in a sort key's accessible label. */
const sortName = (k: TableSortKey): Key => (k === 'value' || k === 'wage' || k === 'until' ? headKey(k) : `draft.sort.${k}` as Key)
const area = (k: TableSortKey) => (k === 'position' ? 'pos' : k)

/** a field of the line under the rows, named once in the head; `sorted` marks the list's own order when it follows it. `cell` names
 *  the figure the rows put in the last cell of the numbers' line (TableCells' `cell`), its label over it. */
export type HeadExtra = { key: string; label: string; sorted?: 'asc' | 'desc'; cell?: boolean }

/** the list's figures right-aligned under right-aligned labels, a sort's arrow before the label so its edge stays over them. */
const END_COLS = new Set(['value', 'until', 'wage', 'condition'])

/** a list's class by the columns it adds to the shared ones, which sets its one-line width and its figures' tracks. */
export const listColsClass = (extra?: readonly HeadExtra[]): string => {
  const line = extra?.filter((x) => !x.cell) ?? []
  return line.length ? `dt-x2 dt-cols-${line.map((x) => x.key).join('-')}` : extra?.some((x) => x.cell) ? 'dt-x1' : 'dt-x0'
}

/** The head: a key per column that sorts on it, or with no `onSort` the labels alone; `action` keeps the gap over the rows' key,
 *  Pick's width or (`card`) the lineup's card key's; `extra` names the fields of the line under the rows, in their order. `shirt`,
 *  for a list whose rows lead the name with the shirt number, puts the number's label on the number's track and the name's label
 *  past it. */
export function TableHead({ sort, onSort, action, testId, extra, shirt = false, mode = 'ratings', bare = false, price = false }: {
  sort: TableSort | null; onSort?: (key: TableSortKey) => void; action: boolean | 'card'; testId: string; extra?: readonly HeadExtra[]; shirt?: boolean
  mode?: TableMode; bare?: boolean
  /** draws Search's Price key right after Name, over the value column. */
  price?: boolean
}) {
  const contract = mode === 'contract'
  const keys: readonly TableSortKey[] = contract ? CONTRACT_SORT_KEYS
    : price ? [...TABLE_SORT_KEYS.slice(0, 1), PRICE_SORT_KEY, ...TABLE_SORT_KEYS.slice(1)]
    : TABLE_SORT_KEYS
  const left = (k: TableSortKey) => (k === 'name' || k === 'position' ? `dt-sort-left${k === 'name' && shirt ? ' dt-after-shirt' : ''}` : '')
  const line = contract ? [] : extra?.filter((x) => !x.cell) ?? []
  const cell = contract ? undefined : extra?.find((x) => x.cell)
  const title = (k: TableSortKey) => (k === 'wage' ? t('lineup.col.wage-hint') : undefined)
  return (
    <div className={`dt-head${bare ? ' dt-head-bare' : ''}${price ? ' dt-head-price' : ''}`} data-testid={testId} data-sort={sort?.key ?? ''} data-desc={sort?.desc ? 'true' : 'false'}>
      <div className={contract ? 'dt-cells dt-contract' : 'dt-cells'}>
        {shirt && (
          <span className="dt-sort t-label dt-sort-left dt-head-shirt" style={{ gridArea: 'name' }} data-testid="head-shirt" aria-hidden="true">
            <span data-col="shirt">{t('draft.col.shirt')}</span>
          </span>
        )}
        {keys.map((k) => (onSort
          ? (
              <button
                key={k} type="button" className={`dt-sort t-label ${left(k)}${k === PRICE_SORT_KEY ? ' dt-sort-price' : ''}`} style={k === PRICE_SORT_KEY ? undefined : { gridArea: area(k) }} title={title(k)}
                data-testid={`sort-${k}`} aria-pressed={sort?.key === k}
                aria-label={withShown(t(headKey(k)), t(sort?.key === k ? (sort.desc ? 'draft.sorted-desc' : 'draft.sorted-asc') : 'draft.sort-by', { column: t(sortName(k)) }))}
                onClick={() => onSort(k)}
              >
                {left(k) === '' && sort?.key === k && <span aria-hidden="true">{t(sort.desc ? 'draft.arrow-desc' : 'draft.arrow-asc')}</span>}
                <span data-col={k} title={title(k)}>{t(headKey(k))}</span>
                {left(k) !== '' && sort?.key === k && <span aria-hidden="true">{t(sort.desc ? 'draft.arrow-desc' : 'draft.arrow-asc')}</span>}
              </button>
            )
          : <span key={k} className={`dt-sort t-label ${left(k)}${k === PRICE_SORT_KEY ? ' dt-sort-price' : ''}`} style={k === PRICE_SORT_KEY ? undefined : { gridArea: area(k) }} data-testid={`head-${k}`} aria-hidden="true" title={title(k)}><span data-col={k} title={title(k)}>{t(headKey(k))}</span></span>))}
        {cell && <span className="dt-cell t-label" data-testid={`head-extra-${cell.key}`}><span data-col={cell.key}>{cell.label}</span></span>}
        {line.length > 0 && (
          <span className="dt-extra t-data text-muted" data-testid="head-extra">
            {line.map((x, i) => (
              <span key={x.key} className="dt-extra-item" data-testid={`head-extra-${x.key}`} data-sorted={x.sorted}>
                <span className={x.sorted ? 'dt-extra-sorted' : undefined}>
                  {x.sorted && END_COLS.has(x.key) && <span aria-hidden="true">{t(x.sorted === 'desc' ? 'draft.arrow-desc' : 'draft.arrow-asc')}</span>}
                  <span data-col={x.key}>{x.label}</span>
                  {x.sorted && !END_COLS.has(x.key) && <span aria-hidden="true">{t(x.sorted === 'desc' ? 'draft.arrow-desc' : 'draft.arrow-asc')}</span>}
                  {x.sorted && <span className="sr-only">{t(x.sorted === 'desc' ? 'table.order-desc' : 'table.order-asc')}</span>}
                </span>
              </span>
            ))}
          </span>
        )}
      </div>
      {action && <span className={action === 'card' ? 'dt-card-gap' : 'dt-pick-gap'} />}
    </div>
  )
}

/** A row's cells, inside the key that opens the clone's card: the name the list gives, the main position (or, with `position`, what
 *  the list puts there: a starter's slot on the shirt of his fit; a row judged against no slot draws no shirt, since a shirt at his
 *  own main position always read Natural), the age, the five categories (an outfielder's goalkeeping dimmed), `cell` in the last
 *  cell of their line (the lineup's condition, under its head label) and the list's own figures on the line under them: `fit` first
 *  (a club's name, cut with an ellipsis when the line is short), then `extra`. */
export function TableCells({ row, name, position, cell, cellKey, cols, marks, fit, mode = 'ratings', borrowed = false }: {
  row: CloneRowView; name: ReactNode; position?: ReactNode; cell?: ReactNode; cellKey?: string
  /** a starter's level in his slot, or a row's level for the selected starter's slot, at the end of the name's line. */
  fit?: ReactNode
  /** the list's figures, each under the head's label of the same key (`HeadExtra`), in the head's order. */
  cols?: readonly { key: string; node: ReactNode }[]
  /** the row's marks (Academy, Listed, an injury, a deal waiting); on a line under the name, from its left edge. */
  marks?: readonly (ReactNode | false | null | undefined)[]
  /** 'contract' puts age, value, wage and the contract's last season on the numbers line in place of the ratings and condition. */
  mode?: TableMode
  /** a clone the club has on loan: the contract mode writes the loan's end. */
  borrowed?: boolean
}) {
  const keeper = row.role === 'P'
  const tags = (marks ?? []).filter((x) => x !== false && x !== null && x !== undefined && x !== '')
  return (
    <>
      <span className="dt-name" data-col="name">
        <span className="dt-name-main">{name}</span>
        {fit && <span className="dt-fit">{fit}</span>}
        {tags.length > 0 && <span className="dt-marks">{tags.map((x, i) => <span key={i} className="dt-mark t-data text-muted" data-testid="row-mark">{x}</span>)}</span>}
      </span>
      <span className="dt-pos t-data" data-col="position" data-testid="row-position">{position || <PositionCode id={row.mainPosition} />}</span>
      <span className="dt-num t-data" style={{ gridArea: 'age' }} data-col="age" data-testid="row-age">{row.age}</span>
      {mode === 'contract' ? (
        <>
          <span className="dt-num" style={{ gridArea: 'value' }} data-col="value" data-testid="row-value"><Money k={row.marketValueK} /></span>
          <span className="dt-num" style={{ gridArea: 'wage' }} data-col="wage" data-testid="row-wage">{row.wageK === null ? '—' : <Money k={seasonK(row.wageK)} />}</span>
          <span className="dt-num dt-until" style={{ gridArea: 'until' }} data-col="until" data-testid="row-until">
            {row.contractEnd === null ? '—' : <ContractEndText season={row.contractEnd} loan={borrowed} />}
          </span>
        </>
      ) : (
        <>
          {row.categories.map((c) => (
            <span key={c.category} className="dt-num" style={{ gridArea: c.category }} data-col={c.category}>
              <CatValue stars={c.stars} dim={!keeper && c.category === 'goalkeeping'} testId={`row-cat-${c.category}`} />
            </span>
          ))}
          {cell && <span className="dt-cell" data-col={cellKey}>{cell}</span>}
          {cols && cols.length > 0 && (
            <span className="dt-extra t-data text-muted" data-testid="row-extra">
              {cols.map((c, i) => <span key={c.key} className={i === 0 ? 'dt-extra-fit' : 'dt-extra-item'} data-col={c.key}>{c.node}</span>)}
            </span>
          )}
        </>
      )}
    </>
  )
}

/** The table: the head, the rows of the pages drawn and Show more. The caller sorts the rows (the whole list, not a page) and
 *  draws each one, with TableCells inside its own key. */
export function PlayerTable<R extends CloneRowView>({ rows, sort, onSort, pageKey = sort, action = false, ids, heading, caption, extra, shirt = false, bareHead = false, price = false, firstView, page, label, disabled = false, listData, renderRow, kept }: {
  rows: readonly R[]; sort: TableSort | null; onSort?: (key: TableSortKey) => void; action?: boolean
  /** the rows lead the name with the shirt number, headed "No." (TableHead's `shirt`). */
  shirt?: boolean
  /** on a narrow list the head leaves out its extra line, the rows' marks naming those columns (TableHead's `bare`). */
  bareHead?: boolean
  /** Search's Price key on the head's first line and over the value column (TableHead's `price`). */
  price?: boolean
  /** the fields of the line under the rows, named once in the head. */
  extra?: readonly HeadExtra[]
  /** What starts the pages again from the first view: the sort by default (the draft keeps its rows drawn after a pick). */
  pageKey?: unknown
  ids: { section?: string; head: string; rows: string; more: string }
  heading?: ReactNode; label?: { by?: string; text?: string }; disabled?: boolean
  /** a line over the head that stays with it at the top of the screen while the list scrolls (Search's count and budget). */
  caption?: ReactNode
  /** the rows a new list draws on its first render, where that render is the tap's answer (Search's pane); else none. */
  firstView?: number
  /** The rows a page holds; the draft's 40 unless the list keeps its own (Search's 20). */
  page?: number
  /** The list's own data attributes on the rows' list (a filter shown, the version read). */
  listData?: Record<`data-${string}`, string>
  renderRow: (row: R) => ReactNode
  /** the rows drawn kept across a screen pushed over the list (useKept). */
  kept?: Kept
}) {
  const { shown, more } = usePaged(pageKey, rows.length, firstView, page, kept)
  return (
    <section className={`dt-list ${listColsClass(extra)} flex flex-col gap-2`} aria-labelledby={label?.by} aria-label={label?.text} data-testid={ids.section}>
      {heading}
      {caption
        ? <div className="dt-top">{caption}<TableHead sort={sort} onSort={onSort} action={action} testId={ids.head} extra={extra} shirt={shirt} bare={bareHead} price={price} /></div>
        : <TableHead sort={sort} onSort={onSort} action={action} testId={ids.head} extra={extra} shirt={shirt} bare={bareHead} price={price} />}
      <ul className="rows m-0 list-none p-0" data-testid={ids.rows} data-sort={sort?.key ?? ''} inert={disabled} aria-busy={disabled} {...listData}>
        {rows.slice(0, shown).map(renderRow)}
      </ul>
      {shown < rows.length && (
        <button type="button" className="btn self-center" data-testid={ids.more} onClick={more}>
          {t('draft.more', { shown, count: rows.length })}
        </button>
      )}
    </section>
  )
}
