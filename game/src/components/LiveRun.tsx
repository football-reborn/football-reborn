// the live panel Home shows in place of its body while a Simulate to run is on: the day the run last passed, the results of the
// user's division's last matchday played and its table, whose rows slide to their new places with an arrow and the places gained or
// lost since the matchday before.
import { useLayoutEffect, useRef } from 'react'

import { CompetitionLabel, leagueTag } from './CompetitionLabel.tsx'
import { useWholeNames } from './useWholeNames.ts'
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import type { LiveRun as LiveRunState } from '../stores/league.ts'
import { useClubName } from './club-name.ts'
import { ResultRow, ownFirst } from './ResultRow.tsx'
import { LeagueTable } from './LeagueTable.tsx'

export function LiveRun({ live }: { live: LiveRunState }) {
  const user = useCareer((s) => s.career?.userClubId ?? null)
  const nameOf = useClubName()
  const round = live.round
  const result = round?.result ?? null
  // below 1000 px the user's own tie moves above the table and the other ties follow it; no own tie, no move
  const ownFixture = result && user !== null
    ? result.fixtures.find((f) => f.homeId === user || f.awayId === user) ?? null
    : null
  const lists = useRef<HTMLElement>(null)
  const ownRef = useRef<HTMLDivElement>(null)
  const shown = (result?.fixtures ?? []).map((r) => `${nameOf(r.homeId)}|${nameOf(r.awayId)}`).join('|')
  useWholeNames(lists, shown)
  useWholeNames(ownRef, shown)
  // the table's rows slide to their new places when a new matchday's table arrives; under reduced motion they jump
  const tableRef = useRef<HTMLElement>(null)
  const flip = useRef<{ matchday: number | null; tops: Map<number, number> } | null>(null)
  const rowsKey = round ? round.table.rows.map((r) => r.clubId).join(',') : ''
  const matchday = result?.matchday ?? null
  useLayoutEffect(() => {
    const section = tableRef.current
    if (!section) return
    const els = [...section.querySelectorAll<HTMLElement>('[data-testid^="live-row-"]')]
    // each row's top inside its list, untouched by a slide still running and by the results appearing above the table (matchday 1)
    const list = section.querySelector<HTMLElement>('[data-testid="live-table"]')
    const tops = new Map<number, number>()
    for (const el of els) {
      const clubId = Number((el.getAttribute('data-testid') ?? '').replace('live-row-', ''))
      tops.set(clubId, el.offsetTop - (list && el.offsetParent !== list ? list.offsetTop : 0))
    }
    const was = flip.current
    flip.current = { matchday, tops }
    if (!was || was.matchday === matchday) return
    for (const el of els) el.removeAttribute('data-sliding')
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return
    for (const el of els) {
      const clubId = Number((el.getAttribute('data-testid') ?? '').replace('live-row-', ''))
      const old = was.tops.get(clubId)
      const now = tops.get(clubId)
      if (old !== undefined && now !== undefined && old !== now) {
        el.style.transition = 'none'
        el.style.transform = `translateY(${old - now}px)`
        el.getBoundingClientRect()
        requestAnimationFrame(() => {
          el.style.transition = 'transform 300ms ease-out'
          el.style.transform = ''
        })
      }
      if (Number(el.getAttribute('data-move') ?? 0) !== 0) el.setAttribute('data-sliding', 'true')
    }
  }, [rowsKey, matchday])
  return (
    <section data-testid="live-run" data-day={live.passed.name} data-matchday={matchday ?? 0} aria-live="off">
      <p className="t-label m-0 text-muted" data-testid="live-day">
        {t(`phase.${live.passed.name}` as Key, { day: live.passed.day ?? 0, matchday: live.passed.matchday ?? 0 })}
      </p>
      {/* two columns from 1000 px; the gap keeps the two lists, which run 16 px past their columns, 16 px apart */}
      <div className="grid gap-4 min-[1000px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] min-[1000px]:gap-x-12">
        {result && (
          <section ref={lists} data-testid="live-results" data-matchday={result.matchday} className={ownFixture ? 'live-own-moved' : undefined}>
            <h2 className={`m-0 mb-1${ownFixture ? ' max-[999px]:hidden' : ''}`}>
              <CompetitionLabel tag={leagueTag(result.division, result.matchday)} testId="live-league-label" />
            </h2>
            <ul className="rows m-0 list-none p-0 -mx-4">
              {ownFirst(result.fixtures, user).map((f) => (
                <ResultRow key={f.homeId} row={f} user={user} nameOf={nameOf} testId="live-fixture" />
              ))}
            </ul>
          </section>
        )}
        {round && (
          <section
            ref={tableRef} data-testid="live-table-section"
            className={ownFixture ? 'max-[999px]:order-first' : undefined}
          >
            {result && ownFixture && (
              <div ref={ownRef} className="mb-2 min-[1000px]:hidden">
                <h2 className="m-0 mb-1">
                  <CompetitionLabel tag={leagueTag(result.division, result.matchday)} testId="live-own-label" />
                </h2>
                <ul className="rows m-0 list-none p-0 -mx-4" data-testid="live-own">
                  <ResultRow key={ownFixture.homeId} row={ownFixture} user={user} nameOf={nameOf} testId="live-own-fixture" />
                </ul>
              </div>
            )}
            <h2 className="t-label m-0 mb-1 text-muted">{t('round.table')}</h2>
            <LeagueTable
              rows={round.table.rows} moves={round.moves} links={false} listTestId="live-table" prefix="live-row-" division={round.table.division}
            />
          </section>
        )}
      </div>
    </section>
  )
}
