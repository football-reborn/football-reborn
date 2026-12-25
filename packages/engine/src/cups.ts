// The league cups and the continental cups (WM-131, WM-136; runtime-design §19.1, §19.2). A world of two to four leagues plays
// them (WM-248): competitions 8–11 are the league cups of leagues 0–3, 12 Calix Victorum and 13 Calix Bellatorum. The cups live in
// SeasonState: opened when matchday 1 starts, each played on the dates after its league matchdays; the user's cup match has a
// day of its own (WM-262).
// Draws come from stream(seed, 'cup', season, competition, round), so no league, market or friendly draw moves.
import { fieldEleven } from './ai/transfers.ts'
import { advanceMatch, benchOf, chainMeans, keptLineup, matchKey, takersOf, type MatchContext, type MatchSide, type MatchState } from './chain.ts'
import type { FollowPoint } from './season.ts'
import { withCoach, managersOf } from './coach.ts'
import { familiarityOf, familiarityReader } from './familiarity.ts'
import { K_PER_M, WM34, WM133, WM136, WM157 } from './constants.ts'
import { delegatedParts, managerChooses } from './delegation.ts'
import { reportMatch } from './manager-report.ts'
import type { EngineEvent } from './events.ts'
import { earnK, payCupTickets } from './finance.ts'
import { divisionOf, leagueDivisions, leagueOf, roundRobin } from './fixtures.ts'
import type { CloneId, ClubId } from './ids.ts'
import { FIRST_CUP, bestLineup, formationLineups, validateLineup } from './lineup.ts'
import { settleMatch } from './match.ts'
import { againstOpponent } from './opponent.ts'
import { keepRecord, openRecorded } from './report.ts'
import { stream } from './rng.ts'
import { goalsOver, orderTable } from './standings.ts'
import { matchTactics } from './tactics.ts'
import type {
  Competition, CupGroup, CupId, CupResult, CupRound, CupState, CupTie, DivisionId, Fixture, LeagueMeans, Lineup, MatchResult, Session, StandingRow, World,
} from './types.ts'

/** §5.3: Calix Victorum's competition; Calix Bellatorum's is the next. */
const CONTINENTAL: Competition = FIRST_CUP + 4
/** The six cups of the world, competitions FIRST_CUP … FIRST_CUP + 5. */
export const CUPS = 6

/** A cup's competition: 8 + league for a league cup, 12 + cup for a continental cup (§5.3). */
export const cupCompetition = (cup: CupId): Competition => (cup.kind === 'league' ? FIRST_CUP + cup.league : CONTINENTAL + cup.cup)
/** The cup of a competition 8–13. */
export const cupOfCompetition = (k: Competition): CupId =>
  (k < CONTINENTAL ? { kind: 'league', league: k - FIRST_CUP } : { kind: 'continental', cup: (k - CONTINENTAL) as 0 | 1 })

/** A cup's place in SeasonState.cups: the league cups by league, then the two continental cups (WM-248). */
const cupIndex = (world: World, cup: CupId): number => (cup.kind === 'league' ? cup.league : world.leagues.length + cup.cup)
/** A cup's state this season (runtime-design §19.1, CupView); null in a one-league world or before matchday 1. */
export const cupState = (world: World, cup: CupId): CupState | null => world.seasonState.cups?.[cupIndex(world, cup)] ?? null

/** Goals per clone over a cup's knockout ties and group matches, own goals excluded, by goals then clone id (WM-28). */
export function cupScorers(st: CupState): { cloneId: CloneId; goals: number }[] {
  return goalsOver([...st.rounds.flatMap((r) => r.ties.map((t) => t.result)), ...(st.groups ?? []).flatMap((g) => g.results)])
}

/**
 * WM-131, WM-248: a league cup of `n` clubs. Its main round holds the largest power of two m at most n and is played on the WM-136
 * date of the round of m clubs (32 on the last-32 date, 16 on the last-16 date); the clubs ranked below the first `byes` play a
 * preliminary round on the first date, 2 × (n − m) of them, and its winners join the main round. `dates` are the indices in
 * WM136.leagueCup of the cup's rounds, the final always on the last: 40 clubs play every date, 20 clubs skip the last-32 date.
 */
export function leagueCupPlan(n: number): { byes: number; dates: number[] } {
  let main = 1, log = 0
  while (main * 2 <= n) { main *= 2; log++ }
  const first = WM136.leagueCup.length - log
  const rounds = Array.from({ length: log }, (_, i) => first + i)
  return n === main ? { byes: n, dates: rounds } : { byes: n - 2 * (n - main), dates: [0, ...rounds] }
}

/**
 * WM-131, WM-248: a continental cup's qualifiers from each Liga Prima, 2 in a world of three or four leagues and 4 in one of two;
 * Calix Victorum takes the first of them, Calix Bellatorum the next as many.
 */
export const continentalPlaces = (leagues: number): number => (leagues === 2 ? 4 : 2)

/** The place a group of an odd number of clubs leaves free each matchday (WM-248). */
const BYE = -1 as ClubId

const byRank = (world: World, ids: readonly ClubId[]): ClubId[] => [...ids].sort((a, b) => world.rank[a] - world.rank[b])
const primaOf = (world: World, league: number): DivisionId => leagueDivisions(world, league)[0]

/** WM-131: a league's cup order, its Liga Prima by league ranking, then its Liga Secunda by league ranking; a tie is hosted by the club later in it. */
export const cupOrder = (world: World, league: number): ClubId[] =>
  leagueDivisions(world, league).flatMap((v) => byRank(world, world.divisions[v].clubIds))

/**
 * WM-131, WM-34: a continental group's fixtures, the circle method on its positions, 12 for four clubs; group date q plays matchday
 * q. A group of three (WM-248) adds a free place after its clubs, drops the matches against it and numbers the other 6 in order,
 * so each club sits out 2 of the 6 dates.
 */
export function cupGroupFixtures(group: CupGroup): Fixture[] {
  if (group.clubIds.length % 2 === 0) return roundRobin(group.clubIds)
  return roundRobin([...group.clubIds, BYE]).filter((f) => f.homeId !== BYE && f.awayId !== BYE).map((f, index) => ({ ...f, index }))
}

/** WM-35 on a continental group's results so far, the seeded draw from stream(seed, 'tiebreak', season, competition, group). */
export function cupGroupTable(world: World, cup: CupId, group: number): StandingRow[] {
  const k = cupCompetition(cup), g = cupState(world, cup)?.groups?.[group]
  if (!g) throw new Error(`cup ${k} has no group ${group}`)
  const rng = stream(world.seed, 'tiebreak', world.season, k, group)
  const draw = new Map([...g.clubIds].sort((a, b) => a - b).map((c) => [c, rng.next()]))
  const fx = cupGroupFixtures(g)
  return orderTable(g.clubIds, g.results.flatMap((r, i) => (r ? [{ homeId: fx[i].homeId, awayId: fx[i].awayId, homeGoals: r.homeGoals, awayGoals: r.awayGoals }] : [])), draw)
}

/** A played tie's winner: the side ahead after 90 or 120 minutes, else the penalty draw's. */
export function tieWinner(tie: CupTie): ClubId {
  const r = tie.result
  if (!r) throw new Error('the tie is not played')
  if (r.homeGoals !== r.awayGoals) return r.homeGoals > r.awayGoals ? tie.homeId : tie.awayId
  return r.penaltiesWinner!
}

/**
 * The final is read from the rounds, not from the calendar, because a career saved by an older version holds its league cups' final at 33
 * and its continental finals at 38 (WM-264). Only a final is neutral (WM-131); undefined before it is drawn.
 */
export function cupFinal(state: CupState): CupRound | undefined {
  return state.rounds.find((r) => r.ties.some((t) => t.neutral))
}

/** A cup's winner, once its final is played; otherwise null. */
export function cupWinner(state: CupState): ClubId | null {
  const final = cupFinal(state)?.ties[0]
  return final?.result ? tieWinner(final) : null
}

/**
 * WM-131 when matchday 1 starts: the league cups with no round, and each continental cup's two groups drawn from
 * stream(seed, 'cup', season, competition, 0). For each league in turn, and each pair of its Liga Prima's qualifiers in ranking
 * order (continentalPlaces), int(0, 1) puts the first of the pair in group A when 0, the other in group B; each group's clubs,
 * in ascending id, are then shuffled into their positions. Four leagues give groups of four, one club of each league; three
 * leagues groups of three; two leagues groups of four, two of each league (WM-248). The 20-club fixture opens none.
 */
export function openCups(world: World): void {
  if (world.leagues.length < 2) return
  const cups: CupState[] = world.leagues.map((_, league) => ({ cup: { kind: 'league', league }, rounds: [] }))
  const per = continentalPlaces(world.leagues.length)
  ;[0, 1].forEach((c) => {
    const rng = stream(world.seed, 'cup', world.season, CONTINENTAL + c, 0)
    const groups: ClubId[][] = [[], []]
    world.leagues.forEach((_, l) => {
      const prima = byRank(world, world.divisions[primaOf(world, l)].clubIds)
      for (let p = c * per; p < (c + 1) * per; p += 2) {
        const pair = [prima[p], prima[p + 1]], a = rng.int(0, 1)
        groups[0].push(pair[a])
        groups[1].push(pair[1 - a])
      }
    })
    cups.push({
      cup: { kind: 'continental', cup: c as 0 | 1 },
      rounds: [],
      groups: groups.map((g) => {
        const clubIds = [...g].sort((x, y) => x - y)
        rng.shuffle(clubIds)
        return { clubIds, results: Array.from({ length: clubIds.length * (clubIds.length - 1) }, () => null) }
      }),
    })
  })
  world.seasonState.cups = cups
}

/** One cup match of a date: its competition, fixture index, clubs, venue and whether it is a knockout tie. */
export interface CupMatch { k: Competition; index: number; homeId: ClubId; awayId: ClubId; neutral: boolean; big: boolean; tie: CupTie | null; group?: [CupGroup, number] }

/** WM-262: the match of `club` on the cup day the world stands on, from cupMatchesOn; null on another phase or with none. */
export function cupDayMatch(world: World, club: ClubId): CupMatch | null {
  const phase = world.phase
  if (phase.kind !== 'cup-day') return null
  return cupMatchesOn(world, phase.date).find((x) => x.homeId === club || x.awayId === club) ?? null
}

/** WM-262: the competition the club's lineup is judged in now: its cup match's on the cup day, else its division's. */
export function lineupCompetition(world: World, club: ClubId): Competition {
  return cupDayMatch(world, club)?.k ?? divisionOf(world, club)
}

/**
 * The cup matches the world holds on `date`, in competition order: a stored round's ties, or a group date's fixtures.
 * A knockout match carries the stored CupTie itself; a group match its group and fixture index (WM-131, WM-136).
 */
export function cupMatchesOn(world: World, date: number): CupMatch[] {
  const cups = world.seasonState.cups
  if (!cups) return []
  const out: CupMatch[] = []
  const q = (WM136.groups as readonly number[]).indexOf(date)
  cups.forEach((st, ci) => {
    const league = ci < world.leagues.length
    const k = league ? FIRST_CUP + ci : CONTINENTAL + (ci - world.leagues.length)
    if (!league && q >= 0) {
      const groups = st.groups!, per = groups[0].results.length
      groups.forEach((g, gi) => {
        for (const f of cupGroupFixtures(g)) {
          if (f.matchday === q + 1) out.push({ k, index: per * gi + f.index, homeId: f.homeId, awayId: f.awayId, neutral: false, big: false, tie: null, group: [g, f.index] })
        }
      })
      return
    }
    const round = st.rounds.find((r) => r.date === date)
    if (!round) return
    const groups = league ? [] : st.groups!, per = groups[0]?.results.length ?? 0
    let index = per * groups.length + st.rounds.filter((r) => r.date < date).reduce((n, r) => n + r.ties.length, 0)
    const stage = league ? cupStage(st.cup, date) : null
    const big = league ? stage === 'semi-final' || stage === 'final' : true
    for (const tie of round.ties) out.push({ k, index: index++, homeId: tie.homeId, awayId: tie.awayId, neutral: tie.neutral, big, tie })
  })
  return out
}

/**
 * WM-131, WM-136: the cup matches of the date after league matchday `md`, drawn now. A league-cup round pairs its clubs
 * (the Liga Secunda's 5th–20th in the preliminary round; the other 24 and its 8 winners in the last 32; the winners after)
 * by shuffling them, in ascending id, with stream(seed, 'cup', season, competition, round), two by two, at the ground of
 * the club later in the cup order; the final pairs the two semi-finals' winners in order at a neutral venue. A
 * continental group date plays its matchday of each group's fixtures; the semi-finals pair A1–B2 and B1–A2 at the group
 * winner's ground; the final pairs their winners at a neutral venue. The league cups' final is on date 38 and the
 * continental finals on date 39 (WM-136, WM-264). Semi-finals and finals are big matches (WM-158).
 */
export function drawCupDate(world: World, md: number): CupMatch[] {
  const cups = world.seasonState.cups
  if (!cups) return []
  const lc = (WM136.leagueCup as readonly number[]).indexOf(md)
  if (lc >= 0) {
    cups.slice(0, world.leagues.length).forEach((st, league) => {
      const k = FIRST_CUP + league, order = cupOrder(world, league), place = new Map(order.map((c, i) => [c, i]))
      const { byes, dates } = leagueCupPlan(order.length), r = dates.indexOf(lc), prelim = byes < order.length
      if (r < 0 || st.rounds.length > r) return
      const prev = st.rounds[st.rounds.length - 1]?.ties.map(tieWinner) ?? []
      const alive = r === 0 ? order.slice(prelim ? byes : 0) : r === 1 && prelim ? [...order.slice(0, byes), ...prev] : prev
      let ties: CupTie[]
      if (alive.length === 2) ties = [{ homeId: alive[0], awayId: alive[1], neutral: true, result: null }]
      else {
        const pool = [...alive].sort((a, b) => a - b)
        stream(world.seed, 'cup', world.season, k, lc).shuffle(pool)
        ties = Array.from({ length: pool.length / 2 }, (_, i) => {
          const [x, y] = [pool[2 * i], pool[2 * i + 1]]
          return place.get(x)! > place.get(y)! ? { homeId: x, awayId: y, neutral: false, result: null } : { homeId: y, awayId: x, neutral: false, result: null }
        })
      }
      st.rounds.push({ date: md, ties })
    })
  }
  if (md === WM136.semiFinals || md === WM136.final) {
    cups.slice(world.leagues.length).forEach((st) => {
      if (md === WM136.final && cupFinal(st)) return
      let ties: CupTie[]
      if (md === WM136.semiFinals) {
        const [a, b] = st.groups!.map((_, gi) => cupGroupTable(world, st.cup, gi).map((r) => r.clubId))
        ties = [{ homeId: a[0], awayId: b[1], neutral: false, result: null }, { homeId: b[0], awayId: a[1], neutral: false, result: null }]
      } else {
        const [w0, w1] = st.rounds[0].ties.map(tieWinner)
        ties = [{ homeId: w0, awayId: w1, neutral: true, result: null }]
      }
      st.rounds.push({ date: md, ties })
    })
  }
  return cupMatchesOn(world, md)
}

/** The divisions a cup's matches are measured on: its league's two, or the four Liga Prima. */
const cupDivisions = (world: World, k: Competition): DivisionId[] =>
  k < CONTINENTAL ? leagueDivisions(world, k - FIRST_CUP) : world.leagues.map((_, l) => primaOf(world, l))

/** WM-131: the mean of the WM-17 strength means of the cup's divisions, which measure its matches and formation choices. */
export function cupMeans(world: World, k: Competition): LeagueMeans {
  const lm = cupDivisions(world, k).map((v) => world.seasonState.divisions[v].leagueMeans!)
  return {
    offence: lm.reduce((t, m) => t + m.offence, 0) / lm.length,
    resistance: lm.reduce((t, m) => t + m.resistance, 0) / lm.length,
  }
}

/**
 * WM-131: the cup matches drawn for the date after matchday `md`, in order. Every club fields 11 (WM-185); a club fields
 * its stored lineup when it is valid for the cup (WM-24, WM-179), else its auto-lineup with rotation (WM-75), the
 * formation chosen against the mean of the WM-17 strength means of the cup's divisions, which also measure the
 * match's WM-69 experience; the chain's means are those of the lineups that played matchday `md` in those divisions
 * (WM-152), by division, clubs in ascending id. A level knockout tie plays extra time to minute 120 (WM-157), then the
 * penalty draw stream(seed, 'penalties', season, matchKey) gives the tie to the home club when int(0, 1) is 0. Each
 * match is settled as a league match, with no league statistic (settleMatch). Returns the `cup-result` of each cup that
 * played, in competition order, then the match injuries.
 */
export function playCupDate(session: Session, md: number, matches: readonly CupMatch[], played: readonly Record<ClubId, Lineup>[],
  xp: Map<CloneId, number>): EngineEvent[] {
  const r = cupDateSteps(session, md, matches, played, xp, false).next()
  if (!r.done) throw new Error('a cup date played as result only stopped at a match')
  return r.value
}

/**
 * playCupDate as steps: with `follow` and a match of the user's club on the date, every match's context is made in order, the
 * other matches are played to their end, and it stops at the kick-off of the user's match; resumed, it settles the date in order.
 */
export function* cupDateSteps(session: Session, md: number, matches: readonly CupMatch[], played: readonly Record<ClubId, Lineup>[],
  xp: Map<CloneId, number>, follow: boolean): Generator<Omit<FollowPoint, 'events'>, EngineEvent[], void> {
  const { world, derived: d } = session, harness = session.harness, managers = managersOf(world, session.pack)
  const strength = new Map<Competition, LeagueMeans>(), chain = new Map<Competition, MatchContext['means']>()
  const injuries: EngineEvent[] = []
  const contextOf = (x: CupMatch): MatchContext => {
    const { k } = x
    if (!strength.has(k)) {
      const divs = cupDivisions(world, k)
      strength.set(k, cupMeans(world, k))
      chain.set(k, chainMeans(d, divs.flatMap((v) => [...world.divisions[v].clubIds].sort((a, b) => a - b).map((c) => played[v][c]))))
    }
    fieldEleven(session, x.homeId, k)
    fieldEleven(session, x.awayId, k)
    const means = strength.get(k)!
    // WM-257: the parts the user leaves to his manager, chosen for this cup match against the cup's means, as an AI club's
    const user = world.userClubId
    if (user !== null && (x.homeId === user || x.awayId === user)) {
      managerChooses(session, { competition: k, opponent: x.homeId === user ? x.awayId : x.homeId, means: () => means }, world.seasonState.divisions[divisionOf(world, user)].sliderMeans)
      reportMatch(session)   // WM-259: the autopilot's manager picked the side for the user's cup match
    }
    // WM-255: an AI club with no stored lineup or a refused one chooses its formation against the opponent's WM-228 auto-lineup
    const first = (c: ClubId) => {
      const ai = c !== world.userClubId || harness?.userAi === true
      const held = world.clubs[c].lineup, stored = held && !ai ? keptLineup(world, d, c, held, k) : held
      const m = managers(c)
      const lineups = formationLineups(world, d, c, { rotation: true, competition: k, manager: m })
      const auto = bestLineup(world, d, lineups, means, m, familiarityReader(world, c))
      const accepted = !!stored && validateLineup(world, c, stored, k, ai ? 'auto' : 'user').length === 0
      return { ai, stored, lineups, auto, accepted, manager: m }
    }
    const home = first(x.homeId), away = first(x.awayId)
    const lineupOf = (c: ClubId, own: typeof home, opp: typeof home): Lineup =>
      own.accepted ? own.stored! : own.ai
        ? againstOpponent(world, d, own.lineups, own.auto, opp.auto, means, own.manager, familiarityReader(world, c))
        : own.auto
    const homeLineup = lineupOf(x.homeId, home, away), awayLineup = lineupOf(x.awayId, away, home)
    const side = (c: ClubId, lineup: Lineup, ai: boolean): MatchSide => {
      const means = world.seasonState.divisions[divisionOf(world, c)].sliderMeans
      const delegated = c === world.userClubId && delegatedParts(session).tactics   // WM-257: the user's tactics left to his manager
      return {
        lineup, bench: benchOf(world, d, c, lineup, k), ai, autoSubs: ai || !follow,   // his manager's changes in a match he does not follow
        // WM-54, WM-57: fit in the club's own division; WM-229, WM-234: the coach's terms and style
        ...withCoach(managers(c), lineup.formation, matchTactics(d, c, lineup, means, ai, world.clubs[c].tactics, harness?.tactics, managers(c)?.style ?? null, delegated), world.clubs[c].adaptation, familiarityOf(world.clubs[c], lineup.formation)),   // WM-240, WM-254
        ...takersOf(world, c),   // WM-173
      }
    }
    return {
      seed: world.seed, season: world.season, fixture: { index: x.index, matchday: md, homeId: x.homeId, awayId: x.awayId }, competition: k,
      neutral: x.neutral, big: x.big, home: side(x.homeId, homeLineup, home.ai), away: side(x.awayId, awayLineup, away.ai), means: chain.get(k)!, derived: d, world,
      ...(harness?.observer ? { observer: harness.observer } : {}),
    }
  }
  // normal time, then extra time for a level tie and the penalty draw
  const playOut = (x: CupMatch, m: MatchState): { extraTime: boolean; penaltiesWinner?: ClubId } => {
    advanceMatch(m, 90)
    if (!(x.tie && m.sides[0].goals === m.sides[1].goals)) return { extraTime: false }
    advanceMatch(m, WM157.extraTo)
    if (m.sides[0].goals !== m.sides[1].goals) return { extraTime: true }
    m.shootout = true
    return { extraTime: true, penaltiesWinner: stream(world.seed, 'penalties', world.season, matchKey(x.k, x.index)).int(0, 1) === 0 ? x.homeId : x.awayId }
  }
  const settle = (x: CupMatch, m: MatchState, o: { extraTime: boolean; penaltiesWinner?: ClubId }) => {
    const r: MatchResult = settleMatch(world, m, xp, strength.get(x.k)!)
    if (x.tie) x.tie.result = { ...r, extraTime: o.extraTime, ...(o.penaltiesWinner === undefined ? {} : { penaltiesWinner: o.penaltiesWinner }) } satisfies CupResult
    else x.group![0].results[x.group![1]] = r
    keepRecord(session, m, x.tie ? x.tie.result! : r, md, !!x.tie)   // the user's cup match
    for (const { cloneId, matchdays } of r.injuries) injuries.push({ type: 'injury', cloneId, clubId: world.clones[cloneId].clubId!, matchdays, cause: 'match' })
  }
  const u = follow ? matches.findIndex((x) => x.homeId === world.userClubId || x.awayId === world.userClubId) : -1
  if (u < 0) for (const x of matches) { const m = openRecorded(session, contextOf(x)); settle(x, m, playOut(x, m)) }
  else {
    const ms = matches.map((x) => openRecorded(session, contextOf(x)))
    const outs = matches.map((x, i) => (i === u ? null : playOut(x, ms[i])))
    yield { m: ms[u], side: matches[u].homeId === world.userClubId ? 0 : 1, extra: !!matches[u].tie, others: ms.filter((_, i) => i !== u) }
    matches.forEach((x, i) => settle(x, ms[i], outs[i] ?? playOut(x, ms[i])))
  }
  const cups = [...new Set(matches.map((x) => x.k))].sort((a, b) => a - b)
  return [...cups.map((k): EngineEvent => ({ type: 'cup-result', cup: cupOfCompetition(k), date: md })), ...injuries]
}

/**
 * WM-133 after the cup date of matchday `md` is played, match by match: a match at a club's ground pays the home club its
 * tickets (payCupTickets), a neutral final none; a league-cup tie pays its winner `leagueCup[round]`; a Calix Victorum group
 * match pays `win` to its winner or `draw` to both clubs, its semi-final `final` to each winner and its final `winner` to the
 * winner; then at the first group date `entry` to each of its eight clubs and after the last group date `semi` to each
 * group's first two. Calix Bellatorum pays `bellatorum` of each. Every prize goes to the cups line with its running costs (earnK).
 */
export function payCupDate(session: Session, md: number, matches: readonly CupMatch[]): void {
  const { world } = session
  const pay = (k: Competition, clubId: ClubId, m: number) =>
    earnK(world, clubId, 'cupsK', Math.round(m * K_PER_M * (k > CONTINENTAL ? WM133.bellatorum : 1)))
  for (const x of matches) {
    if (!x.neutral) payCupTickets(world, x.homeId, x.awayId)
    if (x.k < CONTINENTAL) pay(x.k, tieWinner(x.tie!), WM133.leagueCup[(WM136.leagueCup as readonly number[]).indexOf(md)])
    else if (x.group) {
      const r = x.group[0].results[x.group[1]]!
      if (r.homeGoals === r.awayGoals) { pay(x.k, x.homeId, WM133.draw); pay(x.k, x.awayId, WM133.draw) }
      else pay(x.k, r.homeGoals > r.awayGoals ? x.homeId : x.awayId, WM133.win)
    } else pay(x.k, tieWinner(x.tie!), md === WM136.semiFinals ? WM133.final : WM133.winner)
  }
  const q = (WM136.groups as readonly number[]).indexOf(md)
  if (q !== 0 && q !== WM136.groups.length - 1) return
  world.seasonState.cups?.slice(world.leagues.length).forEach((st, c) => {
    const k = CONTINENTAL + c
    if (q === 0) for (const clubId of st.groups!.flatMap((g) => g.clubIds)) pay(k, clubId, WM133.entry)
    else st.groups!.forEach((_, g) => { for (const row of cupGroupTable(world, st.cup, g).slice(0, 2)) pay(k, row.clubId, WM133.semi) })
  })
}

/** §19.7: one match a cup played on a date, read back from its CupState for the newspaper; its competition and fixture index. */
export interface CupDateMatch { k: Competition; index: number; homeId: ClubId; awayId: ClubId; neutral: boolean; knockout: boolean; result: MatchResult | CupResult | null }

/**
 * The matches a cup plays on the date after league matchday `date`, in drawCupDate's order: a knockout round's ties, or a
 * continental group date's fixtures, group A's first; empty when the cup has no match on the date. Each carries its
 * competition `k` and the fixture `index` drawCupDate gives it (a group match `per * group + fixture`, a knockout tie after the
 * groups and the rounds before it).
 */
export function cupDateMatches(state: CupState, date: number): CupDateMatch[] {
  const k = cupCompetition(state.cup), groups = state.groups ?? [], per = groups[0]?.results.length ?? 0
  const round = state.rounds.find((r) => r.date === date)
  if (round) {
    let index = per * groups.length + state.rounds.filter((r) => r.date < date).reduce((n, r) => n + r.ties.length, 0)
    return round.ties.map((t) => ({ k, index: index++, homeId: t.homeId, awayId: t.awayId, neutral: t.neutral, knockout: true, result: t.result }))
  }
  const q = (WM136.groups as readonly number[]).indexOf(date)
  if (q < 0 || !state.groups) return []
  return state.groups.flatMap((g, gi) => cupGroupFixtures(g).filter((f) => f.matchday === q + 1)
    .map((f) => ({ k, index: per * gi + f.index, homeId: f.homeId, awayId: f.awayId, neutral: false, knockout: false, result: g.results[f.index] })))
}

/** The stage a cup's date names: a league cup's round, or a continental group date, semi-final or final. */
export function cupStage(cup: CupId, date: number): 'preliminary' | 'last-32' | 'last-16' | 'quarter-final' | 'semi-final' | 'final' | 'group' {
  if (cup.kind === 'league') return (['preliminary', 'last-32', 'last-16', 'quarter-final', 'semi-final', 'final'] as const)[(WM136.leagueCup as readonly number[]).indexOf(date)] ?? 'final'
  if ((WM136.groups as readonly number[]).includes(date)) return 'group'
  return date === WM136.semiFinals ? 'semi-final' : 'final'
}

/** The cup dates a matchday's results read: its own date after the matchday, and after the last matchday its date 38 and the continental finals' 39 (WM-136, WM-264). */
export function cupDatesOf(matchday: number): number[] {
  return matchday === WM34.matchdays ? [matchday, WM136.final] : [matchday]
}

/**
 * the date of the last cup match `club` played this season, the highest date among the groups and rounds that hold a
 * result; null before its first cup match or with no cups.
 */
export function lastCupDate(world: World, club: ClubId): number | null {
  let last: number | null = null
  for (const st of world.seasonState.cups ?? []) {
    for (const r of st.rounds) {
      if (r.ties.some((t) => (t.homeId === club || t.awayId === club) && t.result !== null)) last = last === null ? r.date : Math.max(last, r.date)
    }
    for (const g of st.groups ?? []) {
      for (const f of cupGroupFixtures(g)) {
        if ((f.homeId === club || f.awayId === club) && g.results[f.index] !== null) {
          const date = WM136.groups[f.matchday - 1]
          last = last === null ? date : Math.max(last, date)
        }
      }
    }
  }
  return last
}

/** a club's next cup match, the cup date it plays after league matchday `date`; the opponent and the venue once they are known. */
export interface NextCup { cup: CupId; stage: ReturnType<typeof cupStage>; date: number; opponentId: ClubId | null; home: boolean | null; neutral: boolean }

/**
 * WM-131, WM-136: the next cup date at or after league matchday `from` on which `club` plays, null when it plays none.
 * A knockout round is drawn on its date, so its opponent is null until then, except where WM-131 fixes it beforehand: a
 * continental semi-final once the groups are complete (A1–B2, B1–A2), a final once both semi-finals are played. A group date's
 * opponent is its fixture's. `home` is null at a neutral venue or while the opponent is unknown.
 */
export function nextCupDate(world: World, club: ClubId, from: number): NextCup | null {
  const cups = world.seasonState.cups
  if (!cups) return null
  const found: NextCup[] = []
  const at = (cup: CupId, date: number, tie: { homeId: ClubId; awayId: ClubId; neutral: boolean } | null) => {
    if (date < from) return
    const opponentId = tie ? (tie.homeId === club ? tie.awayId : tie.homeId) : null
    const neutral = tie?.neutral ?? date === (cup.kind === 'league' ? WM136.leagueCup[WM136.leagueCup.length - 1] : WM136.final)
    found.push({ cup, stage: cupStage(cup, date), date, opponentId, home: tie && !tie.neutral ? tie.homeId === club : null, neutral })
  }
  const pending = (st: CupState) => st.rounds.at(-1)?.ties.find((t) => t.result === null && (t.homeId === club || t.awayId === club))
  const won = (round: CupRound | undefined) => round?.ties.some((t) => t.result !== null && (t.homeId === club || t.awayId === club) && tieWinner(t) === club) ?? false

  // the club's league cup
  const league = leagueOf(world, club), lc = cups[league]
  if (lc) {
    const order = cupOrder(world, league), plan = leagueCupPlan(order.length), dates = plan.dates.map((i) => WM136.leagueCup[i])
    const open = pending(lc), r = lc.rounds.length, prelim = plan.byes < order.length
    if (open) at(lc.cup, lc.rounds[r - 1].date, open)
    else if (r < dates.length) {
      const seeded = !prelim || order.indexOf(club) < plan.byes
      if (r === 0) at(lc.cup, seeded && prelim ? dates[1] : dates[0], null)
      else if (r === 1 && prelim ? seeded || won(lc.rounds[0]) : won(lc.rounds[r - 1])) {
        const other = r === dates.length - 1 ? lc.rounds[r - 1].ties.map(tieWinner).find((k) => k !== club)! : null
        at(lc.cup, dates[r], other === null ? null : { homeId: club, awayId: other, neutral: true })
      }
    }
  }
  // the continental cup whose group holds the club
  for (const st of cups.slice(world.leagues.length)) {
    const gi = st.groups?.findIndex((g) => g.clubIds.includes(club)) ?? -1
    if (gi < 0) continue
    const g = st.groups![gi]
    const next = cupGroupFixtures(g).filter((f) => g.results[f.index] === null && (f.homeId === club || f.awayId === club)).sort((a, b) => a.matchday - b.matchday)[0]
    if (next) { at(st.cup, WM136.groups[next.matchday - 1], { homeId: next.homeId, awayId: next.awayId, neutral: false }); continue }
    const open = pending(st)
    if (open) { at(st.cup, st.rounds[st.rounds.length - 1].date, open); continue }
    if (st.rounds.length === 0) {
      const [a, b] = st.groups!.map((_, i) => cupGroupTable(world, st.cup, i).map((row) => row.clubId))
      const tie = [{ homeId: a[0], awayId: b[1], neutral: false }, { homeId: b[0], awayId: a[1], neutral: false }].find((t) => t.homeId === club || t.awayId === club)
      if (tie) at(st.cup, WM136.semiFinals, tie)
    } else if (st.rounds.length === 1 && won(st.rounds[0])) {
      const other = st.rounds[0].ties.map(tieWinner).find((k) => k !== club)!
      at(st.cup, WM136.final, { homeId: club, awayId: other, neutral: true })
    }
  }
  return found.sort((x, y) => x.date - y.date)[0] ?? null
}
