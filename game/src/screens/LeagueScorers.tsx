// LeagueScorers (§10.4): the scorers of the division picked on Tables, most goals first, each named with his club; the same list
// shows a cup's top scorers. A tap anywhere on a row opens the scorer's card.
import { useEffect } from 'react'

import { CardName } from '../components/CardName.tsx'
import { EmptyState } from '../components/EmptyState.tsx'
import { cloneNameText } from '../i18n/names.ts'
import { useClubName } from '../components/club-name.ts'
import { t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useLeague } from '../stores/league.ts'
import { useNames } from '../stores/names.ts'
import type { ScorerRowView } from '../worker/protocol.ts'

/** The scorers listed: the top 20, a season's whole list running to some hundreds of rows. */
const TOP = 20

/** A scorers list: the top 20, the user's clones lit, or the empty line (shared by a division and a cup). */
export function ScorerRows({ rows, testId }: { rows: ScorerRowView[]; testId: string }) {
  const user = useCareer((s) => s.career?.userClubId ?? null)
  const nameOf = useClubName()
  const mode = useNames((s) => s.mode)
  if (rows.length === 0) return <EmptyState text={t('league.scorers-none')} />
  return (
    <ul className="rows m-0 list-none p-0 -mx-4" data-testid={testId}>
      <li className="scorer-cols table-head t-label text-muted" aria-hidden="true">
        <span>{t('league.head.position')}</span><span>{t('prematch.col.player')}</span><span>{t('league.head.goals')}</span>
      </li>
      {rows.slice(0, TOP).map((r, i) => (
        <li key={r.cloneId} className={`scorer-cols table-row${r.clubId === user ? ' own-row' : ''}`} data-testid={`scorer-${r.cloneId}`} data-goals={r.goals} data-club={r.clubId ?? ''}>
          <span className="t-data">{t('league.number', { value: i + 1 })}</span>
          <span className="min-w-0">
            <span className="block font-semibold" data-testid="scorer-name">{r.name ? <CardName cloneId={r.cloneId} name={cloneNameText(r.name, mode)} className="club-link row-link" /> : null}</span>
            <span className="t-label text-muted">{nameOf(r.clubId)}</span>
          </span>
          <span className="t-data font-semibold">{r.goals}</span>
        </li>
      ))}
    </ul>
  )
}

export function LeagueScorers({ division }: { division: number }) {
  const version = useCareer((s) => s.career?.version ?? 0)
  const scorers = useLeague((s) => s.scorers)
  const load = useLeague((s) => s.loadScorers)
  useEffect(() => { void load(version, division) }, [load, version, division])
  if (!scorers || scorers.division !== division) return null
  return <ScorerRows rows={scorers.rows} testId="league-scorers" />
}
