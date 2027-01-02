// Loan choice rows (WM-271, WM-273, DEC-159): the user's club as owner keeps each agreed loan open (`loan.agreed`) and the clone
// answers them together before the next window day's step or as the deadline day closes; an AI owner answers its requests together
// and the clone joins the highest score; validation, views, codec and commands hold the agreed share. Run by loan-choice.test.ts and
// by specs/adapters/loan-choice.ts.
import assert from 'node:assert/strict'

import * as engine from '../src/index.ts'
import type {
  Clone, CloneId, ClubId, Command, EngineEvent, LoanShare, MarketDay, MatchResult, Negotiation, Session, World,
} from '../src/index.ts'
import { toNextSummer } from './helpers.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const {
  WM39, WM41, WM91, WM97, WM272, WM273, ageOf, aiOpen, aiOpenFor, aiPreContractFor, applyCommand, assertViewShape, buildDerived, buildPackIndex, committedK, createCareer, decodeWorld, demand, encodeWorld, enterSummary,
  inTalks, lendClone, loanCounter, loanScore, loansOut, managersOf, marketDay, matchdayTalks, newScan, onLoanList, openLoan, openNegotiation, ownerYes, pendingArrivals, pendingDecisions, pendingOf, preContractCrowd, preContractPick,
  preContractTime, preContractable, releaseKeepsSquad, retireProbability, runQuery, schedule, seasonTaste, stepNegotiation, stream, validateWorld, wageBillK, worldHash,
} = engine

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const RICH = 5_000_000

function ok(s: Session, cmd: unknown): EngineEvent[] {
  const r = applyCommand(s, cmd as Command)
  assert.ok(r.ok, `${(cmd as { type?: string }).type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
function refused(s: Session, cmd: unknown, code: string): void {
  const before = [worldHash(s.world), s.journal.length, s.version]
  const r = applyCommand(s, cmd as Command)
  assert.ok(!r.ok, `accepted: ${JSON.stringify(cmd)}`)
  assert.equal(r.rejection.code, code, JSON.stringify(r.rejection))
  assert.deepEqual([worldHash(s.world), s.journal.length, s.version], before, `${JSON.stringify(cmd)} changed the session`)
}
const eligible = (w: World, c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
const ais = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const rich = (w: World, ks: readonly ClubId[]) => {
  for (const k of ks) Object.assign(w.clubs[k].finance, { budgetK: RICH, expectedRevenueK: RICH })
}
const room = (w: World, k: ClubId): number => WM41.max - (Object.values(w.clones).filter((x) => x.clubId === k && eligible(w, x)).length
  + pendingArrivals(w, k).length + loansOut(w, k).length)
const openOf = (w: World, id: CloneId) => (w.market?.negotiations ?? []).filter((n) => n.status === 'open' && n.cloneId === id)
const faults = (w: World) => validateWorld(encodeWorld(w)).filter((x) => x.code !== 'ledger')
const clubEligible = (w: World, c: Clone) => c.clubId !== null && c.contract !== null && !c.contract.academy && c.contract.untilSeason >= w.season && eligible(w, c)
const dayOf = (s: Session): MarketDay => marketDay(s.world, s.derived, s.harness?.userAi ?? false, managersOf(s.world, s.pack))

/** Answers every decision but the replies to the negotiations in `keep`: walks away from a reply, the auto lineup, the emergency signing. */
function settle(s: Session, keep: ReadonlySet<number> = new Set()): void {
  for (;;) {
    const d = pendingDecisions(s).find((x) => !(x.kind === 'negotiation-reply' && keep.has(x.negotiationId)))
    if (!d) return
    if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else if (d.kind === 'lineup-invalid') ok(s, { type: 'auto-pick-lineup', rotation: false })
    else if (d.kind === 'squad-short') ok(s, { type: 'auto-sign-emergency' })
    else assert.fail(`unexpected decision ${d.kind}`)
  }
}
function step(s: Session, keep: ReadonlySet<number> = new Set()): EngineEvent[] {
  settle(s, keep)
  return ok(s, { type: s.world.phase.kind === 'matchday' ? 'play-matchday' : 'advance-window-day' })
}
function copy(w: World): Session {
  const x = structuredClone(w)
  return { pack, world: x, derived: buildDerived(x), journal: [], version: 0, boardKeepsUser: true }
}
const isAt = (w: World, at: World['phase']) => JSON.stringify(w.phase) === JSON.stringify(at)
const worlds = new Map<string, World>()
/** The career on `seed` at phase `at` of season 1, every reply walked away from on the way; a fresh copy each call. */
function career(seed: string, at: World['phase']): Session {
  const key = `${seed}:${JSON.stringify(at)}`
  if (!worlds.has(key)) {
    const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
    assert.ok(!('error' in s))
    ok(s, { type: 'auto-complete-draft' })
    while (!isAt(s.world, at)) {
      assert.equal(s.world.season, 1, `${JSON.stringify(at)} not reached in season 1`)
      step(s)
    }
    worlds.set(key, s.world)
  }
  return copy(worlds.get(key)!)
}

/** The season's league results set at once (the lower id wins), the season's summary entered: the last point of the season. */
function toSummary(s: Session): void {
  const w = s.world
  w.divisions.forEach((v, d) => {
    const place = new Map([...v.clubIds].sort((a, b) => a - b).map((k, i) => [k, i]))
    const st = w.seasonState.divisions[d]
    st.results = schedule(st.positions).map((f): MatchResult => ({
      fixture: f.index, homeGoals: place.get(f.homeId)! < place.get(f.awayId)! ? 1 : 0, awayGoals: place.get(f.homeId)! < place.get(f.awayId)! ? 0 : 1, scorers: [], goalMinutes: [], injuries: [], ratings: { home: [], away: [] },
      lineups: { home: { formation: '4-4-2', starters: [] }, away: { formation: '4-4-2', starters: [] } }, substitutions: [], cards: [], added: [0, 0], shootout: false,
    }))
  })
  w.phase = { kind: 'season-end', stage: { name: 'summary' } }
  enterSummary(s)
}

/** Bars every AI club not already in pre-contract talks with `cloneId` from opening one in this test world. */
function barAiPreContracts(w: World, cloneId: CloneId): void {
  const market = (w.market ??= { negotiations: [], nextNegotiationId: 1 })
  for (const k of ais(w)) {
    if (market.negotiations.some((n) => n.kind === 'pre-contract' && n.buyerId === k && n.cloneId === cloneId)) continue
    market.negotiations.push({
      id: market.nextNegotiationId++, kind: 'pre-contract', buyerId: k, sellerId: null, cloneId, openedDay: 1, status: 'closed', end: 'deadline',
      stage: 'terms', turn: 'clone', fee: null, terms: null, hidden: { reservationK: null, reservationWageK: null, limitK: null, need: null },
    })
  }
}

/** Bars `c`'s club from renewing him in this window, as barAiPreContracts bars pre-contracts. */
function barRenewal(w: World, c: Clone): void {
  const market = (w.market ??= { negotiations: [], nextNegotiationId: 1 })
  if (market.negotiations.some((n) => n.kind === 'renewal' && n.buyerId === c.clubId && n.cloneId === c.id)) return
  market.negotiations.push({
    id: market.nextNegotiationId++, kind: 'renewal', buyerId: c.clubId!, sellerId: null, cloneId: c.id, openedDay: 1, status: 'closed', end: 'deadline',
    stage: 'terms', turn: 'clone', fee: null, terms: null, hidden: { reservationK: null, reservationWageK: null, limitK: null, need: null },
  })
}

/**
 * The first eligible clone of `k` who may be lent, with `extra`: not in talks, joined before this season, and lending him keeps the
 * club's squad.
 */
function lendable(w: World, k: ClubId, extra: (c: Clone) => boolean = () => true): Clone {
  const c = Object.values(w.clones).filter((x) => x.clubId === k && clubEligible(w, x) && x.joinedSeason !== 1 && !x.loan && !inTalks(w, x.id)
    && releaseKeepsSquad(w, x) && extra(x)).sort((a, b) => a.id - b.id)[0]
  assert.ok(c, `club ${k}: a clone to lend`)
  return c
}

/** Sets the harness's taste for loan `n` of clone `c` so that each buyer's WM-273 score equals `target` (the `talks` argument). */
function forceScores(s: Session, c: Clone, target: Record<ClubId, number>): void {
  s.harness = {
    ...s.harness,
    taste: (n) => {
      if (n.kind !== 'loan' || n.cloneId !== c.id) return undefined
      const want = target[n.buyerId]
      if (want === undefined) return undefined
      const w = s.world, d = buildDerived(w), day = dayOf(s), listed = onLoanList(w, day, c)
      const base = loanScore(w, d, day, n.buyerId, c, seasonTaste(w, c.id), 0, listed).score
      return (want - base) / WM97.tasteTalks
    },
  }
}

/** The user's loan-listed clone with the given AI clubs' loan offers of `share` each, all cleared of older talks. */
function userOwner(seed: string, at: World['phase'], offers: readonly [ClubId, LoanShare][], richClubs = true): { s: Session; id: CloneId; ns: Negotiation[] } {
  const s = career(seed, at), w = s.world, user = w.userClubId!
  if (richClubs) rich(w, [user, ...ais(w)])
  s.world.market!.negotiations = []
  const id = lendable(w, user, (c) => !(dayOf(s).lineup(user)?.starters ?? []).includes(c.id)).id
  ok(s, { type: 'set-loan-listed', cloneId: id, listed: true })
  const ns: Negotiation[] = []
  for (const [k, share] of offers) {
    openLoan(s, k, id, share, { kind: 'loan', starterId: null })
    ns.push(openOf(w, id).find((n) => n.buyerId === k)!)
  }
  return { s, id, ns }
}

/**
 * LOAN-043 (WM-271, WM-273, DEC-159): the user's club as owner agrees several loans for one clone; each stays open on the clone's
 * turn with `loan.agreed` and the clone still at the user; on the next window day he joins the one he scores highest, a loan under
 * WM-273's bar ends refused with a fell-through item, and the rest end lent with none.
 */
export function loan043(): void {
  const base = career('g430', { kind: 'summer-window', day: 2 })
  const [winner, other, refusedClub] = ais(base.world).filter((k) => room(base.world, k) >= 1).slice(0, 3)
  assert.ok(winner !== undefined && other !== undefined && refusedClub !== undefined, 'three AI clubs with room')
  const { s, id, ns } = userOwner('g430', { kind: 'summer-window', day: 2 }, [[refusedClub, 25], [other, 50], [winner, 75]])
  const [r, o, w] = ns
  forceScores(s, s.world.clones[id], { [refusedClub]: -10, [other]: 5, [winner]: 10 })
  for (const n of ns) ok(s, { type: 'accept', negotiationId: n.id })
  assert.deepEqual(ns.map((n) => [n.status, n.turn, n.loan?.agreed, n.waiting]), [['open', 'clone', 25, undefined], ['open', 'clone', 50, undefined], ['open', 'clone', 75, undefined]])
  assert.equal(s.world.clones[id].clubId, s.world.userClubId, 'the clone stays at the user while he answers')
  const view = runQuery(s, { type: 'negotiations' })
  assert.ok(view.kind === 'negotiations')
  assertViewShape(view)
  assert.deepEqual(view.items.filter((n) => n.cloneId === id).map((n) => n.loan?.agreed), [25, 50, 75])

  step(s)
  assert.deepEqual([r.status, r.end, r.refusal], ['closed', 'refused', 'stay'])
  assert.deepEqual([o.status, o.end], ['closed', 'lent'])
  assert.deepEqual([w.status, w.loan?.agreed, s.world.clones[id].clubId, s.world.clones[id].loan?.share], ['completed', undefined, winner, 75])
  const fell = (s.world.news ?? []).filter((x) => x.kind === 'fell-through' && x.cloneId === id)
  assert.deepEqual(fell.map((x) => [x.toClubId, x.end, x.refusal, x.share]), [[refusedClub, 'refused', 'stay', 25]])
  assert.deepEqual(openOf(s.world, id), [])
  assert.deepEqual(faults(s.world), [])
}

/**
 * LOAN-044 (WM-271, WM-273, DEC-159): on the deadline day the user's club's acceptances stay open with `loan.agreed` (no answer at
 * once); as the deadline day closes the clone answers them together, joins the highest above the bar, refuses one under it with a
 * fell-through item and leaves the rest lent, and the window closes with no open talk.
 */
export function loan044(): void {
  const base = career('g440', { kind: 'summer-window', day: WM91.summer })
  const [winner, loser] = ais(base.world).filter((k) => room(base.world, k) >= 1).slice(0, 2)
  assert.ok(winner !== undefined && loser !== undefined, 'two AI clubs with room')
  const { s, id, ns } = userOwner('g440', { kind: 'summer-window', day: WM91.summer }, [[loser, 25], [winner, 50]])
  const [l, w] = ns
  forceScores(s, s.world.clones[id], { [loser]: -10, [winner]: 10 })
  for (const n of ns) ok(s, { type: 'accept', negotiationId: n.id })
  assert.deepEqual(ns.map((n) => [n.status, n.turn, n.loan?.agreed]), [['open', 'clone', 25], ['open', 'clone', 50]])
  assert.equal(s.world.clones[id].clubId, s.world.userClubId, 'no answer at once on the deadline day')
  assert.deepEqual((s.world.news ?? []).filter((x) => x.kind === 'loan' && x.cloneId === id), [])

  step(s)
  assert.equal(s.world.phase.kind, 'matchday', 'the deadline day closes the window')
  assert.deepEqual([w.status, w.loan?.agreed, s.world.clones[id].clubId, s.world.clones[id].loan?.share], ['completed', undefined, winner, 50])
  assert.deepEqual([l.status, l.end, l.refusal], ['closed', 'refused', 'stay'])
  const fell = (s.world.news ?? []).filter((x) => x.kind === 'fell-through' && x.cloneId === id)
  assert.deepEqual(fell.map((x) => [x.toClubId, x.end, x.refusal, x.share]), [[loser, 'refused', 'stay', 25]])
  assert.deepEqual(openOf(s.world, id), [])
  assert.deepEqual(faults(s.world), [])
}

/**
 * LOAN-045 (WM-271, WM-273, DEC-159): an AI owner answers every loan request waiting for one clone together, each by its own draw:
 * an accepted offer and a counter the borrower takes are answered together and the clone joins the higher score; a counter the
 * borrower cannot fit walks away and the accepted offer completes; of two equal scores the earlier talk wins; an agreed loan under
 * WM-273's bar is refused and the other completes.
 */
export function loan045(): void {
  const seed = 'g450', at: World['phase'] = { kind: 'summer-window', day: 2 }
  const base = career(seed, at), w0 = base.world, user = w0.userClubId!
  rich(w0, [user, ...ais(w0)])
  const day0 = dayOf(base)
  const [A, B] = ais(w0).filter((k) => room(w0, k) >= 1)
  assert.ok(A !== undefined && B !== undefined, 'two AI borrowers with room')
  const owner = ais(w0).find((k) => k !== A && k !== B && Object.values(w0.clones).some((c) => c.clubId === k && clubEligible(w0, c) && c.joinedSeason !== 1
    && !c.loan && !inTalks(w0, c.id) && releaseKeepsSquad(w0, c) && day0.loanList(k).has(c.id)))
  assert.ok(owner !== undefined, 'an AI owner with a listed clone')
  const x = Object.values(w0.clones).filter((c) => c.clubId === owner && clubEligible(w0, c) && c.joinedSeason !== 1 && !c.loan && !inTalks(w0, c.id)
    && releaseKeepsSquad(w0, c) && day0.loanList(owner).has(c.id)).sort((a, b) => a.id - b.id)[0]

  const setup = () => {
    const s = copy(w0)
    s.world.market!.negotiations = []
    openLoan(s, A, x.id, 50, { kind: 'loan', starterId: null })
    openLoan(s, B, x.id, 50, { kind: 'loan', starterId: null })
    const [a, b] = openOf(s.world, x.id)
    s.harness = {
      ...s.harness,
      answerU: (n) => {
        if (n.kind !== 'loan' || n.cloneId !== x.id) return undefined
        if (n.buyerId === A) return 0
        const w = s.world, day = dayOf(s), listed = onLoanList(w, day, x)
        const p = ownerYes(w, day, x, 50, listed)
        return p + (1 - p) * 0.5   // above the end bar: a counter
      },
    }
    const d = dayOf(s), listed = onLoanList(s.world, d, x)
    return { s, a, b, listed, d }
  }

  // A accepted at 50; B countered and the borrower takes the counter; the clone joins the higher score
  const c1 = setup()
  const counter = loanCounter(c1.s.world, c1.d, x, 50, c1.listed)
  assert.ok(counter !== null && counter > 50, 'the owner counters B above 50')
  forceScores(c1.s, x, { [A]: 10, [B]: 20 })
  step(c1.s)
  assert.deepEqual([c1.a.status, c1.a.end, c1.b.status, c1.b.loan?.counter, c1.s.world.clones[x.id].clubId, c1.s.world.clones[x.id].loan?.share],
    ['closed', 'lent', 'completed', counter, B, counter])
  assert.deepEqual(openOf(c1.s.world, x.id), [])
  assert.deepEqual(faults(c1.s.world), [])

  // B's borrower cannot fit the counter and walks away; A's accepted offer completes
  const c2 = setup()
  c2.s.world.clubs[B].finance.budgetK = -1
  forceScores(c2.s, x, { [A]: 10, [B]: 20 })
  step(c2.s)
  assert.deepEqual([c2.a.status, c2.b.status, c2.b.end, c2.s.world.clones[x.id].clubId, c2.s.world.clones[x.id].loan?.share], ['completed', 'closed', 'walked-away', A, 50])
  assert.deepEqual(faults(c2.s.world), [])

  // two equal scores: the earlier talk (A, the lower id) wins
  const c3 = setup()
  c3.s.harness = { ...c3.s.harness, answerU: () => 0 }
  forceScores(c3.s, x, { [A]: 10, [B]: 10 })
  step(c3.s)
  assert.ok(c3.a.id < c3.b.id, 'A opened first')
  assert.deepEqual([c3.a.status, c3.b.status, c3.b.end, c3.s.world.clones[x.id].clubId, c3.s.world.clones[x.id].loan?.share], ['completed', 'closed', 'lent', A, 50])
  assert.deepEqual(faults(c3.s.world), [])

  // a loan agreed under WM-273's bar is refused and the other completes
  const c4 = setup()
  c4.s.harness = { ...c4.s.harness, answerU: () => 0 }
  forceScores(c4.s, x, { [A]: -10, [B]: 10 })
  step(c4.s)
  assert.deepEqual([c4.a.status, c4.a.end, c4.a.refusal, c4.b.status, c4.s.world.clones[x.id].clubId], ['closed', 'refused', 'stay', 'completed', B])
  assert.deepEqual((c4.s.world.news ?? []).filter((n) => n.kind === 'fell-through' && n.cloneId === x.id), [], 'an AI owner ends no fell-through item')
  assert.deepEqual(faults(c4.s.world), [])
}

/**
 * LOAN-046 (WM-271, DEC-159): `loan.agreed` passes the codec, the validation rule (a loan agreed on the wrong turn or a clone's
 * turn with neither waiting nor an agreed share), the negotiation view's shape and value, and the commands (the owner cannot
 * accept or counter on the clone's turn; the owner may walk away, closing it rejected and clearing the agreed share).
 */
export function loan046(): void {
  const base = career('g460', { kind: 'summer-window', day: 2 })
  const [A] = ais(base.world).filter((k) => room(base.world, k) >= 1)
  assert.ok(A !== undefined, 'an AI club with room')
  const { s, id, ns } = userOwner('g460', { kind: 'summer-window', day: 2 }, [[A, 50]], false)
  const n = ns[0]
  const events = ok(s, { type: 'accept', negotiationId: n.id })
  assert.ok(events.some((e) => e.type === 'negotiation-updated' && e.negotiationId === n.id && e.status === 'agreed-loan'), 'the agreed-loan event')
  assert.deepEqual([n.status, n.turn, n.loan?.agreed, n.waiting], ['open', 'clone', 50, undefined])
  assert.equal(s.world.clones[id].clubId, s.world.userClubId)

  const view = runQuery(s, { type: 'negotiations' })
  assert.ok(view.kind === 'negotiations')
  assertViewShape(view)
  assert.deepEqual(view.items.find((x) => x.negotiationId === n.id)?.loan, { round: 1, offer: 50, counter: null, agreed: 50 })

  assert.deepEqual(faults(s.world), [])
  const decoded = decodeWorld(encodeWorld(s.world))
  assert.ok('world' in decoded, JSON.stringify('errors' in decoded ? decoded.errors : []))
  const round = decoded.world
  assert.equal(round.market?.negotiations.find((x) => x.id === n.id)?.loan?.agreed, 50)
  assert.deepEqual(faults(round), [])

  const wrongTurn = copy(s.world).world
  wrongTurn.market!.negotiations.find((x) => x.id === n.id)!.turn = 'seller'
  assert.ok(faults(wrongTurn).some((e) => e.code === 'negotiation' && e.path.endsWith('.loan')), 'agreed on the seller turn')
  const offGrid = copy(s.world).world
  ;(offGrid.market!.negotiations.find((x) => x.id === n.id)!.loan as { agreed?: number }).agreed = 33
  assert.ok(faults(offGrid).some((e) => e.code === 'shape' && e.path.includes('.loan')), 'agreed off the share grid')
  const bare = copy(s.world).world
  delete bare.market!.negotiations.find((x) => x.id === n.id)!.loan!.agreed
  assert.ok(faults(bare).some((e) => e.code === 'negotiation' && e.path.endsWith('.loan')), 'clone turn with no waiting and no agreed share')

  refused(s, { type: 'accept', negotiationId: n.id }, 'not-your-turn')
  refused(s, { type: 'counter', negotiationId: n.id, loanShare: 75 }, 'not-your-turn')
  ok(s, { type: 'walk-away', negotiationId: n.id })
  assert.deepEqual([n.status, n.end, n.loan?.agreed], ['closed', 'rejected', undefined])
  assert.deepEqual(faults(s.world), [])
}

/**
 * LOAN-047 (WM-92, WM-245, WM-270): a third club buys a clone on loan from his owner. The purchase opens with the owner as
 * seller and lentTo the borrower, marked nextSeason and not loaned; agreed it is a pending transfer for next summer with the
 * owner as seller, the clone stays at his borrower with his loan, shirt and wage split unchanged and the fee committed; at
 * next summer the loan returns him to his owner, the purchase moves him to the third club and the fee moves from the buyer to
 * the owner, nothing to the borrower.
 */
export function loan047(): void {
  const s = career('g470', { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
  rich(w, [user, ...ais(w)])
  w.market = { negotiations: [], nextNegotiationId: 1 }
  w.pendingTransfers = []
  let found: { A: ClubId; B: ClubId; x: Clone } | null = null
  for (const A of ais(w)) {
    const x = Object.values(w.clones).filter((c) => c.clubId === A && eligible(w, c) && c.contract !== null && !c.contract.academy
      && c.contract.untilSeason >= w.season + 2 && ageOf(c, w.season) <= 28 && c.marketValueK <= 1_000_000
      && !inTalks(w, c.id) && !pendingOf(w, c.id) && releaseKeepsSquad(w, c) && c.joinedSeason !== w.season)
      .sort((a, b) => a.id - b.id)[0]
    if (!x) continue
    const B = ais(w).find((k) => k !== A && room(w, k) >= 1)
    if (B === undefined) continue
    found = { A, B, x }
    break
  }
  assert.ok(found, 'an AI owner clone to lend and an AI borrower with room')
  const { A, B, x } = found, xId = x.id, feeK = x.marketValueK
  lendClone(w, w.clones[xId], B, 50)
  s.derived = buildDerived(w)
  assert.deepEqual([w.clones[xId].clubId, w.clones[xId].loan?.ownerId], [B, A])

  ok(s, { type: 'open-negotiation', cloneId: xId, feeK })
  const n = w.market!.negotiations.at(-1)!
  assert.deepEqual([n.kind, n.buyerId, n.sellerId, n.cloneId], ['purchase', user, A, xId])
  const view = runQuery(s, { type: 'negotiations' })
  assert.ok(view.kind === 'negotiations')
  assertViewShape(view)
  const item = view.items.find((i) => i.negotiationId === n.id)
  assert.ok(item, 'the purchase is listed among the user\'s negotiations')
  assert.deepEqual([item.side, item.nextSeason, item.loaned, item.lentTo, item.sellerId], ['buyer', true, false, B, A])

  n.hidden.reservationK = 1
  s.harness = { ...s.harness, taste: (m) => (m.id === n.id ? 10 : undefined) }
  stepNegotiation(s, n, false, 2, marketDay(w, s.derived))
  assert.deepEqual([n.stage, n.turn, n.fee?.agreedK], ['terms', 'buyer', feeK])
  const wageK = n.terms!.askWageK, years = n.terms!.offerYears ?? n.terms!.demandYears
  n.hidden.score = 0
  const bills = { user: wageBillK(w, user), owner: wageBillK(w, A), borrower: wageBillK(w, B) }
  const before = { budgetK: w.clubs[user].finance.budgetK, clubId: w.clones[xId].clubId, loan: structuredClone(w.clones[xId].loan), shirt: w.clones[xId].shirt }
  const events = ok(s, { type: 'accept', negotiationId: n.id })
  assert.equal(n.status, 'completed')
  const p = pendingOf(w, xId)
  assert.ok(p, 'a pending transfer for the loaned clone')
  assert.deepEqual([p.buyerId, p.sellerId, p.feeK, p.wageK, p.years, p.nextSeason, p.window, p.season, p.agreedSeason, p.agreedMatchday, p.bidders],
    [user, A, feeK, wageK, years, true, 'summer', 2, 1, 0, 1])
  assert.equal(committedK(w, user), feeK)
  assert.equal(w.clubs[user].finance.budgetK, before.budgetK, 'the budget is unchanged by the accept')
  assert.equal(w.clones[xId].clubId, B, 'he stays at his borrower')
  assert.deepEqual(w.clones[xId].loan, before.loan, 'the loan is unchanged')
  assert.equal(w.clones[xId].shirt, before.shirt, 'his shirt is unchanged')
  assert.equal(wageBillK(w, user), bills.user, 'the buyer\'s wage bill is unchanged')
  assert.equal(wageBillK(w, A), bills.owner, 'the owner\'s wage bill is unchanged')
  assert.equal(wageBillK(w, B), bills.borrower, 'the borrower\'s wage bill is unchanged')
  const pre = events.flatMap((e) => (e.type === 'transfer-news' ? [e.item] : [])).filter((i) => i.cloneId === xId)
  assert.deepEqual(pre.map((i) => [i.kind, i.fromClubId, i.toClubId, i.feeK, i.nextSeason]), [['pre-agreement', A, user, feeK, true]])

  w.pendingTransfers = (w.pendingTransfers ?? []).filter((t) => t.cloneId === xId)
  delete w.market
  toSummary(s)
  toNextSummer(s)
  assert.deepEqual([w.season, w.phase], [2, { kind: 'summer-window', day: 1 }])
  const x2 = w.clones[xId]
  assert.equal(x2.clubId, user, 'the purchase moves him to the third club')
  assert.equal(x2.loan, undefined)
  assert.equal(x2.joinedSeason, 2)
  assert.equal(pendingOf(w, xId), undefined, 'no pending transfer is left for x')
  assert.deepEqual(x2.contract, { wageK, untilSeason: 2 + years - 1, academy: false })
  const card = runQuery(s, { type: 'clone', cloneId: xId })
  assert.ok(card.kind === 'clone-card')
  assertViewShape(card)
  assert.equal(card.loan, null)
  assert.deepEqual(card.transfers, [
    { season: 2, window: 'rollover', day: 0, fromClubId: B, toClubId: A, feeK: 0, loan: 'return' },
    { season: 2, window: 'summer', day: 1, fromClubId: A, toClubId: user, feeK },
  ])
  assert.equal(w.clubs[user].finance.season.feesOutK, feeK, 'the fee is paid by the buyer')
  assert.equal(w.clubs[A].finance.season.feesInK, feeK, 'the fee is paid to the owner')
  assert.equal(w.clubs[B].finance.season.feesInK, 0, 'the borrower receives nothing')
  assert.equal(w.clubs[B].finance.season.feesOutK, 0, 'the borrower pays nothing')
  assert.deepEqual(faults(w), [])
}

/**
 * LOAN-048 (WM-92, WM-270): a third club and the borrower both hold purchase talks for a loaned clone; both have the owner
 * as seller; the third club completes and the borrower's talk ends outbid; the pending transfer counts two bidders and the
 * clone stays at the borrower with his loan.
 */
export function loan048(): void {
  const s = career('g480', { kind: 'summer-window', day: 2 }), w = s.world, user = w.userClubId!
  rich(w, [user, ...ais(w)])
  w.market = { negotiations: [], nextNegotiationId: 1 }
  w.pendingTransfers = []
  let found: { A: ClubId; B: ClubId; x: Clone } | null = null
  for (const A of ais(w)) {
    const x = Object.values(w.clones).filter((c) => c.clubId === A && eligible(w, c) && c.contract !== null && !c.contract.academy
      && c.contract.untilSeason >= w.season + 2 && ageOf(c, w.season) <= 28 && c.marketValueK <= 1_000_000
      && !inTalks(w, c.id) && !pendingOf(w, c.id) && releaseKeepsSquad(w, c) && c.joinedSeason !== w.season)
      .sort((a, b) => a.id - b.id)[0]
    if (!x) continue
    const B = ais(w).find((k) => k !== A && room(w, k) >= 1)
    if (B === undefined) continue
    found = { A, B, x }
    break
  }
  assert.ok(found, 'an AI owner clone to lend and an AI borrower with room')
  const { A, B, x } = found, xId = x.id, feeK = x.marketValueK
  lendClone(w, w.clones[xId], B, 50)
  s.derived = buildDerived(w)
  ok(s, { type: 'open-negotiation', cloneId: xId, feeK })
  const userTalk = w.market!.negotiations.at(-1)!
  userTalk.hidden.reservationK = 1
  s.harness = { ...s.harness, taste: (m) => (m.id === userTalk.id ? 10 : undefined) }
  stepNegotiation(s, userTalk, false, 2, marketDay(w, s.derived))
  assert.deepEqual([userTalk.stage, userTalk.turn, userTalk.fee?.agreedK], ['terms', 'buyer', feeK])
  openNegotiation(s, B, xId, { feeK: feeK + 1000 }, { limitK: 10 * feeK, need: { kind: 'bench', cloneId: xId } })
  const borrowerTalk = w.market!.negotiations.at(-1)!
  assert.deepEqual([userTalk.kind, userTalk.buyerId, userTalk.sellerId, userTalk.status], ['purchase', user, A, 'open'])
  assert.deepEqual([borrowerTalk.kind, borrowerTalk.buyerId, borrowerTalk.sellerId, borrowerTalk.status], ['purchase', B, A, 'open'])
  assert.equal(w.market!.negotiations.filter((n) => n.kind === 'purchase' && n.cloneId === xId && n.status === 'open').length, 2, 'two purchase talks')

  userTalk.hidden.score = 0
  ok(s, { type: 'accept', negotiationId: userTalk.id })
  assert.deepEqual([userTalk.status, borrowerTalk.status, borrowerTalk.end], ['completed', 'closed', 'outbid'])
  const p = pendingOf(w, xId)
  assert.ok(p, 'a pending transfer for the loaned clone')
  assert.deepEqual([p.buyerId, p.sellerId, p.feeK, p.bidders, p.nextSeason], [user, A, feeK, 2, true])
  assert.equal(w.clones[xId].clubId, B, 'he stays at his borrower')
  assert.equal(w.clones[xId].loan?.ownerId, A)
  assert.deepEqual(faults(w), [])
}

/**
 * LOAN-049 (WM-92, WM-253, WM-270): an expiring clone on loan signs a pre-contract with a third club or with his borrower.
 * The card offers the pre-contract with no block; agreed, it is a pending transfer with his owner as seller, and the loaned
 * clone stays at his borrower until the rollover, when the loan returns him to his owner and the pre-contract signs him to
 * the buyer at no fee.
 */
export function loan049(): void {
  const base = career('g490', { kind: 'winter-window', day: 1 }), w0 = base.world, user = w0.userClubId!
  rich(w0, [user, ...ais(w0)])
  w0.market = { negotiations: [], nextNegotiationId: 1 }
  w0.pendingTransfers = []
  const x0 = Object.values(w0.clones).filter((c) => c.clubId !== null && c.clubId !== user && eligible(w0, c) && c.contract !== null
    && !c.contract.academy && c.contract.untilSeason === w0.season && !inTalks(w0, c.id)
    && stream(w0.seed, 'retire', w0.season, c.id).next() >= retireProbability(ageOf(c, w0.season + 1), c.role, c.longevityShift))
    .sort((a, b) => a.id - b.id)[0]
  assert.ok(x0, 'an expiring AI clone who stays on')
  const owner = x0.clubId!
  const aiBorrower = ais(w0).find((k) => k !== owner && room(w0, k) >= 1)
  assert.ok(aiBorrower !== undefined, 'an AI borrower with room')
  assert.ok(room(w0, user) >= 1, 'the user has room for the loanee')

  const run = (borrowerId: ClubId, label: string) => {
    const s = copy(w0), w = s.world, x = w.clones[x0.id]
    barRenewal(w, x)
    lendClone(w, x, borrowerId, 50)
    s.derived = buildDerived(w)
    assert.deepEqual([x.clubId, x.loan?.ownerId], [borrowerId, owner])
    const card = runQuery(s, { type: 'clone', cloneId: x0.id })
    assert.ok(card.kind === 'clone-card')
    assertViewShape(card)
    assert.equal(card.preContractBlock, null, `${label}: no pre-contract block`)
    assert.ok(card.preContract, `${label}: the card offers the pre-contract`)
    const dem = demand(w, s.derived, x0.id), wageK = 2 * dem.wageK, years = dem.years
    ok(s, { type: 'open-negotiation', cloneId: x0.id, wageK, years, preContract: true })
    const n = w.market!.negotiations.at(-1)!
    assert.deepEqual([n.kind, n.buyerId, n.sellerId, n.cloneId, n.status], ['pre-contract', user, null, x0.id, 'open'], `${label}: the pre-contract opens`)
    barAiPreContracts(w, x0.id)
    n.hidden.score = 0
    delete n.refusal
    n.hidden.reservationWageK = 1
    step(s, new Set([n.id]))
    assert.equal(n.status, 'open', `${label}: the pre-contract waits two days before the clone answers`)
    step(s, new Set([n.id]))
    assert.equal(n.status, 'completed', `${label}: the pre-contract completes`)
    const p = pendingOf(w, x0.id)
    assert.ok(p, `${label}: a pending transfer`)
    assert.deepEqual([p.buyerId, p.sellerId, p.feeK, p.wageK, p.years, p.preContract, p.window, p.season, p.agreedMatchday],
      [user, owner, 0, wageK, years, true, 'summer', 2, 19], `${label}: the pending pre-contract`)
    assert.equal(w.clones[x0.id].clubId, borrowerId, `${label}: the loaned clone stays at his borrower`)

    w.pendingTransfers = (w.pendingTransfers ?? []).filter((t) => t.cloneId === x0.id)
    delete w.market
    toSummary(s)
    toNextSummer(s)
    assert.deepEqual([w.season, w.phase], [2, { kind: 'summer-window', day: 1 }], `${label}: summer day 1 of season 2`)
    const x2 = w.clones[x0.id]
    assert.equal(x2.clubId, user, `${label}: the pre-contract signs him to the buyer`)
    assert.equal(x2.loan, undefined)
    assert.equal(x2.joinedSeason, 2)
    assert.equal(pendingOf(w, x0.id), undefined, `${label}: no pending transfer is left`)
    assert.deepEqual(x2.contract, { wageK, untilSeason: 2 + years - 1, academy: false })
    const card2 = runQuery(s, { type: 'clone', cloneId: x0.id })
    assert.ok(card2.kind === 'clone-card')
    assert.deepEqual(card2.transfers.slice(-2), [
      { season: 2, window: 'rollover', day: 0, fromClubId: borrowerId, toClubId: owner, feeK: 0, loan: 'return' },
      { season: 2, window: 'rollover', day: 0, fromClubId: owner, toClubId: user, feeK: 0 },
    ], `${label}: the loan return and the free-agent move`)
    assert.equal(w.clubs[user].finance.season.feesOutK, 0, `${label}: no fee`)
    assert.deepEqual(faults(w), [], `${label}: the world validates`)
  }
  run(aiBorrower, 'third club')
  run(user, 'borrower')
}

/**
 * LOAN-050 (WM-92, WM-270, WM-271): a second loan of a clone on loan stays refused on-loan, as does a purchase without a fee;
 * the card's loan offer names on-loan; the user's own clone lent out is refused own-clone on a pre-contract.
 */
export function loan050(): void {
  const s = career('g500', { kind: 'winter-window', day: 1 }), w = s.world, user = w.userClubId!
  rich(w, [user, ...ais(w)])
  w.market = { negotiations: [], nextNegotiationId: 1 }
  w.pendingTransfers = []
  const x = Object.values(w.clones).filter((c) => c.clubId !== null && c.clubId !== user && eligible(w, c) && c.contract !== null && !c.contract.academy
    && !inTalks(w, c.id) && !pendingOf(w, c.id))
    .sort((a, b) => a.id - b.id).find((c) => ais(w).some((k) => k !== c.clubId && room(w, k) >= 1))
  assert.ok(x, 'an AI club clone to lend')
  const owner = x.clubId!, borrower = ais(w).find((k) => k !== owner && room(w, k) >= 1)!
  lendClone(w, w.clones[x.id], borrower, 50)
  s.derived = buildDerived(w)
  refused(s, { type: 'open-negotiation', cloneId: x.id, loanShare: 50 }, 'on-loan')
  refused(s, { type: 'open-negotiation', cloneId: x.id, wageK: 100, years: 2 }, 'on-loan')
  const card = runQuery(s, { type: 'clone', cloneId: x.id })
  assert.ok(card.kind === 'clone-card')
  assertViewShape(card)
  assert.equal(card.loanOffer?.refusal, 'on-loan')

  const u = Object.values(w.clones).filter((c) => c.clubId === user && eligible(w, c) && c.contract !== null && !c.contract.academy
    && !inTalks(w, c.id) && !pendingOf(w, c.id))
    .sort((a, b) => a.id - b.id)[0]
  assert.ok(u, 'a user clone to lend')
  lendClone(w, w.clones[u.id], ais(w)[0]!, 50)
  s.derived = buildDerived(w)
  refused(s, { type: 'open-negotiation', cloneId: u.id, wageK: 100, years: 2, preContract: true }, 'own-clone')
  assert.deepEqual(faults(w), [])
}

/**
 * LOAN-051 (WM-92, WM-253, WM-270): an AI club pre-signs a loaned clone and buys one. On the winter window's day 1 an expiring
 * clone on loan is picked by his borrower and a third AI club, never by his owner, and the third club opens a pre-contract
 * with him; on matchday 25 a third AI club tries a loaned clone, opens a purchase with his owner as seller and completes it
 * as a pending transfer for next summer, the clone staying at his borrower; on matchday 10 no AI club tries a loaned clone.
 */
export function loan051(): void {
  // AI pre-contract
  const s = career('g117', { kind: 'winter-window', day: 1 }), w = s.world, user = w.userClubId!
  rich(w, [user, ...ais(w)])
  w.market = { negotiations: [], nextNegotiationId: 1 }
  w.pendingTransfers = []
  const expiring = Object.values(w.clones).filter((c) => c.clubId !== null && c.clubId !== user && eligible(w, c) && c.contract !== null
    && !c.contract.academy && c.contract.untilSeason === w.season && !inTalks(w, c.id) && preContractable(w, c)
    && stream(w.seed, 'retire', w.season, c.id).next() >= retireProbability(ageOf(c, w.season + 1), c.role, c.longevityShift))
    .sort((a, b) => a.id - b.id)
  const picksOf = (tw: World, td: Session['derived'], id: CloneId): ClubId[] => {
    const day = marketDay(tw, td), scan = newScan(tw)
    return ais(tw).filter((k) => preContractPick(tw, td, k, day, scan, preContractTime(tw) - preContractCrowd(tw, k),
      (c) => preContractable(tw, c, scan.bids.get(c.id) ?? []), () => false)?.x.id === id)
  }
  let pre: { x: Clone; owner: ClubId; borrower: ClubId; third: ClubId } | null = null
  for (const x0 of expiring) {
    const owner = x0.clubId!
    for (const B of ais(w).filter((k) => k !== owner && room(w, k) >= 1)) {
      const t = copy(w), tw = t.world
      lendClone(tw, tw.clones[x0.id], B, 50)
      t.derived = buildDerived(tw)
      const picks = picksOf(tw, t.derived, x0.id)
      const third = picks.find((k) => k !== owner && k !== B)
      if (third !== undefined && picks.includes(B)) { pre = { x: x0, owner, borrower: B, third }; break }
    }
    if (pre) break
  }
  assert.ok(pre, 'an expiring clone on loan picked by his borrower and a third AI club')
  const { x, owner, borrower, third } = pre
  lendClone(w, w.clones[x.id], borrower, 50)
  s.derived = buildDerived(w)
  const day = marketDay(w, s.derived), scan = newScan(w)
  const pick = (k: ClubId) => preContractPick(w, s.derived, k, day, scan, preContractTime(w) - preContractCrowd(w, k),
    (c) => preContractable(w, c, scan.bids.get(c.id) ?? []), () => false)
  assert.equal(pick(third)?.x.id, x.id, 'a third AI club picks the loaned clone')
  assert.equal(pick(borrower)?.x.id, x.id, 'his borrower picks the loaned clone')
  assert.notEqual(pick(owner)?.x.id, x.id, 'his owner does not pick his own loaned clone')
  const events = aiPreContractFor(s, third, day, newScan(w), 1)
  assert.ok(events.some((e) => e.type === 'negotiation-updated'), 'the AI pre-contract opens')
  const nPre = w.market!.negotiations.find((n) => n.kind === 'pre-contract' && n.buyerId === third)
  assert.ok(nPre, 'the third AI club opens a pre-contract with the loaned clone')
  assert.deepEqual([nPre.kind, nPre.buyerId, nPre.sellerId, nPre.cloneId, nPre.status], ['pre-contract', third, null, x.id, 'open'])
  assert.equal(w.clones[x.id].clubId, borrower, 'the loaned clone stays at his borrower')
  assert.equal(w.clones[x.id].loan?.ownerId, owner)
  assert.deepEqual(faults(w), [])

  // AI purchase on matchday 25
  const m = career('g117', { kind: 'matchday', next: 25 })
  settle(m)
  const mw = m.world, mu = mw.userClubId!
  rich(mw, [mu, ...ais(mw)])
  mw.market = { negotiations: [], nextNegotiationId: 1 }
  mw.pendingTransfers = []
  const clubClones = Object.values(mw.clones).filter((c) => c.clubId !== null && c.clubId !== mu && eligible(mw, c) && c.contract !== null
    && !c.contract.academy && c.contract.untilSeason > mw.season && !inTalks(mw, c.id) && !pendingOf(mw, c.id)
    && releaseKeepsSquad(mw, c) && c.joinedSeason !== mw.season)
    .sort((a, b) => a.id - b.id)
  let buy: { C: ClubId; x: Clone; owner: ClubId; B: ClubId } | null = null
  for (const x0 of clubClones) {
    const ownerB = x0.clubId!
    const B = ais(mw).find((k) => k !== ownerB && room(mw, k) >= 1)
    if (B === undefined) continue
    const t = copy(mw), tw = t.world
    lendClone(tw, tw.clones[x0.id], B, 50)
    t.derived = buildDerived(tw)
    const d = marketDay(tw, t.derived)
    for (const C of ais(tw).filter((k) => k !== ownerB && k !== B && room(tw, k) >= 1)) {
      let tried = false
      aiOpen(tw, t.derived, C, d, newScan(tw), (y) => { if (y.id === x0.id) tried = true; return false }, 25, { matchday: true, skip: (y) => y.id !== x0.id })
      if (tried) { buy = { C, x: x0, owner: ownerB, B }; break }
    }
    if (buy) break
  }
  assert.ok(buy, 'an AI club that tries a loaned clone on matchday 25')
  const { C, x: xb, owner: ob, B: bb } = buy, xbId = xb.id
  lendClone(mw, mw.clones[xbId], bb, 50)
  m.derived = buildDerived(mw)
  // on matchday 10 no AI club tries a loaned clone
  const early = copy(mw), ew = early.world
  ew.phase = { kind: 'matchday', next: 10 }
  early.derived = buildDerived(ew)
  const ed = marketDay(ew, early.derived)
  let triedEarly = false
  aiOpen(ew, early.derived, C, ed, newScan(ew), (y) => { if (y.id === xbId) triedEarly = true; return false }, 10, { matchday: true, skip: (y) => y.id !== xbId })
  assert.equal(triedEarly, false, 'on matchday 10 no AI club tries a loaned clone')
  const dayB = marketDay(mw, m.derived)
  const buyEvents = aiOpenFor(m, C, dayB, newScan(mw), 25, { matchday: true, skip: (y) => y.id !== xbId })
  assert.ok(buyEvents.some((e) => e.type === 'negotiation-updated'), 'the AI purchase opens')
  const nBuy = mw.market!.negotiations.find((n) => n.cloneId === xbId)
  assert.ok(nBuy, 'the AI club opens a purchase of the loaned clone')
  assert.deepEqual([nBuy.kind, nBuy.buyerId, nBuy.sellerId, nBuy.cloneId, nBuy.stage, nBuy.turn], ['purchase', C, ob, xbId, 'fee', 'seller'])
  for (let i = 0; i < 8 && nBuy.status === 'open'; i++) matchdayTalks(m, 25, false)
  assert.equal(nBuy.status, 'completed', 'the AI purchase completes')
  const p = pendingOf(mw, xbId)
  assert.ok(p, 'a pending transfer for the loaned clone')
  assert.deepEqual([p.buyerId, p.sellerId, p.nextSeason, p.window, p.season, p.agreedMatchday], [C, ob, true, 'summer', 2, 25])
  assert.equal(mw.clones[xbId].clubId, bb, 'the loaned clone stays at his borrower')
  assert.equal(mw.clones[xbId].loan?.ownerId, ob)
  assert.deepEqual(faults(mw), [])
}
