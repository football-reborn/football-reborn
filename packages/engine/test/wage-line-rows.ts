// WM-95; option D: an AI club lists a starter paid above the eleven's median wage only while 38 × its wage bill exceeds
// 68% of its expected revenue plus its free budget (its budget less the committed fees and 10% of the revenue, 0 at least), so a
// club whose free budget carries the part of the season's wage bill above the line keeps its dear starters; every other WM-95
// condition is unchanged. Run by wage-line.test.ts and by specs/adapters/market-arrivals.ts.
import assert from 'node:assert/strict'

import {
  ageOf, applyCommand, buildDerived, buildPackIndex, committedK, createCareer, isListed, marketDay,
  type ClubId, type CloneId, type Command, type EngineEvent, type PendingTransfer, type Session, type World,
} from '../src/index.ts'
import { WM39, WM95 } from '../src/constants.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

function ok(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
function career(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s), JSON.stringify(s))
  ok(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s
}
/** A copy of the session's world, with a session of its own. */
function copy(s: Session): Session {
  const w = structuredClone(s.world)
  return { pack: s.pack, world: w, derived: buildDerived(w), journal: [], version: 0 }
}

/** A club's eligible clones (of eligible age), ascending id. */
function eligibleAt(w: World, k: ClubId): CloneId[] {
  return Object.values(w.clones).filter((c) => c.clubId === k && ageOf(c, w.season) >= WM39.eligibleAge)
    .map((c) => c.id).sort((a, b) => a - b)
}
/** The eleven's median wage: the 6th of the 11 starters' wages sorted ascending. */
function medianOf(w: World, starters: readonly CloneId[]): number {
  const wages = starters.map((id) => w.clones[id].contract?.wageK ?? 0).sort((a, b) => a - b)
  return wages[Math.floor(wages.length / 2)]
}
/** The listed starters of `k` on copy `s`, sorted by id. */
function listedStarters(s: Session, k: ClubId): CloneId[] {
  const day = marketDay(s.world, s.derived), starters = day.lineup(k)?.starters ?? []
  return starters.filter((id) => isListed(s.world, s.derived, id, day)).sort((a, b) => a - b)
}
/** The listed non-starters of `k` on copy `s`, sorted by id. */
function listedNonStarters(s: Session, k: ClubId): CloneId[] {
  const day = marketDay(s.world, s.derived), starters = new Set(day.lineup(k)?.starters ?? [])
  return eligibleAt(s.world, k).filter((id) => !starters.has(id) && isListed(s.world, s.derived, id, day)).sort((a, b) => a - b)
}

/**
 * MKT-046: the free budget takes the E above the line off the dear-starter test. On copies of the world with k's expected revenue
 * X = (38 × B − E) / 0.68 and R = 10% of X: at budget R + E + 1 none of its starters is listed; at R + E − 1, at R + E + 1
 * with a pending arrival's fee committed, and with WM95.reservePct at 30, exactly its starters paid above the median wage are.
 */
export function mkt046(): void {
  const s = career('mkt-046'), w0 = s.world
  assert.deepEqual(w0.phase, { kind: 'summer-window', day: 1 }, 'the career is at summer-window day 1')
  assert.ok(!w0.pendingTransfers || w0.pendingTransfers.length === 0, 'the world has no pending transfer')
  const d0 = buildDerived(w0), day0 = marketDay(w0, d0)
  const ais = Object.keys(w0.clubs).map((x) => Number(x) as ClubId).filter((k) => k !== w0.userClubId).sort((a, b) => a - b)
  const k = ais.find((club) => {
    const lineup = day0.lineup(club)
    if (!lineup) return false
    const median = medianOf(w0, lineup.starters)
    return lineup.starters.some((id) => ageOf(w0.clones[id], w0.season) < 30 && (w0.clones[id].contract?.wageK ?? 0) > median)
  })
  assert.ok(k !== undefined, 'an AI club has a starter under 30 paid above its eleven\'s median wage')
  const B = day0.bill(k), E = 1000, X = (38 * B - E) / 0.68, R = 0.1 * X
  const other = ais.find((club) => club !== k)
  assert.ok(other !== undefined, 'another AI club exists')
  const sellerClone = eligibleAt(w0, other)[0]
  assert.ok(sellerClone !== undefined, `club ${other} holds an eligible clone`)

  const mk = (): Session => {
    const c = copy(s)
    c.world.clubs[k].finance.expectedRevenueK = X
    return c
  }
  const a = mk()
  a.world.clubs[k].finance.budgetK = R + E + 1
  a.derived = buildDerived(a.world)
  const b = mk()
  b.world.clubs[k].finance.budgetK = R + E - 1
  b.derived = buildDerived(b.world)
  const c = mk()
  c.world.clubs[k].finance.budgetK = R + E + 1
  const pending: PendingTransfer = {
    cloneId: sellerClone, buyerId: k, sellerId: other, feeK: 2, wageK: 0, years: 1,
    agreedSeason: c.world.season, agreedMatchday: 1, bidders: 1, window: 'winter', season: c.world.season,
  }
  c.world.pendingTransfers = [pending]
  c.derived = buildDerived(c.world)
  const d = mk()
  d.world.clubs[k].finance.budgetK = R + E + 1
  d.derived = buildDerived(d.world)

  const rec = WM95 as unknown as Record<string, number>
  const hadReserve = Object.hasOwn(rec, 'reservePct'), prevReserve = rec.reservePct
  let dStarters: CloneId[], dNonStarters: CloneId[]
  try {
    rec.reservePct = 30
    dStarters = listedStarters(d, k)
    dNonStarters = listedNonStarters(d, k)
  } finally {
    if (hadReserve) rec.reservePct = prevReserve
    else delete rec.reservePct
  }

  for (const [name, x] of [['a', a], ['b', b], ['c', c], ['d', d]] as const) {
    assert.ok(38 * marketDay(x.world, x.derived).bill(k) > 0.68 * x.world.clubs[k].finance.expectedRevenueK, `(${name}) 38 × B exceeds 68% of X`)
  }

  const startersA = listedStarters(a, k)
  assert.deepEqual(startersA, [], '(a): no starter of k is listed when the free budget carries E + 1')

  const expected: CloneId[] = (() => {
    const starters = marketDay(b.world, b.derived).lineup(k)?.starters ?? []
    const median = medianOf(b.world, starters)
    return starters.filter((id) => (b.world.clones[id].contract?.wageK ?? 0) > median).sort((x, y) => x - y)
  })()
  const startersB = listedStarters(b, k)
  const startersC = listedStarters(c, k)
  assert.deepEqual(startersB, expected, '(b): exactly the starters paid above the median wage are listed')
  assert.deepEqual(startersC, expected, '(c): exactly the starters paid above the median wage are listed')
  assert.deepEqual(dStarters, expected, '(d): exactly the starters paid above the median wage are listed')

  const nonA = listedNonStarters(a, k), nonB = listedNonStarters(b, k), nonC = listedNonStarters(c, k)
  assert.deepEqual(nonB, nonA, '(b): k\'s listed non-starters match (a)')
  assert.deepEqual(nonC, nonA, '(c): k\'s listed non-starters match (a)')
  assert.deepEqual(dNonStarters, nonA, '(d): k\'s listed non-starters match (a)')

  assert.equal(committedK(c.world, k), 2, '(c): k\'s committed fees are 2')
}
