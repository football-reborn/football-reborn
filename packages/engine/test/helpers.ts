// Helpers shared by the engine's tests: a command that must pass or be refused, a copy of a session, and the way through the
// decisions that stop a career.
import assert from 'node:assert/strict'

import {
  applyCommand, buildDerived, pendingDecisions, worldHash,
  type Command, type EngineEvent, type PackIndex, type Rejection, type Session, type World,
} from '../src/index.ts'

/** Applies a command that must be accepted. */
export function ok(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}

/** Applies a command that must be refused with `code` and leave the session as it was. */
export function refused(s: Session, cmd: unknown, code: string): Rejection {
  const before = [worldHash(s.world), s.journal.length, s.version]
  const r = applyCommand(s, cmd as Command)
  assert.ok(!r.ok, `accepted: ${JSON.stringify(cmd)}`)
  assert.equal(r.rejection.code, code, JSON.stringify(r.rejection))
  assert.deepEqual([worldHash(s.world), s.journal.length, s.version], before, `${JSON.stringify(cmd)} changed the session`)
  return r.rejection
}

/** A session on a copy of a world, with no journal. `boardKeepsUser`: the board never sacks the user, so a long career goes on. */
export function copyOf(pack: PackIndex, w: World, { boardKeepsUser = false }: { boardKeepsUser?: boolean } = {}): Session {
  const world = structuredClone(w)
  return { pack, world, derived: buildDerived(world), journal: [], version: 0, ...(boardKeepsUser ? { boardKeepsUser } : {}) }
}

/** Answers every pending decision: talks walked away from, except those in `keep`, a lineup picked, a short squad filled. */
export function settle(s: Session, keep: ReadonlySet<number> = new Set()): void {
  for (;;) {
    const d = pendingDecisions(s).find((x) => !(x.kind === 'negotiation-reply' && keep.has(x.negotiationId)))
    if (!d) return
    if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else if (d.kind === 'lineup-invalid') ok(s, { type: 'auto-pick-lineup', rotation: false })
    else if (d.kind === 'squad-short') ok(s, { type: 'auto-sign-emergency' })
    else assert.fail(`unexpected decision ${d.kind}`)
  }
}

/** Walks away from every talk that waits for the user's answer. */
export function declineBids(s: Session): void {
  for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
}

/** From the season summary to day 1 of the next summer window, the youth drafts picked automatically. */
export function toNextSummer(s: Session): void {
  ok(s, { type: 'continue' })
  while (s.world.phase.kind === 'season-end') ok(s, { type: 'auto-draft-youth' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
}
