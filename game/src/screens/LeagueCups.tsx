// LeagueCups (WM-131, WM-136): one cup on Competitions' National or International cups, a step at a time, stepped with ‹ and ›
// under the step's name and its cup date, the Wednesday after its league matchday. A knockout step lists its ties, each with its
// score, extra time, the club the penalty draw gave it to, and its scorers named through CloneName (DEC-25); a step not yet drawn
// says when it will be. The group step shows each group's table and its six dates. Rounds are drawn again at each date (WM-131), so
// the steps are lists, not a tree.
import { useEffect, useRef, useState } from 'react'

import { useNav } from '../app/screens.ts'
import { CompetitionLabel } from '../components/CompetitionLabel.tsx'
import { cupTag } from '../components/competition-tag.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { ReportOpen } from '../components/ReportOpen.tsx'
import { ScorerList } from '../components/ScorerList.tsx'
import { cupKey, cupSteps, openingStep, stepTies, tieNote, type CupStep } from '../components/cup-steps.ts'
import { useWholeNames } from '../components/useWholeNames.ts'
import type { Key } from '../i18n/en.ts'
import { useClubName } from '../components/club-name.ts'
import { cupDate, formatDate, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { COMPETITIONS_KEPT, useKept } from '../stores/kept.ts'
import { useLeague } from '../stores/league.ts'
import { useNames } from '../stores/names.ts'
import { CUP_DATES, type CupId, type CupView, type GoalView } from '../worker/protocol.ts'
import { ScorerRows } from './LeagueScorers.tsx'
import { LeagueTable } from '../components/LeagueTable.tsx'

type Tie = NonNullable<ReturnType<typeof stepTies>>[number]

/** The scorers of one side of a played cup match, in the order they scored. */
export function CupScorers({ scorers, side }: { scorers: GoalView[]; side: 'home' | 'away' }) {
  return (
    <ScorerList
      goals={scorers} side={side} testId={`cup-scorers-${side}`} itemTestId="cup-scorer"
      className={`m-0 list-none p-0 t-label text-muted${side === 'home' ? ' text-right' : ''}`}
    />
  )
}

/** A cup match's line beyond 90 minutes: after extra time, and the penalty draw's club. */
export function CupNote({ result, nameOf }: { result: { extraTime: boolean; penaltiesWinner: number | null } | null; nameOf: (clubId: number) => string }) {
  const note = tieNote(result)
  if (!note) return null
  return (
    <p className="t-label m-0 text-center text-muted cup-note" data-testid="cup-note" data-extra-time={note.extraTime} data-penalties={note.penaltiesWinner ?? ''}>
      {[note.extraTime ? t('cups.extra-time') : '', note.penaltiesWinner !== null ? t('cups.penalties', { club: nameOf(note.penaltiesWinner) }) : ''].filter(Boolean).join(' · ')}
    </p>
  )
}

function TieRow({ tie, user, nameOf, cup, date }: {
  tie: Tie; user: number | null; nameOf: (clubId: number) => string; cup: CupId; date: number
}) {
  const nav = useNav()
  const own = tie.homeId === user || tie.awayId === user
  const r = tie.result
  const extra = (
    <>
      {tie.neutral && <p className="t-label m-0 text-center text-muted">{t('cups.neutral')}</p>}
      <CupNote result={r} nameOf={nameOf} />
      {r && r.scorers.length > 0 && (
        <div className="fixture-cols"><CupScorers scorers={r.scorers} side="home" /><span /><CupScorers scorers={r.scorers} side="away" /></div>
      )}
    </>
  )
  const fixture = (
    <>
      <span className="text-right" data-name="">{nameOf(tie.homeId)}</span>
      <span className="t-data text-center">{r ? t('league.score', { home: r.homeGoals, away: r.awayGoals }) : t('league.unplayed')}</span>
      <span data-name="">{nameOf(tie.awayId)}</span>
    </>
  )
  if (!r) {
    return (
      <li
        className={`cup-tie table-row${own ? ' own-row' : ''}`} data-testid="cup-tie" data-own={own} data-home={tie.homeId} data-away={tie.awayId} data-score=""
      >
        <div className="fixture-cols" data-fit="">{fixture}</div>
        {extra}
      </li>
    )
  }
  const hasExtra = tie.neutral || tieNote(r) !== null || r.scorers.length > 0
  return (
    <li
      className={`round-row table-row${own ? ' own-row' : ''} round-row-open`} data-testid="cup-tie" data-own={own} data-home={tie.homeId} data-away={tie.awayId}
      data-score={`${r.homeGoals}-${r.awayGoals}`}
    >
      <ReportOpen
        home={nameOf(tie.homeId)} away={nameOf(tie.awayId)} homeGoals={r.homeGoals} awayGoals={r.awayGoals}
        onOpen={() => nav.push({ name: 'played-match', match: { cup, date, homeId: tie.homeId, awayId: tie.awayId } })}
      ><div className="fixture-cols" data-fit="">{fixture}</div></ReportOpen>
      {hasExtra && <div className="px-4 pb-2">{extra}</div>}
    </li>
  )
}

/** the group tables alone, on the Table pane. */
function GroupTables({ view }: { view: CupView }) {
  return (
    <div className="cup-groups">
      {view.groups.map((g, gi) => {
        const name = String.fromCharCode(65 + gi)
        return (
          <section key={gi} data-testid={`cup-group-${name}`} className="mb-4">
            <h3 className="t-label m-0 mb-1">{t('cups.group', { name })}</h3>
            <LeagueTable rows={g.table} prefix="group-row-" />
          </section>
        )
      })}
    </div>
  )
}

/** The group step's six dates and fixtures, on the Fixtures pane (no table here). */
function Groups({ view, user, season, nameOf }: { view: CupView; user: number | null; season: number; nameOf: (clubId: number) => string }) {
  const nav = useNav()
  return (
    <div className="cup-groups">
      {view.groups.map((g, gi) => {
        const name = String.fromCharCode(65 + gi)
        return (
          <section key={gi} data-testid={`cup-group-${name}`} className="mb-4">
            <h3 className="t-label m-0 mb-1">{t('cups.group', { name })}</h3>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="mt-2">
                <h4 className="t-label m-0 text-muted">{t('cups.group-date', { n, date: formatDate(cupDate(season, groupDate(n))) })}</h4>
                <ul className="rows m-0 list-none p-0 -mx-4">
                  {g.fixtures.filter((f) => f.matchday === n).map((f) => {
                    const own = f.homeId === user || f.awayId === user
                    const fixture = (
                      <>
                        <span className="text-right" data-name="">{nameOf(f.homeId)}</span>
                        <span className="t-data text-center">{f.homeGoals === null ? t('league.unplayed') : t('league.score', { home: f.homeGoals, away: f.awayGoals! })}</span>
                        <span data-name="">{nameOf(f.awayId)}</span>
                      </>
                    )
                    // a played group match opens its report; an unplayed one is the row it was
                    if (f.homeGoals === null) {
                      return (
                        <li key={f.index} className={`fixture-cols table-row${own ? ' own-row' : ''}`} data-testid="cup-group-fixture" data-own={own}
                          data-score="" data-fit="">
                          {fixture}
                        </li>
                      )
                    }
                    return (
                      <li key={f.index} className={`round-row table-row${own ? ' own-row' : ''} round-row-open`} data-testid="cup-group-fixture" data-own={own}
                        data-score={`${f.homeGoals}-${f.awayGoals}`}>
                        <ReportOpen
                          home={nameOf(f.homeId)} away={nameOf(f.awayId)} homeGoals={f.homeGoals} awayGoals={f.awayGoals!}
                          onOpen={() => nav.push({ name: 'played-match', match: { cup: view.cup, date: groupDate(f.matchday), homeId: f.homeId, awayId: f.awayId } })}
                        ><div className="fixture-cols" data-fit="">{fixture}</div></ReportOpen>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </section>
        )
      })}
    </div>
  )
}

/** WM-136: the league matchday after which continental group date `n` (1–6) is played. */
const groupDate = (n: number) => CUP_DATES.groups[n - 1]

export function LeagueCups({ cup, pane }: { cup: CupId; pane: 'table' | 'fixtures' | 'scorers' }) {
  const career = useCareer((s) => s.career)
  const clubs = useCareer((s) => s.clubs)
  const nameOf = useClubName()
  const mode = useNames((s) => s.mode)
  const key = cupKey(cup)
  const held = useLeague((s) => s.cups[cupKey(cup)] ?? null)
  // a view read before the career's last command is not drawn: it would show the rounds as they stood then, and with no step chosen
  // the pane would move from that view's opening round to the new view's when the new read arrives
  const fresh = held && career && held.version === career.version ? held : null
  const load = useLeague((s) => s.loadCup)
  const view = fresh?.view && fresh.view.kind === 'cup' && cupKey(fresh.view.cup) === cupKey(cup) ? fresh.view : null
  // Back from a played match's report opens the cup step that was on screen
  const [step, setStep] = useState<{ key: string; at: number } | null>(() => {
    const kept = useKept.getState().lists[COMPETITIONS_KEPT]?.cupStep
    return useNav.getState().move.back && kept && kept.key === key && kept.at >= 0 && kept.at < cupSteps(cup, view?.rounds).length ? kept : null
  })
  useEffect(() => { if (career) void load(cup, career.version) }, [load, cup, career])
  // a fixture whose club's name holds a word wider than its side puts the sides one under the other, the score beside them
  const body = useRef<HTMLDivElement>(null)
  useWholeNames(body, `${cupKey(cup)}|${pane}|${step?.at ?? -1}|${mode}|${career?.version}|${view ? 1 : 0}|${clubs ? 1 : 0}`)
  const steps = cupSteps(cup, view?.rounds)
  const resolvedAt = career && view
    ? (step?.key === key ? step.at : openingStep(view, career.userClubId, career.nextCup, cup.kind === 'league' && cup.league === career.league && career.userClubId !== null))
    : null
  useEffect(() => { if (resolvedAt !== null) useKept.getState().keep(COMPETITIONS_KEPT, { cupStep: { key, at: resolvedAt } }) }, [key, resolvedAt])
  if (!career) return null
  // a cup section before the season's cups are drawn
  if (fresh && !view) return <EmptyState text={t('cups.none')} testId="cups-none" />
  if (!view) return null
  const at = resolvedAt!
  const current: CupStep = steps[at]
  const ties = stepTies(view, current)
  return (
    <section data-testid="league-cups" data-cup={key} data-step={pane === 'table' ? 'group' : current.stage} data-pane={pane}>
      {pane === 'table' && (
        <>
          {/* a continental cup's groups' tables on the Table pane, no pager */}
          <p className="m-0 mb-2"><CompetitionLabel tag={cupTag(cup, 'group')} testId="cups-label" /></p>
          <div ref={body} className="mt-2"><GroupTables view={view} /></div>
        </>
      )}
      {pane === 'fixtures' && (
        <>
          {/* the step on screen on the competition label of its kind */}
          <p className="m-0 mb-2"><CompetitionLabel tag={cupTag(cup, current.stage)} testId="cups-label" /></p>
          <div className="flex items-center gap-2">
            <button
              type="button" className="btn" data-testid="btn-cup-previous" aria-label={t('cups.previous-label')} disabled={at <= 0}
              onClick={() => setStep({ key, at: at - 1 })}
            >{t('league.previous')}</button>
            <h2 className="t-label m-0 flex-1 text-center" data-testid="cup-step">
              {/* the group step spans six dates, each named on its own line under its group's name, so its pager names the step alone */}
              {current.stage === 'group'
                ? t('cups.stage.group')
                : t('cups.step-date', { stage: t(`cups.stage.${current.stage}` as Key), date: formatDate(cupDate(career.season, current.date)) })}
            </h2>
            <button
              type="button" className="btn" data-testid="btn-cup-next" aria-label={t('cups.next-label')} disabled={at >= steps.length - 1}
              onClick={() => setStep({ key, at: at + 1 })}
            >{t('league.next')}</button>
          </div>
          <div ref={body} className="mt-2">
            {ties === null
              ? <Groups view={view} user={career.userClubId} season={career.season} nameOf={nameOf} />
              : ties.length === 0
                ? <p className="m-0 text-muted" data-testid="cup-undrawn">{t('cups.undrawn', { date: formatDate(cupDate(career.season, current.date)) })}</p>
                : <ul className="rows m-0 list-none p-0 -mx-4 cup-ties" data-testid="cup-ties">{ties.map((tie, i) => <TieRow key={i} tie={tie} user={career.userClubId} nameOf={nameOf} cup={cup} date={current.date} />)}</ul>}
          </div>
        </>
      )}
      {pane === 'scorers' && (
        <div ref={body} className="mt-2"><ScorerRows rows={view.scorers} testId="cup-top-scorers" /></div>
      )}
    </section>
  )
}
