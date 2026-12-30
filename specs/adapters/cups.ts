// Executes specs/cups.tsv against packages/engine (the league cups and the continental cups: WM-131, WM-132, WM-136, WM-148,
// WM-179; runtime-design §19.1, §19.2). Expected draws, venues, orders, recoveries and counts are recomputed here from the
// streams and the WM rules; lineups, benches, means and matches come from the engine's primitives, as in friendly.ts. The rows
// read one four-league career on the official pack, played once through season 1 to its summary, with an observer that
// checks each cup match before it is settled.
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'

import {
  FIRST_CUP, WM39, WM79, advanceMatch, ageOf, applyCommand, applyMatchLoad, autoLineup, buildDerived, managersOf, buildPackIndex, careerWorld, chainMeans,
  createCareer, cupGroupTable, cupStage, cupState, cupWinner, divisionOf, momentsAt, runQuery, leagueDivisions, matchKey, matchTactics, nextStep, openMatch, pendingDecisions, pickBench, recoveryRate, schedule, standings, stream, validateLineup,
  type CloneId, type ClubId, type Command, type CupId, type CupResult, type CupRound, type CupState, type EngineEvent, type Lineup, type MatchObserver, type MatchResult,
  type Session, type SliderLevel, type World,
} from '../../packages/engine/src/index.ts'
import { syntheticRuntimePack, testUser } from '../../packages/engine/test/synthetic-pack.ts'
import { cup015, cup016, cup017, cup018, playThrough, type CupDayWorlds } from '../../packages/engine/test/cup-day-rows.ts'
import { refChoice } from '../../packages/engine/test/opponent-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { almanacClubs, official } from './draft.ts'
import { declineBids } from './market.ts'
import { keptLineup } from '../../packages/engine/src/chain.ts'
import { nameView } from '../../packages/engine/src/views.ts'

// CUP-001…020's career seed
const SEED = 'cup-6'
const CONTINENTAL = 12                               // §5.3: 12 Calix Victorum, 13 Calix Bellatorum
const CUPS = 6
const LC_DATES = [2, 6, 11, 17, 24, 38]              // WM-136: preliminary round … final
const LC_TIES = [8, 16, 8, 4, 2, 1]
const GROUP_DATES = [3, 5, 8, 10, 13, 15]
const SEMI_DATE = 28, FINAL_DATE = 39
const SECUNDA_BYES = 24                              // WM-131: the Liga Prima's 20 and the Liga Secunda's 1st–4th skip the preliminary round
const asc = (a: number, b: number) => a - b

const cupIdOf = (k: number): CupId => (k < CONTINENTAL ? { kind: 'league', league: k - FIRST_CUP } : { kind: 'continental', cup: (k - CONTINENTAL) as 0 | 1 })
/** A moment's cup date (the final's stored date); a cast while Moment has no such field. */
const momentDate = (m: unknown): number | null => (m as { date?: number | null }).date ?? null
const cupsOf = (w: World): CupState[] => {
  const cups = (w.seasonState as { cups?: CupState[] }).cups
  assert.ok(cups, 'the season holds cups')
  return cups
}

function ok(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
const copyOf = (world: World): Session => {
  const w = structuredClone(world)
  return { pack: official(), world: w, derived: buildDerived(w), journal: [], version: 0, boardKeepsUser: true }
}
const phaseNow = (s: Session) => s.world.phase
type CupDayResult = {
  kind: string; date: number
  cups: { cup: CupId; stage: string; matches: { homeId: ClubId; awayId: ClubId; homeGoals: number; awayGoals: number; extraTime: boolean; penaltiesWinner: number | null; knockout: boolean; scorers: unknown[] }[] }[]
  own: { homeId: ClubId; awayId: ClubId; homeGoals: number; awayGoals: number } | null
}
const cupDayResult = (s: Session, date: unknown): CupDayResult => runQuery(s, { type: 'cup-day-result', date } as never) as unknown as CupDayResult

// The league's cup order: the Liga Prima by rank, then the Liga Secunda by rank (WM-131).
const byRank = (w: World, ids: readonly ClubId[]) => [...ids].sort((a, b) => w.rank[a] - w.rank[b])
const cupOrder = (w: World, league: number): ClubId[] => leagueDivisions(w, league).flatMap((v) => byRank(w, w.divisions[v].clubIds))
// The divisions a cup's matches are measured on: its league's two, or the four Liga Prima.
const cupDivisions = (w: World, k: number): number[] =>
  k < CONTINENTAL ? leagueDivisions(w, k - FIRST_CUP) : w.leagues.map((_, l) => leagueDivisions(w, l)[0])

// WM-131: each continental cup's groups, drawn from stream(seed, 'cup', season, competition, 0).
function expectedGroups(w: World, c: number): ClubId[][] {
  const rng = stream(w.seed, 'cup', w.season, CONTINENTAL + c, 0)
  const groups: ClubId[][] = [[], []]
  w.leagues.forEach((_, l) => {
    const prima = byRank(w, w.divisions[leagueDivisions(w, l)[0]].clubIds)
    const pair = [prima[2 * c], prima[2 * c + 1]], a = rng.int(0, 1)
    groups[0].push(pair[a])
    groups[1].push(pair[1 - a])
  })
  return groups.map((g) => { const p = [...g].sort(asc); rng.shuffle(p); return p })
}

// WM-34's circle method on four positions: in round r position i meets 3 − i, at home when r is even, then position 3 moves
// to 1; rounds 0–2 are the group's dates 1–3, rounds 3–5 repeat them with the venues swapped.
function groupFixtures(p: readonly ClubId[]): { index: number; date: number; homeId: ClubId; awayId: ClubId }[] {
  const t = [...p], rounds: [ClubId, ClubId][][] = []
  for (let r = 0; r < 3; r++) {
    rounds.push([0, 1].map((i) => (r % 2 === 0 ? [t[i], t[3 - i]] : [t[3 - i], t[i]]) as [ClubId, ClubId]))
    t.splice(1, 0, t.pop()!)
  }
  const out: { index: number; date: number; homeId: ClubId; awayId: ClubId }[] = []
  for (const swap of [false, true]) {
    rounds.forEach((round, r) => {
      for (const [h, a] of round) out.push({ index: out.length, date: (swap ? 3 : 0) + r + 1, homeId: swap ? a : h, awayId: swap ? h : a })
    })
  }
  return out
}

// WM-35 on a group: points; clubs level on points by their head-to-head mini-league (points, then goal difference), then
// goal difference, goals scored and the draw of stream(seed, 'tiebreak', season, competition, group), one uniform per club in
// ascending id.
function groupOrder(w: World, k: number, g: number, clubs: readonly ClubId[], results: readonly MatchResult[]): ClubId[] {
  const fx = groupFixtures(clubs)
  const pts = new Map(clubs.map((c) => [c, 0])), gf = new Map(clubs.map((c) => [c, 0])), ga = new Map(clubs.map((c) => [c, 0]))
  const h2h = new Map<string, [number, number]>()
  results.forEach((r, i) => {
    const f = fx[i]
    for (const [c, o, own, opp] of [[f.homeId, f.awayId, r.homeGoals, r.awayGoals], [f.awayId, f.homeId, r.awayGoals, r.homeGoals]] as const) {
      const p = own > opp ? 3 : own === opp ? 1 : 0
      pts.set(c, pts.get(c)! + p); gf.set(c, gf.get(c)! + own); ga.set(c, ga.get(c)! + opp)
      const e = h2h.get(`${c}-${o}`) ?? [0, 0]
      h2h.set(`${c}-${o}`, [e[0] + p, e[1] + own - opp])
    }
  })
  const rng = stream(w.seed, 'tiebreak', w.season, k, g)
  const draw = new Map([...clubs].sort(asc).map((c) => [c, rng.next()]))
  const key = (c: ClubId, tied: readonly ClubId[]) => {
    let hp = 0, hd = 0
    for (const o of tied) { const e = h2h.get(`${c}-${o}`); if (e) { hp += e[0]; hd += e[1] } }
    return [hp, hd, gf.get(c)! - ga.get(c)!, gf.get(c)!, draw.get(c)!]
  }
  const byPts = [...clubs].sort((a, b) => pts.get(b)! - pts.get(a)!)
  const out: ClubId[] = []
  for (let i = 0; i < byPts.length;) {
    let j = i
    while (j < byPts.length && pts.get(byPts[j]) === pts.get(byPts[i])) j++
    const tied = byPts.slice(i, j), keys = new Map(tied.map((c) => [c, key(c, tied)]))
    tied.sort((a, b) => { const x = keys.get(a)!, y = keys.get(b)!; for (let n = 0; n < x.length; n++) if (x[n] !== y[n]) return y[n] - x[n]; return 0 })
    out.push(...tied)
    i = j
  }
  return out
}

function tieWinner(t: { homeId: ClubId; awayId: ClubId; result: CupResult | null }): ClubId {
  const r = t.result
  assert.ok(r, 'the tie was played')
  if (r.homeGoals !== r.awayGoals) { assert.equal(r.penaltiesWinner, undefined); return r.homeGoals > r.awayGoals ? t.homeId : t.awayId }
  assert.ok(r.penaltiesWinner === t.homeId || r.penaltiesWinner === t.awayId, 'a level tie names its penalty winner')
  return r.penaltiesWinner
}

// a tie result changed to a 1-0 win for the home side or the away side, extra time and penalties cleared.
function homeWin(r: CupResult, home: boolean): CupResult {
  const out: CupResult = { ...r, homeGoals: home ? 1 : 0, awayGoals: home ? 0 : 1, extraTime: false, shootout: false }
  delete out.penaltiesWinner
  return out
}
/** The club in the final of `round`: a tie it won stays; one it lost becomes a 1-0 win; in none it takes the first tie's home place. */
function intoFinal(round: CupRound, club: ClubId): void {
  const mine = round.ties.find((t) => t.homeId === club || t.awayId === club)
  if (mine) {
    assert.ok(mine.result, 'the semi-final was played')
    if (tieWinner(mine) === club) return
    mine.result = homeWin(mine.result, mine.homeId === club)
    return
  }
  const first = round.ties[0]
  assert.ok(first?.result, 'the first semi-final was played')
  first.homeId = club
  first.result = homeWin(first.result, true)
}

// What the observer saw of one cup match: its context, the problems against the rules, its replay and its clones' minutes.
interface Seen {
  date: number; competition: number; index: number; homeId: ClubId; awayId: ClubId; neutral: boolean; big: boolean
  lineups: Record<ClubId, Lineup>; problems: string[]
  replay: { goals90: [number, number]; goals: [number, number]; extra: boolean; shootout: boolean; winner: ClubId | null }
  apps: { id: CloneId; minutes: number; load: number; pressing: SliderLevel }[]
}

/** An observer of the cup matches of `date()`'s cup date; league matches pass by. */
function observer(seen: Seen[], date: () => number): MatchObserver {
  return (m) => {
    const { ctx } = m, k = ctx.competition
    if (k < FIRST_CUP || k >= FIRST_CUP + CUPS) return
    const w = ctx.world, d = ctx.derived, md = date(), cupDate = md === 38 && k >= CONTINENTAL ? FINAL_DATE : md, problems: string[] = []
    const check = (a: unknown, b: unknown, what: string) => { if (!isDeepStrictEqual(a, b)) problems.push(what) }
    const divs = cupDivisions(w, k), lm = divs.map((v) => w.seasonState.divisions[v].leagueMeans!)
    const strength = { offence: lm.reduce((t, x) => t + x.offence, 0) / lm.length, resistance: lm.reduce((t, x) => t + x.resistance, 0) / lm.length }
    const managers = managersOf(w, official())   // WM-228: an AI club's auto-lineup reads its manager
    const lineupOf = (c: ClubId, opp: ClubId): Lineup => {
      // WM-24: the user's held lineup made full for the cup (keptLineup), an AI club's as it is
      const held = w.clubs[c].lineup, stored = held && c === w.userClubId ? keptLineup(w, d, c, held, k) : held
      if (stored && validateLineup(w, c, stored, k).length === 0) return stored
      return c === w.userClubId
        ? autoLineup(w, d, c, strength, { rotation: true, competition: k, manager: managers(c) })
        : refChoice(w, d, c, opp, strength, k, managers)
    }
    for (const [side, c] of [[ctx.home, ctx.fixture.homeId], [ctx.away, ctx.fixture.awayId]] as const) {
      const l = lineupOf(c, c === ctx.fixture.homeId ? ctx.fixture.awayId : ctx.fixture.homeId)
      check(side.lineup, l, `club ${c}'s lineup`)
      check(side.bench, l.bench ? [...l.bench] : pickBench(w, d, c, l, k), `club ${c}'s bench`)   // a stored lineup's own bench
      const mine = matchTactics(d, c, l, w.seasonState.divisions[divisionOf(w, c)].sliderMeans, c !== w.userClubId, w.clubs[c].tactics, undefined, managers(c)?.style ?? null) 
      check([side.tactics, side.fit], [mine.tactics, mine.fit], `club ${c}'s sliders`)
    }
    const played: Lineup[] = []
    for (const v of divs) {
      const st = w.seasonState.divisions[v], by = new Map<ClubId, Lineup>()
      for (const f of schedule(st.positions)) {
        if (f.matchday !== md) continue
        const r = st.results[f.index]!
        by.set(f.homeId, r.lineups.home)
        by.set(f.awayId, r.lineups.away)
      }
      for (const c of [...w.divisions[v].clubIds].sort(asc)) played.push(by.get(c)!)
    }
    check(ctx.means, chainMeans(d, played), 'the chain\'s means')
    const knockout = !(k >= CONTINENTAL && GROUP_DATES.includes(cupDate))
    const r = openMatch({ ...ctx, observer: undefined })
    advanceMatch(r, 90)
    const goals90: [number, number] = [r.sides[0].goals, r.sides[1].goals]
    const extra = knockout && goals90[0] === goals90[1]
    if (extra) advanceMatch(r, 120)
    const goals: [number, number] = [r.sides[0].goals, r.sides[1].goals]
    const shootout = knockout && goals[0] === goals[1]
    const winner = !knockout ? null : !shootout ? (goals[0] > goals[1] ? ctx.fixture.homeId : ctx.fixture.awayId)
      : stream(w.seed, 'penalties', w.season, matchKey(k, ctx.fixture.index)).int(0, 1) === 0 ? ctx.fixture.homeId : ctx.fixture.awayId
    check([m.sides[0].goals, m.sides[1].goals, m.minute, m.shootout], [...goals, extra ? 120 : 90, shootout], 'the replay')
    seen.push({
      date: cupDate, competition: k, index: ctx.fixture.index, homeId: ctx.fixture.homeId, awayId: ctx.fixture.awayId, neutral: ctx.neutral, big: ctx.big,
      lineups: { [ctx.fixture.homeId]: ctx.home.lineup, [ctx.fixture.awayId]: ctx.away.lineup }, problems,
      replay: { goals90, goals, extra, shootout, winner },
      apps: m.sides.flatMap((S, i) => S.apps.map((a) => ({ id: a.id, minutes: a.to - a.from, load: d.clones.get(a.id)!.load, pressing: (i ? ctx.away : ctx.home).tactics.pressing }))),
    })
  }
}

// The career at day 1 of the season-1 summer window, then at matchday 1; each built once.
let day1: World | null = null
function atDay1(): Session {
  if (!day1) {
    const pack = official()
    const heritage = (k: ClubId) => pack.clubById.get(k)!.heritage
    const userClubId = [...careerWorld(pack, SEED).leagues[0].clubIds].sort((a, b) => heritage(b) - heritage(a) || a - b)[0]
    const created = createCareer(pack, { seed: SEED, league: 0, userClubId, clubs: almanacClubs(), ...testUser(pack) })
    assert.ok(!('error' in created))
    const s = created as Session
    ok(s, { type: 'auto-complete-draft' })
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
    day1 = s.world
  }
  return copyOf(day1)
}

// Seed cup-day-2's career before matchday 2, built once; each call returns a fresh copy.
let secondWorld: World | null = null
function second(): Session {
  if (!secondWorld) {
    const pack = official(), seed = 'cup-day-2'
    const heritage = (k: ClubId) => pack.clubById.get(k)!.heritage
    const userClubId = [...careerWorld(pack, seed).leagues[0].clubIds].sort((a, b) => heritage(a) - heritage(b) || a - b)[0]
    const created = createCareer(pack, { seed, league: 0, userClubId, clubs: almanacClubs(), ...testUser(pack) })
    assert.ok(!('error' in created))
    const s = created as Session
    ok(s, { type: 'auto-complete-draft' })
    while (s.world.phase.kind === 'summer-window') { declineBids(s); ok(s, { type: 'advance-window-day' }) }
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
    ok(s, { type: 'play-matchday' })
    declineBids(s)
    assert.deepEqual(pendingDecisions(s), [])
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 2 })
    secondWorld = s.world
  }
  return copyOf(secondWorld)
}

// The season walked once from matchday 1 by simulate-to, with the observer on: the world at matchday 1 and before matchdays 2
// and 3, each play-matchday's events, what the observer saw and the world at the summary.
interface Walked { md1: World; before: Record<number, World>; events: Record<number, EngineEvent[]>; stops: number[]; seen: Seen[]; end: World; next: Record<number, unknown>; lastCup: Record<number, unknown>; session: Session }
let walked: Walked | null = null
function walk(): Walked {
  if (walked) return walked
  const s = atDay1()
  // AI clubs bid for the user's clones from season 1's summer window; he turns each bid down before the next day
  while (s.world.phase.kind === 'summer-window') { declineBids(s); ok(s, { type: 'advance-window-day' }) }
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
  const md1 = structuredClone(s.world), before: Record<number, World> = {}, events: Record<number, EngineEvent[]> = {}, stops: number[] = [], seen: Seen[] = [], next: Record<number, unknown> = {}, lastCup: Record<number, unknown> = {}
  let md = 0
  s.harness = { observer: observer(seen, () => md) }
  for (let step = nextStep(s, 'season-end'); !('stop' in step && step.stop !== 'decision'); step = nextStep(s, 'season-end')) {
    if ('stop' in step) { declineBids(s); assert.equal(pendingDecisions(s).length, 0); continue }   // the winter window's bids
    const phase = s.world.phase
    if (step.type === 'play-matchday' && phase.kind === 'matchday') {
      md = phase.next
      if (md === 2 || md === 3 || md === 33 || md === 34 || md === 38) before[md] = structuredClone(s.world)
      const career = runQuery(s, { type: 'career' }) as unknown as { nextCup: unknown; lastCup: unknown }
      next[md] = career.nextCup
      lastCup[md] = career.lastCup
      events[md] = ok(s, step)
      for (let p = phaseNow(s); p.kind === 'cup-day'; p = phaseNow(s)) {
        stops.push(p.date)
        events[md].push(...ok(s, { type: 'play-cup-day' }))
      }
    } else ok(s, step)
  }
  assert.deepEqual(s.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
  walked = { md1, before, events, stops, seen, end: s.world, next, lastCup, session: s }
  return walked
}

// The world before matchday 38 with the user's club put through both semi-finals first.
function bothFinals(): Session {
  const base = copyOf(walk().before[38])
  const user = base.world.userClubId!
  const cups = cupsOf(base.world)
  const league = base.world.leagues.findIndex((l) => l.clubIds.includes(user))
  const leagueCup = cups.find((st) => st.cup.kind === 'league' && st.cup.league === league)
  assert.ok(leagueCup, 'the user\'s league cup')
  intoFinal(leagueCup.rounds[leagueCup.rounds.length - 1], user)
  const cont = cups.find((st) => st.cup.kind === 'continental' && st.groups!.some((g) => g.clubIds.includes(user)))
  assert.ok(cont, 'the user\'s continental cup')
  assert.deepEqual(cont.cup, { kind: 'continental', cup: 0 }, 'the user\'s club is in Calix Victorum')
  intoFinal(cont.rounds[cont.rounds.length - 1], user)
  return base
}
const worlds: CupDayWorlds = { before: (md) => copyOf(walk().before[md]), bothFinals, second, decline: declineBids }
const seenOf = (seen: readonly Seen[], k: number, index: number): Seen => {
  const x = seen.find((v) => v.competition === k && v.index === index)
  assert.ok(x, `the observer saw competition ${k}'s fixture ${index}`)
  return x
}
// The clones that played a league match of matchday `md`, from its results.
function leaguePlayers(w: World, md: number): Set<CloneId> {
  const out = new Set<CloneId>()
  for (const st of w.seasonState.divisions) {
    for (const f of schedule(st.positions)) {
      if (f.matchday !== md) continue
      const r = st.results[f.index]!
      for (const id of [...r.lineups.home.starters, ...r.lineups.away.starters, ...r.substitutions.map((x) => x.inId)]) out.add(id)
    }
  }
  return out
}

export const rows: RowExecutors = {
  'CUP-001'() {
    assert.equal((atDay1().world.seasonState as { cups?: unknown }).cups, undefined, 'no cups at day 1 of the summer window')
    const w = walk().md1
    const cups = cupsOf(w)
    assert.equal(cups.length, CUPS)
    cups.forEach((c, i) => {
      assert.deepEqual(c.cup, cupIdOf(FIRST_CUP + i))
      assert.deepEqual(c.rounds, [], `cup ${FIRST_CUP + i} has no round`)
      assert.equal(cupState(w, c.cup), c, `cupState returns cup ${FIRST_CUP + i}`)
      if (i < 4) assert.equal(c.groups, undefined)
    })
    for (const c of [0, 1]) {
      const groups = cups[4 + c].groups!
      assert.deepEqual(groups.map((g) => g.clubIds), expectedGroups(w, c), `cup ${CONTINENTAL + c}'s groups`)
      for (const g of groups) {
        assert.deepEqual(g.results, Array(12).fill(null))
        assert.deepEqual(g.clubIds.map((k) => w.leagues.findIndex((l) => l.clubIds.includes(k))).sort(asc), [0, 1, 2, 3], 'one club of each league')
      }
    }
  },

  'CUP-002'() {
    const { md1, end } = walk()
    for (let l = 0; l < 4; l++) {
      const k = FIRST_CUP + l, st = cupsOf(end)[l], order = cupOrder(md1, l), place = new Map(order.map((c, i) => [c, i]))
      assert.deepEqual(st.rounds.map((r) => r.date), LC_DATES, `cup ${k}'s dates`)
      assert.deepEqual(st.rounds.map((r) => r.ties.length), LC_TIES, `cup ${k}'s ties`)
      assert.equal(st.rounds.flatMap((r) => r.ties).length, 39)
      let alive = order.slice(SECUNDA_BYES)
      st.rounds.forEach((round, r) => {
        let expected: { homeId: ClubId; awayId: ClubId; neutral: boolean }[]
        if (r === LC_DATES.length - 1) expected = [{ homeId: alive[0], awayId: alive[1], neutral: true }]
        else {
          const pool = [...alive].sort(asc)
          stream(md1.seed, 'cup', 1, k, r).shuffle(pool)
          expected = Array.from({ length: pool.length / 2 }, (_, i) => {
            const [x, y] = [pool[2 * i], pool[2 * i + 1]]
            return place.get(x)! > place.get(y)! ? { homeId: x, awayId: y, neutral: false } : { homeId: y, awayId: x, neutral: false }
          })
        }
        assert.deepEqual(round.ties.map((t) => ({ homeId: t.homeId, awayId: t.awayId, neutral: t.neutral })), expected, `cup ${k}'s round ${r}`)
        const winners = round.ties.map(tieWinner)
        alive = r === 0 ? [...order.slice(0, SECUNDA_BYES), ...winners] : winners
      })
    }
  },

  'CUP-003'() {
    const { md1, end, seen } = walk()
    for (const c of [0, 1]) {
      const k = CONTINENTAL + c, st = cupsOf(end)[4 + c], groups = expectedGroups(md1, c)
      const ordered = st.groups!.map((g, gi) => {
        assert.deepEqual(g.clubIds, groups[gi])
        const fx = groupFixtures(g.clubIds)
        const pairs = new Set(fx.map((f) => `${f.homeId}-${f.awayId}`))
        assert.equal(pairs.size, 12, 'every pair meets once at each ground')
        fx.forEach((f) => {
          const v = seenOf(seen, k, 12 * gi + f.index)
          assert.deepEqual([v.date, v.homeId, v.awayId, v.neutral], [GROUP_DATES[f.date - 1], f.homeId, f.awayId, false], `cup ${k} group ${gi} fixture ${f.index}`)
        })
        const results = g.results.map((r) => { assert.ok(r); return r })
        return groupOrder(md1, k, gi, g.clubIds, results)
      })
      const [A, B] = ordered
      assert.deepEqual(st.rounds.map((r) => r.date), [SEMI_DATE, FINAL_DATE])
      assert.deepEqual(st.rounds[0].ties.map((t) => [t.homeId, t.awayId, t.neutral]), [[A[0], B[1], false], [B[0], A[1], false]], `cup ${k}'s semi-finals`)
      const finalists = st.rounds[0].ties.map(tieWinner)
      assert.deepEqual(st.rounds[1].ties.map((t) => [t.homeId, t.awayId, t.neutral]), [[finalists[0], finalists[1], true]], `cup ${k}'s final`)
    }
  },

  'CUP-004'() {
    const { end, seen } = walk()
    assert.equal(seen.length, 4 * 39 + 2 * 27, 'the observer saw every cup match')
    for (const v of seen) assert.deepEqual(v.problems, [], `competition ${v.competition}'s fixture ${v.index} on date ${v.date}`)
    let shootouts = 0
    cupsOf(end).forEach((st, i) => {
      const k = FIRST_CUP + i
      let index = k < CONTINENTAL ? 0 : 24
      st.rounds.forEach((round, r) => {
        const last = r === st.rounds.length - 1, big = last || r === st.rounds.length - 2
        for (const t of round.ties) {
          const v = seenOf(seen, k, index), res = t.result!
          assert.deepEqual([v.date, v.homeId, v.awayId, v.neutral, v.big], [round.date, t.homeId, t.awayId, last, big], `competition ${k}'s fixture ${index}`)
          assert.equal(res.fixture, index)
          assert.deepEqual([res.homeGoals, res.awayGoals], v.replay.goals, `competition ${k}'s fixture ${index}: the score`)
          assert.equal(res.extraTime, v.replay.extra, `competition ${k}'s fixture ${index}: extra time`)
          assert.equal(res.shootout, v.replay.shootout, `competition ${k}'s fixture ${index}: penalties`)
          assert.equal(tieWinner(t), v.replay.winner, `competition ${k}'s fixture ${index}: the winner`)
          if (v.replay.shootout) shootouts++
          index++
        }
      })
      for (const [gi, g] of (st.groups ?? []).entries()) {
        g.results.forEach((res, f) => {
          const v = seenOf(seen, k, 12 * gi + f)
          assert.ok(res && !res.shootout && !('extraTime' in res), 'a group match is not a tie')
          assert.deepEqual([res.homeGoals, res.awayGoals, res.fixture], [...v.replay.goals90, 12 * gi + f])
          assert.equal(v.big, false)
        })
      }
    })
    assert.ok(shootouts > 0, 'some tie went to penalties')
  },

  'CUP-005'() {
    const { md1, end, events } = walk()
    const dates = new Map<ClubId, number>(Object.keys(md1.clubs).map((k) => [Number(k) as ClubId, 38]))
    const byDate = new Map<number, ClubId[]>()
    for (const st of cupsOf(end)) {
      const matches = [...st.rounds.flatMap((r) => r.ties.map((t) => ({ date: r.date, clubs: [t.homeId, t.awayId] }))),
        ...(st.groups ?? []).flatMap((g) => groupFixtures(g.clubIds).map((f) => ({ date: GROUP_DATES[f.date - 1], clubs: [f.homeId, f.awayId] })))]
      for (const { date, clubs } of matches) {
        byDate.set(date, [...(byDate.get(date) ?? []), ...clubs])
        for (const c of clubs) dates.set(c, dates.get(c)! + 1)
      }
    }
    for (const [date, clubs] of byDate) assert.equal(new Set(clubs).size, clubs.length, `no club plays twice on the date after matchday ${date}`)
    for (const [v, div] of md1.divisions.entries()) {
      const most = Math.max(...div.clubIds.map((c) => dates.get(c)!))
      assert.ok(most <= (v % 2 === 0 ? 51 : 44), `division ${v}'s most dates: ${most}`)
    }
    for (let md = 1; md <= 38; md++) {
      const expected: EngineEvent[] = [
        ...(LC_DATES.includes(md) ? [0, 1, 2, 3].map((l) => ({ type: 'cup-result', cup: cupIdOf(FIRST_CUP + l), date: md }) as EngineEvent) : []),
        ...([...GROUP_DATES, SEMI_DATE].includes(md) ? [0, 1].map((c) => ({ type: 'cup-result', cup: cupIdOf(CONTINENTAL + c), date: md }) as EngineEvent) : []),
        ...(md === 38 ? [0, 1].map((c) => ({ type: 'cup-result', cup: cupIdOf(CONTINENTAL + c), date: FINAL_DATE }) as EngineEvent) : []),
      ]
      assert.deepEqual(events[md].filter((e) => e.type === 'cup-result'), expected, `matchday ${md}'s cup results`)
    }
  },

  'CUP-006'() {
    const s = copyOf(walk().before[2]), seen: Seen[] = []
    s.harness = { observer: observer(seen, () => 2) }
    const pre = structuredClone(s.world)
    playThrough(s)
    const w = s.world, league = leaguePlayers(w, 2)
    assert.equal(seen.length, 4 * 8)
    const cupClubs = new Set(seen.flatMap((v) => [v.homeId, v.awayId]))
    const cupApps = new Map(seen.flatMap((v) => v.apps.map((a) => [a.id, a])))
    let half = 0, week = 0, played = 0
    for (const c of Object.values(pre.clones)) {
      const now = w.clones[c.id]
      if (!now || now.clubId !== c.clubId || league.has(c.id)) continue
      const r = recoveryRate(now, w.season)
      let x = c.condition
      if (c.clubId !== null && cupClubs.has(c.clubId)) {
        const h = 1 - Math.sqrt(1 - r)
        x += h * (WM79.max - x)
        const app = cupApps.get(c.id)
        if (app) { const t = { ...c, condition: x }; applyMatchLoad(t, app.load, app.pressing, app.minutes); x = t.condition; played++ } else half++
        x += h * (WM79.max - x)
      } else {
        x += r * (WM79.max - x)
        week++
      }
      assert.equal(now.condition, x, `clone ${c.id}'s condition`)
    }
    assert.ok(half > 0 && week > 0 && played > 0, `clones checked: ${half} half-weeks, ${week} weeks, ${played} cup-only`)
  },

  'CUP-007'() {
    const s = copyOf(walk().before[3])
    const pre = structuredClone(s.world.clones)
    playThrough(s)
    const w = s.world
    const cards = new Map(Object.values(pre).map((c) => [c.id, structuredClone(c.cards)]))
    const count = (k: number, limit: number, clubs: readonly ClubId[], r: MatchResult) => {
      const held = new Set<CloneId>()
      for (const [id, cs] of cards) {
        const club = w.clones[id]?.clubId
        if (!cs[k] || club === undefined || club === null || !clubs.includes(club)) continue
        if (cs[k].bans > 0) cs[k].bans--
        held.add(id)
      }
      const booked = new Map<CloneId, { yellow: boolean; off: boolean }>()
      for (const x of r.cards) {
        const b = booked.get(x.cloneId) ?? { yellow: false, off: false }
        if (x.kind === 'yellow') b.yellow = true
        else b.off = true
        booked.set(x.cloneId, b)
      }
      for (const [id, b] of booked) {
        const cs = cards.get(id) ?? {}
        cards.set(id, cs)
        const n = (cs[k] ??= { yellows: 0, bans: 0 })
        held.add(id)
        if (b.off) n.bans += 1
        else if (++n.yellows >= limit) { n.yellows = 0; n.bans += 1 }
      }
      for (const id of held) { const n = cards.get(id)![k]; if (n && n.yellows === 0 && n.bans === 0) delete cards.get(id)![k] }
    }
    for (const st of w.seasonState.divisions) {
      for (const f of schedule(st.positions)) if (f.matchday === 3) count(0, 4, [f.homeId, f.awayId], st.results[f.index]!)
    }
    let cupCards = 0
    for (const c of [0, 1]) {
      for (const g of cupsOf(w)[4 + c].groups!) {
        for (const f of groupFixtures(g.clubIds)) {
          if (f.date !== 1) continue
          const r = g.results[f.index]!
          cupCards += r.cards.length
          count(CONTINENTAL + c, 2, [f.homeId, f.awayId], r)
        }
      }
    }
    assert.ok(cupCards > 0, 'the group date booked someone')
    for (const c of Object.values(w.clones)) assert.deepEqual(c.cards, cards.get(c.id) ?? {}, `clone ${c.id}'s cards`)
  },

  'CUP-008'() {
    const { md1, end } = walk()
    const starts = new Map<CloneId, number>(), goals = new Map<CloneId, number>()
    for (const st of end.seasonState.divisions) {
      for (const r of st.results) {
        for (const id of [...r!.lineups.home.starters, ...r!.lineups.away.starters]) starts.set(id, (starts.get(id) ?? 0) + 1)
        for (const g of r!.scorers) if (g.cloneId !== null) goals.set(g.cloneId, (goals.get(g.cloneId) ?? 0) + 1)
      }
    }
    for (const c of Object.values(end.clones)) {
      assert.deepEqual([c.seasonStats.starts, c.seasonStats.goals], [starts.get(c.id) ?? 0, goals.get(c.id) ?? 0], `clone ${c.id}'s season statistics`)
      const was = md1.clones[c.id]
      if (was) {
        assert.deepEqual([c.careerStats.starts - was.careerStats.starts, c.careerStats.goals - was.careerStats.goals],
          [c.seasonStats.starts - was.seasonStats.starts, c.seasonStats.goals - was.seasonStats.goals], `clone ${c.id}'s career totals`)
      }
    }
    const winners = cupsOf(end).map((st) => ({ cup: st.cup, winnerId: tieWinner(st.rounds[st.rounds.length - 1].ties[0]) }))
    assert.deepEqual((end.history.seasons[0] as { cups?: unknown }).cups, winners, 'the season record\'s cup winners')
    const champions = end.divisions.map((_, v) => standings(end, Infinity, v)[0].clubId)
    for (const c of Object.values(end.clones)) {
      const won = c.clubId === null || ageOf(c, 1) < WM39.eligibleAge ? [] : [
        ...champions.flatMap((k, v) => (k === c.clubId ? [v] : [])),
        ...winners.flatMap((x, i) => (x.winnerId === c.clubId ? [FIRST_CUP + i] : [])),
      ]
      assert.deepEqual(c.trophies.filter((t) => t.season === 1).map((t) => t.competition).sort(asc), won.sort(asc), `clone ${c.id}'s trophies`)
    }
  },

  'CUP-009'() {
    const base = walk().before[3]
    const user = base.userClubId!
    assert.ok(cupsOf(base)[4].groups!.some((g) => g.clubIds.includes(user)), 'the user\'s club is in Calix Victorum')
    const division = base.divisions.findIndex((v) => v.clubIds.includes(user))
    const probe = copyOf(base)
    const auto = autoLineup(probe.world, probe.derived, user, probe.world.seasonState.divisions[division].leagueMeans!, { rotation: true, competition: division })
    const leagueLineup = (w: World): Lineup => {
      const st = w.seasonState.divisions[division]
      const f = schedule(st.positions).find((x) => x.matchday === 3 && (x.homeId === user || x.awayId === user))!
      return f.homeId === user ? st.results[f.index]!.lineups.home : st.results[f.index]!.lineups.away
    }
    const play = (stored: Lineup, suspended: boolean) => {
      const s = copyOf(base), seen: Seen[] = [], hurt: CloneId[] = [], watch = observer(seen, () => 3)
      s.harness = {
        observer: (m) => {
          const k = m.ctx.competition, f = m.ctx.fixture
          if (k >= FIRST_CUP && (f.homeId === user || f.awayId === user)) hurt.push(...stored.starters.filter((c) => m.ctx.world.clones[c].injuredFor > 0))
          return watch(m)
        },
      }
      s.world.clubs[user].lineup = structuredClone(stored)
      if (suspended) s.world.clones[stored.starters[0]].cards[CONTINENTAL] = { yellows: 0, bans: 1 }
      assert.deepEqual(validateLineup(s.world, user, stored, division), [], 'the stored lineup is valid in the league')
      assert.equal(validateLineup(s.world, user, stored, CONTINENTAL).length === 0, !suspended)
      playThrough(s)
      assert.deepEqual(leagueLineup(s.world), stored, 'the stored lineup plays the league match')
      const v = seen.find((x) => x.homeId === user || x.awayId === user)!
      assert.deepEqual(v.problems, [])
      return { cup: v.lineups[user], hurt }
    }
    // the league match of the date can injure a stored starter, and the cup then rightly fields the auto-lineup
    // (WM-24). The row starts from the auto-lineup's starters reversed and puts, in place of each starter the date leaves
    // injured, the first fit clone of the club not in the lineup, until the starters stay fit for the group match.
    // WM-24: the user's held lineup is always full, so each one the row stores carries keptLineup's bench and captains
    const full = (l: Lineup): Lineup => keptLineup(base, probe.derived, user, l, division)
    let stored: Lineup = full({ formation: auto.formation, starters: [...auto.starters].reverse() })
    const everHurt = new Set<CloneId>()   // a clone the date injured once is not put back
    for (let round = 0; ; round++) {
      const { cup, hurt } = play(stored, false)
      // the cup may complete the bench with a clone the league match left out; the eleven is the stored one
      if (!hurt.length) { assert.deepEqual([cup.formation, cup.starters], [stored.formation, stored.starters], 'the stored lineup plays the group match'); break }
      assert.ok(round < 12, 'a stored lineup whose starters stay fit for the group match')
      for (const c of hurt) everHurt.add(c)
      const out = new Set(hurt), used = new Set([...stored.starters, ...everHurt])
      const spare = Object.values(base.clones).filter((c) => c.clubId === user && !used.has(c.id)).map((c) => c.id).sort((x, y) => x - y)
      const starters = [...stored.starters]
      for (let i = 0; i < starters.length; i++) {
        if (!out.has(starters[i])) continue
        const j = spare.findIndex((c) => {
          const t = [...starters]; t[i] = c
          const l = { formation: stored.formation, starters: t }
          return validateLineup(base, user, l, division).length === 0 && validateLineup(base, user, l, CONTINENTAL).length === 0
        })
        assert.ok(j >= 0, 'a fit clone of the club in place of an injured starter')
        starters[i] = spare.splice(j, 1)[0]
      }
      stored = full({ formation: stored.formation, starters })
    }
    // WM-24: the suspended starter's slot goes to keptLineup's choice for the cup; the formation and the other ten stay
    const { cup } = play(stored, true)
    assert.equal(cup.formation, stored.formation)
    assert.notEqual(cup.starters[0], stored.starters[0], 'the suspended starter is replaced')
    assert.deepEqual(cup.starters.slice(1), stored.starters.slice(1))
  },

  'CUP-010'() {
    const synthetic = buildPackIndex(syntheticRuntimePack(), 'synthetic')
    // the board keeps the user (boardKeepsUser), so no sacking ends the walk
    const fx = createCareer(synthetic, { seed: 'cup-010', userClubId: synthetic.league.clubIds[0], ...testUser(synthetic) })
    assert.ok(!('error' in fx))
    const s = fx as Session
    ok(s, { type: 'auto-complete-draft' })
    const events: EngineEvent[] = []
    for (let step = nextStep(s, 'season-end'); !('stop' in step && step.stop !== 'decision'); step = nextStep(s, 'season-end')) {
      if ('stop' in step) { declineBids(s); assert.equal(pendingDecisions(s).length, 0); continue }   // the bids for his clones
      events.push(...ok(s, step))
    }
    assert.deepEqual(s.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
    assert.equal((s.world.seasonState as { cups?: unknown }).cups, undefined)
    for (let k = FIRST_CUP; k < FIRST_CUP + CUPS; k++) assert.equal(cupState(s.world, cupIdOf(k)), null)
    assert.equal(events.filter((e) => e.type === 'cup-result').length, 0)
    assert.ok(!('cups' in s.world.history.seasons[0]), 'the record lists no cups')
  },

  'CUP-011'() {
    const { end } = walk()
    const LC = [160, 240, 320, 480, 800, 1200], CC = { entry: 2400, win: 400, draw: 160, semi: 1200, final: 1600, winner: 2000 }
    const prize = new Map<ClubId, number>(), hosted = new Map<ClubId, number>()
    const earn = (k: ClubId, v: number) => prize.set(k, (prize.get(k) ?? 0) + v)
    const host = (k: ClubId) => hosted.set(k, (hosted.get(k) ?? 0) + 1)
    cupsOf(end).forEach((st, i) => {
      for (const r of st.rounds) for (const t of r.ties) if (!t.neutral) host(t.homeId)
      if (i < 4) { st.rounds.forEach((r, n) => { for (const t of r.ties) earn(tieWinner(t), LC[n]) }); return }
      const share = i === 4 ? 1 : 0.5
      st.groups!.forEach((g, gi) => {
        for (const k of g.clubIds) earn(k, CC.entry * share)
        groupFixtures(g.clubIds).forEach((f, n) => {
          const r = g.results[n]!
          host(f.homeId)
          if (r.homeGoals === r.awayGoals) { earn(f.homeId, CC.draw * share); earn(f.awayId, CC.draw * share) }
          else earn(r.homeGoals > r.awayGoals ? f.homeId : f.awayId, CC.win * share)
        })
        for (const row of cupGroupTable(end, st.cup, gi).slice(0, 2)) earn(row.clubId, CC.semi * share)
      })
      for (const t of st.rounds[0].ties) earn(tieWinner(t), CC.final * share)
      earn(tieWinner(st.rounds[1].ties[0]), CC.winner * share)
    })
    assert.ok(prize.size > 0)
    for (const [k, club] of Object.entries(end.clubs)) {
      const id = Number(k) as ClubId, l = club.finance.season
      assert.equal(l.cupsK, prize.get(id), `club ${id}'s cups line`)
      assert.equal(l.homeMatches, 19 + (hosted.get(id) ?? 0), `club ${id}'s home matches`)
    }
  },

  'CUP-012'() {
    const { end, next, lastCup, session } = walk()
    const u = end.userClubId!
    const league = end.leagues.findIndex((l) => l.clubIds.includes(u))
    // every cup match the user's club played this season, read from the season's end
    const mine: { cup: CupId; date: number; homeId: ClubId; awayId: ClubId; neutral: boolean }[] = []
    cupsOf(end).forEach((st, i) => {
      for (const r of st.rounds) for (const t of r.ties) if (t.homeId === u || t.awayId === u) mine.push({ cup: st.cup, date: r.date, homeId: t.homeId, awayId: t.awayId, neutral: t.neutral })
      for (const g of st.groups ?? []) {
        for (const f of groupFixtures(g.clubIds)) if (f.homeId === u || f.awayId === u) mine.push({ cup: st.cup, date: GROUP_DATES[f.date - 1], homeId: f.homeId, awayId: f.awayId, neutral: false })
      }
      if (i === league) assert.ok(st.rounds.length > 0)
    })
    assert.ok(mine.some((m) => m.cup.kind === 'continental'), 'the user\'s club plays a continental cup')
    const stage = (cup: CupId, date: number) => cup.kind === 'league'
      ? ['preliminary', 'last-32', 'last-16', 'quarter-final', 'semi-final', 'final'][LC_DATES.indexOf(date)]
      : date === FINAL_DATE ? 'final' : date === SEMI_DATE ? 'semi-final' : 'group'
    for (let md = 1; md <= 38; md++) {
      const played = mine.filter((x) => x.date < md).map((x) => x.date)
      assert.equal(lastCup[md], played.length ? Math.max(...played) : null, `matchday ${md}'s last cup`)
      const m = mine.filter((x) => x.date >= md).sort((a, b) => a.date - b.date)[0]
      if (!m) { assert.equal(next[md], null, `matchday ${md}: no cup date ahead`); continue }
      const final = m.date === (m.cup.kind === 'league' ? LC_DATES[5] : FINAL_DATE)
      const known = GROUP_DATES.includes(m.date) || (m.date === SEMI_DATE && md > GROUP_DATES[5]) || (final && md > (m.cup.kind === 'league' ? LC_DATES[4] : SEMI_DATE))
      const opponentId = m.homeId === u ? m.awayId : m.homeId
      assert.deepEqual(next[md], {
        cup: m.cup, stage: stage(m.cup, m.date), date: m.date, opponentId: known ? opponentId : null, home: known && !m.neutral ? m.homeId === u : null, neutral: m.neutral,
      }, `matchday ${md}'s next cup`)
    }
    assert.equal((runQuery(session, { type: 'career' }) as unknown as { lastCup: unknown }).lastCup, Math.max(...mine.map((m) => m.date)), 'the season\'s last cup')
  },

  'CUP-013'() {
    const { end, session } = walk()
    const u = end.userClubId!
    const league = end.leagues.findIndex((l) => l.clubIds.includes(u))
    for (let date = 1; date <= FINAL_DATE; date++) {
      const view = cupDayResult(session, date)
      assert.equal(view.kind, 'cup-day-result', `cup date ${date}'s view`)
      const expected: { cup: CupId; matches: { homeId: ClubId; awayId: ClubId; r: CupResult | MatchResult }[] }[] = []
      cupsOf(end).forEach((st, i) => {
        if (i < 4 && i !== league) return
        const round = st.rounds.find((r) => r.date === date)
        const matches = round ? round.ties.map((t) => ({ homeId: t.homeId, awayId: t.awayId, r: t.result! }))
          : (st.groups ?? []).flatMap((g) => groupFixtures(g.clubIds).filter((f) => GROUP_DATES[f.date - 1] === date).map((f) => ({ homeId: f.homeId, awayId: f.awayId, r: g.results[f.index]! })))
        if (matches.length) expected.push({ cup: st.cup, matches })
      })
      assert.deepEqual(view.cups.map((c) => c.cup), expected.map((c) => c.cup), `cup date ${date}'s cups`)
      view.cups.forEach((c, i) => {
        const key = (m: Record<string, unknown>) => `${String(m.homeId)}-${String(m.awayId)}`
        const got = [...c.matches].sort((a, b) => key(a).localeCompare(key(b)))
        const want = [...expected[i].matches].sort((a, b) => key(a).localeCompare(key(b)))
        assert.equal(got.length, want.length)
        got.forEach((g, j) => {
          const w = want[j], r = w.r as CupResult
          assert.equal(g.homeId, w.homeId); assert.equal(g.awayId, w.awayId)
          assert.equal(g.homeGoals, r.homeGoals); assert.equal(g.awayGoals, r.awayGoals)
          assert.equal(g.extraTime, r.extraTime ?? false); assert.equal(g.penaltiesWinner, r.penaltiesWinner ?? null)
          assert.equal(g.knockout, !GROUP_DATES.includes(date))
          assert.equal((g.scorers as unknown[]).length, r.homeGoals + r.awayGoals, `cup date ${date}: one scorer per goal`)
        })
      })
      const own = expected.flatMap((c) => c.matches).find((m) => m.homeId === u || m.awayId === u)
      if (own) {
        assert.ok(view.own, `cup date ${date}'s own match`)
        assert.equal(view.own.homeId, own.homeId); assert.equal(view.own.awayId, own.awayId)
        assert.equal(view.own.homeGoals, own.r.homeGoals); assert.equal(view.own.awayGoals, own.r.awayGoals)
      } else assert.equal(view.own, null, `cup date ${date}'s own match`)
    }
    for (let md = 1; md <= 38; md++) {
      const view = runQuery(session, { type: 'matchday-result', matchday: md }) as unknown as Record<string, unknown>
      assert.ok(!('cups' in view) && !('ownCup' in view), `matchday ${md} holds no cup date`)
    }
    for (const date of [0, 40, 1.5, '3'] as unknown[]) {
      assert.deepEqual(cupDayResult(session, date), { kind: 'query-rejected', code: 'unknown-matchday' }, `cup-day-result date ${String(date)}`)
    }
  },

  'CUP-014'() {
    const { end, session } = walk()
    let best = 0
    cupsOf(end).forEach((st) => {
      const goals = new Map<CloneId, number>()
      const add = (r: MatchResult | CupResult | null) => {
        if (!r) return
        for (const g of r.scorers) if (g.cloneId !== null) goals.set(g.cloneId, (goals.get(g.cloneId) ?? 0) + 1)
      }
      for (const r of st.rounds) for (const t of r.ties) add(t.result)
      for (const g of st.groups ?? []) for (const r of g.results) add(r)
      const expected = [...goals].map(([cloneId, n]) => {
        const c = end.clones[cloneId]
        return { cloneId, name: c ? nameView(session.pack, c.name, c.dnaId) : null, clubId: c?.clubId ?? null, goals: n }
      }).sort((a, b) => b.goals - a.goals || a.cloneId - b.cloneId)
      for (const r of expected) best = Math.max(best, r.goals)
      const view = runQuery(session, { type: 'cup', cup: st.cup }) as unknown as { scorers: typeof expected }
      assert.deepEqual(view.scorers, expected, `cup ${JSON.stringify(st.cup)}'s top scorers`)
    })
    assert.ok(best >= 2, `a cup scorer with 2 goals or more: ${best}`)
  },

  'CUP-015'() { cup015(worlds, walk()) },

  'CUP-016'() { cup016(worlds) },

  'CUP-017'() { cup017(worlds) },

  'CUP-018'() { cup018(worlds) },

  'CUP-019'() {
    interface FinalsRun { s: Session; pre: World; events: EngineEvent[]; seen: Seen[]; atFirst: Record<CloneId, number> }
    const playFinals = (base: World): FinalsRun => {
      const s = copyOf(base), seen: Seen[] = []
      let atFirst: Record<CloneId, number> | null = null
      const watch = observer(seen, () => 38)
      s.harness = {
        observer: (m) => {
          const k = m.ctx.competition
          if (!atFirst && k >= FIRST_CUP && k < FIRST_CUP + CUPS)
            atFirst = Object.fromEntries(Object.values(m.ctx.world.clones).map((c) => [c.id, c.injuredFor]))
          return watch(m)
        },
      }
      const pre = structuredClone(s.world)
      const events = playThrough(s)
      assert.ok(atFirst, 'the finals played')
      return { s, pre, events, seen, atFirst }
    }
    const checkFinals = (r: FinalsRun): World => {
      const { s, pre, events, seen, atFirst } = r
      const w = s.world
      assert.deepEqual(seen.map((v) => [v.date, v.competition]),
        [[38, 8], [38, 9], [38, 10], [38, 11], [FINAL_DATE, 12], [FINAL_DATE, 13]], 'the finals in order')
      for (const v of seen) assert.deepEqual(v.problems, [], `competition ${v.competition}'s final`)
      const league = leaguePlayers(w, 38)
      const leagueFinals = seen.filter((v) => v.competition < CONTINENTAL)
      const contFinals = seen.filter((v) => v.competition >= CONTINENTAL)
      const leagueClubs = new Set(leagueFinals.flatMap((v) => [v.homeId, v.awayId]))
      const leagueApps = new Map(leagueFinals.flatMap((v) => v.apps.map((a) => [a.id, a])))
      const contApps = new Map(contFinals.flatMap((v) => v.apps.map((a) => [a.id, a])))
      let checked = 0
      for (const c of Object.values(pre.clones)) {
        const now = w.clones[c.id]
        if (!now || now.clubId !== c.clubId || league.has(c.id)) continue
        const rate = recoveryRate(now, w.season)
        let x = c.condition
        if (c.clubId !== null && leagueClubs.has(c.clubId)) {
          const h = 1 - Math.sqrt(1 - rate)
          x += h * (WM79.max - x)
          const app = leagueApps.get(c.id)
          if (app) { const t = { ...c, condition: x }; applyMatchLoad(t, app.load, app.pressing, app.minutes); x = t.condition }
          x += h * (WM79.max - x)
        } else {
          x += rate * (WM79.max - x)
        }
        const app = contApps.get(c.id)
        if (app) { const t = { ...c, condition: x }; applyMatchLoad(t, app.load, app.pressing, app.minutes); x = t.condition }
        assert.equal(now.condition, x, `clone ${c.id}'s condition`)
        checked++
      }
      assert.ok(checked > 0, 'clones checked')
      // WM-264: no injury shortens, and a new one was suffered in one of the six finals
      const finalHurt = new Set<CloneId>()
      for (const st of cupsOf(w)) {
        const final = st.rounds[st.rounds.length - 1]?.ties[0]
        assert.ok(final?.result, `cup ${JSON.stringify(st.cup)}'s final result`)
        for (const inj of final.result.injuries) finalHurt.add(inj.cloneId)
      }
      for (const c of Object.values(pre.clones)) {
        const now = w.clones[c.id]
        assert.ok(now, `clone ${c.id} is still in the world`)
        assert.ok(now.injuredFor >= atFirst[c.id], `clone ${c.id}'s injury did not shorten`)
        if (now.injuredFor > atFirst[c.id]) assert.ok(finalHurt.has(c.id), `clone ${c.id} was hurt in a final`)
      }
      // the command's events, money, record and moments
      assert.ok(events.filter((e) => e.type === 'attendance').length <= 1, 'at most one attendance event')
      const prize = new Map<ClubId, number>()
      const earn = (k: ClubId, v: number) => prize.set(k, (prize.get(k) ?? 0) + v)
      const winners = cupsOf(w).map((st) => {
        const final = st.rounds[st.rounds.length - 1]?.ties[0]
        assert.ok(final?.result, `cup ${JSON.stringify(st.cup)}'s final result`)
        const winnerId = tieWinner(final)
        if (st.cup.kind === 'league') earn(winnerId, 1200)
        else earn(winnerId, st.cup.cup === 0 ? 2000 : 1000)
        return { cup: st.cup, winnerId }
      })
      for (const [k, club] of Object.entries(w.clubs)) {
        const id = Number(k) as ClubId
        const before = pre.clubs[id].finance.season.cupsK ?? 0
        const after = club.finance.season.cupsK ?? 0
        assert.equal(after - before, prize.get(id) ?? 0, `club ${id}'s cups line`)
      }
      assert.deepEqual((w.history.seasons[0] as { cups?: unknown }).cups, winners, 'the season record\'s cup winners')
      const user = w.userClubId
      const userCups = cupsOf(w).filter((st) => tieWinner(st.rounds[st.rounds.length - 1].ties[0]) === user)
      const cupMoments = events.flatMap((e) => (e.type === 'moment' && e.moment.kind === 'cup-won'
        ? [{ cup: e.moment.cup, matchday: e.moment.matchday, date: momentDate(e.moment), clubId: e.moment.clubId }] : []))
      assert.deepEqual(cupMoments, userCups.map((st) => ({
        cup: st.cup, matchday: 38, date: st.rounds[st.rounds.length - 1].date, clubId: user,
      })), 'the cup-won moments')
      return w
    }
    // part 1: the finals from the world before matchday 38
    checkFinals(playFinals(walk().before[38]))
    // part 2: the user's club put through both semi-finals first
    const base = bothFinals()
    const user = base.world.userClubId!
    const second = playFinals(base.world)
    checkFinals(second)
    assert.equal(second.seen.filter((v) => v.date === 38 && (v.homeId === user || v.awayId === user)).length, 1, 'the user\'s club plays the league-cup final')
    assert.equal(second.seen.filter((v) => v.date === FINAL_DATE && (v.homeId === user || v.awayId === user)).length, 1, 'the user\'s club plays the continental final')
  },

  'CUP-020'() {
    // (a) opened before matchday 33: no league-cup final yet
    {
      const s = copyOf(walk().before[33])
      const events = playThrough(s)
      assert.equal(events.filter((e) => e.type === 'cup-result').length, 0, 'matchday 33 reports no cup result')
      for (const st of cupsOf(s.world).filter((x) => x.cup.kind === 'league'))
        assert.equal(st.rounds.length, 5, `cup ${JSON.stringify(st.cup)} holds 5 rounds after matchday 33`)
    }
    // (b) opened before matchday 34 with the league cups' finals played and stored at date 33
    {
      const s = copyOf(walk().before[34])
      const endCups = cupsOf(walk().end)
      const cups = cupsOf(s.world)
      cups.forEach((st, i) => {
        if (st.cup.kind !== 'league') return
        const endSt = endCups[i]
        assert.ok(endSt.cup.kind === 'league')
        const finalTie = structuredClone(endSt.rounds[endSt.rounds.length - 1].ties[0])
        const semi = st.rounds[st.rounds.length - 1]
        assert.equal(semi.ties.length, 2, `cup ${JSON.stringify(st.cup)}'s semi-finals`)
        assert.deepEqual(semi.ties.map(tieWinner).sort(asc), [finalTie.homeId, finalTie.awayId].sort(asc), `cup ${JSON.stringify(st.cup)}'s finalists are its semi-final winners`)
        st.rounds.push({ date: 33, ties: [finalTie] })
      })
      const stored = structuredClone(cups.filter((st) => st.cup.kind === 'league').map((st) => st.rounds))
      const contClubs = new Set(cups.filter((st) => st.cup.kind === 'continental').flatMap((st) => st.groups!.flatMap((g) => g.clubIds)))
      const finalists = cups.filter((st) => st.cup.kind === 'league').flatMap((st) => {
        const t = st.rounds[st.rounds.length - 1].ties[0]
        return [t.homeId, t.awayId]
      })
      const free = finalists.find((c) => !contClubs.has(c))
      if (free !== undefined) {
        const w = structuredClone(s.world)
        w.userClubId = free
        const next = (runQuery(copyOf(w), { type: 'career' }) as { nextCup: unknown }).nextCup
        assert.equal(next, null, `finalist ${free}'s next cup before matchday 34`)
      } else {
        for (const c of finalists) {
          const w = structuredClone(s.world)
          w.userClubId = c
          const next = (runQuery(copyOf(w), { type: 'career' }) as { nextCup: { cup: CupId } | null }).nextCup
          assert.ok(next === null || next.cup.kind !== 'league', `finalist ${c}'s next cup before matchday 34 is not its league cup`)
        }
      }
      const later: Record<number, EngineEvent[]> = {}
      for (let step = nextStep(s, 'season-end'); !('stop' in step && step.stop !== 'decision'); step = nextStep(s, 'season-end')) {
        if ('stop' in step) { declineBids(s); assert.equal(pendingDecisions(s).length, 0); continue }
        const phase = s.world.phase
        const md = step.type === 'play-matchday' && phase.kind === 'matchday' ? phase.next : null
        const evs = md !== null ? playThrough(s, step) : ok(s, step)
        if (md !== null) later[md] = evs
      }
      assert.deepEqual(s.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
      for (const [k, evs] of Object.entries(later)) {
        const md = Number(k)
        assert.equal(evs.filter((e) => e.type === 'cup-result' && e.cup.kind === 'league').length, 0, `matchday ${md}: no league-cup result`)
      }
      const results38 = (later[38] ?? []).filter((e) => e.type === 'cup-result')
      assert.deepEqual(results38, [0, 1].map((c) => ({ type: 'cup-result', cup: cupIdOf(CONTINENTAL + c), date: FINAL_DATE }) as EngineEvent),
        'matchday 38\'s continental finals')
      assert.deepEqual(cupsOf(s.world).filter((st) => st.cup.kind === 'league').map((st) => st.rounds), stored, 'each league cup keeps its stored rounds')
      for (const st of cupsOf(s.world).filter((st) => st.cup.kind === 'continental'))
        assert.deepEqual(st.rounds.map((r) => r.date), [SEMI_DATE, FINAL_DATE], `cup ${JSON.stringify(st.cup)}'s round dates`)
      const w = s.world
      const winners = cupsOf(w).map((st) => ({ cup: st.cup, winnerId: tieWinner(st.rounds[st.rounds.length - 1].ties[0]) }))
      assert.deepEqual((w.history.seasons[0] as { cups?: unknown }).cups, winners, 'the season record\'s cup winners')
      for (const c of Object.values(w.clones)) {
        const won = c.clubId === null || ageOf(c, 1) < WM39.eligibleAge ? [] : winners.flatMap((x, i) => (x.winnerId === c.clubId ? [FIRST_CUP + i] : []))
        assert.deepEqual(c.trophies.filter((t) => t.season === 1 && t.competition >= FIRST_CUP && t.competition < FIRST_CUP + CUPS).map((t) => t.competition).sort(asc), won.sort(asc), `clone ${c.id}'s cup trophies`)
      }
    }
    // (c) at the summary with the league cups' finals at 33 and the continental finals at 38
    {
      const s = copyOf(walk().end)
      const w = s.world
      const cups = cupsOf(w)
      for (const st of cups) {
        const last = st.rounds[st.rounds.length - 1]
        last.date = st.cup.kind === 'league' ? 33 : 38
      }
      for (const st of cups) {
        if (st.cup.kind === 'league') assert.equal(cupStage(st.cup, 33), 'final', `cup ${JSON.stringify(st.cup)}'s stage at 33`)
        else {
          assert.equal(cupStage(st.cup, 38), 'final', `cup ${JSON.stringify(st.cup)}'s stage at 38`)
          assert.equal(cupStage(st.cup, 28), 'semi-final', `cup ${JSON.stringify(st.cup)}'s stage at 28`)
          assert.equal(cupStage(st.cup, 15), 'group', `cup ${JSON.stringify(st.cup)}'s stage at 15`)
        }
        const final = st.rounds[st.rounds.length - 1].ties[0]
        assert.equal(cupWinner(st), tieWinner(final), `cup ${JSON.stringify(st.cup)}'s winner`)
      }
      const user = w.userClubId!
      const league = w.leagues.findIndex((l) => l.clubIds.includes(user))
      const lc = cups.find((st) => st.cup.kind === 'league' && st.cup.league === league)
      assert.ok(lc, 'the user\'s league cup')
      const lcFinal = lc.rounds[lc.rounds.length - 1].ties[0]
      const v33 = cupDayResult(s, 33)
      assert.equal(v33.kind, 'cup-day-result', 'cup date 33\'s view')
      assert.deepEqual(v33.cups.map((c) => ({ cup: c.cup, stage: c.stage })), [{ cup: lc.cup, stage: 'final' }], 'cup date 33\'s cups')
      assert.equal(v33.cups[0].matches.length, 1)
      assert.deepEqual([v33.cups[0].matches[0].homeId, v33.cups[0].matches[0].awayId], [lcFinal.homeId, lcFinal.awayId], 'cup date 33\'s final')
      const v38 = cupDayResult(s, 38)
      assert.equal(v38.kind, 'cup-day-result', 'cup date 38\'s view')
      assert.deepEqual(v38.cups.map((c) => ({ cup: c.cup, stage: c.stage })), [0, 1].map((c) => ({ cup: cupIdOf(CONTINENTAL + c), stage: 'final' })), 'cup date 38\'s cups')
      for (const c of v38.cups) assert.equal(c.matches.length, 1)
      const checkMoments = (world: World, club: ClubId) => {
        const expected = cupsOf(world).flatMap((st) => {
          const final = st.rounds[st.rounds.length - 1].ties[0]
          return tieWinner(final) === club ? [{ kind: 'cup-won', cup: st.cup, matchday: st.cup.kind === 'league' ? 33 : 38, date: st.rounds[st.rounds.length - 1].date, clubId: club }] : []
        }).sort((a, b) => a.matchday - b.matchday)
        const got = momentsAt(world, 38).filter((m) => m.kind === 'cup-won').map((m) => ({ kind: m.kind, cup: m.cup, matchday: m.matchday, date: momentDate(m), clubId: m.clubId }))
        assert.deepEqual(got, expected, `club ${club}'s cup-won moments`)
      }
      checkMoments(w, user)
      const leagueWinner = cups.filter((st) => st.cup.kind === 'league')
        .map((st) => tieWinner(st.rounds[st.rounds.length - 1].ties[0])).find((c) => c !== user) ?? tieWinner(lcFinal)
      const copy = structuredClone(w)
      copy.userClubId = leagueWinner
      checkMoments(copy, leagueWinner)
      const r = applyCommand(s, { type: 'continue' })
      assert.ok(r.ok, `continue rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
      assert.equal(s.world.phase.kind, 'season-end')
      assert.equal(s.world.phase.kind === 'season-end' ? s.world.phase.stage.name : null, 'youth-draft', 'continue goes on to the youth draft')
    }
  },
}
