// The Home's Next games card: the user's next four matches from today in date order, whatever they are, a played one gone, and the
// days left to the first counted in the game's days.
import assert from 'node:assert/strict'
import test from 'node:test'

import { daysTo, nextGames } from '../src/app/next-games.ts'
import type { CareerView, FixtureRowView, NextCupView, UserFriendlyView } from '../src/worker/protocol.ts'

const USER = 3
const phase = (name: string, day: number | null, matchday: number | null) => ({ name, day, matchday }) as CareerView['phase']
const career = (p: CareerView['phase'], friendlies: UserFriendlyView[] = [], nextCup: NextCupView | null = null): CareerView => ({
  kind: 'career', season: 1, phase: p, userClubId: USER, league: 0, division: 0, budgetK: 1000, nextFixture: null, nextCup, lastCup: null, followed: false, almanac: null, manager: null, board: null, sacking: null, moments: [],
  decisions: [], offers: [], version: 1, squadProblems: [], friendlies, areas: [0, 1, 2, 3], areaNames: ['', '', '', ''], secunda: true, lineupPolicy: 'balanced',
})
const friendly = (day: number, played = false): UserFriendlyView => ({ day, opponentId: 40 + day, home: day % 2 === 1, homeGoals: played ? 1 : null, awayGoals: played ? 0 : null, referee: null })
const FOUR = [friendly(5), friendly(9), friendly(13), friendly(17)]
/** The user's division's season: on matchday m the user meets club m, at home on odd matchdays; another pair plays too. */
const fixtures = (played = 0): FixtureRowView[] => Array.from({ length: 38 }, (_, k) => k + 1).flatMap((m) => [
  { index: 2 * m, matchday: m, homeId: m % 2 ? USER : m, awayId: m % 2 ? m : USER, homeGoals: m <= played ? 2 : null, awayGoals: m <= played ? 2 : null },
  { index: 2 * m + 1, matchday: m, homeId: 90, awayId: 91, homeGoals: null, awayGoals: null },
])
const ids = (c: CareerView, f: FixtureRowView[] | null) => nextGames(c, f).map((g) => `${g.kind}-${g.kind === 'friendly' ? g.day : g.kind === 'league' ? g.matchday : g.cup.date}`)
const cup = (date: number, opponentId: number | null, home: boolean | null, neutral = false): NextCupView => ({ cup: { kind: 'league', league: 0 } as NextCupView['cup'], stage: 'last-32', date, opponentId, home, neutral })

test('in the window the four friendlies come first, the league matchdays join as friendlies are played, a played one gone', () => {
  assert.deepEqual(ids(career(phase('summer-window', 1, null), FOUR), fixtures()), ['friendly-5', 'friendly-9', 'friendly-13', 'friendly-17'])
  const played = [friendly(5, true), friendly(9, true), friendly(13), friendly(17)]
  assert.deepEqual(ids(career(phase('summer-window', 10, null), played), fixtures()), ['friendly-13', 'friendly-17', 'league-1', 'league-2'])
  // a friendly passed by unplayed is not listed either
  assert.deepEqual(ids(career(phase('summer-window', 14, null), [friendly(5, true), friendly(9, true), friendly(13), friendly(17)]), fixtures()), ['friendly-17', 'league-1', 'league-2', 'league-3'])
  // while the fixtures are read, the friendlies alone
  assert.deepEqual(ids(career(phase('summer-window', 10, null), played), null), ['friendly-13', 'friendly-17'])
})

test('on a matchday the list starts at the matchday to play; a cup tie sits after the league matchday it follows', () => {
  assert.deepEqual(ids(career(phase('matchday', null, 4)), fixtures(3)), ['league-4', 'league-5', 'league-6', 'league-7'])
  assert.deepEqual(ids(career(phase('matchday', null, 4), [], cup(5, 70, true)), fixtures(3)), ['league-4', 'league-5', 'cup-5', 'league-6'])
  assert.deepEqual(ids(career(phase('winter-window', 2, null)), fixtures(19)), ['league-20', 'league-21', 'league-22', 'league-23'])
  assert.deepEqual(ids(career(phase('summary', null, null)), fixtures(38)), [])
  assert.deepEqual(ids({ ...career(phase('matchday', null, 4)), userClubId: null }, fixtures(3)), [])
})

test('a cup tie places the user\'s side by its venue, his side on the left on neutral ground, the opponent null until drawn', () => {
  const tie = (n: NextCupView) => nextGames(career(phase('matchday', null, 5), [], n), []).find((g) => g.kind === 'cup')!
  assert.deepEqual([tie(cup(5, 70, true)).homeId, tie(cup(5, 70, true)).awayId], [USER, 70])
  assert.deepEqual([tie(cup(5, 70, false)).homeId, tie(cup(5, 70, false)).awayId], [70, USER])
  assert.deepEqual([tie(cup(5, 70, null, true)).homeId, tie(cup(5, 70, null, true)).awayId], [USER, 70])
  assert.deepEqual([tie(cup(5, null, null)).homeId, tie(cup(5, null, null)).awayId], [USER, null])
})

test('the days to the first match count the game\'s days: a window day each, the matchday after the window\'s last day the next', () => {
  const c = career(phase('summer-window', 6, null), FOUR)
  const [first] = nextGames(c, fixtures())
  assert.equal(daysTo(c, first), 3)
  const late = career(phase('summer-window', 18, null), FOUR.map((f) => ({ ...f, homeGoals: 1, awayGoals: 1 })))
  assert.equal(daysTo(late, nextGames(late, fixtures())[0]), 4)
  const md = career(phase('matchday', null, 7))
  assert.equal(daysTo(md, nextGames(md, fixtures(6))[0]), 0)
  assert.equal(daysTo(md, nextGames(md, fixtures(6))[1]), null)
  const winter = career(phase('winter-window', 10, null))
  assert.equal(daysTo(winter, nextGames(winter, fixtures(19))[0]), 1)
})

test('on a cup day the list starts at the cup match, then the league matchdays after it', () => {
  const day = (md: number, nextCup: NextCupView) => career(phase('cup-day', null, md), [], nextCup)
  const on4 = day(4, cup(4, 70, true))
  assert.deepEqual(ids(on4, fixtures(4)), ['cup-4', 'league-5', 'league-6', 'league-7'])
  const list = nextGames(on4, fixtures(4))
  assert.equal(daysTo(on4, list[0]), 0)
  assert.equal(daysTo(on4, list[1]), null)
  // after matchday 38 only the cup final is left, on date 38 or, for the continental final, 39
  const final38 = day(38, cup(38, 70, null, true))
  assert.deepEqual(ids(final38, fixtures(38)), ['cup-38'])
  assert.equal(daysTo(final38, nextGames(final38, fixtures(38))[0]), 0)
  const final39 = day(38, cup(39, 70, null, true))
  assert.deepEqual(ids(final39, fixtures(38)), ['cup-39'])
  assert.equal(daysTo(final39, nextGames(final39, fixtures(38))[0]), 0)
})
