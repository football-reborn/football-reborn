// SimulateDialog (runtime-design §7.4): Simulate to's sheet, opened from Home's Next row or from a matchday of Tables › Fixtures.
// It offers the choices simulateChoices gives for the phase and, opened from Fixtures, that matchday first, which stops with it next
// to play. With a club its four switches say what the user's manager takes during the run, then the targets. A choice closes the
// sheet and runs on Home (simulateTo), where the progress and Stop show. The first target is the sheet's one primary key. WM-259: while a decision waits on Home the sheet opens
// held, every target off unless the manager answers bids and talks, and the first enabled target (else that switch) focused. WM-313:
// under Starters and bench, while it is on, the four lineup policies choose how the manager picks the lineup for this run alone;
// the choice starts from the career's stored policy, lives in the dialog and is never kept on the device. One line under each choice
// saying what it plays. From 900 px wide the switches and the targets stand side by side; Close stays at the sheet's foot.
import { Fragment, useState } from 'react'

import { simulateTo } from '../app/advance.ts'
import { formatDate, matchdayDate, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { SIMULATE_PARTS, useSimulateParts } from '../stores/simulate-parts.ts'
import type { LineupPolicy, PhaseView, SimulateTarget } from '../worker/protocol.ts'
import { PolicyChoice } from './PolicyChoice.tsx'
import { simulateChoices, simulateLine } from './simulate-lines.ts'

export function SimulateDialog({ season, matchday, held = false, club = true, phase, onClose }: {
  season: number; matchday?: number; held?: boolean; club?: boolean; phase: PhaseView; onClose: () => void
}) {
  const choices = simulateChoices(phase, club)
  const first = choices[0]?.target
  const simulateParts = useSimulateParts()
  const talks = simulateParts.talks
  const targetsOn = !held || talks
  const stored = useCareer((s) => s.career?.lineupPolicy ?? 'balanced')
  const [policy, setPolicy] = useState<LineupPolicy>(stored)
  const go = (target: SimulateTarget) => { onClose(); void simulateTo(target, policy) }
  const matchdayLine = matchday !== undefined ? simulateLine({ matchday }, phase, club) : null
  return (
    <div className="sheet-backdrop" onClick={onClose} onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <div role="dialog" aria-modal="true" aria-labelledby="simulate-title" className="sheet" data-testid="dialog-simulate" onClick={(e) => e.stopPropagation()}>
        <h2 id="simulate-title" className="t-heading m-0 mb-4">{t('simulate.title')}</h2>
        <div className="simulate-body" data-club={club}>
          {club && (
            <section role="group" aria-labelledby="simulate-manager" className="mb-4">
              <h3 id="simulate-manager" className="t-label m-0 mb-2">{t('simulate.manager')}</h3>
              <div className="flex flex-col gap-2">
                {SIMULATE_PARTS.map((part) => {
                  const on = simulateParts[part]
                  const label = t(`simulate.part.${part}` as const)
                  return (
                    <Fragment key={part}>
                      <div className="delegate-switch" data-testid={`simulate-part-${part}`} data-on={on}>
                        <span className="delegate-switch-label">{label}</span>
                        <button
                          type="button" role="switch" aria-checked={on} aria-label={`${label}, ${t(on ? 'delegation.on' : 'delegation.off')}`}
                          className="btn chip delegate-key" data-testid={`switch-simulate-${part}`}
                          autoFocus={!targetsOn && part === 'talks'}
                          onClick={() => simulateParts.setPart(part, !on)}
                        >{t(on ? 'delegation.on' : 'delegation.off')}</button>
                      </div>
                      {part === 'lineup' && on && <PolicyChoice value={policy} onChange={setPolicy} label={label} />}
                    </Fragment>
                  )
                })}
              </div>
            </section>
          )}
          <div>
            <h3 id="simulate-until" className="t-label m-0 mb-2">{t('simulate.until')}</h3>
            {held && <p className="m-0 mb-3" data-testid="simulate-held">{t('simulate.held')}</p>}
            <div className="flex flex-col gap-3">
              {matchday !== undefined && (
                <Fragment>
                  <button
                    type="button" className="btn btn-primary" data-testid="btn-simulate-matchday" data-matchday={matchday} disabled={!targetsOn}
                    autoFocus={targetsOn} onClick={() => go({ matchday })}
                    aria-describedby={matchdayLine ? 'simulate-line-matchday' : undefined}
                  >
                    {t('league.matchday-date', { matchday, date: formatDate(matchdayDate(season, matchday)) })}
                  </button>
                  {matchdayLine && <p id="simulate-line-matchday" className="m-0 -mt-2 text-muted" data-testid="simulate-line-matchday">{matchdayLine}</p>}
                </Fragment>
              )}
              {choices.map(({ target, label }) => {
                const line = simulateLine(target, phase, club)
                const id = `simulate-line-${target}`
                return (
                  <Fragment key={target}>
                    <button
                      type="button" className={matchday === undefined && target === first ? 'btn btn-primary' : 'btn'} data-testid={`btn-simulate-${target}`} disabled={!targetsOn}
                      autoFocus={targetsOn && matchday === undefined && target === first}
                      aria-describedby={line ? id : undefined} onClick={() => go(target)}
                    >{t(label)}</button>
                    {line && <p id={id} className="m-0 -mt-2 text-muted" data-testid={id}>{line}</p>}
                  </Fragment>
                )
              })}
            </div>
          </div>
        </div>
        <div className="sheet-foot mt-4 flex justify-end">
          <button type="button" className="btn btn-back" data-testid="btn-simulate-close" onClick={onClose}>{t('app.close')}</button>
        </div>
      </div>
    </div>
  )
}
