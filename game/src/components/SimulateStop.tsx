// SimulateStop (runtime-design §7.4): why the last `simulate-to` stopped, on Home until the next action: a decision waiting (listed
// with its answer below it), the target reached, the season's end, or Stop after a matchday. Next decision before a match of the
// user's club names the match: the venue, the opponent and the competition, then the cup tie that follows it. The run that stops
// before his match opens its pre-match over Home, so the line shows on the Home Back returns to. On the cup day the match is the
// cup match of the day, and the cup match is played on its own day.
import { cupToday, todaysFriendly } from '../app/pacing.ts'
import type { Key } from '../i18n/en.ts'
import { clubNameText, type NameMode } from '../i18n/names.ts'
import { cupDate, formatDate, t } from '../i18n/t.ts'
import { cupName, divisionName } from './competition-names.ts'
import { useCareer } from '../stores/career.ts'
import { useLeague, type Stop } from '../stores/league.ts'
import { useNames } from '../stores/names.ts'
import { MATCHDAYS, type CareerView, type ClubRowView, type NextCupView } from '../worker/protocol.ts'
import { divisionTier } from '../app/world-shape.ts'

/**
 * the match the run stopped before: today's friendly of the user's, else the cup match of the cup day, else his league fixture of
 * the matchday to play with the cup tie that follows it on its own day; the plain line while the clubs are not read.
 */
function matchText(c: CareerView | null, clubs: readonly ClubRowView[], mode: NameMode): string {
  if (!c) return t('home.stopped.match')
  const friendly = todaysFriendly(c), cup = cupToday(c), f = c.nextFixture
  const at: { opponentId: number | null; venue: Key; competition: string } | null = friendly
    ? { opponentId: friendly.opponentId, venue: friendly.home ? 'home.stopped.venue.home' : 'home.stopped.venue.away', competition: t('home.stopped.friendly', { day: friendly.day }) }
    : cup
      ? {
          opponentId: cup.opponentId,
          venue: cup.neutral ? 'home.stopped.venue.neutral' : cup.home ? 'home.stopped.venue.home' : 'home.stopped.venue.away',
          competition: t('home.stopped.cup-match', { cup: cupName(cup.cup), stage: t(`cups.match.${cup.stage}` as Key), date: formatDate(cupDate(c.season, cup.date)) }),
        }
      : f && f.matchday === c.phase.matchday
        ? { opponentId: f.opponentId, venue: f.home ? 'home.stopped.venue.home' : 'home.stopped.venue.away', competition: t('home.stopped.league', { division: divisionName(c.league, divisionTier(c.division)), matchday: f.matchday }) }
        : null
  const club = at && at.opponentId !== null ? clubs.find((k) => k.clubId === at.opponentId) ?? null : null
  if (!at || !club) return t('home.stopped.match')
  const line = t('home.stopped.match-at', { venue: t(at.venue), club: clubNameText(club, mode), competition: at.competition })
  // on a matchday the cup tie that follows it on its own day, the final of date 39 after matchday 38
  const follows = !friendly && !cup && c.phase.name === 'matchday' && c.nextCup && c.phase.matchday !== null && Math.min(c.nextCup.date, MATCHDAYS) === c.phase.matchday ? c.nextCup : null
  return follows ? `${line} ${cupText(follows, c.season, clubs, mode)}` : line
}

/**
 * the cup tie that follows the matchday the run stopped before, on its own day, as a sentence after the match's, with the tie's own
 * date.
 */
function cupText(n: NextCupView, season: number, clubs: readonly ClubRowView[], mode: NameMode): string {
  const club = n.opponentId === null ? null : clubs.find((c) => c.clubId === n.opponentId) ?? null
  const params = { cup: cupName(n.cup), stage: t(`cups.match.${n.stage}` as Key), date: formatDate(cupDate(season, n.date)) }
  if (!club) return t('home.stopped.cup-undrawn', params)
  return t('home.stopped.cup', { ...params, club: clubNameText(club, mode), venue: t(n.neutral ? 'home.stopped.cup-venue.neutral' : n.home ? 'home.stopped.cup-venue.home' : 'home.stopped.cup-venue.away') })
}

/** The stop's text: the matchday a cancelled run stopped after, the match a run stopped before, or the reason's line. */
export function stopText(stop: Stop | null, career: CareerView | null, clubs: readonly ClubRowView[], mode: NameMode): string | null {
  if (!stop) return null
  return stop.reason === 'cancelled' && stop.matchday ? t('home.stopped-after', { matchday: stop.matchday })
    : stop.reason === 'match' ? matchText(career, clubs, mode) : t(`home.stopped.${stop.reason}`)
}

/** The text of the last stop, read from the stores as they are now. */
export function useStopText(): string | null {
  const stop = useLeague((s) => s.stop)
  const career = useCareer((s) => s.career)
  const clubs = useCareer((s) => s.clubs)
  const mode = useNames((s) => s.mode)
  return stopText(stop, career, clubs?.clubs ?? [], mode)
}

export function SimulateStop() {
  const stop = useLeague((s) => s.stop)
  const text = useStopText()
  // the wrapper stays in place before the next stop's line replaces its content
  return (
    <div data-testid="simulate-stop-live">
      {stop && <p className={`panel m-0${stop.reason === 'decision' ? ' panel-need' : ''}`} data-testid="simulate-stop" data-reason={stop.reason}>{text}</p>}
    </div>
  )
}
