// Executes specs/popularity.tsv against packages/engine (WM-242…WM-244): a clone's popularity 0–255, where it starts,
// how a match and a season end move it, what it does to V*, the wage demand and the signing club. The rows read the 20-club
// fixture career on the synthetic pack; expected values are recomputed here from the rules and the keyed streams.
import assert from 'node:assert/strict'

import { toStars } from '../../packages/contract/src/index.ts'
import { answer, apply as applyHarness } from '../../packages/engine/harness/metrics.ts'
import * as engine from '../../packages/engine/src/index.ts'
import {
  ATTR_INDEX, FIRST_CUP, FRIENDLY, WM96, ageOf, applyCommand, buildDerived, buildPackIndex, careerWorld, cloneZ, clubStrength, createCareer, cupMeans,
  demand, draftScore, enterSummary, friendliesDue, fundamentalValue, nextStep, passDeadline, runQuery, schedule, signingGain, slotValue, startPopularity, stream, teamPhases, weightedHeritage,
  type Clone, type ClubId, type Command, type Derived, type MatchResult, type MatchState, type PackIndex, type Session, type World,
} from '../../packages/engine/src/index.ts'
import { syntheticRuntimePack, testUser } from '../../packages/engine/test/synthetic-pack.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { almanacClubs, official } from './draft.ts'
import { roleFactor } from './finance.ts'

const SEED = 'pop-001'
const synthetic = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
// the engine's new fields and rules, read through the namespace until the engine exports them.
type G247Club = World['clubs'][ClubId] & { popularityRest?: number; popularityDue?: number }
type G247Division = World['seasonState']['divisions'][number] & { popularityStart?: number }
const divisionStartOf = (st: World['seasonState']['divisions'][number]) => (st as G247Division).popularityStart
const added = engine as unknown as {
  matchPopularitySteps?: (sHome: number, sAway: number, homeGoals: number, awayGoals: number, neutral: boolean) => [number, number]
  moveClubPopularity?: (club: { popularity: number; popularityRest?: number }, thousandths: number) => void
}
const restOf = (club: World['clubs'][ClubId]) => (club as G247Club).popularityRest ?? 0
const dueOf = (club: World['clubs'][ClubId]) => (club as G247Club).popularityDue
/** WM-27's odds from two λ: Poisson to 12 goals, shared count 0.12 × min, normalised. */
function oddsOf(sHome: number, sAway: number, neutral: boolean): [number, number] {
  const d = sHome - sAway
  const lh = (neutral ? 1.26 : 1.40) * Math.exp(2.8 * d), la = (neutral ? 1.26 : 1.12) * Math.exp(-2.8 * d)
  const shared = 0.12 * Math.min(lh, la)
  const pois = (l: number) => { const p = [Math.exp(-l)]; for (let k = 1; k <= 12; k++) p[k] = (p[k - 1] * l) / k; return p }
  const x = pois(lh - shared), y = pois(la - shared)
  let H = 0, D = 0, A = 0
  for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { const q = x[i] * y[j]; if (i > j) H += q; else if (i === j) D += q; else A += q }
  const t = H + D + A
  return [3 * (H / t) + D / t, 3 * (A / t) + D / t]
}
/** WM-104: each side's step in thousandths, round(1000 × 0.8 × (points − xp)). */
function stepOf(sHome: number, sAway: number, homeGoals: number, awayGoals: number, neutral: boolean): [number, number] {
  const [xh, xa] = oddsOf(sHome, sAway, neutral)
  const ph = homeGoals > awayGoals ? 3 : homeGoals === awayGoals ? 1 : 0
  const pa = awayGoals > homeGoals ? 3 : homeGoals === awayGoals ? 1 : 0
  return [Math.round(1000 * 0.8 * (ph - xh)), Math.round(1000 * 0.8 * (pa - xa))]
}
/** Whether `club` holds the result of moveClubPopularity's arithmetic on `thousandths` from the pre-match popularity and rest, allowing ±tol in t. */
function movedAsExpected(club: World['clubs'][ClubId], pop: number, rest: number, thousandths: number, tol = 1): boolean {
  const t0 = rest + thousandths
  for (let d = -tol; d <= tol; d++) {
    const t = t0 + d, moved = Math.floor(t / 1000)
    if (club.popularity === clamp(pop + moved, 26, 255) && restOf(club) === t - 1000 * moved) return true
  }
  return false
}
interface Observed { md: number; competition: number; homeId: ClubId; awayId: ClubId; sHome: number; sAway: number; homeGoals: number; awayGoals: number; neutral: boolean; steps: [number, number] }
/** One observed match's step and the strengths it was settled with (WM-104). */
function observe(m: MatchState, md: number): Observed {
  const w = m.ctx.world, k = m.ctx.competition
  const means = k < FIRST_CUP ? w.seasonState.divisions[k].leagueMeans! : cupMeans(w, k)
  const sHome = clubStrength(teamPhases(w, m.ctx.derived, m.ctx.home.lineup), means)
  const sAway = clubStrength(teamPhases(w, m.ctx.derived, m.ctx.away.lineup), means)
  const homeGoals = m.sides[0].goals, awayGoals = m.sides[1].goals
  return {
    md, competition: k, homeId: m.ctx.fixture.homeId, awayId: m.ctx.fixture.awayId, sHome, sAway, homeGoals, awayGoals, neutral: m.ctx.neutral,
    steps: stepOf(sHome, sAway, homeGoals, awayGoals, m.ctx.neutral),
  }
}
const outerMatchday = (w: World): number => {
  assert.equal(w.phase.kind, 'matchday', 'the match observer runs inside a matchday')
  return (w.phase as { next: number }).next
}

function ok(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected`)
}
function career(pack: PackIndex = synthetic): Session {
  const s = createCareer(pack, { seed: SEED, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s))
  ok(s, { type: 'auto-complete-draft' })
  return s
}
/** Plays the career on, the user's choices taken by the harness, until matchday `next` is the next to play. */
function playTo(s: Session, next: number): Session {
  s.harness = { userAi: true }
  for (;;) {
    const phase = s.world.phase
    if (phase.kind === 'matchday' && phase.next === next) break
    const step = nextStep(s, 'season-end')
    applyHarness(s, 'stop' in step ? answer(s) : step)
  }
  delete s.harness
  return s
}
const copy = (s: Session): Session => ({ pack: s.pack, world: structuredClone(s.world), derived: buildDerived(s.world), journal: [], version: 0, exPlayers: s.exPlayers, boardKeepsUser: s.boardKeepsUser })
const reload = (s: Session): Session => {
  const w = JSON.parse(JSON.stringify(s.world)) as World
  return { pack: s.pack, world: w, derived: buildDerived(w), journal: [], version: 0, exPlayers: s.exPlayers, boardKeepsUser: s.boardKeepsUser }
}

// ---------- the rules, recomputed ----------

/** WM-242: the popularity a clone is created with. */
function startOf(w: World, pack: PackIndex, c: Clone): number {
  const stature = pack.dnaById.get(c.dnaId)!.statureScore
  const share = clamp((ageOf(c, w.season) - 15) / 9, 0, 1)
  const z = stream(w.seed, 'popularity', c.id).normal()
  return clamp(Math.round(36 * (stature - 2.5) * share + 12 * z), 0, 255)
}
/** WM-243: the step of one match. */
function matchStep(p: number, rating: number, goals: number, club: number, opponent: number): number {
  const g = rating - 6.1 + goals, w = (club + opponent) / 255
  const delta = Math.round(g > 0 ? (4 * g * w * (255 - p)) / 255 : (4 * g * w * p) / 255)
  return clamp(p + delta, 0, 255)
}
/** WM-242: one gain at the season end. */
const gain = (p: number) => Math.min(255, p + Math.round((16 * (255 - p)) / 255))
/** WM-244: the popularity factor on V* and the wage demand. */
const factor = (p: number) => 0.9 + (0.3 * p) / 255

let fx: { start: Session; md1: Session; before: World } | null = null
function fixture() {
  if (!fx) {
    const start = career()
    const s = copy(start)
    playTo(s, 1)
    const before = structuredClone(s.world)
    playTo(s, 2)
    fx = { start, md1: s, before }
  }
  return fx
}

const won = (index: number, home: boolean): MatchResult => ({
  fixture: index, homeGoals: home ? 1 : 0, awayGoals: home ? 0 : 1, scorers: [], goalMinutes: [], injuries: [], ratings: { home: [], away: [] },
  lineups: { home: { formation: '4-4-2', starters: [] }, away: { formation: '4-4-2', starters: [] } }, substitutions: [], cards: [], added: [0, 0], shootout: false,
})

/** POP-010: the fixture's season 1 results set by hand as POP-003 does, and the clubs' popularity and rest set by hand. */
function pop010SetUp(s: Session): { ids: ClubId[]; before: World['clubs'] } {
  const w = s.world
  const ids = [...w.divisions[0].clubIds].sort((a, b) => a - b)
  const place = new Map(ids.map((k, i) => [k, i]))
  const st = w.seasonState.divisions[0]
  st.results = schedule(st.positions).map((f) => won(f.index, place.get(f.homeId)! < place.get(f.awayId)!))
  w.clubs[ids[0]].popularity = 250
  ;(w.clubs[ids[0]] as G247Club).popularityRest = 0
  w.clubs[ids[1]].popularity = 26
  ;(w.clubs[ids[1]] as G247Club).popularityRest = 400
  w.clubs[ids[19]].popularity = 255
  for (const k of ids.slice(2, 19)) w.clubs[k].popularity += 4
  return { ids, before: structuredClone(w.clubs) }
}
/** POP-010: the fixture's post-trophy popularity and rest of each club, from `before` (no cups). */
function pop010TrophySteps(before: World['clubs'], ids: readonly ClubId[]): Map<ClubId, { popularity: number; rest: number }> {
  const steps = new Map<ClubId, number>([[ids[0], 10], [ids[1], 5], [ids[2], 5]])
  const out = new Map<ClubId, { popularity: number; rest: number }>()
  for (const k of ids) {
    const b = before[k]
    const t = restOf(b) + Math.round(1000 * (steps.get(k) ?? 0))
    const moved = Math.floor(t / 1000)
    out.set(k, { popularity: clamp(b.popularity + moved, 26, 255), rest: t - 1000 * moved })
  }
  return out
}
/** continue, then the AI's youth pick on each of the user's turns, to summer-window day 1 of the next season. */
function toNextSummer(s: Session): void {
  ok(s, { type: 'continue' })
  while (s.world.phase.kind === 'season-end') ok(s, { type: 'auto-draft-youth' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
}

const AGE_MULT: Record<number, number> = { 28: 0.9, 29: 0.8, 30: 0.65, 31: 0.5, 32: 0.4, 33: 0.3 }
/** WM-106 before the popularity factor, unclamped. */
function rawValue(w: World, d: Derived, c: Clone): number {
  const age = ageOf(c, w.season)
  const mult = age <= 27 ? 1 : age >= 34 ? 0.2 : AGE_MULT[age]
  const r = ((c.seasonStats.ratingHalves + c.lastSeason.ratingHalves) / 2 + 6.1 * 10) / (c.seasonStats.starts + c.lastSeason.starts + 10)
  const form = Math.min(1.15, Math.max(0.85, 1 + 0.15 * (r - 6.1)))
  const left = c.contract ? c.contract.untilSeason - w.season + 1 : 3
  const contract = left <= 1 ? 0.7 : left === 2 ? 0.85 : 1
  return 4000 * (draftScore(w, d, c.id) / 150) ** 7.25 * roleFactor(c.mainPosition) * mult * form * contract
}
function demandOf(w: World, d: Derived, c: Clone): number {
  const z = cloneZ(c.potential[ATTR_INDEX.ambition], WM96.ambMean, WM96.ambSd)
  const free = c.clubId === null ? Math.max(WM96.freeFloor, 1 - WM96.freePer * c.freeSeasons) : 1
  const old = Math.max(0.3, 1 - 0.05 * Math.max(0, ageOf(c, w.season) - 31))   // WM-96: a veteran's
  const fair = Math.max(100, 625 * roleFactor(c.mainPosition) * (slotValue(d, c.id, c.mainPosition) / 150) ** 7) / 38
  return Math.round(Math.max(3, fair * Math.min(1.25, Math.max(0.8, 1 + 0.15 * z)) * free * old * factor(c.popularity)))
}

export const rows: RowExecutors = {
  'POP-001'() {
    const { start } = fixture(), w = start.world
    let academy = 0
    for (const c of Object.values(w.clones)) {
      assert.ok(Number.isInteger(c.popularity) && c.popularity >= 0 && c.popularity <= 255, `clone ${c.id}`)
      assert.equal(c.popularity, startOf(w, start.pack, c), `clone ${c.id}`)
      if (ageOf(c, w.season) <= 15) {
        academy++
        assert.equal(c.popularity, Math.max(0, Math.round(12 * stream(w.seed, 'popularity', c.id).normal())), `academy clone ${c.id}`)
      }
    }
    assert.ok(academy > 0, 'the fixture holds academy clones')
  },
  'POP-002'() {
    const { md1, before } = fixture(), w = md1.world
    const results = w.seasonState.divisions[0].results.filter((r): r is MatchResult => r !== null)
    assert.equal(results.length, 10)
    const opponent = new Map<ClubId, ClubId>()
    const fixtures = schedule(w.seasonState.divisions[0].positions)
    for (const r of results) {
      const f = fixtures.find((x) => x.index === r.fixture)!
      opponent.set(f.homeId, f.awayId)
      opponent.set(f.awayId, f.homeId)
    }
    let played = 0, moved = 0
    for (const c of Object.values(w.clones)) {
      const b = before.clones[c.id]
      if (!b || c.lastRatings.length === b.lastRatings.length && c.lastRatings.every((x, i) => x === b.lastRatings[i])) {
        if (b) assert.equal(c.popularity, b.popularity, `clone ${c.id} did not play`)
        continue
      }
      played++
      const goals = c.seasonStats.goals - b.seasonStats.goals
      const club = c.clubId!, opp = opponent.get(club)!
      const expected = matchStep(b.popularity, c.lastRatings.at(-1)!, goals, before.clubs[club].popularity, before.clubs[opp].popularity)   // the clubs as they stand before the matchday's close (WM-104)
      assert.equal(c.popularity, expected, `clone ${c.id}`)
      if (expected !== b.popularity) moved++
    }
    assert.ok(played >= 220, `${played} clones played`)
    assert.ok(moved > 0, 'a match moves popularity')
  },
  'POP-003'() {
    const s = copy(fixture().start), w = s.world
    const ids = w.divisions[0].clubIds
    const place = new Map([...ids].sort((a, b) => a - b).map((k, i) => [k, i]))
    const st = w.seasonState.divisions[0]
    st.results = schedule(st.positions).map((f) => won(f.index, place.get(f.homeId)! < place.get(f.awayId)!))
    const at = (k: ClubId) => Object.values(w.clones).filter((c) => c.clubId === k && !c.contract?.academy).sort((a, b) => a.id - b.id)
    const champion = [...ids].sort((a, b) => a - b)[0], last = [...ids].sort((a, b) => b - a)[0]
    const [a, b2] = at(champion), [c3, d4] = at(last), free = Object.values(w.clones).find((c) => c.clubId === null && ageOf(c, w.season) >= 16)!
    const e5 = at(champion)[2]
    const set: [Clone, number, number][] = [[a, 38, 30], [b2, 10, 2], [c3, 38, 30], [d4, 0, 0], [free, 0, 0], [e5, 25, 29]]
    for (const [c, starts, goals] of set) { c.seasonStats.starts = starts; c.seasonStats.goals = goals }
    const pre = structuredClone(w)
    w.phase = { kind: 'season-end', stage: { name: 'summary' } }
    enterSummary(s)
    const top = Math.max(...Object.values(pre.clones).filter((c) => c.clubId !== null).map((c) => c.seasonStats.goals))
    assert.equal(top, 30)
    for (const c of Object.values(w.clones)) {
      const p0 = pre.clones[c.id].popularity
      let p = p0
      const trophies = c.trophies.filter((t) => t.season === w.season).length
      for (let k = 0; k < trophies; k++) p = gain(p)
      const st0 = pre.clones[c.id].seasonStats
      if (c.clubId !== null && st0.goals === top) p = gain(p)
      const base = c.clubId === null ? 0 : Math.round(0.5 * w.clubs[c.clubId].popularity * Math.min(1, st0.starts / 19))
      if (p > base) p -= Math.round(0.2 * (p - base))
      assert.equal(c.popularity, p, `clone ${c.id}`)
    }
    assert.ok(w.clones[a.id].popularity !== pre.clones[a.id].popularity, 'the champion\'s top scorer moves')
  },
  'POP-004'() {
    const s = copy(fixture().start), w = s.world, d = s.derived
    const c = Object.values(w.clones).filter((x) => x.clubId !== null && !x.contract?.academy).sort((x, y) => x.id - y.id)[0]
    for (const p of [0, 128, 255]) {
      c.popularity = p
      const v = fundamentalValue(w, d, c.id)
      assert.ok(Math.abs(v - Math.min(99900, Math.max(80, rawValue(w, d, c) * factor(p)))) < 1e-6, `V* at ${p}`)
      assert.equal(demand(w, d, c.id).wageK, demandOf(w, d, c), `demand at ${p}`)
    }
    c.popularity = 0
    const low = demand(w, d, c.id).wageK
    c.popularity = 255
    assert.ok(demand(w, d, c.id).wageK > low, 'a popular clone asks more')
  },
  'POP-005'() {
    const s = copy(fixture().start), w = s.world
    const user = w.userClubId!
    const frees = Object.values(w.clones).filter((c) => c.clubId === null && ageOf(c, w.season) >= 16).sort((a, b) => a.id - b.id)
    assert.ok(frees.length >= 2)
    const p = w.clubs[user].popularity
    frees[0].popularity = 250
    signingGain(w, frees[0], user)
    assert.equal(w.clubs[user].popularity, Math.min(255, p + Math.round(0.05 * Math.max(0, 250 - p))))
    const p2 = w.clubs[user].popularity
    frees[1].popularity = 0
    signingGain(w, frees[1], user)
    assert.equal(w.clubs[user].popularity, p2)
  },
  'POP-006'() {
    const { md1 } = fixture()
    const a = reload(md1), live = copy(md1)
    for (const c of Object.values(md1.world.clones)) assert.equal(a.world.clones[c.id].popularity, c.popularity)
    playTo(a, 3)
    playTo(live, 3)
    for (const c of Object.values(live.world.clones)) assert.equal(a.world.clones[c.id].popularity, c.popularity, `clone ${c.id}`)
    const c = Object.values(live.world.clones).find((x) => x.clubId !== null && x.popularity > 0)!
    const card = runQuery(live, { type: 'clone', cloneId: c.id }) as unknown as { popularity: number; row: Record<string, unknown> }
    assert.equal(card.popularity, toStars(c.popularity))
    assert.equal('popularity' in card.row, false)
  },
  'POP-007'() {
    // WM-104: a league match's step, held in popularityDue until its matchday closes, then applied once to the club's popularity and rest.
    const s = career()
    let currentMd = 1
    let preClubs = structuredClone(s.world.clubs)
    const played = new Set<ClubId>(), dueWant = new Map<ClubId, number>(), records: Observed[] = []
    const observer = (m: MatchState) => {
      assert.ok(m.ctx.competition < FIRST_CUP, 'POP-007 observes league matches')
      assert.equal(outerMatchday(m.ctx.world), currentMd)
      for (const k of played) {
        assert.ok(Math.abs((dueOf(m.ctx.world.clubs[k]) ?? 0) - (dueWant.get(k) ?? 0)) <= 1, `club ${k} popularityDue mid-matchday`)
        assert.equal(m.ctx.world.clubs[k].popularity, preClubs[k].popularity, `club ${k} popularity mid-matchday`)
        assert.equal(restOf(m.ctx.world.clubs[k]), restOf(preClubs[k]), `club ${k} rest mid-matchday`)
      }
      const o = observe(m, currentMd)
      for (const k of [o.homeId, o.awayId]) if (!played.has(k)) assert.equal(dueOf(m.ctx.world.clubs[k]) ?? 0, 0, `club ${k} holds no due before its match`)
      records.push(o)
      for (const [k, step] of [[o.homeId, o.steps[0]], [o.awayId, o.steps[1]]] as const) {
        dueWant.set(k, (dueWant.get(k) ?? 0) + step)
        played.add(k)
      }
    }
    s.harness = { userAi: true, observer }
    for (const md of [1, 2]) {
      for (;;) {
        const phase = s.world.phase
        if (phase.kind === 'matchday' && phase.next === md) break
        const step = nextStep(s, 'season-end')
        if ('stop' in step && step.stop !== 'decision') throw new Error(`unexpected stop ${step.stop}`)
        if ('stop' in step && passDeadline(s)) continue
        applyHarness(s, 'stop' in step ? answer(s) : step)
      }
      currentMd = md
      preClubs = structuredClone(s.world.clubs)
      played.clear(); dueWant.clear(); records.length = 0
      for (;;) {
        const phase = s.world.phase
        if (phase.kind === 'matchday' && phase.next === md + 1) break
        const step = nextStep(s, { matchday: md + 1 })
        if ('stop' in step && step.stop !== 'decision') throw new Error(`unexpected stop ${step.stop}`)
        if ('stop' in step && passDeadline(s)) continue
        applyHarness(s, 'stop' in step ? answer(s) : step)
      }
      assert.equal(records.length, 10, `matchday ${md}: 10 league matches observed`)
      for (const k of Object.keys(s.world.clubs).map(Number) as ClubId[]) {
        assert.ok(dueOf(s.world.clubs[k]) === undefined || dueOf(s.world.clubs[k]) === 0, `club ${k} holds no popularityDue after matchday ${md}`)
        const own = records.filter((r) => r.homeId === k || r.awayId === k)
        assert.equal(own.length, 1, `club ${k} played one league match on matchday ${md}`)
        const step = own[0].homeId === k ? own[0].steps[0] : own[0].steps[1]
        assert.ok(movedAsExpected(s.world.clubs[k], preClubs[k].popularity, restOf(preClubs[k]), step), `club ${k} popularity after matchday ${md}`)
      }
    }
  },
  'POP-008'() {
    // WM-104: the step of a match and moveClubPopularity, exactly.
    assert.equal(typeof added.matchPopularitySteps, 'function', 'matchPopularitySteps is exported')
    assert.equal(typeof added.moveClubPopularity, 'function', 'moveClubPopularity is exported')
    const steps = added.matchPopularitySteps!
    assert.deepEqual(steps(0, 0.2, 1, 0, false), [1906, -1734], 'a home win by a side 0.2 weaker')
    assert.deepEqual(steps(0.2, 0, 1, 0, false), [410, -289], 'a home win by a side 0.2 stronger')
    assert.deepEqual(steps(0, 0, 1, 1, false), [-453, -120], 'a draw at equal strength')
    assert.deepEqual(steps(0, 0, 1, 0, true), [1316, -1084], 'a neutral win at equal strength')
    assert.deepEqual(steps(0, 0, 1, 1, true), [-284, -284], 'a neutral tie settled on penalties is a draw')
    const move = added.moveClubPopularity!
    const high = { popularity: 255, popularityRest: 900 }
    move(high, 1906)
    assert.deepEqual(high, { popularity: 255, popularityRest: 806 }, 'the club at 255 with rest 900')
    const low = { popularity: 26, popularityRest: 100 }
    move(low, -1734)
    assert.deepEqual(low, { popularity: 26, popularityRest: 366 }, 'the club at 26 with rest 100')
  },
  'POP-009'() {
    // WM-104, WM-131: league and cup matches of a matchday sum into one move at its close; a friendly moves nothing.
    const pack = official()
    const userClubId = [...careerWorld(pack, 'pop-009').leagues[0].clubIds].sort((a, b) => pack.clubById.get(b)!.heritage - pack.clubById.get(a)!.heritage || a - b)[0]
    const s = createCareer(pack, { seed: 'pop-009', league: 0, userClubId, clubs: almanacClubs(), ...testUser(pack) })
    assert.ok(!('error' in s))
    ok(s, { type: 'auto-complete-draft' })
    const w = s.world
    let currentMd = 0
    let preClubs = structuredClone(w.clubs)
    const played = new Set<ClubId>(), dueWant = new Map<ClubId, number>(), dueTol = new Map<ClubId, number>(), records: Observed[] = [], cupDates = new Set<number>()
    const observer = (m: MatchState) => {
      assert.notEqual(m.ctx.competition, FRIENDLY, 'a friendly has no observer')
      assert.equal(outerMatchday(m.ctx.world), currentMd)
      for (const k of Object.keys(m.ctx.world.clubs).map(Number) as ClubId[]) {
        if (played.has(k)) {
          assert.ok(Math.abs((dueOf(m.ctx.world.clubs[k]) ?? 0) - (dueWant.get(k) ?? 0)) <= Math.max(1, dueTol.get(k) ?? 1), `club ${k} popularityDue mid-matchday`)
          assert.equal(m.ctx.world.clubs[k].popularity, preClubs[k].popularity, `club ${k} popularity mid-matchday`)
          assert.equal(restOf(m.ctx.world.clubs[k]), restOf(preClubs[k]), `club ${k} rest mid-matchday`)
        } else assert.equal(dueOf(m.ctx.world.clubs[k]) ?? 0, 0, `club ${k} holds no due before its match`)
      }
      const o = observe(m, currentMd)
      records.push(o)
      if (m.ctx.competition >= FIRST_CUP && m.ctx.competition < FRIENDLY) cupDates.add(m.ctx.fixture.matchday)
      for (const [k, step] of [[o.homeId, o.steps[0]], [o.awayId, o.steps[1]]] as const) {
        dueWant.set(k, (dueWant.get(k) ?? 0) + step)
        dueTol.set(k, (dueTol.get(k) ?? 0) + 1)
        played.add(k)
      }
    }
    s.harness = { userAi: true, observer }
    let sawFriendly = false
    for (;;) {
      const step = nextStep(s, 'season-end')
      if ('stop' in step && step.stop !== 'decision') throw new Error(`unexpected stop ${step.stop}`)
      if ('stop' in step && passDeadline(s)) continue
      const cmd = 'stop' in step ? answer(s) : step
      if (cmd.type === 'play-matchday') {
        currentMd = outerMatchday(s.world)
        preClubs = structuredClone(s.world.clubs)
        played.clear(); dueWant.clear(); dueTol.clear(); records.length = 0
        applyHarness(s, cmd)
        assert.ok(records.length >= 80, `matchday ${currentMd}: every division's matches observed`)
        for (const k of Object.keys(s.world.clubs).map(Number) as ClubId[]) {
          assert.ok(dueOf(s.world.clubs[k]) === undefined || dueOf(s.world.clubs[k]) === 0, `club ${k} holds no popularityDue after matchday ${currentMd}`)
          const own = records.filter((r) => r.homeId === k || r.awayId === k)
          assert.ok(own.length >= 1, `club ${k} played on matchday ${currentMd}`)
          const sum = own.reduce((t, r) => t + (r.homeId === k ? r.steps[0] : r.steps[1]), 0)
          assert.ok(movedAsExpected(s.world.clubs[k], preClubs[k].popularity, restOf(preClubs[k]), sum, Math.max(1, own.length)), `club ${k} popularity after matchday ${currentMd}`)
        }
        if (cupDates.size >= 2) break
      } else if (cmd.type === 'advance-window-day') {
        if (friendliesDue(s.world)) {
          const probe = copy(s), before = structuredClone(probe.world.clubs)
          engine.endSummerDay(probe)
          for (const k of Object.keys(probe.world.clubs).map(Number) as ClubId[]) {
            assert.equal(probe.world.clubs[k].popularity, before[k].popularity, `a friendly moves club ${k}'s popularity`)
            assert.equal(restOf(probe.world.clubs[k]), restOf(before[k]), `a friendly moves club ${k}'s rest`)
            assert.ok(dueOf(probe.world.clubs[k]) === undefined || dueOf(probe.world.clubs[k]) === 0, `a friendly gives club ${k} a due`)
          }
          sawFriendly = true
        }
        applyHarness(s, cmd)
        for (const k of Object.keys(s.world.clubs).map(Number) as ClubId[]) {
          assert.ok(dueOf(s.world.clubs[k]) === undefined || dueOf(s.world.clubs[k]) === 0, `a window day gives club ${k} a due`)
        }
      } else applyHarness(s, cmd)
    }
    assert.ok(sawFriendly, 'the summer window played friendlies')
    assert.ok(cupDates.size >= 2, 'the career reached its second cup date')
  },
  'POP-010'() {
    // WM-104: the re-centre of each division's popularity on entering the summary, m₀ held by the season state.
    const s = copy(fixture().start), w = s.world
    const ids = [...w.divisions[0].clubIds].sort((a, b) => a - b)
    const meanP0 = ids.reduce((t, k) => t + startPopularity(weightedHeritage(w.clubs[k].heritage, w.heritagePct)), 0) / ids.length
    const st0 = w.seasonState.divisions[0]
    assert.equal(typeof divisionStartOf(st0), 'number', 'division 0: popularityStart is a number')
    const m0 = divisionStartOf(st0)!
    assert.ok(Math.abs(m0 - meanP0) < 1e-9, `division 0: popularityStart is the mean P₀ (${m0} vs ${meanP0})`)
    assert.ok(Math.abs(m0 - 162.35) < 1e-9, `division 0: popularityStart is 162.35 (${m0})`)
    const { before } = pop010SetUp(s)
    w.phase = { kind: 'season-end', stage: { name: 'summary' } }
    enterSummary(s)
    const p1s = pop010TrophySteps(before, ids)
    const m = ids.reduce((t, k) => t + p1s.get(k)!.popularity, 0) / ids.length
    const sh = Math.round(m0 - m)
    assert.equal(sh, -6, 'division 0: the re-centre shift')
    for (const k of ids) {
      const e = p1s.get(k)!
      assert.equal(w.clubs[k].popularity, clamp(e.popularity + sh, 26, 255), `club ${k}: popularity after the re-centre`)
      assert.equal(restOf(w.clubs[k]), e.rest, `club ${k}: rest after the re-centre`)
    }
    assert.equal(w.clubs[ids[0]].popularity, 249, 'the 1st ends at 249')
    assert.equal(restOf(w.clubs[ids[0]]), 0, 'the 1st keeps a rest of 0')
    assert.equal(w.clubs[ids[1]].popularity, 26, 'the 2nd ends at 26, its 31 − 6 held at the floor')
    assert.equal(restOf(w.clubs[ids[1]]), 400, 'the 2nd keeps a rest of 400')
    assert.equal(w.clubs[ids[2]].popularity, before[ids[2]].popularity - 1, 'the 3rd ends one under its popularity before the summary')
    assert.equal(w.clubs[ids[19]].popularity, 249, 'the 20th ends at 249')
    const record = w.history.seasons[w.history.seasons.length - 1]
    for (const k of ids) {
      const r = record.finances.find((x) => x.clubId === k)!
      assert.equal(r.popularity, clamp(p1s.get(k)!.popularity + sh, 26, 255), `club ${k}: the record's popularity after the re-centre`)
      assert.equal(r.popularity, w.clubs[k].popularity, `club ${k}: the record's popularity is the club's`)
    }
    // a season drawn with no m₀ skips the re-centre: the trophy steps alone
    const sNo = copy(fixture().start), wNo = sNo.world
    pop010SetUp(sNo)
    delete (wNo.seasonState.divisions[0] as G247Division).popularityStart
    wNo.phase = { kind: 'season-end', stage: { name: 'summary' } }
    enterSummary(sNo)
    for (const k of ids) {
      const e = p1s.get(k)!
      assert.equal(wNo.clubs[k].popularity, e.popularity, `club ${k}: popularity without m₀`)
      assert.equal(restOf(wNo.clubs[k]), e.rest, `club ${k}: rest without m₀`)
    }
    // the rollover draws the next season's m₀ from the clubs then in the division
    toNextSummer(s)
    const nextSt = s.world.seasonState.divisions[0]
    assert.equal(typeof divisionStartOf(nextSt), 'number', 'division 0 next season: popularityStart is a number')
    const nextIds = s.world.divisions[0].clubIds
    const nextMean = nextIds.reduce((t, k) => t + s.world.clubs[k].popularity, 0) / nextIds.length
    assert.ok(Math.abs(divisionStartOf(nextSt)! - nextMean) < 1e-9, `division 0 next season: popularityStart is the mean of the division's clubs (${divisionStartOf(nextSt)} vs ${nextMean})`)
    // the four-league world at New Career holds each division's mean P₀
    const pack = official()
    const userClubId = [...careerWorld(pack, 'pop-009').leagues[0].clubIds].sort((a, b) => pack.clubById.get(b)!.heritage - pack.clubById.get(a)!.heritage || a - b)[0]
    const four = createCareer(pack, { seed: 'pop-009', league: 0, userClubId, clubs: almanacClubs(), ...testUser(pack) })
    assert.ok(!('error' in four))
    ok(four, { type: 'auto-complete-draft' })
    assert.equal(four.world.divisions.length, 8, 'the four-league world has 8 divisions')
    for (let d = 0; d < four.world.divisions.length; d++) {
      const st: World['seasonState']['divisions'][number] = four.world.seasonState.divisions[d]
      assert.equal(typeof divisionStartOf(st), 'number', `division ${d}: popularityStart is a number`)
      const clubIds = four.world.divisions[d].clubIds
      const mean = clubIds.reduce((t, k) => t + startPopularity(weightedHeritage(four.world.clubs[k].heritage, four.world.heritagePct)), 0) / clubIds.length
      assert.ok(Math.abs(divisionStartOf(st)! - mean) < 1e-9, `division ${d}: popularityStart is the mean P₀ (${divisionStartOf(st)} vs ${mean})`)
    }
  },
}
