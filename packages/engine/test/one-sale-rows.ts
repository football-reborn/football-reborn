// Rows of WM-92, WM-93, WM-97, WM-99, WM-113: a clone of the user's club is sold once. Run by one-sale.test.ts and by specs/adapters/negotiation.ts.
import assert from 'node:assert/strict'

import {
  WM97, applyCommand, assertViewShape, buildPackIndex, cloneScore, createCareer, inTalks, marketDay, negotiationDraws, newspaperView, newScan, openNegotiation,
  pendingOf, runQuery, saleKeepsSquad, seasonTaste, worldHash,
  type Clone, type Refusal, type ClubId, type Command, type EngineEvent, type MarketNeed, type Session, type TransferItemView, type World,
} from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const UPGRADE: MarketNeed = { kind: 'squad-minimum' }
const RICH = 5_000_000

function ok(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
function refused(s: Session, cmd: Command, code: string): void {
  const before = [worldHash(s.world), s.journal.length, s.version]
  const r = applyCommand(s, cmd)
  assert.ok(!r.ok, `accepted: ${JSON.stringify(cmd)}`)
  assert.equal(r.rejection.code, code, JSON.stringify(r.rejection))
  assert.deepEqual([worldHash(s.world), s.journal.length, s.version], before, `${JSON.stringify(cmd)} changed the session`)
}
const aiClubs = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const fellThrough = (w: World) => (w.news ?? []).filter((n) => (n.kind as string) === 'fell-through')

/**
 * Summer-window day 1 of a synthetic career; the user's clone `x` whose sale keeps his squad legal, with three rich AI buyers:
 * `a`, whose move he scores under WM-97's −1 with this season's taste and the talks' draw, so he refuses it, and `b` and
 * `c`, whose moves he scores at −1 or more. `why` is his main reason against `a`.
 */
function setUp(seed: string): { s: Session; x: Clone; a: ClubId; b: ClubId; c: ClubId; why: Refusal } {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s))
  ok(s, { type: 'auto-complete-draft' })
  const w = s.world, user = w.userClubId!
  const day = marketDay(w, s.derived)
  const score = (x: Clone, k: ClubId) => cloneScore(w, s.derived, day, k, x, seasonTaste(w, x.id), negotiationDraws(w, k, x.id).t)
  const refusing = (x: Clone, k: ClubId) => score(x, k).score < WM97.refuseBelow
  const mine = Object.values(w.clones).filter((x) => x.clubId === user && saleKeepsSquad(w, x)).sort((p, q) => p.id - q.id)
  for (const x of mine) {
    const no = aiClubs(w).filter((k) => refusing(x, k)), yes = aiClubs(w).filter((k) => !refusing(x, k))
    if (no.length && yes.length >= 2) {
      for (const k of [no[0], yes[0], yes[1]]) Object.assign(w.clubs[k].finance, { budgetK: RICH, expectedRevenueK: RICH })
      return { s, x, a: no[0], b: yes[0], c: yes[1], why: score(x, no[0]).reason }
    }
  }
  throw new Error(`seed ${seed}: no clone of the user's club refuses one AI club and not two others`)
}

/**
 * NEG-033: three AI bids for one of the user's clones. The accept of the best, from the club he refuses, ends it refused and
 * publishes one fell-through item; the other two stay open and the next accept agrees its fee, and leaves the third open
 * in its fee stage, which the user declines (rejected). An accept on the agreed sale is rejected not-your-turn; while the fee is
 * agreed the clone is in talks and no AI club may bid for him. When the agreed sale ends without the move (the buyer below 0) a
 * second fell-through item says so, and the clone is in no talks again. Neither item enters the issue's market or the Transfers
 * query.
 */
export function neg033(): void {
  const { s, x, a, b, c, why } = setUp('g17k')
  const w = s.world, user = w.userClubId!
  const fee = x.marketValueK
  for (const [k, f] of [[a, fee + 300], [b, fee + 200], [c, fee + 100]] as const) openNegotiation(s, k, x.id, { feeK: f }, { limitK: RICH, need: UPGRADE })
  const [na, nb, nc] = w.market!.negotiations.slice(-3)
  assert.deepEqual([na.buyerId, nb.buyerId, nc.buyerId], [a, b, c])
  const news0 = (w.news ?? []).length

  // the best bid's club is one whose move he scores under −1: the accept agrees its fee, and he refuses to talk at once
  const e1 = ok(s, { type: 'accept', negotiationId: na.id })
  assert.deepEqual([na.status, na.end, na.fee!.agreedK], ['closed', 'refused', fee + 300])
  assert.deepEqual([nb.status, nb.stage, nb.turn, nc.status, nc.stage, nc.turn], ['open', 'fee', 'seller', 'open', 'fee', 'seller'], 'the other bids stay open')
  assert.equal(x.clubId, user)
  const f1 = fellThrough(w)
  assert.equal(f1.length, 1, 'one fell-through item')
  assert.equal(w.news!.length, news0 + 1)
  assert.deepEqual(
    { ...f1[0] },
    { season: 1, window: 'summer', day: 1, kind: 'fell-through', cloneId: x.id, fromClubId: user, toClubId: a, feeK: fee + 300, wageK: 0, years: 0, name: null, end: 'refused', refusal: why },
  )
  assert.ok(e1.some((e) => e.type === 'transfer-news' && (e.item.kind as string) === 'fell-through'), 'the accept\'s events carry the item')
  // the Home's news leads its market with it, its end named
  const v1 = newspaperView(s)
  assertViewShape(v1)
  const d1 = v1.deals[0] as TransferItemView & { end: string | null }
  assert.deepEqual([d1.kind, d1.cloneId, d1.toClubId, d1.end], ['fell-through', x.id, a, 'refused'])
  assert.ok(v1.deals.filter((d) => d.kind !== 'fell-through').every((d) => (d as { end?: unknown }).end === null), 'other deals carry end null')

  // the accept of B agrees its fee and publishes nothing; C stays open in its fee stage waiting for the user, who declines it
  ok(s, { type: 'accept', negotiationId: nb.id })
  assert.deepEqual([nb.status, nb.stage, nb.fee!.agreedK], ['open', 'terms', fee + 200])
  assert.equal(fellThrough(w).length, 1, 'an agreed fee publishes no item')
  assert.deepEqual([nc.status, nc.stage, nc.turn], ['open', 'fee', 'seller'], 'C stays open')
  ok(s, { type: 'walk-away', negotiationId: nc.id })
  assert.deepEqual([nc.status, nc.end], ['closed', 'rejected'])
  refused(s, { type: 'accept', negotiationId: nb.id }, 'not-your-turn')
  assert.ok(inTalks(w, x.id))
  const scan = newScan(w)
  assert.deepEqual(scan.bids.get(x.id)?.map((n) => n.id), [nb.id], 'the agreed sale is the clone\'s only talks')
  assert.equal(s.world.market!.negotiations.filter((n) => n.cloneId === x.id && n.status === 'open').length, 1)

  // the agreed sale ends without the move: the buyer is below 0 when the clone's answer comes
  Object.assign(w.clubs[b].finance, { budgetK: -1 })
  ok(s, { type: 'advance-window-day' })
  assert.deepEqual([nb.status, nb.end], ['closed', 'budget-negative'])
  assert.equal(x.clubId, user)
  const f2 = fellThrough(w)
  assert.equal(f2.length, 2)
  assert.deepEqual([f2[1].toClubId, f2[1].feeK, f2[1].day, (f2[1] as { end?: string }).end], [b, fee + 200, 2, 'budget-negative'])
  assert.ok(!inTalks(w, x.id) && pendingOf(w, x.id) === undefined, 'the clone is in no talks again')
  assert.equal(newScan(w).bids.get(x.id)?.length ?? 0, 0)
  const v2 = newspaperView(s)
  assertViewShape(v2)
  assert.deepEqual(v2.deals.slice(0, 2).map((d) => [d.kind, d.toClubId]), [['fell-through', b], ['fell-through', a]], 'the newest first')
  // neither item is a deal of the Transfers page or of the issue's market
  const t = runQuery(s, { type: 'transfers' })
  assertViewShape(t)
  assert.ok(!('items' in t) || (t as { items: TransferItemView[] }).items.every((d) => d.kind !== 'fell-through'))
  for (const sec of v2.issue?.sections ?? []) for (const i of sec.items) if (i.kind === 'transfer') assert.notEqual(i.item.kind, 'fell-through')
}
