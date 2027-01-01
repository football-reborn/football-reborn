// Executes specs/user-manager.tsv against packages/engine (WM-233, DEC-81): the user's manager, the clone of the coach he
// chooses at New Career, who ages and retires, and the coach the user picks next. The expected names, ages, formations and choices
// are recomputed here from the rows' rules and the keyed streams, never read back from the engine. UMG-001 and UMG-009's player
// case read the official pack, UMG-005 LIF-023's two-league career, the others the synthetic fixture.
import assert from 'node:assert/strict'

import { answer, apply as applyHarness, harnessUserClub, harnessUserCoach } from '../../packages/engine/harness/metrics.ts'
import {
  FORMATION_IDS, applyCommand, assertViewShape, autoLineup, blockedDna, coachListView, buildDerived, buildPackIndex, careerWorld, clubStrength, cloneFirstName, coachRetireProbability, coachTerm,
  createCareer, enterSummary, firstNameError, formationLineup, managersOf, matchdayLineups, nextStep, pendingDecisions, recordSeason, stream, teamPhases,
  coachStyle, collect, publishIssue, runQuery, startReputation, styleTerm, userCoachFirstName, worldHash, youthBonus,
  type CareerOptions, type ClubId, type Command, type DnaId, type EngineEvent, type FormationId, type MatchState, type PackIndex, type Session, type World,
} from '../../packages/engine/src/index.ts'
import { toStars } from '../../packages/contract/src/index.ts'
import { syntheticRuntimePack, testCoach, testUser } from '../../packages/engine/test/synthetic-pack.ts'
import { eraDraws } from './coaches.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import * as delegation from '../../packages/engine/test/delegation-rows.ts'
import * as policies from '../../packages/engine/test/lineup-policy-rows.ts'
import { almanacClubs, official } from './draft.ts'
import { sackingCareer } from './lifecycle.ts'

const ADAPT = 13, MIN_STARS = 5.5, KNOWLEDGE = 0.006, FAMILIARITY = 0.006, MOTIVATE = 0.002, YOUTH = 6, MIN_AGE = 35, MAX_AGE = 70, COOLDOWN = 3
const LEAST = 38   // WM-254: a formation not stored, or stored under 38, reads 38

function ok(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
/** A command the engine refuses with `code`, the world unchanged. */
function refused(s: Session, cmd: Command, code: string): void {
  const hash = worldHash(s.world)
  const r = applyCommand(s, cmd)
  assert.ok(!r.ok && r.rejection.code === code, `${JSON.stringify(cmd)}: ${JSON.stringify(r)}`)
  assert.equal(worldHash(s.world), hash, 'the world is unchanged')
}
function career(pack: PackIndex, opts: CareerOptions): Session {
  const s = createCareer(pack, opts)
  assert.ok(!('error' in s), JSON.stringify(s))
  return s
}
const byId = (pack: PackIndex) => [...pack.pack.coaches].sort((a, b) => a.id - b.id)
const playerDna = (w: World) => new Set<number>(Object.values(w.clones).map((c) => c.dnaId))
const coachDna = (w: World) => new Set<number>(Object.values(w.coaches ?? {}).map((c) => c.dnaId))
/** The persons a clone of whom retired at the season's end just passed, read from History's records (WM-148, WM-238). */
const justRetired = (w: World) => new Set<number>([...Object.values(w.history.retired), ...w.history.retiredCoaches].filter((r) => r.retiredSeason === w.season - 1).map((r) => r.dnaId))
/** WM-233: the coaches page 150 offers at the pick, in ascending id: no living clone of the person, player or coach, and none retired at the season's end just passed. */
const offered = (w: World, pack: PackIndex) => {
  const gone = new Set([...playerDna(w), ...coachDna(w), ...justRetired(w), ...(w.userManager ? [w.userManager.dnaId] : [])])
  return byId(pack).filter((c) => !gone.has(c.person)).map((c) => c.id)
}
/** A world as a save holds it: its JSON text, the clones' potentials as integer arrays, read back. */
function readBack(w: World): World {
  const text = JSON.stringify(w, (_, v) => (v instanceof Uint8Array ? Array.from(v) : v))
  const back = JSON.parse(text) as World
  for (const c of Object.values(back.clones)) c.potential = Uint8Array.from(c.potential as unknown as number[])
  return back
}
/** WM-254: a club's familiarity as stored, {} when it holds none. */
const famOf = (w: World, k: ClubId): Record<string, number> => (w.clubs[k] as { familiarity?: Record<string, number> }).familiarity ?? {}
const sessionOf = (pack: PackIndex, w: World): Session => ({ pack, world: w, derived: buildDerived(w), journal: [], version: 0 })

/** UMG-001: the coach's DNA lives nowhere in the career with him, which holds his manager. */
function leftOut(pack: PackIndex, opts: CareerOptions, coach: { id: number; person: number }) {
  const s = career(pack, { ...opts, coach: coach.id })
  assert.equal(s.world.userManager?.dnaId, coach.person)
  ok(s, { type: 'auto-complete-draft' })
  assert.ok(!playerDna(s.world).has(coach.person), `no player clone of person ${coach.person}`)
  assert.ok(!coachDna(s.world).has(coach.person), `no coach clone of person ${coach.person}`)
  assert.ok(blockedDna(s.world).has(coach.person as DnaId))
  assert.equal(s.world.userManager?.dnaId, coach.person)
}

// ---------- the synthetic fixture ----------

const SEED = 'umg-002'
let synth: PackIndex | null = null
const synthetic = () => (synth ??= buildPackIndex(syntheticRuntimePack(), 'synthetic'))
const storedCoach = () => byId(synthetic()).find((c) => c.formation)!
const drawnCoach = () => byId(synthetic()).find((c) => !c.formation)!
let md1: Session | null = null
/** The UMG-002 career with the stored-formation coach on to matchday 1 as the harness plays it; each caller gets its own copy. */
function atMatchday1(): Session {
  if (!md1) {
    const pack = synthetic()
    const s = career(pack, { seed: SEED, userClubId: pack.league.clubIds[0], coach: storedCoach().id })
    s.harness = { userAi: true }
    for (;;) {
      const phase = s.world.phase
      if (phase.kind === 'matchday' && phase.next === 1) break
      const step = nextStep(s, 'season-end')
      applyHarness(s, 'stop' in step ? answer(s) : step)
    }
    delete s.harness
    md1 = s
  }
  return sessionOf(md1.pack, structuredClone(md1.world))
}
/** Matchday 1 played as the harness plays it, every match seen by the observer. */
function playMatchday1(s: Session): MatchState[] {
  const seen: MatchState[] = []
  s.harness = { userAi: true, observer: (m) => { seen.push(m) } }
  applyHarness(s, { type: 'play-matchday' })
  delete s.harness
  return seen
}
const sideOf = (m: MatchState, k: ClubId) => (m.ctx.fixture.homeId === k ? m.ctx.home : m.ctx.fixture.awayId === k ? m.ctx.away : null)

/** UMG-005 on one sacking career: false when no offer comes from a club with a manager. */
function sackedWithManager(seed: string, adaptation?: (w: World, club: ClubId) => void): boolean {
  const { s } = sackingCareer(seed)
  const pack = s.pack
  const coach = byId(pack).find((c) => !blockedDna(s.world).has(c.person as DnaId))!
  s.world.userManager = {   // aged 20, so WM-223's table never retires him
    coachId: coach.id, dnaId: coach.person as DnaId, name: { firstName: 'Roberto', dnaCode: pack.personById.get(coach.person as DnaId)!.dnaCode, generation: 1 },
    birthSeason: s.world.season - 20, formations: ['4-3-3'], develop: 0, motivate: 0, seasons: [], trophies: [],
  }
  const before = structuredClone(s.world.userManager), coaches = Object.keys(s.world.coaches!).length
  ok(s, { type: 'continue' })
  assert.equal(s.world.userClubId, null, 'the user was sacked')
  assert.equal(Object.keys(s.world.coaches!).length, coaches, 'WM-224 keeps the count of coach clones')
  assert.ok(!coachDna(s.world).has(coach.person), 'he is not a coach clone')
  assert.deepEqual(s.world.userManager, before, 'he is the same manager')
  const managers = managersOf(s.world, pack)
  const his = { formations: ['4-3-3'], develop: 0, motivate: 0, ...coachStyle(pack.coachByPerson.get(coach.person as DnaId)!) }   // his legend's style
  for (const k of Object.keys(s.world.clubs).map(Number) as ClubId[]) assert.notDeepEqual(managers(k), his, `club ${k}`)
  const benched = (k: ClubId) => Object.values(s.world.coaches!).find((c) => c.clubId === k)
  const offer = s.world.noClub!.offers.find((o) => benched(o.clubId))
  if (!offer) return false
  const manager = benched(offer.clubId)!
  if (adaptation) s.world.clubs[offer.clubId].adaptation = 200
  assert.deepEqual(ok(s, { type: 'accept-offer', offerId: offer.offerId }), [{ type: 'coach-freed', coachId: manager.id, clubId: offer.clubId }])
  assert.equal(s.world.userClubId, offer.clubId)
  assert.deepEqual(s.world.userManager, before)
  assert.deepEqual(managersOf(s.world, pack)(offer.clubId), his)
  adaptation?.(s.world, offer.clubId)
  return true
}

/**
 * UMG-008: a career on `seed` after its draft, its season-1 record written and the phase set to the summary, its manager aged so that
 * WM-223's table at his age after ageing lies above u, the first draw of stream(seed, 'user-coach-retire', 1) (`retire`), or aged 30;
 * then continue and the youth draft by auto-draft-youth to summer-window day 1.
 */
function retiredCareer(pack: PackIndex, seed: string, retire: boolean, summary = false) {
  const s = career(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  ok(s, { type: 'auto-complete-draft' })
  const u = stream(seed, 'user-coach-retire', 1).next()
  let age = 30
  if (retire) for (age = 36; coachRetireProbability(age) <= u; age++) if (age > 200) assert.fail(`no age retires him on the draw ${u}`)
  s.world.userManager!.birthSeason = 2 - age   // his age after ageing, in season 2
  s.world.phase = { kind: 'season-end', stage: { name: 'summary' } }
  if (summary) enterSummary(s)   // UMG-013: the season's record and rows as the summary writes them
  else s.world.history.seasons.push(recordSeason(s))
  const before = structuredClone(s.world.userManager!), club = s.world.userClubId!
  const events = ok(s, { type: 'continue' })
  while (s.world.phase.kind === 'season-end') events.push(...ok(s, { type: 'auto-draft-youth' }))
  return { s, events, before, club, u }
}
let umg8: { retired: ReturnType<typeof retiredCareer>; stayed: ReturnType<typeof retiredCareer>; u: number } | null = null
/** The two UMG-008 careers on the synthetic fixture; each caller gets its own copies. */
function umg008() {
  if (!umg8) {
    const pack = synthetic()
    const retired = retiredCareer(pack, 'umg-008', true), stayed = retiredCareer(pack, 'umg-008', false)
    umg8 = { retired, stayed, u: retired.u }
  }
  const copy = (c: ReturnType<typeof retiredCareer>) => ({ ...c, s: sessionOf(c.s.pack, structuredClone(c.s.world)), before: structuredClone(c.before) })
  return { retired: copy(umg8.retired), stayed: copy(umg8.stayed), u: umg8.u }
}

export const rows: RowExecutors = {
  'UMG-001'() {
    const pack = official()
    const fixture: CareerOptions = { seed: 'umg-001', userClubId: harnessUserClub(pack), ...testUser(pack) }
    const plain = career(pack, fixture)
    ok(plain, { type: 'auto-complete-draft' })
    const asCoach = byId(pack).find((c) => coachDna(plain.world).has(c.person))
    const asPlayer = byId(pack).find((c) => playerDna(plain.world).has(c.person))
    assert.ok(asCoach && asPlayer, 'the fixture holds a coach as a coach clone and one as a player clone')
    leftOut(pack, fixture, asCoach)
    leftOut(pack, fixture, asPlayer)
    const seed = 'umg-001w', shape = careerWorld(pack, seed)
    const world: CareerOptions = { seed, league: 0, userClubId: harnessUserClub(pack, shape), clubs: almanacClubs(), ...testUser(pack) }
    const four = career(pack, world)
    const legend = byId(pack).find((c) => c.id !== testCoach(pack) && playerDna(four.world).has(c.person))
    assert.ok(legend, 'the four-league world holds a coach as a player clone before the draft')
    leftOut(pack, world, legend)
  },

  'UMG-002'() {
    const pack = synthetic()
    const drawn = (n: number, season = 1) =>
      cloneFirstName(pack.personById.get(pack.dnaIds[stream(SEED, 'user-coach-name', season, n).int(0, pack.dnaIds.length - 1)])!.firstName)
    for (let n = 0; n <= 3; n++) {
      assert.equal(userCoachFirstName(pack, SEED, n), drawn(n), `draw ${n}`)
      for (const season of [1, 2]) assert.equal(userCoachFirstName(pack, SEED, n, season), drawn(n, season), `draw ${n} of season ${season}`)
    }
    const age = stream(SEED, 'user-coach-age', 1).int(MIN_AGE, MAX_AGE)
    for (const coach of [storedCoach(), drawnCoach()]) {
      const formations = eraDraws(SEED, 'user-coach-formation', coach.id, coach)
      for (const firstName of ['Roberto', undefined]) {
        const s = career(pack, { seed: SEED, userClubId: pack.league.clubIds[0], coach: coach.id, ...(firstName ? { firstName } : {}) })
        const m = s.world.userManager!
        assert.deepEqual(m, {
          coachId: coach.id, dnaId: coach.person,
          name: { firstName: firstName ?? drawn(0), dnaCode: pack.personById.get(coach.person as DnaId)!.dnaCode, generation: 1 },
          birthSeason: 1 - age, formations, develop: coach.develop, motivate: coach.motivate,   // his legend's values (WM-233)
          seasons: [], trophies: [],   // no season ended yet (WM-238)
          reputation: startReputation(pack, coach.person as DnaId),
        })
        assert.equal(s.world.bank.generations[coach.person as DnaId], 1)
      }
    }
  },

  'UMG-003'() {
    const s = atMatchday1()
    const { world, derived: d, pack } = s
    const user = world.userClubId!, known = world.userManager!.formations, his = known[0]
    const managers = managersOf(world, pack)
    // WM-233: his legend's developing, motivating and style; WM-75's youth bonus follows his developing
    const um = world.userManager!, legend = pack.coachByPerson.get(um.dnaId)!
    assert.deepEqual(managers(user), { formations: known, develop: legend.develop, motivate: legend.motivate, ...coachStyle(legend) })
    assert.equal(youthBonus(managers(user)), youthBonus({ formations: known, develop: legend.develop, motivate: 0 }))
    assert.equal(youthBonus({ formations: known, develop: 0, motivate: 0 }), YOUTH)
    const bare = structuredClone(world)
    bare.userManager = null
    const without = managersOf(bare, pack)
    for (const k of Object.keys(world.clubs).map(Number) as ClubId[]) if (k !== user) assert.deepEqual(managers(k), without(k), `club ${k}`)
    // DEC-82: with one formation the full term on it, with several 2/3 on the first and 1/2 on each other
    const other = FORMATION_IDS.find((f) => !known.includes(f))!, second = FORMATION_IDS.find((f) => f !== his && f !== other)!
    for (const [list, formation, want] of [[[his], his, KNOWLEDGE], [[his, second], his, KNOWLEDGE * 2 / 3], [[his, second], second, KNOWLEDGE / 2], [known, other, 0]] as const) {
      const t = sessionOf(pack, structuredClone(world))
      t.world.userManager!.formations = [...list]
      t.world.clubs[user].lineup = formationLineup(t.world, d, user, formation, { rotation: true, competition: 0 })
      t.world.clubs[user].adaptation = 153   // WM-240: a club part of the way to its manager; the others at 255 from New Career
      const fam = new Map((Object.keys(t.world.clubs).map(Number) as ClubId[]).map((k) => [k, { ...famOf(t.world, k) }]))   // before matchday 1
      const seen = playMatchday1(t)
      const mine = seen.map((m) => sideOf(m, user)).find(Boolean)!
      assert.equal(mine.lineup.formation, formation)
      const known = (k: ClubId, f: FormationId) => FAMILIARITY * Math.max(LEAST, fam.get(k)![f] ?? LEAST) / 255   // WM-254: the familiarity term
      const extra = MOTIVATE * um.motivate + styleTerm(managers(user), mine.tactics) + known(user, formation)   // his motivating and style terms beside the knowledge term
      assert.equal(t.world.clubs[user].adaptation, 153 + ADAPT, 'WM-240: 153 set before matchday 1, 13 more after it')
      assert.ok(Math.abs((mine.coach ?? 0) - want * 153 / 255 - extra) < 1e-15, `the user's side on ${formation}, knowing ${list.join(' ')}`)
      for (const m of seen) {
        for (const [side, k] of [[m.ctx.home, m.ctx.fixture.homeId], [m.ctx.away, m.ctx.fixture.awayId]] as const) {
          if (k !== user) assert.ok(Math.abs((side.coach ?? 0) - coachTerm(without(k), side.lineup.formation, 255) - styleTerm(without(k), side.tactics) - known(k, side.lineup.formation)) < 1e-15, `club ${k}`)
        }
      }
    }
  },

  'UMG-004'() {
    const s = atMatchday1()
    const { world, derived: d, pack } = s
    const user = world.userClubId!
    const means = world.seasonState.divisions[0].leagueMeans!
    let below = 0
    for (const formation of FORMATION_IDS) {
      world.userManager!.formations = [formation]
      const m = managersOf(world, pack)(user)!
      const sf = new Map(FORMATION_IDS.map((f) => [f, clubStrength(teamPhases(world, d, formationLineup(world, d, user, f, { rotation: true, competition: 0, manager: m })), means)]))
      if (sf.get(formation)! < Math.max(...sf.values())) below++
      // WM-228: the user's club with his manager plays the formation he knows
      assert.equal(autoLineup(world, d, user, means, { rotation: true, competition: 0, manager: m }).formation, formation, formation)
      assert.equal(matchdayLineups(s).auto[user].formation, formation, `matchday auto-lineup, ${formation}`)
    }
    assert.ok(below > 0, `his formation is played below the best of the 22 (${below} of 22)`)
    // knowing several, his club plays the best s of them, ties to the first in FORMATION_IDS order
    const several = FORMATION_IDS.slice(0, 4).reverse()
    world.userManager!.formations = several
    const m = managersOf(world, pack)(user)!
    const sOf = (f: FormationId) => clubStrength(teamPhases(world, d, formationLineup(world, d, user, f, { rotation: true, competition: 0, manager: m })), means)
    const weighed = (f: FormationId) => sOf(f) + 2 * FAMILIARITY * Math.max(LEAST, famOf(world, user)[f] ?? LEAST) / 255   // WM-254: the squad's familiarity weighs the choice
    const want = FORMATION_IDS.filter((f) => several.includes(f)).reduce((b, f) => weighed(f) > weighed(b) ? f : b)
    assert.equal(autoLineup(world, d, user, means, { rotation: true, competition: 0, manager: m }).formation, want)
  },

  'UMG-005'() {
    for (const x of ['a', 'b', 'c', 'd']) if (sackedWithManager(`umg-005-${x}`)) return
    assert.fail('none of the four careers has an offer from a club with a manager')
  },

  'UMG-006'() {
    const s = atMatchday1()
    const back = readBack(s.world)
    assert.equal(worldHash(back), worldHash(s.world))
    assert.deepEqual(back.userManager, s.world.userManager)
    const a = sessionOf(s.pack, back), b = sessionOf(s.pack, structuredClone(s.world))
    playMatchday1(a); playMatchday1(b)
    assert.equal(worldHash(a.world), worldHash(b.world))
  },

  'UMG-007'() {
    const pack = synthetic()
    const base = { seed: 'umg-007', userClubId: pack.league.clubIds[0] }
    const low = [...pack.pack.coaches].sort((a, b) => a.stars - b.stars || a.id - b.id)[0], good = byId(pack)[0]
    assert.ok(low.stars < MIN_STARS, 'the pack has a coach under 5.5 stars')
    assert.deepEqual(createCareer(pack, { ...base, coach: 999 }), { error: 'unknown-coach' })
    assert.equal(career(pack, { ...base, coach: low.id }).world.userManager!.coachId, low.id, 'any coach of the pack')
    for (const firstName of ['', 'A'.repeat(21), 'roberto', ' Roberto', '-Ana', 'R2-D2', 'Anne_Marie', 'Zoë!']) {
      assert.ok(firstNameError(firstName), `firstNameError of ${JSON.stringify(firstName)}`)
      assert.deepEqual(createCareer(pack, { ...base, coach: good.id, firstName }), { error: 'invalid-first-name' }, JSON.stringify(firstName))
    }
    for (const firstName of ['Zoë', "D'Arcy", 'Jean-Pierre', 'Мария', '李', 'Anne Marie', 'A'.repeat(20)]) {
      assert.equal(firstNameError(firstName), null, firstName)
      assert.equal(career(pack, { ...base, coach: good.id, firstName }).world.userManager!.name.firstName, firstName)
    }
  },
  'UMG-008'() {
    const { retired, stayed, u } = umg008()
    const { s, events, before } = retired
    const m = before
    assert.deepEqual(events.filter((e) => e.type === 'user-manager-retired'), [{ type: 'user-manager-retired', coachId: m.coachId, dnaId: m.dnaId, returnsSeason: 1 + COOLDOWN }])
    assert.equal(s.world.userManager, null)
    assert.deepEqual(s.world.retiredManager, m)
    assert.equal(s.world.bank.cooldownUntil[m.dnaId], 1 + COOLDOWN)
    assert.equal(s.world.userClubId, retired.club)
    assert.deepEqual(pendingDecisions(s).filter((d) => d.kind === 'choose-coach'), [{ kind: 'choose-coach' }])
    assert.equal(s.world.phase.kind, 'summer-window')
    const r = applyCommand(s, { type: 'advance-window-day' })
    assert.ok(!r.ok && r.rejection.code === 'pending-decisions', JSON.stringify(r))
    assert.deepEqual(nextStep(s, 'next-decision'), { stop: 'decision' })
    assert.equal(managersOf(s.world, s.pack)(retired.club), null)
    assert.ok(coachRetireProbability(2 - m.birthSeason) > u, 'his age retires him on this draw')
    assert.ok(!stayed.events.some((e) => e.type === 'user-manager-retired'))
    assert.deepEqual(stayed.s.world.userManager, stayed.before)
    assert.equal(stayed.s.world.retiredManager, undefined)
    assert.ok(!pendingDecisions(stayed.s).some((d) => d.kind === 'choose-coach'))
  },

  'UMG-009'() {
    const { retired, stayed } = umg008()
    const refuse = (s: Session, cmd: Command, code: string) => {
      const hash = worldHash(s.world)
      const r = applyCommand(s, cmd)
      assert.ok(!r.ok && r.rejection.code === code, `${JSON.stringify(cmd)}: ${JSON.stringify(r)}`)
      assert.equal(worldHash(s.world), hash, 'the world is unchanged')
    }
    const pack = retired.s.pack
    refuse(stayed.s, { type: 'choose-coach', coachId: byId(pack)[0].id }, 'wrong-phase')
    refuse(retired.s, { type: 'choose-coach', coachId: 999 }, 'unknown-coach')
    const asCoach = byId(pack).find((c) => coachDna(retired.s.world).has(c.person))!
    refuse(retired.s, { type: 'choose-coach', coachId: asCoach.id }, 'coach-alive')
    refuse(retired.s, { type: 'choose-coach', coachId: offered(retired.s.world, pack)[0], firstName: 'roberto' }, 'invalid-first-name')
    const real = retiredCareer(official(), 'umg-009', true)
    const asPlayer = byId(real.s.pack).find((c) => playerDna(real.s.world).has(c.person))!
    refuse(real.s, { type: 'choose-coach', coachId: asPlayer.id }, 'coach-alive')
  },

  'UMG-010'() {
    const { retired } = umg008()
    const { s } = retired
    const pack = s.pack, seed = s.world.seed
    const age = stream(seed, 'user-coach-age', 2).int(MIN_AGE, MAX_AGE)
    const fresh = byId(pack).find((c) => !(c.person in s.world.bank.generations) && !blockedDna(s.world).has(c.person as DnaId))!
    const copy = sessionOf(pack, structuredClone(s.world))
    const first = offered(s.world, pack)[0], firstGeneration = (s.world.bank.generations[pack.pack.coaches.find((c) => c.id === first)!.person as DnaId] ?? 0) + 1
    for (const [t, coach, firstName, generation] of [[s, first, undefined, firstGeneration], [copy, fresh.id, 'Roberto', 1]] as const) {
      const profile = pack.pack.coaches.find((c) => c.id === coach)!
      const events = ok(t, { type: 'choose-coach', coachId: coach, ...(firstName ? { firstName } : {}) })
      const m = t.world.userManager!
      assert.deepEqual(events, [{ type: 'user-manager-chosen', coachId: coach, dnaId: profile.person }])
      assert.equal(m.coachId, coach)
      assert.equal(m.dnaId, profile.person)
      assert.deepEqual(m.name, { firstName: firstName ?? userCoachFirstName(pack, seed, 0, 2), dnaCode: pack.personById.get(profile.person as DnaId)!.dnaCode, generation })
      assert.equal(t.world.bank.generations[m.dnaId], generation)
      assert.equal(m.birthSeason, 2 - age)
      const formations = eraDraws(seed, 'user-coach-formation', coach, profile)
      assert.deepEqual(m.formations, formations)
      assert.equal(t.world.retiredManager, undefined)
      assert.ok(!pendingDecisions(t).some((d) => d.kind === 'choose-coach'))
      assert.equal(t.world.userClubId, retired.club)
      assert.deepEqual(managersOf(t.world, pack)(retired.club), { formations, develop: profile.develop, motivate: profile.motivate, ...coachStyle(profile) })   // his legend's values
      ok(t, { type: 'advance-window-day' })
    }
  },

  'UMG-011'() {
    const { retired } = umg008()
    const { s } = retired
    const back = sessionOf(s.pack, readBack(s.world)), own = sessionOf(s.pack, structuredClone(s.world))
    assert.equal(worldHash(back.world), worldHash(s.world))
    assert.deepEqual(pendingDecisions(back), pendingDecisions(own))
    const pick: Command = { type: 'choose-coach', coachId: offered(s.world, s.pack)[0] }
    ok(back, pick); ok(own, pick)
    assert.equal(worldHash(back.world), worldHash(own.world))
  },

  'UMG-012'() {
    const pack = synthetic()
    const all = byId(pack).map((c) => c.id)
    for (const x of ['a', 'b', 'c']) {
      const seed = `umg-012-${x}`
      assert.deepEqual(harnessUserCoach(pack, seed), { coach: all[Math.floor(all.length * stream(seed, 'harness-user-coach').next())] })
    }
    const { s } = umg008().retired
    const free = offered(s.world, pack)
    const u = stream(s.world.seed, 'harness-user-coach', s.world.season).next()
    assert.deepEqual(answer(s), { type: 'choose-coach', coachId: free[Math.floor(free.length * u)] })
  },

  'UMG-013'() {
    const pack = synthetic()
    for (const retire of [false, true]) {
      const { s, events, before, club } = retiredCareer(pack, 'umg-008', retire, true)
      const rec = s.world.history.seasons[0]
      const won = [...rec.champions!.flatMap((k, d) => (k === club ? [d] : [])), ...(rec.cups ?? []).flatMap((c) => (c.winnerId === club ? [c.cup.kind === 'league' ? 8 + c.cup.league : 12 + c.cup.cup] : []))]
      const division = rec.champions!.indexOf(rec.table[0].clubId), place = rec.table.findIndex((r) => r.clubId === club) + 1
      assert.ok(division >= 0 && place > 0, 'the user\'s club has a place in its division')
      assert.deepEqual(before.seasons, [{ season: 1, clubId: club, place, division }])
      assert.deepEqual(before.trophies, won.map((competition) => ({ season: 1, competition })))
      const mine = (s.world.history.retiredCoaches ?? []).filter((r) => r.user)
      assert.equal(events.some((e) => e.type === 'user-manager-retired'), retire)
      if (!retire) {
        assert.deepEqual(mine, [])
        assert.deepEqual([s.world.userManager!.seasons, s.world.userManager!.trophies], [before.seasons, before.trophies])
        continue
      }
      const last = s.world.history.retiredCoaches[s.world.history.retiredCoaches.length - 1]
      assert.deepEqual(last, { dnaId: before.dnaId, name: before.name, birthSeason: before.birthSeason, retiredSeason: 1, user: true, seasons: before.seasons, trophies: before.trophies })
      assert.equal(mine.length, 1)
    }
  },

  // WM-240: a new manager at the user's club, and the user's manager at a new club, start from 51
  'UMG-014'() {
    const { retired } = umg008()
    const { s } = retired
    s.world.clubs[retired.club].adaptation = 200
    ok(s, { type: 'choose-coach', coachId: offered(s.world, s.pack)[0] })
    assert.equal(s.world.clubs[retired.club].adaptation, 51, 'the next manager at the user\'s club')
    for (const x of ['a', 'b', 'c', 'd']) if (sackedWithManager(`umg-005-${x}`, (w, club) => assert.equal(w.clubs[club].adaptation, 51, 'the user\'s manager at his new club'))) return
    assert.fail('none of the four careers has an offer from a club with a manager')
  },
  // Home's manager, the one who retired while the pick waits, and the next
  'UMG-015'() {
    const pack = synthetic()
    const managerView = (s: Session) => {
      const v = runQuery(s, { type: 'career' })
      assert.equal(v.kind, 'career')
      assertViewShape(v)
      return (v as { manager: unknown }).manager
    }
    const expected = (m: NonNullable<World['retiredManager']>, season: number, retired: boolean) => {
      const p = pack.personById.get(m.dnaId)!
      return {
        coachId: m.coachId, age: season - m.birthSeason, retired, formations: [...m.formations],
        retireChance: !retired && season - m.birthSeason >= 56 ? coachRetireProbability(season - m.birthSeason + 1) : null,
        name: { firstName: m.name.firstName, dnaCode: p.dnaCode, generation: m.name.generation, dnaName: p.knownAs, dnaPrimeYear: pack.dnaById.get(m.dnaId)?.primeYear ?? null },
        reputation: toStars(m.reputation ?? startReputation(pack, m.dnaId)),
      }
    }
    // before continue: the career at its summary, his age in season 1
    const before = career(pack, { seed: 'umg-008', userClubId: pack.league.clubIds[0], ...testUser(pack) })
    ok(before, { type: 'auto-complete-draft' })
    assert.deepEqual(managerView(before), expected(before.world.userManager!, 1, false))
    const { retired, stayed } = umg008()
    assert.deepEqual(managerView(stayed.s), expected(stayed.s.world.userManager!, 2, false))
    assert.deepEqual(managerView(retired.s), expected(retired.before, 2, true))
    const first = offered(retired.s.world, pack)[0], person = pack.pack.coaches.find((c) => c.id === first)!.person as DnaId
    const generation = (retired.s.world.bank.generations[person] ?? 0) + 1
    ok(retired.s, { type: 'choose-coach', coachId: first, firstName: 'Roberto' })
    const next = retired.s.world.userManager!
    assert.equal(next.name.firstName, 'Roberto')
    assert.equal(next.name.generation, generation)
    assert.deepEqual(managerView(retired.s), expected(next, 2, false))
  },

  'UMG-016'() {
    const { retired, stayed } = umg008()
    const { s, before } = retired, pack = s.pack
    const list = runQuery(s, { type: 'pack-coaches' })
    assert.equal(list.kind, 'coach-list')
    assertViewShape(list)
    assert.deepEqual(list, { ...coachListView(pack, s.world.seed), free: offered(s.world, pack) })
    assert.ok(!(list as { free: number[] }).free.includes(before.coachId), 'the coach who just retired waits for the next season')
    const first = pack.pack.coaches.find((c) => c.id === offered(s.world, pack)[0])!, dna = first.person as DnaId
    const names = [0, 1, 2].map((n) => runQuery(s, { type: 'next-manager-name', coachId: first.id, n }))
    names.forEach((v, n) => {
      assertViewShape(v)
      assert.deepEqual(v, {
        kind: 'manager-name', coachId: first.id, n, firstName: userCoachFirstName(pack, s.world.seed, n, 2),
        dnaCode: pack.personById.get(dna)!.dnaCode, generation: (s.world.bank.generations[dna] ?? 0) + 1,
      })
    })
    const code = (v: unknown) => (v as { kind: string; code?: string }).code
    assert.equal(code(runQuery(s, { type: 'next-manager-name', coachId: 999, n: 0 })), 'unknown-coach')
    assert.equal(code(runQuery(stayed.s, { type: 'next-manager-name', coachId: first.id, n: 0 })), 'wrong-phase')
    const one = names[1] as { firstName: string; generation: number }
    ok(s, { type: 'choose-coach', coachId: first.id, firstName: one.firstName })
    assert.deepEqual(s.world.userManager!.name, { firstName: one.firstName, dnaCode: pack.personById.get(dna)!.dnaCode, generation: one.generation })
  },

  'UMG-017'() {
    const pack = synthetic()
    const s = career(pack, { seed: 'umg-017', userClubId: pack.league.clubIds[0], ...testUser(pack) })
    ok(s, { type: 'auto-complete-draft' })
    const chance = () => (runQuery(s, { type: 'career' }) as { manager: { age: number; retireChance: number | null } }).manager
    for (const [age, want] of [[35, null], [55, null], [56, coachRetireProbability(57)], [57, 0.041], [70, coachRetireProbability(71)]] as const) {
      s.world.userManager!.birthSeason = s.world.season - age
      assert.equal(chance().age, age)
      if (want === null) assert.equal(chance().retireChance, null, `at ${age}`)
      else assert.ok(Math.abs(chance().retireChance! - want) < 1e-9, `at ${age}: ${chance().retireChance} against ${want}`)
    }
    assert.ok(Math.abs(coachRetireProbability(57) - 0.031) < 1e-9 && Math.abs(coachRetireProbability(71) - 0.171) < 1e-9, 'WM-223: 2.1% at 56, then 1 point a year')
    const { retired } = umg008()
    assert.equal((runQuery(retired.s, { type: 'career' }) as { manager: { retireChance: number | null } }).manager.retireChance, null, 'once he retired')
  },

  // the newspaper story of the retirement, the lead of the summer day-1 issue, and its place when a sacking leads
  'UMG-018'() {
    const pack = synthetic()
    const issueOf = (s: Session) => s.world.press!.issues.at(-1)!
    const stayed = retiredCareer(pack, 'umg-008', false, true)
    for (const i of stayed.s.world.press!.issues) for (const x of [i.lead, ...i.sections.flatMap((y) => y.items)]) assert.notEqual(x?.kind, 'manager-retired', 'no story for a manager who stayed')
    const { s, before, club } = retiredCareer(pack, 'umg-008', true, true)
    const w = s.world, record = w.history.retiredCoaches.length - 1, rec = w.history.retiredCoaches[record]
    assert.ok(rec.user && rec.dnaId === before.dnaId)
    assert.deepEqual(issueOf(s).key, { kind: 'window', season: 2, window: 'summer', day: 1 })
    assert.deepEqual(issueOf(s).lead, { kind: 'manager-retired', record, clubId: club })
    const lead = () => {
      const v = runQuery(s, { type: 'newspaper' })
      assertViewShape(v)
      return (v as unknown as { issue: { lead: Record<string, unknown> } }).issue.lead
    }
    const here = rec.seasons.filter((r) => r.clubId === club).map((r) => r.season)
    assert.deepEqual(here, [1])
    const want = (trophies: number) => ({
      kind: 'manager-retired', key: 'manager-retired', case: trophies ? 'honours' : 'plain', name: { firstName: before.name.firstName, dnaCode: before.name.dnaCode,
        generation: before.name.generation, dnaName: pack.personById.get(before.dnaId)!.knownAs, dnaPrimeYear: pack.dnaById.get(before.dnaId)?.primeYear ?? null },
      clubId: club, age: 2 - before.birthSeason, seasons: 1, trophies,
    })
    const won = rec.trophies.filter((t) => here.includes(t.season)).length
    const v = lead()
    assert.equal((v.club as { name: string }).name, pack.clubById.get(club)!.name)
    assert.deepEqual({ ...v, club: undefined }, { ...want(won), club: undefined })
    // a trophy of a season at another club is not his here; one of his season here is
    rec.trophies.push({ season: 1 as never, competition: 13 }, { season: 0 as never, competition: 12 })
    rec.seasons.push({ season: 0 as never, clubId: (club + 1) as ClubId })
    assert.deepEqual({ ...lead(), club: undefined }, { ...want(won + 1), club: undefined })
    rec.trophies.splice(-2); rec.seasons.pop()
    // with a sacking at the same rollover, user-sacked leads and his farewell heads the retirements
    const t = sessionOf(pack, structuredClone(w)), tw = t.world
    tw.press!.pending = []
    tw.userClubId = null
    tw.noClub = { league: 0, offers: [] }
    collect(t, [{ type: 'user-sacked' }, { type: 'user-manager-retired', coachId: before.coachId, dnaId: before.dnaId, returnsSeason: 4 as never }])
    const issue = publishIssue(t, { kind: 'window', season: 2, window: 'summer', day: 1 })
    assert.deepEqual(issue.lead, { kind: 'user-sacked', clubId: club })
    const retirements = issue.sections.find((x) => x.id === 'retirements')!
    assert.deepEqual(retirements.items[0], { kind: 'manager-retired', record, clubId: club })
    assert.equal(retirements.items.filter((x) => x.kind === 'manager-retired').length, 1)
  },

  // WM-233: the pick leaves out every coach with a living clone and every one a clone of whom retired at the season's end just passed
  'UMG-019'() {
    const { s, before } = retiredCareer(official(), 'umg-019-l', true)
    const pack = s.pack, w = s.world
    const list = runQuery(s, { type: 'pack-coaches' })
    assert.equal(list.kind, 'coach-list')
    assert.deepEqual(list, { ...coachListView(pack, w.seed), free: offered(w, pack) })
    const free = (list as { free: number[] }).free
    const clones = Object.values(w.clones)
    const alive = (dna: number) => playerDna(w).has(dna) || coachDna(w).has(dna)
    const retiredAt1 = (dna: number, user: boolean | null) =>
      (user === null ? Object.values(w.history.retired) : w.history.retiredCoaches.filter((r) => r.user === user)).some((r) => r.dnaId === dna && r.retiredSeason === 1)
    const cases: [string, number | undefined, string][] = [
      ['a player clone at a club', byId(pack).find((c) => clones.some((x) => x.dnaId === c.person && x.clubId !== null))?.id, 'coach-alive'],
      ['a player clone without a club', byId(pack).find((c) => clones.some((x) => x.dnaId === c.person && x.clubId === null))?.id, 'coach-alive'],
      ['a coach clone', byId(pack).find((c) => coachDna(w).has(c.person))?.id, 'coach-alive'],
      ['the user\'s manager retired', before.coachId, 'just-retired'],
      ['a coach clone retired', byId(pack).find((c) => !alive(c.person) && retiredAt1(c.person, false))?.id, 'just-retired'],
      ['a player clone retired', byId(pack).find((c) => !alive(c.person) && retiredAt1(c.person, null))?.id, 'just-retired'],
    ]
    for (const [what, coachId, code] of cases) {
      assert.ok(coachId !== undefined, `the career holds a coach of ${what}`)
      assert.ok(!free.includes(coachId), `${what}: not offered`)
      refused(s, { type: 'choose-coach', coachId }, code)
    }
    assert.ok(free.length > 0 && free.length < pack.pack.coaches.length)
  },

  // WM-233: at the pick of a later season the coaches whose clone retired at an earlier season's end are offered again
  'UMG-020'() {
    const { s, before } = retiredCareer(synthetic(), 'umg-020', true)
    const pack = s.pack
    const second = offered(s.world, pack)[0]
    ok(s, { type: 'choose-coach', coachId: second })
    const u = stream(s.world.seed, 'user-coach-retire', 2).next()
    let age = 36
    for (; coachRetireProbability(age) <= u; age++) if (age > 200) assert.fail(`no age retires him on the draw ${u}`)
    s.world.userManager!.birthSeason = 3 - age   // his age after ageing, in season 3
    s.world.phase = { kind: 'season-end', stage: { name: 'summary' } }
    s.world.history.seasons.push(recordSeason(s))
    ok(s, { type: 'continue' })
    while (s.world.phase.kind === 'season-end') ok(s, { type: 'auto-draft-youth' })
    const w = s.world
    assert.equal(w.season, 3)
    assert.equal(w.retiredManager?.coachId, second)
    const free = (runQuery(s, { type: 'pack-coaches' }) as { free: number[] }).free
    assert.deepEqual(free, offered(w, pack))
    const alive = (dna: number) => playerDna(w).has(dna) || coachDna(w).has(dna)
    const earlier = [...Object.values(w.history.retired), ...w.history.retiredCoaches].filter((r) => r.retiredSeason === 1 && !alive(r.dnaId)).map((r) => r.dnaId as number)
    assert.ok(earlier.includes(before.dnaId))
    for (const c of byId(pack).filter((c) => earlier.includes(c.person))) assert.ok(free.includes(c.id), `coach ${c.id}, retired at season 1's end, offered again`)
    for (const c of byId(pack).filter((c) => justRetired(w).has(c.person))) assert.ok(!free.includes(c.id), `coach ${c.id}, retired at season 2's end, not offered`)
    refused(s, { type: 'choose-coach', coachId: second }, 'just-retired')
    ok(s, { type: 'choose-coach', coachId: before.coachId, firstName: 'Roberto' })
    assert.deepEqual(w.userManager!.name, { firstName: 'Roberto', dnaCode: pack.personById.get(before.dnaId)!.dnaCode, generation: 2 })
    assert.equal(w.bank.generations[before.dnaId], 2)
  },

  // WM-257: the parts the user leaves to his manager.
  'UMG-021': () => delegation.umg021(),
  'UMG-022': () => delegation.umg022(),
  'UMG-023': () => delegation.umg023(),
  'UMG-024': () => delegation.umg024(),
  'UMG-025': () => delegation.umg025(),
  'UMG-026': () => delegation.umg026(),
  'UMG-027': () => delegation.umg027(),
  'UMG-028': () => delegation.umg028(),
  'UMG-029': () => delegation.umg029(),
  'UMG-030': () => delegation.umg030(),
  'UMG-031': () => delegation.umg031(),
  'UMG-032': () => delegation.umg032(),
  'UMG-033': () => delegation.umg033(),
  'UMG-034': () => policies.umg034(),
  'UMG-035': () => policies.umg035(),
  'UMG-036': () => policies.umg036(),
  'UMG-037': () => policies.umg037(),
  'UMG-038': () => policies.umg038(),
  'UMG-039': () => policies.umg039(),
  'UMG-040': () => policies.umg040(),
}
