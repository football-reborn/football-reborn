// The Home's Next games card: the user's club's next four matches from today, in date order, whatever they are: the summer window's
// friendlies (WM-214), the league matchdays (WM-34) and the next cup tie. A played match leaves the list. The days left are counted
// in the game's days: a window day each, and the matchday after a window's last day comes the day after it. On the cup day the cup
// match of the day comes first, then the league matchdays from the one after it.
import { WINDOW_DAYS, WINTER_AFTER_MATCHDAY, type CareerView, type FixtureRowView, type NextCupView } from '../worker/protocol.ts'

/** How many matches the card lists. */
export const NEXT_GAMES = 4

/** One coming match of the user's club, the home side first; a cup tie's opponent is null until it is drawn (WM-131). */
export type NextGame =
  | { kind: 'friendly'; day: number; homeId: number; awayId: number }
  | { kind: 'league'; matchday: number; homeId: number; awayId: number }
  | { kind: 'cup'; cup: NextCupView; homeId: number | null; awayId: number | null }

/** The first league matchday still to play from today's phase; null outside the windows and the matchdays, and after matchday 38 on the cup day. */
function firstMatchday(c: CareerView): number | null {
  const p = c.phase
  if (p.name === 'summer-window') return 1
  if (p.name === 'winter-window') return WINTER_AFTER_MATCHDAY + 1
  if (p.name === 'matchday') return p.matchday
  if (p.name === 'cup-day') return p.matchday !== null && p.matchday < 38 ? p.matchday + 1 : null
  return null
}

/** The window day, matchday or cup date a game is keyed by on the card. */
export const gameAt = (g: NextGame): number => (g.kind === 'friendly' ? g.day : g.kind === 'league' ? g.matchday : g.cup.date)

/**
 * The user's next matches from today in date order, at most NEXT_GAMES: today's window's unplayed friendlies, then his unplayed
 * league fixtures from the matchday to play (`fixtures`, his division's season, or null while it is read), with the next cup tie
 * after the league matchday it follows. On the cup day the cup match of the day comes first, then the league matchdays from the one
 * after it. None without a club, or outside the windows and the matchdays.
 */
export function nextGames(c: CareerView, fixtures: readonly FixtureRowView[] | null): NextGame[] {
  const user = c.userClubId
  const cupDay = c.phase.name === 'cup-day'
  const from = firstMatchday(c)
  if (user === null || (from === null && !cupDay)) return []
  const games: { order: number; game: NextGame }[] = []
  if (c.phase.name === 'summer-window') {
    const today = c.phase.day ?? 1
    for (const f of c.friendlies) {
      if (f.homeGoals !== null || f.day < today) continue
      games.push({ order: f.day - 100, game: { kind: 'friendly', day: f.day, homeId: f.home ? user : f.opponentId, awayId: f.home ? f.opponentId : user } })
    }
  }
  if (from !== null) for (const f of fixtures ?? []) {
    if (f.matchday < from || f.homeGoals !== null || (f.homeId !== user && f.awayId !== user)) continue
    games.push({ order: 2 * f.matchday, game: { kind: 'league', matchday: f.matchday, homeId: f.homeId, awayId: f.awayId } })
  }
  const cup = c.nextCup
  if (cup && (cupDay || (from !== null && cup.date >= from))) {
    // the user's side on the left at home and on neutral ground
    const away = cup.home === false
    games.push({ order: 2 * cup.date + 1, game: { kind: 'cup', cup, homeId: away ? cup.opponentId : user, awayId: away ? user : cup.opponentId } })
  }
  return games.sort((a, b) => a.order - b.order).slice(0, NEXT_GAMES).map((g) => g.game)
}

/** The game's days from today to `g`, when it is the first of the card: 0 for today; null when the count does not apply. */
export function daysTo(c: CareerView, g: NextGame): number | null {
  const p = c.phase
  if (g.kind === 'friendly') return p.name === 'summer-window' ? g.day - (p.day ?? 1) : null
  const md = gameAt(g)
  if (p.name === 'matchday') return md === p.matchday ? 0 : null
  // on the cup day only the cup match of the day is today's
  if (p.name === 'cup-day') return g.kind === 'cup' ? 0 : null
  if (p.name === 'summer-window' && md === 1) return WINDOW_DAYS.summer - (p.day ?? 1) + 1
  if (p.name === 'winter-window' && md === WINTER_AFTER_MATCHDAY + 1) return WINDOW_DAYS.winter - (p.day ?? 1) + 1
  return null
}
