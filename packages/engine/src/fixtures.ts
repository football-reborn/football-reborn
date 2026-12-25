// The double round robin (WM-34; runtime-design §9.9, §19.1). Fixtures are derived from each division's positions,
// which a seeded shuffle draws at each season start; the world stores only the positions.
import { WM34, WM91 } from './constants.ts'
import type { ClubId, Season } from './ids.ts'
import { stream, type Rng } from './rng.ts'
import type { DivisionId, Fixture, LeagueId, Phase, World } from './types.ts'

const shuffled = (rng: Rng, clubIds: readonly ClubId[]): ClubId[] => {
  const order = [...clubIds].sort((a, b) => a - b)
  rng.shuffle(order)
  return order
}

/** WM-34: the clubs in ascending id shuffled by stream(seed, 'fixtures', season). */
export const seasonPositions = (seed: string, season: Season, clubIds: readonly ClubId[]): ClubId[] =>
  shuffled(stream(seed, 'fixtures', season), clubIds)

/**
 * WM-34 for every division: one stream(seed, 'fixtures', season) shuffles each division's clubs in ascending id, the
 * divisions in DivisionId order, so division 0 draws the positions seasonPositions gives it alone.
 */
export function divisionPositions(seed: string, season: Season, divisions: readonly (readonly ClubId[])[]): ClubId[][] {
  const rng = stream(seed, 'fixtures', season)
  return divisions.map((clubIds) => shuffled(rng, clubIds))
}

/**
 * WM-34 circle method on an even number n of positions: in round r the club at position i meets the one at n − 1 − i,
 * at home when r is even; then position n − 1 moves to 1. Rounds 0…n − 2 are matchdays 1…n − 1; the next n − 1
 * repeat them, venues swapped. A continental group plays it on its four positions (WM-131).
 */
export function roundRobin(positions: readonly ClubId[]): Fixture[] {
  const n = positions.length
  if (n < 2 || n % 2 !== 0 || new Set(positions).size !== n) throw new Error(`a round robin needs an even number of distinct clubs, got ${n}`)
  const t = [...positions], last = n - 1
  const rounds: [ClubId, ClubId][][] = []
  for (let r = 0; r < last; r++) {
    const round: [ClubId, ClubId][] = []
    for (let i = 0; i < n / 2; i++) round.push(r % 2 === 0 ? [t[i], t[last - i]] : [t[last - i], t[i]])
    rounds.push(round)
    t.splice(1, 0, t.pop()!)
  }
  const out: Fixture[] = []
  for (const [half, swap] of [[0, false], [1, true]] as const) {
    rounds.forEach((round, r) => {
      for (const [h, a] of round) {
        out.push({ index: out.length, matchday: half * last + r + 1, homeId: swap ? a : h, awayId: swap ? h : a })
      }
    })
  }
  return out
}

/** WM-34: a division's 380 fixtures over 38 matchdays, the circle method on its 20 positions. */
export function schedule(positions: readonly ClubId[]): Fixture[] {
  if (positions.length !== WM34.clubs || new Set(positions).size !== WM34.clubs) {
    throw new Error(`schedule needs ${WM34.clubs} distinct clubs, got ${positions.length}`)
  }
  return roundRobin(positions)
}

/** The season's fixture list of one division (division 0, the fixture's only one, by default). */
export const fixtureList = (world: World, division: DivisionId = 0): Fixture[] => schedule(world.seasonState.divisions[division].positions)

/** The division a club plays in; it throws for a club in none. */
export function divisionOf(world: World, clubId: ClubId): DivisionId {
  const d = world.divisions.findIndex((v) => v.clubIds.includes(clubId))
  if (d < 0) throw new Error(`club ${clubId} plays in no division`)
  return d
}

/** The league a club plays in; it throws for a club in none. */
export function leagueOf(world: World, clubId: ClubId): LeagueId {
  const l = world.leagues.findIndex((v) => v.clubIds.includes(clubId))
  if (l < 0) throw new Error(`club ${clubId} plays in no league`)
  return l
}

/** WM-262: the league matchday a phase belongs to: `next` on a matchday, `Math.min(date, WM34.matchdays)` on a cup day, null elsewhere. */
export const matchdayOf = (p: Phase): number | null =>
  p.kind === 'matchday' ? p.next : p.kind === 'cup-day' ? Math.min(p.date, WM34.matchdays) : null

/** The league matchday the phase leads to (season.ts's nextMatchday reads the results instead): matchday 1 from the draft and the summer window, 20 from the winter window. */
export function nextLeagueMatchday(world: World): number | null {
  const p = world.phase
  if (p.kind === 'matchday') return p.next
  if (p.kind === 'cup-day') {
    const md = matchdayOf(p)
    return md !== null && md < WM34.matchdays ? md + 1 : null
  }
  if (p.kind === 'draft' || p.kind === 'summer-window') return 1
  if (p.kind === 'winter-window') return WM91.winterAfterMatchday + 1
  return null
}

/** WM-248: a league's WM-124 area; the four-league world's leagues are the four areas in order. */
export const leagueArea = (world: World, league: LeagueId): number => world.areas?.[league] ?? league

/** WM-248: whether the world's leagues keep two divisions; every league has as many. */
export const hasSecunda = (world: World): boolean => world.divisions.length > world.leagues.length

/** WM-248: a division's tier, 0 for a Liga Prima and 1 for a Liga Secunda; a league of one division holds tier 0 alone. */
export const divisionTier = (world: World, division: DivisionId): number => (hasSecunda(world) ? division % 2 : 0)

/** A league's divisions in ascending id, the Liga Prima first (runtime-design §19.1); the fixture's league holds division 0 alone. */
export const leagueDivisions = (world: World, league: LeagueId): DivisionId[] =>
  world.divisions.flatMap((v, d) => (world.leagues[league].clubIds.includes(v.clubIds[0]) ? [d] : []))

/** The user's league: the user's club's, or without a club the league of the last club the user managed (WM-135, runtime-design §19.7). */
export const userLeague = (world: World): LeagueId =>
  world.userClubId !== null ? leagueOf(world, world.userClubId) : world.noClub!.league

/** The user's division: the user's club's, or without a club the Liga Prima of the user's league (WM-135). */
export const userDivision = (world: World): DivisionId =>
  world.userClubId !== null ? divisionOf(world, world.userClubId) : leagueDivisions(world, world.noClub!.league)[0]
