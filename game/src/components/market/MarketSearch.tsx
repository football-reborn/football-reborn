// The Market's search: useMarketSearch, the rows as the filters, the typed name and the order leave them; MarketFilters, the name
// field, the folded filters and the role chips; MarketTable, the rows in the shared table, each with its talk's status line and
// its key: Offer, Sign or Negotiate.
import { useCallback, useMemo, useState, type ReactNode } from 'react'

import { useCard } from '../../app/screens.ts'
import { marketFilters } from '../../app/filters.ts'
import { preContractTime, signingJoins } from '../../app/offer.ts'
import { rowStatus, type RowStatus } from '../../app/talk-lines.ts'
import { MARK, withNode } from '../DealFacts.tsx'
import { MillionsInput } from '../MillionsInput.tsx'
import { Credits, Money } from '../Money.tsx'
import { PlayerTable, type HeadExtra } from '../PlayerTable.tsx'
import { ReadAs } from '../PositionCode.tsx'
import { inPositionFirst, nextSort, sortRows, withinReach, type TableSortKey } from '../player-table.ts'
import { FilterFold } from '../FilterFold.tsx'
import { Icon } from '../Icon.tsx'
import { useStaged } from '../staged.ts'
import type { Key } from '../../i18n/en.ts'
import { cloneNameText } from '../../i18n/names.ts'
import { useClubName } from '../club-name.ts'
import { positionCode, positionName, t } from '../../i18n/t.ts'
import { useCareer } from '../../stores/career.ts'
import { MARKET_KEPT, useKept } from '../../stores/kept.ts'
import { NO_MARKET_FILTER, expiringRow, nameKey, positionFits, useMarket } from '../../stores/market.ts'
import { useNames } from '../../stores/names.ts'
import type { CareerView, CloneRowView, NegotiationView, Role, Slot } from '../../worker/protocol.ts'
import { ROLES, SLOT_ORDER } from '../../app/roles.ts'
import { TableRow, type RowAction } from '../TableRow.tsx'

/** Reset under the folded panel: every filter in the panel back to any; the role chips stand outside it. */
const PANEL_CLEAR = { position: null, freeOnly: false, minAge: null, maxAge: null, listedOnly: false, loanOnly: false, expiringOnly: false, maxValueK: null, maxWageSeasonK: null } as const
const NO_ROWS: CloneRowView[] = []
/** The rows a page of the search holds; Show more adds as many. */
const MARKET_PAGE = 20
/** The rows the search pane's first frame draws, at 390 × 844 and on the tablet; the page follows a task later. */
const FIRST_VIEW = 5
/** The stage key of the filters' options: drawn a task after the search pane's first frame, and kept while the pane shows. */
const OPTIONS = 'market-options'
const AGES = Array.from({ length: 25 }, (_, i) => 16 + i)

/** the Market's entry in useKept. */
const KEPT = MARKET_KEPT
const keepShown = (n: number) => useKept.getState().keep(KEPT, { shown: n })
const keepFold = (fold: boolean) => useKept.getState().keep(KEPT, { fold })

/** The search's state, held by the Market so that the filters and the table, drawn apart, read the same rows. */
export function useMarketSearch(active: boolean) {
  const mode = useNames((s) => s.mode)
  const { view, negotiations, filter, shown, name } = useMarket()
  const kept = useKept((k) => k.lists[KEPT])
  // the rows drawn when the Market was left, read once as it is drawn again
  const [shownAt] = useState(() => kept?.shown ?? 0)
  // null is the market value's order the store gives, with no head marked
  const sort = kept?.sort ?? null
  // the Market's filter: Within your reach leaves out the clones the budget cannot pay; absent is on
  const reach = kept?.reach ?? true
  // the first tap on a head sorts as the draft's first tap on it does
  const onSort = useCallback((key: TableSortKey) => {
    const s = useKept.getState().lists[KEPT]?.sort ?? null
    useKept.getState().keep(KEPT, { sort: nextSort(s ?? { key: key === 'name' ? 'age' : 'name', desc: false }, key) })
  }, [])
  const rows = view?.rows ?? NO_ROWS
  const c = view?.counters ?? null
  // the rows whose shown name holds the Name field's text; each name's key read once per rows and mode, and only while a name is
  // typed, so the tab's first frame does no more than before (P6)
  const q = nameKey(name.trim())
  const searching = q !== ''
  const keys = useMemo(() => (searching ? rows.map((r) => nameKey(cloneNameText(r.name, mode))) : null), [rows, mode, searching])
  const matching = useMemo(() => (keys ? rows.filter((_, i) => keys[i].includes(q)) : rows), [rows, keys, q])
  // the rows drawn are free agents only when they were read with Free agents set, so the rows of the filter before keep their clubs
  // until the new rows come
  const freeRows = shown?.freeOnly === true
  // the search holds free agents alone, who need no fee: it offers no choice of reach
  const freeAlone = freeRows && !shown?.listedOnly && !shown?.loanOnly && !shown?.expiringOnly
  // the clones of the user's own talks as the buyer, open or ended this window, whose rows say how they stand
  const talked = useMemo(() => new Set([...(negotiations?.items ?? []), ...(negotiations?.ended ?? [])].filter((n) => n.side === 'buyer').map((n) => n.cloneId)), [negotiations])
  // the season whose end frees a clone the user can sign now with no fee, null out of the pre-contracts' time (WM-253)
  const freeSeason = useCareer((s) => (s.career && preContractTime(s.career.phase) ? s.career.season : null))
  // Within your reach leaves out the clones the budget cannot pay, never one of the user's talks; a name typed, All or no counters
  // read keep every matching row
  const named = useMemo(
    () => (searching || !reach || !c ? matching : withinReach(matching, c.budgetK - c.committedK, talked,
      freeSeason === null ? undefined : (r) => expiringRow(r, freeSeason))),
    [matching, searching, reach, c, talked, freeSeason],
  )
  // the head's order when one is marked, the store's order (value, highest first) otherwise, with a clone out of position after those
  // in it and each group in the input order
  const sorted = useMemo(() => (sort ? sortRows(named, sort, mode) : inPositionFirst(named)), [named, sort, mode])
  // the count of rows drawn follows what the user chose (the sort, the reach filter, the name typed, the filter the rows were read
  // with), not the rows, so the rows read again after an offer keep the rows drawn and the row offered for stays in view with its
  // status
  const pageKey = `${JSON.stringify(sort)}|${reach}|${mode}|${q}|${shown ? JSON.stringify(shown) : ''}`
  const atShown = filter.position !== null && named[0]?.at?.slot === filter.position   // the rows read for the position chosen, not the list before it
  const atMain = atShown ? named.filter((r) => r.mainPosition === filter.position).length : 0
  const atOther = named.length - atMain
  const options = useStaged(active ? OPTIONS : null)
  return { filter, shown, name, fold: kept?.fold ?? false, shownAt, sort, reach, onSort, searching, named, sorted, pageKey, freeRows, freeAlone, atShown, atMain, atOther, options }
}
type Search = ReturnType<typeof useMarketSearch>

export function MarketFilters({ search, steady, hidden, limit }: {
  search: Search
  /** The class that keeps the panes invisible until the counters over them stand. */
  steady: string
  hidden: boolean
  /** Why the offers wait: the user's negotiations at their maximum (WM-92). */
  limit: string | null
}) {
  const { filter, name, fold, searching, named, freeRows, options } = search
  const { view, setName, setFilter } = useMarket()
  const version = useCareer((s) => s.career?.version ?? -1)
  const change = (f: Parameters<typeof setFilter>[0]) => { void setFilter(f, version) }
  const num = (v: string): number | null => (v === '' || !Number.isFinite(Number(v)) ? null : Math.max(0, Number(v)))
  // the highest value typed in millions, kept in thousands
  const millions = (v: string): number | null => (v === '' || !Number.isFinite(Number(v)) ? null : Math.max(0, Math.round(Number(v) * 1000)))
  return (
    <div className={`market-tools${steady}`} hidden={hidden}>
        <section className="flex flex-col gap-3" aria-label={t('squad.filters')}>
          <div className="market-lead">
            <label className="search-field market-name">
              <Icon name="search" className="text-muted" />
              <input
                className="field" data-testid="input-market-name" type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false}
                aria-label={t('market.name')} placeholder={t('market.name')} maxLength={60} value={name} onChange={(e) => setName(e.target.value)}
              />
            </label>
            <FilterFold id="market" filters={marketFilters(filter)} onReset={() => { setName(''); change(PANEL_CLEAR) }} open={fold} onOpen={keepFold} sheet={{ title: t('market.filters-title'), done: t(freeRows ? 'market.filters-show-free' : 'market.filters-show', { count: named.length }) }}>
          <div className="grid grid-cols-2 gap-3 min-[700px]:grid-cols-4">
            <label className="flex flex-col gap-1">
              <span className="t-label text-muted">{t('squad.position')}</span>
              <select className="field" data-testid="select-market-position" value={filter.position ?? ''} onChange={(e) => change({ position: (e.target.value || null) as Slot | null })}>
                <option value="">{t('squad.position.all')}</option>
                {(options ? SLOT_ORDER.filter((x) => positionFits(filter.role, x)) : SLOT_ORDER.filter((x) => x === filter.position)).map((s) => <option key={s} value={s}>{positionCode(s)} · {positionName(s)}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="t-label text-muted">{t('market.min-age')}</span>
              <select className="field" data-testid="select-market-min-age" value={filter.minAge ?? ''} onChange={(e) => change({ minAge: num(e.target.value) })}>
                <option value="">{t('market.age.any')}</option>
                {(options ? AGES.filter((x) => filter.maxAge === null || x <= filter.maxAge) : AGES.filter((x) => x === filter.minAge)).map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="t-label text-muted">{t('market.max-age')}</span>
              <select className="field" data-testid="select-market-max-age" value={filter.maxAge ?? ''} onChange={(e) => change({ maxAge: num(e.target.value) })}>
                <option value="">{t('market.age.any')}</option>
                {(options ? AGES.filter((x) => filter.minAge === null || x >= filter.minAge) : AGES.filter((x) => x === filter.maxAge)).map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="t-label text-muted">{t('market.max-value')}</span>
              <span className="money-field">
                <Credits />
                <MillionsInput
                  className="field t-data" data-testid="input-market-max-value"
                  value={filter.maxValueK === null ? '' : String(filter.maxValueK / 1000)} onText={(text) => change({ maxValueK: millions(text) })}
                />
                <span aria-hidden="true">{t('money.unit-millions')}</span>
              </span>
            </label>
            <label className="flex flex-col gap-1">
              <span className="t-label text-muted">{t('market.max-wage')}</span>
              <span className="money-field">
                <Credits />
                <input
                  className="field t-data" data-testid="input-market-max-wage" type="number" inputMode="numeric" min={0} step={10}
                  value={filter.maxWageSeasonK ?? ''} onChange={(e) => change({ maxWageSeasonK: num(e.target.value) })}
                />
                <span aria-hidden="true">{t('money.unit-thousands')}</span>
              </span>
            </label>
            <div className="col-span-2 grid grid-cols-2 items-center gap-x-6 self-end sm:flex sm:flex-wrap" role="group" aria-labelledby="market-availability">
              <span id="market-availability" className="t-label text-muted col-span-2 w-full">{t('market.availability')}</span>
              <label className="flex min-h-11 items-center gap-2">
                <input type="checkbox" className="h-5 w-5" data-testid="check-market-listed" checked={filter.listedOnly} onChange={(e) => change({ listedOnly: e.target.checked })} />
                <span>{t('market.listed')}</span>
              </label>
              <label className="flex min-h-11 items-center gap-2">
                <input type="checkbox" className="h-5 w-5" data-testid="check-market-loan" checked={filter.loanOnly} onChange={(e) => change({ loanOnly: e.target.checked })} />
                <span>{t('market.loan-listed')}</span>
              </label>
              <label className="flex min-h-11 items-center gap-2">
                <input type="checkbox" className="h-5 w-5" data-testid="check-market-expiring" checked={filter.expiringOnly} onChange={(e) => change({ expiringOnly: e.target.checked })} />
                <span>{t('market.expiring')}</span>
              </label>
              <label className="flex min-h-11 items-center gap-2">
                <input type="checkbox" className="h-5 w-5" data-testid="check-market-free" checked={filter.freeOnly} onChange={(e) => change({ freeOnly: e.target.checked })} />
                <span>{t('market.club.free')}</span>
              </label>
            </div>
          </div>
          </FilterFold>
            <div className="chips" role="group" aria-label={t('squad.role')}>
              {([null, ...ROLES] as (Role | null)[]).map((r) => (
                <button
                  key={r ?? 'all'} type="button" className="btn chip" data-testid={`btn-market-role-${r ?? 'all'}`} aria-pressed={filter.role === r}
                  onClick={() => change({ role: r })}
                >{r ? <ReadAs shown={t(`squad.role.${r}` as Key)} said={t(`role.${r}` as Key)} /> : t('squad.role.all')}</button>
              ))}
            </div>
          </div>
        </section>
        {limit !== null && (
          <p className="m-0 mt-4 text-muted" data-testid="market-offer-reason" data-reason="negotiation-limit">{limit}</p>
        )}
        {view && searching && named.length === 0 && (
          <p className="m-0 mt-3 flex flex-wrap items-center gap-x-3" data-testid="market-none">
            <span>{t('market.none')}</span>
            <button type="button" className="btn-text" data-testid="btn-market-reset-all" onClick={() => { setName(''); change(NO_MARKET_FILTER) }}>{t('filters.reset')}</button>
          </p>
        )}
      </div>
  )
}

export function MarketTable({ search, career, mine, steady, hidden, limited, closed, onOffer }: {
  search: Search; career: CareerView
  /** The user's open talks as the buyer, by clone. */
  mine: ReadonlyMap<number, NegotiationView>
  steady: string; hidden: boolean
  /** The user's negotiations at their maximum: only Negotiate goes on. */
  limited: boolean
  /** No row offers: the user has no club, or no deal can be agreed today. */
  closed: boolean
  onOffer: (cloneId: number) => void
}) {
  const { filter, shown, shownAt, sort, reach, onSort, searching, named, sorted, pageKey, freeRows, freeAlone, atShown, atMain, atOther } = search
  const { view, negotiations, version: viewVersion, negotiationsVersion } = useMarket()
  const version = career.version
  const clubName = useClubName()
  const openCard = useCard((s) => s.open)
  // Search's line under the rows, named once in the head; the value marked as the order the list opens in, which has no column of
  // its own (on the phone the six number cells and Offer leave no room for one). With Free agents set the head names the value
  // alone. Read when the screen is drawn, so a language change renames it.
  const searchExtra: readonly HeadExtra[] = [{ key: 'club', label: t('table.extra.club') }, { key: 'value', label: t('table.extra.value') }]
  const searchExtraFree: readonly HeadExtra[] = [searchExtra[1]]
  // the last talk of the window's ended talks, oldest first, that the user's purchase or loan lost, by clone
  const endedBy = useMemo(() => {
    const m = new Map<number, NegotiationView>()
    for (const n of negotiations?.ended ?? []) if (n.side === 'buyer' && n.status !== 'completed') m.set(n.cloneId, n)
    return m
  }, [negotiations])
  // each row's talks mark, by clone
  const marks = useMemo(() => new Map((view?.talks ?? []).map((m) => [m.cloneId, m])), [view])
  // a row's one status line: the user's open talk for the clone, else its last ended talk as the buyer, else none
  const statusOf = (r: CloneRowView): { state: RowStatus['state']; node: ReactNode; text: string; notForSale: boolean } | null => {
    const n = mine.get(r.cloneId) ?? endedBy.get(r.cloneId)
    if (!n) return null
    const s = rowStatus(n, clubName, () => MARK)
    return { state: s.state, notForSale: n.end === 'not-for-sale', text: rowStatus(n, clubName).text, node: s.moneyK === null ? s.text : withNode(s.text, <Money k={s.moneyK} />) }
  }
  // the user's purchases agreed outside a window, by clone: the window each joins in. WM-253: a pre-contract's arrival, on a free
  // at the start of next season; a clone who moved this season, next season
  const arriving = new Map((negotiations?.ended ?? []).filter((n) => n.status === 'completed' && n.side === 'buyer' && n.joins)
    .map((n) => [n.cloneId, n.kind === 'pre-contract' ? 'free' as const : n.nextSeason ? 'next' as const : n.joins!.window]))
  // another club's purchase open for a row's clone tags it In talks and leaves its key; a deal agreed, a renewal, another club's
  // signing or a move this season names itself on the row, which offers no key
  const barOf = (r: CloneRowView) => (mine.has(r.cloneId) ? null : marks.get(r.cloneId)?.bar ?? null)
  const actionOf = (r: CloneRowView): RowAction | null =>
    closed || r.academy || arriving.has(r.cloneId) || barOf(r) !== null ? null
      : mine.has(r.cloneId) ? 'negotiate' : r.clubId === null ? 'sign' : 'offer'
  // WM-245: a free agent's row whose signing or open talk offers says the window a signing agreed now joins in
  const joinsOf = (r: CloneRowView, action: RowAction | null) =>
    action !== null && r.clubId === null ? signingJoins(career.phase, career.season) : null
  return (
    <div className={steady} hidden={hidden} data-testid="market-search" data-current={view !== null && viewVersion === version && negotiationsVersion === version}>
        <div className="mt-3 market-table-wrap">
          <PlayerTable
            // the pane hidden draws no row, and shown again starts from its first view (P6)
            rows={hidden ? NO_ROWS : sorted} pageKey={hidden ? NO_ROWS : pageKey} firstView={FIRST_VIEW} page={MARKET_PAGE} sort={sort} onSort={onSort} action
            kept={{ n: shownAt, set: keepShown }}
            extra={freeRows ? searchExtraFree : searchExtra} bareHead price
            ids={{ section: 'market-table', head: 'market-head', rows: 'market-list', more: 'btn-market-more' }} label={{ text: t('market.tab.search') }}
            // the filter and the career version the rows were read with, and whether that version is the current one, so a reader
            // waits for its filter's rows and, after a command, for the rows read after it
            listData={{ 'data-filter': shown ? JSON.stringify(shown) : '', 'data-version': String(viewVersion), 'data-current': String(view !== null && viewVersion === version) }}
            caption={
              <>
                <p className="t-label m-0 flex flex-wrap items-center gap-x-3 py-1 text-muted" data-testid="market-count" data-count={named.length}>
                  <span>{t(freeRows ? 'market.count-free' : 'squad.count', { count: named.length })}</span>
                  {!searching && !freeAlone && (
                    <span role="group" className="flex flex-wrap items-center" aria-label={t('market.tab.search')}>
                      <button
                        type="button" className={reach ? 'text-key min-h-11 cursor-pointer px-2 text-text' : 'btn-text underline'}
                        data-testid="btn-market-reach" aria-pressed={reach} onClick={() => useKept.getState().keep(KEPT, { reach: true })}
                      >{t('market.reach')}</button>
                      <button
                        type="button" className={!reach ? 'text-key min-h-11 cursor-pointer px-2 text-text' : 'btn-text underline'}
                        data-testid="btn-market-reach-all" aria-pressed={!reach} onClick={() => useKept.getState().keep(KEPT, { reach: false })}
                      >{t('market.reach.all')}</button>
                    </span>
                  )}
                </p>
                {atShown && (
                  <p className="t-label m-0 py-1 text-muted" data-testid="market-at-count" data-main={atMain} data-other={atOther}>
                    <ReadAs
                      shown={t('squad.at-count', { position: positionCode(filter.position!), main: atMain, other: atOther })}
                      said={t('squad.at-count', { position: positionName(filter.position!), main: atMain, other: atOther })}
                    />
                  </p>
                )}
              </>
            }
            renderRow={(r) => {
              const action = actionOf(r)
              return (
                <TableRow
                  key={r.cloneId} row={r} onOpen={openCard} club={r.clubId === null ? undefined : clubName(r.clubId)} shirt={false} keyGap noClub={freeRows}
                  action={action} actionDisabled={action !== 'negotiate' && limited} onAction={onOffer}
                  note={arriving.has(r.cloneId) ? t(`market.pending.${arriving.get(r.cloneId)!}` as Key) : undefined}
                  joins={joinsOf(r, action)?.window}
                  inTalks={(marks.get(r.cloneId)?.others ?? 0) > 0 && barOf(r) === null} bar={arriving.has(r.cloneId) ? null : barOf(r)}
                  next={marks.get(r.cloneId)?.nextSeason === true} status={statusOf(r)}
                  expiring={expiringRow(r, career.season)}
                />
              )
            }}
          />
        </div>
    </div>
  )
}
