// UI-404…UI-406: on the e2e career, the first league matchday a clone of the user's club misses suspended (WM-179) and after whose
// last matchday owed he may play the user's next match on the screen the e2e opens then: the cup day's match when his club plays
// that week (WM-262, WM-263: the cup's bans and Sunday's injuries), else the league's, found by playing the career the game's
// worker plays (one-sale.ts's e2eCareer: the same runtime pack, seed, coach, first name, world draw and suggested club, the draft
// auto-completed) as the game's Simulate to matchday N plays it: the worker's nextStep and its commands until the target, each
// decision on the way answered as answerDecisions answers it (every reply walked away from, the emergency signing made). The e2e
// then simulates to that matchday from Tables › Fixtures and finds him under Unavailable (in the stands before).
import {
  LEAGUE, applyCommand, nextStep, pendingDecisions, runQuery, type ClubId, type Session, type SimulateTarget,
} from '../../packages/engine/src/index.ts'
import { e2eCareer, settle } from './one-sale.ts'

/** The suspended clone, the matchday he misses (next to play once the earlier ones are played), and the matches he owes then. */
export interface OneSuspension { cloneId: number; matchday: number; bans: number }

/** Plays toward `target` as the worker's simulate-to does, answering each decision that stops it as the e2e does. */
export function simulateTo(s: Session, target: SimulateTarget): void {
  for (let n = 0; n < 10_000; n++) {
    const step = nextStep(s, target)
    if (!('stop' in step)) {
      const r = applyCommand(s, step)
      if (!r.ok) throw new Error(`${step.type} rejected: ${r.rejection.code}`)
      continue
    }
    if (step.stop === 'target-reached') return
    const waiting = pendingDecisions(s).length
    settle(s)
    if (waiting === 0 || pendingDecisions(s).length >= waiting) throw new Error(`simulate stopped on ${step.stop}: ${pendingDecisions(s)[0]?.kind ?? 'no decision'}`)
  }
  throw new Error('simulate did not reach its target')
}

/**
 * The first league matchday of season 1 that a fit clone of the user's club misses suspended and after whose last matchday owed he
 * may play the user's next match on the screen the e2e opens then: the cup day's match when his club plays that week (WM-262,
 * WM-263: the cup's bans and Sunday's injuries), else the league's (UI-406 puts him in the eleven then), in the order the bans end;
 * the earliest ban, then the lowest id, when several end together.
 */
export function oneSuspension(seed: string): OneSuspension {
  const { s } = e2eCareer(seed)
  const user = s.world.userClubId as ClubId
  const banned = new Map<number, OneSuspension>()
  for (let md = 2; md <= 38; md++) {
    simulateTo(s, { matchday: md })
    for (const c of Object.values(s.world.clones)) {
      if (c.clubId !== user || c.injuredFor > 0 || (c.cards[LEAGUE]?.bans ?? 0) === 0 || banned.has(c.id)) continue
      banned.set(c.id, { cloneId: c.id, matchday: md, bans: c.cards[LEAGUE]!.bans })
    }
    const owed = [...banned.values()].filter((b) => b.matchday + b.bans - 1 === md)
    if (owed.length === 0) continue
    settle(s)
    const r = applyCommand(s, { type: 'play-matchday' })
    if (!r.ok) throw new Error(`play-matchday rejected: ${r.rejection.code}`)
    settle(s)
    // sacked after that matchday (WM-282), he has no Squad to pick the clone in
    if (s.world.userClubId !== user) throw new Error(`${seed}: the board sacks the user after matchday ${md}`)
    const squad = runQuery(s, { type: 'squad', clubId: user })
    if (squad.kind !== 'squad') throw new Error(`squad query rejected: ${squad.code}`)
    const rows = new Map(squad.rows.map((row) => [row.cloneId, row]))
    const back = owed.sort((a, b) => a.matchday - b.matchday || a.cloneId - b.cloneId)
      .find((b) => { const row = rows.get(b.cloneId); return row?.injuredFor === 0 && row.suspendedFor === 0 })
    if (back) return back
  }
  throw new Error('no clone of the user\'s club was suspended in season 1 and fit after his ban')
}
