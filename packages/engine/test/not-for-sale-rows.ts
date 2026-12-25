// MKT-070…MKT-079 (WM-95): a clone the user marks "not for sale" only draws AI bids at or above its floor, raises stay at
// the floor while marked, AI clubs mark a few of their own clones, and the command, floor, poor limits, raises and views hold.
// Run by not-for-sale.test.ts and by specs/adapters/not-for-sale.ts.
import assert from 'node:assert/strict'

import {
  ATTR_INDEX, WM34, WM39, WM95, WM108,
  ageOf,
  aiOpenFor, aiPlan, applyCommand, buildDerived, buildPackIndex, createCareer, feeAnswer, limitBase, listingRefusal,
  managersOf, marketDay, newScan, notForSaleFloorK, openNegotiation, pendingDecisions, pendingOf, raiseOffer, runQuery,
  setClub, slotValue, stepNegotiation, unsettled, valueView, worldHash,
  type Clone, type CloneCardView, type CloneId, type CloneRowView, type ClubId, type Command, type MarketDay, type MarketView,
  type Negotiation, type Session, type SquadView, type World,
} from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const RICH = 5_000_000
const USER = pack.league.clubIds[0]

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}
function refused(s: Session, cmd: unknown, code: string): void {
  const before = [worldHash(s.world), s.journal.length, s.version]
  const r = applyCommand(s, cmd as Command)
  assert.ok(!r.ok, `accepted: ${JSON.stringify(cmd)}`)
  assert.equal(r.rejection.code, code, JSON.stringify(r.rejection))
  assert.deepEqual([worldHash(s.world), s.journal.length, s.version], before, `${JSON.stringify(cmd)} changed the session`)
}
const aiClubs = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const rich = (w: World) => { for (const k of aiClubs(w)) Object.assign(w.clubs[k].finance, { budgetK: RICH, expectedRevenueK: RICH }) }
/** Answers every decision: walks away from a reply, accepts a job offer, the auto lineup, the emergency signing. */
function settle(s: Session): void {
  for (;;) {
    const d = pendingDecisions(s)[0]
    if (!d) return
    if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else if (d.kind === 'lineup-invalid') ok(s, { type: 'auto-pick-lineup', rotation: false })
    else if (d.kind === 'squad-short') ok(s, { type: 'auto-sign-emergency' })
    else if (d.kind === 'job-offer') ok(s, { type: 'accept-offer', offerId: d.offerId })
    else assert.fail(`unexpected decision ${d.kind}`)
  }
}
/** The career on `seed` after Auto-complete draft at summer-window day 1. */
function career(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: USER, ...testUser(pack) })
  assert.ok(!('error' in s))
  ok(s, { type: 'auto-complete-draft' })
  settle(s)
  return s
}
const listable = (w: World, user: ClubId): Clone[] =>
  Object.values(w.clones).filter((c) => c.clubId === user && listingRefusal(w, user, c) === null).sort((a, b) => a.id - b.id)
function copy(s: Session): Session {
  const world = structuredClone(s.world)
  return { ...s, world, derived: buildDerived(world), journal: [], version: 0 }
}

/**
 * MKT-070 (WM-95): set-not-for-sale marks a clone and clears his listing, asking price and unsold windows; listing him again
 * clears the mark, unlisting leaves it, the loan listing is independent both ways, and every rejection leaves the session
 * unchanged in set-listed's order.
 */
export function mkt070(): void {
  const seed = 'mkt-070'
  const s = career(seed), w = s.world, user = w.userClubId!, ks = aiClubs(w)
  const own = listable(w, user)
  const [u, v, loaned] = own
  assert.ok(u && v && loaned, `${seed}: three listable clones`)
  ok(s, { type: 'set-listed', cloneId: u.id, listed: true, askingK: 400 })
  u.listedWindows = 2
  ok(s, { type: 'set-not-for-sale', cloneId: u.id, marked: true })
  assert.equal(u.notForSale, true, `${seed}: u is marked`)
  assert.equal(u.listed, undefined, `${seed}: marking clears the listing`)
  assert.equal(u.askingK, undefined, `${seed}: marking clears the asking price`)
  assert.equal(u.listedWindows, undefined, `${seed}: marking clears the unsold windows`)
  ok(s, { type: 'set-listed', cloneId: u.id, listed: true, askingK: 400 })
  assert.equal(u.notForSale, undefined, `${seed}: listing again clears the mark`)
  assert.deepEqual([u.listed, u.askingK], [true, 400], `${seed}: u is listed again at 400`)
  ok(s, { type: 'set-not-for-sale', cloneId: u.id, marked: true })
  assert.equal(u.notForSale, true, `${seed}: u is marked again`)
  assert.equal(u.listed, undefined, `${seed}: marking clears the listing again`)
  ok(s, { type: 'set-not-for-sale', cloneId: u.id, marked: false })
  assert.equal(u.notForSale, undefined, `${seed}: unmarking clears the mark`)
  ok(s, { type: 'set-not-for-sale', cloneId: u.id, marked: true })
  ok(s, { type: 'set-listed', cloneId: u.id, listed: false })
  assert.equal(u.notForSale, true, `${seed}: unlisting leaves the mark`)
  assert.equal(u.listed, undefined, `${seed}: u is unlisted`)

  ok(s, { type: 'set-not-for-sale', cloneId: v.id, marked: true })
  ok(s, { type: 'set-loan-listed', cloneId: v.id, listed: true })
  assert.deepEqual([v.notForSale, v.loanListed], [true, true], `${seed}: loan listing leaves the mark`)
  ok(s, { type: 'set-not-for-sale', cloneId: v.id, marked: false })
  assert.deepEqual([v.notForSale, v.loanListed], [undefined, true], `${seed}: unmarking leaves the loan listing`)
  ok(s, { type: 'set-loan-listed', cloneId: v.id, listed: false })
  assert.deepEqual([v.notForSale, v.loanListed], [undefined, undefined], `${seed}: v is off the loan list`)
  ok(s, { type: 'set-loan-listed', cloneId: v.id, listed: true })
  ok(s, { type: 'set-not-for-sale', cloneId: v.id, marked: true })
  assert.deepEqual([v.notForSale, v.loanListed], [true, true], `${seed}: marking leaves the loan listing`)
  ok(s, { type: 'set-loan-listed', cloneId: v.id, listed: false })
  assert.deepEqual([v.notForSale, v.loanListed], [true, undefined], `${seed}: unlisting the loan leaves the mark`)

  const maxId = Math.max(...Object.keys(w.clones).map(Number))
  refused(s, { type: 'set-not-for-sale', cloneId: 1.5, marked: true }, 'invalid-command')
  refused(s, { type: 'set-not-for-sale', cloneId: u.id, marked: 'yes' }, 'invalid-command')
  refused(s, { type: 'set-not-for-sale', cloneId: maxId + 1000, marked: true }, 'unknown-clone')
  const other = Object.values(w.clones).find((c) => c.clubId !== null && c.clubId !== user)
  assert.ok(other, `${seed}: another club's clone`)
  refused(s, { type: 'set-not-for-sale', cloneId: other.id, marked: true }, 'not-your-clone')
  const free = Object.values(w.clones).find((c) => c.clubId === null)
  assert.ok(free, `${seed}: a free agent`)
  refused(s, { type: 'set-not-for-sale', cloneId: free.id, marked: true }, 'not-your-clone')
  const acad = Object.values(w.clones).find((c) => c.clubId === user && listingRefusal(w, user, c) === 'academy')
  assert.ok(acad, `${seed}: an academy clone`)
  refused(s, { type: 'set-not-for-sale', cloneId: acad.id, marked: true }, 'academy')
  loaned.loan = { ownerId: ks[0], share: 0, ownerMatches: null }
  refused(s, { type: 'set-not-for-sale', cloneId: loaned.id, marked: true }, 'on-loan')
  assert.equal(u.notForSale, true, `${seed}: each rejection leaves u marked`)
}

/**
 * MKT-071 (WM-95): WM95.floorTimes is 2 and floorPlusK 12000; notForSaleFloorK is ceil(max(2 × value, value + 12000)) at
 * the stated values; setClub to another club clears the mark.
 */
export function mkt071(): void {
  assert.equal(WM95.floorTimes, 2, 'WM95.floorTimes')
  assert.equal(WM95.floorPlusK, 12_000, 'WM95.floorPlusK')
  const cases: [number, number][] = [[1000, 13000], [11999, 23999], [12000, 24000], [12001, 24002], [30000, 60000], [12000.4, 24001]]
  for (const [value, expected] of cases) {
    assert.equal(notForSaleFloorK(value), expected, `notForSaleFloorK(${value})`)
  }
  const seed = 'mkt-071'
  const s = career(seed), w = s.world, user = w.userClubId!, ks = aiClubs(w)
  const u = listable(w, user)[0]
  assert.ok(u, `${seed}: a listable clone`)
  ok(s, { type: 'set-not-for-sale', cloneId: u.id, marked: true })
  assert.equal(u.notForSale, true, `${seed}: u is marked`)
  setClub(w, u, ks[0])
  assert.equal(u.clubId, ks[0], `${seed}: u moved to an AI club`)
  assert.equal(u.notForSale, undefined, `${seed}: a move clears the mark`)
}

/**
 * MKT-072 (WM-95): over seeds mkt-072 and mkt-072-1 to -3 with every AI club rich, the user marks his ten best listable
 * clones and plays the whole summer window walking away from every bid: every purchase negotiation opened for a marked clone
 * has offerK and limitK at least his floor and hidden.notForSale true. A hand-arranged search over fresh sessions finds at
 * least one such bid at or above the floor.
 */
export function mkt072(): void {
  const seeds = ['mkt-072', 'mkt-072-1', 'mkt-072-2', 'mkt-072-3']
  for (const seed of seeds) {
    const s = career(seed), w = s.world, user = w.userClubId!
    rich(w)
    const top = Object.values(w.clones).filter((c) => c.clubId === user && listingRefusal(w, user, c) === null)
      .sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id).slice(0, 10)
    assert.equal(top.length, 10, `${seed}: ten listable clones to mark`)
    for (const c of top) {
      ok(s, { type: 'set-not-for-sale', cloneId: c.id, marked: true })
      assert.equal(c.notForSale, true, `${seed}: clone ${c.id} is marked`)
    }
    const marked = new Set(top.map((c) => c.id))
    const seen = new Set<number>((w.market?.negotiations ?? []).map((n) => n.id))
    while (w.phase.kind === 'summer-window') {
      settle(s)
      const floors = new Map<number, number>()
      for (const id of marked) floors.set(id, notForSaleFloorK(w.clones[id].marketValueK))
      ok(s, { type: 'advance-window-day' })
      for (const n of w.market?.negotiations ?? []) {
        if (seen.has(n.id)) continue
        seen.add(n.id)
        if (n.kind !== 'purchase' || !marked.has(n.cloneId)) continue
        const floor = floors.get(n.cloneId)!
        assert.equal(n.hidden.notForSale, true, `${seed}: bid ${n.id} for marked clone ${n.cloneId} carries hidden.notForSale`)
        assert.ok(n.hidden.limitK !== null && n.hidden.limitK >= floor, `${seed}: bid ${n.id}'s limit ${n.hidden.limitK} is at least the floor ${floor}`)
        assert.ok(n.fee !== null && n.fee.offerK >= floor, `${seed}: bid ${n.id}'s offer ${n.fee?.offerK} is at least the floor ${floor}`)
      }
    }
  }

  // Hand-arranged case: search pairs (AI club, marked clone) on fresh sessions for a bid at or above the floor.
  let handBids = 0
  for (const seed of seeds) {
    const s = career(seed), w = s.world, user = w.userClubId!, ks = aiClubs(w)
    rich(w)
    const own = listable(w, user)
    for (const c of own) ok(s, { type: 'set-not-for-sale', cloneId: c.id, marked: true })
    const day = marketDay(w, s.derived, false, managersOf(w, s.pack))
    let hit = false
    for (const x of own) {
      const floor = notForSaleFloorK(x.marketValueK)
      for (const k of ks) {
        const W = Math.min(limitBase(w, s.derived, day, k, x, 0) * valueView(w, k, x.id), aiPlan(w, k, day).feeLimitK)
        if (W < floor) continue
        const before = new Set((w.market?.negotiations ?? []).map((n) => n.id))
        aiOpenFor(s, k, day, newScan(w), 1, { skip: (c) => c.id !== x.id })
        const opened = (w.market?.negotiations ?? []).filter((n) => !before.has(n.id) && n.kind === 'purchase' && n.cloneId === x.id && n.buyerId === k)
        for (const n of opened) {
          handBids++
          assert.equal(n.hidden.notForSale, true, `${seed}: hand-opened bid ${n.id} for marked clone ${x.id} carries hidden.notForSale`)
          assert.ok(n.hidden.limitK !== null && n.hidden.limitK >= floor, `${seed}: hand-opened bid ${n.id}'s limit ${n.hidden.limitK} is at least the floor ${floor}`)
          assert.ok(n.fee !== null && n.fee.offerK >= floor, `${seed}: hand-opened bid ${n.id}'s offer ${n.fee?.offerK} is at least the floor ${floor}`)
        }
        if (opened.length > 0) { hit = true; break }
      }
      if (hit) break
    }
    if (hit) break
  }
  assert.ok(handBids >= 1, `MKT-072: at least one bid for a marked clone at or above the floor, not ${handBids}`)
}

/**
 * MKT-073 (WM-95): an AI club that without a mark opens on a user clone x with W under the floor opens no negotiation for x
 * once x is marked; over the clubs tried at least one opens on another clone instead.
 */
export function mkt073(): void {
  const seeds = ['mkt-072', 'mkt-072-1', 'mkt-072-2', 'mkt-072-3']
  let found: { seed: string; k: ClubId; x: Clone } | null = null
  for (const seed of seeds) {
    const base = career(seed), bw = base.world, user = bw.userClubId!
    rich(bw)
    for (const k of aiClubs(bw)) {
      const s = copy(base), w = s.world
      const day = marketDay(w, s.derived, false, managersOf(w, s.pack))
      const before = new Set((w.market?.negotiations ?? []).map((n) => n.id))
      aiOpenFor(s, k, day, newScan(w), 1)
      const opened = (w.market?.negotiations ?? []).filter((n) => !before.has(n.id) && n.kind === 'purchase')
      for (const n of opened) {
        const c = w.clones[n.cloneId]
        if (!c || c.clubId !== user || listingRefusal(w, user, c) !== null) continue
        const floor = notForSaleFloorK(c.marketValueK)
        if (n.hidden.limitK !== null && n.hidden.limitK < floor) {
          found = { seed, k, x: c }
          break
        }
      }
      if (found) break
    }
    if (found) break
  }
  assert.ok(found, 'MKT-073: an AI club that opens on a user clone with W under the floor')
  const { seed, k: chosen, x } = found!
  const base = career(seed), bw = base.world
  rich(bw)
  const day = marketDay(bw, base.derived, false, managersOf(bw, base.pack))
  const floor = notForSaleFloorK(x.marketValueK)
  const W = Math.min(limitBase(bw, base.derived, day, chosen, x, 0) * valueView(bw, chosen, x.id), aiPlan(bw, chosen, day).feeLimitK)
  assert.ok(W < floor, `MKT-073: club ${chosen}'s W ${W} is under the floor ${floor}`)

  let otherOpened = 0
  for (const k of aiClubs(bw)) {
    const s = copy(base), w = s.world
    const xc = w.clones[x.id]
    ok(s, { type: 'set-not-for-sale', cloneId: xc.id, marked: true })
    assert.equal(xc.notForSale, true, `MKT-073: clone ${xc.id} is marked`)
    const d = marketDay(w, s.derived, false, managersOf(w, s.pack))
    const f = notForSaleFloorK(xc.marketValueK)
    const Wk = Math.min(limitBase(w, s.derived, d, k, xc, 0) * valueView(w, k, xc.id), aiPlan(w, k, d).feeLimitK)
    if (Wk >= f) continue
    const before = new Set((w.market?.negotiations ?? []).map((n) => n.id))
    aiOpenFor(s, k, d, newScan(w), 1)
    const opened = (w.market?.negotiations ?? []).filter((n) => !before.has(n.id))
    assert.ok(opened.every((n) => n.cloneId !== xc.id), `club ${k} with W under the floor opened a negotiation for marked clone ${xc.id}`)
    if (opened.some((n) => n.kind === 'purchase' && n.cloneId !== xc.id)) otherOpened++
  }
  assert.ok(otherOpened >= 1, `MKT-073: at least one club opens on another clone instead, not ${otherOpened}`)
}

function handOpen(s: Session, buyer: ClubId, x: Clone, feeK: number, limitK: number): Negotiation {
  openNegotiation(s, buyer, x.id, { feeK }, { limitK, need: { kind: 'bench', cloneId: x.id } })
  const n = s.world.market!.negotiations.at(-1)!
  assert.deepEqual([n.kind, n.buyerId, n.sellerId, n.cloneId, n.stage, n.turn],
    ['purchase', buyer, s.world.userClubId, x.id, 'fee', 'seller'], 'hand-opened purchase waits for the seller')
  return n
}
function userCounter(s: Session, n: Negotiation, feeK: number): void {
  ok(s, { type: 'counter', negotiationId: n.id, feeK })
  assert.equal(n.turn, 'buyer', 'the seller countered; the buyer answers')
  assert.equal(n.fee?.counterK, feeK, 'the seller counter')
}
function buyerRaise(s: Session, n: Negotiation): void {
  stepNegotiation(s, n, false, 1, marketDay(s.world, s.derived))
}

/**
 * MKT-074 (WM-95): a negotiation opened before the mark carries no hidden.notForSale and after the mark its raise is the old
 * one; one opened while marked carries it; its raise with limitK above the day's floor is at least that floor even after
 * marketValueK was raised, and with limitK under the new floor it closes walked-away.
 */
export function mkt074(): void {
  {
    const seed = 'mkt-074'
    const s = career(seed), w = s.world, user = w.userClubId!, ks = aiClubs(w)
    const x = listable(w, user)[0]
    assert.ok(x, `${seed}: a listable clone`)
    x.marketValueK = 20000
    const floor = notForSaleFloorK(x.marketValueK)
    const feeK = 1000, limitK = 5000, counterFee = 8000
    const n = handOpen(s, ks[0], x, feeK, limitK)
    assert.ok(!n.hidden.notForSale, `${seed}: opened before the mark carries no hidden.notForSale`)
    const unmarked = copy(s), marked = copy(s)
    ok(marked, { type: 'set-not-for-sale', cloneId: x.id, marked: true })
    assert.equal(marked.world.clones[x.id].notForSale, true, `${seed}: the clone is marked`)
    const nu = unmarked.world.market!.negotiations.find((m) => m.id === n.id)!
    const nm = marked.world.market!.negotiations.find((m) => m.id === n.id)!
    assert.ok(!nm.hidden.notForSale, `${seed}: a negotiation opened before the mark still carries no hidden.notForSale`)
    userCounter(unmarked, nu, counterFee)
    userCounter(marked, nm, counterFee)
    buyerRaise(unmarked, nu)
    buyerRaise(marked, nm)
    const expected = raiseOffer(feeK, limitK)
    assert.equal(nu.fee?.offerK, expected, `${seed}: the unmarked copy raises as before`)
    assert.equal(nm.fee?.offerK, expected, `${seed}: the negotiation opened before the mark raises as before`)
    assert.ok(expected < floor, `${seed}: the old raise ${expected} is under the floor ${floor}`)
  }
  {
    const seed = 'mkt-074'
    const s = career(seed), w = s.world, user = w.userClubId!, ks = aiClubs(w)
    const x = listable(w, user)[0]
    assert.ok(x, `${seed}: a listable clone`)
    x.marketValueK = 4000
    ok(s, { type: 'set-not-for-sale', cloneId: x.id, marked: true })
    const n = handOpen(s, ks[0], x, 1000, 5000)
    assert.equal(n.hidden.notForSale, true, `${seed}: a negotiation opened while marked carries hidden.notForSale`)
  }
  {
    const seed = 'mkt-074'
    const s = career(seed), w = s.world, user = w.userClubId!, ks = aiClubs(w)
    const x = listable(w, user)[0]
    assert.ok(x, `${seed}: a listable clone`)
    x.marketValueK = 4000
    ok(s, { type: 'set-not-for-sale', cloneId: x.id, marked: true })
    const feeK = 1000, limitK = 25000, counterFee = 50000
    const n = handOpen(s, ks[0], x, feeK, limitK)
    assert.equal(n.hidden.notForSale, true, `${seed}: the marked negotiation carries hidden.notForSale`)
    x.marketValueK = 8000
    const floor = notForSaleFloorK(x.marketValueK)
    assert.ok(limitK >= floor, `${seed}: limitK ${limitK} is above the day's floor ${floor}`)
    assert.ok(raiseOffer(feeK, limitK) < floor, `${seed}: the old raise is under the day's floor ${floor}`)
    userCounter(s, n, counterFee)
    buyerRaise(s, n)
    assert.equal(n.status, 'open', `${seed}: the buyer raised instead of closing`)
    assert.equal(n.end, null, `${seed}: the raised talks stay open`)
    assert.ok(n.fee!.offerK >= floor, `${seed}: the marked raise ${n.fee!.offerK} is at least the day's floor ${floor}`)
    assert.ok(n.fee!.offerK <= limitK, `${seed}: the raise ${n.fee!.offerK} stays within the limit ${limitK}`)
  }
  {
    const seed = 'mkt-074'
    const s = career(seed), w = s.world, user = w.userClubId!, ks = aiClubs(w)
    const x = listable(w, user)[0]
    assert.ok(x, `${seed}: a listable clone`)
    x.marketValueK = 4000
    ok(s, { type: 'set-not-for-sale', cloneId: x.id, marked: true })
    const feeK = 1000, limitK = 18000, counterFee = 30000
    const n = handOpen(s, ks[0], x, feeK, limitK)
    assert.equal(n.hidden.notForSale, true, `${seed}: the marked negotiation carries hidden.notForSale`)
    x.marketValueK = 8000
    const floor = notForSaleFloorK(x.marketValueK)
    assert.ok(limitK < floor, `${seed}: limitK ${limitK} is under the day's floor ${floor}`)
    userCounter(s, n, counterFee)
    buyerRaise(s, n)
    assert.deepEqual([n.status, n.end], ['closed', 'walked-away'], `${seed}: a marked negotiation with W under the new floor closes walked-away`)
  }
}

/**
 * MKT-075 (WM-95): CloneRowView.notForSale is false before the mark and true after it in the squad rows and the clone card's
 * row; no key or value in the card's JSON holds the floor number.
 */
export function mkt075(): void {
  const seed = 'mkt-075'
  const s = career(seed), w = s.world, user = w.userClubId!
  const x = listable(w, user)[0]
  assert.ok(x, `${seed}: a listable clone`)
  x.marketValueK = 12347
  const floor = notForSaleFloorK(x.marketValueK)
  const rowOf = (rows: readonly CloneRowView[], id: number): CloneRowView => {
    const row = rows.find((r) => r.cloneId === id)
    assert.ok(row, `${seed}: row of clone ${id}`)
    return row
  }
  const read = () => {
    const squad = runQuery(s, { type: 'squad', clubId: user }) as SquadView
    assert.equal(squad.kind, 'squad', `${seed}: squad view`)
    const card = runQuery(s, { type: 'clone', cloneId: x.id }) as CloneCardView
    assert.equal(card.kind, 'clone-card', `${seed}: clone card`)
    return { squadRow: rowOf(squad.rows, x.id), cardRow: card.row, card }
  }
  let r = read()
  assert.equal(r.squadRow.notForSale, false, `${seed}: squad row before the mark`)
  assert.equal(r.cardRow.notForSale, false, `${seed}: card row before the mark`)
  ok(s, { type: 'set-not-for-sale', cloneId: x.id, marked: true })
  r = read()
  assert.equal(r.squadRow.notForSale, true, `${seed}: squad row after the mark`)
  assert.equal(r.cardRow.notForSale, true, `${seed}: card row after the mark`)
  const json = JSON.parse(JSON.stringify(r.card)) as unknown
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) { for (const item of v) walk(item); return }
    if (v !== null && typeof v === 'object') {
      for (const [key, value] of Object.entries(v as Record<string, unknown>)) {
        assert.notEqual(key, String(floor), `${seed}: card key ${key} holds the floor number ${floor}`)
        walk(value)
      }
      return
    }
    if (typeof v === 'number') assert.notEqual(v, floor, `${seed}: card value ${v} holds the floor number ${floor}`)
    if (typeof v === 'string') assert.notEqual(v, String(floor), `${seed}: card value ${v} holds the floor number ${floor}`)
  }
  walk(json)
}

/** WM-95: the clones of club `k` a mark may consider: eligible, aged WM95.aiMarkAge or less, by main-position slot value highest first, ties to the lower id. */
function aiMarkOrder(w: World, d: Session['derived'], k: ClubId): Clone[] {
  return Object.values(w.clones)
    .filter((c) => c.clubId === k && ageOf(c, w.season) >= WM39.eligibleAge && ageOf(c, w.season) <= WM95.aiMarkAge)
    .sort((a, b) => slotValue(d, b.id, b.mainPosition) - slotValue(d, a.id, a.mainPosition) || a.id - b.id)
}
/** WM-95: the cases where WM-94's money factor is below 1, in which an AI club marks nobody. */
function clubNeedsMoney(w: World, day: MarketDay, k: ClubId): boolean {
  const f = w.clubs[k].finance
  return !!f.saleOrder || f.budgetK < 0 || WM34.matchdays * day.bill(k) > WM108.wageShare * f.expectedRevenueK
}
/** WM-95: a clone a mark may fall on, ignoring the top-two cut and the club's money. */
function markable(w: World, day: MarketDay, k: ClubId, c: Clone): boolean {
  const loanList = day.loanList(k)
  return !c.loan && c.joinedSeason !== w.season && c.contract != null && !c.contract.academy
    && !(c.contract.untilSeason <= w.season && c.contract.renewalWageK === undefined)
    && !day.listed(c) && !loanList.has(c.id) && !unsettled(w, c) && pendingOf(w, c.id) === undefined
}
/** WM-95: the test's own recomputation of an AI club's marked set, from the top two eligible clones aged WM95.aiMarkAge or less. */
function expectedAiMarks(w: World, d: Session['derived'], day: MarketDay, k: ClubId): number[] {
  if (clubNeedsMoney(w, day, k)) return []
  return aiMarkOrder(w, d, k).slice(0, WM95.aiMarks).filter((c) => markable(w, day, k, c)).map((c) => c.id)
}
/** WM-95: the clones of club `k` that `day.marked` marks, ascending id. */
function markedIds(w: World, day: MarketDay, k: ClubId): number[] {
  return Object.values(w.clones).filter((c) => c.clubId === k && day.marked(c)).map((c) => c.id).sort((a, b) => a - b)
}
const dayOf = (s: Session): MarketDay =>
  marketDay(s.world, s.derived, false, managersOf(s.world, s.pack), s.exPlayers)
/** A number `n` nowhere in a view or answer's keys or values. */
function noNumber(v: unknown, n: number, label: string): void {
  if (Array.isArray(v)) { for (const item of v) noNumber(item, n, label); return }
  if (v !== null && typeof v === 'object') {
    for (const [key, value] of Object.entries(v as Record<string, unknown>)) {
      assert.notEqual(key, String(n), `${label}: key ${key} holds the number ${n}`)
      noNumber(value, n, label)
    }
    return
  }
  if (typeof v === 'number') assert.notEqual(v, n, `${label}: value ${v} holds the number ${n}`)
  if (typeof v === 'string') assert.notEqual(v, String(n), `${label}: value ${v} holds the number ${n}`)
}
/** WM-95: the fee stage answered as `feeAnswer` gives, never closed not-for-sale. */
function checkFeeAnswer(n: Negotiation, expected: ReturnType<typeof feeAnswer>, label: string): void {
  assert.notEqual(n.end, 'not-for-sale', `${label}: closed not-for-sale`)
  if ('close' in expected) {
    assert.equal(n.status, 'closed', `${label}: closed`)
    assert.equal(n.end, expected.close, `${label}: end ${expected.close}`)
  } else if ('counter' in expected) {
    assert.equal(n.status, 'open', `${label}: open after a counter`)
    assert.equal(n.fee?.counterK, expected.counter, `${label}: counter ${expected.counter}`)
  } else {
    assert.equal(n.fee?.agreedK, expected.agree, `${label}: fee agreed ${expected.agree}`)
  }
}
/** The first marked clone of an AI club, ascending club and clone id. */
function firstMarkedAi(w: World, day: MarketDay): { k: ClubId; x: Clone } | null {
  for (const k of aiClubs(w)) {
    const x = day.squad(k).find((c) => day.marked(c))
    if (x) return { k, x }
  }
  return null
}

/**
 * MKT-076 (WM-95): WM95.aiMarks is 2 and aiMarkAge 31; on seeds mkt-072 and mkt-072-1 at summer-window day 1, every AI
 * club's day.marked set equals the test's own recomputation of the top two eligible clones aged aiMarkAge or less by slot value
 * in their main position, less the excluded ones, with none taken in place of a clone left out; no club marks more than two,
 * at least half mark somebody, no free agent or AI clone holds a mark, and reading the day changes no world hash.
 */
export function mkt076(): void {
  assert.equal(WM95.aiMarks, 2, 'WM95.aiMarks')
  assert.equal(WM95.aiMarkAge, 31, 'WM95.aiMarkAge')
  for (const seed of ['mkt-072', 'mkt-072-1']) {
    const s = career(seed), w = s.world, user = w.userClubId!, ks = aiClubs(w)
    const before = worldHash(w)
    const day = dayOf(s)
    let marking = 0
    for (const k of ks) {
      const expected = expectedAiMarks(w, s.derived, day, k).sort((a, b) => a - b)
      const actual = markedIds(w, day, k)
      assert.deepEqual(actual, expected, `${seed}: club ${k}'s marked clones`)
      assert.ok(actual.length <= WM95.aiMarks, `${seed}: club ${k} marks ${actual.length} clones`)
      if (actual.length > 0) marking++
    }
    assert.ok(marking * 2 >= ks.length, `${seed}: ${marking} of ${ks.length} AI clubs mark somebody`)
    for (const c of Object.values(w.clones)) {
      if (c.clubId === null) assert.equal(day.marked(c), false, `${seed}: free agent ${c.id} is not marked`)
      else if (c.clubId === user) assert.equal(day.marked(c), c.notForSale === true, `${seed}: user clone ${c.id} marked exactly as set`)
      else assert.equal(c.notForSale, undefined, `${seed}: AI clone ${c.id} holds no notForSale`)
    }
    assert.equal(worldHash(w), before, `${seed}: reading the day changed the world hash`)
  }
}

/**
 * MKT-077 (WM-95): on a marked clone x of an AI club whose top three eligible clones aged aiMarkAge or less are markable, each
 * exclusion on a fresh copy of the session: x in his contract's last season, or joined this season, on loan or unsettled is no
 * longer marked and the third best is not marked in his place; the same with renewalWageK leaves x marked; a budget of -1 or a
 * saleOrder leaves the club marking nobody; at 32 x is no longer marked and the third best takes his place.
 */
export function mkt077(): void {
  const seed = 'mkt-077'
  const base = career(seed), bw = base.world, ks = aiClubs(bw)
  const day0 = dayOf(base)
  let pick: { k: ClubId; x: Clone; y: Clone; third: Clone } | null = null
  for (const k of ks) {
    if (clubNeedsMoney(bw, day0, k)) continue
    const top = aiMarkOrder(bw, base.derived, k).slice(0, 3)
    if (top.length < 3 || !top.every((c) => markable(bw, day0, k, c))) continue
    if (!day0.marked(top[0]) || !day0.marked(top[1]) || day0.marked(top[2])) continue
    pick = { k, x: top[0], y: top[1], third: top[2] }
    break
  }
  assert.ok(pick, `${seed}: an AI club whose top three eligible clones are markable and whose top two are marked`)
  const { k, x, y, third } = pick!
  const marksOf = (ss: Session): ((id: number) => boolean) => {
    const day = dayOf(ss)
    return (id) => day.marked(ss.world.clones[id as CloneId])
  }
  const yStill = (marked: (id: number) => boolean, label: string): void => {
    assert.equal(marked(y.id), true, `${label}: the club's second best is still marked`)
  }
  {
    const s = copy(base), xc = s.world.clones[x.id]
    assert.ok(xc.contract, `${seed}: x has a contract`)
    xc.contract.untilSeason = s.world.season
    delete xc.contract.renewalWageK
    const marked = marksOf(s)
    assert.equal(marked(x.id), false, `${seed}: contract's last season unmarks x`)
    yStill(marked, `${seed}: contract's last season`)
    assert.equal(marked(third.id), false, `${seed}: contract's last season does not mark the third best in x's place`)
  }
  {
    const s = copy(base), xc = s.world.clones[x.id]
    assert.ok(xc.contract, `${seed}: x has a contract`)
    xc.contract.untilSeason = s.world.season
    xc.contract.renewalWageK = Math.max(1, xc.contract.wageK)
    const marked = marksOf(s)
    assert.equal(marked(x.id), true, `${seed}: contract's last season with renewalWageK keeps x marked`)
    yStill(marked, `${seed}: contract's last season with renewalWageK`)
    assert.equal(marked(third.id), false, `${seed}: renewalWageK does not mark the third best in x's place`)
  }
  {
    const s = copy(base), xc = s.world.clones[x.id]
    xc.joinedSeason = s.world.season
    const marked = marksOf(s)
    assert.equal(marked(x.id), false, `${seed}: joined this season unmarks x`)
    yStill(marked, `${seed}: joined this season`)
    assert.equal(marked(third.id), false, `${seed}: joined this season does not mark the third best in x's place`)
  }
  {
    const s = copy(base), xc = s.world.clones[x.id]
    const owner = ks.find((other) => other !== k)!
    xc.loan = { ownerId: owner, share: 0, ownerMatches: null }
    const marked = marksOf(s)
    assert.equal(marked(x.id), false, `${seed}: on loan unmarks x`)
    yStill(marked, `${seed}: on loan`)
    assert.equal(marked(third.id), false, `${seed}: on loan does not mark the third best in x's place`)
  }
  {
    const s = copy(base), w = s.world, xc = w.clones[x.id], yc = w.clones[y.id], tc = w.clones[third.id]
    w.phase = { kind: 'matchday', next: 1 }
    xc.potential[ATTR_INDEX.ambition] = 255
    xc.seasonStats.starts = 0
    xc.lastSeason.starts = 0
    for (const c of [yc, tc]) { c.seasonStats.starts = WM34.matchdays; c.lastSeason.starts = WM34.matchdays }
    assert.equal(unsettled(w, xc), true, `${seed}: x is unsettled`)
    assert.equal(unsettled(w, yc), false, `${seed}: the second best is not unsettled`)
    assert.equal(unsettled(w, tc), false, `${seed}: the third best is not unsettled`)
    const marked = marksOf(s)
    assert.equal(marked(x.id), false, `${seed}: unsettled unmarks x`)
    yStill(marked, `${seed}: unsettled`)
    assert.equal(marked(third.id), false, `${seed}: unsettled does not mark the third best in x's place`)
  }
  {
    const s = copy(base), w = s.world
    w.clubs[k].finance.budgetK = -1
    const marked = marksOf(s)
    assert.equal(marked(x.id), false, `${seed}: a budget of -1 unmarks x`)
    for (const c of Object.values(w.clones)) if (c.clubId === k) assert.equal(marked(c.id), false, `${seed}: a budget of -1 marks nobody at club ${k}`)
  }
  {
    const s = copy(base), w = s.world
    w.clubs[k].finance.saleOrder = { season: w.season, matchday: 1, left: 1, cloneId: null }
    const marked = marksOf(s)
    assert.equal(marked(x.id), false, `${seed}: a saleOrder unmarks x`)
    for (const c of Object.values(w.clones)) if (c.clubId === k) assert.equal(marked(c.id), false, `${seed}: a saleOrder marks nobody at club ${k}`)
  }
  {
    const s = copy(base), xc = s.world.clones[x.id]
    xc.birthSeason = s.world.season - 32
    const marked = marksOf(s)
    assert.equal(marked(x.id), false, `${seed}: age 32 unmarks x`)
    yStill(marked, `${seed}: age 32`)
    assert.equal(marked(third.id), true, `${seed}: age 32 lets the third best take x's place`)
  }
}

/**
 * MKT-078 (WM-95): the user, rich, bids for a marked clone x of an AI club. At floor - 1, for answer draws 0, 0.5 and 0.999,
 * the talks close not-for-sale with counterK null and the answer news has answer ended, end not-for-sale and no floor number;
 * at the floor the answer is feeAnswer's and never not-for-sale. A purchase opened before x was marked, or whose clone is no
 * longer marked, carries no hidden.notForSale and answers by feeAnswer.
 */
export function mkt078(): void {
  const seed = 'mkt-078'
  const base = career(seed), bw = base.world, user = bw.userClubId!
  const day0 = dayOf(base)
  const found = firstMarkedAi(bw, day0)
  assert.ok(found, `${seed}: a marked clone of an AI club`)
  const { x } = found!
  bw.clubs[user].finance.budgetK = RICH
  for (const u of [0, 0.5, 0.999]) {
    const s = copy(base), w = s.world, xc = w.clones[x.id]
    const floor = notForSaleFloorK(xc.marketValueK)
    assert.equal(dayOf(s).marked(xc), true, `${seed}: x is marked`)
    s.harness = { ...s.harness, answerU: () => u }
    ok(s, { type: 'open-negotiation', cloneId: xc.id, feeK: floor - 1 })
    const n = w.market!.negotiations.at(-1)!
    assert.equal(n.hidden.notForSale, true, `${seed}: u=${u} bid for marked x carries hidden.notForSale`)
    assert.notEqual(n.hidden.reservationK, null, `${seed}: u=${u} the AI seller drew a reservation price`)
    ok(s, { type: 'advance-window-day' })
    assert.deepEqual([n.status, n.end], ['closed', 'not-for-sale'], `${seed}: u=${u} an offer under the floor closes not-for-sale`)
    assert.equal(n.fee?.counterK, null, `${seed}: u=${u} no counter under the floor`)
    const item = (w.answers ?? []).find((a) => a.negotiationId === n.id)
    assert.ok(item, `${seed}: u=${u} the refused bid has an answer news item`)
    assert.equal(item!.answer, 'ended', `${seed}: u=${u} answer is ended`)
    assert.equal(item!.end, 'not-for-sale', `${seed}: u=${u} answer end is not-for-sale`)
    noNumber(item, floor, `${seed}: u=${u} answer news`)
  }
  for (const u of [0, 0.5, 0.999]) {
    const s = copy(base), w = s.world, xc = w.clones[x.id]
    const floor = notForSaleFloorK(xc.marketValueK)
    s.harness = { ...s.harness, answerU: () => u }
    ok(s, { type: 'open-negotiation', cloneId: xc.id, feeK: floor })
    const n = w.market!.negotiations.at(-1)!
    assert.equal(n.hidden.notForSale, true, `${seed}: u=${u} bid at the floor for marked x carries hidden.notForSale`)
    assert.notEqual(n.hidden.reservationK, null, `${seed}: u=${u} the AI seller drew a reservation price`)
    const expected = feeAnswer(n, false, u, null, null)
    xc.marketValueK = Math.round(xc.marketValueK * 1.05)   // a value that rises overnight refuses no bid that reached the floor
    ok(s, { type: 'advance-window-day' })
    checkFeeAnswer(n, expected, `${seed}: u=${u} at the floor`)
  }
  {
    const s = copy(base), w = s.world, xc = w.clones[x.id]
    const floor = notForSaleFloorK(xc.marketValueK)
    assert.ok(xc.contract, `${seed}: x has a contract`)
    const until = xc.contract.untilSeason, renewal = xc.contract.renewalWageK
    xc.contract.untilSeason = w.season
    delete xc.contract.renewalWageK
    assert.equal(dayOf(s).marked(xc), false, `${seed}: x is unmarked in his contract's last season`)
    const u = 0.999
    s.harness = { ...s.harness, answerU: () => u }
    ok(s, { type: 'open-negotiation', cloneId: xc.id, feeK: floor - 1 })
    const n = w.market!.negotiations.at(-1)!
    assert.ok(!n.hidden.notForSale, `${seed}: a purchase opened before the mark carries no hidden.notForSale`)
    assert.notEqual(n.hidden.reservationK, null, `${seed}: the AI seller drew a reservation price`)
    xc.contract.untilSeason = until
    if (renewal === undefined) delete xc.contract.renewalWageK
    else xc.contract.renewalWageK = renewal
    assert.equal(dayOf(s).marked(xc), true, `${seed}: x is marked again`)
    const expected = feeAnswer(n, false, u, null, null)
    ok(s, { type: 'advance-window-day' })
    checkFeeAnswer(n, expected, `${seed}: opened before the mark`)
    const item = (w.answers ?? []).find((a) => a.negotiationId === n.id)
    if (item) assert.notEqual(item.end, 'not-for-sale', `${seed}: a purchase opened before the mark never ends not-for-sale`)
  }
  {
    const s = copy(base), w = s.world, xc = w.clones[x.id]
    const floor = notForSaleFloorK(xc.marketValueK)
    const u = 0.999
    s.harness = { ...s.harness, answerU: () => u }
    ok(s, { type: 'open-negotiation', cloneId: xc.id, feeK: floor - 1 })
    const n = w.market!.negotiations.at(-1)!
    assert.equal(n.hidden.notForSale, true, `${seed}: a purchase opened while marked carries hidden.notForSale`)
    assert.notEqual(n.hidden.reservationK, null, `${seed}: the AI seller drew a reservation price`)
    assert.ok(xc.contract, `${seed}: x has a contract`)
    xc.contract.untilSeason = w.season
    delete xc.contract.renewalWageK
    assert.equal(dayOf(s).marked(xc), false, `${seed}: x is no longer marked`)
    const expected = feeAnswer(n, false, u, null, null)
    ok(s, { type: 'advance-window-day' })
    checkFeeAnswer(n, expected, `${seed}: a marked clone no longer marked`)
  }
}

/**
 * MKT-079 (WM-95): over seeds mkt-072 and mkt-072-1 with every AI club rich, the whole summer window is played walking away
 * from every bid: every AI purchase opened for a clone marked on that day carries hidden.notForSale and an offer and limit at
 * least his floor read before the day advanced; an AI club with no completed deal, renewal or budget change between two days
 * keeps the same marked set; and the market row and clone card of a marked AI clone read notForSale true, of an unmarked one false.
 */
export function mkt079(): void {
  for (const seed of ['mkt-072', 'mkt-072-1']) {
    const s = career(seed), w = s.world, user = w.userClubId!
    rich(w)
    const day0 = dayOf(s)
    const market = runQuery(s, { type: 'market', filter: {} }) as MarketView
    assert.equal(market.kind, 'market', `${seed}: market view`)
    const markedRow = market.rows.find((r) => {
      const c = w.clones[r.cloneId as CloneId]
      return c.clubId !== null && c.clubId !== user && day0.marked(c)
    })
    const unmarkedRow = market.rows.find((r) => {
      const c = w.clones[r.cloneId as CloneId]
      return c.clubId !== null && c.clubId !== user && !day0.marked(c)
    })
    assert.ok(markedRow, `${seed}: a marked AI clone in the market rows`)
    assert.ok(unmarkedRow, `${seed}: an unmarked AI clone in the market rows`)
    assert.equal(markedRow!.notForSale, true, `${seed}: the marked AI clone's market row reads notForSale`)
    assert.equal(unmarkedRow!.notForSale, false, `${seed}: the unmarked AI clone's market row reads notForSale false`)
    for (const [row, expected] of [[markedRow!, true], [unmarkedRow!, false]] as const) {
      const card = runQuery(s, { type: 'clone', cloneId: row.cloneId as CloneId }) as CloneCardView
      assert.equal(card.kind, 'clone-card', `${seed}: clone card of ${row.cloneId}`)
      assert.equal(card.row.notForSale, expected, `${seed}: clone ${row.cloneId}'s card row reads notForSale ${expected}`)
    }
    while (w.phase.kind === 'summer-window') {
      settle(s)
      const dayBefore = dayOf(s), dayNum = w.phase.day
      const markedBefore = new Map<ClubId, number[]>()
      for (const k of aiClubs(w)) {
        markedBefore.set(k, dayBefore.squad(k).filter((c) => dayBefore.marked(c)).map((c) => c.id).sort((a, b) => a - b))
      }
      const floors = new Map<number, number>()
      for (const c of Object.values(w.clones)) if (dayBefore.marked(c)) floors.set(c.id, notForSaleFloorK(c.marketValueK))
      const seen = new Set<number>((w.market?.negotiations ?? []).map((n) => n.id))
      const statusBefore = new Map<number, Negotiation['status']>((w.market?.negotiations ?? []).map((n) => [n.id, n.status]))
      const budgetBefore = new Map<ClubId, number>(), saleBefore = new Map<ClubId, string>()
      for (const k of aiClubs(w)) {
        budgetBefore.set(k, w.clubs[k].finance.budgetK)
        saleBefore.set(k, JSON.stringify(w.clubs[k].finance.saleOrder ?? null))
      }
      ok(s, { type: 'advance-window-day' })
      for (const n of w.market?.negotiations ?? []) {
        if (seen.has(n.id)) continue
        seen.add(n.id)
        if (n.kind !== 'purchase' || n.buyerId === user) continue
        const floor = floors.get(n.cloneId)
        if (floor === undefined) continue
        assert.equal(n.hidden.notForSale, true, `${seed}: day ${dayNum} bid ${n.id} for marked clone ${n.cloneId} carries hidden.notForSale`)
        assert.ok(n.fee !== null && n.fee.offerK >= floor, `${seed}: day ${dayNum} bid ${n.id}'s offer ${n.fee?.offerK} is at least the floor ${floor}`)
        assert.ok(n.hidden.limitK !== null && n.hidden.limitK >= floor, `${seed}: day ${dayNum} bid ${n.id}'s limit ${n.hidden.limitK} is at least the floor ${floor}`)
      }
      if (w.phase.kind !== 'summer-window') continue
      const dayAfter = dayOf(s), changed = new Set<ClubId>()
      for (const k of aiClubs(w)) {
        if (w.clubs[k].finance.budgetK !== budgetBefore.get(k)) changed.add(k)
        if (JSON.stringify(w.clubs[k].finance.saleOrder ?? null) !== saleBefore.get(k)) changed.add(k)
      }
      for (const n of w.market?.negotiations ?? []) {
        if (n.status !== 'completed' || statusBefore.get(n.id) === 'completed') continue
        changed.add(n.buyerId)
        if (n.sellerId !== null) changed.add(n.sellerId)
      }
      for (const k of aiClubs(w)) {
        if (changed.has(k)) continue
        const after = dayAfter.squad(k).filter((c) => dayAfter.marked(c)).map((c) => c.id).sort((a, b) => a - b)
        assert.deepEqual(after, markedBefore.get(k)!, `${seed}: day ${dayNum} club ${k}'s marks changed with no deal, renewal or budget change`)
      }
    }
  }
}
