// Rows of WM-97, WM-109,
// an
// AI club bids for a clone whose join chance, as it sees it, passes its need's bar. Run by no-dead-bids.test.ts and by
// specs/adapters/negotiation.ts.
import assert from 'node:assert/strict'

import {
  WM97, WM109, ambitionZ, applyCommand, buildDerived, buildPackIndex, createCareer, joinChance, managersOf, marketDay, pendingDecisions,
  type Command, type MarketNeed, type EngineEvent, type Negotiation, type Session,
} from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

function ok(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}

/** Walks away from every reply waiting for the user. */
function settle(s: Session): void {
  for (let i = 0; i < 50; i++) {
    const d = pendingDecisions(s)[0]
    if (d?.kind !== 'negotiation-reply') return
    ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
  }
}

/**
 * NEG-034: over the summer window of a synthetic career, the user's ambitious bench clones listed on day 1,
 * every purchase and free-agent signing an AI club opens on a window day before the deadline day is for a clone whose join
 * chance (WM-97, WM-109), read with the day's market memo (the state the openings read, a friendly of the day played first),
 * passes the bar of the bid's need: 0.5 for a bench clone, 0.35 for an upgrade, 0.2 otherwise. A skip of a clone who would
 * refuse is gone: the bids for the user's clones are among them, and the clone may still refuse.
 */
const bar = (need: MarketNeed | null): number =>
  need?.kind === 'bench' ? WM109.joinBar.bench : need?.kind === 'upgrade' ? WM109.joinBar.upgrade : WM109.joinBar.need
export function neg034(): void {
  const s = createCareer(pack, { seed: 'g17m', userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s))
  ok(s, { type: 'auto-complete-draft' })
  const w = s.world, user = w.userClubId!
  const xi = new Set(marketDay(w, s.derived).lineup(user)?.starters ?? [])
  const bench = Object.values(w.clones).filter((c) => c.clubId === user && !xi.has(c.id) && ambitionZ(c) > WM97.ambZ).sort((p, q) => p.id - q.id)
  let listed = 0
  for (const c of bench) if (applyCommand(s, { type: 'set-listed', cloneId: c.id, listed: true }).ok) listed++
  assert.ok(listed >= 2, `the user lists ${listed} ambitious bench clones`)

  let checked = 0, forUser = 0, dead = 0
  const deadOnes: string[] = []
  while (w.phase.kind === 'summer-window') {
    const d = w.phase.day
    settle(s)
    applyCommand(s, { type: 'play-friendly' })   // a friendly passed by is played before the openings: play it first
    const pre = structuredClone(w), derived = buildDerived(pre), memo = marketDay(pre, derived, false, managersOf(pre, s.pack))
    const held = w.market, before = new Set((held?.negotiations ?? []).map((n) => n.id))
    ok(s, { type: 'advance-window-day' })
    const market = held ?? w.market
    // a loan's bar is WM-275's on loanJoinChance (the LOAN rows), so only purchases and signings are read here
    const opened = (market?.negotiations ?? []).filter((n: Negotiation) => !before.has(n.id) && n.kind !== 'renewal' && n.kind !== 'loan' && n.openedDay === d && !n.openedOnMatchday)
    for (const n of opened) {
      checked++
      if (n.sellerId === user) forUser++
      const p = joinChance(pre, derived, memo, n.buyerId, pre.clones[n.cloneId])
      if (p < bar(n.hidden.need)) { dead++; deadOnes.push(`day ${d}: club ${n.buyerId} for clone ${n.cloneId}, ${p.toFixed(2)}`) }
    }
  }
  assert.equal(w.phase.kind, 'matchday')
  assert.ok(checked >= 20, `${checked} openings checked`)
  assert.ok(forUser >= 1, 'a bid for a clone of the user\'s club opens')
  assert.equal(dead, 0, `${dead} of ${checked} AI openings are below their need's join bar: ${deadOnes.slice(0, 5).join('; ')}`)
}
