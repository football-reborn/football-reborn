// Executes specs/friendly.tsv against packages/engine (every club's summer friendlies, WM-214…WM-219, DEC-69; WM-33's recovery on friendly days;
// another club's friendly watched; the day's friendlies' match reports). Expected
// values are recomputed here from the stream, the WM rules and the chain's primitives, never read back from the engine.
// Every row starts from a copy of one four-league career on the official pack at day 1 of the season-1 summer window.
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'

import {
  WM33, WM79, WM160, WM190, applyCommand, applyMatchLoad, advanceMatch, available, buildDerived, buildPackIndex, careerWorld, chainMeans, clubStrength, createCareer,
  enterSummary, finishMatch, halfRating, runQuery, injure, matchExperience, nextForm, nextStep, pendingDecisions, aiTactics, withCoach, familiarityOf, managersOf, openMatch, openingLineups, pickBench, playMatchday, recoveryRate,
  schedule, seasonPoint, stream, teamPhases, validateLineup, worldHash, WM214,
  type ClubId, type CloneId, type Command, type EngineEvent, type Friendly, type FriendliesView, type FriendlyResultView, type Lineup, type MatchContext,
  type MatchMinuteView, type MatchResult, type MatchState, type Rejection, type Session, type World,
} from '../../packages/engine/src/index.ts'
import { friendlyReports } from '../../packages/engine/test/report-rows.ts'
import { syntheticRuntimePack, testUser } from '../../packages/engine/test/synthetic-pack.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { almanacClubs, official } from './draft.ts'
import { declineBids } from './market.ts'

const SEED = 'fri'
const FRIENDLY = 14   // runtime-design §5.3: the friendlies' competition, after the divisions 0–7 and the cups 8–13
const DAYS = [5, 9, 13, 17]

function ok(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
function rejected(s: Session, cmd: Command, code: Rejection['code']): void {
  const before = { hash: worldHash(s.world), journal: s.journal.length, version: s.version }
  const r = applyCommand(s, cmd)
  assert.ok(!r.ok, `${cmd.type} was accepted, expected ${code}`)
  assert.equal(r.rejection.code, code, JSON.stringify(r.rejection))
  assert.deepEqual({ hash: worldHash(s.world), journal: s.journal.length, version: s.version }, before, `${cmd.type} changed the session`)
}
const PLAY: Command = { type: 'play-friendly' }
const ADVANCE: Command = { type: 'advance-window-day' }

const friendliesOf = (w: World): Friendly[] | undefined => w.seasonState.friendlies
const friendlyXpOf = (w: World): Record<number, number> | undefined => w.seasonState.friendlyXp

// The career at day 1 of the season-1 summer window, created once; each call returns a fresh copy.
let base: { world: World; journal: Command[] } | null = null
function atDay1(): Session {
  if (!base) {
    const pack = official()
    const heritage = (k: ClubId) => pack.clubById.get(k)!.heritage
    const userClubId = [...careerWorld(pack, SEED).leagues[0].clubIds].sort((a, b) => heritage(b) - heritage(a) || a - b)[0]
    const created = createCareer(pack, { seed: SEED, league: 0, userClubId, clubs: almanacClubs(), ...testUser(pack) })
    assert.ok(!('error' in created))
    const s = created as Session
    ok(s, { type: 'auto-complete-draft' })
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
    base = { world: s.world, journal: s.journal }
  }
  return copyOf(base.world, base.journal)
}
const copyOf = (world: World, journal: Command[] = []): Session => {
  const w = structuredClone(world)
  return { pack: official(), world: w, derived: buildDerived(w), journal: structuredClone(journal), version: journal.length, boardKeepsUser: true }
}
// AI clubs bid for the user's clones from season 1's summer window; he turns each bid down before the next day, and the
// session returned waits on none
function atDay(day: number): Session {
  const s = atDay1()
  while (s.world.phase.kind === 'summer-window' && s.world.phase.day < day) { declineBids(s); ok(s, ADVANCE) }
  declineBids(s)
  return s
}
// FRI-004's third copy: from day 1 by simulate-to toward season-end while the phase is the summer window; built once.
let walkedWorld: World | null = null
function walked(): Session {
  if (!walkedWorld) {
    const s = atDay1()
    while (s.world.phase.kind === 'summer-window') {
      const step = nextStep(s, 'season-end')
      if ('stop' in step && step.stop === 'decision') { declineBids(s); assert.equal(pendingDecisions(s).length, 0); continue }   // the bids for his clones
      assert.ok(!('stop' in step), `simulate-to stopped in the window: ${JSON.stringify(step)}`)
      ok(s, step)
    }
    walkedWorld = s.world
  }
  return copyOf(walkedWorld)
}

// WM-218: every club's friendlies of the season, recomputed from stream(seed, 'friendly', season).
function expectedDraw(w: World): Friendly[] {
  const league = new Map<ClubId, number>()
  w.leagues.forEach((l, i) => { for (const k of l.clubIds) league.set(k, i) })
  const rng = stream(w.seed, 'friendly', w.season)
  const met = new Set<string>()
  const key = (a: ClubId, b: ClubId) => [a, b].sort((x, y) => x - y).join('-')
  const out: Friendly[] = []
  for (const day of DAYS) {
    for (;;) {
      const left = w.leagues.map((l) => [...l.clubIds].sort((a, b) => a - b))
      const drawn: Friendly[] = []
      let stuck = false
      while (left.some((l) => l.length)) {
        let L = 0
        left.forEach((l, i) => { if (l.length > left[L].length) L = i })
        const a = left[L].shift()!
        const n = left.flatMap((l, i) => (i === L ? [] : l)).filter((b) => !met.has(key(a, b))).sort((x, y) => x - y)
        if (!n.length) { stuck = true; break }
        const b = n[Math.floor(rng.next() * n.length)]
        left[league.get(b)!] = left[league.get(b)!].filter((x) => x !== b)
        drawn.push(rng.int(0, 1) === 0 ? { day, homeId: a, awayId: b, result: null } : { day, homeId: b, awayId: a, result: null })
      }
      if (stuck) continue
      for (const f of drawn) met.add(key(f.homeId, f.awayId))
      out.push(...drawn)
      break
    }
  }
  return out
}
const userFriendlies = (w: World): Friendly[] => (friendliesOf(w) ?? []).filter((f) => f.homeId === w.userClubId || f.awayId === w.userClubId)

interface Expected { m: MatchState; ctx: MatchContext; strength: [number, number] }
// WM-215, WM-218: today's friendlies as cup matches on competition 14, built from the session before they are played: the WM-17
// opening lineups and means of the world's clubs, the user's stored lineup when it is valid for a friendly, each bench by WM-180,
// the chain's means of the day's lineups. Returns each match played to 90 minutes, in the season list's order.
function expectedDay(s: Session): { matches: Expected[]; lineups: Record<ClubId, Lineup> } {
  const w = s.world, d = s.derived, user = w.userClubId!
  const day = (w.phase as { day: number }).day
  const today = expectedDraw(w).map((f, index) => ({ f, index })).filter(({ f }) => f.day === day)
  const managers = managersOf(w, s.pack)   // WM-228, WM-229: each AI club's manager
  const { means, lineups } = openingLineups(w, d, w.leagues.flatMap((l) => l.clubIds), FRIENDLY, managers)
  const stored = w.clubs[user].lineup
  if (stored && validateLineup(w, user, stored, FRIENDLY).length === 0) lineups[user] = stored
  const chain = chainMeans(d, today.flatMap(({ f }) => [lineups[f.homeId], lineups[f.awayId]]))
  // WM-234: before the season's means an AI side's fit is 0, so it plays its manager's style; his terms and factors on each side
  const zero = { tempo: 0, width: 0, pressing: 0, lineHeight: 0 }
  // WM-180, WM-173: the user's stored bench and takers' lists, which the draft's end fills; an AI club's WM-180 bench.
  // WM-162: the day is played unfollowed, so the user's manager makes the changes as every AI club's does
  const side = (k: ClubId) => ({ lineup: lineups[k], bench: lineups[k].bench ? [...lineups[k].bench] : pickBench(w, d, k, lineups[k], FRIENDLY), ai: k !== user, autoSubs: true,
    ...(k === user && w.clubs[k].takers ? { takers: structuredClone(w.clubs[k].takers) } : {}),
    ...withCoach(managers(k), lineups[k].formation, { tactics: k !== user ? aiTactics(zero, managers(k)?.style ?? null) : w.clubs[k].tactics }, w.clubs[k].adaptation, familiarityOf(w.clubs[k], lineups[k].formation)) })   // WM-254's term
  const matches = today.map(({ f, index }): Expected => {
    const ctx: MatchContext = {
      seed: w.seed, season: w.season, fixture: { index, matchday: 0, homeId: f.homeId, awayId: f.awayId }, competition: FRIENDLY, neutral: false, big: false,
      home: side(f.homeId), away: side(f.awayId), means: chain, derived: d, world: w,
    }
    const m = openMatch(ctx)
    advanceMatch(m, 90)
    return { m, ctx, strength: [f.homeId, f.awayId].map((k) => clubStrength(teamPhases(w, d, lineups[k]), means)) as [number, number] }
  })
  return { matches, lineups }
}
const close = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`)
// The clones that played a match, from its result: the starters and the substitutes who came on.
const playedIn = (r: MatchResult): CloneId[] => [...r.lineups.home.starters, ...r.lineups.away.starters, ...r.substitutions.map((x) => x.inId)]
const ownIndex = (w: World, day: number): number => (friendliesOf(w) ?? []).findIndex((f) => f.day === day && (f.homeId === w.userClubId || f.awayId === w.userClubId))

// The clones without their market value, which walks every window day and matchday (WM-107, FIN-010).
const unvalued = (w: World) => Object.fromEntries(Object.values(w.clones).map((c) => {
  const { marketValueK: _, ...rest } = structuredClone(c)
  return [c.id, rest]
}))
const strip = (fs: Friendly[] | undefined) => (fs ?? []).map(({ day, homeId, awayId }) => ({ day, homeId, awayId }))

/** A club's friendly `index` as the club's page lists it (its `watch`), and whether the day's results mark it watchable. */
const listedWatch = (s: Session, index: number) => {
  const f = friendliesOf(s.world)![index]
  return (runQuery(s, { type: 'friendlies', clubId: f.homeId }) as FriendliesView).rows.find((r) => r.index === index)!.watch
}
/**
 * Friendly `index` watched with watch-friendly: the user's changes refused, then left by finish-match after minute `exitAt`, or
 * advanced minute by minute to its end with `exitAt` null. Returns the watched match's result; the world is as it was before.
 */
function watched(s: Session, index: number, exitAt: number | null): MatchResult {
  const hash = worldHash(s.world)
  assert.ok(ok(s, { type: 'watch-friendly', index }).some((e) => e.type === 'match-opened'), 'watch-friendly opens the match')
  const v = runQuery(s, { type: 'match-state' }) as MatchMinuteView
  const f = friendliesOf(s.world)![index]
  assert.deepEqual({ watch: v.watch, stop: v.stop, homeId: v.homeId, awayId: v.awayId, competition: v.competition }, { watch: true, stop: null, homeId: f.homeId, awayId: f.awayId, competition: FRIENDLY })
  const S = s.match!.f.m.sides[0], out = S.xi.find((a) => a !== null)!.id, inId = S.bench[0]
  const changes: Command[] = [
    { type: 'stop-match' }, { type: 'substitute', outId: out, inId }, { type: 'set-match-lineup', formation: s.match!.f.m.ctx.home.lineup.formation },
    { type: 'set-tactics', tactics: structuredClone(s.world.clubs[s.world.userClubId!].tactics) },
  ]
  for (const cmd of changes) rejected(s, cmd, 'watch-only')
  rejected(s, PLAY, 'match-open')
  rejected(s, { type: 'watch-friendly', index }, 'match-open')   // one watch at a time
  if (exitAt !== null) {
    ok(s, { type: 'advance-match', toMinute: exitAt })
    assert.ok(ok(s, { type: 'finish-match' }).some((e) => e.type === 'match-ended'), 'the exit ends the match')
  } else for (let t = 1; s.match; t++) ok(s, { type: 'advance-match', toMinute: t })
  assert.equal(s.match, undefined)
  assert.equal(worldHash(s.world), hash, 'watching writes nothing')
  return finishMatch(s.ended!.f.m)
}

export const rows: RowExecutors = {
  'FRI-001'() {
    const w = atDay1().world
    const drawn = friendliesOf(w)!
    assert.deepEqual(drawn, expectedDraw(w))
    for (const day of DAYS) assert.equal(drawn.filter((f) => f.day === day).length, 80, `80 friendlies on day ${day}`)
    const own = new Set(w.leagues.find((l) => l.clubIds.includes(w.userClubId!))!.clubIds)
    const mine = userFriendlies(w)
    assert.deepEqual(mine.map((f) => f.day), DAYS)
    const opponents = mine.map((f) => (f.homeId === w.userClubId ? f.awayId : f.homeId))
    assert.equal(new Set(opponents).size, 4, 'four different opponents')
    for (const k of opponents) assert.ok(!own.has(k) && k in w.clubs, `opponent ${k} is a club of another league`)
  },

  'FRI-002'() {
    const s = atDay1()
    const w = s.world
    for (const ds of w.seasonState.divisions) {
      ds.results = schedule(ds.positions).map((f): MatchResult => ({
        fixture: f.index, homeGoals: 1, awayGoals: 0, scorers: [], goalMinutes: [], injuries: [], ratings: { home: [], away: [] },
        lineups: { home: { formation: '4-4-2', starters: [] }, away: { formation: '4-4-2', starters: [] } }, substitutions: [], cards: [], added: [0, 0], shootout: false,
      }))
    }
    w.phase = { kind: 'season-end', stage: { name: 'summary' } }
    enterSummary(s)
    ok(s, { type: 'continue' })
    while (s.world.phase.kind === 'season-end') ok(s, { type: 'auto-draft-youth' })
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
    assert.equal(s.world.season, 2)
    assert.deepEqual(friendliesOf(s.world), expectedDraw(s.world))
    season2 = s.world

    const synthetic = buildPackIndex(syntheticRuntimePack(), 'synthetic')
    const fx = createCareer(synthetic, { seed: 'fri-002', userClubId: synthetic.league.clubIds[0], ...testUser(synthetic) })
    assert.ok(!('error' in fx))
    const t = fx as Session
    ok(t, { type: 'auto-complete-draft' })
    assert.equal(friendliesOf(t.world), undefined, 'the fixture career draws no friendlies')
    const clones = unvalued(t.world)
    for (const c of Object.values(t.world.clones)) assert.equal(c.condition, WM79.max, `clone ${c.id}'s condition`)
    for (let day = 1; day < 21; day++) {
      rejected(t, PLAY, 'wrong-phase')
      declineBids(t)
      ok(t, ADVANCE)
    }
    const traded = new Set<number>((t.world.news ?? []).map((x) => x.cloneId))   // the AI market's renewals, deals and signings
    const untraded = (cs: ReturnType<typeof unvalued>) => Object.fromEntries(Object.entries(cs).filter(([id]) => !traded.has(Number(id))))
    assert.deepEqual(untraded(unvalued(t.world)), untraded(clones), 'no clone changed in the window but its market value (WM-107) and the traded ones')
  },

  'FRI-003'() {
    const s = atDay(5)
    const user = s.world.userClubId!
    const i = ownIndex(s.world, 5)
    const f = friendliesOf(s.world)![i]
    const pre = copyOf(s.world)
    const first = expectedDay(pre).lineups[user].starters[0]
    for (const w of [s.world, pre.world]) w.clones[first].cards[0] = { yellows: 3, bans: 1 }
    const { matches } = expectedDay(pre)
    const results = matches.map((x) => finishMatch(x.m))
    const events = ok(s, PLAY)
    const w = s.world
    matches.forEach((x, j) => assert.deepEqual(friendliesOf(w)![x.ctx.fixture.index].result, results[j], `friendly ${x.ctx.fixture.index} is the chain's`))
    const r = friendliesOf(w)![i].result!
    assert.ok([...r.lineups.home.starters, ...r.lineups.away.starters].includes(first), 'the league-suspended clone starts')
    assert.ok(events.some((e) => e.type === 'friendly-played'
      && JSON.stringify(e) === JSON.stringify({ type: 'friendly-played', season: 1, day: 5, opponentId: f.homeId === user ? f.awayId : f.homeId, home: f.homeId === user })), 'friendly-played')

    // Condition, form, last ratings, injuries and experience of each clone that played; then one matchday off every injury and recovery for every clone.
    const expected = structuredClone(pre.world.clones)
    const xp = new Map<CloneId, number>()
    matches.forEach(({ m, ctx, strength }, j) => m.sides.forEach((S, side) => {
      const result = Math.sign(S.goals - m.sides[1 - side].goals)
      for (const a of S.apps) {
        const c = expected[a.id]
        applyMatchLoad(c, pre.derived.clones.get(a.id)!.load, (side ? ctx.away : ctx.home).tactics.pressing, a.to - a.from)   // WM-78: the side's pressing, a manager's style for an AI side
        c.form = nextForm(c.form, a.eps)
        c.lastRatings = [...c.lastRatings, halfRating(a.rating)].slice(-WM160.lastRatings)
        xp.set(a.id, (matchExperience(halfRating(a.rating), strength[side], strength[1 - side], result) * (a.offAt - a.onAt)) / 90)
      }
      if (side === 1) for (const { cloneId, matchdays } of results[j].injuries) injure(expected[cloneId], matchdays)
    }))
    for (const c of Object.values(expected)) if (c.injuredFor > 0) c.injuredFor -= WM33.perMatchday   // WM-33: the friendly day heals as a matchday does
    for (const c of Object.values(expected)) c.condition += recoveryRate(c, w.season) * (WM79.max - c.condition)
    for (const c of Object.values(w.clones)) {
      const e = expected[c.id], p = pre.world.clones[c.id]
      assert.equal(c.condition, e.condition, `clone ${c.id}'s condition`)
      assert.equal(c.injuredFor, e.injuredFor, `clone ${c.id}'s injury`)
      assert.equal(c.form, e.form, `clone ${c.id}'s form`)
      assert.deepEqual(c.lastRatings, e.lastRatings, `clone ${c.id}'s last ratings`)
      assert.deepEqual([c.seasonStats, c.careerStats, c.cards], [p.seasonStats, p.careerStats, p.cards], `clone ${c.id}'s statistics and cards`)
    }
    const stored = friendlyXpOf(w)
    assert.ok(stored, 'friendlyXp is set')
    assert.deepEqual(Object.keys(stored).map(Number).sort((a, b) => a - b), [...xp.keys()].sort((a, b) => a - b))
    for (const [id, v] of xp) close(stored[id], v, `clone ${id}'s experience`)
    for (const ds of w.seasonState.divisions) assert.ok(ds.results.every((x) => x === null), 'every league result is unplayed')

    rejected(s, PLAY, 'wrong-phase')
    rejected(atDay1(), PLAY, 'wrong-phase')
    declineBids(s)
    ok(s, ADVANCE)
    rejected(s, PLAY, 'wrong-phase')
  },

  'FRI-004'() {
    const a = atDay(5), b = atDay(5)
    ok(a, PLAY)
    ok(a, ADVANCE)
    const events = ok(b, ADVANCE)
    assert.deepEqual(b.world.phase, { kind: 'summer-window', day: 6 })
    assert.equal(worldHash(b.world), worldHash(a.world), 'passing the friendly by simulates it')
    assert.ok(events.some((e) => e.type === 'friendly-played'), 'the advance reports friendly-played')

    const c = walked()
    assert.deepEqual(c.world.phase, { kind: 'matchday', next: 1 })
    const drawn = friendliesOf(c.world)!
    assert.deepEqual(strip(drawn), strip(expectedDraw(atDay1().world)))
    for (const f of drawn) assert.ok(f.result !== null, `the friendly of day ${f.day} has its result`)
    assert.deepEqual(nextStep(atDay1(), 'next-window'), { stop: 'target-reached' })
  },

  'FRI-005'() {
    const s = walked()
    const fx = friendlyXpOf(s.world)
    assert.ok(fx, 'friendlyXp is set at matchday 1')
    const played = new Set(friendliesOf(s.world)!.flatMap((f) => playedIn(f.result!)))
    assert.deepEqual(Object.keys(fx).map(Number).sort((a, b) => a - b), [...played].sort((a, b) => a - b))
    const t = copyOf(s.world)
    delete t.world.seasonState.friendlyXp
    playMatchday(s)
    playMatchday(t)
    assert.equal(friendlyXpOf(s.world), undefined, 'friendlyXp is gone after matchday 1')
    let checked = 0
    for (const c of Object.values(s.world.clones)) {
      const other = t.world.clones[c.id]
      if (!played.has(c.id)) { assert.deepEqual(c.development, other.development, `clone ${c.id} played no friendly`); continue }
      if (s.world.season - c.birthSeason < WM190.fromAge) continue
      close(c.development.e30 - other.development.e30, fx[c.id], `clone ${c.id}'s e30`)
      checked++
    }
    assert.ok(checked > 0, 'some clone aged 30 or more played a friendly')
  },

  'FRI-006'() {
    const day1 = atDay1().world, s = walked()
    const w = s.world
    const changed = new Set<ClubId>()
    const was = unvalued(day1)
    const traded = new Set((w.news ?? []).map((x) => x.cloneId))   // the AI market's renewals, deals and signings
    for (const c of Object.values(unvalued(w))) {
      if (traded.has(c.id)) continue
      if (c.clubId !== null) { if (!isDeepStrictEqual(c, was[c.id])) changed.add(c.clubId); continue }
      assert.deepEqual(c, was[c.id], `clone ${c.id} of no club is unchanged`)
    }
    assert.deepEqual([...changed].sort((a, b) => a - b), Object.keys(w.clubs).map(Number).sort((a, b) => a - b), 'clones of every club changed')
    assert.deepEqual(w.seasonState.trainingInjuries, [])
    assert.equal(seasonPoint(w), seasonPoint(day1))
    for (const ds of w.seasonState.divisions) assert.ok(ds.results.every((x) => x === null), 'every league result is unplayed')
  },

  'FRI-007'() {
    const user = atDay1().world.userClubId!
    const opening = expectedDay(atDay(5)).lineups[user]
    const starter = opening.starters[0]
    const sideOf = (w: World, r: MatchResult) => (friendliesOf(w)![ownIndex(w, 5)].homeId === user ? r.lineups.home : r.lineups.away)

    const s = atDay(5)
    const swapped: Lineup = { ...structuredClone(opening), starters: [...opening.starters].reverse() }
    s.world.clubs[user].lineup = swapped
    s.world.clones[swapped.starters[0]].cards[0] = { yellows: 0, bans: 1 }
    assert.deepEqual(validateLineup(s.world, user, swapped, FRIENDLY), [], 'the stored lineup is valid for the friendly')
    ok(s, PLAY)
    assert.deepEqual(sideOf(s.world, friendliesOf(s.world)![ownIndex(s.world, 5)].result!), swapped, 'the stored lineup plays')

    const t = atDay(5)
    t.world.clubs[user].lineup = structuredClone(opening)
    t.world.clones[starter].injuredFor = 2
    const expected = expectedDay(copyOf(t.world)).lineups[user]
    assert.notDeepEqual(expected, opening)
    ok(t, PLAY)
    assert.deepEqual(sideOf(t.world, friendliesOf(t.world)![ownIndex(t.world, 5)].result!), expected, 'the opening lineup plays')
  },

  'FRI-008'() {
    const drawn = friendliesOf(atDay1().world)!, done = friendliesOf(walked().world)!
    assert.deepEqual([...WM214.days], DAYS)
    for (const k of Object.keys(atDay1().world.clubs).map(Number)) {
      const days = drawn.filter((f) => f.homeId === k || f.awayId === k).map((f) => f.day)
      assert.deepEqual(days, DAYS, `club ${k}'s friendly days`)
    }
    assert.equal(done.length, drawn.length)
    assert.ok(done.every((f) => f.result !== null), 'every friendly has its result at matchday 1')
  },

  'FRI-009'() {
    const s = atDay(5)
    ok(s, PLAY)
    declineBids(s)
    const after = structuredClone(s.world.clones)
    ok(s, ADVANCE)
    for (const c of Object.values(s.world.clones)) if (after[c.id]) assert.equal(c.condition, after[c.id].condition, `clone ${c.id} recovers no more on the friendly day`)
    declineBids(s)
    const day6 = structuredClone(s.world.clones)
    assert.ok(Object.values(day6).some((c) => c.condition < WM79.max), 'some clone is below 100 after the friendlies')
    ok(s, ADVANCE)
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 7 })
    for (const c of Object.values(s.world.clones)) {
      const p = day6[c.id]
      if (p) assert.equal(c.condition, p.condition + recoveryRate(p, s.world.season) * (WM79.max - p.condition), `clone ${c.id} recovers once on day 6`)
    }
  },

  'FRI-010'() {
    const w = walked().world, season = w.season
    const f17 = friendliesOf(w)!.filter((f) => f.day === 17)
    let checked = 0
    for (const f of f17) {
      const r = f.result!
      const whole = [...r.lineups.home.starters, ...r.lineups.away.starters].filter((id) => !r.substitutions.some((x) => x.outId === id) && !r.cards.some((x) => x.cloneId === id && x.kind !== 'yellow') && !r.injuries.some((x) => x.cloneId === id))
      for (const id of whole) {
        const c = w.clones[id]
        if (!c || season - c.birthSeason > 29 || recoveryRate(c, season) < WM79.recovery) continue
        assert.ok(c.condition >= WM79.max - 1, `clone ${id}, aged ${season - c.birthSeason}, starts matchday 1 at ${c.condition}`)
        checked++
      }
    }
    assert.ok(checked > 100, `${checked} clones checked`)
  },

  'FRI-011'() {
    const check = (w: World) => {
      const league = new Map<ClubId, number>()
      w.leagues.forEach((l, i) => { for (const k of l.clubIds) league.set(k, i) })
      const drawn = friendliesOf(w)!
      const pairs = new Set<string>()
      for (const f of drawn) {
        assert.notEqual(league.get(f.homeId), league.get(f.awayId), `${f.homeId} v ${f.awayId} is between two leagues`)
        const k = [f.homeId, f.awayId].sort((a, b) => a - b).join('-')
        assert.ok(!pairs.has(k), `${k} meet once`)
        pairs.add(k)
      }
      for (const k of league.keys()) assert.equal(drawn.filter((f) => f.homeId === k || f.awayId === k).length, 4, `club ${k} plays 4`)
    }
    check(atDay1().world)
    if (!season2) rows['FRI-002']({} as never)
    check(season2!)
  },

  'FRI-012'() {
    const w = atDay1().world, drawn = friendliesOf(w)!
    const clubs = Object.keys(w.clubs).map(Number).sort((a, b) => a - b)
    for (const day of DAYS) {
      const on = drawn.filter((f) => f.day === day).flatMap((f) => [f.homeId, f.awayId]).sort((a, b) => a - b)
      assert.deepEqual(on, clubs, `every club in exactly one friendly on day ${day}`)
    }
  },

  'FRI-013'() {
    const a = atDay1(), b = atDay1()
    delete b.world.seasonState.friendlies
    for (const s of [a, b]) while ((s.world.phase as { day?: number }).day !== 5) { declineBids(s); ok(s, ADVANCE) }
    assert.deepEqual(a.world.news ?? [], b.world.news ?? [], 'the transfer news of days 1 to 4')
    assert.deepEqual(a.world.seasonState.divisions.map((d) => d.positions), b.world.seasonState.divisions.map((d) => d.positions), 'the league positions')
    for (const s of [a, b]) while (s.world.phase.kind === 'summer-window') { declineBids(s); ok(s, ADVANCE) }
    assert.ok(friendliesOf(a.world)!.length === 4 * 80 && friendliesOf(a.world)!.every((f) => f.result !== null), 'the first copy played every club\'s 4 friendlies')
    assert.deepEqual(a.world.seasonState.divisions.map((d) => schedule(d.positions)), b.world.seasonState.divisions.map((d) => schedule(d.positions)), 'the fixtures')
    assert.deepEqual(a.world.seasonState.cups, b.world.seasonState.cups, 'the cups opened at matchday 1')
  },

  'FRI-014'() {
    // WM-33: a friendly day counts for recovery as a matchday does, the clone injured that day included
    const injuredOn = (w: World, day: number) => friendliesOf(w)!.filter((f) => f.day === day).flatMap((f) => f.result!.injuries)
    const s = atDay(5)
    ok(s, PLAY)
    const day5 = injuredOn(s.world, 5)
    assert.ok(day5.some((x) => x.matchdays === 2), 'an injury of 2 matchdays taken on day 5')
    for (const { cloneId, matchdays } of day5) assert.equal(s.world.clones[cloneId].injuredFor, matchdays - WM33.perMatchday, `clone ${cloneId} after day 5`)
    const w = atDay(13).world
    assert.deepEqual(injuredOn(w, 5), day5, 'the same day-5 injuries')
    const again = new Set(injuredOn(w, 9).map((x) => x.cloneId))
    for (const { cloneId, matchdays } of day5) {
      if (again.has(cloneId)) continue   // healed after day 5 and injured again on day 9
      assert.equal(w.clones[cloneId].injuredFor, Math.max(0, matchdays - 2 * WM33.perMatchday), `clone ${cloneId} at day 13`)
    }
    for (const { cloneId } of day5.filter((x) => x.matchdays === 2)) {
      const c = w.clones[cloneId]
      assert.ok(available(w, c.clubId!, FRIENDLY).some((x) => x.id === cloneId), `clone ${cloneId} can play the friendly of day 13`)
    }
  },

  'FRI-016'() {
    const a = atDay(5), b = atDay(5), w = a.world, own = ownIndex(w, 5)
    const index = friendliesOf(w)!.findIndex((f, i) => i !== own && f.day === 5)
    assert.ok(own >= 0 && index >= 0)
    rejected(a, { type: 'watch-friendly', index }, 'own-friendly-first')
    assert.equal(listedWatch(a, index), 'after-own', 'listed after the user\'s friendly')
    ok(a, PLAY)
    assert.equal(listedWatch(a, index), 'open', 'listed open once his is played')
    const day = runQuery(a, { type: 'friendly-result', day: 5 }) as FriendlyResultView
    for (const r of day.results) assert.equal(r.watch, r.index !== own, `the day's results: friendly ${r.index} watchable`)
    rejected(a, { type: 'watch-friendly', index: own }, 'not-watchable')
    const wrote = friendliesOf(a.world)![index].result!
    for (const exitAt of [30, null, 30]) assert.deepEqual(watched(a, index, exitAt), wrote, `watched (exit at ${exitAt ?? 'none'}): the result the day wrote`)
    ok(b, { type: 'open-match' })
    ok(b, { type: 'finish-match' })
    assert.deepEqual(friendliesOf(b.world)![index].result, wrote, 'the day followed writes the same result')
    assert.deepEqual(watched(b, index, 30), wrote, 'watched after the followed friendly')
    ok(a, ADVANCE)
    for (const [i, f] of friendliesOf(a.world)!.entries()) if (f.day === 5) rejected(a, { type: 'watch-friendly', index: i }, 'not-watchable')
    assert.equal(a.watchable, undefined, 'the kept day is dropped with it')
  },

  // the day's friendlies of the user's league open their match report, from the copy of the day FRI-016 plays again
  'FRI-017'() {
    const s = atDay(5)
    friendlyReports(s, () => { declineBids(s); ok(s, ADVANCE) })
  },

  'FRI-015'() {
    const w = walked().world
    const day17 = friendliesOf(w)!.filter((f) => f.day === 17).flatMap((f) => f.result!.injuries)
    assert.ok(day17.some((x) => x.matchdays >= 2), 'an injury of 2 matchdays or more taken on day 17')
    for (const { cloneId, matchdays } of day17) assert.equal(w.clones[cloneId].injuredFor, matchdays - WM33.perMatchday, `clone ${cloneId} at matchday 1`)
    // a clone of an AI club given 6 matchdays out on the morning of day 17 has 5 at matchday 1
    const s = atDay(17), id = Object.values(s.world.clones).find((c) => c.clubId !== null && c.clubId !== s.world.userClubId && c.injuredFor === 0)!.id
    s.world.clones[id].injuredFor = 6
    while (s.world.phase.kind === 'summer-window') { declineBids(s); ok(s, ADVANCE) }
    assert.equal(s.world.clones[id].injuredFor, 5, 'an injury of 6 on day 17 leaves 5 at matchday 1')
  },
}
/** FRI-002's season-2 world at day 1, for FRI-011. */
let season2: World | null = null
