// Rows of WM-92, WM-99, WM-109, WM-245: a clone who moved this season can be bought for next season. Then:
// the borrower of a clone on loan can buy him for next summer. Run by next-season.test.ts and specs/adapters/next-season.ts.
import assert from 'node:assert/strict'

import {
  placeFree,
  WM39, WM41, WM97, WM109, aiOpen, aiOpenFor, ageOf, ambitionZ, askEstimate, assertViewShape, benchCover, benchGain, buildDerived, buildPackIndex, cloneScore,
  committedK, createCareer, enterSummary, inTalks, joinChance, lendClone, limitBase, marketDay, matchdayTalks, moveParts, newScan, openNegotiation, pendingDecisions,
  pendingOf, releaseKeepsSquad, runQuery, saleKeepsSquad, schedule, seasonTaste, setClub, talksAllow, wageBillK,
  type Clone, type CloneCardView, type CloneId, type ClubId, type EngineEvent, type MarketNeed, type MarketView, type MatchResult, type Negotiation, type NegotiationsView,
  type NewspaperView, type PendingTransfer, type Session, type SquadView, type TransferNews, type TransfersView, type World,
} from '../src/index.ts'
import { openFor } from '../src/negotiation.ts'
import { slotValues } from '../src/strength.ts'
import { talksMarks } from '../src/views.ts'
import { copyOf, ok, refused, settle, toNextSummer } from './helpers.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const RICH = 5_000_000

const eligible = (w: World, c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
const squad = (w: World, k: ClubId | null) => Object.values(w.clones).filter((c) => c.clubId === k && eligible(w, c)).sort((a, b) => a.id - b.id)
const aiClubs = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const rich = (w: World, ks: readonly ClubId[]) => { for (const k of ks) Object.assign(w.clubs[k].finance, { budgetK: RICH, expectedRevenueK: RICH }) }
const view = <T>(s: Session, q: Record<string, unknown>): T => {
  const v = runQuery(s, q as Parameters<typeof runQuery>[1])
  assertViewShape(v)
  return v as T
}
/** A field of views and news; read through this so the file links before the field's type exists. */
const nextSeason = (x: unknown): unknown => (x as { nextSeason?: unknown } | null | undefined)?.nextSeason
/** The mark on a negotiation of a clone on loan at the buyer; read through this so the file links before the field's type exists. */
const loaned = (x: unknown): unknown => (x as { loaned?: unknown } | null | undefined)?.loaned
const newsOf = (events: readonly EngineEvent[]): TransferNews[] =>
  events.flatMap((e) => (e.type === 'transfer-news' ? [(e as Extract<EngineEvent, { type: 'transfer-news' }>).item] : []))
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`)
/** Every AI club's opening attempts on `s`, the callback recording the club, clone and need and refusing; `skip` leaves a clone out. */
function attempts(s: Session, today: number, matchday: boolean, skip?: (x: Clone) => boolean): { k: ClubId; x: Clone; need: MarketNeed }[] {
  const w = s.world, d = s.derived, out: { k: ClubId; x: Clone; need: MarketNeed }[] = []
  for (const k of aiClubs(w)) {
    aiOpen(w, d, k, marketDay(w, d), newScan(w), (x, need) => { out.push({ k, x, need }); return false }, today, { ...(matchday ? { matchday: true } : {}), ...(skip ? { skip } : {}) })
  }
  return out
}
/**
 * Club `k` brought by hand to `n` eligible clones: outfield free agents and AI-club clones join it (never a clone on loan, in
 * talks or with a pending transfer, nor one of `keep`), else its own outfield clones above their role's minimum leave to free
 * agency (never one on loan, in talks or with a pending transfer).
 */
function fillClub(w: World, k: ClubId, n: number, keep: readonly ClubId[] = []): void {
  const donors = () => [
    ...squad(w, null),
    ...aiClubs(w).filter((x) => x !== k && !keep.includes(x)).flatMap((x) => squad(w, x)),
  ].filter((c) => c.role !== 'P' && !c.loan && !inTalks(w, c.id) && !pendingOf(w, c.id))
  while (squad(w, k).length < n) {
    const c = donors()[0]
    assert.ok(c, `a clone to bring club ${k} to ${n}`)
    setClub(w, c, k)
    c.contract = { wageK: 10, untilSeason: w.season + 1, academy: false }
    c.freeSeasons = 0
  }
  while (squad(w, k).length > n) {
    const c = squad(w, k).reverse().find((x) => x.role !== 'P' && squad(w, k).filter((y) => y.role === x.role).length > WM41.roleMin[x.role] && !inTalks(w, x.id) && !x.loan)
    assert.ok(c, `a clone club ${k} can release to reach ${n}`)
    setClub(w, c, null)
    c.contract = null
  }
  assert.equal(squad(w, k).length, n)
}
/** The user's purchase of loaned clone `cloneId` from his owner, from the opening to the accept: seller's answer pinned to yes, terms at the ask, the clone's score 0. */
function buyLoaned(s: Session, cloneId: CloneId): Negotiation {
  const w = s.world, user = w.userClubId!, c = w.clones[cloneId], owner = c.loan?.ownerId ?? c.clubId!, feeK = c.marketValueK
  ok(s, { type: 'open-negotiation', cloneId, feeK })
  const n = w.market!.negotiations.at(-1)!
  assert.deepEqual([n.kind, n.cloneId, n.buyerId, n.sellerId], ['purchase', cloneId, user, owner])
  n.hidden.reservationK = feeK
  s.harness = { ...s.harness, answerU: (m) => (m.id === n.id ? 0 : undefined) }
  settle(s, new Set([n.id]))
  ok(s, { type: 'advance-window-day' })
  assert.deepEqual([n.stage, n.turn, n.fee!.agreedK], ['terms', 'buyer', feeK])
  n.hidden.score = 0
  ok(s, { type: 'accept', negotiationId: n.id })
  assert.equal(n.status, 'completed')
  return n
}
/** An AI-club clone other than `xId`'s owner to try to buy, in no talks, on loan or with a pending transfer. */
function otherTarget(s: Session, owner: ClubId, xId: CloneId): Clone {
  const w = s.world
  const y = aiClubs(w).filter((k) => k !== owner).flatMap((k) => squad(w, k))
    .filter((c) => c.id !== xId && !c.loan && c.contract !== null && !c.contract.academy && c.marketValueK <= 1_000_000 && !inTalks(w, c.id) && !pendingOf(w, c.id))
    .sort((a, b) => a.id - b.id)[0]
  assert.ok(y, 'an AI club clone to buy')
  return y
}
/** A pending purchase of a loaned clone for next summer, made by hand: the owner as seller, the buyer as borrower, `feeK` and 3 seasons at 100k. */
function pendingFor(w: World, cloneId: CloneId, buyerId: ClubId, sellerId: ClubId, feeK: number): PendingTransfer {
  const p: PendingTransfer = {
    cloneId, buyerId, sellerId, feeK, wageK: 100, years: 3, agreedSeason: w.season, agreedMatchday: 0, window: 'summer', season: w.season + 1, bidders: 1, nextSeason: true,
  }
  ;(w.pendingTransfers ??= []).push(p)
  return p
}

// ---------- careers ----------

/** One move of the career: the next matchday played or the next window day, every decision settled. */
function step(s: Session): EngineEvent[] {
  settle(s)
  const p = s.world.phase
  assert.ok(p.kind === 'matchday' || p.kind === 'summer-window' || p.kind === 'winter-window', `unexpected phase ${JSON.stringify(p)}`)
  return ok(s, { type: p.kind === 'matchday' ? 'play-matchday' : 'advance-window-day' })
}
/** Whether the career is at the phase of matchday `n`, about to be played (a function, so no assertion before narrows the phase). */
const atPhase = (s: Session, n: number): boolean => s.world.phase.kind === 'matchday' && s.world.phase.next === n
/** play-matchday after settling every other decision. */
function play(s: Session, keep: ReadonlySet<number> = new Set()): EngineEvent[] {
  settle(s, keep)
  return ok(s, { type: 'play-matchday' })
}
const worlds = new Map<string, World>()
const copy = (w: World): Session => copyOf(pack, w, { boardKeepsUser: true })
/** The 20-club career on `seed` after auto-complete-draft: summer-window day 1 of season 1, a fresh copy each call. */
function career(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s), JSON.stringify(s))
  ok(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s
}
/** The career on `seed` at the phase of matchday `n` of season 1, every reply walked away from on the way; a fresh copy each call. */
function atMatchday(seed: string, n: number): Session {
  const key = `${seed}:${n}`
  if (!worlds.has(key)) {
    const s = career(seed)
    while (!(s.world.phase.kind === 'matchday' && s.world.phase.next === n)) step(s)
    worlds.set(key, s.world)
  }
  return copy(worlds.get(key)!)
}
/** AI clubs' settled clones (no refusal, WM-97) in no talks, not moved this season, whose sale keeps their club legal; by market value highest first. */
function targets(w: World): Clone[] {
  return aiClubs(w).flatMap((k) => squad(w, k))
    .filter((c) => ambitionZ(c) <= 0.5 && c.joinedSeason !== w.season && !inTalks(w, c.id) && releaseKeepsSquad(w, c) && c.contract !== null && !c.contract.academy)
    .sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)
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

/**
 * NXT-001 (WM-92, WM-99, WM-245): at summer-window day 1 the user's purchase of a clone who moved this season opens, his talks
 * marked next season and no loan offer on his card; agreed the next day it is a pending transfer for summer season 2 marked
 * nextSeason, the fee committed and the budget untouched, told as a deal with no answer; the views carry the mark; a second
 * moved clone whose purchase the clone agrees overnight at the user's wage is answered completed for next summer; the first
 * clone stays at the seller through the season and joins the user as summer-window day 1 of season 2 opens.
 */
export function nxt001(): void {
  // the row's own seed nxt-001; the board keeps the user (boardKeepsUser), so the sacking that moved it to nxt-001-5 no longer ends the walk
  const s = career('nxt-001'), w = s.world, user = w.userClubId!
  rich(w, [user])
  const [x, z] = targets(w)
  assert.ok(x && z, 'two AI clubs\' settled targets')
  const seller = x.clubId!, feeK = x.marketValueK, feeZ = z.marketValueK
  x.joinedSeason = w.season   // he moved this season
  z.joinedSeason = w.season
  assert.deepEqual(talksMarks(w, [x]).get(x.id), { others: 0, agreed: false, bar: null, nextSeason: true })
  const card0 = view<CloneCardView>(s, { type: 'clone', cloneId: x.id })
  assert.deepEqual(card0.talks, { others: 0, agreed: false, bar: null, nextSeason: true })
  assert.equal(card0.loanOffer?.refusal, null, 'the loan ask of a clone who joined his club this season opens')

  ok(s, { type: 'open-negotiation', cloneId: x.id, feeK })
  const n = w.market!.negotiations.at(-1)!
  assert.deepEqual([n.kind, n.cloneId, n.buyerId, n.sellerId], ['purchase', x.id, user, seller])
  const openView = view<NegotiationsView>(s, { type: 'negotiations' })
  const openItem = openView.items.find((i) => i.negotiationId === n.id)
  assert.ok(openItem, 'the purchase is listed among the user\'s open negotiations')
  assert.deepEqual([openItem.side, nextSeason(openItem)], ['buyer', true])
  ok(s, { type: 'open-negotiation', cloneId: z.id, feeK: feeZ })
  const nz = w.market!.negotiations.at(-1)!
  assert.equal(nz.cloneId, z.id)
  n.hidden.reservationK = feeK
  nz.hidden.reservationK = feeZ
  s.harness = { answerU: (m) => (m.id === n.id || m.id === nz.id ? 0 : undefined) }   // the answer draws pinned to a yes
  settle(s, new Set([n.id, nz.id]))
  ok(s, { type: 'advance-window-day' })
  assert.deepEqual([nz.stage, nz.turn, nz.fee!.agreedK], ['terms', 'buyer', feeZ], 'z\'s seller agreed the fee')
  assert.deepEqual([w.phase, n.stage, n.turn, n.fee!.agreedK], [{ kind: 'summer-window', day: 2 }, 'terms', 'buyer', feeK], 'the seller agreed the fee')
  const wageK = n.terms!.askWageK, years = n.terms!.offerYears ?? n.terms!.demandYears
  const budgetBefore = w.clubs[user].finance.budgetK
  const events = ok(s, { type: 'accept', negotiationId: n.id })
  assert.equal(n.status, 'completed')
  assert.equal(w.clones[x.id].clubId, seller, 'he stays at the selling club')
  const p = w.pendingTransfers?.find((t) => t.cloneId === x.id)
  assert.ok(p, 'a pending transfer for the moved clone')
  const bidders = p.bidders
  assert.ok(bidders >= 1, `bidders ${bidders}`)
  assert.deepEqual(p, {
    cloneId: x.id, buyerId: user, sellerId: seller, feeK, wageK, years, agreedSeason: 1, agreedMatchday: 0, window: 'summer', season: 2, bidders, nextSeason: true,
  })
  assert.equal(committedK(w, user), feeK)
  assert.equal(w.clubs[user].finance.budgetK, budgetBefore, 'the budget is unchanged by the accept')
  const acceptDay = w.phase.kind === 'summer-window' ? w.phase.day : -1
  const forX = newsOf(events).filter((i) => i.cloneId === x.id)
  assert.equal(forX.length, 1, `one transfer-news item for x: ${JSON.stringify(forX)}`)
  const pre = forX[0]
  assert.deepEqual([pre.kind, pre.window, pre.day, pre.joins, nextSeason(pre)], ['pre-agreement', 'summer', acceptDay, { window: 'summer', season: 2 }, true])
  assert.equal(newsOf(events).some((i) => i.cloneId === x.id && i.kind === 'purchase'), false, 'no purchase item for x')
  // the user's own accept is told as a deal, with no answer (WM-113, as NWS-029)
  assert.equal((w.answers ?? []).some((a) => a.negotiationId === n.id && a.answer === 'completed'), false, 'no completed answer for the user\'s accept')

  const ended = view<NegotiationsView>(s, { type: 'negotiations' }).ended.find((i) => i.negotiationId === n.id)
  assert.ok(ended, 'the negotiation is listed among the ended ones')
  assert.deepEqual([ended.joins, nextSeason(ended)], [{ window: 'summer', season: 2 }, true])
  const sq = view<SquadView>(s, { type: 'squad', clubId: user })
  const arrival = sq.arrivals.find((a) => a.row.cloneId === x.id)
  assert.ok(arrival, 'x is among the squad\'s pending arrivals')
  assert.equal(nextSeason(arrival), true)
  const card1 = view<CloneCardView>(s, { type: 'clone', cloneId: x.id })
  assert.deepEqual(card1.pending, { direction: 'in', window: 'summer', season: 2, clubId: seller, nextSeason: true })
  const transferItem = view<TransfersView>(s, { type: 'transfers' }).items.find((i) => i.kind === 'pre-agreement' && i.cloneId === x.id)
  assert.ok(transferItem, 'the transfers view holds the pre-agreement')
  assert.equal(nextSeason(transferItem), true)

  // the clone's yes to the user's terms is an answer; z agrees overnight to twice his demand, and the newspaper's answer
  // names next summer
  nz.hidden.score = 0   // no refusal (WM-97)
  ok(s, { type: 'counter', negotiationId: nz.id, wageK: 2 * nz.terms!.demandWageK, years: nz.terms!.demandYears })
  settle(s, new Set([nz.id]))
  ok(s, { type: 'advance-window-day' })
  assert.equal(nz.status, 'completed', `z's talks: ${nz.status} ${nz.stage} ${nz.end ?? ''}`)
  const pz = pendingOf(w, z.id)
  assert.deepEqual([pz?.window, pz?.season, pz?.nextSeason], ['summer', 2, true])
  const told = view<NewspaperView>(s, { type: 'newspaper' }).answers.find((a) => a.negotiationId === nz.id)
  assert.ok(told, 'the newspaper holds z\'s answer')
  assert.deepEqual([told.answer, told.joins, nextSeason(told)], ['completed', { window: 'summer', season: 2 }, true])

  const pendingBefore = structuredClone(p)
  while (!(w.phase.kind === 'winter-window' && w.phase.day === 1)) step(s)
  assert.equal(w.clones[x.id].clubId, seller, 'x is still at the seller at winter-window day 1')
  assert.deepEqual(w.pendingTransfers?.find((t) => t.cloneId === x.id), pendingBefore, 'the pending transfer is unchanged at winter-window day 1')

  settle(s)
  toSummary(s)
  toNextSummer(s)
  assert.equal(w.season, 2)
  const x2 = w.clones[x.id]
  assert.equal(x2.clubId, user, 'x is at the user\'s club in season 2')
  assert.equal(x2.joinedSeason, 2)
  assert.equal(pendingOf(w, x.id), undefined, 'no pending transfer is left for x')
  const bought = (w.news ?? []).find((i) => i.kind === 'purchase' && i.cloneId === x.id && i.season === 2)
  assert.ok(bought, 'a purchase item for x in season 2')
  assert.deepEqual([bought.window, bought.day, bought.feeK, bought.fromClubId, bought.toClubId], ['summer', 1, feeK, seller, user])
}

/**
 * NXT-002 (WM-92, WM-99, WM-245): on matchday 18 the user accepts the asks of two purchases: of a clone who moved this season a
 * pending transfer for summer season 2 marked nextSeason with its pre-agreement item, while the ordinary deal is a pending transfer
 * for this winter window with no nextSeason key; as winter-window day 1 opens the ordinary deal moves and the marked one stays.
 */
export function nxt002(): void {
  // the row's own seed g17e; the board keeps the user (boardKeepsUser), so the sacking that moved it to g17e-50 no longer ends the walk
  const s = atMatchday('g17e', 17), w = s.world, user = w.userClubId!
  rich(w, [user])
  const [x, y] = targets(w)
  assert.ok(x && y, 'two AI clubs\' settled targets')
  const sellerX = x.clubId!
  x.joinedSeason = 1
  assert.notEqual(y.joinedSeason, 1)
  // the fees at their market values when the offers open (the matchday played moves the values)
  const feeX = x.marketValueK, feeY = y.marketValueK
  ok(s, { type: 'open-negotiation', cloneId: x.id, feeK: feeX })
  const nx = w.market!.negotiations.at(-1)!
  ok(s, { type: 'open-negotiation', cloneId: y.id, feeK: feeY })
  const ny = w.market!.negotiations.at(-1)!
  assert.deepEqual([nx.cloneId, ny.cloneId], [x.id, y.id])
  nx.hidden.reservationK = feeX
  ny.hidden.reservationK = feeY
  // both seller answers pinned to a yes; and both clones' taste, since the new prices moved the market and y refused the move (WM-97)
  s.harness = { answerU: (m) => (m.id === nx.id || m.id === ny.id ? 0 : undefined), taste: (m) => (m.id === nx.id || m.id === ny.id ? 20 : undefined) }
  play(s, new Set([nx.id, ny.id]))
  assert.deepEqual([w.phase, nx.stage, nx.turn, nx.fee!.agreedK, ny.stage, ny.turn, ny.fee!.agreedK],
    [{ kind: 'matchday', next: 18 }, 'terms', 'buyer', feeX, 'terms', 'buyer', feeY], 'both fees agreed')
  const ex = ok(s, { type: 'accept', negotiationId: nx.id })
  const ey = ok(s, { type: 'accept', negotiationId: ny.id })
  const px = w.pendingTransfers?.find((p) => p.cloneId === x.id), py = w.pendingTransfers?.find((p) => p.cloneId === y.id)
  assert.ok(px && py, 'both pending transfers')
  assert.deepEqual([px.window, px.season, px.agreedMatchday, nextSeason(px)], ['summer', 2, 18, true])
  assert.deepEqual([py.window, py.season, py.agreedMatchday], ['winter', 1, 18])
  assert.equal(Object.hasOwn(py, 'nextSeason'), false, 'y\'s pending transfer carries no nextSeason key')
  const itemX = newsOf(ex).find((i) => i.kind === 'pre-agreement' && i.cloneId === x.id)
  assert.ok(itemX, 'x\'s pre-agreement item')
  assert.deepEqual([itemX.window, itemX.day, itemX.joins, nextSeason(itemX)], ['season', 18, { window: 'summer', season: 2 }, true])
  const itemY = newsOf(ey).find((i) => i.kind === 'pre-agreement' && i.cloneId === y.id)
  assert.ok(itemY, 'y\'s pre-agreement item')
  assert.deepEqual([itemY.window, itemY.day, itemY.joins], ['season', 18, { window: 'winter', season: 1 }])
  assert.equal(Object.hasOwn(itemY, 'nextSeason'), false, 'y\'s pre-agreement item carries no nextSeason key')
  const transfers = view<TransfersView>(s, { type: 'transfers' })
  const viewX = transfers.items.find((i) => i.kind === 'pre-agreement' && i.cloneId === x.id)
  const viewY = transfers.items.find((i) => i.kind === 'pre-agreement' && i.cloneId === y.id)
  assert.ok(viewX && viewY, 'the transfers view holds both pre-agreements')
  assert.deepEqual([nextSeason(viewX), nextSeason(viewY)], [true, false])

  while (!(w.phase.kind === 'winter-window' && w.phase.day === 1)) step(s)
  assert.equal(w.clones[y.id].clubId, user, 'y is at the user\'s club as winter-window day 1 opens')
  assert.equal(w.clones[x.id].clubId, sellerX, 'x is still at his seller')
  assert.deepEqual(w.pendingTransfers?.find((p) => p.cloneId === x.id), px, 'x\'s pending transfer is unchanged')
}

/**
 * NXT-003 (WM-109): AI clubs treat a clone who moved this season as no candidate on a window day or on matchdays 1-19, and as any
 * other club clone on a matchday after the winter window: on matchday 25 at least one club tries one; with the clones unmarked the
 * control tries club clones too.
 */
export function nxt003(): void {
  // one career, snapshots at summer-window day 2, matchday 10 and matchday 25
  // the row's own seed nxt-003; the board keeps the user (boardKeepsUser), so the sacking that moved it to nxt-003-3 no longer ends the walk
  const s = career('nxt-003'), w = s.world
  step(s)
  assert.deepEqual(w.phase, { kind: 'summer-window', day: 2 })
  settle(s)
  const snapA = structuredClone(w)
  while (!atPhase(s, 10)) step(s)
  settle(s)
  assert.deepEqual(w.phase, { kind: 'matchday', next: 10 })
  const snapB = structuredClone(w)
  while (!atPhase(s, 25)) step(s)
  settle(s)
  assert.deepEqual(w.phase, { kind: 'matchday', next: 25 })
  const snapC = structuredClone(w)

  /** A session on `snap`; every club clone marked as joined this season when `mark` is true, derived rebuilt. */
  const copyOf = (snap: World, mark: boolean): Session => {
    const ww = structuredClone(snap)
    if (mark) for (const c of Object.values(ww.clones)) if (c.clubId !== null) c.joinedSeason = ww.season
    return { pack, world: ww, derived: buildDerived(ww), journal: [], version: 0 }
  }
  /** Every AI club's opening attempts on `ss`, the callback recording the club, clone, clone's club and need and refusing. */
  const run = (ss: Session, today: number, matchday: boolean): { k: ClubId; cloneId: CloneId; clubId: number | null; need: string }[] => {
    const out: { k: ClubId; cloneId: CloneId; clubId: number | null; need: string }[] = []
    const ww = ss.world, d = ss.derived
    for (const k of aiClubs(ww)) {
      aiOpen(ww, d, k, marketDay(ww, d), newScan(ww), (x, need) => {
        out.push({ k, cloneId: x.id, clubId: x.clubId, need: need.kind })
        return false
      }, today, matchday ? { matchday: true } : {})
    }
    return out
  }

  const a = copyOf(snapA, true), b = copyOf(snapB, true), c = copyOf(snapC, true)
  const attemptsA = run(a, 2, false), attemptsB = run(b, 10, true)
  assert.equal(attemptsA.some((t) => t.clubId !== null), false, `summer-window day 2 tried a club clone: ${JSON.stringify(attemptsA)}`)
  assert.equal(attemptsB.some((t) => t.clubId !== null), false, `matchday 10 tried a club clone: ${JSON.stringify(attemptsB)}`)
  const control = run(copyOf(snapC, false), 25, true)
  assert.ok(control.some((t) => t.clubId !== null), 'the control on matchday 25 tries club clones')
  const attemptsC = run(c, 25, true)
  assert.ok(attemptsC.some((t) => t.clubId !== null), 'matchday 25 tries a club clone who moved this season')
  for (const t of attemptsC.filter((x) => x.clubId !== null)) {
    assert.equal(c.world.clones[t.cloneId].joinedSeason, c.world.season, `attempt on clone ${t.cloneId} joinedSeason ${c.world.clones[t.cloneId].joinedSeason}`)
  }
}

/**
 * NXT-004 (WM-92, WM-99): a clone who joined his club this season may be asked for on loan and listed for sale; once lent
 * this season the loan ask is refused lent-this-season and his card names it; the market's talks mark carries nextSeason true, and
 * an AI club's bid for the user's moved clone is listed with nextSeason true; a settled clone carries no next-season mark.
 */
export function nxt004(): void {
  const s = career('nxt-004'), w = s.world, user = w.userClubId!
  step(s)
  assert.deepEqual(w.phase, { kind: 'summer-window', day: 2 })
  settle(s)
  const x = Object.values(w.clones)
    .filter((c) => c.clubId !== null && c.clubId !== user && eligible(w, c) && c.joinedSeason !== w.season && !inTalks(w, c.id) && !pendingOf(w, c.id)
      && !c.loan && c.contract !== null && !c.contract.academy)
    .sort((a, b) => a.id - b.id)[0]
  assert.ok(x, 'an AI club\'s settled eligible clone in no talks')
  x.joinedSeason = 1
  s.derived = buildDerived(w)
  assert.equal(view<CloneCardView>(s, { type: 'clone', cloneId: x.id }).loanOffer?.refusal, null, 'the loan ask of a clone who joined this season is open')
  const mark = view<MarketView>(s, { type: 'market', filter: {} }).talks.find((m) => m.cloneId === x.id)
  assert.deepEqual(mark, { cloneId: x.id, others: 0, agreed: false, bar: null, nextSeason: true })

  const sLent = copy(w)
  sLent.world.clones[x.id].lentSeason = sLent.world.season
  sLent.derived = buildDerived(sLent.world)
  assert.equal(view<CloneCardView>(sLent, { type: 'clone', cloneId: x.id }).loanOffer?.refusal, 'lent-this-season', 'once lent this season his card\'s loanOffer is refused lent-this-season')
  refused(sLent, { type: 'open-negotiation', cloneId: x.id, loanShare: 0 }, 'lent-this-season')

  ok(s, { type: 'open-negotiation', cloneId: x.id, loanShare: 0 })
  const opened = w.market?.negotiations.at(-1)
  assert.deepEqual(opened && [opened.kind, opened.cloneId, opened.buyerId, opened.status], ['loan', x.id, user, 'open'], 'the loan ask of a clone who joined this season opens')

  const u = Object.values(w.clones).filter((c) => c.clubId === user && eligible(w, c) && !c.contract?.academy).sort((a, b) => a.id - b.id)[0]
  assert.ok(u, 'the user\'s first eligible non-academy clone')
  u.joinedSeason = w.season
  ok(s, { type: 'set-listed', cloneId: u.id, listed: true })
  assert.equal(w.clones[u.id].listed, true, 'set-listed lists a clone who joined the user\'s club this season')
  assert.equal(view<CloneCardView>(s, { type: 'clone', cloneId: u.id }).row.listed, true, 'his card shows Listed')
  const k = aiClubs(w).find((j) => w.clubs[j].finance.budgetK >= 0)
  assert.ok(k !== undefined, 'an AI club with a budget of 0 or more')
  openNegotiation(s, k, u.id, { feeK: u.marketValueK }, { limitK: 10 * u.marketValueK, need: { kind: 'bench', cloneId: u.id } }, marketDay(w, s.derived))
  const bid = view<NegotiationsView>(s, { type: 'negotiations' }).items.find((n) => n.cloneId === u.id && n.side === 'seller')
  assert.ok(bid, 'the AI club\'s bid for the user\'s clone is listed')
  assert.equal(nextSeason(bid), true)

  const y = Object.values(w.clones)
    .filter((c) => c.clubId !== null && c.clubId !== user && c.id !== x.id && c.joinedSeason !== w.season && !inTalks(w, c.id) && !pendingOf(w, c.id)
      && !c.loan && eligible(w, c))
    .sort((a, b) => a.id - b.id)[0]
  assert.ok(y, 'a second AI club clone not moved and not in talks')
  const markY = talksMarks(w, [y]).get(y.id)
  assert.ok(markY === undefined || nextSeason(markY) === false, `y's talks mark: ${JSON.stringify(markY)}`)
}

/**
 * NXT-005: the user, borrower of a clone on loan, may open a purchase with his owner at summer-window day 1; his card and
 * talks mark read next season with no loan offer, his own loan ask is refused own-clone and his pre-contract refused not-expiring
 * (he is not expiring), the purchase opens with the owner as seller and no own facts; agreed the next day it is a pending transfer
 * for summer season 2 marked nextSeason and loaned, the loan, shirt, wage split and budget unchanged, the fee committed; the ended
 * view carries loaned and nextSeason; at next summer the loan returns him to his owner and the purchase moves him back to the
 * borrower with the purchase item and both card moves.
 */
export function nxt005(): void {
  const s = career('nxt-005'), w = s.world, user = w.userClubId!
  rich(w, [user, ...aiClubs(w)])
  const x = targets(w)[0]
  assert.ok(x, 'an AI club\'s settled target to lend')
  const owner = x.clubId!, feeK = x.marketValueK
  lendClone(w, x, user, 50)
  s.derived = buildDerived(w)
  const cx = w.clones[x.id]
  assert.equal(cx.clubId, user)
  assert.equal(cx.joinedSeason, 1)
  assert.deepEqual(cx.loan, { ownerId: owner, share: 50, ownerMatches: null })
  const card0 = view<CloneCardView>(s, { type: 'clone', cloneId: x.id })
  assert.deepEqual(card0.loan, { ownerId: owner, borrowerId: user, share: 50, untilSeason: 1, endCostK: Math.round((cx.contract!.wageK * 50) / 100) * 38, endRefusal: null })
  assert.equal(card0.loanOffer, null)
  assert.deepEqual(card0.talks, { others: 0, agreed: false, bar: null, nextSeason: true })
  assert.deepEqual(talksMarks(w, [cx]).get(cx.id), { others: 0, agreed: false, bar: null, nextSeason: true })
  refused(s, { type: 'open-negotiation', cloneId: x.id, loanShare: 0 }, 'own-clone')
  const pre = copy(w)
  pre.world.phase = { kind: 'winter-window', day: 1 }
  refused(pre, { type: 'open-negotiation', cloneId: x.id, wageK: 100, years: 2, preContract: true }, 'not-expiring')

  ok(s, { type: 'open-negotiation', cloneId: x.id, feeK })
  const n = w.market!.negotiations.at(-1)!
  assert.deepEqual([n.kind, n.cloneId, n.buyerId, n.sellerId], ['purchase', x.id, user, owner])
  assert.ok((n.hidden.reservationK ?? 0) > 0, `the owner's reservation price: ${n.hidden.reservationK}`)
  const openItem = view<NegotiationsView>(s, { type: 'negotiations' }).items.find((i) => i.negotiationId === n.id)
  assert.ok(openItem, 'the purchase is listed among the user\'s open negotiations')
  assert.deepEqual([openItem.side, nextSeason(openItem), loaned(openItem)], ['buyer', true, true])
  assert.equal(openItem.facts?.own, null, 'a loanee bought by his borrower has no own facts')
  n.hidden.reservationK = feeK
  s.harness = { answerU: (m) => (m.id === n.id ? 0 : undefined) }
  settle(s, new Set([n.id]))
  ok(s, { type: 'advance-window-day' })
  assert.deepEqual([w.phase, n.stage, n.turn, n.fee!.agreedK], [{ kind: 'summer-window', day: 2 }, 'terms', 'buyer', feeK])
  const wageK = n.terms!.askWageK, years = n.terms!.offerYears ?? n.terms!.demandYears
  n.hidden.score = 0
  const bills = { user: wageBillK(w, user), owner: wageBillK(w, owner) }
  const before = { budgetK: w.clubs[user].finance.budgetK, clubId: cx.clubId, loan: structuredClone(cx.loan), shirt: cx.shirt }
  const events = ok(s, { type: 'accept', negotiationId: n.id })
  assert.equal(n.status, 'completed')
  const p = pendingOf(w, x.id)
  assert.ok(p, 'a pending transfer for the loaned clone')
  assert.deepEqual(p, {
    cloneId: x.id, buyerId: user, sellerId: owner, feeK, wageK, years, agreedSeason: 1, agreedMatchday: 0, window: 'summer', season: 2, bidders: 1, nextSeason: true,
  })
  assert.equal(committedK(w, user), feeK)
  assert.equal(w.clubs[user].finance.budgetK, before.budgetK, 'the budget is unchanged by the accept')
  assert.equal(cx.clubId, before.clubId, 'he stays in the borrower\'s squad')
  assert.deepEqual(cx.loan, before.loan, 'the loan is unchanged')
  assert.equal(cx.shirt, before.shirt, 'his shirt is unchanged')
  assert.equal(wageBillK(w, user), bills.user, 'the borrower\'s wage bill is unchanged')
  assert.equal(wageBillK(w, owner), bills.owner, 'the owner\'s wage bill is unchanged')
  const forX = newsOf(events).filter((i) => i.cloneId === x.id)
  assert.equal(forX.length, 1, `one transfer-news item for x: ${JSON.stringify(forX)}`)
  const preItem = forX[0]
  assert.deepEqual([preItem.kind, preItem.window, preItem.day, preItem.fromClubId, preItem.toClubId, preItem.feeK, preItem.wageK, preItem.years, preItem.bidders, preItem.joins, nextSeason(preItem)],
    ['pre-agreement', 'summer', 2, owner, user, feeK, wageK, years, 1, { window: 'summer', season: 2 }, true])
  assert.equal(newsOf(events).some((i) => i.cloneId === x.id && i.kind === 'purchase'), false, 'no purchase item for x')
  const card1 = view<CloneCardView>(s, { type: 'clone', cloneId: x.id })
  assert.deepEqual(card1.pending, { direction: 'in', window: 'summer', season: 2, clubId: owner, nextSeason: true })
  const ended = view<NegotiationsView>(s, { type: 'negotiations' }).ended.find((i) => i.negotiationId === n.id)
  assert.ok(ended, 'the negotiation is listed among the ended ones')
  assert.deepEqual([nextSeason(ended), loaned(ended), ended.joins], [true, true, { window: 'summer', season: 2 }])
  refused(s, { type: 'open-negotiation', cloneId: x.id, feeK }, 'clone-in-talks')

  settle(s)
  toSummary(s)
  toNextSummer(s)
  assert.deepEqual([w.season, w.phase], [2, { kind: 'summer-window', day: 1 }])
  const x2 = w.clones[x.id]
  assert.equal(x2.clubId, user, 'x is back at the borrower in season 2')
  assert.equal(x2.loan, undefined)
  assert.equal(x2.joinedSeason, 2)
  assert.equal(pendingOf(w, x.id), undefined, 'no pending transfer is left for x')
  assert.deepEqual(x2.contract, { wageK, untilSeason: 2 + years - 1, academy: false })
  const card2 = view<CloneCardView>(s, { type: 'clone', cloneId: x.id })
  assert.equal(card2.loan, null)
  assert.deepEqual(card2.transfers, [
    { season: 2, window: 'rollover', day: 0, fromClubId: user, toClubId: owner, feeK: 0, loan: 'return' },
    { season: 2, window: 'summer', day: 1, fromClubId: owner, toClubId: user, feeK },
  ])
  const news = w.news ?? []
  const ret = news.find((i) => i.kind === 'loan-return' && i.cloneId === x.id && i.season === 2)
  assert.ok(ret, 'a loan-return item for x in season 2')
  assert.deepEqual([ret.window, ret.day, ret.fromClubId, ret.toClubId, ret.share], ['rollover', 0, user, owner, 50])
  const bought = news.find((i) => i.kind === 'purchase' && i.cloneId === x.id && i.season === 2)
  assert.ok(bought, 'a purchase item for x in season 2')
  assert.deepEqual([bought.window, bought.day, bought.fromClubId, bought.toClubId, bought.feeK, bought.wageK, bought.years, bought.bidders],
    ['summer', 1, owner, user, feeK, wageK, years, 1])
}

/**
 * NXT-006 (WM-41): a borrower's loanee counts once in its squad. At 32 eligible clones including his loanee the borrower's
 * purchase of the loanee opens and completes (not squad-full), the market's counters hold squad 32 and no pending arrival, and
 * another purchase is refused squad-full; at 31 with the loanee pending another purchase opens, the counters holding squad 31
 * and no pending arrival; at 22 with him pending another clone of his role cannot be released.
 */
export function nxt006(): void {
  const base = career('nxt-006'), baseW = base.world, user = baseW.userClubId!
  const x0 = targets(baseW)[0]
  assert.ok(x0, 'an AI club\'s settled target to lend')
  const xId = x0.id, owner = x0.clubId!
  /** A copy of the career with x lent to the user, the clubs rich and the user brought to `n` eligible clones (x included). */
  const setup = (n: number): Session => {
    const s = copy(baseW), w = s.world
    rich(w, [user, ...aiClubs(w)])
    lendClone(w, w.clones[xId], user, 50)
    fillClub(w, user, n, [owner])
    s.derived = buildDerived(w)
    return s
  }

  // at 32 including x: x's purchase completes, another opens and has no free place 
  {
    const s = setup(32), w = s.world
    buyLoaned(s, xId)
    const counters = view<MarketView>(s, { type: 'market', filter: {} }).counters
    assert.ok(counters, 'the user\'s market counters')
    assert.deepEqual([counters.squad, counters.pendingArrivals], [32, 0])
    const y = otherTarget(s, owner, xId)
    ok(s, { type: 'open-negotiation', cloneId: y.id, feeK: y.marketValueK })
    const talks = w.market!.negotiations.at(-1)!
    assert.equal(talks.cloneId, y.id)
    assert.equal(placeFree(w, talks), false)   // the talks open, and an agreed deal would wait for a place
    assert.equal(placeFree(w, { ...talks, cloneId: xId }), true)   // the loanee holds his place already
    assert.equal(pendingOf(w, xId)?.nextSeason, true)
  }
  // at 31 including x pending: another purchase opens, the counters holding no pending arrival
  {
    const s = setup(31), w = s.world
    buyLoaned(s, xId)
    const y = otherTarget(s, owner, xId)
    ok(s, { type: 'open-negotiation', cloneId: y.id, feeK: y.marketValueK })
    const n = w.market!.negotiations.at(-1)!
    assert.deepEqual([n.kind, n.cloneId, n.buyerId], ['purchase', y.id, user])
    const counters = view<MarketView>(s, { type: 'market', filter: {} }).counters
    assert.ok(counters, 'the user\'s market counters')
    assert.deepEqual([counters.squad, counters.pendingArrivals], [31, 0])
  }
  // at 22 including x pending: another clone of x's role cannot be released
  {
    const s = setup(22), w = s.world
    buyLoaned(s, xId)
    const z = squad(w, user).find((c) => c.id !== xId && c.role === x0.role)
    assert.ok(z, 'another user clone of x\'s role')
    assert.equal(releaseKeepsSquad(w, z), false)
    const counters = view<MarketView>(s, { type: 'market', filter: {} }).counters
    assert.ok(counters, 'the user\'s market counters')
    assert.deepEqual([counters.squad, counters.pendingArrivals], [22, 0])
  }
}

/**
 * NXT-007 (WM-245): a pending purchase of a loaned clone with his owner as seller moves him at next summer's rollover: the
 * fee is paid, he is at the buyer with the agreed contract, no expiry item is published, and the buyer and owner budgets differ
 * from a twin with no pending transfer by the fee; a pending whose seller is not his owner lapses with no fee, leaving him at his
 * owner and no purchase item; a twin whose contract ends with no pending transfer expires to free agency; and a borrower's talk
 * left open to the season's last matchday closes deadline, the loan returns him to his owner, and any AI club and the user may
 * then open an ordinary purchase with that owner as seller.
 */
export function nxt007(): void {
  const base = career('nxt-007'), baseW = base.world, user = baseW.userClubId!
  const x0 = targets(baseW)[0]
  assert.ok(x0, 'an AI club\'s settled target to lend')
  const xId = x0.id, owner = x0.clubId!, feeK = x0.marketValueK
  /** A copy of the career with x lent to the user at share 50 and the user and owner budgets 5,000,000k and 16,000k. */
  const loanedBase = (): Session => {
    const s = copy(baseW), w = s.world
    lendClone(w, w.clones[xId], user, 50)
    w.clubs[user].finance.budgetK = RICH
    w.clubs[owner].finance.budgetK = 16_000
    s.derived = buildDerived(w)
    return s
  }

  // valid pending, his contract with the owner ending this season: the fee is paid, he signs for the buyer, no expiry item, and the budgets differ by the fee from the no-pending twin
  const sV = loanedBase(), wV = sV.world
  wV.clones[xId].contract = { ...wV.clones[xId].contract!, untilSeason: 1 }   // his contract with the owner ends this season
  pendingFor(wV, xId, user, owner, feeK)
  settle(sV)
  toSummary(sV)
  toNextSummer(sV)
  assert.deepEqual([wV.season, wV.phase], [2, { kind: 'summer-window', day: 1 }])
  const xV = wV.clones[xId]
  assert.equal(xV.clubId, user, 'x moves to the buyer at next summer')
  assert.equal(xV.loan, undefined)
  assert.equal(xV.joinedSeason, 2)
  assert.equal(pendingOf(wV, xId), undefined)
  assert.deepEqual(xV.contract, { wageK: 100, untilSeason: 4, academy: false })
  const newsV = wV.news ?? []
  assert.equal(newsV.some((i) => i.kind === 'expiry' && i.cloneId === xId && i.season === 2), false, 'no expiry item for x')
  const ret = newsV.find((i) => i.kind === 'loan-return' && i.cloneId === xId && i.season === 2)
  assert.ok(ret, 'a loan-return item for x in season 2')
  assert.deepEqual([ret.window, ret.day, ret.fromClubId, ret.toClubId, ret.share], ['rollover', 0, user, owner, 50])
  const bought = newsV.find((i) => i.kind === 'purchase' && i.cloneId === xId && i.season === 2)
  assert.ok(bought, 'a purchase item for x in season 2')
  assert.deepEqual([bought.window, bought.day, bought.fromClubId, bought.toClubId, bought.feeK, bought.wageK, bought.years, bought.bidders],
    ['summer', 1, owner, user, feeK, 100, 3, 1])
  const validUser = wV.clubs[user].finance.budgetK, validOwner = wV.clubs[owner].finance.budgetK

  // lapsed pending: a seller not his owner moves nothing and pays no fee
  const sL = loanedBase(), wL = sL.world
  pendingFor(wL, xId, user, 9999 as ClubId, feeK)
  settle(sL)
  toSummary(sL)
  toNextSummer(sL)
  const xL = wL.clones[xId]
  assert.equal(xL.clubId, owner, 'x stays at his owner')
  assert.equal(xL.loan, undefined)
  assert.equal(pendingOf(wL, xId), undefined)
  assert.equal((wL.news ?? []).some((i) => i.kind === 'purchase' && i.cloneId === xId && i.season === 2), false, 'no purchase item for the lapsed pending')
  assert.equal((wL.news ?? []).some((i) => i.kind === 'expiry' && i.cloneId === xId && i.season === 2), false, 'no expiry item for the lapsed pending')
  assert.equal(wL.clubs[user].finance.budgetK, validUser + feeK, 'the buyer pays no fee on a lapsed pending')
  assert.equal(wL.clubs[owner].finance.budgetK, validOwner - feeK, 'the owner receives no fee on a lapsed pending')

  // a twin with x's contract ending and no pending transfer expires him to free agency; the budgets are the no-pending twin's
  const sT = loanedBase(), wT = sT.world
  wT.clones[xId].contract = { ...wT.clones[xId].contract!, untilSeason: 1 }
  settle(sT)
  toSummary(sT)
  toNextSummer(sT)
  const xT = wT.clones[xId]
  assert.equal(xT.clubId, null)
  assert.equal(xT.contract, null)
  assert.equal(xT.loan, undefined)
  assert.equal(pendingOf(wT, xId), undefined)
  const expired = (wT.news ?? []).find((i) => i.kind === 'expiry' && i.cloneId === xId && i.season === 2)
  assert.ok(expired, 'an expiry item for x in season 2')
  assert.equal(expired.fromClubId, owner)
  assert.equal(wT.clubs[user].finance.budgetK, validUser + feeK, 'the no-pending twin pays no fee')
  assert.equal(wT.clubs[owner].finance.budgetK, validOwner - feeK, 'the no-pending twin receives no fee')

  // an open borrower's talk left to the last matchday closes deadline; the loan returns him to his owner, who may sell him to any club
  const sC = copy(baseW), wC = sC.world
  rich(wC, [user, ...aiClubs(wC)])
  lendClone(wC, wC.clones[xId], user, 50)
  sC.derived = buildDerived(wC)
  const feeC = wC.clones[xId].marketValueK
  ok(sC, { type: 'open-negotiation', cloneId: xId, feeK: feeC })
  const n = wC.market!.negotiations.at(-1)!
  assert.deepEqual([n.kind, n.buyerId, n.sellerId, n.cloneId], ['purchase', user, owner, xId])
  n.hidden.reservationK = feeC
  sC.harness = { answerU: (m) => (m.id === n.id ? 0 : undefined) }
  settle(sC, new Set([n.id]))
  ok(sC, { type: 'advance-window-day' })
  assert.deepEqual([wC.phase, n.stage, n.turn, n.fee!.agreedK], [{ kind: 'summer-window', day: 2 }, 'terms', 'buyer', feeC])
  matchdayTalks(sC, 38, true)
  assert.deepEqual([n.status, n.end], ['closed', 'deadline'])
  settle(sC)
  toSummary(sC)
  toNextSummer(sC)
  const xAfter = wC.clones[xId]
  assert.equal(xAfter.clubId, owner, 'x is back at his owner after the loan ends')
  assert.equal(xAfter.loan, undefined)
  assert.equal(pendingOf(wC, xId), undefined)
  assert.equal((wC.news ?? []).some((i) => i.kind === 'purchase' && i.cloneId === xId && i.season === 2), false, 'no purchase item after the talk closed')

  const sAI = copy(wC), wAI = sAI.world
  const C = aiClubs(wAI).find((k) => k !== owner)!
  assert.ok(C !== undefined, 'an AI club other than the owner')
  const feeAI = wAI.clones[xId].marketValueK
  assert.equal(talksAllow(openFor(wAI, xId), C, 'purchase', false), true, 'the AI club may open a purchase of x')
  openNegotiation(sAI, C, xId, { feeK: feeAI }, { limitK: 10 * feeAI, need: { kind: 'bench', cloneId: xId } }, marketDay(wAI, sAI.derived))
  const nC = wAI.market!.negotiations.at(-1)!
  assert.deepEqual([nC.kind, nC.buyerId, nC.sellerId, nC.cloneId], ['purchase', C, owner, xId])
  const sU = copy(wC), wU = sU.world
  wU.clubs[user].finance.budgetK = RICH
  ok(sU, { type: 'open-negotiation', cloneId: xId, feeK: feeAI })
  const nU = wU.market!.negotiations.at(-1)!
  assert.deepEqual([nU.kind, nU.buyerId, nU.sellerId, nU.cloneId], ['purchase', user, owner, xId])
}

/**
 * NXT-008 (WM-109): an AI borrower tries its own loanee on matchday 25 and no other club tries a clone on loan; at
 * summer-window day 2 and matchday 10, after lending the same clone, no club tries him. On matchday 25 the user's loanee is
 * tried by his borrower, the user has the seller's reply, the view carries loaned and nextSeason, and his accept completed on
 * the matchday is a pending transfer for next summer with the borrower as buyer and the user as seller, the loan unchanged.
 */
export function nxt008(): void {
  // the row's own seed g292, with the borrower and his loanee built by WM-109's and WM-110's own conditions on the loan (loanFits),
  // not looked for among the clones a club happens to try before the loan. That search also met an injured clone: his club prices him
  // as a reserve, his owner as a starter once he is lent (WM-94), and the fee went over the borrower's limit.
  // g292's career changed and holds no pair now; re-pinned to g292-4, the first seed after it with one.
  const base = atMatchday('g292-4', 25)
  settle(base)
  const w0 = base.world, user = w0.userClubId!
  assert.deepEqual(w0.phase, { kind: 'matchday', next: 25 })
  rich(w0, [user, ...aiClubs(w0)])
  const day0 = marketDay(w0, base.derived)
  // the same career on summer-window day 2 and on matchday 10
  const early = career('g292-4')
  step(early)
  assert.deepEqual(early.world.phase, { kind: 'summer-window', day: 2 })
  settle(early)
  const snapA = structuredClone(early.world)
  while (!atPhase(early, 10)) step(early)
  settle(early)
  assert.deepEqual(early.world.phase, { kind: 'matchday', next: 10 })
  const snapB = structuredClone(early.world)
  /** The other AI clubs' clones club `k` would take on its bench as matchday 25 is played, by id. */
  const wantedBy = (k: ClubId): Clone[] => {
    const bench = benchCover(base.derived, day0, k)
    if (!bench) return []
    return aiClubs(w0).filter((a) => a !== k).flatMap((a) => squad(w0, a))
      .filter((c) => !c.loan && c.contract !== null && !c.contract.academy && saleKeepsSquad(w0, c) && !inTalks(w0, c.id) && !pendingOf(w0, c.id))
      .filter((c) => {
        const { gain, starts } = benchGain(slotValues(base.derived, c.id), false, bench)
        return gain >= WM109.gainMin && !starts && joinChance(w0, base.derived, day0, k, c) >= WM109.joinBar.bench && cloneScore(w0, base.derived, day0, k, c, 0, 0).score >= WM97.refuseBelow
      })
      .sort((a, b) => a.id - b.id)
  }
  const byPopularity = aiClubs(w0).sort((a, b) => w0.clubs[a].popularity - w0.clubs[b].popularity || a - b)
  /** Whether `c`, on loan at `k` in `w`, starts nowhere there and would join it (WM-109's bench bar, WM-97's score): both read his owner, so after the loan. */
  const benchLoanee = (w: World, d: Session['derived'], day: ReturnType<typeof marketDay>, k: ClubId, c: Clone): boolean =>
    !(day.lineup(k)?.starters ?? []).includes(c.id) && joinChance(w, d, day, k, c) >= WM109.joinBar.bench && cloneScore(w, d, day, k, c, 0, 0).score >= WM97.refuseBelow
  /** Whether `c`, lent to `k` by his club on a copy, is its bench loanee (benchLoanee) and costs no more than `k`'s WM-110 bid limit. */
  const loanFits = (k: ClubId, c: Clone): boolean => {
    const t = copy(w0), w = t.world, cc = w.clones[c.id]
    lendClone(w, cc, k, 50)
    t.derived = buildDerived(w)
    const day = marketDay(w, t.derived)
    return benchLoanee(w, t.derived, day, k, cc) && askEstimate(w, t.derived, cc, day, k) <= limitBase(w, t.derived, day, k, cc, 0)
  }
  // a clone at the same club all season, so that the two earlier dates find him there and not on loan
  const settled = (c: Clone): boolean => c.joinedSeason === null && c.injuredFor === 0
    && [snapA, snapB].every((w) => w.clones[c.id]?.clubId === c.clubId && !w.clones[c.id].loan && w.clones[c.id].joinedSeason === null)
  /**
   * Whether club `k` has no open purchase of its own, whose clone would count in its bench cover, and room for one more clone under
   * WM-41's 32: its squad, its clones out on loan and its pending arrivals. A full club opens no talks.
   */
  const hasRoom = (k: ClubId): boolean => !(w0.market?.negotiations ?? []).some((n) => n.buyerId === k && n.status === 'open')
    && squad(w0, k).length + Object.values(w0.clones).filter((c) => c.loan?.ownerId === k).length
    + (w0.pendingTransfers ?? []).filter((p) => p.buyerId === k).length + 1 < WM41.max
  let pair: { B: ClubId; x: Clone } | null = null
  for (const k of byPopularity) {
    if (pair) break
    if (!hasRoom(k)) continue
    const x = wantedBy(k).filter(settled).find((c) => loanFits(k, c))
    if (x) pair = { B: k, x }
  }
  assert.ok(pair, 'an AI club and another AI club\'s clone it would take on its bench within its bid limit once he is lent to it')
  const { B, x } = pair, xId = x.id, A = x.clubId!

  // on matchday 25 the borrower tries its loanee, and no other club tries a clone on loan
  const s1 = copy(w0), w1 = s1.world
  assert.equal(w1.clones[xId].clubId, A)
  lendClone(w1, w1.clones[xId], B, 50)
  s1.derived = buildDerived(w1)
  // a club tries its best loanee alone, so B's other loanees are left out
  const att1 = attempts(s1, 25, true, (c) => c.loan !== undefined && c.clubId === B && c.id !== xId)
  const bx = att1.filter((t) => t.k === B && t.x.id === xId)
  assert.ok(bx.length > 0, `B tries its loanee x: ${JSON.stringify(att1.map((t) => [t.k, t.x.id, t.need.kind]))}`)
  assert.ok(bx.every((t) => t.need.kind === 'upgrade' || t.need.kind === 'bench'), `B's need for x: ${JSON.stringify(bx.map((t) => t.need.kind))}`)
  assert.equal(att1.filter((t) => t.x.id === xId).every((t) => t.k === B), true, 'only the borrower tries x')
  for (const t of att1) {
    const c = w1.clones[t.x.id]
    if (c.loan) assert.equal(t.k, c.clubId, `club ${t.k} tried loaned clone ${c.id} at ${c.clubId}`)
  }

  // summer-window day 2 and matchday 10: lending the same clone, no club tries him
  const noAttempt = (snap: World, today: number, matchday: boolean, label: string): void => {
    const s = copy(snap), w = s.world, u = w.userClubId!
    rich(w, [u, ...aiClubs(w)])
    const xc = w.clones[xId]
    assert.ok(xc, `${label}: x exists`)
    assert.equal(xc.clubId, A, `${label}: x is still at his club`)
    assert.equal(xc.loan, undefined, `${label}: x is not on loan`)
    assert.equal(xc.joinedSeason, null, `${label}: x joined no club this season`)
    lendClone(w, xc, B, 50)
    s.derived = buildDerived(w)
    const att = attempts(s, today, matchday)
    assert.equal(att.some((t) => t.x.id === xId), false, `${label}: no attempt on x: ${JSON.stringify(att.filter((t) => t.x.id === xId).map((t) => [t.k, t.need.kind]))}`)
  }
  noAttempt(snapA, 2, false, 'summer-window day 2')
  noAttempt(snapB, 10, true, 'matchday 10')

  // the user's loanee on matchday 25: his borrower tries him, the user is the seller and accepts, the deal is a pending transfer
  const su = copy(w0), wu = su.world, userU = wu.userClubId!
  /** On a copy with AI-club clone `c` signed by the user and lent to `k`: whether he is its bench loanee (benchLoanee), whether his estimated fee is within `k`'s WM-110 bid limit, and whether `k` tries him when only he may be tried. */
  const lentTo = (k: ClubId, c: Clone): { k: ClubId; c: Clone; bench: boolean; within: boolean; willing: boolean; tried: boolean } => {
    const t = copy(w0), w = t.world, cc = w.clones[c.id]
    setClub(w, cc, userU)
    lendClone(w, cc, k, 50)
    t.derived = buildDerived(w)
    const day = marketDay(w, t.derived)
    let tried = false
    aiOpen(w, t.derived, k, day, newScan(w), (y) => { tried ||= y.id === c.id; return false }, 25, { matchday: true, skip: (y) => y.id !== c.id })
    // WM-97: with his season taste and the harness's talks taste 0, he must not refuse the buyer when the terms open
    const willing = cloneScore(w, t.derived, day, k, cc, seasonTaste(w, cc.id), 0).score >= WM97.refuseBelow
    return { k, c, bench: benchLoanee(w, t.derived, day, k, cc), within: askEstimate(w, t.derived, cc, day, k) <= limitBase(w, t.derived, day, k, cc, 0), willing, tried }
  }
  // the AI clubs in ascending popularity, each with the other AI clubs' clones it would take on its bench once they are the user's, up to the first pair within the bid limit and the first above it
  let deal: { k: ClubId; c: Clone; tried: boolean } | null = null, above = 0
  for (const k of byPopularity) {
    if (deal && above > 0) break
    if (!hasRoom(k)) continue
    for (const c of wantedBy(k).filter((c) => c.id !== xId)) {
      if (deal && above > 0) break
      const t = lentTo(k, c)
      if (!t.bench) continue
      if (t.within) { if (t.willing) deal ??= t; continue }
      above++
      assert.equal(t.tried, false, `club ${k} tries user clone ${c.id} above its bid limit`)
    }
  }
  assert.ok(deal, 'a user clone an AI club would take on its bench within its bid limit')
  assert.ok(above > 0, 'a clone above his borrower\'s bid limit')
  assert.ok(deal.tried, `club ${deal.k} tries its loanee ${deal.c.id}`)
  const u = deal.c, V = deal.k
  const uId = u.id
  setClub(wu, wu.clones[uId], userU)
  lendClone(wu, wu.clones[uId], V, 50)
  su.derived = buildDerived(wu)
  su.harness = { taste: () => 0 }
  aiOpenFor(su, V, marketDay(wu, su.derived), newScan(wu), 25, { matchday: true, skip: (c) => c.id !== uId })
  const n = wu.market?.negotiations.find((m) => m.kind === 'purchase' && m.buyerId === V && m.cloneId === uId && m.status === 'open')
  assert.ok(n, 'V opens a purchase of its loanee u')
  assert.equal(n.sellerId, userU)
  assert.ok(n.hidden.need?.kind === 'upgrade' || n.hidden.need?.kind === 'bench', `V's need for u: ${JSON.stringify(n.hidden.need)}`)
  assert.ok(pendingDecisions(su).some((d) => d.kind === 'negotiation-reply' && d.negotiationId === n.id), 'the user has a reply decision for n')
  const item = view<NegotiationsView>(su, { type: 'negotiations' }).items.find((i) => i.negotiationId === n.id)
  assert.ok(item, 'the bid is listed among the user\'s open negotiations')
  assert.deepEqual([item.side, loaned(item), nextSeason(item)], ['seller', true, true])
  ok(su, { type: 'accept', negotiationId: n.id })
  assert.deepEqual([n.status, n.stage, n.turn], ['open', 'terms', 'clone'])
  n.hidden.score = 0
  n.hidden.reservationWageK = 0
  matchdayTalks(su, 25, false)
  assert.equal(n.status, 'completed')
  const p = pendingOf(wu, uId)
  assert.ok(p, 'a pending transfer for u')
  assert.deepEqual([p.buyerId, p.sellerId, p.window, p.season, nextSeason(p)], [V, userU, 'summer', 2, true])
  const uAfter = wu.clones[uId]
  assert.equal(uAfter.clubId, V, 'u stays in the borrower\'s squad')
  assert.equal(uAfter.loan?.ownerId, userU)
  assert.equal(uAfter.loan?.share, 50)
}

/**
 * NXT-009 (WM-94, WM-97): the buyer's price and score of a loaned clone are his owner's, not his borrower's. A non-starter
 * club clone not covering a slot, not on the top list and not changing the user's lineup at share 0 is compared in two twins: one
 * who moved to his club this season, and one lent to the user at share 0. askEstimate for the user and moveParts' level to the
 * user are equal in the two twins.
 */
export function nxt009(): void {
  const base = career('nxt-009'), w0 = base.world, user = w0.userClubId!
  const day0 = marketDay(w0, base.derived)
  const lineupKey = (s: Session): string => {
    const day = marketDay(s.world, s.derived)
    return JSON.stringify([day.lineup(user)?.formation, day.lineup(user)?.starters ?? []])
  }
  const before = lineupKey(base)
  const sameLineup = (c: Clone): boolean => {
    const sc = copy(w0)
    lendClone(sc.world, sc.world.clones[c.id], user, 0)
    sc.derived = buildDerived(sc.world)
    return lineupKey(sc) === before
  }
  const x = Object.values(w0.clones)
    .filter((c) => c.clubId !== null && c.clubId !== user && eligible(w0, c) && c.contract !== null && !c.contract.academy && !c.loan && !day0.listed(c)
      && !(day0.lineup(c.clubId)?.starters ?? []).includes(c.id) && !(day0.covers(c.clubId)?.has(c.id) ?? false) && !day0.top(c.clubId).has(c.id)
      && !inTalks(w0, c.id) && !pendingOf(w0, c.id) && sameLineup(c))
    .sort((a, b) => a.id - b.id)[0]
  assert.ok(x, 'a club clone whose loan does not change the user\'s lineup')
  const A = x.clubId!

  const s1 = copy(w0), w1 = s1.world
  const x1 = w1.clones[x.id]
  x1.joinedSeason = w0.season
  s1.derived = buildDerived(w1)
  const day1 = marketDay(w1, s1.derived)
  assert.equal(x1.clubId, A)
  assert.equal(x1.loan, undefined)

  const s2 = copy(w0), w2 = s2.world
  const x2 = w2.clones[x.id]
  lendClone(w2, x2, user, 0)
  s2.derived = buildDerived(w2)
  const day2 = marketDay(w2, s2.derived)
  assert.equal(x2.clubId, user)
  assert.equal(x2.joinedSeason, w0.season)
  assert.equal(x2.loan?.ownerId, A)
  assert.equal(x2.loan?.share, 0)

  const p1 = moveParts(w1, s1.derived, day1, user, x1, 0), p2 = moveParts(w2, s2.derived, day2, user, x2, 0)
  near(p2.level, p1.level, 1e-9, 'moveParts level to the user')
  near(askEstimate(w2, s2.derived, x2, day2, user), askEstimate(w1, s1.derived, x1, day1, user), 1e-6, 'askEstimate for the user')
}

/**
 * NXT-010 (WM-92, WM-109, WM-253): after the winter window a purchase of a clone in his contract's last season is refused
 * free-in-summer, on matchdays 20 and 38, while it opens in the summer window, on matchday 19 and in the winter window; a renewal
 * agreed, a youth agreement or a season more opens, while a loan to the user is refused free-in-summer too; no AI club opens a
 * purchase of a clone in his last season, his borrower included.
 */
export function nxt010(): void {
  const s = career('nxt-010'), w = s.world, user = w.userClubId!
  const x = Object.values(w.clones)
    .filter((c) => c.clubId !== null && c.clubId !== user && eligible(w, c) && c.joinedSeason !== w.season && !inTalks(w, c.id) && !pendingOf(w, c.id)
      && !c.loan && c.contract !== null && !c.contract.academy && c.marketValueK <= w.clubs[user].finance.budgetK)
    .sort((a, b) => a.id - b.id)[0]
  assert.ok(x, 'an AI club\'s settled eligible clone in no talks, within the user\'s budget')
  x.contract = { ...x.contract!, untilSeason: w.season }
  const at = (phase: World['phase']): Session => {
    const c = copy(w)
    c.world.phase = phase
    c.derived = buildDerived(c.world)
    return c
  }
  const purchase = { type: 'open-negotiation', cloneId: x.id, feeK: x.marketValueK } as const
  const opens = (c: Session, what: string): void => {
    ok(c, purchase)
    const n = c.world.market?.negotiations.find((m) => m.kind === 'purchase' && m.cloneId === x.id && m.buyerId === user && m.status === 'open')
    assert.ok(n, `${what}: the purchase opens`)
  }
  opens(at({ kind: 'summer-window', day: 2 }), 'summer-window day 2')
  opens(at({ kind: 'matchday', next: 19 }), 'matchday 19')
  opens(at({ kind: 'winter-window', day: 1 }), 'winter-window day 1')
  refused(at({ kind: 'matchday', next: 20 }), purchase, 'free-in-summer')
  refused(at({ kind: 'matchday', next: 38 }), purchase, 'free-in-summer')

  // on matchday 20: a renewal agreed, a youth agreement and a season more open, while a loan to the user is refused free-in-summer too
  const renewed = at({ kind: 'matchday', next: 20 })
  renewed.world.clones[x.id].contract = { ...renewed.world.clones[x.id].contract!, untilSeason: w.season + 2, renewalWageK: renewed.world.clones[x.id].contract!.wageK }
  renewed.derived = buildDerived(renewed.world)
  opens(renewed, 'a renewal agreed')
  const youth = at({ kind: 'matchday', next: 20 })
  youth.world.clones[x.id].contract = { ...youth.world.clones[x.id].contract!, academy: true }
  youth.derived = buildDerived(youth.world)
  opens(youth, 'x on a youth agreement')
  const lent = at({ kind: 'matchday', next: 20 })
  lendClone(lent.world, lent.world.clones[x.id], user, 50)
  lent.derived = buildDerived(lent.world)
  refused(lent, purchase, 'free-in-summer')
  const longer = at({ kind: 'matchday', next: 20 })
  longer.world.clones[x.id].contract = { ...longer.world.clones[x.id].contract!, untilSeason: w.season + 1 }
  longer.derived = buildDerived(longer.world)
  opens(longer, 'a season more')

  // on matchday 20 every AI club rich and every club clone in his last season: no AI club opens a purchase, his borrower included
  const all = copy(w)
  all.world.phase = { kind: 'matchday', next: 20 }
  for (const k of aiClubs(all.world)) all.world.clubs[k].finance.budgetK = RICH
  for (const c of Object.values(all.world.clones)) if (c.clubId !== null && c.contract !== null) c.contract.untilSeason = all.world.season
  all.derived = buildDerived(all.world)
  assert.ok(aiClubs(all.world).length > 0, 'AI clubs to try')
  for (const k of aiClubs(all.world)) {
    const c = copy(all.world)
    const before = new Set((c.world.market?.negotiations ?? []).map((n) => n.id))
    aiOpenFor(c, k, marketDay(c.world, c.derived), newScan(c.world), 20, { matchday: true })
    const opened = (c.world.market?.negotiations ?? []).filter((m) => !before.has(m.id) && m.kind === 'purchase')
    assert.deepEqual(opened.map((m) => [k, m.cloneId]), [], `AI club ${k} opens a purchase of a clone in his last season`)
  }
}
