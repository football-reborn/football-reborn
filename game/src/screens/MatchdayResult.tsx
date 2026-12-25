// MatchdayResult (runtime-design §10.4): the matchday the user just played: his match's score, scorers by side, the attendance of a
// home match (WM-101, never above the seats of WM-105), each of his clones' ratings (WM-68), the match's injuries and his club's
// news of the matchday. This is the summary of the user's matches, watched or simulated, with their cards, changes and injuries and
// their minutes (MatchSummary); the division's other results moved to the round's results, which Continue opens. The cup day has
// its own summary (CupDayResult), headed Cup match, with its cup, date and neutral venue; the league matchday's summary and round
// hold no cup match. FriendlyResult is the same summary for a friendly (WM-218), whose Continue opens the day's friendlies. Each is
// the match's report, Summary first (MatchReport); MatchReportScreen is the report of any other match whose record the engine
// keeps.
import { useClubName } from '../components/club-name.ts'
import { useEffect, useState } from 'react'

import { request } from '../app/engine.ts'
import { matchClubOf } from '../app/pacing.ts'
import { useNav, type PlayedMatch, type Round } from '../app/screens.ts'
import { CompetitionLabel, competitionTag, cupTag, friendlyTag, leagueTag } from '../components/CompetitionLabel.tsx'
import { MatchReport } from '../components/MatchReport.tsx'
import { NameKey } from '../components/NameKey.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { Spinner } from '../components/Spinner.tsx'
import { keepReport } from '../components/useMatchRecord.ts'
import type { Key } from '../i18n/en.ts'
import { cupDate, formatDate, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useLeague, type NewsEvent } from '../stores/league.ts'
import { useNews } from '../stores/news.ts'
import type { CloneNameView, ClubId, MatchRecordView, MatchResultView } from '../worker/protocol.ts'
import { CupNote } from './LeagueCups.tsx'

function NewsLine({ e, nameOf }: { e: NewsEvent; nameOf: (cloneId: number) => CloneNameView | null }) {
  const name = nameOf(e.cloneId)
  const text = e.type === 'injury'
    ? t('news.training-injury', { count: e.matchdays })
    : t(e.to > e.from ? 'news.stars-up' : 'news.stars-down', { category: t(`cat.${e.category}` as Key), before: e.from, after: e.to, count: e.to })
  // the clone's name is a key to his card
  return <li data-testid={`news-${e.type}`}>{name && <><NameKey cloneId={e.cloneId} name={name} />{' '}</>}{text}</li>
}

/** The user's club's news of the round, for the summary's tab. */
function NewsList({ news, nameOf }: { news: NewsEvent[]; nameOf: (cloneId: number) => CloneNameView | null }) {
  if (news.length === 0) return null
  return (
    <section data-testid="result-news">
      <h2 className="t-label m-0 mb-1 text-muted">{t('result.news')}</h2>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">{news.map((e, i) => <NewsLine key={i} e={e} nameOf={nameOf} />)}</ul>
    </section>
  )
}

/** a cup match's lines under the score: the neutral venue, extra time and penalties. */
function CupMatchNote({ result, nameOf }: {
  result: { neutral: boolean; extraTime: boolean; penaltiesWinner: number | null }; nameOf: (clubId: number) => string
}) {
  return (
    <>
      {result.neutral && <p className="t-label m-0 mt-1 text-center text-muted" data-testid="result-neutral">{t('cups.neutral')}</p>}
      <CupNote result={result} nameOf={nameOf} />
    </>
  )
}

/**
 * What Home reads at each career version, read on the summary of the career after the match: the summary and the round's results
 * stand where Home stood after a match, so Home's news and the Tables tab open on that career at once (P6).
 */
function useReadAhead(): void {
  const version = useCareer((s) => s.career?.version ?? -1)
  const division = useCareer((s) => s.career?.division ?? -1)
  useEffect(() => {
    if (version < 0) return
    void useNews.getState().load(version)
    void useLeague.getState().loadTable(version, division)
  }, [version, division])
}

/** The summary's foot: Continue to the round's results. */
function ContinueFoot({ onContinue }: { onContinue: () => void }) {
  return <button type="button" className="btn btn-primary ml-auto" data-testid="btn-result-continue" onClick={onContinue}>{t('result.continue')}</button>
}

export function MatchdayResult({ matchday }: { matchday: number }) {
  const nav = useNav()
  const career = useCareer((s) => s.career)
  const squad = useCareer((s) => s.squad)
  const { result, attendance, news } = useLeague()
  const nameOfClub = useClubName()
  const shortOfClub = useClubName(true)
  useReadAhead()
  if (!career) return null
  const user = matchClubOf(career, matchday)
  const nameOfClone = (cloneId: number) => squad?.rows.find((r) => r.cloneId === cloneId)?.name ?? null
  const ready = result && result.matchday === matchday ? result : null
  const own = ready?.fixtures.find((f) => f.homeId === user || f.awayId === user) ?? null
  const foot = <ContinueFoot onContinue={() => nav.push({ name: 'round-results', round: { kind: 'league', matchday } })} />
  return (
    <ScreenFrame name="matchday-result" title={t('result.title', { matchday })} wide="split" foot={foot}>
      {!ready && <p className="flex items-center gap-3"><Spinner label={t('result.loading')} />{t('result.loading')}</p>}
      {own && <p className="m-0 mb-2 text-center"><CompetitionLabel tag={leagueTag(ready?.division ?? career.division, matchday)} testId="result-label" /></p>}
      {own && <MatchReport fixture={own} user={user} nameOf={nameOfClub} shortOf={shortOfClub} attendance={attendance} extra={<NewsList news={news} nameOf={nameOfClone} />} />}
    </ScreenFrame>
  )
}

/** the summary of the user's cup match of the cup day `date`; Continue opens the cup date's results. */
export function CupDayResult({ date }: { date: number }) {
  const nav = useNav()
  const career = useCareer((s) => s.career)
  const squad = useCareer((s) => s.squad)
  const { cupDay, cupNews } = useLeague()
  const nameOfClub = useClubName()
  const shortOfClub = useClubName(true)
  useReadAhead()
  if (!career) return null
  const user = matchClubOf(career, date)
  const nameOfClone = (cloneId: number) => squad?.rows.find((r) => r.cloneId === cloneId)?.name ?? null
  const ready = cupDay && cupDay.date === date ? cupDay : null
  const own = ready?.own ?? null
  const ownCup = own
    ? (ready?.cups ?? []).flatMap((c) => c.matches.map((m) => ({ cup: c.cup, stage: c.stage, m })))
      .find(({ m }) => m.homeId === own.homeId && m.awayId === own.awayId) ?? null
    : null
  const foot = <ContinueFoot onContinue={() => nav.push({ name: 'round-results', round: { kind: 'cup', date } })} />
  return (
    <ScreenFrame name="cup-result" title={t('phase.cup-day')} wide="split" foot={foot}>
      {!ready && <p className="flex items-center gap-3"><Spinner label={t('result.loading')} />{t('result.loading')}</p>}
      {own && ownCup && <p className="m-0 mb-2 text-center"><CompetitionLabel tag={cupTag(ownCup.cup, ownCup.stage)} testId="result-label" /></p>}
      {own && <p className="t-label m-0 mb-2 text-center text-muted" data-testid="result-date">{formatDate(cupDate(career.season, date))}</p>}
      {own && (
        <MatchReport
          fixture={own} user={user} nameOf={nameOfClub} shortOf={shortOfClub}
          stage={ownCup?.stage} note={ownCup ? <CupMatchNote result={ownCup.m} nameOf={nameOfClub} /> : null}
          extra={<NewsList news={cupNews} nameOf={nameOfClone} />}
        />
      )}
    </ScreenFrame>
  )
}

/** the summary of the user's friendly of window day `day` (WM-218); Continue opens the day's friendlies. Its report. */
export function FriendlyResult({ day }: { day: number }) {
  const nav = useNav()
  const career = useCareer((s) => s.career)
  const friendly = useLeague((s) => s.friendly)
  const nameOfClub = useClubName()
  const shortOfClub = useClubName(true)
  useReadAhead()
  if (!career) return null
  const ready = friendly && friendly.day === day && friendly.season === career.season ? friendly : null
  const foot = <ContinueFoot onContinue={() => nav.push({ name: 'round-results', round: { kind: 'friendly', day } })} />
  return (
    <ScreenFrame name="friendly-result" title={t('result.friendly-title', { day })} wide="split" foot={foot}>
      {!ready && <p className="flex items-center gap-3"><Spinner label={t('result.loading')} />{t('result.loading')}</p>}
      {ready?.own && <p className="m-0 mb-2 text-center"><CompetitionLabel tag={friendlyTag(day)} testId="result-label" /></p>}
      {ready?.own && <MatchReport fixture={ready.own} user={career.userClubId} nameOf={nameOfClub} shortOf={shortOfClub} />}
    </ScreenFrame>
  )
}

/**
 * the report of any match the engine keeps a record of: another club's friendly of today from the day's friendlies or the club's
 * page, a league fixture of the user's division from the round's results. Titled by its round; Back returns to the screen that
 * opened it.
 */
export function MatchReportScreen({ competition, fixture, round }: { competition: number; fixture: number; round: Round }) {
  const nav = useNav()
  const career = useCareer((s) => s.career)
  const nameOfClub = useClubName()
  const shortOfClub = useClubName(true)
  const version = career?.version ?? -1
  const [read, setRead] = useState<{ key: string; view: MatchRecordView | 'gone' } | null>(null)
  const key = `${version}:${competition}:${fixture}`
  useEffect(() => {
    let live = true
    void request<MatchRecordView>({ kind: 'query', body: { type: 'match-record', competition, fixture } }).then(
      (view) => { keepReport(version, view); if (live) setRead({ key, view }) },
      () => { if (live) setRead({ key, view: 'gone' }) },
    )
    return () => { live = false }
  }, [key, version, competition, fixture])
  if (!career) return null
  const view = read?.key === key ? read.view : null
  const title = round.kind === 'friendly' ? t('result.friendly-title', { day: round.day })
    : round.kind === 'cup' ? t('phase.cup-day') : t('result.title', { matchday: round.matchday })
  return (
    <ScreenFrame name="match-report" title={title} wide="split" onBack={() => nav.back()}>
      {view === null && <p className="flex items-center gap-3"><Spinner label={t('report.loading')} />{t('report.loading')}</p>}
      {view === 'gone' && <p className="m-0 text-muted" data-testid="report-gone">{t('report.gone')}</p>}
      {view && view !== 'gone' && <p className="m-0 mb-2 text-center"><CompetitionLabel tag={competitionTag(competition, round)} testId="report-label" /></p>}
      {view && view !== 'gone' && <MatchReport fixture={view.result} user={career.userClubId} nameOf={nameOfClub} shortOf={shortOfClub} />}
    </ScreenFrame>
  )
}

/**
 * the report of a played league fixture or cup match opened from Fixtures or a cup's fixtures: its competition, its round and its
 * stored result in full, with the Summary and Ratings tabs alone when the engine keeps no record of it. Back returns to
 * Competitions at the place it was left.
 */
export function PlayedMatchScreen({ match }: { match: PlayedMatch }) {
  const nav = useNav()
  const career = useCareer((s) => s.career)
  const nameOfClub = useClubName()
  const shortOfClub = useClubName(true)
  const version = career?.version ?? -1
  const [read, setRead] = useState<{ key: string; view: MatchResultView | 'gone' } | null>(null)
  const key = `${version}:${JSON.stringify(match)}`
  useEffect(() => {
    let live = true
    const body = 'division' in match
      ? { type: 'match-result' as const, division: match.division, index: match.index }
      : { type: 'match-result' as const, cup: match.cup, date: match.date, homeId: match.homeId as ClubId, awayId: match.awayId as ClubId }
    void request<MatchResultView>({ kind: 'query', body }).then(
      (view) => { if (live) setRead({ key, view }) },
      () => { if (live) setRead({ key, view: 'gone' }) },
    )
    return () => { live = false }
  }, [key])
  if (!career) return null
  const view = read?.key === key ? read.view : null
  const m = view && view !== 'gone' ? view : null
  const title = m === null ? t('report.open')
    : m.division !== null ? t('result.title', { matchday: m.matchday }) : t(`cups.stage.${m.stage ?? 'group'}` as Key)
  const tag = m === null ? null : m.division !== null ? leagueTag(m.division, m.matchday) : cupTag(m.cup!, m.stage ?? 'group')
  const note = m === null || m.cup === null ? null : <CupMatchNote result={m} nameOf={nameOfClub} />
  return (
    <ScreenFrame name="played-match" title={title} wide="split" onBack={() => nav.back()}>
      {view === null && <p className="flex items-center gap-3"><Spinner label={t('report.loading')} />{t('report.loading')}</p>}
      {view === 'gone' && <p className="m-0 text-muted" data-testid="report-gone">{t('report.gone')}</p>}
      {m && <p className="m-0 mb-2 text-center"><CompetitionLabel tag={tag!} testId="report-label" /></p>}
      {m && <MatchReport fixture={m.fixture} user={career.userClubId} nameOf={nameOfClub} shortOf={shortOfClub} stage={m.stage ?? undefined} note={note} />}
    </ScreenFrame>
  )
}
