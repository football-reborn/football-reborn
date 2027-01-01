// LeagueTable (WM-35): a division in table order, each row its position, club, played, won, drawn, lost, goal difference and
// points; the user's row lit, bold and marked You. Season complete passes `mark` for the places of WM-127 and WM-128. Another
// club's name opens its Squad, the table of its clones, whose rows open the cards that make offers in a window.
import type { ReactNode } from 'react'
import { useNav } from '../app/screens.ts'
import { divisionZones, zoneText } from '../app/table-zones.ts'
import { formatDecimal, t } from '../i18n/t.ts'
import { useClubName } from './club-name.ts'
import { useCareer } from '../stores/career.ts'
import type { StandingRowView } from '../worker/protocol.ts'

const signed = (n: number) => (n > 0 ? `+${formatDecimal(n)}` : formatDecimal(n))

export function LeagueTable({ rows, mark, prefix = 'table-row-', division, moves, links = true, listTestId, names, userClubId }: {
  rows: StandingRowView[]; mark?: (position: number) => ReactNode; prefix?: string; division?: number
  /** the places each row's club gained since the matchday before, parallel to `rows`; given, the table shows the move column. */
  moves?: readonly number[]
  /** false renders every club's name as plain text, with no Squad button. */
  links?: boolean
  /** overrides the `data-testid` of the list. */
  listTestId?: string
  /** names each club; the career's clubs by default. */
  names?: (clubId: number | null | undefined) => string
  /** the club marked as the user's; the career's club by default. */
  userClubId?: number | null
}) {
  const nameOf = useClubName()
  const user = useCareer((s) => s.career?.userClubId ?? null)
  const push = useNav((n) => n.push)
  const clubName = names ?? nameOf
  const ownId = userClubId === undefined ? user : userClubId
  const zones = division === undefined ? [] : divisionZones(division, rows.length)
  const zoneOf = (position: number) => zones.find((z) => position >= z.from && position <= z.to)?.zone
  const live = moves !== undefined
  return (
    <>
      {/* the zone legend stands above the table's head, so a reader sees the places before the rows. */}
      {zones.length > 0 && (
        <ul className="table-legend" data-testid="table-legend">
          {zones.map((z) => (
            <li key={z.zone} data-zone={z.zone} className={`zone-${z.zone}`}>
              <span className="zone-swatch" aria-hidden="true" />
              <span className="t-data">{`${z.from}–${z.to}`}</span>
              <span>{zoneText(z.zone)}</span>
            </li>
          ))}
        </ul>
      )}
      <ul className={`rows m-0 list-none p-0 -mx-4${live ? ' table-live' : ''}`} data-testid={listTestId ?? (prefix === 'table-row-' ? 'league-table' : 'cup-group-table')}>
        <li className={`table-cols table-head t-label text-muted${live ? ' table-live' : ''}`} aria-hidden="true">
          <span>{t('league.head.position')}</span><span>{t('league.head.club')}</span>
          {live && <span />}
          <span>{t('league.head.played')}</span>
          <span className={live ? 'live-wdl' : undefined}>{t('league.head.won')}</span>
          <span className={live ? 'live-wdl' : undefined}>{t('league.head.drawn')}</span>
          <span className={live ? 'live-wdl' : undefined}>{t('league.head.lost')}</span>
          <span>{t('league.head.difference')}</span><span>{t('league.head.points')}</span>
        </li>
        {rows.map((r, i) => {
          const own = r.clubId === ownId, club = clubName(r.clubId), zone = zoneOf(r.position)
          const move = live ? moves[i] ?? 0 : 0
          const moveText = !live || move === 0 ? '' : move > 0 ? t('live.move.up', { count: move }) : t('live.move.down', { count: -move })
          const moveLabel = !live || move === 0 ? '' : move > 0 ? t('live.up', { count: move }) : t('live.down', { count: -move })
          const label = [t('league.row-label', { position: r.position, club, played: r.played, points: r.points, count: r.points }), zone ? zoneText(zone) : '', moveLabel]
            .filter(Boolean).join(', ')
          return (
            <li
              key={r.clubId} className={`table-cols table-row${own ? ' own-row' : ''}${zone ? ` zone-row zone-${zone}` : ''}${live ? ' table-live' : ''}`} data-testid={`${prefix}${r.clubId}`}
              data-own={own} data-zone={zone} data-position={r.position} data-played={r.played} data-points={r.points} data-move={live ? move : undefined}
              aria-label={label}
            >
              <span className="t-data">{t('league.number', { value: r.position })}</span>
              <span className="club-name">
                {own || !links ? <span>{club}</span> : (
                  <button
                    type="button" className="club-link" data-testid={`btn-club-squad-${r.clubId}`} aria-label={t('league.open-squad', { club })}
                    onClick={() => push({ name: 'squad', clubId: r.clubId })}
                  >{club}</button>
                )}
                {own && <span className="tag tag-own ml-2" data-testid="you">{t('league.you')}</span>}
                {mark?.(r.position)}
              </span>
              {live && (
                <span
                  className={`t-data${move > 0 ? ' text-success' : move < 0 ? ' text-danger' : ''}`} data-testid="live-move"
                >{moveText}</span>
              )}
              <span className="t-data">{r.played}</span>
              <span className={`t-data${live ? ' live-wdl' : ''}`}>{r.won}</span>
              <span className={`t-data${live ? ' live-wdl' : ''}`}>{r.drawn}</span>
              <span className={`t-data${live ? ' live-wdl' : ''}`}>{r.lost}</span>
              <span className="t-data">{signed(r.goalsFor - r.goalsAgainst)}</span><span className="t-data font-semibold">{r.points}</span>
            </li>
          )
        })}
      </ul>
    </>
  )
}
