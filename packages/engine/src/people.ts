// the people of a club and of a match as the game names them: every club's manager (WM-222, WM-233), a manager's card and a
// referee's card (WM-236). Views only: they read the world and the pack, draw nothing and change nothing.
import { coachValue, toStars } from '@football-reborn/contract'

import { startReputation } from './board.ts'
import { refereeOf } from './clone.ts'
import { clubIdsOf } from './club-index.ts'
import { coachFormations } from './coach.ts'
import { cupCompetition, cupDateMatches, cupDatesOf } from './cups.ts'
import { divisionOf, schedule } from './fixtures.ts'
import type { ClubId, DnaId } from './ids.ts'
import { FRIENDLY } from './lineup.ts'
import type { PackIndex } from './pack-index.ts'
import { standings } from './standings.ts'
import { retireChanceAt } from './user-manager.ts'
import type { CloneName, CoachSeasonRow, FormationId, MatchResult, TrophyRow, World } from './types.ts'
import { coachNameView, nameView, type CloneNameView, type ManagerCardView, type ManagersView, type RefereeCardView, type RefereeMatchView } from './views.ts'

/** The manager of a club as the world holds him: a coach clone on an AI club's bench, or the user's manager at his club. */
interface Held {
  user: boolean; dnaId: DnaId; name: CloneName; birthSeason: number; seasons: readonly CoachSeasonRow[]; trophies: readonly TrophyRow[]
  formations: FormationId[]; develop: number | null; motivate: number | null; reputation?: number
}

function heldAt(world: World, pack: PackIndex, clubId: ClubId): Held | null {
  if (clubId === world.userClubId) {
    const um = world.userManager
    return um ? { user: true, dnaId: um.dnaId, name: um.name, birthSeason: um.birthSeason, seasons: um.seasons, trophies: um.trophies, formations: um.formations, develop: um.develop, motivate: um.motivate, reputation: um.reputation } : null
  }
  for (const c of Object.values(world.coaches ?? {})) {
    if (c.clubId !== clubId) continue
    return { user: false, dnaId: c.dnaId, name: c.name, birthSeason: c.birthSeason, seasons: c.seasons, trophies: c.trophies, formations: coachFormations(world, pack, c.id), develop: null, motivate: null, reputation: c.reputation }
  }
  return null
}

/** every club's manager in club id order, the user's at his club; a club with an empty bench is not listed. */
export function managersView(world: World, pack: PackIndex): ManagersView {
  const managers = clubIdsOf(world).flatMap((k) => {
    const m = heldAt(world, pack, k as ClubId)
    return m ? [{ clubId: k, name: coachNameView(pack, m.name, m.dnaId), age: world.season - m.birthSeason, user: m.user }] : []
  })
  return { kind: 'managers', managers }
}

/** WM-300: a coach's six sliders as the card shows them (WM-234); a five-level style (in a save from an older version) reads mentality 3, and the middle where the pack lacks them. */
const styleOf = (st: readonly number[] | undefined) => {
  const [tempo, width, pressing, lineHeight, passingStyle, mentality] =
    st?.length === 6 ? st : st?.length === 5 ? [...st, 3] : [3, 3, 3, 3, 3, 3]
  return { tempo, width, pressing, lineHeight, passingStyle, mentality }
}

/**
 * the card of the manager of `clubId`; null when the club has none. His values are those he manages with: a coach clone's are
 * his legend's (WM-226, WM-234), the user's manager's developing and motivating those stored at the pick (WM-233), each on WM-1's
 * scale around his legend's base as page 150's card reads them; null for a coach whose legend the pack lacks. His seasons at
 * the club count this one, unless its row is already stored (the season's summary); the record is the club's league table row
 * this season; the trophies are those of his seasons there (WM-238).
 * the user's manager's card carries from 56 the chance he retires at the season's end (WM-223), as Home's Manager row does;
 * null for a coach clone and below 56.
 */
export function managerCardView(world: World, pack: PackIndex, clubId: ClubId): ManagerCardView | null {
  const m = heldAt(world, pack, clubId)
  if (!m) return null
  const coach = pack.coachByPerson.get(m.dnaId)
  const z = (stored: number | null, legend: number) => toStars(coachValue(stored ?? legend, coach!.stars))
  const values = coach ? {
    developing: z(m.develop, coach.develop), motivating: z(m.motivate, coach.motivate),
    discipline: coach.discipline === undefined ? z(null, 0) : toStars(coach.discipline),
    reading: coach.reading === undefined ? z(null, 0) : toStars(coach.reading),
    style: styleOf(coach.style),
  } : null
  const here = new Set(m.seasons.filter((r) => r.clubId === clubId).map((r) => r.season))
  const row = standings(world, Infinity, divisionOf(world, clubId)).find((r) => r.clubId === clubId)
  const age = world.season - m.birthSeason
  return {
    kind: 'manager-card', clubId, user: m.user, name: coachNameView(pack, m.name, m.dnaId), age, retireChance: m.user ? retireChanceAt(age) : null,
    reputation: toStars(m.reputation ?? startReputation(pack, m.dnaId)),
    nationality: pack.personById.get(m.dnaId)?.nationality ?? null, formations: [...m.formations], values,
    seasons: here.has(world.season) ? here.size : here.size + 1, record: { played: row?.played ?? 0, won: row?.won ?? 0, drawn: row?.drawn ?? 0, lost: row?.lost ?? 0 },
    trophies: m.trophies.filter((t) => here.has(t.season)).map((t) => ({ season: t.season, competition: t.competition })),
  }
}

/** WM-236: the referee's name view as the match page's (match-view.ts): his person's known name as the DNA's. */
export const refereeView = (pack: PackIndex, name: CloneName | undefined | null): CloneNameView | null => (name ? nameView(pack, name, null) : null)

/** the referee WM-236 gives the match of fixture `fixture` of `competition` this season. */
export const refereeAt = (world: World, pack: PackIndex, competition: number, fixture: number): CloneNameView | null =>
  refereeView(pack, refereeOf(world, world.season, competition, fixture))

/**
 * the card of the referee whose clone carries `code`; null when no referee clone does. His matches are the season's played
 * ones whose result stores him: the friendlies by window day, then each league matchday's league matches and the cup matches played
 * after it, the divisions in id order and the cups in competition order.
 */
export function refereeCardView(world: World, pack: PackIndex, code: string): RefereeCardView | null {
  const ref = world.referees?.find((r) => r.name.dnaCode === code)
  if (!ref) return null
  const his = (r: MatchResult | null): r is MatchResult => !!r && r.referee?.dnaCode === code && r.referee.generation === ref.name.generation
  const row = (competition: number, at: { day?: number; matchday?: number }, homeId: number, awayId: number, r: MatchResult): RefereeMatchView => ({
    competition, day: at.day ?? null, matchday: at.matchday ?? null, homeId, awayId, homeGoals: r.homeGoals, awayGoals: r.awayGoals,
    yellow: r.cards.filter((c) => c.kind === 'yellow').length, red: r.cards.filter((c) => c.kind !== 'yellow').length,
    penalties: r.scorers.filter((g) => g.penalty).length,
  })
  const ss = world.seasonState
  const matches: RefereeMatchView[] = (ss.friendlies ?? []).filter((f) => his(f.result)).sort((a, b) => a.day - b.day)
    .map((f) => row(FRIENDLY, { day: f.day }, f.homeId, f.awayId, f.result!))
  const fixtures = ss.divisions.map((d) => schedule(d.positions))
  const last = Math.max(0, ...fixtures.map((fx) => Math.max(0, ...fx.map((f) => f.matchday))))
  for (let md = 1; md <= last; md++) {
    ss.divisions.forEach((d, k) => {
      for (const f of fixtures[k]) if (f.matchday === md && his(d.results[f.index])) matches.push(row(k, { matchday: md }, f.homeId, f.awayId, d.results[f.index]!))
    })
    for (const date of cupDatesOf(md)) {
      for (const cup of [...(ss.cups ?? [])].sort((a, b) => cupCompetition(a.cup) - cupCompetition(b.cup))) {
        for (const x of cupDateMatches(cup, date)) if (his(x.result)) matches.push(row(cupCompetition(cup.cup), { matchday: date }, x.homeId, x.awayId, x.result!))
      }
    }
  }
  return { kind: 'referee-card', code, name: nameView(pack, ref.name, null), nationality: pack.personById.get(ref.dnaId)?.nationality ?? null, matches }
}
