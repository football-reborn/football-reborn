// the Market tab's views. The market view carries the open window or the next one and the user's counters; the
// negotiations view adds the window's ended negotiations; the card of the user's clone in a window carries the release cost
// (WM-88) and the minimum a refused release would break (GQ-2). An open negotiation carries the facts a decision needs.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  WM39, WM41, WM88, WM91, WM92, ageOf, applyCommand, assertViewShape, buildPackIndex, createCareer, demand, endChance, inTalks, listedAt, proficiencyBand, proficiencyValue,
  runQuery, setClub, slotValue, wageBillK, yesChance,
  type CloneCardView, type CloneId, type Command, type MarketView, type NegotiationsView, type PendingTransfer, type Session, type SquadView,
} from '../src/index.ts'
import { clubsChanged } from '../src/club-index.ts'
import { WM18 } from '../src/constants.ts'
import { renewable } from '../src/negotiation.ts'
import { nws027, nws028, vis030 } from './lively-market-rows.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

function summer(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s))
  must(s, { type: 'auto-complete-draft' })
  return s
}
function must(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}
/** Answers every decision the engine waits on the simplest way, then moves one window day or plays one matchday. */
function step(s: Session): void {
  for (const n of s.world.market?.negotiations ?? []) {
    if (n.status === 'open' && (n.buyerId === s.world.userClubId || n.sellerId === s.world.userClubId)) applyCommand(s, { type: 'walk-away', negotiationId: n.id })
  }
  const p = s.world.phase
  if (p.kind === 'summer-window' || p.kind === 'winter-window') must(s, { type: 'advance-window-day' })
  else if (p.kind === 'matchday') must(s, { type: 'play-matchday' })
  else must(s, { type: 'continue' })
}
const market = (s: Session) => runQuery(s, { type: 'market', filter: {} }) as MarketView
const eligible = (s: Session) => Object.values(s.world.clones).filter((c) => c.clubId === s.world.userClubId && ageOf(c, s.world.season) >= WM39.eligibleAge)

test('the market view names the open window, its day and deadline day, and the user\'s counters', () => {
  const s = summer('g17-market-1')
  const v = market(s), user = s.world.userClubId!
  assert.deepEqual(v.window, { window: 'summer', day: 1, lastDay: WM91.summer, deadline: false })
  assert.equal(v.next, null)
  assert.deepEqual(v.counters, {
    budgetK: s.world.clubs[user].finance.budgetK, wageBillK: wageBillK(s.world, user), squad: eligible(s).length, squadMax: WM41.max, open: 0, openMax: WM92.maxOpenUser,   // the user holds 6
    committedK: 0, pendingArrivals: 0, nextSeason: 0,   // no pending transfer on summer day 1
  })
  while (!(s.world.phase.kind === 'summer-window' && s.world.phase.day === WM91.summer)) step(s)
  assert.deepEqual(market(s).window, { window: 'summer', day: WM91.summer, lastDay: WM91.summer, deadline: true })
})

test('outside the windows the market view has no window and names the next one', () => {
  const s = summer('g17-market-2')
  while (s.world.phase.kind !== 'matchday') step(s)
  assert.equal(market(s).window, null)
  assert.deepEqual(market(s).next, { window: 'winter', season: s.world.season })
  while (!(s.world.phase.kind === 'matchday' && s.world.phase.next > WM91.winterAfterMatchday)) step(s)
  assert.deepEqual(market(s).next, { window: 'summer', season: s.world.season + 1 })
})

test('an open purchase counts among the open negotiations; one whose talks the seller ends shows under ended', () => {
  const s = summer('g17-market-3')
  // WM-93: no offer is turned down on its size; the seller's answer is a draw, pinned here to one that ends the talks
  s.harness = {
    answerU: (n) => {
      if (n.fee === null) return undefined   // the AI clubs' loan talks answer by their own draws
      const x = n.fee.offerK / n.hidden.reservationK!, yes = yesChance(x)
      return yes + ((1 - yes) * endChance(x)) / 2
    },
  }
  const user = s.world.userClubId!
  const target = Object.values(s.world.clones).filter((c) => c.clubId !== null && c.clubId !== user && ageOf(c, s.world.season) >= WM39.eligibleAge && c.marketValueK >= 100)
    .sort((a, b) => a.id - b.id)[0]
  must(s, { type: 'open-negotiation', cloneId: target.id, feeK: Math.floor(target.marketValueK * 0.3) })
  assert.equal(market(s).counters!.open, 1)
  must(s, { type: 'advance-window-day' })
  const v = runQuery(s, { type: 'negotiations' }) as NegotiationsView
  assert.deepEqual(v.items.filter((n) => n.cloneId === target.id), [])
  const ended = v.ended.find((n) => n.cloneId === target.id)
  assert.ok(ended, 'the rejected offer under ended')
  assert.deepEqual([ended.status, ended.end, ended.side], ['closed', 'rejected', 'buyer'])
  assert.equal(market(s).counters!.open, 0)
})

test('the card of the user\'s clone in a window carries the release cost and the minimum a release would break', () => {
  const s = summer('g17-market-4')
  const mine = eligible(s).filter((c) => c.contract && !c.contract.academy).sort((a, b) => a.id - b.id)
  const c = mine[0]
  const card = runQuery(s, { type: 'clone', cloneId: c.id }) as CloneCardView
  const left = WM88.perSeason + WM88.perSeason * (c.contract!.untilSeason - s.world.season)
  const keeps = mine.length - 1 >= WM41.min && mine.filter((x) => x.role === c.role).length - 1 >= WM41.roleMin[c.role]
  assert.deepEqual(card.release, { costK: Math.round(WM88.share * c.contract!.wageK * left), blocked: keeps ? null : (mine.length - 1 < WM41.min ? 'squad-min' : 'role-min') })
  // the release command agrees with the card
  const r = applyCommand(s, { type: 'release-clone', cloneId: c.id })
  assert.equal(r.ok, card.release!.blocked === null)
  // another club's clone and a matchday: no release
  const other = Object.values(s.world.clones).find((x) => x.clubId !== null && x.clubId !== s.world.userClubId)!
  assert.equal((runQuery(s, { type: 'clone', cloneId: other.id }) as CloneCardView).release, null)
  while (s.world.phase.kind !== 'matchday') step(s)
  assert.equal((runQuery(s, { type: 'clone', cloneId: mine[1].id as CloneId }) as CloneCardView).release, null)
})

test('a goalkeeper whose release would leave the club under two keepers is blocked on role-min', () => {
  const s = summer('g17-market-5')
  const keepers = eligible(s).filter((c) => c.role === 'P')
  // release keepers until the next would break WM-41's minimum of two
  for (const k of keepers.slice(0, Math.max(0, keepers.length - WM41.roleMin.P))) must(s, { type: 'release-clone', cloneId: k.id })
  const last = eligible(s).filter((c) => c.role === 'P')[0]
  const card = runQuery(s, { type: 'clone', cloneId: last.id }) as CloneCardView
  assert.equal(card.release!.blocked, eligible(s).length - 1 < WM41.min ? 'squad-min' : 'role-min')
  assert.equal(applyCommand(s, { type: 'release-clone', cloneId: last.id }).ok, false)
})

test('the card counts a pending departure as gone, as the release command does', () => {
  const s = summer('g17-market-7')
  const w = s.world, user = w.userClubId!
  const mine = () => Object.values(w.clones).filter((c) => c.clubId === user && ageOf(c, w.season) >= WM39.eligibleAge)
  // release surplus outfield clones by hand until the squad holds 23 eligible clones, every role above its minimum
  while (mine().length > 23) {
    const counts: Record<string, number> = {}
    for (const c of mine()) counts[c.role] = (counts[c.role] ?? 0) + 1
    const out = mine().filter((c) => c.role !== 'P' && counts[c.role] > WM41.roleMin[c.role] + 1).sort((a, b) => a.id - b.id)[0]
    assert.ok(out, 'a surplus outfield clone to release')
    setClub(w, out, null)
    out.contract = null
  }
  assert.equal(mine().length, 23)
  const free = mine().filter((c) => !inTalks(w, c.id)).sort((a, b) => a.id - b.id)
  const leaving = free[0], c = free[1]
  const blocked = (id: CloneId) => (runQuery(s, { type: 'clone', cloneId: id }) as CloneCardView).release!.blocked
  assert.equal(blocked(c.id), null)
  const p: PendingTransfer = {
    cloneId: leaving.id, buyerId: pack.league.clubIds[1], sellerId: user, feeK: 1, wageK: 20, years: 2,
    agreedSeason: w.season, agreedMatchday: 1, window: 'winter', season: w.season, bidders: 1,
  }
  ;(w.pendingTransfers ??= []).push(p)
  assert.equal(blocked(c.id), 'squad-min')
  const r = applyCommand(s, { type: 'release-clone', cloneId: c.id })
  assert.ok(!r.ok)
  assert.equal(r.rejection.code, 'release-not-allowed')
})

test('a free agent\'s card in a window and on a matchday carries his demand, which an offer at it opens; a club\'s clone carries none', () => {
  const s = summer('g17-market-6')
  const free = Object.values(s.world.clones).filter((c) => c.clubId === null && ageOf(c, s.world.season) >= WM39.eligibleAge).sort((a, b) => a.id - b.id)[0]
  assert.ok(free, 'a free agent')
  const card = runQuery(s, { type: 'clone', cloneId: free.id }) as CloneCardView
  assert.ok(card.signing && card.signing.demandWageK > 0 && card.signing.demandYears >= 1)
  const other = Object.values(s.world.clones).find((x) => x.clubId !== null && x.clubId !== s.world.userClubId)!
  assert.equal((runQuery(s, { type: 'clone', cloneId: other.id }) as CloneCardView).signing, null)
  must(s, { type: 'open-negotiation', cloneId: free.id, wageK: card.signing.demandWageK, years: card.signing.demandYears })
  const n = (runQuery(s, { type: 'negotiations' }) as NegotiationsView).items.find((x) => x.cloneId === free.id)!
  assert.deepEqual([n.kind, n.terms!.demandWageK, n.terms!.demandYears], ['free-agent', card.signing.demandWageK, card.signing.demandYears])
  while (s.world.phase.kind !== 'matchday') step(s)
  const still = Object.values(s.world.clones).find((c) => c.clubId === null && ageOf(c, s.world.season) >= WM39.eligibleAge)!
  // WM-92: a free agent's signing opens on a matchday too, so his card carries his demand there
  const onMatchday = (runQuery(s, { type: 'clone', cloneId: still.id }) as CloneCardView).signing
  assert.ok(onMatchday && onMatchday.demandWageK > 0 && onMatchday.demandYears >= 1)
})

// an open negotiation carries what the user decides on; an ended one carries none.
test('an open negotiation carries the clone\'s row, his demand, the user\'s budget and wage bill, and for the user\'s own clone his slot and the clone who covers it', () => {
  const s = summer('g17f-facts-1')
  const user = s.world.userClubId!
  must(s, { type: 'auto-pick-lineup', rotation: false })
  const target = Object.values(s.world.clones).filter((c) => c.clubId !== null && c.clubId !== user && ageOf(c, s.world.season) >= WM39.eligibleAge && c.marketValueK >= 100)
    .sort((a, b) => a.id - b.id)[0]
  must(s, { type: 'open-negotiation', cloneId: target.id, feeK: target.marketValueK })
  const lineup = s.world.clubs[user].lineup!
  // a starter of the user's in his last season, and a clone in his last season who does not start, when the squad holds one
  const due = renewable(s.world, user)
  const starter = due.find((c) => lineup.starters.includes(c.id)), bench = due.find((c) => !lineup.starters.includes(c.id))
  assert.ok(starter, 'a starter in his last season')
  for (const c of [starter, bench]) if (c) {
    const dem = demand(s.world, s.derived, c.id)
    must(s, { type: 'open-negotiation', cloneId: c.id, wageK: dem.wageK, years: dem.years })
  }
  const v = runQuery(s, { type: 'negotiations' }) as NegotiationsView
  const facts = (id: number) => v.items.find((n) => n.cloneId === id)!.facts!
  const money = { budgetK: s.world.clubs[user].finance.budgetK, wageBillK: wageBillK(s.world, user) }
  // another club's clone: his row as his card shows it, his demand, no slot of the user's
  const p = facts(target.id), dem = demand(s.world, s.derived, target.id)
  assert.deepEqual(p.row, (runQuery(s, { type: 'clone', cloneId: target.id }) as CloneCardView).row)
  assert.deepEqual([p.demandWageK, p.demandYears, p.own, p.budgetK, p.wageBillK], [dem.wageK, dem.years, null, money.budgetK, money.wageBillK])
  // the user's starter: his slot and the clone out of the eleven, not injured, with the highest slot value there
  const r = facts(starter.id), slot = WM18.formations[lineup.formation][lineup.starters.indexOf(starter.id)]
  assert.equal(r.own!.slot, slot)
  const out = eligible(s).filter((c) => !lineup.starters.includes(c.id) && c.injuredFor === 0)
    .sort((a, b) => slotValue(s.derived, b.id, slot) - slotValue(s.derived, a.id, slot) || a.id - b.id)
  assert.equal(r.own!.cover?.cloneId ?? null, out[0]?.id ?? null)
  if (out[0]) assert.equal(r.own!.cover!.name.firstName, out[0].name.firstName)
  if (bench) assert.deepEqual(facts(bench.id).own, { slot: null, cover: null })
  // the next day: an ended negotiation carries no facts, an open one carries them
  step(s)
  const next = runQuery(s, { type: 'negotiations' }) as NegotiationsView
  assert.ok(next.ended.length > 0)
  for (const n of next.ended) assert.equal(n.facts, null)
  for (const n of next.items) assert.ok(n.facts)
})

test('NWS-027: a purchase two clubs bid for carries bidders 2 in its news, its event and the transfers view', nws027)
test('NWS-028: the newspaper carries the deadline day\'s deals, the biggest fee first, on that day and the first day after the window', nws028)
test('VIS-030: the card of the user\'s clone carries listing (academy refused) and the squad row its listing', vis030)

// the availability boxes combine with OR; a free agent has no club and cannot be listed, so an AND is always empty.
test('the market query\'s listedOnly and freeAgents add up: both give the listed clones and the free agents together', () => {
  const s = summer('g17j-or-1')
  const c = Object.values(s.world.clones).find((x) => x.clubId !== null && x.clubId !== s.world.userClubId && ageOf(x, s.world.season) >= WM39.eligibleAge)!
  Object.assign(c, { clubId: null, contract: null, shirt: null })   // one free agent for sure
  clubsChanged(s.world)   // a clone moved by hand
  const ask = (filter: object) => (runQuery(s, { type: 'market', filter }) as MarketView).rows
  const listed = ask({ listedOnly: true }), free = ask({ freeAgents: true }), both = ask({ listedOnly: true, freeAgents: true })
  assert.ok(free.length > 0 && free.every((r) => r.clubId === null))
  assert.ok(listed.every((r) => r.listed))
  assert.deepEqual(both.map((r) => r.cloneId).sort((a, b) => a - b), [...listed, ...free].map((r) => r.cloneId).sort((a, b) => a - b))
  assert.equal(ask({}).length >= both.length, true)
  assert.equal(ask({ freeAgents: false }).length, ask({}).length)
})

// a position in the market or squad filter names the position and its band on every row, and keeps the same clones.
test('market and squad rows with a position filter carry its band; the filter keeps the clones that list it', () => {
  const s = summer('g215-position-filter')
  const user = s.world.userClubId!
  const position = 'LDM' as const
  const eligible = Object.values(s.world.clones).filter((c) => {
    const age = ageOf(c, s.world.season)
    return c.clubId !== user && age >= WM39.eligibleAge && !c.contract?.academy && listedAt(c, position)
  })
  assert.ok(eligible.length > 0, 'the generated world has eligible clones listing LDM')
  const market = runQuery(s, { type: 'market', filter: { position } }) as MarketView
  assertViewShape(market)
  assert.deepEqual(market.rows.map((r) => r.cloneId).sort((a, b) => a - b), eligible.map((c) => c.id).sort((a, b) => a - b))
  assert.ok(market.rows.some((r) => r.mainPosition !== position), 'at least one market row has another main position')
  for (const r of market.rows) {
    const c = s.world.clones[r.cloneId as CloneId]
    assert.deepEqual(r.at, { slot: position, band: proficiencyBand(proficiencyValue(c, position)) })
  }
  const noPosition = runQuery(s, { type: 'market', filter: {} }) as MarketView
  assert.ok(noPosition.rows.length > 0 && noPosition.rows.every((r) => !('at' in r)), 'no at key without a position')
  const clubId = s.world.leagues.flatMap((l) => l.clubIds).find((k) => Object.values(s.world.clones).some((c) => c.clubId === k && listedAt(c, position)))
  assert.ok(clubId !== undefined, 'a club has a clone listing LDM')
  const squadClones = Object.values(s.world.clones).filter((c) => c.clubId === clubId && listedAt(c, position))
  const squad = runQuery(s, { type: 'squad', clubId, filter: { position } }) as SquadView
  assertViewShape(squad)
  assert.deepEqual(squad.rows.map((r) => r.cloneId).sort((a, b) => a - b), squadClones.map((c) => c.id).sort((a, b) => a - b))
  assert.ok(squad.rows.some((r) => r.mainPosition !== position), 'at least one squad row has another main position')
  for (const r of squad.rows) {
    const c = s.world.clones[r.cloneId as CloneId]
    assert.deepEqual(r.at, { slot: position, band: proficiencyBand(proficiencyValue(c, position)) })
  }
  const squadNo = runQuery(s, { type: 'squad', clubId }) as SquadView
  assert.ok(squadNo.rows.length > 0 && squadNo.rows.every((r) => !('at' in r)), 'no at key without a position')
})
