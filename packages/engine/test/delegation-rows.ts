// Rows on the user's delegation (WM-257; UMG-021…UMG-033): the parts of his club the user leaves to his manager, who chooses
// them before every match by the rules an AI club's manager follows. The expected choices are recomputed here from those rules
// (WM-24, WM-75, WM-173, WM-180, WM-194, WM-228, WM-254, WM-255, WM-57), never read from the delegation module. The kick-offs of a
// friendly, a league match and a cup match are read on a two-league career of a generated small almanac (codec-rows.ts's SAV-001
// small world); UMG-032's matchday-1 lineups on the four-league world of the official almanac's runtime pack (build/, `make
// runtime-pack`); the rest on the synthetic 20-club fixture. Run by delegation.test.ts and by specs/adapters/user-manager.ts.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  ATTR_INDEX, FIRST_CUP, FORMATION_IDS, FRIENDLY, WM18, WM75, WM173, WM254, againstOpponent, aiTactics, applyCommand, autoLineup, bestCaptains, bestLineup, bestTakers, buildPackIndex,
  careerWorld, createCareer, cupOfCompetition, delegatedParts, divisionOf, familiarityReader, fitSet, formationLineup, formationLineups, generateWorld,
  harnessUserClub, isSuspended, knownFormations, leagueDivisions, managersOf, matchKey, matchdayLineups, nextMatchday, openingLineups, pendingDecisions,
  nextStep, pickBench, playFamiliarity, runQuery, schedule, slotSide, userManagerFormations, worldHash,
  type CloneId, type ClubId, type Command, type Competition, type DnaId, type Familiarity, type FormationId, type LeagueMeans, type Lineup, type LineupView,
  type MatchSide, type MatchState, type PackIndex, type Session, type Slot, type Tactics, type Takers, type World,
} from '../src/index.ts'
import { keptLineup } from '../src/chain.ts'
import { RUNTIME_VERSION, validateAlmanacClubs, type AlmanacClubs, type RuntimePack } from '@football-reborn/contract'
import { answer, apply, harnessCareer } from '../harness/metrics.ts'

import { CLUBS, OFFICIAL, OFFICIAL_CLUBS, SMALL, TWO } from './generate-packs.ts'
import { syntheticRuntimePack, testCoach } from './synthetic-pack.ts'

const SEED = 'g155'
// UMG-023's own seed: on it coach 51555 knows several formations, the club kicks off in more than one and WM-255's formation differs from
// WM-228's at a league or cup kick-off
const UMG023_SEED = 'g172'
const UMG023_COACH = 51555
// a seed on which the test coach's manager keeps one formation to the cup kick-off and the banned pair moves the sliders; a change of the
// market changes the club's squad, and then the seed may no longer hold (WM-255)
const UMG031_SEED = 'g158'
const SLIDERS: Tactics = { tempo: 2, width: 4, pressing: 2, lineHeight: 4, passingStyle: 2, mentality: 3 }

export function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}
function rejected(s: Session, cmd: Command, code: string): void {
  const r = applyCommand(s, cmd)
  assert.ok(!r.ok, `${cmd.type} accepted`)
  assert.equal(r.rejection.code, code, cmd.type)
}
const decline = (s: Session) => {
  for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
}
const userOf = (s: Session): ClubId => s.world.userClubId!
const held = (s: Session): Lineup => structuredClone(s.world.clubs[userOf(s)].lineup!)
const managerOf = (s: Session) => managersOf(s.world, s.pack)(userOf(s))

// ---------- the two-league career ----------

const smalls = new Map<string, { pack: PackIndex; clubs: AlmanacClubs }>()
function smallWorld(seed = SEED) {
  let small = smalls.get(seed)
  if (!small) {
    const g = generateWorld({ almanac: SMALL, almanacClubs: CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: TWO, seed })
    small = { pack: buildPackIndex(g.pack, `${seed}-small`), clubs: g.clubs }
    smalls.set(seed, small)
  }
  return small
}
/**
 * A coach a row gives the user's club: the pack coach of `id` whose person has no player profile and who knows at least three
 * formations on `seed` (WM-227), so that the manager has a choice of formation to make.
 */
function multiCoach(pack: PackIndex, seed: string, id: number): number {
  const c = pack.pack.coaches.find((x) => x.id === id)
  assert.ok(c && !pack.dnaById.has(c.person as DnaId), `coach ${id} has no player profile`)
  assert.ok(userManagerFormations(c, seed).length >= 3, `coach ${id} knows several formations on seed ${seed}`)
  return id
}

/**
 * UMG-023 on UMG023_SEED g172 uses coach 51555 (UMG023_COACH) and UMG-030 on SEED g155 uses coach 51562 (TWO_LEAGUE_COACH): of the
 * pack's coaches whose person has no player profile, each knows several formations on his seed, makes the club kick off in more than
 * one formation across the run and plays WM-255's formation against a different WM-228's at a league or cup kick-off.
 */
const TWO_LEAGUE_COACH = 51562
/**
 * UMG-028: the fixture's manager on seed umg-025, coach 38. The seed's testCoach (coach 1) knows one formation and WM-255's lineup
 * equals WM-228's; coach 38 knows 5 formations on the seed and plays WM-255's 4-6-0 against WM-228's 4-4-1-1 at matchday 1.
 */
const AUTOPILOT_COACH = 38

/** A career of two leagues on `seed` (SEED by default), the user's club WM-114's, its draft completed, under `coach` (testCoach by default). */
function twoLeagueCareer(coach?: number, seed = SEED): Session {
  const { pack, clubs } = smallWorld(seed)
  const s = createCareer(pack, {
    seed, league: 0, userClubId: harnessUserClub(pack, careerWorld(pack, seed, [], TWO)), clubs,
    coach: coach ?? testCoach(pack), size: TWO,
  })
  assert.ok(!('error' in s), JSON.stringify(s))
  ok(s, { type: 'auto-complete-draft' })
  return s
}

/** One kick-off of the user's: his side as the match holds it, and his held lineup before the command that played it. */
export interface KickOff { competition: Competition; side: MatchSide; before: Lineup }
const sideOf = (s: Session): MatchSide => {
  const m = s.match!.f.m
  return m.ctx.fixture.homeId === userOf(s) ? m.ctx.home : m.ctx.away
}
/**
 * The career followed from summer day 1 to its first cup match: each friendly of the user's and each league and cup match opened at
 * its kick-off, where `check` reads it, then finished; `beforeLeague` runs before the first league match is opened, and `afterMatch`
 * right after each `finish-match` (a league match's may open the cup match of the date at once). Returns the kick-offs by kind.
 */
function followed(
  s: Session, check: (s: Session, k: KickOff) => void, beforeLeague: (s: Session) => void = () => {}, afterMatch: (s: Session) => void = () => {},
) {
  const user = userOf(s), seen = { friendly: 0, league: 0, cup: 0 }
  const open = () => {
    const before = held(s)
    ok(s, { type: 'open-match' })
    while (s.match) {
      const c = s.match.f.m.ctx.competition
      check(s, { competition: c, side: sideOf(s), before })
      seen[c === FRIENDLY ? 'friendly' : c >= FIRST_CUP ? 'cup' : 'league']++
      ok(s, { type: 'finish-match' })
      afterMatch(s)
    }
  }
  while (s.world.phase.kind !== 'matchday') {
    decline(s)
    const p = s.world.phase
    if (p.kind === 'summer-window' && (s.world.seasonState.friendlies ?? []).some((f) => f.day === p.day && f.result === null && (f.homeId === user || f.awayId === user))) open()
    ok(s, { type: 'advance-window-day' })
  }
  beforeLeague(s)
  for (let n = 0; seen.cup === 0; n++) {
    assert.ok(n < 10, 'a cup match of the user\'s within 10 matchdays')
    decline(s)
    open()
  }
  assert.ok(seen.friendly > 0 && seen.league > 0, JSON.stringify(seen))
  return seen
}

/** WM-17, WM-131, WM-228: the means an AI club's formation is chosen against in competition `c`, as the world stands. */
function aiMeans(s: Session, c: Competition): LeagueMeans {
  const { world, derived: d } = s, managers = managersOf(world, s.pack)
  if (c === FRIENDLY) return openingLineups(world, d, world.leagues.flatMap((l) => l.clubIds), FRIENDLY, managers).pick
  if (c >= FIRST_CUP) {
    const cup = cupOfCompetition(c)
    const divs = cup.kind === 'league' ? leagueDivisions(world, cup.league) : world.leagues.map((_, l) => leagueDivisions(world, l)[0])
    const lm = divs.map((v) => world.seasonState.divisions[v].leagueMeans!)
    return { offence: lm.reduce((t, m) => t + m.offence, 0) / lm.length, resistance: lm.reduce((t, m) => t + m.resistance, 0) / lm.length }
  }
  return world.seasonState.divisions[c].leagueMeans ?? openingLineups(world, d, world.divisions[c].clubIds, c, managers).means
}
/** WM-255: the formation an AI club's manager chooses for `club` against `opp` under `means` in competition `c`, from the clubs' WM-228 formation lineups and auto-lineups with WM-254's familiarity weighed. */
function aiAgainst(s: Session, c: Competition, club: ClubId, opp: ClubId, means: LeagueMeans): FormationId {
  const { world, derived: d } = s, managers = managersOf(world, s.pack)
  const own = formationLineups(world, d, club, { rotation: true, competition: c, manager: managers(club) })
  const ownAuto = bestLineup(world, d, own, means, managers(club), familiarityReader(world, club))
  const theirs = formationLineups(world, d, opp, { rotation: true, competition: c, manager: managers(opp) })
  const oppAuto = bestLineup(world, d, theirs, means, managers(opp), familiarityReader(world, opp))
  return againstOpponent(world, d, own, ownAuto, oppAuto, means, managers(club), familiarityReader(world, club)).formation
}
/** WM-257, WM-255: the formation an AI club's manager chooses for the user's club for the match in competition `c`. */
function aiFormation(s: Session, c: Competition): FormationId {
  const user = userOf(s), v = divisionOf(s.world, user)
  if (c === FRIENDLY) return autoLineup(s.world, s.derived, user, aiMeans(s, FRIENDLY), { rotation: true, competition: FRIENDLY, manager: managerOf(s) }).formation
  if (c >= FIRST_CUP) {
    const f = s.match!.f.m.ctx.fixture
    return aiAgainst(s, c, user, f.homeId === user ? f.awayId : f.homeId, aiMeans(s, c))
  }
  if (s.world.seasonState.divisions[v].leagueMeans) return matchdayLineups({ ...s, harness: { userAi: true } }, v).auto[user].formation
  const md = nextMatchday(s.world)
  const f = schedule(s.world.seasonState.divisions[v].positions).find((x) => x.matchday === md && (x.homeId === user || x.awayId === user))!
  return aiAgainst(s, c, user, f.homeId === user ? f.awayId : f.homeId, aiMeans(s, c))
}
/** WM-57, WM-234: an AI manager's sliders for `lineup`, on its fit against the user's division's slider means, shifted by his style. */
const aiSliders = (s: Session, lineup: Lineup): Tactics =>
  aiTactics(fitSet(s.derived, lineup, s.world.seasonState.divisions[divisionOf(s.world, userOf(s))].sliderMeans), managerOf(s)?.style ?? null)
/** WM-24, WM-75, WM-230, WM-180: the eleven an AI manager fields in `formation` for competition `c`, and its bench. */
function aiEleven(s: Session, formation: FormationId, c: Competition): { starters: Lineup['starters']; bench: Lineup['starters'] } {
  const l = formationLineup(s.world, s.derived, userOf(s), formation, { rotation: true, competition: c, manager: managerOf(s) })
  return { starters: l.starters, bench: pickBench(s.world, s.derived, userOf(s), l, c) }
}
const takersOf = (s: Session): Takers => structuredClone(s.world.clubs[userOf(s)].takers!)
/** A clone of the user's club who can play competition `c`: not injured, not suspended there. */
const fitFor = (s: Session, id: number, c: Competition = divisionOf(s.world, userOf(s))): boolean => {
  const x = s.world.clones[id as never]
  return x?.clubId === userOf(s) && x.injuredFor === 0 && !isSuspended(x, c)
}

/**
 * UMG-021: the lineup left to the manager. The user holds his formation and sliders; after `delegate` and at the kick-off of every
 * friendly, league and cup match his eleven and bench are WM-24's with WM-75's rotation in that formation and WM-180's bench, a
 * starter tired below WM-75's rest condition before the first league match left out; his formation and sliders stay his.
 */
export function umg021(): void {
  const s = twoLeagueCareer()
  const formation: FormationId = held(s).formation === '4-3-3' ? '4-4-2' : '4-3-3'
  ok(s, { type: 'set-formation', formation })
  ok(s, { type: 'set-tactics', tactics: SLIDERS })
  ok(s, { type: 'delegate', part: 'lineup', on: true })
  const c0 = divisionOf(s.world, userOf(s))
  assert.deepEqual({ starters: held(s).starters, bench: held(s).bench }, aiEleven(s, formation, c0), 'the screen shows his choice at once')
  let tired: number | null = null
  followed(s, (s, k) => {
    assert.equal(k.side.lineup.formation, formation, 'the formation stays the user\'s')
    assert.deepEqual({ starters: k.side.lineup.starters, bench: k.side.bench }, aiEleven(s, formation, k.competition), `competition ${k.competition}`)
    assert.deepEqual(k.side.tactics, SLIDERS, 'the sliders stay the user\'s')
    if (tired !== null && k.competition < FIRST_CUP) {
      assert.ok(!k.side.lineup.starters.includes(tired as never), `the tired clone ${tired} rests`)
      tired = -1
    }
  }, (s) => {
    const id = held(s).starters[5]
    s.world.clones[id].condition = WM75.rest - 10
    tired = id
  })
  assert.equal(tired, -1, 'the tired starter was checked at a league kick-off')
}

/**
 * UMG-022: the captains and takers left to the manager. The user names his captain and his takers; after `delegate` and at every
 * kick-off the captains are WM-194's 3 best leaders of the eleven that plays and the takers WM-173's lists on it; his formation and
 * sliders stay his.
 */
export function umg022(): void {
  const s = twoLeagueCareer()
  const mine = held(s), best = bestTakers(s.derived, mine)
  const lists: Takers = { penalty: [...best.penalty].reverse(), freeKick: [...best.freeKick].reverse(), corner: [...best.corner].reverse() }
  ok(s, { type: 'set-takers', takers: lists })
  ok(s, { type: 'set-lineup', lineup: { ...mine, captains: [mine.starters[10]] } })
  ok(s, { type: 'set-tactics', tactics: SLIDERS })
  assert.deepEqual(takersOf(s), lists)
  ok(s, { type: 'delegate', part: 'captains', on: true })
  assert.deepEqual(held(s).captains, bestCaptains(s.derived, held(s).starters))
  assert.deepEqual(takersOf(s), bestTakers(s.derived, held(s)))
  followed(s, (s, k) => {
    assert.equal(k.side.lineup.formation, mine.formation, 'the formation stays the user\'s')
    assert.deepEqual(k.side.lineup.captains, bestCaptains(s.derived, k.side.lineup.starters), `captains, competition ${k.competition}`)
    assert.deepEqual(k.side.takers, bestTakers(s.derived, k.side.lineup), `takers, competition ${k.competition}`)
    assert.deepEqual(k.side.tactics, SLIDERS, 'the sliders stay the user\'s')
  })
}

/**
 * UMG-023: the tactics left to the manager. The user holds a formation his manager does not know and his sliders; after `delegate`
 * and at every kick-off the formation is the one an AI club's manager chooses for the same match, WM-255's against the opponent at a
 * league or cup match and WM-228's at a friendly, his eleven carried onto it, and the sliders WM-57's on the eleven that plays,
 * shifted by the manager's style. On UMG023_SEED g172 the row uses coach 51555 (UMG023_COACH), who knows several formations, makes
 * the club kick off in more than one and plays WM-255's formation against a different WM-228's at a league or cup kick-off.
 */
export function umg023(): void {
  const s = twoLeagueCareer(multiCoach(smallWorld(UMG023_SEED).pack, UMG023_SEED, UMG023_COACH), UMG023_SEED)
  const known = knownFormations(managerOf(s))
  const formation = FORMATION_IDS.find((f) => !known.includes(f))!
  ok(s, { type: 'set-formation', formation })
  ok(s, { type: 'set-tactics', tactics: SLIDERS })
  const eleven = new Set(held(s).starters)
  ok(s, { type: 'delegate', part: 'tactics', on: true })
  const c0 = divisionOf(s.world, userOf(s))
  assert.equal(held(s).formation, aiFormation(s, c0), 'the formation right after delegate')
  assert.ok(known.includes(held(s).formation), 'a formation he knows')
  assert.deepEqual(new Set(held(s).starters), eleven, 'the user\'s eleven, carried')
  assert.deepEqual(s.world.clubs[userOf(s)].tactics, aiSliders(s, held(s)))
  let differs = false
  followed(s, (s, k) => {
    assert.equal(k.side.lineup.formation, aiFormation(s, k.competition), `formation, competition ${k.competition}`)
    if (k.competition === FRIENDLY || k.competition < FIRST_CUP) {
      assert.equal(k.before.formation, k.side.lineup.formation, `formation before open-match, competition ${k.competition}`)
    }
    if (k.competition !== FRIENDLY) {
      const wm228 = autoLineup(s.world, s.derived, userOf(s), aiMeans(s, k.competition), { rotation: true, competition: k.competition, manager: managerOf(s) }).formation
      if (k.side.lineup.formation !== wm228) differs = true
    }
    assert.deepEqual(k.side.tactics, aiSliders(s, k.side.lineup), `sliders, competition ${k.competition}`)
    if (k.before.starters.every((id) => fitFor(s, id, k.competition))) {
      assert.deepEqual(new Set(k.side.lineup.starters), new Set(k.before.starters), 'the user\'s eleven, carried')
    }
  })
  assert.ok(differs, 'at least one league or cup kick-off is not WM-228\'s formation')
}

// ---------- the synthetic fixture ----------

let synth: PackIndex | null = null
const synthetic = () => (synth ??= buildPackIndex(syntheticRuntimePack(), 'synthetic'))
/** A career of the fixture on `seed`, the user at its third club, after the draft, under `coach` (testCoach by default). */
function fixtureCareer(seed: string, coach?: number): Session {
  const pack = synthetic()
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[2], coach: coach ?? testCoach(pack) })
  assert.ok(!('error' in s), JSON.stringify(s))
  ok(s, { type: 'auto-complete-draft' })
  return s
}
const toMatchday = (s: Session) => {
  while (s.world.phase.kind !== 'matchday') { decline(s); ok(s, { type: 'advance-window-day' }) }
}

/**
 * UMG-024: with no switch on, the lineup view shows no part delegated, the user's lineup (his formation and a captain he names),
 * takers and sliders play the league kick-off as he set them, and a matchday leaves them as they were, a starter who cannot play
 * aside (WM-24's fill).
 */
export function umg024(): void {
  const s = fixtureCareer('umg-021')
  const auto = held(s), formation = FORMATION_IDS.find((f) => f !== auto.formation)!
  ok(s, { type: 'set-formation', formation })
  const mine = { ...held(s), captains: [held(s).starters[9]] }
  ok(s, { type: 'set-lineup', lineup: mine })
  const best = bestTakers(s.derived, mine)
  const lists: Takers = { penalty: [...best.penalty].reverse(), freeKick: [...best.freeKick].reverse(), corner: [...best.corner].reverse() }
  ok(s, { type: 'set-takers', takers: lists })
  ok(s, { type: 'set-tactics', tactics: SLIDERS })
  assert.deepEqual((runQuery(s, { type: 'lineup' }) as LineupView).delegation, { lineup: false, captains: false, tactics: false, policy: 'balanced' }, 'the lineup view shows no part delegated')
  toMatchday(s)
  for (let md = 0; md < 3; md++) {
    decline(s)
    const set = held(s)
    ok(s, { type: 'open-match' })
    const side = sideOf(s)
    assert.equal(side.lineup.formation, formation)
    set.starters.forEach((id, i) => { if (fitFor(s, id)) assert.equal(side.lineup.starters[i], id, `slot ${i} keeps his clone`) })
    assert.equal(side.lineup.captains?.[0], fitFor(s, mine.captains[0]) ? mine.captains[0] : side.lineup.captains?.[0])
    assert.deepEqual(side.tactics, SLIDERS)
    assert.deepEqual(side.takers, lists)
    ok(s, { type: 'finish-match' })
    const after = held(s)
    assert.equal(after.formation, formation)
    set.starters.forEach((id, i) => { if (fitFor(s, id)) assert.equal(after.starters[i], id, `slot ${i} after matchday`) })
    assert.deepEqual(s.world.clubs[userOf(s)].tactics, SLIDERS)
    assert.deepEqual(takersOf(s), lists)
  }
  assert.equal(s.world.delegation, undefined)
}

/**
 * UMG-025: while a part is on, the command that would change it is rejected delegated (set-lineup for the lineup, set-formation and
 * set-tactics for the tactics, set-takers for the captains and takers), the others are accepted, auto-pick-lineup too; at a stop of a
 * followed match set-tactics is accepted, and delegate is rejected match-open there; a part or a switch off the protocol is
 * invalid-command.
 */
export function umg025(): void {
  const s = fixtureCareer('umg-022')
  const l = () => held(s), takers = () => takersOf(s)
  ok(s, { type: 'delegate', part: 'lineup', on: true })
  rejected(s, { type: 'set-lineup', lineup: l() }, 'delegated')
  ok(s, { type: 'auto-pick-lineup', rotation: true })
  ok(s, { type: 'set-formation', formation: FORMATION_IDS.find((f) => f !== l().formation)! })
  ok(s, { type: 'set-tactics', tactics: SLIDERS })
  ok(s, { type: 'set-takers', takers: takers() })
  ok(s, { type: 'delegate', part: 'lineup', on: false })
  ok(s, { type: 'delegate', part: 'tactics', on: true })
  rejected(s, { type: 'set-formation', formation: FORMATION_IDS.find((f) => f !== l().formation)! }, 'delegated')
  rejected(s, { type: 'set-tactics', tactics: SLIDERS }, 'delegated')
  ok(s, { type: 'set-lineup', lineup: l() })
  ok(s, { type: 'set-takers', takers: takers() })
  ok(s, { type: 'auto-pick-lineup', rotation: false })
  ok(s, { type: 'delegate', part: 'tactics', on: false })
  ok(s, { type: 'delegate', part: 'captains', on: true })
  rejected(s, { type: 'set-takers', takers: takers() }, 'delegated')
  ok(s, { type: 'set-lineup', lineup: l() })
  ok(s, { type: 'set-tactics', tactics: SLIDERS })
  ok(s, { type: 'set-formation', formation: FORMATION_IDS.find((f) => f !== l().formation)! })
  rejected(s, { type: 'delegate', part: 'bench' as never, on: true }, 'invalid-command')
  rejected(s, { type: 'delegate', part: 'lineup', on: 'yes' as never }, 'invalid-command')
  ok(s, { type: 'delegate', part: 'tactics', on: true })
  toMatchday(s)
  decline(s)
  ok(s, { type: 'open-match' })
  rejected(s, { type: 'delegate', part: 'tactics', on: false }, 'match-open')
  ok(s, { type: 'stop-match' })
  ok(s, { type: 'set-tactics', tactics: SLIDERS })
  assert.deepEqual(s.match!.f.m.sides[s.match!.f.side].tac, SLIDERS, 'his sliders at the stop, for this match')
  ok(s, { type: 'finish-match' })
  assert.deepEqual(s.world.clubs[userOf(s)].tactics, aiSliders(s, held(s)), 'the manager\'s sliders after it')
  assert.deepEqual(s.world.delegation, { captains: true, tactics: true })
}

/**
 * UMG-026: each part switched off leaves the lineup, captains, takers and sliders as the manager last chose them, the world holds no
 * switch once all are off, and set-lineup, set-formation, set-tactics and set-takers are accepted again; the next matchday's kick-off
 * plays that choice.
 */
export function umg026(): void {
  const s = fixtureCareer('umg-023')
  for (const part of ['lineup', 'captains', 'tactics'] as const) ok(s, { type: 'delegate', part, on: true })
  toMatchday(s)
  const last = { lineup: held(s), takers: takersOf(s), tactics: { ...s.world.clubs[userOf(s)].tactics } }
  assert.deepEqual(last.tactics, aiSliders(s, last.lineup), 'the manager\'s sliders')
  for (const part of ['lineup', 'captains', 'tactics'] as const) {
    ok(s, { type: 'delegate', part, on: false })
    assert.deepEqual({ lineup: held(s), takers: takersOf(s), tactics: s.world.clubs[userOf(s)].tactics }, last, `${part} off`)
  }
  assert.equal(s.world.delegation, undefined)
  assert.deepEqual(delegatedParts(s), { lineup: false, captains: false, tactics: false })
  decline(s)
  ok(s, { type: 'open-match' })
  assert.deepEqual(sideOf(s).tactics, last.tactics, 'the kick-off plays his last sliders')
  assert.equal(sideOf(s).lineup.formation, last.lineup.formation)
  ok(s, { type: 'finish-match' })
  ok(s, { type: 'set-lineup', lineup: held(s) })
  ok(s, { type: 'set-formation', formation: FORMATION_IDS.find((f) => f !== held(s).formation)! })
  ok(s, { type: 'set-tactics', tactics: SLIDERS })
  ok(s, { type: 'set-takers', takers: takersOf(s) })
}

/** UMG-027: two careers of the fixture on one seed with the same commands, all three parts on, make the same choices at every step. */
export function umg027(): void {
  const run = () => {
    const s = fixtureCareer('umg-024'), out: string[] = []
    const note = () => out.push(JSON.stringify([held(s), takersOf(s), s.world.clubs[userOf(s)].tactics]))
    for (const part of ['lineup', 'captains', 'tactics'] as const) ok(s, { type: 'delegate', part, on: true })
    note()
    while (s.world.phase.kind !== 'matchday') { decline(s); ok(s, { type: 'advance-window-day' }); note() }
    for (let md = 0; md < 3; md++) { decline(s); ok(s, { type: 'play-matchday' }); note() }
    return { out, hash: worldHash(s.world) }
  }
  const a = run(), b = run()
  assert.deepEqual(a.out, b.out)
  assert.equal(a.hash, b.hash)
  assert.ok(new Set(a.out).size > 1, 'the choices move as the career goes on')
}

/**
 * UMG-028: the autopilot (Session.autopilot) leaves all three parts to the manager with no switch on: at the league kick-off the
 * user's club plays the lineup an AI club's manager chooses for it by WM-255 (matchdayLineups with the user's club under the AI),
 * its bench, captains and takers by WM-180, WM-194 and WM-173, and WM-57's sliders; set-lineup is rejected delegated; the world's
 * switches stay absent, and with the autopilot gone nothing is delegated. On seed umg-025 the row uses coach 38 (AUTOPILOT_COACH),
 * whose WM-255 lineup differs from WM-228's at matchday 1.
 */
export function umg028(): void {
  const s = fixtureCareer('umg-025', multiCoach(synthetic(), 'umg-025', AUTOPILOT_COACH))
  toMatchday(s)
  decline(s)
  s.autopilot = true
  assert.deepEqual(delegatedParts(s), { lineup: true, captains: true, tactics: true })
  rejected(s, { type: 'set-lineup', lineup: held(s) }, 'delegated')
  ok(s, { type: 'open-match' })
  const side = sideOf(s), division = divisionOf(s.world, userOf(s))
  const auto = matchdayLineups({ ...s, harness: { userAi: true } }, division).auto[userOf(s)]
  const wm228 = matchdayLineups(s, division).auto[userOf(s)]
  assert.notDeepEqual({ formation: auto.formation, starters: auto.starters }, { formation: wm228.formation, starters: wm228.starters }, 'WM-255\'s lineup differs from WM-228\'s')
  assert.equal(side.lineup.formation, auto.formation, 'the formation is WM-255\'s choice')
  assert.deepEqual({ formation: side.lineup.formation, starters: side.lineup.starters }, { formation: auto.formation, starters: auto.starters })
  assert.deepEqual(side.bench, pickBench(s.world, s.derived, userOf(s), auto, division))
  assert.deepEqual(side.lineup.captains, bestCaptains(s.derived, auto.starters))
  assert.deepEqual(side.takers, bestTakers(s.derived, auto))
  assert.deepEqual(side.tactics, aiSliders(s, auto))
  ok(s, { type: 'finish-match' })
  assert.equal(s.world.delegation, undefined)
  delete s.autopilot
  assert.deepEqual(delegatedParts(s), { lineup: false, captains: false, tactics: false })
  ok(s, { type: 'set-lineup', lineup: held(s) })
  const view = runQuery(s, { type: 'lineup' }) as LineupView
  assert.deepEqual(view.delegation, { lineup: false, captains: false, tactics: false, policy: 'balanced' })
}

/**
 * UMG-029: with the lineup left to the manager and the captains not, the user still names the captains: a set-lineup that keeps the
 * held eleven and bench and changes only the captains is accepted, and the captains stay his while the manager keeps that eleven. With
 * the captains on too it is rejected delegated, and so is a set-lineup that changes the eleven.
 */
export function umg029(): void {
  const s = fixtureCareer('umg-026')
  ok(s, { type: 'delegate', part: 'lineup', on: true })
  const chosen = held(s)
  const tenth = chosen.starters[9]
  const captains = [tenth, ...chosen.captains!.filter((id) => id !== tenth)].slice(0, 3)
  ok(s, { type: 'set-lineup', lineup: { ...chosen, captains } })
  assert.deepEqual(held(s), { ...chosen, captains }, 'his captains, the manager\'s eleven and bench')
  ok(s, { type: 'advance-window-day' })
  assert.ok(held(s).starters.includes(tenth), 'the manager keeps him in the eleven on this seed')
  assert.equal(held(s).captains![0], tenth, 'his first captain kept while he starts')
  const swapped = { ...held(s), starters: [held(s).starters[1], held(s).starters[0], ...held(s).starters.slice(2)] }
  rejected(s, { type: 'set-lineup', lineup: swapped }, 'delegated')
  ok(s, { type: 'delegate', part: 'captains', on: true })
  const now = held(s)
  rejected(s, { type: 'set-lineup', lineup: { ...now, captains: [...now.captains!].reverse() } }, 'delegated')
}

/**
 * UMG-030: the UMG-023 career, the tactics left to the manager. After each match his club's familiarity is what WM-254 gives from
 * the values before it for the formation his manager made it kick off in: that one up by 5 (at most 255) and no other formation
 * risen; over the run his manager makes it kick off in at least two formations.
 */
export function umg030(): void {
  const s = twoLeagueCareer(multiCoach(smallWorld().pack, SEED, TWO_LEAGUE_COACH))
  const formation = FORMATION_IDS.find((f) => !knownFormations(managerOf(s)).includes(f))!
  ok(s, { type: 'set-formation', formation })
  ok(s, { type: 'set-tactics', tactics: SLIDERS })
  ok(s, { type: 'delegate', part: 'tactics', on: true })
  const user = userOf(s), used = new Set<FormationId>()
  let before: Familiarity = {}, kicked: FormationId = '4-4-2', season = s.world.season, key = 0
  followed(s, (s, k) => {
    const m = s.match!.f.m
    before = structuredClone(s.world.clubs[user].familiarity ?? {})
    kicked = k.side.lineup.formation
    season = m.ctx.season
    key = matchKey(m.ctx.competition, m.ctx.fixture.index)
    used.add(kicked)
  }, () => {}, (s) => {
    const expected = structuredClone(s.world)
    expected.clubs[user].familiarity = structuredClone(before)
    playFamiliarity(expected, user, kicked, WM254.known, season, key)
    const now = s.world.clubs[user].familiarity ?? {}
    assert.deepEqual(now, expected.clubs[user].familiarity ?? {}, `familiarity after the match in ${kicked}`)
    const rose = Math.min(WM254.max, Math.max(WM254.least, before[kicked] ?? WM254.least) + WM254.known)
    assert.equal(now[kicked], rose, `the kicked-off formation ${kicked} rose by ${WM254.known}`)
    for (const f of new Set([...Object.keys(before), ...Object.keys(now)]) as Set<FormationId>) {
      if (f === kicked) continue
      const old = before[f] ?? WM254.least, cur = now[f] ?? WM254.least
      assert.ok(cur <= old, `formation ${f} did not rise (${old} → ${cur})`)
    }
  })
  assert.ok(used.size >= 2, `the manager used ${used.size} formation(s): ${[...used].join(', ')}`)
}

/** The six cup competitions, FIRST_CUP … FIRST_CUP + 5. */
const CUP_COMPS: readonly Competition[] = Array.from({ length: FRIENDLY - FIRST_CUP }, (_, i) => (FIRST_CUP + i) as Competition)
/** WM-179: gives each clone of `ids` a one-match ban in every cup competition, or clears it. */
function setCupBans(s: Session, ids: readonly CloneId[], on: boolean): void {
  for (const id of ids) {
    const c = s.world.clones[id]
    for (const k of CUP_COMPS) {
      if (on) c.cards[k] = { yellows: 0, bans: 1 }
      else delete c.cards[k]
    }
  }
}
/**
 * WM-24, WM-57: the first pair of outfield starters, in slot order, whose replacement by keptLineup for a cup match moves the manager's
 * sliders away from those on the held eleven.
 */
function cupBanPair(s: Session, lineup: Lineup): [CloneId, CloneId] {
  const slots = WM18.formations[lineup.formation]
  const outfield = slots.flatMap((slot, i) => (slot === 'GK' ? [] : [i]))
  const heldSliders = aiSliders(s, lineup)
  for (let a = 0; a < outfield.length; a++) {
    for (let b = a + 1; b < outfield.length; b++) {
      const ids: [CloneId, CloneId] = [lineup.starters[outfield[a]], lineup.starters[outfield[b]]]
      setCupBans(s, ids, true)
      const played = keptLineup(s.world, s.derived, userOf(s), lineup, FIRST_CUP)
      const differs = JSON.stringify(aiSliders(s, played)) !== JSON.stringify(heldSliders)
      setCupBans(s, ids, false)
      if (differs) return ids
    }
  }
  assert.fail('no pair of outfield starters moves the manager\'s sliders')
}

/**
 * UMG-031: the tactics and captains left to the manager, the lineup the user's, with two starters unable to play a cup match. On the
 * two-league career under the test coach the user holds the formation his manager plays at every kick-off and delegates tactics and
 * captains. At each league kick-off two outfield starters of the held lineup, the first pair in slot order whose replacement by WM-24's
 * keptLineup moves WM-57's sliders, take a one-match ban in every cup competition (WM-179). At the cup kick-off the two cannot play and
 * are not in the side's starters; the formation is the held one; the user's stored lineup is the one he held before the match opened,
 * starters, bench and formation, the two banned starters out of its starters, their slots given as before a league match (WM-263);
 * the side's sliders are WM-57's on the eleven that plays, which differ from those on the eleven held at the league kick-off;
 * and the takers' lists are WM-173's on the eleven that plays.
 */
export function umg031(): void {
  const s = twoLeagueCareer(undefined, UMG031_SEED)
  // On UMG031_SEED the test coach's manager plays the first formation he knows at every kick-off, so the user holding it keeps
  // the formation from changing the lineup.
  const formation = knownFormations(managerOf(s))[0]
  ok(s, { type: 'set-formation', formation })
  ok(s, { type: 'delegate', part: 'tactics', on: true })
  ok(s, { type: 'delegate', part: 'captains', on: true })
  let banned: [CloneId, CloneId] | null = null
  let leagueHeld: Lineup | null = null
  let checked = false
  followed(s, (s, k) => {
    if (k.competition >= FIRST_CUP && k.competition < FRIENDLY) {
      assert.ok(banned, 'a pair of starters was banned at a league kick-off')
      for (const id of banned) {
        assert.ok(!fitFor(s, id, k.competition), `the banned starter ${id} cannot play the cup match`)
        assert.ok(!k.side.lineup.starters.includes(id), `the banned starter ${id} is not in the side's starters`)
      }
      assert.equal(k.side.lineup.formation, formation, 'the formation is the held one')
      const stored = held(s)
      assert.deepEqual(
        { starters: stored.starters, bench: stored.bench, formation: stored.formation },
        { starters: k.before.starters, bench: k.before.bench, formation: k.before.formation },
        'the stored lineup is the one held before the match opened',
      )
      for (const id of banned) assert.ok(!stored.starters.includes(id), `the banned starter ${id} gave his slot in the stored lineup, as before a league match (WM-263)`)
      assert.deepEqual(k.side.tactics, aiSliders(s, k.side.lineup), 'the sliders are WM-57\'s on the eleven that plays')
      assert.ok(leagueHeld, 'the lineup held at the league kick-off')
      assert.notDeepEqual(aiSliders(s, k.side.lineup), aiSliders(s, leagueHeld), 'the eleven that plays gives other sliders than the eleven held at the league kick-off')
      assert.deepEqual(k.side.takers, bestTakers(s.derived, k.side.lineup), 'the takers are WM-173\'s on the eleven that plays')
      checked = true
    } else if (k.competition < FIRST_CUP) {
      assert.equal(k.side.lineup.formation, formation, 'the manager keeps the held formation')
      if (banned) setCupBans(s, banned, false)
      banned = cupBanPair(s, held(s))
      leagueHeld = held(s)
      setCupBans(s, banned, true)
    }
  })
  assert.ok(checked, 'the cup kick-off was checked')
}

type PlayerClass = 'CB' | 'FB' | 'MF' | 'FW' | 'GK'
/** WM-210: a starter's class by his slot and his DNA role. */
function classOf(world: World, lineup: Lineup, id: CloneId): PlayerClass {
  const i = lineup.starters.indexOf(id)
  assert.ok(i >= 0, `clone ${id} is a starter`)
  const slot: Slot = WM18.formations[lineup.formation][i]
  const role = world.clones[id].role
  if (role === 'P') return 'GK'
  if (role === 'D') return slotSide(slot) === 'C' ? 'CB' : 'FB'
  return role === 'M' ? 'MF' : 'FW'
}

let officialWorldCache: { pack: PackIndex; clubs: AlmanacClubs } | null = null
/** The official almanac's runtime pack and clubs, loaded from build/ under the repo root. */
function officialWorld(): { pack: PackIndex; clubs: AlmanacClubs } {
  if (officialWorldCache) return officialWorldCache
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
  const packFile = path.join(root, 'build/runtime-pack.json')
  const clubsFile = path.join(root, 'build/almanac/clubs.json')
  if (!fs.existsSync(packFile) || !fs.existsSync(clubsFile)) throw new Error('the official runtime pack is missing: run `make runtime-pack`')
  const bytes = fs.readFileSync(packFile)
  const runtime = JSON.parse(bytes.toString('utf8')) as RuntimePack
  if (runtime?.runtimeVersion !== RUNTIME_VERSION) throw new Error(`${packFile}: runtimeVersion ${runtime?.runtimeVersion}, expected ${RUNTIME_VERSION}`)
  const pack = buildPackIndex(runtime, crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 16))
  const json = JSON.parse(fs.readFileSync(clubsFile, 'utf8')) as unknown
  const errors = validateAlmanacClubs(json)
  if (errors.length) throw new Error(`${clubsFile}: ${errors.length} error(s), first: ${errors[0].message}`)
  officialWorldCache = { pack, clubs: json as AlmanacClubs }
  return officialWorldCache
}

/**
 * UMG-032: over the 1,280 lineups of the four-league world's matchday-1 league matches (seeds 1 to 8; 1 to 4 before,
 * where a share of 11% has a sampling error of 1.2 points against the 2 allowed; every club under
 * the AI rule), the class of the first clone of WM-173's auto-pick lists matches WM-173's shares for penalties (composure),
 * direct free kicks (longShots) and corners (crossing), within 4 points for MF and FW and within 2 for CB and FB (WM-210).
 */
export function umg032(): void {
  const { pack, clubs } = officialWorld()
  const counts: Record<'penalty' | 'freeKick' | 'corner', Record<PlayerClass, number>> = {
    penalty: { CB: 0, FB: 0, MF: 0, FW: 0, GK: 0 },
    freeKick: { CB: 0, FB: 0, MF: 0, FW: 0, GK: 0 },
    corner: { CB: 0, FB: 0, MF: 0, FW: 0, GK: 0 },
  }
  let lineups = 0
  for (const seed of ['1', '2', '3', '4', '5', '6', '7', '8']) {
    const session = harnessCareer(pack, seed, clubs)
    const observer = (m: MatchState) => {
      if (!(m.ctx.competition < FIRST_CUP && m.ctx.fixture.matchday === 1)) return
      for (const side of [m.ctx.home, m.ctx.away]) {
        const takers = bestTakers(m.ctx.derived, side.lineup)
        counts.penalty[classOf(m.ctx.world, side.lineup, takers.penalty[0])]++
        counts.freeKick[classOf(m.ctx.world, side.lineup, takers.freeKick[0])]++
        counts.corner[classOf(m.ctx.world, side.lineup, takers.corner[0])]++
        lineups++
      }
    }
    session.harness = { userAi: true, observer }
    for (;;) {
      const step = nextStep(session, { matchday: 2 })
      if ('stop' in step && step.stop !== 'decision') break
      apply(session, 'stop' in step ? answer(session) : step)
    }
  }
  assert.equal(lineups, 1280, 'the matchday-1 league lineups of the eight seeds')
  const kinds = [
    ['penalty', WM173.share.penalty],
    ['freeKick', WM173.share.freeKickShot],
    ['corner', WM173.share.corner],
  ] as const
  for (const [kind, targets] of kinds) {
    for (const cls of ['CB', 'FB', 'MF', 'FW'] as const) {
      const share = (counts[kind][cls] / lineups) * 100
      const target = targets[cls]
      const tol = cls === 'CB' || cls === 'FB' ? 2 : 4
      assert.ok(Math.abs(share - target) <= tol,
        `${kind} ${cls}: share ${share.toFixed(1)} vs target ${target.toFixed(1)} (within ${tol})`)
    }
  }
}

/**
 * UMG-033: on the fixture after the draft, the user's eleven in 4-4-2, one centre-back on composure 150, the rest
 * 100, full-backs 140, midfielders 130, one forward 120 and the other 100: the penalty list starts with the forward at 120,
 * whose 120 + 0 beats the centre-back's 150 − 58, the full-backs' 140 − 40 and the midfielders' 130 − 27; at 200 the
 * centre-back's 200 − 58 beats the forward's 120 (WM-173's offsets).
 */
export function umg033(): void {
  const s = fixtureCareer('umg-033')
  if (held(s).formation !== '4-4-2') ok(s, { type: 'set-formation', formation: '4-4-2' })
  ok(s, { type: 'auto-pick-lineup', rotation: false })
  const lineup = held(s)
  assert.equal(lineup.formation, '4-4-2', 'the eleven is the 4-4-2 auto-pick')
  const slots = WM18.formations[lineup.formation]
  const outfield = lineup.starters.map((id, i) => ({ id, slot: slots[i] })).filter((x) => x.slot !== 'GK')
    .map((x) => ({ ...x, cls: classOf(s.world, lineup, x.id) }))
  for (const cls of ['CB', 'FB', 'MF', 'FW'] as const) {
    assert.ok(outfield.some((x) => x.cls === cls), `at least one outfield starter of class ${cls}`)
  }
  const firstCB = outfield.find((x) => x.cls === 'CB')!
  const firstFW = outfield.find((x) => x.cls === 'FW')!
  for (const x of outfield) {
    const v = x.cls === 'CB' ? (x === firstCB ? 150 : 100)
      : x.cls === 'FB' ? 140
      : x.cls === 'MF' ? 130
      : x === firstFW ? 120 : 100
    s.derived.clones.get(x.id)!.current[ATTR_INDEX.composure] = v
  }
  assert.equal(bestTakers(s.derived, lineup).penalty[0], firstFW.id,
    'at 150 the forward at 120 comes first in the penalty list')
  s.derived.clones.get(firstCB.id)!.current[ATTR_INDEX.composure] = 200
  assert.equal(bestTakers(s.derived, lineup).penalty[0], firstCB.id,
    'at 200 the centre-back comes first in the penalty list')
}
