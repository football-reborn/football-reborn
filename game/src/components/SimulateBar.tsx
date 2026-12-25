// SimulateBar (runtime-design §7.4, §11.5): the foot of Home while `simulate-to` runs: the spinner, the matchday the worker last
// reported, and Stop, which the host honours between two matchdays. In a window it names the market and the day being played, from
// the run's first step.
import { t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { MATCHDAYS, useLeague } from '../stores/league.ts'
import type { PhaseView } from '../worker/protocol.ts'
import { Spinner } from './Spinner.tsx'

const WINDOW_DAYS: Partial<Record<PhaseView['name'], number>> = { 'summer-window': 21, 'winter-window': 10 }

/** the window day the run is playing: the one after the day it last passed, the one it is about to enter, or the one it started on. */
function marketDay(start: PhaseView | undefined, live: { passed: PhaseView; next: PhaseView | null } | null): { day: number; total: number } | null {
  const at = live ? live.next ?? { ...live.passed, day: (live.passed.day ?? 0) + 1 } : start
  const total = at && WINDOW_DAYS[at.name]
  return at && total && at.day !== null && at.day <= total ? { day: at.day, total } : null
}

export function SimulateBar() {
  const cancel = useCareer((s) => s.cancel)
  const progress = useLeague((s) => s.progress)
  const live = useLeague((s) => s.live)
  const start = useCareer((s) => s.career?.phase)
  const market = marketDay(start, live)
  return (
    <>
      <Spinner label={t('home.simulating')} />
      <span className="flex-1" data-testid="simulate-progress" data-matchday={progress ?? 0} data-market-day={market?.day}>
        {market ? t('simulate.market', market) : progress ? t('simulate.progress', { matchday: progress, total: MATCHDAYS }) : t('home.simulating')}
      </span>
      <button type="button" className="btn" data-testid="btn-cancel" onClick={() => void cancel()}>{t('home.cancel')}</button>
    </>
  )
}
