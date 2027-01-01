// Squad (runtime-design §12.1): a club's clones from SquadView in the table every list of clones shares (PlayerTable): each row
// leads with the main position, the shirt number and name and the age, the five visible categories as numbers under their heads,
// and the value and the marks on the line under it, the value named once in the head; another club's condition is not shown.
// Filters by role and position; a tap on a head sorts on it and a second the other way, never by an aggregate or a rating (P3). The
// user's squad opens from the tab; another club's from the Home's next fixture, with Back. A row opens the PlayerCard. The user's
// own Squad is the lineup (LineupEditor): Auto-pick, the starters, bench, stands and academy beside the pitch, the captains and the
// set-piece takers. The list of every clone with its filters is shown only for another club; every clone of the user's opens his
// card from the lineup's lists, whose cards are still read in the background (useSquad) so they open at once. Another club's page
// lists its friendlies of the season under the table, with their dates and results (WM-218). Another club's list keeps its sort,
// its filter panel's fold and its rows drawn (useKept, by club) beside its filters (useSquad) while a Back can return to it, so a
// card's legend page in the Almanac and its Back find the list as it was left. A clone on his club's loan list is marked
// Loan-listed on his row.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

import { squadFilters } from '../app/filters.ts'
import { useCard, useNav } from '../app/screens.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { FilterFold } from '../components/FilterFold.tsx'
import { LineupEditor } from '../components/LineupEditor.tsx'
import { ManagerKey } from '../components/PersonCard.tsx'
import { PlayerTable, type HeadExtra } from '../components/PlayerTable.tsx'
import { ReadAs } from '../components/PositionCode.tsx'
import { DEFAULT_SORT, nextSort, sortRows, type TableSortKey } from '../components/player-table.ts'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { ClubFriendlies } from '../components/FriendliesCard.tsx'
import { TabBar } from '../components/TabBar.tsx'
import type { Key } from '../i18n/en.ts'
import { clubNameText } from '../i18n/names.ts'
import { lowerNoun, positionCode, positionName, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useKept } from '../stores/kept.ts'
import { useNames } from '../stores/names.ts'
import { useSquad } from '../stores/squad.ts'
import type { CloneRowView, Role, Slot } from '../worker/protocol.ts'
import { ROLES, SLOT_ORDER } from '../app/roles.ts'
import { TableRow } from '../components/TableRow.tsx'

const NO_ROWS: CloneRowView[] = []

export function Squad({ clubId, fromCard }: { clubId: number | null; fromCard?: number }) {
  const nav = useNav()
  // opened from the Home's decisions block (Fix the lineup), Back returns to the Home; from the pre-match, to it
  const fromHome = useNav((n) => n.stack.length > 1 && (n.stack[n.stack.length - 2].name === 'home' || n.stack[n.stack.length - 2].name === 'pre-match'))
  const career = useCareer((s) => s.career)
  const clubs = useCareer((s) => s.clubs)
  // the Home's squad only when it was read at this career version
  const seed = useCareer((s) => (s.career && s.squadAt === s.career.version ? s.squad : null))
  const mode = useNames((s) => s.mode)
  const { view, viewAt, shownRole, filter, emptied, open, setFilter } = useSquad(useShallow((s) => ({
    view: s.view, viewAt: s.viewAt, shownRole: s.shownRole, filter: s.filter, emptied: s.emptied, open: s.open, setFilter: s.setFilter,
  })))
  const id = clubId ?? career?.userClubId ?? null
  // this club's list as it was left (its sort, fold and rows drawn), read for the list shown
  const keptId = `squad-${id ?? 'none'}`
  const kept = useKept((k) => k.lists[keptId])
  const [shownAt] = useState(() => useKept.getState().lists[keptId]?.shown ?? 0)
  // the table's order, as the draft's: by position first; a tap on a head sorts, a second the other way
  const sort = kept?.sort ?? DEFAULT_SORT
  const onSort = useCallback((k: TableSortKey) => useKept.getState().keep(keptId, { sort: nextSort(useKept.getState().lists[keptId]?.sort ?? DEFAULT_SORT, k) }), [keptId])
  const keepShown = useCallback((n: number) => useKept.getState().keep(keptId, { shown: n }), [keptId])
  const keepFold = useCallback((fold: boolean) => useKept.getState().keep(keptId, { fold }), [keptId])
  const own = id !== null && id === career?.userClubId
  const back = () => {
    nav.back()
    // the card again over the screen it was opened on, as the legend's page does
    if (fromCard !== undefined) useCard.getState().open(fromCard, useNav.getState().move.y)
  }
  useEffect(() => { if (id !== null) void open(id, seed, career?.version ?? 0) }, [id, open, seed, career?.version])
  const openCard = useCard((s) => s.open)
  const club = clubs?.clubs.find((c) => c.clubId === id) ?? null
  const listed = view && view.clubId === id ? view.rows : NO_ROWS
  const rows = useMemo(() => sortRows(listed, sort, mode), [listed, sort, mode])
  // another club's line under the rows, named once in the head; read when the screen is drawn
  const squadExtra: readonly HeadExtra[] = [{ key: 'value', label: t('table.extra.value'), cell: true }]
  const emptyText = emptied === 'role'
    ? t('squad.empty.role', { role: lowerNoun(t(`role.${filter.role}` as Key)) })
    : filter.role
      ? <ReadAs
          shown={t('squad.empty.role-position', { role: lowerNoun(t(`role.${filter.role}` as Key)), position: positionCode(filter.position ?? '') })}
          said={t('squad.empty.role-position', { role: lowerNoun(t(`role.${filter.role}` as Key)), position: positionName(filter.position ?? '') })}
        />
      : <ReadAs
          shown={t('squad.empty.position', { position: positionCode(filter.position ?? '') })}
          said={t('squad.empty.position', { position: positionName(filter.position ?? '') })}
        />
  const managerLine = id === null ? null : <p className={own ? 'm-0 text-muted text-right' : 'm-0 mb-3 text-muted'} data-testid="squad-manager"><ManagerKey clubId={id} line /></p>
  const atShown = filter.position !== null && rows[0]?.at?.slot === filter.position   // the rows read for the position chosen, not the list before it
  const atMain = atShown ? rows.filter((r) => r.mainPosition === filter.position).length : 0
  const atOther = rows.length - atMain
  return (
    <ScreenFrame
      name="squad" title={club ? clubNameText(club, mode) : t('squad.title')} onBack={own && !fromHome && fromCard === undefined ? undefined : back}
      tabs={own ? <TabBar current="squad" /> : undefined} wide
    >
      {/* the club's manager, a key to his card: on the user's own Squad over the pitch, at its right, with no age; on another
          club's over its filters */}
      {own ? <LineupEditor pitchHead={managerLine} /> : (
      <div>
      {managerLine}
      <section className="flex flex-col gap-3" aria-label={t('squad.filters')}>
        <div className="chips" role="group" aria-label={t('squad.role')}>
          {([null, ...ROLES] as (Role | null)[]).map((r) => (
            <button
              key={r ?? 'all'} type="button" className="btn chip" data-testid={`btn-role-${r ?? 'all'}`} aria-pressed={filter.role === r}
              onClick={() => void setFilter({ role: r })}
            >{r ? <ReadAs shown={t(`squad.role.${r}` as Key)} said={t(`role.${r}` as Key)} /> : t('squad.role.all')}</button>
          ))}
        </div>
        <FilterFold id="squad" filters={squadFilters(filter.position)} onReset={() => void setFilter({ position: null })} open={kept?.fold ?? false} onOpen={keepFold}>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="t-label text-muted">{t('squad.position')}</span>
            <select
              className="field" data-testid="select-position" value={filter.position ?? ''}
              onChange={(e) => void setFilter({ position: (e.target.value || null) as Slot | null })}
            >
              <option value="">{t('squad.position.all')}</option>
              {SLOT_ORDER.map((s) => <option key={s} value={s}>{positionCode(s)} · {positionName(s)}</option>)}
            </select>
          </label>
        </div>
        </FilterFold>
      </section>
      <p className="t-label text-muted mt-4 mb-1" data-testid="squad-count">{t('squad.count', { count: rows.length })}</p>
      {atShown && (
        <p className="t-label m-0 mb-1 text-muted" data-testid="squad-at-count" data-main={atMain} data-other={atOther}>
          <ReadAs
            shown={t('squad.at-count', { position: positionCode(filter.position!), main: atMain, other: atOther })}
            said={t('squad.at-count', { position: positionName(filter.position!), main: atMain, other: atOther })}
          />
        </p>
      )}
      {view && view.clubId === id && rows.length === 0 && emptied
        ? <EmptyState text={emptyText} action={t('squad.clear')} onAction={() => void setFilter({ role: null, position: null })} />
        : (
          <PlayerTable
            rows={rows} sort={sort} onSort={onSort} pageKey={listed} kept={{ n: shownAt, set: keepShown }}
            ids={{ section: 'squad-table', head: 'squad-head', rows: 'squad-list', more: 'btn-squad-more' }} label={{ text: t('squad.title') }}
            listData={{ 'data-role': shownRole ?? 'all', 'data-current': String(viewAt === (career?.version ?? 0)) }}
            extra={squadExtra} shirt renderRow={(r) => <TableRow key={r.cloneId} row={r} onOpen={openCard} />}
          />
        )}
      {id !== null && <ClubFriendlies clubId={id} />}
      </div>
      )}
    </ScreenFrame>
  )
}
