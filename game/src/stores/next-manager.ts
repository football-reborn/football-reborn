// useNextManager (WM-233): the pick of the user's next manager after his retired, from Home's decision. It reads page 150's coaches
// on the career's seed with those the user may pick (no clone of their person lives in the world, WM-14), the coach chosen, the
// first names offered for his clone in the season of the pick and a name typed over them; Appoint sends choose-coach.
import { create } from 'zustand'

import { request } from '../app/engine.ts'
import type { CoachListView, ManagerNameView } from '../worker/protocol.ts'
import { useCareer } from './career.ts'

export interface NextManager {
  /** Page 150's list in the career, read at `version`; `free` holds the coaches the user may pick. */
  coaches: CoachListView | null
  version: number
  coachId: number | null
  nameDraw: ManagerNameView | null
  typedName: string | null
  /** The list at the career's version, unless already held. */
  load(): Promise<void>
  /** The coach whose card's Choose was tapped, with the first name offered for his clone. */
  choose(coachId: number): Promise<void>
  anotherName(): Promise<void>
  typeName(name: string): void
  /** choose-coach with the coach and the first name; true when the engine took it. */
  appoint(): Promise<boolean>
}

/** The first name the clone takes: the one typed, else the one offered. */
export const nextFirstNameOf = (s: NextManager): string => s.typedName ?? s.nameDraw?.firstName ?? ''

export const useNextManager = create<NextManager>((set, get) => ({
  coaches: null, version: -1, coachId: null, nameDraw: null, typedName: null,
  async load() {
    const version = useCareer.getState().career?.version ?? -1
    if (get().coaches && get().version === version) return
    const coaches = await request<CoachListView>({ kind: 'query', body: { type: 'pack-coaches' } })
    set({ coaches, version })
  },
  async choose(coachId) {
    set({ coachId, nameDraw: null, typedName: null })
    const view = await request<ManagerNameView>({ kind: 'query', body: { type: 'next-manager-name', coachId, n: 0 } })
    if (get().coachId === coachId) set({ nameDraw: view })
  },
  async anotherName() {
    const { coachId, nameDraw } = get()
    if (coachId === null) return
    const view = await request<ManagerNameView>({ kind: 'query', body: { type: 'next-manager-name', coachId, n: (nameDraw?.n ?? 0) + 1 } })
    if (get().coachId === coachId) set({ nameDraw: view, typedName: null })
  },
  typeName: (name) => set({ typedName: name }),
  async appoint() {
    const s = get()
    if (s.coachId === null || !s.nameDraw) return false
    const ok = await useCareer.getState().command({ type: 'choose-coach', coachId: s.coachId, firstName: nextFirstNameOf(s) })
    if (ok) set({ coaches: null, version: -1, coachId: null, nameDraw: null, typedName: null })
    return ok
  },
}))
