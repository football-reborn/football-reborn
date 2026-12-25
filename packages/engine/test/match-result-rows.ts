// Row VIS-044 (runtime-design §8.6, §10): a played match of the season, league fixture or cup match, read from its stored
// result by match-result, without changing the session. Run by match-result.test.ts and by specs/adapters/views.ts.
import assert from 'node:assert/strict'

import {
  applyCommand, assertViewShape, buildPackIndex, cupDateMatches, cupStage, cupState, fixtureList, generateWorld, harnessAnswer, harnessCareer,
  pendingDecisions, runQuery, worldHash,
  type Command, type CupId, type MatchResult, type MatchResultView, type Query, type Session,
} from '../src/index.ts'
import { drawCupDate } from '../src/cups.ts'
import { CLUBS, OFFICIAL, OFFICIAL_CLUBS, SMALL, TWO } from './generate-packs.ts'

const SEED = 'g208'

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : r.rejection.code}`)
}

/** The two-league world of the small almanac, the user in league 0, played through matchday 3 (phase matchday 4). */
function playedThroughThree(): Session {
  const g = generateWorld({ almanac: SMALL, almanacClubs: CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: TWO, seed: SEED })
  const pack = buildPackIndex(g.pack, SEED)
  const s = harnessCareer(pack, SEED, g.clubs, TWO)
  while (!(s.world.phase.kind === 'matchday' && s.world.phase.next === 4)) {
    for (let d = pendingDecisions(s)[0]; d; d = pendingDecisions(s)[0]) {
      if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
      else ok(s, harnessAnswer(s))
    }
    const p = s.world.phase
    if (p.kind === 'matchday') ok(s, { type: 'play-matchday' })
    else if (p.kind === 'cup-day') ok(s, { type: 'play-cup-day' })
    else if (p.kind === 'summer-window' || p.kind === 'winter-window') ok(s, { type: 'advance-window-day' })
    else if (p.kind === 'draft') ok(s, { type: 'auto-complete-draft' })
    else throw new Error(`unexpected phase ${JSON.stringify(p)}`)
  }
  return s
}

const frozen = (s: Session) => [worldHash(s.world), s.version, s.journal.length]

/** A match-result's fixture against the result the world stores for it: score, scorers, cards, changes, injuries, ratings and referee. */
function checkFixture(view: MatchResultView, r: MatchResult, where: string): void {
  const f = view.fixture
  assert.deepEqual([f.homeGoals, f.awayGoals], [r.homeGoals, r.awayGoals], `${where}: score`)
  assert.deepEqual(
    f.scorers.map((g) => [g.cloneId, g.side, g.minute, g.plus, g.penalty]),
    r.scorers.map((g, i) => [g.cloneId, g.side, r.goalMinutes[i]?.minute ?? 0, r.goalMinutes[i]?.plus ?? 0, g.penalty === true]),
    `${where}: scorers`,
  )
  assert.deepEqual(
    f.cards.map((c) => [c.cloneId, c.side, c.kind, c.minute, c.plus]),
    r.cards.map((c) => [c.cloneId, c.side, c.kind, c.minute, c.plus]),
    `${where}: cards`,
  )
  assert.deepEqual(
    f.changes.map((c) => [c.side, c.outId, c.inId, c.minute, c.plus]),
    r.substitutions.map((c) => [c.side, c.outId, c.inId, c.minute, c.plus]),
    `${where}: changes`,
  )
  assert.deepEqual(
    f.injuries.map((i) => [i.cloneId, i.side, i.matchdays, i.minute, i.plus]),
    r.injuries.map((i) => [i.cloneId, i.side, i.matchdays, i.minute, i.plus]),
    `${where}: injuries`,
  )
  assert.deepEqual(f.ratings.filter((x) => x.side === 'home').map((x) => x.rating), r.ratings.home, `${where}: home ratings`)
  assert.deepEqual(f.ratings.filter((x) => x.side === 'away').map((x) => x.rating), r.ratings.away, `${where}: away ratings`)
  assert.equal(f.ratings.length, r.ratings.home.length + r.ratings.away.length, `${where}: ratings count`)
  if (r.referee) {
    assert.ok(f.referee, `${where}: referee`)
    assert.deepEqual([f.referee!.firstName, f.referee!.dnaCode, f.referee!.generation], [r.referee.firstName, r.referee.dnaCode, r.referee.generation], `${where}: referee name`)
  } else assert.equal(f.referee, null, `${where}: no referee`)
}

export function vis044(): void {
  const s = playedThroughThree()
  const w = s.world
  assert.deepEqual(w.areas, [0, 2], 'the generated world is the two-league one')
  assert.deepEqual(w.divisions.map((d) => d.clubIds.length), [20, 20])
  assert.equal(Object.keys(w.clubs).length, 40)
  const before = frozen(s)
  const user = w.userClubId!
  const userDivision = w.divisions.findIndex((d) => d.clubIds.includes(user))
  const rejected = (q: unknown, code: string): void => {
    const after = frozen(s)
    assert.deepEqual(runQuery(s, q as Query), { kind: 'query-rejected', code }, `${JSON.stringify(q)}: ${code}`)
    assert.deepEqual(frozen(s), after, `${JSON.stringify(q)} changed the session`)
  }

  // every played league fixture of both divisions, at its matchday, with its stored result
  let leagueChecked = 0, leagueReports = 0
  for (let division = 0; division < w.divisions.length; division++) {
    const results = w.seasonState.divisions[division].results
    for (const f of fixtureList(w, division)) {
      const r = results[f.index]
      if (!r) continue
      const q = { type: 'match-result', division, index: f.index } as const
      const view = runQuery(s, q)
      assert.equal(view.kind, 'match-result', `${JSON.stringify(q)}: ${JSON.stringify(view)}`)
      if (view.kind !== 'match-result') continue
      assertViewShape(view)
      assert.deepEqual(frozen(s), before, 'a match-result query changed the session')
      assert.equal(view.division, division, `${division}/${f.index}: division`)
      assert.equal(view.cup, null, `${division}/${f.index}: cup`)
      assert.equal(view.matchday, f.matchday, `${division}/${f.index}: matchday`)
      assert.equal(view.stage, null, `${division}/${f.index}: stage`)
      assert.equal(view.neutral, false, `${division}/${f.index}: neutral`)
      assert.equal(view.extraTime, false, `${division}/${f.index}: extra time`)
      assert.equal(view.penaltiesWinner, null, `${division}/${f.index}: penalties`)
      assert.deepEqual([view.fixture.homeId, view.fixture.awayId], [f.homeId, f.awayId], `${division}/${f.index}: clubs`)
      assert.deepEqual([view.fixture.competition, view.fixture.fixture], [division, f.index], `${division}/${f.index}: fixture place`)
      const expected = division === userDivision && f.matchday === 3
      assert.equal(view.fixture.report, expected, `${division}/${f.index}: report`)
      if (expected) leagueReports++
      checkFixture(view, r, `league ${division}/${f.index}`)
      leagueChecked++
    }
  }
  assert.ok(leagueChecked > 0, 'played league fixtures')
  assert.ok(leagueReports > 0, 'the user division keeps its last matchday')

  // every played cup match of the four cups of a two-league world
  const cups: CupId[] = [{ kind: 'league', league: 0 }, { kind: 'league', league: 1 }, { kind: 'continental', cup: 0 }, { kind: 'continental', cup: 1 }]
  let cupChecked = 0, cupReports = 0, earlierReports = 0
  let playedCup: { cup: CupId; date: number; homeId: number; awayId: number } | null = null
  let upcoming: { cup: CupId; date: number; homeId: number; awayId: number } | null = null
  for (const cup of cups) {
    const st = cupState(w, cup)
    assert.ok(st, `cup ${JSON.stringify(cup)} is open`)
    if (!st) continue
    for (let date = 1; date <= 39; date++) {
      const matches: ReturnType<typeof cupDateMatches> = cupDateMatches(st, date)
      for (const m of matches) {
        if (!m.result) {
          if (date > 3 && !upcoming) upcoming = { cup, date, homeId: m.homeId, awayId: m.awayId }
          continue
        }
        if (!playedCup) playedCup = { cup, date, homeId: m.homeId, awayId: m.awayId }
        const r = m.result
        const q: Query = { type: 'match-result', cup, date, homeId: m.homeId, awayId: m.awayId }
        const view: ReturnType<typeof runQuery> = runQuery(s, q)
        assert.equal(view.kind, 'match-result', `${JSON.stringify(q)}: ${JSON.stringify(view)}`)
        if (view.kind !== 'match-result') continue
        assertViewShape(view)
        assert.deepEqual(frozen(s), before, 'a match-result query changed the session')
        assert.equal(view.division, null, `${JSON.stringify(cup)} ${date}: division`)
        assert.deepEqual(view.cup, cup, `${JSON.stringify(cup)} ${date}: cup`)
        assert.equal(view.matchday, date, `${JSON.stringify(cup)} ${date}: matchday`)
        assert.equal(view.stage, cupStage(cup, date), `${JSON.stringify(cup)} ${date}: stage`)
        assert.equal(view.neutral, m.neutral, `${JSON.stringify(cup)} ${date}: neutral`)
        assert.equal(view.extraTime, 'extraTime' in r ? r.extraTime : false, `${JSON.stringify(cup)} ${date}: extra time`)
        assert.equal(view.penaltiesWinner, ('penaltiesWinner' in r ? r.penaltiesWinner : null) ?? null, `${JSON.stringify(cup)} ${date}: penalties`)
        assert.deepEqual([view.fixture.homeId, view.fixture.awayId], [m.homeId, m.awayId], `${JSON.stringify(cup)} ${date}: clubs`)
        const kept = s.records?.find((rec) => rec.competition >= 8 && rec.competition < 14 && rec.result === r) ?? null
        assert.equal(view.fixture.report, kept !== null, `${JSON.stringify(cup)} ${date}: report`)
        if (kept) {
          assert.deepEqual([view.fixture.competition, view.fixture.fixture], [kept.competition, kept.fixture], `${JSON.stringify(cup)} ${date}: kept place`)
          assert.ok(m.homeId === user || m.awayId === user, `${JSON.stringify(cup)} ${date}: only the user's cup match is kept`)
          assert.equal(date, 3, `${JSON.stringify(cup)} ${date}: the user's cup match is date 3`)
          cupReports++
        } else {
          assert.deepEqual([view.fixture.competition, view.fixture.fixture], [-1, -1], `${JSON.stringify(cup)} ${date}: no kept place`)
          if (date < 3) earlierReports++
        }
        checkFixture(view, r, `cup ${JSON.stringify(cup)} ${date}`)
        cupChecked++
      }
    }
  }
  assert.ok(cupChecked > 0, 'played cup matches')
  assert.equal(cupReports, 1, 'the user cup match of date 3 opens its record')
  assert.ok(earlierReports > 0, 'earlier cup dates keep no record')

  // the competition and index cupDateMatches reads from a cup's state are the ones the date's draw gave its matches: a group
  // date, a league cup's later round, and the semi-finals and final after the groups
  const copy = structuredClone(w), place = (m: { k: number; index: number; homeId: number; awayId: number }) => [m.k, m.index, m.homeId, m.awayId]
  const decided = copy.seasonState.cups!.flatMap((st) => st.rounds.flatMap((r) => r.ties.map((t) => t.result))).find((r) => r && r.homeGoals !== r.awayGoals)
  assert.ok(decided, 'a tie won in normal time')
  const drawnOf = { group: 0, league: 0, knockout: 0 }
  for (let date = 4; date <= 39; date++) {
    const drawn = drawCupDate(copy, date)
    for (const m of drawn) drawnOf[m.group ? 'group' : m.k < 12 ? 'league' : 'knockout']++
    assert.deepEqual(copy.seasonState.cups!.flatMap((st) => cupDateMatches(st, date)).map(place), drawn.map(place), `date ${date}: the places the draw gave`)
    for (const m of drawn) if (m.tie) m.tie.result = structuredClone(decided)
  }
  assert.ok(drawnOf.group && drawnOf.league && drawnOf.knockout, `each kind of cup match was drawn: ${JSON.stringify(drawnOf)}`)

  // rejections: unplayed, unknown index or division, unknown cup, swapped clubs and bad arguments
  const unplayed = fixtureList(w, userDivision).find((f) => !w.seasonState.divisions[userDivision].results[f.index])
  assert.ok(unplayed, 'an unplayed league fixture')
  rejected({ type: 'match-result', division: userDivision, index: unplayed!.index }, 'not-played')
  rejected({ type: 'match-result', division: userDivision, index: 9999 }, 'not-played')
  rejected({ type: 'match-result', division: userDivision, index: -1 }, 'not-played')
  rejected({ type: 'match-result', division: userDivision, index: '0' }, 'not-played')
  rejected({ type: 'match-result', division: userDivision }, 'not-played')
  rejected({ type: 'match-result', division: 99, index: 0 }, 'unknown-division')
  rejected({ type: 'match-result', division: '0', index: 0 }, 'unknown-division')
  rejected({ type: 'match-result', index: 0 }, 'unknown-division')
  rejected({ type: 'match-result', cup: null, date: 3, homeId: 1, awayId: 2 }, 'unknown-cup')
  rejected({ type: 'match-result', cup: { kind: 'league', league: 9 }, date: 3, homeId: 1, awayId: 2 }, 'unknown-cup')
  rejected({ type: 'match-result', cup: { kind: 'continental', cup: 2 }, date: 3, homeId: 1, awayId: 2 }, 'unknown-cup')
  rejected({ type: 'match-result', cup: 'league-0', date: 3, homeId: 1, awayId: 2 }, 'unknown-cup')
  assert.ok(playedCup, 'a played cup match')
  if (playedCup) {
    rejected({ type: 'match-result', cup: playedCup.cup, date: playedCup.date, homeId: playedCup.awayId, awayId: playedCup.homeId }, 'not-played')
    rejected({ type: 'match-result', cup: playedCup.cup, date: 1, homeId: playedCup.homeId, awayId: playedCup.awayId }, 'not-played')
    rejected({ type: 'match-result', cup: playedCup.cup, date: '2', homeId: playedCup.homeId, awayId: playedCup.awayId }, 'not-played')
    rejected({ type: 'match-result', cup: playedCup.cup, date: playedCup.date, homeId: '1', awayId: playedCup.awayId }, 'not-played')
    rejected({ type: 'match-result', cup: playedCup.cup, date: playedCup.date, homeId: playedCup.homeId, awayId: 1.5 }, 'not-played')
    rejected({ type: 'match-result', cup: playedCup.cup, date: playedCup.date, homeId: playedCup.homeId }, 'not-played')
  }
  assert.ok(upcoming, 'a cup match still to play')
  if (upcoming) rejected({ type: 'match-result', cup: upcoming.cup, date: upcoming.date, homeId: upcoming.homeId, awayId: upcoming.awayId }, 'not-played')
  assert.deepEqual(frozen(s), before, 'the queries changed the session')
}
