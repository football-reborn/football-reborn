import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  WM39, WM93, WM97, ageOf, ambitionZ, applyCommand, buildPackIndex, createCareer, demand, endChance, feeAnswer, yesChance, halveGap, lengthAsk, lengthReservation, floorFactor, managersOf, marketDay, negotiationDraws, placeAt, replay, reservationWage,
  pendingDecisions, renewalPrompts, termsAnswer, unsettled, worldHash,
  type Clone, type Command, type Negotiation, type Session,
} from '../src/index.ts'
import { neg023, neg024, neg025, neg026, neg027, neg028 } from './lively-market-rows.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const opts = (seed: string) => ({ seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} against ${b}`)

function summer(seed: string): Session {
  const s = createCareer(pack, opts(seed))
  assert.ok(!('error' in s))
  must(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s
}
function must(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
/** Other clubs' eligible clones whose market value fits the user's budget, ascending id. */
const targets = (s: Session): Clone[] =>
  Object.values(s.world.clones)
    .filter((c) => c.clubId !== null && c.clubId !== s.world.userClubId && ageOf(c, s.world.season) >= WM39.eligibleAge && c.marketValueK >= 1 && c.marketValueK < 4000)
    .sort((a, b) => a.id - b.id)

function negotiation(stage: 'fee' | 'terms', patch: Partial<Negotiation> = {}): Negotiation {
  return {
    id: 1, kind: 'purchase', buyerId: 1 as Negotiation['buyerId'], sellerId: 2 as Negotiation['buyerId'], cloneId: 7 as Negotiation['cloneId'], openedDay: 1,
    status: 'open', end: null, stage, turn: 'seller', fee: null, terms: null, hidden: { reservationK: null, reservationWageK: null, limitK: null, need: null }, ...patch,
  }
}

test('halveGap, lengthReservation, floorFactor and reservationWage follow WM-93 and WM-97', () => {
  assert.equal(halveGap(137.5, 80, 110), 110)   // the halved gap is below the floor
  assert.equal(halveGap(137.5, 100, 110), 119)
  assert.equal(halveGap(119, 105, 110), 112)
  near(lengthReservation(100, 4, 4), 100)
  near(lengthReservation(100, 2, 4), 110)
  near(lengthReservation(100, 5, 4), 100)
  // WM-97: an offer longer than a short preferred length takes 6% a season off, at most 12%; shorter still pays 5%
  near(lengthReservation(100, 3, 2), 94)
  near(lengthReservation(100, 4, 2), 88)
  near(lengthReservation(100, 5, 2), 88)
  near(lengthReservation(100, 1, 2), 105)
  near(lengthReservation(100, 2, 1), 94)
  near(lengthReservation(100, 3, 1), 88)
  near(lengthReservation(100, 4, 1), 88)
  near(lengthReservation(100, 1, 1), 100)
  near(lengthReservation(100, 4, 3), 97)
  near(lengthReservation(100, 5, 3), 94)
  // WM-97: the ask for a length is the demand's reservation rounded, at least WM-96's minimum
  assert.equal(lengthAsk(100, 4, 2), 88)
  for (let preferred = 1; preferred <= 4; preferred++) for (let years = preferred; years < 5; years++) {
    assert.ok(lengthAsk(100, years + 1, preferred) <= lengthAsk(100, years, preferred), `${years + 1} seasons, preferred ${preferred}: no more than for ${years}`)
  }
  assert.equal(lengthAsk(5, 3, 3), 5)
  assert.equal(lengthAsk(3, 3, 3), 3)
  // WM-97: the age floor is 2% a season from age 30, capped at 10%, plus place in a renewal, halved when z(ambition) > 0.5
  near(floorFactor(29, 0, null), 1)
  near(floorFactor(30, 0, null), 0.98)
  near(floorFactor(31, 0, null), 0.96)
  near(floorFactor(32, 0, null), 0.94)
  near(floorFactor(34, 0, null), 0.90)
  near(floorFactor(40, 0, null), 0.90)
  near(floorFactor(29, 0, 'starter'), 0.95)
  near(floorFactor(29, 0, 'reserve'), 1)
  near(floorFactor(30, 0, 'starter'), 0.93)
  near(floorFactor(30, 0, 'reserve'), 0.93)
  near(floorFactor(34, 0, 'starter'), 0.85)
  near(floorFactor(34, 0, 'reserve'), 0.85)
  near(floorFactor(34, 0.5, 'reserve'), 0.85)
  near(floorFactor(34, 0.6, null), 0.95)
  near(floorFactor(34, 1, 'starter'), 0.925)
  near(floorFactor(30, 1, 'reserve'), 0.965)
  near(reservationWage(100, 0), 85)
  near(reservationWage(100, 0.5), 90)
  near(reservationWage(100, 1), 95)
})

test('feeAnswer: one draw u gives a yes under yesChance(F / R), an end under yesChance + (1 − yesChance) × endChance, else a counter at max(R, 1.1 F); F / (90% of R) on the deadline day', () => {
  const at = (offerK: number, round = 1, counterK: number | null = null) =>
    negotiation('fee', { fee: { round, offerK, counterK, agreedK: null, rivalK: null }, hidden: { reservationK: 110, reservationWageK: null, limitK: null, need: null } })
  const cut = (x: number) => { const y = yesChance(x); return [y, y + (1 - y) * endChance(x)] }
  assert.equal(yesChance(1), 0.5)
  for (const offerK of [11, 38, 55, 99, 110, 143, 220]) {
    const [y, e] = cut(offerK / 110)
    assert.ok(y > 0 && y < 1 && e < 1, `${offerK}: no answer is certain`)
    assert.deepEqual(feeAnswer(at(offerK), false, y * 0.999), { agree: offerK })
    if (e > y) assert.deepEqual(feeAnswer(at(offerK), false, (y + e) / 2), { close: 'rejected' })
    assert.deepEqual(feeAnswer(at(offerK), false, (e + 1) / 2), { counter: Math.ceil(Math.max(110, (offerK * 110) / 100)) })
  }
  assert.deepEqual(feeAnswer(at(100, 4, 119), false, 0.99), { counter: 110 }, 'no 4th-offer rule')
  // the deadline day reads 99 against 99 (90% of R): a yes under one half, and the counter stays at R
  assert.deepEqual(feeAnswer(at(99), true, 0.49), { agree: 99 })
  assert.deepEqual(feeAnswer(at(99), true, 0.99), { counter: 110 })
  assert.ok(yesChance(0.5) > 0.05 && yesChance(0.5) < 0.15 && yesChance(1.3) > 0.65, 'small at half of R, high from 1.3 R')
  assert.ok(endChance(0.3) > endChance(0.6) && endChance(0.6) > endChance(1) && endChance(0.01) <= WM93.endMax && WM93.endMax < 1, 'falling, never certain')
})

test('termsAnswer weighs the length, closes below 60% of the demand or at the 3rd offer, and asks its whole floor on the deadline day', () => {
  const at = (offerWageK: number, offerYears: number, round = 1, demandWageK = 100, demandYears = 3, reservationWageK = 90, hidden: Partial<Negotiation['hidden']> = {}) =>
    negotiation('terms', {
      terms: { round, demandWageK, demandYears, offerWageK, offerYears, askWageK: demandWageK },
      hidden: { reservationK: null, reservationWageK, limitK: null, need: null, ...hidden },
    })
  assert.deepEqual(termsAnswer(at(90, 3), false), { agree: 90 })
  assert.deepEqual(termsAnswer(at(90, 2), false), { counter: 95 })   // 94.5 for one season short of the preferred length
  assert.deepEqual(termsAnswer(at(87, 4), false), { agree: 87 })     // 87.3 for one season beyond it: a longer contract asks no more
  // a short preferred length: 4 seasons takes 12% off the reservation wage (90 × 0.88 = 79.2)
  assert.deepEqual(termsAnswer(at(79, 4, 1, 100, 2), false), { agree: 79 })
  assert.deepEqual(termsAnswer(at(80, 4, 1, 100, 2), false), { agree: 80 })
  assert.deepEqual(termsAnswer(at(59, 3), false), { close: 'terms' })
  assert.deepEqual(termsAnswer(at(80, 3, 3), false), { close: 'terms' })
  assert.deepEqual(termsAnswer(at(80, 3), true), { counter: 90 })
  // WM-97: the floor is whole k, and never under 70% of the demand or WM-96's minimum
  assert.deepEqual(termsAnswer(at(4, 3, 1, 5, 3, 4.5), false), { agree: 4 })
  assert.deepEqual(termsAnswer(at(3, 3, 1, 4, 3, 3.6), false), { agree: 3 })
  assert.deepEqual(termsAnswer(at(2, 3, 1, 3, 3, 2.7), false), { counter: 3 })
  assert.deepEqual(termsAnswer(at(87, 3, 1, 100, 3, 87.4), false), { agree: 87 })
  assert.deepEqual(termsAnswer(at(86, 3, 1, 100, 3, 87.4), false), { counter: 93 })
  // WM-97: a counter never stands above the ask for the length (100 × 0.88 = 88)
  assert.deepEqual(termsAnswer(at(85, 4, 1, 100, 2, 100), false), { counter: 88 })
  // WM-97: a renewal asking above the present wage uses 60% of the demand, not 70%
  assert.deepEqual(termsAnswer(at(18, 3, 1, 30, 3, 18.5, { leastPct: 60 }), false), { agree: 18 })
  assert.deepEqual(termsAnswer(at(22, 3, 1, 30, 3, 22.75, { leastPct: 60 }), false), { agree: 22 })
  assert.deepEqual(termsAnswer(at(21, 3, 1, 30, 3, 22.75, { leastPct: 60 }), false), { counter: 26 })
  assert.deepEqual(termsAnswer(at(24, 3, 1, 30, 3, 24.875, { leastPct: 60 }), false), { agree: 24 })
})

test('WM-97: a renewal asking more than the present wage brings rw toward it and uses the 60% limit', () => {
  const seed = 'neg-raise'
  const base = summer(seed)
  const candidates = Object.values(base.world.clones).filter((c) => c.clubId === base.world.userClubId && c.contract && !c.contract.academy && !c.loan)
  const calm = candidates.find((c) => ambitionZ(c) <= 0.5)
  const ambitious = candidates.find((c) => ambitionZ(c) > 0.5)
  assert.ok(calm, 'an own calm clone')
  for (const c0 of [calm, ambitious].filter((c): c is Clone => c !== undefined)) {
    for (const last of [true, false]) {
      const s = summer(seed)
      const c = s.world.clones[c0.id]
      c.contract = { ...c.contract!, wageK: 1, untilSeason: last ? s.world.season : s.world.season + 1 }
      delete c.contract.renewalWageK
      const dem = demand(s.world, s.derived, c.id)
      assert.ok(dem.wageK > 1)
      const memo = marketDay(s.world, s.derived, false, managersOf(s.world, s.pack))
      const place = placeAt(s.derived, memo, s.world.userClubId!, c) === 2 ? 'starter' : 'reserve'
      const z = ambitionZ(c)
      const rw0 = reservationWage(dem.wageK, negotiationDraws(s.world, s.world.userClubId!, c.id).u) * floorFactor(ageOf(c, s.world.season), z, place)
      assert.ok(rw0 > 1, `clone ${c.id}: rw ${rw0} above the present wage`)
      const share = (last ? WM97.raise.lastSeason : WM97.raise.later) * (z > WM97.ambZ ? 0.5 : 1)
      must(s, { type: 'open-negotiation', cloneId: c.id, wageK: dem.wageK, years: dem.years })
      const n = s.world.market!.negotiations.at(-1)!
      assert.equal(n.kind, 'renewal')
      near(n.hidden.reservationWageK!, rw0 - share * (rw0 - 1))
      assert.equal(n.hidden.leastPct, WM97.walkPct)
      assert.equal(n.terms!.askWageK, dem.wageK)
    }
  }
})

test('a negotiation draws from its own stream: another negotiation opened first moves neither its draws nor its reservation price', () => {
  const [a, b] = targets(summer('neg-draws'))
  const alone = summer('neg-draws'), after = summer('neg-draws')
  const u = alone.world.userClubId!
  assert.deepEqual(negotiationDraws(alone.world, u, a.id), negotiationDraws(after.world, u, a.id))
  assert.notDeepEqual(negotiationDraws(alone.world, u, a.id), negotiationDraws(alone.world, u, b.id))
  must(alone, { type: 'open-negotiation', cloneId: a.id, feeK: Math.ceil(a.marketValueK) })
  must(after, { type: 'open-negotiation', cloneId: b.id, feeK: Math.ceil(b.marketValueK) })
  must(after, { type: 'open-negotiation', cloneId: a.id, feeK: Math.ceil(a.marketValueK) })
  const of = (s: Session) => s.world.market!.negotiations.find((n) => n.cloneId === a.id)!.hidden.reservationK
  assert.equal(of(after), of(alone))
})

test('a window with no negotiation keeps no market in the world', () => {
  const s = summer('neg-none')
  // no contract in its last season, so no AI club renews (WM-111); season 1 has no AI upgrade (WM-109); every budget at 0, so no
  // club can pay a fee for a listed clone (WM-109 need (4)); no expected revenue, so no wage room for a share of a
  // loanee's wage and every owner is broke, so his yes to a loan at 0% is below WM-275's bar of 0.6, so no AI club opens a loan
  for (const c of Object.values(s.world.clones)) if (c.contract && c.contract.untilSeason === s.world.season) c.contract.untilSeason++
  for (const k of Object.values(s.world.clubs)) Object.assign(k.finance, { budgetK: 0, expectedRevenueK: 0 })
  while (s.world.phase.kind === 'summer-window') {
    assert.ok(!('market' in s.world), `summer day ${s.world.phase.day}`)
    must(s, { type: 'advance-window-day' })
  }
  assert.ok(!('market' in s.world))
})

test('no clone is unsettled before its first matchday', () => {
  const s = summer('neg-unsettled')
  for (const c of Object.values(s.world.clones)) assert.equal(unsettled(s.world, c), false, `clone ${c.id}`)
})

const waiting = (s: Session) => s.world.market?.negotiations.find((n) => n.status === 'open' && n.turn === 'buyer')

test('replaying a journal of negotiations rebuilds the same world', () => {
  const s = summer('neg-replay')
  const [a, b] = targets(s)
  must(s, { type: 'open-negotiation', cloneId: a.id, feeK: Math.ceil(0.6 * a.marketValueK) })
  must(s, { type: 'open-negotiation', cloneId: b.id, feeK: Math.ceil(1.5 * b.marketValueK) })
  for (let day = 0; day < 4 && s.world.phase.kind === 'summer-window'; day++) {
    for (let n = waiting(s); n; n = waiting(s)) {
      if (n.stage === 'fee') must(s, { type: 'accept', negotiationId: n.id })
      else must(s, { type: 'counter', negotiationId: n.id, wageK: Math.max(10, n.terms!.askWageK), years: n.terms!.demandYears })
    }
    // AI clubs bid for the user's surplus clones from season 1; the user turns each bid down, and the journal holds it
    for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') must(s, { type: 'walk-away', negotiationId: d.negotiationId })
    must(s, { type: 'advance-window-day' })
  }
  assert.ok(s.journal.some((c) => c.type === 'accept' || c.type === 'counter'), 'the user answered')
  assert.equal(worldHash(replay(pack, opts('neg-replay'), s.journal).world), worldHash(s.world))
})

// WM-98, DEC-89: a renewal that ended without agreement cannot be opened again in the same window, and its prompt goes.
test('WM-98: a renewal the clone walked away from, or the user left, is not opened again in the same window', () => {
  const s = summer('g16h-renewal')
  // the user's two best-paid clones, put in their last season, so 50% and 75% of their demands sit above the floor
  const [a, b] = Object.values(s.world.clones)
    .filter((c) => c.clubId === s.world.userClubId && c.contract && !c.contract.academy)
    .sort((x, y) => y.contract!.wageK - x.contract!.wageK || x.id - y.id)
  for (const c of [a, b]) c.contract = { ...c.contract!, untilSeason: s.world.season }
  const demandOf = (id: number) => renewalPrompts(s).find((r) => r.cloneId === id)!
  assert.ok(demandOf(a.id).demandWageK >= 10 && demandOf(b.id).demandWageK >= 10, JSON.stringify(renewalPrompts(s)))
  // a: an offer below 60% of the demand, so the clone walks away on the next day (WM-97)
  const da = demandOf(a.id)
  must(s, { type: 'open-negotiation', cloneId: a.id, wageK: Math.max(3, Math.floor(da.demandWageK * 0.5)), years: da.demandYears })
  // b: the user walks away from the clone's answer, or the clone accepts; open it at 75% so the clone counters
  const db = demandOf(b.id)
  must(s, { type: 'open-negotiation', cloneId: b.id, wageK: Math.ceil(db.demandWageK * 0.75), years: db.demandYears })
  must(s, { type: 'advance-window-day' })
  const na = s.world.market!.negotiations.find((n) => n.cloneId === a.id)!
  assert.equal(na.status, 'closed', JSON.stringify(na))
  assert.equal(na.end, 'terms')   // the clone walked away on terms (WM-97)
  const nb = s.world.market!.negotiations.find((n) => n.cloneId === b.id && n.status === 'open')!
  assert.equal(nb.turn, 'buyer', 'the clone counters')
  must(s, { type: 'walk-away', negotiationId: nb.id })
  for (const c of [a, b]) {
    const r = applyCommand(s, { type: 'open-negotiation', cloneId: c.id, wageK: demandOf(c.id)?.demandWageK ?? 50, years: 2 })
    assert.ok(!r.ok && r.rejection.code === 'renewal-ended', `clone ${c.id}: ${JSON.stringify(r)}`)
    assert.equal(renewalPrompts(s).some((p) => p.cloneId === c.id), false)
  }
})

// competing bids, the rival's fee and the busy deadline day (lively-market-rows.ts)
test('NEG-023: two AI clubs bid for one clone; the seller agrees both fees and both stay in personal terms', neg023)
test('NEG-024: a rival\'s higher offer reaches the user\'s bid as rivalK, and the user can raise above it', neg024)
test('NEG-025: an AI buyer walks away when the rival\'s fee is at or above its limit, else bids at least one above it', neg025)
test('NEG-026: the deadline day opens negotiations, the user\'s and the AI clubs\' (2 at most each a wave), and runs fast rounds', neg026)
test('NEG-027: on the deadline day the user\'s answers are answered at once and the fourth is rejected deadline', neg027)
test('NEG-028: on the deadline day an AI seller agrees a bid of at least 90% of its reservation price', neg028)
