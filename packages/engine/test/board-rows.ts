// WM-280…WM-287, DEC-126: the boards, sackings, reputation and empty bench rows of specs/boards.tsv.
// Expected values are recomputed here from the rules and the keyed streams, never read back from the engine.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { starMidpoint, toStars } from '@football-reborn/contract'
import {
  WM25, WM27, WM240, WM282, WM286, WM287, afterCommand, applyCommand, benchAcceptChance, benchRound, boardOf, boardsAfterMatchday, buildPackIndex,
  careerWorld, clubManager, clubStrength, createCareer, decodeWorld, divisionOf, divisionTier, drawOffers, encodeWorld, enterSummary,
  expectedPoints, fixtureList, freeCoaches, generateWorld, hasSecunda, harnessUserClub, leagueDivisions, leagueObjective, leagueOf, levelReached,
  managerReputation, managersOf, matchdayLineups, nextMatchday, objectivePlace, openSession, openingLineups, payMerit, paySponsorBonuses, pendingDecisions,
  finalTables, recordSeason, reviewBoards, reviewChance, reviewDelta, rollover, runQuery, sack, sackChance, recentShare, sackThreshold, seasonEndPopularity, setObjectives, standings,
  startReputation, startSeason, startYouthDraft, stream, teamPhases, ticketForm, trophiesOf, trophyPopularity, wageRoomK,
  worldHash, cupObjective, cupStage,
  type BoardReview, type ClubId, type CoachId, type Command, type CupId, type DnaId, type EngineEvent, type FixtureIndex, type MatchResult, type PackIndex, type SeasonRecord, type Session, type World,
} from '../src/index.ts'
import { addSeasonRows } from '../src/history.ts'
import { CLUBS, OFFICIAL, OFFICIAL_CLUBS, SMALL, TWO } from './generate-packs.ts'
import { testCoach } from './synthetic-pack.ts'
import { pack as fixturePack } from './codec-rows.ts'
import { almanacClubs, official } from '../../../specs/adapters/draft.ts'
import { BOARD_LONG_BANDS, WORLD_LONG_BANDS, WORLD_LONG_TABLE, sizedBands } from '../harness/bands.ts'
import { evaluateLong, longPass, pooledSummary, type BoardFacts, type LongFacts } from '../harness/long.ts'

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x))
const round = Math.round

function ok(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
/**
 * One league matchday and, in a week with a cup day after it, that cup day, the bids before it walked away from: the matchday
 * closes, and the boards move (WM-281, WM-282), once the cup day is played. The events of both.
 */
function playMatchday(s: Session): EngineEvent[] {
  const events = ok(s, { type: 'play-matchday' })
  if (s.world.phase.kind !== 'cup-day') return events
  for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
  return [...events, ...ok(s, { type: 'play-cup-day' })]
}

const copySession = (s: Session): Session => {
  const world = structuredClone(s.world)
  return { ...openSession(s.pack, world, structuredClone(s.journal)), version: s.version }
}

// ---------- independent formulas (WM-280…WM-285) ----------

function wm27Odds(home: number, away: number): [number, number, number] {
  const pois = (l: number): number[] => { const p = [Math.exp(-l)]; for (let k = 1; k <= 12; k++) p[k] = (p[k - 1] * l) / k; return p }
  const shared = WM27.shared * Math.min(home, away)
  const x = pois(home - shared), y = pois(away - shared)
  let H = 0, D = 0, A = 0
  for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) {
    const q = x[i] * y[j]
    if (i > j) H += q
    else if (i === j) D += q
    else A += q
  }
  const t = H + D + A
  return [H / t, D / t, A / t]
}

function wm27Xp(homeMilli: number, awayMilli: number): [number, number] {
  const d = (homeMilli - awayMilli) / 1000
  const lh = WM25.home * Math.exp(1.5 * d), la = WM25.away * Math.exp(1.5 * -d) // WM-281's slope 
  const [pH, pD, pA] = wm27Odds(lh, la)
  return [3 * pH + pD, 3 * pA + pD]
}

const wm280League = (e: number, p: number, mean: number, clubs: number): 0 | 1 | 2 | 3 => {
  const d = e - (p - mean) / 25
  return d < 1.5 ? 0 : d < 3.5 ? 1 : d < clubs / 2 + 0.5 ? 2 : 3
}
const wm280Cup = (q: number, p: number, mean: number): 'semi-final' | 'quarter-final' | null => {
  const d = q - (p - mean) / 25
  return d < 2.5 ? 'semi-final' : d < 6.5 ? 'quarter-final' : null
}
const wm280Place = (level: number, clubs: number): number => [1, 3, clubs / 2, clubs - 3][level]!
const wm283Reached = (place: number, clubs: number): 0 | 1 | 2 | 3 | 4 =>
  place === 1 ? 0 : place <= 3 ? 1 : place <= clubs / 2 ? 2 : place <= clubs - 3 ? 3 : 4
const wm282Threshold = (reputation: number, popularity: number): number => clamp(130 - round((reputation - popularity) / 4), 90, 160)
const wm282Chance = (confidence: number, threshold: number): number => confidence < threshold ? 2.5 * ((threshold - confidence) / threshold) ** 2 : 0
const wm283Delta = (miss: number, cup: 'met' | 'missed' | null, moneyMissed: 0 | 1 | 2, objective: number, trophies: readonly CupId[] = []): number => {
  let d = miss === 0 ? 20 : miss < 0 ? 20 + 15 * -miss : objective === 0 && miss === 1 ? -8 : -25 * miss
  if (cup === 'met') d += 5
  else if (cup === 'missed') d -= 10
  for (const t of trophies) d += t.kind === 'league' ? 15 : t.cup === 0 ? 50 : 30
  return d - 10 * moneyMissed
}
const wm283Chance = (confidence: number, threshold: number, miss: number, relegated: boolean, safe = false): number => {
  if (safe) return 0
  const floor = relegated ? 0.95 : miss >= 3 ? 0.8 : miss === 2 ? 0.6 : 0
  return Math.min(0.95, Math.max(floor, confidence < threshold ? 0.9 * (threshold - confidence) / threshold : 0))
}
const wm285Chance = (reputation: number, popularity: number): number => clamp(0.95 - 0.01 * Math.max(0, reputation - popularity), 0.3, 0.95)

/** WM-135: the drawn offers at a window opening, recomputed from the rule and the world's state. */
function offersAt(world: World, opening: 0 | 1): { offerId: number; clubId: ClubId }[] {
  const rep = world.userManager ? (world.userManager.reputation ?? 0) : 0
  const played = Math.floor(world.seasonState.divisions[0].results.filter((r) => r !== null).length / (world.seasonState.divisions[0].positions.length / 2))
  const tables = opening === 1 ? world.divisions.map((_, d) => standings(world, Infinity, d)) : []
  const candidates = clubsOf(world).filter((k) => {
    const b = boardOf(world, k)
    if (b?.sacked.some((x) => x.coachId === null)) return false
    if (clubManager(world, k) === null) return true
    if (!b) return false
    const review = b.review?.season === world.season - 1 ? b.review : undefined
    if (review?.objective !== undefined && review.reached === review.objective) return false
    const threshold = sackThreshold(managerReputation(world, k) ?? 0, world.clubs[k].popularity)
    if (opening === 1) {
      if (played < 10) return false
      const d = divisionOf(world, k)
      const place = tables[d].findIndex((r) => r.clubId === k) + 1
      if (place <= 3) return false
      return b.confidence < threshold + WM286.worried || place > objectivePlace(b.objectives.league, world.divisions[d].clubIds.length)
    }
    if (!review) return false
    const missed = review.objective !== undefined && review.reached > review.objective
    const conf = review.confidence ?? b.confidence
    return missed || conf < threshold
  })
  if (candidates.length === 0) {
    const notSacked = clubsOf(world).filter((k) => !boardOf(world, k)?.sacked.some((x) => x.coachId === null))
    let best: ClubId | null = null, bestGap = Infinity
    for (const k of notSacked) {
      const b = boardOf(world, k)
      if (!b) continue
      const review = b.review?.season === world.season - 1 ? b.review : undefined
      const conf = opening === 0 && review?.confidence !== undefined ? review.confidence : b.confidence
      const gap = conf - sackThreshold(managerReputation(world, k) ?? 0, world.clubs[k].popularity)
      if (gap < bestGap || (gap === bestGap && (best === null || k < best))) { best = k; bestGap = gap }
    }
    return best === null ? [] : [{ offerId: 3 * (2 * world.season + opening), clubId: best }]
  }
  const pool = [...candidates]
    .sort((a, b) => Math.abs(world.clubs[a].popularity - rep) - Math.abs(world.clubs[b].popularity - rep) || a - b)
    .slice(0, 12)
    .sort((a, b) => a - b)
  const rng = stream(world.seed, 'offers', world.season, opening)
  return Array.from({ length: Math.min(3, pool.length) }, (_, k) => ({
    offerId: 3 * (2 * world.season + opening) + k,
    clubId: pool.splice(Math.floor(rng.next() * pool.length), 1)[0],
  }))
}

/** WM-280: each club's division rank by WM-17 strength and the division's facts for the expected place. */
interface ClubRank { d: number; rank: number; clubs: number; pMean: number; tier: number; primaClubs: number }
function ranksOf(s: Session): Map<ClubId, ClubRank> {
  const { world, derived } = s, managers = managersOf(world, s.pack)
  const strength = new Map<ClubId, number>()
  world.divisions.forEach((v, d) => {
    const { lineups, means } = openingLineups(world, derived, v.clubIds, d, managers)
    for (const k of v.clubIds) strength.set(k, clubStrength(teamPhases(world, derived, lineups[k]), means))
  })
  const out = new Map<ClubId, ClubRank>()
  world.divisions.forEach((v, d) => {
    const clubs = v.clubIds.length
    const ranked = [...v.clubIds].sort((a, b) => strength.get(b)! - strength.get(a)! || a - b)
    const pMean = v.clubIds.reduce((t, k) => t + world.clubs[k].popularity, 0) / clubs
    const tier = divisionTier(world, d)
    const primaClubs = tier === 1 ? world.divisions[leagueDivisions(world, leagueOf(world, v.clubIds[0]))[0]].clubIds.length : 0
    ranked.forEach((k, i) => out.set(k, { d, rank: i + 1, clubs, pMean, tier, primaClubs }))
  })
  return out
}
/** WM-280: the league objective from a rank, popularity and finishes read for the present division. */
function blendedObjective(r: ClubRank, popularity: number, finishes: number[]): 0 | 1 | 2 | 3 {
  const read = r.tier === 1 ? finishes.map((p) => Math.max(1, p - r.primaClubs)) : finishes
  const e = read.length ? 0.5 * (read.reduce((t, p) => t + p, 0) / read.length) + 0.5 * r.rank : r.rank
  return wm280League(e, popularity, r.pMean, r.clubs)
}
/** A minimal SeasonRecord for WM-280's old-save fallback. */
function historyRecord(season: number, order: readonly ClubId[], champions?: ClubId[]): SeasonRecord {
  return {
    season, table: order.map((clubId) => ({ clubId, points: 0, goalDifference: 0, goalsFor: 0 })), topScorers: [], userClubId: null,
    ...(champions ? { champions } : {}), finances: [],
  }
}
const fixtureCareer = (seed: string): Session => {
  const s = createCareer(fixturePack, { seed, userClubId: fixturePack.league.clubIds[0], coach: testCoach(fixturePack) }) as Session
  ok(s, { type: 'auto-complete-draft' })
  return s
}

// ---------- shared fixtures ----------

const ascending = (xs: readonly number[]): number[] => [...xs].sort((a, b) => a - b)
const clubsOf = (w: World): ClubId[] => (Object.keys(w.clubs).map(Number) as ClubId[]).sort((a, b) => a - b)
const coachesOf = (w: World) => Object.values(w.coaches ?? {}).sort((a, b) => a.id - b.id)
const managerAt = (w: World, k: ClubId): { id: number | null; dnaId: number; reputation: number; clubId: ClubId | null } | null => {
  if (w.userClubId === k && w.userManager) return { id: null, dnaId: w.userManager.dnaId, reputation: w.userManager.reputation ?? 0, clubId: k }
  const c = Object.values(w.coaches ?? {}).find((x) => x.clubId === k)
  return c ? { id: c.id, dnaId: c.dnaId, reputation: c.reputation ?? 0, clubId: c.clubId } : null
}
const managerKey = (w: World, k: ClubId): string | null => {
  if (w.userClubId === k && w.userManager) return `user:${w.userManager.dnaId}:${w.userManager.name.generation}`
  const c = Object.values(w.coaches ?? {}).find((x) => x.clubId === k)
  return c ? `coach:${c.id}:${c.dnaId}` : null
}

let fourPack: PackIndex | null = null
const officialPack = (): PackIndex => (fourPack ??= official())

let fourBase: Session | null = null
function fourCareer(): Session {
  if (!fourBase) {
    const pack = officialPack()
    const seed = 'brd'
    const shape = careerWorld(pack, seed)
    const s = createCareer(pack, { seed, league: 0, userClubId: harnessUserClub(pack, shape), clubs: almanacClubs(), coach: testCoach(pack) })
    assert.ok(!('error' in s), JSON.stringify(s))
    ok(s, { type: 'auto-complete-draft' })
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
    fourBase = s
  }
  return copySession(fourBase)
}

// seed brd-user-33: every row of this career but BRD-009, BRD-023 and BRD-025 passes on it. Its matchday 10 and matchday 19 rounds fill one empty bench
// each, so no other club asks the row's nearest coach first.
const TWO_SEED = 'brd-user-33'
// BRD-025's own seed: on it no club offers the sacked user its bench before the next matchday, so no job offer stops that matchday.
const LEFT_SEED = 'brd-user-34'
// BRD-009's and BRD-023's own seed: on seed brd-user-33 their walk to the sacking meets a phase that is no league matchday.
const SACKED_SEED = 'brd-user-35'
const twoPacks = new Map<string, { pack: PackIndex; clubs: ReturnType<typeof generateWorld>['clubs'] }>()
const twoGenerated = (seed: string): { pack: PackIndex; clubs: ReturnType<typeof generateWorld>['clubs'] } => {
  let two = twoPacks.get(seed)
  if (!two) {
    const g = generateWorld({ almanac: SMALL, almanacClubs: CLUBS, official: OFFICIAL, officialClubs: OFFICIAL_CLUBS, size: TWO, seed })
    two = { pack: buildPackIndex(g.pack, `${seed}-small`), clubs: g.clubs }
    twoPacks.set(seed, two)
  }
  return two
}

const twoBases = new Map<string, Session>()
function twoCareer(seed = TWO_SEED): Session {
  let base = twoBases.get(seed)
  if (!base) {
    const { pack, clubs } = twoGenerated(seed)
    const s = createCareer(pack, { seed, league: 0, userClubId: harnessUserClub(pack, careerWorld(pack, seed, [], TWO)), clubs, coach: testCoach(pack), size: TWO })
    assert.ok(!('error' in s), JSON.stringify(s))
    ok(s, { type: 'auto-complete-draft' })
    base = s
    twoBases.set(seed, base)
  }
  return copySession(base)
}

const resultOf = (fixture: FixtureIndex, homeGoals: number, awayGoals: number): MatchResult => ({
  fixture, homeGoals, awayGoals, scorers: [], goalMinutes: [], injuries: [], ratings: { home: [], away: [] },
  lineups: { home: { formation: '4-4-2', starters: [] }, away: { formation: '4-4-2', starters: [] } },
  substitutions: [], cards: [], added: [0, 0], shootout: false,
})

function declineOffers(s: Session): void {
  for (const d of pendingDecisions(s)) if (d.kind === 'job-offer') ok(s, { type: 'decline-offer', offerId: d.offerId })
}

/** Answers the decisions the user can answer without choosing a club, declining every job offer. */
function settle(s: Session): boolean {
  for (let n = 0; n < 100; n++) {
    const d = pendingDecisions(s)[0]
    if (!d) return true
    if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else if (d.kind === 'job-offer') ok(s, { type: 'decline-offer', offerId: d.offerId })
    else if (d.kind === 'lineup-invalid') ok(s, { type: 'auto-pick-lineup', rotation: true })
    else if (d.kind === 'squad-short') ok(s, { type: 'auto-sign-emergency' })
    else if (d.kind === 'sale-order') ok(s, { type: 'choose-forced-sale', cloneId: d.cloneIds[0] })
    else if (d.kind === 'youth-pick') ok(s, { type: 'auto-draft-youth' })
    else if (d.kind === 'draft-pick') ok(s, { type: 'auto-complete-draft' })
    else if (d.kind === 'choose-coach') {
      const id = freeCoaches(s.world, s.pack)[0]
      assert.ok(id !== undefined, 'a free coach to pick')
      ok(s, { type: 'choose-coach', coachId: id })
    } else if (d.kind === 'squad-illegal') {
      // The summer deadline's squad rule: the user's own club cannot pass without a legal squad.
      return false
    } else return false
  }
  return false
}

function toMatchday1(s: Session): void {
  for (let n = 0; n < 500; n++) {
    if (s.world.phase.kind === 'matchday' && s.world.phase.next === 1) return
    assert.ok(settle(s), `unanswered decision at ${JSON.stringify(s.world.phase)}: ${JSON.stringify(pendingDecisions(s))}`)
    if (s.world.phase.kind === 'matchday') playMatchday(s)
    else ok(s, { type: 'advance-window-day' })
  }
  assert.fail('no matchday 1 in 500 commands')
}

function playMatchdays(s: Session, from: number, to: number): void {
  for (let md = from; md <= to; md++) {
    assert.ok(settle(s), `unanswered decision before matchday ${md}`)
    playMatchday(s)
    assert.ok(s.world.phase.kind !== 'matchday' || s.world.phase.next === md + 1 || s.world.phase.next === 20)
  }
}

const jsonOf = (w: World) => JSON.parse(JSON.stringify(encodeWorld(w)))
function checkDecodes(w: World): void {
  const d = decodeWorld(jsonOf(w))
  assert.ok('world' in d, `decodeWorld refused: ${'errors' in d ? JSON.stringify(d.errors.slice(0, 3)) : ''}`)
}

// ---------- BRD-001…BRD-004 ----------

/** Expected objectives for a world at an objectives day (WM-280), recomputed from the opening lineups and popularity. */
function expectedObjectives(s: Session) {
  const { world, derived } = s, managers = managersOf(world, s.pack)
  const out = new Map<ClubId, { league: 0 | 1 | 2 | 3; cup: 'semi-final' | 'quarter-final' | null; strength: number }>()
  const strength = new Map<ClubId, number>()
  world.divisions.forEach((v, d) => {
    const { lineups, means } = openingLineups(world, derived, v.clubIds, d, managers)
    for (const k of v.clubIds) strength.set(k, clubStrength(teamPhases(world, derived, lineups[k]), means))
  })
  world.divisions.forEach((v) => {
    const clubs = v.clubIds.length
    const ranked = [...v.clubIds].sort((a, b) => strength.get(b)! - strength.get(a)! || a - b)
    const pMean = v.clubIds.reduce((t, k) => t + world.clubs[k].popularity, 0) / clubs
    for (const k of ranked) {
      const e = ranked.indexOf(k) + 1
      const league = wm280League(e, world.clubs[k].popularity, pMean, clubs)
      let cup: 'semi-final' | 'quarter-final' | null = null
      if (world.leagues.length > 1) {
        const l = leagueOf(world, k)
        const divs = leagueDivisions(world, l)
        const order = divs.flatMap((dd) => [...world.divisions[dd].clubIds].sort((a, b) => strength.get(b)! - strength.get(a)! || a - b))
        const q = order.indexOf(k) + 1
        const leagueClubs = world.leagues[l].clubIds
        const lpMean = leagueClubs.reduce((t, x) => t + world.clubs[x].popularity, 0) / leagueClubs.length
        cup = wm280Cup(q, world.clubs[k].popularity, lpMean)
      }
      out.set(k, { league, cup, strength: round(strength.get(k)! * 1000) })
    }
  })
  return out
}

export function brd001(): void {
  const s = fourCareer()
  const { world } = s
  const expected = expectedObjectives(s)
  assert.equal(Object.keys(world.boards ?? {}).length, Object.keys(world.clubs).length, 'every club has a board')
  for (const k of clubsOf(world)) {
    const b = boardOf(world, k)
    assert.ok(b, `club ${k} has a board`)
    const want = expected.get(k)!
    assert.equal(b.objectives.season, 1)
    assert.equal(b.objectives.league, want.league, `club ${k} league objective`)
    assert.equal(b.objectives.cup, want.cup, `club ${k} cup objective`)
    assert.equal(b.objectives.strength, want.strength, `club ${k} strength`)
    assert.equal(b.confidence, 160, `club ${k} confidence`)
    assert.equal(b.base, 160, `club ${k} base`)
    assert.equal(b.form, 0, `club ${k} form`)
    assert.equal(b.matches, 0, `club ${k} matches`)
    assert.deepEqual(b.terms, { results: 0, place: 0, fans: 0, money: 0 })
  }
}

export function brd002(): void {
  const s = createCareer(fixturePack, { seed: 'brd-fixture', userClubId: fixturePack.league.clubIds[0], coach: testCoach(fixturePack) }) as Session
  ok(s, { type: 'auto-complete-draft' })
  const { world } = s
  const expected = expectedObjectives(s)
  for (const k of clubsOf(world)) {
    const b = boardOf(world, k)
    assert.ok(b, `club ${k} has a board`)
    assert.equal(b.objectives.season, 1)
    assert.equal(b.objectives.cup, null, 'the fixture has no cup objective')
    assert.equal(b.objectives.league, expected.get(k)!.league, `club ${k} league objective`)
    assert.equal(b.confidence, 160)
    assert.equal(b.base, 160)
    assert.equal(b.form, 0)
    assert.equal(b.matches, 0)
  }
  const places = new Set([...expected.values()].map((x) => x.league))
  assert.ok(places.size > 1, 'the fixture gives more than one objective level')
}

export function brd003(): void {
  for (const gap of [-300, -100, 0, 100, 300]) {
    const home = 1000 + gap / 2, away = 1000 - gap / 2
    const [xh, xa] = expectedPoints(home, away)
    const [wh, wa] = wm27Xp(home, away)
    assert.ok(Math.abs(xh - wh) < 1e-12, `home xp at gap ${gap}: ${xh} vs ${wh}`)
    assert.ok(Math.abs(xa - wa) < 1e-12, `away xp at gap ${gap}: ${xa} vs ${wa}`)
    const [yh, ya] = expectedPoints(away, home)
    const [vh, va] = wm27Xp(away, home)
    assert.ok(Math.abs(yh - vh) < 1e-12, `swapped home xp at gap ${gap}`)
    assert.ok(Math.abs(ya - va) < 1e-12, `swapped away xp at gap ${gap}`)
  }
  const xs = [-300, -100, 0, 100, 300].map((g) => expectedPoints(1000 + g / 2, 1000 - g / 2))
  for (let i = 1; i < xs.length; i++) {
    assert.ok(xs[i][0] > xs[i - 1][0], 'home xp rises with d')
    assert.ok(xs[i][1] < xs[i - 1][1], 'away xp falls with d')
  }
  const [h0, a0] = expectedPoints(1000, 1000)
  assert.ok(h0 > a0, 'at d = 0 the home side expects more')
}

export function brd004(): void {
  // WM-280 league levels
  for (const [e, want] of [[1.49, 0], [1.5, 1], [3.49, 1], [3.5, 2], [10.49, 2], [10.5, 3]] as const) {
    assert.equal(leagueObjective(e, 100, 100, 20), want, `league demand ${e}`)
  }
  assert.equal(leagueObjective(3, 125, 100, 20), 1, 'popularity shifts the demand by 25 a place')
  // WM-280 cup rounds
  for (const [q, want] of [[2.49, 'semi-final'], [2.5, 'quarter-final'], [6.49, 'quarter-final'], [6.5, null]] as const) {
    assert.equal(cupObjective(q, 100, 100), want, `cup q' ${q}`)
  }
  assert.equal(cupObjective(3, 125, 100), 'semi-final', 'cup popularity shifts q by 25')
  // WM-283 levels reached
  for (const [place, want] of [[1, 0], [3, 1], [10, 2], [11, 3], [17, 3], [18, 4]] as const) {
    assert.equal(levelReached(place, 20), want, `place ${place}`)
  }
  assert.equal(objectivePlace(0, 20), 1)
  assert.equal(objectivePlace(1, 20), 3)
  assert.equal(objectivePlace(2, 20), 10)
  assert.equal(objectivePlace(3, 20), 17)
  // WM-282 threshold
  for (const [diff, want] of [[-200, 160], [-160, 160], [0, 130], [120, 100], [200, 90]] as const) {
    assert.equal(sackThreshold(100 + diff, 100), want, `reputation-popularity ${diff}`)
  }
  // WM-282 chance
  for (const [C, T] of [[100, 100], [50, 100], [0, 100], [99, 100], [50, 80]] as const) {
    const want = C < T ? 2.5 * ((T - C) / T) ** 2 : 0
    assert.equal(sackChance(C, T), want, `sack chance C=${C} T=${T}`)
  }
  // WM-283 confidence delta, including a miss of 1 against the title and the trophies won
  const trophiesList: CupId[][] = [
    [], [{ kind: 'league', league: 0 }], [{ kind: 'continental', cup: 0 }], [{ kind: 'continental', cup: 1 }],
    [{ kind: 'league', league: 0 }, { kind: 'continental', cup: 0 }, { kind: 'continental', cup: 1 }],
  ]
  for (const objective of [0, 1, 2, 3] as const) {
    for (const miss of [-2, -1, 0, 1, 2, 3]) {
      for (const cup of [null, 'met', 'missed'] as const) {
        for (const money of [0, 1, 2] as const) {
          for (const trophies of trophiesList) {
            assert.equal(reviewDelta(miss, cup, money, objective, trophies), wm283Delta(miss, cup, money, objective, trophies), `delta objective=${objective} miss=${miss} cup=${cup} money=${money} trophies=${JSON.stringify(trophies)}`)
          }
        }
      }
    }
  }
  assert.equal(reviewDelta(1, null, 0, 0), -8, 'a miss of 1 against the title costs -8')
  assert.equal(reviewDelta(1, null, 0, 1), -25, 'a miss of 1 against the top 3 costs -25')
  assert.equal(reviewDelta(0, null, 0, 0, [{ kind: 'league', league: 0 }]) - reviewDelta(0, null, 0, 0), 15, 'the league cup adds 15')
  assert.equal(reviewDelta(0, null, 0, 0, [{ kind: 'continental', cup: 0 }]) - reviewDelta(0, null, 0, 0), 50, 'the first continental cup adds 50')
  assert.equal(reviewDelta(0, null, 0, 0, [{ kind: 'continental', cup: 1 }]) - reviewDelta(0, null, 0, 0), 30, 'the second continental cup adds 30')
  // WM-283 chance floors and cap, and 0 when safe
  for (const miss of [-2, -1, 0, 1, 2, 3, 4]) {
    for (const relegated of [false, true]) {
      for (const safe of [false, true]) {
        for (const [C, T] of [[100, 100], [50, 100], [0, 100], [99, 100]] as const) {
          assert.equal(reviewChance(C, T, miss, relegated, safe), wm283Chance(C, T, miss, relegated, safe), `review chance miss=${miss} relegated=${relegated} safe=${safe} C=${C}`)
        }
      }
    }
  }
  assert.ok(Math.abs(reviewChance(100, 100, 2, false) - 0.6) < 1e-12)
  assert.ok(Math.abs(reviewChance(100, 100, 3, false) - 0.8) < 1e-12)
  assert.ok(Math.abs(reviewChance(100, 100, 0, true) - 0.95) < 1e-12)
  assert.equal(reviewChance(0, 160, 3, true, true), 0, 'a safe club has no review sacking chance')
  // WM-285 acceptance chance
  for (const [rep, pop] of [[100, 100], [120, 100], [150, 100], [165, 100], [200, 100], [100, 150]] as const) {
    assert.ok(Math.abs(benchAcceptChance(rep, pop) - wm285Chance(rep, pop)) < 1e-12, `bench chance ${rep}/${pop}`)
  }
  assert.ok(Math.abs(benchAcceptChance(165, 100) - 0.3) < 1e-12)
  assert.ok(Math.abs(benchAcceptChance(100, 150) - 0.95) < 1e-12)
}

// ---------- BRD-005…BRD-008 ----------

/** WM-281 on one club after a matchday, from the board and the world as they stand. */
function expectedBoardAfter(s: Session, k: ClubId, matchday: number, prev: { form: number; base: number; matches: number }) {
  const { world } = s, d = divisionOf(world, k), board = boardOf(world, k)!
  const fx = fixtureList(world, d).find((f) => f.matchday === matchday && (f.homeId === k || f.awayId === k))!
  const res = world.seasonState.divisions[d].results[fx.index]!
  const home = fx.homeId === k, own = home ? res.homeGoals : res.awayGoals, opp = home ? res.awayGoals : res.homeGoals
  const points = own > opp ? 3 : own === opp ? 1 : 0
  const oppBoard = boardOf(world, fx.homeId === k ? fx.awayId : fx.homeId)
  const ownS = board.objectives.strength, oppS = oppBoard?.objectives.strength ?? 0
  const xp = home ? wm27Xp(ownS, oppS)[0] : wm27Xp(oppS, ownS)[1]
  const form = round(0.8 * prev.form + 100 * (points - xp))
  const results = round(12 * form / 100)
  const table = standings(world, matchday, d)
  const place = table.findIndex((r) => r.clubId === k) + 1
  const clubs = world.divisions[d].clubIds.length
  const g = place - wm280Place(board.objectives.league, clubs)
  const played = table.find((r) => r.clubId === k)!.played
  const w = played / (2 * (clubs - 1))
  const placeTerm = round(w * (-3 * Math.max(0, g) + 2 * Math.min(5, Math.max(0, -g))))
  const pMean = world.divisions[d].clubIds.reduce((t, x) => t + world.clubs[x].popularity, 0) / clubs
  const fans = round(100 * (ticketForm(world.clubs[k].finance) - 1) * world.clubs[k].popularity / pMean)
  const money = (world.clubs[k].finance.budgetK < 0 ? -20 : 0) + (wageRoomK(world, k) < 0 ? -10 : 0)
  const confidence = clamp(prev.base + results + placeTerm + fans + money, 0, 255)
  return { form, terms: { results, place: placeTerm, fans, money }, confidence, matches: prev.matches + 1 }
}

export function brd005(): void {
  const s = fourCareer()
  toMatchday1(s)
  const { world } = s
  const track = new Map<ClubId, { form: number; base: number; matches: number; manager: string | null }>()
  for (const k of clubsOf(world)) {
    const b = boardOf(world, k)!
    track.set(k, { form: b.form, base: b.base, matches: b.matches, manager: managerKey(world, k) })
  }
  // Make one AI club's bench empty for matchday 3: its board must not move that matchday.
  const emptyClub = clubsOf(world).find((k) => k !== world.userClubId && managerKey(world, k) !== null)!
  for (let md = 1; md <= 3; md++) {
    if (md === 3) {
      const c = Object.values(world.coaches ?? {}).find((x) => x.clubId === emptyClub)
      assert.ok(c, 'the chosen club has a coach clone')
      c.clubId = null
      for (const f of Object.values(world.coaches ?? {})) if (f.clubId === null) boardOf(world, emptyClub)!.asked.push(f.id)
      track.get(emptyClub)!.manager = null
    }
    const before = new Map(clubsOf(world).map((k) => [k, structuredClone(boardOf(world, k)!)]))
    assert.ok(settle(s), `decision before matchday ${md}`)
    playMatchday(s)
    for (const k of clubsOf(world)) {
      const b = boardOf(world, k)!
      const prev = track.get(k)!
      const hadManager = prev.manager !== null
      if (!hadManager) {
        assert.deepEqual(b, before.get(k), `club ${k} with an empty bench keeps its board on matchday ${md}`)
        continue
      }
      const want = expectedBoardAfter(s, k, md, prev)
      assert.equal(b.form, want.form, `club ${k} form on matchday ${md}`)
      assert.deepEqual(b.terms, want.terms, `club ${k} terms on matchday ${md}`)
      assert.equal(b.confidence, want.confidence, `club ${k} confidence on matchday ${md}`)
      assert.equal(b.matches, want.matches, `club ${k} matches on matchday ${md}`)
      track.set(k, { form: want.form, base: prev.base, matches: want.matches, manager: managerKey(world, k) })
    }
  }
}

/** Hand-simulates a matchday's results: the clubs in `order` win against those later in it. */
function setMatchday(s: Session, md: number, orderOf: (d: number) => ClubId[], target?: { club: ClubId; lose: boolean }): void {
  const { world } = s
  world.divisions.forEach((_v, d) => {
    const order = orderOf(d)
    const rank = new Map(order.map((k, i) => [k, i]))
    const st = world.seasonState.divisions[d]
    for (const f of fixtureList(world, d).filter((x) => x.matchday === md)) {
      let homeWins = rank.get(f.homeId)! < rank.get(f.awayId)!
      if (target && (f.homeId === target.club || f.awayId === target.club)) homeWins = f.homeId === target.club ? !target.lose : target.lose
      st.results[f.index] = homeWins ? resultOf(f.index, 1, 0) : resultOf(f.index, 0, 1)
    }
  })
}

export function brd006(): void {
  const s = fourCareer()
  const { world } = s
  const target = clubsOf(world).find((k) => k !== world.userClubId && managerAt(world, k) !== null)!
  const orders = new Map<number, ClubId[]>()
  const orderOf = (d: number): ClubId[] => {
    let o = orders.get(d)
    if (!o) {
      o = [...world.divisions[d].clubIds]
      stream(world.seed, 'brd-table', world.season, d).shuffle(o)
      orders.set(d, o)
    }
    return o
  }
  let form = 0
  let sacked = false
  for (let md = 1; md <= 37 && !sacked; md++) {
    const b = boardOf(world, target)!
    if (md <= 10) { b.confidence = 0; b.base = 0 }
    const prev = { form, base: b.base, matches: b.matches }
    setMatchday(s, md, orderOf, { club: target, lose: true })
    const expected = expectedBoardAfter(s, target, md, prev)
    const manager = managerAt(world, target)!
    const threshold = wm282Threshold(manager.reputation, world.clubs[target].popularity)
    const chance = wm282Chance(expected.confidence, threshold)
    const draw = stream(world.seed, 'board-sack', world.season, md, target).next()
    const wantSack = md >= 10 && expected.matches >= 10 && md < 38 && draw < chance
    const events = boardsAfterMatchday(s, md)
    const got = events.find((e) => e.type === 'manager-sacked' && e.clubId === target)
    assert.equal(Boolean(got), wantSack, `matchday ${md}: sacking of club ${target} (draw ${draw}, chance ${chance}, C ${expected.confidence}, T ${threshold})`)
    if (md < 10) assert.equal(got, undefined, `club ${target} protected through matchday ${md}`)
    if (wantSack) {
      sacked = true
      assert.equal(got!.type, 'manager-sacked')
    } else {
      const now = boardOf(world, target)!
      assert.equal(now.form, expected.form, `matchday ${md} form`)
      form = expected.form
    }
  }
  assert.ok(sacked, 'the target club is sacked within 37 matchdays')
}

/** BRD-038: the last league results in WM-282's chance: none after a win, less with every point of the last five. */
export function brd038(): void {
  for (const [recent, want] of [[[0, 0, 0, 0, 0], 1], [[0], 1], [[3, 1, 1, 0, 0], 0.5], [[3, 3, 3, 1, 0], 0], [[3, 3, 3, 3, 1], 0], [[0, 0, 0, 0, 3], 0], [[1, 1, 1, 1, 1], 0.5]] as const) {
    assert.equal(recentShare(recent), want, `points ${recent.join(' ')}`)
  }
  // one AI club at confidence 0 throughout: it loses, but wins every matchday from 10 to 20, and is judged again from 21
  const s = fourCareer()
  const { world } = s
  const target = clubsOf(world).find((k) => k !== world.userClubId && managerAt(world, k) !== null)!
  const manager = managerAt(world, target)!.id
  const orderOf = (d: number): ClubId[] => [...world.divisions[d].clubIds]
  let left: number | null = null
  for (let md = 1; md <= 37 && left === null; md++) {
    const b = boardOf(world, target)!
    b.confidence = 0
    b.base = 0
    b.form = -1000
    setMatchday(s, md, orderOf, { club: target, lose: md < 10 || md > 20 })
    if (boardsAfterMatchday(s, md).some((e) => e.type === 'manager-sacked' && e.clubId === target)) left = md
    if (md <= 20) assert.equal(managerAt(world, target)!.id, manager, `matchday ${md}: the manager stays`)
  }
  assert.ok(left !== null && left > 21, `sacked once the points of the wins are behind him, on matchday ${left}`)
}

export function brd007(): void {
  const s = fourCareer()
  const { world } = s
  const sackings: { md: number; club: ClubId; coachId: number | null }[] = []
  const orders = new Map<number, ClubId[]>()
  const orderOf = (d: number): ClubId[] => {
    let o = orders.get(d)
    if (!o) {
      o = [...world.divisions[d].clubIds]
      stream(world.seed, 'brd-table', world.season, d).shuffle(o)
      orders.set(d, o)
    }
    return o
  }
  for (let md = 1; md <= 38; md++) {
    for (const k of clubsOf(world)) {
      const b = boardOf(world, k)
      if (b) { b.base = 0; b.confidence = 0 }
    }
    setMatchday(s, md, orderOf)
    const events = boardsAfterMatchday(s, md)
    for (const e of events) if (e.type === 'manager-sacked') sackings.push({ md, club: e.clubId, coachId: e.coachId })
  }
  assert.ok(sackings.length > 0, 'some managers are sacked with base 0')
  assert.equal(sackings.some((x) => x.md === 38), false, 'no sacking after the last matchday')
  assert.equal(sackings.every((x) => x.md >= 10 && x.md <= 37), true, 'every sacking is after matchdays 10–37')
  for (const rec of world.history.sackings ?? []) if (rec.season === 1) assert.ok(rec.matchday === null || (rec.matchday >= 10 && rec.matchday <= 37))
}

/** Runs BRD-006's target until its first sacking and returns the state and the matchday's events. */
function firstSack() {
  const s = fourCareer()
  const { world } = s
  const target = clubsOf(world).find((k) => k !== world.userClubId && managerAt(world, k) !== null)!
  const orders = new Map<number, ClubId[]>()
  const orderOf = (d: number): ClubId[] => {
    let o = orders.get(d)
    if (!o) {
      o = [...world.divisions[d].clubIds]
      stream(world.seed, 'brd-table', world.season, d).shuffle(o)
      orders.set(d, o)
    }
    return o
  }
  let form = 0
  for (let md = 1; md <= 37; md++) {
    const b = boardOf(world, target)!
    if (md <= 10) { b.confidence = 0; b.base = 0 }
    const prev = { form, base: b.base, matches: b.matches }
    setMatchday(s, md, orderOf, { club: target, lose: true })
    const expected = expectedBoardAfter(s, target, md, prev)
    const managerBefore = managerAt(world, target)!
    const events = boardsAfterMatchday(s, md)
    const got = events.find((e): e is Extract<EngineEvent, { type: 'manager-sacked' }> => e.type === 'manager-sacked' && e.clubId === target)
    if (got) return { s, target, md, events, got, expected, managerBefore, boardBefore: structuredClone(b) }
    form = expected.form
  }
  assert.fail('no sacking in BRD-006')
}

export function brd008(): void {
  const { s, target, md, events, got, expected, managerBefore } = firstSack()
  const { world } = s
  assert.equal(got.coachId, managerBefore.id)
  const reasons = (Object.entries(expected.terms) as [keyof typeof expected.terms, number][])
    .filter(([, v]) => v < 0)
    .map(([kind, points], i) => ({ kind, points, order: i }))
    .sort((a, b) => a.points - b.points || a.order - b.order)
    .map(({ kind, points }) => ({ kind, points }))
  assert.deepEqual(got.reasons, reasons, 'the reasons are each negative term, most negative first')
  const clone = world.coaches![managerBefore.id as CoachId]
  assert.notEqual(clone.clubId, target, 'the sacked coach clone leaves the club')
  if (clone.clubId !== null) {
    assert.ok(events.some((e) => e.type === 'coach-appointed' && e.coachId === clone.id && e.clubId === clone.clubId),
      'a sacked coach clone with a club was appointed by the bench round after the sacking')
  }
  const rec = (world.history.sackings ?? []).find((x) => x.season === 1 && x.clubId === target && x.matchday === md)
  assert.ok(rec, 'history holds the sacking')
  assert.deepEqual(rec, {
    season: 1, matchday: md, clubId: target, coachId: managerBefore.id, confidence: expected.confidence,
    place: standings(world, md, divisionOf(world, target)).findIndex((r) => r.clubId === target) + 1,
    matches: expected.matches, reasons,
  })
  const b = boardOf(world, target)!
  assert.ok(b.sacked.some((x) => x.coachId === managerBefore.id && x.season === 1), 'the board lists him among those it sacked')
  assert.equal(b.matches, 0, 'the club\'s matches count starts again at 0')
  assert.ok(events.some((e) => e.type === 'manager-sacked' && e.clubId === target))
}

// ---------- BRD-009, BRD-014, BRD-015, BRD-017, BRD-018, BRD-019 (TWO world) ----------

function toMatchday1Two(s: Session): void { toMatchday1(s) }

export function brd009(): void {
  const s = twoCareer(SACKED_SEED)
  toMatchday1Two(s)
  const oldClub = s.world.userClubId!
  const league = leagueOf(s.world, oldClub)
  let sackEvent: Extract<EngineEvent, { type: 'manager-sacked' }> | null = null
  let userSack: Extract<EngineEvent, { type: 'user-sacked' }> | null = null
  let sackedAt = 0
  for (let md = 1; md <= 37 && !sackEvent; md++) {
    if (md >= 10) {
      const b = boardOf(s.world, oldClub)
      if (b) { b.confidence = 0; b.base = 0 }
    }
    assert.ok(settle(s), `decision before matchday ${md}`)
    const events = playMatchday(s)
    checkDecodes(s.world)
    for (const e of events) {
      if (e.type === 'manager-sacked' && e.clubId === oldClub) sackEvent = e
      if (e.type === 'user-sacked') userSack = e
    }
    if (sackEvent) sackedAt = md
  }
  assert.ok(sackEvent, 'the user is sacked by matchday 37')
  assert.equal(sackEvent.coachId, null, 'manager-sacked names no coach clone for the user')
  assert.ok(sackEvent.matchday !== null && sackEvent.matchday >= 10 && sackEvent.matchday <= 37, `sacked at ${sackEvent.matchday}`)
  assert.ok(userSack, 'user-sacked is emitted')
  assert.equal(userSack.clubId, oldClub)
  assert.equal(userSack.matchday, sackEvent.matchday)
  assert.deepEqual(userSack.reasons, sackEvent.reasons)
  assert.equal(s.world.userClubId, null, 'the user has no club')
  assert.equal(s.world.noClub?.league, league, 'his league is the club\'s')
  // The old club is neutral unless its bench round signed a coach first.
  const manager = managerOfClub(s.world, oldClub)
  if (manager === null) assert.equal(managersOf(s.world, s.pack)(oldClub), null, 'an empty bench plays with neutral attributes')
  else assert.ok(manager !== null)
  // Answer every job offer by declining it, and play five more matchdays.
  for (let n = 0; n < 5; n++) {
    declineOffers(s)
    assert.ok(settle(s), `decision before extra matchday ${n + 1}`)
    playMatchday(s)
    checkDecodes(s.world)
    assert.equal(s.world.userClubId, null, 'every job offer declined')
  }
  assert.ok(s.world.phase.kind !== 'matchday' || s.world.phase.next > sackedAt + 1, 'the career goes on')
}

const managerOfClub = (w: World, k: ClubId) => {
  if (w.userClubId === k && w.userManager) return 'user'
  return Object.values(w.coaches ?? {}).find((c) => c.clubId === k) ?? null
}

/** A TWO career with one AI club sacked on matchday 10 and its bench round captured. */
function sackedAiBench() {
  const s = twoCareer()
  const { world } = s
  const user = world.userClubId!
  const target = clubsOf(world).find((k) => k !== user && managerAt(world, k) !== null && stream(world.seed, 'board-sack', world.season, 10, k).next() < 0.6)!
  assert.ok(target, 'an AI club with a board-sack draw below 0.6 on matchday 10')
  // Force the target to be sacked after matchday 10: a zeroed board and a losing matchday.
  const orders = new Map<number, ClubId[]>()
  const orderOf = (d: number): ClubId[] => {
    let o = orders.get(d)
    if (!o) {
      o = [...world.divisions[d].clubIds]
      stream(world.seed, 'brd-table', world.season, d).shuffle(o)
      orders.set(d, o)
    }
    return o
  }
  for (let md = 1; md <= 9; md++) {
    setMatchday(s, md, orderOf)
    const b = boardOf(world, target)
    if (b) { b.base = 0; b.confidence = 0 }
    boardsAfterMatchday(s, md)
  }
  // ensure target's matches is 9 and its manager is still there
  const b = boardOf(world, target)!
  b.base = 0
  b.confidence = 0
  b.form = -1000
  setMatchday(s, 10, orderOf, { club: target, lose: true })
  const events = boardsAfterMatchday(s, 10)
  return { s, target, events, user }
}

export function brd014(): void {
  const { s, target, events } = sackedAiBench()
  const { world } = s
  const sack = events.find((e): e is Extract<EngineEvent, { type: 'manager-sacked' }> => e.type === 'manager-sacked' && e.clubId === target)
  assert.ok(sack, 'the AI manager is sacked after the matchday')
  assert.ok(sack.coachId !== null)
  const sackedCoach = sack.coachId
  const pop = world.clubs[target].popularity
  const b = boardOf(world, target)!
  assert.equal(b.askedUser, false, 'the user has a club and is not asked')
  // The candidates in WM-285's order, excluding the sacked manager and anyone already asked.
  const free = coachesOf(world).filter((c) => c.clubId === null && c.id !== sackedCoach)
  const cand = [...free].sort((a, c) =>
    Math.abs((a.reputation ?? 0) - pop) - Math.abs((c.reputation ?? 0) - pop)
    || (c.reputation ?? 0) - (a.reputation ?? 0) || a.id - c.id)
  assert.ok(cand.length > 0, 'a free coach candidate')
  const first = cand[0]
  const u = stream(world.seed, 'bench', world.season, 'm10', target).next()
  const chance = wm285Chance(first.reputation ?? 0, pop)
  const appointed = events.find((e): e is Extract<EngineEvent, { type: 'coach-appointed' }> => e.type === 'coach-appointed' && e.clubId === target)
  if (u < chance) {
    assert.ok(appointed, 'the nearest free coach is appointed when the draw falls below the chance')
    assert.equal(appointed.coachId, first.id)
    assert.equal(world.clubs[target].adaptation, WM240.arrival)
    assert.equal(b.confidence, 160)
    assert.equal(b.base, 160)
    assert.equal(b.matches, 0)
    assert.equal(world.coaches![first.id].clubId, target)
  } else {
    assert.equal(appointed, undefined, 'the coach declines when the draw does not fall below the chance')
    assert.ok(b.asked.includes(first.id), 'the club asked him this round')
    // The next round asks the next candidate, not the one already asked.
    const before = b.asked.length
    const next = cand.find((c) => !b.asked.includes(c.id))!
    const nextEvents = benchRound(s, 'm11', { user: true })
    const u2 = stream(world.seed, 'bench', world.season, 'm11', target).next()
    const ch2 = wm285Chance(next.reputation ?? 0, pop)
    const app2 = nextEvents.find((e): e is Extract<EngineEvent, { type: 'coach-appointed' }> => e.type === 'coach-appointed' && e.clubId === target)
    if (u2 < ch2) {
      assert.ok(app2)
      assert.equal(app2.coachId, next.id)
    } else {
      assert.equal(app2, undefined)
      assert.ok(b.asked.length > before)
      assert.ok(b.asked.includes(next.id))
    }
  }
}

export function brd015(): void {
  // TWO after the user is sacked: make a club whose nearest candidate is the user.
  const s = twoCareer()
  const { world } = s
  const oldUserClub = world.userClubId!
  const league = leagueOf(world, oldUserClub)
  const target = clubsOf(world).find((k) => k !== oldUserClub && managerAt(world, k) !== null)!
  // User without a club, as after a sacking.
  const oldCoach = Object.values(world.coaches ?? {}).find((c) => c.clubId === target)!
  oldCoach.clubId = null
  world.userClubId = null
  world.noClub = { league, offers: [] }
  boardOf(world, oldUserClub)!.sacked.push({ coachId: null, season: world.season })   // as WM-282's sacking leaves it: his old club does not ask him
  const b = boardOf(world, target)!
  b.asked = []
  b.askedUser = false
  // The club's popularity 147, and the free coach with the user's own reputation already asked, so the user is the nearest.
  world.clubs[target].popularity = 147
  const rep = world.userManager!.reputation!
  const userRep = rep
  const other156 = coachesOf(world).find((c) => c.clubId === null && c.reputation === userRep)
  if (other156) b.asked.push(other156.id)
  // The user is now the nearest candidate: distance 9 vs the rep-137 coaches' distance 10.
  const coachDist = Math.min(...coachesOf(world).filter((c) => c.clubId === null && !b.asked.includes(c.id)).map((c) => Math.abs((c.reputation ?? 0) - 147)))
  assert.ok(Math.abs(userRep - 147) < coachDist, `user distance ${Math.abs(userRep - 147)} beats coach ${coachDist}`)
  const events = benchRound(s, 'm10', { user: true })
  const offer = world.noClub!.offers.find((o) => o.bench)
  assert.ok(offer, 'a bench offer to the user is opened')
  assert.ok(offer.offerId >= 1_000_000, 'bench offers take ids from 1,000,000')
  assert.equal(offer.clubId, target)
  assert.equal(b.askedUser, true)
  assert.ok(events.some((e) => e.type === 'job-offer' && e.offerId === offer.offerId))
  const pending = pendingDecisions(s)
  assert.ok(pending.some((d) => d.kind === 'job-offer' && d.offerId === offer.offerId), 'the game waits for his answer')

  // Accepting: the club becomes his, adaptation 51, confidence 160, no coach freed, other offers closed.
  const accept = copySession(s)
  const acceptWorld = accept.world
  const offersBefore = structuredClone(acceptWorld.noClub!.offers)
  const offerA = offersBefore.find((o) => o.bench)!
  const coachClubsBefore = new Map(coachesOf(acceptWorld).map((c) => [c.id, c.clubId]))
  const acceptEvents = ok(accept, { type: 'accept-offer', offerId: offerA.offerId })
  assert.equal(accept.world.userClubId, target)
  assert.equal(accept.world.clubs[target].adaptation, WM240.arrival)
  const ab = boardOf(accept.world, target)!
  assert.equal(ab.confidence, 160)
  assert.equal(ab.base, 160)
  assert.equal(accept.world.noClub, undefined, 'the other offers are closed')
  assert.equal(acceptEvents.some((e) => e.type === 'coach-freed'), false, 'no coach clone is freed')
  for (const c of coachesOf(accept.world)) assert.equal(c.clubId, coachClubsBefore.get(c.id), `coach ${c.id} unchanged`)

  // Declining: the club goes to its next candidate in the next round.
  const decline = copySession(s)
  ok(decline, { type: 'decline-offer', offerId: offer.offerId })
  assert.equal(decline.world.noClub!.offers.some((o) => o.bench), false)
  const next = coachesOf(decline.world).filter((c) => c.clubId === null && !boardOf(decline.world, target)!.asked.includes(c.id))
    .sort((a, c) => Math.abs((a.reputation ?? 0) - 147) - Math.abs((c.reputation ?? 0) - 147) || (c.reputation ?? 0) - (a.reputation ?? 0) || a.id - c.id)[0]
  assert.ok(next, 'a next coach candidate')
  const nextEvents = benchRound(decline, 'm11', { user: true })
  const u2 = stream(decline.world.seed, 'bench', decline.world.season, 'm11', target).next()
  const ch2 = wm285Chance(next.reputation ?? 0, 147)
  const app = nextEvents.find((e): e is Extract<EngineEvent, { type: 'coach-appointed' }> => e.type === 'coach-appointed' && e.clubId === target)
  if (u2 < ch2) {
    assert.ok(app)
    assert.equal(app.coachId, next.id)
  } else {
    assert.equal(app, undefined)
    assert.ok(boardOf(decline.world, target)!.asked.includes(next.id))
  }
}

export function brd016(): void {
  // Rollover's bench round asks coach clones only.
  const base = reviewedSeason()
  const s = copySession(base.post)
  const { world } = s
  const oldLeague = world.userClubId !== null ? leagueOf(world, world.userClubId) : world.noClub!.league
  world.userClubId = null
  world.noClub = { league: oldLeague, offers: [] }
  const freed = coachesOf(world).find((c) => c.clubId !== null && divisionTier(world, divisionOf(world, c.clubId)) === 0)!
  assert.ok(freed, 'a Liga Prima club has a manager to free for the rollover bench round')
  const freedClub = freed.clubId!
  freed.clubId = null
  const b = boardOf(world, freedClub)!
  b.asked = []
  b.askedUser = false
  b.sacked = []
  const events = rollover(s)
  assert.equal(events.some((e) => e.type === 'job-offer'), false, 'rollover emits no job offer')
  assert.equal((s.world.noClub?.offers ?? []).some((o) => o.bench), false, 'rollover opens no bench offer to the user')
  for (const board of Object.values(s.world.boards ?? {})) assert.equal(board.askedUser, false, 'rollover asks no user')
  const afterBoard = boardOf(s.world, freedClub)
  assert.ok(afterBoard, 'the freed club keeps its board through the rollover')
  if (afterBoard.asked.length) assert.ok(afterBoard.asked.every((id) => s.world.coaches?.[id]), 'only coach clones are asked')

  // The actual career through the summer window to matchday 1 of season 2.
  const t = copySession(season2().session)
  toMatchday1(t)
  assert.equal(Object.keys(t.world.coaches ?? {}).length, 200, 'the world holds 200 coach clones')
  for (const k of clubsOf(t.world)) {
    if (k === t.world.userClubId) continue
    assert.ok(managerOfClub(t.world, k) !== null, `AI club ${k} has a manager at matchday 1`)
  }
  assert.ok(t.world.phase.kind === 'matchday' && t.world.phase.next === 1)
}

export function brd017(): void {
  for (const opening of [0, 1] as const) {
    const s = twoCareer()
    const { world } = s
    const old = world.userClubId!
    const league = leagueOf(world, old)
    world.userClubId = null
    world.noClub = { league, offers: [] }
    boardOf(world, old)!.sacked = [{ coachId: null, season: 1 }]
    const want = offersAt(world, opening)
    assert.equal(want.length, 1, 'with no club in trouble, one offer goes to the club nearest its threshold')
    const events = drawOffers(world, opening, s.pack)
    assert.deepEqual(world.noClub!.offers, want, `offers at opening ${opening}`)
    assert.deepEqual(events.map((e) => e.type), want.map(() => 'job-offer'))
    assert.equal(world.noClub!.offers.some((o) => o.clubId === old), false, 'the club that sacked him is left out')
  }
  // a bench offer open stays beside the drawn offer; a drawn offer open stops the draw.
  const s = twoCareer()
  const { world } = s
  const old = world.userClubId!
  world.userClubId = null
  world.noClub = { league: leagueOf(world, old), offers: [{ offerId: 1_000_000, clubId: clubsOf(world).find((k) => k !== old)!, bench: true }] }
  const kept = structuredClone(world.noClub.offers)
  const want = offersAt(world, 0)
  const events = drawOffers(world, 0, s.pack)
  assert.deepEqual(events.map((e) => e.type === 'job-offer' ? e.offerId : null), want.map((o) => o.offerId), 'the offer is drawn beside the bench offer')
  assert.deepEqual(world.noClub!.offers.slice(0, 1), kept, 'the bench offer stays open')
  assert.equal(world.noClub!.offers.length, 2)
  const drawn = structuredClone(world.noClub!.offers)
  assert.deepEqual(drawOffers(world, 1, s.pack), [], 'no offer is drawn while a drawn offer is open')
  assert.deepEqual(world.noClub!.offers, drawn)
}

export function brd018(): void {
  const s = twoCareer()
  toMatchday1Two(s)
  const { world } = s
  const oldClub = world.userClubId!
  const oldLeague = leagueOf(world, oldClub)
  const userRep = world.userManager!.reputation!
  // Pick an AI club in the user's league with a board-sack draw below 0.5 on matchday 10.
  const ai = clubsOf(world).find((k) => k !== oldClub && leagueOf(world, k) === oldLeague && stream(world.seed, 'board-sack', 1, 10, k).next() < 0.5)!
  assert.ok(ai, 'an AI club in the user league with a low matchday-10 draw')
  const issues: { md: number; events: EngineEvent[] }[] = []
  let firstWorried = 0
  let expectedWorried = 0
  let userSackEvent: Extract<EngineEvent, { type: 'user-sacked' }> | null = null
  let prevUser = { form: boardOf(world, oldClub)!.form, base: boardOf(world, oldClub)!.base, matches: boardOf(world, oldClub)!.matches }
  for (let md = 1; md <= 12; md++) {
    if (md >= 10) {
      for (const k of [oldClub, ai]) {
        const b = boardOf(world, k)!
        b.confidence = 0
        b.base = 0
        b.form = -1000
      }
      prevUser = { form: boardOf(world, oldClub)!.form, base: boardOf(world, oldClub)!.base, matches: boardOf(world, oldClub)!.matches }
    }
    // Hand-play the matchday: results, board updates, phase, and the newspaper's after-command work.
    const orders = new Map<number, ClubId[]>()
    const orderOf = (d: number): ClubId[] => {
      let o = orders.get(d)
      if (!o) {
        o = [...world.divisions[d].clubIds]
        stream(world.seed, 'brd-table', world.season, d).shuffle(o)
        orders.set(d, o)
      }
      return o
    }
    setMatchday(s, md, orderOf, md >= 10 ? { club: ai, lose: true } : undefined)
    if (md >= 10) {
      // make the user's club lose too
      const d = divisionOf(world, oldClub)
      for (const f of fixtureList(world, d).filter((x) => x.matchday === md && (x.homeId === oldClub || x.awayId === oldClub))) {
        world.seasonState.divisions[d].results[f.index] = f.homeId === oldClub ? resultOf(f.index, 0, 1) : resultOf(f.index, 1, 0)
      }
    }
    let expectedConfidence = 0
    if (world.userClubId === oldClub) {
      const exp = expectedBoardAfter(s, oldClub, md, prevUser)
      expectedConfidence = exp.confidence
      prevUser = { form: exp.form, base: prevUser.base, matches: exp.matches }
      if (expectedWorried === 0 && expectedConfidence < wm282Threshold(userRep, world.clubs[oldClub].popularity) + 20) expectedWorried = md
    }
    const before = { ...world.phase }
    const events = boardsAfterMatchday(s, md)
    world.phase = { kind: 'matchday', next: md + 1 }
    afterCommand(s, before, events)
    const published = world.press!.issues.find((i) => i.key.kind === 'matchday' && i.key.matchday === md)
      ?.sections.some((sec) => sec.id === 'boards' && sec.items.some((x) => x.kind === 'board-worried'))
    if (published && firstWorried === 0) firstWorried = md
    issues.push({ md, events })
    for (const e of events) {
      if (e.type === 'board-worried' && e.clubId === oldClub && firstWorried === 0) firstWorried = md
      if (e.type === 'user-sacked' && !userSackEvent) userSackEvent = e
    }
  }
  assert.ok(userSackEvent, 'the user is sacked')
  const sackMd = userSackEvent.matchday!
  assert.ok(sackMd >= 10 && sackMd <= 37)
  // board-worried appears once, on the first matchday confidence falls under T + 20.
  const worriedIssues = world.press!.issues.filter((i) => i.sections.some((sec) => sec.id === 'boards' && sec.items.some((x) => x.kind === 'board-worried')))
  assert.equal(worriedIssues.length, 1, 'board-worried appears once in the season')
  const worriedItem = worriedIssues[0].sections.find((sec) => sec.id === 'boards')!.items.find((x) => x.kind === 'board-worried')
  assert.deepEqual(worriedItem, { kind: 'board-worried', clubId: oldClub })
  assert.equal(firstWorried, expectedWorried, 'board-worried is emitted on the first matchday under T + 20')
  if (worriedIssues[0].key.kind === 'matchday') assert.equal(worriedIssues[0].key.matchday, firstWorried)
  // The boards section lists each AI sacking of the user's league on that matchday, and the user's own leads as user-sacked.
  const sackings = world.history.sackings ?? []
  for (const { md } of issues) {
    const issue = world.press!.issues.find((i) => i.key.kind === 'matchday' && i.key.matchday === md)
    assert.ok(issue, `matchday ${md} issue published`)
    const boards = issue.sections.find((s) => s.id === 'boards')
    const items = boards?.items ?? []
    const wantAi = sackings.filter((r) => r.season === 1 && r.matchday === md && r.coachId !== null && leagueOf(world, r.clubId) === oldLeague)
    for (const r of wantAi) {
      assert.ok(items.some((x) => x.kind === 'manager-sacked' && x.clubId === r.clubId && x.coachId === r.coachId && x.matchday === md && JSON.stringify(x.reasons) === JSON.stringify(r.reasons)),
        `matchday ${md}: manager-sacked item for club ${r.clubId}`)
    }
    for (const x of items) if (x.kind === 'manager-sacked') assert.equal(leagueOf(world, x.clubId), oldLeague, 'only the user\'s league is listed')
    if (md === sackMd) {
      assert.equal(issue.lead?.kind, 'user-sacked', 'the user\'s sacking leads its issue')
      const lead = issue.lead as Extract<typeof issue.lead, { kind: 'user-sacked' }>
      assert.equal(lead.clubId, oldClub)
      assert.equal(lead.matchday, sackMd)
      assert.deepEqual(lead.reasons, userSackEvent.reasons)
    }
  }
  assert.ok(worriedIssues.some((i) => i.key.kind === 'matchday' && i.key.matchday === firstWorried))
}

export function brd019(): void {
  const a = twoCareer(), b = twoCareer()
  const snap = (s: Session) => ({
    boards: s.world.boards, sackings: s.world.history.sackings ?? [],
    reps: { coaches: Object.fromEntries(coachesOf(s.world).map((c) => [c.id, c.reputation])), user: s.world.userManager?.reputation ?? null },
    offers: s.world.noClub?.offers ?? [],
  })
  const compare = (label: string): void => {
    assert.equal(worldHash(a.world), worldHash(b.world), `worldHash: ${label}`)
    assert.deepEqual(snap(a), snap(b), `boards/sackings/reputations/offers: ${label}`)
  }
  compare('start')
  for (let n = 0; n < 5000; n++) {
    if (a.world.phase.kind === 'season-end' && a.world.phase.stage.name === 'summary') break
    let cmd: Command | null = null
    const d = pendingDecisions(a)[0]
    if (d) {
      if (d.kind === 'negotiation-reply') cmd = { type: 'walk-away', negotiationId: d.negotiationId }
      else if (d.kind === 'job-offer') cmd = { type: 'decline-offer', offerId: d.offerId }
      else if (d.kind === 'lineup-invalid') cmd = { type: 'auto-pick-lineup', rotation: true }
      else if (d.kind === 'squad-short') cmd = { type: 'auto-sign-emergency' }
      else if (d.kind === 'sale-order') cmd = { type: 'choose-forced-sale', cloneId: d.cloneIds[0] }
      else if (d.kind === 'youth-pick') cmd = { type: 'auto-draft-youth' }
      else if (d.kind === 'draft-pick') cmd = { type: 'auto-complete-draft' }
      else if (d.kind === 'choose-coach') {
        const id = freeCoaches(a.world, a.pack)[0]
        assert.ok(id !== undefined)
        cmd = { type: 'choose-coach', coachId: id }
      } else assert.fail(`unhandled decision ${JSON.stringify(d)}`)
    } else {
      const p = a.world.phase
      if (p.kind === 'draft') cmd = { type: 'auto-complete-draft' }
      else if (p.kind === 'matchday') cmd = { type: 'play-matchday' }
      else if (p.kind === 'cup-day') cmd = { type: 'play-cup-day' }
      else if (p.kind === 'summer-window' || p.kind === 'winter-window') cmd = { type: 'advance-window-day' }
      else if (p.kind === 'season-end' && p.stage.name === 'youth-draft') cmd = { type: 'auto-draft-youth' }
      else assert.fail(`unhandled phase ${JSON.stringify(p)}`)
    }
    const ra = applyCommand(a, cmd)
    assert.ok(ra.ok, `a: ${cmd.type} rejected: ${ra.ok ? '' : JSON.stringify(ra.rejection)}`)
    const rb = applyCommand(b, cmd)
    assert.ok(rb.ok, `b: ${cmd.type} rejected: ${rb.ok ? '' : JSON.stringify(rb.rejection)}`)
    assert.deepEqual(ra.events, rb.events, `events: ${cmd.type}`)
    compare(cmd.type)
  }
  assert.ok(a.world.phase.kind === 'season-end' && a.world.phase.stage.name === 'summary', 'season 1 reaches its summary')
}

// ---------- BRD-010…BRD-013 (four-league season review and rollover) ----------

interface ExpectedReview {
  clubId: ClubId
  skipped: boolean
  reached?: number
  delta?: number
  cup?: 'met' | 'missed' | null
  confidenceAfter?: number
  sacked?: boolean
  coachId?: number | null
  reasons?: unknown[]
  place: number
  division: number
  matches: number
  managerBefore: ReturnType<typeof managerAt>
  review?: { season: number; reached: number; delta: number; objective: number; confidence: number; trophies?: CupId[] }
}

interface Reviewed {
  pre: Session       // after paySponsorBonuses/payMerit/trophyPopularity/recordSeason/addSeasonRows/seasonEndPopularity, before reviewBoards
  post: Session      // after enterSummary, with reviewBoards
  expected: Map<ClubId, ExpectedReview>
  expectedSackings: { season: number; matchday: null; clubId: ClubId; coachId: number | null; confidence: number; place: number; matches: number; reasons: unknown[] }[]
}

let reviewed: Reviewed | null = null
function reviewedSeason(): Reviewed {
  if (reviewed) return reviewed
  const s = fourCareer()
  const { world } = s
  const orders = new Map<number, ClubId[]>()
  const orderOf = (d: number): ClubId[] => {
    let o = orders.get(d)
    if (!o) {
      o = [...world.divisions[d].clubIds].sort((a, b) => (boardOf(world, b)?.objectives.strength ?? 0) - (boardOf(world, a)?.objectives.strength ?? 0) || a - b)
      orders.set(d, o)
    }
    return o
  }
  // No in-season sackings: every board stays high through the 38 matchdays.
  startSeason(s)
  for (let md = 1; md <= 38; md++) {
    for (const k of clubsOf(world)) {
      const b = boardOf(world, k)
      if (b) { b.base = 255; b.confidence = 255 }
    }
    setMatchday(s, md, orderOf)
    boardsAfterMatchday(s, md)
  }
  world.phase = { kind: 'season-end', stage: { name: 'summary' } }
  assert.equal((world.history.sackings ?? []).length, 0, 'no in-season sackings in the review fixture')

  // Cup objectives: one club meets its objective, one wins a league cup, and the rest miss.
  const tables = finalTables(world)
  const placeOf = (k: ClubId): { d: number; place: number } => {
    for (let d = 0; d < world.divisions.length; d++) {
      const i = tables[d].indexOf(k)
      if (i >= 0) return { d, place: i + 1 }
    }
    throw new Error(`club ${k} in no division`)
  }
  const skipSecunda = (k: ClubId) => {
    const { d, place } = placeOf(k)
    return hasSecunda(world) && divisionTier(world, d) === 1 && place > world.divisions[d].clubIds.length - 3
  }
  const cupStates = world.seasonState.cups ?? []
  assert.ok(cupStates.length >= world.leagues.length, 'the season has its cups')
  const cupStateOf = (l: number) => cupStates.find((st) => st.cup.kind === 'league' && st.cup.league === l)!
  const makeTie = (l: number, date: number, winner: ClubId, loser: ClubId) => {
    const st = cupStateOf(l)
    const res: MatchResult = resultOf(0, 1, 0)
    st.rounds.push({ date, ties: [{ homeId: winner, awayId: loser, neutral: false, result: { ...res, extraTime: false } }] })
  }
  const winnerClub = tables[0][0]
  const winnerLeague = leagueOf(world, winnerClub)
  const winnerOpponent = world.leagues[winnerLeague].clubIds.find((k) => k !== winnerClub)!
  makeTie(winnerLeague, 33, winnerClub, winnerOpponent)
  const metClub = clubsOf(world).find((k) => k !== winnerClub && boardOf(world, k)?.objectives.cup != null)
  assert.ok(metClub, 'a club with a cup objective to meet')
  const metLeague = leagueOf(world, metClub)
  const metOpponent = world.leagues[metLeague].clubIds.find((k) => k !== metClub)!
  makeTie(metLeague, boardOf(world, metClub)!.objectives.cup === 'semi-final' ? 24 : 17, metClub, metOpponent)
  // Money misses and low confidence for the review chance term.
  const eligible = clubsOf(world).filter((k) => !skipSecunda(k) && k !== winnerClub)
  const budgetClub = eligible[0]
  const wageClub = eligible.find((k) => k !== budgetClub && Object.values(world.clones).some((c) => c.clubId === k && c.contract))!
  world.clubs[budgetClub].finance.budgetK = -1_000_000_000
  for (const c of Object.values(world.clones)) if (c.clubId === wageClub && c.contract) c.contract.wageK = 1_000_000_000
  const lowConf = eligible.find((k) => k !== budgetClub && k !== wageClub)!
  boardOf(world, lowConf)!.confidence = 0
  const lowConf2 = eligible.find((k) => k !== budgetClub && k !== wageClub && k !== lowConf)!
  boardOf(world, lowConf2)!.confidence = 20

  const pre = copySession(s)
  paySponsorBonuses(pre.world)
  payMerit(pre)
  trophyPopularity(pre.world)
  pre.world.history.seasons.push(recordSeason(pre))
  addSeasonRows(pre.world)
  seasonEndPopularity(pre.world)

  const expected = new Map<ClubId, ExpectedReview>()
  const expectedSackings: Reviewed['expectedSackings'] = []
  const finalTablesNow = finalTables(pre.world)
  for (const k of clubsOf(pre.world)) {
    const b = boardOf(pre.world, k)
    const manager = managerAt(pre.world, k)
    if (!b || !manager) continue
    const d = divisionOf(pre.world, k), clubs = pre.world.divisions[d].clubIds.length
    const place = finalTablesNow[d].indexOf(k) + 1
    const skipped = hasSecunda(pre.world) && divisionTier(pre.world, d) === 1 && place > clubs - 3
    if (skipped) {
      expected.set(k, { clubId: k, skipped: true, place, division: d, matches: b.matches, managerBefore: manager })
      continue
    }
    const reached = wm283Reached(place, clubs)
    const objective = b.objectives.league
    const miss = reached - objective
    let cup: 'met' | 'missed' | null = null
    if (b.objectives.cup) {
      const l = leagueOf(pre.world, k)
      const st = cupStates.find((x) => x.cup.kind === 'league' && x.cup.league === l)
      const rank = (stage: string) => stage === 'quarter-final' ? 0 : stage === 'semi-final' ? 1 : stage === 'final' ? 2 : -1
      const need = rank(b.objectives.cup)
      const met = !!st && st.rounds.some((r) => r.ties.some((t) => t.result !== null && (t.homeId === k || t.awayId === k) && rank(cupStage(st.cup, r.date)) >= need))
      cup = met ? 'met' : 'missed'
    }
    const budgetNeg = pre.world.clubs[k].finance.budgetK < 0
    const wageNeg = wageRoomK(pre.world, k) < 0
    const moneyMissed = (budgetNeg ? 1 : 0) + (wageNeg ? 1 : 0) as 0 | 1 | 2
    const trophies = trophiesOf(pre.world, k)
    const delta = wm283Delta(miss, cup, moneyMissed, objective, trophies)
    const confidenceAfter = clamp(b.confidence + delta, 0, 255)
    const threshold = wm282Threshold(manager.reputation, pre.world.clubs[k].popularity)
    const relegated = hasSecunda(pre.world) && divisionTier(pre.world, d) === 0 && place > clubs - 3
    const relegatedAgainstTopHalf = relegated && objective <= 2
    const safe = !relegated && trophies.some((t) => t.kind === 'continental')
    const chance = wm283Chance(confidenceAfter, threshold, miss, relegatedAgainstTopHalf, safe)
    const draw = stream(pre.world.seed, 'board-review', pre.world.season, k).next()
    const sacked = b.matches >= 10 && draw < chance
    const reasons: unknown[] = []
    if (sacked) {
      if (miss > 0) reasons.push({ kind: 'league-objective', objective, reached })
      if (relegated) reasons.push({ kind: 'relegated' })
      if (b.objectives.cup && cup === 'missed') reasons.push({ kind: 'cup-objective', objective: b.objectives.cup })
      if (budgetNeg) reasons.push({ kind: 'budget' })
      if (wageNeg) reasons.push({ kind: 'wages' })
      expectedSackings.push({ season: pre.world.season, matchday: null, clubId: k, coachId: manager.id, confidence: confidenceAfter, place, matches: b.matches, reasons })
    }
    expected.set(k, {
      clubId: k, skipped: false, reached, delta, cup, confidenceAfter, sacked, coachId: manager.id, reasons, place, division: d,
      matches: b.matches, managerBefore: manager, review: { season: pre.world.season, reached, delta, objective, confidence: confidenceAfter, ...(trophies.length ? { trophies } : {}) },
    })
  }

  enterSummary(s)
  reviewed = { pre, post: s, expected, expectedSackings }
  return reviewed
}

export function brd010(): void {
  const { pre, post, expected, expectedSackings } = reviewedSeason()
  const { world } = post
  const reviews = [...expected.values()].filter((x) => !x.skipped)
  assert.ok(reviews.some((x) => x.sacked), 'some review sackings occur')
  assert.ok(reviews.some((x) => x.reasons?.some((r) => (r as { kind?: string }).kind === 'budget' || (r as { kind?: string }).kind === 'wages')), 'a money miss is reviewed')
  assert.ok(reviews.every((x) => x.reached !== undefined && x.delta !== undefined), 'reviews computed')
  assert.ok(reviews.some((x) => x.cup === 'met'), 'a cup objective is met')
  assert.ok(reviews.some((x) => x.cup === 'missed'), 'a cup objective is missed')
  for (const x of expected.values()) {
    const b = boardOf(world, x.clubId)!
    if (x.skipped) {
      assert.equal(b.review, undefined, `Liga Secunda 18–20 club ${x.clubId} is not reviewed`)
      assert.equal((world.history.sackings ?? []).some((r) => r.clubId === x.clubId && r.season === 1 && r.matchday === null), false)
      assert.equal(b.confidence, pre.world.boards![x.clubId].confidence, 'skipped board confidence unchanged')
      continue
    }
    assert.deepEqual(b.review, x.review, `club ${x.clubId} review`)
    assert.equal(b.confidence, x.confidenceAfter, `club ${x.clubId} confidence after review`)
    const rec = (world.history.sackings ?? []).find((r) => r.clubId === x.clubId && r.season === 1 && r.matchday === null)
    if (x.sacked) {
      assert.ok(rec, `club ${x.clubId} sacked at review`)
      assert.deepEqual(rec, { season: 1, matchday: null, clubId: x.clubId, coachId: x.coachId, confidence: x.confidenceAfter, place: x.place, matches: x.matches, reasons: x.reasons })
      assert.ok(b.sacked.some((s) => s.coachId === x.coachId && s.season === 1), `club ${x.clubId} board lists the review sacking`)
      assert.equal(b.matches, 0, `club ${x.clubId} matches reset after sacking`)
    } else {
      assert.equal(rec, undefined, `club ${x.clubId} not sacked at review`)
    }
  }
  assert.equal((world.history.sackings ?? []).length, expectedSackings.length, 'history holds every review sacking')
  for (const want of expectedSackings) {
    assert.ok((world.history.sackings ?? []).some((r) => JSON.stringify(r) === JSON.stringify(want)), `sacking record ${want.clubId}`)
  }
}

let season2Cache: { session: Session; continueEvents: EngineEvent[] } | null = null
function season2(): { session: Session; continueEvents: EngineEvent[] } {
  if (!season2Cache) {
    const r = reviewedSeason()
    const s = copySession(r.post)
    const continueEvents = ok(s, { type: 'continue' })
    for (let n = 0; n < 500 && s.world.phase.kind === 'season-end'; n++) {
      assert.ok(settle(s), 'answer decisions during the youth draft')
      if (s.world.phase.kind !== 'season-end') break
      ok(s, { type: 'auto-draft-youth' })
    }
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 }, 'season 2 opens its summer window')
    assert.equal(s.world.season, 2)
    season2Cache = { session: s, continueEvents }
  }
  return season2Cache
}

export function brd011(): void {
  const r = reviewedSeason()
  const { session } = season2()
  const { world } = session
  const before = r.post.world
  const left = clubsOf(before).filter((k) => !(k in world.clubs))
  const entered = clubsOf(world).filter((k) => !(k in before.clubs))
  assert.ok(left.length > 0 && entered.length > 0, 'clubs leave and enter the world')
  for (const k of left) assert.equal(boardOf(world, k), null, `club ${k} left the world and has no board`)
  for (const k of entered) assert.ok(boardOf(world, k), `club ${k} entered the world and has a board`)
  for (const k of clubsOf(world)) {
    const b = boardOf(world, k)!
    assert.equal(b.objectives.season, 2, `club ${k} objectives of season 2`)
    const sameManager = managerKey(before, k) !== null && managerKey(before, k) === managerKey(world, k)
    const c = sameManager ? before.boards![k].confidence : 160
    assert.equal(b.base, round(0.5 * c + 80), `club ${k} base`)
    assert.equal(b.confidence, b.base, `club ${k} confidence starts at base`)
    assert.equal(b.form, 0, `club ${k} form resets`)
    assert.deepEqual(b.terms, { results: 0, place: 0, fans: 0, money: 0 })
  }
}

export function brd012(): void {
  const pack = officialPack()
  const s = fourCareer()
  const repOf = (dnaId: DnaId): number => starMidpoint(pack.coachByPerson.get(dnaId)?.stars ?? 0.5)
  for (const c of coachesOf(s.world)) {
    assert.equal(c.reputation, repOf(c.dnaId), `coach ${c.id} reputation at New Career`)
  }
  assert.ok(s.world.userManager)
  assert.equal(s.world.userManager!.reputation, repOf(s.world.userManager!.dnaId), 'user manager reputation at New Career')

  const r = reviewedSeason()
  const beforeIds = new Set(coachesOf(r.post.world).map((c) => c.id))
  const beforeManager = r.post.world.userManager ? { ...r.post.world.userManager } : null
  const t = copySession(r.post)
  const events = rollover(t)
  const newcomers = coachesOf(t.world).filter((c) => !beforeIds.has(c.id))
  assert.ok(newcomers.length > 0, 'the rollover draws at least one coach clone')
  for (const c of newcomers) assert.equal(c.reputation, repOf(c.dnaId), `new coach ${c.id} reputation`)
  if (t.world.userManager && beforeManager && (t.world.userManager.dnaId !== beforeManager.dnaId || t.world.userManager.name.generation !== beforeManager.name.generation)) {
    assert.equal(t.world.userManager.reputation, repOf(t.world.userManager.dnaId), 'new user manager reputation')
  }
  assert.ok(events.some((e) => e.type === 'coach-retired' || e.type === 'coach-appointed' || e.type === 'coach-freed'))
}

export function brd013(): void {
  const { pre, post, expected, expectedSackings } = reviewedSeason()
  const pack = officialPack()
  const startRep = (dnaId: DnaId): number => starMidpoint(pack.coachByPerson.get(dnaId)?.stars ?? 0.5)
  const allSackings = [...(pre.world.history.sackings ?? []), ...expectedSackings]
  const finalTablesNow = finalTables(pre.world)
  const cupWinners = pre.world.history.seasons.at(-1)?.cups ?? []
  const expectedRep = (id: number | null, dnaId: DnaId, preRep: number, preClub: ClubId | null): number => {
    let rep = preRep
    // WM-284: a league result and a cup count for the manager in charge as the season ended (WM-238's season row), one sacked
    // at the review included.
    const club = preClub
    if (club !== null && club in pre.world.clubs) {
      const d = divisionOf(pre.world, club), clubs = pre.world.divisions[d].clubIds.length
      const place = finalTablesNow[d].indexOf(club) + 1
      const tier = divisionTier(pre.world, d)
      if (place === 1) rep += tier === 0 ? 12 : 6
      if (hasSecunda(pre.world) && tier === 1 && place <= 3) rep += 6
      const board = boardOf(pre.world, club)
      const rev = board?.review ?? expected.get(club)?.review
      if (rev && rev.season === pre.world.season) {
        const miss = rev.reached - board!.objectives.league
        rep += miss < 0 ? 4 * -miss : miss === 0 ? 3 : -4 * miss
      }
      if (hasSecunda(pre.world) && place > clubs - 3) rep -= 8
      for (const c of cupWinners) if (c.winnerId === club) rep += c.cup.kind === 'league' ? 6 : 12
    }
    rep -= 6 * allSackings.filter((s) => s.season === pre.world.season && s.coachId === id).length
    rep += round(0.15 * (startRep(dnaId) - rep))
    return clamp(rep, 0, 255)
  }
  for (const c of coachesOf(pre.world)) {
    const want = expectedRep(c.id, c.dnaId, c.reputation!, c.clubId)
    assert.equal(post.world.coaches![c.id].reputation, want, `coach ${c.id} reputation`)
  }
  if (pre.world.userManager) {
    const want = expectedRep(null, pre.world.userManager.dnaId, pre.world.userManager.reputation!, pre.world.userClubId)
    assert.equal(post.world.userManager!.reputation, want, 'user manager reputation')
  }
}

export function brd020(): void {
  const close = (a: number, b: number, what: string): void => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} vs ${b}`)
  const board = (season: number, over: Partial<BoardFacts> = {}): BoardFacts => ({
    season, clubs: [80, 80], inSeason: [32, 48], review: [2, 3], firstHalf: 44, lastThird: 56,
    bottom: [12, 12], bottomSacked: [8, 10], tenure: season === 6 ? [1, 2] : [], ...over,
  })
  const facts = (over: (season: number) => Partial<BoardFacts> = () => ({})): LongFacts => ({
    seasons: [],
    pooled: {
      negativeRun: 0, debtRun: 0, valueTop: [], development: { regular: [], rare: [] }, workload: { prime: [], old: [] }, fatigue: [], identity: [],
      world: {
        md1: [], draws: [], retired: 0, expected: 0, gaps: [], promoted: [], entered: [], cups: [],
        boards: [1, 2, 3, 4, 5, 6].map((n) => board(n, over(n))),
      },
    },
  })

  // WM-287: the nine run bands of the world's long table, after WORLD_LONG_BANDS, in their order and with their limits.
  const want: [string, number, number][] = [
    ['boardRatePrima', WM287.primaRate[0], WM287.primaRate[1]],
    ['boardRateSecunda', WM287.secundaRate[0], WM287.secundaRate[1]],
    ['boardFirstHalf', WM287.firstHalf[0], WM287.firstHalf[1]],
    ['boardLastThird', WM287.lastThird[0], WM287.lastThird[1]],
    ['boardBottomPrima', WM287.relegatedPrima[0], WM287.relegatedPrima[1]],
    ['boardBottomSecunda', WM287.leavingSecunda[0], WM287.leavingSecunda[1]],
    ['boardTenure', WM287.tenure[0], WM287.tenure[1]],
    ['boardReviewPrima', 0, Infinity],
    ['boardReviewSecunda', 0, Infinity],
  ]
  assert.deepEqual(BOARD_LONG_BANDS.map((b) => [b.id, b.metric, b.min, b.max, b.scope, b.group]),
    want.map(([metric, min, max]) => ['WM-287', metric, min, max, 'run', 'lifecycle']))
  assert.deepEqual(WORLD_LONG_TABLE.slice(-BOARD_LONG_BANDS.length), [...BOARD_LONG_BANDS])
  assert.deepEqual(WORLD_LONG_TABLE.slice(-(BOARD_LONG_BANDS.length + WORLD_LONG_BANDS.length), -BOARD_LONG_BANDS.length), [...WORLD_LONG_BANDS])

  // The pooled ratios over 2 runs × 3 seasons of hand-built board facts.
  const base = facts()
  const rows = evaluateLong(base, BOARD_LONG_BANDS, 'all')
  const values = [0.4, 0.6, 0.55, 0.7, 48 / 72, 60 / 72, 1.5, 12 / 480, 18 / 480]
  rows.forEach((b, i) => {
    close(b.value, values[i]!, `${b.id} ${b.label}`)
    assert.deepEqual([b.result, b.judged], ['PASS', true], `${b.id} ${b.label}`)
  })
  assert.ok(longPass(rows))
  assert.deepEqual(pooledSummary(base.pooled).boards, { seasons: 6, inSeason: 480, review: 30 })

  // The review bands have no limit: any review count passes.
  assert.ok(evaluateLong(facts(() => ({ review: [100, 100] })), BOARD_LONG_BANDS, 'all').every((b) => b.result === 'PASS'))

  // Each limited figure moved past one limit fails its own band only and the run does not pass.
  const cases: [string, (n: number) => Partial<BoardFacts>][] = [
    ['boardRatePrima', () => ({ inSeason: [46, 48] })],
    ['boardRateSecunda', () => ({ inSeason: [32, 80], firstHalf: 67, lastThird: 78 })],
    ['boardFirstHalf', () => ({ firstHalf: 56 })],
    ['boardLastThird', () => ({ lastThird: 76 })],
    ['boardBottomPrima', () => ({ bottomSacked: [11, 10] })],
    ['boardBottomSecunda', () => ({ bottomSacked: [8, 12] })],
    ['boardTenure', (n) => (n === 6 ? { tenure: [4, 4] } : {})],
  ]
  for (const [metric, over] of cases) {
    const moved = evaluateLong(facts(over), BOARD_LONG_BANDS, 'all')
    assert.deepEqual(moved.filter((b) => b.result === 'FAIL').map((b) => b.metric), [metric], `${metric} fails only its band`)
    assert.equal(longPass(moved), false, `${metric} fails the run`)
  }

  // a world without Liga Secunda (WM-248) rules out the three Liga Secunda board bands and keeps the other six.
  const noSecunda = sizedBands(BOARD_LONG_BANDS, { leagues: 2, secunda: false })
  assert.deepEqual(noSecunda.ruledOut.map((b) => b.metric), ['boardRateSecunda', 'boardBottomSecunda', 'boardReviewSecunda'],
    'a world without Liga Secunda rules out the three Liga Secunda board bands')
  assert.deepEqual(noSecunda.bands.map((b) => b.metric), ['boardRatePrima', 'boardFirstHalf', 'boardLastThird', 'boardBottomPrima', 'boardTenure', 'boardReviewPrima'],
    'a world without Liga Secunda keeps the other six board bands')
  const withSecunda = sizedBands(BOARD_LONG_BANDS, { leagues: 3, secunda: true })
  assert.deepEqual(withSecunda.ruledOut, [], 'a world with Liga Secunda rules out no board band')
  assert.deepEqual(withSecunda.bands, [...BOARD_LONG_BANDS], 'a world with Liga Secunda keeps all nine board bands')
}

// ---------- BRD-022…BRD-024 (the career and manager views of the boards) ----------

/** The career view's board fields expected by the next step, recomputed from the world's board and rules. */
interface CareerBoardReviewView {
  season: number
  reached: BoardReview['reached']
  delta: number
  cup: 'met' | 'missed' | null
  budget: boolean
  wages: boolean
  trophies: CupId[]
}
interface CareerBoardView {
  season: number
  league: number
  place: number
  cup: 'quarter-final' | 'semi-final' | null
  confidenceOutOf100: number
  terms: { results: number; place: number; fans: number; money: number }
  worried: boolean
  review: CareerBoardReviewView | null
}
interface CareerSackingView {
  season: number
  matchday: number | null
  clubId: number
  confidenceOutOf100: number
  place: number
  reasons: unknown[]
}
interface CareerOfferView { offerId: number; clubId: number; bench: boolean }
interface CareerWithBoard {
  kind: string
  board: CareerBoardView | null
  sacking: CareerSackingView | null
  offers: CareerOfferView[]
  manager: { reputation: number } | null
}
interface ManagerCardWithReputation { kind: string; clubId: number; reputation: number }

function careerWithBoard(s: Session): CareerWithBoard {
  const v = runQuery(s, { type: 'career' }) as unknown as CareerWithBoard
  assert.equal(v.kind, 'career')
  return v
}

/** WM-283: whether the club met its cup objective, recomputed from the season's cup rounds as reviewBoards reads them. */
function expectedCupOutcome(world: World, k: ClubId, objective: 'quarter-final' | 'semi-final' | null): 'met' | 'missed' | null {
  if (objective === null) return null
  const rank = (stage: string): number => (stage === 'quarter-final' ? 0 : stage === 'semi-final' ? 1 : stage === 'final' ? 2 : -1)
  const league = leagueOf(world, k)
  const st = (world.seasonState.cups ?? []).find((x) => x.cup.kind === 'league' && x.cup.league === league)
  const need = rank(objective)
  const met = !!st && st.rounds.some((r) => r.ties.some((t) =>
    t.result !== null && (t.homeId === k || t.awayId === k) && rank(cupStage(st.cup, r.date)) >= need))
  return met ? 'met' : 'missed'
}

function expectedCareerBoard(s: Session): CareerBoardView | null {
  const { world } = s
  const k = world.userClubId
  if (k === null) return null
  const b = boardOf(world, k)
  if (!b) return null
  const clubs = world.divisions[divisionOf(world, k)].clubIds.length
  let review: CareerBoardReviewView | null = null
  if (b.review?.season === world.season && world.phase.kind === 'season-end') {
    const reached = b.review.reached, objective = b.objectives.league
    const miss = reached - objective
    const cup = expectedCupOutcome(world, k, b.objectives.cup)
    const budget = world.clubs[k].finance.budgetK < 0
    const wages = wageRoomK(world, k) < 0
    const moneyMissed = (budget ? 1 : 0) + (wages ? 1 : 0) as 0 | 1 | 2
    const trophies = trophiesOf(world, k)
    review = {
      season: b.review.season,
      reached,
      delta: wm283Delta(miss, cup, moneyMissed, objective, trophies),
      cup,
      budget,
      wages,
      trophies,
    }
  }
  return {
    season: b.objectives.season,
    league: b.objectives.league,
    place: objectivePlace(b.objectives.league, clubs),
    cup: b.objectives.cup,
    confidenceOutOf100: Math.round(b.confidence * 100 / 255),
    terms: { ...b.terms },
    // The view reads the confidence now against WM-282's threshold plus WM286.worried; the news stays once a season.
    worried: b.confidence < sackThreshold(managerReputation(world, k) ?? 0, world.clubs[k].popularity) + WM286.worried,
    review,
  }
}

function expectedCareerSacking(s: Session): CareerSackingView | null {
  const { world } = s
  if (world.userClubId !== null) return null
  const rec = (world.history.sackings ?? []).filter((r) => r.coachId === null && r.season >= world.season - 1).at(-1)
  if (!rec) return null
  return {
    season: rec.season,
    matchday: rec.matchday,
    clubId: rec.clubId,
    confidenceOutOf100: Math.round(rec.confidence * 100 / 255),
    place: rec.place,
    reasons: structuredClone(rec.reasons),
  }
}

/** WM-284: the user manager's reputation, from his stored value or his legend's stars when absent. */
function expectedUserManagerReputation(s: Session): number {
  assert.ok(s.world.userManager, 'the user has a manager')
  return s.world.userManager.reputation ?? startReputation(s.pack, s.world.userManager.dnaId)
}

export function brd022(): void {
  const s = fourCareer()
  // After the draft the user has a club and the view carries season 1's board.
  assert.deepEqual(careerWithBoard(s).board, expectedCareerBoard(s), 'board after the draft')
  assert.equal(careerWithBoard(s).board?.review, null, 'no review before the season ends')
  toMatchday1(s)
  for (let md = 1; md <= 3; md++) {
    assert.ok(settle(s), `decision before matchday ${md}`)
    playMatchday(s)
    assert.deepEqual(careerWithBoard(s).board, expectedCareerBoard(s), `board after matchday ${md}`)
  }
  for (let md = 4; md <= 10; md++) {
    assert.ok(settle(s), `decision before matchday ${md}`)
    playMatchday(s)
    assert.deepEqual(careerWithBoard(s).board, expectedCareerBoard(s), `board after matchday ${md}`)
  }
  // WM-286: a zeroed board is worried after the next matchday, or its manager is sacked.
  if (s.world.userClubId !== null) {
    const b = boardOf(s.world, s.world.userClubId)!
    b.confidence = 0
    b.base = 0
  }
  assert.ok(settle(s), 'decision before the worried matchday')
  playMatchday(s)
  if (s.world.userClubId !== null) {
    const view = careerWithBoard(s)
    assert.equal(view.board?.worried, true, 'the board is worried after a matchday at zero confidence')
    assert.deepEqual(view.board, expectedCareerBoard(s), 'board after the worried matchday')
  } else {
    assert.equal(careerWithBoard(s).board, null, 'a sacked user has no board')
  }
}

export function brd031(): void {
  // BRD-031: the career view reads worried from the confidence now, and the worried news stays once a season.
  const s = fourCareer()
  s.boardKeepsUser = true
  toMatchday1(s)
  for (let md = 1; md <= 10; md++) {
    assert.ok(settle(s), `decision before matchday ${md}`)
    playMatchday(s)
  }
  assert.ok(s.world.userClubId !== null, 'the user still has his club after matchday 10')
  const k = s.world.userClubId!
  let b = boardOf(s.world, k)!
  b.confidence = 0
  b.base = 0
  // The career already raised board-worried earlier in the season; clear the season mark so matchday 11 is the first worry.
  delete b.worried
  assert.ok(settle(s), 'decision before matchday 11')
  const events = playMatchday(s)
  assert.equal(events.filter((e) => e.type === 'board-worried' && e.clubId === k).length, 1, 'matchday 11 emits one board-worried event for the user club')
  assert.equal(careerWithBoard(s).board?.worried, true, 'matchday 11: the view reads worried true at zero confidence')
  b = boardOf(s.world, k)!
  assert.equal(b.worried, s.world.season, 'matchday 11: the board records its worried season')

  // At T + WM286.worried the view is not worried, while the board's worried season stays; one point under, it is.
  const T = sackThreshold(managerReputation(s.world, k) ?? 0, s.world.clubs[k].popularity)
  b.confidence = T + WM286.worried
  b.base = T + WM286.worried
  assert.equal(careerWithBoard(s).board?.worried, false, 'worried false at T + 20')
  assert.equal(boardOf(s.world, k)!.worried, s.world.season, 'the worried season stays the season at T + 20')
  b.confidence = T + WM286.worried - 1
  assert.equal(careerWithBoard(s).board?.worried, true, 'worried true at T + 19')

  // A second worried matchday emits no further board-worried event, and the view is worried with the user still at his club.
  b.confidence = 0
  b.base = 0
  assert.ok(settle(s), 'decision before matchday 12')
  const later = playMatchday(s)
  assert.equal(later.filter((e) => e.type === 'board-worried' && e.clubId === k).length, 0, 'matchday 12 emits no board-worried event')
  assert.equal(s.world.userClubId, k, 'the user still has his club after matchday 12')
  assert.equal(careerWithBoard(s).board?.worried, true, 'matchday 12: the view reads worried true')
}

/** BRD-023's setup: the two-league career played until the board sacks the user, his confidence and base zeroed from matchday 10. */
function brd023Sacked(before?: (s: Session, oldClub: ClubId) => void, seed = TWO_SEED): { s: Session; oldClub: ClubId } {
  const s = twoCareer(seed)
  toMatchday1Two(s)
  const oldClub = s.world.userClubId!
  before?.(s, oldClub)
  let sacked = false
  for (let md = 1; md <= 37 && !sacked; md++) {
    if (md >= 10) {
      const b = boardOf(s.world, oldClub)
      if (b) { b.confidence = 0; b.base = 0 }
    }
    assert.ok(settle(s), `decision before matchday ${md}`)
    const events = playMatchday(s)
    sacked = events.some((e) => e.type === 'manager-sacked' && e.clubId === oldClub && e.coachId === null)
  }
  assert.ok(sacked, 'the user is sacked by matchday 37')
  assert.equal(s.world.userClubId, null, 'the user has no club')
  return { s, oldClub }
}

export function brd023(): void {
  const { s } = brd023Sacked(undefined, SACKED_SEED)
  const sackedView = careerWithBoard(s)
  assert.equal(sackedView.board, null, 'no board without a club')
  assert.deepEqual(sackedView.sacking, expectedCareerSacking(s), 'the sacking record')
  assert.equal(sackedView.manager?.reputation, toStars(expectedUserManagerReputation(s)), 'manager reputation in stars')

  // Reach the winter window where the job offers are drawn, keeping them open.
  for (let n = 0; n < 500 && (s.world.noClub?.offers.length ?? 0) === 0; n++) {
    assert.ok(settle(s), 'decision while waiting for offers')
    const p = s.world.phase
    if (p.kind === 'matchday') playMatchday(s)
    else if (p.kind === 'cup-day') ok(s, { type: 'play-cup-day' })
    else if (p.kind === 'summer-window' || p.kind === 'winter-window') ok(s, { type: 'advance-window-day' })
    else assert.fail(`unexpected phase ${JSON.stringify(p)}`)
  }
  const offers = s.world.noClub!.offers
  assert.ok(offers.length > 0, 'the winter window opens job offers')
  const offerView = careerWithBoard(s)
  assert.equal(offerView.board, null, 'still no board without a club')
  assert.deepEqual(offerView.sacking, expectedCareerSacking(s), 'the sacking record while offers are open')
  assert.equal(offerView.offers.length, offers.length, 'every offer is in the view')
  for (const o of offers) {
    const v = offerView.offers.find((x) => x.offerId === o.offerId)
    assert.ok(v, `offer ${o.offerId} in the career view`)
    assert.equal(v.bench, o.bench === true, `offer ${o.offerId} bench flag`)
  }
  assert.equal(offerView.manager?.reputation, toStars(expectedUserManagerReputation(s)), 'manager reputation in stars while without a club')

  const first = offers[0]
  ok(s, { type: 'accept-offer', offerId: first.offerId })
  assert.equal(s.world.userClubId, first.clubId)
  const after = careerWithBoard(s)
  assert.equal(after.sacking, null, 'no sacking with a club')
  assert.equal(after.board?.confidenceOutOf100, Math.round(160 * 100 / 255), 'the new board starts at 160')
  assert.deepEqual(after.board, expectedCareerBoard(s), 'the new club board')
}

export function brd024(): void {
  // Before the season's end the career board has no review.
  const early = fourCareer()
  toMatchday1(early)
  assert.deepEqual(careerWithBoard(early).board, expectedCareerBoard(early), 'board at matchday 1')
  assert.equal(careerWithBoard(early).board?.review, null, 'no review before the season ends')

  let s: Session
  const reviewed = reviewedSeason()
  if (reviewed.post.world.phase.kind === 'season-end') s = copySession(reviewed.post)
  else {
    s = fourCareer()
    for (let n = 0; n < 5000 && s.world.phase.kind !== 'season-end'; n++) {
      assert.ok(settle(s), `decision at ${JSON.stringify(s.world.phase)}`)
      const p = s.world.phase
      if (p.kind === 'matchday') playMatchday(s)
      else if (p.kind === 'cup-day') ok(s, { type: 'play-cup-day' })
      else if (p.kind === 'summer-window' || p.kind === 'winter-window') ok(s, { type: 'advance-window-day' })
      else if (p.kind === 'draft') ok(s, { type: 'auto-complete-draft' })
      else assert.fail(`unexpected phase ${JSON.stringify(p)}`)
    }
    assert.equal(s.world.phase.kind, 'season-end', 'the career reaches the season end')
  }
  const { world } = s
  const career = careerWithBoard(s)
  if (world.userClubId !== null) {
    const b = boardOf(world, world.userClubId)
    assert.ok(b?.review, 'the user club was reviewed')
    assert.deepEqual(career.board, expectedCareerBoard(s), 'the board and its review at the season end')
    assert.ok(career.board?.review, 'a review at the season end')
    assert.equal(career.board.review.reached, b.review.reached, 'reached')
    assert.equal(career.board.review.delta, b.review.delta, 'delta')
    assert.equal(career.board.review.cup, expectedCupOutcome(world, world.userClubId, b.objectives.cup), 'cup')
    assert.equal(career.board.review.budget, world.clubs[world.userClubId].finance.budgetK < 0, 'budget')
    assert.equal(career.board.review.wages, wageRoomK(world, world.userClubId) < 0, 'wages')
    assert.deepEqual(career.board.review.trophies, b.review.trophies ?? [], 'trophies')
  } else {
    assert.equal(career.board, null, 'no board without a club')
  }
  assert.ok(world.userManager, 'the user has a manager')
  const userRep = world.userManager.reputation ?? startReputation(s.pack, world.userManager.dnaId)
  assert.equal(career.manager?.reputation, toStars(userRep), 'the user manager reputation in stars')

  let managed = 0
  for (const k of clubsOf(world)) {
    const manager = clubManager(world, k)
    if (manager === null) continue
    managed++
    const card = runQuery(s, { type: 'manager-card', clubId: k }) as unknown as ManagerCardWithReputation
    assert.equal(card.kind, 'manager-card', `manager card of club ${k}`)
    const want = manager === 'user' ? userRep : (manager.reputation ?? startReputation(s.pack, manager.dnaId))
    assert.equal(card.reputation, toStars(want), `club ${k} manager reputation in stars`)
  }
  assert.ok(managed > 0, 'some clubs have a manager at the season end')
}

export function brd025(): void {
  const { s, oldClub } = brd023Sacked((session, club) => {
    if (!session.world.clubs[club].lineup) ok(session, { type: 'auto-pick-lineup', rotation: false })
    const starters = session.world.clubs[club].lineup!.starters
    ok(session, { type: 'set-takers', takers: { penalty: starters.slice(0, 3), freeKick: starters.slice(3, 6), corner: starters.slice(6, 9) } })
    assert.ok(session.world.clubs[club].takers, 'the user has takers before the sacking')
  }, LEFT_SEED)
  const left = s.world.clubs[oldClub]
  assert.equal(left.lineup, null, 'the club the user left holds no stored lineup')
  assert.equal('takers' in left, false, 'the club the user left holds no takers')

  const division = divisionOf(s.world, oldClub)
  const md = nextMatchday(s.world)
  assert.ok(md !== null, 'a next matchday is left')
  const expected = matchdayLineups(s, division).auto[oldClub]
  let played = false
  for (let n = 0; n < 50 && !played; n++) {
    const r = applyCommand(s, { type: 'play-matchday' })
    if (r.ok) { played = true; break }
    const bids = pendingDecisions(s).filter((d) => d.kind === 'negotiation-reply')
    assert.ok(bids.length > 0, `the next matchday is blocked by ${JSON.stringify(pendingDecisions(s))}`)
    for (const d of bids) ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
  }
  assert.ok(played, 'the next matchday is played')
  const fx = fixtureList(s.world, division).find((f) => f.matchday === md && (f.homeId === oldClub || f.awayId === oldClub))!
  const res = s.world.seasonState.divisions[division].results[fx.index]!
  const fielded = fx.homeId === oldClub ? res.lineups.home : res.lineups.away
  assert.deepEqual(fielded, expected, 'the club fields matchdayLineups\' auto-lineup')
  for (const id of [...fielded.starters, ...(fielded.bench ?? [])]) {
    const c = s.world.clones[id]
    assert.ok(c, `clone ${id} exists at kick-off`)
    assert.equal(c.clubId, oldClub, `clone ${id} belongs to the club at kick-off`)
  }
}

export function brd026(): void {
  const s = twoCareer()
  toMatchday1Two(s)
  const club = s.world.userClubId!
  let date = 0
  let sacked = false
  for (let n = 0; n < 200 && s.world.userClubId === club && s.world.phase.kind !== 'season-end'; n++) {
    assert.ok(settle(s), `decision at ${JSON.stringify(s.world.phase)}`)
    const p = s.world.phase
    if (p.kind === 'matchday') ok(s, { type: 'play-matchday' })
    else if (p.kind === 'cup-day') {
      for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
      const b = boardOf(s.world, club)!
      b.confidence = 0
      b.base = 0
      b.matches = WM282.protect
      // WM-282 weighs the last league results: his club's become defeats
      const d = divisionOf(s.world, club), results = s.world.seasonState.divisions[d].results
      for (const f of fixtureList(s.world, d)) {
        const r = results[f.index]
        if (r && (f.homeId === club || f.awayId === club)) results[f.index] = { ...r, homeGoals: f.homeId === club ? 0 : 1, awayGoals: f.homeId === club ? 1 : 0 }
      }
      date = p.date
      const events = ok(s, { type: 'play-cup-day' })
      if (events.some((e) => e.type === 'manager-sacked' && e.clubId === club && e.coachId === null)) { sacked = true; break }
    } else if (p.kind === 'summer-window' || p.kind === 'winter-window') ok(s, { type: 'advance-window-day' })
    else assert.fail(`unexpected phase ${JSON.stringify(p)}`)
  }
  assert.ok(sacked, 'the user is sacked at a cup day')
  assert.equal(s.world.userClubId, null, 'the user has no club')
  const rec = (s.world.history.sackings ?? []).filter((r) => r.coachId === null).at(-1)
  assert.ok(rec, 'history holds the user\'s sacking')
  assert.equal(rec.clubId, club)
  assert.equal(rec.season, s.world.season)
  assert.equal(rec.matchday, Math.min(date, 38))
  const view = runQuery(s, { type: 'cup-day-result', date } as never) as unknown as {
    kind: string; own: { homeId: number; awayId: number } | null; cups: { matches: { homeId: number; awayId: number }[] }[]
  }
  assert.equal(view.kind, 'cup-day-result')
  assert.ok(view.own !== null, 'the cup day\'s result gives his match at the club that sacked him')
  const own = view.own
  assert.ok(own.homeId === club || own.awayId === club, 'his cup match is at the club that sacked him')
  const matches = view.cups.flatMap((c) => c.matches).filter((m) => m.homeId === own.homeId && m.awayId === own.awayId)
  assert.equal(matches.length, 1, 'the cup date\'s cups list his match once')
}

/**
 * BRD-027: frees `target`'s manager by hand, the club not asking him back, and puts its popularity on the user's reputation
 * with every coach clone within 6 of that reputation already asked, free or at a club, so the user is its nearest candidate (WM-285)
 * even after a matchday's WM-104 step, which moves the club by 3 at most (0.8 × at most 3 points plus a rest below 1), and
 * whatever coach that matchday's boards sack.
 */
function emptyBenchForUser(world: World, target: ClubId): void {
  const coach = coachesOf(world).find((c) => c.clubId === target)!
  assert.ok(coach, `club ${target} has a coach clone to free`)
  coach.clubId = null
  const b = boardOf(world, target)!
  b.asked = [coach.id]
  b.askedUser = false
  b.sacked = []
  const rep = world.userManager!.reputation!
  world.clubs[target].popularity = rep
  const reach = 6   // twice the largest move of one matchday's step, so the user stays nearer than every coach not asked
  for (const c of coachesOf(world)) if (Math.abs((c.reputation ?? 0) - rep) <= reach && !b.asked.includes(c.id)) b.asked.push(c.id)
  const coachDist = Math.min(...coachesOf(world).filter((c) => c.clubId === null && !b.asked.includes(c.id)).map((c) => Math.abs((c.reputation ?? 0) - rep)))
  assert.ok(coachDist > reach, 'the user is the nearest candidate of the empty bench')
}

/**
 * BRD-027: at the opening the user holds WM-135's 3 drawn offers `ids`, beside the bench offers made before it or in the command
 * that opened it (`events`); none was made by the opening's first-day round, which asks him only while he holds no offer.
 */
function drawnAtOpening(world: World, events: readonly EngineEvent[], ids: number[], label: string): void {
  const offers = world.noClub?.offers ?? []
  assert.deepEqual(offers.filter((o) => o.bench !== true).map((o) => o.offerId), ids, `${label}: WM-135's 3 offers are drawn`)
  const made = events.flatMap((e) => (e.type === 'job-offer' && e.offerId >= 1_000_000 ? [e.offerId] : []))
  assert.deepEqual(offers.filter((o) => o.bench === true).map((o) => o.offerId), made, `${label}: the bench offers made stay open beside them`)
}

export function brd027(): void {
  // The winter window: the user sacked before matchday 1, every bench offer declined, a bench emptied after matchday 18 with the
  // user its nearest candidate; matchday 19's round asks him (WM-285) and the window opens with its draw beside that offer.
  const s = twoCareer()
  const old = s.world.userClubId!
  sack(s, old, null, [])
  toMatchday1(s)
  playMatchdays(s, 1, 18)
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 19 })
  assert.ok(settle(s), 'the bench offers before matchday 19 are declined')
  assert.equal(s.world.noClub!.offers.length, 0, 'no offer is open before matchday 19')
  const target = clubsOf(s.world).find((k) => k !== old && coachesOf(s.world).some((c) => c.clubId === k))!
  emptyBenchForUser(s.world, target)
  const events = playMatchday(s)
  assert.deepEqual(s.world.phase, { kind: 'winter-window', day: 1 })
  assert.ok(s.world.noClub!.offers.some((o) => o.bench === true && o.clubId === target), 'matchday 19\'s round offers him the empty bench')
  drawnAtOpening(s.world, events, [9, 10, 11], 'winter')
  const accept = copySession(s)
  ok(accept, { type: 'accept-offer', offerId: 10 })
  assert.equal(accept.world.noClub, undefined, 'accepting a drawn offer closes the bench offer too')

  // The summer window: the user sacked at the review, a bench emptied the same way after the rollover, the youth draft run to the
  // window; the draw comes first, so the first-day round asks the bench's coach clones and not him.
  const r = copySession(reviewedSeason().post)
  if (r.world.userClubId !== null) sack(r, r.world.userClubId, null, [])
  r.world.noClub!.offers = []
  rollover(r)
  const summerTarget = clubsOf(r.world).find((k) => coachesOf(r.world).some((c) => c.clubId === k))!
  emptyBenchForUser(r.world, summerTarget)
  const opened = startYouthDraft(r)
  assert.deepEqual(r.world.phase, { kind: 'summer-window', day: 1 })
  assert.equal(r.world.season, 2)
  drawnAtOpening(r.world, opened, [12, 13, 14], 'summer')
  const b = boardOf(r.world, summerTarget)!
  assert.equal(b.askedUser, false, 'summer: the first-day round does not ask him while he holds the drawn offers')
  const m = managerAt(r.world, summerTarget)
  assert.ok(m !== null ? m.id !== null && opened.some((e) => e.type === 'coach-appointed' && e.clubId === summerTarget) : b.asked.length > 1,
    'summer: the empty bench asks a coach clone')
}

// ---------- BRD-028…BRD-030 (boardKeepsUser) ----------

/** the next command of a walk, answering decisions as BRD-019 does; a squad-illegal summer deadline is the engine's own autopilot day. */
function keepCareerCommand(s: Session, label: string, forbidJobOffer: boolean): Command {
  const d = pendingDecisions(s)[0]
  if (d) {
    if (d.kind === 'negotiation-reply') return { type: 'walk-away', negotiationId: d.negotiationId }
    if (d.kind === 'job-offer') {
      assert.equal(forbidJobOffer, false, `${label}: a job-offer decision appeared`)
      return { type: 'decline-offer', offerId: d.offerId }
    }
    if (d.kind === 'lineup-invalid') return { type: 'auto-pick-lineup', rotation: true }
    if (d.kind === 'squad-short') return { type: 'auto-sign-emergency' }
    if (d.kind === 'sale-order') return { type: 'choose-forced-sale', cloneId: d.cloneIds[0] }
    if (d.kind === 'youth-pick') return { type: 'auto-draft-youth' }
    if (d.kind === 'draft-pick') return { type: 'auto-complete-draft' }
    if (d.kind === 'choose-coach') {
      const id = freeCoaches(s.world, s.pack)[0]
      assert.ok(id !== undefined, `${label}: a free coach to pick`)
      return { type: 'choose-coach', coachId: id }
    }
    if (d.kind === 'squad-illegal') return { type: 'advance-window-day', autopilot: 'start' }
    assert.fail(`${label}: unhandled decision ${JSON.stringify(d)}`)
  }
  const p = s.world.phase
  if (p.kind === 'draft') return { type: 'auto-complete-draft' }
  if (p.kind === 'matchday') return { type: 'play-matchday' }
  if (p.kind === 'cup-day') return { type: 'play-cup-day' }
  if (p.kind === 'summer-window' || p.kind === 'winter-window') return { type: 'advance-window-day' }
  if (p.kind === 'season-end' && p.stage.name === 'youth-draft') return { type: 'auto-draft-youth' }
  if (p.kind === 'season-end' && p.stage.name === 'summary') return { type: 'continue' }
  assert.fail(`${label}: unhandled phase ${JSON.stringify(p)}`)
}

export function brd028(): void {
  const club = fixturePack.league.clubIds[0]
  // brd-keep-1: the first n from 1 whose fixture career without the option has the board sack the user within 3 seasons (season 1, matchday 18).
  const seed = 'brd-keep-1'
  const make = (boardKeepsUser: boolean): Session => {
    const created = createCareer(fixturePack, { seed, userClubId: club, coach: testCoach(fixturePack), ...(boardKeepsUser ? { boardKeepsUser: true } : {}) })
    if ('error' in created) assert.fail(JSON.stringify(created))
    return created
  }
  const a = make(false), b = make(true)
  assert.equal(worldHash(a.world), worldHash(b.world), 'the two careers start identical')

  let aSacked = false
  for (let step = 0; step < 50_000 && !aSacked; step++) {
    const cmd = keepCareerCommand(a, 'A', false)
    const ra = applyCommand(a, cmd)
    assert.ok(ra.ok, `A: ${cmd.type} rejected: ${ra.ok ? '' : JSON.stringify(ra.rejection)}`)
    const rb = applyCommand(b, cmd)
    assert.ok(rb.ok, `B: ${cmd.type} rejected: ${rb.ok ? '' : JSON.stringify(rb.rejection)}`)
    aSacked = ra.events.some((e) => e.type === 'user-sacked')
    if (aSacked) {
      const userEvent = ra.events.find((e): e is Extract<EngineEvent, { type: 'user-sacked' }> => e.type === 'user-sacked')!
      assert.equal(userEvent.clubId, club, 'A: the user is sacked by his club')
      assert.ok(a.world.season >= 1 && a.world.season <= 3, `A: the sacking is in season 1, 2 or 3 (season ${a.world.season})`)
      const rec = (a.world.history.sackings ?? []).filter((r) => r.clubId === club && r.coachId === null).at(-1)
      assert.ok(rec, 'A: history holds the user\'s sacking record')
      assert.equal(rec.season, a.world.season)
      assert.equal(rec.matchday, userEvent.matchday ?? null)
      assert.equal(rb.events.some((e) => e.type === 'user-sacked'), false, 'B: no user-sacked at the command that sacks A')
      assert.equal(rb.events.some((e) => e.type === 'manager-sacked' && e.coachId === null), false, 'B: no manager-sacked with coachId null at the command that sacks A')
      const bBoard = boardOf(b.world, club)
      assert.ok(bBoard, 'B: the user\'s club still has its board')
      assert.equal(bBoard.confidence, rec.confidence, 'B: the user\'s board confidence is the confidence A\'s sacking record holds')
      break
    }
    assert.deepEqual(ra.events, rb.events, `events stay equal after ${cmd.type} at step ${step}`)
    assert.equal(worldHash(a.world), worldHash(b.world), `worldHash stays equal after ${cmd.type} at step ${step}`)
  }
  assert.ok(aSacked, 'A: the board sacks the user within 3 seasons')
  assert.equal(b.world.userClubId, club, 'B: the user still has his club after A\'s sacking command')

  const objectivesSeasons = new Set<number>()
  let summary3 = false
  for (let step = 0; step < 50_000; step++) {
    assert.equal(b.world.userClubId, club, `B: the user keeps club ${club} at step ${step}`)
    if (b.world.phase.kind === 'summer-window' && b.world.phase.day === 1 && (b.world.season === 2 || b.world.season === 3)) {
      const board = boardOf(b.world, club)
      assert.ok(board?.objectives, `B: the board has objectives on summer day 1 of season ${b.world.season}`)
      assert.equal(board.objectives.season, b.world.season, `B: objectives are of season ${b.world.season}`)
      objectivesSeasons.add(b.world.season)
    }
    if (b.world.phase.kind === 'season-end' && b.world.phase.stage.name === 'summary' && b.world.season === 3) {
      summary3 = true
      break
    }
    const cmd = keepCareerCommand(b, 'B', true)
    const rb = applyCommand(b, cmd)
    assert.ok(rb.ok, `B: ${cmd.type} rejected: ${rb.ok ? '' : JSON.stringify(rb.rejection)}`)
    for (const e of rb.events) {
      assert.notEqual(e.type, 'user-sacked', `B: no user-sacked event (${cmd.type})`)
      if (e.type === 'manager-sacked') assert.ok(e.coachId !== null, `B: no manager-sacked with coachId null (club ${e.clubId})`)
    }
    assert.equal(b.world.userClubId, club, `B: the user keeps club ${club} after ${cmd.type}`)
  }
  assert.ok(summary3, 'B: the career reaches season 3\'s summary')
  assert.ok(objectivesSeasons.has(2) && objectivesSeasons.has(3), 'B: the board took objectives in seasons 2 and 3')
  assert.equal((b.world.history.sackings ?? []).some((r) => r.clubId === club && r.coachId === null), false, 'B: history holds no user sacking of club 0')
  assert.equal(boardOf(b.world, club)?.review?.season, 3, 'B: the board is reviewed for season 3 at the summary')
}

/** BRD-029: the two-league career's season 1 hand-simulated to the pre-review state of enterSummary (reviewBoards is called after the pre-steps). */
function twoPreReview(): { pre: Session; user: ClubId } {
  const s = twoCareer()
  const { world } = s
  const user = world.userClubId!
  startSeason(s)
  const orders = new Map<number, ClubId[]>()
  const orderOf = (d: number): ClubId[] => {
    let o = orders.get(d)
    if (!o) {
      o = [...world.divisions[d].clubIds].sort((a, b) => (boardOf(world, b)?.objectives.strength ?? 0) - (boardOf(world, a)?.objectives.strength ?? 0) || a - b)
      orders.set(d, o)
    }
    return o
  }
  for (let md = 1; md <= 38; md++) {
    for (const k of clubsOf(world)) {
      const b = boardOf(world, k)
      if (b) { b.base = 255; b.confidence = 255 }
    }
    setMatchday(s, md, orderOf)
    boardsAfterMatchday(s, md)
  }
  world.phase = { kind: 'season-end', stage: { name: 'summary' } }
  assert.equal((world.history.sackings ?? []).length, 0, 'no in-season sackings in the review fixture')
  const pre = copySession(s)
  paySponsorBonuses(pre.world)
  payMerit(pre)
  trophyPopularity(pre.world)
  pre.world.history.seasons.push(recordSeason(pre))
  addSeasonRows(pre.world)
  seasonEndPopularity(pre.world)
  return { pre, user }
}

export function brd029(): void {
  // Part 1: in season, the user's board and one AI club's are at zero from matchday 10; the user stays, the AI manager is sacked.
  const s = twoCareer()
  s.boardKeepsUser = true
  toMatchday1(s)
  const user = s.world.userClubId!
  const division = divisionOf(s.world, user)
  const ai = clubsOf(s.world).find((k) => k !== user && s.world.divisions[division].clubIds.includes(k) && managerOfClub(s.world, k) !== null)
  assert.ok(ai !== undefined, 'an AI club of the user\'s division has a coach clone')
  let userSacked = false, worried = 0, aiSacked = 0
  for (let md = 1; md <= 38; md++) {
    for (let n = 0; n < 500 && !(s.world.phase.kind === 'matchday' && s.world.phase.next === md); n++) {
      assert.equal(s.world.phase.kind, 'winter-window', `unexpected phase before matchday ${md}: ${JSON.stringify(s.world.phase)}`)
      assert.ok(settle(s), `decision before matchday ${md}`)
      ok(s, { type: 'advance-window-day' })
    }
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: md }, `matchday ${md} is next`)
    if (md >= 10) {
      for (const k of [user, ai]) {
        const b = boardOf(s.world, k)
        if (b) { b.confidence = 0; b.base = 0 }
      }
    }
    assert.ok(settle(s), `decision before matchday ${md}`)
    for (const e of playMatchday(s)) {
      if (e.type === 'user-sacked') userSacked = true
      if (e.type === 'board-worried' && e.clubId === user) worried++
      if (e.type === 'manager-sacked' && e.clubId === ai && e.coachId !== null) aiSacked++
    }
  }
  assert.equal(userSacked, false, 'no user-sacked event in season 1 with the board keeping the user')
  assert.equal(s.world.userClubId, user, 'the user keeps his club through season 1')
  assert.equal(worried, 1, 'exactly one board-worried event for the user\'s club in season 1')
  assert.ok(aiSacked >= 1, `the AI club ${ai} sacks its manager at least once`)

  // Part 2: the season's review on two copies, the user's board at zero confidence with WM-282's protection reached.
  const { pre, user: reviewUser } = twoPreReview()
  const copy1 = copySession(pre), copy2 = copySession(pre)
  copy1.boardKeepsUser = true
  delete copy2.boardKeepsUser
  for (const copy of [copy1, copy2]) {
    const b = boardOf(copy.world, reviewUser)
    assert.ok(b, 'the user has a board at the review')
    b.confidence = 0
    b.matches = Math.max(b.matches, WM282.protect)
  }
  const events1 = reviewBoards(copy1)
  assert.equal(events1.some((e) => e.type === 'user-sacked'), false, 'copy 1: the review does not sack the user')
  assert.equal(events1.some((e) => e.type === 'manager-sacked' && e.clubId === reviewUser && e.coachId === null), false, 'copy 1: no user manager-sacked at the review')
  assert.equal(copy1.world.userClubId, reviewUser, 'copy 1: the user keeps his club')
  assert.equal(boardOf(copy1.world, reviewUser)?.review?.season, 1, 'copy 1: the review records the user\'s board for season 1')
  const events2 = reviewBoards(copy2)
  const sack2 = events2.find((e): e is Extract<EngineEvent, { type: 'user-sacked' }> => e.type === 'user-sacked')
  assert.ok(sack2, 'copy 2: the review sacks the user')
  assert.equal(sack2.matchday, null, 'copy 2: the review\'s user-sacked has matchday null')
}

function gameSourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...gameSourceFiles(p))
    else if (entry.isFile() && /\.tsx?$/.test(entry.name)) out.push(p)
  }
  return out
}

export function brd030(): void {
  const gameSrc = fileURLToPath(new URL('../../../game/src', import.meta.url))
  const files = gameSourceFiles(gameSrc)
  assert.ok(files.length > 0, 'game/src holds source files')
  for (const file of files) {
    assert.equal(readFileSync(file, 'utf8').includes('boardKeepsUser'), false, `${file} references boardKeepsUser`)
  }
  const s = createCareer(fixturePack, { seed: 'brd-save-option', userClubId: fixturePack.league.clubIds[0], coach: testCoach(fixturePack), boardKeepsUser: true }) as Session
  ok(s, { type: 'auto-complete-draft' })
  assert.equal(s.boardKeepsUser, true, 'createCareer keeps the option on the session')
  assert.equal(JSON.stringify(encodeWorld(s.world)).includes('boardKeepsUser'), false, 'the save never carries boardKeepsUser')
  assert.equal(s.boardKeepsUser, true, 'the session still carries the option after encoding the world')
}

// ---------- BRD-032…BRD-037: WM-280 history, rise and the title-close review ----------

export function brd032(): void {
  // WM-280: the blend with 0, 1 and 3 finishes
  const s = fixtureCareer('brd-032')
  const sets: number[][] = [[], [1], [1, 20, 20]]
  const seen = new Set<number>()
  for (const finishes of sets) {
    for (const k of clubsOf(s.world)) {
      const b = boardOf(s.world, k)!
      if (finishes.length === 0) delete b.finishes
      else b.finishes = [...finishes]
    }
    setObjectives(s)
    const ranks = ranksOf(s)
    for (const k of clubsOf(s.world)) {
      const want = blendedObjective(ranks.get(k)!, s.world.clubs[k].popularity, finishes)
      assert.equal(boardOf(s.world, k)!.objectives.league, want, `club ${k} with ${finishes.length} finishes`)
      seen.add(want)
    }
  }
  assert.ok(seen.size > 1, 'the finishes change some objective')
}

export function brd033(): void {
  // WM-280: a club that was 9th, 8th and then 1st is asked for the top 3, not the title
  const s = fixtureCareer('brd-033')
  const ranks = ranksOf(s)
  const k = clubsOf(s.world).find((c) => ranks.get(c)!.rank === 1)!
  const pMean = ranks.get(k)!.pMean
  s.world.clubs[k].popularity = Math.min(255, Math.round(pMean + 20))
  for (const c of clubsOf(s.world)) delete boardOf(s.world, c)!.finishes
  boardOf(s.world, k)!.finishes = [1, 8, 9]
  const r = ranksOf(s).get(k)!
  assert.equal(blendedObjective(r, s.world.clubs[k].popularity, [1, 8, 9]), 1, 'the blend asks for the top 3')
  setObjectives(s)
  assert.equal(boardOf(s.world, k)!.objectives.league, 1, '9th, 8th and 1st asks for the top 3')
  delete boardOf(s.world, k)!.finishes
  setObjectives(s)
  assert.equal(boardOf(s.world, k)!.objectives.league, 0, 'the same rank without finishes would ask for the title')
}

export function brd034(): void {
  // WM-280: an objective rises one level a season at most in the same tier; lowering has no limit
  const s = fixtureCareer('brd-034')
  const ranks = ranksOf(s)
  const k = clubsOf(s.world).find((c) => ranks.get(c)!.rank === 1)!
  s.world.clubs[k].popularity = Math.min(255, Math.round(ranks.get(k)!.pMean + 10))
  const r = ranksOf(s).get(k)!
  assert.equal(blendedObjective(r, s.world.clubs[k].popularity, [1, 1, 1]), 0, 'the raw objective is the title')
  s.world.season = 2
  const b = boardOf(s.world, k)!
  b.finishes = [1, 1, 1]
  b.objectives = { ...b.objectives, season: 1, league: 3 }
  setObjectives(s)
  assert.equal(boardOf(s.world, k)!.objectives.league, 2, 'from staying up it rises only to the top half')

  // lowering has no limit: from the title to staying up
  const ranks2 = ranksOf(s)
  const low = clubsOf(s.world).find((c) => blendedObjective(ranks2.get(c)!, s.world.clubs[c].popularity, [20, 20, 20]) === 3)!
  assert.ok(low !== undefined, 'a club with three last places asks for staying up')
  const lb = boardOf(s.world, low)!
  lb.finishes = [20, 20, 20]
  lb.objectives = { ...lb.objectives, season: 1, league: 0 }
  setObjectives(s)
  assert.equal(boardOf(s.world, low)!.objectives.league, 3, 'from the title it falls to staying up at once')
}

export function brd035(): void {
  // WM-280: a club that changed tier has no rise limit
  const s = fourCareer()
  const { world } = s
  world.season = 2
  const ranks = ranksOf(s)
  let k = clubsOf(world).find((c) => ranks.get(c)!.tier === 0 && blendedObjective(ranks.get(c)!, world.clubs[c].popularity, [1, 1, 1]) === 0)
  if (k === undefined) {
    k = clubsOf(world).find((c) => ranks.get(c)!.tier === 0)!
    world.clubs[k].popularity = Math.min(255, Math.round(ranks.get(k)!.pMean + 10))
  }
  const r = ranksOf(s).get(k)!
  assert.equal(blendedObjective(r, world.clubs[k].popularity, [1, 1, 1]), 0, 'the raw objective is the title')
  const primaCount = world.divisions[leagueDivisions(world, leagueOf(world, k))[0]].clubIds.length
  const prep = (previousRank: number): Session => {
    const c = copySession(s)
    const b = boardOf(c.world, k)!
    b.finishes = [1, 1, 1]
    b.objectives = { ...b.objectives, season: 1, league: 3 }
    c.world.rank[k] = previousRank
    setObjectives(c)
    return c
  }
  assert.equal(boardOf(prep(primaCount).world, k)!.objectives.league, 0, 'a club that changed tier has no rise limit')
  assert.equal(boardOf(prep(0).world, k)!.objectives.league, 2, 'the same tier rises only one level')
}

export function brd036(): void {
  // WM-280: an old save without finishes reads the last three history tables for the club
  const s = fixtureCareer('brd-036')
  s.world.season = 4
  const k = clubsOf(s.world)[5]
  const orderWith = (place: number): ClubId[] => {
    const others = clubsOf(s.world).filter((c) => c !== k)
    return [...others.slice(0, place - 1), k, ...others.slice(place - 1)]
  }
  s.world.history.seasons.push(
    historyRecord(1, orderWith(9)),
    historyRecord(2, orderWith(8), [orderWith(8)[0]]),
    historyRecord(3, orderWith(1), [k]),
  )
  for (const c of clubsOf(s.world)) delete boardOf(s.world, c)!.finishes
  const ranks = ranksOf(s)
  const want = blendedObjective(ranks.get(k)!, s.world.clubs[k].popularity, [1, 8, 9])
  setObjectives(s)
  assert.equal(boardOf(s.world, k)!.objectives.league, want, 'the history tables give the club its finishes latest first')
  assert.equal(boardOf(s.world, k)!.finishes, undefined, 'setObjectives does not write finishes')

  // WM-280: with champions, the table's division is the one whose champion is its first club; a Liga Secunda place adds the Liga Prima's clubs
  const f = fourCareer()
  const { world } = f
  world.season = 2
  const sec = clubsOf(world).find((c) => divisionTier(world, divisionOf(world, c)) === 1)!
  const d = divisionOf(world, sec)
  const primaDiv = leagueDivisions(world, leagueOf(world, sec))[0]
  const primaClubs = world.divisions[primaDiv].clubIds.length
  const secOrder = [...world.divisions[d].clubIds]
  const place = 5
  const rest = secOrder.filter((c) => c !== sec)
  const secTable = [...rest.slice(0, place - 1), sec, ...rest.slice(place - 1)]
  const champions = world.divisions.map((v, x) => (x === d ? secTable[0] : v.clubIds[0]))
  for (const c of clubsOf(world)) delete boardOf(world, c)!.finishes
  const sb = boardOf(world, sec)!
  sb.objectives = { ...sb.objectives, season: 1, league: 0 }   // no rise clamp
  world.history.seasons = [historyRecord(1, secTable, champions)]
  const ranks2 = ranksOf(f)
  const want2 = blendedObjective(ranks2.get(sec)!, world.clubs[sec].popularity, [primaClubs + place])
  setObjectives(f)
  assert.equal(boardOf(world, sec)!.objectives.league, want2, 'a Liga Secunda finish reads minus the Liga Prima clubs')
}

export function brd037(): void {
  // WM-283: a miss of 1 against the title costs -8; other misses stay -25
  assert.equal(reviewDelta(1, null, 0, 0), -8)
  assert.equal(reviewDelta(1, 'met', 0, 0), -3)
  assert.equal(reviewDelta(1, 'missed', 1, 0), -28)
  assert.equal(reviewDelta(1, null, 0, 1), -25)
  assert.equal(reviewDelta(1, null, 0, 2), -25)
  assert.equal(reviewDelta(2, null, 0, 0), -50)

  const s = fixtureCareer('brd-037')
  const { world } = s
  const k = clubsOf(world)[0]
  const other = clubsOf(world)[1]
  // order: k 2nd (reached 1), other 4th (reached 2)
  const order = clubsOf(world).filter((c) => c !== k && c !== other)
  order.splice(1, 0, k)
  order.splice(3, 0, other)
  for (const f of fixtureList(world, 0)) {
    const hi = order.indexOf(f.homeId), ai = order.indexOf(f.awayId)
    const homeWins = hi < ai
    world.seasonState.divisions[0].results[f.index] = resultOf(f.index, homeWins ? 1 : 0, homeWins ? 0 : 1)
  }
  for (const [c, objective] of [[k, 0], [other, 1]] as const) {
    const b = boardOf(world, c)!
    b.objectives = { ...b.objectives, league: objective, cup: null }
    b.confidence = 100
    b.base = 100
    world.clubs[c].finance.budgetK = 1_000_000_000
    for (const clone of Object.values(world.clones)) if (clone.clubId === c && clone.contract) clone.contract.wageK = 1
  }
  assert.equal(standings(world, Infinity, 0)[1].clubId, k, 'k finishes 2nd')
  assert.equal(standings(world, Infinity, 0)[3].clubId, other, 'other finishes 4th')
  reviewBoards(s)
  assert.equal(boardOf(world, k)!.review?.delta, -8, 'a title missed by one place costs -8')
  assert.equal(boardOf(world, k)!.review?.confidence, 92)
  assert.equal(boardOf(world, other)!.review?.delta, -25, 'a top-3 objective missed by one place costs -25')
  assert.equal(boardOf(world, other)!.review?.confidence, 75)
}

export function brd039(): void {
  // WM-283: the trophies won add their points, and a continental cup makes a club safe unless it was relegated
  const base = fixtureCareer('brd-039')
  const { world } = base
  const clubs = clubsOf(world)
  const drawOf = (c: ClubId): number => stream(world.seed, 'board-review', world.season, c).next()
  const k = clubs.filter((c) => managerAt(world, c) !== null).sort((a, b) => drawOf(a) - drawOf(b))[0]!
  assert.ok(drawOf(k) < 0.5, 'the chosen club has a board-review draw below 0.5')
  const orderWith = (club: ClubId, place: number): ClubId[] => {
    const rest = clubs.filter((c) => c !== club)
    rest.splice(place - 1, 0, club)
    return rest
  }
  const craft = (opts: { place: number; objective: 0 | 1 | 2 | 3; confidence: number; trophies: CupId[]; relegated?: boolean }): Session => {
    const s = copySession(base)
    const w = s.world
    const order = orderWith(k, opts.place)
    for (const f of fixtureList(w, 0)) {
      const hi = order.indexOf(f.homeId), ai = order.indexOf(f.awayId)
      const homeWins = hi < ai
      w.seasonState.divisions[0].results[f.index] = resultOf(f.index, homeWins ? 1 : 0, homeWins ? 0 : 1)
    }
    const b = boardOf(w, k)!
    b.objectives = { ...b.objectives, league: opts.objective, cup: null }
    b.confidence = opts.confidence
    b.base = opts.confidence
    b.matches = WM282.protect
    b.sacked = []
    w.clubs[k].finance.budgetK = 1_000_000_000
    for (const clone of Object.values(w.clones)) if (clone.clubId === k && clone.contract) clone.contract.wageK = 1
    w.history.seasons = [{ ...historyRecord(w.season, order, [order[0]]), cups: opts.trophies.map((cup) => ({ cup, winnerId: k })) }]
    if (opts.relegated) {
      // a second division of the same clubs makes the world one with a Liga Secunda, so a bottom finish is relegation
      w.divisions.push({ clubIds: [...w.divisions[0].clubIds] })
      w.seasonState.divisions.push(structuredClone(w.seasonState.divisions[0]))
    }
    return s
  }
  const victorum: CupId = { kind: 'continental', cup: 0 }
  const leagueCup: CupId = { kind: 'league', league: 0 }

  const none = craft({ place: 2, objective: 0, confidence: 100, trophies: [] })
  const won = craft({ place: 2, objective: 0, confidence: 100, trophies: [victorum] })
  reviewBoards(none)
  reviewBoards(won)
  const dNone = boardOf(none.world, k)!.review!.delta
  const dWon = boardOf(won.world, k)!.review!.delta
  assert.equal(dNone, -8, 'a title missed by one place with no trophy costs -8')
  assert.equal(dWon, 42, 'the Calix Victorum adds 50')
  assert.equal(dWon - dNone, 50, 'the first continental cup adds 50')
  assert.deepEqual(boardOf(won.world, k)!.review!.trophies, [victorum])
  assert.equal(boardOf(none.world, k)!.review!.trophies, undefined, 'no trophies key when none won')
  assert.deepEqual(trophiesOf(won.world, k), [victorum])
  assert.deepEqual(trophiesOf(none.world, k), [])

  // a continental cup winner at confidence 0 is never sacked
  const safe = craft({ place: 2, objective: 0, confidence: 0, trophies: [victorum] })
  const safeEvents = reviewBoards(safe)
  assert.equal(safeEvents.some((e) => e.type === 'manager-sacked' && e.clubId === k), false, 'a continental cup winner is not sacked')
  assert.equal((safe.world.history.sackings ?? []).some((r) => r.clubId === k), false)
  assert.equal(boardOf(safe.world, k)!.review?.confidence, 42)

  // relegated: the continental cup does not make him safe, and he is judged as before
  const down = craft({ place: 20, objective: 2, confidence: 0, trophies: [victorum], relegated: true })
  assert.equal(hasSecunda(down.world), true)
  const downEvents = reviewBoards(down)
  assert.equal(boardOf(down.world, k)!.review?.delta, 0, 'a miss of 2 costs 50 and the Calix Victorum adds 50')
  assert.ok(downEvents.some((e) => e.type === 'manager-sacked' && e.clubId === k), 'a relegated continental cup winner is judged as before')
  assert.ok((down.world.history.sackings ?? []).find((r) => r.clubId === k)?.reasons.some((r) => r.kind === 'relegated'), 'the sacking names relegation')

  // the league cup adds 15 and does not make him safe
  const cup = craft({ place: 2, objective: 0, confidence: 0, trophies: [leagueCup] })
  const cupEvents = reviewBoards(cup)
  assert.equal(boardOf(cup.world, k)!.review?.delta, 7, 'the league cup adds 15 to the title miss')
  assert.equal(boardOf(cup.world, k)!.review!.delta - dNone, 15)
  assert.ok(cupEvents.some((e) => e.type === 'manager-sacked' && e.clubId === k), 'the league cup does not make him safe')
}

export const boardRows = { brd001, brd002, brd003, brd004, brd005, brd006, brd007, brd008, brd009, brd010, brd011, brd012, brd013, brd014, brd015, brd016, brd017, brd018, brd019, brd020, brd022, brd023, brd024, brd025, brd026, brd027, brd028, brd029, brd030, brd031, brd032, brd033, brd034, brd035, brd036, brd037, brd038, brd039 }
