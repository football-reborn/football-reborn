// LeagueHonours: a division's or a cup's roll of honour on Tables' Honours pane, every finished season's winner and top scorers
// newest first, the clubs with the most titles, the all-time top scorers and a past season's final table in a sheet. A retired
// clone's name stays a key to his Almanac record (DEC-25, §10.4).
import { useCallback, useEffect, useRef, useState } from 'react'

import { request } from '../app/engine.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { NameKey } from '../components/NameKey.tsx'
import { useClubName } from '../components/club-name.ts'
import { formatDecimal, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useLeague } from '../stores/league.ts'
import type { HonoursTableView, HonoursView } from '../worker/protocol.ts'

/** The history entry the final table sheet adds, so the system Back closes it. */
const TABLE_SHEET = 'fr-honours-sheet'

const signed = (n: number) => (n > 0 ? `+${formatDecimal(n)}` : formatDecimal(n))

export function LeagueHonours({ competition, title }: { competition: number; title: string }) {
  const version = useCareer((s) => s.career?.version ?? 0)
  const user = useCareer((s) => s.career?.userClubId ?? null)
  const nameOf = useClubName()
  const held = useLeague((s) => s.honours[competition] ?? null)
  const load = useLeague((s) => s.loadHonours)
  useEffect(() => { void load(competition, version) }, [load, competition, version])
  const [allSeasons, setAllSeasons] = useState(false)
  const [tableSeason, setTableSeason] = useState<number | null>(null)
  const [table, setTable] = useState<HonoursTableView | null>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (tableSeason === null) return
    let live = true
    void request<HonoursTableView>({ kind: 'query', body: { type: 'honours-table', season: tableSeason, division: competition } })
      .then((v) => { if (live) setTable(v) }, () => undefined)
    return () => { live = false }
  }, [tableSeason, competition])

  const openTable = useCallback((season: number) => {
    try { history.pushState({ [TABLE_SHEET]: true }, '') } catch { /* no history: Close and a tap outside still close it */ }
    setTable(null)
    setTableSeason(season)
  }, [])

  const closeTable = useCallback(() => {
    const state: unknown = history.state
    if (state && typeof state === 'object' && TABLE_SHEET in state) history.back()
    setTableSeason(null)
  }, [])

  useEffect(() => {
    if (tableSeason === null) return
    const onPop = () => setTableSeason(null)
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [tableSeason])

  useEffect(() => { if (tableSeason !== null) closeRef.current?.focus() }, [tableSeason])

  if (!held || held.version !== version) return null
  const view: HonoursView = held.view
  const seasons = [...view.seasons].sort((a, b) => b.season - a.season)
  const listed = allSeasons ? seasons : seasons.slice(0, 10)
  const newestEmptyBest = seasons.reduce<number | null>(
    (newest, s) => (s.best.length === 0 && (newest === null || s.season > newest) ? s.season : newest), null,
  )
  const scorersFrom = newestEmptyBest === null ? null : newestEmptyBest + 1

  const scorersPart = view.scorers.length > 0 ? (
    <section>
      <h3 className="t-label m-0 mb-1">{t('honours.scorers')}</h3>
      {scorersFrom !== null && (
        <p className="t-label m-0 mb-1 text-muted" data-testid="honours-scorers-from">
          {t('honours.scorers-from', { season: scorersFrom })}
        </p>
      )}
      <ul className="rows m-0 list-none p-0 -mx-4" data-testid="honours-scorers">
        <li className="scorer-cols table-head t-label text-muted" aria-hidden="true">
          <span>{t('league.head.position')}</span><span>{t('prematch.col.player')}</span><span>{t('league.head.goals')}</span>
        </li>
        {view.scorers.map((r, i) => (
          <li
            key={r.cloneId} className={`scorer-cols table-row${r.clubId === user ? ' own-row' : ''}`}
            data-testid={`honours-scorer-${r.cloneId}`} data-goals={r.goals} data-retired={r.retired} data-club={r.clubId ?? ''}
          >
            <span className="t-data">{t('league.number', { value: i + 1 })}</span>
            <span className="min-w-0">
              <span className="block font-semibold">{r.name ? <NameKey cloneId={r.cloneId} name={r.name} /> : null}</span>
              <span className="t-label text-muted">{r.retired ? t('honours.retired') : nameOf(r.clubId)}</span>
            </span>
            <span className="t-data font-semibold">{r.goals}</span>
          </li>
        ))}
      </ul>
    </section>
  ) : null

  const titlesPart = view.titles.length > 0 ? (
    <section>
      <h3 className="t-label m-0 mb-1">{t('honours.titles')}</h3>
      <ul className="rows m-0 list-none p-0 -mx-4" data-testid="honours-titles">
        <li className="scorer-cols table-head t-label text-muted" aria-hidden="true">
          <span>{t('league.head.position')}</span><span>{t('league.head.club')}</span><span>{t('honours.titles-head')}</span>
        </li>
        {view.titles.slice(0, 10).map((x, i) => (
          <li key={x.clubId} className="scorer-cols honours-title table-row" data-testid={`honours-title-${x.clubId}`} data-titles={x.titles}>
            <span className="t-data">{t('league.number', { value: i + 1 })}</span>
            <span className="min-w-0 font-semibold">{nameOf(x.clubId)}</span>
            <span className="t-data font-semibold">{x.titles}</span>
          </li>
        ))}
      </ul>
    </section>
  ) : null

  return (
    <section data-testid="honours" data-competition={competition}>
      {seasons.length === 0 ? (
        <div className="honours-side">
          <EmptyState text={t('honours.none')} testId="honours-none" />
          {scorersPart}
        </div>
      ) : (
        <div className="honours-board">
          <div className="honours-main">
            <h3 className="t-label m-0 mb-1">{t('honours.winners')}</h3>
            <ul className="rows m-0 list-none p-0 -mx-4" data-testid="honours-winners">
              {listed.map((s) => {
                const own = s.winnerId === user
                return (
                  <li
                    key={s.season} className={`honours-season table-row${own ? ' own-row' : ''}`}
                    data-testid={`honours-season-${s.season}`} data-club={s.winnerId}
                  >
                    <div className="honours-season-main">
                      <span className="t-label text-muted">{t('history.season', { season: s.season })}</span>
                      <span className="block font-semibold">{nameOf(s.winnerId)}</span>
                      {s.best.length > 0 && (
                        <p className="m-0">
                          {t('history.scorers', { names: '' })}
                          {s.best.map((x, i) => (
                            <span key={x.cloneId}>
                              {i > 0 ? ', ' : ''}
                              {x.name ? <NameKey cloneId={x.cloneId} name={x.name} /> : null} ({x.goals})
                            </span>
                          ))}
                        </p>
                      )}
                    </div>
                    {s.table && (
                      <button
                        type="button" className="btn" data-testid={`btn-honours-table-${s.season}`}
                        aria-label={`${t('league.tab.table')}: ${t('honours.open-table', { season: s.season })}`}
                        onClick={() => openTable(s.season)}
                      >{t('league.tab.table')}</button>
                    )}
                  </li>
                )
              })}
            </ul>
            {!allSeasons && seasons.length > 10 && (
              <button type="button" className="btn mt-2" data-testid="btn-honours-all" onClick={() => setAllSeasons(true)}>
                {t('honours.all')}
              </button>
            )}
          </div>
          <div className="honours-side">
            {titlesPart}
            {scorersPart}
          </div>
        </div>
      )}
      {tableSeason !== null && (
        <div
          className="sheet-backdrop" data-testid="honours-backdrop" onClick={closeTable}
          onKeyDown={(e) => { if (e.key === 'Escape') closeTable() }}
        >
          <div
            role="dialog" aria-modal="true" aria-labelledby="honours-sheet-title" className="sheet honours-sheet"
            data-testid="honours-sheet" onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center gap-3">
              <h2 id="honours-sheet-title" className="t-heading m-0 flex-1" data-testid="honours-sheet-title">
                {t('honours.table-title', { competition: title, season: tableSeason })}
              </h2>
              <button ref={closeRef} type="button" className="btn-text" data-testid="btn-honours-close" onClick={closeTable}>
                {t('app.close')}
              </button>
            </div>
            <div className="honours-sheet-body">
              {table && (
                <ul className="rows m-0 list-none p-0 -mx-4" data-testid="honours-table">
                  <li className="honours-table-cols table-head t-label text-muted" aria-hidden="true">
                    <span>{t('league.head.position')}</span><span>{t('league.head.club')}</span>
                    <span>{t('league.head.difference')}</span><span>{t('league.head.points')}</span>
                  </li>
                  {table.rows.map((r) => {
                    const own = r.clubId === user
                    return (
                      <li
                        key={r.clubId} className={`honours-table-cols table-row${own ? ' own-row' : ''}`}
                        data-testid={`honours-row-${r.clubId}`} data-position={r.position} data-points={r.points}
                      >
                        <span className="t-data">{t('league.number', { value: r.position })}</span>
                        <span className="min-w-0 font-semibold">{nameOf(r.clubId)}</span>
                        <span className="t-data">{signed(r.goalDifference)}</span>
                        <span className="t-data font-semibold">{r.points}</span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
