// Rows of WM-41, WM-99, WM-271: a club at its 32 clones may still open, offer, counter and
// accept a purchase, a free agent, a loan and a pre-contract; the agreed deal waits for a free place in the buyer's squad and
// completes as soon as one is free. Run by squad-place.test.ts and by specs/adapters/squad-place.ts.
import assert from 'node:assert/strict'

import {
  WM39, WM91, WM99,
  ageOf, ambitionZ, buildDerived, buildPackIndex, committedK, createCareer, decodeWorld, demand, encodeWorld, enterSummary, inTalks, loansOut, marketDay, matchdayTalks, openNegotiation,
  pendingArrivals, pendingOf, preContractable, releaseKeepsSquad, runQuery, saleKeepsSquad, schedule, setClub, stepNegotiation, validateWorld, worldHash,
  type Clone, type CloneId, type ClubId, type EngineEvent, type LoanShare, type MarketView, type Negotiation, type PendingTransfer, type Session, type World,
} from '../src/index.ts'
import type { MatchResult } from '../src/types.ts'
import { notKey } from './key-clones.ts'
import { ok, refused, settle, toNextSummer } from './helpers.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const RICH = 5_000_000
const MAX = 32

const eligible = (w: World, c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
const squad = (w: World, k: ClubId | null) => Object.values(w.clones).filter((c) => c.clubId === k && eligible(w, c)).sort((a, b) => a.id - b.id)
const aiClubs = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const rich = (w: World, ks: ClubId[]) => { for (const k of ks) Object.assign(w.clubs[k].finance, { budgetK: RICH, expectedRevenueK: RICH }) }
const negs = (w: World): Negotiation[] => w.market?.negotiations ?? []
const lastNeg = (w: World): Negotiation => {
  const n = negs(w).at(-1)
  assert.ok(n, 'a negotiation')
  return n
}
interface PlaceWaiting { wageK: number; years: number; place?: number; share?: LoanShare }
const waitingOf = (n: Negotiation): PlaceWaiting | undefined => (n as unknown as { waiting?: PlaceWaiting }).waiting
const step = (s: Session, n: Negotiation, day = 1, deadline = false): EngineEvent[] =>
  stepNegotiation(s, n, deadline, day, marketDay(s.world, s.derived))
const rebase = (s: Session): void => { s.derived = buildDerived(s.world) }
/** Club `k`'s clones kept through the rollover: its eligible clones stay eligible and under contract, its academy-age ones stay below WM39.eligibleAge. */
function keepAt(s: Session, k: ClubId): void {
  const w = s.world
  for (const c of Object.values(w.clones)) {
    if (c.clubId !== k) continue
    if (eligible(w, c)) {
      c.birthSeason = w.season - 24
      c.contract = { wageK: 10, untilSeason: w.season + 2, academy: false }
    } else {
      c.birthSeason = w.season - 14
      if (c.contract) c.contract = { ...c.contract, untilSeason: w.season + 2 }
    }
  }
  rebase(s)
}
/** An AI club's eligible outfield clone in no talks, made to be in his contract's last season and young enough not to retire. */
function expiringClone(w: World, exclude: readonly CloneId[] = [], skip?: ClubId): Clone {
  const c = aiClubs(w).filter((k) => k !== skip).flatMap((k) => squad(w, k))
    .filter((x) => x.role !== 'P' && eligible(w, x) && !x.loan && x.contract !== null && !x.contract.academy && !inTalks(w, x.id) && !exclude.includes(x.id))
    .sort((a, b) => a.id - b.id)[0]
  assert.ok(c, 'an expiring AI clone')
  c.contract = { wageK: c.contract!.wageK, untilSeason: w.season, academy: false }
  c.birthSeason = w.season - 24
  return c
}
/** A pre-contract with `c` in the winter window opened and agreed at once (day 3, its second hearing day). */
function signPre(s: Session, c: Clone, wageK = 100, years = 2): Negotiation {
  ok(s, { type: 'open-negotiation', cloneId: c.id, wageK, years, preContract: true })
  const n = lastNeg(s.world)
  n.hidden.score = 100
  delete n.refusal
  n.hidden.reservationWageK = 1
  step(s, n, 3)
  assert.equal(n.status, 'completed', 'the pre-contract is agreed')
  return n
}
const won = (index: number, home: boolean): MatchResult => ({
  fixture: index, homeGoals: home ? 1 : 0, awayGoals: home ? 0 : 1, scorers: [], goalMinutes: [], injuries: [], ratings: { home: [], away: [] },
  lineups: { home: { formation: '4-4-2', starters: [] }, away: { formation: '4-4-2', starters: [] } }, substitutions: [], cards: [], added: [0, 0], shootout: false,
})
/** The season's league results set at once (the lower id wins), the season's summary entered: the last point of the season. */
function toSummary(s: Session): void {
  const w = s.world
  w.divisions.forEach((v, d) => {
    const place = new Map([...v.clubIds].sort((a, b) => a - b).map((k, i) => [k, i]))
    const st = w.seasonState.divisions[d]
    st.results = schedule(st.positions).map((f) => won(f.index, place.get(f.homeId)! < place.get(f.awayId)!))
  })
  w.phase = { kind: 'season-end', stage: { name: 'summary' } }
  enterSummary(s)
}

/** Clone `c` moved by hand to club `k` on a two-season contract. */
function join(w: World, c: Clone, k: ClubId): void {
  setClub(w, c, k)
  c.contract = { wageK: 10, untilSeason: w.season + 1, academy: false }
  c.freeSeasons = 0
}
function free(w: World, cs: readonly Clone[]): void {
  for (const c of cs) { setClub(w, c, null); c.contract = null; c.freeSeasons = 0 }
}
/** A pending transfer made by hand, joining in this season's winter window. */
function pendingArrival(w: World, c: Clone, buyerId: ClubId): PendingTransfer {
  const p: PendingTransfer = {
    cloneId: c.id, buyerId, sellerId: c.clubId!, feeK: 1, wageK: 20, years: 2, agreedSeason: w.season, agreedMatchday: 1,
    window: 'winter', season: w.season, bidders: 1,
  }
  ;(w.pendingTransfers ??= []).push(p)
  return p
}
/**
 * Club `k` brought by hand to `n` eligible clones: free agents first, then outfield clones of other AI clubs (never a club in
 * `keep`, never a clone in talks, never a club left under its minimums).
 */
function fill(w: World, k: ClubId, n: number, keep: readonly ClubId[] = []): void {
  const donors = () => [
    ...squad(w, null),
    ...aiClubs(w).filter((x) => x !== k && !keep.includes(x)).flatMap((x) => squad(w, x)),
  ].filter((c) => c.role !== 'P' && !inTalks(w, c.id) && !c.loan && !c.contract?.academy && (c.clubId === null || releaseKeepsSquad(w, c)))
  while (squad(w, k).length < n) {
    const c = donors()[0]
    assert.ok(c, `a clone to bring club ${k} to ${n}`)
    join(w, c, k)
  }
  assert.equal(squad(w, k).length, n)
}
/** An AI club's settled clone in no talks, not moved this season, whose sale keeps his club legal. */
function buyable(w: World, user: ClubId, exclude: readonly CloneId[] = []): Clone {
  const c = aiClubs(w).flatMap((k) => squad(w, k))
    .filter((x) => x.clubId !== user && eligible(w, x) && !inTalks(w, x.id) && !x.loan && x.contract !== null && !x.contract.academy
      && x.joinedSeason !== w.season && releaseKeepsSquad(w, x) && !exclude.includes(x.id))
    .filter(notKey(w)).sort((a, b) => a.id - b.id)[0]
  assert.ok(c, 'an AI club clone the user may buy')
  return c
}
/** An eligible free agent in no talks. */
function freeAgentFor(w: World, exclude: readonly CloneId[] = []): Clone {
  const c = squad(w, null).filter((x) => eligible(w, x) && !inTalks(w, x.id) && !exclude.includes(x.id))[0]
  assert.ok(c, 'a free agent')
  return c
}
/** An AI club's eligible clone in no talks, not on loan, not moved this season, whose loan keeps his club legal. */
function loanableFor(w: World, user: ClubId, exclude: readonly CloneId[] = []): Clone {
  const c = aiClubs(w).flatMap((k) => squad(w, k))
    .filter((x) => x.clubId !== user && eligible(w, x) && !inTalks(w, x.id) && !x.loan && x.contract !== null && !x.contract.academy
      && x.joinedSeason !== w.season && releaseKeepsSquad(w, x) && !exclude.includes(x.id))
    .sort((a, b) => a.id - b.id)[0]
  assert.ok(c, 'an AI club clone the user may loan')
  return c
}
/** One of the user's clones in no talks whose release keeps his squad legal. */
function releasableFor(w: World, user: ClubId, exclude: readonly CloneId[] = []): Clone {
  const c = squad(w, user).filter((x) => !inTalks(w, x.id) && !x.loan && releaseKeepsSquad(w, x) && !exclude.includes(x.id))[0]
  assert.ok(c, 'a user clone he may release')
  return c
}
/** The career on `seed` after Auto-complete draft at summer-window day 1. */
function career(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s))
  ok(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s
}
const harnessYes = (s: Session): void => { s.harness = { ...s.harness, answerU: () => 0, taste: () => 20 } }
/** A purchase of `c` opened at 32 and carried to personal terms with the clone's ask waiting for the user. */
function toTerms(s: Session, c: Clone, feeK: number): Negotiation {
  ok(s, { type: 'open-negotiation', cloneId: c.id, feeK })
  const n = lastNeg(s.world)
  assert.deepEqual([n.kind, n.cloneId, n.status], ['purchase', c.id, 'open'])
  step(s, n)
  assert.deepEqual([n.status, n.stage, n.turn], ['open', 'terms', 'buyer'], 'the seller agreed and the clone asks his terms')
  return n
}

/**
 * NEG-050 (WM-41, WM-99, WM-271): the user's eligible squad plus pending arrivals at 32 may still open a purchase, a free agent
 * and a loan, counter and accept, none refused squad-full; a pre-contract in the winter window likewise.
 */
export function neg050(): void {
  {
    const s = career('g302-050'), w = s.world, user = w.userClubId!
    rich(w, [user, ...aiClubs(w)])
    fill(w, user, MAX - 1)
    const pend = buyable(w, user)
    pendingArrival(w, pend, user)
    assert.equal(squad(w, user).length + pendingArrivals(w, user).length, MAX)
    rebase(s)
    harnessYes(s)
    const x = buyable(w, user, [pend.id])
    const y = buyable(w, user, [pend.id, x.id])
    const f = freeAgentFor(w, [pend.id, x.id, y.id])
    const l1 = loanableFor(w, user, [pend.id, x.id, y.id, f.id])
    const l2 = loanableFor(w, user, [pend.id, x.id, y.id, f.id, l1.id])

    const nx = toTerms(s, x, x.marketValueK)
    const ny = toTerms(s, y, y.marketValueK)
    const df = demand(w, s.derived, f.id)
    ok(s, { type: 'open-negotiation', cloneId: f.id, wageK: df.wageK, years: df.years })
    const nf = lastNeg(w)
    assert.deepEqual([nf.kind, nf.cloneId], ['free-agent', f.id])
    ok(s, { type: 'open-negotiation', cloneId: l1.id, loanShare: 25 })
    const nl1 = lastNeg(w)
    assert.deepEqual([nl1.kind, nl1.cloneId, nl1.loan?.offer], ['loan', l1.id, 25])
    ok(s, { type: 'open-negotiation', cloneId: l2.id, loanShare: 25 })
    const nl2 = lastNeg(w)
    assert.deepEqual([nl2.kind, nl2.cloneId], ['loan', l2.id])
    nl2.loan!.counter = 50
    nl2.turn = 'buyer'

    // the seller, the free agent and the loan owner answer; the agreed free agent and loan wait for a place
    step(s, nf, 3)   // WM-97: a free agent answers two days after the opening
    assert.deepEqual([nf.status, nf.turn], ['open', 'clone'])
    const wf = waitingOf(nf)
    assert.ok(wf, 'the agreed free agent waits')
    assert.ok(typeof wf.place === 'number' && wf.place >= 1, `free agent waiting place: ${wf.place}`)
    step(s, nl1)
    assert.deepEqual([nl1.status, nl1.turn], ['open', 'clone'])
    const wl1 = waitingOf(nl1)
    assert.ok(wl1, 'the agreed loan waits')
    assert.ok(typeof wl1.place === 'number' && wl1.place >= 1, `loan waiting place: ${wl1.place}`)
    assert.equal(wl1.share, 25)

    // the user's counter on the purchase and accept on the other purchase and on the loan are accepted at 32
    const t = nx.terms!
    const years = t.offerYears ?? t.demandYears
    ok(s, { type: 'counter', negotiationId: nx.id, wageK: t.askWageK, years })
    assert.equal(nx.turn, 'clone')
    assert.deepEqual([nx.terms!.offerWageK, nx.terms!.offerYears], [t.askWageK, years])
    ok(s, { type: 'accept', negotiationId: ny.id })
    assert.deepEqual([ny.status, ny.turn], ['open', 'clone'])
    const wy = waitingOf(ny)
    assert.ok(wy && typeof wy.place === 'number' && wy.place >= 1, 'the accepted purchase waits with a place')
    ok(s, { type: 'accept', negotiationId: nl2.id })
    assert.deepEqual([nl2.status, nl2.turn], ['open', 'clone'])
    const wl2 = waitingOf(nl2)
    assert.ok(wl2 && typeof wl2.place === 'number' && wl2.place >= 1, 'the accepted loan waits with a place')
    assert.equal(wl2.share, 50)
    assert.equal(squad(w, user).length + pendingArrivals(w, user).length, MAX)
  }
  {
    const s = career('g302-050-pre'), w = s.world, user = w.userClubId!
    rich(w, [user, ...aiClubs(w)])
    fill(w, user, MAX - 1)
    const pend = buyable(w, user)
    pendingArrival(w, pend, user)
    w.phase = { kind: 'winter-window', day: 1 }
    rebase(s)
    const pc = buyable(w, user, [pend.id])
    pc.contract!.untilSeason = w.season
    assert.ok(preContractable(w, pc), 'the clone is open to a pre-contract')
    const d = demand(w, s.derived, pc.id)
    ok(s, { type: 'open-negotiation', cloneId: pc.id, wageK: d.wageK, years: d.years, preContract: true })
    const n = lastNeg(w)
    assert.deepEqual([n.kind, n.cloneId, n.status], ['pre-contract', pc.id, 'open'])
  }
}

/**
 * NEG-051 (WM-41, WM-99, WM-271): a purchase agreed at 32 stays open with waiting.place 1 and turn clone; the clone stays at the
 * seller, no fee is paid, the squad is unchanged, the fee counts in committedK and a second purchase over the budget less that
 * commitment is refused insufficient-budget.
 */
export function neg051(): void {
  const s = career('g302-051'), w = s.world, user = w.userClubId!
  rich(w, [user, ...aiClubs(w)])
  fill(w, user, MAX)
  rebase(s)
  harnessYes(s)
  const x = buyable(w, user)
  const seller = x.clubId!
  const feeK = Math.min(WM99.fee.max - 10, Math.max(200, x.marketValueK))
  w.clubs[user].finance.budgetK = feeK + 100
  const n = toTerms(s, x, feeK)
  assert.equal(n.fee!.agreedK, feeK)
  const ids = squad(w, user).map((c) => c.id)
  const money = {
    user: w.clubs[user].finance.budgetK, feesOut: w.clubs[user].finance.season.feesOutK,
    seller: w.clubs[seller].finance.budgetK,
  }
  const ask = n.terms!.askWageK, years = n.terms!.offerYears ?? n.terms!.demandYears
  ok(s, { type: 'accept', negotiationId: n.id })
  assert.deepEqual([n.status, n.turn], ['open', 'clone'])
  const wait = waitingOf(n)
  assert.ok(wait, 'the agreed purchase waits')
  assert.deepEqual([wait.place, wait.wageK, wait.years, wait.share], [1, ask, years, undefined])
  assert.equal(w.clones[x.id].clubId, seller, 'the clone is still at the seller')
  assert.deepEqual(squad(w, user).map((c) => c.id), ids, 'the user\'s eligible squad is unchanged')
  assert.deepEqual([w.clubs[user].finance.budgetK, w.clubs[user].finance.season.feesOutK, w.clubs[seller].finance.budgetK],
    [money.user, money.feesOut, money.seller], 'no fee is paid')
  assert.equal(committedK(w, user), feeK)
  const y = buyable(w, user, [x.id])
  refused(s, { type: 'open-negotiation', cloneId: y.id, feeK: feeK + 1 }, 'insufficient-budget')
}

/**
 * NEG-052 (WM-41, WM-99, WM-271): two deals wait (places 1 and 2); the user's release-clone completes the first in that same
 * command and leaves the second waiting; a second release completes the second; the squad never exceeds 32.
 */
export function neg052(): void {
  const s = career('g302-052'), w = s.world, user = w.userClubId!
  rich(w, [user, ...aiClubs(w)])
  fill(w, user, MAX)
  rebase(s)
  harnessYes(s)
  const x1 = buyable(w, user)
  const x2 = buyable(w, user, [x1.id])
  const s1 = x1.clubId!, s2 = x2.clubId!
  const n1 = toTerms(s, x1, x1.marketValueK)
  const n2 = toTerms(s, x2, x2.marketValueK)
  ok(s, { type: 'accept', negotiationId: n1.id })
  ok(s, { type: 'accept', negotiationId: n2.id })
  assert.deepEqual([waitingOf(n1)?.place, waitingOf(n2)?.place], [1, 2])
  assert.ok(w.clones[x1.id].clubId === s1 && w.clones[x2.id].clubId === s2)
  assert.equal(squad(w, user).length, MAX)

  const m1 = releasableFor(w, user, [x1.id, x2.id])
  const fees0 = w.clubs[user].finance.season.feesOutK
  ok(s, { type: 'release-clone', cloneId: m1.id })
  assert.equal(n1.status, 'completed', 'the first waiting deal completes in the release command')
  assert.equal(w.clones[x1.id].clubId, user)
  assert.equal(w.clubs[user].finance.season.feesOutK - fees0, n1.fee!.agreedK, 'the first fee is paid')
  assert.equal(n2.status, 'open', 'the second deal still waits')
  assert.ok(waitingOf(n2), 'the second deal keeps waiting')
  assert.equal(w.clones[x2.id].clubId, s2)
  assert.equal(squad(w, user).length, MAX)
  assert.ok(squad(w, user).length <= MAX, 'the squad never exceeds 32')

  const m2 = releasableFor(w, user, [x1.id, x2.id, m1.id])
  const fees1 = w.clubs[user].finance.season.feesOutK
  ok(s, { type: 'release-clone', cloneId: m2.id })
  assert.equal(n2.status, 'completed', 'the second waiting deal completes in the second release command')
  assert.equal(w.clones[x2.id].clubId, user)
  assert.equal(w.clubs[user].finance.season.feesOutK - fees1, n2.fee!.agreedK, 'the second fee is paid')
  assert.equal(squad(w, user).length, MAX)
  assert.ok(squad(w, user).length <= MAX, 'the squad never exceeds 32')
}

/**
 * NEG-053 (WM-41, WM-99, WM-271): a free agent's signing and a loan agreed at 32 wait with places 1 and 2 (the loan with its
 * agreed share 25) and complete at the user's releases, in the release commands.
 */
export function neg053(): void {
  const s = career('g302-053'), w = s.world, user = w.userClubId!
  rich(w, [user, ...aiClubs(w)])
  fill(w, user, MAX)
  rebase(s)
  harnessYes(s)
  const f = freeAgentFor(w)
  const l = loanableFor(w, user, [f.id])
  const owner = l.clubId!
  const df = demand(w, s.derived, f.id)
  ok(s, { type: 'open-negotiation', cloneId: f.id, wageK: df.wageK, years: df.years })
  const nf = lastNeg(w)
  ok(s, { type: 'open-negotiation', cloneId: l.id, loanShare: 25 })
  const nl = lastNeg(w)
  step(s, nf, 3)   // WM-97: a free agent answers two days after the opening
  assert.deepEqual([nf.status, nf.turn], ['open', 'clone'])
  const wf = waitingOf(nf)
  assert.ok(wf && wf.place === 1, 'the free agent waits first')
  assert.equal(w.clones[f.id].clubId, null)
  step(s, nl)
  assert.deepEqual([nl.status, nl.turn], ['open', 'clone'])
  const wl = waitingOf(nl)
  assert.ok(wl, 'the loan waits')
  assert.deepEqual([wl.place, wl.share], [2, 25])
  assert.equal(w.clones[l.id].clubId, owner)
  assert.equal(w.clones[l.id].loan, undefined)
  assert.equal(squad(w, user).length, MAX)

  const m1 = releasableFor(w, user)
  ok(s, { type: 'release-clone', cloneId: m1.id })
  assert.equal(nf.status, 'completed', 'the free agent signs in the release command')
  assert.equal(w.clones[f.id].clubId, user)
  assert.deepEqual([nl.status, waitingOf(nl) !== undefined], ['open', true], 'the loan still waits')
  assert.equal(w.clones[l.id].clubId, owner)
  assert.equal(squad(w, user).length, MAX)

  const m2 = releasableFor(w, user, [m1.id])
  ok(s, { type: 'release-clone', cloneId: m2.id })
  assert.equal(nl.status, 'completed', 'the loan completes in the second release command')
  assert.equal(w.clones[l.id].clubId, user)
  assert.equal(w.clones[l.id].loan?.share, 25)
  assert.equal(w.clones[l.id].loan?.ownerId, owner)
  assert.equal(squad(w, user).length, MAX)
  assert.ok(squad(w, user).length <= MAX, 'the squad never exceeds 32')
}

/**
 * NEG-054 (WM-41, WM-99, WM-271): a sale of the user's clone that completes during advance-window-day frees a place and the
 * waiting deal completes in that same command.
 */
export function neg054(): void {
  const s = career('g302-054'), w = s.world, user = w.userClubId!
  rich(w, [user, ...aiClubs(w)])
  fill(w, user, MAX)
  rebase(s)
  harnessYes(s)
  const x = buyable(w, user)
  const seller = x.clubId!
  const n = toTerms(s, x, x.marketValueK)
  const fee = n.fee!.agreedK!
  ok(s, { type: 'accept', negotiationId: n.id })
  assert.equal(waitingOf(n)?.place, 1)
  assert.equal(squad(w, user).length, MAX)

  const m = squad(w, user).find((c) => !inTalks(w, c.id) && !c.loan && c.joinedSeason !== w.season && saleKeepsSquad(w, c))
  assert.ok(m, 'a user clone whose sale keeps his squad legal')
  const j = aiClubs(w).find((k) => k !== seller && k !== user)!
  rich(w, [j])
  assert.ok(squad(w, j).length + pendingArrivals(w, j).length + loansOut(w, j).length < MAX, 'the AI buyer has room')
  openNegotiation(s, j, m.id, { feeK: m.marketValueK }, { limitK: RICH, need: { kind: 'squad-minimum' } })
  const sale = lastNeg(w)
  assert.deepEqual([sale.kind, sale.buyerId, sale.sellerId, sale.turn], ['purchase', j, user, 'seller'])
  ok(s, { type: 'accept', negotiationId: sale.id })
  assert.deepEqual([sale.stage, sale.turn], ['terms', 'clone'], 'the user agreed the fee and the clone answers the AI club')
  const fees0 = w.clubs[user].finance.season.feesOutK
  ok(s, { type: 'advance-window-day' })
  assert.equal(sale.status, 'completed', 'the sale completed during the window day')
  assert.equal(w.clones[m.id].clubId, j)
  assert.equal(n.status, 'completed', 'the waiting deal completed in the same command')
  assert.equal(w.clones[x.id].clubId, user)
  assert.equal(w.clubs[user].finance.season.feesOutK - fees0, fee, 'the waiting deal\'s fee is paid')
  assert.equal(squad(w, user).length, MAX)
  assert.ok(squad(w, user).length <= MAX, 'the squad never exceeds 32')
}

/**
 * NEG-055 (WM-41, WM-99, WM-271): walk-away on a deal waiting for the user's own place is accepted, closes it walked-away and
 * committedK falls back; walk-away on a deal waiting for the seller's replacement (no place) stays refused not-your-turn.
 */
export function neg055(): void {
  {
    const s = career('g302-055'), w = s.world, user = w.userClubId!
    rich(w, [user, ...aiClubs(w)])
    fill(w, user, MAX)
    rebase(s)
    harnessYes(s)
    const x = buyable(w, user)
    const seller = x.clubId!
    const feeK = x.marketValueK
    const n = toTerms(s, x, feeK)
    ok(s, { type: 'accept', negotiationId: n.id })
    assert.equal(waitingOf(n)?.place, 1)
    assert.equal(committedK(w, user), feeK)
    ok(s, { type: 'walk-away', negotiationId: n.id })
    assert.deepEqual([n.status, n.end], ['closed', 'walked-away'])
    assert.equal(w.clones[x.id].clubId, seller)
    assert.equal(committedK(w, user), 0)
  }
  {
    const s = career('g302-055b'), w = s.world, user = w.userClubId!
    rich(w, [user, ...aiClubs(w)])
    // an AI seller left with 2 goalkeepers and a budget at or above 0, with no free goalkeeper in the world: selling one breaks its
    // minimum and no replacement is due
    let found: { k: ClubId; t: Clone } | null = null
    for (const k of aiClubs(w)) {
      const gks = squad(w, k).filter((c) => c.role === 'P')
      const calm = gks.filter((c) => ambitionZ(c) <= 0.5 && c.joinedSeason !== w.season && !inTalks(w, c.id) && c.contract && !c.contract.academy)
      if (calm.length < 1 || gks.length < 2) continue
      const kept = [...calm.slice(0, 1), ...gks.filter((c) => c !== calm[0])].slice(0, 2)
      free(w, gks.filter((c) => !kept.includes(c)))
      found = { k, t: calm[0] }
      break
    }
    assert.ok(found, 'an AI club with two goalkeepers')
    const { k, t } = found
    const other = aiClubs(w).find((j) => j !== k)!
    for (const g of squad(w, null).filter((c) => c.role === 'P')) join(w, g, other)
    assert.equal(squad(w, null).filter((c) => c.role === 'P').length, 0, 'no free goalkeeper in the world')
    assert.equal(saleKeepsSquad(w, t), false, 'selling him breaks the seller\'s goalkeeper minimum')
    assert.ok(w.clubs[k].finance.budgetK >= 0, 'the seller\'s budget is at or above 0')
    rebase(s)
    harnessYes(s)
    ok(s, { type: 'open-negotiation', cloneId: t.id, feeK: t.marketValueK })
    const n = lastNeg(w)
    step(s, n)
    assert.deepEqual([n.status, n.stage, n.turn], ['open', 'terms', 'buyer'])
    ok(s, { type: 'accept', negotiationId: n.id })
    assert.equal(n.status, 'open')
    assert.equal(n.turn, 'clone')
    const wait = waitingOf(n)
    assert.ok(wait, 'the sale waits for the seller\'s replacement')
    assert.equal('place' in wait, false, 'a seller-replacement wait carries no place')
    assert.equal(wait.place, undefined)
    assert.equal(wait.share, undefined)
    refused(s, { type: 'walk-away', negotiationId: n.id }, 'not-your-turn')
  }
}

/**
 * NEG-056 (WM-41, WM-99, WM-271): a waiting deal still waiting as the deadline day ends closes squad-full with nothing moved and
 * no fee paid; a deal agreed on a matchday (a pre-agreement, WM-245) that finds 32 waits too and closes squad-full after the
 * season's last matchday.
 */
export function neg056(): void {
  {
    const s = career('g302-056'), w = s.world, user = w.userClubId!
    rich(w, [user, ...aiClubs(w)])
    fill(w, user, MAX)
    rebase(s)
    harnessYes(s)
    const x = buyable(w, user)
    const seller = x.clubId!
    const n = toTerms(s, x, x.marketValueK)
    ok(s, { type: 'accept', negotiationId: n.id })
    assert.equal(waitingOf(n)?.place, 1)
    const money = { budget: w.clubs[user].finance.budgetK, feesOut: w.clubs[user].finance.season.feesOutK }
    const ids = squad(w, user).map((c) => c.id)
    w.phase = { kind: 'summer-window', day: WM91.summer }
    ok(s, { type: 'advance-window-day' })
    assert.deepEqual([n.status, n.end], ['closed', 'squad-full'])
    assert.equal(w.clones[x.id].clubId, seller, 'nothing moved')
    assert.deepEqual(squad(w, user).map((c) => c.id), ids, 'the squad is unchanged')
    assert.deepEqual([w.clubs[user].finance.budgetK, w.clubs[user].finance.season.feesOutK], [money.budget, money.feesOut], 'no fee is paid')
  }
  {
    const s = career('g302-056-md'), w = s.world, user = w.userClubId!
    rich(w, [user, ...aiClubs(w)])
    fill(w, user, MAX)
    w.phase = { kind: 'matchday', next: 2 }
    rebase(s)
    harnessYes(s)
    const x = buyable(w, user)
    const seller = x.clubId!
    ok(s, { type: 'open-negotiation', cloneId: x.id, feeK: x.marketValueK })
    const n = lastNeg(w)
    step(s, n, 2)
    assert.deepEqual([n.status, n.stage, n.turn], ['open', 'terms', 'buyer'])
    ok(s, { type: 'accept', negotiationId: n.id })
    assert.deepEqual([n.status, n.turn], ['open', 'clone'])
    assert.equal(waitingOf(n)?.place, 1, 'a deal agreed on a matchday at 32 waits too')
    assert.equal(pendingOf(w, x.id), undefined, 'no pending transfer is made while it waits')
    const budget = w.clubs[user].finance.budgetK, feesOut = w.clubs[user].finance.season.feesOutK
    w.phase = { kind: 'matchday', next: 38 }
    matchdayTalks(s, 38, true)
    assert.deepEqual([n.status, n.end], ['completed', null], 'the waiting purchase becomes a pending transfer for next summer')
    const p = pendingOf(w, x.id)
    assert.ok(p, 'a pending transfer for next summer')
    assert.deepEqual([p.buyerId, p.sellerId, p.feeK, p.window, p.season, p.agreedMatchday, p.nextSeason], [user, seller, n.fee!.agreedK, 'summer', 2, 38, undefined])
    assert.equal(w.clones[x.id].clubId, seller, 'nothing moved yet')
    assert.deepEqual([w.clubs[user].finance.budgetK, w.clubs[user].finance.season.feesOutK], [budget, feesOut], 'no fee is paid yet')
    assert.equal(squad(w, user).length, MAX)
  }
}

/**
 * NEG-057 (WM-41, WM-99, WM-271): an AI buyer brought to 32 with a purchase agreed waits by the same rule, place set, and
 * completes as soon as one of its clones leaves; no AI club holds more than 32 after the step.
 */
export function neg057(): void {
  const s = career('g302-057'), w = s.world, user = w.userClubId!
  rich(w, [user, ...aiClubs(w)])
  const k = aiClubs(w)[0]
  fill(w, k, MAX - 1)
  rebase(s)
  const x = buyable(w, user)
  const seller = x.clubId!
  assert.notEqual(seller, k, 'the seller is another club')
  openNegotiation(s, k, x.id, { feeK: x.marketValueK }, { limitK: RICH, need: { kind: 'squad-minimum' } })
  const n = lastNeg(w)
  assert.deepEqual([n.kind, n.buyerId, n.cloneId], ['purchase', k, x.id])
  fill(w, k, MAX, [seller])
  assert.equal(squad(w, k).length, MAX)
  rebase(s)
  harnessYes(s)
  step(s, n)
  assert.deepEqual([n.status, n.stage, n.turn], ['open', 'terms', 'clone'])
  const money = { budget: w.clubs[k].finance.budgetK, feesOut: w.clubs[k].finance.season.feesOutK }
  step(s, n)
  assert.deepEqual([n.status, n.turn], ['open', 'clone'], 'the agreed AI purchase waits')
  const wait = waitingOf(n)
  assert.ok(wait, 'the AI buyer\'s deal waits')
  assert.equal(wait.place, 1)
  assert.equal(wait.share, undefined)
  assert.equal(w.clones[x.id].clubId, seller, 'the clone is still at the seller')
  assert.equal(squad(w, k).length, MAX)
  assert.deepEqual([w.clubs[k].finance.budgetK, w.clubs[k].finance.season.feesOutK], [money.budget, money.feesOut], 'no fee is paid')

  const leaving = squad(w, k).find((c) => c.id !== x.id && !inTalks(w, c.id) && !c.loan && releaseKeepsSquad(w, c))
  assert.ok(leaving, 'a clone of the AI buyer to leave')
  const other = aiClubs(w).find((j) => j !== k && j !== seller)!
  join(w, leaving, other)
  rebase(s)
  step(s, n)
  assert.equal(n.status, 'completed', 'the AI buyer\'s deal completes once a clone leaves')
  assert.equal(w.clones[x.id].clubId, k)
  assert.equal(squad(w, k).length, MAX)
  assert.equal(w.clubs[k].finance.season.feesOutK - money.feesOut, n.fee!.agreedK, 'the fee is paid on completion')
  for (const club of aiClubs(w)) {
    const count = squad(w, club).length + pendingArrivals(w, club).length + loansOut(w, club).length
    assert.ok(count <= MAX, `AI club ${club} holds ${count} clones`)
  }
}

/**
 * NEG-058 (WM-41, WM-271): a world whose agreed deals wait for a place is a world the save opens again: a free agent's
 * signing, a purchase, a loan the owner agreed and one the user accepted, all waiting at 32. A loan on the clone's turn that waits
 * for no place stays refused.
 */
export function neg058(): void {
  const s = career('g322-058'), w = s.world, user = w.userClubId!
  const finances = structuredClone(Object.values(w.clubs).map((k) => [k.id, k.finance] as const))
  rich(w, [user, ...aiClubs(w)])
  fill(w, user, MAX)
  rebase(s)
  harnessYes(s)
  const x = buyable(w, user)
  const nx = toTerms(s, x, Math.min(WM99.fee.max - 10, Math.max(200, x.marketValueK)))
  ok(s, { type: 'accept', negotiationId: nx.id })
  const f = freeAgentFor(w), df = demand(w, s.derived, f.id)
  ok(s, { type: 'open-negotiation', cloneId: f.id, wageK: df.wageK, years: df.years })
  const nf = lastNeg(w)
  step(s, nf, 3)   // WM-97: a free agent answers two days after the opening
  const l1 = loanableFor(w, user, [x.id, f.id]), l2 = loanableFor(w, user, [x.id, f.id, l1.id])
  ok(s, { type: 'open-negotiation', cloneId: l1.id, loanShare: 25 })
  const n1 = lastNeg(w)
  step(s, n1)
  ok(s, { type: 'open-negotiation', cloneId: l2.id, loanShare: 25 })
  const n2 = lastNeg(w)
  n2.loan!.counter = 50
  n2.turn = 'buyer'
  ok(s, { type: 'accept', negotiationId: n2.id })
  for (const n of [nx, nf, n1, n2]) {
    assert.deepEqual([n.kind, n.status, n.turn, typeof waitingOf(n)?.place], [n.kind, 'open', 'clone', 'number'], 'the deal waits for a place')
  }

  // no deal has paid yet: the money given by hand goes back, so the ledgers add up as in a career
  for (const [k, finance] of finances) w.clubs[k].finance = finance
  const json = encodeWorld(w)
  assert.deepEqual(validateWorld(json), [], 'the save is accepted')
  const back = decodeWorld(json)
  assert.ok('world' in back, 'the save opens')
  assert.equal(worldHash(back.world), worldHash(w), 'as the same world')

  delete (n1 as unknown as { waiting?: PlaceWaiting }).waiting
  assert.ok(validateWorld(encodeWorld(w)).some((e) => e.detail.includes('turn clone')), 'a loan on the clone\'s turn that waits for nothing is refused')
}


/**
 * NEG-069 (WM-41, WM-99, WM-271): at 32 eligible clones a pre-contract, a purchase agreed on matchday 25 and a free-agent
 * signing agreed on matchday 25 each become pending transfers for next summer at once, taking none of this season's places;
 * a deal for this season still waits. At 31 with five pre-contracts signed a winter-window purchase completes at once.
 */
export function neg069(): void {
  {
    const s = career('g302-069'), w = s.world, user = w.userClubId!
    rich(w, [user, ...aiClubs(w)])
    fill(w, user, MAX)
    w.phase = { kind: 'winter-window', day: 1 }
    rebase(s)
    harnessYes(s)
    const pc = expiringClone(w)
    signPre(s, pc)
    assert.ok(pendingOf(w, pc.id)?.preContract)
    // a purchase agreed on matchday 25 at 32 becomes a pending transfer for next summer at once
    w.phase = { kind: 'matchday', next: 25 }
    rebase(s)
    const x = buyable(w, user)
    const seller = x.clubId!
    ok(s, { type: 'open-negotiation', cloneId: x.id, feeK: x.marketValueK })
    const nx = lastNeg(w)
    step(s, nx, 25)
    assert.deepEqual([nx.status, nx.stage, nx.turn], ['open', 'terms', 'buyer'])
    ok(s, { type: 'accept', negotiationId: nx.id })
    assert.equal(nx.status, 'completed')
    const px = pendingOf(w, x.id)
    assert.ok(px)
    assert.deepEqual([px.buyerId, px.sellerId, px.window, px.season, px.agreedMatchday], [user, seller, 'summer', 2, 25])
    // a free-agent signing agreed on matchday 25 at 32 becomes a pending signing for next summer at once
    const f = freeAgentFor(w, [pc.id, x.id])
    const df = demand(w, s.derived, f.id)
    ok(s, { type: 'open-negotiation', cloneId: f.id, wageK: df.wageK, years: df.years })
    const nf = lastNeg(w)
    nf.hidden.score = 100
    delete nf.refusal
    nf.hidden.reservationWageK = 1
    nf.openedDay = 24   // WM-97: heard on matchday 25, one matchday after opening
    step(s, nf, 25)
    assert.equal(nf.status, 'completed')
    const pf = pendingOf(w, f.id)
    assert.ok(pf)
    assert.deepEqual([pf.buyerId, pf.sellerId, pf.feeK, pf.window, pf.season, pf.agreedMatchday], [user, null, 0, 'summer', 2, 25])
    assert.equal(squad(w, user).length, MAX)
    assert.equal(pendingArrivals(w, user).length, 3)
    const counters = (runQuery(s, { type: 'market', filter: {} }) as MarketView).counters!
    assert.deepEqual([counters.squad, counters.pendingArrivals, counters.nextSeason], [MAX, 3, 3])
    // next season's arrivals take none of this season's places: a purchase in the winter window still waits
    w.phase = { kind: 'winter-window', day: 1 }
    rebase(s)
    const y = buyable(w, user, [x.id])
    const ny = toTerms(s, y, y.marketValueK)
    ok(s, { type: 'accept', negotiationId: ny.id })
    assert.deepEqual([ny.status, waitingOf(ny)?.place], ['open', 1])
    assert.equal(w.clones[y.id].clubId, y.clubId)
    assert.equal(squad(w, user).length, MAX)
  }
  {
    const s = career('g302-069b'), w = s.world, user = w.userClubId!
    rich(w, [user, ...aiClubs(w)])
    fill(w, user, MAX - 1)
    w.phase = { kind: 'winter-window', day: 1 }
    rebase(s)
    harnessYes(s)
    const taken: CloneId[] = []
    for (let i = 0; i < 5; i++) {
      const c = expiringClone(w, taken)
      taken.push(c.id)
      signPre(s, c)
    }
    assert.equal(pendingArrivals(w, user).filter((p) => p.preContract).length, 5)
    assert.equal(squad(w, user).length, MAX - 1)
    const x = buyable(w, user, taken)
    const n = toTerms(s, x, x.marketValueK)
    ok(s, { type: 'accept', negotiationId: n.id })
    assert.equal(n.status, 'completed', 'the winter purchase completes at once at 31 with five pre-contracts')
    assert.equal(w.clones[x.id].clubId, user)
    assert.equal(squad(w, user).length, MAX)
    assert.equal(pendingArrivals(w, user).length, 5)
  }
}

/**
 * NEG-070 (WM-41, WM-99, WM-271): the rollover and summer opening with the user still at 32 eligible clones keep both
 * pre-contracts as open deals waiting for a place, in agreement order; the save validates and decodes to the same hash; one
 * release brings the first in on its agreed wage and length, no club holding more than 32.
 */
export function neg070(): void {
  const s = career('g302-070'), w = s.world, user = w.userClubId!
  assert.equal(loansOut(w, user).length, 0)
  fill(w, user, MAX)
  keepAt(s, user)
  w.phase = { kind: 'winter-window', day: 1 }
  rebase(s)
  harnessYes(s)
  const x1 = expiringClone(w)
  const x2 = expiringClone(w, [x1.id])
  signPre(s, x1, 120, 3)
  signPre(s, x2, 130, 2)
  const [p1, p2] = [pendingOf(w, x1.id)!, pendingOf(w, x2.id)!]
  assert.ok(p1.preContract && p2.preContract)
  assert.ok(pendingArrivals(w, user).indexOf(p1) < pendingArrivals(w, user).indexOf(p2), 'agreement order')
  settle(s)
  toSummary(s)
  toNextSummer(s)
  assert.deepEqual([w.season, w.phase], [2, { kind: 'summer-window', day: 1 }])
  assert.equal(squad(w, user).length, MAX, 'the user is still at 32')
  const [n1, n2] = negs(w)
  assert.ok(n1 && n2, 'two waiting deals')
  assert.deepEqual([n1.kind, n1.status, n1.buyerId, n1.sellerId, n1.cloneId, waitingOf(n1)?.place, waitingOf(n1)?.wageK, waitingOf(n1)?.years],
    ['free-agent', 'open', user, null, x1.id, 1, 120, 3])
  assert.deepEqual([n2.kind, n2.status, n2.buyerId, n2.sellerId, n2.cloneId, waitingOf(n2)?.place, waitingOf(n2)?.wageK, waitingOf(n2)?.years],
    ['free-agent', 'open', user, null, x2.id, 2, 130, 2])
  assert.equal(w.clones[x1.id].clubId, null)
  assert.equal(w.clones[x2.id].clubId, null)
  const json = encodeWorld(w)
  assert.deepEqual(validateWorld(json), [], 'the save is accepted')
  const back = decodeWorld(json)
  assert.ok('world' in back, 'the save opens')
  assert.equal(worldHash(back.world), worldHash(w), 'as the same world')
  const m = releasableFor(w, user, [x1.id, x2.id])
  ok(s, { type: 'release-clone', cloneId: m.id })
  assert.equal(n1.status, 'completed', 'the first waiting deal completes in the release command')
  assert.equal(w.clones[x1.id].clubId, user)
  assert.equal(w.clones[x1.id].joinedSeason, 2)
  assert.deepEqual(w.clones[x1.id].contract, { wageK: 120, untilSeason: 2 + 3 - 1, academy: false })
  assert.deepEqual([n2.status, waitingOf(n2)?.place], ['open', 2], 'the second still waits')
  assert.equal(squad(w, user).length, MAX)
  for (const k of Object.keys(w.clubs).map(Number) as ClubId[]) assert.ok(squad(w, k).length <= MAX, `club ${k} holds ${squad(w, k).length}`)
}

/**
 * NEG-071 (WM-41, WM-89, WM-99): with no place on the summer deadline day a waiting free agent closes squad-full, the clone
 * stays a free agent and no fee is paid; a pending purchase converted to an open deal waiting in summer leaves its clone at
 * the seller and its fee counts in committedK until it too closes squad-full with no fee paid.
 */
export function neg071(): void {
  {
    const s = career('g302-071'), w = s.world, user = w.userClubId!
    fill(w, user, MAX)
    keepAt(s, user)
    w.phase = { kind: 'winter-window', day: 1 }
    rebase(s)
    harnessYes(s)
    const x = expiringClone(w)
    signPre(s, x, 120, 2)
    settle(s)
    toSummary(s)
    toNextSummer(s)
    assert.equal(squad(w, user).length, MAX)
    const [n] = negs(w)
    assert.ok(n)
    assert.deepEqual([n.kind, n.status, waitingOf(n)?.place], ['free-agent', 'open', 1])
    assert.equal(w.clones[x.id].clubId, null)
    const budget = w.clubs[user].finance.budgetK, feesOut = w.clubs[user].finance.season.feesOutK
    w.phase = { kind: 'summer-window', day: WM91.summer }
    ok(s, { type: 'advance-window-day' })
    assert.deepEqual([n.status, n.end], ['closed', 'squad-full'])
    assert.equal(w.clones[x.id].clubId, null, 'the clone stays a free agent')
    assert.equal(w.clones[x.id].contract, null)
    assert.deepEqual([w.clubs[user].finance.budgetK, w.clubs[user].finance.season.feesOutK], [budget, feesOut], 'no fee is paid')
    assert.equal(squad(w, user).length, MAX)
  }
  {
    const s = career('g302-071b'), w = s.world, user = w.userClubId!
    rich(w, [user, ...aiClubs(w)])
    fill(w, user, MAX)
    keepAt(s, user)
    w.phase = { kind: 'matchday', next: 25 }
    rebase(s)
    harnessYes(s)
    const x = buyable(w, user)
    const seller = x.clubId!
    x.contract = { ...x.contract!, untilSeason: w.season + 1 }
    x.birthSeason = w.season - 24
    ok(s, { type: 'open-negotiation', cloneId: x.id, feeK: x.marketValueK })
    const n0 = lastNeg(w)
    step(s, n0, 25)
    assert.deepEqual([n0.status, n0.stage, n0.turn], ['open', 'terms', 'buyer'])
    const feeK = n0.fee!.agreedK!
    ok(s, { type: 'accept', negotiationId: n0.id })
    assert.equal(n0.status, 'completed')
    const p0 = pendingOf(w, x.id)
    assert.ok(p0)
    assert.deepEqual([p0.buyerId, p0.sellerId, p0.feeK, p0.window, p0.season, p0.agreedMatchday], [user, seller, feeK, 'summer', 2, 25])
    settle(s)
    toSummary(s)
    toNextSummer(s)
    assert.equal(squad(w, user).length, MAX)
    const n = negs(w).find((y) => y.cloneId === x.id)
    assert.ok(n, 'the pending purchase is an open deal waiting for a place')
    assert.deepEqual([n.kind, n.status, n.buyerId, n.sellerId, waitingOf(n)?.place], ['purchase', 'open', user, seller, 1])
    assert.equal(n.fee?.agreedK, feeK)
    assert.equal(w.clones[x.id].clubId, seller, 'the clone stays at the seller')
    assert.equal(pendingOf(w, x.id), undefined)
    assert.equal(committedK(w, user), feeK, 'the fee counts in committedK')
    const budget = w.clubs[user].finance.budgetK, feesOut = w.clubs[user].finance.season.feesOutK
    w.phase = { kind: 'summer-window', day: WM91.summer }
    ok(s, { type: 'advance-window-day' })
    assert.deepEqual([n.status, n.end], ['closed', 'squad-full'])
    assert.equal(w.clones[x.id].clubId, seller, 'the clone stays at the seller')
    assert.deepEqual([w.clubs[user].finance.budgetK, w.clubs[user].finance.season.feesOutK], [budget, feesOut], 'no fee is paid')
  }
}

/**
 * NEG-072 (WM-41, WM-99): an AI buyer at 32 with two pre-contracts keeps them through the rollover; upkeep counts the pending
 * signings in its arriving, releases two clones for them, and the summer opening brings both in with the buyer at 32.
 */
export function neg072(): void {
  const s = career('g302-072'), w = s.world, user = w.userClubId!
  const k = aiClubs(w)[0]
  assert.ok(k !== user)
  fill(w, k, MAX)
  keepAt(s, k)
  const x1 = expiringClone(w, [], k)
  const x2 = expiringClone(w, [x1.id], k)
  const wage1 = 120, years1 = 3, wage2 = 130, years2 = 2
  ;(w.pendingTransfers ??= []).push(
    { cloneId: x1.id, buyerId: k, sellerId: x1.clubId!, feeK: 0, wageK: wage1, years: years1, agreedSeason: w.season, agreedMatchday: WM91.winterAfterMatchday, window: 'summer', season: w.season + 1, bidders: 1, preContract: true },
    { cloneId: x2.id, buyerId: k, sellerId: x2.clubId!, feeK: 0, wageK: wage2, years: years2, agreedSeason: w.season, agreedMatchday: WM91.winterAfterMatchday, window: 'summer', season: w.season + 1, bidders: 1, preContract: true },
  )
  settle(s)
  toSummary(s)
  toNextSummer(s)
  assert.deepEqual([w.season, w.phase], [2, { kind: 'summer-window', day: 1 }])
  assert.equal(w.clones[x1.id].clubId, k)
  assert.equal(w.clones[x2.id].clubId, k)
  assert.deepEqual(w.clones[x1.id].contract, { wageK: wage1, untilSeason: 2 + years1 - 1, academy: false })
  assert.deepEqual(w.clones[x2.id].contract, { wageK: wage2, untilSeason: 2 + years2 - 1, academy: false })
  assert.equal(squad(w, k).length, MAX)
  const releases = (w.news ?? []).filter((i) => i.kind === 'release' && i.fromClubId === k && i.season === 2 && i.window === 'rollover')
  assert.equal(releases.length, 2, 'upkeep released two clones for the two arriving pre-contracts')
  for (const club of aiClubs(w)) {
    const count = squad(w, club).length + pendingArrivals(w, club).length + loansOut(w, club).length
    assert.ok(count <= MAX, `AI club ${club} holds ${count} clones`)
  }
}
