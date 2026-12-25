// usePreMatch: the opponent's probable lineup for the pre-match, read once per career version and club, so Home reads it ahead on a
// matchday and the pre-match opens with it drawn (P6).
import { create } from 'zustand'

import { request } from '../app/engine.ts'
import type { ClubId, ProbableLineupView } from '../worker/protocol.ts'

export interface PreMatch {
  view: ProbableLineupView | null
  /** The career version and the club the view was read for. */
  at: string
  load(version: number, clubId: number): Promise<void>
}

export const usePreMatch = create<PreMatch>((set, get) => ({
  view: null, at: '',
  async load(version, clubId) {
    const at = `${version}-${clubId}`
    if (get().at === at) return
    set({ at })
    const view = await request<ProbableLineupView>({ kind: 'query', body: { type: 'probable-lineup', clubId: clubId as ClubId } })
    if (get().at === at) set({ view })
  },
}))
