// SimulateSaid: what a screen reader hears about a Simulate to run, in one status line outside the part of the app a blocking
// dialog makes inert: its start once while it runs, and when it stops the stop line, the matchdays it counted with the user's wins,
// draws and defeats and his position in the table. Written a moment after the change, as Draft's TurnLine is.
import { useEffect, useState } from 'react'

import { t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useLeague, type Tally } from '../stores/league.ts'
import { useNames } from '../stores/names.ts'
import { stopText, useStopText } from './SimulateStop.tsx'

/** the summary and the position of a stopped run, with a tally and the user still at a club. */
function stopSummary(tally: Tally | null, userClubId: number | null): string[] {
  if (!tally || userClubId === null) return []
  const out = [t('simulate.said.summary', {
    matchdays: t('simulate.said.matchdays', { count: tally.matchdays }),
    won: t('simulate.said.won', { count: tally.won }),
    drawn: t('simulate.said.drawn', { count: tally.drawn }),
    lost: t('simulate.said.lost', { count: tally.lost }),
  })]
  const place = tally.position === null ? undefined : t('simulate.said.places').split(',')[tally.position - 1]
  if (place) out.push(t('simulate.said.position', { place }))
  return out
}

/** the text the status line says now, from the stores as they are: a run's start, a stop's line with its summary and position, or
 *  nothing. */
function saidNow(): string {
  const { progress, stop } = useLeague.getState()
  if (progress !== null) return t('simulate.said.start')
  if (!stop) return ''
  const { career, clubs } = useCareer.getState()
  const text = stopText(stop, career, clubs?.clubs ?? [], useNames.getState().mode)
  return [text, ...stopSummary(stop.tally, career?.userClubId ?? null)].filter((x): x is string => !!x).join(' ')
}

export function SimulateSaid() {
  const progress = useLeague((s) => s.progress)
  const stop = useLeague((s) => s.stop)
  const stopNow = useStopText()
  const userClubId = useCareer((s) => s.career?.userClubId ?? null)
  const text = progress !== null ? t('simulate.said.start')
    : stop ? [stopNow, ...stopSummary(stop.tally, userClubId)].filter((x): x is string => !!x).join(' ')
    : ''
  const [said, setSaid] = useState('')
  useEffect(() => {
    const id = setTimeout(() => setSaid(saidNow()), text ? 300 : 0)
    return () => clearTimeout(id)
  }, [text])
  return <p className="sr-only" role="status" data-testid="simulate-said">{said}</p>
}
