// useMoments: the season's moments of the user's club play once each, full screen, when the engine decides them. A command's events
// and the events Simulate-to pushes carry a `moment` event at the matchday that decides it; each is queued once by its key, and
// plays after any reveal, never over the followed match nor while the game moves on. Home's news keeps the season's list.
import { create } from 'zustand'

import { engine } from '../app/engine.ts'
import { momentKey } from '../app/moments.ts'
import type { EventView, Moment } from '../worker/protocol.ts'

interface Moments {
  queue: Moment[]
  /** The keys already queued, so a moment plays once. */
  seen: ReadonlySet<string>
  /** Queues the moments of a command's events. */
  play(events: readonly EventView[]): void
  /** The moment on screen was closed: the next one, if any. */
  done(): void
}

const momentsOf = (events: readonly EventView[]): Moment[] => events.flatMap((e) => (e.type === 'moment' ? [e.moment] : []))

export const useMoments = create<Moments>((set, get) => ({
  queue: [],
  seen: new Set(),
  play(events) {
    const seen = new Set(get().seen)
    // once each, also when one list carries a moment twice
    const add = momentsOf(events).filter((m) => !seen.has(momentKey(m)) && seen.add(momentKey(m)))
    if (!add.length) return
    set((s) => ({ queue: [...s.queue, ...add], seen: new Set([...s.seen, ...add.map(momentKey)]) }))
  },
  done() {
    set((s) => ({ queue: s.queue.slice(1) }))
  },
}))

let listening = false

/** Simulate-to pushes each event of its steps (host.ts): a moment decided in one of them is queued too. Registered once. */
export function listenMoments(): void {
  if (listening) return
  listening = true
  engine().onPush((p) => { if (p.push === 'event') useMoments.getState().play([p.event]) })
}
