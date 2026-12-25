// Rows of WM-99, WM-258: an offer can be withdrawn while the other side decides, the user's by a walk-away on the
// other side's turn and an AI buyer's when a signing of the role has filled the need its talks serve or its budget no longer
// covers the fee. Run by withdrawals.test.ts and by specs/adapters/withdrawals.ts.
import assert from 'node:assert/strict'

import { clubsChanged } from '../src/club-index.ts'
import {
  ROLES, WM18, WM39, WM41, WM109, aiOpen, applyCommand, buildDerived, buildPackIndex, completeDeal, createCareer, demand, managersOf, marketDay, newScan,
  openNegotiation, pendingDecisions, slotValue, worldHash,
  type Clone, type CloneId, type ClubId, type Command, type EngineEvent, type MarketDay, type MarketNeed, type Negotiation, type OpenOptions,
  type Role, type Session, type World,
} from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const RICH = 5_000_000

function summer(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s))
  must(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s
}
function must(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
/** The command is rejected with `code` and changes nothing: world, journal and version. */
function refused(s: Session, cmd: Command, code: string): void {
  const before = [worldHash(s.world), s.journal.length, s.version]
  const r = applyCommand(s, cmd)
  assert.ok(!r.ok, `accepted: ${JSON.stringify(cmd)}`)
  assert.equal(r.rejection.code, code, JSON.stringify(r.rejection))
  assert.deepEqual([worldHash(s.world), s.journal.length, s.version], before, `${JSON.stringify(cmd)} changed the session`)
}
const user = (s: Session) => s.world.userClubId!
const eligible = (w: World) => (c: Clone) => w.season - c.birthSeason >= WM39.eligibleAge
const inAnyTalks = (w: World, id: number) => (w.market?.negotiations ?? []).some((n) => n.status === 'open' && n.cloneId === id)
const last = (w: World): Negotiation => w.market!.negotiations[w.market!.negotiations.length - 1]
/** The window day on, every AI bid for the user's clones but `keep` declined first (they block the day). */
function advance(s: Session, keep: ReadonlySet<number> = new Set()): EngineEvent[] {
  for (const d of pendingDecisions(s)) {
    if (d.kind === 'negotiation-reply' && !keep.has(d.negotiationId)) must(s, { type: 'walk-away', negotiationId: d.negotiationId })
  }
  return must(s, { type: 'advance-window-day' })
}
/** An AI club other than the user's, rich, whose squad keeps every WM-41 minimum. */
function aiClub(s: Session, i = 1): ClubId {
  const k = pack.league.clubIds[i]
  assert.notEqual(k, user(s))
  s.world.clubs[k].finance.budgetK = RICH
  return k
}
/** A clone of club `j`'s role `r`, eligible, in no talks, whose sale keeps `j` above the role's minimum. */
function clubClone(s: Session, j: ClubId, r: Role): Clone {
  const w = s.world, of = Object.values(w.clones).filter((c) => c.clubId === j && c.role === r && eligible(w)(c))
  assert.ok(of.length > WM41.roleMin[r], `club ${j} holds ${of.length} of role ${r}`)
  return of.find((c) => !inAnyTalks(w, c.id))!
}
const freeAgent = (s: Session, r: Role): Clone => {
  const w = s.world
  const c = Object.values(w.clones).find((x) => x.clubId === null && x.role === r && eligible(w)(x) && !inAnyTalks(w, x.id))
  assert.ok(c, `a free agent of role ${r}`)
  return c
}

/**
 * WDR-001: the user withdraws his offer on the other side's turn: a purchase on the seller's, a free-agent signing and a renewal on
 * the clone's (closed `walked-away`), a bid for his clone he countered on the buyer's (closed `rejected`); counter and accept
 * stay `not-your-turn`, and a seller's walk-away once the fee is agreed too (WM-93).
 */
export function wdr001(): void {
  const s = summer('wdr-001'), w = s.world, u = user(s)
  const j = aiClub(s, 2)
  const budget = w.clubs[u].finance.budgetK
  // a purchase on the seller's turn
  const x = clubClone(s, j, 'M')
  must(s, { type: 'open-negotiation', cloneId: x.id, feeK: x.marketValueK })
  const buy = last(w)
  assert.deepEqual([buy.kind, buy.buyerId, buy.turn], ['purchase', u, 'seller'])
  refused(s, { type: 'counter', negotiationId: buy.id, feeK: x.marketValueK + 10 }, 'not-your-turn')
  refused(s, { type: 'accept', negotiationId: buy.id }, 'not-your-turn')
  must(s, { type: 'walk-away', negotiationId: buy.id })
  assert.deepEqual([buy.status, buy.end, buy.fee!.counterK, buy.fee!.agreedK], ['closed', 'walked-away', null, null])
  assert.equal(w.clubs[u].finance.budgetK, budget, 'no money moves')
  refused(s, { type: 'walk-away', negotiationId: buy.id }, 'negotiation-closed')
  // a free-agent signing on the clone's turn
  const f = freeAgent(s, 'D')
  const ask = demand(w, s.derived, f.id)
  must(s, { type: 'open-negotiation', cloneId: f.id, wageK: ask.wageK, years: ask.years })
  const sign = last(w)
  assert.deepEqual([sign.kind, sign.turn], ['free-agent', 'clone'])
  refused(s, { type: 'accept', negotiationId: sign.id }, 'not-your-turn')
  must(s, { type: 'walk-away', negotiationId: sign.id })
  assert.deepEqual([sign.status, sign.end], ['closed', 'walked-away'])
  // a renewal on the clone's turn
  const own = Object.values(w.clones).find((c) => c.clubId === u && eligible(w)(c) && c.contract && !c.contract.academy && !inAnyTalks(w, c.id))!
  const wants = demand(w, s.derived, own.id)
  must(s, { type: 'open-negotiation', cloneId: own.id, wageK: 2 * wants.wageK, years: Math.max(1, own.contract!.untilSeason - w.season + 1) })
  const renew = last(w)
  assert.deepEqual([renew.kind, renew.turn], ['renewal', 'clone'])
  must(s, { type: 'walk-away', negotiationId: renew.id })
  assert.deepEqual([renew.status, renew.end], ['closed', 'walked-away'])
  // the next day draws no answer for any of them
  advance(s)
  for (const n of [buy, sign, renew]) assert.deepEqual([n.status, n.end], ['closed', 'walked-away'], `negotiation ${n.id} after the day`)
  // a bid for his clone, countered: withdrawn on the buyer's turn, closed rejected
  const k = aiClub(s, 3)
  const mine = Object.values(w.clones).filter((c) => c.clubId === u && c.role === 'M' && eligible(w)(c) && !inAnyTalks(w, c.id))
  const bench: MarketNeed = { kind: 'bench', cloneId: mine[0].id }
  openNegotiation(s, k, mine[0].id, { feeK: mine[0].marketValueK }, { limitK: 10 * mine[0].marketValueK, need: bench })
  const bid = last(w)
  assert.deepEqual([bid.sellerId, bid.turn], [u, 'seller'])
  must(s, { type: 'counter', negotiationId: bid.id, feeK: 3 * mine[0].marketValueK })
  assert.equal(bid.turn, 'buyer')
  refused(s, { type: 'accept', negotiationId: bid.id }, 'not-your-turn')
  must(s, { type: 'walk-away', negotiationId: bid.id })
  assert.deepEqual([bid.status, bid.end], ['closed', 'rejected'])
  // a bid accepted: the fee agreed is final, so the seller cannot walk away from the personal terms
  openNegotiation(s, k, mine[1].id, { feeK: mine[1].marketValueK }, { limitK: 10 * mine[1].marketValueK, need: { kind: 'bench', cloneId: mine[1].id } })
  const sold = last(w)
  must(s, { type: 'accept', negotiationId: sold.id })
  assert.deepEqual([sold.status, sold.stage, sold.fee!.agreedK], ['open', 'terms', mine[1].marketValueK])
  refused(s, { type: 'walk-away', negotiationId: sold.id }, 'not-your-turn')
}

/**
 * WDR-002: an AI club cut to `keepers` goalkeepers opens a purchase of another club's goalkeeper for its role minimum, then signs a
 * free agent of role `signed`; the day after, the purchase is withdrawn when the signing is a goalkeeper that meets the minimum.
 */
function needCase(seed: string, keepers: number, signed: Role): { s: Session; n: Negotiation } {
  const s = summer(seed), w = s.world, k = aiClub(s)
  for (const c of Object.values(w.clones).filter((c) => c.clubId === k && c.role === 'P' && eligible(w)(c)).slice(keepers)) Object.assign(c, { clubId: null, contract: null, shirt: null })
  clubsChanged(w)
  s.derived = buildDerived(w)
  const need: MarketNeed = { kind: 'role-minimum', role: 'P' }
  const j = pack.league.clubIds.find((x) => x !== k && x !== user(s) && Object.values(w.clones).filter((c) => c.clubId === x && c.role === 'P' && eligible(w)(c)).length > WM41.roleMin.P)!
  const g = clubClone(s, j, 'P')
  openNegotiation(s, k, g.id, { feeK: g.marketValueK }, { limitK: 10 * g.marketValueK, need })
  const n = last(w)
  assert.deepEqual([n.kind, n.buyerId, n.turn, n.status], ['purchase', k, 'seller', 'open'])
  const f = freeAgent(s, signed)
  openNegotiation(s, k, f.id, null, { limitK: null, need: signed === 'P' ? need : { kind: 'squad-minimum' } })
  const sign = last(w), ask = demand(w, s.derived, f.id)
  completeDeal(s, sign, ask.wageK, ask.years, 1)
  assert.deepEqual([sign.status, w.clones[f.id].clubId], ['completed', k])
  advance(s)
  return { s, n }
}
export function wdr002(): void {
  // one goalkeeper left, a goalkeeper signed: two, the minimum met, the purchase withdrawn before the seller answers
  const met = needCase('wdr-002', 1, 'P')
  assert.deepEqual([met.n.status, met.n.end, met.n.fee!.counterK, met.n.fee!.agreedK], ['closed', 'walked-away', null, null])
  // a defender signed instead: the need stands and the purchase is not withdrawn
  const other = needCase('wdr-002', 1, 'D')
  assert.notEqual(other.n.end, 'walked-away', 'a signing of another role withdraws nothing')
  // no goalkeeper left, one signed: one, still under the minimum of 2, and the purchase stands
  const short = needCase('wdr-002', 0, 'P')
  assert.notEqual(short.n.end, 'walked-away', 'a need not yet met withdraws nothing')
}

/**
 * WDR-003: an AI club's purchase at fee F, its budget then set to `budgetK`; the day after, the purchase is withdrawn when the
 * budget less the committed fees no longer covers F, on the seller's turn and, for a bid for the user's clone, on its own turn
 * after his counter and in personal terms once he accepted (a fell-through item tells him).
 */
function budgetCase(seed: string, budgetK: (feeK: number) => number): Negotiation {
  const s = summer(seed), w = s.world, k = aiClub(s)
  const j = pack.league.clubIds.find((x) => x !== k && x !== user(s))!
  const x = clubClone(s, j, 'M')
  openNegotiation(s, k, x.id, { feeK: x.marketValueK }, { limitK: 10 * x.marketValueK, need: { kind: 'bench', cloneId: x.id } })
  const n = last(w)
  w.clubs[k].finance.budgetK = budgetK(x.marketValueK)
  advance(s)
  return n
}
export function wdr003(): void {
  const short = budgetCase('wdr-003', (f) => f - 1)
  assert.deepEqual([short.status, short.end, short.fee!.counterK, short.fee!.agreedK], ['closed', 'walked-away', null, null])
  const covered = budgetCase('wdr-003', (f) => f)
  assert.notEqual(covered.end, 'walked-away', 'a fee the budget covers is not withdrawn')
  const negative = budgetCase('wdr-003', () => -1)
  assert.equal(negative.end, 'budget-negative', 'below 0 WM-90 ends the purchase as before')
  // a bid for the user's clone: countered by him, then on the buyer's own turn
  const s = summer('wdr-003-sale'), w = s.world, u = user(s), k = aiClub(s)
  const mine = Object.values(w.clones).filter((c) => c.clubId === u && c.role === 'M' && eligible(w)(c) && !inAnyTalks(w, c.id))
  const [a, b] = mine
  openNegotiation(s, k, a.id, { feeK: a.marketValueK }, { limitK: 10 * a.marketValueK, need: { kind: 'bench', cloneId: a.id } })
  const bidA = last(w)
  must(s, { type: 'counter', negotiationId: bidA.id, feeK: 2 * a.marketValueK })
  openNegotiation(s, k, b.id, { feeK: b.marketValueK }, { limitK: 10 * b.marketValueK, need: { kind: 'bench', cloneId: b.id } })
  const bidB = last(w)
  must(s, { type: 'accept', negotiationId: bidB.id })
  assert.equal(bidB.fee!.agreedK, b.marketValueK)
  w.clubs[k].finance.budgetK = Math.min(a.marketValueK, b.marketValueK) - 1
  const news = (w.news ?? []).length
  advance(s, new Set([bidA.id, bidB.id]))
  assert.deepEqual([bidA.status, bidA.end], ['closed', 'walked-away'])
  assert.deepEqual([bidB.status, bidB.end, w.clones[b.id].clubId], ['closed', 'walked-away', u])
  const told = (w.news ?? []).slice(news).filter((x) => (x.kind as string) === 'fell-through' && x.cloneId === b.id)
  assert.equal(told.length, 1, 'the sale that fell through is told')
  assert.equal((told[0] as { end?: string }).end, 'walked-away')
}

/** The session's market day as the window day reads it, with its clubs' managers (WM-114), as `windowDay`'s memo. */
const dayOf = (s: Session): MarketDay => marketDay(s.world, s.derived, false, managersOf(s.world, s.pack))

/**
 * Club `k`'s lineup slots read from the rule's text (WM-109 need (4)): each slot's bench cover (the best eligible non-starter's
 * slot value there, the starter's with no bench), the starter's slot value, and `extra` clone ids counted on the bench.
 */
function benchSlots(s: Session, day: MarketDay, k: ClubId, extra: readonly CloneId[] = []) {
  const d = s.derived, lineup = day.lineup(k)!, slots = WM18.formations[lineup.formation]
  const bench = day.squad(k).filter((c) => !lineup.starters.includes(c.id)).map((c) => c.id)
  const ids = [...new Set([...bench, ...extra.filter((id) => !lineup.starters.includes(id))])]
  const cover = slots.map((slot, i) => (ids.length ? Math.max(...ids.map((id) => slotValue(d, id, slot))) : slotValue(d, lineup.starters[i], slot)))
  const starter = slots.map((slot, i) => slotValue(d, lineup.starters[i], slot))
  return { lineup, slots, cover, starter }
}

/**
 * Clone `c`'s need-(4) gain over club `k`'s bench cover, the largest slot value less the cover over the slots where he does not
 * exceed the starter, and whether he exceeds a starter in some slot; `extra` clone ids count on the bench.
 */
function benchGain(s: Session, c: Clone, day: MarketDay, k: ClubId, extra: readonly CloneId[] = []): { gain: number; starts: boolean } {
  const { slots, cover, starter } = benchSlots(s, day, k, extra)
  let gain = -Infinity, starts = false
  slots.forEach((slot, i) => {
    const v = slotValue(s.derived, c.id, slot)
    if (v > starter[i]) starts = true
    if (v <= starter[i]) gain = Math.max(gain, v - cover[i])
  })
  return { gain, starts }
}

/** The day's surplus club clones (WM-109 need (4)), ascending id: outside the club's auto-lineup and listed or no slot's cover there; the user's listed clones left out (another row tests them). */
function surplusClones(day: MarketDay): Clone[] {
  const out: Clone[] = []
  for (const c of day.clubClones()) {
    if (c.listed === true) continue
    if (!c.listed && day.lineup(c.clubId!)?.starters.includes(c.id)) continue
    const set = day.covers(c.clubId!)
    if (day.listed(c) || (set !== null && !set.has(c.id))) out.push(c)
  }
  return out.sort((a, b) => a.id - b.id)
}

/** Club `k`'s need-(4) openings tried by aiOpen with every need but (4) failing, each call on a fresh market day and scan: the tries as clone id, need and gain. */
function benchTries(s: Session, k: ClubId, opts: OpenOptions = {}): { id: CloneId; need: MarketNeed; gain: number }[] {
  const day = dayOf(s)
  const tries: { id: CloneId; need: MarketNeed; gain: number }[] = []
  aiOpen(s.world, s.derived, k, day, newScan(s.world), (x, need, gain) => {
    if (need.kind !== 'bench') return false
    tries.push({ id: x.id, need, gain })
    return true
  }, undefined, opts)
  return tries
}

/**
 * WDR-004 (WM-109 need (4), WM-258 (1)): with an AI club's need-(4) pick X open as a bench bid, the bench cover counts X, so
 * another club's surplus clone Y whose slot values X matches or exceeds in every slot is no longer tried; a clone Z who still beats
 * the cover read with X on the bench by 8 or more in a slot where he does not exceed the starter is tried.
 */
export function wdr004(): void {
  for (const seed of ['wdr-004', 'wdr-004-2', 'wdr-004-3', 'wdr-004-4', 'wdr-004-5', 'wdr-004-6']) {
    const s = summer(seed), w = s.world, k = aiClub(s)
    const day = dayOf(s)
    const first = benchTries(s, k)
    assert.ok(first.length > 0, `${seed}: a need-(4) try`)
    const X = w.clones[first[0].id]
    const slots = benchSlots(s, day, k)
    const xValues = slots.slots.map((slot) => slotValue(s.derived, X.id, slot))
    // Y: another club's surplus clone within X's slot values that beats the club's cover by 8 in a slot, starts nowhere, and is tried alone
    let y: Clone | null = null
    for (const c of surplusClones(day)) {
      if (c.id === X.id || c.clubId === k || inAnyTalks(w, c.id)) continue
      if (!slots.slots.every((slot, i) => slotValue(s.derived, c.id, slot) <= xValues[i])) continue
      const g = benchGain(s, c, day, k)
      if (g.starts || g.gain < WM109.gainMin) continue
      if (benchTries(s, k, { skip: (o) => o.id !== c.id }).some((t) => t.id === c.id)) { y = c; break }
    }
    if (!y) continue
    openNegotiation(s, k, X.id, { feeK: X.marketValueK }, { limitK: 10 * X.marketValueK, need: { kind: 'bench', cloneId: X.id } })
    const dayAfter = dayOf(s)
    // Z: a surplus clone that still beats the cover read with X on the bench by 8 in a slot, starts nowhere, and is tried alone on the deadline terms
    let z: Clone | null = null
    for (const c of surplusClones(dayAfter)) {
      if (c.id === X.id || c.clubId === k || inAnyTalks(w, c.id)) continue
      const g = benchGain(s, c, dayAfter, k, [X.id])
      if (g.starts || g.gain < WM109.gainMin) continue
      if (benchTries(s, k, { deadline: true, skip: (o) => o.id !== c.id }).some((t) => t.id === c.id)) { z = c; break }
    }
    if (!z) continue
    // with X's bid open, Y alone left is not tried
    const yTries = benchTries(s, k, { deadline: true, skip: (c) => c.id !== y.id })
    if (yTries.length > 0) assert.fail('WDR-004: Y tried with X\'s bid open')
    // Z alone left is tried as a bench bid
    const zTries = benchTries(s, k, { deadline: true, skip: (c) => c.id !== z.id })
    assert.equal(zTries.length, 1, 'WDR-004: Z tried alone')
    assert.deepEqual(zTries[0].need, { kind: 'bench', cloneId: z.id })
    return
  }
  assert.fail('WDR-004: no seed holds Y and Z')
}

/** Signs free agent `c` for club `k` at his demand through a negotiation with `need`, as WDR-002 does. */
function signFreeAgent(s: Session, k: ClubId, c: Clone, need: MarketNeed = { kind: 'squad-minimum' }): Negotiation {
  const w = s.world
  openNegotiation(s, k, c.id, null, { limitK: null, need })
  const n = last(w), ask = demand(w, s.derived, c.id)
  completeDeal(s, n, ask.wageK, ask.years, 1)
  return n
}

/** Buys club clone `c` for club `k` at his market value through a completed purchase negotiation. */
function buyClone(s: Session, k: ClubId, c: Clone): Negotiation {
  const w = s.world
  openNegotiation(s, k, c.id, { feeK: c.marketValueK }, { limitK: 10 * c.marketValueK, need: { kind: 'squad-minimum' } })
  const n = last(w)
  n.fee!.agreedK = c.marketValueK
  const ask = demand(w, s.derived, c.id)
  completeDeal(s, n, ask.wageK, ask.years, 1)
  return n
}

/** A copy of the session's world with its derived data rebuilt, for trying a signing without changing the original. */
function cloneSession(s: Session): Session {
  const world = structuredClone(s.world)
  return { ...s, world, derived: buildDerived(world), journal: structuredClone(s.journal) }
}

/**
 * WDR-005 (a): a free agent F of role r signed at his demand before the pick X of role r, found with every clone of another role
 * set aside; X's bench bid is then opened. Null when the seed and role hold no such pick.
 */
function wdr005a(seed: string, r: Role): { s: Session; n: Negotiation } | null {
  const s = summer(seed), w = s.world, k = aiClub(s)
  const f = Object.values(w.clones).filter((c) => c.clubId === null && c.role === r && eligible(w)(c) && !inAnyTalks(w, c.id)).sort((a, b) => a.id - b.id)[0]
  if (!f) return null
  const sign = signFreeAgent(s, k, f)
  if (sign.status !== 'completed' || w.clones[f.id].clubId !== k) return null
  const tries = benchTries(s, k, { skip: (c) => c.role !== r, deadline: true })
  if (tries.length === 0) return null
  const X = w.clones[tries[0].id]
  openNegotiation(s, k, X.id, { feeK: X.marketValueK }, { limitK: 10 * X.marketValueK, need: { kind: 'bench', cloneId: X.id } })
  return { s, n: last(w) }
}

/**
 * WDR-005 (b): X, the need-(4) pick of role r with every clone of another role set aside, has his bench bid opened, then a clone Q
 * of role r signed whose slot values lie between X's and the club's starters' in every lineup slot, the lineup's starters
 * unchanged. Null when the seed and role hold no such X and Q.
 */
function wdr005b(seed: string, r: Role): { s: Session; n: Negotiation } | null {
  const s = summer(seed), w = s.world, k = aiClub(s)
  const tries = benchTries(s, k, { skip: (c) => c.role !== r })
  if (tries.length === 0) return null
  const X = w.clones[tries[0].id]
  openNegotiation(s, k, X.id, { feeK: X.marketValueK }, { limitK: 10 * X.marketValueK, need: { kind: 'bench', cloneId: X.id } })
  const bidId = last(w).id
  const day = dayOf(s), slots = benchSlots(s, day, k)
  const xValues = slots.slots.map((slot) => slotValue(s.derived, X.id, slot))
  const candidates = [
    ...day.freeAgents().filter((c) => c.role === r),
    ...day.clubClones().filter((c) => c.role === r && c.clubId !== null && c.clubId !== k && c.joinedSeason !== w.season && !inAnyTalks(w, c.id)),
  ]
  for (const q of candidates) {
    if (q.id === X.id) continue
    const qValues = slots.slots.map((slot) => slotValue(s.derived, q.id, slot))
    if (!slots.slots.every((_, i) => qValues[i] >= xValues[i] && qValues[i] <= slots.starter[i])) continue
    const trial = cloneSession(s), tw = trial.world
    const nq = q.clubId === null ? signFreeAgent(trial, k, q) : buyClone(trial, k, q)
    if (nq.status !== 'completed' || tw.clones[q.id].clubId !== k) continue
    const after = dayOf(trial).lineup(k)
    if (!after || after.starters.length !== slots.lineup.starters.length || after.starters.some((id, i) => id !== slots.lineup.starters[i])) continue
    return { s: trial, n: tw.market!.negotiations.find((x) => x.id === bidId)! }
  }
  return null
}

/**
 * WDR-005 (c): X, the need-(4) pick of role r with every clone of another role set aside, has his bench bid opened, then a free
 * agent F of role r signed whose slot value is at most the club's bench cover in every lineup slot. Null when the seed and role
 * hold no such X and F.
 */
function wdr005c(seed: string, r: Role): { s: Session; n: Negotiation } | null {
  const s = summer(seed), w = s.world, k = aiClub(s)
  const tries = benchTries(s, k, { skip: (c) => c.role !== r })
  if (tries.length === 0) return null
  const X = w.clones[tries[0].id]
  openNegotiation(s, k, X.id, { feeK: X.marketValueK }, { limitK: 10 * X.marketValueK, need: { kind: 'bench', cloneId: X.id } })
  const bidId = last(w).id
  const day = dayOf(s), slots = benchSlots(s, day, k)
  for (const f of day.freeAgents().filter((c) => c.role === r)) {
    if (!slots.slots.every((slot, i) => slotValue(s.derived, f.id, slot) <= slots.cover[i])) continue
    const trial = cloneSession(s), tw = trial.world
    const nf = signFreeAgent(trial, k, f)
    if (nf.status !== 'completed' || tw.clones[f.id].clubId !== k) continue
    return { s: trial, n: tw.market!.negotiations.find((x) => x.id === bidId)! }
  }
  return null
}

/**
 * WDR-005 (WM-258 (1), WM-109 need (4)): after a signing of the role a bench bid is withdrawn only when its clone no longer beats
 * the club's bench cover, read with the clones of its older open bench bids, by 8 points in a slot where he does not exceed the
 * starter, and exceeds no starter: a signing before the bid opened (a) or one that leaves the cover unchanged (c) withdraws
 * nothing; a better bench clone signed after it opened (b) withdraws it before the seller answers.
 */
export function wdr005(): void {
  for (const seed of ['wdr-005', 'wdr-005-2', 'wdr-005-3', 'wdr-005-4', 'wdr-005-5', 'wdr-005-6']) {
    for (const r of ROLES) {
      const b = wdr005b(seed, r)
      if (!b) continue
      const a = wdr005a(seed, r)
      if (!a) continue
      const c = wdr005c(seed, r)
      if (!c) continue
      // (b) first: the signing that raises the cover withdraws the bid before the seller answers
      advance(b.s)
      assert.deepEqual([b.n.status, b.n.end, b.n.fee!.counterK, b.n.fee!.agreedK], ['closed', 'walked-away', null, null])
      // (a) a signing of the role before the bid opened withdraws nothing
      advance(a.s)
      assert.notEqual(a.n.end, 'walked-away', 'WDR-005 (a): withdrawn with the cover unchanged')
      // (c) a signing that leaves the cover unchanged withdraws nothing
      advance(c.s)
      assert.notEqual(c.n.end, 'walked-away', 'WDR-005 (c): withdrawn with the cover unchanged')
      return
    }
  }
  assert.fail('WDR-005: no seed holds every signing')
}
