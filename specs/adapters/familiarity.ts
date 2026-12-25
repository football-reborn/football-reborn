// Executes specs/familiarity.tsv against packages/engine (WM-254: each club's familiarity with each formation). The
// expected values are recomputed here from the rows' numbers (5 and 4 a match, the fall's draw, 38 the least value, 77/102/128 at
// New Career, 0.9 of the part above 38 a rollover, 1/25 a newcomer read with the floor, F = 0.006 in the live factor, 2 × F in the
// choice), never read back from the engine, which only stores the values on each club. The rows read a four-league career on the
// official pack (the friendlies need two leagues or more, WM-214), its summer and first three matchdays played as the harness plays
// them, and COA-006's 30 rollovers.
import assert from 'node:assert/strict'

import { answer, apply as applyHarness } from '../../packages/engine/harness/metrics.ts'
import {
  FORMATION_IDS, applyCommand, autoLineup, bestLineup, careerWorld, clubStrength, coachTerm, createCareer, createWorld, decodeWorld,
  encodeWorld, formationLineups, friendliesDue, managersOf, matchKey, nextStep, openSession, openingLineups, ruleOf, runQuery, setClub, signClone, stream, styleTerm, teamPhases, validateLineup, validateWorld, worldHash,
  type ClubId, type CloneId, type Command, type FormationId, type Lineup, type MatchState, type PackIndex, type Session, type World,
} from '../../packages/engine/src/index.ts'
import { testUser } from '../../packages/engine/test/synthetic-pack.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { rollovers } from './coaches.ts'
import { almanacClubs, official } from './draft.ts'

const SEED = 'fam'
const LEAST = 38, START = 77, OTHER = 102, PREFERRED = 128, KNOWN = 5, UNKNOWN = 4, MAX = 255, FALL = 0.9, NEWCOMER = 25, F = 0.006, CHOICE = 2
const FRIENDLY = 14, FRIENDLIES = 4   // WM-214
const FIRST_CUP = 8                    // runtime-design §19.1: divisions 0–7, then the cups
const LAST = 4                         // season1() stops before this matchday

type Fam = Record<string, number>

// ---------- reading the world ----------

const clubIds = (w: World): ClubId[] => (Object.keys(w.clubs).map(Number) as ClubId[]).sort((a, b) => a - b)
/** A club's familiarity as stored, {} when it holds none (as in a save made before WM-254). */
const famOf = (w: World, k: ClubId): Fam => ({ ...((w.clubs[k] as { familiarity?: Fam }).familiarity ?? {}) })
const famAll = (w: World): Map<ClubId, Fam> => new Map(clubIds(w).map((k) => [k, famOf(w, k)]))
const setFam = (w: World, k: ClubId, fam: Fam) => { (w.clubs[k] as { familiarity?: Fam }).familiarity = { ...fam } }
/** WM-254's read value of a formation: its stored value, 38 when it does not store it. */
const readOf = (fam: Fam, f: string): number => Math.max(LEAST, fam[f] ?? LEAST)
/** WM-254's New Career values under a manager knowing `formations`, his preferred first; every other formation at 77. */
const startOf = (formations: readonly FormationId[] | null): Fam => {
  const out: Fam = Object.fromEntries(FORMATION_IDS.map((f) => [f, START]))
  const list = formations ?? []
  list.forEach((f, i) => { out[f] = i === 0 ? PREFERRED : OTHER })
  return out
}
/** A map with its formations at 38 or under left out, as the world stores it. */
const stored = (fam: Fam): Fam => Object.fromEntries(Object.entries(fam).filter(([, v]) => v > LEAST))
const sorted = (fam: Fam): Fam => Object.fromEntries(Object.entries(stored(fam)).sort(([a], [b]) => a.localeCompare(b)))
const sameFam = (got: Fam, want: Fam, what: string) => assert.deepEqual(sorted(got), sorted(want), what)

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}

// ---------- the fixture career ----------

let fx: { pack: PackIndex; world: World } | null = null
/** The four-league career on the official pack after auto-complete-draft, the user's club league 0's first by heritage under the test coach. */
function fixture(): { pack: PackIndex; world: World } {
  if (!fx) {
    const pack = official()
    const heritage = (k: ClubId) => pack.clubById.get(k)!.heritage
    const userClubId = [...careerWorld(pack, SEED).leagues[0].clubIds].sort((a, b) => heritage(b) - heritage(a) || a - b)[0]
    const s = createCareer(pack, { seed: SEED, league: 0, userClubId, clubs: almanacClubs(), ...testUser(pack) })
    assert.ok(!('error' in s), JSON.stringify(s))
    ok(s, { type: 'auto-complete-draft' })
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
    fx = { pack, world: s.world }
  }
  return fx
}
const sessionOf = (pack: PackIndex, w: World): Session => ({ ...openSession(pack, structuredClone(w)), boardKeepsUser: true })

interface Played { k: ClubId; f: FormationId; season: number; key: number; competition: number; gain: number; ai: boolean; knows: boolean }
interface Step {
  phase: World['phase']               // before the step
  before: Map<ClubId, Fam>
  after: Map<ClubId, Fam>
  matches: Played[]                   // in the order the observer saw them
  joined: Map<ClubId, ClubId[]>       // each club that signed a clone from another club in the step, and the clubs he came from
}

/** Season 1 of the fixture career as the harness plays it, from summer-window day 1 to matchday 4, every step recorded; and the world at matchday 1. */
let run: { steps: Step[]; md1: World; pack: PackIndex } | null = null
function season1(): { steps: Step[]; md1: World; pack: PackIndex } {
  if (!run) {
    const { pack, world } = fixture()
    const s = sessionOf(pack, world)
    let seen: Played[] = []
    const observe = (m: MatchState) => {
      const managers = managersOf(m.ctx.world, pack)
      for (const [side, k] of [[m.ctx.home, m.ctx.fixture.homeId], [m.ctx.away, m.ctx.fixture.awayId]] as const) {
        const f = side.lineup.formation, knows = managers(k)?.formations.includes(f) ?? false
        seen.push({
          k, f, season: m.ctx.season, key: matchKey(m.ctx.competition, m.ctx.fixture.index), competition: m.ctx.competition,
          gain: knows ? KNOWN : UNKNOWN, ai: k !== m.ctx.world.userClubId, knows,
        })
      }
    }
    s.harness = { userAi: true, observer: observe }
    const steps: Step[] = []
    let md1: World | null = null
    while (!(s.world.phase.kind === 'matchday' && s.world.phase.next === LAST)) {
      const phase = structuredClone(s.world.phase), before = famAll(s.world)
      const clubOf = new Map(Object.values(s.world.clones).map((c) => [c.id, c.clubId]))
      if (!md1 && phase.kind === 'matchday' && phase.next === 1) md1 = structuredClone(s.world)
      seen = []
      // the summer friendlies go to no observer (WM-163's matches are the season's): each club's friendly lineup is read before the
      // step as friendlyMatches reads it, the opening lineups on FRIENDLY with the user's stored one when valid
      const due = friendliesDue(s.world) ? dueFriendlies(s) : []
      const step = nextStep(s, 'season-end')
      applyHarness(s, 'stop' in step ? answer(s) : step)
      for (const p of due) if (s.world.seasonState.friendlies![p.index].result !== null) seen.push(...p.sides)
      const joined = new Map<ClubId, ClubId[]>()
      const joins = (k: ClubId, was: ClubId) => { joined.set(k, [...(joined.get(k) ?? []), was]) }
      for (const c of Object.values(s.world.clones)) {
        const was = clubOf.get(c.id as CloneId)
        if (was === undefined || was === null || c.clubId === null || c.clubId === was) continue
        // a clone may be bought and lent on the same day: he joins his buyer from his old club, then the borrower from his buyer
        const owner = c.loan?.ownerId ?? was
        if (owner !== was && owner !== c.clubId) { joins(owner, was); joins(c.clubId, owner) } else joins(c.clubId, was)
      }
      steps.push({ phase, before, after: famAll(s.world), matches: seen, joined })
    }
    delete s.harness
    assert.ok(md1, 'the season reaches matchday 1')
    run = { steps, md1, pack }
  }
  return run
}

/** Today's friendlies not yet played, each with its two sides as the step would field them (WM-215, WM-218). */
function dueFriendlies(s: Session): { index: number; sides: Played[] }[] {
  const w = s.world, day = w.phase.kind === 'summer-window' ? w.phase.day : -1, user = w.userClubId
  const managers = managersOf(w, s.pack)
  const { lineups } = openingLineups(w, s.derived, w.leagues.flatMap((l) => l.clubIds), FRIENDLY, managers)
  const stored = user === null ? null : w.clubs[user].lineup
  if (user !== null && stored && validateLineup(w, user, stored, FRIENDLY, ruleOf(s)).length === 0) lineups[user] = stored
  return (w.seasonState.friendlies ?? []).flatMap((f, index) => f.day !== day || f.result !== null ? [] : [{
    index,
    sides: [f.homeId, f.awayId].map((k): Played => {
      const fm = lineups[k].formation, knows = managers(k)?.formations.includes(fm) ?? false
      return {
        k, f: fm, season: w.season, key: matchKey(FRIENDLY, index), competition: FRIENDLY,
        gain: knows ? KNOWN : UNKNOWN, ai: k !== user, knows,
      }
    }),
  }])
}

/** `before` with each of `k`'s matches of the step applied in order, as WM-254 grows it. */
function grown(before: Fam, matches: readonly Played[], seed: string): Fam {
  const v = { ...before }
  for (const p of matches) {
    for (const f of Object.keys(v)) {
      if (f === p.f) continue
      const value = v[f]!
      if (value <= LEAST) continue
      if (stream(seed, 'familiarity', p.season, p.key, p.k, f).next() < (value - LEAST) / (MAX - LEAST)) {
        if (value - 1 > LEAST) v[f] = value - 1
        else delete v[f]
      }
    }
    v[p.f] = Math.min(MAX, readOf(v, p.f) + p.gain)
  }
  return stored(v)
}

/** WM-254's newcomer: each of the buyer's values, over every formation either club stores, 1/25 of the way to the seller's, rounded. */
function joinOf(buyer: Fam, seller: Fam): Fam {
  const out: Fam = {}
  for (const f of new Set([...Object.keys(buyer), ...Object.keys(seller)])) {
    const old = readOf(buyer, f), from = readOf(seller, f)
    out[f] = Math.round(old + (from - old) / NEWCOMER)
  }
  return stored(out)
}

/** The fixture at matchday 1 as a session of its own. */
const atMatchday1 = (): Session => sessionOf(season1().pack, season1().md1)

/**
 * The session's next matchday played as the harness plays it, the decisions before it answered (the user's lineup among them); with
 * `userAi` false the user's club fields its stored lineup.
 */
function playMatchday(s: Session, userAi = true): MatchState[] {
  const seen: MatchState[] = []
  s.harness = { ...(userAi ? { userAi: true } : {}), observer: (m) => { seen.push(m) } }
  const next = () => (s.world.phase.kind === 'matchday' ? s.world.phase.next : -1)
  const md = next()
  for (let n = 0; n < 30 && next() === md; n++) {
    const step = nextStep(s, 'season-end')
    applyHarness(s, 'stop' in step ? answer(s) : step)
  }
  delete s.harness
  assert.notEqual(next(), md, `matchday ${md} is played`)
  return seen
}

export const rows: RowExecutors = {
  'FAM-001'() {
    const { pack, world } = fixture()
    const managers = managersOf(world, pack)
    let managed = 0
    for (const k of clubIds(world)) {
      const m = managers(k)
      if (m) managed++
      sameFam(famOf(world, k), startOf(m?.formations ?? null), `club ${k}${k === world.userClubId ? ", the user's" : ''}`)
    }
    assert.ok(managers(world.userClubId!), "the user's club has his manager")
    assert.ok(managed > 1)
    assert.ok(clubIds(world).some((k) => (managers(k)?.formations.length ?? 0) > 1), 'some manager knows several formations, so some club holds 102')
    // createWorld: every club AI, the user's seat with no manager
    const all = createWorld(pack, { seed: SEED, userClubId: pack.league.clubIds[0] })
    const am = managersOf(all, pack)
    assert.equal(am(all.userClubId!), null)
    for (const k of clubIds(all)) sameFam(famOf(all, k), startOf(am(k)?.formations ?? null), `createWorld, club ${k}`)
    assert.deepEqual(famOf(all, all.userClubId!), startOf(null))
  },

  'FAM-002'() {
    const { steps } = season1()
    let friendly = 0, league = 0, checked = 0, fell = 0, stayed = 0
    for (const st of steps) {
      for (const [k, after] of st.after) {
        if (st.joined.has(k)) continue   // FAM-004 reads a club that signed a clone from another club
        const mine = st.matches.filter((p) => p.k === k)
        sameFam(after, grown(st.before.get(k)!, mine, SEED), `club ${k}, step ${JSON.stringify(st.phase)}`)
        checked++
        if (mine.length === 0) continue   // a club that played no match drew nothing
        const kicked = new Set<string>(mine.map((p) => p.f))
        for (const [f, v] of Object.entries(st.before.get(k)!)) {
          if (v <= LEAST || kicked.has(f)) continue
          const a = readOf(after, f)
          if (a < v) fell++
          else if (a === v) stayed++
        }
        for (const p of mine) {
          if ((st.before.get(k)![p.f] ?? 0) >= MAX) continue
          if (p.competition === FRIENDLY) friendly++
          else if (p.competition < FIRST_CUP) league++
        }
      }
    }
    assert.ok(checked > 0 && friendly > 0 && league > 0, `rises seen: ${friendly} in friendlies, ${league} in league matches`)
    assert.ok(fell > 0 && stayed > 0, `falls seen: ${fell}, draws that stayed: ${stayed}`)
    // the user's stored lineup, on a formation his manager does not know and on one he knows
    const base = atMatchday1()
    const user = base.world.userClubId!
    const known = base.world.userManager!.formations
    const other = FORMATION_IDS.find((f) => !known.includes(f))!
    for (const [f, start, gain] of [[other, 60, UNKNOWN], [known[0], 100, KNOWN]] as const) {
      const s = sessionOf(base.pack, base.world)
      const lineup = formationLineups(s.world, s.derived, user, { rotation: true, competition: 0 }).find((l) => l.formation === f)
        ?? formationLineups(s.world, s.derived, user, { rotation: true, competition: 0, manager: { formations: [f], develop: 0, motivate: 0 } }).find((l) => l.formation === f)!
      s.world.clubs[user].lineup = lineup
      setFam(s.world, user, { ...famOf(s.world, user), [f]: start })
      const clubOf = new Map(Object.values(s.world.clones).map((c) => [c.id, c.clubId]))
      const seen = playMatchday(s, false)
      const mine = seen.flatMap((m) => [[m.ctx.home, m.ctx.fixture.homeId], [m.ctx.away, m.ctx.fixture.awayId]] as const).filter(([, k]) => k === user)
      assert.equal(mine.length, 1)
      assert.equal(mine[0][0].lineup.formation, f)
      assert.ok(!Object.values(s.world.clones).some((c) => c.clubId === user && clubOf.get(c.id) !== user && clubOf.get(c.id) != null), 'no clone joined from another club')
      assert.equal(famOf(s.world, user)[f], start + gain, `${f}, ${known.includes(f) ? 'known' : 'unknown'} to his manager`)
    }
  },

  'FAM-003'() {
    const { turns } = rollovers()
    let stayed = 0, entered = 0
    for (const t of turns) {
      for (const [k, after] of t.famAfter) {
        const was = t.famBefore.get(k)
        if (was === undefined) {
          sameFam(after ?? {}, startOf(t.formationsAfter.get(k) ?? null), `club ${k} enters after season ${t.ended}`)
          entered++
        } else {
          sameFam(after ?? {}, stored(Object.fromEntries(Object.entries(was ?? {}).map(([f, v]) => [f, LEAST + Math.floor((v - LEAST) * FALL)]))), `club ${k} after season ${t.ended}`)
          stayed++
        }
      }
    }
    assert.ok(stayed > 0 && entered > 0, `${stayed} club-rollovers stayed, ${entered} entered`)
  },

  'FAM-004'() {
    const { pack, world } = fixture()
    const ids = clubIds(world).filter((k) => k !== world.userClubId)
    const [a, b] = ids
    const s = sessionOf(pack, world)
    const w = s.world
    setFam(w, a, { '4-4-2': 200, '4-3-3': 90 })
    setFam(w, b, { '4-4-2': 100, '3-5-2': 255 })
    const from = Object.values(w.clones).find((c) => c.clubId === b)!
    signClone(w, from, a)
    assert.equal(from.clubId, a)
    sameFam(famOf(w, a), { '4-4-2': 196, '4-3-3': 88, '3-5-2': 47 }, 'the club that bought from B')
    sameFam(famOf(w, a), joinOf({ '4-4-2': 200, '4-3-3': 90 }, { '4-4-2': 100, '3-5-2': 255 }), 'the rule')
    sameFam(famOf(w, b), { '4-4-2': 100, '3-5-2': 255 }, 'the club that sold')
    const free = Object.values(w.clones).find((c) => c.clubId === null)
    assert.ok(free, 'a free agent')
    signClone(w, free, a)
    sameFam(famOf(w, a), { '4-4-2': 196, '4-3-3': 88, '3-5-2': 47 }, 'after a free agent')
    const young = Object.values(w.clones).find((c) => c.clubId === null && c.id !== free.id)!
    setClub(w, young, a)
    sameFam(famOf(w, a), { '4-4-2': 196, '4-3-3': 88, '3-5-2': 47 }, 'after a clone placed by setClub')
    // the purchases of season 1 as the harness plays it: a step where one clone joined a club that played no match, from a club
    // that played none and signed none, moves the buyer by the rule
    let bought = 0
    for (const st of season1().steps) {
      for (const [k, sellers] of st.joined) {
        const [seller] = sellers
        if (sellers.length !== 1 || st.joined.has(seller) || st.matches.some((p) => p.k === k || p.k === seller)) continue
        sameFam(st.after.get(k)!, joinOf(st.before.get(k)!, st.before.get(seller)!), `club ${k} bought from ${seller}, step ${JSON.stringify(st.phase)}`)
        bought++
      }
    }
    assert.ok(bought > 0, 'some purchase of season 1 is read')
  },

  'FAM-005'() {
    const s = atMatchday1()
    const w = s.world
    const ai = clubIds(w).filter((k) => k !== w.userClubId)
    const bare = ai[1]
    const coach = Object.values(w.coaches ?? {}).find((c) => c.clubId === bare)
    assert.ok(coach, `club ${bare} has a manager`)
    coach.clubId = null
    setFam(w, bare, Object.fromEntries(FORMATION_IDS.map((f) => [f, 100])))
    const managers = managersOf(w, s.pack)
    assert.equal(managers(bare), null)
    const before = famAll(w), adapt = new Map(clubIds(w).map((k) => [k, w.clubs[k].adaptation]))
    const seen = playMatchday(s)
    let above = 0, sides = 0
    for (const m of seen) {
      for (const [side, k] of [[m.ctx.home, m.ctx.fixture.homeId], [m.ctx.away, m.ctx.fixture.awayId]] as const) {
        const fam = readOf(before.get(k)!, side.lineup.formation), term = F * fam / MAX
        const want = coachTerm(managers(k), side.lineup.formation, adapt.get(k)!) + styleTerm(managers(k), side.tactics) + term
        assert.ok(Math.abs((side.coach ?? 0) - want) < 1e-15, `club ${k}: coach term ${side.coach} against ${want}`)
        if (k === bare) assert.ok(Math.abs((side.coach ?? 0) - F * 100 / MAX) < 1e-15, `the club with no manager: ${side.coach}`)
        if (term > F * START / MAX) above++
        sides++
      }
    }
    assert.equal(sides, 2 * seen.length)
    assert.ok(seen.some((m) => m.ctx.fixture.homeId === bare || m.ctx.fixture.awayId === bare))
    assert.ok(above > 0)
  },

  'FAM-006'() {
    const { steps, md1, pack } = season1()
    const start = fixture().world
    const summer = steps.slice(0, steps.findIndex((st) => st.phase.kind === 'matchday' && (st.phase as { next: number }).next === 1))
    assert.ok(summer.length > 0)
    const managers = managersOf(md1, pack)
    const friendlies = new Map<ClubId, number>()
    let gained = 0
    for (const k of clubIds(md1)) {
      const played = summer.flatMap((st) => st.matches.filter((p) => p.k === k))
      const n = played.filter((p) => p.competition === FRIENDLY).length
      friendlies.set(k, n)
      assert.equal(n, FRIENDLIES, `club ${k} plays ${n} friendlies`)
      if (k !== md1.userClubId && managers(k)) for (const p of played) assert.ok(p.knows, `club ${k} plays ${p.f}, which its manager knows`)
      if (k !== md1.userClubId && managers(k)) {
        for (const f of managers(k)!.formations) {
          if (readOf(famOf(md1, k), f) > readOf(famOf(start, k), f)) gained++
        }
      }
      if (summer.some((st) => st.joined.has(k))) continue   // FAM-004 reads the clubs that signed from another club
      sameFam(famOf(md1, k), grown(famOf(start, k), played, SEED), `club ${k} at matchday 1`)
    }
    assert.ok(gained > 0, 'some AI club gains over the summer')
  },

  'FAM-007'() {
    const s = atMatchday1()
    const { world: w, derived: d } = s
    const managers = managersOf(w, s.pack)
    // every AI club with a manager, against its own division's means of matchday 1 and on its own division's competition
    const clubs = w.divisions.flatMap((v, dv) => v.clubIds.filter((k) => k !== w.userClubId && managers(k)).map((k) => ({ k, dv, means: w.seasonState.divisions[dv].leagueMeans! })))
    assert.ok(clubs.length > 0)
    const lineupsOf = (k: ClubId, dv: number) => formationLineups(w, d, k, { rotation: true, competition: dv, manager: managers(k)! })
    const auto = (k: ClubId, dv: number, means: typeof clubs[number]['means']) => autoLineup(w, d, k, means, { rotation: true, competition: dv, manager: managers(k)! }).formation
    const choose = (lineups: readonly Lineup[], known: readonly FormationId[], fam: Fam, means: typeof clubs[number]['means']): FormationId => {
      let best: FormationId | null = null, bestS = -Infinity
      for (const l of lineups) {
        if (!known.includes(l.formation)) continue
        const v = clubStrength(teamPhases(w, d, l), means) + CHOICE * (F * readOf(fam, l.formation) / MAX)
        if (v > bestS) { best = l.formation; bestS = v }
      }
      return best!
    }
    for (const { k, dv, means } of clubs) {
      const m = managers(k)!, lineups = lineupsOf(k, dv)
      const want = choose(lineups, m.formations, famOf(w, k), means)
      assert.equal(bestLineup(w, d, lineups, means, m, (f: FormationId) => readOf(famOf(w, k), f)).formation, want, `bestLineup, club ${k}`)
      assert.equal(auto(k, dv, means), want, `autoLineup, club ${k}`)
    }
    for (const k of clubIds(w)) setFam(w, k, startOf(null))
    let close: { k: ClubId; dv: number; means: typeof clubs[number]['means']; first: FormationId; second: FormationId } | null = null
    for (const { k, dv, means } of clubs) {
      const m = managers(k)!, lineups = lineupsOf(k, dv)
      assert.equal(auto(k, dv, means), choose(lineups, m.formations, startOf(null), means), `autoLineup with every formation at 77, club ${k}`)
      const ranked = lineups.filter((l) => m.formations.includes(l.formation)).map((l) => ({ f: l.formation, s: clubStrength(teamPhases(w, d, l), means) })).sort((a, b) => b.s - a.s)
      if (!close && ranked.length > 1 && ranked[0].s - ranked[1].s < CHOICE * F * (MAX - START) / MAX) close = { k, dv, means, first: ranked[0].f, second: ranked[1].f }
    }
    // a club whose two best formations lie within 2 × 0.006 × (255 − 77) / 255 of each other plays the second once the squad knows it alone
    assert.ok(close, 'some club has its two best formations within 2 × 0.006 × (255 − 77) / 255 of s')
    assert.equal(auto(close.k, close.dv, close.means), close.first)
    setFam(w, close.k, { ...startOf(null), [close.second]: MAX })
    assert.equal(auto(close.k, close.dv, close.means), close.second)
  },

  'FAM-008'() {
    const s = atMatchday1()
    const json = JSON.parse(JSON.stringify(encodeWorld(s.world)))
    const back = decodeWorld(structuredClone(json))
    assert.ok('world' in back, JSON.stringify(back))
    assert.equal(worldHash(back.world), worldHash(s.world))
    for (const k of clubIds(s.world)) sameFam(famOf(back.world, k), famOf(s.world, k), `club ${k} read back`)
    // a save made before WM-254
    const old = structuredClone(json)
    for (const c of Object.values(old.clubs as Record<string, { familiarity?: Fam }>)) delete c.familiarity
    assert.deepEqual(validateWorld(old), [])
    const decoded = decodeWorld(old)
    assert.ok('world' in decoded)
    const opened = openSession(s.pack, decoded.world)
    opened.boardKeepsUser = true
    const managers = managersOf(opened.world, s.pack)
    for (const k of clubIds(opened.world)) sameFam(famOf(opened.world, k), startOf(managers(k)?.formations ?? null), `club ${k} once opened`)
    const before = famAll(opened.world)
    const seen = playMatchday(opened)
    const sides = new Set(seen.flatMap((m) => [m.ctx.fixture.homeId, m.ctx.fixture.awayId]))
    assert.equal(sides.size, clubIds(opened.world).length, 'every club plays matchday 1')
    for (const k of clubIds(opened.world)) {
      const mine = seen.flatMap((m) => [[m, m.ctx.home, m.ctx.fixture.homeId], [m, m.ctx.away, m.ctx.fixture.awayId]] as const).filter(([, , x]) => x === k)
        .map(([m, side]): Played => {
          const knows = managers(k)?.formations.includes(side.lineup.formation) ?? false
          return {
            k, f: side.lineup.formation, season: m.ctx.season, key: matchKey(m.ctx.competition, m.ctx.fixture.index),
            competition: 0, gain: knows ? KNOWN : UNKNOWN, ai: true, knows,
          }
        })
      sameFam(famOf(opened.world, k), grown(before.get(k)!, mine, SEED), `club ${k} after matchday 1`)
    }
    // an older save may hold a value under 38
    const old185 = structuredClone(json)
    const user = s.world.userClubId!
    old185.clubs[String(user)].familiarity = { '4-4-2': 20 }
    assert.deepEqual(validateWorld(old185), [])
    const decoded185 = decodeWorld(old185)
    assert.ok('world' in decoded185)
    const opened185 = openSession(s.pack, decoded185.world)
    assert.equal(famOf(opened185.world, user)['4-4-2'], 20)
    const view185 = runQuery(opened185, { type: 'lineup' }) as unknown as { familiarity: number[] }
    assert.equal(view185.familiarity.length, 25)
    assert.ok(view185.familiarity.every((v) => v === LEAST), `the lineup view reads 38 on every formation: ${view185.familiarity.join(',')}`)
    // values the save refuses
    const k = String(clubIds(s.world)[0])
    for (const bad of [{ '4-4-2': 0 }, { '4-4-2': 256 }, { '4-4-2': 1.5 }, { 'x-y-z': 10 }]) {
      const j = structuredClone(json)
      j.clubs[k].familiarity = bad
      assert.ok(validateWorld(j).length > 0, `refused: ${JSON.stringify(bad)}`)
    }
  },

  'FAM-009'() {
    const s = atMatchday1()
    const user = s.world.userClubId!
    const view = runQuery(s, { type: 'lineup' }) as unknown as { formations: FormationId[]; familiarity: number[]; formation: FormationId }
    assert.equal(view.formations.length, 25)
    assert.deepEqual(view.formations, [...FORMATION_IDS])
    assert.deepEqual(view.familiarity, view.formations.map((f) => readOf(famOf(s.world, user), f)))
    assert.ok(view.familiarity.every((v) => v >= LEAST))
    const other = view.formations.find((f) => f !== view.formation)!
    const draft = formationLineups(s.world, s.derived, user, { rotation: true, competition: 0, manager: { formations: [other], develop: 0, motivate: 0 } }).find((l) => l.formation === other)!
    const drafted = runQuery(s, { type: 'lineup', lineup: { formation: other, starters: [...draft.starters] } }) as unknown as { familiarity: number[]; formation: FormationId }
    assert.equal(drafted.formation, other)
    assert.deepEqual(drafted.familiarity, view.familiarity)
  },
}
