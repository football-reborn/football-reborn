// a side's scorers on the result screen and on a cup tie, one line each with his count after the name when he scored more than
// once. The count reads "×3", so it does not read as part of the clone's code ("Ásgeir DMF-1 3").
import { t } from '../i18n/t.ts'
import type { GoalView } from '../worker/protocol.ts'
import { NameKey } from './NameKey.tsx'
import { minuteLabel } from './match/clock.ts'
import { scorerLines } from './scorers.ts'

export function ScorerList({ goals, side, testId, itemTestId, className = 'm-0 list-none p-0', minutes = false }: {
  goals: readonly GoalView[]; side: 'home' | 'away'; testId: string; itemTestId: string; className?: string
  /** each scorer's goals' minutes in place of the ×N count. */
  minutes?: boolean
}) {
  return (
    <ul className={className} data-testid={testId}>
      {scorerLines(goals, side).map((l) => (
        <li key={l.own ? (l.cloneId !== null ? `og-${l.cloneId}` : 'own') : l.cloneId} data-testid={itemTestId} data-goals={l.goals}>
          <span data-testid="scorer-name">
            {l.own && l.cloneId !== null && l.name
              ? <><NameKey cloneId={l.cloneId} name={l.name} /> <span className="t-label text-muted" data-testid="scorer-og">{t('result.og')}</span></>
              : l.cloneId !== null && l.name ? <NameKey cloneId={l.cloneId} name={l.name} /> : t('result.own-goal')}
          </span>
          {minutes
            ? <> <span className="t-data text-muted" data-testid="scorer-minutes">{l.minutes.map((m) => minuteLabel(m.minute, m.plus)).join(', ')}</span></>
            : l.goals > 1 && <> <span className="t-data" data-testid="scorer-count">{t('result.goal-count', { count: l.goals })}</span></>}
        </li>
      ))}
    </ul>
  )
}
