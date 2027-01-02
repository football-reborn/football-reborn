// useLeague (runtime-design §12.2): the table, fixtures and top scorers of the division the Tables screen shows, the result of the
// matchday the user just played with the events of his club, and the state of a running `simulate-to`: the matchday it reached from
// the worker's progress pushes, and why it stopped. It holds views only; the engine computes every outcome (P1).
import { create } from 'zustand'

import { engine, request } from '../app/engine.ts'
import { cupKey } from '../components/cup-steps.ts'
import { EngineError } from '../worker/client.ts'
import type {
  CupDayResultView, CupId, CupView, EventView, FixturesView, FriendlyResultView, HonoursView, LiveRoundView, MatchdayResultView, PhaseView, ScorersView, SimulateTarget, StandingsView, StopReason,
} from '../worker/protocol.ts'

/** The league matchdays of a season (WM-34). */
export { MATCHDAYS } from '../worker/protocol.ts'

export type Attendance = Extract<EventView, { type: 'attendance' }>
/** The events of the user's club a matchday brings, in the order the engine sent them: injuries and changes of stars. */
export type NewsEvent = Extract<EventView, { type: 'injury' } | { type: 'stars-changed' }>

/** the league matchdays a run played, counted from its progress pushes: the matchdays, the user's wins, draws and losses and
 *  his position in the table of the last one; null until a matchday is counted. */
export interface Tally { matchdays: number; won: number; drawn: number; lost: number; position: number | null }

export interface Stop { reason: StopReason | 'cancelled'; target: SimulateTarget; matchday: number | null; tally: Tally | null }

/** the day a running simulation last passed and the user's division as it left it, from its pushes; null when none runs or before
 *  its first step. `next` is the phase a matchday or cup day led to, null after another step. */
export interface LiveRun { passed: PhaseView; next: PhaseView | null; round: LiveRoundView | null }

export interface League {
  table: StandingsView | null
  fixtures: FixturesView | null
  scorers: ScorersView | null
  result: MatchdayResultView | null
  attendance: Attendance | null
  news: NewsEvent[]
  /** The matchday a running simulation last played, from its progress pushes; null when none runs. */
  progress: number | null
  /** the day a running simulation last passed and the user's division as it left it, from its pushes; null when none runs or before
   *  its first step. */
  live: LiveRun | null
  target: SimulateTarget | null
  stop: Stop | null
  /** The career versions the table, the fixtures and the scorers were read at; a load of the same division at the same version keeps what is held. */
  version: number
  fixturesVersion: number
  scorersVersion: number
  loadTable(version: number, division: number): Promise<void>
  loadFixtures(matchday: number, version: number, division: number): Promise<void>
  loadScorers(version: number, division: number): Promise<void>
  /** each cup's view by `cupKey`, with the career version it was read at; null before the season's cups are drawn. */
  cups: Record<string, { view: CupView | null; version: number }>
  loadCup(cup: CupId, version: number): Promise<void>
  /** each competition's roll of honour, with the career version it was read at. */
  honours: Record<number, { view: HonoursView; version: number }>
  loadHonours(competition: number, version: number): Promise<void>
  /** After play-matchday: the result of `matchday` in the user's division (or `division` given), the attendance and the news of its events. */
  played(matchday: number, events: EventView[], userClubId: number | null, division?: number): Promise<void>
  /** the cup day's results of `date`, the user's own match in full and the news of its events. */
  cupDay: CupDayResultView | null
  cupNews: NewsEvent[]
  playedCup(date: number, events: EventView[], userClubId: number | null): Promise<void>
  /** the friendly day whose results `loadFriendly` read: the user's friendly in full and the day's friendlies of his league. */
  friendly: FriendlyResultView | null
  loadFriendly(day: number): Promise<void>
  /** the events of the last matchday a `simulate-to` run played, from its pushes, for that matchday's summary (the attendance). */
  runEvents(): EventView[]
  simulating(target: SimulateTarget, userClubId: number | null): void
  stopped(reason: StopReason | 'cancelled'): void
  clearStop(): void
}

let listening = false
/** a run's events pushed since its last matchday, and those of its last matchday (the step that pushed its progress); a matchday's
 *  events come with two pushes when the user's club played a cup match on its date. */
let pending: EventView[] = []
let lastRound: EventView[] = []
/** the run's tally, the last matchday it counted and the user's club, reset by simulating(). */
let tally: Tally | null = null
let lastCounted: number | null = null
let runClubId: number | null = null

/**
 * The tally after one `simulate-progress` push: a league matchday not yet counted whose round carries that matchday's results with a
 * fixture of the user's club adds the matchday, his win, draw or loss and his position in the round's table; anything else leaves
 * the tally and `last` as they were. A cup day pushes its matchday again, so it adds nothing.
 */
export function countRound(
  tally: Tally | null,
  last: number | null,
  push: { matchday: number; passed: PhaseView; round: LiveRoundView | null },
  userClubId: number | null,
): { tally: Tally | null; last: number | null } {
  if (userClubId === null || push.matchday === last || push.passed.name !== 'matchday') return { tally, last }
  const round = push.round
  if (!round || !round.result || round.result.matchday !== push.matchday) return { tally, last }
  const fixture = round.result.fixtures.find((f) => f.homeId === userClubId || f.awayId === userClubId)
  if (!fixture) return { tally, last }
  const own = fixture.homeId === userClubId ? fixture.homeGoals : fixture.awayGoals
  const other = fixture.homeId === userClubId ? fixture.awayGoals : fixture.homeGoals
  const row = round.table.rows.find((r) => r.clubId === userClubId)
  const held: Tally = tally ?? { matchdays: 0, won: 0, drawn: 0, lost: 0, position: null }
  return {
    tally: {
      matchdays: held.matchdays + 1,
      won: held.won + (own > other ? 1 : 0),
      drawn: held.drawn + (own === other ? 1 : 0),
      lost: held.lost + (own < other ? 1 : 0),
      position: row ? row.position : held.position,
    },
    last: push.matchday,
  }
}

/** The events of the user's club a matchday brings: training injuries and changes of stars. */
const newsOf = (events: EventView[], userClubId: number | null): NewsEvent[] =>
  events.filter((e): e is NewsEvent =>
    (e.type === 'injury' && e.clubId === userClubId && e.cause === 'training') || (e.type === 'stars-changed' && e.clubId === userClubId))

export const useLeague = create<League>((set, get) => ({
  table: null, fixtures: null, scorers: null, result: null, attendance: null, news: [], progress: null, live: null, target: null, stop: null, version: -1, fixturesVersion: -1, scorersVersion: -1, cups: {}, honours: {},
  cupDay: null, cupNews: [],
  friendly: null,

  async loadTable(version, division) {
    if (get().table?.division === division && get().version === version) return
    const table = await request<StandingsView>({ kind: 'query', body: { type: 'standings', division } })
    set({ table, version })
  },
  async loadFixtures(matchday, version, division) {
    const held = get().fixtures
    if (held?.matchday === matchday && held.division === division && get().fixturesVersion === version) return
    const fixtures = await request<FixturesView>({ kind: 'query', body: { type: 'fixtures', matchday, division } })
    set({ fixtures, fixturesVersion: version })
  },
  async loadScorers(version, division) {
    if (get().scorers?.division === division && get().scorersVersion === version) return
    const scorers = await request<ScorersView>({ kind: 'query', body: { type: 'scorers', division } })
    set({ scorers, scorersVersion: version })
  },
  async loadCup(cup, version) {
    const key = cupKey(cup)
    if (get().cups[key]?.version === version) return
    let view: CupView | null
    try {
      view = await request<CupView>({ kind: 'query', body: { type: 'cup', cup } })
    } catch (e) {
      // the cups are drawn when the season starts (WM-131), so before it a cup section is reached with no cup to show
      if (!(e instanceof EngineError && e.error.code === 'rejected' && e.error.reason === 'unknown-cup')) throw e
      view = null
    }
    set({ cups: { ...get().cups, [key]: { view, version } } })
  },
  async loadHonours(competition, version) {
    if (get().honours[competition]?.version === version) return
    const view = await request<HonoursView>({ kind: 'query', body: { type: 'honours', competition } })
    set({ honours: { ...get().honours, [competition]: { view, version } } })
  },
  async played(matchday, events, userClubId, division) {
    const event = events.find((e): e is Attendance => e.type === 'attendance') ?? null
    const news = newsOf(events, userClubId)
    set({ result: null, attendance: event, news })
    const result = await request<MatchdayResultView>({ kind: 'query', body: { type: 'matchday-result', matchday, ...(division === undefined ? {} : { division }) } })
    // on a cup week the close's attendance comes with the cup day, so the cup day's league summary reads the gate
    const attendance = event ?? (result.gate ? { type: 'attendance' as const, ...result.gate, clubId: result.gate.clubId as Attendance['clubId'] } : null)
    set({ result, attendance })
  },
  async playedCup(date, events, userClubId) {
    set({ cupDay: null, cupNews: newsOf(events, userClubId) })
    set({ cupDay: await request<CupDayResultView>({ kind: 'query', body: { type: 'cup-day-result', date } }) })
  },
  async loadFriendly(day) {
    set({ friendly: await request<FriendlyResultView>({ kind: 'query', body: { type: 'friendly-result', day } }) })
  },
  runEvents: () => lastRound,
  simulating(target, userClubId) {
    if (!listening) {
      listening = true
      engine().onPush((p) => {
        if (get().progress === null) return
        if (p.push === 'event') pending.push(p.event)
        else if (p.push === 'simulate-progress') {
          lastRound = p.matchday === get().progress ? [...lastRound, ...pending] : pending
          pending = []
          const counted = countRound(tally, lastCounted, p, runClubId)
          tally = counted.tally
          lastCounted = counted.last
          set({ progress: p.matchday, live: { passed: p.passed, next: p.phase, round: p.round } })
        } else if (p.push === 'simulate-day') set({ live: { passed: p.passed, next: null, round: p.round } })
      })
    }
    pending = []
    lastRound = []
    tally = null
    lastCounted = null
    runClubId = userClubId
    set({ progress: 0, live: null, target, stop: null })
  },
  stopped(reason) {
    const { target, progress } = get()
    set({ stop: { reason, target: target ?? 'next-decision', matchday: progress || null, tally }, progress: null, live: null, target: null })
    tally = null
    lastCounted = null
    runClubId = null
  },
  clearStop: () => set({ stop: null }),
}))
