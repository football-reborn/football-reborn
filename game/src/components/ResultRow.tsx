// ResultRow: one result of a round, and the order that puts the user's own first.
import type { ReactNode } from 'react'
import { t } from '../i18n/t.ts'

interface Row { homeId: number; awayId: number; homeGoals: number; awayGoals: number }

/** One result: the two sides and the score, the user's row marked with You; a row with a report opens it when tapped. */
export function ResultRow({ row, user, nameOf, testId, open, children }: {
  row: Row; user: number | null; nameOf: (clubId: number) => string; testId: string; children?: ReactNode
  /** the match's report, when the engine keeps its record. */
  open?: () => void
}) {
  const own = row.homeId === user || row.awayId === user
  const fixture = (
    <div className="fixture-cols" data-fit="">
      <span className="text-right" data-name="">{nameOf(row.homeId)}</span>
      <span className="t-data text-center">{t('league.score', { home: row.homeGoals, away: row.awayGoals })}</span>
      <span data-name="">{nameOf(row.awayId)}</span>
    </div>
  )
  return (
    <li
      className={`round-row table-row${own ? ' own-row' : ''}${open ? ' round-row-open' : ''}`} data-testid={testId} data-own={own}
      data-home={row.homeId} data-away={row.awayId} data-score={`${row.homeGoals}-${row.awayGoals}`} data-report={!!open}
    >
      {open ? (
        <button
          type="button" className="round-open" data-testid="btn-open-report" onClick={open}
          aria-label={t('report.open-row', { home: nameOf(row.homeId), away: nameOf(row.awayId), score: t('league.score', { home: row.homeGoals, away: row.awayGoals }) })}
        >{fixture}</button>
      ) : fixture}
      {own && <span className="sr-only">{t('round.you')}</span>}
      {children}
    </li>
  )
}

/** The user's row first, the rest in the engine's order ("dico ovunque"). */
export const ownFirst = <T extends Row>(rows: readonly T[], user: number | null): T[] =>
  [...rows.filter((r) => r.homeId === user || r.awayId === user), ...rows.filter((r) => r.homeId !== user && r.awayId !== user)]
