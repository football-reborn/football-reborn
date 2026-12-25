// Row VIS-033 (WM-246): a window day's rumours come from the AI clubs' talks for notable clones or from links drawn among
// plausible fits, at most the cap a day, the same on the same seed, and reading them changes nothing. Expected values are read
// from the world and the market, never from rumours.ts. Run by rumours.test.ts and by specs/adapters/views.ts.
import assert from 'node:assert/strict'

import {
  WM39, WM91, WM108, WM246, ageOf, assertViewShape, buildPackIndex, createCareer, rumours, runQuery, worldHash,
  type Clone, type CloneId, type ClubId, type Rumour, type Session,
} from '../src/index.ts'
import { reserveK } from '../src/finance.ts'
import { committedK } from '../src/pending.ts'
import { declineBids, ok } from './helpers.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const SEED = 'vis-033-b'
const career = (): Session => createCareer(pack, { seed: SEED, userClubId: pack.league.clubIds[2], ...testUser(pack) }) as Session
const frozen = (s: Session) => [worldHash(s.world), s.version, s.journal.length]
const pairs = (rs: readonly { cloneId: number; buyerId: number; sellerId: number }[]) => rs.map((r) => `${r.cloneId}:${r.buyerId}:${r.sellerId}`)

/** WM-246's notable clones, from the world: the user's league's clubs' 11 most valuable eligible clones, the world's 30, his bids. */
function notable(s: Session): Set<CloneId> {
  const w = s.world, user = w.userClubId!
  const league = new Set(w.leagues.find((l) => l.clubIds.includes(user))!.clubIds)
  const eligible = Object.values(w.clones).filter((c) => c.clubId !== null && ageOf(c, w.season) >= WM39.eligibleAge)
  const byValue = (a: Clone, b: Clone) => b.marketValueK - a.marketValueK || a.id - b.id
  const out = new Set<CloneId>()
  for (const k of league) for (const c of eligible.filter((x) => x.clubId === k).sort(byValue).slice(0, WM246.starters)) out.add(c.id)
  for (const c of [...eligible].sort(byValue).slice(0, WM246.top)) out.add(c.id)
  for (const n of w.market?.negotiations ?? []) if (n.kind === 'purchase' && n.buyerId === user) out.add(n.cloneId)
  return out
}

/** One window day's rumours checked against the market: each is a report of talks or a link that passes WM-246's fit. */
function checkDay(s: Session, rs: readonly Rumour[]): { talks: number; links: number } {
  const w = s.world, p = w.phase as { kind: 'summer-window' | 'winter-window'; day: number }
  const last = p.kind === 'summer-window' ? WM91.summer : WM91.winter
  const where = `${p.kind} day ${p.day}`
  assert.ok(rs.length <= WM246.cap, `${where}: ${rs.length} rumours over the cap`)
  assert.equal(new Set(rs.map((r) => r.cloneId)).size, rs.length, `${where}: one rumour a clone`)
  const market = w.market?.negotiations ?? [], marks = notable(s)
  let talks = 0, links = 0
  for (const r of rs) {
    const c = w.clones[r.cloneId]
    assert.ok(marks.has(r.cloneId), `${where}: clone ${r.cloneId} is notable`)
    assert.notEqual(r.buyerId, w.userClubId, `${where}: the user's club is never the rumoured buyer`)
    const own = market.filter((n) => n.kind === 'purchase' && n.buyerId === r.buyerId && n.cloneId === r.cloneId && n.openedOnMatchday !== true)
    if (r.talks) {
      talks++
      // the first talks of that club for him in the window, opened in the advance into this day, still open as the paper is read
      const first = own.sort((a, b) => a.openedDay - b.openedDay || a.id - b.id)[0]
      assert.ok(first, `${where}: talks behind the rumour of ${r.cloneId}`)
      assert.ok(first.openedDay === p.day - 1 || (p.day === last && first.openedDay === p.day), `${where}: opened on day ${first.openedDay}`)
      assert.equal(first.status, 'open', `${where}: talks that ended, or a completed purchase, print no rumour`)
      assert.equal(first.sellerId, r.sellerId)
    } else {
      links++
      assert.equal(own.length, 0, `${where}: a link has no talks behind it`)
      assert.equal(market.some((n) => n.kind === 'purchase' && n.buyerId === r.buyerId && n.cloneId === r.cloneId), false)
      assert.equal(r.sellerId, c.clubId)
      assert.notEqual(c.clubId, w.userClubId, `${where}: no link for the user's own clone`)
      // a need at his position and the budget for him
      const there = Object.values(w.clones).filter((x) => x.clubId === r.buyerId && ageOf(x, w.season) >= WM39.eligibleAge && x.mainPosition === c.mainPosition)
      assert.ok(there.every((x) => x.marketValueK < c.marketValueK), `${where}: club ${r.buyerId} has a clone at ${c.mainPosition} worth as much`)
      const free = Math.max(0, w.clubs[r.buyerId].finance.budgetK - committedK(w, r.buyerId) - reserveK(w, r.buyerId))
      assert.ok(WM108.feeShare * free >= c.marketValueK, `${where}: club ${r.buyerId} has the budget for ${r.cloneId}`)
    }
  }
  return { talks, links }
}

/** The window's rumours day by day, each day's view checked, with the user's purchase of a clone opened on day 2. */
function walk(): { days: string[][]; talks: number; links: number; bid: CloneId } {
  const s = career()
  ok(s, { type: 'auto-complete-draft' })
  const user = s.world.userClubId as ClubId
  const days: string[][] = []
  let talks = 0, links = 0, bid = -1 as CloneId
  while (s.world.phase.kind === 'summer-window') {
    declineBids(s)
    if (s.world.phase.day === 2) {
      // the user bids for an AI club's clone that no other rule makes notable, so his bid does
      const before = notable(s)
      const c = Object.values(s.world.clones).find((x) => x.clubId !== null && x.clubId !== user && ageOf(x, s.world.season) >= WM39.eligibleAge && !before.has(x.id))!
      ok(s, { type: 'open-negotiation', cloneId: c.id, feeK: c.marketValueK })
      bid = c.id
      assert.ok(notable(s).has(c.id), 'a clone the user bid for is notable')
    }
    const before = frozen(s)
    const view = runQuery(s, { type: 'newspaper' })
    const rs = rumours(s.world)
    assert.deepEqual(frozen(s), before, 'reading the rumours changed the session')
    assertViewShape(view)
    assert.equal(view.kind, 'newspaper')
    if (view.kind !== 'newspaper') throw new Error('newspaper')
    assert.deepEqual(pairs(view.rumours), pairs(rs), 'the view prints the day\'s rumours in order')
    for (const r of view.rumours) assert.ok(r.name && r.name.dnaCode, 'each rumour names its clone')
    // a copy of the world reads the same rumours: a pure function of the world and its seed
    assert.deepEqual(pairs(rumours(structuredClone(s.world))), pairs(rs))
    const n = checkDay(s, rs)
    talks += n.talks; links += n.links
    days.push(pairs(rs))
    ok(s, { type: 'advance-window-day' })
  }
  // on a matchday the paper prints none
  assert.equal(s.world.phase.kind, 'matchday')
  assert.deepEqual(rumours(s.world), [])
  return { days, talks, links, bid }
}

export function vis033(): void {
  const a = walk()
  assert.ok(a.talks > 0, 'the window printed reports of talks')
  assert.ok(a.links > 0, 'the window printed links')
  assert.equal(a.days[0].length, 0, 'day 1 prints no rumour: no talks opened yet')
  // the same seed and commands print the same rumours every day
  const b = walk()
  assert.deepEqual(b.days, a.days)
}
