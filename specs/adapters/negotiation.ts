// Executes specs/negotiation.tsv against packages/engine (window days, the fee and personal-terms rounds, renewals,
// the deadline day, the WM-99 checks and completion; WM-90…WM-99). Reservation prices, reservation wages, demands and
// counters are recomputed here from the WM rules, the keyed stream and the engine's primitives (autoLineup, slotValue),
// never read back from the negotiation code. Every rejection leaves worldHash, journal and version unchanged.
import assert from 'node:assert/strict'

import {
  ATTR_INDEX, WM39, WM92, WM96, WM97, WM98, WM147, WM275,
  aiOpenFor, ageOf, applyCommand, askingPrice, assertViewShape, buildDerived, buildPackIndex, cloneZ, createCareer, enterSummary, eventViews, freeAgents, managersOf, marketDay, ownerOf, runQuery, schedule,
  pendingDecisions, placeRefusal, renewalPrompts, setClub, slotValue, stream, worldHash, wouldStart,
  type Clone, type CloneId, type ClubId, type Command, type EngineEvent, type Lineup, type MatchResult, type Negotiation, type NegotiationsView, type PackIndex,
  type Rejection, type Session, type World,
} from '../../packages/engine/src/index.ts'
import { clubsChanged } from '../../packages/engine/src/club-index.ts'   // a fixture that moves clones by hand drops the club index
import { neg023, neg024, neg025, neg026, neg027, neg028 } from '../../packages/engine/test/lively-market-rows.ts'
import { neg029, neg030 } from '../../packages/engine/test/pre-agreement-rows.ts'
import { neg031, neg032 } from '../../packages/engine/test/replacement-first-rows.ts'
import { neg033 } from '../../packages/engine/test/one-sale-rows.ts'
import { neg034 } from '../../packages/engine/test/no-dead-bids-rows.ts'
import { neg035, neg036, neg037, neg038 } from '../../packages/engine/test/chance-market-rows.ts'
import { syntheticRuntimePack, testUser } from '../../packages/engine/test/synthetic-pack.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { declineBids, lineupOf as marketLineup, refusalOf, reservationOf, scoreOf, unchanged } from './market.ts'
import { roleFactor } from './finance.ts'

const synthetic = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const MD = 38

// NEG-016 collects every event, decision and rejection the other rows produce while it replays them.
let trace: unknown[] | null = null

function ok(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  trace?.push(...r.events, ...pendingDecisions(s))
  return r.events
}
function rejected(s: Session, cmd: unknown, code: Rejection['code']): Rejection {
  const before = { hash: worldHash(s.world), journal: s.journal.length, version: s.version }
  const r = applyCommand(s, cmd as Command)
  assert.ok(!r.ok, `${JSON.stringify(cmd)} was accepted, expected ${code}`)
  assert.equal(r.rejection.code, code, `${JSON.stringify(cmd)}: ${JSON.stringify(r.rejection)}`)
  assert.deepEqual({ hash: worldHash(s.world), journal: s.journal.length, version: s.version }, before, `${JSON.stringify(cmd)} changed the session`)
  trace?.push(r.rejection)
  return r.rejection
}
/**
 * The seller's answer to the user's offers is pinned through the harness (Session.harness.answerU): a yes from R, from 90% of
 * R on the deadline day, and a counter below it, so these rows read the counters, terms and completions; the draw itself is NEG-002's
 * and NEG-036's. The AI clubs' talks keep their seeded draws.
 */
export const plainSeller = (s: Session) => (n: Negotiation): number | undefined => {
  const w = s.world, p = w.phase
  if (n.buyerId !== w.userClubId) return undefined
  const deadline = (p.kind === 'summer-window' && p.day >= 20) || (p.kind === 'winter-window' && p.day >= 9)
  return (deadline ? 100 * n.fee!.offerK >= 90 * n.hidden.reservationK! : n.fee!.offerK >= n.hidden.reservationK!) ? 0 : 1 - 1e-12
}
const copyOf = (pack: PackIndex, world: World): Session => {
  const w = structuredClone(world)
  const s: Session = { pack, world: w, derived: buildDerived(w), journal: [], version: 0, boardKeepsUser: true }
  s.harness = { answerU: plainSeller(s) }
  return s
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
/** advance-window-day to day `day` of the summer window. */
function toDay(s: Session, day: number): void {
  while (s.world.phase.kind === 'summer-window' && s.world.phase.day < day) { declineBids(s); ok(s, { type: 'advance-window-day' }) }
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day })
}
const advance = (s: Session) => { declineBids(s); return ok(s, { type: 'advance-window-day' }) }
/** What blocks answered the plain way: walk away from a reply, the auto lineup, the emergency signing. */
function answer(s: Session): void {
  for (let d = pendingDecisions(s)[0]; d; d = pendingDecisions(s)[0]) {
    if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else if (d.kind === 'lineup-invalid') ok(s, { type: 'auto-pick-lineup', rotation: false })
    else if (d.kind === 'squad-short') ok(s, { type: 'auto-sign-emergency' })
    else assert.fail(`unexpected decision ${d.kind}`)
  }
}
/** Window days and matchdays to the phase of matchday `n`. */
function dayTo(s: Session, n: number): void {
  while (!(s.world.phase.kind === 'matchday' && s.world.phase.next === n)) { answer(s); ok(s, { type: s.world.phase.kind === 'matchday' ? 'play-matchday' : 'advance-window-day' }) }
}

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

// ---------- the rules, recomputed ----------

const user = (s: Session): ClubId => s.world.userClubId!
const negs = (s: Session): Negotiation[] => s.world.market?.negotiations ?? []
const neg = (s: Session, id: number): Negotiation => { const n = negs(s).find((x) => x.id === id); assert.ok(n, `negotiation ${id}`); return n }
const lastNeg = (s: Session): Negotiation => { const all = negs(s); assert.ok(all.length); return all[all.length - 1] }
const age = (s: Session, c: Clone) => ageOf(c, s.world.season)
const eligible = (s: Session, c: Clone) => age(s, c) >= WM39.eligibleAge
const byId = (a: Clone, b: Clone) => a.id - b.id
/** Eligible clones of the AI clubs, ascending id. */
const others = (s: Session) => Object.values(s.world.clones).filter((c) => c.clubId !== null && c.clubId !== user(s) && eligible(s, c)).sort(byId)
const own = (s: Session) => Object.values(s.world.clones).filter((c) => c.clubId === user(s) && eligible(s, c)).sort(byId)
const zAmb = (c: Clone) => cloneZ(c.potential[ATTR_INDEX.ambition], WM96.ambMean, WM96.ambSd)
// a renewal opened on matchday n keys its draws by `m<n>`
const windowOf = (w: World) => (w.phase.kind === 'winter-window' ? 'winter' : w.phase.kind === 'matchday' ? `m${w.phase.next}` : 'summer')
const count = <T>(xs: readonly T[], f: (x: T) => boolean) => xs.filter(f).length

/** WM-24's current auto-lineup of a club, AI policy, against its division's strength means (those WM-17 will fix before matchday 1). */
const lineupOf = (s: Session, k: ClubId): Lineup => marketLineup(s, k)
/** The two draws of a negotiation: the normal of WM-94, then the uniform of WM-97. */
function draws(s: Session, buyer: ClubId, cloneId: CloneId) {
  const rng = stream(s.world.seed, 'negotiation', s.world.season, windowOf(s.world), buyer, cloneId)
  const n = rng.normal()
  return { n, u: rng.next() }
}
/** WM-97: aged WM97.unsettledFrom or more, z(ambition) > 0.5 and starts below 30% of the matchdays of this season and the last. */
function unsettled(s: Session, c: Clone): boolean {
  const w = s.world
  if (age(s, c) < WM97.unsettledFrom) return false
  const md = (w.phase.kind === 'winter-window' ? 19 : w.phase.kind === 'matchday' ? w.phase.next : 0) + (w.season > 1 ? MD : 0)
  return md > 0 && zAmb(c) > 0.5 && (c.seasonStats.starts + c.lastSeason.starts) / md < 0.3
}
/** WM-94 for a purchase by the user's club: specs/adapters/market.ts' estimate × the buyer's wealth × unsettled × exp(0.38 × N). */
export const reservation = (s: Session, c: Clone): number => unchanged(() => reservationOf(s, c, user(s)))
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${what}: ${a} against ${b}`)
/** WM-96, WM-244: the demand, recomputed. */
function demandOf(s: Session, c: Clone): number {
  const fair = Math.max(100, 625 * roleFactor(c.mainPosition) * (slotValue(s.derived, c.id, c.mainPosition) / 150) ** 7) / MD
  const free = c.clubId === null ? Math.max(0.7, 1 - 0.15 * c.freeSeasons) : 1
  const old = Math.max(0.3, 1 - 0.05 * Math.max(0, age(s, c) - 31))   // WM-96: a veteran's
  return Math.round(Math.max(3, fair * Math.min(1.25, Math.max(0.8, 1 + 0.15 * zAmb(c))) * free * old * (0.9 + (0.3 * c.popularity) / 255)))   // WM-244
}
const preferred = (a: number) => (a <= 25 ? 4 : a <= 30 ? 3 : a <= 32 ? 2 : 1)
/** WM-97: the hidden floor factor from age, ambition and place (a renewal's starter or reserve), written from the row's numbers. */
const floorOf = (age: number, z: number, place: 'starter' | 'reserve' | null): number => {
  const { ageFrom, agePct, ageMax, starterPct, reservePct, ambitious } = WM97.floor
  let cut = Math.min(ageMax, agePct * Math.max(0, age - ageFrom + 1))
  if (place === 'starter') cut += starterPct
  else if (place === 'reserve' && age >= ageFrom) cut += reservePct
  if (z > ambitious) cut /= 2
  return 1 - cut / 100
}
/** WM-97: the floor for an offered length: 5% more a season short of the preferred one, `long.pct`% less a season beyond it, at most 12%. */
const lengthFloor = (rw: number, years: number, pref: number): number =>
  years > pref
    ? rw * (1 - Math.min(12, (pref <= 2 ? 6 : pref === 3 ? 3 : 0) * (years - pref)) / 100)
    : rw * (1 + 0.05 * (pref - years))
/** WM-97: the clone's ask for an offered length, in whole k, at least WM-96's minimum. */
const lengthAskOf = (demandK: number, years: number, pref: number): number =>
  Math.max(WM96.min, Math.round(lengthFloor(demandK, years, pref)))
/** WM-97: the whole floor of an offered length: the reservation rounded down, at least `leastPct`% of the demand and WM-96's minimum. */
const termsFloorOf = (rw: number, years: number, pref: number, demandK: number, leastPct: number): number =>
  Math.max(Math.floor(lengthFloor(rw, years, pref)), Math.ceil((leastPct / 100) * demandK), WM96.min)
/**
 * WM-97: the reservation wage at the preferred length: demand × the uniform draw × floorFactor(age, z, place), and except for a
 * renewal × clamp(1 − 0.1 × the clone's score of the move, 0.85, 1.2), `asFree` scoring a club clone as the free agent he is
 * about to become. A renewal asking more than the present wage W when the demand is above W and rw above W brings rw down toward
 * W by share × (rw − W) and sets the floor's limit to `walkPct`% (`leastPct`).
 */
const termsOf = (s: Session, c: Clone, buyer: ClubId = user(s), asFree = false): { rw: number; leastPct: number } => {
  const renewal = ownerOf(c) === buyer
  const line = lineupOf(s, buyer)
  const place = renewal ? (line.starters.includes(c.id) || (c.clubId !== buyer && wouldStart(s.derived, c, line)) ? 'starter' : 'reserve') : null
  const floor = floorOf(age(s, c), zAmb(c), place), dem = demandOf(s, c)
  let rw = dem * (0.85 + (0.95 - 0.85) * draws(s, buyer, c.id).u) * floor
    * (renewal ? 1 : Math.min(1.2, Math.max(0.85, 1 - 0.1 * unchanged(() => scoreOf(s, buyer, c, asFree)))))
  let leastPct: number = WM97.leastPct
  if (renewal && c.contract) {
    if (c.contract.academy) rw *= WM97.firstContract
    else {
      const W = c.contract.wageK
      if (dem > W && rw > W) {
        let share = c.contract.untilSeason === s.world.season ? WM97.raise.lastSeason : WM97.raise.later
        if (zAmb(c) > WM97.ambZ) share *= 0.5
        rw -= share * (rw - W)
        leastPct = WM97.walkPct
      }
    }
  }
  return { rw, leastPct }
}
const rwOf = (s: Session, c: Clone, buyer: ClubId = user(s), asFree = false) => termsOf(s, c, buyer, asFree).rw
/** WM-97: the clone's score of a move to the user's club reaches −1, so he does not refuse it. */
const willing = (s: Session, c: Clone, asFree = false) => unchanged(() => scoreOf(s, user(s), c, asFree)) >= -1
/** Clones of other clubs freed by hand: no club, no contract, no unsigned season. */
function free(s: Session, cs: readonly Clone[]): Clone[] {
  for (const c of cs) { setClub(s.world, c, null); c.contract = null; c.freeSeasons = 0 }
  return [...cs]
}
/** Other clubs' clones with z at most 0.5 and a demand of 30k or more, highest demand first, freed by hand. */
function freedCalm(s: Session, n: number): Clone[] {
  const cs = others(s).filter((c) => zAmb(c) <= 0.5 && demandOf(s, c) >= 30 && !negs(s).some((x) => x.cloneId === c.id) && willing(s, c, true)).sort((a, b) => demandOf(s, b) - demandOf(s, a) || a.id - b.id).slice(0, n)
  assert.equal(cs.length, n, 'clones with z ≤ 0.5 and a demand of 30k or more')
  return free(s, cs)
}
/** The AI clubs' free-agent talks with `cs` are refused by the clones' taste of −1000 (WM-97); the user's own talks keep their seeded taste. */
function aiTasteOff(s: Session, cs: readonly Clone[]): void {
  const ids = new Set(cs.map((c) => c.id))
  s.harness = { answerU: plainSeller(s), taste: (n) => (n.buyerId !== user(s) && ids.has(n.cloneId) ? -1000 : undefined) }
}
/**
 * Other clubs' clones with z at most 0.5 whose R is above 70% of the market value and `affordable`, ascending id; not moved
 * this season, and willing to join the user's club.
 */
// WM-270: a clone on loan cannot be bought, so none is a target
export const dearCalm = (s: Session) => unchanged(() => others(s).filter((c) => !c.loan && zAmb(c) <= 0.5 && c.marketValueK >= 100 && c.joinedSeason !== s.world.season && affordable(s, c) && reservation(s, c) > 0.7 * c.marketValueK && willing(s, c)))
/** R below 5,000k on a forward's scale (WM-106: × the factor of the main position's line), so that several purchases fit the user's Cr 20.0M. */
const affordable = (s: Session, c: Clone) => reservation(s, c) < 5000 * roleFactor(c.mainPosition)
const updates = (events: readonly EngineEvent[]) => events.filter((e) => e.type === 'negotiation-updated')
const news = (events: readonly EngineEvent[]) => events.filter((e) => e.type === 'transfer-news').map((e) => (e as Extract<EngineEvent, { type: 'transfer-news' }>).item)
const upd = (negotiationId: number, status: string) => ({ type: 'negotiation-updated', negotiationId, status })
const openBuy = (s: Session, c: Clone, feeK: number) => ok(s, { type: 'open-negotiation', cloneId: c.id, feeK })
const openSign = (s: Session, c: Clone, wageK: number, years = preferred(age(s, c))) => ok(s, { type: 'open-negotiation', cloneId: c.id, wageK, years })
const gkOf = (s: Session, k: ClubId) => Object.values(s.world.clones).filter((c) => c.clubId === k && eligible(s, c) && c.role === 'P').sort(byId)
/** Cuts an AI club to two goalkeepers, the first with z at most 0.5 among them, the others freed; null when no goalkeeper of it has z at most 0.5. */
function cutKeepers(s: Session, k: ClubId): Clone | null {
  const gks = gkOf(s, k), target = gks.find((c) => zAmb(c) <= 0.5)
  if (!target) return null
  const keep = [target, gks.find((c) => c !== target)!]
  free(s, gks.filter((c) => !keep.includes(c)))
  return target
}
/** WM-41: the clone's sale leaves its club above 22 eligible clones and its role above its minimum. */
function keepsSquad(s: Session, c: Clone): boolean {
  const sq = Object.values(s.world.clones).filter((x) => x.clubId === c.clubId && eligible(s, x))
  return sq.length > 22 && sq.filter((x) => x.role === c.role).length > ({ P: 2, D: 6, M: 6, F: 4 } as const)[c.role]
}
/** Fills the user's club to WM-41's 32 eligible clones with other clubs' clones moved by hand, none in open talks (AI clubs bid for more of them). */
function fillTo32(s: Session, skip: ReadonlySet<CloneId> = new Set()): void {
  for (const c of others(s).filter((x) => !skip.has(x.id) && !negs(s).some((n) => n.status === 'open' && n.cloneId === x.id)).reverse()) {
    if (own(s).length >= 32) break
    setClub(s.world, c, user(s))
  }
  assert.equal(own(s).length, 32)
}

// ---------- rows ----------

/** WM-93: the seller's counter ⌈max(R, 1.1 × offer)⌉, the deadline day's too. */
const feeCounter = (R: number, offer: number) => Math.ceil(Math.max(R, (offer * 110) / 100))
/** WM-97: the clone's counter ⌈max(floor, ask − (ask − offer) / 2)⌉ capped at the ask for the length, or the floor on the deadline day. */
const wageCounter = (floor: number, ask: number, offer: number, askLength: number, deadline = false) =>
  deadline ? floor : Math.max(floor, Math.min(Math.ceil(Math.max(floor, ask - (ask - offer) / 2)), askLength))
/** WM-93: the seller's chances of a yes and, when it says no, of ending the talks, at x = F / R. */
const yesOf = (x: number) => 1 / (1 + Math.exp(-Math.log(x) / 0.3))
const endOf = (x: number) => 0.4 / (1 + Math.exp(Math.log(x / 0.6) / 0.2))
/** WM-93: the seller's uniform draw for the answer to round `round` of the user's purchase of `c`, from stream(seed, 'fee-answer', season, period, buyer, clone, round). */
const answerDrawOf = (s: Session, c: Clone, round: number) => stream(s.world.seed, 'fee-answer', s.world.season, windowOf(s.world), user(s), c.id, round).next()
/** WM-93: the answer an offer F against R draws with u: a yes, the talks ended, or the counter. */
function sellerSays(F: number, R: number, u: number, deadline = false): { agree: number } | { close: 'rejected' } | { counter: number } {
  const x = deadline ? (100 * F) / (90 * R) : F / R, yes = yesOf(x)
  if (u < yes) return { agree: F }
  if (u < yes + (1 - yes) * endOf(x)) return { close: 'rejected' }
  return { counter: feeCounter(R, F) }
}

export const rows: RowExecutors = {
  // competing bids and the rival's fee (packages/engine/test/lively-market-rows.ts)
  'NEG-023': neg023,
  'NEG-024': neg024,
  'NEG-025': neg025,
  // the deadline day open and busy
  'NEG-026': neg026,
  'NEG-027': neg027,
  'NEG-028': neg028,
  // purchases agreed outside a window (packages/engine/test/pre-agreement-rows.ts)
  'NEG-029': neg029,
  'NEG-030': neg030,
  'NEG-031': neg031,
  'NEG-032': neg032,
  // a clone of the user's club is sold once (packages/engine/test/one-sale-rows.ts)
  'NEG-033': neg033,
  // an AI club bids for a clone whose join chance passes its need's bar (packages/engine/test/no-dead-bids-rows.ts)
  'NEG-034': neg034,
  // the seller, the clone and the AI buyer decide by chance (packages/engine/test/chance-market-rows.ts)
  'NEG-035': neg035,
  'NEG-036': neg036,
  'NEG-037': neg037,
  'NEG-038': neg038,
  'NEG-001'() {
    const s = fixture('neg-001'), w = s.world
    const target = others(s)[0]
    const fa = [...freeAgents(w)].sort(byId)[0]
    const mine = own(s).find((c) => c.contract!.untilSeason === w.season)
    assert.ok(mine, 'an own clone in the last season of its contract')
    const opened = [openBuy(s, target, target.marketValueK), openSign(s, fa, demandOf(s, fa)), openSign(s, mine, demandOf(s, mine))]
    assert.deepEqual(opened, [[upd(1, 'opened')], [upd(2, 'opened')], [upd(3, 'opened')]])
    assert.deepEqual(negs(s).map((n) => [n.id, n.kind, n.turn, n.cloneId]), [[1, 'purchase', 'seller', target.id], [2, 'free-agent', 'clone', fa.id], [3, 'renewal', 'clone', mine.id]])
    const rounds = negs(s).map((n) => [n.fee?.round ?? null, n.terms?.round ?? null])
    const events = advance(s)
    assert.deepEqual(updates(events).map((e) => (e as { negotiationId: number }).negotiationId), [1, 3])
    assert.equal(events[events.length - 1].type, 'phase-changed')
    assert.ok(events.findIndex((e) => e.type === 'phase-changed') > events.findLastIndex((e) => e.type === 'negotiation-updated'))
    negs(s).filter((n) => n.buyerId === user(s)).forEach((n, i) => {
      assert.equal(n.fee?.round ?? null, rounds[i][0], `negotiation ${n.id} fee round`)
      if (n.stage === 'terms' && n.kind !== 'purchase') assert.equal(n.terms?.round ?? null, rounds[i][1], `negotiation ${n.id} terms round`)
      if (n.status === 'open') assert.equal(n.turn, n.kind === 'free-agent' ? 'clone' : 'buyer', `negotiation ${n.id} waits for the ${n.kind === 'free-agent' ? 'clone' : 'user'}`)
    })
  },

  'NEG-002'() {
    const s = fixture('neg-002')
    toDay(s, 3)
    const t = dearCalm(s)[0]
    assert.ok(t)
    const R = reservation(s, t), offer = Math.ceil(0.6 * t.marketValueK)
    const seeded = copyOf(s.pack, s.world)
    openBuy(s, t, offer)
    const n = lastNeg(s)
    assert.deepEqual([n.turn, n.fee!.counterK], ['seller', null])
    advance(s)
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 4 })
    const c1 = feeCounter(R, offer)
    assert.deepEqual([neg(s, n.id).turn, neg(s, n.id).fee!.counterK], ['buyer', c1])
    const mid = Math.ceil((offer + c1) / 2)
    ok(s, { type: 'counter', negotiationId: n.id, feeK: mid })
    assert.deepEqual([neg(s, n.id).turn, neg(s, n.id).fee!.counterK, neg(s, n.id).fee!.round], ['seller', c1, 2])
    advance(s)
    const m = neg(s, n.id)
    if (mid >= R) assert.deepEqual([m.stage, m.fee!.agreedK, m.turn], ['terms', mid, 'buyer'])
    else assert.deepEqual([m.stage, m.fee!.counterK, m.turn], ['fee', feeCounter(R, mid), 'buyer'])
    // with its own draw, the seller answers each offer by the uniform of stream(seed, 'fee-answer', season, window, buyer,
    // clone, round): offers from 0.4 to 1.4 × R to five clones, each answer recomputed
    seeded.harness = undefined
    const targets = dearCalm(seeded).slice(0, 5)
    assert.equal(targets.length, 5)
    const opened = targets.map((c, i) => {
      const Rc = reservation(seeded, c), F = Math.max(1, Math.ceil((0.4 + 0.25 * i) * Rc))
      openBuy(seeded, c, F)
      return { c, Rc, F, u: answerDrawOf(seeded, c, 1), id: lastNeg(seeded).id }
    })
    advance(seeded)
    for (const o of opened) {
      const got = neg(seeded, o.id), want = sellerSays(o.F, o.Rc, o.u)
      if ('agree' in want) assert.deepEqual([got.stage, got.fee!.agreedK], ['terms', want.agree], `clone ${o.c.id}: a yes at ${o.F}`)
      else if ('close' in want) assert.deepEqual([got.status, got.end], ['closed', 'rejected'], `clone ${o.c.id}: the talks ended at ${o.F}`)
      else assert.deepEqual([got.status, got.turn, got.fee!.counterK], ['open', 'buyer', want.counter], `clone ${o.c.id}: a counter to ${o.F}`)
    }
  },

  'NEG-003'() {
    // the AI's loans held out (WM-275), else the seller lends the user's target, or lists him once it has borrowed for his place, while the talks go on
    const W275 = WM275 as unknown as { joinStarter: number; joinCover: number; joinReserve: number }, was275 = { ...W275 }
    Object.assign(W275, { joinStarter: 2, joinCover: 2, joinReserve: 2 })
    try {
      for (const seed of ['neg-003-a', 'neg-003-b', 'neg-003-d', 'neg-003-e']) {
        const s = fixture(seed)
        const [t1, t2, t3] = dearCalm(s)
        assert.ok(t3, `${seed}: three targets`)
        const R2 = reservation(s, t2), R3 = reservation(s, t3)
        // each of the user's bids has its seller's draw pinned: t1 u = 0, t2 halfway into the ending band, t3 and t4 at the top
        const x = (n: Negotiation) => n.fee!.offerK / n.hidden.reservationK!
        const pins = new Map<CloneId, (n: Negotiation) => number>([
          [t1.id, () => 0],
          [t2.id, (n) => { const y = yesOf(x(n)); return y + ((1 - y) * endOf(x(n))) / 2 }],
          [t3.id, () => 1 - 1e-12],
        ])
        s.harness = { answerU: (n) => (n.buyerId === user(s) ? pins.get(n.cloneId)?.(n) : undefined) }
        const f1 = Math.ceil(t1.marketValueK / 3)
        assert.ok(f1 < t1.marketValueK / 2)
        openBuy(s, t1, f1)
        openBuy(s, t2, Math.ceil(R2))
        let offer = Math.ceil(0.6 * t3.marketValueK)
        // WM-93: a listed clone's R counts at most its asking price A, at least the share of A the seller holds to at this offer, and
        // its counter is at most A
        const expectedCounter = (offerK: number, round: number): number => {
          const day = marketDay(s.world, s.derived, s.harness?.userAi === true, managersOf(s.world, s.pack), s.exPlayers)
          const A = askingPrice(s.world, s.derived, t3, day)
          const R = A === null ? R3 : Math.max([0.95, 0.88, 0.8][Math.min(round, 3) - 1] * A, Math.min(R3, A))
          const counter = Math.ceil(Math.max(R, (offerK * 110) / 100))
          return A === null ? counter : Math.min(A, counter)
        }
        let expected = expectedCounter(offer, 1)
        openBuy(s, t3, offer)
        const events = advance(s)
        // an AI club's bid for one of the user's clones may open the same day; the row reads the answers to the user's bids
        assert.deepEqual(updates(events).filter((e) => neg(s, (e as { negotiationId: number }).negotiationId).buyerId === user(s)), [upd(1, 'agreed-fee'), upd(2, 'closed'), upd(3, 'countered')], seed)
        assert.deepEqual([neg(s, 1).stage, neg(s, 1).fee!.agreedK, neg(s, 1).turn], ['terms', f1, 'buyer'], `${seed}: a yes to a third of M`)
        assert.deepEqual([neg(s, 2).status, neg(s, 2).end], ['closed', 'rejected'], `${seed}: the talks ended at R`)
        ok(s, { type: 'walk-away', negotiationId: 1 })   // a negotiation waiting for the user blocks the advance (GQ-9)
        for (let round = 1; round <= 5; round++) {
          assert.deepEqual([neg(s, 3).fee!.counterK, neg(s, 3).fee!.round, neg(s, 3).turn], [expected, round, 'buyer'], `${seed} round ${round}`)
          offer += 1
          assert.ok(offer < R3)
          ok(s, { type: 'counter', negotiationId: 3, feeK: offer })
          expected = expectedCounter(offer, round + 1)
          if (round === 1) {   // day 2: a fourth purchase, its counter accepted on day 3
            const t4 = dearCalm(s).find((c) => !pins.has(c.id) && !negs(s).some((x) => x.status === 'open' && x.cloneId === c.id))!   // no other club in talks for him
            pins.set(t4.id, () => 1 - 1e-12)
            const R4 = reservation(s, t4), o4 = Math.ceil(0.6 * t4.marketValueK)
            openBuy(s, t4, o4)
            const id4 = lastNeg(s).id   // after the AI clubs' day-1 renewals (WM-111)
            assert.equal(lastNeg(s).cloneId, t4.id)
            advance(s)
            const c4 = feeCounter(R4, o4)
            assert.equal(neg(s, id4).fee!.counterK, c4)
            assert.deepEqual(ok(s, { type: 'accept', negotiationId: id4 }), [upd(id4, 'agreed-fee')])
            assert.deepEqual([neg(s, id4).stage, neg(s, id4).fee!.agreedK, neg(s, id4).turn], ['terms', c4, 'buyer'])
            ok(s, { type: 'walk-away', negotiationId: id4 })
            assert.equal(neg(s, 3).fee!.round, 2)
            continue
          }
          advance(s)
        }
        // no limit of offers: the 6th offer below R still draws a counter
        assert.deepEqual([neg(s, 3).status, neg(s, 3).fee!.round, neg(s, 3).fee!.counterK], ['open', 6, expected], seed)
      }
    } finally { Object.assign(W275, was275) }
  },

  'NEG-004'() {
    for (const seed of ['neg-004-a', 'neg-004-b', 'neg-004-c', 'neg-004-e']) {
      const base = fixture(seed)
      const check = (s: Session, c: Clone, what: string) => {
        const R = reservation(s, c)
        openBuy(s, c, Math.max(1, Math.ceil(0.6 * c.marketValueK)))
        near(lastNeg(s).hidden.reservationK!, R, `${seed} ${what}`)
        return R
      }
      const cs = unchanged(() => others(base).filter((c) => affordable(base, c)))
      const lineups = new Map<ClubId, Lineup>()
      const starts = (s: Session, c: Clone) => { if (!lineups.has(c.clubId!)) lineups.set(c.clubId!, lineupOf(s, c.clubId!)); return lineups.get(c.clubId!)!.starters.includes(c.id) }
      const starter = cs.find((c) => starts(base, c))!, bench = cs.find((c) => !starts(base, c))!
      const young = cs.find((c) => age(base, c) < 21)!, veteran = cs.find((c) => age(base, c) >= 29)!
      assert.ok(starter && bench && young && veteran, `${seed}: every case`)
      const R0 = check(fixture(seed), starter, 'starter')
      check(fixture(seed), bench, 'non-starter')
      check(fixture(seed), young, 'aged under 21')
      check(fixture(seed), veteran, 'aged 29 or more')
      const poor = fixture(seed)
      poor.world.clubs[bench.clubId!].finance.budgetK = -1
      check(poor, poor.world.clones[bench.id], 'seller below 0')
      // another negotiation opened first leaves the starter's R unchanged
      const after = fixture(seed)
      openBuy(after, after.world.clones[bench.id], Math.ceil(0.6 * bench.marketValueK))
      near(check(after, after.world.clones[starter.id], 'starter after another'), R0, `${seed} R unchanged`)
      // walked away from and opened again: the same draw on the day's market value
      const again = fixture(seed)
      openBuy(again, again.world.clones[starter.id], Math.ceil(0.6 * starter.marketValueK))
      advance(again)
      const first = negs(again).filter((n) => n.cloneId === starter.id).at(-1)!
      if (first.status === 'open' && first.turn === 'buyer') {
        ok(again, { type: 'walk-away', negotiationId: first.id })
        check(again, again.world.clones[starter.id], 'opened again')
        near(lastNeg(again).hidden.reservationK! / again.world.clones[starter.id].marketValueK, R0 / starter.marketValueK, `${seed} the same draw`)
      }
      // unsettled: winter window of season 1, an ambitious clone with no start
      const winter = fixture(seed)
      winter.world.phase = { kind: 'winter-window', day: 1 }
      const amb = others(winter).find((c) => age(winter, c) >= WM97.unsettledFrom && zAmb(c) > 0.5)!
      amb.seasonStats.starts = 0
      assert.ok(unsettled(winter, amb))
      check(winter, amb, 'unsettled')
    }
  },

  'NEG-005'() {
    const s = fixture('neg-005')
    const t = dearCalm(s)[0]
    openBuy(s, t, Math.ceil(reservation(s, t)))
    advance(s)
    const n = neg(s, 1)
    assert.deepEqual([n.stage, n.turn], ['terms', 'buyer'])
    assert.deepEqual(n.terms, { round: 0, demandWageK: demandOf(s, t), demandYears: preferred(age(s, t)), offerWageK: null, offerYears: null, askWageK: demandOf(s, t) })
  },

  'NEG-006'() {
    for (const seed of ['neg-006-a', 'neg-006-b', 'neg-006-c', 'neg-006-d']) {
      const s = fixture(seed)
      const [f1, f2, f3] = freedCalm(s, 3)
      aiTasteOff(s, [f1, f2, f3])
      const d1 = demandOf(s, f1), t1 = termsOf(s, f1), y1 = preferred(age(s, f1))
      const d2 = demandOf(s, f2), d3 = demandOf(s, f3), t3 = termsOf(s, f3), y3 = preferred(age(s, f3))
      const floor1 = termsFloorOf(t1.rw, y1, y1, d1, t1.leastPct), floor3 = termsFloorOf(t3.rw, y3, y3, d3, t3.leastPct)
      openSign(s, f1, floor1)
      openSign(s, f2, Math.ceil(0.6 * d2) - 1)
      let offer = Math.ceil(0.61 * d3)
      openSign(s, f3, offer)
      advance(s)
      advance(s)
      assert.deepEqual([neg(s, 1).status, s.world.clones[f1.id].clubId, s.world.clones[f1.id].contract!.wageK], ['completed', user(s), floor1], seed)
      assert.deepEqual([neg(s, 2).status, neg(s, 2).end], ['closed', 'terms'], seed)
      let ask = d3
      for (let round = 1; round <= 3; round++) {
        if (round === 3) { assert.deepEqual([neg(s, 3).status, neg(s, 3).end], ['closed', 'terms'], seed); break }
        const counter = wageCounter(floor3, ask, offer, lengthAskOf(d3, y3, y3))
        assert.ok(counter >= floor3)
        assert.deepEqual([neg(s, 3).terms!.askWageK, neg(s, 3).terms!.round, neg(s, 3).turn], [counter, round, 'buyer'], `${seed} round ${round}`)
        ask = counter
        offer += 1
        ok(s, { type: 'counter', negotiationId: 3, wageK: offer, years: y3 })
        advance(s)
      }
    }
  },

  'NEG-007'() {
    let placeRefusals = 0
    for (const seed of ['neg-007-a', 'neg-007-b', 'neg-007-c', 'neg-007-d']) {
      const s = fixture(seed), u = user(s)
      // a clone refuses when his score of the move is below −1: a free agent given a talks taste of −10 through the harness,
      // a clone who scores 0 or more as a free agent, and a clone of another club who scores below −1 with his own draws
      const bench = [...freeAgents(s.world)].sort(byId)[0]
      const star = others(s).find((c) => c.joinedSeason !== s.world.season && unchanged(() => scoreOf(s, u, c, true)) >= 0)
      assert.ok(bench && star, `${seed}: the free agents`)
      free(s, [star])
      const sulk = others(s).find((c) => c.marketValueK >= 100 && c.joinedSeason !== s.world.season && affordable(s, c) && unchanged(() => scoreOf(s, u, c)) < -1)
      assert.ok(sulk, `${seed}: the purchase`)
      const fee = Math.ceil(reservation(s, sulk)) + 1
      s.harness = { answerU: plainSeller(s), taste: (n) => (n.cloneId === bench.id ? -10 : n.buyerId !== u && n.cloneId === star.id ? -1000 : undefined) }
      const why = { bench: unchanged(() => refusalOf(s, u, bench, -10)), sulk: unchanged(() => refusalOf(s, u, sulk)) }
      assert.ok(why.bench.score < -1)
      openSign(s, bench, demandOf(s, bench))
      openSign(s, star, demandOf(s, star))
      openBuy(s, sulk, fee)
      advance(s)
      // the clone who does not refuse answers two days after his offer opened (WM-97)
      advance(s)
      assert.deepEqual([neg(s, 1).status, neg(s, 1).end, neg(s, 1).refusal], ['closed', 'refused', why.bench.reason], `${seed} the free agent whose score is below −1`)
      assert.deepEqual([neg(s, 2).status, s.world.clones[star.id].clubId], ['completed', u], `${seed} the clone who scores 0 or more`)
      assert.deepEqual([neg(s, 3).status, neg(s, 3).end, neg(s, 3).fee!.agreedK, neg(s, 3).refusal], ['closed', 'refused', fee, why.sulk.reason], `${seed} the bought clone whose score is below −1`)
      // renewals in the winter window: an unsettled clone refuses, a settled one renews
      const winter = fixture(seed)
      winter.world.phase = { kind: 'winter-window', day: 1 }
      const [restless, calm] = [own(winter).find((c) => age(winter, c) >= WM97.unsettledFrom && zAmb(c) > 0.5)!, own(winter).find((c) => zAmb(c) <= 0.5)!]
      for (const c of [restless, calm]) c.contract!.untilSeason = winter.world.season
      restless.seasonStats.starts = 0
      calm.seasonStats.starts = 19
      assert.ok(unsettled(winter, restless) && !unsettled(winter, calm))
      openSign(winter, restless, demandOf(winter, restless))
      openSign(winter, calm, demandOf(winter, calm))
      advance(winter)
      // no start: he refuses with the highest chance of WM-97, drawn once for the talks
      assert.equal(placeRefusal(winter.world, restless), WM97.placeRefusal.most)
      const refused = stream(winter.world.seed, 'renewal-place', 1).next() < WM97.placeRefusal.most
      assert.deepEqual([neg(winter, 1).status, neg(winter, 1).end], refused ? ['closed', 'refused'] : ['completed', null], `${seed} unsettled renewal`)
      placeRefusals += refused ? 1 : 0
      assert.equal(neg(winter, 2).status, 'completed', `${seed} settled renewal`)
    }
    assert.ok(placeRefusals > 0, 'a refused renewal among the seeds')
  },

  'NEG-008'() {
    for (const seed of ['neg-008-a', 'neg-008-b', 'neg-008-d', 'neg-008-e']) {
      const s = fixture(seed)
      const [f1, f2] = freedCalm(s, 2)
      aiTasteOff(s, [f1, f2])
      const off = (c: Clone) => { const p = preferred(age(s, c)); return p <= 3 ? p + 2 : p - 2 }
      const d1 = demandOf(s, f1), t1 = termsOf(s, f1), y1 = off(f1), pref1 = preferred(age(s, f1))
      const floor1 = termsFloorOf(t1.rw, y1, pref1, d1, t1.leastPct)
      const d2 = demandOf(s, f2), t2 = termsOf(s, f2), y2 = off(f2), pref2 = preferred(age(s, f2))
      const floor2 = termsFloorOf(t2.rw, y2, pref2, d2, t2.leastPct)
      openSign(s, f1, floor1, y1)
      const o2 = Math.max(3, Math.ceil(0.6 * d2), floor2 - 1)
      assert.ok(o2 < floor2 && o2 >= 0.6 * d2, `${seed}: the second offer ${o2} lies under the floor ${floor2} and at or above 60% of ${d2}`)
      openSign(s, f2, o2, y2)
      // the clones answer two days after their offers opened (WM-97)
      advance(s)
      advance(s)
      const c1 = s.world.clones[f1.id]
      assert.deepEqual([neg(s, 1).status, c1.contract!.wageK, c1.contract!.untilSeason], ['completed', floor1, s.world.season + y1 - 1], seed)
      assert.deepEqual([neg(s, 2).status, neg(s, 2).terms!.askWageK], ['open', wageCounter(floor2, d2, o2, lengthAskOf(d2, y2, pref2))], seed)
    }
  },
  'NEG-061'() {
    // WM-97: the hidden floor by age, place and ambition in a renewal; an offer at the 3-season floor is agreed and one 1k under it countered
    const seed = 'neg-061', ages = [24, 31, 34] as const
    const probe = fixture(seed)
    const cand = own(probe).filter((c) => c.contract && !c.contract.academy && zAmb(c) <= 0.5).sort(byId)
    const prep = (s: Session, ids: readonly CloneId[]) => {
      const w = s.world
      ids.forEach((id, i) => {
        const c = w.clones[id]
        c.birthSeason = w.season - ages[i]
        c.contract = { ...c.contract!, untilSeason: w.season }
        delete c.contract.renewalWageK
      })
      s.derived = buildDerived(w)
    }
    const termsFor = (s: Session, c: Clone) => {
      const t = termsOf(s, c), dem = demandOf(s, c), pref = preferred(age(s, c))
      return { ...t, dem, pref, floor: termsFloorOf(t.rw, 3, pref, dem, t.leastPct) }
    }
    type Trio = { id: CloneId; age: number; place: 'starter' | 'reserve' }[]
    let trio: Trio | null = null
    outer: for (const a34 of cand) for (const a31 of cand) if (a31.id !== a34.id) for (const a24 of cand) if (a24.id !== a34.id && a24.id !== a31.id) {
      const s = fixture(seed)
      prep(s, [a24.id, a31.id, a34.id])
      const line = lineupOf(s, user(s)), cs = [a24.id, a31.id, a34.id].map((id) => s.world.clones[id])
      const places: ('starter' | 'reserve')[] = cs.map((c) => (line.starters.includes(c.id) ? 'starter' : 'reserve'))
      if (!places.includes('starter') || !places.includes('reserve')) continue
      const ts = cs.map((c) => termsFor(s, c))
      if (!ts.every((t) => t.floor - 1 >= 3 && t.floor - 1 >= 0.6 * t.dem)) continue
      if (!ts.some((t) => t.leastPct === WM97.walkPct)) continue
      trio = cs.map((c, i) => ({ id: c.id, age: ages[i], place: places[i] }))
      break outer
    }
    assert.ok(trio, 'three own clones aged 24, 31 and 34 with z <= 0.5, a starter and a reserve among them, one asking more than his present wage')
    for (const { id, age: a, place } of trio) {
      for (const under of [0, 1]) {
        const s = fixture(seed)
        prep(s, trio.map((t) => t.id))
        const c = s.world.clones[id]
        assert.equal(ageOf(c, s.world.season), a)
        assert.ok(zAmb(c) <= 0.5)
        assert.equal(lineupOf(s, user(s)).starters.includes(id) ? 'starter' : 'reserve', place)
        const t = termsFor(s, c), offer = t.floor - under
        ok(s, { type: 'open-negotiation', cloneId: id, wageK: offer, years: 3 })
        const n = lastNeg(s)
        assert.deepEqual([n.kind, n.stage, n.turn], ['renewal', 'terms', 'clone'])
        assert.ok(Math.abs(n.hidden.reservationWageK! - t.rw) < 1e-9, `clone ${id} aged ${a} ${place}: the floor ${n.hidden.reservationWageK} against ${t.rw}`)
        assert.equal(n.hidden.leastPct ?? WM97.leastPct, t.leastPct, `clone ${id} aged ${a} ${place}: the floor limit`)
        assert.deepEqual(n.terms, { round: 1, demandWageK: t.dem, demandYears: t.pref, offerWageK: offer, offerYears: 3, askWageK: t.dem })
        advance(s)
        if (under === 0) {
          assert.equal(n.status, 'completed', `clone ${id} aged ${a} ${place}: an offer at the floor is agreed`)
          assert.equal(s.world.clones[id].contract!.renewalWageK, offer)
        } else {
          assert.deepEqual([n.status, n.turn], ['open', 'buyer'], `clone ${id} aged ${a} ${place}: an offer 1k under the floor is countered`)
          assert.equal(n.terms!.askWageK, wageCounter(t.floor, t.dem, offer, lengthAskOf(t.dem, 3, t.pref)), `clone ${id} aged ${a} ${place}: the counter`)
        }
      }
    }
  },

  'NEG-009'() {
    const s = fixture('neg-009'), w = s.world
    const c = own(s).find((x) => x.contract!.untilSeason === w.season && zAmb(x) <= 0.5)!
    assert.ok(c)
    const old = c.contract!.wageK, wage = demandOf(s, c) + 5, years = preferred(age(s, c))
    openSign(s, c, wage, years)
    const n = lastNeg(s)
    assert.deepEqual([n.kind, n.stage, n.sellerId, n.fee, n.turn], ['renewal', 'terms', null, null, 'clone'])
    const events = advance(s)
    assert.equal(neg(s, n.id).status, 'completed')
    assert.deepEqual(w.clones[c.id].contract, { wageK: old, untilSeason: w.season + years, academy: false, renewalWageK: wage })
    assert.deepEqual(news(events).filter((i) => i.toClubId === user(s)), [{ season: w.season, window: 'summer', day: 2, kind: 'renewal', cloneId: c.id, fromClubId: user(s), toClubId: user(s), feeK: 0, wageK: wage, years, name: null }])
    rejected(s, { type: 'open-negotiation', cloneId: c.id, wageK: wage, years }, 'own-clone')
    const rollover = toNextSummer(s)
    assert.ok(!news(rollover).some((i) => i.cloneId === c.id && i.kind === 'expiry'))
    assert.deepEqual(s.world.clones[c.id].contract, { wageK: wage, untilSeason: s.world.season - 1 + years, academy: false })
  },

  'NEG-010'() {
    const s = fixture('neg-010')
    toDay(s, 20)
    const [f] = freedCalm(s, 1)
    aiTasteOff(s, [f])
    const t = dearCalm(s).find((c) => keepsSquad(s, c))!   // a sale that leaves its seller legal completes at once
    const R = reservation(s, t), rw = rwOf(s, f), d = demandOf(s, f), y = preferred(age(s, f))
    const floorF = termsFloorOf(rw, y, y, d, WM97.leastPct)
    let offer = Math.ceil(0.61 * d)
    openBuy(s, t, Math.ceil(0.6 * t.marketValueK))
    const p1 = lastNeg(s).id   // ids after the AI clubs' negotiations of days 1–19 (WM-109, WM-111)
    openSign(s, f, offer)
    const p2 = lastNeg(s).id
    advance(s)
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 21 })
    assert.deepEqual([neg(s, p1).fee!.counterK, neg(s, p2).terms!.askWageK], [feeCounter(R, Math.ceil(0.6 * t.marketValueK)), floorF])
    ok(s, { type: 'accept', negotiationId: p1 })
    const rwT = rwOf(s, t), yT = preferred(age(s, t))
    const floorT = termsFloorOf(rwT, yT, yT, demandOf(s, t), WM97.leastPct)
    assert.deepEqual([neg(s, p1).stage, neg(s, p1).terms!.askWageK, neg(s, p1).terms!.demandYears], ['terms', floorT, yT])
    const done = ok(s, { type: 'accept', negotiationId: p1 })
    assert.equal(neg(s, p1).status, 'completed')
    assert.equal(news(done)[0].kind, 'purchase')
    // the deadline day opens, and the seller answers in the same command: with the pinned draw it agrees from 90% of R, else
    // counters at ⌈max(R, 1.1 × the offer)⌉
    const o = dearCalm(s).find((c) => c.id !== t.id && !negs(s).some((x) => x.status === 'open' && x.cloneId === c.id))!
    const Ro = reservation(s, o), fo = o.marketValueK
    openBuy(s, o, fo)
    const no = lastNeg(s)
    assert.deepEqual([no.cloneId, no.fee!.agreedK, no.fee!.counterK], [o.id, ...(fo * 100 >= 90 * Ro ? [fo, null] : [null, feeCounter(Ro, fo)])])
    ok(s, { type: 'walk-away', negotiationId: no.id })
    // the clone answers the counter in the same command, at the whole floor again
    offer += 1
    ok(s, { type: 'counter', negotiationId: p2, wageK: offer, years: y })
    assert.deepEqual([neg(s, p2).turn, neg(s, p2).terms!.askWageK], ['buyer', floorF])
    ok(s, { type: 'walk-away', negotiationId: p2 })
    // `advance` turns down the AI clubs' bids for the user's clones first: those end rejected
    const open = negs(s).filter((n) => n.status === 'open' && n.sellerId !== user(s))
    const events = advance(s)
    assert.deepEqual(updates(events), [])
    assert.ok(open.every((n) => n.status === 'closed' && n.end === 'deadline'), 'every negotiation still open closes deadline')
    assert.equal(s.world.market, undefined, 'no negotiation is left')
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 1 })
  },

  'NEG-011'() {
    const s = fixture('neg-011'), w = s.world
    const t = others(s)[0], fa = [...freeAgents(w)].sort(byId)[0], mine = own(s).find((c) => c.contract!.untilSeason === w.season)!
    openBuy(s, t, Math.ceil(0.6 * t.marketValueK))
    openSign(s, fa, demandOf(s, fa))
    openSign(s, mine, demandOf(s, mine))
    rejected(s, { type: 'open-negotiation', cloneId: t.id, feeK: t.marketValueK }, 'clone-in-talks')
    rejected(s, { type: 'open-negotiation', cloneId: fa.id, wageK: 50, years: 2 }, 'clone-in-talks')
    rejected(s, { type: 'open-negotiation', cloneId: mine.id, wageK: 50, years: 2 }, 'clone-in-talks')
    advance(s)
    if (neg(s, 1).status === 'open') {
      assert.equal(neg(s, 1).turn, 'buyer')
      assert.deepEqual(ok(s, { type: 'walk-away', negotiationId: 1 }), [upd(1, 'closed')])
      assert.equal(neg(s, 1).end, 'walked-away')
    }
    openBuy(s, w.clones[t.id], Math.ceil(0.6 * w.clones[t.id].marketValueK))
    assert.equal(lastNeg(s).cloneId, t.id)
  },

  'NEG-012'() {
    // the user holds WM92.maxOpenUser (12) open purchases,
    // signings and loans, an AI club WM92.maxOpen (3)
    const s = fixture('neg-012-b'), w = s.world
    assert.deepEqual([WM92.maxOpenUser, WM92.maxOpen], [12, 3])
    const [f] = freedCalm(s, 1)
    const buys = dearCalm(s).slice(0, WM92.maxOpenUser), next = buys.pop()!, fa = [...freeAgents(w)].sort(byId).find((c) => c.id !== f.id)!
    const mine = own(s).find((c) => c.contract!.untilSeason === w.season)!
    assert.ok(next && buys.length === WM92.maxOpenUser - 1 && mine)
    for (const t of buys) openBuy(s, t, Math.ceil(0.6 * t.marketValueK))
    openSign(s, f, Math.ceil(0.61 * demandOf(s, f)))
    rejected(s, { type: 'open-negotiation', cloneId: next.id, feeK: next.marketValueK }, 'negotiation-limit')
    rejected(s, { type: 'open-negotiation', cloneId: fa.id, wageK: demandOf(s, fa), years: 2 }, 'negotiation-limit')
    openSign(s, mine, demandOf(s, mine))
    assert.equal(lastNeg(s).kind, 'renewal')
    advance(s)
    // AI clubs bid for listed clones from season 1 (WM-109 need (4)); the user's purchases wait for him, the free agent for the clone (WM-97)
    assert.deepEqual(negs(s).filter((n) => n.kind !== 'renewal' && n.buyerId === user(s)).map((n) => [n.status, n.turn]),
      Array.from({ length: WM92.maxOpenUser }, (_, i) => ['open', i === WM92.maxOpenUser - 1 ? 'clone' : 'buyer']))
    rejected(s, { type: 'open-negotiation', cloneId: next.id, feeK: w.clones[next.id].marketValueK }, 'negotiation-limit')
    ok(s, { type: 'walk-away', negotiationId: 1 })
    openBuy(s, w.clones[next.id], w.clones[next.id].marketValueK)
    // an AI club with every role below its WM-41 minimum opens one negotiation a turn, up to 3, then none
    const a = fixture('neg-012-b'), k = a.world.leagues[0].clubIds.find((x) => x !== user(a))!
    const byRole = (r: string) => Object.values(a.world.clones).filter((c) => c.clubId === k && eligible(a, c) && c.role === r).sort(byId)
    for (const [r, keep] of [['P', 1], ['D', 5], ['M', 5], ['F', 3]] as const) free(a, byRole(r).slice(keep))
    const openBy = () => negs(a).filter((n) => n.status === 'open' && n.buyerId === k && n.kind !== 'renewal').length
    for (let i = 1; i <= WM92.maxOpen + 1; i++) {
      aiOpenFor(a, k)
      assert.equal(openBy(), Math.min(i, WM92.maxOpen), `turn ${i}`)
    }
  },

  'NEG-013'() {
    const s = fixture('neg-013'), w = s.world, u = user(s)
    const t = dearCalm(s)[0], t2 = others(s).find((c) => c.id !== t.id && affordable(s, c))!
    const big = { type: 'open-negotiation', cloneId: t.id, feeK: -5 }
    // window-closed, deadline
    const md = fixture('neg-013'); md.world.phase = { kind: 'matchday', next: 1 }
    rejected(md, { type: 'open-negotiation', cloneId: 999999, feeK: -5 }, 'window-closed')
    rejected(md, { type: 'counter', negotiationId: 99, feeK: -5 }, 'window-closed')
    rejected(md, { type: 'walk-away', negotiationId: 99 }, 'window-closed')
    // the deadline day opens negotiations; deadline is an answer past the user's 3 of the day, after negotiation-closed
    const dl = fixture('neg-013'); dl.world.phase = { kind: 'summer-window', day: 21 }
    rejected(dl, { type: 'open-negotiation', cloneId: 999999, feeK: -5 }, 'unknown-clone')
    const td = dearCalm(dl)[0]
    openBuy(dl, td, Math.ceil(0.6 * td.marketValueK))
    const nd = lastNeg(dl)
    assert.deepEqual([nd.cloneId, nd.turn], [td.id, 'buyer'], 'the seller answered at once')
    nd.deadlineAnswers = { buyer: 3, other: 1 }
    rejected(dl, { type: 'counter', negotiationId: nd.id, feeK: -5 }, 'deadline')
    rejected(dl, { type: 'accept', negotiationId: nd.id }, 'deadline')
    ok(dl, { type: 'walk-away', negotiationId: nd.id })
    rejected(dl, { type: 'counter', negotiationId: nd.id, feeK: -5 }, 'negotiation-closed')
    // unknown-negotiation, not-your-turn
    openBuy(s, t, Math.ceil(0.6 * t.marketValueK))
    rejected(s, { type: 'counter', negotiationId: 99, feeK: -5 }, 'unknown-negotiation')
    rejected(s, { type: 'counter', negotiationId: '1', feeK: 100 }, 'unknown-negotiation')
    rejected(s, { type: 'accept', negotiationId: 1.5 }, 'unknown-negotiation')
    rejected(s, { type: 'walk-away', negotiationId: 99 }, 'unknown-negotiation')
    rejected(s, { type: 'counter', negotiationId: 1, feeK: Number.NaN }, 'not-your-turn')
    rejected(s, { type: 'accept', negotiationId: 1 }, 'not-your-turn')
    // a walk-away is accepted on the other side's turn
    ok(copyOf(s.pack, s.world), { type: 'walk-away', negotiationId: 1 })
    // unknown-clone, own-clone, academy, clone-in-talks
    rejected(s, { type: 'open-negotiation', cloneId: 999999, feeK: -5 }, 'unknown-clone')
    rejected(s, { type: 'open-negotiation', cloneId: '5', feeK: 100 }, 'unknown-clone')
    // an own clone renews at any time, unless his renewal is agreed
    const mine = own(s).find((c) => c.contract!.untilSeason >= w.season + 1)!
    mine.contract!.renewalWageK = mine.contract!.wageK
    rejected(s, { type: 'open-negotiation', cloneId: mine.id, feeK: -5 }, 'own-clone')
    delete mine.contract!.renewalWageK
    const kid = Object.values(w.clones).find((c) => c.clubId !== null && c.clubId !== u && age(s, c) < WM39.eligibleAge)!
    assert.ok(kid, 'another club\'s academy clone')
    rejected(s, { type: 'open-negotiation', cloneId: kid.id, feeK: -5 }, 'academy')
    rejected(s, big, 'clone-in-talks')
    // renewal-ended (WM-98): the user's best-paid clone, in his last season, walks away from Cr 3k and is not opened again before day 5
    const ren = fixture('neg-013')
    const star = own(ren).sort((x, y) => y.contract!.wageK - x.contract!.wageK || x.id - y.id)[0]
    star.contract = { ...star.contract!, untilSeason: ren.world.season }
    ok(ren, { type: 'open-negotiation', cloneId: star.id, wageK: 3, years: 1 })
    advance(ren)
    assert.equal(ren.world.market!.negotiations.find((x) => x.cloneId === star.id)!.status, 'closed', 'the clone walks away')
    rejected(ren, { type: 'open-negotiation', cloneId: star.id, wageK: star.contract.wageK, years: 2 }, 'renewal-ended')
    const moved = fixture('neg-013')
    for (const c of others(moved).filter((x) => x.id !== t.id).slice(0, WM92.maxOpenUser)) openBuy(moved, c, 100)
    moved.world.clones[t.id].joinedSeason = moved.world.season
    // a move this season refuses no purchase, so with 6 open talks the rejection is negotiation-limit
    rejected(moved, big, 'negotiation-limit')
    ok(moved, { type: 'walk-away', negotiationId: lastNeg(moved).id })
    // and with one talk walked away from, t's purchase opens while he is still marked moved
    openBuy(moved, t, 100)
    assert.equal(lastNeg(moved).cloneId, t.id)
    assert.equal(moved.world.clones[t.id].joinedSeason, moved.world.season)
    const fa = [...freeAgents(w)].sort(byId)[0]
    for (const feeK of [0, -5, 1.5, Number.NaN, 1000001, '100', undefined]) rejected(s, { type: 'open-negotiation', cloneId: t2.id, feeK, years: 9 }, 'invalid-amount')
    for (const wageK of [2, 1000001, -1, Infinity]) rejected(s, { type: 'open-negotiation', cloneId: fa.id, wageK, years: 6 }, 'invalid-amount')
    const poor = fixture('neg-013')
    poor.world.clubs[user(poor)].finance.budgetK = -1
    for (const years of [0, 6, 2.5, undefined]) rejected(poor, { type: 'open-negotiation', cloneId: fa.id, wageK: 50, years }, 'invalid-length')
    // budget-negative, insufficient-budget; a seller at its minimum no longer refuses an opening; 32 no longer refuses one either
    rejected(poor, { type: 'open-negotiation', cloneId: t2.id, feeK: 5 }, 'budget-negative')
    const full = fixture('neg-013')
    fillTo32(full, new Set([t2.id]))
    rejected(full, { type: 'open-negotiation', cloneId: t2.id, feeK: full.world.clubs[user(full)].finance.budgetK + 1 }, 'insufficient-budget')
    const gk = cutKeepers(full, full.world.clones[t2.id].clubId!) ?? cutKeepers(full, others(full).find((c) => c.role === 'P' && c.clubId !== full.world.clones[t2.id].clubId)!.clubId!)!
    full.world.clubs[user(full)].finance.budgetK = 100000
    ok(full, { type: 'open-negotiation', cloneId: gk.id, feeK: 100 })
    assert.deepEqual([lastNeg(full).kind, lastNeg(full).cloneId, lastNeg(full).status], ['purchase', gk.id, 'open'])
    const minimum = fixture('neg-013')
    const keeper = cutKeepers(minimum, t2.clubId!) ?? cutKeepers(minimum, others(minimum).find((c) => c.role === 'P' && c.clubId !== t2.clubId)!.clubId!)!
    ok(minimum, { type: 'open-negotiation', cloneId: keeper.id, feeK: 100 })
    // counter, accept and walk-away on the user's turn
    advance(s)
    const n = neg(s, 1)
    if (n.status === 'open') {
      assert.equal(n.turn, 'buyer')
      for (const feeK of [0, 1.5, 1000001]) rejected(s, { type: 'counter', negotiationId: 1, feeK }, 'invalid-amount')
      s.world.clubs[u].finance.budgetK = -1
      rejected(s, { type: 'counter', negotiationId: 1, feeK: 100 }, 'budget-negative')
      rejected(s, { type: 'accept', negotiationId: 1 }, 'budget-negative')
      ok(s, { type: 'walk-away', negotiationId: 1 })
      rejected(s, { type: 'counter', negotiationId: 1, feeK: -5 }, 'negotiation-closed')
      rejected(s, { type: 'accept', negotiationId: 1 }, 'negotiation-closed')
      rejected(s, { type: 'walk-away', negotiationId: 1 }, 'negotiation-closed')
    } else assert.fail('the seller answered the first offer with a counter')
  },

  'NEG-014'() {
    for (const seed of ['neg-014-a', 'neg-014-b', 'neg-014-c', 'neg-014-d']) {
      const s = fixture(seed), w = s.world, u = user(s)
      const [f] = freedCalm(s, 1)
      aiTasteOff(s, [f])
      const t = dearCalm(s)[0]
      const seller = t.clubId!, R = reservation(s, t), fee = Math.ceil(R), rwF = rwOf(s, f)
      openBuy(s, t, fee)
      openSign(s, f, Math.ceil(rwF))
      const before = { buyer: structuredClone(w.clubs[u].finance), seller: structuredClone(w.clubs[seller].finance) }
      const shirtsBefore = new Set(Object.values(w.clones).filter((c) => c.clubId === u).map((c) => c.shirt))
      const roleNumber = (taken: Set<number | null>, c: Clone) => {
        const row = (WM147.classic as Partial<Record<Clone['mainPosition'], readonly number[]>>)[c.mainPosition] ?? []
        const n = row.find((x) => !taken.has(x))
        if (n !== undefined) return n
        let m: number = WM147.rest
        while (taken.has(m)) m++
        return m
      }
      advance(s)
      // the purchase's seller agrees the fee, opening personal terms on day 2
      assert.deepEqual([neg(s, 1).stage, neg(s, 1).turn], ['terms', 'buyer'])
      // the free agent hears the offers for two days: he is still waiting on day 2 (WM-97)
      assert.deepEqual([neg(s, 2).status, neg(s, 2).turn, w.clones[f.id].clubId], ['open', 'clone', null], seed)
      const purchaseNumber = roleNumber(shirtsBefore, w.clones[t.id])
      const d = demandOf(s, t), years = preferred(age(s, t))
      const done = ok(s, { type: 'accept', negotiationId: 1 })
      const tc = w.clones[t.id]
      assert.deepEqual([tc.clubId, tc.shirt, tc.joinedSeason, tc.clubMatches, tc.freeSeasons], [u, purchaseNumber, w.season, 0, 0], seed)
      assert.deepEqual(tc.contract, { wageK: d, untilSeason: w.season + years - 1, academy: false })
      assert.deepEqual(done, [
        { type: 'transfer-news', item: { season: w.season, window: 'summer', day: 2, kind: 'purchase', cloneId: t.id, fromClubId: seller, toClubId: u, feeK: fee, wageK: d, years, name: null, bidders: 1 } },
        upd(1, 'completed'),
      ])
      assert.deepEqual([w.clubs[u].finance.budgetK, w.clubs[u].finance.season.feesOutK], [before.buyer.budgetK - fee, before.buyer.season.feesOutK + fee])
      assert.deepEqual([w.clubs[seller].finance.budgetK, w.clubs[seller].finance.season.feesInK], [before.seller.budgetK + fee, before.seller.season.feesInK + fee])
      // the free agent signs on day 3, two days after his offer opened, with no fee and the next free number
      const taken = new Set(Object.values(w.clones).filter((c) => c.clubId === u).map((c) => c.shirt))
      const freeNumber = roleNumber(taken, w.clones[f.id])
      const day2 = advance(s)
      const fc = w.clones[f.id]
      assert.deepEqual([fc.clubId, fc.shirt, fc.joinedSeason, fc.clubMatches, fc.freeSeasons], [u, freeNumber, w.season, 0, 0], seed)
      assert.deepEqual(fc.contract, { wageK: Math.ceil(rwF), untilSeason: w.season + preferred(age(s, f)) - 1, academy: false })
      assert.deepEqual(news(day2).filter((i) => i.toClubId === u), [{ season: w.season, window: 'summer', day: 3, kind: 'free-agent', cloneId: f.id, fromClubId: null, toClubId: u, feeK: 0, wageK: Math.ceil(rwF), years: preferred(age(s, f)), name: null }])
      // completions that fail move nothing
      for (const fault of ['squad-full', 'insufficient-budget', 'seller-minimum'] as const) {
        const x = fixture(seed)
        const target = fault === 'seller-minimum'
          ? (() => { for (const k of new Set(others(x).map((c) => c.clubId!))) { const g = gkOf(x, k).find((c) => zAmb(c) <= 0.5 && c.marketValueK >= 100 && affordable(x, c) && willing(x, c)); if (g) return g } return null })()
          : dearCalm(x)[0]
        assert.ok(target, `${seed} ${fault}: a target`)
        const fx = Math.ceil(reservation(x, target))
        openBuy(x, target, fx)
        advance(x)
        assert.deepEqual([neg(x, 1).stage, neg(x, 1).turn], ['terms', 'buyer'], `${seed} ${fault}`)
        // WM-99's lowest wage offer is 10k, above the reservation wage of a clone whose demand is 10k
        ok(x, { type: 'counter', negotiationId: 1, wageK: Math.max(3, Math.ceil(rwOf(x, target))), years: preferred(age(x, target)) })
        if (fault === 'squad-full') fillTo32(x, new Set([target.id]))
        if (fault === 'insufficient-budget') x.world.clubs[user(x)].finance.budgetK = fx - 1
        if (fault === 'seller-minimum') {
          const k = target.clubId!, gks = gkOf(x, k)
          free(x, gks.filter((c) => c.id !== target.id).slice(1))
          // with no goalkeeper free the seller has no replacement to sign (WM-90)
          for (const c of [...freeAgents(x.world)]) if (c.role === 'P') delete x.world.clones[c.id]
          clubsChanged(x.world)
          x.derived = buildDerived(x.world)
        }
        const money = Object.fromEntries(Object.values(x.world.clubs).map((c) => [c.id, structuredClone(c.finance)]))
        const where = x.world.clones[target.id].clubId
        const events = advance(x)
        // a completion at the seller's minimum waits for its replacement, open, with the agreed terms
        // a completion at a full buyer's squad waits for a free place, open, with its place
        if (fault === 'seller-minimum') assert.deepEqual([neg(x, 1).status, neg(x, 1).turn, neg(x, 1).waiting !== undefined], ['open', 'clone', true], `${seed} ${fault}`)
        else if (fault === 'squad-full') assert.deepEqual([neg(x, 1).status, neg(x, 1).turn, neg(x, 1).waiting?.place], ['open', 'clone', 1], `${seed} ${fault}`)
        // WM-311: a completion over the user's budget waits for his choice, open, with no place
        else assert.deepEqual([neg(x, 1).status, neg(x, 1).turn, neg(x, 1).waiting?.money], ['open', 'buyer', 'ask'], `${seed} ${fault}`)
        assert.deepEqual(news(events).filter((i) => i.toClubId === user(x) || i.fromClubId === user(x) || i.cloneId === target.id), [], `${seed} ${fault}: no news`)
        assert.equal(x.world.clones[target.id].clubId, where)
        // AI clubs buy listed clones from season 1 (WM-109 need (4)); a club's money moves by its fees in the day's news only
        // several clubs may agree a fee for one clone; the item of the talks he left names the fee of the club he chose and moves no money
        const fees = (k: number, side: 'fromClubId' | 'toClubId') => news(events).filter((i) => i[side] === k && i.kind !== 'chose-other' && i.kind !== 'taken-over').reduce((a, i) => a + i.feeK, 0)
        for (const c of Object.values(x.world.clubs)) {
          const inK = fees(c.id, 'fromClubId'), outK = fees(c.id, 'toClubId')
          assert.deepEqual([c.finance.budgetK, c.finance.season.feesInK, c.finance.season.feesOutK], [money[c.id].budgetK + inK - outK, money[c.id].season.feesInK + inK, money[c.id].season.feesOutK + outK])
        }
      }
    }
  },

  'NEG-015'() {
    const s = fixture('neg-015'), w = s.world, u = user(s)
    const [t1, t2, t3] = dearCalm(s)
    openBuy(s, t1, Math.ceil(0.6 * t1.marketValueK))
    advance(s)
    assert.deepEqual([neg(s, 1).stage, neg(s, 1).turn], ['fee', 'buyer'])
    const lasts = own(s).filter((c) => zAmb(c) <= 0.5).slice(0, 2)
    for (const c of lasts) c.contract!.untilSeason = w.season
    const [r1, r2] = lasts
    openBuy(s, t2, Math.ceil(0.6 * t2.marketValueK))
    const id2 = lastNeg(s).id   // ids after the AI clubs' day-1 renewals (WM-111)
    openSign(s, r1, r1.contract!.wageK + 5)
    const id3 = lastNeg(s).id
    w.clubs[u].finance.budgetK = -1
    rejected(s, { type: 'open-negotiation', cloneId: t3.id, feeK: 100 }, 'budget-negative')
    rejected(s, { type: 'counter', negotiationId: 1, feeK: neg(s, 1).fee!.offerK + 1 }, 'budget-negative')
    rejected(s, { type: 'accept', negotiationId: 1 }, 'budget-negative')
    rejected(s, { type: 'open-negotiation', cloneId: r2.id, wageK: r2.contract!.wageK + 1, years: 2 }, 'budget-negative')
    openSign(s, r2, r2.contract!.wageK, 2)
    const id4 = lastNeg(s).id
    ok(s, { type: 'walk-away', negotiationId: 1 })
    const events = advance(s)
    assert.deepEqual([neg(s, id2).status, neg(s, id2).end, neg(s, id3).status, neg(s, id3).end], ['closed', 'budget-negative', 'closed', 'budget-negative'])
    assert.notEqual(neg(s, id4).end, 'budget-negative')
    // AI clubs' bids for the user's clones open the same day; the row reads the user's own talks
    assert.deepEqual(updates(events).map((e) => (e as { negotiationId: number }).negotiationId).filter((id) => neg(s, id).buyerId === u), [id2, id3, id4])
    // free agents below 0: only a signing that restores a minimum, at the demand
    const x = fixture('neg-015'), xu = user(x)
    const defenders = own(x).filter((c) => c.role === 'D')
    free(x, defenders.slice(5))
    assert.equal(count(own(x), (c) => c.role === 'D'), 5)
    assert.ok(own(x).length >= 22)
    x.world.clubs[xu].finance.budgetK = -1
    const fas = [...freeAgents(x.world)].sort(byId)
    const d = fas.find((c) => c.role === 'D' && !defenders.some((y) => y.id === c.id))!, m = fas.find((c) => c.role === 'M')!
    rejected(x, { type: 'open-negotiation', cloneId: m.id, wageK: demandOf(x, m), years: 2 }, 'budget-negative')
    rejected(x, { type: 'open-negotiation', cloneId: d.id, wageK: demandOf(x, d) + 1, years: 2 }, 'budget-negative')
    openSign(x, d, demandOf(x, d), 2)
  },

  'NEG-016'() {
    trace = []
    try {
      for (const id of ['NEG-001', 'NEG-010', 'NEG-014'] as const) (rows[id] as () => void)()
    } finally {
      const seen = trace
      trace = null
      assert.ok(seen.length > 0)
      const hiddenKeys = ['hidden', 'reservationK', 'reservationWageK']
      for (const x of seen) {
        const json = JSON.stringify(x)
        for (const k of hiddenKeys) assert.ok(!json.includes(`"${k}"`), `${k} in ${json}`)
        const o = x as Record<string, unknown>
        if (o.type === 'negotiation-updated') assert.deepEqual(Object.keys(o).sort(), ['negotiationId', 'status', 'type'])
        if (o.kind === 'negotiation-reply') assert.deepEqual(Object.keys(o).sort(), ['kind', 'negotiationId'])
        if ('code' in o) for (const k of Object.keys(o)) assert.ok(['code', 'cloneId', 'negotiationId', 'problems'].includes(k), `rejection key ${k}`)
      }
      assert.ok(seen.some((x) => (x as { kind?: string }).kind === 'negotiation-reply'))
    }
  },

  'NEG-017'() {
    const s = fixture('neg-017')
    // the first AI club cut to 21 eligible clones, outfielders of the highest ids freed, so the upkeep has a need to fill
    const k0 = Math.min(...others(s).map((c) => c.clubId!)) as ClubId
    const own0 = others(s).filter((c) => c.clubId === k0)
    assert.ok(own0.length > 21, `club ${k0} holds ${own0.length} eligible clones`)
    free(s, own0.filter((c) => c.role !== 'P').slice(-(own0.length - 21)))
    const events = toNextSummer(s)
    const signed = news(events).filter((i) => i.kind === 'upkeep' && i.toClubId !== user(s))
    assert.ok(signed.length > 0, 'upkeep signings at the rollover')
    // a purchase of an upkeep signing opens, its talks marked for next season
    const first = signed[0]
    openBuy(s, s.world.clones[first.cloneId], 100)
    const negsView = (() => { const v = runQuery(s, { type: 'negotiations' }); assertViewShape(v); return v as NegotiationsView })()
    const upkeepItem = negsView.items.find((n) => n.cloneId === first.cloneId)
    assert.ok(upkeepItem, 'the upkeep signing\'s purchase is open')
    assert.equal((upkeepItem as unknown as { nextSeason?: boolean }).nextSeason, true)
    const k = first.toClubId!
    const drafted = Object.values(s.world.clones).find((c) => c.clubId === k && c.joinedSeason === null && eligible(s, c))!
    assert.ok(drafted)
    openBuy(s, drafted, Math.ceil(0.6 * drafted.marketValueK))
    const after = (() => { const v = runQuery(s, { type: 'negotiations' }); assertViewShape(v); return v as NegotiationsView })()
    const draftItem = after.items.find((n) => n.cloneId === drafted.id)
    assert.ok(draftItem, 'the drafted clone\'s purchase is open')
    assert.equal((draftItem as unknown as { nextSeason?: boolean }).nextSeason, false)
  },

  'NEG-018'() {
    for (const seed of ['neg-018-a', 'neg-018-b', 'neg-018-c', 'neg-018-e']) {
      const setup = (budget: number) => {
        const s = fixture(seed)
        for (const k of [...new Set(others(s).map((c) => c.clubId!))]) {
          if (gkOf(s, k).length < 3) continue
          const probe = fixture(seed)
          const g = cutKeepers(probe, k)
          if (!g || g.marketValueK < 100 || !affordable(probe, g) || !willing(probe, g)) continue
          const target = cutKeepers(s, k)!
          s.world.clubs[k].finance.budgetK = budget
          return { s, target, k }
        }
        throw new Error(`${seed}: no club to cut`)
      }
      const { s, target, k } = setup(-1000)
      const freeGks = () => [...freeAgents(s.world)].filter((c) => c.role === 'P')
      const repl = freeGks().sort((a, b) => demandOf(s, a) - demandOf(s, b) || a.id - b.id)[0]
      const rd = demandOf(s, repl), ry = preferred(age(s, repl))
      openBuy(s, target, Math.ceil(reservation(s, target)))
      advance(s)
      const d = neg(s, 1).terms!.askWageK, years = neg(s, 1).terms!.demandYears
      const events = ok(s, { type: 'accept', negotiationId: 1 })
      const w = s.world
      assert.deepEqual(news(events).map((i) => [i.kind, i.cloneId, i.fromClubId, i.toClubId, i.feeK, i.wageK, i.years]), [
        ['free-agent', repl.id, null, k, 0, rd, ry],
        ['purchase', target.id, k, user(s), neg(s, 1).fee!.agreedK, d, years],
      ], seed)
      assert.deepEqual([w.clones[repl.id].clubId, w.clones[repl.id].contract], [k, { wageK: rd, untilSeason: w.season + ry - 1, academy: false }])
      assert.equal(gkOf(s, k).length, 2)
      // a seller at 0 at its minimum: the purchase opens (it waits for the seller's replacement once agreed)
      const zero = setup(0)
      ok(zero.s, { type: 'open-negotiation', cloneId: zero.target.id, feeK: Math.ceil(reservation(zero.s, zero.target)) })
      // with no free goalkeeper outside talks
      const busy = setup(-1000)
      const gks = [...freeAgents(busy.s.world)].filter((c) => c.role === 'P').sort(byId)
      const third = others(busy.s).find((c) => c.clubId !== busy.k)!.clubId!
      for (const g of gks.slice(1)) setClub(busy.s.world, g, third)
      openSign(busy.s, gks[0], demandOf(busy.s, gks[0]))
      ok(busy.s, { type: 'open-negotiation', cloneId: busy.target.id, feeK: Math.ceil(reservation(busy.s, busy.target)) })
    }
  },
  'NEG-019'() {
    // WM-98: the user's two best-paid clones put in their last season; one offered half his demand, one three quarters
    const s = fixture('neg-019')
    const [a, b] = own(s).sort((x, y) => y.contract!.wageK - x.contract!.wageK || x.id - y.id)
    for (const c of [a, b]) c.contract = { ...c.contract!, untilSeason: s.world.season }
    const demand = (c: Clone) => renewalPrompts(s).find((r) => r.cloneId === c.id)!
    const da = demand(a), db = demand(b)
    assert.ok(da.demandWageK >= 10 && db.demandWageK >= 10, 'demands above the floor')
    ok(s, { type: 'open-negotiation', cloneId: a.id, wageK: Math.floor(da.demandWageK / 2), years: da.demandYears })
    ok(s, { type: 'open-negotiation', cloneId: b.id, wageK: Math.ceil(db.demandWageK * 0.75), years: db.demandYears })
    advance(s)
    const na = s.world.market!.negotiations.find((n) => n.cloneId === a.id)!
    assert.deepEqual([na.status, na.end], ['closed', 'terms'], 'the clone offered half his demand walks away')
    const nb = s.world.market!.negotiations.find((n) => n.cloneId === b.id)!
    assert.deepEqual([nb.status, nb.turn], ['open', 'buyer'], 'the clone offered three quarters counters')
    assert.ok(nb.terms!.askWageK > nb.terms!.offerWageK! && nb.terms!.askWageK <= db.demandWageK, 'his ask lies between the offer and the demand')
    ok(s, { type: 'walk-away', negotiationId: nb.id })
    assert.deepEqual([na.endedDay, nb.endedDay], [2, 2], 'both renewals ended on window day 2')
    for (const c of [a, b]) {
      assert.equal(renewalPrompts(s).some((r) => r.cloneId === c.id), false, `clone ${c.id}'s prompt is gone`)
      rejected(s, { type: 'open-negotiation', cloneId: c.id, wageK: c.contract!.wageK, years: 2 }, 'renewal-ended')
    }
    // WM-98: in a window the bar lasts WM98.retryDays days; on day 5 both open again
    for (const d of [3, 4]) {
      advance(s)
      assert.deepEqual(s.world.phase, { kind: 'summer-window', day: d })
      for (const c of [a, b]) rejected(s, { type: 'open-negotiation', cloneId: c.id, wageK: c.contract!.wageK, years: 2 }, 'renewal-ended')
    }
    advance(s)
    assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 5 })
    for (const c of [a, b]) assert.ok(renewalPrompts(s).some((r) => r.cloneId === c.id), `clone ${c.id}'s prompt is back on day 5`)
    ok(s, { type: 'open-negotiation', cloneId: a.id, wageK: a.contract!.wageK, years: 2 })
    ok(s, { type: 'walk-away', negotiationId: lastNeg(s).id })
    // the contract stays to run down: it ends this season and the clone leaves on a free at rollover (WM-89)
    for (const c of [a, b]) assert.equal(s.world.clones[c.id].contract!.untilSeason, s.world.season)
  },
  'NEG-020'() {
    // WM-98: renewal talks on a matchday; the clone answers as the matchday is played.
    // WM-245: the AI clubs may open purchases on matchdays 1 and 2, and the user's purchase of a club's clone and a free agent's
    // signing open on a matchday (WM-92, WM-99).
    const s = fixture('neg-020')
    dayTo(s, 3)
    const mine = (n: { buyerId: ClubId | null; sellerId: ClubId | null }) => n.buyerId === user(s) || n.sellerId === user(s)
    assert.ok((s.world.market?.negotiations ?? []).every((n) => (n.kind === 'purchase' || n.kind === 'free-agent') && !mine(n) && n.openedOnMatchday === true),
      'matchday 3 holds only the AI clubs\' matchday talks')
    const c = own(s).find((x) => !x.contract!.academy && !unsettled(s, x) && x.contract!.untilSeason > s.world.season)!
    c.contract = { ...c.contract!, untilSeason: s.world.season }
    assert.deepEqual(pendingDecisions(s), [], 'a contract in its last season is no decision')
    const p = renewalPrompts(s, c.id)[0]
    assert.ok(p, 'the card carries the renewal')
    assert.ok(freeAgents(s.world).length > 0, 'a free agent to sign')
    const cpWorld = structuredClone(s.world)
    const cp: Session = { pack: synthetic, world: cpWorld, derived: buildDerived(cpWorld), journal: [], version: 0 }
    ok(cp, { type: 'open-negotiation', cloneId: freeAgents(s.world)[0].id, wageK: 10, years: 2 })
    const opened = cpWorld.market!.negotiations.at(-1)!
    assert.deepEqual({ kind: opened.kind, status: opened.status, turn: opened.turn, openedDay: opened.openedDay, openedOnMatchday: opened.openedOnMatchday },
      { kind: 'free-agent', status: 'open', turn: 'clone', openedDay: 3, openedOnMatchday: true })
    const others = Object.values(s.world.clones).filter((x) => x.clubId !== null && x.clubId !== user(s) && eligible(s, x)).sort(byId)
    const bought = others.find((x) => {
      const r = applyCommand(s, { type: 'open-negotiation', cloneId: x.id, feeK: 100 })
      assert.ok(r.ok || r.rejection.code !== 'window-closed', 'a purchase of a club\'s clone is not window-closed on a matchday')
      return r.ok
    })
    assert.ok(bought, 'a purchase of a club\'s clone opens on a matchday')
    ok(s, { type: 'open-negotiation', cloneId: c.id, wageK: p.demandWageK, years: p.demandYears })
    const n = s.world.market!.negotiations.find((x) => x.kind === 'renewal' && x.cloneId === c.id)!
    assert.deepEqual([n.kind, n.status, n.turn, n.openedDay], ['renewal', 'open', 'clone', 3])
    assert.ok(Math.abs(n.hidden.reservationWageK! - rwOf(s, c)) < 1e-9, 'the reservation wage is drawn with the matchday key m3')
    assert.deepEqual(pendingDecisions(s), [], 'talks waiting on the clone block nothing')
    answer(s)
    ok(s, { type: 'play-matchday' })
    assert.deepEqual(s.world.phase, { kind: 'matchday', next: 4 })
    assert.equal(s.world.clones[c.id].contract!.renewalWageK, p.demandWageK, 'the clone agrees at the demand on the matchday played')
    const news = (s.world.news ?? []).filter((x) => x.kind === 'renewal' && x.cloneId === c.id)
    assert.deepEqual(news.map((x) => [x.window, x.day]), [['season', 3]])
  },

  'NEG-021'() {
    // WM-98: a renewal that ended outside a window opens again once the next matchday is played; no season lock
    const s = fixture('neg-021')
    dayTo(s, 2)
    const c = own(s).filter((x) => !x.contract!.academy).sort((x, y) => y.contract!.wageK - x.contract!.wageK || x.id - y.id)[0]   // the best-paid, his demand well above the floor
    c.contract = { ...c.contract!, untilSeason: s.world.season }
    const p = renewalPrompts(s, c.id)[0]
    const low: Command = { type: 'open-negotiation', cloneId: c.id, wageK: 3, years: p.demandYears }
    ok(s, low)
    answer(s)
    ok(s, { type: 'play-matchday' })
    // an AI club's purchase opened on matchday 1 may come before the renewal in the market's list
    assert.equal(s.world.market!.negotiations.find((x) => x.kind === 'renewal' && x.cloneId === c.id)!.status, 'closed')
    rejected(s, low, 'renewal-ended')
    assert.deepEqual(renewalPrompts(s, c.id), [])
    answer(s)
    ok(s, { type: 'play-matchday' })
    assert.equal(renewalPrompts(s, c.id).length, 1)
    ok(s, low)
  },

  'NEG-022'() {
    // the last matchday closes renewal talks still open; season-end opens none; the clone leaves on a free at rollover
    // the board keeps the user (boardKeepsUser), so no sacking ends the walk
    const s = fixture('neg-022')
    while (!(s.world.phase.kind === 'matchday' && s.world.phase.next === MD)) { answer(s); ok(s, { type: s.world.phase.kind === 'matchday' ? 'play-matchday' : 'advance-window-day' }) }
    // a clone already pre-contracted to another club (WM-98) has no renewal to open, so he is passed over
    const leaving = new Set((s.world.pendingTransfers ?? []).map((t) => t.cloneId))
    const c = own(s).filter((x) => !x.contract!.academy && !leaving.has(x.id)).sort((x, y) => y.contract!.wageK - x.contract!.wageK || x.id - y.id)[0]   // the best-paid, his demand well above the floor
    c.contract = { ...c.contract!, untilSeason: s.world.season }
    const p = renewalPrompts(s, c.id)[0]
    ok(s, { type: 'open-negotiation', cloneId: c.id, wageK: Math.max(3, Math.ceil(p.demandWageK * 0.6)), years: p.demandYears })
    answer(s)
    ok(s, { type: 'play-matchday' })
    assert.equal(s.world.phase.kind, 'season-end')
    assert.equal(s.world.market, undefined, 'the market is gone with the season')
    assert.equal(s.world.clones[c.id].contract!.renewalWageK, undefined)
    rejected(s, { type: 'open-negotiation', cloneId: c.id, wageK: p.demandWageK, years: p.demandYears }, 'window-closed')
    ok(s, { type: 'continue' })
    assert.notEqual(s.world.clones[c.id]?.clubId ?? null, user(s))
  },

  'NEG-059'() {
    // the event view of a `closed` update carries the talks it ended, which the negotiations view no longer lists once the
    // market is gone (the season's last matchday) or, for a renewal, a matchday later (NEG-021)
    const s = fixture('neg-059')
    dayTo(s, 2)
    const best = () => {
      const leaving = new Set((s.world.pendingTransfers ?? []).map((t) => t.cloneId))
      const c = own(s).filter((x) => !x.contract!.academy && !x.loan && !leaving.has(x.id)).sort((x, y) => y.contract!.wageK - x.contract!.wageK || x.id - y.id)[0]
      c.contract = { ...c.contract!, untilSeason: s.world.season }
      return c
    }
    const closedViews = (events: readonly EngineEvent[]) => {
      const views = eventViews(s, events)
      for (const v of views) {
        assertViewShape(v)
        if (v.type === 'negotiation-updated' && v.status !== 'closed') assert.equal(v.talk, null, `a ${v.status} update carries talks`)
      }
      return views.flatMap((v) => (v.type === 'negotiation-updated' && v.talk ? [v.talk] : []))
    }
    const ended = () => (runQuery(s, { type: 'negotiations' }) as NegotiationsView).ended
    const c = best()
    ok(s, { type: 'open-negotiation', cloneId: c.id, wageK: 3, years: renewalPrompts(s, c.id)[0].demandYears })
    answer(s)
    const [told] = closedViews(ok(s, { type: 'play-matchday' })).filter((n) => n.cloneId === c.id)
    assert.deepEqual([told?.kind, told?.side, told?.status], ['renewal', 'buyer', 'closed'])
    assert.ok(told.end !== null && told.end !== 'walked-away', String(told.end))
    assert.deepEqual(told, ended().find((n) => n.cloneId === c.id), 'the same talks as the negotiations view lists')
    answer(s)
    ok(s, { type: 'play-matchday' })
    assert.ok(!ended().some((n) => n.kind === 'renewal' && n.cloneId === c.id), 'a matchday later the view lists it no more')

    while (!(s.world.phase.kind === 'matchday' && s.world.phase.next === MD)) { answer(s); ok(s, { type: s.world.phase.kind === 'matchday' ? 'play-matchday' : 'advance-window-day' }) }
    const last = best()
    const p = renewalPrompts(s, last.id)[0]
    ok(s, { type: 'open-negotiation', cloneId: last.id, wageK: Math.max(3, Math.ceil(p.demandWageK * 0.6)), years: p.demandYears })
    answer(s)
    const lastTold = closedViews(ok(s, { type: 'play-matchday' }))
    assert.equal(s.world.market, undefined, 'the market is gone with the season')
    assert.deepEqual(ended(), [])
    assert.equal(lastTold.filter((n) => n.cloneId === last.id && n.kind === 'renewal' && n.status === 'closed').length, 1)
    // no talks of clubs the user is no party to
    assert.ok([told, ...lastTold].every((n) => n.buyerId === user(s) || n.sellerId === user(s)))
  },
}
