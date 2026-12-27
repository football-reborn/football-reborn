// Rows of WM-97, WM-253: a clone's score of a move gains past = 0.3 when his legend played for the buyer, read from the
// session's exPlayers; his reservation wage follows the score, a club's estimate of his joining counts the term once, and no
// screen names it. Run by former-clubs.test.ts and by specs/adapters/former-clubs.ts.
import assert from 'node:assert/strict'

import {
  WM39, WM91, WM97, WM253, ageOf, ambitionZ, applyCommand, buildDerived, buildPackIndex, cloneScore, createCareer, demand, floorFactor, inTalks, joinChance, marketDay,
  managersOf, negotiationDraws, openNegotiation, preContractPeriod, preContractTime, preContractable, reservationWage, runQuery, seasonTaste,
  type Clone, type ClubId, type Command, type DnaId, type EngineEvent, type Negotiation, type Session, type World,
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
function copy(w: World, exPlayers?: ReadonlyMap<ClubId, readonly DnaId[]>): Session {
  const x = structuredClone(w)
  const s: Session = { pack, world: x, derived: buildDerived(x), journal: [], version: 0 }
  if (exPlayers) s.exPlayers = exPlayers
  return s
}
const exAt = (k: ClubId, dnaId: DnaId): ReadonlyMap<ClubId, readonly DnaId[]> => new Map([[k, [dnaId]]])
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} against ${b}`)
const eligible = (w: World, c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
const last = (w: World): Negotiation => w.market!.negotiations[w.market!.negotiations.length - 1]
const inClamp = (score: number) => score > -0.9 && score < 1.1
type Case = { s: Session; n: Negotiation }
type Copies = { none: Case; atBuyer: Case; otherClub: Case; otherDna: Case }

/** The fixture facts of the four copies of a move of clone `x` to `buyer`: personal terms open, scored, inside the clamp. */
function assertFixture(copies: Copies, buyer: ClubId, x: Clone, extra: number, what: string): void {
  for (const [name, r] of Object.entries(copies)) {
    assert.equal(r.n.kind, what, name)
    assert.equal(r.n.buyerId, buyer, name)
    assert.equal(r.n.cloneId, x.id, name)
    assert.equal(r.n.stage, 'terms', name)
    assert.equal(r.n.status, 'open', name)
    assert.equal(typeof r.n.hidden.score, 'number', name)
  }
  const base = copies.none.n.hidden.score! - extra
  assert.ok(base > -2 && base < 1.5 && base + 0.3 > -2 && base + 0.3 < 1.5, `${what}: the score inside the clamp in both copies`)
}
/** The clone's score, reservation wage and the 3% it moves by, on the four copies of a move whose buyer is `buyer`. */
function checkTerm(copies: Copies, buyer: ClubId, x: Clone, extra: number, what: string): void {
  assertFixture(copies, buyer, x, extra, what)
  const base = copies.none.n.hidden.score! - extra
  near(copies.atBuyer.n.hidden.score!, base + 0.3 + extra, `${what}: the score with his legend at the buyer`)
  near(copies.otherClub.n.hidden.score!, base + extra, `${what}: his legend at a third club only`)
  near(copies.otherDna.n.hidden.score!, base + extra, `${what}: another legend at the buyer`)
  const s = copies.none.s
  const floor = floorFactor(ageOf(x, s.world.season), ambitionZ(x), null)
  const rw0 = reservationWage(demand(s.world, s.derived, x.id).wageK, negotiationDraws(s.world, buyer, x.id).u) * floor
  for (const [name, r] of Object.entries(copies)) {
    const score = r.n.hidden.score!
    const expected = rw0 * Math.min(WM97.rwMax, Math.max(WM97.rwMin, 1 - WM97.rwPer * score))
    near(r.n.hidden.reservationWageK!, expected, `${what}: the reservation wage ${name}`)
  }
  near(copies.none.n.hidden.reservationWageK! - copies.atBuyer.n.hidden.reservationWageK!, 0.03 * rw0,
    `${what}: 3% of reservationWage lower with the term`)
}
/** The four copies of a move of clone `x` to `buyer`, `run` given the exPlayers of the copy. */
function fourCopies(run: (ex?: ReadonlyMap<ClubId, readonly DnaId[]>) => Case, buyer: ClubId, seller: ClubId | null, x: Clone, other: Clone): Copies {
  const third = pack.league.clubIds.find((k) => k !== buyer && k !== seller)!
  return {
    none: run(),
    atBuyer: run(exAt(buyer, x.dnaId)),
    otherClub: run(exAt(third, x.dnaId)),
    otherDna: run(exAt(buyer, other.dnaId)),
  }
}
const otherClone = (w: World, x: Clone) => Object.values(w.clones).find((c) => c.dnaId !== x.dnaId)!

/**
 * NEG-040 (WM-97): a purchase, by the user's club and by an AI club of a clone of the user's, scores the past term + 0.3
 * when the clone's dnaId is listed at the buyer, not when it is listed at a third club only or another clone's dnaId is listed
 * at the buyer; his reservation wage follows the score and the age floor and is 3% of reservationWage(demand, u) × floor lower with the term.
 */
export function neg040(): void {
  const base = summer('neg-040'), w0 = base.world, user = w0.userClubId!

  // the user's purchase of an AI club's clone on the summer window's last day, the seller answering yes in the same command
  const dw = structuredClone(w0)
  dw.phase = { kind: 'summer-window', day: WM91.summer }
  dw.clubs[user].finance.budgetK = RICH
  const userBuy = (x: Clone, ex?: ReadonlyMap<ClubId, readonly DnaId[]>): Case => {
    const s = copy(dw, ex)
    s.harness = { answerU: () => 0 }
    must(s, { type: 'open-negotiation', cloneId: x.id, feeK: x.marketValueK })
    return { s, n: last(s.world) }
  }
  const atOther = (c: Clone) => c.clubId !== null && c.clubId !== user && eligible(dw, c) && c.joinedSeason !== dw.season && !inTalks(dw, c.id)
  const candidates = Object.values(dw.clones).filter(atOther).sort((a, b) => a.id - b.id)
  let x: Clone | undefined, none: Case | undefined
  for (const c of candidates) {
    const r = userBuy(c)
    assert.deepEqual([r.n.kind, r.n.buyerId, r.n.sellerId, r.n.cloneId], ['purchase', user, c.clubId, c.id])
    assert.equal(typeof r.n.hidden.score, 'number')
    if (inClamp(r.n.hidden.score!)) { x = c; none = r; break }
  }
  assert.ok(x && none, 'a clone of another club whose score is inside the clamp')
  assert.equal(none.n.stage, 'terms')
  const userCopies: Copies = {
    none,
    atBuyer: userBuy(x, exAt(user, x.dnaId)),
    otherClub: userBuy(x, exAt(pack.league.clubIds.find((k) => k !== user && k !== x!.clubId)!, x.dnaId)),
    otherDna: userBuy(x, exAt(user, otherClone(dw, x).dnaId)),
  }
  assertFixture(userCopies, user, x, 0, 'purchase')

  // an AI club's purchase of a clone of the user's, accepted by the user as seller
  const aw = structuredClone(w0)
  const k = pack.league.clubIds.find((j) => j !== user)!
  aw.clubs[k].finance.budgetK = RICH
  const aiBuy = (y: Clone, ex?: ReadonlyMap<ClubId, readonly DnaId[]>): Case => {
    const s = copy(aw, ex)
    openNegotiation(s, k, y.id, { feeK: y.marketValueK })
    const n = last(s.world)
    assert.deepEqual([n.kind, n.buyerId, n.sellerId, n.turn], ['purchase', k, user, 'seller'])
    must(s, { type: 'accept', negotiationId: n.id })
    return { s, n }
  }
  const mine = Object.values(aw.clones).filter((c) => c.clubId === user && eligible(aw, c) && !inTalks(aw, c.id)).sort((a, b) => a.id - b.id)
  let y: Clone | undefined
  let aiNone: Case | undefined
  for (const c of mine) {
    const r = aiBuy(c)
    assert.deepEqual([r.n.kind, r.n.buyerId, r.n.sellerId, r.n.cloneId], ['purchase', k, user, c.id])
    assert.equal(typeof r.n.hidden.score, 'number')
    if (inClamp(r.n.hidden.score!)) { y = c; aiNone = r; break }
  }
  assert.ok(y && aiNone, 'a clone of the user\'s whose score is inside the clamp')
  assert.equal(aiNone.n.stage, 'terms')
  const aiCopies = fourCopies((ex) => aiBuy(y!, ex), k, user, y, otherClone(aw, y))
  aiCopies.none = aiNone
  assertFixture(aiCopies, k, y, 0, 'purchase')
  checkTerm(userCopies, user, x, 0, 'purchase')
  checkTerm(aiCopies, k, y, 0, 'purchase')
}

/**
 * NEG-041 (WM-97): a free agent's signing, by the user's club and by an AI club, scores the past term + 0.3 when his dnaId
 * is listed at the buyer, and 0 when it is listed at another club only or another clone's dnaId is listed at the buyer; his
 * reservation wage follows the score by the same clamp.
 */
export function neg041(): void {
  const s0 = summer('neg-041'), w0 = s0.world, user = w0.userClubId!
  const frees = Object.values(w0.clones).filter((c) => c.clubId === null && !inTalks(w0, c.id)).sort((a, b) => a.id - b.id)
  assert.ok(frees.length >= 4, 'free agents in the fixture')
  const signWith = (buyer: ClubId) => (fa: Clone, ex?: ReadonlyMap<ClubId, readonly DnaId[]>): Case => {
    const s = copy(w0, ex)
    const dem = demand(s.world, s.derived, fa.id)
    openNegotiation(s, buyer, fa.id, { wageK: dem.wageK, years: dem.years })
    return { s, n: last(s.world) }
  }
  const cases: { buyer: ClubId; fa: Clone; copies: Copies }[] = []
  for (const buyer of [user, pack.league.clubIds.find((j) => j !== user)!]) {
    const sign = signWith(buyer)
    let fa: Clone | undefined, none: Case | undefined
    for (const c of frees) {
      const r = sign(c)
      assert.deepEqual([r.n.kind, r.n.buyerId, r.n.sellerId, r.n.cloneId], ['free-agent', buyer, null, c.id])
      assert.equal(typeof r.n.hidden.score, 'number')
      if (inClamp(r.n.hidden.score!)) { fa = c; none = r; break }
    }
    assert.ok(fa && none, `a free agent whose score is inside the clamp for buyer ${buyer}`)
    const copies = fourCopies((ex) => sign(fa!, ex), buyer, null, fa, otherClone(w0, fa))
    copies.none = none
    assertFixture(copies, buyer, fa, 0, 'free-agent')
    cases.push({ buyer, fa, copies })
  }
  for (const { buyer, fa, copies } of cases) checkTerm(copies, buyer, fa, 0, 'free-agent')
}

/**
 * NEG-042 (WM-253, WM-97): a pre-contract on matchday 30 scores WM-97's score without the term + 0.3 + preContractTime
 * when the clone's dnaId is listed at the buyer, and WM-97's score without the term + preContractTime otherwise.
 */
export function neg042(): void {
  const s0 = summer('neg-042'), w0 = s0.world, user = w0.userClubId!
  const pw = structuredClone(w0)
  pw.phase = { kind: 'matchday', next: 30 }
  const time = preContractTime(pw)
  assert.equal(preContractPeriod(pw), true)
  near(time, WM253.timeMax * 11 / 19, 'the time term on matchday 30')
  const pool = Object.values(pw.clones)
    .filter((c) => c.clubId !== null && c.clubId !== user && eligible(pw, c) && c.contract && !c.contract.academy && !inTalks(pw, c.id))
    .sort((a, b) => a.id - b.id)
  for (const c of pool) { c.contract!.untilSeason = pw.season; delete c.contract!.renewalWageK }
  const candidates = pool.filter((c) => preContractable(pw, c))
  assert.ok(candidates.length > 0, 'an AI club clone in his last season')
  const preWith = (x: Clone) => (ex?: ReadonlyMap<ClubId, readonly DnaId[]>): Case => {
    const s = copy(pw, ex)
    const dem = demand(s.world, s.derived, x.id)
    openNegotiation(s, user, x.id, { wageK: dem.wageK, years: dem.years }, null, undefined, 30, true)
    return { s, n: last(s.world) }
  }
  let x: Clone | undefined, none: Case | undefined
  for (const c of candidates) {
    const r = preWith(c)()
    assert.deepEqual([r.n.kind, r.n.buyerId, r.n.sellerId, r.n.cloneId], ['pre-contract', user, null, c.id])
    assert.equal(typeof r.n.hidden.score, 'number')
    const base = r.n.hidden.score! - time
    if (base > -0.9 && base + 0.3 + time < 1.4) { x = c; none = r; break }
  }
  assert.ok(x && none, 'a clone whose score is inside the clamp in both copies')
  const copies = fourCopies(preWith(x!), user, null, x, otherClone(pw, x))
  copies.none = none
  checkTerm(copies, user, x, time, 'pre-contract')
}

/**
 * NEG-043 (WM-97): for 30 clones of other clubs and 10 free agents listed at one AI club K, a club's chance that he joins
 * counts the past term once (equal to the chance without it plus 0.3, and strictly higher), the clone's reason names no past,
 * and the card, negotiations and transfers views are the same with and without exPlayers.
 */
export function neg043(): void {
  const s0 = summer('neg-043'), w0 = s0.world, user = w0.userClubId!
  const k = pack.league.clubIds.find((j) => j !== user)!
  const clubClones = Object.values(w0.clones).filter((c) => c.clubId !== null && c.clubId !== k).sort((a, b) => a.id - b.id).slice(0, 30)
  const frees = Object.values(w0.clones).filter((c) => c.clubId === null).sort((a, b) => a.id - b.id).slice(0, 10)
  assert.equal(clubClones.length, 30, '30 clones of other clubs')
  assert.equal(frees.length, 10, '10 free agents')
  const all = [...clubClones, ...frees]
  for (const x of all) assert.equal(inTalks(w0, x.id), false, `no talks with ${x.id}`)
  const exPlayers: ReadonlyMap<ClubId, readonly DnaId[]> = new Map([[k, all.map((x) => x.dnaId)]])
  const sWith = copy(w0, exPlayers)
  const sWithout = copy(w0)
  const d = s0.derived
  const dayWith = marketDay(w0, d, false, managersOf(w0, pack), sWith.exPlayers)
  const dayWithout = marketDay(w0, d, false, managersOf(w0, pack))
  for (const x of all) {
    assert.deepEqual(runQuery(sWith, { type: 'clone', cloneId: x.id }), runQuery(sWithout, { type: 'clone', cloneId: x.id }), `the card of ${x.id}`)
    const season = seasonTaste(w0, x.id), talks = negotiationDraws(w0, k, x.id).t
    assert.equal(
      cloneScore(w0, d, dayWith, k, x, season, talks).reason,
      cloneScore(w0, d, dayWithout, k, x, season, talks).reason,
      `the reason names no past for ${x.id}`,
    )
  }
  assert.deepEqual(runQuery(sWith, { type: 'negotiations' }), runQuery(sWithout, { type: 'negotiations' }), 'the negotiations view')
  assert.deepEqual(runQuery(sWith, { type: 'transfers' }), runQuery(sWithout, { type: 'transfers' }), 'the transfers view')
  for (const x of all) {
    const withPast = joinChance(w0, d, dayWith, k, x)
    const explicit = joinChance(w0, d, dayWithout, k, x, 0.3)
    const without = joinChance(w0, d, dayWithout, k, x)
    near(withPast, explicit, `joinChance counts the past once for ${x.id}`)
    assert.ok(withPast > without, `joinChance rises with the past for ${x.id}: ${withPast} against ${without}`)
  }
}
