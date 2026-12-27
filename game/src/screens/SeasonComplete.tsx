// SeasonComplete, the season summary: the final table of the user's division after its last matchday, with the champion and the
// places that move at the rollover: in a Liga Prima the 18th–20th go down (WM-127); in a Liga Secunda the 1st–3rd go up and the
// 18th–20th leave the world (WM-128). It shows the top scorers too (every clone tied on the most goals, GQ-8), the six cup winners,
// each club's merit and popularity shares and its popularity before and after the season in stars (WM-100, WM-104, P7), the user's
// season finances, and a picker of every division of the world. Home returns to the Home, whose Continue goes on to the youth
// draft. The summary shows no shirt sponsor.
import { useEffect, useMemo, useState } from 'react'

import { useNav } from '../app/screens.ts'
import { Money } from '../components/Money.tsx'
import { NameKey } from '../components/NameKey.tsx'
import { ScreenFrame } from '../components/ScreenFrame.tsx'
import { request } from '../app/engine.ts'
import type { Key } from '../i18n/en.ts'
import { useClubName } from '../components/club-name.ts'
import { formatMoney, formatStars, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useStaged } from '../components/staged.ts'
import { useMediaQuery } from '../components/useRail.ts'
import type { FinancesView, SeasonSummaryView } from '../worker/protocol.ts'
import { cupName, leagueDivision } from '../components/competition-names.ts'
import { divisionTier } from '../app/world-shape.ts'
import { worldDivisions } from '../app/competitions.ts'
import { BoardReviewPanel } from '../components/BoardReviewPanel.tsx'
import { LeagueTable } from '../components/LeagueTable.tsx'
import { otherTies } from '../components/season-ties.ts'

/** The three places at each end that move at the rollover (WM-127, WM-128). */
const MOVES = 3

type Mark = 'champion' | 'promoted' | 'relegated' | 'leaves'
export function markOf(position: number, clubs: number, secunda: boolean): Mark | null {
  if (!secunda && position === 1) return 'champion'
  if (secunda && position <= MOVES) return 'promoted'
  if (position > clubs - MOVES) return secunda ? 'leaves' : 'relegated'
  return null
}

/** The user's season ledger, income then costs, a line left out when it holds nothing. */
const LEDGER: [Key, (l: FinancesView['ledger']) => number][] = [
  ['season.ledger.media-equal', (l) => l.mediaEqualK], ['season.ledger.media-popularity', (l) => l.mediaPopularityK],
  ['season.ledger.media-merit', (l) => l.mediaMeritK], ['season.ledger.tickets', (l) => l.ticketsK], ['season.ledger.cups', (l) => l.cupsK],
  ['season.ledger.sponsor', (l) => l.sponsorK], ['season.ledger.commercial', (l) => l.commercialK],
  ['season.ledger.fees-in', (l) => l.feesInK], ['season.ledger.fees-out', (l) => -l.feesOutK], ['season.ledger.wages', (l) => -l.wagesK],
  ['season.ledger.running', (l) => -l.runningK], ['season.ledger.release', (l) => -l.releaseK],
]

/**
 * A club's popularity change as `season.popularity-change` writes it, each run of stars kept whole and the arrow kept after the
 * first: on a narrow screen the line breaks after the arrow, so the clubs' table fits a phone's 360 px whatever font draws the
 * stars (UI-601: drawn from a symbols font, the unbroken change made the page wider than the phone, which then zoomed out).
 */
function PopularityChange({ from, to }: { from: string; to: string }) {
  const runs: Record<string, string> = { '{from}': from, '{to}': to }
  return (
    <>
      {t('season.popularity-change').split(/(\{from\}|\{to\})/).map((part, i) =>
        part in runs ? <span key={i} className="whitespace-nowrap">{runs[part]}</span> : part.replace(/^ /, '\u00a0'))}
    </>
  )
}

export function SeasonComplete() {
  const nav = useNav()
  const career = useCareer((s) => s.career)
  const clubs = useCareer((s) => s.clubs)
  const clubName = useClubName()
  const fourCols = useMediaQuery('(min-width: 600px)')   // the media shares table's four columns
  const [picked, setPicked] = useState<number | null>(null)
  const [summaries, setSummaries] = useState<Map<number, SeasonSummaryView>>(new Map())
  const [finances, setFinances] = useState<FinancesView | null>(null)
  const own = career?.division ?? 0
  const division = picked ?? own
  useEffect(() => { void useCareer.getState().loadHome() }, [])
  useEffect(() => {
    if (summaries.has(division)) return
    let live = true
    void request<SeasonSummaryView>({ kind: 'query', body: { type: 'season-summary', division } }).then((v) => {
      if (live && (v as { kind: string }).kind === 'season-summary') setSummaries((m) => new Map(m).set(division, v))
    }, () => undefined)
    return () => { live = false }
  }, [division, summaries])
  useEffect(() => {
    if (career?.userClubId === null || career?.userClubId === undefined) return
    void request<FinancesView>({ kind: 'query', body: { type: 'finances' } }).then((v) => { if ((v as { kind: string }).kind === 'finances') setFinances(v) }, () => undefined)
  }, [career?.userClubId])
  const world = useMemo(() => worldDivisions(clubs?.clubs ?? []), [clubs])
  const summary = summaries.get(division) ?? null
  // P6: the champion and the table fill the first view at once; the scorers, cups, clubs and finances follow a task later
  const full = useStaged(summary)
  if (!career) return null
  const secunda = divisionTier(division) === 1
  const foot = <button type="button" className="btn btn-primary ml-auto" data-testid="btn-season-home" onClick={() => nav.reset({ name: 'home' })}>{t('season.home')}</button>
  return (
    // opened from the Almanac's World tab it sits over the Almanac, and Back returns there; reached by the season's end it is the
    // whole stack
    <ScreenFrame name="season-complete" title={t('season.title', { season: summary?.season ?? career.season })} foot={foot} wide
      onBack={nav.stack.length > 1 ? nav.back : undefined}>
      {world.length > 0 && (world.length > 1 || world[0].divisions.length > 1) && (
        <label className="mb-3 flex items-center gap-3">
          <span className="t-label text-muted">{t('season.division')}</span>
          <select className="input min-w-0" data-testid="season-division" value={division} onChange={(e) => setPicked(Number(e.target.value))}>
            {world.flatMap((l) => l.divisions.map((d) => (
              <option key={d} value={d}>{leagueDivision(l.league, l.divisions.indexOf(d))}</option>
            )))}
          </select>
        </label>
      )}
      {summary && (
        <div className="flex flex-col gap-4" data-testid="season-summary" data-division={summary.division}>
          <p className="m-0" data-testid="season-champion" data-club={summary.championId}>{t('season.champion', { club: clubName(summary.championId) })}</p>
          {summary.userPosition !== null && summary.division === own && (
            <p className="m-0" data-testid="season-position" data-tie={summary.userTie?.by} data-tie-club={summary.userTie?.clubId}>
              {summary.userTie
                ? t('season.position-tied', {
                    position: summary.userPosition, clubs: summary.table.length,
                    club: clubName(summary.userTie.clubId), reason: t(`season.tie.${summary.userTie.by}`),
                  })
                : t('season.position', { position: summary.userPosition, clubs: summary.table.length })}
            </p>
          )}
          {otherTies(summary.table, summary.userTie, career.userClubId) && (
            <p className="m-0 text-muted" data-testid="season-ties-note">{t('season.ties-note')}</p>
          )}
          <LeagueTable
            rows={summary.table}
            division={summary.division}
            mark={(position) => {
              const m = markOf(position, summary.table.length, secunda)
              return m && <span className="tag tag-quiet ml-2" data-testid={`mark-${m}`}>{t(`season.mark.${m}`)}</span>
            }}
          />
          {/* WM-283: the board's review of this season, or the reasons of a sacking at its review */}
          {summary.division === own && career.board?.review?.season === summary.season && (
            <BoardReviewPanel
              testId="season-review" review={career.board.review} league={career.board.league} place={career.board.place}
              cup={career.board.cup} confidenceOutOf100={career.board.confidenceOutOf100} division={own}
            />
          )}
          {summary.division === own && career.userClubId === null && career.sacking?.matchday === null && career.sacking?.season === summary.season && (
            <BoardReviewPanel
              testId="season-review" review={null} league={0} place={0} cup={null} confidenceOutOf100={career.sacking.confidenceOutOf100} division={own} sacking={career.sacking}
            />
          )}
          {full && summary.topScorers.length > 0 && (
            <section className="panel m-0" data-testid="season-scorers">
              <h2 className="t-label m-0 mb-2 text-muted">{t('season.scorers')}</h2>
              <ul className="m-0 list-none p-0">
                {summary.topScorers.map((s) => (
                  <li key={s.cloneId} data-testid={`season-scorer-${s.cloneId}`} data-goals={s.goals}>
                    {/* each top scorer's name is a key to his card */}
                    {s.name && <span className="font-semibold"><NameKey cloneId={s.cloneId} name={s.name} /></span>}{' · '}{clubName(s.clubId)}{' · '}{t('season.scorer-goals', { count: s.goals })}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {full && summary.cups.length > 0 && (
            <section className="panel m-0" data-testid="season-cups">
              <h2 className="t-label m-0 mb-2 text-muted">{t('season.cups')}</h2>
              <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                {summary.cups.map((c) => (
                  <div key={JSON.stringify(c.cup)} className="contents">
                    <dt className="text-muted wrap-anywhere">{cupName(c.cup)}</dt>
                    <dd className="m-0" data-testid="season-cup-winner" data-club={c.winnerId}>{clubName(c.winnerId)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          {full && <section className="panel m-0" data-testid="season-clubs">
            <h2 className="t-label m-0 mb-2 text-muted">{t('season.clubs')}</h2>
            <p className="m-0 mb-2 text-muted" data-testid="season-clubs-note">{t('season.clubs-note')}</p>
            {/* at the phone two columns, the shares under each club's name and named on a line under the heads; from 600 px four
                columns. */}
            <table className="w-full border-collapse">
              <thead>
                <tr className="t-label text-muted">
                  <th className="text-left font-normal">{t('season.col.club')}</th>
                  {fourCols && <th className="pl-3 text-right font-normal">{t('season.col.merit')}</th>}
                  {fourCols && <th className="pl-3 text-right font-normal">{t('season.col.popularity-share')}</th>}
                  {/* at the phone the stars take their narrowest width ("from →" over "to"), so each club's name keeps one line */}
                  <th className={`pl-3 text-right font-normal${fourCols ? '' : ' w-[1%]'}`}>{t('season.col.popularity')}</th>
                </tr>
                {/* at the phone a line across the table names the two shares written under each club's name */}
                {!fourCols && (
                  <tr>
                    <th colSpan={2} className="text-left font-normal pb-1"><span className="season-shares-head" data-testid="season-shares-head">{t('season.shares-head')}</span></th>
                  </tr>
                )}
              </thead>
              <tbody>
                {summary.clubs.map((c) => {
                  const from = formatStars(c.popularityFrom), to = formatStars(c.popularityTo)
                  return (
                    <tr key={c.clubId} data-testid={`season-club-${c.clubId}`} data-merit={c.meritK} data-popularity-share={c.popularityShareK} data-from={c.popularityFrom} data-to={c.popularityTo}
                      className={c.clubId === career.userClubId ? 'font-semibold' : ''}>
                      <td className="py-1">{clubName(c.clubId)}{!fourCols && <span className="season-club-shares t-data" data-testid="season-shares-line">{`${formatMoney(c.meritK)} · ${formatMoney(c.popularityShareK)}`}</span>}</td>
                      {fourCols && <td className="t-data py-1 pl-3 text-right">{formatMoney(c.meritK)}</td>}
                      {fourCols && <td className="t-data py-1 pl-3 text-right">{formatMoney(c.popularityShareK)}</td>}
                      <td className="t-data py-1 pl-3 text-right" aria-label={`${from.label} → ${to.label}`}>{c.popularityFrom === c.popularityTo ? to.text : <PopularityChange from={from.text} to={to.text} />}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </section>}
          {full && finances && summary.division === own && (
            <section className="panel m-0" data-testid="season-finances">
              <h2 className="t-label m-0 mb-2 text-muted">{t('season.finances')}</h2>
              <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
                {LEDGER.filter(([, v]) => v(finances.ledger) !== 0).map(([key, v]) => (
                  <div key={key} className="contents">
                    <dt>{t(key)}</dt>
                    <dd className="t-data m-0 text-right" data-testid={`ledger-${key.slice('season.ledger.'.length)}`}><Money k={v(finances.ledger)} /></dd>
                  </div>
                ))}
                <dt className="font-semibold">{t('season.ledger.budget')}</dt>
                <dd className="t-data m-0 text-right font-semibold" data-testid="ledger-budget"><Money k={finances.budgetK} /></dd>
              </dl>
            </section>
          )}
        </div>
      )}
    </ScreenFrame>
  )
}
