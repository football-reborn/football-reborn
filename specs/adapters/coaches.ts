// Executes specs/coaches.tsv against packages/engine (the coach clones of the four-league world, their draw at New Career,
// their retirement and replacement at the rollover, the empty benches and the job offers). Expected draws, ages, names, orders
// and retirements are recomputed here from the rows' rules and the keyed streams, never read back from the engine. The rows read
// one four-league career on the official pack after its draft, and the same career through 30 rollovers with each season's
// results set by hand (no match is played), both computed once. Rows COA-017…COA-021 read the 20-club fixture on the
// synthetic pack: its coach clones (DEC-77), each one's formation (WM-227) and the rules that read a manager at the AI clubs
// (WM-228…WM-230).
import assert from 'node:assert/strict'

import { answer, apply as applyHarness } from '../../packages/engine/harness/metrics.ts'
import {
  coachStyle, knowledgeTerm, styleTerm, FORMATION_IDS, WM75, WM240, WM285, addClone, addCoach, ageOf, aiUpkeep, applyCommand, autoLineup, buildDerived, buildPackIndex, careerWorld, clubStrength, coachFormation, coachFormations, coachTerm,
  createCareer, enterSummary, fillBenches, formationLineup, formationLineups, lineupMeans, liveFactor, managerOf, managersOf, marketDay, matchdayLineups, nameCoach, nextStep, openMatch,
  openingLineups, rollover, schedule, standings, startYouthDraft, stream, teamPhases, worldHash, youthBonus,
  type Board, type CoachClone, type CoachId, type CoachRecord, type UserManager, type ClubId, type Command, type DnaId, type EngineEvent, type FormationId, type LeagueMeans, type Lineup, type ManagerTerms,
  type MatchContext, type MatchResult, type MatchState, type PackIndex, type Session, type World,
} from '../../packages/engine/src/index.ts'
import { familiarityOf, familiarityWeight } from '../../packages/engine/src/familiarity.ts'
import { syntheticRuntimePack, testUser } from '../../packages/engine/test/synthetic-pack.ts'
import { coa028, coa029, coa030 } from '../../packages/engine/test/opponent-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { almanacClubs, official } from './draft.ts'

const SEED = 'coa'
const COACHES = 200
const ROLLOVERS = 30
const AGE_FROM = 35, AGE_TO = 70, NEW_AGE = 35
const COOLDOWN = 3   // WM-40
const FAMILIARITY = 0.006   // WM-254: the familiarity term's F
const LEAST = 38   // WM-254: a formation not stored, or stored under 38, reads 38

function ok(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
const copyOf = (world: World): Session => {
  const w = structuredClone(world)
  return { pack: official(), world: w, derived: buildDerived(w), journal: [], version: 0 }
}

// ---------- reading the world ----------

const coachesOf = (w: World): CoachClone[] => Object.values(w.coaches ?? {}).sort((a, b) => a.id - b.id)
const aiClubs = (w: World): ClubId[] => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const tierOf = (w: World, k: ClubId) => w.divisions.findIndex((v) => v.clubIds.includes(k)) % 2
const leagueOf = (w: World, k: ClubId) => w.leagues.findIndex((l) => l.clubIds.includes(k))
const playerDna = (w: World) => new Set<number>(Object.values(w.clones).map((c) => c.dnaId))
// the user's manager is a living clone of his DNA (WM-14, WM-233)
const userDna = (w: World) => (w.userManager ? [w.userManager.dnaId as number] : [])
const cooling = (w: World) => new Set<number>(Object.keys(w.bank.cooldownUntil).map(Number))
let starsMap: Map<number, number> | null = null
const starsOf = (person: number) => (starsMap ??= new Map(official().pack.coaches.map((c) => [c.person, c.stars]))).get(person)!
let persons: number[] | null = null
const coachPersons = () => (persons ??= [...new Set(official().pack.coaches.map((c) => c.person))].sort((a, b) => a - b))
const byStars = (a: CoachClone, b: CoachClone) => starsOf(b.dnaId) - starsOf(a.dnaId) || a.id - b.id
const firstWord = (name: string) => {
  const words = name.trim().split(/\s+/)
  return words[0] === 'El' && words.length > 1 ? `${words[0]} ${words[1]}` : words[0]
}
/** n DNA without replacement, one weight each: one uniform each over `cands` (ascending), the pick at place ⌊u × left⌋. */
function uniformDraw(cands: readonly number[], n: number, seedParts: [string, ...(string | number)[]]): number[] {
  const rng = stream(...seedParts)
  const left = [...cands]
  return Array.from({ length: n }, () => left.splice(Math.floor(rng.next() * left.length), 1)[0])
}
/** The coach table of COA-008, in %, at an age after ageing. */
const table = (age: number) => Math.min(95, age <= 35 ? 0 : age <= 56 ? 0.1 * (age - 35) : 2.1 + (age - 56))

// ---------- the career after its draft ----------

let drafted: { world: World; atTurn: World } | null = null
function career(): { world: World; atTurn: World } {
  if (!drafted) {
    const pack = official()
    const shape = careerWorld(pack, SEED)
    const heritage = (k: ClubId) => pack.clubById.get(k)!.heritage
    const user = [...shape.leagues[0].clubIds].sort((a, b) => heritage(b) - heritage(a) || a - b)[0]
    const s = createCareer(pack, { seed: SEED, league: 0, userClubId: user, clubs: almanacClubs(), ...testUser(pack) })
    assert.ok(!('error' in s), JSON.stringify(s))
    assert.equal(s.world.phase.kind, 'draft', "createCareer stops on the user's first draft turn")
    const atTurn = structuredClone(s.world)
    ok(s, { type: 'auto-complete-draft' })
    drafted = { world: s.world, atTurn }
  }
  return drafted
}

// ---------- 30 rollovers ----------

const won = (index: number, home: boolean): MatchResult => ({
  fixture: index, homeGoals: home ? 1 : 0, awayGoals: home ? 0 : 1, scorers: [], goalMinutes: [], injuries: [], ratings: { home: [], away: [] },
  lineups: { home: { formation: '4-4-2', starters: [] }, away: { formation: '4-4-2', starters: [] } }, substitutions: [], cards: [], added: [0, 0], shootout: false,
})
/** The season's results by hand: each division's clubs shuffled by stream(seed, 'coa-table', season, division), the user's club last when `userLast`. */
function setSeason(s: Session, userLast: boolean): void {
  const w = s.world
  w.divisions.forEach((v, d) => {
    const order = [...v.clubIds]
    stream(w.seed, 'coa-table', w.season, d).shuffle(order)
    if (userLast && w.userClubId !== null && order.includes(w.userClubId)) order.push(...order.splice(order.indexOf(w.userClubId), 1))
    const place = new Map(order.map((k, i) => [k, i]))
    const st = w.seasonState.divisions[d]
    st.results = schedule(st.positions).map((f) => won(f.index, place.get(f.homeId)! < place.get(f.awayId)!))
  })
  w.phase = { kind: 'season-end', stage: { name: 'summary' } }
  enterSummary(s)
}

interface Turn {
  ended: number
  preSummary: CoachClone[]             // the coaches before entering the summary (WM-238)
  userBefore: UserManager | null       // the user's manager before the rollover, his summary row written
  won: Map<number, number[]>           // the clubs that won a competition this season, and those competitions
  placed: Map<ClubId, { place: number; division: number }>   // G366: each club's final place and division in the season played
  recordsBefore: CoachRecord[]         // history.retiredCoaches before the rollover
  records: CoachRecord[]               // history.retiredCoaches after it
  before: CoachClone[]                 // the coaches before the rollover
  nextBefore: number
  events: EngineEvent[]                // rollover()'s
  after: CoachClone[]                  // the coaches right after rollover()
  blockedAtDraw: Set<number>           // DNA living or cooling when the new coaches were drawn
  coolingAfter: Record<number, number>
  user: ClubId | null
  ai: ClubId[]
  order: Map<ClubId, [number, number, number]>   // tier, rank, league after the rollover
  twoLiving: number[]                  // DNA with two living clones: after rollover(), after the youth draft
  livingCooling: number[]
  livingAfterYouth: Set<number>
  accept?: { club: ClubId; manager: CoachClone | null; events: EngineEvent[]; after: CoachClone[]; before: { managers: number; free: number }; world: { managers: number; free: number; userManager: unknown }; adaptation: number }
  adaptBefore: Map<ClubId, number>     // WM-240: every club's adaptation right before rollover()
  adaptAfter: Map<ClubId, number>      // and right after it
  famBefore: Map<ClubId, Record<string, number> | undefined>   // WM-254: every club's familiarity right before rollover()
  famAfter: Map<ClubId, Record<string, number> | undefined>    // and right after it
  formationsAfter: Map<ClubId, FormationId[] | null>           // each club's manager's formations right after it, preferred first
  boardsBefore: Record<ClubId, Board>  // WM-285: the boards before the rollover, whose asked and sacked lists the bench round reads
  popularityAfter: Map<ClubId, number> // each club's popularity after the rollover, as the bench round reads it
  reputationAfter: Map<CoachId, number> // each coach's reputation after the rollover, as the bench round reads it
}
/** WM-254: every club's familiarity by club id, as stored. */
const familiarityAt = (w: World): Map<ClubId, Record<string, number> | undefined> =>
  new Map((Object.keys(w.clubs).map(Number) as ClubId[]).map((k) => [k, structuredClone((w.clubs[k] as { familiarity?: Record<string, number> }).familiarity)]))
const twoLiving = (w: World): number[] => {
  const seen = new Map<number, number>()
  for (const d of [...Object.values(w.clones).map((c) => c.dnaId), ...coachesOf(w).map((c) => c.dnaId)]) seen.set(d, (seen.get(d) ?? 0) + 1)
  return [...seen].filter(([, n]) => n > 1).map(([d]) => d)
}
const livingCooling = (w: World): number[] => {
  const cool = cooling(w)
  return [...playerDna(w), ...coachesOf(w).map((c) => c.dnaId)].filter((d) => cool.has(d))
}

/** WM-240: every club's adaptation to its manager, by club id. */
const adaptationOf = (w: World): Map<ClubId, number> => new Map((Object.keys(w.clubs).map(Number) as ClubId[]).map((k) => [k, w.clubs[k].adaptation]))

let run: { turns: Turn[]; world: World } | null = null
export function rollovers(): { turns: Turn[]; world: World } {
  if (run) return run
  const s = copyOf(career().world)
  const turns: Turn[] = []
  for (let y = 0; y < ROLLOVERS; y++) {
    const preSummary = structuredClone(coachesOf(s.world))
    setSeason(s, y < 2)
    const w = s.world
    const ended = w.season
    const before = structuredClone(coachesOf(w))
    const userBefore = structuredClone(w.userManager)
    const recordsBefore = structuredClone(w.history.retiredCoaches ?? [])
    const won = wonIn(w)
    const placed = new Map<ClubId, { place: number; division: number }>()
    w.divisions.forEach((_, division) => standings(w, Infinity, division).forEach((row, i) => placed.set(row.clubId, { place: i + 1, division })))
    const nextBefore = w.nextCoachId!
    const adaptBefore = adaptationOf(w), famBefore = familiarityAt(w)
    const boardsBefore = structuredClone(w.boards ?? {}) as Record<ClubId, Board>
    const events = rollover(s)
    const adaptAfter = adaptationOf(w), famAfter = familiarityAt(w), managersAfter = managersOf(w, s.pack)
    const formationsAfter = new Map((Object.keys(w.clubs).map(Number) as ClubId[]).map((k) => [k, managersAfter(k) ? [...managersAfter(k)!.formations] : null]))
    const after = structuredClone(coachesOf(w))
    const popularityAfter = new Map((Object.keys(w.clubs).map(Number) as ClubId[]).map((k) => [k, w.clubs[k].popularity]))
    const reputationAfter = new Map(after.map((c) => [c.id, c.reputation ?? 0]))
    const newcomers = new Set(after.filter((c) => c.id >= nextBefore).map((c) => c.dnaId))
    const blockedAtDraw = new Set<number>([...playerDna(w), ...userDna(w), ...after.filter((c) => !newcomers.has(c.dnaId)).map((c) => c.dnaId), ...cooling(w)])
    const turn: Turn = {
      ended, preSummary, userBefore, won, placed, recordsBefore, records: structuredClone(w.history.retiredCoaches ?? []), before, nextBefore, events, after, blockedAtDraw, coolingAfter: { ...w.bank.cooldownUntil }, user: w.userClubId, ai: aiClubs(w),
      order: new Map(aiClubs(w).map((k) => [k, [tierOf(w, k), w.rank[k], leagueOf(w, k)]])),
      twoLiving: twoLiving(w), livingCooling: livingCooling(w), livingAfterYouth: new Set(), adaptBefore, adaptAfter, famBefore, famAfter, formationsAfter,
      boardsBefore, popularityAfter, reputationAfter,
    }
    if (w.userClubId !== null) aiUpkeep(s, w.userClubId)   // the user's club keeps WM-42's upkeep, as the harness does (WM-114)
    startYouthDraft(s)
    while (w.phase.kind === 'season-end') ok(s, { type: 'auto-draft-youth' })
    turn.twoLiving.push(...twoLiving(w))
    turn.livingCooling.push(...livingCooling(w))
    turn.livingAfterYouth = new Set([...playerDna(w), ...coachesOf(w).map((c) => c.dnaId)])
    if (w.userClubId === null && w.noClub!.offers.length) {
      const club = w.noClub!.offers[0].clubId
      const pre = coachesOf(w)
      const manager = structuredClone(pre.find((c) => c.clubId === club) ?? null)
      const before = { managers: pre.filter((c) => c.clubId !== null).length, free: pre.filter((c) => c.clubId === null).length }
      const evs = ok(s, { type: 'accept-offer', offerId: w.noClub!.offers[0].offerId })
      const now = coachesOf(w)
      turn.accept = {
        club, manager, events: evs, after: structuredClone(now),
        before,
        world: { managers: now.filter((c) => c.clubId !== null).length, free: now.filter((c) => c.clubId === null).length, userManager: managerOf(w, club) },
        adaptation: w.clubs[club].adaptation,
      }
    }
    turns.push(turn)
  }
  run = { turns, world: s.world }
  return run
}
/** WM-238: each club that won a competition in the season just recorded, with the competitions: a division's champion, a cup's winner (8–13). */
function wonIn(w: World): Map<number, number[]> {
  const rec = w.history.seasons[w.history.seasons.length - 1]
  const won = new Map<number, number[]>()
  const add = (k: number, c: number) => won.set(k, [...(won.get(k) ?? []), c])
  rec.champions!.forEach((k, d) => add(k, d))
  for (const c of rec.cups ?? []) add(c.winnerId, c.cup.kind === 'league' ? 8 + c.cup.league : 12 + c.cup.cup)
  return won
}
type Of<E, T> = E extends { type: infer U } ? (T extends U ? E : never) : never   // club-left shares its member with club-entered
const ofType = <T extends EngineEvent['type']>(events: readonly EngineEvent[], type: T) =>
  events.filter((e): e is Of<EngineEvent, T> => e.type === type)

/**
 * WM-224, WM-285: replays a rollover's bench round (key `r`, the user left out): the clubs with no manager but the user's,
 * in WM-224's order (tier, then rank, then league), ask one candidate each — the free coach clone it has not asked for this
 * bench and did not sack in this season or the one before, whose reputation is nearest the club's popularity, ties to the
 * higher reputation then the lower coach id — and appoint him (coach-appointed) when one draw of
 * stream(seed, 'bench', season, 'r', club) falls below clamp(0.95 − 0.01 × max(0, reputation − popularity), 0.3, 0.95);
 * otherwise the club stays empty and records him as asked. Returns the expected coach-appointed events in order and the
 * clubs left with no manager.
 */
function replayBenchRound(t: Turn): { events: EngineEvent[]; empty: ClubId[] } {
  const appointed = new Set(ofType(t.events, 'coach-appointed').map((e) => e.coachId))
  const pre = t.after.map((c) => (appointed.has(c.id) ? { ...c, clubId: null } : { ...c }))
  const free = pre.filter((c) => c.clubId === null)
  const held = new Set(pre.filter((c) => c.clubId !== null).map((c) => c.clubId!))
  const boards = new Map<ClubId, Board>(Object.entries(t.boardsBefore).map(([k, b]) => [Number(k) as ClubId, structuredClone(b)]))
  for (const e of ofType(t.events, 'coach-retired')) {
    for (const b of boards.values()) {
      b.sacked = b.sacked.filter((x) => x.coachId !== e.coachId)
      b.asked = b.asked.filter((id) => id !== e.coachId)
    }
  }
  for (const e of ofType(t.events, 'club-left')) boards.delete(e.clubId)
  for (const e of ofType(t.events, 'club-entered')) boards.delete(e.clubId)
  const empty = t.ai.filter((k) => !held.has(k)).sort((a, b) => {
    const [ta, ra, la] = t.order.get(a)!, [tb, rb, lb] = t.order.get(b)!
    return ta - tb || ra - rb || la - lb
  })
  const events: EngineEvent[] = []
  const left: ClubId[] = []
  for (const k of empty) {
    const board = boards.get(k)
    const asked = board?.asked ?? []
    const sacked = (board?.sacked ?? []).filter((x) => x.season >= t.ended)   // world.season at the round is ended + 1
    const pop = t.popularityAfter.get(k)!
    const cands = free.filter((c) => c.clubId === null && !asked.includes(c.id) && !sacked.some((x) => x.coachId === c.id))
      .sort((a, b) => Math.abs(t.reputationAfter.get(a.id)! - pop) - Math.abs(t.reputationAfter.get(b.id)! - pop)
        || t.reputationAfter.get(b.id)! - t.reputationAfter.get(a.id)! || a.id - b.id)
    if (!cands.length) { left.push(k); continue }
    const c = cands[0], rep = t.reputationAfter.get(c.id)!
    const draw = stream(SEED, 'bench', t.ended + 1, 'r', k).next()
    const chance = Math.min(WM285.accept, Math.max(WM285.floor, WM285.accept - WM285.perPoint * Math.max(0, rep - pop)))
    if (draw < chance) {
      c.clubId = k
      events.push({ type: 'coach-appointed', coachId: c.id, clubId: k })
    } else {
      left.push(k)
      if (board) board.asked.push(c.id)
    }
  }
  return { events, empty: left }
}

// ---------- rows ----------

export const rows: RowExecutors = {
  'COA-001'() {
    const w = career().world
    const cs = coachesOf(w)
    assert.equal(cs.length, COACHES)
    assert.deepEqual(cs.map((c) => c.id), Array.from({ length: COACHES }, (_, i) => i + 1))
    assert.equal(w.nextCoachId, COACHES + 1)
    const ai = aiClubs(w)
    assert.equal(ai.length, 159)
    for (const k of ai) assert.equal(cs.filter((c) => c.clubId === k).length, 1, `club ${k} has one manager`)
    assert.equal(cs.filter((c) => c.clubId === w.userClubId).length, 0, "no manager at the user's club")
    assert.equal(cs.filter((c) => c.clubId === null).length, 41)
    for (const k of ai) {
      const c = cs.find((x) => x.clubId === k)!
      assert.deepEqual(managerOf(w, k), { id: c.id, name: c.name, age: w.season - c.birthSeason, dnaId: c.dnaId }, `managerOf(${k})`)
    }
    assert.equal(managerOf(w, w.userClubId!), null)
  },

  'COA-002'() {
    const { world: w, atTurn } = career()
    assert.equal(Object.keys(atTurn.coaches ?? {}).length, 0, "no coach at the user's first draft turn")
    const blocked = new Set([...playerDna(w), ...userDna(w), ...cooling(w)])
    const expected = uniformDraw(coachPersons().filter((p) => !blocked.has(p)), COACHES, [SEED, 'coach-draw'])
    assert.deepEqual(coachesOf(w).map((c) => c.dnaId), expected)
    const levels = new Set(coachesOf(w).map((c) => starsOf(c.dnaId)))
    assert.ok(levels.size >= 3, `the draw reaches several star levels (${[...levels].join(', ')})`)
  },

  'COA-003'() {
    const w = career().world
    const sorted = [...coachesOf(w)].sort(byStars)
    const rng = stream(SEED, 'coach-bench')
    const tier = (t: number) => {
      const ks = aiClubs(w).filter((k) => tierOf(w, k) === t)
      rng.shuffle(ks)
      return ks
    }
    const prima = tier(0), secunda = tier(1)
    assert.deepEqual([prima.length, secunda.length], [79, 80])
    const expected = new Map<number, ClubId | null>(sorted.map((c, i) => [c.id, i < 79 ? prima[i] : i < 159 ? secunda[i - 79] : null]))
    for (const c of coachesOf(w)) assert.equal(c.clubId, expected.get(c.id), `coach ${c.id}`)
    const starsAt = (pred: (c: CoachClone) => boolean) => coachesOf(w).filter(pred).map((c) => starsOf(c.dnaId))
    const managers = starsAt((c) => c.clubId !== null)
    assert.ok(Math.min(...starsAt((c) => c.clubId !== null && tierOf(w, c.clubId) === 0)) >= Math.max(...starsAt((c) => c.clubId !== null && tierOf(w, c.clubId) === 1)))
    assert.ok(Math.min(...managers) >= Math.max(...starsAt((c) => c.clubId === null)))
  },

  'COA-004'() {
    const w = career().world
    const rng = stream(SEED, 'coach-age')
    for (const c of coachesOf(w)) {
      const age = rng.int(AGE_FROM, AGE_TO)
      assert.equal(c.birthSeason, 1 - age, `coach ${c.id}`)
    }
  },

  'COA-005'() {
    const pack = official()
    const w = structuredClone(career().world)
    const donors = [...new Set(pack.pack.players.map((p) => p.person))].sort((a, b) => a - b)
    const person = new Map(pack.pack.people.map((p) => [p.id, p]))
    for (const c of coachesOf(w)) {
      const donor = donors[stream(SEED, 'coach-name', c.id).int(0, donors.length - 1)]
      assert.deepEqual(c.name, { firstName: firstWord(person.get(donor)!.firstName), dnaCode: person.get(c.dnaId)!.dnaCode, generation: w.bank.generations[c.dnaId] }, `coach ${c.id}`)
      assert.ok(c.name.generation >= 1)
    }
    const living = new Set([...playerDna(w), ...coachesOf(w).map((c) => c.dnaId), ...cooling(w)])
    const dna = coachPersons().find((p) => pack.dnaById.has(p as DnaId) && !living.has(p))! as DnaId
    w.bank.generations[dna] = 2
    assert.equal(nameCoach(w, pack, dna, 201 as CoachId).generation, 3)
    assert.equal(addClone(w, pack, pack.dnaById.get(dna)!, 20).name.generation, 4)
  },

  'COA-006'() {
    assert.deepEqual(twoLiving(career().world), [], 'New Career')
    assert.deepEqual(livingCooling(career().world), [], 'New Career')
    for (const t of rollovers().turns) {
      assert.deepEqual(t.twoLiving, [], `rollover after season ${t.ended}`)
      assert.deepEqual(t.livingCooling, [], `rollover after season ${t.ended}`)
    }
  },

  'COA-007'() {
    const { turns } = rollovers()
    let sacked = 0
    for (const t of turns) {
      const replay = replayBenchRound(t)
      assert.equal(t.after.length, COACHES, `season ${t.ended + 1}`)
      const counts = new Map<ClubId, number>()
      for (const c of t.after) if (c.clubId !== null) counts.set(c.clubId, (counts.get(c.clubId) ?? 0) + 1)
      for (const [k, n] of counts) assert.equal(n, 1, `club ${k} holds one manager after season ${t.ended}`)
      if (t.user !== null) assert.equal(counts.get(t.user) ?? 0, 0, `no manager at the user's club after season ${t.ended}`)
      const empty = new Set(replay.empty)
      for (const k of t.ai) assert.equal(counts.has(k), !empty.has(k), `club ${k} after season ${t.ended}`)
      const managers = t.after.filter((c) => c.clubId !== null).length
      const free = t.after.filter((c) => c.clubId === null).length
      assert.equal(managers + free, COACHES, `managers and free coaches after season ${t.ended}`)
      if (t.user === null) sacked++
      if (t.accept) {
        const had = t.accept.manager !== null
        assert.deepEqual([t.accept.world.managers, t.accept.world.free], [t.accept.before.managers - (had ? 1 : 0), t.accept.before.free + (had ? 1 : 0)], `after accepting an offer after season ${t.ended}`)
      }
    }
    assert.ok(sacked > 0, 'a rollover sacks the user')
  },

  'COA-008'() {
    let n = 0
    for (const t of rollovers().turns) {
      const expected = t.before.filter((c) => stream(SEED, 'coach-retire', t.ended, c.id).next() < table(t.ended + 1 - c.birthSeason) / 100)
      const retired = ofType(t.events, 'coach-retired')
      assert.deepEqual(retired, expected.map((c) => ({ type: 'coach-retired', coachId: c.id, dnaId: c.dnaId, clubId: c.clubId, returnsSeason: t.ended + COOLDOWN })), `after season ${t.ended}`)
      for (const c of expected) assert.ok(!t.after.some((x) => x.id === c.id), `coach ${c.id} is gone`)
      n += retired.length
    }
    assert.ok(n > 0, 'coaches retire')
  },

  'COA-009'() {
    const { turns } = rollovers()
    let checked = 0
    turns.forEach((t, i) => {
      for (const e of ofType(t.events, 'coach-retired')) {
        assert.equal(t.coolingAfter[e.dnaId], t.ended + COOLDOWN)
        for (const u of turns.slice(i + 1)) {
          if (u.ended + 1 < t.ended + COOLDOWN) {
            assert.equal(u.coolingAfter[e.dnaId], t.ended + COOLDOWN, `DNA ${e.dnaId} still cooling in season ${u.ended + 1}`)
            assert.ok(!u.livingAfterYouth.has(e.dnaId), `DNA ${e.dnaId} has no clone before season ${t.ended + COOLDOWN}`)
          } else if (u.ended + 1 === t.ended + COOLDOWN) {
            assert.equal(u.coolingAfter[e.dnaId], undefined, `DNA ${e.dnaId} back in the bank at season ${t.ended + COOLDOWN}`)
            checked++
          }
        }
      }
    })
    assert.ok(checked > 0, 'a retired coach DNA returns within the run')
  },

  'COA-010'() {
    for (const t of rollovers().turns) {
      const n = ofType(t.events, 'coach-retired').length
      const fresh = t.after.filter((c) => c.id >= t.nextBefore)
      assert.deepEqual(fresh.map((c) => c.id), Array.from({ length: n }, (_, i) => t.nextBefore + i), `after season ${t.ended}`)
      for (const c of fresh) {
        assert.equal(t.ended + 1 - c.birthSeason, NEW_AGE)
        const appointed = ofType(t.events, 'coach-appointed').find((e) => e.coachId === c.id)
        assert.equal(c.clubId, appointed ? appointed.clubId : null)
      }
      const cands = coachPersons().filter((p) => !t.blockedAtDraw.has(p))
      assert.deepEqual(fresh.map((c) => c.dnaId), uniformDraw(cands, n, [SEED, 'coach-draw', t.ended]), `after season ${t.ended}`)
    }
  },

  'COA-011'() {
    let n = 0
    for (const t of rollovers().turns) {
      const appointed = ofType(t.events, 'coach-appointed')
      assert.deepEqual(appointed, replayBenchRound(t).events, `after season ${t.ended}`)
      n += appointed.length
    }
    assert.ok(n > 0, 'benches are filled')
  },

  'COA-012'() {
    for (const t of rollovers().turns) {
      const left = ofType(t.events, 'club-left').map((e) => e.clubId)
      const retired = new Set(ofType(t.events, 'coach-retired').map((e) => e.coachId))
      assert.equal(left.length, 12)
      const freed = ofType(t.events, 'coach-freed')
      const expected = t.before.filter((c) => c.clubId !== null && left.includes(c.clubId) && !retired.has(c.id))
      assert.deepEqual(freed, expected.map((c) => ({ type: 'coach-freed', coachId: c.id, clubId: c.clubId! })), `after season ${t.ended}`)
      const replayed = new Set(ofType(replayBenchRound(t).events, 'coach-appointed').map((e) => e.clubId))
      for (const k of ofType(t.events, 'club-entered').map((e) => e.clubId)) {
        assert.equal(t.after.some((c) => c.clubId === k), replayed.has(k), `entering club ${k} after season ${t.ended}`)
      }
    }
  },

  'COA-013'() {
    const accepts = rollovers().turns.flatMap((t) => (t.accept ? [{ turn: t, accept: t.accept }] : []))
    assert.ok(accepts.length > 0, 'the user accepts an offer')
    let freed = 0
    for (const { turn: t, accept: a } of accepts) {
      assert.equal(a.world.userManager, null)
      if (a.manager) {
        freed++
        assert.deepEqual(ofType(a.events, 'coach-freed'), [{ type: 'coach-freed', coachId: a.manager.id, clubId: a.club }], `offer after season ${t.ended}`)
        assert.equal(a.after.find((c) => c.id === a.manager!.id)!.clubId, null, `coach ${a.manager.id} after season ${t.ended}`)
        assert.deepEqual([a.world.managers, a.world.free], [a.before.managers - 1, a.before.free + 1], `after accepting an offer after season ${t.ended}`)
      } else {
        assert.deepEqual(ofType(a.events, 'coach-freed'), [], `offer after season ${t.ended}`)
        assert.deepEqual([a.world.managers, a.world.free], [a.before.managers, a.before.free], `after accepting an offer after season ${t.ended}`)
      }
    }
    assert.ok(freed > 0, 'an accepted offer frees the offered club\'s manager')
  },

  'COA-014'() {
    const pack = official()
    const w = structuredClone(career().world)
    const a = aiClubs(w).find((k) => tierOf(w, k) === 0)!, b = aiClubs(w).find((k) => tierOf(w, k) === 1)!
    for (const c of coachesOf(w)) if (c.clubId === a || c.clubId === b) w.coaches![c.id].clubId = null
    const free = () => coachesOf(w).filter((c) => c.clubId === null).sort(byStars)
    const letGo = free()[0]
    const forA = free().find((c) => c.id !== letGo.id)!
    const events = fillBenches(w, pack, new Map([[a, letGo.id]]))
    assert.deepEqual(events, [{ type: 'coach-appointed', coachId: forA.id, clubId: a }, { type: 'coach-appointed', coachId: letGo.id, clubId: b }])
    assert.equal(w.coaches![forA.id].clubId, a)
    assert.equal(w.coaches![letGo.id].clubId, b)
  },

  'COA-015'() {
    const w = rollovers().world
    const text = JSON.stringify(w, (_, v) => (v instanceof Uint8Array ? Array.from(v) : v))
    const back = JSON.parse(text) as World
    for (const c of Object.values(back.clones)) c.potential = Uint8Array.from(c.potential as unknown as number[])
    assert.equal(worldHash(back), worldHash(w))
    const moved = structuredClone(w)
    const c = coachesOf(moved).find((x) => x.clubId !== null)!
    moved.coaches![c.id].clubId = null
    assert.notEqual(worldHash(moved), worldHash(w))
  },

  'COA-016'() {
    const pack: PackIndex = buildPackIndex(syntheticRuntimePack(), 'synthetic')
    const s = createCareer(pack, { seed: 'coa-016', userClubId: pack.league.clubIds[0], ...testUser(pack) })
    assert.ok(!('error' in s))
    ok(s, { type: 'auto-complete-draft' })
    const nextBefore = s.world.nextCoachId!
    s.world.phase = { kind: 'season-end', stage: { name: 'summary' } }
    enterSummary(s)
    const events = ok(s, { type: 'continue' })
    while (s.world.phase.kind === 'season-end') events.push(...ok(s, { type: 'auto-draft-youth' }))
    const coaches = coachesOf(s.world), ai = aiClubs(s.world)
    assert.equal(coaches.length, ai.length)
    assert.deepEqual(coaches.map((c) => c.clubId).sort((a, b) => a! - b!), ai, 'one manager at each AI club, none free')
    const retired = events.filter((e) => e.type === 'coach-retired').length
    assert.equal(s.world.nextCoachId, nextBefore + retired)
    const newcomers = coaches.filter((c) => c.id >= nextBefore)
    assert.equal(newcomers.length, retired)
    for (const c of newcomers) assert.equal(s.world.season - c.birthSeason, NEW_AGE)
  },

  // ---------- the fixture's coaches and the manager at the AI clubs ----------

  'COA-017'() {
    const { world, plain, pack } = fixture()
    const coaches = coachesOf(world), ai = aiClubs(world)
    assert.equal(ai.length, 19)
    assert.deepEqual(coaches.map((c) => c.id), Array.from({ length: 19 }, (_, i) => i + 1))
    assert.equal(world.nextCoachId, 20)
    const persons = [...pack.coachDnaIds].filter((p) => !userDna(world).includes(p)).sort((a, b) => a - b)
    assert.deepEqual(coaches.map((c) => c.dnaId), uniformDraw(persons, 19, [FX_SEED, 'coach-draw']))
    const ages = stream(FX_SEED, 'coach-age')
    for (const c of coaches) assert.equal(world.season - c.birthSeason, ages.int(AGE_FROM, AGE_TO))
    const stars = (c: CoachClone) => pack.coachByPerson.get(c.dnaId)!.stars
    const benches = [...ai]
    stream(FX_SEED, 'coach-bench').shuffle(benches)
    const ranked = [...coaches].sort((a, b) => stars(b) - stars(a) || a.id - b.id)
    assert.deepEqual(ranked.map((c) => c.clubId), benches)
    const players = (w: World) => Object.values(w.clones).sort((a, b) => a.id - b.id).map((c) => [c.id, c.dnaId, c.clubId, c.birthSeason])
    assert.deepEqual(players(world), players(plain), 'the coaches change no player clone')
  },
  'COA-018'() {
    const { world, pack: plainPack } = fixture()
    // the coach profiles of the fixture's clones with no stored formation dated in turn 1930, 1957, 1965, 1980, 1995 and not at all
    // (WM-227's eras), every other profile undated
    const YEARS = [1930, 1957, 1965, 1980, 1995, undefined]
    const order = coachesOf(world).filter((c) => !plainPack.coachByPerson.get(c.dnaId)?.formation).map((c) => c.dnaId as number)
    const pack = buildPackIndex({ ...plainPack.pack, coaches: plainPack.pack.coaches.map((c) => {
      const { careerYear: _, ...rest } = c, y = order.includes(c.person) ? YEARS[order.indexOf(c.person) % 6] : undefined
      return y === undefined ? rest : { ...rest, careerYear: y }
    }) }, plainPack.fingerprint)
    const w = structuredClone(world)
    const stored = (dna: number) => pack.coachByPerson.get(dna as DnaId)?.formation
    const yearOf = (c: CoachClone) => pack.coachByPerson.get(c.dnaId)?.careerYear
    const drawn = coachesOf(w).filter((c) => !stored(c.dnaId))
    assert.ok(drawn.length > 0, 'some coach clone has a profile with no stored formation')
    const added = addCoach(w, pack, [...pack.coachDnaIds].find((p) => !stored(p) && !coachesOf(w).some((c) => c.dnaId === p))!, NEW_AGE)
    for (const c of [...drawn, added]) assert.equal(coachFormation(w, pack, c.id), drawnFormation(c.id, yearOf(c)), `coach ${c.id}, ${yearOf(c)}`)
    for (const y of YEARS) assert.ok(drawn.filter((c) => yearOf(c) === y).length > 0, `a drawn coach of ${y}`)
    const back = JSON.parse(JSON.stringify(w)) as World
    for (const c of coachesOf(back)) assert.equal(coachFormation(back, pack, c.id), coachFormation(w, pack, c.id))
    // ids with no clone read no profile: the undated era, every one of its 18 formations reached
    const free = Array.from({ length: 600 }, (_, i) => (i + 1) as CoachId).filter((id) => !w.coaches![id])
    assert.deepEqual(new Set(free.map((id) => coachFormation(w, pack, id))), new Set(era(undefined)))
    assert.equal(era(undefined).length, 18)
  },
  'COA-019'() {
    const s = atMatchday1()
    const { world, derived: d } = s
    const managers = managersOf(world, s.pack)
    const user = world.userClubId!
    const means = world.seasonState.divisions[0].leagueMeans!
    const SIX: FormationId[] = ['4-4-2', '4-3-3', '4-2-3-1', '4-1-2-1-2', '3-5-2', '5-3-2']
    const sOf = (k: ClubId, m: ManagerTerms | null, f: FormationId, v: LeagueMeans = means) =>
      clubStrength(teamPhases(world, d, formationLineup(world, d, k, f, { rotation: true, competition: 0, manager: m })), v)
    // WM-228: a club with a manager plays the best s of the formations he knows, one with none the best of the six; ties to the first in FORMATION_IDS order
    const best = (k: ClubId, m: ManagerTerms | null, among: readonly FormationId[], v: LeagueMeans) => {
      // WM-254: the choice adds the club's familiarity weight of each formation
      const list = FORMATION_IDS.filter((f) => among.includes(f))
      const weight = (f: FormationId) => sOf(k, m, f, v) + familiarityWeight(familiarityOf(world.clubs[k], f))
      return list.reduce((b, f) => weight(f) > weight(b) ? f : b, list[0])
    }
    const rule = (k: ClubId, m: ManagerTerms | null, v: LeagueMeans = means): FormationId => best(k, m, m ? m.formations : SIX, v)
    let below = 0
    for (const k of aiClubs(world)) {
      const m0 = managers(k)!
      assert.ok(m0, `AI club ${k} has a manager`)
      const top = Math.max(...FORMATION_IDS.map((f) => sOf(k, m0, f)))
      for (const formation of FORMATION_IDS) {
        const m = { ...m0, formations: [formation] }
        if (sOf(k, m, formation) < top) below++
        assert.equal(autoLineup(world, d, k, means, { rotation: true, competition: 0, manager: m }).formation, formation, `club ${k}, ${formation}`)
        assert.deepEqual(formationLineups(world, d, k, { rotation: true, competition: 0, manager: m }).map((l) => l.formation).sort(), [...new Set([formation, '4-4-2'])].sort())
      }
    }
    assert.ok(below > 0, 'a manager\'s formation is played below the best of the 22')
    // a manager who knows several plays the best s of them, and formationLineups holds them and 4-4-2
    let several = 0
    for (const k of aiClubs(world)) {
      const m = managers(k)!
      if (m.formations.length > 1) several++
      assert.equal(autoLineup(world, d, k, means, { rotation: true, competition: 0, manager: m }).formation, rule(k, m), `club ${k} among ${m.formations.join(' ')}`)
      assert.deepEqual(formationLineups(world, d, k, { rotation: true, competition: 0, manager: m }).map((l) => l.formation).sort(), [...new Set([...m.formations, '4-4-2'])].sort())
    }
    assert.ok(several > 0, 'some AI manager knows several formations')
    const auto = matchdayLineups(s).auto
    const market = marketDay(world, d, false, managers)
    for (const k of aiClubs(world)) {
      assert.ok(managers(k)!.formations.includes(auto[k].formation), `matchday auto-lineup of club ${k}`)
      assert.ok(managers(k)!.formations.includes(market.lineup(k)!.formation), `market lineup of club ${k}`)
    }
    const um = world.userManager!   // the user's club reads his manager by WM-228 (WM-233)
    assert.deepEqual(managers(user), { formations: um.formations, develop: um.develop, motivate: um.motivate, ...coachStyle(s.pack.coachByPerson.get(um.dnaId)!) })
    assert.ok(um.formations.includes(auto[user].formation))
    // openingLineups chooses against the clubs' 4-4-2 means
    const opening = openingLineups(world, d, world.divisions[0].clubIds, 0, managers)
    const pick = lineupMeans(world, d, world.divisions[0].clubIds.map((k) => formationLineup(world, d, k, '4-4-2', { rotation: true, competition: 0, manager: managers(k) })))
    for (const k of world.divisions[0].clubIds) assert.equal(opening.lineups[k].formation, rule(k, managers(k), pick), `openingLineups, club ${k}`)
    const none = openingLineups(world, d, world.divisions[0].clubIds, 0)
    for (const k of world.divisions[0].clubIds) {
      const pick0 = lineupMeans(world, d, world.divisions[0].clubIds.map((c) => formationLineup(world, d, c, '4-4-2', { rotation: true, competition: 0 })))
      assert.equal(none.lineups[k].formation, rule(k, null, pick0), `openingLineups with no managers, club ${k}`)
    }
    // a club whose manager is set free plays the best of the six, though another of the 22 may be stronger
    const w = structuredClone(world)
    const freed = coachesOf(w)[0], k = freed.clubId!
    w.coaches![freed.id].clubId = null
    assert.equal(managersOf(w, s.pack)(k), null)
    const free = autoLineup(w, d, k, means, { rotation: true, competition: 0, manager: managersOf(w, s.pack)(k) }).formation
    assert.equal(free, rule(k, null))
    assert.ok(SIX.includes(free))
  },
  'COA-020'() {
    assert.deepEqual([-2, -1, 0, 1, 2].map((develop) => youthBonus({ formations: ['4-4-2'], develop, motivate: 0 })), [0, 3, 6, 9, 12])
    assert.equal(youthBonus(null), WM75.bonus)
    const s = atMatchday1()
    const { world, derived: d } = s
    const managers = managersOf(world, s.pack)
    const young = (l: Lineup) => l.starters.filter((id) => ageOf(world.clones[id], world.season) <= WM75.youthMaxAge).length
    let rose = 0
    for (const k of aiClubs(world)) {
      const counts = [-2, 0, 2].map((develop) =>
        formationLineups(world, d, k, { rotation: true, competition: 0, manager: { ...managers(k)!, develop } }).reduce((n, l) => n + young(l), 0))
      assert.ok(counts[0] <= counts[1] && counts[1] <= counts[2], `club ${k}: young starters ${counts.join(', ')}`)
      if (counts[2] > counts[0]) rose++
    }
    assert.ok(rose > 0, 'the developing z changes some AI lineup')
    assert.equal(youthBonus(managers(world.userClubId!)), WM75.bonus)
  },
  'COA-022'() {
    const { world, pack } = fixture()
    const w = structuredClone(world)
    const stored = (dna: number) => pack.coachByPerson.get(dna as DnaId)?.formation as FormationId | undefined
    const known = coachesOf(w).filter((c) => stored(c.dnaId))
    assert.ok(known.length > 0 && known.length < coachesOf(w).length, `some coach clones store a formation and some do not: ${known.length} of ${coachesOf(w).length}`)
    const added = addCoach(w, pack, [...pack.coachDnaIds].find((p) => stored(p) && !coachesOf(w).some((c) => c.dnaId === p))!, NEW_AGE)
    for (const c of [...known, added]) assert.equal(coachFormation(w, pack, c.id), stored(c.dnaId), `coach ${c.id}`)
    for (const c of coachesOf(w).filter((x) => !stored(x.dnaId))) assert.equal(coachFormation(w, pack, c.id), drawnFormation(c.id, pack.coachByPerson.get(c.dnaId)?.careerYear), `coach ${c.id} keeps his drawn formation`)
    const back = JSON.parse(JSON.stringify(w)) as World
    for (const c of coachesOf(back)) assert.equal(coachFormation(back, pack, c.id), coachFormation(w, pack, c.id), `coach ${c.id} read back`)
    const managers = managersOf(world, pack)
    for (const c of coachesOf(world)) if (c.clubId !== world.userClubId) assert.deepEqual(managers(c.clubId!)!.formations, coachFormations(world, pack, c.id), `the manager of club ${c.clubId}`)

    const s = atMatchday1()
    const at = managersOf(s.world, s.pack)
    const auto = matchdayLineups(s).auto
    let read = 0
    for (const c of coachesOf(s.world).filter((x) => stored(x.dnaId) && x.clubId !== s.world.userClubId)) {
      const k = c.clubId!, m = at(k)!
      assert.equal(m.formations[0], stored(c.dnaId), `club ${k} reads its manager's stored formation first`)
      assert.ok(m.formations.includes(auto[k].formation), `matchday auto-lineup of club ${k}`)
      read++
    }
    assert.ok(read > 0, 'an AI club has a manager with a stored formation')
  },
  'COA-023'() {
    const { world, pack } = fixture()
    const profiles = coachesOf(world).map((c) => pack.coachByPerson.get(c.dnaId))
    assert.ok(profiles.some((p) => (p?.otherFormations?.length ?? 0) > 0), 'some coach clone stores other formations')
    for (const c of coachesOf(world)) {
      const p = pack.coachByPerson.get(c.dnaId), known = coachFormations(world, pack, c.id)
      assert.deepEqual(known, eraDraws(FX_SEED, 'coach-formation', c.id, p), `coach ${c.id}`)
      assert.equal(new Set(known).size, known.length, `coach ${c.id} knows no formation twice`)
      const stored = [p?.formation, ...(p?.otherFormations ?? [])].filter(Boolean)
      if (stored.length) assert.deepEqual(known, stored, `coach ${c.id} knows the formations his bank stores and no other`)
    }
    const N = 4000, seen = new Array(COUNTS.length).fill(0)
    for (let id = 100001; id <= 100000 + N; id++) seen[coachFormations(world, pack, id as CoachId).length - 1]++
    seen.forEach((n, i) => assert.ok(Math.abs(100 * n / N - 100 * COUNTS[i] / 68) <= 3, `knowing ${i + 1}: ${(100 * n / N).toFixed(1)}%`))
  },
  'COA-021'() {
    const s = atMatchday1()
    const managers = managersOf(s.world, s.pack)
    const adapt = adaptationOf(s.world)
    // WM-254: each club's familiarity before the matchday, whose term 0.006 × fam / 255 sits beside WM-229's
    const fam = new Map((Object.keys(s.world.clubs).map(Number) as ClubId[]).map((k) => [k, { ...(s.world.clubs[k] as { familiarity?: Record<string, number> }).familiarity }]))
    const seen: MatchState[] = []
    s.harness = { userAi: true, observer: (m) => { seen.push(m) } }
    applyHarness(s, { type: 'play-matchday' })
    assert.equal(seen.length, 10)
    for (const m of seen) {
      for (const [side, k] of [[m.ctx.home, m.ctx.fixture.homeId], [m.ctx.away, m.ctx.fixture.awayId]] as const) {
        const a = adapt.get(k)!   // WM-240: 255 at matchday 1
        assert.equal(a, 255)
        const known = FAMILIARITY * Math.max(LEAST, fam.get(k)![side.lineup.formation] ?? LEAST) / 255
        const want = coachTerm(managers(k), side.lineup.formation, a) + styleTerm(managers(k), side.tactics) + known   // WM-234's style term
        assert.ok(Math.abs((side.coach ?? 0) - want) < 1e-15, `club ${k}`)
        const mg = managers(k)
        if (mg) {
          const f = side.lineup.formation, share = mg.formations.length === 1 ? (f === mg.formations[0] ? 1 : 0) : f === mg.formations[0] ? 2 / 3 : mg.formations.includes(f) ? 1 / 2 : 0
          assert.ok(Math.abs(want - (0.006 * share * a / 255 + 0.002 * mg.motivate + styleTerm(mg, side.tactics) + known)) < 1e-12)
        }
      }
    }
    const ctx: MatchContext = { ...seen.find((m) => (m.ctx.home.coach ?? 0) !== 0)!.ctx, observer: undefined }
    const term = ctx.home.coach!
    const withTerm = openMatch(ctx), without = openMatch({ ...ctx, home: { ...ctx.home, coach: 0 } })
    const S = withTerm.sides[0], T = without.sides[0]
    assert.deepEqual(S.xi.map((a) => a?.id), T.xi.map((a) => a?.id))
    S.xi.forEach((a, i) => {
      if (!a) return
      assert.ok(Math.abs(S.lf[i] - liveFactor(a, withTerm.minute, S.lead + term)) < 1e-12)
      const day = a.day
      assert.ok(Math.abs(S.lf[i] - T.lf[i] - Math.log((1 + day + S.lead + term) / (1 + day + T.lead))) < 1e-9)
    })
    assert.deepEqual(withTerm.sides[1].lf, without.sides[1].lf, 'the away side is untouched')
    assert.deepEqual(withTerm.ctx.means, without.ctx.means)
  },

  // ---------- the record of a retired coach (WM-238) ----------

  'COA-024'() {
    for (const t of rollovers().turns) {
      const pre = new Map(t.preSummary.map((c) => [c.id, c]))
      for (const c of t.before) {
        const was = pre.get(c.id)
        assert.ok(was, `coach ${c.id} lived before the summary of season ${t.ended}`)
        assert.deepEqual(c.seasons.slice(0, -1), was.seasons, `coach ${c.id}: earlier season rows unchanged`)
        const at = c.clubId === null ? undefined : t.placed.get(c.clubId)
        assert.deepEqual(c.seasons[c.seasons.length - 1], { season: t.ended, clubId: c.clubId, ...(at ? { place: at.place, division: at.division } : {}) }, `coach ${c.id}: the row of season ${t.ended}`)
        const trophies = (c.clubId === null ? [] : t.won.get(c.clubId) ?? []).map((competition) => ({ season: t.ended, competition }))
        assert.deepEqual(c.trophies, [...was.trophies, ...trophies], `coach ${c.id}: trophies of season ${t.ended}`)
      }
      for (const c of t.after.filter((x) => x.id >= t.nextBefore)) assert.deepEqual([c.seasons, c.trophies], [[], []], `newcomer ${c.id}`)
    }
  },

  'COA-025'() {
    const { turns, world } = rollovers()
    let total = 0
    for (const t of turns) {
      const byId = new Map(t.before.map((c) => [c.id, c]))
      const want: CoachRecord[] = ofType(t.events, 'coach-retired').map((e) => {
        const c = byId.get(e.coachId)!
        return { dnaId: c.dnaId, name: c.name, birthSeason: c.birthSeason, retiredSeason: t.ended, user: false, seasons: c.seasons, trophies: c.trophies }
      })
      if (t.events.some((e) => e.type === 'user-manager-retired')) {
        const m = t.userBefore!
        want.push({ dnaId: m.dnaId, name: m.name, birthSeason: m.birthSeason, retiredSeason: t.ended, user: true, seasons: m.seasons, trophies: m.trophies })
      }
      assert.deepEqual(t.records, [...t.recordsBefore, ...want], `the records of the rollover after season ${t.ended}`)
      total += want.length
    }
    assert.equal(world.history.retiredCoaches.length, total)
    assert.ok(total > 100, `30 rollovers retire over 100 coaches (${total})`)
    const back = JSON.parse(JSON.stringify(world, (_, v) => (v instanceof Uint8Array ? Array.from(v) : v))) as World
    for (const c of Object.values(back.clones)) c.potential = Uint8Array.from(c.potential as unknown as number[])
    assert.equal(worldHash(back), worldHash(world))
    assert.deepEqual(back.history.retiredCoaches, world.history.retiredCoaches)
  },

  // ---------- a club's adaptation to its manager (WM-240) ----------

  'COA-026'() {
    const { world, pack } = fixture()
    for (const [k, a] of adaptationOf(world)) assert.equal(a, 255, `club ${k} after the draft`)
    const w = structuredClone(world)
    for (const c of Object.values(w.clubs)) c.adaptation = 51   // every club as if its manager had just arrived
    const s: Session = { pack, world: w, derived: buildDerived(w), journal: [], version: 0, boardKeepsUser: true }
    let seen: MatchState[] = []
    // WM-254: each side's familiarity with the formation it plays, read as the match ends, before settleMatch raises it
    const famAt = new Map<MatchState, [number, number]>()
    const famOf = (m: MatchState, k: ClubId, f: FormationId) => Math.max(LEAST, (m.ctx.world.clubs[k] as { familiarity?: Record<string, number> }).familiarity?.[f] ?? LEAST)
    s.harness = { userAi: true, observer: (m) => { seen.push(m); famAt.set(m, [famOf(m, m.ctx.fixture.homeId, m.ctx.home.lineup.formation), famOf(m, m.ctx.fixture.awayId, m.ctx.away.lineup.formation)]) } }
    let top = 0, matches = 0
    while (s.world.phase.kind !== 'season-end') {
      const before = adaptationOf(s.world), managers = managersOf(s.world, pack)
      seen = []
      const step = nextStep(s, 'season-end')
      const cmd = 'stop' in step ? answer(s) : step
      const events = ok(s, cmd)
      // WM-240, WM-282, WM-285: a board sacks managers during the season and an empty bench is filled in a bench
      // round, and the user may take an offer; a club whose manager arrives in the step restarts its adaptation at 51
      const arrived = new Set<ClubId>(ofType(events, 'coach-appointed').map((e) => e.clubId))
      if (cmd.type === 'accept-offer' && s.world.userClubId !== null) arrived.add(s.world.userClubId)
      const played = new Map<ClubId, number>()
      for (const m of seen) {
        if (m.ctx.competition === 14) continue   // a friendly (WM-216) counts no match
        for (const [i, [side, k]] of ([[m.ctx.home, m.ctx.fixture.homeId], [m.ctx.away, m.ctx.fixture.awayId]] as const).entries()) {
          const n = played.get(k) ?? 0
          const a = Math.min(255, before.get(k)! + 13 * n), mg = managers(k)
          const want = (mg ? knowledgeTerm(mg, side.lineup.formation) * a / 255 + 0.002 * mg.motivate + styleTerm(mg, side.tactics) : 0) + FAMILIARITY * famAt.get(m)![i] / 255
          assert.ok(Math.abs((side.coach ?? 0) - want) < 1e-12, `club ${k}: coach term ${side.coach} against ${want}`)
          played.set(k, n + 1)
          matches++
        }
      }
      for (const [k, a] of adaptationOf(s.world)) {
        assert.equal(a, arrived.has(k) ? WM240.arrival : Math.min(255, before.get(k)! + 13 * (played.get(k) ?? 0)), `club ${k}`)
        top = Math.max(top, a)
      }
    }
    assert.ok(matches > 0)
    assert.equal(top, 255)
  },

  'COA-027'() {
    const { turns } = rollovers()
    let appointed = 0
    for (const t of turns) {
      const named = new Set(ofType(t.events, 'coach-appointed').map((e) => e.clubId))
      for (const [k, a] of t.adaptAfter) {
        const was = t.adaptBefore.get(k)
        if (named.has(k)) { assert.equal(a, 51, `club ${k} after the rollover of season ${t.ended}`); appointed++ }
        else if (was === undefined) assert.equal(a, 255, `club ${k} enters after season ${t.ended}`)
        else assert.equal(a, was, `club ${k} keeps its manager after season ${t.ended}`)
      }
      if (t.accept) assert.equal(t.accept.adaptation, 51, `the offer's club ${t.accept.club} after season ${t.ended}`)
    }
    assert.ok(appointed > 0, 'some rollover appoints a manager')
    assert.ok(turns.some((t) => t.accept), 'the user accepts an offer')
  },
  'COA-028': coa028,
  'COA-029': coa029,
  'COA-030': coa030,
}

// ---------- the fixture career ----------

const FX_SEED = 'coa-017'
/** WM-227's draw for a coach clone whose profile stores no formation: FORMATION_IDS[⌊22u⌋], u the first of stream(seed, 'coach-formation', id). */
// WM-227's eras: the formations a coach whose career centres on `year` can know (no year: 2025), in FORMATION_IDS order
const OLD = ['2-3-5', '2-3-2-3', '3-2-2-3'], NEW = ['4-2-2-2', '4-6-0', '3-5-2', '3-4-3', '3-4-2-1', '3-4-1-2', '5-3-2', '5-4-1']
const LIBERO = ['1-3-3-3', '1-3-3-1-2', '1-2-5-2']   // careers centred 1950–1999
export const era = (year: number | undefined): FormationId[] => {
  const y = year ?? 2025
  return FORMATION_IDS.filter((f) => OLD.includes(f) ? y < 1960 : f === '4-2-4' ? y >= 1955 && y <= 1975 : LIBERO.includes(f) ? y >= 1950 && y <= 1999
    : NEW.includes(f) ? y >= 1990 : y >= 1960)
}
/** WM-227: a profile's stored formation, else E[⌊|E| u⌋] over its era with u the first draw of stream(seed, name, id). */
export const eraDraw = (seed: string, name: string, id: number, profile?: { formation?: string; careerYear?: number }): FormationId => {
  if (profile?.formation) return profile.formation as FormationId
  const e = era(profile?.careerYear)
  return e[Math.floor(e.length * stream(seed, name, id).next())]
}
/** The spread (WM-227): the share of coaches who know 1, 2, … 8 formations, the 68 whose Wikipedia page confirms one. */
const COUNTS = [27, 13, 7, 3, 7, 5, 2, 4]
/**
 * WM-227: the formations a profile knows, the preferred first: its stored ones alone; with none stored one drawn over its era, then its count n,
 * the first k with u < (COUNTS[0] + … + COUNTS[k−1]) / 68, and the rest drawn one by one among its era's formations it does not know,
 * until n or the era is spent; each u the next of stream(seed, name, id).
 */
export const eraDraws = (seed: string, name: string, id: number, profile?: { formation?: string; otherFormations?: readonly string[]; careerYear?: number }): FormationId[] => {
  const r = stream(seed, name, id), e = era(profile?.careerYear)
  const known = [...new Set([profile?.formation, ...(profile?.otherFormations ?? [])].filter((f): f is string => !!f))] as FormationId[]
  if (known.length) return known   // what the bank stores and nothing else
  known.push(e[Math.floor(e.length * r.next())])
  const u = r.next()
  let n = 1
  while (n < COUNTS.length && u * 68 >= COUNTS.slice(0, n).reduce((a, b) => a + b, 0)) n++
  for (let left = e.filter((f) => !known.includes(f)); known.length < n && left.length; left = e.filter((f) => !known.includes(f))) known.push(left[Math.floor(left.length * r.next())])
  return known
}
const drawnFormation = (id: number, year?: number) => eraDraw(FX_SEED, 'coach-formation', id, { careerYear: year })
let fx: { world: World; plain: World; pack: PackIndex; session: Session } | null = null
/** The fixture career after its draft, the same career with no coaches, and the session (DEC-77). */
function fixture(): { world: World; plain: World; pack: PackIndex; session: Session } {
  if (!fx) {
    const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
    const start = () => {
      const s = createCareer(pack, { seed: FX_SEED, userClubId: pack.league.clubIds[0], ...testUser(pack) })
      assert.ok(!('error' in s))
      return s
    }
    const s = start()
    ok(s, { type: 'auto-complete-draft' })
    const p = start()
    delete p.world.coaches
    delete p.world.nextCoachId
    ok(p, { type: 'auto-complete-draft' })
    fx = { world: structuredClone(s.world), plain: p.world, pack, session: s }
  }
  return fx
}
let md1: Session | null = null
/** The fixture career of COA-017 played on to matchday 1 as the harness plays it; each caller gets its own copy. */
function atMatchday1(): Session {
  if (!md1) {
    const s = fixture().session
    s.harness = { userAi: true }
    for (;;) {
      const phase = s.world.phase, step = nextStep(s, 'season-end')
      // a clone the user's club sold in season 1's window leaves its lineup to pick again before matchday 1, as the harness does
      if (phase.kind === 'matchday' && phase.next === 1 && !('stop' in step)) break
      applyHarness(s, 'stop' in step ? answer(s) : step)
    }
    delete s.harness
    md1 = s
  }
  const w = structuredClone(md1.world)
  return { pack: md1.pack, world: w, derived: buildDerived(w), journal: [], version: 0, exPlayers: md1.exPlayers, boardKeepsUser: md1.boardKeepsUser }
}
