// SimulateDialog (runtime-design §7.4): Simulate to's sheet, opened from Home's Next row or from a matchday of Tables › Fixtures.
// It offers the end of the window, the next decision and the season end and, opened from Fixtures, that matchday first, which stops
// with it next to play. Inside a window the first choice is 'window-end' (End of the window), which passes the window's days;
// outside one it is 'next-window' (Next window). A choice closes the sheet and runs on Home (simulateTo), where the progress and
// Stop show. WM-259: while a decision waits on Home the sheet opens held, the other targets off and Season end focused. One line
// under each choice saying what it plays.
import { Fragment } from 'react'

import { simulateTo } from '../app/advance.ts'
import type { Key } from '../i18n/en.ts'
import { formatDate, matchdayDate, t } from '../i18n/t.ts'
import type { PhaseView, SimulateTarget } from '../worker/protocol.ts'
import { simulateLine } from './simulate-lines.ts'

const TARGETS = ['next-decision', 'season-end'] as const

export function SimulateDialog({ season, matchday, inWindow = false, held = false, club = true, phase, onClose }: {
  season: number; matchday?: number; inWindow?: boolean; held?: boolean; club?: boolean; phase: PhaseView; onClose: () => void
}) {
  const targets = [inWindow ? 'window-end' : 'next-window', ...TARGETS] as const
  const first = targets[0]
  const go = (target: SimulateTarget) => { onClose(); void simulateTo(target) }
  const matchdayLine = matchday !== undefined ? simulateLine({ matchday }, phase, club) : null
  return (
    <div className="sheet-backdrop" onClick={onClose} onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <div role="dialog" aria-modal="true" aria-labelledby="simulate-title" className="sheet" data-testid="dialog-simulate" onClick={(e) => e.stopPropagation()}>
        <h2 id="simulate-title" className="t-heading m-0 mb-4">{t('simulate.title')}</h2>
        {held && <p className="m-0 mb-3" data-testid="simulate-held">{t('simulate.held')}</p>}
        <div className="flex flex-col gap-3">
          {matchday !== undefined && (
            <Fragment>
              <button
                type="button" className="btn btn-primary" data-testid="btn-simulate-matchday" data-matchday={matchday} autoFocus={!held} onClick={() => go({ matchday })}
                aria-describedby={matchdayLine ? 'simulate-line-matchday' : undefined}
              >
                {t('league.matchday-date', { matchday, date: formatDate(matchdayDate(season, matchday)) })}
              </button>
              {matchdayLine && <p id="simulate-line-matchday" className="m-0 -mt-2 text-muted" data-testid="simulate-line-matchday">{matchdayLine}</p>}
            </Fragment>
          )}
          {targets.map((target) => {
            const line = simulateLine(target, phase, club)
            const id = `simulate-line-${target}`
            return (
              <Fragment key={target}>
                <button
                  type="button" className="btn" data-testid={`btn-simulate-${target}`} disabled={held && target !== 'season-end'}
                  autoFocus={held ? target === 'season-end' : matchday === undefined && target === first}
                  aria-describedby={line ? id : undefined} onClick={() => go(target)}
                >{t(`simulate.${target}` as Key)}</button>
                {line && <p id={id} className="m-0 -mt-2 text-muted" data-testid={id}>{line}</p>}
              </Fragment>
            )
          })}
          <button type="button" className="btn-text" data-testid="btn-simulate-close" onClick={onClose}>{t('app.close')}</button>
        </div>
      </div>
    </div>
  )
}
