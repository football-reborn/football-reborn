// Executes specs/market.tsv against packages/engine (the AI market, the transfer list, recovery below zero and the
// transfer news; WM-90, WM-92, WM-94, WM-95, WM-108…WM-113). Every AI choice, limit and offer is recomputed here from the
// WM rules and the engine's primitives (autoLineup, slotValue, draftScore, fundamentalValue, demand), never read back from
// ai/market.ts. Every rejection leaves worldHash, journal and version unchanged.
import { clubsChanged } from '../../packages/engine/src/club-index.ts'   // a fixture that moves clones by hand drops the club index
import assert from 'node:assert/strict'

import * as engine from '../../packages/engine/src/index.ts'
import {
  WM15, WM18, WM34, WM39, WM91, WM92, WM96, WM97, WM99, WM108, WM119, WM275, WM310, WM312,
  ageOf, ambitionZ, applyCommand, autoLineup, buildDerived, committedK, demand, buildPackIndex, createCareer, draftScore, enterSummary, fairWage, freeAgents,
  fundamentalValue, managersOf, matchdayOf, openingLineups, pendingDecisions, schedule, slotValue, stream, worldHash,
  type Clone, type ClubId, type Command, type EngineEvent, type Lineup, type MatchResult, type Negotiation, type PackIndex, type Rejection, type Role,
  type Session, type TransferNews, type World,
} from '../../packages/engine/src/index.ts'
import { LONG_BANDS } from '../../packages/engine/harness/bands.ts'
import { evaluateLong, playCareer, type LongFacts } from '../../packages/engine/harness/long.ts'
import { syntheticRuntimePack, testUser } from '../../packages/engine/test/synthetic-pack.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { mkt014, mkt015 } from '../../packages/engine/test/lively-market-rows.ts'
import { mkt016, mkt017, mkt018, mkt019, mkt020, mkt021 } from '../../packages/engine/test/pre-agreement-rows.ts'
import { mkt022 } from '../../packages/engine/test/replacement-first-rows.ts'
import { mkt023, mkt024, mkt025 } from '../../packages/engine/test/squad-32-rows.ts'
import { mkt026, mkt027, mkt028, mkt029 } from '../../packages/engine/test/in-talks-rows.ts'
import { mkt030, mkt031, mkt032 } from '../../packages/engine/test/listed-bids-rows.ts'
import { mkt033, mkt034 } from '../../packages/engine/test/deadline-waves-rows.ts'
import { mkt036, mkt037, mkt038, mkt039 } from '../../packages/engine/test/market-turns-rows.ts'
import { neg039 } from '../../packages/engine/test/chance-market-rows.ts'
import { squadProblemText } from '../../game/src/components/lineup-text.ts'
import { WM41 as UI_WM41 } from '../../game/src/worker/protocol.ts'

const synthetic = buildPackIndex(syntheticRuntimePack(), 'synthetic')

// MKT-008 checks the feed against the transfer-news events of the world's season after each command; `feed` keeps the career's.
let feed: TransferNews[] | null = null

function ok(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  if (feed) {
    feed.push(...news(r.events))
    // WM-113: the world's news are the season's items; the rollover takes the ended season's out
    assert.deepEqual(s.world.news ?? [], feed.filter((n) => n.season === s.world.season), `${cmd.type}: the feed against the season's transfer-news events`)
  }
  return r.events
}
export function rejected(s: Session, cmd: unknown, code: Rejection['code']): Rejection {
  const before = { hash: worldHash(s.world), journal: s.journal.length, version: s.version }
  const r = applyCommand(s, cmd as Command)
  assert.ok(!r.ok, `${JSON.stringify(cmd)} was accepted, expected ${code}`)
  assert.equal(r.rejection.code, code, `${JSON.stringify(cmd)}: ${JSON.stringify(r.rejection)}`)
  assert.deepEqual({ hash: worldHash(s.world), journal: s.journal.length, version: s.version }, before, `${JSON.stringify(cmd)} changed the session`)
  return r.rejection
}
const copyOf = (pack: PackIndex, world: World): Session => {
  const w = structuredClone(world)
  return { pack, world: w, derived: buildDerived(w), journal: [], version: 0 }
}

// ---------- careers ----------

/** The 20-club career on the synthetic pack after auto-complete-draft: summer-window day 1 of season 1, a fresh copy each call. */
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
/** AI clubs bid for the user's surplus clones from season 1; the bids waiting for the user as seller are turned down. */
export function declineBids(s: Session): void {
  for (const d of pendingDecisions(s)) {
    if (d.kind !== 'negotiation-reply') continue
    if (s.world.market?.negotiations.find((n) => n.id === d.negotiationId)?.sellerId === s.world.userClubId) ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
  }
}
const advance = (s: Session) => { declineBids(s); return ok(s, { type: 'advance-window-day' }) }

const won = (index: number, home: boolean): MatchResult => ({
  fixture: index, homeGoals: home ? 1 : 0, awayGoals: home ? 0 : 1, scorers: [], goalMinutes: [], injuries: [], ratings: { home: [], away: [] },
  lineups: { home: { formation: '4-4-2', starters: [] }, away: { formation: '4-4-2', starters: [] } }, substitutions: [], cards: [], added: [0, 0], shootout: false,
})
/** The season's results set by hand, the clubs in ascending id finishing in that order; the summary entered, continue and the AI's youth picks to the next summer window. */
function toNextSummer(s: Session): EngineEvent[] {
  const w = s.world
  w.divisions.forEach((v, d) => {
    const place = new Map([...v.clubIds].sort((a, b) => a - b).map((k, i) => [k, i]))
    const st = w.seasonState.divisions[d]
    st.results = schedule(st.positions).map((f) => won(f.index, place.get(f.homeId)! < place.get(f.awayId)!))
  })
  w.phase = { kind: 'season-end', stage: { name: 'summary' } }
  enterSummary(s)
  const events = ok(s, { type: 'continue' })
  while (s.world.phase.kind === 'season-end') events.push(...ok(s, { type: 'auto-draft-youth' }))
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return events
}

/**
 * Summer-window day 1 of season 2 from the fixture of `seed`: season 1 played by hand (toNextSummer), each club's expected
 * revenue back at its season-1 estimate (the hand-set season paid no matchday) and every contract ending in season 2 carried
 * one more season, so no renewal is due. A fresh copy each call.
 */
const seasons2 = new Map<string, World>()
function season2(seed: string): Session {
  if (!seasons2.has(seed)) {
    const s = fixture(seed), revenue = new Map(Object.entries(s.world.clubs).map(([k, c]) => [k, c.finance.expectedRevenueK]))
    toNextSummer(s)
    for (const [k, c] of Object.entries(s.world.clubs)) c.finance.expectedRevenueK = revenue.get(k)!
    for (const c of Object.values(s.world.clones)) if (c.contract?.untilSeason === 2) c.contract.untilSeason = 3
    seasons2.set(seed, s.world)
  }
  return copyOf(synthetic, seasons2.get(seed)!)
}

// ---------- helpers ----------

const user = (s: Session): ClubId => s.world.userClubId!
const negs = (s: Session): Negotiation[] => s.world.market?.negotiations ?? []
const age = (s: Session, c: Clone) => ageOf(c, s.world.season)
const eligible = (s: Session, c: Clone) => age(s, c) >= WM39.eligibleAge
const byId = (a: Clone, b: Clone) => a.id - b.id
const others = (s: Session) => Object.values(s.world.clones).filter((c) => c.clubId !== null && c.clubId !== user(s) && eligible(s, c)).sort(byId)
const own = (s: Session) => Object.values(s.world.clones).filter((c) => c.clubId === user(s) && eligible(s, c)).sort(byId)
const news = (events: readonly EngineEvent[]) => events.filter((e) => e.type === 'transfer-news').map((e) => (e as Extract<EngineEvent, { type: 'transfer-news' }>).item)
/** The user's open negotiation waiting for it, by clone. */
const mineFor = (s: Session, c: Clone) => negs(s).find((n) => n.cloneId === c.id && n.buyerId === user(s))!
/** The user answers its own negotiations waiting for it: a fee counter is accepted, a wage ask is offered back at the demand. */
function answerOwn(s: Session): void {
  for (const n of negs(s)) {
    if (n.status !== 'open' || n.buyerId !== user(s) || n.turn !== 'buyer') continue
    if (n.stage === 'fee') ok(s, { type: 'accept', negotiationId: n.id })
    else ok(s, { type: 'counter', negotiationId: n.id, wageK: n.terms!.demandWageK, years: n.terms!.demandYears })
  }
}

// ---------- the rules, recomputed ----------

const MD = 38
const windowOf = (w: World) => (w.phase.kind === 'winter-window' ? 'winter' : 'summer')
// While `unchanged` runs, the world does not move: lineups, squads and wage bills are kept per club.
let kept: Map<World, Map<string, unknown>> | null = null
const keep = <T>(s: Session, key: string, f: () => T): T => {
  if (!kept) return f()
  let mine = kept.get(s.world)
  if (!mine) kept.set(s.world, (mine = new Map()))
  if (!mine.has(key)) mine.set(key, f())
  return mine.get(key) as T
}
/** Runs `f` on a world it does not change, keeping what the recomputed rules read per club. */
export function unchanged<T>(f: () => T): T {
  const outer = kept
  kept ??= new Map()
  try { return f() } finally { kept = outer }
}
/** WM-24's current auto-lineup of a club, AI policy under its manager (WM-228), against its division's strength means (those WM-17 will fix before matchday 1). */
export function lineupOf(s: Session, k: ClubId): Lineup {
  return keep(s, `l${k}`, () => {
    const w = s.world, v = w.divisions.findIndex((x) => x.clubIds.includes(k)), managers = managersOf(w, s.pack)
    const means = w.seasonState.divisions[v].leagueMeans ?? openingLineups(w, s.derived, w.divisions[v].clubIds, v, managers).means
    return autoLineup(w, s.derived, k, means, { rotation: true, competition: v, manager: managers(k) })
  })
}
/** The engine's market day as the career builds it, the AI clubs' managers included (WM-228). */
const dayOf = (s: Session, userAi = false) => engine.marketDay(s.world, s.derived, userAi, managersOf(s.world, s.pack))
const squadOf = (s: Session, k: ClubId): Clone[] => keep(s, `s${k}`, () => Object.values(s.world.clones).filter((c) => c.clubId === k && eligible(s, c)).sort(byId))
const billOf = (s: Session, k: ClubId): number => keep(s, `b${k}`, () => Object.values(s.world.clones).reduce((a, c) => {
  if (!c.contract) return a
  const wage = c.contract.wageK, part = c.loan ? Math.round((wage * c.loan.share) / 100) : wage   // WM-87: a loanee's borrower pays the share, his owner the rest
  return a + (c.clubId === k ? part : c.loan?.ownerId === k ? wage - part : 0)
}, 0))
/** WM-97: aged WM97.unsettledFrom or more, z(ambition) > 0.5 and starts below 30% of the matchdays of this season and the last. */
function unsettledOf(s: Session, c: Clone): boolean {
  const w = s.world
  if (ageOf(c, w.season) < WM97.unsettledFrom) return false
  const md = (w.phase.kind === 'winter-window' ? 19 : 0) + (w.season > 1 ? MD : 0)
  return md > 0 && ambitionZ(c) > 0.5 && (c.seasonStats.starts + c.lastSeason.starts) / md < 0.3
}
const QUOTA = { P: 3, D: 8, M: 8, F: 6 } as const
/**
 * WM-95, WM-112: an AI club's clone is listed when it starts and is paid above the starters' median wage while 38 × the wage
 * bill exceeds 68% of the expected revenue plus the free budget (the budget less the committed fees and 10% of the expected
 * revenue, 0 at least), or starts at 30 or more below 0; a non-starter below 0, or at 30 or more paid above
 * 1.2 × its fair wage, unsettled, paid above the starters' median, or among its role's lowest draftScores beyond the WM-15
 * quota. The user's club lists the clones the user listed, and the AI's too only when the harness plays it.
 */
export const listed = (s: Session, c: Clone): boolean => listReason(s, c) !== null
/** Why WM-95 lists club clone `c`, or null. */
function listReason(s: Session, c: Clone): string | null {
  const w = s.world, k = c.clubId!
  if (k === w.userClubId && c.listed) return 'listed by the user'
  if (k === w.userClubId && !s.harness?.userAi) return null
  if (c.joinedSeason === w.season) return null   // a clone who joined the club this season is on no AI list
  const l = lineupOf(s, k), xi = new Set(l.starters), f = w.clubs[k].finance, broke = f.budgetK < 0
  const median = l.starters.map((id) => w.clones[id].contract?.wageK ?? 0).sort((a, b) => a - b)[5]
  const wage = c.contract?.wageK ?? 0, old = age(s, c) >= 30
  if (xi.has(c.id)) return MD * billOf(s, k) > 0.68 * f.expectedRevenueK + Math.max(0, f.budgetK - committedK(w, k) - 0.1 * f.expectedRevenueK) && wage > median ? 'dear starter' : broke && old ? 'old starter below 0' : null
  if (broke) return 'bench below 0'
  if (old && wage > 1.2 * fairWage(w, s.derived, c.id)) return 'overpaid veteran'
  if (unsettledOf(s, c)) return 'unsettled'
  if (wage > median) return 'bench above the median starter'
  const same = squadOf(s, k).filter((x) => x.role === c.role).sort((a, b) => draftScore(w, s.derived, a.id) - draftScore(w, s.derived, b.id) || a.id - b.id)
  return same.length > QUOTA[c.role] && same.indexOf(c) < same.length - QUOTA[c.role] ? 'surplus' : null
}
/** The talks' period: a window's name, a matchday's `m<n>`. */
const periodOf = (w: World) => (w.phase.kind === 'matchday' ? `m${w.phase.next}` : windowOf(w))
/** Club `k`'s starters and each lineup slot's bench cover, its best eligible non-starter there. */
function coverOf(s: Session, k: ClubId): Set<number> {
  return keep(s, `c${k}`, () => {
    const l = lineupOf(s, k), bench = squadOf(s, k).filter((c) => !l.starters.includes(c.id)), set = new Set<number>(l.starters)
    for (const slot of WM18.formations[l.formation]) {
      let best: Clone | null = null
      for (const b of bench) if (best === null || slotValue(s.derived, b.id, slot) > slotValue(s.derived, best.id, slot)) best = b
      if (best) set.add(best.id)
    }
    return set
  })
}
/** Each of club `k`'s lineup slots' bench-cover slot value, the starter's with no bench. */
function coverValuesOf(s: Session, k: ClubId): number[] {
  const l = lineupOf(s, k), bench = squadOf(s, k).filter((c) => !l.starters.includes(c.id))
  return WM18.formations[l.formation].map((slot, i) => (bench.length ? Math.max(...bench.map((b) => slotValue(s.derived, b.id, slot))) : slotValue(s.derived, l.starters[i], slot)))
}
/** WM-94: the age factor: 1.9 under 21, 1.33 under 25, 1.0 under 29, 0.75 from 29. */
const ageFactor = (a: number) => (a < 21 ? 1.9 : a < 25 ? 1.33 : a < 29 ? 1.0 : 0.75)
/** WM-94: × 1.13 in a window's last 7 days, × 0.95 in the winter window, 1 on a matchday. */
function windowFactor(w: World): number {
  const p = w.phase
  if (p.kind !== 'summer-window' && p.kind !== 'winter-window') return 1
  return (p.kind === 'winter-window' ? 0.95 : 1) * (p.day > (p.kind === 'summer-window' ? 21 : 10) - 7 ? 1.13 : 1)
}
/** WM-94: the selling club's money: 0.6 under an Accord sale order, 0.75 below 0, 0.9 when 38 × its wage bill exceeds 68% of its expected revenue. */
function moneyOf(s: Session, k: ClubId): number {
  const f = s.world.clubs[k].finance
  return f.saleOrder ? 0.6 : f.budgetK < 0 ? 0.75 : MD * billOf(s, k) > 0.68 * f.expectedRevenueK ? 0.9 : 1
}
/** WM-94: 0.79 for a buyer in the poorest quarter of the clubs by expected revenue, 1.33 in the richest, 1 otherwise. */
function buyerOf(s: Session, k: ClubId): number {
  const r = Object.values(s.world.clubs).map((c) => c.finance.expectedRevenueK).sort((a, b) => a - b), x = s.world.clubs[k].finance.expectedRevenueK
  return x < r[Math.floor(r.length / 4)] ? 0.79 : x >= r[Math.floor((3 * r.length) / 4)] ? 1.33 : 1
}
/** WM-94: club clone `c`'s place factor: on its transfer list 0.95 a starter, 0.85 a bench cover, 0.75 otherwise; else 1.3 × (1 + 0.02 × loss) a starter, 1.0 a cover, 0.95 otherwise, at least 1.3 among its club's 3 most valuable. */
export function placeOf(s: Session, c: Clone): number {
  const d = s.derived, k = c.clubId!, l = lineupOf(s, k), i = l.starters.indexOf(c.id), cover = i < 0 && coverOf(s, k).has(c.id)
  if (listed(s, c)) return i >= 0 ? 0.95 : cover ? 0.85 : 0.75
  let place = cover ? 1.0 : 0.95
  if (i >= 0) {
    const slot = WM18.formations[l.formation][i]
    let best = 0
    for (const x of squadOf(s, k)) if (!l.starters.includes(x.id)) best = Math.max(best, slotValue(d, x.id, slot))
    place = 1.3 * (1 + 0.02 * Math.max(0, slotValue(d, c.id, slot) - best))
  }
  const top = [...squadOf(s, k)].sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id).slice(0, 3)
  return top.includes(c) ? Math.max(place, 1.3) : place
}
/** WM-94 without the noise, the unsettled factor and the buyer's wealth: M × place × money × age × window. */
export function estimateOf(s: Session, c: Clone): number {
  return c.marketValueK * placeOf(s, c) * moneyOf(s, c.clubId!) * ageFactor(age(s, c)) * windowFactor(s.world)
}
/**
 * WM-310 (2): the cut of an AI club's listed clone's asking price: 0.10, and 0.05 more for each of its club's money factor
 * below 1, his role holding more eligible clones at the club than WM-15's quota, and his age in WM-94's last band (29 or more).
 */
function askingCutOf(s: Session, c: Clone): number {
  const k = c.clubId!
  const steps = [moneyOf(s, k) < 1, squadOf(s, k).filter((x) => x.role === c.role).length > WM15.quota[c.role], age(s, c) >= 29].filter(Boolean).length
  return Number((WM310.cut + steps * WM310.cutStep).toFixed(10))
}
/**
 * WM-310 (1), (2): club clone `c`'s asking price before rounding, null with none: the user's as he set it; an AI club's listed
 * clone's estimate × (1 − cut)^unsold windows, at least WM310.floor × his market value (or the estimate when it is lower) and WM-99's
 * fee minimum.
 */
function askingOf(s: Session, c: Clone): number | null {
  if (c.clubId === null || !listed(s, c)) return null
  if (c.listed === true) return c.askingK ?? null
  const e = estimateOf(s, c)
  return Math.max(WM99.fee.min, e * (1 - askingCutOf(s, c)) ** (c.listedWindows ?? 0), Math.min(e, WM310.floor * c.marketValueK))
}
/** WM-94 (WM-310): club clone `c`'s price before the buyer's wealth: his asking price when he has one, else the estimate. */
const askOf = (s: Session, c: Clone): number => askingOf(s, c) ?? estimateOf(s, c)
/** WM-94 (WM-310 (4)): buyer `k`'s estimate of club clone `x`'s price: the user's asking price for every buyer, else askOf × k's wealth. */
const feeFor = (s: Session, k: ClubId, x: Clone): number => (x.listed === true && x.askingK !== undefined ? x.askingK : askOf(s, x) * buyerOf(s, k))
/** WM-310 (5): the first-bid factor 1 / (1 + exp(−(ln 9 − 0.3 × t + 0.5 × N))), t the unsold windows, N from stream(seed, 'asking-bid', season, period, buyer, clone). */
const askingBidOf = (s: Session, k: ClubId, x: Clone): number =>
  1 / (1 + Math.exp(-(Math.log(WM310.bidMid) - WM310.bidPerWindow * (x.listedWindows ?? 0) + WM310.bidNoise * stream(s.world.seed, 'asking-bid', s.world.season, periodOf(s.world), k, x.id).normal())))
/** WM-94: the reservation price club clone `c`'s seller draws in a negotiation with `buyer`: askOf × the buyer's wealth × 0.85 unsettled × exp(0.38 × N). */
export function reservationOf(s: Session, c: Clone, buyer: ClubId): number {
  const rng = stream(s.world.seed, 'negotiation', s.world.season, periodOf(s.world), buyer, c.id)
  return askOf(s, c) * buyerOf(s, buyer) * (unsettledOf(s, c) ? 0.85 : 1) * Math.exp(0.38 * rng.normal())
}
/** WM-110: the AI buyer's view of the value, exp(0.45 × N) from stream(seed, 'value-view', season, period, buyer, clone). */
const viewOf = (s: Session, k: ClubId, x: Clone) => Math.exp(0.45 * stream(s.world.seed, 'value-view', s.world.season, periodOf(s.world), k, x.id).normal())
/** WM-110: the bid limit before the view: V* × (1 + 0.02 × gain) × WM-94's age, buyer and window factors. */
const limitOf = (s: Session, k: ClubId, x: Clone, gain: number) =>
  fundamentalValue(s.world, s.derived, x.id) * (1 + 0.02 * Math.max(0, gain)) * ageFactor(age(s, x)) * buyerOf(s, k) * windowFactor(s.world)
/** The standard normal distribution function (Abramowitz and Stegun 7.1.26). */
function phi(x: number): number {
  const t = 1 / (1 + (0.3275911 * Math.abs(x)) / Math.SQRT2)
  const e = 1 - t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-(x * x) / 2)
  return x >= 0 ? (1 + e) / 2 : (1 - e) / 2
}
/** WM-97: clone `c`'s place at club `k`: 2 a starter, 1 a slot's bench cover, 0 otherwise; at a buyer, 2 where it would start, 1 where it beats a slot's cover. */
function placeAt(s: Session, k: ClubId, c: Clone): number {
  const l = lineupOf(s, k), slots = WM18.formations[l.formation], d = s.derived
  if (c.clubId === k) return l.starters.includes(c.id) ? 2 : coverOf(s, k).has(c.id) ? 1 : 0
  if (l.starters.some((y, i) => slotValue(d, c.id, slots[i]) > slotValue(d, y, slots[i]))) return 2
  const cover = coverValuesOf(s, k)
  return slots.some((slot, i) => slotValue(d, c.id, slot) > cover[i]) ? 1 : 0
}
const weight = (a: number, young: number, old: number, youngW: number, oldW: number) => (a <= young ? youngW : a >= old ? oldW : 1)
/** WM-97: the level's age weight: 2.5 up to 21, 1.25 at 26, 0 from 35, linear between. */
const levelWeight = (a: number) => (a <= 21 ? 2.5 : a >= 35 ? 0 : a <= 26 ? 2.5 + ((a - 21) / 5) * (1.25 - 2.5) : 1.25 + ((a - 26) / 9) * (0 - 1.25))
/** WM-97: a club's λ, ln O + ln Rs (WM-23) of its current lineup. */
const lambdaOf = (s: Session, k: ClubId): number => keep(s, `lam${k}`, () => {
  const p = engine.teamPhases(s.world, s.derived, lineupOf(s, k))
  return Math.log(engine.offence(p)) + Math.log(engine.resistance(p))
})
/** WM-97: how idle club clone `x` is, 0 to 1: his starts share against `WM97.idle.share`, 0 with nothing to read. */
function idleOf(s: Session, x: Clone): number {
  const w = s.world
  if (x.clubId === null || x.loan !== undefined || x.joinedSeason === w.season) return 0
  const p = w.phase
  const now = p.kind === 'winter-window' ? WM91.winterAfterMatchday : matchdayOf(p) ?? 0
  const rate = now >= WM97.idle.fromMatchday ? x.seasonStats.starts / now : w.season > 1 ? x.lastSeason.starts / WM34.matchdays : null
  return rate === null ? 0 : Math.min(1, Math.max(0, 1 - rate / WM97.idle.share))
}
/**
 * WM-97: the parts of clone `x`'s score of a move to club `k`, z(ambition) `z`: place and level weighted 0.5 × clamp(1 + z, 0,
 * 2) and by age (level also counts the two lineups' λ and the two divisions' tiers); his place now counts × (1 − idle) and a
 * negative level part × (1 − 0.75 × idle); wage clamp(ln(demand / wage), −1, 1) by age − 0.25 for the move; a free agent's place
 * at k alone and wage 0.5.
 */
function partsOf(s: Session, k: ClubId, x: Clone, z: number, asFree = false): { place: number; level: number; wage: number } {
  const a = age(s, x), amb = 0.5 * Math.min(2, Math.max(0, 1 + z))
  if (x.clubId === null || asFree) return { place: amb * weight(a, 23, 31, 1.3, 0.8) * placeAt(s, k, x), level: 0, wage: 0.5 }
  const w = x.contract?.wageK ?? 0, idle = idleOf(s, x)
  const tier = (c: ClubId) => engine.divisionTier(s.world, engine.divisionOf(s.world, c))
  const level = amb * levelWeight(a) * ((s.world.clubs[k].popularity - s.world.clubs[x.clubId].popularity) / 51
    + (lambdaOf(s, k) - lambdaOf(s, x.clubId)) / 0.1 + (tier(x.clubId) - tier(k)))
  return {
    place: amb * weight(a, 23, 31, 1.3, 0.8) * (placeAt(s, k, x) - placeAt(s, x.clubId, x) * (1 - idle)),
    level: level < 0 ? level * (1 - WM97.idle.level * idle) : level,
    wage: weight(a, 23, 30, 0.7, 1.3) * (w > 0 ? Math.min(1, Math.max(-1, Math.log(demandOf(s, x).wageK / w))) : 1) - 0.25,
  }
}
/**
 * WM-97, WM-109: the chance club `k` gives that clone `x` joins it: Φ((place + level + wage + 1) / σ) at the mean ambition
 * (z 0) with no taste; σ² = 0.5² + 0.3² + (0.7 × (place + level))².
 */
export function joinOf(s: Session, k: ClubId, x: Clone): number {
  const p = partsOf(s, k, x, 0), amb = 0.7 * (p.place + p.level)
  return phi((p.place + p.level + p.wage + 1) / Math.sqrt(0.25 + 0.09 + amb * amb))
}
/** WM-97: the clone's taste for a move this season, the normal of stream(seed, 'taste', season, clone). */
export const seasonTasteOf = (s: Session, c: Clone) => stream(s.world.seed, 'taste', s.world.season, c.id).normal()
/** WM-97: the clone's taste for these talks, the normal drawn third from stream(seed, 'negotiation', season, period, buyer, clone). */
export function talksTasteOf(s: Session, k: ClubId, c: Clone): number {
  const rng = stream(s.world.seed, 'negotiation', s.world.season, periodOf(s.world), k, c.id)
  rng.normal(); rng.next()
  return rng.normal()
}
/**
 * WM-97: clone `x`'s score of a move to club `k` with his own ambition and the two tastes, and his main reason against it: the
 * most negative of place, level, wage and the tastes together ('stay', also when none is negative); he refuses below −1. `asFree`
 * scores a club clone as the free agent he is about to become.
 */
export function refusalOf(s: Session, k: ClubId, x: Clone, talks: number = talksTasteOf(s, k, x), asFree = false): { score: number; reason: string } {
  const p = partsOf(s, k, x, ambitionZ(x), asFree), taste = 0.5 * seasonTasteOf(s, x) + 0.3 * talks
  let reason = 'stay', worst = Math.min(0, taste)
  for (const [r, v] of [['place', p.place], ['level', p.level], ['wage', p.wage]] as const) if (v < worst) { worst = v; reason = r }
  return { score: p.place + p.level + p.wage + taste, reason }
}
export const scoreOf = (s: Session, k: ClubId, x: Clone, asFree = false) => refusalOf(s, k, x, talksTasteOf(s, k, x), asFree).score
/** WM-109: the chance a club needs to open talks: 0.2 for a need, 0.35 for an upgrade, 0.5 for a bench clone. */
const BAR = { need: 0.2, upgrade: 0.35, bench: 0.5 } as const

// ---------- the AI market, recomputed (WM-90, WM-92, WM-108…WM-111) ----------

const MIN = { P: 2, D: 6, M: 6, F: 4 } as const   // WM-41
const ROLES = ['P', 'D', 'M', 'F'] as const
type Need = { kind: 'role-minimum'; role: Role } | { kind: 'squad-minimum' } | { kind: 'upgrade'; starterId: number } | { kind: 'renewal' } | { kind: 'bench'; cloneId: number }
/** An AI club's opening: the clone, the need, the slot-value gain; the seller and the WM-110 bid as the opening found them. */
interface Pick { clone: Clone; need: Need; gain: number; from: ClubId | null; bid: { W: number; offer: number } | null }
const pick = (s: Session, k: ClubId, clone: Clone, need: Need, gain: number): Pick => ({ clone, need, gain, from: clone.clubId, bid: clone.clubId === null ? null : bidOf(s, k, clone, gain) })
const copy = (s: Session): Session => copyOf(s.pack, s.world)
const ais = (s: Session): ClubId[] => (Object.keys(s.world.clubs).map(Number) as ClubId[]).filter((k) => k !== user(s)).sort((a, b) => a - b)
const free = (s: Session): Clone[] => keep(s, 'free', () => Object.values(s.world.clones).filter((c) => c.clubId === null && eligible(s, c)).sort(byId))
const clubClones = (s: Session): Clone[] => keep(s, 'all', () => Object.values(s.world.clones).filter((c) => c.clubId !== null && eligible(s, c)).sort(byId))
const demandOf = (s: Session, c: Clone) => keep(s, `d${c.id}`, () => demand(s.world, s.derived, c.id))
const near = (a: number | null | undefined, b: number, msg: string) => assert.ok(a !== null && a !== undefined && Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), `${msg}: ${a} against ${b}`)
const minBy = <T>(xs: T[], key: (x: T) => number[]): T | null => {
  let best: T | null = null, bk: number[] = []
  for (const x of xs) {
    const k = key(x)
    const i = k.findIndex((v, j) => v !== bk[j])
    if (best === null || (i >= 0 && k[i] < bk[i])) { best = x; bk = k }
  }
  return best
}
/** Club `k`'s `n` eligible clones of role `r` with the highest ids leave it as free agents. */
function shed(s: Session, k: ClubId, r: Role, n: number): Clone[] {
  const out = Object.values(s.world.clones).filter((c) => c.clubId === k && c.role === r && eligible(s, c)).sort(byId).slice(-n)
  for (const c of out) Object.assign(c, { clubId: null, contract: null, shirt: null })
  clubsChanged(s.world)
  s.derived = buildDerived(s.world)
  return out
}
/** No eligible free agent of role `r` is left in the world. */
function dropFree(s: Session, r: Role): void {
  for (const c of Object.values(s.world.clones)) if (c.clubId === null && c.role === r && eligible(s, c)) delete s.world.clones[c.id]
  clubsChanged(s.world)
  s.derived = buildDerived(s.world)
}
/** Club `k`'s budget set so that its WM-108 fee limit is `feeK`. */
const feeLimitAt = (s: Session, k: ClubId, feeK: number) => { const f = s.world.clubs[k].finance; f.budgetK = Math.ceil(feeK / 0.6 + 0.1 * f.expectedRevenueK) }
/** WM-108: reserve 10% of the expected revenue; wage room 0.68 × revenue + 0.15 × the budget above the reserve − 38 × the wage bill; fee limit 0.6 × the budget above the reserve. */
function planOf(s: Session, k: ClubId) {
  const f = s.world.clubs[k].finance, reserveK = 0.1 * f.expectedRevenueK, above = Math.max(0, f.budgetK - reserveK)
  return { reserveK, wageRoomK: 0.68 * f.expectedRevenueK + 0.15 * above - MD * billOf(s, k), feeLimitK: 0.6 * above }
}
/** The clubs holding a fee-stage bid for each club clone, from the day's openings (WM-92). */
type Bids = Map<number, ClubId[]>
/** A club clone with another club's bid open. */
const contested = (x: Clone, bids: Bids) => x.clubId !== null && (bids.get(x.id)?.length ?? 0) > 0
/**
 * WM-92, WM-109, WM-90: club `k` may take `x`: not its own, in no talks, no failed talks with `k` this window, not moved this season,
 * its club left legal or replaced; a club clone with bids open only when listed, from fewer than WM-92's 3 clubs, none of them `k`;
 * whose chance of joining k, from what k sees, is at least the need's bar.
 */
function sellable(s: Session, k: ClubId, x: Clone, talks: Set<number>, failed: Set<string>, bids: Bids = new Map(), bar: number = BAR.need): boolean {
  if (x.clubId === k || failed.has(`${k}:${x.id}`) || joinOf(s, k, x) < bar) return false
  // WM-97: a free agent's signing opens beside other clubs' free-agent talks, up to WM-92's 3 AI talks and none by the same buyer
  if (x.clubId === null) { const by = bids.get(x.id) ?? []; return by.length < WM92.maxBids && !by.includes(k) }
  if (talks.has(x.id)) return false
  const by = bids.get(x.id) ?? []
  if (listed(s, x) ? by.length >= WM92.maxBids || by.includes(k) : by.length > 0) return false
  if (x.joinedSeason === s.world.season) return false
  const sq = squadOf(s, x.clubId)
  if (sq.filter((y) => y.role === x.role).length > MIN[x.role] && sq.length > 22) return true
  // WM-90: an AI seller, or the user's club below 0, sells at its minimum while a free agent of the role can replace the clone
  return (x.clubId !== user(s) || s.world.clubs[x.clubId].finance.budgetK < 0) && free(s).some((y) => y.role === x.role && !talks.has(y.id))
}
/**
 * WM-110: the AI buyer's bid limit W = min(limit × view, the fee limit) for club clone `x` and its first offer min(W, 0.9 ×
 * its estimate of R × view) rounded down, no floor on the market value: none only below 1k. WM-310 (5): for a clone with an
 * asking price A the first offer is min(W, max(WM-99's fee minimum, A × askingBidOf)) rounded down.
 */
function bidOf(s: Session, k: ClubId, x: Clone, gain: number): { W: number; offer: number } | null {
  const view = viewOf(s, k, x)
  const W = Math.min(limitOf(s, k, x, gain) * view, planOf(s, k).feeLimitK)
  const asking = askingOf(s, x)
  const offer = Math.floor(Math.min(W, asking === null ? 0.9 * estimateOf(s, x) * buyerOf(s, k) * view : Math.max(WM99.fee.min, asking * askingBidOf(s, k, x))))
  return offer < 1 ? null : { W, offer }
}
/** WM-95: whether club clone `x` is marked Not for sale and `k`'s bid limit at slot-value gain `gain` is under his floor. */
const belowFloor = (s: Session, k: ClubId, x: Clone, gain: number): boolean =>
  dayOf(s).marked(x) && (bidOf(s, k, x, gain)?.W ?? 0) < engine.notForSaleFloorK(x.marketValueK)
/** WM-109 (1), (2): the free agent of role `r` (any role for null) with the highest draftScore whose demand × 38 fits the wage room, else the lowest demand; with none and a budget of 0 or more, the club clone of that role with the lowest market value within the fee limit, a listed one first. */
function fillPick(s: Session, k: ClubId, r: Role | null, talks: Set<number>, failed: Set<string>, bids: Bids = new Map()): Clone | null {
  const p = planOf(s, k), w = s.world
  const fas = free(s).filter((x) => (r === null || x.role === r) && sellable(s, k, x, talks, failed, bids))
  // WM-97: a free agent in no talks before one in other clubs' talks; then the highest draftScore whose demand fits, else the lowest demand
  for (const inTalks of [false, true]) {
    const pool = fas.filter((x) => talks.has(x.id) === inTalks)
    const fits = pool.filter((x) => MD * demandOf(s, x).wageK <= p.wageRoomK)
    if (fits.length) return minBy(fits, (x) => [-draftScore(w, s.derived, x.id), x.id])
    if (pool.length) return minBy(pool, (x) => [demandOf(s, x).wageK, x.id])
  }
  if (w.clubs[k].finance.budgetK < 0) return null
  // a minimum has no gain, so it never joins another club's talks
  return minBy(clubClones(s).filter((x) => (r === null || x.role === r) && x.marketValueK <= p.feeLimitK && !contested(x, bids) && sellable(s, k, x, talks, failed, bids)), (x) => [listed(s, x) ? 0 : 1, x.marketValueK, x.id])
}
/** A WM-109 candidate: the clone, whether it is on a transfer list (a free agent on none), its slot-value gain and its estimated fee + 38 × demand. */
type Cand = { x: Clone; listed: boolean; gain: number; cost: number }
/** WM-109's order: a listed clone first, then the larger gain, the lower cost and the lower id. */
const better = (a: Cand, b: Cand | null) => !b || (a.listed !== b.listed ? a.listed : a.gain > b.gain || (a.gain === b.gain && (a.cost < b.cost || (a.cost === b.cost && a.x.id < b.x.id))))
/**
 * WM-109: what club `k` adds to the gain of clone `x` in needs (3) and (4) when its lineup is stronger than his club's: 0 up
 * to 30 years, down to −45 at 35 and over, in full from a λ gap of 0.05; 0 for a free agent. It tests and orders the gain; the bid
 * limit reads the gain without it.
 */
function ageTerm(s: Session, k: ClubId, x: Clone): number {
  const point = -9 * Math.min(5, Math.max(0, age(s, x) - 30))
  if (x.clubId === null || point === 0) return 0
  return point * Math.min(1, Math.max(0, (lambdaOf(s, k) - lambdaOf(s, x.clubId)) / 0.05))
}
/**
 * WM-109 (3): the upgrade over one of club `k`'s two weakest starters not already in an upgrade negotiation; a clone in another
 * club's talks only 12 points ahead of the best candidate in none.
 */
function upgradePick(s: Session, k: ClubId, talks: Set<number>, failed: Set<string>, busy: Set<string>, bids: Bids = new Map()): Pick | null {
  const d = s.derived, p = planOf(s, k), l = lineupOf(s, k), slots = WM18.formations[l.formation]
  const starters = l.starters.map((id, i) => ({ id, slot: slots[i], v: slotValue(d, id, slots[i]) })).sort((a, b) => a.v - b.v || a.id - b.id)
  let tries = 0
  for (const t of starters) {
    if (busy.has(`up:${t.id}`)) continue
    if (tries++ >= 2) return null
    let best: Cand | null = null, uncontested: Cand | null = null
    for (const x of [...clubClones(s), ...free(s)]) {
      const raw = slotValue(d, x.id, t.slot) - t.v, gain = raw < 8 ? raw : raw + ageTerm(s, k, x)
      if (gain < 8 || !sellable(s, k, x, talks, failed, bids, BAR.upgrade)) continue
      if (x.clubId !== null && belowFloor(s, k, x, raw)) continue
      const fee = x.clubId === null ? 0 : feeFor(s, k, x), wage = demandOf(s, x).wageK
      // WM-108: a free agent's wage room adds savedFee × the fee limit, as he costs no fee
      const room = p.wageRoomK + (x.clubId === null ? WM108.savedFee * Math.max(0, p.feeLimitK) : 0)
      if (fee > p.feeLimitK || MD * wage > room || (x.clubId !== null && fee > limitOf(s, k, x, raw))) continue
      const cost = fee + MD * wage
      const c: Cand = { x, listed: x.clubId !== null && listed(s, x), gain, cost }
      if (better(c, best)) best = c
      if (!contested(x, bids) && better(c, uncontested)) uncontested = c
    }
    if (best && contested(best.x, bids) && best.gain - (uncontested?.gain ?? 0) < 12) best = uncontested   // WM-109's lead for an upgrade
    if (!best) continue
    const raw = slotValue(d, best.x.id, t.slot) - t.v   // the bid reads the gain on the pitch
    if (best.x.clubId === null || bidOf(s, k, best.x, raw)) return pick(s, k, best.x, { kind: 'upgrade', starterId: t.id }, raw)
  }
  return null
}
/** WM-109: AI club `k`'s one opening of the day for the first need it can serve, given the clones in talks and its open purchases and signings. */
function openingOf(s: Session, k: ClubId, talks: Set<number>, failed: Set<string>, mine: Negotiation[], bids: Bids = new Map()): Pick | null {
  const squad = squadOf(s, k), broke = s.world.clubs[k].finance.budgetK < 0
  if (mine.length >= 3 || squad.length + mine.length >= 30) return null
  const busy = new Set(mine.map((n) => { const x = n.hidden.need!; return x.kind === 'role-minimum' ? `min:${x.role}` : x.kind === 'upgrade' ? `up:${x.starterId}` : x.kind }))
  const role = (id: Negotiation['cloneId']) => s.world.clones[id].role
  const opens = (x: Clone | null, gain: number) => x !== null && (x.clubId === null || bidOf(s, k, x, gain) !== null)
  for (const r of ROLES) {
    if (squad.filter((c) => c.role === r).length + mine.filter((n) => role(n.cloneId) === r).length >= MIN[r] || busy.has(`min:${r}`)) continue
    const x = fillPick(s, k, r, talks, failed, bids)
    if (opens(x, 0)) return pick(s, k, x!, { kind: 'role-minimum', role: r }, 0)
  }
  if (squad.length + mine.length < 22 && !busy.has('squad-minimum')) {
    const x = fillPick(s, k, null, talks, failed, bids)
    if (opens(x, 0)) return pick(s, k, x!, { kind: 'squad-minimum' }, 0)
  }
  if (broke) return null
  return upgradePick(s, k, talks, failed, busy, bids) ?? benchPick(s, k, talks, failed, bids)
}
/**
 * Each club's surplus (WM-109 need (4)): its eligible clones outside its current lineup, a starter only on the user's own
 * list, that are on its transfer list (WM-95) or are no lineup slot's bench cover there (no slot's best eligible non-starter).
 */
function surplus(s: Session): Clone[] {
  return clubClones(s).filter((c) => (c.listed || !lineupOf(s, c.clubId!).starters.includes(c.id)) && (listed(s, c) || !coverOf(s, c.clubId!).has(c.id)))
}
/**
 * WM-109 (4): with no negotiation club `k` opened today, another club's surplus clone whose slot value beats the bench cover
 * of one of k's lineup slots (its best eligible non-starter or clone of its open bench bids there; the starter with no bench) by 8 or more and exceeds the starter
 * in none (a clone on the user's list by more than 0, starting or not), the listed clones first and then the largest such gain, within the fee limit, the wage room and the WM-110 bid limit at a gain of 0; ties to the lower
 * estimate + 38 × demand, then the lower id; a clone in another club's talks only 8 points ahead of the best candidate in none.
 */
function benchPick(s: Session, k: ClubId, talks: Set<number>, failed: Set<string>, bids: Bids = new Map()): Pick | null {
  const w = s.world, d = s.derived, p = planOf(s, k), l = lineupOf(s, k), slots = WM18.formations[l.formation]
  if (negs(s).some((n) => n.buyerId === k && n.kind !== 'renewal' && n.openedDay === (w.phase as { day: number }).day)) return null
  // the bench cover counts the clones of k's open bench bids beside its eligible non-starters
  const bidFor = negs(s).filter((n) => n.status === 'open' && n.buyerId === k && n.hidden.need?.kind === 'bench').map((n) => w.clones[n.cloneId])
  const bench = [...squadOf(s, k).filter((c) => !l.starters.includes(c.id)), ...bidFor]
  const cover = slots.map((slot, i) => (bench.length ? Math.max(...bench.map((b) => slotValue(d, b.id, slot))) : slotValue(d, l.starters[i], slot)))
  const held = slots.map((slot, i) => slotValue(d, l.starters[i], slot))
  let best: Cand | null = null, uncontested: Cand | null = null
  for (const x of surplus(s)) {
    if (x.clubId === k || !sellable(s, k, x, talks, failed, bids, BAR.bench)) continue
    const own = x.listed === true   // a clone on the user's list
    if (!own && slots.some((slot, i) => slotValue(d, x.id, slot) > held[i])) continue
    const gain = Math.max(0, ...slots.map((slot, i) => slotValue(d, x.id, slot) - cover[i])) + ageTerm(s, k, x)
    if (own ? gain <= 0 : gain < 8) continue
    const fee = feeFor(s, k, x), wage = demandOf(s, x).wageK
    if (fee > p.feeLimitK || MD * wage > p.wageRoomK || fee > limitOf(s, k, x, 0)) continue
    const c: Cand = { x, listed: listed(s, x), gain, cost: fee + MD * wage }
    if (better(c, best)) best = c
    if (!contested(x, bids) && better(c, uncontested)) uncontested = c
  }
  if (best && contested(best.x, bids) && best.gain - (uncontested?.gain ?? 0) < 8) best = uncontested
  return best && bidOf(s, k, best.x, 0) ? pick(s, k, best.x, { kind: 'bench', cloneId: best.x.id }, 0) : null
}
/** The AI clubs' openings of window day `day` in the `'window'` stream's order, each club's opening taking its clone out of the market for those after it. */
function dayOpenings(s: Session, talks: Set<number>, order: ClubId[], isAi: (k: ClubId) => boolean, failed: Set<string> = new Set(), open: Bids = new Map()): { buyer: ClubId; pick: Pick }[] {
  const out: { buyer: ClubId; pick: Pick }[] = [], bids: Bids = new Map([...open].map(([id, clubs]) => [id, [...clubs]]))
  unchanged(() => {
    // the AI clubs' day-1 renewals open first (WM-111): their clones are in talks
    if ((s.world.phase as { day: number }).day === 1) for (const k of order) if (isAi(k)) for (const c of renewalsOf(s, k)) talks.add(c.id)
    for (const k of order) {
      if (!isAi(k)) continue
      const mine = negs(s).filter((n) => n.status === 'open' && n.buyerId === k && n.kind !== 'renewal')
      const p = openingOf(s, k, talks, failed, mine, bids)
      if (!p) continue
      out.push({ buyer: k, pick: p })
      // a club clone takes fee-stage bids from different clubs (sellable says which); a free agent also takes up to 3 AI talks (WM-92, WM-97)
      if (p.from === null) talks.add(p.clone.id)
      bids.set(p.clone.id, [...(bids.get(p.clone.id) ?? []), k])
    }
  })
  return out
}
/** The clubs in the order of window day `day`: every club id, ascending, shuffled by stream(seed, 'window', season, window, day). */
function windowOrder(s: Session): ClubId[] {
  const w = s.world, order = (Object.keys(w.clubs).map(Number) as ClubId[]).sort((a, b) => a - b)
  stream(w.seed, 'window', w.season, windowOf(w), (w.phase as { day: number }).day).shuffle(order)
  return order
}
/** The negotiations the AI club opened (not its renewals), by id. */
const openedBy = (s: Session, k: ClubId) => negs(s).filter((n) => n.buyerId === k && n.kind !== 'renewal')
/** One negotiation's opening against the expected pick: kind, need, clone; a purchase with W and the first offer, a signing with 0.9 × demand at the preferred length. */
function assertOpening(s: Session, n: Negotiation, k: ClubId, pick: Pick, first = true): void {
  const what = `club ${k}'s opening`
  assert.deepEqual([n.buyerId, n.cloneId, n.hidden.need, n.sellerId], [k, pick.clone.id, pick.need, pick.from], what)
  if (pick.from === null) {
    assert.equal(n.kind, 'free-agent', what)
    assert.equal(n.hidden.limitK, null, what)
    if (!first) return
    const d = demandOf(s, pick.clone)
    assert.deepEqual([n.terms!.offerWageK, n.terms!.offerYears, n.turn], [Math.max(3, Math.floor(0.9 * d.wageK)), d.years, 'clone'], `${what}: the first wage offer`)
  } else {
    const bid = pick.bid!
    assert.equal(n.kind, 'purchase', what)
    near(n.hidden.limitK, bid.W, `${what}: W`)
    if (first) assert.deepEqual([n.fee!.offerK, n.fee!.round], [bid.offer, 1], `${what}: the first offer`)
  }
}
/**
 * Fixture `seed` with AI club `k` short of a goalkeeper and no goalkeeper free, the user's last calm goalkeeper `g` the
 * cheapest in the world at half its V* and on the user's transfer list (the listed goalkeepers come first): as window day 1 ends `k` bids for `g` (WM-109 (1)), waiting for the user.
 */
function bidForUser(seed: string): { s: Session; k: ClubId; g: Clone; p: Pick } {
  const s = fixture(seed), k = ais(s)[0]
  shed(s, k, 'P', 2)
  dropFree(s, 'P')
  const g = own(s).filter((c) => c.role === 'P' && ambitionZ(c) <= 0.5).at(-1)!
  const rest = clubClones(s).filter((x) => x.role === 'P' && x.id !== g.id).map((x) => x.marketValueK)
  g.marketValueK = Math.min(Math.floor(fundamentalValue(s.world, s.derived, g.id) / 2), Math.min(...rest) - 1)
  g.listed = true
  return { s, k, g, p: pick(s, k, g, { kind: 'role-minimum', role: 'P' }, 0) }
}
/** Runs `f` with no AI club selling a clone to pay for another (WM-312's chance at 0): the rows below recompute WM-109's openings alone. */
function noChase(f: () => void): void {
  const rule = WM312 as unknown as { chance: number }, was = rule.chance
  rule.chance = 0
  try { f() } finally { rule.chance = was }
}
const theBid = (s: Session, g: Clone) => negs(s).find((n) => n.cloneId === g.id && n.kind === 'purchase')!
/** WM-110: the AI buyer's answer to a fee counter, from the negotiation before it. */
function bidAnswer(before: { offerK: number; round: number }, counter: number, W: number, deadline: boolean) {
  if (counter <= W && (deadline || before.round >= 3 || counter - before.offerK <= 0.1 * counter)) return { agree: counter }
  if (deadline) return { close: 'rejected' as const }
  return { offer: Math.max(before.offerK, Math.floor(before.offerK + (Math.min(counter, W) - before.offerK) / 2)), round: before.round + 1 }
}
/** WM-110, WM-111, WM-90: the most AI buyer `k` pays per matchday: the wage room per matchday, plus the current wage for a renewal (no more than that below 0). */
function maxWageOf(s: Session, n: Negotiation): number {
  const k = n.buyerId, broke = s.world.clubs[k].finance.budgetK < 0, room = planOf(s, k).wageRoomK / MD
  if (n.kind === 'renewal') { const own = s.world.clones[n.cloneId].contract!.wageK; return broke ? Math.min(own, room + own) : room + own }
  const minimum = n.hidden.need?.kind === 'role-minimum' || n.hidden.need?.kind === 'squad-minimum'
  return broke ? (minimum ? n.terms!.demandWageK : 0) : room
}
type TermsState = { offerWageK: number; offerYears: number; askWageK: number; round: number; demandWageK: number; demandYears: number }
/** WM-97 then WM-110: the clone answers the AI buyer's wage offer, and the buyer its counter in the same move. */
function termsNext(t: TermsState, rw: number, max: number, deadline: boolean, leastPct: number) {
  // WM-97: 5% more a season short of the preferred length, 6% (preferred 1 or 2), 3% (3) or 0 (4) less a season beyond it, at most 12%; whole floor at least leastPct% of the demand and WM-96's minimum
  const length = t.offerYears > t.demandYears
    ? rw * (1 - Math.min(12, (t.demandYears <= 2 ? 6 : t.demandYears === 3 ? 3 : 0) * (t.offerYears - t.demandYears)) / 100)
    : rw * (1 + 0.05 * (t.demandYears - t.offerYears))
  const floor = Math.max(Math.floor(length), Math.ceil((leastPct / 100) * t.demandWageK), WM96.min)
  if (t.offerWageK >= floor) return { completed: t.offerWageK }
  if (t.offerWageK < (WM97.walkPct / 100) * t.demandWageK || t.round >= WM97.offers) return { close: 'terms' as const }
  const halved = Math.ceil(Math.max(floor, t.askWageK - (t.askWageK - t.offerWageK) / 2))
  const ask = deadline ? floor : Math.max(floor, Math.min(halved, engine.lengthAsk(t.demandWageK, t.offerYears, t.demandYears)))
  if (ask <= max) return { completed: ask }
  if (deadline) return { close: 'terms' as const }
  return { ask, offer: Math.max(t.offerWageK, Math.floor(t.offerWageK + (Math.min(ask, max) - t.offerWageK) / 2)), round: t.round + 1 }
}
/** A negotiation's state against `termsNext`'s answer. */
function assertTerms(s: Session, n: Negotiation, want: ReturnType<typeof termsNext>, what: string): void {
  if ('completed' in want) {
    assert.equal(n.status, 'completed', `${what}: completed at ${want.completed}`)
    const c = s.world.clones[n.cloneId]
    assert.equal(n.kind === 'renewal' ? c.contract!.renewalWageK : c.contract!.wageK, want.completed, `${what}: the wage`)
  } else if ('close' in want) assert.deepEqual([n.status, n.end], ['closed', want.close], what)
  else assert.deepEqual([n.status, n.turn, n.terms!.askWageK, n.terms!.offerWageK, n.terms!.round], ['open', 'clone', want.ask, want.offer, want.round], what)
}
/** WM-111: the clones AI club `k` renews on day 1, ascending id. */
function renewalsOf(s: Session, k: ClubId): Clone[] {
  const w = s.world, sq = squadOf(s, k), xi = new Set(lineupOf(s, k).starters)
  const scores = sq.map((c) => draftScore(w, s.derived, c.id)).sort((a, b) => a - b), median = scores[Math.floor(scores.length / 2)]
  const staying = (r: Role) => sq.filter((x) => x.role === r && x.contract!.untilSeason > w.season).length
  return sq.filter((c) => c.contract!.untilSeason === w.season &&
    (xi.has(c.id) || (age(s, c) <= 23 && draftScore(w, s.derived, c.id) >= median) || staying(c.role) < MIN[c.role]))
}
/** Clone `onto` becomes `from`'s twin, the same in all a clone's football: the same slot values, draftScore, demand and value. */
function twin(s: Session, from: Clone, onto: Clone): void {
  const keys = ['dnaId', 'birthSeason', 'role', 'mainPosition', 'otherPositions', 'foot', 'fidelity', 'realisation', 'devShift', 'declineMult', 'primeShift',
    'longevityShift', 'potential', 'injuredFor', 'freeSeasons', 'condition', 'development', 'seasonStats', 'lastSeason', 'form', 'lastRatings', 'learned', 'marketValueK'] as const
  for (const key of keys) (onto as unknown as Record<string, unknown>)[key] = structuredClone(from[key])
  s.derived = buildDerived(s.world)
}
/** Every eligible clone of every club against the engine's transfer list; the reasons the lists hold. */
function assertLists(s: Session, day: ReturnType<typeof engine.marketDay>): Map<string, number> {
  const reasons = new Map<string, number>()
  unchanged(() => {
    for (const c of clubClones(s)) {
      const why = listReason(s, c)
      assert.equal(engine.isListed(s.world, s.derived, c.id, day), why !== null, `clone ${c.id} of club ${c.clubId}: ${why ?? 'not listed'}`)
      if (why) reasons.set(why, (reasons.get(why) ?? 0) + 1)
    }
  })
  return reasons
}

/** The harness's career of MKT-010 and MKT-011 (playCareer, WM-114): 2 seasons of seed mkt-010-1, the session at season 2's end
 * and, at each matchday 1, the longest current run below Cr 0 of any club and whether the harness plays the user's club.
 * The session handed over at matchday 1 of season 1 takes boardKeepsUser, which the career's options do not carry, so the user keeps
 * his first club and season 2's end finds him with one. */
let career: { session: Session; facts: LongFacts; seen: { negative: number; userAi: boolean }[] } | null = null
function harnessRun(): NonNullable<typeof career> {
  if (!career) {
    const box: { s?: Session } = {}, seen: { negative: number; userAi: boolean }[] = []
    const facts = playCareer(synthetic, 'mkt-010-1', 2, 1, (s) => {
      box.s = s
      s.boardKeepsUser = true
      seen.push({ negative: Math.max(...Object.values(s.world.clubs).map((c) => c.finance.negativeMatchdays)), userAi: s.harness?.userAi === true })
    })
    career = { session: box.s!, facts, seen }
  }
  return career
}
const close = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} vs ${b}`)

// ---------- rows ----------

export const rows: RowExecutors = {
  'NEG-039': neg039,
  // the user's transfer list and need (4)
  'MKT-014': mkt014,
  'MKT-015': mkt015,
  // pending transfers and the matchday market (packages/engine/test/pre-agreement-rows.ts)
  'MKT-016': mkt016,
  'MKT-017': mkt017,
  'MKT-018': mkt018,
  'MKT-019': mkt019,
  'MKT-020': mkt020,
  'MKT-021': mkt021,
  'MKT-022': mkt022,
  'MKT-023': mkt023,
  'MKT-024': mkt024,
  'MKT-026': mkt026,
  'MKT-027': mkt027,
  'MKT-028': mkt028,
  'MKT-029': mkt029,
  'MKT-030': mkt030,
  'MKT-031': mkt031,
  'MKT-032': mkt032,
  'MKT-033': mkt033,
  'MKT-034': mkt034,
  'MKT-036': mkt036,
  'MKT-037': mkt037,
  'MKT-038': mkt038,
  'MKT-039': mkt039,
  'MKT-025'() {
    mkt025()
    // the game's line reads WM-41's range from the protocol's WM41, which equals the engine's
    assert.deepEqual(UI_WM41, { min: engine.WM41.min, max: engine.WM41.max, roleMin: engine.WM41.roleMin })
    for (const count of [33, 21]) {
      assert.equal(squadProblemText({ code: 'squad-size', count }), `The squad has ${count} clones of 16 or more; it needs 22 to 32 by the end of the window.`)
    }
  },
  'MKT-001'() {
    const s = fixture('mkt-001'), w = s.world, ks = ais(s)
    w.clubs[ks[1]].finance.budgetK = 3000             // above 0, below the reserve
    w.clubs[ks[2]].finance.budgetK = -2000            // below 0
    w.clubs[ks[3]].finance.expectedRevenueK = 30000   // a smaller revenue
    for (const k of [user(s), ...ks]) {
      const plan = engine.aiPlan(w, k), want = planOf(s, k)
      for (const key of ['reserveK', 'wageRoomK', 'feeLimitK'] as const) near(plan[key], want[key], `club ${k}'s ${key}`)
    }
    assert.equal(planOf(s, ks[1]).feeLimitK, 0)
    assert.equal(planOf(s, ks[2]).feeLimitK, 0)
    // the fee limit caps the bid limit W: a club short of goalkeepers, none free, buys the cheapest at its fee limit
    const k = ks[0]
    shed(s, k, 'P', 2)
    dropFree(s, 'P')
    const g = minBy(clubClones(s).filter((x) => x.role === 'P' && x.clubId !== k), (x) => [x.marketValueK, x.id])!
    const V = fundamentalValue(w, s.derived, g.id)
    g.marketValueK = Math.min(g.marketValueK, Math.floor(V) - 1)   // still the cheapest; V* above it by more than the budget's rounding
    assert.ok(V > g.marketValueK, `the scenario needs V* above M: ${V} ${g.marketValueK}`)
    feeLimitAt(s, k, g.marketValueK)
    near(engine.aiPlan(w, k).feeLimitK, planOf(s, k).feeLimitK, 'the fee limit')
    engine.aiOpenFor(s, k)
    const [n] = openedBy(s, k)
    assert.ok(n, 'the club opened a purchase')
    assertOpening(s, n, k, pick(s, k, g, { kind: 'role-minimum', role: 'P' }, 0))
    near(n.hidden.limitK, planOf(s, k).feeLimitK, 'W is the fee limit')
    assert.ok(n.hidden.limitK! < V)
  },

  'MKT-002'() {
    const base = fixture('mkt-002'), k = ais(base)[0]
    // (1) a role below its minimum comes before the squad minimum: the free agent of that role with the highest draftScore whose demand fits
    const s = copy(base)
    shed(s, k, 'D', 3)
    shed(s, k, 'M', 1)
    assert.ok(squadOf(s, k).length < 22)
    // the candidates are the free defenders whose chance of joining the club reaches a need's bar (WM-97, WM-109)
    const fd = free(s).filter((x) => x.role === 'D' && joinOf(s, k, x) >= BAR.need), dem = (x: Clone) => demandOf(s, x).wageK
    const top = minBy(fd, (x) => [-draftScore(s.world, s.derived, x.id), x.id])!
    const room = [...fd.map(dem)].sort((a, b) => a - b)[Math.floor(fd.length / 2)]
    assert.ok(dem(top) > room, 'the scenario needs the best free defender above the wage room')
    const f = s.world.clubs[k].finance
    f.budgetK = 0
    f.expectedRevenueK = (MD * (room + billOf(s, k))) / 0.68
    near(planOf(s, k).wageRoomK, MD * room, 'the wage room')
    const fit = minBy(fd.filter((x) => dem(x) <= room), (x) => [-draftScore(s.world, s.derived, x.id), x.id])!
    engine.aiOpenFor(s, k)
    assert.equal(openedBy(s, k).length, 1)
    assertOpening(s, openedBy(s, k)[0], k, pick(s, k, fit, { kind: 'role-minimum', role: 'D' }, 0))
    // (2) no free agent fits: the lowest demand, ties to the lower id
    const s2 = copy(base)
    shed(s2, k, 'D', 1)
    shed(s2, k, 'F', 3)
    s2.world.clubs[k].finance.expectedRevenueK = 1000
    assert.ok(planOf(s2, k).wageRoomK < 0)
    const cheap = minBy(free(s2).filter((x) => x.role === 'F' && joinOf(s2, k, x) >= BAR.need), (x) => [demandOf(s2, x).wageK, x.id])!
    engine.aiOpenFor(s2, k)
    assertOpening(s2, openedBy(s2, k)[0], k, pick(s2, k, cheap, { kind: 'role-minimum', role: 'F' }, 0))
    // (3) no free agent of the role: the club clone of that role with the lowest market value within the fee limit
    const s3 = copy(base)
    shed(s3, k, 'M', 3)
    dropFree(s3, 'M')
    const mids = clubClones(s3).filter((x) => x.role === 'M' && x.clubId !== k && joinOf(s3, k, x) >= BAR.need).sort((a, b) => a.marketValueK - b.marketValueK || a.id - b.id)
    feeLimitAt(s3, k, (mids[0].marketValueK + mids[1].marketValueK) / 2)
    mids[0].marketValueK = mids[1].marketValueK + 1   // the cheapest becomes dearer than the fee limit
    const buy = minBy(mids.filter((x) => x.marketValueK <= planOf(s3, k).feeLimitK), (x) => [x.marketValueK, x.id])!
    assert.notEqual(buy.id, mids[0].id)
    engine.aiOpenFor(s3, k)
    assertOpening(s3, openedBy(s3, k)[0], k, pick(s3, k, buy, { kind: 'role-minimum', role: 'M' }, 0))
    // (4) the same below 0: it buys nothing (WM-112)
    const s4 = copy(base)
    shed(s4, k, 'M', 3)
    dropFree(s4, 'M')
    s4.world.clubs[k].finance.budgetK = -1
    engine.aiOpenFor(s4, k)
    assert.deepEqual(openedBy(s4, k), [], 'a club below 0 buys no clone')
    // (5) every role at its minimum, the squad below 22: the best free agent of any role whose demand fits
    const s5 = copy(base)
    shed(s5, k, 'P', 1); shed(s5, k, 'D', 2); shed(s5, k, 'F', 1)
    assert.equal(squadOf(s5, k).length, 21)
    const best = unchanged(() => fillPick(s5, k, null, new Set(), new Set()))!
    engine.aiOpenFor(s5, k)
    assertOpening(s5, openedBy(s5, k)[0], k, pick(s5, k, best, { kind: 'squad-minimum' }, 0))
    // in the day: the same opening as the window day begins
    const s6 = copy(base)
    shed(s6, k, 'D', 3)
    advance(s6)
    const [n6] = openedBy(s6, k)
    assert.ok(n6, 'the club opened a negotiation on day 1')
    assert.deepEqual(n6.hidden.need, { kind: 'role-minimum', role: 'D' })
  },

  'MKT-003': () => noChase(() => {
    // season 1: a club strengthens its starters from the first summer window on, each time by 8 points or more
    const s1 = fixture('mkt-003'), first = dayOpenings(s1, new Set(), windowOrder(s1), (k) => k !== user(s1))
    advance(s1)
    assert.ok(first.filter((x) => x.pick.need.kind === 'upgrade' && x.pick.gain >= 8).length >= 5, 'upgrades opened in season 1')
    assert.deepEqual(negs(s1).filter((n) => n.kind !== 'loan' && n.kind !== 'renewal').map((n) => [n.buyerId, n.cloneId]), first.map((x) => [x.buyer, x.pick.clone.id]), 'season 1, the openings, in order')
    // season 2, day 1: every AI club's opening in the day's order, each an upgrade or a listed clone's bid recomputed from WM-109
    const s = season2('mkt-003')
    const want = dayOpenings(s, new Set(), windowOrder(s), (k) => k !== user(s))
    advance(s)
    assert.ok(negs(s).every((n) => n.kind !== 'renewal'), 'no renewal is due')
    // WM-275: a loan talk opened the same day is not one of WM-109's openings
    const got = negs(s).filter((n) => n.kind !== 'loan')
    assert.ok(want.filter((x) => x.pick.need.kind === 'upgrade').length >= 5, `upgrades opened: ${want.length}`)
    assert.deepEqual(got.map((n) => [n.buyerId, n.cloneId]), want.map((x) => [x.buyer, x.pick.clone.id]), 'the openings, in order')
    got.forEach((n, i) => assertOpening(s, n, want[i].buyer, want[i].pick, false))
    for (const x of want) {
      assert.ok(x.pick.need.kind === 'upgrade' || x.pick.need.kind === 'bench', x.pick.need.kind)
      if (x.pick.need.kind === 'upgrade') assert.ok(x.pick.gain >= 8)
      else assert.ok(surplus(s).includes(x.pick.clone), 'a bench-cover bid is for another club\'s surplus')
    }
  }),

  'MKT-004'() {
    // the fee: the user, as seller, counters by hand and the AI buyer answers as the next day begins
    const { s, k, g, p } = bidForUser('mkt-004')
    const W = p.bid!.W, at = (x: Session) => theBid(x, g)
    advance(s)
    assertOpening(s, at(s), k, p)
    assert.ok(W >= 2 * at(s).fee!.offerK * 0.7, 'the scenario needs room between the first offer and W')
    const counter = (x: Session, feeK: number, deadline = false) => {
      const n = at(x), before = { offerK: n.fee!.offerK, round: n.fee!.round }
      ok(x, { type: 'counter', negotiationId: n.id, feeK })
      // the club's other goalkeeper talks end before the day advances, so no other goalkeeper joins it and its need for him
      // holds (WM-258)
      for (const m of negs(x)) if (m !== n && m.buyerId === k && m.status === 'open' && x.world.clones[m.cloneId]?.role === 'P') Object.assign(m, { status: 'closed', end: 'walked-away' })
      advance(x)
      const want = bidAnswer(before, feeK, W, deadline)
      if ('agree' in want) assert.deepEqual([n.fee!.agreedK, n.stage], [want.agree, 'terms'], `counter ${feeK}: agreed`)
      else if ('close' in want) assert.deepEqual([n.status, n.end], ['closed', 'rejected'], `counter ${feeK}: closed`)
      else assert.deepEqual([n.status, n.turn, n.fee!.offerK, n.fee!.round, n.fee!.counterK], ['open', 'seller', want.offer, want.round, feeK], `counter ${feeK}: raised`)
      return want
    }
    // above W: a raise toward W; at W with a gap above 10%: a raise toward the counter; from its 3rd offer: agreed
    const a = copy(s)
    assert.ok('offer' in counter(a, Math.ceil(W) + 100))
    assert.ok('offer' in counter(a, Math.floor(W)))
    assert.equal(at(a).fee!.round, 3)
    assert.ok('agree' in counter(a, Math.floor(W)))
    // the AI buyer's first wage offer: 0.9 × demand at the preferred length, the clone's turn
    const dem = demand(a.world, a.derived, g.id), t = at(a).terms!
    assert.deepEqual([t.offerWageK, t.offerYears, at(a).turn, t.round], [Math.max(3, Math.floor(0.9 * dem.wageK)), dem.years, 'clone', 1])
    // a gap of at most 10% at or below W: agreed at once
    const b = copy(s), o1 = at(b).fee!.offerK
    assert.ok(Math.floor(o1 / 0.9) <= W)
    assert.ok('agree' in counter(b, Math.floor(o1 / 0.9)))
    // the deadline day: above W it closes rejected, at or below W it agrees, and personal terms end that day
    for (const [feeK, end] of [[Math.ceil(W) + 1, 'rejected'], [Math.floor(W), 'agreed']] as const) {
      const c = copy(s)
      ;(c.world.phase as { day: number }).day = 20
      const want = counter(c, feeK, true)
      assert.equal('agree' in want ? 'agreed' : 'rejected', end)
      if (end === 'agreed') assert.notEqual(at(c).status, 'open', 'personal terms end on the deadline day')
    }
    // no floor on the market value, so a clone valued at more than twice the buyer's bid limit draws a first offer
    // below 50% of M, as WM-110 gives it
    const { s: d, k: dk, g: dg } = bidForUser('mkt-004')
    dg.marketValueK = Math.ceil(2.2 * unchanged(() => limitOf(d, dk, dg, 0) * viewOf(d, dk, dg)))
    for (const x of clubClones(d)) if (x.role === 'P' && x.id !== dg.id) x.marketValueK = Math.max(x.marketValueK, dg.marketValueK + 1)
    feeLimitAt(d, dk, dg.marketValueK + 1)
    const low = unchanged(() => bidOf(d, dk, dg, 0))!
    assert.ok(low && low.offer < 0.5 * dg.marketValueK, `a first offer below 50% of M: ${JSON.stringify(low)} against ${dg.marketValueK}`)
    engine.aiOpenFor(d, dk)
    assertOpening(d, openedBy(d, dk)[0], dk, pick(d, dk, dg, { kind: 'role-minimum', role: 'P' }, 0))
    // personal terms: every AI renewal of the window, day by day, with one club below 0 and one on a tight wage room
    const W275 = WM275 as unknown as { joinStarter: number; joinCover: number; joinReserve: number }, was275 = { ...W275 }
    Object.assign(W275, { joinStarter: 2, joinCover: 2, joinReserve: 2 })   // the AI's loans held out of the walk, else a loan agreed the same day moves a club's wage room after its renewal's first offer (WM-275, WM-111)
    try {
      const r = fixture('mkt-004'), rk = ais(r)
      for (const c of clubClones(r)) if (c.id % 3 === 0) c.contract!.untilSeason = 1
      r.world.clubs[rk[1]].finance.budgetK = -1000
      // the club below 0 pays its renewing clones 80% of their demand, so its maximum wage (the current wage) is below their counters
      for (const c of clubClones(r)) if (c.clubId === rk[1] && c.contract!.untilSeason === 1) c.contract!.wageK = Math.max(3, Math.floor(0.8 * demand(r.world, r.derived, c.id).wageK))
      r.world.clubs[rk[2]].finance.expectedRevenueK = (MD * billOf(r, rk[2])) / 0.68 + 400
      const firsts = new Map<number, TermsState>()
      for (const k of rk) for (const c of renewalsOf(r, k)) {
        const dm = demand(r.world, r.derived, c.id), first = Math.max(3, Math.floor(0.9 * dm.wageK))
        firsts.set(c.id, { offerWageK: k === rk[1] ? Math.min(first, c.contract!.wageK) : first, offerYears: dm.years, askWageK: dm.wageK, round: 1, demandWageK: dm.wageK, demandYears: dm.years })
      }
      const maxes = new Map<number, number>()
      const branches = new Set<string>()
      let before = new Map<number, TermsState>()
      for (let day = 1; r.world.phase.kind === 'summer-window' && day < 21; day++) {
        const deadline = day + 1 === 21
        const open = negs(r).filter((n) => n.kind === 'renewal' && n.status === 'open')
        for (const n of open) maxes.set(n.id, maxWageOf(r, n))
        advance(r)
        for (const n of negs(r).filter((x) => x.kind === 'renewal' && (x.openedDay === day || before.has(x.id)))) {
          const pre = n.openedDay === day ? firsts.get(n.cloneId)! : before.get(n.id)!
          if (n.openedDay === day) { maxes.set(n.id, maxWageOf(r, n)); assert.ok(pre, `renewal of ${n.cloneId} expected`) }
          const want = termsNext(pre, n.hidden.reservationWageK!, maxes.get(n.id)!, deadline, n.hidden.leastPct ?? WM97.leastPct)
          branches.add(Object.keys(want).join())
          assertTerms(r, n, want, `day ${day}, renewal ${n.id}`)
        }
        before = new Map(negs(r).filter((n) => n.kind === 'renewal' && n.status === 'open').map((n) => [n.id, { ...n.terms! } as TermsState]))
      }
      for (const b of ['completed', 'close', 'ask,offer,round']) assert.ok(branches.has(b), `the walk reached ${b}: ${[...branches]}`)
    } finally { Object.assign(W275, was275) }
  },

  'MKT-005'() {
    const s = fixture('mkt-005'), w = s.world, ks = ais(s)
    // a wage bill above 68% of the revenue; below 0; a surplus of defenders; an overpaid veteran; a bench clone paid above the median starter
    w.clubs[ks[0]].finance.expectedRevenueK = (MD * billOf(s, ks[0])) / 0.68 - 1
    w.clubs[ks[0]].finance.budgetK = 0.1 * w.clubs[ks[0]].finance.expectedRevenueK   // its budget at its reserve, so its free budget carries none of the bill above the line
    w.clubs[ks[1]].finance.budgetK = -1
    for (const c of free(s).filter((x) => x.role === 'D').slice(0, 3)) Object.assign(c, { clubId: ks[2], contract: { wageK: 20, untilSeason: 2, academy: false } })
    clubsChanged(s.world)
    s.derived = buildDerived(w)
    const bench = (k: ClubId) => unchanged(() => squadOf(s, k).filter((c) => !lineupOf(s, k).starters.includes(c.id)))
    const vet = bench(ks[3])[0]
    vet.birthSeason = w.season - 32
    s.derived = buildDerived(w)
    vet.contract!.wageK = Math.ceil(2 * fairWage(w, s.derived, vet.id))
    const dear = bench(ks[4]).find((c) => age(s, c) < 30)!
    dear.contract!.wageK = 400
    s.derived = buildDerived(w)
    for (const c of own(s)) c.contract!.wageK = 500   // the user's club lists none
    const reasons = assertLists(s, dayOf(s))
    for (const why of ['dear starter', 'old starter below 0', 'bench below 0', 'overpaid veteran', 'bench above the median starter', 'surplus']) {
      assert.ok(reasons.has(why), `a clone listed as ${why}: ${JSON.stringify([...reasons])}`)
    }
    assert.ok(own(s).every((c) => !engine.isListed(w, s.derived, c.id, dayOf(s))), 'the user\'s club lists none')
    // below 0, a starter under 30 stays off the list
    assert.ok(unchanged(() => squadOf(s, ks[1]).some((c) => lineupOf(s, ks[1]).starters.includes(c.id) && age(s, c) < 30 && !listed(s, c))))
    // the harness plays the user's club with the same rule
    const h = copy(s)
    h.harness = { userAi: true }
    const hr = assertLists(h, dayOf(h, true))
    assert.ok(own(h).some((c) => engine.isListed(h.world, h.derived, c.id, dayOf(h, true))), 'under the harness the user\'s club lists')
    assert.ok(hr.size >= reasons.size)
    // season 2: an ambitious bench clone that has hardly played is unsettled and listed
    const s2 = season2('mkt-005')
    assert.ok(assertLists(s2, dayOf(s2)).has('unsettled'), 'a clone listed as unsettled')
    // a listed clone's reservation price has a listed place, 0.85 as a slot's bench cover and 0.75 otherwise (WM-94)
    const c = unchanged(() => clubClones(s).find((x) => x.clubId === ks[2] && listReason(s, x) === 'surplus'))!
    const est = unchanged(() => estimateOf(s, c)), cover = unchanged(() => coverOf(s, ks[2]).has(c.id))
    ok(s, { type: 'open-negotiation', cloneId: c.id, feeK: Math.ceil(0.6 * c.marketValueK) })
    near(negs(s).at(-1)!.hidden.reservationK, unchanged(() => reservationOf(s, c, user(s))), 'R of a listed clone')
    near(est, (cover ? 0.85 : 0.75) * c.marketValueK * unchanged(() => moneyOf(s, ks[2])) * ageFactor(age(s, c)) * windowFactor(w), 'its place')
  },

  'MKT-009': () => noChase(() => {
    const s = fixture('mkt-009'), ks = ais(s)
    const short = ks.filter((_, i) => i % 3 === 0)
    for (const k of short) shed(s, k, 'D', 3)
    const order = windowOrder(s)
    assert.notDeepEqual(order, [...order].sort((a, b) => a - b), 'the day\'s order is not the ascending one')
    const h = copy(s)
    const want = dayOpenings(s, new Set(), order, (k) => k !== user(s))
    const mins = want.filter((x) => x.pick.need.kind === 'role-minimum')   // another club's need (4) may bid for a listed clone
    assert.deepEqual(mins.map((x) => x.buyer), order.filter((k) => short.includes(k)), 'every short club opens, in the day\'s order')
    const best = minBy(free(s).filter((x) => x.role === 'D'), (x) => [-draftScore(s.world, s.derived, x.id), x.id])!
    advance(s)
    // WM-275: a loan talk opened the same day is not one of WM-109's openings
    const got = negs(s).filter((n) => n.kind !== 'renewal' && n.kind !== 'loan')
    assert.deepEqual(got.map((n) => [n.buyerId, n.cloneId]), want.map((x) => [x.buyer, x.pick.clone.id]), 'the openings, in the day\'s order')
    got.forEach((n, i) => assertOpening(s, n, want[i].buyer, want[i].pick, false))
    const first = got.find((n) => n.buyerId === mins[0].buyer)!
    if (planOf(s, mins[0].buyer).wageRoomK >= MD * demandOf(s, best).wageK) assert.equal(first.cloneId, best.id, 'the first short club in the order takes the best free defender')
    // the harness plays the user's club in its place of the same order; the AI clubs keep theirs
    h.harness = { userAi: true }
    shed(h, user(h), 'D', 3)
    const hw = dayOpenings(h, new Set(), order, () => true)
    assert.deepEqual(hw.filter((x) => x.pick.need.kind === 'role-minimum').map((x) => x.buyer), order.filter((k) => short.includes(k) || k === user(h)))
    advance(h)
    // WM-275: a loan talk opened the same day is not one of WM-109's openings
    assert.deepEqual(negs(h).filter((n) => n.kind !== 'renewal' && n.kind !== 'loan').map((n) => [n.buyerId, n.cloneId]), hw.map((x) => [x.buyer, x.pick.clone.id]))
  }),

  'MKT-006'() {
    const s = fixture('mkt-006'), w = s.world, ks = ais(s)
    for (const c of clubClones(s)) if (c.id % 3 === 0) c.contract!.untilSeason = 1
    for (const c of squadOf(s, ks[0])) if (c.role === 'D') c.contract!.untilSeason = 1   // no defender stays beyond the season
    for (const c of own(s)) c.contract!.untilSeason = 1
    w.clubs[ks[1]].finance.budgetK = -1000
    const want = unchanged(() => ks.flatMap((k) => renewalsOf(s, k).map((c) => [k, c.id])))
    assert.ok(want.length >= 40, `renewals: ${want.length}`)
    assert.ok(unchanged(() => squadOf(s, ks[0]).filter((c) => c.role === 'D').every((c) => renewalsOf(s, ks[0]).includes(c))), 'every defender of a club short of them')
    const kinds = unchanged(() => {
      const why = { starter: 0, young: 0, role: 0, other: 0 }
      for (const c of clubClones(s).filter((x) => x.clubId !== user(s) && x.contract!.untilSeason === 1)) {
        const r = renewalsOf(s, c.clubId!).includes(c)
        if (!r) why.other++
        else if (lineupOf(s, c.clubId!).starters.includes(c.id)) why.starter++
        else if (age(s, c) <= 23) why.young++
        else why.role++
      }
      return why
    })
    for (const [key, v] of Object.entries(kinds)) assert.ok(v > 0, `clones ${key}: ${JSON.stringify(kinds)}`)
    // the first offers: 0.9 × demand at the preferred length; below 0 no more than the current wage
    const first = copy(s)
    for (const k of ais(first)) engine.aiRenewals(first, k)
    assert.deepEqual(negs(first).map((n) => [n.buyerId, n.cloneId]), want, 'the renewals, clubs and clones ascending')
    for (const n of negs(first)) {
      const c = first.world.clones[n.cloneId], d = demand(first.world, first.derived, c.id), offer = Math.max(3, Math.floor(0.9 * d.wageK))
      assert.deepEqual([n.kind, n.hidden.need, n.hidden.limitK, n.turn, n.terms!.round, n.terms!.offerYears], ['renewal', { kind: 'renewal' }, null, 'clone', 1, d.years])
      assert.equal(n.terms!.offerWageK, n.buyerId === ks[1] ? Math.min(offer, c.contract!.wageK) : offer, `the first offer to ${c.id}`)
    }
    // in the day: the renewals open first as day 1 ends, the user's club none; day 2 opens none
    advance(s)
    const renewals = negs(s).filter((n) => n.kind === 'renewal')
    assert.deepEqual(renewals.map((n) => [n.buyerId, n.cloneId]), want)
    assert.deepEqual(renewals.map((n) => n.id), want.map((_, i) => i + 1), 'the day\'s first negotiations')
    advance(s)
    assert.deepEqual(negs(s).filter((n) => n.kind === 'renewal' && n.openedDay === 2), [], 'no renewal opens on day 2')
  },

  'MKT-007'() {
    const { s, k, g, p } = bidForUser('mkt-007-e')
    const events = advance(s)
    const n = theBid(s, g)
    assertOpening(s, n, k, p)
    assert.deepEqual([n.sellerId, n.turn, n.hidden.reservationK], [user(s), 'seller', null], 'it waits for the user as seller, with no R')
    assert.ok(events.some((e) => e.type === 'negotiation-updated' && e.negotiationId === n.id && e.status === 'opened'), 'the opened event')
    assert.deepEqual(pendingDecisions(s), [{ kind: 'negotiation-reply', negotiationId: n.id }])
    rejected(s, { type: 'advance-window-day' }, 'pending-decisions')
    // the checks of the buyer's side
    rejected(s, { type: 'counter', negotiationId: n.id + 100, feeK: 1000 }, 'unknown-negotiation')
    rejected(s, { type: 'counter', negotiationId: n.id, feeK: 0 }, 'invalid-amount')
    rejected(s, { type: 'counter', negotiationId: n.id, feeK: 1.5 }, 'invalid-amount')
    // accept: the fee agreed at the offer, the AI buyer's first wage offer, no part for the user in personal terms
    const a = copy(s), na = theBid(a, g), offer = na.fee!.offerK
    ok(a, { type: 'accept', negotiationId: na.id })
    assert.deepEqual([na.fee!.agreedK, na.stage, na.turn], [offer, 'terms', 'clone'])
    assert.deepEqual(pendingDecisions(a), [])
    rejected(a, { type: 'accept', negotiationId: na.id }, 'not-your-turn')
    const budget = a.world.clubs[user(a)].finance.budgetK
    while (a.world.phase.kind === 'summer-window' && na.status === 'open') advance(a)
    if (na.status === 'completed') {
      assert.deepEqual([a.world.clones[g.id].clubId, a.world.clubs[user(a)].finance.budgetK], [k, budget + offer], 'the clone sold for the agreed fee')
      assert.ok(a.world.news!.some((x) => x.kind === 'purchase' && x.cloneId === g.id && x.fromClubId === user(a) && x.toClubId === k && x.feeK === offer))
    } else assert.equal(na.end, 'terms')
    // counter: the AI buyer's turn, answered as the next day begins
    const c = copy(s), nc = theBid(c, g)
    ok(c, { type: 'counter', negotiationId: nc.id, feeK: nc.fee!.offerK + 1 })
    assert.deepEqual([nc.turn, nc.fee!.counterK], ['buyer', nc.fee!.offerK + 1])
    assert.deepEqual(pendingDecisions(c), [])
    rejected(c, { type: 'counter', negotiationId: nc.id, feeK: 5000 }, 'not-your-turn')
    advance(c)
    assert.equal(nc.fee!.agreedK, nc.fee!.counterK, 'a gap within 10% agreed')
    // walk-away: closed rejected, and the same buyer does not ask again for that clone in the window
    const r = copy(s), nr = theBid(r, g)
    ok(r, { type: 'walk-away', negotiationId: nr.id })
    assert.deepEqual([nr.status, nr.end], ['closed', 'rejected'])
    rejected(r, { type: 'accept', negotiationId: nr.id }, 'negotiation-closed')
    const bids: Bids = new Map()   // the bids other clubs hold open: a minimum joins no such talks
    for (const x of negs(r)) if (x.status === 'open' && x.kind === 'purchase') bids.set(x.cloneId, [...(bids.get(x.cloneId) ?? []), x.buyerId])
    const next = dayOpenings(r, new Set(), windowOrder(r), (x) => x !== user(r), new Set([`${k}:${g.id}`]), bids).find((o) => o.buyer === k)?.pick.clone
    assert.ok(next)
    assert.notEqual(next.id, g.id)
    advance(r)
    assert.deepEqual(negs(r).filter((x) => x.cloneId === g.id && x.buyerId === k).map((x) => x.id), [nr.id], 'no second bid of the club for the clone')
    const again = openedBy(r, k).filter((x) => x.id !== nr.id && x.kind !== 'loan')   // WM-275: a loan talk opened the same day is not one of WM-109's openings
    assert.deepEqual(again.map((x) => x.cloneId), [next.id], 'the next goalkeeper in WM-109\'s order')
    // on the deadline day the bid still waits for the user; once the window is over every command on it is refused
    const d = copy(s), nd = theBid(d, g)
    ;(d.world.phase as { day: number }).day = 21
    rejected(d, { type: 'advance-window-day' }, 'pending-decisions')
    ok(d, { type: 'walk-away', negotiationId: nd.id })
    advance(d)
    rejected(d, { type: 'accept', negotiationId: nd.id }, 'window-closed')
  },

  'MKT-010'() {
    const band = LONG_BANDS.find((b) => b.metric === 'negativeRun')
    assert.ok(band, 'no band on the longest run below Cr 0')
    assert.deepEqual([band.id, band.scope, band.group, band.min, band.max], ['WM-119', 'run', 'market', -Infinity, WM119.negativeMatchdays])
    // The untouched harness career: no club stays below zero past the limit; the run is at least every count seen at a matchday 1.
    const { facts, seen } = harnessRun()
    assert.equal(seen.length, 2)
    assert.ok(Number.isInteger(facts.pooled.negativeRun) && facts.pooled.negativeRun >= Math.max(...seen.map((x) => x.negative)), `run ${facts.pooled.negativeRun}`)
    assert.ok(facts.pooled.negativeRun <= WM119.negativeMatchdays, `run ${facts.pooled.negativeRun} past ${WM119.negativeMatchdays}`)
    assert.equal(evaluateLong(facts, [band], 'all')[0].result, 'PASS')
    // An AI club held at −Cr 1,000.0M from matchday 1 of season 1, its count at the limit − 37: its 38 matchdays below zero end
    // one past the limit, and the band fails.
    const held = [...synthetic.league.clubIds].sort((a, b) => b - a).find((k) => k !== harnessRun().session.world.userClubId)!
    const tampered = playCareer(synthetic, 'mkt-010', 1, 1, (s) => {
      s.world.clubs[held].finance.budgetK = -1_000_000
      s.world.clubs[held].finance.negativeMatchdays = WM119.negativeMatchdays - 37
    })
    assert.equal(tampered.pooled.negativeRun, WM119.negativeMatchdays + 1)
    const r = evaluateLong(tampered, [band], 'all')[0]
    assert.deepEqual([r.value, r.result, r.judged], [WM119.negativeMatchdays + 1, 'FAIL', true])
  },
  'MKT-011'() {
    // WM-114: the harness plays the user's club under the AI rule, so the career runs with no command waiting for the user.
    const { session, facts, seen } = harnessRun()
    assert.deepEqual(seen.map((x) => x.userAi), [true, true])
    const w = session.world, u = w.userClubId, clubs = synthetic.league.clubIds, n = clubs.length
    assert.deepEqual([w.season, w.phase.kind], [2, 'season-end'])
    // In season 2 the user's club renews, buys and sells as the AI clubs do (WM-108…WM-111).
    const news = (w.news ?? []).filter((x) => x.season === 2)
    assert.ok(news.some((x) => x.kind === 'renewal' && x.toClubId === u), 'the user\'s club renews')
    assert.ok(news.some((x) => x.kind === 'purchase' && x.toClubId === u), 'the user\'s club buys')
    assert.ok(news.some((x) => x.kind === 'purchase' && x.fromClubId === u), 'the user\'s club sells')
    // Season 2's row counts the user's club among the 20; its purchases are not AI-to-AI (WM-118).
    const row = facts.seasons.find((x) => x.season === 2)!
    const into = news.filter((x) => x.toClubId !== null && clubs.includes(x.toClubId))
    const bought = into.filter((x) => x.kind === 'purchase')
    const mine = bought.filter((x) => x.toClubId === u || x.fromClubId === u).length
    close(row.signings, into.filter((x) => x.kind === 'purchase' || x.kind === 'free-agent' || x.kind === 'upkeep').length / n, 'signings per club')
    close(row.purchases, bought.length / n, 'purchases per club')
    close(row.aiShare, (bought.length - mine) / bought.length, 'AI-to-AI share')
    assert.ok(mine > 0 && row.aiShare < 1)
    close(row.expiries, news.filter((x) => x.kind === 'expiry' && x.fromClubId !== null && clubs.includes(x.fromClubId)).length / n, 'expiries per club')
  },
  'MKT-012'() {
    const base = fixture('mkt-012'), k = ais(base)[0]
    const opened = (s: Session) => { engine.aiOpenFor(s, k); return openedBy(s, k)[0].cloneId }
    // the free agent with the highest draftScore that fits: two equal, the lower id
    const a = copy(base)
    shed(a, k, 'D', 3)
    a.world.clubs[k].finance.expectedRevenueK = 200000
    const fd = free(a).filter((x) => x.role === 'D')
    const top = minBy(fd, (x) => [-draftScore(a.world, a.derived, x.id), x.id])!, other = fd.find((x) => x.id !== top.id)!
    twin(a, top, other)
    assert.equal(draftScore(a.world, a.derived, other.id), draftScore(a.world, a.derived, top.id))
    assert.ok(MD * demandOf(a, other).wageK <= planOf(a, k).wageRoomK)
    assert.equal(opened(a), Math.min(top.id, other.id))
    // the lowest demand when none fits: two equal, the lower id
    const b = copy(base)
    shed(b, k, 'F', 3)
    b.world.clubs[k].finance.expectedRevenueK = 1000
    const ff = free(b).filter((x) => x.role === 'F')
    const cheap = minBy(ff, (x) => [demandOf(b, x).wageK, x.id])!, dear = ff.filter((x) => x.id !== cheap.id).at(-1)!
    twin(b, cheap, dear)
    assert.equal(demand(b.world, b.derived, dear.id).wageK, demand(b.world, b.derived, cheap.id).wageK)
    assert.equal(opened(b), Math.min(cheap.id, dear.id))
    // the lowest market value within the fee limit: two equal, the lower id
    const c = copy(base)
    shed(c, k, 'M', 3)
    dropFree(c, 'M')
    const mids = clubClones(c).filter((x) => x.role === 'M' && x.clubId !== k && !listed(c, x)).sort((x, y) => x.marketValueK - y.marketValueK || x.id - y.id)
    const pair = [mids[0], mids.find((x) => x.id < mids[0].id) ?? mids[1]]
    pair[1].marketValueK = pair[0].marketValueK
    feeLimitAt(c, k, pair[0].marketValueK)
    assert.equal(opened(c), Math.min(pair[0].id, pair[1].id))
    // an upgrade: two free agents of equal gain and cost, the lower id, at a club with no listed candidate (one would come first)
    // season 2 of mkt-012-1, on which a club holds this case: its day-1 opening is an upgrade with no listed clone
    const u = season2('mkt-012-1'), uk = ais(u).find((x) => unchanged(() => {
      const o = openingOf(u, x, new Set(), new Set(), [])
      return o?.need.kind === 'upgrade' && (o.clone.clubId === null || !listed(u, o.clone))
    }))!
    const up = unchanged(() => openingOf(u, uk, new Set(), new Set(), []))!
    const [y1, y2] = free(u).filter((x) => x.id !== up.clone.id).slice(0, 2)
    twin(u, up.clone, y2)
    twin(u, up.clone, y1)
    const tie = unchanged(() => openingOf(u, uk, new Set(), new Set(), []))!
    assert.equal(tie.clone.id, y1.id, 'the recomputed tie')
    engine.aiOpenFor(u, uk)
    assertOpening(u, openedBy(u, uk)[0], uk, tie)
  },

  'MKT-013'() {
    // a clone that joined a club this season is not bought: the next cheapest goalkeeper
    const s = fixture('mkt-013'), k = ais(s)[0]
    shed(s, k, 'P', 2)
    dropFree(s, 'P')
    const keepers = clubClones(s).filter((x) => x.role === 'P' && x.clubId !== k).sort((a, b) => a.marketValueK - b.marketValueK || a.id - b.id)
    feeLimitAt(s, k, keepers[1].marketValueK)
    keepers[0].joinedSeason = s.world.season
    engine.aiOpenFor(s, k)
    assert.equal(openedBy(s, k)[0].cloneId, keepers[1].id)
    // season 2: no AI club's day-1 opening targets a clone the rollover signed
    // the first seed of mkt-013, mkt-013-2, … whose season 2 holds the upgrade below (the 22 formations move every world)
    type Opening = ReturnType<typeof dayOpenings>[number]
    let u!: ReturnType<typeof season2>, day!: Opening[], at: Opening | undefined, setUpFor!: (at: Opening) => () => ReturnType<typeof copy> | null
    for (const seed of ['mkt-013', 'mkt-013-2', 'mkt-013-3', 'mkt-013-4', 'mkt-013-5', 'mkt-013-6']) {
      u = season2(seed)
      const moved = new Set(clubClones(u).filter((x) => x.joinedSeason === 2).map((x) => x.id))
      assert.ok(moved.size > 0, 'the rollover signed clones')
      day = dayOpenings(u, new Set(), windowOrder(u), (x) => x !== user(u))
      assert.ok(day.every((x) => !moved.has(x.pick.clone.id)))
      // a seller below 0 at a role minimum: its clone is sellable while a free agent of its role can replace it, not otherwise
      const bench = (x: { pick: Pick }) => unchanged(() => !lineupOf(u, x.pick.from!).starters.includes(x.pick.clone.id))
      // the first such upgrade, in day order, that stays the buyer's best once the seller's other bench clones of the role are removed
      setUpFor = (at: Opening) => () => {
        const { pick: p } = at, seller = p.from!, role = p.clone.role
        const x = copy(u)
        x.world.clubs[seller].finance.budgetK = -1000
        const extra = squadOf(x, seller).filter((y) => y.role === role).length - MIN[role]
        const xi = unchanged(() => lineupOf(x, seller).starters)
        const others = squadOf(x, seller).filter((y) => y.role === role && y.id !== p.clone.id && !xi.includes(y.id)).slice(-extra)
        for (const y of others) delete x.world.clones[y.id]
        // the free agents left: one, the cheapest of the role (ties to the lower id), so the pick competes with no other free agent
        const free = Object.values(x.world.clones).filter((y) => y.clubId === null && eligible(x, y))
        const keep = free.filter((y) => y.role === role).sort((a, b) => a.marketValueK - b.marketValueK || a.id - b.id)[0]
        for (const y of free) if (y !== keep) delete x.world.clones[y.id]
        clubsChanged(x.world)
        x.derived = buildDerived(x.world)
        return squadOf(x, seller).filter((y) => y.role === role).length === MIN[role] ? x : null   // null: the bench cannot reach the minimum
      }
      const upgrades = day.filter((x) => x.pick.need.kind === 'upgrade' && x.pick.from !== null && x.pick.from !== user(u) && bench(x))
      assert.ok(upgrades.length, 'an upgrade bought off an AI club\'s bench')
      at = upgrades.find((x) => {
        const y = setUpFor(x)()
        return y !== null && unchanged(() => openingOf(y, x.buyer, new Set(), new Set(), []))?.clone.id === x.pick.clone.id
      })
      if (at) break
    }
    assert.ok(at, 'an upgrade off an AI bench stays the best upgrade, sellable through sell-and-replace')
    const found = at
    const { buyer, pick: p } = found, role = p.clone.role
    const setUp = () => setUpFor(found)()!
    const yes = setUp()
    const want = unchanged(() => openingOf(yes, buyer, new Set(), new Set(), []))!
    assert.equal(want.clone.id, p.clone.id, 'still the best upgrade, sellable through sell-and-replace')
    engine.aiOpenFor(yes, buyer)
    assertOpening(yes, openedBy(yes, buyer)[0], buyer, want)
    const no = setUp()
    dropFree(no, role)
    const other = unchanged(() => openingOf(no, buyer, new Set(), new Set(), []))
    assert.notEqual(other?.clone.id, p.clone.id)
    engine.aiOpenFor(no, buyer)
    assert.deepEqual(openedBy(no, buyer).map((n) => n.cloneId), other ? [other.clone.id] : [], 'no replacement: not that clone')
  },

  'MKT-008'() {
    const s = fixture('mkt-008'), w = s.world
    assert.ok(!('news' in w), 'no feed before the first item')
    feed = []
    try {
      const lineup = new Set(Object.values(w.clones).filter((c) => c.shirt !== null && c.shirt <= 11).map((c) => c.id))
      const academy = Object.values(w.clones).filter((c) => c.clubId === user(s) && !eligible(s, c)).sort(byId)[0]
      const release = own(s).find((c) => c.role === 'M')!
      assert.ok(academy, 'an academy clone')
      ok(s, { type: 'release-clone', cloneId: academy.id })
      ok(s, { type: 'release-clone', cloneId: release.id })
      const calm = (c: Clone) => ambitionZ(c) <= 0.5   // WM-97: no refusal
      const target = others(s).filter((c) => calm(c) && !lineup.has(c.id) && 3 * c.marketValueK <= 5000).sort((a, b) => a.marketValueK - b.marketValueK || a.id - b.id)[0]
      const fa = [...freeAgents(w)].sort(byId).find(calm)
      const renew = own(s).find((c) => c.contract!.untilSeason === w.season)
      assert.ok(target && fa && renew, 'a target, a free agent and a clone to renew')
      const sign = (c: Clone) => { const d = demand(w, s.derived, c.id); ok(s, { type: 'open-negotiation', cloneId: c.id, wageK: d.wageK, years: d.years }) }
      ok(s, { type: 'open-negotiation', cloneId: target.id, feeK: 3 * target.marketValueK })
      sign(fa)
      sign(renew)
      for (let day = 1; w.phase.kind === 'summer-window' && day < 4; day++) { answerOwn(s); advance(s) }
      assert.equal(mineFor(s, target).status, 'completed', 'the purchase completed')
      while (w.phase.kind === 'summer-window') { answerOwn(s); advance(s) }
      // the AI clubs renew what they keep (WM-111): an AI club's goalkeepers' contracts end after the window, so the rollover signs its upkeep
      const keeperless = (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== user(s)).sort((a, b) => a - b)[0]
      for (const c of Object.values(w.clones)) if (c.clubId === keeperless && c.role === 'P') c.contract!.untilSeason = w.season
      toNextSummer(s)
      const items = feed!
      for (const kind of ['purchase', 'free-agent', 'renewal', 'release', 'expiry', 'upkeep', 'discard'] as const) {
        assert.ok(items.some((x) => x.kind === kind), `a ${kind} item`)
      }
      const at = (kind: TransferNews['kind'], cloneId: number) => items.find((x) => x.kind === kind && x.cloneId === cloneId)!
      assert.deepEqual([at('discard', academy.id).season, at('discard', academy.id).window, at('discard', academy.id).day], [1, 'summer', 1])
      assert.deepEqual(at('discard', academy.id).name, academy.name)
      assert.deepEqual([at('release', release.id).window, at('release', release.id).day, at('release', release.id).name], ['summer', 1, null])
      assert.deepEqual([at('free-agent', fa.id).window, at('free-agent', fa.id).day], ['summer', 3], 'the clone accepts on day 3, two days after the offer opened')
      assert.deepEqual([at('renewal', renew.id).window, at('renewal', renew.id).day], ['summer', 2])
      assert.deepEqual([at('purchase', target.id).season, at('purchase', target.id).window, at('purchase', target.id).day], [1, 'summer', 3])
      for (const x of items.filter((i) => i.kind === 'expiry' || i.kind === 'upkeep')) assert.deepEqual([x.season, x.window, x.day], [2, 'rollover', 0])
      for (const x of items.filter((i) => i.kind !== 'discard')) assert.equal(x.name, null)
    } finally {
      feed = null
    }
  },
}
