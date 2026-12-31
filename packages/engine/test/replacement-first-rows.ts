// Rows of WM-41, WM-90, WM-91, WM-99, WM-109: a purchase that would leave its seller under a WM-41 minimum is agreed and waits until the seller's
// replacement joins; an AI seller opens that replacement first; the window's end closes a deal still waiting, no-replacement.
// Run by replacement-first.test.ts and by specs/adapters/{negotiation,market}.ts.
import assert from 'node:assert/strict'

import {
  WM18, WM34, WM39, WM41, WM109, WM275, aiOpen, aiPlan, ageOf, ambitionZ, askEstimate, assertViewShape, buildPackIndex, createCareer,
  joinChance, limitBase, marketDay, newScan, openNegotiation, pendingOf, releaseKeepsSquad, runQuery, setClub, slotValue,
  type Clone, type ClubId, type EngineEvent, type MarketDay, type MarketNeed, type Negotiation, type NegotiationsView,
  type PendingTransfer, type Role, type Session, type World,
} from '../src/index.ts'
import { notKey } from './key-clones.ts'
import { copyOf, ok, refused, settle } from './helpers.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const RICH = 5_000_000
const SEED = 'g17i'

const eligible = (w: World, c: Clone) => ageOf(c, w.season) >= WM39.eligibleAge
const squad = (w: World, k: ClubId | null) => Object.values(w.clones).filter((c) => c.clubId === k && eligible(w, c)).sort((a, b) => a.id - b.id)
const gks = (w: World, k: ClubId | null) => squad(w, k).filter((c) => c.role === 'P')
const aiClubs = (w: World) => (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== w.userClubId).sort((a, b) => a - b)
const rich = (w: World, ks: ClubId[]) => { for (const k of ks) Object.assign(w.clubs[k].finance, { budgetK: RICH, expectedRevenueK: RICH }) }
const negs = (w: World): Negotiation[] => w.market?.negotiations ?? []
const updates = (events: readonly EngineEvent[]) => events.filter((e) => e.type === 'negotiation-updated')
const news = (events: readonly EngineEvent[]) => events.flatMap((e) => (e.type === 'transfer-news' ? [e.item] : []))
const inTalks = (w: World, c: Clone) => negs(w).some((n) => n.status === 'open' && n.cloneId === c.id) || pendingOf(w, c.id) !== undefined
/** the newspaper's answers about negotiation `id`, read through the shape check. */
const answersOf = (s: Session, id: number) => {
  const v = runQuery(s, { type: 'newspaper' } as Parameters<typeof runQuery>[1])
  assertViewShape(v)
  if (v.kind !== 'newspaper') throw new Error('newspaper')
  return v.answers.filter((a) => a.negotiationId === id)
}
const viewOf = (s: Session, id: number) => {
  const v = runQuery(s, { type: 'negotiations' } as Parameters<typeof runQuery>[1])
  assertViewShape(v)
  const all = [...(v as NegotiationsView).items, ...(v as NegotiationsView).ended]
  const x = all.find((i) => i.negotiationId === id)
  assert.ok(x, `negotiation ${id} in the view`)
  return x
}

/** Clones freed by hand: no club, no contract, no unsigned season. */
function free(w: World, cs: readonly Clone[]): void {
  for (const c of cs) { setClub(w, c, null); c.contract = null; c.freeSeasons = 0 }
}
/** A clone moved by hand to club `k` on a two-season contract. */
function join(w: World, c: Clone, k: ClubId): void {
  setClub(w, c, k)
  c.contract = { wageK: 10, untilSeason: w.season + 1, academy: false }
}
/** Moves every free agent of `role` in no talks to AI clubs other than `keepers` by hand, returning them, so a seller finds none. */
function noFree(w: World, role: Role, keepers: readonly ClubId[]): Clone[] {
  const moved = Object.values(w.clones)
    .filter((c) => c.clubId === null && c.role === role && eligible(w, c) && !inTalks(w, c))
    .sort((a, b) => a.id - b.id)
  const targets = aiClubs(w).filter((k) => !keepers.includes(k))
  assert.ok(targets.length > 0, 'an AI club to hold the free agents')
  moved.forEach((c, i) => join(w, c, targets[i % targets.length]))
  return moved
}
/** A goalkeeper moved out by `noFree` that seller `k` would sign as its replacement. */
function freeableFor(s: Session, moved: readonly Clone[], k: ClubId): Clone {
  const w = s.world, day = marketDay(w, s.derived)
  return moved.find((c) => joinChance(w, s.derived, day, k, c) >= WM109.joinBar.need) ?? moved[0]
}

// ---------- careers ----------

const advance = (s: Session, keep: ReadonlySet<number> = new Set()) => { settle(s, keep); return ok(s, { type: 'advance-window-day' }) }
const play = (s: Session, keep: ReadonlySet<number> = new Set()) => { settle(s, keep); return ok(s, { type: 'play-matchday' }) }
const copy = (w: World): Session => copyOf(pack, w, { boardKeepsUser: true })
const worlds = new Map<string, World>()
/** The career on SEED at summer-window day 1 of season 1 (`md` 0), or at the phase of matchday `md`, every reply walked away from. */
function career(md: number): Session {
  const key = String(md)
  if (!worlds.has(key)) {
    const s = createCareer(pack, { seed: SEED, userClubId: pack.league.clubIds[0], ...testUser(pack) })
    assert.ok(!('error' in s))
    ok(s, { type: 'auto-complete-draft' })
    while (md > 0 && !(s.world.phase.kind === 'matchday' && s.world.phase.next === md)) {
      settle(s)
      ok(s, { type: s.world.phase.kind === 'matchday' ? 'play-matchday' : 'advance-window-day' })
    }
    worlds.set(key, s.world)
  }
  return copy(worlds.get(key)!)
}

/**
 * An AI club with at least `n` settled goalkeepers (ambition z at most 0.5) in no talks, not moved this season, cut by hand to
 * `keep` goalkeepers: those `n` first, then its others by id; its budget at RICH, so its replacement is a free choice.
 */
function seller(s: Session, n: number, keep: number): { k: ClubId; calm: Clone[] } {
  const w = s.world, ordinary = notKey(w)
  for (const k of aiClubs(w)) {
    const calm = gks(w, k).filter((c) => ordinary(c) && ambitionZ(c) <= 0.5 && c.joinedSeason !== w.season && !inTalks(w, c) && c.contract && !c.contract.academy)
    if (calm.length < n || gks(w, k).length < keep) continue
    const kept = [...calm.slice(0, n), ...gks(w, k).filter((c) => !calm.slice(0, n).includes(c))].slice(0, keep)
    free(w, gks(w, k).filter((c) => !kept.includes(c)))
    rich(w, [k])
    return { k, calm: calm.slice(0, n) }
  }
  throw new Error(`no AI club with ${n} settled goalkeepers`)
}
/**
 * The user's purchase of `c` at its market value, the seller's reservation price set to it and its answer draw pinned to a yes,
 * so the seller agrees on its next answer, and the clone's taste for the move pinned high, so he talks terms.
 */
function buy(s: Session, c: Clone): Negotiation {
  ok(s, { type: 'open-negotiation', cloneId: c.id, feeK: c.marketValueK })
  const n = negs(s.world).at(-1)!
  assert.equal(n.cloneId, c.id)
  n.hidden.reservationK = c.marketValueK
  const { answerU, taste } = s.harness ?? {}
  s.harness = { ...s.harness, answerU: (m) => (m.id === n.id ? 0 : answerU?.(m)), taste: (m) => (m.id === n.id ? 10 : taste?.(m)) }
  return n
}
/** Accepts the clone's ask; returns the events. */
const accept = (s: Session, n: Negotiation) => ok(s, { type: 'accept', negotiationId: n.id })
const replacements = (w: World, k: ClubId) => negs(w).filter((x) => x.buyerId === k && x.hidden.need?.kind === 'replacement')
/** Club `k`'s own open purchases and signings, walked away from by hand, so its open talks cover no gap. */
function dropTalks(w: World, k: ClubId): void {
  for (const x of negs(w)) if (x.buyerId === k && x.status === 'open' && x.kind !== 'renewal') Object.assign(x, { status: 'closed', end: 'walked-away' })
}

/**
 * NEG-031 (WM-41, WM-91, WM-99, WM-109): an AI seller at 0 or above whose sale breaks a WM-41 minimum signs the free agent of that
 * role with the highest draft score at once as the sale completes, so only with no free agent of the role does the sale wait. A
 * sale in talks starts no replacement; it is agreed and waits when no free agent is left; the seller opens its replacement on its
 * next turn; the deal completes once the replacement joined. Two waiting sales and one replacement complete one, the older. A deal
 * still waiting as the window ends closes no-replacement; the AI's loans are held out there.
 */
export function neg031(): void {
  // one sale at 0 or above with free goalkeepers in the world: the seller signs the best free goalkeeper at once as the sale completes
  {
    const s = career(0), w = s.world, u = w.userClubId!
    rich(w, [u])
    const { k, calm: [t] } = seller(s, 1, 2)
    const n = buy(s, t)
    advance(s)
    assert.deepEqual([n.status, n.stage, n.turn], ['open', 'terms', 'buyer'])
    assert.equal(gks(w, k).length, 2, 'the seller holds two goalkeepers')
    const expected = marketDay(w, s.derived).freeByScore('P').find((c) => !inTalks(w, c))
    assert.ok(expected, 'a free goalkeeper in no talks')
    const fee = n.fee!.agreedK!, money = {
      user: w.clubs[u].finance.budgetK, feesOut: w.clubs[u].finance.season.feesOutK, seller: w.clubs[k].finance.budgetK,
    }
    const events = accept(s, n)
    assert.equal(n.status, 'completed', 'the sale completes at once')
    assert.ok(updates(events).some((e) => e.type === 'negotiation-updated' && e.negotiationId === n.id && e.status === 'completed'))
    const items = news(events)
    const signed = items.filter((x) => x.kind === 'free-agent' && x.toClubId === k)
    assert.deepEqual(signed.map((x) => [x.cloneId, x.fromClubId, x.feeK]), [[expected.id, null, 0]], 'the seller signs the free goalkeeper of the highest draft score')
    assert.ok(items.some((x) => x.kind === 'purchase' && x.cloneId === t.id && x.fromClubId === k && x.toClubId === u), 'the purchase is in the news')
    assert.equal(w.clones[expected.id].clubId, k, 'the best free goalkeeper joined the seller')
    assert.equal(w.clones[t.id].clubId, u, 'the bought clone joined the user')
    assert.ok(gks(w, k).length >= WM41.roleMin.P, 'the seller keeps its goalkeeper minimum')
    assert.deepEqual([w.clubs[u].finance.budgetK, w.clubs[u].finance.season.feesOutK, w.clubs[k].finance.budgetK],
      [money.user - fee, money.feesOut + fee, money.seller + fee], 'the user pays the fee once')
  }
  // one sale: opened with the seller at 3 goalkeepers and cut to 2, in talks for a day, then agreed
  {
    const s = career(0), w = s.world, u = w.userClubId!
    rich(w, [u])
    const { k, calm: [t] } = seller(s, 1, 3)
    const n = buy(s, t)
    free(w, gks(w, k).filter((c) => c !== t).slice(1))
    advance(s)
    assert.deepEqual([n.status, n.stage, n.turn], ['open', 'terms', 'buyer'])
    assert.equal(replacements(w, k).length, 0, 'a sale in talks starts no replacement')
    dropTalks(w, k)
    assert.equal(gks(w, k).length, 2)
    const moved = noFree(w, 'P', [k, u])
    assert.ok(moved.length > 0, 'free goalkeepers moved out of the seller\'s reach')
    const money = { user: w.clubs[u].finance.budgetK, seller: w.clubs[k].finance.budgetK }
    const ask = n.terms!.askWageK, years = n.terms!.offerYears ?? n.terms!.demandYears
    const events = accept(s, n)
    assert.deepEqual(updates(events), [{ type: 'negotiation-updated', negotiationId: n.id, status: 'waiting' }])
    assert.deepEqual(news(events), [])
    assert.deepEqual([n.status, n.stage, n.turn, n.waiting], ['open', 'terms', 'clone', { wageK: ask, years }])
    assert.deepEqual([w.clones[t.id].clubId, w.clubs[u].finance.budgetK, w.clubs[k].finance.budgetK], [k, money.user, money.seller])
    assert.deepEqual(viewOf(s, n.id).waits, { role: 'P', window: 'summer', season: 1, place: false, money: null })
    for (const cmd of [{ type: 'accept', negotiationId: n.id }, { type: 'walk-away', negotiationId: n.id }, { type: 'counter', negotiationId: n.id, wageK: ask, years }]) refused(s, cmd, 'not-your-turn')
    refused(s, { type: 'open-negotiation', cloneId: t.id, feeK: t.marketValueK }, 'clone-in-talks')
    // free one goalkeeper by hand, so the seller opens its replacement on its next turn
    free(w, [freeableFor(s, moved, k)])
    // the seller's next opening is the replacement goalkeeper
    advance(s)
    const r = replacements(w, k)
    assert.equal(r.length, 1, 'the seller opened its replacement')
    // an answer that the move waits (the clone's yes to the user's terms) names the role and the window whose end closes it;
    // no other answer names a wait. The user's own accept here is no answer, so the clone's yes is told on today's page by hand.
    const page = `summer-${(w.phase as { day: number }).day}`
    w.answers = [...(w.answers ?? []), { season: 1, page, negotiationId: n.id, kind: 'purchase', cloneId: t.id, sellerId: k, answer: 'waiting', end: null, feeK: 1 }]
    const told = answersOf(s, n.id)
    assert.deepEqual(told.find((a) => a.answer === 'waiting')?.waits, { role: 'P', window: 'summer', season: 1, place: false, money: null })
    assert.ok(told.filter((a) => a.answer !== 'waiting').every((a) => a.waits === null), 'no other answer names a wait')
    w.answers = w.answers.filter((a) => a.answer !== 'waiting')
    assert.deepEqual(r[0].hidden.need, { kind: 'replacement', role: 'P' })
    assert.equal(w.clones[r[0].cloneId].role, 'P')
    // the deal completes once a goalkeeper joined the seller, never before: the seller keeps 2 without the clone
    for (let i = 0; i < 18 && n.status === 'open'; i++) {
      const day = advance(s), status = n.status as Negotiation['status']
      if (status === 'open') assert.equal(w.clones[t.id].clubId, k)
      if (status === 'completed') assert.ok(news(day).some((x) => x.kind === 'purchase' && x.cloneId === t.id && x.toClubId === u && x.wageK === ask && x.years === years))
    }
    assert.equal(n.status, 'completed')
    assert.deepEqual(n.waiting, { wageK: ask, years }, 'a deal completed after waiting keeps it')
    assert.equal(w.clones[t.id].clubId, u)
    assert.ok(gks(w, k).length >= WM41.roleMin.P)
  }
  // two waiting sales, one replacement: the older completes
  {
    const s = career(0), w = s.world, u = w.userClubId!
    rich(w, [u])
    const { k, calm: [a, b] } = seller(s, 2, 3)
    const na = buy(s, a), nb = buy(s, b)
    advance(s)
    assert.deepEqual([na.stage, na.turn, nb.stage, nb.turn], ['terms', 'buyer', 'terms', 'buyer'])
    free(w, gks(w, k).filter((c) => c !== a && c !== b))
    const moved = noFree(w, 'P', [k, u])
    assert.ok(moved.length > 0, 'free goalkeepers moved out of the seller\'s reach')
    accept(s, na)
    accept(s, nb)
    assert.ok(na.waiting && nb.waiting && na.status === 'open' && nb.status === 'open')
    free(w, [moved[0]])
    const r = gks(w, null).filter((c) => !inTalks(w, c))[0]
    join(w, r, k)
    advance(s)
    assert.deepEqual([na.status, nb.status], ['completed', 'open'], 'one replacement completes one sale')
    assert.ok(nb.waiting)
    assert.deepEqual([w.clones[a.id].clubId, w.clones[b.id].clubId], [u, k])
  }
  // no replacement: a seller below 0 with no free goalkeeper anywhere waits until the window's end
  {
    const s = career(0), w = s.world, u = w.userClubId!
    rich(w, [u])
    const { k, calm: [t] } = seller(s, 1, 2)
    const third = aiClubs(w).find((x) => x !== k)!
    for (const g of gks(w, null)) join(w, g, third)
    w.clubs[k].finance.budgetK = -1
    // the AI's loans held out, else the seller borrows a goalkeeper for depth (WM-275) and the sale completes
    const W275 = WM275 as unknown as { joinStarter: number; joinCover: number; joinReserve: number }, was275 = { ...W275 }
    Object.assign(W275, { joinStarter: 2, joinCover: 2, joinReserve: 2 })
    try {
      const n = buy(s, t)
      advance(s)
      assert.deepEqual([n.stage, n.turn], ['terms', 'buyer'])
      accept(s, n)
      assert.ok(n.waiting)
      const money = w.clubs[u].finance.budgetK
      let events: EngineEvent[] = []
      while (w.phase.kind === 'summer-window') events = advance(s)
      assert.deepEqual([n.status, n.end], ['closed', 'no-replacement'])
      assert.ok(updates(events).some((e) => e.type === 'negotiation-updated' && e.negotiationId === n.id && e.status === 'closed'))
      assert.deepEqual([w.clones[t.id].clubId, w.clubs[u].finance.budgetK <= money], [k, true])
      // the end's answer names the role and the summer window it waited through
      const ended = answersOf(s, n.id).find((a) => a.answer === 'ended')
      assert.deepEqual([ended?.end, ended?.waits], ['no-replacement', { role: 'P', window: 'summer', season: 1, place: false, money: null }])
    } finally { Object.assign(W275, was275) }
  }
}

/** A pending transfer made by hand: `c` joins club `buyerId` in this season's winter window. */
function pendingIn(w: World, c: Clone, buyerId: ClubId): PendingTransfer {
  const p: PendingTransfer = {
    cloneId: c.id, buyerId, sellerId: c.clubId!, feeK: 1, wageK: 10, years: 2, agreedSeason: w.season,
    agreedMatchday: w.phase.kind === 'matchday' ? w.phase.next : 1, window: 'winter', season: w.season, bidders: 1,
  }
  ;(w.pendingTransfers ??= []).push(p)
  return p
}
/** A goalkeeper of an AI club other than `not` whose sale keeps its club legal, in no talks. */
const spareKeeper = (w: World, not: readonly (ClubId | null)[]) =>
  aiClubs(w).filter((k) => !not.includes(k)).flatMap((k) => gks(w, k)).find((c) => releaseKeepsSquad(w, c) && !inTalks(w, c))!

/**
 * NEG-032 (WM-41, WM-99, WM-109, WM-245): on a matchday a sale in talks starts no replacement; with no free goalkeeper the user's
 * waiting purchase pre-agrees once the seller has a goalkeeper pending in; the seller opens its replacement on the next matchday,
 * off its own turn, rule D's purchase with no free agent of the role. An AI bid for the user's clone
 * that would leave him under his goalkeeper minimum waits for his own replacement, and pre-agrees once he has one pending in.
 */
export function neg032(): void {
  {
    const s = career(2), w = s.world, u = w.userClubId!
    rich(w, [u])
    const { k, calm: [t] } = seller(s, 1, 3)
    const n = buy(s, t)
    free(w, gks(w, k).filter((c) => c !== t).slice(1))
    play(s)
    assert.deepEqual([n.status, n.stage, n.turn], ['open', 'terms', 'buyer'])
    assert.equal(replacements(w, k).length, 0, 'a sale in talks starts no replacement on a matchday')
    dropTalks(w, k)
    const moved = noFree(w, 'P', [k, u])
    assert.ok(moved.length > 0, 'free goalkeepers moved out of the seller\'s reach')
    accept(s, n)
    assert.deepEqual([n.status, n.turn, pendingOf(w, t.id)], ['open', 'clone', undefined])
    assert.deepEqual(viewOf(s, n.id).waits, { role: 'P', window: 'winter', season: 1, place: false, money: null })
    play(s)
    assert.equal(n.status, 'open')
    const r = replacements(w, k)
    assert.equal(r.length, 1, 'the seller opened its replacement on the matchday')
    assert.deepEqual([r[0].kind, r[0].openedOnMatchday, w.clones[r[0].cloneId].role], ['purchase', true, 'P'])
    assert.equal(pendingOf(w, t.id), undefined, 'no pre-agreement before a replacement is pending in')
    pendingIn(w, spareKeeper(w, [k, u]), k)
    const events = play(s)
    assert.equal(n.status, 'completed')
    assert.deepEqual(pendingOf(w, t.id) && [pendingOf(w, t.id)!.buyerId, pendingOf(w, t.id)!.sellerId, pendingOf(w, t.id)!.window], [u, k, 'winter'])
    assert.ok(news(events).some((x) => x.kind === 'pre-agreement' && x.cloneId === t.id))
  }
  // the user as seller
  {
    const s = career(2), w = s.world, u = w.userClubId!
    const mine = gks(w, u).filter((c) => ambitionZ(c) <= 0.5 && !inTalks(w, c))
    assert.ok(mine.length >= 1 && gks(w, u).length >= 3, 'the user holds 3 goalkeepers, one settled')
    const t = mine[0]
    free(w, gks(w, u).filter((c) => c !== t).slice(2))
    const j = aiClubs(w)[0]
    rich(w, [j])
    openNegotiation(s, j, t.id, { feeK: t.marketValueK }, { limitK: RICH, need: { kind: 'bench', cloneId: t.id } })
    const n = negs(w).at(-1)!
    assert.deepEqual([n.sellerId, n.turn], [u, 'seller'])
    s.harness = { taste: (m) => (m.id === n.id ? 10 : undefined) }   // his taste for the move pinned high, so he talks terms
    ok(s, { type: 'accept', negotiationId: n.id })
    assert.deepEqual([n.stage, n.turn], ['terms', 'clone'])
    free(w, gks(w, u).filter((c) => c !== t).slice(1))
    assert.equal(gks(w, u).length, 2)
    for (let i = 0; i < 6 && n.status === 'open' && !n.waiting; i++) play(s, new Set([n.id]))
    assert.ok(n.status === 'open' && n.waiting, `the sale waits (status ${n.status}, end ${n.end})`)
    assert.equal(viewOf(s, n.id).side, 'seller')
    assert.deepEqual(viewOf(s, n.id).waits, { role: 'P', window: w.phase.kind === 'matchday' && w.phase.next <= 19 ? 'winter' : null, season: 1, place: false, money: null })
    refused(s, { type: 'walk-away', negotiationId: n.id }, 'not-your-turn')
    play(s)
    assert.deepEqual([n.status, w.clones[t.id].clubId], ['open', u], 'the user has no replacement yet')
    pendingIn(w, spareKeeper(w, [j]), u)
    play(s)
    assert.equal(n.status, 'completed')
    assert.equal(pendingOf(w, t.id)?.buyerId, j)
  }
}

/** The surplus of club `k`, recomputed: clones outside its auto-lineup on its transfer list or covering no slot. */
function surplusOf(s: Session, day: MarketDay, k: ClubId): Clone[] {
  const lineup = day.lineup(k)
  if (!lineup) return []
  const xi = new Set(lineup.starters), kept = new Set(xi), bench = day.squad(k).filter((c) => !xi.has(c.id))
  for (const slot of WM18.formations[lineup.formation]) {
    let best: Clone | null = null
    for (const b of bench) if (best === null || slotValue(s.derived, b.id, slot) > slotValue(s.derived, best.id, slot)) best = b
    if (best) kept.add(best.id)
  }
  return day.squad(k).filter((c) => !(!c.listed && xi.has(c.id)) && (day.listed(c) || !kept.has(c.id)))
}
/** The purchase set by hand as agreed and waiting for its seller's replacement (NEG-031 drives the same state). */
const wait = (n: Negotiation, c: Clone) => Object.assign(n, { waiting: { wageK: c.contract!.wageK, years: 2 } })
/** The candidates AI club `k`'s opening tries, in order, each refused, with the need it serves. */
function tries(s: Session, k: ClubId, matchday: boolean, day: MarketDay = marketDay(s.world, s.derived)): { x: Clone; need: MarketNeed }[] {
  const w = s.world, got: { x: Clone; need: MarketNeed }[] = []
  aiOpen(w, s.derived, k, day, newScan(w), (x, need) => { got.push({ x, need }); return true }, matchday && w.phase.kind === 'matchday' ? w.phase.next : undefined, { matchday })
  return got
}

/**
 * MKT-022 (WM-109): an AI seller's replacement, need (0), for a sale that waits (a sale in talks gives none), ahead of every
 * other need: in a window the free agent of the role with
 * the lowest demand whose 38 matchdays fit the wage room; on a matchday the same free agent, and with no free agent of
 * the role rule D's purchase, another club's surplus clone of the role in no talks, within the fee limit and the WM-110 bid limit
 * at a gain of 0, whose wages fit, a listed
 * clone before any other, then the lowest fee + 38 × demand, ties to the lower id; with no wage room and no fee limit, the
 * free agent of the lowest demand. Each of them a clone whose join chance passes WM-109's bar for a need (0.2). With
 * the dearest fitting goalkeeper alone listed, he is the one tried.
 */
export function mkt022(): void {
  // a window: the free agent of the lowest demand that fits
  {
    const s = career(0), w = s.world, u = w.userClubId!
    rich(w, [u])
    const { k, calm: [t] } = seller(s, 1, 2)
    const n = buy(s, t)
    assert.notEqual(tries(s, k, false)[0]?.need.kind, 'replacement', 'a sale in talks gives no replacement')
    wait(n, t)
    const day = marketDay(w, s.derived), plan = aiPlan(w, k, day)
    const free = gks(w, null).filter((c) => !inTalks(w, c) && joinChance(w, s.derived, day, k, c) >= WM109.joinBar.need)
      .sort((a, b) => day.demand(a.id).wageK - day.demand(b.id).wageK || a.id - b.id)
    const fits = free.filter((c) => WM34.matchdays * day.demand(c.id).wageK <= plan.wageRoomK)
    assert.ok(fits.length > 0)
    const got = tries(s, k, false)
    assert.deepEqual(got[0] && [got[0].x.id, got[0].need], [fits[0].id, { kind: 'replacement', role: 'P' }])
    // no wage room and no fee limit: the free agent of the lowest demand
    Object.assign(w.clubs[k].finance, { budgetK: 0, expectedRevenueK: 0 })
    const poor = tries(s, k, false)
    assert.deepEqual(poor[0] && [poor[0].x.id, poor[0].need], [free[0].id, { kind: 'replacement', role: 'P' }])
  }
  // a matchday: the same free agent, and with no free agent of the role rule D's purchase
  {
    const s = career(2), w = s.world, u = w.userClubId!
    rich(w, [u])
    const { k, calm: [t] } = seller(s, 1, 2)
    const n = buy(s, t)
    assert.notEqual(tries(s, k, true)[0]?.need.kind, 'replacement', 'a sale in talks gives no replacement on a matchday')
    wait(n, t)
    let day = marketDay(w, s.derived), plan = aiPlan(w, k, day)
    const free = gks(w, null).filter((c) => !inTalks(w, c) && joinChance(w, s.derived, day, k, c) >= WM109.joinBar.need)
      .sort((a, b) => day.demand(a.id).wageK - day.demand(b.id).wageK || a.id - b.id)
    const fits = free.filter((c) => WM34.matchdays * day.demand(c.id).wageK <= plan.wageRoomK)
    assert.ok(fits.length > 0)
    // need (0) takes its free agents on a matchday too
    const gotFree = tries(s, k, true)
    assert.deepEqual(gotFree[0] && [gotFree[0].x.id, gotFree[0].need], [fits[0].id, { kind: 'replacement', role: 'P' }])
    for (const g of gks(w, null)) delete w.clones[g.id]   // every free goalkeeper retired: a retired clone leaves the world
    day = marketDay(w, s.derived)
    plan = aiPlan(w, k, day)
    // the estimate for this buyer, the bid limit at a gain of 0, and the join bar for a need
    const ask = (x: Clone) => askEstimate(w, s.derived, x, day, k), cost = (x: Clone) => ask(x) + WM34.matchdays * day.demand(x.id).wageK
    const byCost = (a: Clone, b: Clone) => cost(a) - cost(b) || a.id - b.id
    const fit = aiClubs(w).concat([u]).filter((x) => x !== k).flatMap((x) => surplusOf(s, day, x))
      .filter((x) => x.role === 'P' && !inTalks(w, x) && x.joinedSeason !== w.season && releaseKeepsSquad(w, x)
        && WM34.matchdays * day.demand(x.id).wageK <= plan.wageRoomK && ask(x) <= plan.feeLimitK && ask(x) <= limitBase(w, s.derived, day, k, x, 0)
        && joinChance(w, s.derived, day, k, x) >= WM109.joinBar.need)
      .sort(byCost)
    assert.ok(fit.length >= 2, `surplus goalkeepers that fit: ${fit.length}`)
    const ordered = [...fit].sort((a, b) => Number(day.listed(b)) - Number(day.listed(a)) || byCost(a, b))
    const got = tries(s, k, true)
    assert.deepEqual(got[0] && [got[0].x.id, got[0].need], [ordered[0].id, { kind: 'replacement', role: 'P' }])
    // the dearest fitting goalkeeper alone listed is tried first
    const dearest = fit[fit.length - 1], listed = { ...day, listed: (c: Clone) => c.id === dearest.id }
    const gotListed = tries(s, k, true, listed)
    assert.deepEqual(gotListed[0] && [gotListed[0].x.id, gotListed[0].need], [dearest.id, { kind: 'replacement', role: 'P' }],
      `the listed dearest fitting goalkeeper ${dearest.id} is tried first, not ${gotListed[0]?.x.id}`)
  }
}
