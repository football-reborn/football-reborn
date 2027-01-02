// useCareer (runtime-design §12.2, §12.3): the CareerView after every accepted command, the last command's events, the world's
// clubs for names, the user's squad and manager. A rejection is kept with its code for the control that sent it.
import { create } from 'zustand'

import { countBank, countCareer, countError, countSeason, countStep } from '../app/count.ts'
import { request } from '../app/engine.ts'
import { lastPlayed, pacingOf } from '../app/pacing.ts'
import { EngineError } from '../worker/client.ts'
import type {
  CareerView, ClubId, ClubListView, CommandBody, EventView, ManagerView, ProtocolError, ResultView, SimulateTarget, SquadView,
} from '../worker/protocol.ts'
import { useDealReveal } from './deal-reveal.ts'
import { useEndedTalks } from './ended-talks.ts'
import { useMoments } from './moments.ts'
import { useLeague } from './league.ts'
import { firstNameOf, useSession } from './session.ts'
import { simulateBody, simulatePartsOf, useSimulateParts, type SimulateChoices } from './simulate-parts.ts'

export interface Career {
  career: CareerView | null
  events: EventView[]
  clubs: ClubListView | null
  manager: ManagerView | null
  squad: SquadView | null
  /** the career version the squad was read at; a command that changes it leaves the squad stale until the next read. */
  squadAt: number
  busy: boolean
  error: ProtocolError | null
  /** the command `error` refused, so a rejection can name the deal it was about. */
  failed: CommandBody | null
  /** new-career on the session's seed, coach, first name, league and club. */
  create(): Promise<boolean>
  /** `then` runs once the engine took the command or the run, before the new career is on screen and `busy` clears, so a summary
   *  opens while the action still holds the Home. */
  command(body: CommandBody, then?: Settle): Promise<boolean>
  simulate(target: SimulateTarget, then?: Settle, choices?: SimulateChoices): Promise<boolean>
  cancel(): Promise<void>
  /** The world's clubs, read while the draft is on screen so Home opens with their names. */
  loadClubs(): Promise<void>
  /** The world's clubs, the user's squad and manager, read once the draft is over. */
  loadHome(): Promise<void>
}

/** what follows an accepted command or run before the screen is released: the career before it and after it, and its events. */
export type Settle = (before: CareerView, after: CareerView, events: EventView[]) => Promise<void>

/** Runs `then` on the career before and after, if both are known; its failure leaves the command accepted. */
async function settle(then: Settle | undefined, before: CareerView | null, after: CareerView, events: EventView[]): Promise<void> {
  if (!then || !before) return
  try { await then(before, after, events) } catch { /* the summary is not opened; the Home still shows the result */ }
}

const errorOf = (e: unknown): ProtocolError => (e instanceof EngineError ? e.error : { code: 'engine-fault', reason: 'exception' })

/** the rollover changes the world's clubs (WM-128), so a new season drops the clubs read in the last one. */
const newSeason = (before: CareerView | null, after: CareerView): { clubs?: null } => (before && before.season !== after.season ? { clubs: null } : {})

export const useCareer = create<Career>((set, get) => ({
  career: null, events: [], clubs: null, manager: null, squad: null, squadAt: -1, busy: false, error: null, failed: null,

  async create() {
    const s = useSession.getState()
    if (s.coachId === null || s.clubId === null) return false
    set({ busy: true, error: null })
    try {
      const r = await request<{ events: EventView[]; career: CareerView; careerId?: string | null }>({
        kind: 'session',
        body: { type: 'new-career', seed: s.seed, clubId: s.clubId, coachId: s.coachId, firstName: firstNameOf(s), league: s.league, redraws: s.redraws },
      })
      set({ career: r.career, events: r.events, clubs: null, manager: null, squad: null, busy: false })
      useEndedTalks.getState().open(r.careerId ?? null)   // the new career's kept ended talks (none for a fresh id)
      const session = useSession.getState()
      countBank(session.almanacKind, session.almanac?.repo ?? null)
      void countStep('career')
      void countCareer()
      return true
    } catch (e) {
      const error = errorOf(e)
      if (error.code === 'engine-fault') countError()
      set({ busy: false, error })
      return false
    }
  },
  async command(body, then) {
    set({ busy: true, error: null, failed: null })
    try {
      const r = await request<{ events: EventView[]; career: CareerView }>({ kind: 'command', body })
      const before = get().career
      await settle(then, before, r.career, r.events)
      if (before?.phase.name === 'draft' && r.career.phase.name !== 'draft') void countStep('draft')
      if (before && lastPlayed(before, r.career)) void countStep('match')
      if (before && before.phase.name !== 'summary' && r.career.phase.name === 'summary') {
        void countStep('season')
        void countSeason()
      }
      set({ career: r.career, events: r.events, busy: false, ...newSeason(before, r.career) })
      // the last answer clears the stop's banner at once
      if (useLeague.getState().stop?.reason === 'decision' && pacingOf(r.career).waiting === 0) useLeague.getState().clearStop()
      useDealReveal.getState().play(r.events)
      useMoments.getState().play(r.events)
      useEndedTalks.getState().play(r.events, before?.season ?? r.career.season)
      return true
    } catch (e) {
      const error = errorOf(e)
      if (error.code === 'engine-fault') countError()
      set({ busy: false, error, failed: body })
      return false
    }
  },
  async simulate(target, then, choices) {
    set({ busy: true, error: null })
    const current = get().career
    useLeague.getState().simulating(target, current?.userClubId ?? null)   // the progress pushes and the stop's reason
    const picked = current !== null && current.userClubId !== null ? choices ?? simulatePartsOf(useSimulateParts.getState()) : undefined
    try {
      const r = await request<Extract<ResultView, { stop: unknown; career: unknown }>>({
        kind: 'session', body: picked ? simulateBody(target, picked) : { type: 'simulate-to', target },
      })
      const before = get().career
      await settle(then, before, r.career, [])
      // the stop reaches Home after the summary has opened over it, so Home never shows the stop beside the career of before
      useLeague.getState().stopped(r.stop)
      if (before && lastPlayed(before, r.career)) void countStep('match')
      if (before && before.phase.name !== 'summary' && r.career.phase.name === 'summary') {
        void countStep('season')
        void countSeason()
      }
      set({ career: r.career, busy: false, ...newSeason(before, r.career) })
      return true
    } catch (e) {
      useLeague.getState().stopped('cancelled')
      const error = errorOf(e)
      if (error.code === 'engine-fault') countError()
      set({ busy: false, error })
      return false
    }
  },
  async cancel() {
    await request({ kind: 'cancel' })
  },
  async loadClubs() {
    if (!get().clubs) set({ clubs: await request<ClubListView>({ kind: 'query', body: { type: 'clubs' } }) })
  },
  async loadHome() {
    const career = get().career
    if (!career) return
    // without a club the Home still reads the clubs, which name the job offers and the World sections
    if (career.userClubId === null) {
      const clubs = get().clubs ?? await request<ClubListView>({ kind: 'query', body: { type: 'clubs' } })
      set({ clubs, manager: null, squad: null })
      return
    }
    const at = career.version
    const [clubs, squad] = await Promise.all([
      get().clubs ?? request<ClubListView>({ kind: 'query', body: { type: 'clubs' } }),
      request<SquadView>({ kind: 'query', body: { type: 'squad', clubId: career.userClubId as ClubId } }),
    ])
    set({ clubs, manager: squad.manager, squad, squadAt: at })
  },
}))
