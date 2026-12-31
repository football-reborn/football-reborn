// LeagueFixtures (WM-34): the division picked on Tables one matchday at a time, stepped with ‹ and ›, under its display date
// (§12.9); each fixture with its score once played, the user's lit. It opens on the matchday to play, or the last one at the
// season's end. A matchday of the user's division later than the next to play, or the first after a window, has Simulate to here,
// which opens the Simulate to dialog with that matchday first; it is disabled, with the reason as its title, while a decision only
// the user can take waits or the game moves on. The user's match leads the matchday's list.
import { useEffect, useRef, useState } from 'react'

import { ownChoice, simulateFrom, waitingOf } from '../app/pacing.ts'
import { useNav } from '../app/screens.ts'
import { CompetitionLabel, leagueTag } from '../components/CompetitionLabel.tsx'
import { ReportOpen } from '../components/ReportOpen.tsx'
import { SimulateDialog } from '../components/SimulateDialog.tsx'
import { useWholeNames } from '../components/useWholeNames.ts'
import { useClubName } from '../components/club-name.ts'
import { formatDate, matchdayDate, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { COMPETITIONS_KEPT, useKept } from '../stores/kept.ts'
import { MATCHDAYS, useLeague } from '../stores/league.ts'
import { useNames } from '../stores/names.ts'

export function LeagueFixtures({ start, division }: { start: number; division: number }) {
  const nav = useNav()
  // Back from a played match's report opens the matchday that was on screen
  const [matchday, setMatchday] = useState(() => {
    const kept = useKept.getState().lists[COMPETITIONS_KEPT]?.matchday
    return useNav.getState().move.back && kept !== undefined && kept >= 1 && kept <= MATCHDAYS ? kept : start
  })
  const career = useCareer((s) => s.career)
  const clubs = useCareer((s) => s.clubs)
  const nameOf = useClubName()
  const mode = useNames((s) => s.mode)
  const fixtures = useLeague((s) => s.fixtures)
  const load = useLeague((s) => s.loadFixtures)
  const busy = useCareer((s) => s.busy)
  const [sheet, setSheet] = useState(false)
  // a fixture whose club's name holds a word wider than its side puts the sides one under the other, the score beside them
  const list = useRef<HTMLUListElement>(null)
  useWholeNames(list, `${matchday}-${division}-${mode}-${fixtures?.matchday}-${fixtures?.division}-${clubs ? 1 : 0}`)
  useEffect(() => { if (career) void load(matchday, career.version, division) }, [load, matchday, career, division])
  useEffect(() => { useKept.getState().keep(COMPETITIONS_KEPT, { matchday }) }, [matchday])
  if (!career) return null
  const ownOf = (f: { homeId: number; awayId: number }) => f.homeId === career.userClubId || f.awayId === career.userClubId
  const rows = fixtures?.matchday === matchday && fixtures.division === division ? [...fixtures.fixtures].sort((a, b) => Number(ownOf(b)) - Number(ownOf(a))) : []
  const from = simulateFrom(career)
  const here = division === career.division && from !== null && matchday >= from
  const waiting = waitingOf(career).length
  const held = busy ? t('tab.go.busy') : ownChoice(career) ? t('league.simulate-held') : null
  return (
    <section data-testid="league-fixtures" data-matchday={matchday}>
      {/* the matchday on screen on the competition label of a league */}
      <p className="m-0 mb-2"><CompetitionLabel tag={leagueTag(division, matchday)} testId="fixtures-label" /></p>
      <div className="flex items-center gap-2">
        <button
          type="button" className="btn" data-testid="btn-matchday-previous" aria-label={t('league.previous-label')} disabled={matchday <= 1}
          onClick={() => setMatchday(matchday - 1)}
        >{t('league.previous')}</button>
        <h2 className="t-label m-0 flex-1 text-center" data-testid="fixtures-matchday">
          {t('league.matchday-date', { matchday, date: formatDate(matchdayDate(career.season, matchday)) })}
        </h2>
        <button
          type="button" className="btn" data-testid="btn-matchday-next" aria-label={t('league.next-label')} disabled={matchday >= MATCHDAYS}
          onClick={() => setMatchday(matchday + 1)}
        >{t('league.next')}</button>
      </div>
      {here && (
        <div className="mt-2 flex justify-end">
          <button
            type="button" className="btn" data-testid="btn-simulate-here" data-matchday={matchday} disabled={busy || career.followed || ownChoice(career)} title={held ?? undefined}
            onClick={() => setSheet(true)}
          >{t('league.simulate')}</button>
        </div>
      )}
      <ul ref={list} className="rows m-0 mt-2 list-none p-0 -mx-4">
        {rows.map((f) => {
          const own = ownOf(f)
          const fixture = (
            <>
              <span className="text-right" data-name="">{nameOf(f.homeId)}</span>
              <span className="t-data text-center">{f.homeGoals === null ? t('league.unplayed') : t('league.score', { home: f.homeGoals, away: f.awayGoals! })}</span>
              <span data-name="">{nameOf(f.awayId)}</span>
            </>
          )
          // a played match opens its report; an unplayed one is the row it was
          if (f.homeGoals === null) {
            return (
              <li key={f.index} className={`fixture-cols table-row${own ? ' own-row' : ''}`} data-testid={`fixture-${f.index}`} data-own={own}
                data-home={f.homeId} data-away={f.awayId} data-score="" data-fit="">
                {fixture}
              </li>
            )
          }
          return (
            <li key={f.index} className={`round-row table-row${own ? ' own-row' : ''} round-row-open`} data-testid={`fixture-${f.index}`} data-own={own}
              data-home={f.homeId} data-away={f.awayId} data-score={`${f.homeGoals}-${f.awayGoals}`}>
              <ReportOpen
                home={nameOf(f.homeId)} away={nameOf(f.awayId)} homeGoals={f.homeGoals} awayGoals={f.awayGoals!}
                onOpen={() => nav.push({ name: 'played-match', match: { division, index: f.index } })}
              ><div className="fixture-cols" data-fit="">{fixture}</div></ReportOpen>
            </li>
          )
        })}
      </ul>
      {sheet && <SimulateDialog season={career.season} matchday={matchday} phase={career.phase} held={waiting > 0} club={career.userClubId !== null} onClose={() => setSheet(false)} />}
    </section>
  )
}
