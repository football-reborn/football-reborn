// Executes specs/finance.tsv against packages/engine (budgets, contracts, the matchday money, the merit share and
// popularity, V* and the market-value walk, expiry, release-clone and upkeep at demand; WM-42, WM-46, WM-83…WM-90,
// WM-100…WM-108; the division pots, prices and budgets, the cup money and the budgets across moves, WM-129, WM-130,
// WM-133; WM-239's shirt sponsors and WM-85's season-1 wages fitted to WM-108's room). Expected values are recomputed here from the WM rules, the keyed streams and the engine's primitives
// (slotValue, draftScore, standings), never read back from the economy's own functions.
import { clubsChanged } from '../../packages/engine/src/club-index.ts'   // a fixture that moves clones by hand drops the club index
import assert from 'node:assert/strict'
import * as engine from '../../packages/engine/src/index.ts'

import {
  ATTR_INDEX, WM41, WM147, WM241, WM85, WM86, WM96, WM101, WM104, WM105, WM108,
  SLOTS, ageOf, applyCommand, buildDerived, buildPackIndex, careerWorld, cloneZ, createCareer, createWorld, demand, enterSummary, fairWage, preferredYears, schedule,
  draftScore, emergencySign, fundamentalValue, harnessAnswer, pendingDecisions, setClub, slotValue, stream, todaysFriendly, upkeep, worldHash, WM39,
  FIRST_CUP, cupGroupTable, cupState, drawCupDate, leagueDivisions, openCups, payCupDate, payMatchday, revenueK, standings, tieWinner,
  type Clone, type ClubId, type Command, type Derived, type EngineEvent, type MatchResult, type PackIndex, type Session, type Slot, type World,
} from '../../packages/engine/src/index.ts'
import { phaseRatings, slotValuesInto } from '../../packages/engine/src/strength.ts'
import { syntheticRuntimePack, testUser } from '../../packages/engine/test/synthetic-pack.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { almanacClubs, official } from './draft.ts'
import { declineBids } from './market.ts'

const synthetic = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const COOLDOWN = 3                   // WM-40: seasons a DNA cools down
// WM-43: each division's media pot and ticket price are a league revenue factor times these figures
const UNSCALED = { fixture: { pot: 476000, price: 16 }, tier: [{ pot: 578000, price: 16 }, { pot: 353600, price: 11.2 }] }
const LEAGUE_FACTOR = { fixture: 0.76, tier: [0.75, 0.73] }
const POT_K = 361760                  // WM-100: Cr 361.76M a division, after WM-43's league revenue factor 0.76
// WM-100: the media pot's split, the mean of the five top leagues' published rules: 53% equal, 17% by popularity, 30% by final position
const SPLIT = { equal: 53, popularity: 17, merit: 30 } as const
// WM-239: a sponsor's fee reads 85% of the division's pot over its clubs, so the fees do not move with the split
const SPONSOR_BASE = 85
const MD = 38
// the engine's new fields and rules, read through the namespace until the engine exports them.
type G247Club = World['clubs'][ClubId] & { popularityRest?: number; popularityDue?: number }
type G247Division = World['seasonState']['divisions'][number] & { popularityStart?: number }
type G247Ledger = World['clubs'][ClubId]['finance']['season'] & { commercialK?: number }
// WM-309's numbers as the rule states them, not read from the engine
const RULE_309 = { pct: 50, power: 2 } as const
const hasWM309 = () => (engine as unknown as { WM309?: unknown }).WM309 !== undefined
const restOf = (club: World['clubs'][ClubId]) => (club as G247Club).popularityRest ?? 0
const commercialOf = (l: World['clubs'][ClubId]['finance']['season']) => (l as G247Ledger).commercialK ?? 0
/** WM-309: a popularity raised to its power by repeated multiplication, as the engine does. */
const powerOf = (p: number, power: number): number => { let r = 1; for (let i = 0; i < power; i++) r *= p; return r }
const commercialShareAt = (clubs: World['clubs'], division: readonly ClubId[], pot: number, k: ClubId): number => {
  const { pct, power } = RULE_309
  const sum = division.reduce((t, x) => t + powerOf(clubs[x].popularity, power), 0)
  return (pot * (pct / 100) * powerOf(clubs[k].popularity, power)) / sum
}
/** FIN-001: a division's pot (k) and ticket price (Cr): the fixture's in a league of one division (WM-100, WM-101), WM-130's
 * Liga Prima and Liga Secunda values in a league of two; pots and prices scaled by WM-43's factor. */
const FIXTURE_ECONOMY = { pot: POT_K, price: 12.16 }
const TIERS = [{ pot: 433500, price: 12 }, { pot: 258128, price: 8.176 }]
function economyOf(w: World, d: number): { pot: number; price: number } {
  for (let l = 0; l < w.leagues.length; l++) {
    const ds = leagueDivisions(w, l), t = ds.indexOf(d)
    if (t >= 0) return ds.length === 1 ? FIXTURE_ECONOMY : TIERS[t]
  }
  throw new Error(`division ${d} is in no league`)
}

function ok(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
// AI clubs bid for the user's clones from season 1's summer window; he turns each bid down before the next window day
const advanceDay = (s: Session) => { declineBids(s); return ok(s, { type: 'advance-window-day' }) }
const copyOf = (pack: PackIndex, world: World): Session => {
  const w = structuredClone(world)
  return { pack, world: w, derived: buildDerived(w), journal: [], version: 0, boardKeepsUser: true }
}

// ---------- careers ----------

/** The 20-club career on the synthetic pack after auto-complete-draft: summer-window day 1 of season 1. */
const fixtures = new Map<string, World>()
function fixture(seed: string): Session {
  if (!fixtures.has(seed)) {
    const s = createCareer(synthetic, { seed, userClubId: synthetic.league.clubIds[0], ...testUser(synthetic) })
    assert.ok(!('error' in s), JSON.stringify(s))
    ok(s, { type: 'auto-complete-draft' })
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
    fixtures.set(seed, s.world)
  }
  return copyOf(synthetic, fixtures.get(seed)!)
}

/** The four-league career on the official pack after auto-complete-draft, the user at the Mare Nostrum club with the most heritage. */
let four: World | null = null
function fourLeague(): Session {
  const pack = official()
  if (!four) {
    const heritage = (k: ClubId) => pack.clubById.get(k)!.heritage
    const userClubId = [...careerWorld(pack, 'fin').leagues[0].clubIds].sort((a, b) => heritage(b) - heritage(a) || a - b)[0]
    const s = createCareer(pack, { seed: 'fin', league: 0, userClubId, clubs: almanacClubs(), ...testUser(pack) })
    assert.ok(!('error' in s), JSON.stringify(s))
    ok(s, { type: 'auto-complete-draft' })
    four = s.world
  }
  return copyOf(pack, four)
}

const won = (index: number, home: boolean): MatchResult => ({
  fixture: index, homeGoals: home ? 1 : 0, awayGoals: home ? 0 : 1, scorers: [], goalMinutes: [], injuries: [], ratings: { home: [], away: [] },
  lineups: { home: { formation: '4-4-2', starters: [] }, away: { formation: '4-4-2', starters: [] } }, substitutions: [], cards: [], added: [0, 0], shootout: false,
})
/** Every division's results by hand, the clubs in ascending id finishing in that order. */
function setResultsByHand(w: World): void {
  w.divisions.forEach((v, d) => {
    const place = new Map([...v.clubIds].sort((a, b) => a - b).map((k, i) => [k, i]))
    const st = w.seasonState.divisions[d]
    st.results = schedule(st.positions).map((f) => won(f.index, place.get(f.homeId)! < place.get(f.awayId)!))
  })
}
/** Every division's results by hand, the clubs in ascending id finishing in that order, and the summary entered. */
function endSeasonByHand(s: Session): EngineEvent[] {
  setResultsByHand(s.world)
  s.world.phase = { kind: 'season-end', stage: { name: 'summary' } }
  return enterSummary(s)
}
/** continue, then the AI's youth pick on each of the user's turns, to summer-window day 1 of the next season. */
function toNextSummer(s: Session): EngineEvent[] {
  const events = ok(s, { type: 'continue' })
  while (s.world.phase.kind === 'season-end') events.push(...ok(s, { type: 'auto-draft-youth' }))
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return events
}

// ---------- the rules, recomputed ----------

const clonesAt = (w: World, k: ClubId) => Object.values(w.clones).filter((c) => c.clubId === k)
const clubsOf = (w: World): ClubId[] => (Object.keys(w.clubs).map(Number) as ClubId[]).sort((a, b) => a - b)
const divisionOfClub = (w: World, k: ClubId) => w.divisions.findIndex((v) => v.clubIds.includes(k))
/** WM-315: heritage weighted by the world's whole percentage; absent counts 100. */
const weightedHeritage = (h: number, pct = 100) => (h === 0 ? 0 : Math.max(1, Math.round((h * pct) / 100)))
const startPopularity = (h: number) => Math.min(WM104.startMax, Math.max(WM104.min, Math.round(WM104.base + WM104.perSqrt * Math.sqrt(h))))
/** WM-46: the starting budget in k, recomputed from the rule: max(1, ceil(stars² / 3 + heritage / 2 + 2) + e) million in a Liga Prima, heritage / 3 in a Liga Secunda, stars from the popularity and e one of −2…2 from stream(seed, 'start-budget', club). */
const startBudget = (seed: string, k: ClubId, h: number, tier: number) => {
  const stars = Math.min(7, Math.max(0.5, Math.ceil(startPopularity(h) / 19 + 0.3) / 2))
  const share = tier === 0 ? 2 : 3   // one fraction over 3 × share, so that the ceil is exact
  return 1000 * Math.max(1, Math.ceil((stars * stars * share + h * 3) / (3 * share)) + 2 + stream(seed, 'start-budget', k).int(-2, 2))
}
const capacity = (h: number) => Math.round((WM105.perSqrt * Math.sqrt(h)) / WM105.round) * WM105.round
/** WM-101: a home match's attendance, unrounded, at `form` against a visitor of `visitorPopularity`. */
const attendanceAt = (w: World, k: ClubId, form: number, visitorPopularity: number) =>
  Math.min(w.clubs[k].capacity, WM101.perPopularity * w.clubs[k].popularity * form * (WM101.appealBase + (WM101.appealPer * visitorPopularity) / WM101.appealScale))
/** WM-108: the season-1 estimate: the media shares at mid-table merit and 19 home matches at form 1.0 against the division's mean popularity, rounded to the k once, and the sponsor's fee (WM-239). */
function seasonOneRevenue(w: World, k: ClubId): number {
  const d = divisionOfClub(w, k), division = w.divisions[d].clubIds, { price } = economyOf(w, d)
  const total = division.reduce((a, x) => a + w.clubs[x].popularity, 0)
  // the commercial income counts when the engine has WM-309; FIN-001 checks its fields directly.
  return Math.round(mediaEstimate(w, k, hasWM309()) + (WM108.homeMatches * attendanceAt(w, k, 1, total / division.length) * price) / 1000) + sponsorFee(w, k)
}
/** WM-239: round(0.18 × E × (P / P̄)^2.5) k, E 85% of its division's pot over its clubs (SPONSOR_BASE), P̄ the division's mean popularity as it stands. */
function sponsorFee(w: World, k: ClubId, popularity = w.clubs[k].popularity): number {
  const d = divisionOfClub(w, k), division = w.divisions[d].clubIds
  const equal = (economyOf(w, d).pot * SPONSOR_BASE) / 100 / division.length
  const mean = division.reduce((a, x) => a + w.clubs[x].popularity, 0) / division.length
  return Math.round(0.18 * equal * (popularity / mean) ** 2.5)
}
const revenueOf = (l: World['clubs'][ClubId]['finance']['season']) =>
  l.mediaEqualK + l.mediaPopularityK + l.mediaMeritK + l.ticketsK + (l.cupsK ?? 0) + l.sponsorK + commercialOf(l)
const BRANDS = 48                     // WM-239: the setting's companies
const bonusOf = (feeK: number) => Math.round((feeK * 25) / 100)   // WM-239: a trophy's bonus
const runningOf = (k: number) => Math.round((k * 30) / 100)        // WM-102
/** WM-239's draw: the sponsor at place ⌊u × n⌋ of the n sponsors not in `held`, ascending. */
function brandAt(u: number, held: ReadonlySet<number>): number {
  const free = [...Array(BRANDS).keys()].filter((b) => !held.has(b))
  return free[Math.floor(u * free.length)]
}
/** WM-239 at world creation: each club in ascending id draws its sponsor and its first last season from stream(seed, 'sponsor', 1, club). */
function checkSponsorsAtCreation(w: World): void {
  const held = w.leagues.map(() => new Set<number>())
  for (const k of clubsOf(w)) {
    const league = w.leagues.findIndex((l) => l.clubIds.includes(k))
    const rng = stream(w.seed, 'sponsor', 1, k)
    const brand = brandAt(rng.next(), held[league])
    const until = 1 + rng.int(0, 2)
    assert.deepEqual(w.clubs[k].sponsor, { brand, feeK: sponsorFee(w, k), until }, `club ${k}'s sponsor at creation`)
    held[league].add(brand)
  }
  w.leagues.forEach((l, i) => assert.equal(new Set(l.clubIds.map((k) => w.clubs[k].sponsor.brand)).size, l.clubIds.length, `league ${i}'s brands are distinct`))
  assert.ok(new Set(clubsOf(w).map((k) => w.clubs[k].sponsor.until)).size === 3, 'the first contracts end in seasons 1, 2 and 3')
}
/** The season's trophies of each club, from the final tables (each division's first) and the hand-set cup finals. */
function trophiesOf(w: World, cupWinners: readonly ClubId[] = []): Map<ClubId, number> {
  const out = new Map<ClubId, number>()
  const add = (k: ClubId) => out.set(k, (out.get(k) ?? 0) + 1)
  w.divisions.forEach((_, d) => add(standings(w, Infinity, d)[0].clubId))
  cupWinners.forEach(add)
  return out
}

/**
 * WM-85: each club's season-1 wage factor: 1 when its WM-108 wage room with every clone at its demand is not negative,
 * else f = (R + 38 × S) / (38 × S), R that room and S its senior bill at demand.
 */
function seasonOneFactors(w: World, d: Derived): Map<ClubId, number> {
  const out = new Map<ClubId, number>()
  for (const k of clubsOf(w)) {
    const held = clonesAt(w, k).filter((c) => c.contract)
    const senior = held.filter((c) => !c.contract!.academy).reduce((t, c) => t + demandOf(w, d, c), 0)
    const youth = held.filter((c) => c.contract!.academy).reduce((t, c) => t + c.contract!.wageK, 0)
    const f = w.clubs[k].finance
    const room = WM108.wageShare * f.expectedRevenueK + WM108.fromBudget * Math.max(0, f.budgetK - (WM108.reservePct / 100) * f.expectedRevenueK) - MD * (senior + youth)
    out.set(k, room >= 0 ? 1 : (room + MD * senior) / (MD * senior))
  }
  return out
}
/** WM-85's season-1 wage: the demand, or max(3, floor(demand × f)) at a club with a factor below 1. */
const seasonOneWage = (w: World, d: Derived, c: Clone, f: number) => (f === 1 ? demandOf(w, d, c) : Math.max(WM96.min, Math.floor(demandOf(w, d, c) * f)))
/** WM-309: the club's share of its division's commercial pot, unrounded. */
function commercialShare(w: World, k: ClubId): number {
  const d = divisionOfClub(w, k)
  return commercialShareAt(w.clubs, w.divisions[d].clubIds, economyOf(w, d).pot, k)
}
/** WM-108, WM-129: the media shares of the club's division at mid-table merit, unrounded; WM-309 adds the commercial share. */
function mediaEstimate(w: World, k: ClubId, commercial = true): number {
  const d = divisionOfClub(w, k), division = w.divisions[d].clubIds
  const total = division.reduce((a, x) => a + w.clubs[x].popularity, 0)
  const base = economyOf(w, d).pot * (SPLIT.equal / 100 / division.length + (SPLIT.popularity / 100) * (w.clubs[k].popularity / total) + SPLIT.merit / 100 / division.length)
  return base + (commercial ? commercialShare(w, k) : 0)
}
/** WM-106, WM-84: the factor of the line of a main position: goalkeeper 0.70, defender 0.80 (the DF slots and the libero), midfielder 0.90, forward 1. */
export function roleFactor(slot: Slot): number {
  switch (slot) {
    case 'GK': return 0.7
    case 'LDF': case 'CDF': case 'RDF': case 'LIB': return 0.8
    case 'LFW': case 'CFW': case 'RFW': return 1
    default: return 0.9
  }
}
const fair = (d: Derived, c: Clone) =>
  Math.max(100, 625 * roleFactor(c.mainPosition) * (slotValue(d, c.id, c.mainPosition) / 150) ** 7) / MD
function demandOf(w: World, d: Derived, c: Clone): number {
  const z = cloneZ(c.potential[ATTR_INDEX.ambition], WM96.ambMean, WM96.ambSd)
  const free = c.clubId === null ? Math.max(WM96.freeFloor, 1 - WM96.freePer * c.freeSeasons) : 1
  const old = Math.max(0.3, 1 - 0.05 * Math.max(0, ageOf(c, w.season) - 31))   // WM-96: a veteran's
  return Math.round(Math.max(WM96.min, fair(d, c) * Math.min(WM96.hi, Math.max(WM96.lo, 1 + WM96.ambPerZ * z)) * free * old * popFactor(c)))
}
const preferred = (age: number) => (age <= 25 ? 4 : age <= 30 ? 3 : age <= 32 ? 2 : 1)
const lengthBand = (age: number) => (age <= WM85.young.toAge ? WM85.young : age <= WM85.prime.toAge ? WM85.prime : WM85.old)

function checkCreation(w: World, pack: PackIndex): void {
  for (const k of clubsOf(w)) {
    const club = w.clubs[k], h = pack.clubById.get(k)!.heritage, hw = weightedHeritage(h, w.heritagePct)
    assert.equal(club.heritage, h, `club ${k} heritage`)
    assert.equal(club.popularity, startPopularity(hw), `club ${k} popularity`)
    assert.equal(club.capacity, capacity(hw), `club ${k} capacity`)
    const start = startBudget(w.seed, k, hw, engine.divisionTier(w, divisionOfClub(w, k)))
    assert.equal(club.finance.budgetK, start, `club ${k} budget`)
    const l = club.finance.season
    assert.equal(l.startK, start, `club ${k} ledger startK`)
    for (const [line, value] of Object.entries({
      mediaEqualK: 0, mediaPopularityK: 0, mediaMeritK: 0, ticketsK: 0, runningK: 0, wagesK: 0, feesInK: 0, feesOutK: 0, releaseK: 0, attendance: 0, homeMatches: 0, sponsorK: 0,
    })) assert.equal(l[line as keyof typeof l], value, `club ${k} ledger ${line}`)
    assert.equal(commercialOf(l), 0, `club ${k} ledger commercialK`)
    assert.equal(restOf(club), 0, `club ${k} popularityRest`)
    assert.equal(club.sponsor.feeK, sponsorFee(w, k), `club ${k} sponsor fee`)
    assert.equal(club.finance.negativeMatchdays, 0)
    assert.deepEqual(club.finance.lastPoints, [])
    assert.equal(club.finance.expectedRevenueK, seasonOneRevenue(w, k), `club ${k} expected revenue`)
  }
}
/** FIN-001's strict check that the new fields are present, not merely read as 0. */
function checkG247(w: World): void {
  assert.equal(typeof (engine as unknown as { WM309?: unknown }).WM309, 'object', 'WM-309 commercial income')
  for (const k of clubsOf(w)) {
    assert.equal((w.clubs[k] as G247Club).popularityRest, 0, `club ${k} popularityRest`)
    assert.equal((w.clubs[k].finance.season as G247Ledger).commercialK, 0, `club ${k} ledger commercialK`)
  }
}


// ---------- the FIN-005 season ----------

interface Played { md: number; before: World['clubs']; after: World['clubs']; bills: Map<ClubId, number>; home: Map<ClubId, { visitor: ClubId; form: number }>; fees: Map<ClubId, number> }
const points = (r: MatchResult, home: boolean) => {
  const [f, a] = home ? [r.homeGoals, r.awayGoals] : [r.awayGoals, r.homeGoals]
  return f > a ? 3 : f === a ? 1 : 0
}
const formOf = (last: readonly number[]) => WM101.formBase + WM101.formPer * (last.length ? last.reduce((a, b) => a + b, 0) / last.length : WM101.formStart)

/** The matchday on the clock played through the command: the clubs before and after, the wage bills after, and each home club's visitor and form (the adapter's own record of the points). */
function playOne(s: Session, last: Map<ClubId, number[]>): Played {
  // an AI club may bid for the user's clones between the windows too; he turns each bid down before the matchday is played
  declineBids(s)
  const phase = s.world.phase
  assert.equal(phase.kind, 'matchday')
  const md = (phase as { next: number }).next
  const before = structuredClone(s.world.clubs)
  const home = new Map<ClubId, { visitor: ClubId; form: number }>()
  for (const st of s.world.seasonState.divisions) for (const f of schedule(st.positions)) if (f.matchday === md) home.set(f.homeId, { visitor: f.awayId, form: formOf(last.get(f.homeId) ?? []) })
  const wageBefore = new Map(Object.values(s.world.clones).map((c) => [c.id, c.contract?.wageK ?? 0]))
  const events = ok(s, { type: 'play-matchday' })
  const bills = new Map<ClubId, number>()
  // WM-270: a loanee's wage is split with his owner, the borrower paying round(wage × share / 100)
  for (const c of Object.values(s.world.clones)) if (c.clubId !== null && c.contract) {
    if (c.loan) {
      const part = Math.round((c.contract.wageK * c.loan.share) / 100)
      bills.set(c.clubId, (bills.get(c.clubId) ?? 0) + part)
      bills.set(c.loan.ownerId, (bills.get(c.loan.ownerId) ?? 0) + c.contract.wageK - part)
    } else {
      bills.set(c.clubId, (bills.get(c.clubId) ?? 0) + c.contract.wageK)
    }
  }
  // WM-241: the Accord's sale and its replacement come after the matchday's money; the wages were paid on the contracts before them.
  // WM-245: so do the pending transfers that move as the winter window opens after matchday 19, and their WM-90 replacements
  const opening = (e: EngineEvent) => e.type === 'transfer-news' && e.item.window === 'winter' && e.item.day === 1
  for (const e of events) {
    if (e.type !== 'transfer-news' || (e.item.window !== 'season' && !opening(e)) || (e.item.kind !== 'purchase' && e.item.kind !== 'free-agent') || e.item.toClubId === null) continue
    bills.set(e.item.toClubId, bills.get(e.item.toClubId)! - e.item.wageK)
    if (e.item.fromClubId !== null) bills.set(e.item.fromClubId, (bills.get(e.item.fromClubId) ?? 0) + wageBefore.get(e.item.cloneId)!)
  }
  // WM-241: the Accord's sale moves its fee from the buyer to the seller after the money; so does a pending transfer's move
  const fees = new Map<ClubId, number>()
  const pay = (from: ClubId, to: ClubId, feeK: number) => { fees.set(from, (fees.get(from) ?? 0) - feeK); fees.set(to, (fees.get(to) ?? 0) + feeK) }
  for (const e of events) if (e.type === 'sale-order' && e.stage === 'sold') pay(e.buyerId!, e.clubId, e.feeK)
  for (const e of events) if (e.type === 'transfer-news' && opening(e) && e.item.kind === 'purchase') pay(e.item.toClubId!, e.item.fromClubId!, e.item.feeK)
  const results = s.world.seasonState.divisions
  for (const st of results) for (const f of schedule(st.positions)) {
    if (f.matchday !== md) continue
    for (const [k, h] of [[f.homeId, true], [f.awayId, false]] as const) last.set(k, [...(last.get(k) ?? []), points(st.results[f.index]!, h)].slice(-WM101.formGames))
  }
  return { md, before, after: structuredClone(s.world.clubs), bills, home, fees }
}

/** Every league matchday of the season, window days advanced between them. */
function playSeason(s: Session, last: Map<ClubId, number[]>): Played[] {
  const out: Played[] = []
  while (s.world.phase.kind !== 'season-end') {
    if (s.world.phase.kind !== 'matchday') advanceDay(s)
    else out.push(playOne(s, last))
  }
  return out
}

const instalmentOf = (total: number, md: number) => Math.round((total * md) / MD) - Math.round((total * (md - 1)) / MD)
const attendanceOf = (clubs: World['clubs'], k: ClubId, form: number, visitor: ClubId) =>
  Math.round(Math.min(clubs[k].capacity, WM101.perPopularity * clubs[k].popularity * form * (WM101.appealBase + (WM101.appealPer * clubs[visitor].popularity) / WM101.appealScale)))
const ledgerBalance = (f: World['clubs'][ClubId]['finance']) => {
  const l = f.season
  return l.startK + l.mediaEqualK + l.mediaPopularityK + l.mediaMeritK + l.ticketsK + (l.cupsK ?? 0) + l.sponsorK + commercialOf(l) - l.runningK - l.wagesK - l.feesOutK + l.feesInK - l.releaseK
}

/** Plays to matchday `md` included and returns that matchday's record. */
function playSeasonTo(s: Session, last: Map<ClubId, number[]>, md: number): Played {
  for (;;) {
    const phase = s.world.phase
    if (phase.kind !== 'matchday') { advanceDay(s); continue }
    const one = playOne(s, last)
    if (one.md === md) return one
  }
}

let season5: { s: Session; played: Played[]; last: Map<ClubId, number[]>; small: ClubId; poor: ClubId } | null = null
function fin005() {
  if (!season5) {
    // the board keeps the user (boardKeepsUser), so no sacking ends the walk
    const s = fixture('fin-005')
    const ids = synthetic.league.clubIds
    const small = ids[1], poor = ids[2]
    s.world.clubs[small].capacity = 1000
    // set once the summer window closed, since a club below 0 lists its non-starters (WM-95) and need (4) buys them
    while (s.world.phase.kind !== 'matchday') advanceDay(s)
    const f = s.world.clubs[poor].finance
    f.season.startK += -20000 - f.budgetK
    f.budgetK = -20000
    const last = new Map<ClubId, number[]>()
    season5 = { s, played: playSeason(s, last), last, small, poor }
  }
  return season5
}


// ---------- V* and the walk ----------

const AGE_MULT: Record<number, number> = { 28: 0.9, 29: 0.8, 30: 0.65, 31: 0.5, 32: 0.4, 33: 0.3 }
/** WM-244: V* and the wage demand × (0.9 + 0.3 × popularity / 255). */
const popFactor = (c: Clone) => 0.9 + (0.3 * c.popularity) / 255
/** WM-106 from the rule, with the session's draftScore (`score` when given: the one before a matchday's development). */
function vstar(w: World, d: Derived, c: Clone, score = draftScore(w, d, c.id)): number {
  const age = ageOf(c, w.season)
  const mult = age <= 27 ? 1 : age >= 34 ? 0.2 : AGE_MULT[age]
  const r = ((c.seasonStats.ratingHalves + c.lastSeason.ratingHalves) / 2 + 6.1 * 10) / (c.seasonStats.starts + c.lastSeason.starts + 10)
  const form = Math.min(1.15, Math.max(0.85, 1 + 0.15 * (r - 6.1)))
  const left = c.contract ? c.contract.untilSeason - w.season + 1 : 3
  const contract = left <= 1 ? 0.7 : left === 2 ? 0.85 : 1
  return Math.min(99900, Math.max(80, 4000 * (score / 150) ** 7.25 * roleFactor(c.mainPosition) * mult * form * contract * Math.max(0.7, 1 - 0.008 * c.injuredFor) * popFactor(c)))
}
/** WM-107's step from M with V* and the keyed draw of `step`. */
const walked = (w: World, c: Clone, m: number, v: number, step: number) =>
  Math.min(99900, Math.max(8, Math.round(Math.exp(Math.log(m) + 0.1 * (Math.log(v) - Math.log(m)) + 0.04 * stream(w.seed, 'value', w.season, step, c.id).normal()))))
const valuesOf = (w: World) => new Map(Object.values(w.clones).map((c) => [c.id, c.marketValueK]))


// ---------- release-clone ----------

/** The user's release-clone, rejected: the rejection, and the world unchanged. */
function refused(s: Session, cloneId: unknown, code: string, withClone = true): void {
  const hash = worldHash(s.world)
  const r = applyCommand(s, { type: 'release-clone', cloneId } as Command)
  assert.ok(!r.ok, `release of ${String(cloneId)} accepted`)
  assert.deepEqual(r.rejection, withClone ? { code, cloneId } : { code }, `release of ${String(cloneId)}`)
  assert.equal(worldHash(s.world), hash, `release of ${String(cloneId)} changed the world`)
}
/** The user's release-clone of `c` accepted on window `kind` day `day`, checked against WM-88 and GQ-2. */
function released(s: Session, c: Clone, kind: 'summer' | 'winter', day: number): void {
  const w = s.world, k = c.clubId!
  const contract = c.contract!, academy = ageOf(c, w.season) < WM39.eligibleAge
  const left = (kind === 'summer' ? MD : MD - 19) + MD * (contract.untilSeason - w.season)
  const cost = Math.round(0.5 * contract.wageK * left)
  const before = structuredClone(w.clubs[k].finance)
  const events = ok(s, { type: 'release-clone', cloneId: c.id })
  assert.deepEqual(events.filter((e) => e.type === 'transfer-news').map((e) => (e as { item: unknown }).item), [{
    season: w.season, window: kind, day, kind: academy ? 'discard' : 'release', cloneId: c.id, fromClubId: k, toClubId: null,
    feeK: cost, wageK: contract.wageK, years: 0, name: academy ? c.name : null,
  }], `the item of clone ${c.id}`)
  const f = w.clubs[k].finance
  assert.equal(f.budgetK, before.budgetK - cost, `clone ${c.id}: the budget pays ${cost}`)
  assert.equal(f.season.releaseK, before.season.releaseK + cost, `clone ${c.id}: the release line`)
  if (academy) {
    assert.ok(!(c.id in w.clones) && !(c.id in w.history.retired), `academy clone ${c.id} leaves no record`)
    assert.equal(w.bank.cooldownUntil[c.dnaId], w.season + COOLDOWN, `academy clone ${c.id} cools down`)
  } else {
    const now = w.clones[c.id]
    assert.deepEqual([now.clubId, now.contract, now.shirt, now.freeSeasons], [null, null, null, 0], `clone ${c.id} is a free agent`)
  }
}

// ---------- upkeep at demand ----------

const ROLE_ORDER = ['P', 'D', 'M', 'F'] as const
const eligibleAt = (w: World, k: ClubId) => clonesAt(w, k).filter((c) => ageOf(c, w.season) >= WM39.eligibleAge)
const billOf = (w: World, k: ClubId) => clonesAt(w, k).reduce((t, c) => t + (c.contract?.wageK ?? 0), 0)
/** WM-108's wage room of club `k` as it stands. */
function roomOf(w: World, k: ClubId): number {
  const f = w.clubs[k].finance
  return 0.68 * f.expectedRevenueK + 0.15 * Math.max(0, f.budgetK - 0.1 * f.expectedRevenueK) - MD * billOf(w, k)
}
/** WM-42's choice among the free agents of `role` (any when null) for club `k`. */
function upkeepPick(w: World, d: Derived, k: ClubId, role: string | null): Clone | null {
  const pool = Object.values(w.clones).filter((c) => c.clubId === null && ageOf(c, w.season) >= WM39.eligibleAge && (role === null || c.role === role))
  const room = roomOf(w, k)
  const fit = pool.filter((c) => demandOf(w, d, c) * MD <= room).sort((a, b) => draftScore(w, d, b.id) - draftScore(w, d, a.id) || a.id - b.id)
  return fit[0] ?? pool.sort((a, b) => demandOf(w, d, a) - demandOf(w, d, b) || a.id - b.id)[0] ?? null
}
/** Signs `c` for club `k` at its demand as a free agent; its upkeep item. */
function signAtDemand(w: World, d: Derived, k: ClubId, c: Clone) {
  const wageK = demandOf(w, d, c), years = preferred(ageOf(c, w.season))
  c.clubId = k
  clubsChanged(w)
  c.contract = { wageK, untilSeason: w.season + years - 1, academy: false }
  c.freeSeasons = 0
  return { season: w.season, window: 'rollover', day: 0, kind: 'upkeep', cloneId: c.id, fromClubId: null, toClubId: k, feeK: 0, wageK, years, name: null }
}
/** WM-42 replayed on `w` by the rule: the items of every AI club in ascending id. */
function upkeepByRule(w: World, d: Derived): unknown[] {
  const items: unknown[] = []
  for (const k of clubsOf(w).filter((x) => x !== w.userClubId)) {
    const count = (role: string) => eligibleAt(w, k).filter((c) => c.role === role).length
    for (const role of ROLE_ORDER) for (let c; count(role) < WM41.roleMin[role] && (c = upkeepPick(w, d, k, role));) items.push(signAtDemand(w, d, k, c))
    for (let c; eligibleAt(w, k).length < WM41.min && (c = upkeepPick(w, d, k, null));) items.push(signAtDemand(w, d, k, c))
    const byScore = eligibleAt(w, k).sort((a, b) => draftScore(w, d, a.id) - draftScore(w, d, b.id) || a.id - b.id)
    for (const c of byScore) {
      if (eligibleAt(w, k).length <= WM41.max) break
      if (count(c.role) <= WM41.roleMin[c.role]) continue
      const cost = Math.round(0.5 * c.contract!.wageK * MD * (c.contract!.untilSeason - w.season + 1))
      w.clubs[k].finance.budgetK -= cost
      w.clubs[k].finance.season.releaseK += cost
      items.push({ season: w.season, window: 'rollover', day: 0, kind: 'release', cloneId: c.id, fromClubId: k, toClubId: null, feeK: cost, wageK: c.contract!.wageK, years: 0, name: null })
      c.clubId = null
      clubsChanged(w)
      c.contract = null
      c.freeSeasons = 0
    }
  }
  return items
}
/** Every clone at a club holds a contract (a youth agreement in the academy) and no free agent one. */
function contractsHeld(w: World): void {
  for (const c of Object.values(w.clones)) {
    if (c.clubId === null) assert.equal(c.contract, null, `free agent ${c.id} holds no contract`)
    else assert.ok(c.contract && c.contract.untilSeason >= w.season, `clone ${c.id} at club ${c.clubId} holds a contract`)
  }
}
const newsOf = (events: readonly EngineEvent[], kind?: string) =>
  events.flatMap((e) => (e.type === 'transfer-news' && (!kind || e.item.kind === kind) ? [e.item] : []))
const sameClones = (w: World) => Object.fromEntries(Object.values(w.clones).map((c) => [c.id, [c.clubId, c.contract, c.freeSeasons]]))

// ---------- WM-241: the Accord's sale order ----------

const DEEP_K = -40_000   // Cr −40.0M: below the line through any 8 matchdays of revenue
/** Plays the career to matchday `next`, answering every decision but a sale order with the engine's always-accepted answer. */
function answerAll(s: Session, keepOrder = true) {
  for (let d = pendingDecisions(s).find((x) => !keepOrder || x.kind !== 'sale-order'); d; d = pendingDecisions(s).find((x) => !keepOrder || x.kind !== 'sale-order')) {
    if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else if (d.kind === 'lineup-invalid') ok(s, { type: 'auto-pick-lineup', rotation: false })
    else if (d.kind === 'squad-short') ok(s, { type: 'auto-sign-emergency' })
    else assert.fail(`unexpected decision ${d.kind}`)
  }
}
function toMatchdayOne(s: Session) {
  while (s.world.phase.kind !== 'matchday') { answerAll(s); ok(s, { type: 'advance-window-day' }) }
}
const playAccord = (s: Session): EngineEvent[] => { answerAll(s); return ok(s, { type: 'play-matchday' }) }
type OrderEvent = Extract<EngineEvent, { type: 'sale-order' }>
const ordersIn = (events: EngineEvent[]): OrderEvent[] => events.filter((e): e is OrderEvent => e.type === 'sale-order')
/** The clones the Accord may sell, recomputed: eligible, under contract, not academy, by market value then id. Squads here keep every minimum. */
const sellableBy = (w: World, k: ClubId) => eligibleAt(w, k).filter((c) => c.contract && !c.contract.academy)
  .sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)
/** FIN-025, FIN-026: a clone of the 20-club career aged 25 with three seasons left, neutral form and popularity 85, his derived slot values set to `sv`. */
function roleClone(seed: string, sv: number) {
  const s = fixture(seed)
  const w = s.world, d = s.derived
  const c = Object.values(w.clones).filter((x) => x.clubId !== null).sort((a, b) => a.id - b.id)[0]
  c.birthSeason = w.season - 25
  c.contract = { wageK: 50, untilSeason: w.season + 2, academy: false }
  c.seasonStats = { ...c.seasonStats, starts: 0, ratingHalves: 0 }
  c.lastSeason = { starts: 0, ratingHalves: 0 }
  c.popularity = 85
  d.clones.get(c.id)!.slotValues.fill(sv)
  d.scores.delete(c.id)
  return { w, d, c }
}

export const rows: RowExecutors = {
  'FIN-001'() {
    const s = fixture('fin-001')
    assert.equal(clubsOf(s.world).length, 20)
    checkCreation(s.world, synthetic)
    checkG247(s.world)
    const created = createWorld(synthetic, { seed: 'fin-001', userClubId: synthetic.league.clubIds[0] })
    // WM-24: the draft's end leaves the user's lineup and takers, which createWorld does not hold
    const user = synthetic.league.clubIds[0], mine = s.world.clubs[user] as unknown as Record<string, unknown>
    const theirs = created.clubs[user] as unknown as Record<string, unknown>
    assert.equal((mine.lineup as { starters: unknown[] }).starters.length, 11)
    for (const key of ['lineup', 'takers']) { if (key in theirs) mine[key] = theirs[key]; else delete mine[key] }
    // WM-254: each club's familiarity follows its manager, and the career's coach draw differs from createWorld's (15 of the
    // 20 clubs hold another coach on this seed), so the two worlds' clubs know different formations; FAM-001 reads both
    const bare = (w: World) => Object.fromEntries(Object.entries(w.clubs).map(([k, { familiarity: _f, ...c }]) => [k, c]))
    assert.deepEqual(bare(created), bare(s.world))
    const f = fourLeague()
    assert.equal(clubsOf(f.world).length, 160)
    checkCreation(f.world, official())
    checkG247(f.world)
  },

  'FIN-002'() {
    const s = fixture('fin-002')
    const w = s.world
    const factors = seasonOneFactors(w, s.derived)
    let signed = 0
    for (const c of Object.values(w.clones)) {
      const age = ageOf(c, w.season)
      if (c.clubId === null) { assert.equal(c.contract, null, `free agent ${c.id}`); continue }
      if (age < 16) continue
      const band = lengthBand(age)
      const years = stream(w.seed, 'contract', c.id).int(band.min, band.max)
      assert.deepEqual(c.contract, { wageK: seasonOneWage(s.world, s.derived, c, factors.get(c.clubId)!), untilSeason: w.season + years - 1, academy: false }, `clone ${c.id} aged ${age}`)
      signed++
    }
    assert.equal(signed, 20 * WM41.season1)
  },

  'FIN-003'() {
    const s = fixture('fin-003')
    const youth = (w: World) => Object.values(w.clones).filter((c) => c.clubId !== null && ageOf(c, w.season) <= 15)
    const check = (w: World) => {
      const list = youth(w)
      assert.ok(list.length > 0)
      for (const c of list) assert.deepEqual(c.contract, { wageK: WM86.wage, untilSeason: c.birthSeason + WM86.toAge, academy: true }, `clone ${c.id}`)
    }
    check(s.world)
    const before = new Set(Object.keys(s.world.clones).map(Number))
    endSeasonByHand(s)
    toNextSummer(s)
    const drafted = youth(s.world).filter((c) => !before.has(c.id))
    assert.ok(drafted.length > 0, 'prospects drafted at the rollover')
    check(s.world)
  },

  'FIN-004'() {
    const s = fixture('fin-004')
    const w = s.world, d = s.derived
    const clubs = clubsOf(w)
    for (const role of ['P', 'D', 'M', 'F'] as const) {
      const ten = Object.values(w.clones).filter((c) => c.role === role && c.clubId !== null && ageOf(c, w.season) >= 16).sort((a, b) => a.id - b.id).slice(0, 10)
      for (const c of ten) {
        assert.ok(Math.abs(fairWage(w, d, c.id) - fair(d, c)) < 1e-9, `fair wage of ${c.id}`)
        const at = demand(w, d, c.id)
        assert.deepEqual(at, { wageK: demandOf(w, d, c), years: preferred(ageOf(c, w.season)) }, `demand of ${c.id}`)
        const home = c.clubId!
        setClub(w, c, clubs.find((k) => k !== home)!)
        assert.deepEqual(demand(w, d, c.id), at, `demand of ${c.id} at another club`)
        setClub(w, c, null)
        for (let n = 0; n <= 4; n++) {
          c.freeSeasons = n
          assert.equal(demand(w, d, c.id).wageK, demandOf(w, d, c), `demand of ${c.id} free ${n} seasons`)
        }
      }
    }
    for (let age = 16; age <= 40; age++) assert.equal(preferredYears(age), preferred(age), `preferred length at ${age}`)
  },

  'FIN-005'() {
    const { s, played } = fin005()
    assert.equal(played.length, MD)
    const trophies = trophiesOf(s.world)   // matchday 38 enters the summary: the champion's sponsor bonus (FIN-020)
    for (const { md, before, after, bills, home, fees } of played) {
      for (const k of clubsOf(s.world)) {
        const b = before[k], a = after[k], division = s.world.divisions[0].clubIds
        const total = division.reduce((t, x) => t + before[x].popularity, 0)
        const equal = instalmentOf((POT_K * SPLIT.equal) / 100 / division.length, md)
        const popularity = instalmentOf((POT_K * SPLIT.popularity * b.popularity) / 100 / total, md)
        const commercial = instalmentOf(commercialShareAt(before, division, POT_K, k), md)
        const h = home.get(k)
        const tickets = h ? Math.round((attendanceOf(before, k, h.form, h.visitor) * FIXTURE_ECONOMY.price) / 1000) : 0
        const merit = a.finance.season.mediaMeritK - b.finance.season.mediaMeritK   // matchday 38 enters the summary (FIN-007)
        assert.equal(merit === 0, md < MD, `merit only on entering the summary, club ${k} matchday ${md}`)
        const sponsor = instalmentOf(b.sponsor.feeK, md), bonus = md === MD ? (trophies.get(k) ?? 0) * bonusOf(b.sponsor.feeK) : 0
        const want = {
          mediaEqualK: equal, mediaPopularityK: popularity, ticketsK: tickets, wagesK: bills.get(k) ?? 0, homeMatches: h ? 1 : 0, sponsorK: sponsor + bonus,
          runningK: runningOf(equal + popularity + tickets + sponsor + commercial) + runningOf(merit) + runningOf(bonus),
        }
        for (const [line, v] of Object.entries(want)) {
          const key = line as keyof typeof want
          assert.equal(a.finance.season[key] - b.finance.season[key], v, `club ${k} matchday ${md} ${line}`)
        }
        assert.equal(typeof (a.finance.season as G247Ledger).commercialK, 'number', `club ${k} matchday ${md} commercialK is a number`)
        assert.equal(commercialOf(a.finance.season) - commercialOf(b.finance.season), commercial, `club ${k} matchday ${md} commercialK`)
        assert.equal(a.finance.budgetK - b.finance.budgetK, equal + popularity + tickets + sponsor + commercial + merit + bonus - want.runningK - want.wagesK + (fees.get(k) ?? 0), `club ${k} matchday ${md} budget`)
        assert.equal(a.finance.budgetK, ledgerBalance(a.finance), `club ${k} matchday ${md}: the ledger sums to the budget`)
      }
    }
    const end = played[played.length - 1].after, start = played[0].before
    const shareAt = (p: Played, k: ClubId) =>
      (POT_K * SPLIT.popularity * p.before[k].popularity) / 100 / s.world.divisions[0].clubIds.reduce((t, x) => t + p.before[x].popularity, 0)
    const commercialAt = (p: Played, k: ClubId) => commercialShareAt(p.before, s.world.divisions[0].clubIds, POT_K, k)
    const telescoped = (at: (p: Played, k: ClubId) => number, k: ClubId) => {
      let want = 0
      for (let i = 0; i < played.length; ) {
        let j = i
        while (j + 1 < played.length && at(played[j + 1], k) === at(played[i], k)) j++
        want += Math.round(at(played[i], k) * played[j].md / MD) - Math.round(at(played[i], k) * (played[i].md - 1) / MD)
        i = j + 1
      }
      if (played.every((p) => at(p, k) === at(played[0], k))) assert.equal(want, Math.round(at(played[0], k)))
      return want
    }
    for (const k of clubsOf(s.world)) {
      assert.equal(end[k].finance.season.mediaEqualK, 9587)   // 361,760 × 0.53 / 20
      // the share telescopes over each stretch of matchdays it holds; a winter-window signing moves popularity (WM-244)
      assert.equal(end[k].finance.season.mediaPopularityK - start[k].finance.season.mediaPopularityK, telescoped(shareAt, k), `club ${k}: the popularity share over the season`)
      assert.equal(commercialOf(end[k].finance.season) - commercialOf(start[k].finance.season), telescoped(commercialAt, k), `club ${k}: the commercial share over the season`)
      assert.equal(end[k].finance.season.homeMatches, WM108.homeMatches)
    }
  },

  'FIN-006'() {
    const { s, played, last, small } = fin005()
    const check = (p: Played) => {
      for (const [k, { form, visitor }] of p.home) {
        const attendance = p.after[k].finance.season.attendance - p.before[k].finance.season.attendance
        assert.equal(attendance, attendanceOf(p.before, k, form, visitor), `club ${k} matchday ${p.md}`)
        if (k === small) assert.equal(attendance, 1000)
      }
    }
    played.forEach(check)
    const next = copyOf(synthetic, s.world)
    toNextSummer(next)
    while (next.world.phase.kind !== 'matchday') {
      for (const d of pendingDecisions(next)) if (d.kind === 'negotiation-reply') ok(next, { type: 'walk-away', negotiationId: d.negotiationId }) 
      ok(next, { type: 'advance-window-day' })
    }
    const carried = new Map([...last].map(([k, v]) => [k, [...v]]))
    for (const k of clubsOf(next.world)) assert.deepEqual(next.world.clubs[k].finance.lastPoints, carried.get(k), `club ${k}'s last points`)
    const first = playSeasonTo(next, carried, 1)
    assert.ok(first.home.size === 10)
    check(first)
  },

  'FIN-007'() {
    for (const s of [fixture('fin-007'), fourLeague()]) {
      const w = s.world
      const before = structuredClone(w.clubs)
      const events = endSeasonByHand(s)
      const paid = events.flatMap((e) => (e.type === 'merit-paid' ? [e] : []))
      assert.equal(paid.length, clubsOf(w).length)
      // WM-239: each division's champion, the lowest id, takes one trophy's bonus before the merit (FIN-020); no cup is played here
      const champions = new Set(w.divisions.map((v) => Math.min(...v.clubIds)))
      assert.deepEqual(events.flatMap((e) => (e.type === 'sponsor-bonus' ? [e] : [])), clubsOf(w).filter((k) => champions.has(k))
        .map((k) => ({ type: 'sponsor-bonus', clubId: k, amountK: bonusOf(before[k].sponsor.feeK), trophies: 1 })), 'the champions\' sponsor bonuses')
      w.divisions.forEach((v, d) => {
        const order = [...v.clubIds].sort((a, b) => a - b), n = order.length, { pot } = economyOf(w, d)
        order.forEach((k, i) => {
          const merit = Math.round((pot * SPLIT.merit * (n - i)) / 100 / ((n * (n + 1)) / 2))
          assert.deepEqual(paid.find((e) => e.clubId === k), { type: 'merit-paid', clubId: k, amountK: merit })
          const f = w.clubs[k].finance, b = before[k].finance
          const bonus = champions.has(k) ? bonusOf(before[k].sponsor.feeK) : 0
          assert.equal(f.season.mediaMeritK, merit)
          assert.equal(f.season.sponsorK - b.season.sponsorK, bonus)
          assert.equal(f.season.runningK - b.season.runningK, runningOf(merit) + runningOf(bonus))
          assert.equal(f.budgetK - b.budgetK, merit - runningOf(merit) + bonus - runningOf(bonus))
          assert.equal(f.expectedRevenueK, revenueOf(f.season))
        })
        const ends: Record<number, number[]> = { 361760: [10336, 517], 433500: [12386, 619], 258128: [7375, 369] }
        if (n === 20) assert.deepEqual([w.clubs[order[0]].finance.season.mediaMeritK, w.clubs[order[19]].finance.season.mediaMeritK], ends[pot], `division ${d}'s merit ends`)
      })
      const record = w.history.seasons[w.history.seasons.length - 1]
      assert.deepEqual(record.finances, clubsOf(w).map((k) => ({ clubId: k, ledger: w.clubs[k].finance.season, budgetK: w.clubs[k].finance.budgetK, popularity: w.clubs[k].popularity })))
    }
  },

  'FIN-008'() {
    // WM-104: the summary's trophy steps, with the rest carried in thousandths and no pull back, then the division's re-centre.
    const run = (s: Session, setUp: (w: World) => void, cups: boolean) => {
      const w = s.world
      setUp(w)
      const startMeans = w.seasonState.divisions.map((st, d) => {
        const v = (st as G247Division).popularityStart
        assert.equal(typeof v, 'number', `division ${d}: popularityStart is a number`)
        return v!
      })
      const finals = new Map<number, { winner: ClubId; loser: ClubId }>()
      if (cups) {
        openCups(w)
        const DATES = [2, 3, 5, 6, 8, 10, 11, 13, 15, 17, 24, 28, MD, 39]
        for (const md of DATES) {
          const matches = drawCupDate(w, md)
          for (const x of matches) {
            const m = x.index % 3
            const r: MatchResult = m === 0 ? { ...won(x.index, true), homeGoals: 0, awayGoals: 0 } : won(x.index, m === 1)
            if (x.tie) {
              x.tie.result = { ...r, extraTime: m === 0, ...(m === 0 ? { penaltiesWinner: x.awayId } : {}) }
              const winner = m === 1 ? x.homeId : x.awayId
              finals.set(x.k, { winner, loser: winner === x.homeId ? x.awayId : x.homeId })
            } else x.group![0].results[x.group![1]] = r
          }
          payCupDate(s, md, matches)
        }
        assert.equal(finals.size, 6, 'four league cups and two continental cups')
      }
      const before = structuredClone(w.clubs)
      const steps = new Map<ClubId, number>()
      const add = (k: ClubId, v: number) => steps.set(k, (steps.get(k) ?? 0) + v)
      w.divisions.forEach((v) => {
        const order = [...v.clubIds].sort((a, b) => a - b)
        add(order[0], 10)
        if (order[1] !== undefined) add(order[1], 5)
        if (order[2] !== undefined) add(order[2], 5)
      })
      for (const [k, f] of finals) {
        const continental = k >= FIRST_CUP + 4
        add(f.winner, continental ? 10 : 5)
        add(f.loser, continental ? 5 : 2.5)
      }
      endSeasonByHand(s)
      const expected = new Map<ClubId, { popularity: number; rest: number }>()
      const shifts = new Map<number, number>()
      w.divisions.forEach((v, d) => {
        const trophy = new Map<ClubId, { popularity: number; rest: number }>()
        for (const k of v.clubIds) {
          const b = before[k]
          const t = restOf(b) + Math.round(1000 * (steps.get(k) ?? 0)), moved = Math.floor(t / 1000)
          trophy.set(k, { popularity: Math.min(255, Math.max(26, b.popularity + moved)), rest: t - 1000 * moved })
        }
        const m = v.clubIds.reduce((t, k) => t + trophy.get(k)!.popularity, 0) / v.clubIds.length
        const sh = Math.round(startMeans[d] - m)
        shifts.set(d, sh)
        for (const k of v.clubIds) {
          const x = trophy.get(k)!
          expected.set(k, { popularity: Math.min(255, Math.max(26, x.popularity + sh)), rest: x.rest })
        }
      })
      for (const k of clubsOf(w)) {
        const e = expected.get(k)!, club = w.clubs[k] as G247Club
        assert.equal(club.popularity, e.popularity, `club ${k}: popularity after the re-centre`)
        assert.equal(restOf(club), e.rest, `club ${k}: rest after the re-centre`)
      }
      const record = w.history.seasons[w.history.seasons.length - 1]
      for (const k of clubsOf(w)) {
        const r = record.finances.find((x) => x.clubId === k)!
        assert.equal(r.popularity, w.clubs[k].popularity, `club ${k}: the record's popularity`)
        assert.equal((r.ledger as G247Ledger).commercialK, commercialOf(w.clubs[k].finance.season), `club ${k}: the record's commercial line`)
      }
      const afterSummary = structuredClone(w.clubs)
      toNextSummer(s)
      for (const k of clubsOf(w).filter((x) => x in afterSummary)) {
        assert.equal(w.clubs[k].popularity, afterSummary[k].popularity, `club ${k}: popularity to the next season`)
        assert.equal(restOf(w.clubs[k]), restOf(afterSummary[k]), `club ${k}: rest to the next season`)
      }
      return { w, before, shifts }
    }
    const ids = [...synthetic.league.clubIds].sort((a, b) => a - b)
    const f = run(fixture('fin-007'), (w) => {
      Object.assign(w.clubs[ids[0]], { popularity: 250 })
      ;(w.clubs[ids[0]] as G247Club).popularityRest = 0
      ;(w.clubs[ids[1]] as G247Club).popularityRest = 600
      Object.assign(w.clubs[ids[19]], { heritage: 10000 })
    }, false)
    const sh = f.shifts.get(0)!
    assert.notEqual(sh, 0, 'the fixture division\'s re-centre shift is not 0')
    assert.equal(f.w.clubs[ids[0]].popularity, 255 + sh, 'the fixture 1st reaches 255 before the shift')
    assert.equal(restOf(f.w.clubs[ids[0]]), 0, 'the fixture 1st keeps a rest of 0')
    assert.equal(f.w.clubs[ids[1]].popularity, f.before[ids[1]].popularity + 5 + sh, 'the fixture 2nd gains 5 before the shift')
    assert.equal(restOf(f.w.clubs[ids[1]]), 600, 'the fixture 2nd keeps its rest of 600')
    assert.equal(f.w.clubs[ids[2]].popularity, f.before[ids[2]].popularity + 5 + sh, 'the fixture 3rd gains 5 before the shift')
    assert.equal(f.w.clubs[ids[19]].popularity, f.before[ids[19]].popularity + sh, 'the fixture 20th moves by the shift alone')
    assert.equal(restOf(f.w.clubs[ids[19]]), 0, 'the fixture 20th keeps a rest of 0')
    run(fourLeague(), () => {}, true)
  },

  'FIN-013'() {
    const { s, played, poor } = fin005()
    const trophies = trophiesOf(s.world)
    let reached = false
    for (const { md, before, after, fees } of played) {
      for (const k of Object.keys(after).map(Number) as ClubId[]) {
        const merit = after[k].finance.season.mediaMeritK - before[k].finance.season.mediaMeritK
        const bonus = md === MD ? (trophies.get(k) ?? 0) * bonusOf(before[k].sponsor.feeK) : 0   // the summary's sponsor bonus, after the count
        const afterMoney = after[k].finance.budgetK - merit + runningOf(merit) - bonus + runningOf(bonus) - (fees.get(k) ?? 0)   // an accord sale comes after the count (WM-241)
        assert.equal(after[k].finance.negativeMatchdays, afterMoney < 0 ? before[k].finance.negativeMatchdays + 1 : 0, `club ${k} matchday ${md}`)
      }
      if (md === 1) { assert.equal(after[poor].finance.negativeMatchdays, 1); reached = true }
    }
    assert.ok(reached)
  },

  'FIN-009'() {
    const s = fixture('fin-009')
    const w = s.world, d = s.derived
    const at = Object.values(w.clones).filter((c) => c.clubId !== null && ageOf(c, w.season) >= 16).sort((a, b) => a.id - b.id)
    at.slice(0, 20).forEach((c, i) => {
      c.birthSeason = w.season - (20 + i)
      c.seasonStats = { ...c.seasonStats, starts: i % 7, ratingHalves: (i % 7) * (10 + i) }
      c.lastSeason = { starts: (i * 3) % 11, ratingHalves: ((i * 3) % 11) * (11 + (i % 5)) }
      c.contract = i % 5 === 4 ? null : { wageK: 50, untilSeason: w.season + (i % 5), academy: false }
    })
    const low = at.reduce((x, y) => (draftScore(w, d, y.id) < draftScore(w, d, x.id) ? y : x))
    low.birthSeason = w.season - 40
    low.seasonStats = { ...low.seasonStats, starts: 0, ratingHalves: 0 }
    low.lastSeason = { starts: 0, ratingHalves: 0 }
    low.contract = { wageK: 10, untilSeason: w.season, academy: false }
    for (const c of [...at.slice(0, 20), low]) assert.ok(Math.abs(fundamentalValue(w, d, c.id) - vstar(w, d, c)) < 1e-6, `V* of ${c.id}`)
    assert.equal(fundamentalValue(w, d, low.id), 80)
    assert.ok(at.slice(0, 20).some((c) => vstar(w, d, c) > 80), 'clones above the floor')
    // the strongest clone set to 255 everywhere, a prime age and three seasons left sits at the Cr 99.9M ceiling
    const top = Object.values(w.clones).filter((c) => c.clubId !== null && !at.slice(0, 20).includes(c) && c !== low && ['LFW', 'CFW', 'RFW'].includes(c.mainPosition)).sort((a, b) => a.id - b.id)[0]
    assert.ok(top, 'a forward to test the ceiling')
    const entry = d.clones.get(top.id)!
    entry.current.fill(255)
    entry.phases = phaseRatings(entry.current)
    slotValuesInto(entry.phases, entry.proficiency, entry.slotValues)
    d.scores.delete(top.id)
    top.birthSeason = w.season - 25
    top.contract = { wageK: 50, untilSeason: w.season + 2, academy: false }
    assert.ok(4000 * (draftScore(w, d, top.id) / 150) ** 7.25 * roleFactor(top.mainPosition) > 99900, 'the raw value passes the ceiling')
    assert.equal(fundamentalValue(w, d, top.id), 99900)
  },

  'FIN-010'() {
    // the board keeps the user (boardKeepsUser), so no sacking ends the walk
    const s = fixture('fin-010')
    const w = s.world
    for (const c of Object.values(w.clones)) assert.equal(c.marketValueK, Math.round(vstar(w, s.derived, c)), `M of ${c.id} at creation`)
    const twin = copyOf(synthetic, w)
    let steps = 0
    for (;;) {
      const phase = s.world.phase
      const before = valuesOf(s.world)
      // WM-245: a pending transfer moves as the winter window opens, after matchday 19's walk, so a clone that changed club
      // in a matchday's step walks on the contract he held at the matchday (in a window day a purchase moves before the walk)
      const held = new Map(Object.values(s.world.clones).map((c) => [c.id, { clubId: c.clubId, contract: c.contract }]))
      const scores = new Map(Object.values(s.world.clones).map((c) => [c.id, draftScore(s.world, s.derived, c.id)]))
      let step: number
      if (phase.kind === 'matchday') {
        step = phase.next + 21 + (phase.next > 19 ? 10 : 0)
        ok(s, { type: 'play-matchday' })
      } else if (phase.kind === 'summer-window' || phase.kind === 'winter-window') {
        step = phase.day + (phase.kind === 'winter-window' ? 40 : 0)
        advanceDay(s)
        if (phase.kind === 'summer-window') {
          if (phase.day === 1) ok(twin, { type: 'set-tactics', tactics: { tempo: 5, width: 1, pressing: 5, lineHeight: 1, passingStyle: 5, mentality: 3 } })
          if (todaysFriendly(twin.world)) ok(twin, { type: 'play-friendly' })
          advanceDay(twin)
          assert.deepEqual(valuesOf(twin.world), valuesOf(s.world), `the twin's market values after summer day ${phase.day}`)
        }
      } else break
      for (const c of Object.values(s.world.clones)) {
        const h = held.get(c.id)
        const at: Clone = phase.kind === 'matchday' && h && h.clubId !== c.clubId ? { ...c, contract: h.contract } : c
        assert.equal(c.marketValueK, walked(s.world, c, before.get(c.id)!, vstar(s.world, s.derived, at, scores.get(c.id)), step), `M of ${c.id} at step ${step}`)
      }
      steps++
      if (phase.kind === 'matchday' && phase.next === 20) break
    }
    assert.equal(steps, 21 + 19 + 10 + 1)
    const end = fixture('fin-010')
    endSeasonByHand(end)
    const old = new Set(Object.keys(end.world.clones).map(Number))
    ok(end, { type: 'continue' })
    const prospects = Object.values(end.world.clones).filter((c) => !old.has(c.id))
    assert.ok(prospects.length > 0)
    for (const c of prospects) assert.equal(c.marketValueK, Math.round(vstar(end.world, end.derived, { ...c, contract: null })), `M of prospect ${c.id}`)
  },
  'FIN-011'() {
    const s = fixture('fin-011')
    endSeasonByHand(s)
    const before = structuredClone(s.world.clones)
    const events = ok(s, { type: 'continue' })
    const retired = new Set(events.flatMap((e) => (e.type === 'clone-retired' ? [e.cloneId] : [])))
    const ending = Object.values(before).filter((c) => c.clubId !== null && c.contract!.untilSeason === 1 && !retired.has(c.id)).sort((a, b) => a.id - b.id)
    assert.ok(ending.length > 0, 'some contract ends in season 1')
    const news = events.flatMap((e) => (e.type === 'transfer-news' ? [e.item] : []))
    assert.deepEqual(news, ending.map((c) => ({
      season: 2, window: 'rollover', day: 0, kind: 'expiry', cloneId: c.id, fromClubId: c.clubId, toClubId: null, feeK: 0, wageK: c.contract!.wageK, years: 0, name: null,
    })), 'one expiry item per contract ending, in clone id order')
    const ended = new Set(ending.map((c) => c.id))
    for (const c of Object.values(before)) {
      if (retired.has(c.id)) continue
      const now = s.world.clones[c.id]
      if (ended.has(c.id)) {
        assert.deepEqual([now.clubId, now.contract, now.shirt, now.freeSeasons], [null, null, null, 0], `clone ${c.id} is a free agent`)
      } else if (c.clubId !== null) {
        assert.equal(now.clubId, c.clubId, `clone ${c.id} keeps its club`)
        assert.deepEqual(now.contract, c.contract, `clone ${c.id} keeps its contract`)
      } else {
        assert.equal(now.freeSeasons, c.freeSeasons + 1, `free agent ${c.id} counts one more unsigned season`)
      }
    }
  },
  'FIN-012'() {
    // the board keeps the user (boardKeepsUser), so no sacking ends the walk
    const s = fixture('fin-012')
    const w = s.world, user = w.userClubId!
    const eligible = () => clonesAt(w, user).filter((c) => ageOf(c, w.season) >= WM39.eligibleAge).sort((a, b) => a.id - b.id)
    const keepers = eligible().filter((c) => c.role === 'P')
    assert.ok(keepers.length > WM41.roleMin.P)
    for (const c of keepers.slice(WM41.roleMin.P)) released(s, c, 'summer', 1)
    refused(s, keepers[0].id, 'release-not-allowed')   // the role's minimum
    for (let rest = eligible().filter((c) => c.role !== 'P'); eligible().length > WM41.min;) {
      const c = rest.find((x) => eligible().filter((y) => y.role === x.role).length > WM41.roleMin[x.role])!
      released(s, c, 'summer', 1)
      rest = rest.filter((x) => x.id !== c.id)
    }
    const free = eligible().find((c) => eligible().filter((y) => y.role === c.role).length > WM41.roleMin[c.role])!
    refused(s, free.id, 'release-not-allowed')   // the squad's minimum of 22
    const youth = clonesAt(w, user).filter((c) => ageOf(c, w.season) < WM39.eligibleAge).sort((a, b) => a.id - b.id)
    assert.ok(youth.length > 0)
    released(s, youth[0], 'summer', 1)
    const other = clonesAt(w, synthetic.league.clubIds[1])[0]
    const agent = Object.values(w.clones).find((c) => c.clubId === null)!
    refused(s, w.nextCloneId + 5, 'release-not-allowed')
    refused(s, other.id, 'release-not-allowed')
    refused(s, agent.id, 'release-not-allowed')
    refused(s, 1.5, 'invalid-command', false)
    refused(s, String(free.id), 'invalid-command', false)
    while (s.world.phase.kind !== 'matchday') advanceDay(s)
    refused(s, free.id, 'wrong-phase', false)

    const t = fixture('fin-012')
    // a bid for the user's clone holds the matchday until turned down, as on a window day
    while (t.world.phase.kind !== 'winter-window') { if (t.world.phase.kind === 'matchday') { declineBids(t); ok(t, { type: 'play-matchday' }) } else advanceDay(t) }
    released(t, clonesAt(t.world, user).filter((c) => ageOf(c, t.world.season) >= WM39.eligibleAge).sort((a, b) => b.id - a.id)[0], 'winter', 1)

    const u = fixture('fin-012')
    u.world.userClubId = null
    refused(u, free.id, 'no-club', false)
  },
  'FIN-014'() {
    const s = fixture('fin-014')
    endSeasonByHand(s)
    const events = toNextSummer(s)
    const w = s.world, ids = synthetic.league.clubIds
    contractsHeld(w)
    const signed = newsOf(events, 'upkeep')
    assert.ok(signed.length > 0, 'the upkeep signed someone')
    for (const item of signed) {
      const c = w.clones[item.cloneId]
      assert.ok(item.toClubId !== w.userClubId, 'the user has no upkeep')
      assert.equal(c.clubId, item.toClubId)
      assert.deepEqual(c.contract, { wageK: item.wageK, untilSeason: w.season + item.years - 1, academy: false }, `clone ${c.id}'s contract`)
      assert.equal(item.years, preferred(ageOf(c, w.season)))
    }

    // the rule, from summer-window day 1 of season 2
    const t = copyOf(synthetic, w)
    const [short, long, poor] = [ids[3], ids[4], ids[5]]
    const free = (k: ClubId, role: string, keep: number) => {
      for (const c of eligibleAt(t.world, k).filter((x) => x.role === role).slice(keep)) { setClub(t.world, c, null); c.contract = null }
    }
    free(short, 'D', 4)
    free(poor, 'M', 4)
    const extra = Object.values(t.world.clones).filter((c) => c.clubId === null && ageOf(c, t.world.season) >= WM39.eligibleAge).sort((a, b) => a.id - b.id).slice(0, 8)
    for (const c of extra) { setClub(t.world, c, long); c.contract = { wageK: 50, untilSeason: t.world.season + 1, academy: false } }
    assert.ok(eligibleAt(t.world, long).length > WM41.max)
    t.world.clubs[poor].finance.budgetK = -50000
    t.world.clubs[poor].finance.expectedRevenueK = 0
    const rule = structuredClone(t.world)
    const expected = upkeepByRule(rule, t.derived)
    const got = upkeep(t)
    assert.deepEqual(newsOf(got), expected, 'the upkeep by the rule')
    assert.ok(newsOf(got, 'release').some((x) => x.fromClubId === long) && newsOf(got, 'upkeep').some((x) => x.toClubId === poor))
    assert.deepEqual(sameClones(t.world), sameClones(rule), 'clubs, contracts and unsigned seasons as the rule leaves them')
    for (const x of clubsOf(t.world)) assert.deepEqual(t.world.clubs[x].finance, rule.clubs[x].finance, `club ${x}'s finances`)
    contractsHeld(t.world)

    // WM-185's emergency signing
    const u = copyOf(synthetic, w)
    const k = ids[6]
    const keep = new Set<number>()
    for (const [role, n] of [['P', 1], ['D', 3], ['M', 3], ['F', 3]] as const) for (const c of eligibleAt(u.world, k).filter((x) => x.role === role).slice(0, n)) keep.add(c.id)
    for (const c of clonesAt(u.world, k)) c.injuredFor = keep.has(c.id) ? 0 : 5
    const pick = upkeepPick(structuredClone(u.world), u.derived, k, 'D')!
    const wage = demandOf(u.world, u.derived, pick)
    assert.deepEqual(emergencySign(u.world, u.derived, k, 0), [pick.id], 'one defender by the upkeep choice')
    assert.deepEqual(u.world.clones[pick.id].contract, { wageK: wage, untilSeason: u.world.season + preferred(ageOf(pick, u.world.season)) - 1, academy: false })

    // the four-league world: the entry draft's picks at their demand
    const f = fourLeague()
    endSeasonByHand(f)
    const before = structuredClone(f.world.clones)
    const all = toNextSummer(f)
    contractsHeld(f.world)
    const d = buildDerived(f.world)
    const picks = all.flatMap((e) => (e.type === 'entry-drafted' ? [e.cloneId] : []))
    assert.ok(picks.length > 0)
    for (const id of picks) {
      const c = f.world.clones[id], was = before[id]
      const unsigned = was.clubId === null ? was.freeSeasons + 1 : 0
      const wageK = demandOf(w, d, { ...c, clubId: null, freeSeasons: unsigned })
      assert.deepEqual(c.contract, { wageK, untilSeason: f.world.season + preferred(ageOf(c, f.world.season)) - 1, academy: false }, `entry pick ${id}`)
    }
  },

  'FIN-015'() {
    const s = fourLeague(), w = s.world
    const visitor = new Map<ClubId, ClubId>(), points = new Map<ClubId, number>()
    w.seasonState.divisions.forEach((st) => {
      for (const f of schedule(st.positions)) {
        if (f.matchday !== 1) continue
        st.results[f.index] = won(f.index, true)
        visitor.set(f.homeId, f.awayId)
        points.set(f.homeId, 3).set(f.awayId, 0)
      }
    })
    const before = structuredClone(w.clubs)
    payMatchday(s, 1)
    w.divisions.forEach((v, d) => {
      const { pot, price } = economyOf(w, d), n = v.clubIds.length
      const total = v.clubIds.reduce((t, x) => t + before[x].popularity, 0)
      for (const k of v.clubIds) {
        const b = before[k].finance, a = w.clubs[k].finance
        const equal = instalmentOf((pot * SPLIT.equal) / 100 / n, 1)
        const popularity = instalmentOf((pot * SPLIT.popularity * before[k].popularity) / 100 / total, 1)
        const away = visitor.get(k)
        const attendance = away === undefined ? 0 : attendanceOf(before, k, formOf(b.lastPoints), away)
        const tickets = Math.round((attendance * price) / 1000)
        const sponsor = instalmentOf(before[k].sponsor.feeK, 1)   // WM-239
        const commercial = instalmentOf(commercialShareAt(before, v.clubIds, pot, k), 1)   // WM-309
        const want = {
          mediaEqualK: equal, mediaPopularityK: popularity, ticketsK: tickets, sponsorK: sponsor,
          runningK: runningOf(equal + popularity + tickets + sponsor + commercial),
          wagesK: billOf(w, k), attendance, homeMatches: away === undefined ? 0 : 1, mediaMeritK: 0, feesInK: 0, feesOutK: 0, releaseK: 0, startK: 0,
        }
        for (const [line, x] of Object.entries(want)) {
          const key = line as keyof typeof want
          assert.equal(a.season[key] - b.season[key], x, `club ${k} (division ${d}) ${line}`)
        }
        assert.equal(typeof (a.season as G247Ledger).commercialK, 'number', `club ${k} (division ${d}) commercialK is a number`)
        assert.equal(commercialOf(a.season) - commercialOf(b.season), commercial, `club ${k} (division ${d}) commercialK`)
        assert.equal(a.budgetK - b.budgetK, equal + popularity + tickets + sponsor + commercial - want.runningK - want.wagesK, `club ${k} budget`)
        assert.deepEqual(a.lastPoints, [points.get(k)])
        assert.equal(a.negativeMatchdays, a.budgetK < 0 ? 1 : 0)
      }
    })
  },

  'FIN-016'() {
    const s = fourLeague(), w = s.world
    openCups(w)
    const LC = [160, 240, 320, 480, 800, 1200], CC = { entry: 2400, win: 400, draw: 160, semi: 1200, final: 1600, winner: 2000 }
    const LC_DATES = [2, 6, 11, 17, 24, 38], GROUP_DATES = [3, 5, 8, 10, 13, 15], SEMI = 28, FINAL = 39, CONTINENTAL = FIRST_CUP + 4
    const dates = [...new Set([...LC_DATES, ...GROUP_DATES, SEMI, MD, FINAL])].sort((a, b) => a - b)
    const priceOf = (k: ClubId) => economyOf(w, divisionOfClub(w, k)).price
    const level = (index: number): MatchResult => ({ ...won(index, true), homeGoals: 0, awayGoals: 0 })
    const LINES = ['ticketsK', 'cupsK', 'runningK', 'attendance', 'homeMatches'] as const
    const FIXED = ['startK', 'mediaEqualK', 'mediaPopularityK', 'mediaMeritK', 'wagesK', 'feesInK', 'feesOutK', 'releaseK', 'sponsorK'] as const
    let neutral = 0, paid = 0
    for (const md of dates) {
      const matches = drawCupDate(w, md)
      assert.ok(matches.length > 0, `cup matches after matchday ${md}`)
      for (const x of matches) {
        const m = x.index % 3, r = m === 0 ? level(x.index) : won(x.index, m === 1)
        if (x.tie) x.tie.result = { ...r, extraTime: m === 0, ...(m === 0 ? { penaltiesWinner: x.awayId } : {}) }
        else x.group![0].results[x.group![1]] = r
      }
      const before = structuredClone(w.clubs)
      const want = new Map<ClubId, Record<(typeof LINES)[number], number>>()
      const add = (k: ClubId, line: (typeof LINES)[number], v: number) => {
        if (!want.has(k)) want.set(k, { ticketsK: 0, cupsK: 0, runningK: 0, attendance: 0, homeMatches: 0 })
        want.get(k)![line] += v
      }
      const earn = (k: ClubId, line: 'ticketsK' | 'cupsK', v: number) => { add(k, line, v); add(k, 'runningK', Math.round((v * 30) / 100)) }
      for (const x of matches) {
        if (x.neutral) neutral++
        else {
          const attendance = attendanceOf(before, x.homeId, formOf(before[x.homeId].finance.lastPoints), x.awayId)
          earn(x.homeId, 'ticketsK', Math.round((attendance * priceOf(x.homeId)) / 1000))
          add(x.homeId, 'attendance', attendance)
          add(x.homeId, 'homeMatches', 1)
        }
        const share = x.k === CONTINENTAL ? 1 : 0.5
        if (x.k < CONTINENTAL) earn(tieWinner(x.tie!), 'cupsK', LC[LC_DATES.indexOf(md)])
        else if (x.group) {
          const r = x.group[0].results[x.group[1]]!
          if (r.homeGoals === r.awayGoals) { earn(x.homeId, 'cupsK', CC.draw * share); earn(x.awayId, 'cupsK', CC.draw * share) }
          else earn(r.homeGoals > r.awayGoals ? x.homeId : x.awayId, 'cupsK', CC.win * share)
        } else earn(tieWinner(x.tie!), 'cupsK', (md === SEMI ? CC.final : CC.winner) * share)
      }
      for (const c of [0, 1] as const) {
        const share = c === 0 ? 1 : 0.5, st = cupState(w, { kind: 'continental', cup: c })!
        if (md === GROUP_DATES[0]) for (const k of st.groups!.flatMap((g) => g.clubIds)) earn(k, 'cupsK', CC.entry * share)
        if (md === GROUP_DATES[5]) st.groups!.forEach((_, g) => cupGroupTable(w, st.cup, g).slice(0, 2).forEach((row) => earn(row.clubId, 'cupsK', CC.semi * share)))
      }
      payCupDate(s, md, matches)
      for (const k of clubsOf(w)) {
        const b = before[k].finance, a = w.clubs[k].finance, x = want.get(k) ?? { ticketsK: 0, cupsK: 0, runningK: 0, attendance: 0, homeMatches: 0 }
        const got = (l: typeof a.season, line: (typeof LINES)[number]) => (line === 'cupsK' ? (l.cupsK ?? 0) : l[line])
        for (const line of LINES) assert.equal(got(a.season, line) - got(b.season, line), x[line], `club ${k} after matchday ${md}: ${line}`)
        for (const line of FIXED) assert.equal(a.season[line], b.season[line], `club ${k} after matchday ${md}: ${line} unchanged`)
        assert.equal(commercialOf(a.season), commercialOf(b.season), `club ${k} after matchday ${md}: commercialK unchanged`)
        assert.equal(a.budgetK - b.budgetK, x.ticketsK + x.cupsK - x.runningK, `club ${k} after matchday ${md}: budget`)
        paid += x.cupsK
      }
    }
    assert.equal(neutral, 6, 'four league-cup finals and two continental finals at a neutral venue')
    assert.ok(paid > 0)
    for (const k of clubsOf(w)) {
      const l = w.clubs[k].finance.season
      l.sponsorK = 100 + k   // WM-239's line, set by hand
      ;(l as G247Ledger).commercialK = 200 + k   // WM-309's line, set by hand
      assert.equal(revenueK(l), l.mediaEqualK + l.mediaPopularityK + l.mediaMeritK + l.ticketsK + (l.cupsK ?? 0) + 100 + k + 200 + k, `club ${k}: revenueK counts the cups, sponsor and commercial lines`)
    }
  },

  'FIN-017'() {
    const s = fourLeague(), w = s.world
    endSeasonByHand(s)
    for (const k of clubsOf(w)) w.clubs[k].finance.season.ticketsK = 1000 + k
    const before = structuredClone(w.clubs)
    const was = new Map(clubsOf(w).map((k) => [k, divisionOfClub(w, k)]))
    const oldPrice = new Map(clubsOf(w).map((k) => [k, economyOf(w, was.get(k)!).price]))
    toNextSummer(s)
    let moved = 0, entered = 0
    for (const k of clubsOf(w)) {
      const f = w.clubs[k].finance, d = divisionOfClub(w, k)
      if (!(k in before)) {
        entered++
        assert.equal(d % 2, 1, `entering club ${k} in a Liga Secunda`)
        assert.equal(f.season.startK, 9600, `entering club ${k}'s budget`)
        assert.equal(f.expectedRevenueK, seasonOneRevenue(w, k), `entering club ${k}'s expected revenue`)
      } else if (d !== was.get(k)) {
        moved++
        assert.equal(f.season.startK, before[k].finance.budgetK, `moved club ${k} keeps its budget`)
        assert.equal(f.expectedRevenueK, Math.round(mediaEstimate(w, k) + ((1000 + k) * economyOf(w, d).price) / oldPrice.get(k)!) + sponsorFee(w, k), `moved club ${k}'s expected revenue`)
      } else assert.equal(f.expectedRevenueK, before[k].finance.expectedRevenueK, `club ${k}'s expected revenue unchanged`)
    }
    assert.deepEqual([moved, entered], [24, 12])
  },
  'FIN-018'() {
    const s = fixture('fin-018')
    checkSponsorsAtCreation(s.world)
    checkCreation(s.world, synthetic)
    const f = fourLeague()
    checkSponsorsAtCreation(f.world)
    checkCreation(f.world, official())
  },

  'FIN-019'() {
    const { s, played } = fin005()
    const trophies = trophiesOf(s.world)
    for (const k of clubsOf(s.world)) {
      const fee = played[0].before[k].sponsor.feeK
      assert.ok(fee > 0, `club ${k}'s fee`)
      let paid = 0
      for (const { md, before, after } of played) {
        const step = after[k].finance.season.sponsorK - before[k].finance.season.sponsorK - (md === MD ? (trophies.get(k) ?? 0) * bonusOf(fee) : 0)
        assert.equal(step, Math.round((fee * md) / MD) - Math.round((fee * (md - 1)) / MD), `club ${k} matchday ${md}'s instalment`)
        assert.ok(Math.abs(step - fee / MD) < 1, `club ${k} matchday ${md}'s instalment within 1 k of fee / 38`)
        paid += step
      }
      assert.equal(paid, fee, `club ${k}'s 38 instalments sum to its fee`)
      assert.equal(s.world.clubs[k].finance.season.sponsorK, fee + (trophies.get(k) ?? 0) * bonusOf(fee), `club ${k}'s sponsor line`)
    }
  },

  'FIN-020'() {
    // the fixture: the champion alone
    const t = fixture('fin-020'), tw = t.world, tBefore = structuredClone(tw.clubs)
    const champion = Math.min(...tw.divisions[0].clubIds) as ClubId
    const tEvents = endSeasonByHand(t)
    assert.deepEqual(tEvents.filter((e) => e.type === 'sponsor-bonus'), [{ type: 'sponsor-bonus', clubId: champion, amountK: bonusOf(tBefore[champion].sponsor.feeK), trophies: 1 }])
    // the four-league world with its cups played by hand: each final's winner by the result set
    const s = fourLeague(), w = s.world
    openCups(w)
    const DATES = [2, 3, 5, 6, 8, 10, 11, 13, 15, 17, 24, 28, MD, 39]
    const finals = new Map<number, ClubId>()
    for (const md of DATES) {
      const matches = drawCupDate(w, md)
      for (const x of matches) {
        const m = x.index % 3
        const r: MatchResult = m === 0 ? { ...won(x.index, true), homeGoals: 0, awayGoals: 0 } : won(x.index, m === 1)
        if (x.tie) {
          x.tie.result = { ...r, extraTime: m === 0, ...(m === 0 ? { penaltiesWinner: x.awayId } : {}) }
          finals.set(x.k, m === 1 ? x.homeId : x.awayId)   // the cup's last tie is its final
        } else x.group![0].results[x.group![1]] = r
      }
      payCupDate(s, md, matches)
    }
    assert.equal(finals.size, 6, 'four league cups and two continental cups')
    const before = structuredClone(w.clubs)
    const events = endSeasonByHand(s)
    const trophies = new Map<ClubId, number>()
    for (const k of [...w.divisions.map((v) => Math.min(...v.clubIds) as ClubId), ...finals.values()]) trophies.set(k, (trophies.get(k) ?? 0) + 1)
    const meritPaid = new Map(events.flatMap((e) => (e.type === 'merit-paid' ? [[e.clubId, e.amountK] as const] : [])))
    const want = [...trophies].sort((a, b) => a[0] - b[0]).map(([k, n]) => ({ type: 'sponsor-bonus', clubId: k, amountK: n * bonusOf(before[k].sponsor.feeK), trophies: n }))
    assert.deepEqual(events.filter((e) => e.type === 'sponsor-bonus'), want, 'one bonus per trophy, clubs in ascending id')
    for (const k of clubsOf(w)) {
      const bonus = (trophies.get(k) ?? 0) * bonusOf(before[k].sponsor.feeK), merit = meritPaid.get(k)!
      const a = w.clubs[k].finance, b = before[k].finance
      assert.equal(a.season.sponsorK - b.season.sponsorK, bonus, `club ${k}'s sponsor line`)
      assert.equal(a.season.runningK - b.season.runningK, runningOf(bonus) + runningOf(merit), `club ${k}'s running costs`)
      assert.equal(a.budgetK - b.budgetK, bonus - runningOf(bonus) + merit - runningOf(merit), `club ${k}'s budget`)
      assert.equal(a.expectedRevenueK, revenueOf(a.season), `club ${k}'s expected revenue counts the bonus`)
    }
  },

  'FIN-021'() {
    const s = fourLeague(), w = s.world
    endSeasonByHand(s)
    const afterSummary = structuredClone(w.clubs)
    const before = structuredClone(w.clubs)
    const was = new Map(clubsOf(w).map((k) => [k, divisionOfClub(w, k)]))
    const events = toNextSummer(s)
    assert.equal(w.season, 2)
    const entering = events.flatMap((e) => (e.type === 'club-entered' ? [e.clubId] : []))
    const isNew = new Set(entering)
    const held = w.leagues.map((l) => new Set(l.clubIds.filter((k) => !isNew.has(k)).map((k) => before[k].sponsor.brand)))
    const want: unknown[] = []
    for (const k of entering) {
      const league = w.leagues.findIndex((l) => l.clubIds.includes(k))
      const brand = brandAt(stream(w.seed, 'sponsor', 2, k).next(), held[league])
      held[league].add(brand)
      const deal = { brand, feeK: sponsorFee(w, k), until: 4 }
      assert.deepEqual(w.clubs[k].sponsor, deal, `entering club ${k}'s sponsor`)
      want.push({ type: 'sponsor-signed', clubId: k, ...deal, renewal: false })
    }
    let renewed = 0, moved = 0
    for (const k of clubsOf(w).filter((x) => !isNew.has(x))) {
      const old = before[k].sponsor, change = was.get(k) !== divisionOfClub(w, k)
      if (old.until < 2 || change) {
        const deal = { brand: old.brand, feeK: sponsorFee(w, k, afterSummary[k].popularity), until: 4 }
        assert.deepEqual(w.clubs[k].sponsor, deal, `club ${k}'s renewal`)
        want.push({ type: 'sponsor-signed', clubId: k, ...deal, renewal: true })
        renewed++
        if (change) moved++
      } else assert.deepEqual(w.clubs[k].sponsor, old, `club ${k} keeps its contract`)
    }
    assert.deepEqual(events.filter((e) => e.type === 'sponsor-signed'), want, 'the entering clubs in their order, then the renewals in ascending id')
    assert.ok(renewed > moved && moved === 24 && entering.length === 12, `${renewed} renewals, ${moved} moved, ${entering.length} entering`)
    w.leagues.forEach((l, i) => assert.equal(new Set(l.clubIds.map((k) => w.clubs[k].sponsor.brand)).size, l.clubIds.length, `league ${i}'s brands are distinct`))
  },

  'FIN-022'() {
    let scaled = 0
    for (const s of [fixture('fin-022'), fourLeague()]) {
      const w = s.world, factors = seasonOneFactors(w, s.derived)
      for (const k of clubsOf(w)) {
        const f = factors.get(k)!, senior = clonesAt(w, k).filter((c) => c.contract && !c.contract.academy)
        for (const c of senior) assert.equal(c.contract!.wageK, seasonOneWage(s.world, s.derived, c, f), `clone ${c.id} at club ${k} (f = ${f})`)
        if (f === 1) { assert.ok(roomOf(w, k) >= 0, `club ${k}'s room at demand`); continue }
        scaled++
        assert.ok(f > 0 && f < 1, `club ${k}'s factor ${f}`)
        const floorLeft = senior.reduce((t, c) => t + Math.max(0, WM96.min - demandOf(s.world, s.derived, c) * f), 0)
        assert.ok(roomOf(w, k) >= -MD * floorLeft - 1e-6, `club ${k}'s room ${roomOf(w, k)} beyond the 3k floor's ${-MD * floorLeft}`)
        assert.ok(roomOf(w, k) < MD * senior.length, `club ${k}'s room is about 0 (${roomOf(w, k)})`)
      }
    }
    assert.ok(scaled > 0, 'some club scaled its wages')
  },
  'FIN-023'() {
    const s = fixture('fin-023')
    toMatchdayOne(s)
    const k = synthetic.league.clubIds[5] as ClubId
    s.world.clubs[k].finance.budgetK = DEEP_K
    for (let md = 1; md < WM241.matchdays; md++) {
      assert.deepEqual(ordersIn(playAccord(s)).filter((e) => e.clubId === k), [], `no event after ${md} matchdays below`)
      assert.equal(s.world.clubs[k].finance.debtMatchdays, md)
    }
    assert.deepEqual(ordersIn(playAccord(s)).filter((e) => e.clubId === k), [{ type: 'sale-order', clubId: k, stage: 'issued', matchdays: WM241.window, cloneId: null, buyerId: null, feeK: 0 }])
    for (let i = 1; i < WM241.window; i++) assert.deepEqual(ordersIn(playAccord(s)).filter((e) => e.clubId === k), [])
    const before = structuredClone(s.world)
    const events = playAccord(s)
    const sold = ordersIn(events).find((e) => e.clubId === k)!
    assert.equal(sold.stage, 'sold')
    // the world as the Accord read it after the matchday's money: the clone at its club, the fee in the buyer's budget, every
    // market value before the matchday's walk (WM-107 runs after the Accord), the sold clone's ratings and popularity those of
    // the matchday just played (WM-244's factor reads them)
    const pre = structuredClone(s.world)
    for (const c of Object.values(pre.clones)) if (before.clones[c.id]) c.marketValueK = before.clones[c.id].marketValueK
    const after = s.world.clones[sold.cloneId!]
    pre.clones[sold.cloneId!] = { ...before.clones[sold.cloneId!], seasonStats: after.seasonStats, popularity: after.popularity }
    pre.clubs[k].finance.budgetK -= sold.feeK
    pre.clubs[sold.buyerId!].finance.budgetK += sold.feeK
    assert.equal(sold.cloneId, sellableBy(pre, k)[0].id, 'the most valuable clone')
    const value = fundamentalValue(pre, s.derived, sold.cloneId!)
    // WM-245: the fees a club has committed to its pending arrivals come off its budget and the arrivals count in its squad,
    // as they stood at the matchday: the matchday's talks run after the Accord
    const arrivals = (j: ClubId) => (before.pendingTransfers ?? []).filter((p) => p.buyerId === j)
    const lentOut = (j: ClubId) => Object.values(before.clones).filter((c) => c.loan?.ownerId === j).length   // WM-41: their places stay taken
    const free = (j: ClubId) => pre.clubs[j].finance.budgetK - arrivals(j).reduce((t, p) => t + p.feeK, 0)
    const offer = (j: ClubId) => Math.floor(Math.min(value, WM108.feeShare * Math.max(0, free(j) - (WM108.reservePct / 100) * pre.clubs[j].finance.expectedRevenueK)))
    const bidders = clubsOf(pre).filter((j) => j !== k && j !== pre.userClubId && !pre.clubs[j].finance.saleOrder && eligibleAt(pre, j).length + arrivals(j).length + lentOut(j) < WM41.max)
    const best = bidders.reduce((b, j) => (offer(j) > offer(b) ? j : b), bidders[0])
    assert.equal(sold.buyerId, best)
    assert.equal(sold.feeK, offer(best))
    assert.equal(s.world.clones[sold.cloneId!].clubId, best)
    assert.ok(s.world.clones[sold.cloneId!].contract, 'under contract at the buyer')
    const news = (s.world.news ?? []).filter((n) => n.kind === 'purchase' && n.cloneId === sold.cloneId)
    assert.deepEqual(news.map((n) => [n.window, n.fromClubId, n.toClubId, n.feeK]), [['season', k, best, sold.feeK]])
    assert.equal(s.world.clubs[k].finance.saleOrder, undefined)
    assert.equal(s.world.clubs[k].finance.debtMatchdays, undefined)
    assert.ok(eligibleAt(s.world, k).length >= WM41.min)
    // lifted: the budget back above the line
    const t = fixture('fin-023')
    toMatchdayOne(t)
    t.world.clubs[k].finance.budgetK = DEEP_K
    for (let md = 0; md < WM241.matchdays; md++) playAccord(t)
    assert.ok(t.world.clubs[k].finance.saleOrder)
    t.world.clubs[k].finance.budgetK = 0
    assert.deepEqual(ordersIn(playAccord(t)).filter((e) => e.clubId === k).map((e) => e.stage), ['lifted'])
    assert.equal(t.world.clubs[k].finance.saleOrder, undefined)
    assert.equal(t.world.clubs[k].finance.debtMatchdays, undefined)
    // at the line: not below it (the matchday's money only raises a budget of −Cr 10.0M less its wages; set it after)
    const u = fixture('fin-023')
    toMatchdayOne(u)
    for (let md = 0; md < WM241.matchdays + 1; md++) {
      playAccord(u)
      u.world.clubs[k].finance.budgetK = -WM241.lineK
    }
    assert.equal(u.world.clubs[k].finance.saleOrder, undefined)
  },
  'FIN-024'() {
    const s = fixture('fin-024')
    toMatchdayOne(s)
    const user = s.world.userClubId!
    const none = Object.values(s.world.clones).find((c) => c.clubId === user)!
    const refused = (cmd: Command, code: string) => {
      const hash = worldHash(s.world), r = applyCommand(s, cmd)
      assert.ok(!r.ok, `${cmd.type} accepted`)
      assert.equal(r.rejection.code, code)
      assert.equal(worldHash(s.world), hash)
    }
    refused({ type: 'choose-forced-sale', cloneId: none.id }, 'no-sale-order')
    s.world.clubs[user].finance.budgetK = DEEP_K
    for (let md = 0; md < WM241.matchdays; md++) playAccord(s)
    const d = pendingDecisions(s).find((x) => x.kind === 'sale-order')
    assert.ok(d && d.kind === 'sale-order', 'the order is a decision')
    assert.equal(d.matchdaysLeft, WM241.window)
    assert.deepEqual(d.cloneIds, sellableBy(s.world, user).map((c) => c.id))
    refused({ type: 'play-matchday' }, 'pending-decisions')
    refused({ type: 'choose-forced-sale', cloneId: Object.values(s.world.clones).find((c) => c.clubId !== user && c.clubId !== null)!.id }, 'not-for-sale')
    refused({ type: 'choose-forced-sale', cloneId: 1.5 } as unknown as Command, 'not-for-sale')
    const pick = d.cloneIds[d.cloneIds.length - 1]
    ok(s, { type: 'choose-forced-sale', cloneId: pick })
    assert.equal(pendingDecisions(s).find((x) => x.kind === 'sale-order'), undefined)
    let sold: OrderEvent | undefined
    for (let i = 0; i < WM241.window && !sold; i++) sold = ordersIn(playAccord(s)).find((e) => e.clubId === user && e.stage === 'sold')
    assert.equal(sold?.cloneId, pick)
    assert.notEqual(s.world.clones[pick].clubId, user)
    // WM-147: sold on a matchday, the clone wears a number of his role at its buyer from its arrival
    const buyer = s.world.clones[pick].clubId!, shirt = s.world.clones[pick].shirt
    assert.ok(shirt !== null && shirt >= WM147.min && shirt <= WM147.max, `the sold clone's number ${shirt}`)
    assert.equal(Object.values(s.world.clones).filter((c) => c.clubId === buyer && c.shirt === shirt).length, 1, 'its number is its own at the buyer')
    // the harness plays the user's club with the AI rule
    const h = fixture('fin-024')
    h.harness = { userAi: true }
    toMatchdayOne(h)
    h.world.clubs[user].finance.budgetK = DEEP_K
    const top = sellableBy(h.world, user)[0].id
    const events: EngineEvent[] = []
    for (let md = 0; md < WM241.matchdays + WM241.window; md++) {
      assert.equal(pendingDecisions(h).find((x) => x.kind === 'sale-order'), undefined)
      while (pendingDecisions(h).length) ok(h, harnessAnswer(h))
      events.push(...ok(h, { type: 'play-matchday' }))
    }
    const own = ordersIn(events).find((e) => e.clubId === user && e.stage === 'sold')
    assert.ok(own, 'the Accord sold')
    assert.ok(own.cloneId === top || h.world.clones[top].clubId === user, 'the most valuable clone it may sell')
  },
  'FIN-025'() {
    const { w, d, c } = roleClone('fin-025', 200)
    const scores: number[] = [], values = new Map<string, number>()
    for (const slot of SLOTS) {
      c.mainPosition = slot
      d.scores.delete(c.id)
      scores.push(draftScore(w, d, c.id))
      values.set(slot, fundamentalValue(w, d, c.id))
    }
    assert.ok(scores.every((x) => x === scores[0]), 'draftScore is the same at every slot')
    const atCFW = values.get('CFW')!
    for (const slot of SLOTS) {
      const want = atCFW * roleFactor(slot)
      assert.ok(Math.abs(values.get(slot)! - want) <= 1e-12 * Math.max(1, Math.abs(want)), `${slot}: ${values.get(slot)} against ${want}`)
    }
    const defenders = ['LDF', 'CDF', 'RDF', 'LIB'], midfielders = ['LDM', 'CDM', 'RDM', 'LMF', 'CMF', 'RMF', 'LAM', 'CAM', 'RAM'], forwards = ['LFW', 'CFW', 'RFW']
    assert.ok(defenders.every((x) => values.get('GK')! < values.get(x)!), 'the goalkeeper below every defender')
    assert.ok(midfielders.every((x) => defenders.every((y) => values.get(y)! < values.get(x)!)), 'defenders below every midfielder')
    assert.ok(forwards.every((x) => midfielders.every((y) => values.get(y)! < values.get(x)!)), 'midfielders below every forward')
    assert.ok(Math.abs(atCFW - 4000 * (200 / 150) ** 7.25 * (0.9 + (0.3 * 85) / 255)) < 1e-6, `CFW value ${atCFW}`)
    const entry = d.clones.get(c.id)!
    entry.slotValues.fill(40)
    for (const slot of SLOTS) {
      c.mainPosition = slot
      d.scores.delete(c.id)
      assert.equal(fundamentalValue(w, d, c.id), 80, `${slot} at the floor`)
    }
    entry.slotValues.fill(240)
    c.mainPosition = 'CFW'
    d.scores.delete(c.id)
    assert.equal(fundamentalValue(w, d, c.id), 99900)
    c.mainPosition = 'GK'
    d.scores.delete(c.id)
    const keeper = fundamentalValue(w, d, c.id)
    assert.ok(Math.abs(keeper - 4000 * (240 / 150) ** 7.25 * 0.7) < 1e-6, `goalkeeper ${keeper}`)
    assert.ok(keeper < 99900, 'the goalkeeper below the ceiling')
  },
  'FIN-026'() {
    const { w, d, c } = roleClone('fin-026', 200)
    c.mainPosition = 'CFW'
    const atCFW = fairWage(w, d, c.id)
    assert.ok(Math.abs(atCFW - (625 * (200 / 150) ** 7) / 38) < 1e-9, `CFW fair wage ${atCFW}`)
    for (const slot of SLOTS) {
      c.mainPosition = slot
      const want = atCFW * roleFactor(slot)
      assert.ok(Math.abs(fairWage(w, d, c.id) - want) <= 1e-12 * Math.max(1, Math.abs(want)), `${slot}: ${fairWage(w, d, c.id)} against ${want}`)
    }
    const entry = d.clones.get(c.id)!
    entry.slotValues.fill(120)
    c.mainPosition = 'GK'
    assert.equal(fairWage(w, d, c.id), 100 / 38)
    c.mainPosition = 'CFW'
    assert.ok(fairWage(w, d, c.id) > 100 / 38, 'the forward above the floor')
  },
  'FIN-027'() {
    const keepers = ['fin-027', 'fin-027-b', 'fin-027-c', 'fin-027-d', 'fin-027-e', 'fin-027-f'].map((seed) => {
      const s = fixture(seed)
      toMatchdayOne(s)
      const w = s.world
      const top = Object.values(w.clones).filter((c) => c.clubId !== null && ageOf(c, w.season) >= WM39.eligibleAge)
        .sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id).slice(0, 10)
      assert.equal(top.length, 10)
      return top.filter((c) => c.mainPosition === 'GK').length
    })
    assert.ok(keepers.reduce((a, b) => a + b, 0) <= 10, `goalkeepers among the ten most valuable, by seed: ${keepers.join(', ')}`)
  },
  'FIN-028'() {
    // WM-309: the commercial instalments, at the popularity before each matchday's matches, and their place in running and budget.
    const s = fourLeague(), w = s.world, last = new Map<ClubId, number[]>()
    for (const md of [1, 2]) {
      while (s.world.phase.kind !== 'matchday') advanceDay(s)
      const p = playOne(s, last)
      assert.equal(p.md, md)
      for (const [d, v] of w.divisions.entries()) {
        const { pot } = economyOf(w, d)
        const instalments = new Map<ClubId, number>()
        for (const k of v.clubIds) {
          const b = p.before[k].finance, a = p.after[k].finance
          const commercial = instalmentOf(commercialShareAt(p.before, v.clubIds, pot, k), md)
          assert.equal(typeof (a.season as G247Ledger).commercialK, 'number', `club ${k} matchday ${md}: commercialK is a number`)
          assert.equal(commercialOf(a.season) - commercialOf(b.season), commercial, `club ${k} matchday ${md}: commercial instalment`)
          instalments.set(k, commercialOf(a.season) - commercialOf(b.season))
          const equal = a.season.mediaEqualK - b.season.mediaEqualK
          const popularity = a.season.mediaPopularityK - b.season.mediaPopularityK
          const tickets = a.season.ticketsK - b.season.ticketsK
          const sponsor = a.season.sponsorK - b.season.sponsorK
          const merit = a.season.mediaMeritK - b.season.mediaMeritK
          const cups = (a.season.cupsK ?? 0) - (b.season.cupsK ?? 0)
          const running = runningOf(equal + popularity + tickets + sponsor + commercial) + runningOf(merit) + runningOf(cups)
          // a cup match the club hosted on the matchday's dates pays its tickets apart, its running costs rounded apart (payCupTickets)
          const cupHome = a.season.homeMatches - b.season.homeMatches - (p.home.has(k) ? 1 : 0)
          if (cups === 0 && merit === 0 && cupHome === 0) assert.equal(a.season.runningK - b.season.runningK, running, `club ${k} matchday ${md}: running costs count the commercial instalment`)
          const actualRunning = a.season.runningK - b.season.runningK
          assert.equal(a.budgetK - b.budgetK, equal + popularity + tickets + sponsor + commercial + merit + cups - actualRunning - (p.bills.get(k) ?? 0) + (p.fees.get(k) ?? 0), `club ${k} matchday ${md}: budget counts the commercial instalment`)
          assert.equal(a.budgetK, ledgerBalance(a), `club ${k} matchday ${md}: the ledger sums to the budget`)
          assert.equal(revenueK(a.season), a.season.mediaEqualK + a.season.mediaPopularityK + a.season.mediaMeritK + a.season.ticketsK + (a.season.cupsK ?? 0) + a.season.sponsorK + commercialOf(a.season), `club ${k} matchday ${md}: revenueK counts the commercial line`)
        }
        const sum = [...instalments.values()].reduce((x, y) => x + y, 0)
        const target = (pot * 0.5) / MD
        assert.ok(Math.abs(sum - target) <= 20, `division ${d} matchday ${md}: commercial instalments sum to ${sum}, near ${target}`)
        const top = v.clubIds.reduce((best, k) => (p.before[k].popularity > p.before[best].popularity ? k : best), v.clubIds[0])
        assert.equal(instalments.get(top), Math.max(...instalments.values()), `division ${d} matchday ${md}: the highest-popularity club takes the largest instalment`)
      }
    }
    const rec = engine.recordSeason(s)
    for (const k of clubsOf(s.world)) {
      const l = s.world.clubs[k].finance.season
      const r = rec.finances.find((x) => x.clubId === k)!
      assert.equal((r.ledger as G247Ledger).commercialK, commercialOf(l), `club ${k}: the season record's commercial line`)
      assert.equal(revenueK(l), l.mediaEqualK + l.mediaPopularityK + l.mediaMeritK + l.ticketsK + (l.cupsK ?? 0) + l.sponsorK + commercialOf(l), `club ${k}: revenueK counts the commercial line`)
    }
  },
  'FIN-029'() {
    // WM-43: each division's pot and ticket price are the league revenue factor times their UNSCALED figures.
    // per tier, the sums of the season-1 estimate on the engine and of the estimate at the UNSCALED figures, and the clubs counted
    const tiers = new Map<string, { got: number; want: number; n: number }>()
    const check = (w: World, d: number, before: { pot: number; price: number }, factor: number, figure: { pot: number; price: number }, label: string) => {
      const e = engine.divisionEconomy(w, d)
      assert.equal(e.potK, figure.pot, `division ${d} (${label}): media pot ${e.potK} against ${figure.pot}`)
      assert.ok(Math.abs(e.price - figure.price) <= 1e-9, `division ${d} (${label}): ticket price ${e.price} against ${figure.price}`)
      assert.ok(Math.abs(before.pot * factor - figure.pot) < 1e-6, `division ${d} (${label}): ${before.pot} × ${factor} against ${figure.pot}`)
      assert.ok(Math.abs(before.price * factor - figure.price) < 1e-6, `division ${d} (${label}): ${before.price} × ${factor} against ${figure.price}`)
      const ids = w.divisions[d].clubIds, n = ids.length
      const shares = ids.reduce((t, k) => t + engine.commercialShareK(w, k), 0)
      assert.ok(Math.abs(shares - 0.5 * e.potK) <= 1e-6, `division ${d} (${label}): commercial shares ${shares} against ${0.5 * e.potK}`)
      const total = ids.reduce((t, k) => t + w.clubs[k].popularity, 0), mean = total / n
      const estimate = (k: ClubId) => {
        const p = w.clubs[k].popularity
        return Math.round(before.pot * (SPLIT.equal / 100 / n + (SPLIT.popularity / 100) * (p / total) + SPLIT.merit / 100 / n)
          + (WM108.homeMatches * attendanceAt(w, k, 1, mean) * before.price) / 1000)
          + Math.round(0.18 * ((before.pot * SPONSOR_BASE) / 100 / n) * (p / mean) ** 2.5)
      }
      const sum = tiers.get(label) ?? { got: 0, want: 0, n: 0 }
      sum.want += ids.reduce((t, k) => t + estimate(k), 0)
      sum.got += ids.reduce((t, k) => t + engine.seasonOneRevenueK(w, k), 0)
      sum.n += n
      tiers.set(label, sum)
    }
    check(fixture('fin-029').world, 0, UNSCALED.fixture, LEAGUE_FACTOR.fixture, FIXTURE_ECONOMY, 'fixture')
    const w = fourLeague().world
    w.leagues.forEach((_, l) => {
      const ds = leagueDivisions(w, l)
      assert.equal(ds.length, 2, `league ${l}: two divisions`)
      const names = ['Liga Prima', 'Liga Secunda']
      ds.forEach((d, t) => check(w, d, UNSCALED.tier[t], LEAGUE_FACTOR.tier[t], TIERS[t], names[t]))
    })
    assert.equal(w.divisions.length, 8)
    assert.deepEqual([...tiers].map(([label, { n }]) => [label, n]), [['fixture', 20], ['Liga Prima', 80], ['Liga Secunda', 80]])
    for (const [label, { got, want, n }] of tiers) {
      assert.ok(Math.abs(got - want) <= 0.01 * want, `${label}: mean revenue ${got / n} against the estimate at the unscaled figures ${want / n}`)
    }
  },
  'FIN-030'() {
    const { w, d, c } = roleClone('fin-030', 200)
    c.mainPosition = 'CFW'
    d.scores.delete(c.id)
    const base = fundamentalValue(w, d, c.id)
    assert.ok(base > 160 && base < 49950, `the clone's value ${base} is far from the floor and the ceiling`)
    const cases: [number, number][] = [[0, 1], [1, 0.992], [4, 0.968], [30, 0.76], [37, 0.704], [60, 0.70]]
    for (const [injuredFor, want] of cases) {
      c.injuredFor = injuredFor
      const ratio = fundamentalValue(w, d, c.id) / base
      assert.ok(Math.abs(ratio - want) <= 1e-9, `injuredFor ${injuredFor}: ${ratio} against ${want}`)
    }
    c.injuredFor = 0
    assert.equal(fundamentalValue(w, d, c.id), base, 'back at injuredFor 0')
  },
}
