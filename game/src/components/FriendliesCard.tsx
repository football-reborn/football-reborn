// The friendly entry (WM-214, WM-218) as the start mockup draws it (docs/mockups/start/, renderFriendlies): its window day and date
// on the first line ("· Full time" once played), then the two sides face to face, the home side on the left, each with its kit chip
// and its note under the name (You · home or You · away for the user's club, else the club's division and league), the score or "v"
// between them. Another club's page lists its friendlies with it. The Home's card is Next games, the user's club's next four
// matches from today, friendlies, league matchdays and the next cup tie, in date order, each entry the same layout with the
// competition on its label over its date line and no key inside; a played match leaves it, and the sixth tab plays the day's match
// through its pre-match, which offers Watch and Result only for a friendly as for a league match. Today's friendly of another club,
// once the day is played, offers its match report on the club's page.
import { useEffect, useRef, useState } from 'react'

import { request } from '../app/engine.ts'
import { daysTo, gameAt, nextGames, type NextGame } from '../app/next-games.ts'
import { useNav } from '../app/screens.ts'
import { CLUB_COLOURS } from './crest.ts'
import { CompetitionLabel, cupTag, friendlyTag, leagueTag, type CompetitionTag } from './CompetitionLabel.tsx'
import { useWholeNames } from './useWholeNames.ts'
import { clubNameText, type NameMode } from '../i18n/names.ts'
import { cupDate, formatDate, matchdayDate, summerDayDate, t } from '../i18n/t.ts'
import { divisionName, leagueName } from './competition-names.ts'
import { useCareer } from '../stores/career.ts'
import { useNames } from '../stores/names.ts'
import { FRIENDLY_COMPETITION, type CareerView, type ClubId, type ClubRowView, type FixtureRowView, type FixturesView, type FriendliesView } from '../worker/protocol.ts'
import { divisionTier } from '../app/world-shape.ts'

/** One friendly: its window day, its two sides and, once played, its score, the home side's goals first. */
export interface FriendlyRow { day: number; homeId: number; awayId: number; homeGoals: number | null; awayGoals: number | null }

/** The mockup's chip outline (its clip-path) in a 100 × 125 box. */
const SHIRT = '15,0 85,0 100,27.5 82,37.5 82,125 18,125 18,37.5 0,27.5'

/** The mockup's kit chip: a flat shirt in the club's two colours, the body in the first and the sleeves in the second (P8). */
export function KitChip({ club }: { club: ClubRowView | null }) {
  const first = CLUB_COLOURS[club?.primaryColour ?? 'white'] ?? CLUB_COLOURS.white
  const second = CLUB_COLOURS[club?.secondaryColour ?? 'black'] ?? CLUB_COLOURS.black
  return (
    <svg className="kit-chip" viewBox="0 0 100 125" aria-hidden="true">
      <polygon points={SHIRT} fill={second} />
      <rect x="18" y="0" width="64" height="125" fill={first} />
      <polygon points={SHIRT} fill="none" stroke="var(--color-text)" strokeOpacity="0.75" strokeWidth="1" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** The days to a match from today: today, tomorrow, or in N days. */
const daysLeft = (days: number): string => (days === 0 ? t('friendlies.today') : days === 1 ? t('friendlies.tomorrow') : t('friendlies.in-days', { days }))

/**
 * The two sides of a match face to face, the home side on the left, each with its kit chip and its note: You · home, You · away or
 * (a cup final) You · neutral ground for the user's club, else the club's division and league. A side not drawn yet (a cup tie's
 * opponent, WM-131) reads To be drawn, with no chip. Between them the score once played, else "v".
 */
function Sides({ homeId, awayId, neutral, score, clubs, mode, userClubId }: {
  homeId: number | null; awayId: number | null; neutral: boolean; score: { home: number; away: number } | null
  clubs: readonly ClubRowView[]; mode: NameMode; userClubId: number | null
}) {
  // a side whose name holds a word wider than its half puts the two sides one under the other, the score beside them
  const fixture = useRef<HTMLDivElement>(null)
  useWholeNames(fixture, `${homeId}-${awayId}-${mode}`)
  const club = (id: number | null) => (id === null ? null : clubs.find((c) => c.clubId === id) ?? null)
  const note = (id: number | null, home: boolean): string => {
    if (id === null) return ''
    if (id === userClubId) return t(neutral ? 'next-games.you-neutral' : home ? 'friendlies.you-home' : 'friendlies.you-away')
    const c = club(id)
    return c ? t('friendlies.club', { division: divisionName(c.league, divisionTier(c.division)), league: leagueName(c.league) }) : ''
  }
  const side = (id: number | null, home: boolean) => {
    const c = club(id)
    const name = (
      <span className="friendly-name" data-name="">
        <span data-testid={home ? 'friendly-home' : 'friendly-away'} data-club={id ?? ''}>{id === null ? t('next-games.undrawn') : c ? clubNameText(c, mode) : ''}</span>
        <small className="wrap-anywhere">{note(id, home)}</small>
      </span>
    )
    const chip = id === null ? <span className="kit-chip" aria-hidden="true" /> : <KitChip club={c} />
    return <div className={`friendly-side${home ? '' : ' away'}`}>{home ? <>{chip}{name}</> : <>{name}{chip}</>}</div>
  }
  return (
    <div ref={fixture} className="friendly-fixture" data-fit="">
      {side(homeId, true)}
      <span className={score ? 'friendly-v friendly-score tabular-nums' : 'friendly-v'} data-testid="friendly-score">
        {score ? t('friendlies.score', score) : t('friendlies.v')}
      </span>
      {side(awayId, false)}
    </div>
  )
}

/** One friendly's entry on a club's page: its window day and date, "Full time" once played, its two sides and score. */
export function FriendlyEntry({ row, season, clubs, mode, userClubId, report }: {
  row: FriendlyRow; season: number; clubs: readonly ClubRowView[]; mode: NameMode; userClubId: number | null
  /** today's friendly once played: the key that opens its report. */
  report?: () => void
}) {
  const played = row.homeGoals !== null && row.awayGoals !== null
  const line = [t('friendlies.day', { day: row.day, date: formatDate(summerDayDate(season, row.day)) })]
  if (played) line.push(t('friendlies.full-time'))
  return (
    <div
      className="friendly" data-testid={`friendly-${row.day}`} data-day={row.day} data-home={row.homeId} data-away={row.awayId}
      data-score={played ? `${row.homeGoals}-${row.awayGoals}` : ''}
    >
      <p className="m-0 tabular-nums" data-testid="friendly-when">{line.join(' · ')}</p>
      <Sides
        homeId={row.homeId} awayId={row.awayId} neutral={false} score={played ? { home: row.homeGoals!, away: row.awayGoals! } : null}
        clubs={clubs} mode={mode} userClubId={userClubId}
      />
      {report && <div className="report-line"><button type="button" className="btn" data-testid="btn-friendly-report" onClick={report}>{t('report.open')}</button></div>}
    </div>
  )
}

/** A coming match's date line (its competition and round are on its label): its date. */
function gameWhen(c: CareerView, g: NextGame): string {
  if (g.kind === 'friendly') return formatDate(summerDayDate(c.season, g.day))
  if (g.kind === 'league') return formatDate(matchdayDate(c.season, g.matchday))
  return formatDate(cupDate(c.season, g.cup.date))
}

/** a coming match's competition label. */
export function gameTag(c: CareerView, g: NextGame): CompetitionTag {
  if (g.kind === 'friendly') return friendlyTag(g.day)
  if (g.kind === 'league') return leagueTag(c.division, g.matchday)
  return cupTag(g.cup.cup, g.cup.stage)
}

/**
 * the user's division's fixtures of the season, read once a season, division and club while the Home is on screen; null while they
 * are read or without a club. A league fixture played later is told apart by the phase, so they are not read again.
 */
export function useSeasonFixtures(c: CareerView | null): FixtureRowView[] | null {
  const key = !c || c.userClubId === null ? '' : `${c.season}:${c.division}:${c.userClubId}`
  const [held, setHeld] = useState<{ key: string; rows: FixtureRowView[] } | null>(null)
  useEffect(() => {
    if (!key) return
    let live = true
    void request<FixturesView>({ kind: 'query', body: { type: 'fixtures' } }).then((v) => { if (live) setHeld({ key, rows: v.fixtures }) }, () => {})
    return () => { live = false }
  }, [key])
  return held?.key === key ? held.rows : null
}

/**
 * the Home's Next games card: the user's club's next four matches from today in date order, through the windows and the matchdays,
 * each with its competition and date and the first with the days left; no key inside (the sixth tab plays the day's match). Hidden
 * without a club or a coming match.
 */
export function NextGamesCard({ career }: { career: CareerView }) {
  const clubs = useCareer((s) => s.clubs)
  const mode = useNames((s) => s.mode)
  const fixtures = useSeasonFixtures(career)
  const games = nextGames(career, fixtures)
  if (games.length === 0) return null
  return (
    <section className="panel m-0 flex flex-col" data-testid="card-next-games">
      <h2 className="t-label m-0 mb-1 text-muted">{t('next-games.title')}</h2>
      {games.map((g, i) => {
        const days = i === 0 ? daysTo(career, g) : null
        const line = [gameWhen(career, g), ...(days !== null ? [daysLeft(days)] : [])]
        return (
          <div
            key={`${g.kind}-${gameAt(g)}`} className="friendly next-game" data-testid={`next-${g.kind}-${gameAt(g)}`} data-kind={g.kind} data-at={gameAt(g)}
            data-home={g.homeId ?? ''} data-away={g.awayId ?? ''} data-score=""
          >
            <CompetitionLabel tag={gameTag(career, g)} className="mb-1" />
            <p className="m-0 tabular-nums" data-testid="friendly-when">{line.join(' · ')}</p>
            <Sides
              homeId={g.homeId} awayId={g.awayId} neutral={g.kind === 'cup' && g.cup.neutral} score={null}
              clubs={clubs?.clubs ?? []} mode={mode} userClubId={career.userClubId}
            />
          </div>
        )
      })}
    </section>
  )
}

/**
 * WM-218: another club's friendlies of the season on its page, with their dates and results, read once per career version. With
 * `played`, the Home's card of the user's club's friendlies already played, the newest first.
 */
export function ClubFriendlies({ clubId, played = false }: { clubId: number; played?: boolean }) {
  const nav = useNav()
  const career = useCareer((s) => s.career)
  const clubs = useCareer((s) => s.clubs)
  const mode = useNames((s) => s.mode)
  const version = career?.version ?? 0
  const [view, setView] = useState<FriendliesView | null>(null)
  useEffect(() => {
    let live = true
    void request<FriendliesView>({ kind: 'query', body: { type: 'friendlies', clubId: clubId as ClubId } }).then((v) => { if (live) setView(v) }, () => {})
    return () => { live = false }
  }, [clubId, version])
  if (!career || !view || view.clubId !== clubId) return null
  const rows = played
    ? view.rows.filter((r) => r.homeGoals !== null && r.awayGoals !== null).sort((a, b) => b.day - a.day)
    : view.rows
  if (rows.length === 0) return null
  return (
    <section className={played ? 'panel m-0 flex flex-col' : 'panel mt-4 flex flex-col'} data-testid={played ? 'home-friendlies-played' : 'club-friendlies'}>
      <h2 className="t-label m-0 mb-1 text-muted">{t(played ? 'friendlies.played-title' : 'friendlies.title')}</h2>
      {rows.map((r) => (
        <FriendlyEntry
          key={r.day} row={r} season={view.season} clubs={clubs?.clubs ?? []} mode={mode} userClubId={career.userClubId}
          report={r.report ? () => nav.push({ name: 'match-report', competition: FRIENDLY_COMPETITION, fixture: r.index, round: { kind: 'friendly', day: r.day } }) : undefined}
        />
      ))}
    </section>
  )
}
