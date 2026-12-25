// useAlmanac (runtime-design §12.2): the two Almanacs' searches and lists, the open legend's page with its real career, and the
// open retired clone's record; the World tab's retired coaches and the open coach's record. The legends' list and a legend's real
// career depend on the pack alone and are kept; the world's list, a legend's clones and a record depend on the career and are read
// on each opening, a query of a few ms. The legends list filters Players and Coaches, and a legend's page remembers the part shown.
// Views only (P1, P3).
import { create } from 'zustand'

import { request } from '../app/engine.ts'
import type {
  CloneId, CoachAlmanacView, LegendCareerView, LegendListView, LegendPageView, LegendWho, RetiredCloneView, RetiredCoachView, WorldAlmanacView,
} from '../worker/protocol.ts'

export type AlmanacTab = 'legends' | 'world'
/** the World tab lists the retired clones or the retired coaches. */
export type WorldFilter = 'players' | 'coaches'

export interface Almanac {
  tab: AlmanacTab
  legendsText: string
  legendsWho: LegendWho
  legendParts: Record<number, 'player' | 'coach'>
  worldText: string
  legends: LegendListView | null
  world: WorldAlmanacView | null
  pages: Record<number, LegendPageView>
  careers: Record<number, LegendCareerView>
  records: Record<number, RetiredCloneView>
  worldFilter: WorldFilter
  coachText: string
  coaches: CoachAlmanacView | null
  coachRecords: Record<number, RetiredCoachView>
  setTab(tab: AlmanacTab): void
  setLegendsWho(who: LegendWho): void
  setLegendPart(dnaId: number, part: 'player' | 'coach'): void
  setWorldFilter(filter: WorldFilter): void
  searchLegends(text: string): Promise<void>
  searchWorld(text: string): Promise<void>
  /** The legend's page and its real career, read together; the career is read once a session. */
  openLegend(dnaId: number): Promise<void>
  openRecord(cloneId: number): Promise<void>
  searchCoaches(text: string): Promise<void>
  openCoachRecord(record: number): Promise<void>
}

export const useAlmanac = create<Almanac>((set, get) => ({
  tab: 'legends', legendsText: '', legendsWho: 'players', legendParts: {}, worldText: '', legends: null, world: null, pages: {}, careers: {}, records: {},
  worldFilter: 'players', coachText: '', coaches: null, coachRecords: {},

  setTab: (tab) => set({ tab }),
  setLegendsWho(who) {
    set({ legendsWho: who })
    void get().searchLegends(get().legendsText)
  },
  setLegendPart: (dnaId, part) => set((s) => ({ legendParts: { ...s.legendParts, [dnaId]: part } })),
  setWorldFilter: (worldFilter) => set({ worldFilter }),
  async searchLegends(text) {
    set({ legendsText: text })
    const who = get().legendsWho
    const held = get().legends
    if (held?.text === text && held.who === who) return
    const view = await request<LegendListView>({ kind: 'query', body: { type: 'legends', text, who } })
    const now = get()
    if (now.legendsText === text && now.legendsWho === who) set({ legends: view })
  },
  async searchWorld(text) {
    set({ worldText: text })
    const view = await request<WorldAlmanacView>({ kind: 'query', body: { type: 'world-almanac', text } })
    if (get().worldText === text) set({ world: view })
  },
  async openLegend(dnaId) {
    const reads: Promise<void>[] = [
      request<LegendPageView>({ kind: 'query', body: { type: 'legend', dnaId } }).then((view) => set((s) => ({ pages: { ...s.pages, [dnaId]: view } }))),
    ]
    if (!get().careers[dnaId]) {
      reads.push(request<LegendCareerView>({ kind: 'session', body: { type: 'legend-career', dnaId } })
        .then((view) => set((s) => ({ careers: { ...s.careers, [dnaId]: view } }))))
    }
    await Promise.all(reads)
  },
  async openRecord(cloneId) {
    const view = await request<RetiredCloneView>({ kind: 'query', body: { type: 'retired-clone', cloneId: cloneId as CloneId } })
    set((s) => ({ records: { ...s.records, [cloneId]: view } }))
  },
  async searchCoaches(text) {
    set({ coachText: text })
    const view = await request<CoachAlmanacView>({ kind: 'query', body: { type: 'coach-almanac', text } })
    if (get().coachText === text) set({ coaches: view })
  },
  async openCoachRecord(record) {
    const view = await request<RetiredCoachView>({ kind: 'query', body: { type: 'retired-coach', record } })
    set((s) => ({ coachRecords: { ...s.coachRecords, [record]: view } }))
  },
}))
