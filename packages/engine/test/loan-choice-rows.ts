// Loan choice rows (WM-271, WM-273, DEC-159): the user's club as owner keeps each agreed loan open (`loan.agreed`) and the clone
// answers them together before the next window day's step or as the deadline day closes; an AI owner answers its requests together
// and the clone joins the highest score; validation, views, codec and commands hold the agreed share. Run by loan-choice.test.ts and
// by specs/adapters/loan-choice.ts.
import assert from 'node:assert/strict'

import * as engine from '../src/index.ts'
import type {
  Clone, CloneId, ClubId, Command, EngineEvent, LoanShare, MarketDay, Negotiation, Session, World,
} from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const {
  WM39, WM41, WM91, WM97, WM272, WM273, ageOf, applyCommand, assertViewShape, buildDerived, buildPackIndex, createCareer, decodeWorld, encodeWorld, inTalks,
  loanCounter, loanScore, loansOut, managersOf, marketDay, onLoanList, openLoan, ownerYes, pendingArrivals, pendingDecisions, releaseKeepsSquad, runQuery, seasonTaste, validateWorld,
  worldHash,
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
