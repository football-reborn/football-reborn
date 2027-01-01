// WM-280…WM-286: the boards' objectives and confidence, sackings, season reviews and manager reputations.
import { starMidpoint } from '@football-reborn/contract'

import { benchRound } from './bench.ts'
import { clubIdsOf } from './club-index.ts'
import { managersOf } from './coach.ts'
import { WM280, WM281, WM282, WM283, WM284, WM285, WM286 } from './constants.ts'
import { cupStage } from './cups.ts'
import type { EngineEvent } from './events.ts'
import { divisionOf, divisionTier, fixtureList, hasSecunda, leagueDivisions, leagueOf } from './fixtures.ts'
import { finalTables, ticketForm, wageRoomK } from './finance.ts'
import type { ClubId, DnaId } from './ids.ts'
import { openingLineups } from './lineup.ts'
import { clamp, pow } from './math.ts'
import { resultOdds } from './odds.ts'
import { sackUser } from './offers.ts'
import type { PackIndex } from './pack-index.ts'
import { stream } from './rng.ts'
import { standings } from './standings.ts'
import { clubStrength, teamPhases } from './strength.ts'
import type {
  Board, BoardObjectives, BoardReview, BoardTerms, CoachClone, CupId, CupObjective, LevelReached, ObjectiveLevel, SackReason, SackingRecord, Session, World,
} from './types.ts'

const round = Math.round
const noTerms = (): BoardTerms => ({ results: 0, place: 0, fans: 0, money: 0 })

/** WM-284: a coach's starting reputation, the midpoint of his legend's stars, or of 0.5 stars when the pack lacks him. */
export function startReputation(pack: PackIndex, dnaId: DnaId): number {
  return starMidpoint(pack.coachByPerson.get(dnaId)?.stars ?? 0.5)
}

/** WM-280: a club's board, or null before the first objectives day. */
export const boardOf = (world: World, clubId: ClubId): Board | null => world.boards?.[clubId] ?? null

/** WM-280, §3: the user's manager at his club, the coach clone whose club it is, or null for an empty bench. */
export function clubManager(world: World, clubId: ClubId): CoachClone | 'user' | null {
  if (world.userClubId === clubId) return world.userManager ? 'user' : null
  return Object.values(world.coaches ?? {}).find((c) => c.clubId === clubId) ?? null
}

/** WM-284: the reputation of the club's manager, or null for an empty bench. */
export function managerReputation(world: World, clubId: ClubId): number | null {
  if (world.userClubId === clubId) return world.userManager ? (world.userManager.reputation ?? 0) : null
  const c = Object.values(world.coaches ?? {}).find((x) => x.clubId === clubId)
  return c ? (c.reputation ?? 0) : null
}

/**
 * WM-27's expected points of a match, home side first: λh = 1.40 × exp(1.5d), λa = 1.12 × exp(−1.5d), the shared count
 * WM-27.shared × min(λh, λa), Poisson to 12 goals and normalised; [3 × p(home win) + p(draw), 3 × p(away win) + p(draw)].
 */
export function expectedPoints(homeMilli: number, awayMilli: number): [number, number] {
  const p = resultOdds((homeMilli - awayMilli) / 1000, 0, WM281.slope)
  return [3 * p[0] + p[1], 3 * p[2] + p[1]]
}

/** WM-280: the league objective from the expected place, popularity and the division's mean popularity. */
export function leagueObjective(expectedPlace: number, popularity: number, meanPopularity: number, clubs: number): ObjectiveLevel {
  const d = expectedPlace - (popularity - meanPopularity) / WM280.popularityPerPlace
  return d < WM280.title ? 0 : d < WM280.top3 ? 1 : d < clubs / 2 + 0.5 ? 2 : 3
}

/** WM-280: the league cup objective from the club's place in its league and the league's mean popularity. */
export function cupObjective(q: number, popularity: number, meanPopularity: number): CupObjective | null {
  const d = q - (popularity - meanPopularity) / WM280.popularityPerPlace
  return d < WM280.cupSemi ? 'semi-final' : d < WM280.cupQuarter ? 'quarter-final' : null
}

/** WM-280: the place a league objective asks for. */
export function objectivePlace(level: ObjectiveLevel, clubs: number): number {
  return [1, 3, clubs / 2, clubs - 3][level]!
}

/** WM-283: the level a final place reaches; 4 is below every objective. */
export function levelReached(place: number, clubs: number): LevelReached {
  return place === 1 ? 0 : place <= 3 ? 1 : place <= clubs / 2 ? 2 : place <= clubs - 3 ? 3 : 4
}

/** WM-282: the confidence below which a board may sack its manager. */
export function sackThreshold(reputation: number, popularity: number): number {
  return clamp(WM282.threshold - round((reputation - popularity) / WM282.patience), WM282.low, WM282.high)
}

/** WM-282: the chance of a mid-season sacking at confidence `confidence` against threshold `threshold`. */
export function sackChance(confidence: number, threshold: number): number {
  return confidence < threshold ? WM282.peak * pow((threshold - confidence) / threshold, 2) : 0
}

/** WM-282: the share of the sacking chance the club's last league results leave, `recent` their points, the last one last. */
export function recentShare(recent: readonly number[]): number {
  if (recent.at(-1) === 3) return 0
  return Math.max(0, 1 - recent.reduce((t, p) => t + p, 0) / WM282.safePoints)
}

/** the points of `k`'s last WM282.recent league matches up to `matchday`, the last one last. */
function recentPoints(world: World, d: number, k: ClubId, matchday: number): number[] {
  const results = world.seasonState.divisions[d].results
  return fixtureList(world, d).filter((f) => f.matchday <= matchday && results[f.index] && (f.homeId === k || f.awayId === k))
    .sort((a, b) => a.matchday - b.matchday).slice(-WM282.recent).map((f) => {
      const r = results[f.index]!, own = f.homeId === k ? r.homeGoals : r.awayGoals, opp = f.homeId === k ? r.awayGoals : r.homeGoals
      return own > opp ? 3 : own === opp ? 1 : 0
    })
}

/** WM-283: the cups of this season's record won by the club, in the record's order; empty when the last record is not this season's. */
export function trophiesOf(world: World, clubId: ClubId): CupId[] {
  const rec = world.history.seasons.at(-1)
  if (!rec || rec.season !== world.season) return []
  return (rec.cups ?? []).filter((c) => c.winnerId === clubId).map((c) => c.cup)
}

/** WM-283: the confidence change at the season review; a miss of 1 against the title costs only `titleClose`, and each trophy won adds its points. */
export function reviewDelta(miss: number, cup: 'met' | 'missed' | null, moneyMissed: 0 | 1 | 2, objective: ObjectiveLevel, trophies: readonly CupId[] = []): number {
  let d = miss === 0 ? WM283.met
    : miss < 0 ? WM283.met + WM283.beaten * -miss
    : objective === 0 && miss === 1 ? WM283.titleClose
    : -WM283.missed * miss
  if (cup === 'met') d += WM283.cupMet
  else if (cup === 'missed') d -= WM283.cupMissed
  for (const t of trophies) d += t.kind === 'league' ? WM283.trophy.league : t.cup === 0 ? WM283.trophy.victorum : WM283.trophy.bellatorum
  return d - WM283.money * moneyMissed
}

/** WM-283: the chance of a season-review sacking after confidence `confidence` against threshold `threshold`; 0 when `safe`. */
export function reviewChance(confidence: number, threshold: number, miss: number, relegatedAgainstTopHalf: boolean, safe = false): number {
  if (safe) return 0
  const floor = relegatedAgainstTopHalf ? WM283.relegated : miss >= 3 ? WM283.missThree : miss === 2 ? WM283.missTwo : 0
  return Math.min(WM283.cap, Math.max(floor, confidence < threshold ? WM283.peak * (threshold - confidence) / threshold : 0))
}

/** WM-285: the chance a free coach accepts a bench at a club of popularity `popularity`. */
export function benchAcceptChance(reputation: number, popularity: number): number {
  return clamp(WM285.accept - WM285.perPoint * Math.max(0, reputation - popularity), WM285.floor, WM285.accept)
}

/** WM-280: a club's final place in its league: its division place, plus the Liga Prima's clubs for a Liga Secunda club. */
function leaguePlace(world: World, tables: readonly (readonly ClubId[])[], clubId: ClubId): number {
  const d = divisionOf(world, clubId)
  const place = tables[d].indexOf(clubId) + 1
  if (divisionTier(world, d) === 0) return place
  const prima = leagueDivisions(world, leagueOf(world, clubId))[0]
  return world.divisions[prima].clubIds.length + place
}

/**
 * WM-280: the finishes an old save's boards lack, read from the last `seasons` history tables for `clubId`: a table is the
 * user's division's, whose division is the one whose `champions` entry is its first club (tier 0 without `champions`), and a
 * Liga Secunda place counts the Liga Prima's clubs plus the place. Latest first.
 */
function historyFinishes(world: World, clubId: ClubId): number[] {
  const out: number[] = []
  for (const rec of world.history.seasons.slice(-WM280.seasons).reverse()) {
    if (!rec.table.length) continue
    const idx = rec.table.findIndex((r) => r.clubId === clubId)
    if (idx < 0) continue
    const d = rec.champions ? rec.champions.findIndex((c) => c === rec.table[0].clubId) : -1
    const tier = d >= 0 ? divisionTier(world, d) : 0
    out.push(tier === 1 ? world.divisions[d - 1].clubIds.length + idx + 1 : idx + 1)
  }
  return out
}

/** WM-280: set every club's objectives as the summer window opens and start its board at the season's base confidence. */
export function setObjectives(session: Session): void {
  const { world, derived } = session
  const managers = managersOf(world, session.pack)
  const strength = new Map<ClubId, number>()
  world.divisions.forEach((v, d) => {
    const { lineups, means } = openingLineups(world, derived, v.clubIds, d, managers)
    for (const k of v.clubIds) strength.set(k, clubStrength(teamPhases(world, derived, lineups[k]), means))
  })
  const objectives = new Map<ClubId, BoardObjectives>()
  world.divisions.forEach((v, d) => {
    const clubs = v.clubIds.length
    const ranked = [...v.clubIds].sort((a, b) => strength.get(b)! - strength.get(a)! || a - b)
    const pMean = v.clubIds.reduce((t, k) => t + world.clubs[k].popularity, 0) / clubs
    const tier = divisionTier(world, d)
    ranked.forEach((k, i) => {
      const existing = world.boards?.[k]
      const finishes = existing?.finishes ?? historyFinishes(world, k)
      // WM-280: a finish reads in the present division; a Liga Secunda place counts from the Liga Prima's clubs
      const primaClubs = tier === 1 ? world.divisions[leagueDivisions(world, leagueOf(world, k))[0]].clubIds.length : 0
      const read = tier === 1 ? finishes.map((p) => Math.max(1, p - primaClubs)) : finishes
      const expected = read.length ? WM280.past * (read.reduce((t, p) => t + p, 0) / read.length) + (1 - WM280.past) * (i + 1) : i + 1
      let league = leagueObjective(expected, world.clubs[k].popularity, pMean, clubs)
      // WM-280: a club staying in the same tier rises at most one level a season; lowering has no limit
      if (existing?.objectives.season === world.season - 1) {
        const primaCount = world.divisions[leagueDivisions(world, leagueOf(world, k))[0]].clubIds.length
        const previousTier = hasSecunda(world) && world.rank[k] >= primaCount ? 1 : 0
        if (previousTier === tier) league = Math.max(league, existing.objectives.league - 1) as ObjectiveLevel
      }
      let cup: CupObjective | null = null
      if (world.leagues.length > 1) {
        const l = leagueOf(world, k)
        const order = leagueDivisions(world, l).flatMap((dd) => [...world.divisions[dd].clubIds].sort((a, b) => strength.get(b)! - strength.get(a)! || a - b))
        const q = order.indexOf(k) + 1
        const leagueClubs = world.leagues[l].clubIds
        const lpMean = leagueClubs.reduce((t, x) => t + world.clubs[x].popularity, 0) / leagueClubs.length
        cup = cupObjective(q, world.clubs[k].popularity, lpMean)
      }
      objectives.set(k, { season: world.season, league, cup, strength: round(strength.get(k)! * 1000) })
    })
  })
  world.boards ??= {}
  const current = new Set(world.divisions.flatMap((v) => v.clubIds))
  for (const key of Object.keys(world.boards)) if (!current.has(Number(key) as ClubId)) delete world.boards[Number(key) as ClubId]
  for (const [k, objectivesOfClub] of objectives) {
    const existing = world.boards[k]
    const base = existing && existing.review?.season === world.season - 1 && clubManager(world, k) !== null
      ? round(WM281.carry * existing.confidence + WM281.carry * WM281.start)
      : WM281.start
    const sacked = (existing?.sacked ?? []).filter((x) => x.season >= world.season - 1)
    if (existing) {
      existing.objectives = objectivesOfClub
      existing.base = base
      existing.confidence = base
      existing.form = 0
      existing.terms = noTerms()
      existing.sacked = sacked
    } else {
      world.boards[k] = {
        objectives: objectivesOfClub, confidence: base, base, form: 0, terms: noTerms(), matches: 0, sacked, asked: [], askedUser: false,
      }
    }
  }
}

/** WM-281, WM-285: a manager arrives at a club: his board starts at confidence 160 with a fresh spell. */
export function arrive(world: World, clubId: ClubId): void {
  const b = boardOf(world, clubId)
  if (!b) return
  b.confidence = WM281.start
  b.base = WM281.start
  b.form = 0
  b.terms = noTerms()
  b.matches = 0
  b.asked = []
  b.askedUser = false
}

/** WM-282, WM-286: the reasons a sacking names, each negative term most negative first, ties in the terms' order. */
function termReasons(terms: BoardTerms): SackReason[] {
  const order: (keyof BoardTerms)[] = ['results', 'place', 'fans', 'money']
  return order.map((kind, i) => ({ kind, points: terms[kind], order: i }))
    .filter((x) => x.points < 0)
    .sort((a, b) => a.points - b.points || a.order - b.order)
    .map(({ kind, points }) => ({ kind, points }))
}

/** WM-281, WM-282, WM-285: after a league matchday, update every managed board, sack by WM-282 and fill empty benches. */
export function boardsAfterMatchday(session: Session, matchday: number): EngineEvent[] {
  const { world } = session
  const events: EngineEvent[] = []
  const boards = world.boards
  if (!boards) return events
  world.divisions.forEach((division, d) => {
    const clubs = division.clubIds.length
    const fixtures = fixtureList(world, d).filter((f) => f.matchday === matchday)
    const played = fixtures.flatMap((f) => [f.homeId, f.awayId]).sort((a, b) => a - b)
    const updated: ClubId[] = []
    const table = standings(world, matchday, d)   // one table a division; no board's update changes it
    for (const k of played) {
      const b = boardOf(world, k)
      if (!b || clubManager(world, k) === null) continue
      const fx = fixtures.find((f) => f.homeId === k || f.awayId === k)
      if (!fx) continue
      const res = world.seasonState.divisions[d].results[fx.index]
      if (!res) continue
      const home = fx.homeId === k
      const own = home ? res.homeGoals : res.awayGoals
      const opp = home ? res.awayGoals : res.homeGoals
      const points = own > opp ? 3 : own === opp ? 1 : 0
      const oppBoard = boardOf(world, home ? fx.awayId : fx.homeId)
      const ownS = b.objectives.strength, oppS = oppBoard?.objectives.strength ?? 0
      const xp = home ? expectedPoints(ownS, oppS)[0] : expectedPoints(oppS, ownS)[1]   // WM-27's odds, the home side's strength first
      const form = round(WM281.formDecay * b.form + 100 * (points - xp))
      const results = round(WM281.results * form / 100)
      const row = table.find((r) => r.clubId === k)
      const place = table.findIndex((r) => r.clubId === k) + 1
      const g = place - objectivePlace(b.objectives.league, clubs)
      const w = (row?.played ?? 0) / (2 * (clubs - 1))
      const placeTerm = round(w * (-WM281.placeBelow * Math.max(0, g) + WM281.placeAbove * Math.min(WM281.placeAboveCap, Math.max(0, -g))))
      const pMean = division.clubIds.reduce((t, x) => t + world.clubs[x].popularity, 0) / clubs
      const fans = round(WM281.fans * (ticketForm(world.clubs[k].finance) - 1) * world.clubs[k].popularity / pMean)
      const money = (world.clubs[k].finance.budgetK < 0 ? -WM281.budget : 0) + (wageRoomK(world, k) < 0 ? -WM281.wages : 0)
      const terms: BoardTerms = { results, place: placeTerm, fans, money }
      b.form = form
      b.matches += 1
      b.terms = terms
      b.confidence = clamp(b.base + terms.results + terms.place + terms.fans + terms.money, 0, 255)
      updated.push(k)
      if (k === world.userClubId && b.worried !== world.season && b.confidence < sackThreshold(managerReputation(world, k) ?? 0, world.clubs[k].popularity) + WM286.worried) {
        b.worried = world.season
        events.push({ type: 'board-worried', clubId: k })
      }
    }
    if (matchday >= 2 * (clubs - 1)) return
    for (const k of updated) {
      const b = boardOf(world, k)!
      if (b.matches < WM282.protect) continue
      if (k === world.userClubId && session.boardKeepsUser) continue   // a test career whose board keeps the user
      const threshold = sackThreshold(managerReputation(world, k) ?? 0, world.clubs[k].popularity)
      const draw = stream(world.seed, 'board-sack', world.season, matchday, k).next()
      if (draw < sackChance(b.confidence, threshold) * recentShare(recentPoints(world, d, k, matchday))) events.push(...sack(session, k, matchday, termReasons(b.terms)))
    }
  })
  events.push(...benchRound(session, 'm' + matchday, { user: true }))
  return events
}

/** WM-282, WM-286: sack a club's manager, record it and reset the board's spell. */
export function sack(session: Session, clubId: ClubId, matchday: number | null, reasons: SackReason[]): EngineEvent[] {
  const { world } = session
  const d = divisionOf(world, clubId)
  const table = standings(world, matchday ?? Infinity, d)
  const place = table.findIndex((r) => r.clubId === clubId) + 1
  const manager = clubManager(world, clubId)
  const coachId = manager === 'user' ? null : manager?.id ?? null
  const b = boardOf(world, clubId)
  const record: SackingRecord = {
    season: world.season, matchday, clubId, coachId, confidence: b?.confidence ?? 0, place, matches: b?.matches ?? 0, reasons,
  }
  ;(world.history.sackings ??= []).push(record)
  if (b) {
    b.sacked.push({ coachId, season: world.season })
    b.asked = []
    b.askedUser = false
    b.matches = 0
  }
  const events: EngineEvent[] = []
  if (manager === 'user') {
    // WM-282, WM-283, WM-173, WM-194: the club he leaves drops the user's stored lineup, takers and captain places, so its AI manager plays its own
    world.clubs[clubId].lineup = null
    delete world.clubs[clubId].takers
    delete world.clubs[clubId].captainPlaces
    events.push({ type: 'manager-sacked', clubId, coachId: null, matchday, reasons })
    events.push(sackUser(world, leagueOf(world, clubId), { clubId, matchday, reasons }))
  } else if (manager) {
    manager.clubId = null
    events.push({ type: 'manager-sacked', clubId, coachId: manager.id, matchday, reasons })
  }
  return events
}

/** WM-283: whether the club met its league cup objective; null when the board set none. */
export function cupObjectiveMet(world: World, clubId: ClubId): 'met' | 'missed' | null {
  const objective = boardOf(world, clubId)?.objectives.cup
  if (!objective) return null
  const rank = (stage: string): number => (stage === 'quarter-final' ? 0 : stage === 'semi-final' ? 1 : stage === 'final' ? 2 : -1)
  const league = leagueOf(world, clubId)
  const st = (world.seasonState.cups ?? []).find((x) => x.cup.kind === 'league' && x.cup.league === league)
  const need = rank(objective)
  const met = !!st && st.rounds.some((r) => r.ties.some((t) =>
    t.result !== null && (t.homeId === clubId || t.awayId === clubId) && rank(cupStage(st.cup, r.date)) >= need))
  return met ? 'met' : 'missed'
}

/** WM-283, WM-284: review every club at the season's end, sack by WM-283 and move every manager's reputation by WM-284. */
export function reviewBoards(session: Session): EngineEvent[] {
  const { world } = session
  const events: EngineEvent[] = []
  if (!world.boards) return events
  const tables = finalTables(world)
  const clubs = clubIdsOf(world)
  // WM-280: every club's league finish, latest first, kept to `WM280.seasons`, with or without a manager
  for (const k of clubs) {
    const b = boardOf(world, k)
    if (!b) continue
    b.finishes = [leaguePlace(world, tables, k), ...(b.finishes ?? [])].slice(0, WM280.seasons)
  }
  for (const k of clubs) {
    const b = boardOf(world, k)
    if (!b || clubManager(world, k) === null) continue
    const d = divisionOf(world, k)
    const division = world.divisions[d]
    const n = division.clubIds.length
    const place = tables[d].indexOf(k) + 1
    if (hasSecunda(world) && divisionTier(world, d) === 1 && place > n - 3) continue
    const reached = levelReached(place, n)
    const miss = reached - b.objectives.league
    const cup = cupObjectiveMet(world, k)
    const budgetNeg = world.clubs[k].finance.budgetK < 0
    const wageNeg = wageRoomK(world, k) < 0
    const moneyMissed = (budgetNeg ? 1 : 0) + (wageNeg ? 1 : 0) as 0 | 1 | 2
    const objective = b.objectives.league
    const trophies = trophiesOf(world, k)
    const delta = reviewDelta(miss, cup, moneyMissed, objective, trophies)
    const confidence = clamp(b.confidence + delta, 0, 255)
    b.confidence = confidence
    b.review = { season: world.season, reached, delta, objective, confidence, ...(trophies.length ? { trophies } : {}) } satisfies BoardReview
    const threshold = sackThreshold(managerReputation(world, k) ?? 0, world.clubs[k].popularity)
    const relegated = hasSecunda(world) && divisionTier(world, d) === 0 && place > n - 3
    const relegatedAgainstTopHalf = relegated && b.objectives.league <= 2
    const safe = !relegated && trophies.some((t) => t.kind === 'continental')
    const chance = reviewChance(confidence, threshold, miss, relegatedAgainstTopHalf, safe)
    const draw = stream(world.seed, 'board-review', world.season, k).next()
    const keeps = k === world.userClubId && session.boardKeepsUser === true   // a test career whose board keeps the user
    if (b.matches >= WM282.protect && draw < chance && !keeps) {
      const reasons: SackReason[] = []
      if (miss > 0) reasons.push({ kind: 'league-objective', objective: b.objectives.league, reached })
      if (relegated) reasons.push({ kind: 'relegated' })
      if (b.objectives.cup && cup === 'missed') reasons.push({ kind: 'cup-objective', objective: b.objectives.cup })
      if (budgetNeg) reasons.push({ kind: 'budget' })
      if (wageNeg) reasons.push({ kind: 'wages' })
      events.push(...sack(session, k, null, reasons))
    }
  }
  updateReputations(session)
  return events
}

/**
 * WM-284: move every coach clone's and the user's manager's reputation at the season's end. A league result and a cup count for
 * the manager in charge as the season ended, the club of his WM-238 season row of this season, so one sacked at the review keeps
 * them.
 */
export function updateReputations(session: Session): void {
  const { world, pack } = session
  const clubAtEnd = (rows: readonly { season: number; clubId: ClubId | null }[]): ClubId | null => {
    const row = rows.at(-1)
    return row && row.season === world.season ? row.clubId : null
  }
  const tables = finalTables(world)
  const cupWinners = world.history.seasons.at(-1)?.cups ?? []
  const sackings = world.history.sackings ?? []
  const move = (id: number | null, dnaId: DnaId, current: number, clubId: ClubId | null): number => {
    let rep = current
    if (clubId !== null && clubId in world.clubs) {
      const d = world.divisions.findIndex((v) => v.clubIds.includes(clubId))
      if (d >= 0) {
        const n = world.divisions[d].clubIds.length
        const place = tables[d].indexOf(clubId) + 1
        const tier = divisionTier(world, d)
        if (place === 1) rep += tier === 0 ? WM284.titlePrima : WM284.titleSecunda
        if (hasSecunda(world) && tier === 1 && place <= 3) rep += WM284.promotion
        const board = boardOf(world, clubId)
        const review = board?.review
        if (board && review && review.season === world.season) {
          const miss = review.reached - board.objectives.league
          rep += miss < 0 ? WM284.beaten * -miss : miss === 0 ? WM284.met : -WM284.missed * miss
        }
        if (hasSecunda(world) && place > n - 3) rep -= WM284.relegated
        for (const c of cupWinners) if (c.winnerId === clubId) rep += c.cup.kind === 'league' ? WM284.leagueCup : WM284.continental
      }
    }
    rep -= WM284.sacked * sackings.filter((s) => s.season === world.season && s.coachId === id).length
    rep += round(WM284.pull * (startReputation(pack, dnaId) - rep))
    return clamp(rep, 0, 255)
  }
  for (const c of Object.values(world.coaches ?? {}).sort((a, b) => a.id - b.id)) {
    c.reputation = move(c.id, c.dnaId, c.reputation ?? startReputation(pack, c.dnaId), clubAtEnd(c.seasons))
  }
  if (world.userManager) {
    const m = world.userManager
    m.reputation = move(null, m.dnaId, m.reputation ?? startReputation(pack, m.dnaId), clubAtEnd(m.seasons))
  }
}
