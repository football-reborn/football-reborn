// Rows of WM-36, WM-92, WM-99, WM-109, WM-185, WM-245: a free agent signed on a matchday joins in the next window. Run by free-signing.test.ts and specs/adapters/free-signing.ts.
import assert from 'node:assert/strict'

import {
  WM34, WM36, WM39, aiOpen, aiPlan, ageOf, assertViewShape, buildPackIndex, committedK, createCareer, demand, emergencyChoice,
  enterSummary, freeAgents, inTalks, marketDay, newScan, openNegotiation, pendingArrivals, pendingDecisions, pendingOf, runQuery, schedule,
  type Clone, type CloneCardView, type CloneId, type ClubId, type EngineEvent, type MarketNeed, type MarketView, type MatchResult,
  type NegotiationsView, type NewspaperView, type Session, type SquadView, type TransferNews, type World,
} from '../src/index.ts'
import { clubsChanged } from '../src/club-index.ts'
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
const newsOf = (events: readonly EngineEvent[]): TransferNews[] =>
  events.flatMap((e) => (e.type === 'transfer-news' ? [(e as Extract<EngineEvent, { type: 'transfer-news' }>).item] : []))

// ---------- careers ----------

/** Answers every decision but the replies to the negotiations in `keep`: walks away from a reply, the auto lineup, the emergency signing. */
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
const copy = (w: World): Session => copyOf(pack, w, { boardKeepsUser: true })
/** The 20-club career on `seed` after auto-complete-draft: summer-window day 1 of season 1, a fresh copy each call. */
function career(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s), JSON.stringify(s))
  ok(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s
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

// ---------- Seed retry and guarded walks ----------

/** Thrown when a seed cannot hold the row: the user lost his club, or (FSG-004) no free-agent attempt came up. */
class RetrySeed extends Error {}

/** The user still holds his club and the seed raises no decision this walk cannot settle. */
function kept(s: Session, user: ClubId): void {
  if (s.world.userClubId !== user) throw new RetrySeed('the board sacked the user')
}
/** A decision that holds the next step but that `settle` does not answer: the seed cannot hold the walk. */
function settleable(s: Session, user: ClubId): void {
  kept(s, user)
  if (pendingDecisions(s).some((d) => d.kind === 'squad-illegal')) throw new RetrySeed('the user\'s squad is illegal')
}
/** step with the user's club checked before and after. */
function stepKept(s: Session, user: ClubId): EngineEvent[] {
  settleable(s, user)
  const events = step(s)
  kept(s, user)
  return events
}
/** play with the user's club checked before and after. */
function playKept(s: Session, user: ClubId, keep: ReadonlySet<number> = new Set()): EngineEvent[] {
  settleable(s, user)
  const events = play(s, keep)
  kept(s, user)
  return events
}
/** Runs `body` on `base`, then `base-1` … `base-6`, until one seed holds; fails with each seed's reason. */
function withSeeds(base: string, body: (seed: string) => void): void {
  const seeds = [base, ...Array.from({ length: 6 }, (_, i) => `${base}-${i + 1}`)]
  const why: string[] = []
  for (const seed of seeds) {
    try { body(seed); return }
    catch (e) {
      if (e instanceof RetrySeed) { why.push(`${seed}: ${e.message}`); continue }
      throw e
    }
  }
  assert.fail(`no seed of ${seeds.join(', ')} held: ${why.join('; ')}`)
}

/**
 * FSG-001 (WM-92, WM-99, WM-113, WM-245): at matchday 5 of season 1 the user opens a free agent's signing at twice his demand
 * for his demanded length, the clone's answer pinned to a yes; the signing opens with the clone to answer, openedDay 5 and
 * openedOnMatchday true, and the negotiations query lists it with side buyer. As matchday 5 is played the talks end completed, the
 * clone stays a free agent with a pending transfer for winter season 1, fee 0, wage the offer and length the demand, agreed on
 * matchday 5, bidders 1 and no preContract or nextSeason key; no fee is committed; the play's events hold one pre-agreement item
 * with joins winter season 1 and no free-agent item; the newspaper and negotiations view carry the joins; the squad view lists him
 * among the arrivals with clubId null and fee 0; his card has the pending mark with clubId null and nextSeason false and talksMarks
 * gives bar move-agreed; the market counters' pendingArrivals rises by one; at winter-window day 1 he is at the user's club with
 * joinedSeason 1, the offered contract, no pending transfer and a free-agent news item.
 */
export function fsg001(): void {
  withSeeds('fsg-001', (seed) => {
    const s = career(seed), w = s.world, user = w.userClubId!
    rich(w, [user])
    while (!atPhase(s, 5)) stepKept(s, user)
    assert.ok(atPhase(s, 5), 'matchday 5 of season 1')
    const f = freeAgents(w).filter((c) => !inTalks(w, c.id)).sort((a, b) => a.id - b.id)[0]
    assert.ok(f, 'a free agent of eligible age in no talks')
    const dem = demand(w, s.derived, f.id), offer = 2 * dem.wageK, length = dem.years
    const pendingBefore = view<MarketView>(s, { type: 'market', filter: {} }).counters!.pendingArrivals
    const committedBefore = committedK(w, user)
    ok(s, { type: 'open-negotiation', cloneId: f.id, wageK: offer, years: length })
    const n = w.market!.negotiations.at(-1)!
    assert.deepEqual([n.kind, n.status, n.turn, n.openedDay, n.openedOnMatchday, n.sellerId], ['free-agent', 'open', 'clone', 5, true, null])
    const openItem = view<NegotiationsView>(s, { type: 'negotiations' }).items.find((i) => i.negotiationId === n.id)
    assert.ok(openItem, 'the signing is listed among the user\'s open negotiations')
    assert.equal(openItem.side, 'buyer')
    n.hidden.score = 0
    delete n.refusal
    n.hidden.reservationWageK = 1
    const events = playKept(s, user, new Set([n.id]))
    assert.equal(n.status, 'completed')
    assert.equal(w.clones[f.id].clubId, null, 'f stays a free agent until the window opens')
    const p = pendingOf(w, f.id)
    assert.ok(p, 'a pending transfer for f')
    assert.deepEqual(p, {
      cloneId: f.id, buyerId: user, sellerId: null, feeK: 0, wageK: offer, years: length, agreedSeason: 1, agreedMatchday: 5,
      window: 'winter', season: 1, bidders: 1,
    })
    assert.equal(Object.hasOwn(p, 'preContract'), false, 'no preContract key')
    assert.equal(Object.hasOwn(p, 'nextSeason'), false, 'no nextSeason key')
    assert.equal(committedK(w, user), committedBefore, 'no fee committed')
    const forF = newsOf(events).filter((i) => i.cloneId === f.id)
    const pre = forF.filter((i) => i.kind === 'pre-agreement')
    assert.equal(pre.length, 1, `one pre-agreement item for f: ${JSON.stringify(forF)}`)
    assert.deepEqual([pre[0].fromClubId, pre[0].toClubId, pre[0].feeK, pre[0].window, pre[0].day, pre[0].bidders, pre[0].joins],
      [null, user, 0, 'season', 5, 1, { window: 'winter', season: 1 }])
    assert.equal(newsOf(events).some((i) => i.kind === 'free-agent' && i.cloneId === f.id), false, 'no free-agent item for f')
    const told = view<NewspaperView>(s, { type: 'newspaper' }).answers.find((a) => a.negotiationId === n.id)
    assert.ok(told, 'the newspaper holds the answer for the talks')
    assert.deepEqual([told.answer, told.joins], ['completed', { window: 'winter', season: 1 }])
    const ended = view<NegotiationsView>(s, { type: 'negotiations' }).ended.find((i) => i.negotiationId === n.id)
    assert.ok(ended, 'the negotiation is listed among the ended ones')
    assert.deepEqual(ended.joins, { window: 'winter', season: 1 })
    const arrival = view<SquadView>(s, { type: 'squad', clubId: user }).arrivals.find((a) => a.row.cloneId === f.id)
    assert.ok(arrival, 'f is among the squad\'s arrivals')
    assert.deepEqual({ clubId: arrival.clubId, window: arrival.window, season: arrival.season, feeK: arrival.feeK },
      { clubId: null, window: 'winter', season: 1, feeK: 0 })
    const card = view<CloneCardView>(s, { type: 'clone', cloneId: f.id })
    assert.deepEqual(card.pending, { direction: 'in', window: 'winter', season: 1, clubId: null, nextSeason: false })
    const mark = talksMarks(w, [w.clones[f.id]]).get(f.id)
    assert.equal(mark?.bar, 'move-agreed')
    assert.equal(view<MarketView>(s, { type: 'market', filter: {} }).counters!.pendingArrivals, pendingBefore + 1)
    while (!(w.phase.kind === 'winter-window' && w.phase.day === 1)) stepKept(s, user)
    kept(s, user)
    const f1 = w.clones[f.id]
    assert.ok(f1, 'f is still in the world')
    assert.equal(f1.clubId, user)
    assert.equal(f1.joinedSeason, 1)
    assert.deepEqual(f1.contract, { wageK: offer, untilSeason: 1 + length - 1, academy: false })
    assert.equal(pendingOf(w, f.id), undefined, 'no pending transfer is left for f')
    const moved = (w.news ?? []).find((i) => i.kind === 'free-agent' && i.cloneId === f.id && i.season === 1)
    assert.ok(moved, 'a free-agent item for f in season 1')
    assert.deepEqual([moved.window, moved.day, moved.fromClubId, moved.toClubId, moved.feeK], ['winter', 1, null, user, 0])
  })
}

/**
 * FSG-002 (WM-36, WM-42, WM-245): at matchday 25 of season 1 the user opens a free agent's signing, the free agent at WM-36's
 * unsigned-seasons limit, at twice his demand for his demanded length, his answer pinned to a yes. As matchday 25 is played the
 * signing completes into a pending transfer for summer season 2, agreed on matchday 25, with one pre-agreement item with joins
 * summer season 2. The season ended by hand and continued, the clone does not retire at the rollover, no club signs him on the way,
 * and at summer-window day 1 of season 2 he is at the user's club with joinedSeason 2, the offered contract, no pending transfer
 * and a free-agent news item.
 */
export function fsg002(): void {
  withSeeds('fsg-002', (seed) => {
    const s = career(seed), w = s.world, user = w.userClubId!
    rich(w, [user])
    while (!atPhase(s, 25)) stepKept(s, user)
    assert.ok(atPhase(s, 25), 'matchday 25 of season 1')
    const f = freeAgents(w).filter((c) => !inTalks(w, c.id)).sort((a, b) => a.id - b.id)[0]
    assert.ok(f, 'a free agent of eligible age in no talks')
    f.freeSeasons = WM36.freeAgentSeasons
    const dem = demand(w, s.derived, f.id), offer = 2 * dem.wageK, length = dem.years
    ok(s, { type: 'open-negotiation', cloneId: f.id, wageK: offer, years: length })
    const n = w.market!.negotiations.at(-1)!
    assert.deepEqual([n.kind, n.status, n.turn, n.openedDay, n.sellerId], ['free-agent', 'open', 'clone', 25, null])
    n.hidden.score = 0
    delete n.refusal
    n.hidden.reservationWageK = 1
    const events = playKept(s, user, new Set([n.id]))
    assert.equal(n.status, 'completed')
    const p = pendingOf(w, f.id)
    assert.ok(p, 'a pending transfer for f')
    assert.deepEqual(p, {
      cloneId: f.id, buyerId: user, sellerId: null, feeK: 0, wageK: offer, years: length, agreedSeason: 1, agreedMatchday: 25,
      window: 'summer', season: 2, bidders: 1,
    })
    const pre = newsOf(events).filter((i) => i.kind === 'pre-agreement' && i.cloneId === f.id)
    assert.equal(pre.length, 1, `one pre-agreement item for f: ${JSON.stringify(pre)}`)
    assert.deepEqual(pre[0].joins, { window: 'summer', season: 2 })
    settle(s)
    kept(s, user)
    toSummary(s)
    kept(s, user)
    assert.equal(w.clones[f.id].clubId, null, 'f is still a free agent at the summary')
    assert.ok(pendingOf(w, f.id), 'his pending signing is still there at the summary')
    toNextSummer(s)
    kept(s, user)
    const f2 = w.clones[f.id]
    assert.ok(f2, 'f is still in the world after the rollover')
    assert.equal(f2.clubId, user)
    assert.equal(f2.joinedSeason, 2)
    assert.deepEqual(f2.contract, { wageK: offer, untilSeason: 2 + length - 1, academy: false })
    assert.equal(pendingOf(w, f.id), undefined, 'no pending transfer is left for f')
    const freeItems = (w.news ?? []).filter((i) => i.kind === 'free-agent' && i.cloneId === f.id && i.season === 2)
    assert.equal(freeItems.length, 1, `one free-agent item for f in season 2: ${JSON.stringify(freeItems)}`)
    assert.deepEqual([freeItems[0].window, freeItems[0].day, freeItems[0].fromClubId, freeItems[0].toClubId, freeItems[0].feeK], ['summer', 1, null, user, 0])
    assert.equal((w.news ?? []).some((i) => i.kind === 'upkeep' && i.cloneId === f.id), false, 'no club signs him on the way')
  })
}

/**
 * FSG-003 (WM-41, WM-92, WM-99, WM-185, WM-245): at matchday 5 of season 1 the user opens WM-185's choice f for his role in
 * role r at twice his demand, the answer pinned to a yes; matchday 5 played, f has a pending signing for the user. The next choice
 * g for the user in role r is not f, and the user opens g's signing at his demand, leaving it to the clone. No club's emergency
 * choice in role r is f or g, no AI club's matchday aiOpen attempt names either, and a second opening of f is refused clone-in-talks.
 * With all the user's clones but 10 eligible ones out injured the squad-short decision is raised, sign-emergency of f and of g is
 * refused not-a-free-agent and auto-sign-emergency signs neither; with the user's eligible squad at 31 and f pending (32) and g's
 * talks walked away from, another free agent's signing opens and, agreed as the next matchday is played, waits for a place with no
 * pending signing; with one clone of the 31 gone, the matchday after makes it a pending signing for winter season 1.
 */
export function fsg003(): void {
  withSeeds('fsg-003', (seed) => {
    const s = career(seed), w = s.world, user = w.userClubId!
    rich(w, [user])
    while (!atPhase(s, 5)) stepKept(s, user)
    assert.ok(atPhase(s, 5), 'matchday 5 of season 1')
    const own = squad(w, user)
    assert.ok(own.length > 0, 'the user has an eligible clone')
    const r = own[0].role
    const f = emergencyChoice(w, s.derived, user, r)
    assert.ok(f, 'WM-185\'s choice for the user in role r')
    const demF = demand(w, s.derived, f.id), offerF = 2 * demF.wageK, lengthF = demF.years
    ok(s, { type: 'open-negotiation', cloneId: f.id, wageK: offerF, years: lengthF })
    const nf = w.market!.negotiations.at(-1)!
    assert.deepEqual([nf.kind, nf.status, nf.turn, nf.openedDay, nf.openedOnMatchday, nf.sellerId], ['free-agent', 'open', 'clone', 5, true, null])
    nf.hidden.score = 0
    delete nf.refusal
    nf.hidden.reservationWageK = 1
    playKept(s, user, new Set([nf.id]))
    const pf = pendingOf(w, f.id)
    assert.ok(pf, 'f has a pending signing for the user')
    assert.equal(pf.buyerId, user)
    const g = emergencyChoice(w, s.derived, user, r)
    assert.ok(g, 'a second choice for the user in role r')
    assert.notEqual(g.id, f.id, 'WM-185 skips a pending signing')
    const demG = demand(w, s.derived, g.id)
    ok(s, { type: 'open-negotiation', cloneId: g.id, wageK: demG.wageK, years: demG.years })
    const ng = w.market!.negotiations.at(-1)!
    assert.deepEqual([ng.kind, ng.cloneId, ng.status, ng.turn], ['free-agent', g.id, 'open', 'clone'])
    for (const k of (Object.keys(w.clubs).map(Number) as ClubId[]).sort((a, b) => a - b)) {
      const c = emergencyChoice(w, s.derived, k, r)
      assert.notEqual(c?.id, f.id, `club ${k}'s emergency choice is not f`)
      assert.notEqual(c?.id, g.id, `club ${k}'s emergency choice is not g`)
    }
    const attempts: { k: ClubId; cloneId: CloneId; clubId: number | null; need: string }[] = []
    for (const k of aiClubs(w)) {
      aiOpen(w, s.derived, k, marketDay(w, s.derived), newScan(w), (x, need) => {
        attempts.push({ k, cloneId: x.id, clubId: x.clubId, need: need.kind })
        return false
      }, undefined, { matchday: true })
    }
    assert.equal(attempts.some((a) => a.cloneId === f.id || a.cloneId === g.id), false,
      `an AI club tried f or g: ${JSON.stringify(attempts.filter((a) => a.cloneId === f.id || a.cloneId === g.id))}`)
    refused(s, { type: 'open-negotiation', cloneId: f.id, wageK: demF.wageK, years: demF.years }, 'clone-in-talks')

    const c1 = copy(w)
    const own1 = squad(c1.world, user)
    const keep = new Set(own1.slice(0, 10).map((c) => c.id))
    for (const c of Object.values(c1.world.clones)) if (c.clubId === user && !keep.has(c.id)) c.injuredFor = 3
    assert.ok(pendingDecisions(c1).some((d) => d.kind === 'squad-short'), 'the squad-short decision is raised')
    refused(c1, { type: 'sign-emergency', cloneId: f.id }, 'not-a-free-agent')
    refused(c1, { type: 'sign-emergency', cloneId: g.id }, 'not-a-free-agent')
    ok(c1, { type: 'auto-sign-emergency' })
    assert.equal(c1.world.clones[f.id].clubId, null, 'auto-sign-emergency signs not f')
    assert.equal(c1.world.clones[g.id].clubId, null, 'auto-sign-emergency signs not g')

    const c2 = copy(w)
    const need = 31 - squad(c2.world, user).length
    assert.ok(need >= 0, `the user's eligible squad starts at ${squad(c2.world, user).length}`)
    const adds = freeAgents(c2.world).filter((c) => c.id !== f.id && c.id !== g.id && !inTalks(c2.world, c.id)).sort((a, b) => a.id - b.id).slice(0, need)
    assert.equal(adds.length, need, 'enough free agents to bring the user\'s eligible squad to 31')
    for (const c of adds) {
      const wageK = demand(c2.world, c2.derived, c.id).wageK
      c.clubId = user
      c.contract = { wageK, untilSeason: c2.world.season + 2, academy: false }
    }
    clubsChanged(c2.world)   // clones moved by hand
    assert.equal(squad(c2.world, user).length, 31, 'the user\'s eligible squad is 31')
    assert.ok(pendingOf(c2.world, f.id), 'f is pending (32)')
    const other = freeAgents(c2.world).filter((c) => c.id !== f.id && c.id !== g.id && !inTalks(c2.world, c.id)).sort((a, b) => a.id - b.id)[0]
    assert.ok(other, 'another free agent in no talks')
    const demO = demand(c2.world, c2.derived, other.id)
    // WM-41: a full squad refuses no opening; the agreed signing waits for a free place, then is a pending signing (WM-245)
    ok(c2, { type: 'walk-away', negotiationId: ng.id })
    ok(c2, { type: 'open-negotiation', cloneId: other.id, wageK: 2 * demO.wageK, years: demO.years })
    const no = c2.world.market!.negotiations.at(-1)!
    assert.deepEqual([no.kind, no.cloneId, no.status, no.turn], ['free-agent', other.id, 'open', 'clone'])
    no.hidden.score = 0
    delete no.refusal
    no.hidden.reservationWageK = 1
    playKept(c2, user, new Set([no.id]))
    assert.deepEqual([no.status, no.waiting], ['open', { wageK: 2 * demO.wageK, years: demO.years, place: 1 }], 'the agreed signing waits for a place')
    assert.equal(pendingOf(c2.world, other.id), undefined, 'no pending signing before a place is free')
    const freed = c2.world.clones[adds[0].id]
    freed.clubId = null
    freed.contract = null
    clubsChanged(c2.world)   // a clone moved by hand
    playKept(c2, user, new Set([no.id]))
    assert.equal(no.status, 'completed', 'a freed place completes the signing')
    assert.equal(c2.world.clones[other.id].clubId, null, 'he is still a free agent')
    const po = pendingOf(c2.world, other.id)
    assert.deepEqual(po && [po.buyerId, po.sellerId, po.feeK, po.wageK, po.window, po.season], [user, null, 0, 2 * demO.wageK, 'winter', 1])
  })
}

/**
 * FSG-004 (WM-108, WM-109, WM-245): season 1 ended by hand and the career walked to matchday 10 of season 2, every AI club
 * rich, every clone unlisted and every clone at a club marked as joined in season 2; every AI club in ascending id asks aiOpen with the matchday options and refuses each candidate. Some attempt names a free
 * agent with need upgrade or replacement, none names a free agent in talks or with a pending transfer; the first such club k opens
 * h's signing at its first wage offer with that need, the clone's answer pinned to a yes. As matchday 10 is played k's talks
 * complete into a pending signing for winter season 2, agreed on matchday 10, with the agreed wage and a pre-agreement item with
 * fromClubId null, toClubId k and fee 0; k's aiPlan wage room is 38 times the agreed wage lower than with that pending signing
 * removed, and its pending arrivals hold h. At winter-window day 1 of season 2 h is at k with joinedSeason 2 and a free-agent news
 * item with fromClubId null and toClubId k.
 */
export function fsg004(): void {
  withSeeds('fsg-004', (seed) => {
    const s = career(seed), w = s.world, user = w.userClubId!
    settle(s)
    kept(s, user)
    toSummary(s)
    kept(s, user)
    toNextSummer(s)
    kept(s, user)
    assert.equal(w.season, 2)
    assert.deepEqual(w.phase, { kind: 'summer-window', day: 1 })
    while (!atPhase(s, 10)) stepKept(s, user)
    assert.ok(atPhase(s, 10), 'matchday 10 of season 2')
    rich(w, aiClubs(w))
    // a free agent tops a club's ranking only when no club clone is a candidate: every clone unlisted (the market puts a listed clone
    // first) and every clone at a club marked as joined this season, so on this matchday none is bought (WM-92) or on an AI
    // club's list (WM-95)
    for (const c of Object.values(w.clones)) {
      delete c.listed
      if (c.clubId !== null) c.joinedSeason = w.season
    }
    const attempts: { k: ClubId; cloneId: CloneId; clubId: number | null; need: MarketNeed }[] = []
    for (const k of aiClubs(w)) {
      aiOpen(w, s.derived, k, marketDay(w, s.derived), newScan(w), (x, need) => {
        attempts.push({ k, cloneId: x.id, clubId: x.clubId, need })
        return false
      }, undefined, { matchday: true })
    }
    const freeAttempts = attempts.filter((a) => a.clubId === null)
    if (freeAttempts.length === 0) throw new RetrySeed('no attempt names a free agent')
    for (const a of freeAttempts) {
      assert.equal(inTalks(w, a.cloneId), false, `an attempt names a free agent in talks or pending: ${JSON.stringify(a)}`)
    }
    const a = freeAttempts[0]
    assert.ok(a.need.kind === 'upgrade' || a.need.kind === 'replacement', `a free-agent attempt's need is ${a.need.kind}`)
    const k = a.k, h = w.clones[a.cloneId]
    assert.ok(h, 'the free agent exists')
    openNegotiation(s, k, h.id, null, { limitK: null, need: a.need })
    const n = w.market!.negotiations.at(-1)!
    assert.deepEqual([n.kind, n.cloneId, n.buyerId, n.sellerId, n.status, n.turn, n.openedDay], ['free-agent', h.id, k, null, 'open', 'clone', 10])
    const agreedWage = n.terms!.offerWageK!, agreedYears = n.terms!.offerYears ?? n.terms!.demandYears
    n.hidden.score = 0
    delete n.refusal
    n.hidden.reservationWageK = 1
    const events = playKept(s, user)
    assert.equal(n.status, 'completed', `k's talks: ${n.status} ${n.stage} ${n.end ?? ''}`)
    const p = pendingOf(w, h.id)
    assert.ok(p, 'a pending signing for h')
    assert.deepEqual(p, {
      cloneId: h.id, buyerId: k, sellerId: null, feeK: 0, wageK: agreedWage, years: agreedYears, agreedSeason: 2, agreedMatchday: 10,
      window: 'winter', season: 2, bidders: 1,
    })
    const pre = newsOf(events).find((i) => i.kind === 'pre-agreement' && i.cloneId === h.id)
    assert.ok(pre, 'a pre-agreement item for h')
    assert.deepEqual([pre.fromClubId, pre.toClubId, pre.feeK], [null, k, 0])
    const roomWith = aiPlan(w, k).wageRoomK
    const wc = structuredClone(w)
    wc.pendingTransfers = (wc.pendingTransfers ?? []).filter((t) => t.cloneId !== h.id)
    const roomWithout = aiPlan(wc, k).wageRoomK
    assert.equal(roomWithout - roomWith, WM34.matchdays * agreedWage, 'the pending wage lowers the wage room by 38 wages')
    assert.ok(pendingArrivals(w, k).some((t) => t.cloneId === h.id), 'k\'s pending arrivals hold h')
    while (!(w.phase.kind === 'winter-window' && w.phase.day === 1)) stepKept(s, user)
    kept(s, user)
    const h2 = w.clones[h.id]
    assert.ok(h2, 'h is still in the world')
    assert.equal(h2.clubId, k)
    assert.equal(h2.joinedSeason, 2)
    const item = (w.news ?? []).find((i) => i.kind === 'free-agent' && i.cloneId === h.id && i.season === 2)
    assert.ok(item, 'a free-agent item for h in season 2')
    assert.deepEqual([item.window, item.day, item.fromClubId, item.toClubId], ['winter', 1, null, k])
  })
}
