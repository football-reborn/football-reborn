// useDealReveal (DEC-37, G367): a purchase or a free-agent signing of the user's, agreed by every party, of a clone whose legend has
// a stature of 6, 6.5 or 7 plays the draft's reveal at that stature's level. A deal agreed now that joins later (a pre-agreement or
// a pre-contract) plays it when its clone arrives, on the arrival's transfer-news event; an immediate signing plays it on the
// completed negotiation-updated, whose preceding transfer-news item names the clone. The reveals a command or a simulation calls
// for play one after another, over whatever screen is open.
import { create } from 'zustand'

import { engine } from '../app/engine.ts'
import type { CloneNameView, EventView } from '../worker/protocol.ts'

export interface DealRevealItem { key: number; level: 1 | 2 | 3; name: CloneNameView }

let next = 0

/** The reveal `e` calls for, named from `before`, the event just ahead of it; null when it calls for none. */
function revealOf(e: EventView, before: EventView | undefined): DealRevealItem | null {
  if (e.type === 'transfer-news') {
    if (e.reveal === 0 || e.item.name === null) return null
    return { key: next++, level: e.reveal, name: e.item.name }
  }
  if (e.type !== 'negotiation-updated' || e.status !== 'completed' || e.reveal === 0) return null
  if (before?.type !== 'transfer-news' || before.item.name === null) return null
  return { key: next++, level: e.reveal, name: before.item.name }
}

/** The reveals a command's events call for, in their order. */
export function dealReveals(events: readonly EventView[]): DealRevealItem[] {
  return events.flatMap((e, i) => revealOf(e, events[i - 1]) ?? [])
}

interface DealReveal {
  queue: DealRevealItem[]
  /** Queues the reveals of a command's events. */
  play(events: readonly EventView[]): void
  /** The reveal on screen ended or was skipped: the next one, if any. */
  done(): void
}

export const useDealReveal = create<DealReveal>((set) => ({
  queue: [],
  play(events) {
    const add = dealReveals(events)
    if (add.length) set((s) => ({ queue: [...s.queue, ...add] }))
  },
  done() {
    set((s) => ({ queue: s.queue.slice(1) }))
  },
}))

let listening = false

/** Simulate-to pushes each event of its steps (host.ts): a deal agreed in one of them queues its reveal too. Registered once. */
export function listenDealReveals(): void {
  if (listening) return
  listening = true
  let before: EventView | undefined
  engine().onPush((p) => {
    if (p.push !== 'event') return
    const r = revealOf(p.event, before)
    before = p.event
    if (r) useDealReveal.setState((s) => ({ queue: [...s.queue, r] }))
  })
}
