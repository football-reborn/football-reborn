// useDraft (runtime-design §12.2): the season-1 DraftView, whether the user has opened the board, the candidate table's sort, the
// reveal waiting after the user's own pick (DEC-37), and the ticker: the picks the screen has seen and how many of them it has
// played. The AI clubs pick inside the user's command; the ticker plays their recorded picks back one by one afterwards, so the
// engine is never slowed. The sort and the ticker are UI state over the view and the events, never a game outcome (P1). While the
// ticker plays, the candidates the command's picks took stay listed (`held`) until their pick plays, and a career resumed mid-draft
// reads every earlier round's picks once. The ticker's pace is planned when a playback starts: the gap before each pick and the
// time each one played are kept by log index, so the rows can show them. The candidates follow the ticker's played position
// (`boardCandidates`): a played pick's clone shows taken for LINGER ms, then leaves the list (`left`), and the count of free clones
// drops as each pick plays. A pick or Auto-complete goes through `act`, which the screen's Pick and the player card's share, so
// either plays the same reveal and ticker afterwards.
import { create } from 'zustand'

import { request } from '../app/engine.ts'
import { sortRows as sortTable, firstDesc, type TableSort as DraftSort, type TableSortKey as DraftSortKey } from '../components/player-table.ts'
import type { CloneNameView, CloneRowView, CommandBody, DraftPicksView, DraftView, EventView } from '../worker/protocol.ts'
import { useCareer } from './career.ts'
import { useSquad } from './squad.ts'

/** The candidate table's columns and order, the table every list of clones shares (`player-table.ts`). */
export { TABLE_SORT_KEYS as DRAFT_SORT_KEYS, firstDesc, type TableSortKey as DraftSortKey, type TableSort as DraftSort } from '../components/player-table.ts'
const DEFAULT_SORT: DraftSort = { key: 'position', desc: false }
/** WM-16: each club holds 18 before its first pick. */
const START_SIZE = 18

export interface Reveal { level: 1 | 2 | 3; name: CloneNameView }
/** One pick in the ticker; `name` is null until a view names it (a pick of the round the command opened). */
export interface TickerPick { round: number; pick: number; clubId: number; cloneId: number; name: CloneNameView | null }

export interface Draft {
  view: DraftView | null
  /** The career version `view` was read at. */
  version: number
  /** The board is open: the user tapped Play the draft, or has already picked. */
  started: boolean
  sort: DraftSort
  reveal: Reveal | null
  /** The picks the screen has seen, in pick order, and how many of them the ticker has played. */
  log: TickerPick[]
  played: number
  /** the log index the current playback began at; the picks from it on were not shown when the command answered. */
  playFrom: number
  /** the candidate rows the command was given, kept so its picks stay listed until the ticker plays them. */
  held: readonly CloneRowView[]
  /** by log index, the gap in ms planned before a pick and the time (performance.now) it played; the time the playback began. */
  gaps: readonly number[]
  shownAt: readonly number[]
  playStart: number
  /** the log index before which every played pick's clone has left the candidates; from it up to `played` they show taken. */
  left: number
  /** the command the draft is running, a pick or Auto-complete, so the screen's foot names it. */
  pending: 'pick' | 'complete' | null
  /** sends a pick or Auto-complete; once a pick is answered, its reveal and its picks into the ticker, named from the rows the
   *  command was given. The screen's Pick and the player card's call it. */
  act(body: CommandBody, kind: 'pick' | 'complete'): Promise<boolean>
  /** The DraftView at the career's `version`; a known version is not read again. */
  load(version: number): Promise<void>
  /** Opens the board; the round's picks before the user's turn wait in the ticker. */
  start(): void
  /** A tap on a column: its first direction, or the other one when it is the column already sorted on. */
  setSort(key: DraftSortKey): void
  /** The reveal a command's events call for: the user's own pick with a level, named from the rows it was picked among. */
  revealFrom(events: EventView[], userClubId: number | null, rows: readonly CloneRowView[]): void
  /** A command's picks into the ticker, named from the rows they were picked among; the user's own pick shows at once, at `at`. */
  queue(events: EventView[], userClubId: number | null, rows: readonly CloneRowView[], at?: number): void
  /** a playback starts at log index `from` with these gaps, at time `at`. */
  plan(from: number, gaps: readonly number[], at: number): void
  /** Plays `n` more picks; `at`, the time they show. */
  advance(n: number, at?: number): void
  /** the played picks before log index `to` leave the candidates. */
  leave(to: number): void
  /** Plays the rest at once; every taken candidate leaves. */
  skip(): void
  clearReveal(): void
  reset(): void
}

let seq = 0
/** The rows in the sort's order; ties keep the engine's order. The name sorts on the DNA's name, the row's lead (DEC-25). */
export const sortRows = (rows: readonly CloneRowView[], sort: DraftSort): CloneRowView[] => sortTable(rows, sort, 'dna')

const fromView = (view: DraftView): TickerPick[] => view.picks.map((p) => ({ round: view.round, pick: p.pick, clubId: p.clubId, cloneId: p.cloneId, name: p.name }))
const fromRounds = (all: DraftPicksView): TickerPick[] =>
  all.rounds.flatMap((picks, round) => picks.map((p) => ({ round, pick: p.pick, clubId: p.clubId, cloneId: p.cloneId, name: p.name })))

/**
 * the candidates while the ticker plays: the view's free clones and, of the role on the board, the clones of the picks from
 * `playFrom` on (the rows the command was given, or the view's rows of the round's picks), in pick order after the free ones. The
 * same list object while nothing it reads changes, so the table keeps its order and its rows.
 */
export function heldCandidates(view: DraftView, log: readonly TickerPick[], playFrom: number, held: readonly CloneRowView[]): CloneRowView[] {
  const rows = new Map<number, CloneRowView>()
  for (const r of held) rows.set(r.cloneId, r)
  for (const r of view.pickedRows) rows.set(r.cloneId, r)
  const free = new Set(view.candidates.map((r) => r.cloneId))
  const extra: CloneRowView[] = []
  for (let i = playFrom; i < log.length; i++) {
    const r = rows.get(log[i].cloneId)
    if (r && r.role === view.role && !free.has(r.cloneId)) extra.push(r)
  }
  return extra.length ? [...view.candidates, ...extra] : view.candidates
}

/** a played pick's clone shows taken this many ms, then leaves the candidates. */
export const LINGER = 1000

/** the candidates at the ticker's played position. */
export interface BoardCandidates {
  /** The clones whose pick played before log index `left`: no longer listed. */
  gone: ReadonlySet<number>
  /** The clones whose pick has played since, each with the club that took him: listed, taken. */
  taken: ReadonlyMap<number, number>
  /** The free clones at the played position: the pool less every clone of it whose pick has played. */
  free: number
}

/**
 * the played-position filter over `pool`, the candidates while the ticker plays (`heldCandidates`) or the view's free clones: of
 * the picks from `playFrom` up to `played`, those before `left` have left the list and the rest show taken. A pick not played yet
 * leaves the pool as it is, so a clone the engine has already given away is listed as free until his pick plays.
 */
export function boardCandidates(pool: readonly CloneRowView[], log: readonly TickerPick[], playFrom: number, played: number, left: number): BoardCandidates {
  const listed = new Set(pool.map((r) => r.cloneId))
  const gone = new Set<number>()
  const taken = new Map<number, number>()
  for (let i = playFrom; i < played && i < log.length; i++) {
    const p = log[i]
    if (!listed.has(p.cloneId)) continue
    if (i < left) gone.add(p.cloneId)
    else taken.set(p.cloneId, p.clubId)
  }
  return { gone, taken, free: pool.length - gone.size - taken.size }
}

/** a clone's pick in the ticker, for his card: 'pending' while it waits to play (the engine has made it, the screen has not shown
 *  it), the club that took him once it has played, else null. A primitive, so a store selector can return it. */
export function pickState(s: Pick<Draft, 'log' | 'played'>, cloneId: number): number | 'pending' | null {
  for (let i = s.log.length - 1; i >= 0; i--) if (s.log[i].cloneId === cloneId) return i >= s.played ? 'pending' : s.log[i].clubId
  return null
}

/** the log index up to which the played picks have shown taken for `linger` ms at `now`; a pick played with no time (Skip, a resumed
 *  career) leaves at once. */
export function leftAt(shownAt: readonly number[], left: number, played: number, now: number, linger: number): number {
  let to = left
  while (to < played && (shownAt[to] === undefined || shownAt[to] + linger <= now)) to++
  return to
}

export const useDraft = create<Draft>((set, get) => ({
  view: null, version: -1, started: false, sort: DEFAULT_SORT, reveal: null, log: [], played: 0, playFrom: 0, held: [], gaps: [], shownAt: [], playStart: 0, left: 0,
  pending: null,
  async act(body, kind) {
    const rows = get().view?.candidates ?? []
    set({ pending: kind })
    const ok = await useCareer.getState().command(body)
    set({ pending: null })
    if (ok && kind === 'pick') {
      const { events, career } = useCareer.getState()
      const user = career?.userClubId ?? null
      get().revealFrom(events, user, rows)
      get().queue(events, user, rows, performance.now())
    }
    return ok
  },
  async load(version) {
    if (version === get().version && get().view) return
    const mine = ++seq
    const view = await request<DraftView>({ kind: 'query', body: { type: 'draft' } })
    if (mine !== seq) return
    // a card read before a pick says the clone is not the user's: the cards are read again from here
    useSquad.setState({ cards: new Map() })
    const resumed = !get().started && view.squad.length > START_SIZE
    // the round the command opened names its picks
    const names = new Map(view.picks.map((p) => [p.cloneId, p.name]))
    // a career resumed mid-draft: every round's picks so far, read once
    const all = resumed ? await request<DraftPicksView>({ kind: 'query', body: { type: 'draft-picks' } }) : null
    if (mine !== seq) return
    const log = all ? fromRounds(all) : get().log.map((p) => (p.name || !names.has(p.cloneId) ? p : { ...p, name: names.get(p.cloneId)! }))
    set({ view, version, started: get().started || resumed, log, ...(resumed ? { played: log.length, playFrom: log.length, held: [], left: log.length } : {}) })
  },
  start() {
    const { view, log } = get()
    set({ started: true, ...(view && log.length === 0 ? { log: fromView(view), played: 0, playFrom: 0, held: [], left: 0 } : {}) })
  },
  setSort: (key) => set((s) => ({ sort: s.sort.key === key ? { key, desc: !s.sort.desc } : { key, desc: firstDesc(key) } })),
  revealFrom(events, userClubId, rows) {
    const own = events.find((e) => e.type === 'draft-picked' && e.clubId === userClubId)
    if (!own || own.type !== 'draft-picked' || own.reveal === null) return
    const row = rows.find((r) => r.cloneId === own.cloneId)
    if (row) set({ reveal: { level: own.reveal, name: row.name } })
  },
  queue(events, userClubId, rows, at) {
    const names = new Map(rows.map((r) => [r.cloneId, r.name]))
    const picks: TickerPick[] = []
    for (const e of events) {
      if (e.type === 'draft-picked') picks.push({ round: e.round, pick: e.pick, clubId: e.clubId, cloneId: e.cloneId, name: names.get(e.cloneId) ?? null })
    }
    if (picks.length === 0) return
    const { log, played, shownAt } = get()
    const own = picks[0].clubId === userClubId ? 1 : 0
    // the candidates taken in the playback before leave with it; the user's own pick shows taken from now
    const times = shownAt.slice(0, log.length)
    if (own && at !== undefined) times[log.length] = at
    set({ log: [...log, ...picks], played: Math.max(played, log.length) + own, playFrom: log.length, held: rows, left: log.length, shownAt: times })
  },
  plan: (from, gaps, at) => set((s) => {
    const next = s.gaps.slice(0, from)
    gaps.forEach((g, k) => { next[from + k] = g })
    return { gaps: next, playStart: at }
  }),
  advance: (n, at) => set((s) => {
    const played = Math.min(s.log.length, s.played + n)
    if (at === undefined) return { played }
    const shownAt = s.shownAt.slice(0, s.played)
    for (let i = s.played; i < played; i++) shownAt[i] = at
    return { played, shownAt }
  }),
  leave: (to) => set((s) => (to > s.left ? { left: Math.min(to, s.played) } : {})),
  skip: () => set((s) => ({ played: s.log.length, left: s.log.length })),
  clearReveal: () => set({ reveal: null }),
  reset: () => set({ view: null, version: -1, started: false, sort: DEFAULT_SORT, reveal: null, log: [], played: 0, playFrom: 0, held: [], gaps: [], shownAt: [], playStart: 0, left: 0 }),
}))
