// usePeople: every club's manager, read once per career version, so every page that shows a club or a match names its manager at
// once; and the person card open over the screen, a manager's or a referee's. Opening the card adds a browser history entry, so the
// system Back closes it, as the player card's.
import { useEffect } from 'react'
import { create } from 'zustand'

import { request } from '../app/engine.ts'
import { useCareer } from './career.ts'
import type { ClubManagerView, ManagersView } from '../worker/protocol.ts'

export type PersonCard = { kind: 'manager'; clubId: number } | { kind: 'referee'; code: string }

export interface People {
  managers: ReadonlyMap<number, ClubManagerView>
  /** The career version the managers were read at; -1 before the first read. */
  at: number
  /** Reads the managers at `version`, once a version; resolves when they are held. */
  load(version: number): Promise<void>
  shown: PersonCard | null
  open(card: PersonCard): void
  close(): void
}

const STATE = 'fr-person'
/** The read in flight, so a second caller at the same version waits for it. */
let reading: { version: number; done: Promise<void> } | null = null
export const usePeople = create<People>((set, get) => ({
  managers: new Map(), at: -1, shown: null,
  load(version) {
    if (reading?.version === version) return reading.done
    const done = request<ManagersView>({ kind: 'query', body: { type: 'managers' } }).then(
      (view) => { if (reading?.version === version) set({ managers: new Map(view.managers.map((m) => [m.clubId, m])), at: version }) },
      () => { if (reading?.version === version) reading = null },
    )
    reading = { version, done }
    return done
  },
  open(card) {
    if (get().shown !== null) return
    try { history.pushState({ [STATE]: 1 }, '') } catch { /* no history: the close key still closes it */ }
    set({ shown: card })
  },
  close() {
    if (get().shown === null) return
    const state: unknown = typeof history === 'undefined' ? null : history.state
    if (state && typeof state === 'object' && STATE in state) history.back()   // popstate below closes it
    else set({ shown: null })
  },
}))
if (typeof window !== 'undefined') addEventListener('popstate', () => { if (usePeople.getState().shown !== null) usePeople.setState({ shown: null }) })

/** the managers of a career left behind, forgotten with the read in flight, so the next career reads its own (forgetCareer). */
export function forgetPeople(): void {
  reading = null
  usePeople.setState(usePeople.getInitialState(), true)
}

/** The manager of `clubId` at the career's version, read when the version moves; null while reading and at a club with none. */
export function useManager(clubId: number | null): ClubManagerView | null {
  const version = useCareer((s) => s.career?.version ?? -1)
  useEffect(() => { if (version >= 0) void usePeople.getState().load(version) }, [version])
  // the managers change only at the season's rollover, so those of the version before stand while the new read is on its way
  return usePeople((s) => (clubId === null || s.at < 0 ? null : s.managers.get(clubId) ?? null))
}
