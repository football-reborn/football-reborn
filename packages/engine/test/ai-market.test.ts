// The AI market where a spec row cannot say it: the WM-90 replacement's signing, the harness playing the user's club
// (WM-114) and what of the AI clubs' talks reaches the user.
import { clubsChanged } from '../src/club-index.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  WM39, ageOf, ambitionZ, applyCommand, buildDerived, buildPackIndex, createCareer, demand, fundamentalValue, marketDay, pendingDecisions,
  type Clone, type ClubId, type Command, type EngineEvent, type Session,
} from '../src/index.ts'
import { lendClone } from '../src/loans.ts'
import { signClone } from '../src/shirts.ts'
import { mkt014, mkt015 } from './lively-market-rows.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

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
const eligible = (s: Session, c: Clone) => ageOf(c, s.world.season) >= WM39.eligibleAge
const squad = (s: Session, k: ClubId | null) => Object.values(s.world.clones).filter((c) => c.clubId === k && eligible(s, c)).sort((a, b) => a.id - b.id)
const aiClubs = (s: Session) => (Object.keys(s.world.clubs).map(Number) as ClubId[]).filter((k) => k !== s.world.userClubId).sort((a, b) => a - b)

/** AI club `k` short of a goalkeeper, none free, the user's last calm goalkeeper the cheapest in the world and on the user's list (the listed goalkeepers come first): `k` bids for it as day 1 ends. */
function bidForUser(seed: string): { s: Session; k: ClubId; g: Clone } {
  const s = summer(seed), w = s.world, k = aiClubs(s)[0]
  for (const c of squad(s, k).filter((x) => x.role === 'P').slice(-2)) Object.assign(c, { clubId: null, contract: null, shirt: null })
  clubsChanged(s.world)   // clones moved by hand
  for (const c of squad(s, null)) if (c.role === 'P') delete w.clones[c.id]
  s.derived = buildDerived(w)
  const g = squad(s, w.userClubId).filter((c) => c.role === 'P' && ambitionZ(c) <= 0.5).at(-1)!
  const rest = Object.values(w.clones).filter((c) => c.clubId !== null && c.role === 'P' && c.id !== g.id).map((c) => c.marketValueK)
  g.marketValueK = Math.min(Math.floor(fundamentalValue(w, s.derived, g.id) / 2), Math.min(...rest) - 1)
  g.listed = true
  return { s, k, g }
}

test('a market day that forgets only the clubs of its moves reads as one built after them', () => {
  const s = summer('g230-moves'), w = s.world, clubs = Object.keys(w.clubs).map(Number) as ClubId[], [, a, b, c, e] = clubs
  const day = marketDay(w, s.derived)
  const read = (x: ReturnType<typeof marketDay>) => ({
    clubs: clubs.map((k) => ({ k, squad: x.squad(k).map((y) => y.id), bill: x.bill(k), next: x.nextBill(k), lineup: x.lineup(k), level: x.level(k), covers: [...(x.covers(k) ?? [])], top: [...x.top(k)], loans: [...x.loanList(k)] })),
    free: x.freeAgents().map((y) => y.id), all: x.clubClones().map((y) => y.id), wage: x.freeByWage('M').map((y) => y.id), value: x.clubByValue('D').map((y) => y.id),
    of: Object.values(w.clones).filter((y) => eligible(s, y)).map((y) => [y.id, x.demand(y.id), y.clubId !== null && x.listed(y), y.clubId === null ? 0 : x.ask(y)]),
  })
  assert.deepEqual(read(day), read(marketDay(w, s.derived)))
  const pick = (k: ClubId | null) => squad(s, k).find((y) => y.role === 'M' && !y.loan)!
  // a renewal at a club no later move touches, then a purchase, a free agent's signing and a loan
  const renewed = pick(e)
  renewed.contract = { wageK: renewed.contract!.wageK + 50, untilSeason: w.season + 3, academy: false }
  day.changed({ kind: 'renewal', buyerId: e, sellerId: null, cloneId: renewed.id })
  const bought = pick(a), free = pick(null), lent = squad(s, c).filter((y) => y.role === 'D' && y.contract)[0]
  signClone(w, bought, b)
  day.changed({ kind: 'purchase', buyerId: b, sellerId: a, cloneId: bought.id })
  assert.deepEqual(read(day), read(marketDay(w, s.derived)), 'after the renewal and the purchase')
  signClone(w, free, a)
  free.contract = { wageK: 40, untilSeason: w.season, academy: false }
  day.changed({ kind: 'free-agent', buyerId: a, sellerId: null, cloneId: free.id })
  lendClone(w, lent, a, 50)
  day.changed({ kind: 'loan', buyerId: a, sellerId: c, cloneId: lent.id })
  assert.deepEqual(read(day), read(marketDay(w, s.derived)), 'after the signing and the loan')
})

test('WM-90: the free agent a seller below 0 at a role minimum signs on a sale joins through signClone (WM-195)', () => {
  const s = summer('ai-market-replace'), w = s.world, user = w.userClubId!
  const k = aiClubs(s)[3]
  const keepers = squad(s, k).filter((c) => c.role === 'P')
  const target = [...keepers].sort((a, b) => a.marketValueK - b.marketValueK).find((c) => ambitionZ(c) <= 0.5) ?? keepers[0]
  delete w.clones[keepers.find((c) => c.id !== target.id)!.id]   // the seller at its goalkeeper minimum
  clubsChanged(w)   // a clone deleted by hand
  w.clubs[k].finance.budgetK = -1000
  s.derived = buildDerived(w)
  const free = squad(s, null).filter((c) => c.role === 'P')
  const lowest = Math.min(...free.map((c) => demand(w, s.derived, c.id).wageK))
  const replacement = free.find((c) => demand(w, s.derived, c.id).wageK === lowest)!
  must(s, { type: 'open-negotiation', cloneId: target.id, feeK: Math.ceil(1.6 * target.marketValueK) })
  const n = w.market!.negotiations.find((x) => x.cloneId === target.id && x.buyerId === user)!
  for (let day = 1; n.status === 'open' && day < 5; day++) {
    if (n.turn === 'buyer' && n.stage === 'fee') must(s, { type: 'accept', negotiationId: n.id })
    if (n.turn === 'buyer' && n.stage === 'terms') must(s, { type: 'counter', negotiationId: n.id, wageK: n.terms!.demandWageK, years: n.terms!.demandYears })
    must(s, { type: 'advance-window-day' })
  }
  assert.equal(n.status, 'completed', `the purchase: ${n.status} ${n.end}`)
  const r = w.clones[replacement.id], d = demand(w, s.derived, r.id)
  assert.equal(r.clubId, k, 'the seller signed the free goalkeeper with the lowest demand')
  assert.deepEqual([r.joinedSeason, r.clubMatches, r.freeSeasons], [w.season, 0, 0], 'signed through signClone: it joined this season and counts from 0')
  assert.ok(r.shirt !== null && squad(s, k).filter((c) => c.shirt === r.shirt).length === 1, 'a shirt of its own')
  assert.ok(r.contract && r.contract.untilSeason >= w.season)
  assert.ok(w.news!.some((x) => x.kind === 'free-agent' && x.cloneId === r.id && x.toClubId === k && x.fromClubId === null && x.feeK === 0 && x.wageK === r.contract!.wageK))
  assert.ok(r.contract!.wageK >= d.wageK * 0.7, 'at its demand when it signed')
})

test('WM-114: under the harness the user\'s club answers a bid for its clone itself and nothing waits for the user', () => {
  const { s, k, g } = bidForUser('ai-market-harness')
  s.harness = { userAi: true }
  must(s, { type: 'advance-window-day' })
  const n = s.world.market!.negotiations.find((x) => x.cloneId === g.id && x.buyerId === k)!
  assert.ok(n, 'the bid')
  assert.equal(typeof n.hidden.reservationK, 'number', 'the user\'s club draws R as an AI seller')
  assert.ok(n.status !== 'open' || n.fee!.counterK !== null || n.fee!.agreedK !== null, 'the seller answered as the day began')
  assert.deepEqual(pendingDecisions(s), [])
  must(s, { type: 'advance-window-day' })
})

test('the AI clubs\' own talks reach the user only as transfer news', () => {
  const s = summer('ai-market-news'), w = s.world
  for (const c of Object.values(w.clones)) if (c.clubId !== null && c.clubId !== w.userClubId && c.contract && c.id % 4 === 0) c.contract.untilSeason = w.season
  const events = [...must(s, { type: 'advance-window-day' })]
  // an AI club may bid for the user's surplus clone from season 1; the user turns each bid down
  for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') must(s, { type: 'walk-away', negotiationId: d.negotiationId })
  events.push(...must(s, { type: 'advance-window-day' }))
  const ai = w.market!.negotiations.filter((n) => n.buyerId !== w.userClubId && n.sellerId !== w.userClubId)
  assert.ok(ai.length > 10 && ai.some((n) => n.status === 'completed'), 'the AI clubs renewed')
  const party = new Set(w.market!.negotiations.filter((n) => n.buyerId === w.userClubId || n.sellerId === w.userClubId).map((n) => n.id))
  assert.ok(!events.some((e) => e.type === 'negotiation-updated' && !party.has(e.negotiationId)), 'no update of a negotiation the user is not party to')
  const items = events.filter((e) => e.type === 'transfer-news').map((e) => (e as Extract<EngineEvent, { type: 'transfer-news' }>).item)
  // WM-90, WM-99: a seller's replacement is a free agent signed with the sale, in no talks of his own
  const talked = new Set(w.market!.negotiations.map((n) => n.cloneId)), role = (id: Clone['id']) => w.clones[id].role
  const placed = items.filter((x) => !talked.has(x.cloneId))
  for (const x of placed) {
    assert.deepEqual([x.kind, x.fromClubId, x.feeK], ['free-agent', null, 0])
    assert.ok(items.some((y) => y.kind === 'purchase' && y.fromClubId === x.toClubId && role(y.cloneId) === role(x.cloneId)), `clone ${x.cloneId} replaces a clone his club sold`)
  }
  assert.deepEqual(items.filter((x) => talked.has(x.cloneId)).map((x) => x.cloneId).sort((a, b) => a - b), ai.filter((n) => n.status === 'completed').map((n) => n.cloneId).sort((a, b) => a - b))
})

// the user's transfer list (lively-market-rows.ts)
test('MKT-014: a listed user clone is on the list for WM-94 and a candidate for WM-109\'s need (4), one bid a day for a club at 0 or more', mkt014)
test('MKT-015: set-listed lists the user\'s eligible clone until removed or the clone leaves, and rejects others\' clones and academy clones', mkt015)
