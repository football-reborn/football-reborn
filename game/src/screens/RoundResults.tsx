// RoundResults: the round's results after the summary of the user's match, or directly at the end of a Simulate to run that played
// one. After a league matchday: every fixture of his division's matchday, his own first and marked, with the Table key (the cup
// date's results moved to their own round). After a cup date: the date and the ties the user's league cup and the continental cups
// played on it, his own first and marked. After a friendly day: the day's friendlies of his league's clubs, his own first and
// marked. A row whose match the engine keeps a record of opens its report; a cup tie opens its played match. Continue returns to
// Home, or opens Season complete after the last matchday.
import { useRef } from 'react'

import { matchClubOf } from '../app/pacing.ts'
import { useNav, type Round } from '../app/screens.ts'
import { CompetitionLabel, cupTag, leagueTag } from '../components/CompetitionLabel.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { useWholeNames } from '../components/useWholeNames.ts'
import { cupDate, formatDate, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useLeague } from '../stores/league.ts'
import { FRIENDLY_COMPETITION } from '../worker/protocol.ts'
import { CupNote } from './LeagueCups.tsx'
import { useClubName } from '../components/club-name.ts'
import { ResultRow, ownFirst } from '../components/ResultRow.tsx'

export function RoundResults({ round }: { round: Round }) {
  const nav = useNav()
  const career = useCareer((s) => s.career)
  const { result, friendly, cupDay } = useLeague()
  const nameOf = useClubName()
  // a result whose club's name holds a word wider than its side puts the two sides one under the other, the score beside them
  const lists = useRef<HTMLDivElement>(null)
  const matches = round.kind === 'friendly' ? friendly?.results ?? []
    : round.kind === 'cup' ? (cupDay && cupDay.date === round.date ? cupDay.cups : []).flatMap((c) => c.matches)
    : result?.fixtures ?? []
  const shown = matches.map((r) => `${nameOf(r.homeId)}|${nameOf(r.awayId)}`).join('|')
  useWholeNames(lists, shown)
  if (!career) return null
  const user = round.kind === 'league' ? matchClubOf(career, round.matchday) : round.kind === 'cup' ? matchClubOf(career, round.date) : career.userClubId
  const done = career.phase.name === 'summary'
  const foot = (
    <button
      type="button" className="btn btn-primary ml-auto" data-testid="btn-results-continue"
      onClick={() => nav.reset(done ? { name: 'season-complete' } : { name: 'home' })}
    >{t(done ? 'result.season-complete' : 'result.continue')}</button>
  )
  if (round.kind === 'friendly') {
    const ready = friendly && friendly.day === round.day && friendly.season === career.season ? friendly : null
    return (
      <ScreenFrame name="round-results" title={t('round.friendly-title', { day: round.day })} wide="split" onBack={() => nav.back()} foot={foot}>
        <section ref={lists} data-testid="round-friendlies" data-day={round.day}>
          <h2 className="t-label m-0 mb-1 text-muted">{t('round.friendlies')}</h2>
          <ul className="rows m-0 list-none p-0 -mx-4 round-list">
            {ownFirst(ready?.results ?? [], user).map((r) => (
              <ResultRow
                key={`${r.homeId}-${r.awayId}`} row={r} user={user} nameOf={nameOf} testId="round-friendly"
                open={r.report ? () => nav.push({ name: 'match-report', competition: FRIENDLY_COMPETITION, fixture: r.index, round }) : undefined}
              />
            ))}
          </ul>
        </section>
      </ScreenFrame>
    )
  }
  if (round.kind === 'cup') {
    const ready = cupDay && cupDay.date === round.date ? cupDay : null
    const dateText = formatDate(cupDate(career.season, round.date))
    return (
      <ScreenFrame name="round-results" title={t('round.cups')} wide="split" onBack={() => nav.back()} foot={foot}>
        <div ref={lists} className="flex flex-col gap-6" data-testid="round-cups">
          <p className="t-label m-0 text-muted" data-testid="round-date">{dateText}</p>
          {(ready?.cups ?? []).map((c) => (
            <div key={`${c.cup.kind}-${'league' in c.cup ? c.cup.league : c.cup.cup}`} className="mt-2" data-testid="round-cup" data-stage={c.stage}>
              <p className="m-0"><CompetitionLabel tag={cupTag(c.cup, c.stage)} testId="round-cup-label" /></p>
              <ul className="rows m-0 list-none p-0 -mx-4 round-list">
                {ownFirst(c.matches, user).map((m) => (
                  <ResultRow
                    key={`${m.homeId}-${m.awayId}`} row={m} user={user} nameOf={nameOf} testId="cup-result"
                    open={() => nav.push({ name: 'played-match', match: { cup: c.cup, date: round.date, homeId: m.homeId, awayId: m.awayId } })}
                  >
                    {m.neutral && <p className="t-label m-0 text-center text-muted" data-testid="round-neutral">{t('cups.neutral')}</p>}
                    <CupNote result={m} nameOf={nameOf} />
                  </ResultRow>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </ScreenFrame>
    )
  }
  const md = round.matchday
  const ready = result && result.matchday === md ? result : null
  return (
    <ScreenFrame name="round-results" title={t('round.title', { matchday: md })} wide="split" onBack={() => nav.back()} foot={foot}>
      <div ref={lists} className="flex flex-col gap-6">
        <section data-testid="round-league" data-matchday={md}>
          <div className="mb-1 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h2 className="m-0 min-w-0 flex-auto">
              {/* the league under the competition label of its kind */}
              <CompetitionLabel tag={leagueTag(ready?.division ?? career.division, md)} testId="round-league-label" className="comp-whole" />
            </h2>
            <button type="button" className="btn ml-auto" data-testid="btn-round-table" onClick={() => nav.push({ name: 'league', open: { section: 'leagues' } })}>{t('round.table')}</button>
          </div>
          <ul className="rows m-0 list-none p-0 -mx-4 round-list">
            {ownFirst(ready?.fixtures ?? [], user).map((f) => (
              <ResultRow
                key={f.homeId} row={f} user={user} nameOf={nameOf} testId="round-fixture"
                open={f.report ? () => nav.push({ name: 'match-report', competition: f.competition, fixture: f.fixture, round }) : undefined}
              />
            ))}
          </ul>
        </section>
      </div>
    </ScreenFrame>
  )
}
