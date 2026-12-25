// The bench's run in the worker (runtime-design §19.8): a career of the four-league world on a seed, played by WM-114's user policy
// as the balance harness plays it (`playCareer` without its facts), each operation timed on the worker's clock. The host imports it
// on the first `bench` request, so the game's start-up load does not carry it (P6).
import type { AlmanacClubs } from '@football-reborn/contract'
import {
  afterRollover, applyCommand, harnessAnswer, harnessCareer, nextStep, passDeadline, todaysFriendly,
  type Command, type PackIndex, type Session,
} from '@football-reborn/engine'

import { envelopeText, saveMeta } from '../persistence/envelope.ts'
import { MemoryStore } from '../persistence/memory-store.ts'
import { writeSave } from '../persistence/slots.ts'
import type { BenchOp, BenchResult } from './protocol.ts'

export const BENCH_OPS: readonly BenchOp[] = [
  'create-career', 'matchday', 'friendly-day', 'window-day', 'summer-window', 'winter-window', 'rollover', 'season', 'save', 'save-hold', 'lookahead-copy',
]

export interface BenchDeps {
  /** Gives the worker's event loop a turn after each step, so pushes and queries are not held for a whole season. */
  yieldToLoop(): Promise<void>
  /** Called after each season with its number and a copy of every sample so far. */
  onSeason(season: number, ops: Record<BenchOp, number[]>): void
}

const now = () => performance.now()

function apply(session: Session, cmd: Command): void {
  const r = applyCommand(session, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
}

/** The heap the runtime reports: Chromium's `performance.memory`, else Node's; null where neither exists. */
function heapBytes(): number | null {
  const memory = (performance as { memory?: { usedJSHeapSize?: number } }).memory
  if (typeof memory?.usedJSHeapSize === 'number') return memory.usedJSHeapSize
  const proc = (globalThis as { process?: { memoryUsage?: () => { heapUsed: number } } }).process
  return proc?.memoryUsage ? proc.memoryUsage().heapUsed : null
}

/**
 * Plays `seasons` seasons. A season runs from the rollover before it (none in season 1) to its season end, and leaves out the
 * lookahead copies, which the game makes while the user reads. The rollover runs from `continue` to summer-window day 1, the youth
 * draft and the user's AI upkeep included. On a friendly day the user's `play-friendly` plays the day's friendlies first, as the
 * card's Simulate does, timed as the friendly day; a window day is one `advance-window-day`; after each one still inside the window
 * the run copies the world and Derived as the worker's lookahead does. The save is the host's: the envelope's JSON, its gzip and
 * the atomic write to a store in memory, read back and opened.
 */
export async function runBench(pack: PackIndex, clubs: AlmanacClubs, seed: string, seasons: number, deps: BenchDeps): Promise<Omit<BenchResult, 'packLoadMs'>> {
  const ops = Object.fromEntries(BENCH_OPS.map((op) => [op, [] as number[]])) as Record<BenchOp, number[]>
  let t = now()
  const session = harnessCareer(pack, seed, clubs)
  ops['create-career'].push(now() - t)
  session.harness = { userAi: true }   // WM-114: the user's club under the whole AI rule
  for (let y = 1; y <= seasons; y++) {
    const start = now()
    let copies = 0, summer = 0, winter = 0
    if (y > 1) {
      t = now()
      apply(session, { type: 'continue' })
      while (session.world.phase.kind === 'season-end') apply(session, harnessAnswer(session))
      afterRollover(session)
      ops.rollover.push(now() - t)
    }
    for (;;) {
      const step = nextStep(session, 'season-end')
      if ('stop' in step && step.stop !== 'decision') break
      if ('stop' in step && passDeadline(session)) continue
      const cmd = 'stop' in step ? harnessAnswer(session) : step
      const phase = session.world.phase.kind
      if (cmd.type === 'advance-window-day' && todaysFriendly(session.world)) {
        t = now()
        apply(session, { type: 'play-friendly' })
        const ms = now() - t
        ops['friendly-day'].push(ms)
        summer += ms
      }
      t = now()
      apply(session, cmd)
      const ms = now() - t
      if (cmd.type === 'play-matchday') ops.matchday.push(ms)
      if (cmd.type === 'advance-window-day') {
        ops['window-day'].push(ms)
        if (phase === 'summer-window') summer += ms
        else winter += ms
        const next = session.world.phase.kind
        if (next === 'summer-window' || next === 'winter-window') {
          t = now()
          structuredClone({ world: session.world, derived: session.derived })
          const copy = now() - t
          ops['lookahead-copy'].push(copy)
          copies += copy
        }
      }
      await deps.yieldToLoop()
    }
    if (summer) ops['summer-window'].push(summer)
    if (winter) ops['winter-window'].push(winter)
    ops.season.push(now() - start - copies)
    deps.onSeason(y, Object.fromEntries(BENCH_OPS.map((op) => [op, [...ops[op]]])) as Record<BenchOp, number[]>)
  }
  // the host's save; `save-hold` is the part that holds the worker without a pause, the envelope's JSON text
  t = now()
  const start = { seed, userClubId: session.world.userClubId ?? 0, coach: session.world.userManager?.coachId ?? 0, league: 0 }
  const meta = saveMeta(session, new Date().toISOString())
  const text = envelopeText(session, meta, start)
  ops['save-hold'].push(now() - t)
  const saved = await writeSave(new MemoryStore(), 'career-1', text, { meta, fingerprint: session.pack.fingerprint }, deps.yieldToLoop)
  ops.save.push(now() - t)
  if (!saved.saved) throw new Error(`the save failed: ${saved.reason}`)
  return { bench: { seed, seasons }, ops, heapBytes: heapBytes(), saveJsonBytes: new TextEncoder().encode(text).byteLength, saveGzipBytes: saved.size }
}
