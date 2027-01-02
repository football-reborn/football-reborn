// Executes specs/career.tsv against packages/engine (the career phases, the command API, decisions,
// simulate-to and replay). Every rejection is checked for an unchanged worldHash, journal and version.
import { clubsChanged } from '../../packages/engine/src/club-index.ts'   // a fixture that moves clones by hand drops the club index
import assert from 'node:assert/strict'

import {
  ATTR_INDEX, VISIBLE_CATEGORIES, bestCaptains, WM15, WM16, WM34, WM39, WM41, WM91, NEUTRAL_TACTICS, lineupCaptain,
  applyCommand, autoLineup, boardOf, buildDerived, buildPackIndex, chooseDraftPick, clubManager, createCareer, createWorld, divisionOf, draftScore,
  draftTurn, managerReputation, managersOf, nextStep, objectivePlace, openingLineups, pendingDecisions, pickBench, replay, sackThreshold, schedule, seasonPoint, seasonPositions, standings, startReputation, stream, validateLineup, worldHash,
  type Clone, type CloneId, type ClubId, type Command, type EngineEvent, type JobOffer, type Lineup, type Rejection, type Session, type Tactics, type World,
} from '../../packages/engine/src/index.ts'
import { syntheticRuntimePack, testUser } from '../../packages/engine/test/synthetic-pack.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { car037, car038, car039 } from '../../packages/engine/test/followed-rows.ts'
import { car040, car041, car042, car043, car044 } from '../../packages/engine/test/bench-rows.ts'
import { car045, car046, car047 } from '../../packages/engine/test/formation-rows.ts'
import { sackingCareer } from './lifecycle.ts'
import { declineBids } from './market.ts'
import { dearCalm, plainSeller } from './negotiation.ts'
import { WM194, WM286 } from '../../packages/engine/src/constants.ts'
import { fillLineup } from '../../packages/engine/src/lineup.ts'

const synthetic = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const CLUBS = synthetic.league.clubIds

function career(seed: string, club = CLUBS[0]): Session {
  const s = createCareer(synthetic, { seed, userClubId: club, ...testUser(synthetic) })
  assert.ok(!('error' in s), 'createCareer refused a league club')
  return s
}
function ok(s: Session, cmd: Command): EngineEvent[] {
  const [journal, version] = [s.journal.length, s.version]
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  assert.equal(s.journal.length, journal + 1)
  assert.equal(s.version, version + 1)
  assert.deepEqual(s.journal[journal], cmd)
  return r.events
}
// A rejection with the expected code that leaves worldHash, journal length and version unchanged (T3, DEC-9).
function rejected(s: Session, cmd: Command, code: Rejection['code']): Rejection {
  const before = { hash: worldHash(s.world), journal: s.journal.length, version: s.version }
  const r = applyCommand(s, cmd)
  assert.ok(!r.ok, `${cmd.type} was accepted, expected ${code}`)
  assert.equal(r.rejection.code, code, JSON.stringify(r.rejection))
  assert.deepEqual({ hash: worldHash(s.world), journal: s.journal.length, version: s.version }, before, `${cmd.type} changed the session`)
  return r.rejection
}
const user = (s: Session) => s.world.userClubId!
const ageIn = (s: Session, c: Clone) => s.world.season - c.birthSeason
const own = (s: Session) => Object.values(s.world.clones).filter((c) => c.clubId === user(s))
const eligible = (s: Session) => own(s).filter((c) => ageIn(s, c) >= WM39.eligibleAge)
const academy = (s: Session) => own(s).filter((c) => ageIn(s, c) < WM39.eligibleAge)
// The world's Liga Secunda clubs in ascending id: divisions 1 and 3 of the two-league world.
const secunda = (s: Session) => [...s.world.divisions[1].clubIds, ...s.world.divisions[3].clubIds].sort((a, b) => a - b)
// WM-135, WM-285 recomputed from the rule: at a window opening (0 summer, 1 winter) while the user has no club and
// holds no offer, the candidates are the clubs in trouble: an empty bench, or in winter (10 or more league matchdays
// played) a confidence under the sack threshold plus WM286.worried or a place below the objective's place, and in summer
// a last review that missed its objective or whose confidence was below the threshold; never, unless its bench is empty,
// a club in the top 3 of its table in winter nor one whose last review met or beat its objective in summer; a club whose board sacked the user is left
// out. The pool is the 12 candidates nearest the user's manager's reputation by |popularity − reputation| (no manager:
// 0), ties to the lower club id, sorted by ascending id; offer k takes the club at place ⌊u × n⌋ of what is left of the
// pool, u from stream(seed, 'offers', season, opening), its id 3 × (2 × season + opening) + k. With no candidate, one
// offer goes to the club (not one that sacked the user) whose confidence is furthest below or least above its threshold.
function offersOf(s: Session, opening: 0 | 1): JobOffer[] {
  const w = s.world
  const rep = w.userManager ? (w.userManager.reputation ?? startReputation(s.pack, w.userManager.dnaId)) : 0
  const played = Math.floor(w.seasonState.divisions[0].results.filter((r) => r !== null).length / (w.seasonState.divisions[0].positions.length / 2))
  const tables = opening === 1 ? w.divisions.map((_, d) => standings(w, Infinity, d)) : []
  const candidates = w.divisions.flatMap((v) => v.clubIds).filter((k) => {
    const b = boardOf(w, k)
    if (b?.sacked.some((x) => x.coachId === null)) return false
    if (clubManager(w, k) === null) return true
    if (!b) return false
    const review = b.review?.season === w.season - 1 ? b.review : undefined
    const threshold = sackThreshold(managerReputation(w, k) ?? 0, w.clubs[k].popularity)
    if (opening === 1) {
      if (played < 10) return false
      const d = divisionOf(w, k)
      const place = tables[d].findIndex((r) => r.clubId === k) + 1
      if (place <= 3) return false
      return b.confidence < threshold + WM286.worried || place > objectivePlace(b.objectives.league, w.divisions[d].clubIds.length)
    }
    if (!review) return false
    if (review.objective !== undefined && review.reached <= review.objective) return false
    const missed = review.objective !== undefined
    const conf = review.confidence ?? b.confidence
    return missed || conf < threshold
  })
  if (candidates.length === 0) {
    const notSacked = w.divisions.flatMap((v) => v.clubIds).filter((k) => !boardOf(w, k)?.sacked.some((x) => x.coachId === null))
    let best: ClubId | null = null, bestGap = Infinity
    // a club in the top 3 (winter) or whose last review met its objective (summer) comes only when no other is left
    const well = (k: ClubId): boolean => {
      const review = boardOf(w, k)?.review
      return opening === 1 ? tables[divisionOf(w, k)].slice(0, 3).some((r) => r.clubId === k)
        : review?.season === w.season - 1 && review.objective !== undefined && review.reached <= review.objective
    }
    const calm = notSacked.filter((k) => !well(k))
    for (const k of calm.length ? calm : notSacked) {
      const b = boardOf(w, k)
      if (!b) continue
      const review = b.review?.season === w.season - 1 ? b.review : undefined
      const conf = opening === 0 && review?.confidence !== undefined ? review.confidence : b.confidence
      const gap = conf - sackThreshold(managerReputation(w, k) ?? 0, w.clubs[k].popularity)
      if (gap < bestGap || (gap === bestGap && (best === null || k < best))) { best = k; bestGap = gap }
    }
    return best === null ? [] : [{ offerId: 3 * (2 * w.season + opening), clubId: best }]
  }
  const pool = [...candidates]
    .sort((a, b) => Math.abs(w.clubs[a].popularity - rep) - Math.abs(w.clubs[b].popularity - rep) || a - b)
    .slice(0, 12)
    .sort((a, b) => a - b)
  const rng = stream(w.seed, 'offers', w.season, opening)
  return Array.from({ length: Math.min(3, pool.length) }, (_, k) => ({
    offerId: 3 * (2 * w.season + opening) + k,
    clubId: pool.splice(Math.floor(rng.next() * pool.length), 1)[0],
  }))
}
const draftState = (s: Session) => { assert.equal(s.world.phase.kind, 'draft'); return (s.world.phase as Extract<Session['world']['phase'], { kind: 'draft' }>).draft }

// The user walks away from each bid an AI club makes for one of its clones before the day advances. WM-134, WM-135, WM-285: a sacked user takes the first job offer, as the e2e suite's takeJobOffer does.
function toMatchday1(s: Session): void {
  if (s.world.phase.kind === 'draft') ok(s, { type: 'auto-complete-draft' })
  for (let d = 1; d <= WM91.summer; d++) day(s)
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
}
function answerDecisions(s: Session): void {
  for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
  // WM-134, WM-135, WM-285: a sacked user takes the first job offer, as the e2e suite's takeJobOffer does
  const offer = pendingDecisions(s).find((d) => d.kind === 'job-offer')
  if (offer?.kind === 'job-offer') ok(s, { type: 'accept-offer', offerId: offer.offerId })
}
const day = (s: Session): EngineEvent[] => { answerDecisions(s); return ok(s, { type: 'advance-window-day' }) }
// WM-109, WM-245: AI clubs also bid for the user's clones between the windows, and a bid holds the matchday (GQ-9)
const play = (s: Session): EngineEvent[] => { answerDecisions(s); return ok(s, { type: 'play-matchday' }) }
// Plays matchdays and window days until the phase is a matchday `next` (or the summary when next is 39).
function playUntil(s: Session, next: number): EngineEvent[][] {
  const out: EngineEvent[][] = []
  for (;;) {
    const p = s.world.phase
    if (p.kind === 'matchday' && p.next === next) return out
    if (p.kind === 'season-end') return out
    out.push(p.kind === 'matchday' ? play(s) : day(s))
  }
}

/** The hash of a world without its newspaper: publication changes nothing else (NWS-007), and createWorld has no press. */
const hashOf = (w: World): string => { const { press: _, ...rest } = w; return worldHash(rest as World) }

export const rows: RowExecutors = {
  'CAR-037': car037,
  'CAR-038': car038,
  'CAR-039': car039,
  // the user's bench, takers and emergency signings (packages/engine/test/bench-rows.ts)
  'CAR-040': car040,
  'CAR-045': car045,
  'CAR-046': car046,
  'CAR-047': car047,
  'CAR-041': car041,
  'CAR-042': car042,
  'CAR-043': car043,
  'CAR-044': car044,
  'CAR-001'() {
    const s = career('car-001', CLUBS[7])
    assert.equal(user(s), CLUBS[7])
    const t = draftTurn(s.world, draftState(s))!
    assert.equal(t.clubId, CLUBS[7])
    assert.deepEqual(pendingDecisions(s).map((d) => d.kind), ['draft-pick'])
    const held = (k: typeof CLUBS[0], role: Clone['role']) => Object.values(s.world.clones).filter((c) => c.clubId === k && c.role === role).length
    assert.deepEqual(Object.fromEntries((['P', 'D', 'M', 'F'] as const).map((r) => [r, held(CLUBS[7], r)])), { ...WM16.start }, 'the user\'s 18 at the first turn')
    while (s.world.phase.kind === 'draft') ok(s, { type: 'auto-draft-pick' })
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
    for (const k of CLUBS) {
      assert.equal(Object.values(s.world.clones).filter((c) => c.clubId === k && s.world.season - c.birthSeason >= WM39.eligibleAge).length, WM41.season1)
    }
    assert.deepEqual(createCareer(synthetic, { seed: 'car-001', userClubId: 99999 as typeof CLUBS[0], ...testUser(synthetic) }), { error: 'unknown-club' })
  },

  'CAR-002'() {
    const s = career('car-002')
    ok(s, { type: 'auto-complete-draft' })
    for (let d = 2; d <= WM91.summer; d++) {
      day(s)
      assert.deepEqual(s.world.phase, { kind: 'summer-window', day: d })
    }
    assert.equal(s.world.seasonState.divisions[0].leagueMeans, null)
    const means = openingLineups(s.world, buildDerived(s.world), undefined, undefined, managersOf(s.world, s.pack)).means
    day(s)
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
    assert.deepEqual(s.world.seasonState.divisions[0].leagueMeans, means)
  },

  'CAR-003'() {
    // the board keeps the user (boardKeepsUser), so no sacking ends the walk
    const s = career('car-003')
    toMatchday1(s)
    for (let md = 1; md <= WM91.winterAfterMatchday; md++) {
      assert.deepEqual(s.world.phase, { kind: 'matchday', next: md })
      ok(s, { type: 'play-matchday' })
    }
    assert.deepEqual(s.world.phase, { kind: 'winter-window', day: 1 })
    for (let d = 2; d <= WM91.winter; d++) {
      day(s)
      assert.deepEqual(s.world.phase, { kind: 'winter-window', day: d })
    }
    day(s)
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: WM91.winterAfterMatchday + 1 })
  },

  'CAR-004'() {
    const s = career('car-004')
    toMatchday1(s)
    const events = playUntil(s, WM34.matchdays + 1)
    assert.deepEqual(s.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
    const last = events[events.length - 1]
    assert.deepEqual(last.find((e) => e.type === 'season-ended'), { type: 'season-ended', season: 1, championId: standings(s.world)[0].clubId })
    assert.deepEqual(last.find((e) => e.type === 'phase-changed'), { type: 'phase-changed', phase: s.world.phase })
  },

  'CAR-005'() {
    const s = career('car-005')
    rejected(s, { type: 'play-matchday' }, 'wrong-phase')
    rejected(s, { type: 'advance-window-day' }, 'wrong-phase')
    ok(s, { type: 'auto-complete-draft' })
    rejected(s, { type: 'play-matchday' }, 'wrong-phase')
    for (let d = 1; d <= WM91.summer; d++) day(s)
    rejected(s, { type: 'advance-window-day' }, 'wrong-phase')
    playUntil(s, WM91.winterAfterMatchday)
    ok(s, { type: 'play-matchday' })
    assert.equal(s.world.phase.kind, 'winter-window')
    rejected(s, { type: 'play-matchday' }, 'wrong-phase')
    playUntil(s, WM34.matchdays + 1)
    rejected(s, { type: 'play-matchday' }, 'wrong-phase')
    rejected(s, { type: 'advance-window-day' }, 'wrong-phase')
  },

  'CAR-006'() {
    const s = career('car-006')
    toMatchday1(s)
    const lineup = autoLineup(s.world, s.derived, user(s), s.world.seasonState.divisions[0].leagueMeans!, { rotation: false })
    ok(s, { type: 'set-lineup', lineup })
    const held = s.world.clubs[user(s)].lineup!
    s.world.clones[held.starters[2]].injuredFor = 3
    s.world.clones[held.starters[5]].injuredFor = 1
    assert.deepEqual(validateLineup(s.world, user(s), held).map((p) => p.code), ['injured', 'injured'])
    // WM-24: the user's eleven is always full, so the matchday plays fillLineup's choice in the two slots
    const want = fillLineup(s.world, s.derived, user(s), held, divisionOf(s.world, user(s)))
    ok(s, { type: 'play-matchday' })
    const f = schedule(s.world.seasonState.divisions[0].positions).find((x) => x.matchday === 1 && (x.homeId === user(s) || x.awayId === user(s)))!
    const played = s.world.seasonState.divisions[0].results[f.index]!.lineups[f.homeId === user(s) ? 'home' : 'away']
    assert.deepEqual(played.starters, want.starters)
    for (const i of [2, 5]) assert.notEqual(played.starters[i], held.starters[i], `slot ${i} filled`)
    assert.deepEqual(played.starters.filter((_, i) => i !== 2 && i !== 5), held.starters.filter((_, i) => i !== 2 && i !== 5), 'the other nine stay')
  },

  'CAR-007'() {
    const s = career('car-007')
    ok(s, { type: 'auto-complete-draft' })
    const N = NEUTRAL_TACTICS
    const bad = [
      { ...N, tempo: 0 }, { ...N, width: 6 }, { ...N, pressing: 2.5 }, { ...N, lineHeight: NaN }, { ...N, passingStyle: 6 },
      { ...N, mentality: 0 }, { ...N, mentality: 6 },
      { tempo: 3, width: 3, pressing: 3, lineHeight: 3 },
      { tempo: 3, width: 3, pressing: 3, lineHeight: 3, passingStyle: 3 },
    ]
    for (const tactics of bad) rejected(s, { type: 'set-tactics', tactics: tactics as Tactics }, 'invalid-tactics')
    const good: Tactics = { tempo: 1, width: 5, pressing: 1, lineHeight: 5, passingStyle: 1, mentality: 5 }
    ok(s, { type: 'set-tactics', tactics: good })
    assert.deepEqual(s.world.clubs[user(s)].tactics, good)
  },

  'CAR-008'() {
    const s = career('car-008')
    const t = draftTurn(s.world, draftState(s))!
    const drafted = Object.values(s.world.clones).find((c) => c.clubId !== null)!.id
    rejected(s, { type: 'play-matchday' }, 'wrong-phase')
    rejected(s, { type: 'draft-pick', cloneId: drafted }, 'not-in-round')
    rejected(s, { type: 'draft-pick', cloneId: 987654 as CloneId }, 'not-in-round')
    rejected(s, { type: 'set-lineup', lineup: { formation: '4-4-2', starters: t.options.slice(0, 11) } }, 'wrong-phase')
    rejected(s, { type: 'warp-to-season-end' } as unknown as Command, 'invalid-command')
    ok(s, { type: 'auto-complete-draft' })
    rejected(s, { type: 'set-tactics', tactics: { ...NEUTRAL_TACTICS, tempo: 9 as Tactics['tempo'] } }, 'invalid-tactics')
    rejected(s, { type: 'set-lineup', lineup: { formation: '4-4-2', starters: [987654 as CloneId] } }, 'lineup-invalid')
    rejected(s, { type: 'auto-pick-lineup', rotation: 'yes' } as unknown as Command, 'invalid-command')
    for (let d = 1; d < WM91.summer; d++) day(s)
    answerDecisions(s)   // a bid for his clones made on the deadline day is walked away from first
    const d4 = eligible(s).filter((c) => c.role === 'D').slice(0, 4)
    for (const c of d4) c.clubId = null
    clubsChanged(s.world)
    rejected(s, { type: 'advance-window-day' }, 'squad-illegal')
    for (const c of d4) c.clubId = user(s)
    clubsChanged(s.world)
    day(s)
  },

  'CAR-009'() {
    const s = career('car-009')
    for (let n = 0; n < 3; n++) ok(s, { type: 'draft-pick', cloneId: draftTurn(s.world, draftState(s))!.options.at(-1)! })
    ok(s, { type: 'auto-complete-draft' })
    ok(s, { type: 'set-tactics', tactics: { tempo: 2, width: 4, pressing: 4, lineHeight: 3, passingStyle: 2, mentality: 3 } })
    for (let d = 1; d <= 5; d++) day(s)
    ok(s, { type: 'auto-pick-lineup', rotation: false })
    for (let d = 6; d <= WM91.summer; d++) day(s)
    for (let played = 0; played < 22;) {
      // WM-134, WM-135, WM-285: a sacked user takes the first job offer, as the e2e suite's takeJobOffer does
      const offer = pendingDecisions(s).find((d) => d.kind === 'job-offer')
      if (offer?.kind === 'job-offer') ok(s, { type: 'accept-offer', offerId: offer.offerId })
      if (pendingDecisions(s).length) ok(s, { type: 'auto-pick-lineup', rotation: true })
      const p = s.world.phase
      // an AI club's bid for the user's clones on a matchday is walked away from, as on a window day
      p.kind === 'matchday' ? play(s) : day(s)
      if (p.kind === 'matchday') played++
    }
    const r = replay(synthetic, { seed: 'car-009', userClubId: CLUBS[0], ...testUser(synthetic) }, s.journal)
    assert.equal(worldHash(r.world), worldHash(s.world))
    assert.equal(r.version, s.version)
    assert.deepEqual(r.journal, s.journal)
  },

  'CAR-010'() {
    // the board keeps the user (boardKeepsUser), so no sacking ends the walk
    const s = career('car-010')
    assert.deepEqual(nextStep(s, 'season-end'), { stop: 'decision' })
    ok(s, { type: 'auto-complete-draft' })
    ok(s, { type: 'auto-pick-lineup', rotation: false })
    assert.deepEqual(nextStep(s, 'next-window'), { stop: 'target-reached' })
    const types = new Set<string>(), first = s.world.clubs[user(s)].lineup!.starters
    let injured = false
    for (;;) {
      injured ||= first.some((id) => s.world.clones[id].injuredFor > 0)
      const step = nextStep(s, 'season-end')
      if ('stop' in step) {
        // AI clubs bid for the user's clones from season 1's summer window, and those bids are the only decisions on the way
        if (step.stop === 'decision' && pendingDecisions(s).every((d) => d.kind === 'negotiation-reply')) { answerDecisions(s); continue }
        assert.equal(step.stop, 'target-reached'); break
      }
      types.add(step.type)
      ok(s, step)
    }
    // WM-24: an injured stored starter raises no decision, the eleven is mended
    assert.ok(injured, 'a stored starter was injured on the way')
    assert.deepEqual([...types].sort(), ['advance-window-day', 'play-matchday'])
    assert.equal(s.world.phase.kind, 'season-end')
  },

  'CAR-011'() {
    const s = career('car-011')
    ok(s, { type: 'auto-complete-draft' })
    ok(s, { type: 'auto-pick-lineup', rotation: false })
    const k = user(s), first = new Set(s.world.clubs[k].lineup!.starters)
    for (;;) {
      const p = s.world.phase
      assert.notEqual(p.kind, 'season-end', 'no stored starter was injured all season')
      if (p.kind === 'matchday') {
        // WM-24: the stored eleven is mended after every command, so it is legal and nothing waits for the user
        const held = s.world.clubs[k].lineup!
        assert.deepEqual(validateLineup(s.world, k, held), [], `matchday ${p.next}: the stored eleven is legal`)
        assert.deepEqual(pendingDecisions(s), [], `matchday ${p.next}: no decision`)
        const hurt = [...first].filter((id) => s.world.clones[id].injuredFor > 0)
        if (hurt.length) {
          for (const id of hurt) assert.ok(!held.starters.includes(id), `injured starter ${id} is out of the eleven`)
          assert.equal(held.starters.length, 11)
          break
        }
      }
      p.kind === 'matchday' ? ok(s, { type: 'play-matchday' }) : day(s)
    }
  },

  'CAR-012'() {
    const s = career('car-012')
    toMatchday1(s)
    let starEvents = 0
    for (let md = 1; md <= WM91.winterAfterMatchday; md++) {
      // an event names the clone's club as the matchday was played; a deal of the matchday's talks may move the
      // clone in the same command (seed car-012: a clone hurt in training on matchday 19 is bought for the winter window)
      const clubOf = new Map(Object.values(s.world.clones).map((c) => [c.id, c.clubId]))
      const events = play(s)
      const fixtures = schedule(s.world.seasonState.divisions[0].positions).filter((f) => f.matchday === md)
      assert.deepEqual(events[0], { type: 'matchday-played', season: 1, matchday: md, division: 0, fixtures: fixtures.map((f) => f.index) })
      const expected = [
        ...fixtures.flatMap((f) => s.world.seasonState.divisions[0].results[f.index]!.injuries.map((i) => ({ cloneId: i.cloneId, matchdays: i.matchdays, cause: 'match' }))),
        ...s.world.seasonState.trainingInjuries.filter((t) => t.matchday === md).map((t) => ({ cloneId: t.cloneId, matchdays: t.matchdays, cause: 'training' })),
      ]
      const injuries = events.filter((e) => e.type === 'injury')
      assert.deepEqual(injuries.map((e) => ({ cloneId: e.cloneId, matchdays: e.matchdays, cause: e.cause })), expected)
      for (const e of injuries) assert.equal(e.clubId, clubOf.get(e.cloneId))
      assert.deepEqual(events.filter((e) => e.type === 'phase-changed'), [{ type: 'phase-changed', phase: s.world.phase }])
      const stars = events.filter((e) => e.type === 'stars-changed')
      starEvents += stars.length
      for (const e of stars) {
        assert.equal(e.clubId, clubOf.get(e.cloneId))
        assert.ok((VISIBLE_CATEGORIES as readonly string[]).includes(e.category) && e.from !== e.to)
      }
      const order = ['matchday-played', 'injury', 'stars-changed', 'phase-changed']
      const kinds = events.map((e) => order.indexOf(e.type)).filter((k) => k >= 0)
      assert.deepEqual(kinds, [...kinds].sort((a, b) => a - b), `event order after matchday ${md}`)
    }
    assert.ok(starEvents > 0, 'no stars-changed event in matchdays 1…19')
  },

  'CAR-016'() {
    const s = career('car-016', CLUBS[4])
    const seen = { otherRole: 0, atClub: 0, notYourTurn: false }
    let round = 0
    while (s.world.phase.kind === 'draft') {
      const state = draftState(s)
      const t = draftTurn(s.world, state)!
      assert.equal(t.clubId, user(s))
      assert.equal(t.round, round++, 'one user turn a round')
      assert.equal(t.role, WM16.rounds[t.round])
      assert.deepEqual(pendingDecisions(s), [{ kind: 'draft-pick', round: t.round, role: WM16.rounds[t.round], pick: t.state.cursor.turn }])
      const free = Object.values(s.world.clones).filter((c) => c.clubId === null && s.world.season - c.birthSeason >= WM39.eligibleAge)
      assert.deepEqual(t.options, free.filter((c) => c.role === t.role).map((c) => c.id), 'the options are the free clones of the round\'s role')
      const otherRole = free.find((c) => c.role !== t.role)!
      rejected(s, { type: 'draft-pick', cloneId: otherRole.id }, 'not-in-round'); seen.otherRole++
      const atClub = Object.values(s.world.clones).find((c) => c.clubId !== null && c.role === t.role)!
      rejected(s, { type: 'draft-pick', cloneId: atClub.id }, 'not-in-round'); seen.atClub++
      if (!seen.notYourTurn) {
        const cursor = { ...t.state.cursor, turn: (t.state.cursor.turn + 1) % CLUBS.length }
        s.world.phase = { kind: 'draft', draft: { ...t.state, cursor } }
        const other = draftTurn(s.world, (s.world.phase as typeof s.world.phase & { kind: 'draft' }).draft)
        if (other && other.clubId !== user(s)) {
          rejected(s, { type: 'draft-pick', cloneId: other.options[0] }, 'not-your-turn')
          rejected(s, { type: 'auto-draft-pick' }, 'not-your-turn')
          seen.notYourTurn = true
        }
        s.world.phase = { kind: 'draft', draft: state }
      }
      ok(s, { type: 'auto-draft-pick' })
    }
    assert.deepEqual(seen, { otherRole: WM16.rounds.length, atClub: WM16.rounds.length, notYourTurn: true })
  },

  'CAR-017'() {
    for (let n = 1; n <= 3; n++) {
      const seed = `car-017-${n}`, club = CLUBS[n * 5]
      const a = career(seed, club)
      const t = draftTurn(a.world, draftState(a))!
      const expected = chooseDraftPick(a.world, a.derived, club, t.options)
      const events = ok(a, { type: 'auto-draft-pick' })
      assert.equal(a.world.clones[expected].clubId, club)
      assert.deepEqual(events.find((e) => e.type === 'draft-picked'),
        { type: 'draft-picked', cloneId: expected, clubId: club, round: t.round, pick: t.state.cursor.turn,
          reveal: ({ 6: 1, 6.5: 2, 7: 3 } as Record<number, 1 | 2 | 3>)[synthetic.dnaById.get(a.world.clones[expected].dnaId)!.statureScore] ?? null })
      const b = career(seed, club)
      ok(b, { type: 'auto-complete-draft' })
      // WM-24: the draft's end leaves the user's auto-pick lineup and takers, which createWorld does not hold
      const w0 = createWorld(synthetic, { seed, userClubId: club, userManager: b.world.userManager! })
      assert.equal(b.world.clubs[club].lineup!.starters.length, 11)
      const mine = b.world.clubs[club] as unknown as Record<string, unknown>, theirs = w0.clubs[club] as unknown as Record<string, unknown>
      for (const key of ['lineup', 'takers']) { if (key in theirs) mine[key] = theirs[key]; else delete mine[key] }
      // WM-280: auto-complete-draft opens the summer window, which sets the boards; createWorld does not
      delete b.world.boards
      assert.equal(hashOf(b.world), worldHash(w0))
    }
  },

  'CAR-018'() {
    const s = career('car-018')
    ok(s, { type: 'auto-complete-draft' })
    for (let d = 1; d < WM91.summer; d++) { declineBids(s); ok(s, { type: 'advance-window-day' }) }   // the AI bids for the user's clones turned down
    declineBids(s)   // day 21's too
    assert.deepEqual(pendingDecisions(s), [])
    const d4 = eligible(s).filter((c) => c.role === 'D').slice(0, 4)
    for (const c of d4) c.clubId = null
    clubsChanged(s.world)
    const problems = [{ code: 'squad-size', count: WM41.season1 - 4 }, { code: 'role-minimum', role: 'D', count: WM15.quota.D - 4 }]
    assert.deepEqual(rejected(s, { type: 'advance-window-day' }, 'squad-illegal').problems, problems)
    assert.deepEqual(pendingDecisions(s), [{ kind: 'squad-illegal', problems }])
    for (const c of d4) c.clubId = user(s)
    clubsChanged(s.world)
    ok(s, { type: 'advance-window-day' })
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
  },

  'CAR-019'() {
    const s = career('car-019')
    toMatchday1(s)
    playUntil(s, 5)
    const means = s.world.seasonState.divisions[0].leagueMeans!
    for (const rotation of [true, false]) {
      const expected = autoLineup(s.world, s.derived, user(s), means, { rotation, manager: managersOf(s.world, s.pack)(user(s)) })
      const before = structuredClone(s.world.clubs[user(s)].lineup!), takers = structuredClone(s.world.clubs[user(s)].takers)
      const places = s.world.clubs[user(s)].captainPlaces ?? before.captains ?? []
      ok(s, { type: 'auto-pick-lineup', rotation })
      const { bench, captains, ...eleven } = s.world.clubs[user(s)].lineup!
      assert.deepEqual(eleven, expected)
      assert.equal(captains!.length, WM194.list)
      assert.equal(new Set(captains).size, WM194.list)
      for (const id of captains!) assert.ok(expected.starters.includes(id), 'captains start')
      for (let i = 0; i < WM194.list; i++) {
        const id = places[i]
        if (id !== undefined && expected.starters.includes(id)) assert.equal(captains![i], id, `captain ${i} keeps his place`)
      }
      assert.deepEqual(s.world.clubs[user(s)].takers, takers, 'the takers stay as they were')
      assert.deepEqual(bench, pickBench(s.world, s.derived, user(s), expected, divisionOf(s.world, user(s))))   // beside it, its WM-180 bench
    }
  },

  'CAR-021'() {
    const s = career('car-021')
    ok(s, { type: 'auto-complete-draft' })
    ok(s, { type: 'auto-pick-lineup', rotation: false })
    const held = s.world.clubs[user(s)].lineup!
    const kid = academy(s)[0].id, starters = [...held.starters.slice(0, 10), kid]
    const lineup: Lineup = { ...held, starters, captains: held.captains!.filter((id) => starters.includes(id)) }
    // WM-39: the user's own lineup takes him
    ok(s, { type: 'set-lineup', lineup })
    assert.deepEqual(s.world.clubs[user(s)].lineup!.starters, starters)
    // an automatic lineup keeps WM-24's shortage rule
    assert.deepEqual(validateLineup(s.world, user(s), lineup, 0, 'auto'), [{ code: 'academy', cloneId: kid, slotIndex: 10 }])
  },

  'CAR-022'() {
    const s = career('car-022')
    ok(s, { type: 'auto-complete-draft' })
    const all = eligible(s).sort((a, b) => a.id - b.id)
    for (const c of all.slice(0, 16)) c.injuredFor = 4
    const fit = all.slice(16).map((c) => c.id)
    const kids = academy(s).map((c) => c.id).sort((a, b) => draftScore(s.world, s.derived, a) - draftScore(s.world, s.derived, b) || a - b)
    assert.ok(kids.length >= 3)
    const before = structuredClone(s.world.clubs[user(s)].lineup!), places = s.world.clubs[user(s)].captainPlaces ?? before.captains ?? []
    const lineup: Lineup = { formation: '4-4-2', starters: [...fit, kids[0], kids[1]] }
    ok(s, { type: 'set-lineup', lineup })
    // WM-24, WM-194: stored with its captains kept by place while they start and the rest in bestCaptains' order; no fit clone is left for the bench
    const slots: (CloneId | undefined)[] = Array.from({ length: WM194.list }), used = new Set<CloneId>()
    places.forEach((id: CloneId | undefined, i: number) => { if (id !== undefined && lineup.starters.includes(id) && !used.has(id)) { slots[i] = id; used.add(id) } })
    for (const id of bestCaptains(s.derived, lineup.starters)) {
      if (used.has(id)) continue
      const i = slots.indexOf(undefined)
      if (i < 0) break
      slots[i] = id; used.add(id)
    }
    assert.deepEqual(s.world.clubs[user(s)].lineup, { ...lineup, captains: slots.filter((id): id is CloneId => id !== undefined), bench: [] })
    // WM-39: a third academy clone in place of a fit eligible clone is the user's choice; an automatic lineup refuses him
    const third: Lineup = { formation: '4-4-2', starters: [...fit.slice(0, 8), kids[0], kids[1], kids[2]] }
    assert.deepEqual(validateLineup(s.world, user(s), third, 0, 'auto'), [{ code: 'academy', cloneId: kids[2], slotIndex: 10 }])
    ok(s, { type: 'set-lineup', lineup: third })
    assert.deepEqual(s.world.clubs[user(s)].lineup!.starters, third.starters)
  },

  'CAR-023'() {
    const s = career('car-022')
    ok(s, { type: 'auto-complete-draft' })
    const all = eligible(s).sort((a, b) => a.id - b.id)
    for (const c of all.slice(0, 16)) c.injuredFor = 4
    const kids = academy(s).map((c) => c.id).sort((a, b) => draftScore(s.world, s.derived, b) - draftScore(s.world, s.derived, a) || a - b)
    ok(s, { type: 'auto-pick-lineup', rotation: true })
    const picked = s.world.clubs[user(s)].lineup!.starters.filter((id) => ageIn(s, s.world.clones[id]) < WM39.eligibleAge)
    assert.deepEqual([...picked].sort((a, b) => a - b), kids.slice(0, 2).sort((a, b) => a - b))
  },

  'CAR-024'() {
    const s = career('car-024')
    toMatchday1(s)
    for (let md = 1; md <= WM91.winterAfterMatchday; md++) play(s)   // a bid for the user's clone holds the matchday until turned down
    assert.deepEqual(s.world.phase, { kind: 'winter-window', day: 1 })
    const point = 1 + WM91.winterAfterMatchday / WM34.matchdays
    const snapshot = new Map([...s.derived.clones].map(([id, e]) => [id, Array.from(e.current)]))
    const check = (when: string) => {
      assert.equal(seasonPoint(s.world), point, when)
      assert.equal(s.derived.point, point, when)
      for (const [id, current] of snapshot) assert.deepEqual(Array.from(s.derived.clones.get(id)!.current), current, `${when}: current of ${id}`)
    }
    for (let d = 1; d <= WM91.winter; d++) {
      const events = day(s)
      assert.ok(events.every((e) => e.type !== 'stars-changed'), `stars-changed on window day ${d}`)
      check(`after window day ${d}`)
    }
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: WM91.winterAfterMatchday + 1 })
    play(s)
    assert.equal(s.derived.point, 1 + (WM91.winterAfterMatchday + 1) / WM34.matchdays)
  },

  'CAR-013'() {
    // the board keeps the user (boardKeepsUser), so no sacking ends the walk
    const s = career('car-013')
    toMatchday1(s)
    playUntil(s, 20)
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 20 })
    // Next window in the second half plays the matchdays left and stops at the season review
    for (;;) {
      const step = nextStep(s, 'next-window')
      if ('stop' in step) {
        if (step.stop === 'decision') { answerDecisions(s); continue }
        assert.deepEqual(step, { stop: 'target-reached' })
        break
      }
      ok(s, step)
    }
    assert.deepEqual(s.world.phase, { kind: 'season-end', stage: { name: 'summary' } })
    assert.deepEqual(nextStep(s, 'season-end'), { stop: 'target-reached' })
    assert.deepEqual(nextStep(s, 'next-window'), { stop: 'target-reached' })
    assert.deepEqual(nextStep(s, 'next-decision'), { stop: 'target-reached' })
    assert.deepEqual(nextStep(s, 'window-end'), { stop: 'target-reached' })
    assert.deepEqual(nextStep(s, { matchday: WM34.matchdays }), { stop: 'target-reached' })
    const summary = structuredClone(s.world)
    const events = ok(s, { type: 'continue' })
    assert.equal(s.world.season, 2)
    assert.equal(s.world.phase.kind, 'season-end')
    assert.ok(s.world.phase.kind === 'season-end' && s.world.phase.stage.name === 'youth-draft')
    assert.deepEqual(pendingDecisions(s).map((d) => d.kind), ['youth-pick'])
    assert.equal(Object.values(s.world.clones).filter((c) => ageIn(s, c) === 14).length, 40)
    assert.deepEqual(events[events.length - 1], { type: 'phase-changed', phase: s.world.phase })

    // The same summary with the user's academy full after ageing: no user pick, the career reaches the new season.
    const f: Session = { pack: synthetic, world: structuredClone(summary), derived: buildDerived(summary), journal: [], version: 0 }
    const next = f.world.season + 1
    const have = own(f).filter((c) => next - c.birthSeason <= WM39.to).length
    const extra = Object.values(f.world.clones).filter((c) => c.clubId === null && ageIn(f, c) >= WM39.eligibleAge).sort((a, b) => a.id - b.id).slice(0, WM39.max - have)
    for (const c of extra) { c.clubId = user(f); c.birthSeason = next - WM39.to }
    clubsChanged(f.world)
    f.derived = buildDerived(f.world)
    ok(f, { type: 'continue' })
    assert.deepEqual(f.world.phase, { kind: 'summer-window', day: 1 })
    assert.equal(f.world.season, 2)
  },

  'CAR-014'() {
    const s = career('car-014')
    toMatchday1(s)
    playUntil(s, WM34.matchdays + 1)
    while (s.world.phase.kind === 'season-end') ok(s, { type: s.world.phase.stage.name === 'summary' ? 'continue' : 'auto-draft-youth' })
    const w = s.world
    assert.deepEqual(w.phase, { kind: 'summer-window', day: 1 })
    assert.equal(w.season, 2)
    assert.equal(w.seasonState.season, 2)
    assert.deepEqual(w.seasonState.divisions[0].positions, seasonPositions(w.seed, 2, CLUBS))
    assert.ok(w.seasonState.divisions[0].results.every((r) => r === null))
    assert.equal(w.seasonState.divisions[0].leagueMeans, null)
    toMatchday1(s)
    assert.equal(w.season, 2)
    playUntil(s, WM34.matchdays + 1)
    assert.deepEqual(w.phase, { kind: 'season-end', stage: { name: 'summary' } })
    assert.equal(w.history.seasons.length, 2)
  },

  'CAR-033'() {
    const { s } = sackingCareer('car-033')
    const events = ok(s, { type: 'continue' })
    const entered = events.flatMap((e) => (e.type === 'club-entered' ? [e.clubId] : []))
    assert.ok(entered.length === 6 && entered.every((k) => secunda(s).includes(k)), 'the entering clubs are among the Liga Secunda clubs')
    const offers = offersOf(s, 0)
    assert.deepEqual(s.world.noClub?.offers, offers)
    assert.deepEqual(offers.map((o) => o.offerId), [12, 13, 14])
    assert.ok(offers.every((o) => !o.bench), 'the drawn offers, none a bench offer')
    const at = events.findIndex((e) => e.type === 'user-sacked')
    assert.deepEqual(events.slice(at).filter((e) => e.type === 'job-offer'), offers.map((o) => ({ type: 'job-offer', offerId: o.offerId })), 'one job-offer event per offer, after the sacking')
    // WM-135, WM-285: the window draws the 3 offers first, then its first-day bench round, which leaves the user to them and
    // appoints coaches only, then the phase change
    const first = events.findIndex((e) => e.type === 'job-offer')
    assert.deepEqual(events.slice(first, first + 3).map((e) => e.type), ['job-offer', 'job-offer', 'job-offer'], 'the offers open with the window')
    assert.ok(events.slice(first + 3, -1).every((e) => e.type === 'coach-appointed'), "after them the first-day bench round's appointments alone")
    assert.equal(events.at(-1)?.type, 'phase-changed', 'then the phase change')
    assert.deepEqual(pendingDecisions(s), offers.map((o) => ({ kind: 'job-offer', offerId: o.offerId })))
    for (const target of ['next-window', 'season-end', 'next-decision'] as const) assert.deepEqual(nextStep(s, target), { stop: 'decision' }, target)
    rejected(s, { type: 'advance-window-day' }, 'pending-decisions')
  },

  'CAR-034'() {
    const { s } = sackingCareer('car-034')
    rejected(s, { type: 'accept-offer', offerId: 12 }, 'unknown-offer')   // a user with a club has no offer
    ok(s, { type: 'continue' })
    const offers = offersOf(s, 0)
    assert.deepEqual(ok(s, { type: 'decline-offer', offerId: offers[0].offerId }), [])
    assert.deepEqual(s.world.noClub?.offers, offers.slice(1), 'the declined offer closes')
    assert.deepEqual(pendingDecisions(s), offers.slice(1).map((o) => ({ kind: 'job-offer', offerId: o.offerId })))
    for (const offerId of [offers[0].offerId, 99, '13'] as unknown as number[]) {
      rejected(s, { type: 'accept-offer', offerId }, 'unknown-offer')
      rejected(s, { type: 'decline-offer', offerId }, 'unknown-offer')
    }
    rejected(s, { type: 'accept-offer' } as unknown as Command, 'unknown-offer')
    const k = offers[2].clubId
    const before = structuredClone({ club: s.world.clubs[k], clones: Object.values(s.world.clones).filter((c) => c.clubId === k) })
    // The club's manager goes free (WM-224): the draw gives one coach for every AI club (WM-222).
    const manager = Object.values(s.world.coaches ?? {}).find((c) => c.clubId === k)
    assert.ok(manager, `club ${k} has a manager`)
    assert.deepEqual(ok(s, { type: 'accept-offer', offerId: offers[2].offerId }), [{ type: 'coach-freed', coachId: manager.id, clubId: k }])
    assert.equal(manager.clubId, null)
    assert.equal(s.world.userClubId, k)
    assert.equal(s.world.noClub, undefined, 'the other offers close')
    // WM-24: the user's club holds a full eleven, bench, captains and takers after every command, the auto-pick's here
    const strip = (c: typeof before.club) => { const { lineup: _l, takers: _t, adaptation: _a, ...rest } = c; return rest }
    assert.equal(s.world.clubs[k].adaptation, 51, "WM-240: the club's adaptation to the user's manager starts at 51")
    assert.deepEqual({ club: strip(s.world.clubs[k]), clones: own(s) }, { club: strip(before.club), clones: before.clones }, "the club's squad, contracts and tactics as the AI left them")
    assert.deepEqual(validateLineup(s.world, k, s.world.clubs[k].lineup!), [], 'the stored lineup is the legal auto-pick')
    assert.deepEqual(pendingDecisions(s), [])
    rejected(s, { type: 'accept-offer', offerId: offers[1].offerId }, 'unknown-offer')
    rejected(s, { type: 'decline-offer', offerId: offers[1].offerId }, 'unknown-offer')
    rejected(s, { type: 'play-friendly' }, 'wrong-phase')
    ok(s, { type: 'advance-window-day' })
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 2 })
  },

  'CAR-035'() {
    const { s } = sackingCareer('car-035')
    ok(s, { type: 'continue' })
    const w = s.world
    const summerAt = JSON.stringify({ kind: 'summer-window', day: 1 }), winterAt = JSON.stringify({ kind: 'winter-window', day: 1 })
    const opened: { at: string; offers: JobOffer[] }[] = []
    const windowStops: string[] = []
    const events: EngineEvent[] = []
    // simulate-to the season end, every offer declined when nextStep stops on it
    for (let step = nextStep(s, 'season-end'); ; step = nextStep(s, 'season-end')) {
      if ('stop' in step) {
        if (step.stop !== 'decision') break
        const offers = w.noClub!.offers
        assert.ok(pendingDecisions(s).every((d) => d.kind === 'job-offer'), 'every stop on a decision lists only job offers')
        assert.deepEqual(pendingDecisions(s), offers.map((o) => ({ kind: 'job-offer', offerId: o.offerId })))
        const at = JSON.stringify(w.phase)
        if (at === summerAt) { assert.deepEqual(offers, offersOf(s, 0), 'the summer offers, ids 12–14'); windowStops.push(at) }
        if (at === winterAt) { assert.deepEqual(offers, offersOf(s, 1), 'the winter offers, ids 15–17'); windowStops.push(at) }
        opened.push({ at, offers: structuredClone(offers) })
        rejected(s, { type: 'advance-window-day' }, 'pending-decisions')
        for (const o of offers) ok(s, { type: 'decline-offer', offerId: o.offerId })
        continue
      }
      events.push(...ok(s, step))
    }
    assert.deepEqual(windowStops, [summerAt, winterAt], 'offers at each window opening')
    const benchStops = opened.filter((o) => o.at !== summerAt && o.at !== winterAt)
    for (const o of benchStops) assert.ok(o.offers.length > 0 && o.offers.every((x) => x.bench === true && x.offerId >= 1_000_000), `only bench offers at ${o.at}`)
    const jobOffers = events.filter((e) => e.type === 'job-offer').map((e) => (e as { offerId: number }).offerId)
    const benchIds = benchStops.flatMap((o) => o.offers.map((x) => x.offerId))
    assert.deepEqual(jobOffers, opened.filter((o) => o.at !== summerAt).flatMap((o) => o.offers.map((x) => x.offerId)), 'the job-offer events, in order')
    assert.ok([15, 16, 17, ...benchIds].every((id) => jobOffers.includes(id)), 'the winter drawn offers and the bench offers opened')
    assert.ok(!events.some((e) => e.type === 'friendly-played'), 'no friendly of the user')
    assert.ok(w.seasonState.friendlies?.length === 160 && w.seasonState.friendlies.every((f) => f.result !== null), "every club's friendlies played")
    w.seasonState.divisions.forEach((d, k) => assert.ok(d.results.length === 380 && d.results.every((r) => r !== null), `division ${k} played every match`))
    const prima = standings(w, Infinity, 2)
    assert.deepEqual(events.filter((e) => e.type === 'season-ended'), [{ type: 'season-ended', season: 2, championId: prima[0].clubId }], "the champion of the Liga Prima of the user's league")
    const record = w.history.seasons.at(-1)!
    assert.equal(record.userClubId, null)
    assert.deepEqual(record.table.map((r) => r.clubId), prima.map((r) => r.clubId))
    const rolled = ok(s, { type: 'continue' })
    assert.ok(!rolled.some((e) => e.type === 'user-sacked'))
    assert.deepEqual([w.season, w.phase], [3, { kind: 'summer-window', day: 1 }], 'the youth draft runs to its end')
    const season3 = w.noClub!
    const bench3 = season3.offers.filter((o) => o.bench === true)
    if (bench3.length > 0) {
      assert.equal(bench3.length, season3.offers.length, 'season 3 opens with bench offers only')
      assert.ok(bench3.every((o) => o.offerId >= 1_000_000), 'bench offer ids')
      assert.deepEqual(season3, { league: 1, offers: bench3 }, 'season 3 opens with the bench offers')
    } else {
      assert.deepEqual(season3, { league: 1, offers: offersOf(s, 0) }, 'season 3 opens with 3 new offers, ids 18–20')
    }
  },

  'CAR-036'() {
    const { s } = sackingCareer('car-036')
    ok(s, { type: 'continue' })
    const free = Object.values(s.world.clones).find((c) => c.clubId === null)!.id
    const clubCommands: Command[] = [
      { type: 'draft-pick', cloneId: free }, { type: 'auto-draft-pick' }, { type: 'auto-complete-draft' }, { type: 'redraw-squad' },
      { type: 'set-lineup', lineup: { formation: '4-4-2', starters: [] } }, { type: 'auto-pick-lineup', rotation: false },
      { type: 'set-tactics', tactics: NEUTRAL_TACTICS }, { type: 'play-friendly' }, { type: 'draft-youth', cloneId: free }, { type: 'auto-draft-youth' },
      { type: 'set-tactics', tactics: null }, { type: 'auto-pick-lineup', rotation: 'yes' }, { type: 'set-lineup' },
    ] as unknown as Command[]
    for (const cmd of clubCommands) rejected(s, cmd, 'no-club')
    rejected(s, { type: 'continue' }, 'wrong-phase')
    rejected(s, { type: 'play-matchday' }, 'wrong-phase')
    for (const o of s.world.noClub!.offers) ok(s, { type: 'decline-offer', offerId: o.offerId })
    for (let d = 1; d <= WM91.summer; d++) ok(s, { type: 'advance-window-day' })
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
    for (const cmd of clubCommands.filter((c) => ['set-lineup', 'auto-pick-lineup', 'set-tactics'].includes(c.type))) rejected(s, cmd, 'no-club')
    ok(s, { type: 'play-matchday' })
  },

  'CAR-032'() {
    const s = career('car-032')
    toMatchday1(s)
    const held = s.world.clubs[user(s)].lineup!
    const lineup: Lineup = { formation: held.formation, starters: [...held.starters] }
    // The weakest leader among the outfield starters, so that the name, not the default, decides.
    const lead = (id: CloneId) => s.derived.clones.get(id)!.current[ATTR_INDEX.leadership]
    const named = lineup.starters.slice(1).reduce((x, y) => (lead(y) < lead(x) ? y : x))
    assert.notEqual(lineup.starters[lineupCaptain(s.derived, lineup)], named, 'the default captain is another clone')
    const cmd: Command = { type: 'set-lineup', lineup: { ...lineup, captains: [named] } }
    ok(s, cmd)
    // WM-194: the list is completed to 3 in bestCaptains' order, the named one first
    const caps = s.world.clubs[user(s)].lineup!.captains!
    assert.equal(caps[0], named)
    assert.deepEqual(caps, [named, ...bestCaptains(s.derived, lineup.starters).filter((id) => id !== named)].slice(0, WM194.list))
    // One who is not a starter: rejected, with the stored lineup and worldHash as they were (rejected checks the hash).
    const benchId = eligible(s).find((c) => !lineup.starters.includes(c.id))!.id
    const stored = structuredClone(s.world.clubs[user(s)].lineup)
    const r = rejected(s, { type: 'set-lineup', lineup: { ...lineup, captains: [benchId] } }, 'lineup-invalid')
    assert.deepEqual(r.problems, [{ code: 'captain', cloneId: benchId }])
    assert.deepEqual(s.world.clubs[user(s)].lineup, stored)
    // A lineup with none takes the 3 best leaders (no list is ever empty).
    ok(s, { type: 'set-lineup', lineup })
    assert.deepEqual(s.world.clubs[user(s)].lineup!.captains, bestCaptains(s.derived, lineup.starters))
    // The match plays him as captain: the lineup as played carries him, and the chain's kick-off reads him.
    ok(s, cmd)
    ok(s, { type: 'play-matchday' })
    const f = schedule(s.world.seasonState.divisions[0].positions).find((x) => x.matchday === 1 && (x.homeId === user(s) || x.awayId === user(s)))!
    const played = s.world.seasonState.divisions[0].results[f.index]!.lineups[f.homeId === user(s) ? 'home' : 'away']
    assert.equal(played.captains![0], named)
    assert.equal(played.starters[lineupCaptain(s.derived, played)], named)
  },

  'CAR-015'() {
    const s = career('car-015')
    ok(s, { type: 'auto-complete-draft' })
    s.harness = { answerU: plainSeller(s) }   // the seller's draw pinned to a yes from R, else a counter
    const [a, b] = dearCalm(s)
    for (const c of [a, b]) ok(s, { type: 'open-negotiation', cloneId: c.id, feeK: Math.ceil(0.6 * c.marketValueK) })
    assert.deepEqual(pendingDecisions(s), [], 'nothing waits for the user before the sellers answer')
    ok(s, { type: 'advance-window-day' })
    assert.deepEqual(pendingDecisions(s), [{ kind: 'negotiation-reply', negotiationId: 1 }, { kind: 'negotiation-reply', negotiationId: 2 }])
    for (const target of ['next-window', 'season-end', 'next-decision'] as const) assert.deepEqual(nextStep(s, target), { stop: 'decision' }, target)
    rejected(s, { type: 'advance-window-day' }, 'pending-decisions')
    const counter = s.world.market!.negotiations[0].fee!.counterK!
    ok(s, { type: 'counter', negotiationId: 1, feeK: counter - 1 })
    assert.deepEqual(pendingDecisions(s), [{ kind: 'negotiation-reply', negotiationId: 2 }])
    rejected(s, { type: 'advance-window-day' }, 'pending-decisions')
    ok(s, { type: 'walk-away', negotiationId: 2 })
    assert.deepEqual(pendingDecisions(s), [])
    ok(s, { type: 'advance-window-day' })
  },

  'CAR-020'() {
    const s = career('car-020-b')
    ok(s, { type: 'auto-complete-draft' })
    s.harness = { answerU: plainSeller(s) }   // the seller's draw pinned to a yes from R (90% of R on the deadline day), else a counter
    for (let d = 1; d < WM91.summer - 1; d++) { declineBids(s); ok(s, { type: 'advance-window-day' }) }
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: WM91.summer - 1 })
    const [t] = dearCalm(s)
    const offer = Math.ceil(0.6 * t.marketValueK)
    ok(s, { type: 'open-negotiation', cloneId: t.id, feeK: offer })
    ok(s, { type: 'advance-window-day' })
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: WM91.summer })
    // the other clone is taken on the deadline day, since one taken the day before may have gone on loan since
    const other = dearCalm(s).find((c) => c.id !== t.id)!
    // the deadline day opens negotiations, and the seller answers each offer within the command (WM-91, WM-99)
    ok(s, { type: 'open-negotiation', cloneId: other.id, feeK: other.marketValueK })
    const mine = (id: number) => s.world.market!.negotiations.find((x) => x.cloneId === id && x.buyerId === s.world.userClubId)!
    const m = mine(other.id), n = mine(t.id)
    assert.notEqual(m.turn, 'seller', 'the seller answers the opening at once')
    assert.deepEqual([n.status, n.stage, n.turn], ['open', 'fee', 'buyer'])
    ok(s, { type: 'counter', negotiationId: n.id, feeK: offer + 1 })
    assert.notEqual(n.turn, 'seller', 'the seller answers the counter at once')
    // what waits for the user blocks the advance (GQ-9) until he walks away; any talks still open close with the window
    rejected(s, { type: 'advance-window-day' }, 'pending-decisions')
    for (const x of [m, n]) if (x.status === 'open') ok(s, { type: 'walk-away', negotiationId: x.id })
    const open = s.world.market!.negotiations.filter((x) => x.status === 'open').map((x) => x.id)
    const events = ok(s, { type: 'advance-window-day' })
    const updates = events.filter((e) => e.type === 'negotiation-updated')
    assert.deepEqual(updates, open.map((id) => ({ type: 'negotiation-updated', negotiationId: id, status: 'closed' })))
    assert.ok(events.findLastIndex((e) => e.type === 'negotiation-updated') < events.findIndex((e) => e.type === 'phase-changed'), 'closed before the phase change')
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
    assert.equal(s.world.market, undefined, 'no negotiation is left')
  },
}
