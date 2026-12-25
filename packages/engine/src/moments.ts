// The season's moments of the user's club (WM-35, WM-127, WM-128, WM-131, WM-136, WM-248; runtime-design §9.9b): the
// title, promotion, a continental place, relegation or leaving the world, each at the league matchday the table makes it certain,
// and a cup won at its final's date. Everything here is read from SeasonState: no draw is consumed and nothing is stored.
import { WM34, WM35, WM127, WM128 } from './constants.ts'
import { continentalPlaces, cupFinal, cupWinner } from './cups.ts'
import { divisionOf, divisionTier, hasSecunda, schedule } from './fixtures.ts'
import type { ClubId, Season } from './ids.ts'
import { standings } from './standings.ts'
import type { CupId, DivisionId, Fixture, World } from './types.ts'

export type MomentKind = 'title' | 'promoted' | 'relegated' | 'qualified' | 'cup-won'
export interface Moment {
  kind: MomentKind
  season: Season
  clubId: ClubId          // the user's club
  division: DivisionId    // the club's division this season
  matchday: number        // the league matchday it was decided on; a cup won, the date of its final, capped at the last matchday (WM-136, WM-264)
  date: number | null     // cup-won, the cup date of the final as stored (WM-136, WM-264); null for the other kinds
  cup: CupId | null       // cup-won: the cup won; qualified: the continental cup once the table can no longer change which, else null; others null
}

/** The order of the moments decided on one matchday. */
const ORDER: readonly MomentKind[] = ['title', 'promoted', 'qualified', 'relegated', 'cup-won']
const VICTORUM: CupId = { kind: 'continental', cup: 0 }
const BELLATORUM: CupId = { kind: 'continental', cup: 1 }

/**
 * The places `club` can still finish in after league matchday `m`, for m = 1 … upTo. A club c has p_c points from its results of
 * matchdays up to m and r_c matches left (its fixtures of a later matchday or not yet played), so at most M_c = p_c + win × r_c
 * (WM-35). The club is certainly above c when p > M_c and certainly below it when p_c > M: equal points go to the tiebreaks, which
 * are not certain. worst = n − #(certainly above); best = 1 + #(certainly below). When no club has a match left the WM-35 table
 * gives the place, tiebreaks included, and best = worst = that place.
 */
function placeBounds(world: World, division: DivisionId, club: ClubId, upTo: number): { best: number; worst: number }[] {
  const st = world.seasonState.divisions[division]
  const n = st.positions.length
  const out: { best: number; worst: number }[] = []
  // every match counts as left until its own matchday, whose results then move it to the points
  const points = new Map<ClubId, number>(st.positions.map((c) => [c, 0])), left = new Map<ClubId, number>(st.positions.map((c) => [c, 0]))
  const byDay: Fixture[][] = Array.from({ length: upTo + 1 }, () => [])
  for (const f of schedule(st.positions)) {
    left.set(f.homeId, left.get(f.homeId)! + 1)
    left.set(f.awayId, left.get(f.awayId)! + 1)
    if (f.matchday <= upTo) byDay[f.matchday].push(f)
  }
  for (let m = 1; m <= upTo; m++) {
    for (const f of byDay[m]) {
      const r = st.results[f.index]
      if (!r) continue
      left.set(f.homeId, left.get(f.homeId)! - 1)
      left.set(f.awayId, left.get(f.awayId)! - 1)
      const home = r.homeGoals > r.awayGoals ? WM35.win : r.homeGoals === r.awayGoals ? WM35.draw : WM35.loss
      const away = r.awayGoals > r.homeGoals ? WM35.win : r.homeGoals === r.awayGoals ? WM35.draw : WM35.loss
      points.set(f.homeId, points.get(f.homeId)! + home)
      points.set(f.awayId, points.get(f.awayId)! + away)
    }
    if ([...left.values()].every((k) => k === 0)) {
      const place = standings(world, m, division).findIndex((row) => row.clubId === club) + 1
      out.push({ best: place, worst: place })
      continue
    }
    const most = (c: ClubId) => points.get(c)! + WM35.win * left.get(c)!
    const p = points.get(club)!, max = most(club)
    const others = st.positions.filter((c) => c !== club)
    out.push({ best: 1 + others.filter((c) => points.get(c)! > max).length, worst: n - others.filter((c) => most(c) < p).length })
  }
  return out
}

/** The first matchday from 1 whose bounds hold `test`, null when none does. */
const firstWhere = (bounds: readonly { best: number; worst: number }[], test: (b: { best: number; worst: number }) => boolean, after = 0): number | null => {
  for (let m = after + 1; m <= bounds.length; m++) if (test(bounds[m - 1])) return m
  return null
}

/**
 * The user's club's moments of this season decided by league matchday `matchday`, in decision order (by matchday, then title,
 * promoted, qualified, relegated, cup-won); none without a club. In its division: `title` when its worst place is 1; `promoted` in a
 * Liga Secunda when its worst place is within WM127.moves; `relegated` when its best place is among the last WM127.moves of a Liga
 * Prima or the last WM128.exits of a Liga Secunda (leaving the world); a league without Liga Secunda (WM-248) has neither.
 * `qualified` in the Liga Prima of a world with continental cups, with q = continentalPlaces: when its worst place is within 2q, for
 * Calix Victorum when it is within q, Calix Bellatorum when its best place is below q, else no cup yet; after one with no cup, a
 * second for Calix Victorum when its worst place reaches q. `cup-won` for each cup it won whose final's stored date, a date after
 * the last matchday counting as the last, is up to `matchday`.
 */
export function momentsAt(world: World, matchday: number): Moment[] {
  const club = world.userClubId
  if (club === null) return []
  const division = divisionOf(world, club), season = world.seasonState.season
  const out: Moment[] = []
  const add = (kind: MomentKind, m: number | null, cup: CupId | null = null, date: number | null = null) => {
    if (m !== null) out.push({ kind, season, clubId: club, division, matchday: m, date, cup: cup && { ...cup } })
  }
  const upTo = Math.min(matchday, WM34.matchdays)
  if (upTo >= 1) {
    const bounds = placeBounds(world, division, club, upTo)
    const n = world.seasonState.divisions[division].positions.length, tier = divisionTier(world, division)
    add('title', firstWhere(bounds, (b) => b.worst === 1))
    if (tier === 1) add('promoted', firstWhere(bounds, (b) => b.worst <= WM127.moves))
    if (hasSecunda(world)) {
      const last = tier === 0 ? WM127.moves : WM128.exits
      add('relegated', firstWhere(bounds, (b) => b.best > n - last))
    }
    if (tier === 0 && world.leagues.length >= 2) {
      const q = continentalPlaces(world.leagues.length)
      const at = firstWhere(bounds, (b) => b.worst <= 2 * q)
      if (at !== null) {
        const b = bounds[at - 1]
        const cup = b.worst <= q ? VICTORUM : b.best > q ? BELLATORUM : null
        add('qualified', at, cup)
        if (cup === null) add('qualified', firstWhere(bounds, (x) => x.worst <= q, at), VICTORUM)
      }
    }
  }
  for (const state of world.seasonState.cups ?? []) {
    const final = cupFinal(state)
    if (final && cupWinner(state) === club) {
      const date = Math.min(final.date, WM34.matchdays)
      if (date <= matchday) add('cup-won', date, state.cup, final.date)
    }
  }
  return out.sort((a, b) => a.matchday - b.matchday || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
}

const momentKey = (m: Moment): string => `${m.kind}|${m.cup ? JSON.stringify(m.cup) : ''}`

/** The moments decided on league matchday `matchday` itself: those of momentsAt(matchday) not among momentsAt(matchday − 1), by kind and cup. */
export function newMoments(world: World, matchday: number): Moment[] {
  const before = new Set(momentsAt(world, matchday - 1).map(momentKey))
  return momentsAt(world, matchday).filter((m) => !before.has(momentKey(m)))
}
