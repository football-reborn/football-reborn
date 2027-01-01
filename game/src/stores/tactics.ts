// useTactics (runtime-design §12.2): the LineupView, the club's clones and the slot candidates of the formation held. Tactics sets
// the formation (set-formation, which carries the eleven onto it) and the sliders; Squad swaps people: a starter, a bench clone or
// one in the stands selected and then another, or a slot, swaps the two, saved at once as set-lineup. The engine keeps the eleven,
// the bench of 7, the 3 captains and the takers' lists full (WM-24). The candidates of the eleven slots are read in the background
// once Squad is on, so a swap redraws the pitch before the engine answers (P6). The store also reads the user's club's loans out
// beside the squad's rows and arrivals, for the lineup's loaned section.
import { create } from 'zustand'

import { request } from '../app/engine.ts'
import { EngineError } from '../worker/client.ts'
import type {
  CareerView, ClubId, CloneId, CloneNameView, CloneRowView, CommandBody, DelegationPart, EventView, FormationId, Lineup, LineupPolicy, LineupStarterView, LineupView,
  LoanRowView, LoansView, ProtocolError, SlotCandidatesView, SliderLevel, SquadView, TakerList, TakerKind, Tactics as Sliders,
} from '../worker/protocol.ts'
import { useCareer } from './career.ts'

export interface TacticsStore {
  view: LineupView | null
  /** Every clone of the user's club, for the stands. */
  rows: CloneRowView[]
  /** WM-245: the club's clones pending out, among the rows, and the clones pending in, not among them. */
  departures: SquadView['departures']
  arrivals: SquadView['arrivals']
  /** the user's club's clones lent out, read with the squad's rows and arrivals. */
  loansOut: LoanRowView[]
  /** The formation chosen on Tactics while the engine answers. */
  formation: FormationId | null
  /** The candidates of each slot of the formation on screen, by `formation/slotIndex`. */
  candidates: Map<string, SlotCandidatesView>
  /** The career version the view and the candidates were read at. */
  version: number
  /** the career version the lineup and the club's rows on screen were both read at; -1 until both are. */
  at: number
  error: ProtocolError | null
  /** The commands sent and not yet read back. */
  busy: number
  /** Reads the lineup at `version`; `ahead` (Home) reads no candidates, so the screen on display keeps the worker. */
  open(version: number, ahead?: boolean): Promise<void>
  /** Swaps clone `a` with clone `b`: two places of the eleven or the bench trade clones, a clone in the stands takes the other's place. */
  swap(a: number, b: number): Promise<void>
  /** Sets the formation (WM-24): the eleven carried onto its slots. */
  setFormation(formation: FormationId): Promise<void>
  /** Saves the captains' list (WM-194): 3 starters in order. */
  setCaptains(cloneIds: number[]): Promise<void>
  /** Saves one set-piece list at once (WM-173): up to 3 clones of the club, `names` read for the ones the view does not hold yet. */
  setTakers(kind: TakerKind, cloneIds: number[], names: Map<number, CloneNameView>): Promise<void>
  /** Auto-pick in the formation held under `policy` (WM-313: best, balanced, turnover or youth; rotation is any but best). */
  autoPick(policy: LineupPolicy): Promise<void>
  setSlider(key: keyof Sliders, level: SliderLevel): Promise<void>
  /** WM-257: leaves `part` to the user's manager, or takes it back; the switch answers at once and the screen then shows his choice.
   *  WM-313: with the lineup part on, `policy` is the policy to store and the optimistic view shows it. Resolves to the engine's
   *  refusal, the switch and policy put back, or null. */
  delegate(part: DelegationPart, on: boolean, policy?: LineupPolicy): Promise<ProtocolError | null>
}

export interface Place { bench: boolean; index: number }

const keyOf = (formation: string, slotIndex: number) => `${formation}/${slotIndex}`
const errorOf = (e: unknown): ProtocolError => (e instanceof EngineError ? e.error : { code: 'engine-fault', reason: 'exception' })

/** The lineup a view shows: each slot's clone, the starters a view leaves out (another club's, unknown) taken from its problems. */
export function lineupOf(view: LineupView): Lineup | null {
  if (!view.formation) return null
  const starters: number[] = []
  for (const s of view.starters) starters[s.slotIndex] = s.cloneId
  for (const p of view.problems) if ('slotIndex' in p && starters[p.slotIndex] === undefined) starters[p.slotIndex] = p.cloneId
  const count = Math.max(11, starters.length)
  const full = Array.from({ length: count }, (_, i) => starters[i]).filter((x): x is number => x !== undefined) as CloneId[]
  const bench: number[] = []
  for (const b of view.bench) bench[b.benchIndex] = b.row.cloneId
  for (const p of view.problems) if (p.code === 'bench' && bench[p.benchIndex] === undefined) bench[p.benchIndex] = p.cloneId
  const named = bench.filter((x): x is number => x !== undefined) as CloneId[]
  return {
    formation: view.formation, starters: full, ...(view.captains.length > 0 ? { captains: view.captains as CloneId[] } : {}), ...(named.length > 0 ? { bench: named } : {}),
  }
}

/** The lineup with `cloneId` at a slot or a bench place: swapped with his own place when he holds one. A captain who leaves the
 *  eleven gives his place in the list to the clone who takes his slot. */
export function placed(l: Lineup, at: Place, cloneId: number): Lineup {
  const places = [...l.starters, ...(l.bench ?? [])]
  const to = at.bench ? l.starters.length + at.index : at.index
  const from = places.indexOf(cloneId as CloneId)
  if (from >= 0) [places[from], places[to]] = [places[to], places[from]]
  else places[to] = cloneId as CloneId
  const starters = places.slice(0, l.starters.length)
  const captains = (l.captains ?? []).map((id) => (starters.includes(id) ? id : starters[l.starters.indexOf(id)]))
    .filter((id, i, a) => id !== undefined && a.indexOf(id) === i)
  return {
    formation: l.formation, starters, ...(l.captains ? { captains } : {}),
    ...(l.bench ? { bench: places.slice(l.starters.length) } : {}),
  }
}

/** The place a clone holds in a lineup: a slot, a bench place, or none (the stands). */
export function placeIn(l: Lineup, cloneId: number): Place | null {
  const i = l.starters.indexOf(cloneId as CloneId)
  if (i >= 0) return { bench: false, index: i }
  const b = l.bench?.indexOf(cloneId as CloneId) ?? -1
  return b >= 0 ? { bench: true, index: b } : null
}

/** The lineup after the swap of clones `a` and `b`; null when neither holds a place. */
export function swapped(l: Lineup, a: number, b: number): Lineup | null {
  const pb = placeIn(l, b)
  if (pb) return placed(l, pb, a)
  const pa = placeIn(l, a)
  return pa ? placed(l, pa, b) : null
}

const lineupQuery = (lineup?: Lineup) => request<LineupView>({ kind: 'query', body: lineup ? { type: 'lineup', lineup } : { type: 'lineup' } })
const squadQuery = (clubId: number) => request<SquadView>({ kind: 'query', body: { type: 'squad', clubId: clubId as ClubId } })
const command = (body: CommandBody) => request<{ events: EventView[]; career: CareerView }>({ kind: 'command', body })

/** The career version the stands' rows were read at. It lives outside the state, which `forgetCareer` resets, so `forgetRows` clears
 *  it: two careers meet at one version, and the next career's Home would otherwise mark the rows as read and its Squad never read
 *  its own club's clones. */
let rowsAt = -1
/** no rows read for any career, so the next career's Squad reads its own club's clones. */
export function forgetRows(): void { rowsAt = -1 }

export const useTactics = create<TacticsStore>((set, get) => {
  let seq = 0
  let reading = false
  /** Reads one slot's candidates unless held; false when the career moved on or the read failed. */
  async function candidatesOf(formation: FormationId, i: number): Promise<boolean> {
    if (get().candidates.has(keyOf(formation, i))) return true
    const version = get().version
    try {
      const c = await request<SlotCandidatesView>({ kind: 'query', body: { type: 'slot-candidates', slotIndex: i, formation } })
      if (get().version !== version) return false
      set({ candidates: new Map(get().candidates).set(keyOf(formation, i), c) })
      return true
    } catch { return false }
  }
  /** The candidates of every slot of the formation on screen not yet held, one at a time; one loop runs at once and follows a
   *  formation changed meanwhile. */
  async function prefetch(view: LineupView) {
    if (!view.formation || reading) return
    reading = true
    try {
      for (let i = 0; i < 11; i++) {
        const formation = get().view?.formation
        if (!formation || !(await candidatesOf(formation, i))) return
        if (get().view?.formation !== formation) i = -1
      }
    } finally { reading = false }
  }
  let ahead = false
  function shown(view: LineupView) {
    set({ view })
    if (!ahead) void prefetch(view)
  }
  /** The club's clones, for the stands; read with the lineup on Squad. */
  async function readRows() {
    const club = useCareer.getState().career?.userClubId
    if (club === null || club === undefined) return
    const version = get().version
    try {
      const [squad, loans] = await Promise.all([
        squadQuery(club),
        request<LoansView>({ kind: 'query', body: { type: 'loans' } }),
      ])
      if (get().version === version) { set({ rows: squad.rows, departures: squad.departures, arrivals: squad.arrivals, loansOut: loans.out }); rowsAt = version }
    } catch { /* the stands stay as read */ }
  }
  /** After a command: the career, then the lineup and the clones read again at its version. */
  async function reread(mine: number, r: { career: CareerView; events: EventView[] }) {
    useCareer.setState({ career: r.career, events: r.events })
    set({ version: r.career.version })
    const [view] = await Promise.all([lineupQuery(), ahead ? null : readRows()])
    if (mine === seq && get().version === r.career.version) {
      shown(view)
      if (rowsAt === r.career.version) set({ at: rowsAt })
    }
  }
  /** Counts `job` in `busy` while it runs. */
  async function held<T>(job: () => Promise<T>): Promise<T> {
    set({ busy: get().busy + 1 })
    try { return await job() } finally { set({ busy: get().busy - 1 }) }
  }
  /** Saves the lineup when the engine takes it; otherwise keeps it on screen as a draft with its problems. */
  const apply = (lineup: Lineup) => held(async () => {
    const mine = ++seq
    set({ error: null })
    try {
      await reread(mine, await command({ type: 'set-lineup', lineup }))
    } catch (e) {
      const error = errorOf(e)
      if (error.code === 'rejected' && error.reason === 'lineup-invalid') {
        const view = await lineupQuery(lineup)
        if (mine === seq) shown(view)
      } else if (mine === seq) set({ error })
    }
  })
  /** Sends a command that changes the lineup and reads the lineup back. */
  const send = (body: CommandBody) => held(async () => {
    const mine = ++seq
    set({ error: null })
    try {
      await reread(mine, await command(body))
    } catch (e) {
      if (mine === seq) set({ error: errorOf(e) })
    }
  })
  return {
    view: null, rows: [], departures: [], arrivals: [], loansOut: [], formation: null, candidates: new Map(), version: -1, at: -1, error: null, busy: 0,

    async open(version, readAhead = false) {
      ahead = readAhead
      const held = get().view
      if (held && version === get().version) {
        if (!readAhead) {
          void prefetch(held)
          if (rowsAt !== version) void readRows().then(() => { if (rowsAt === version && get().version === version) set({ at: version }) })
        }
        return
      }
      // a new career version reads the saved lineup again; a draft still on screen is kept, read again at this version
      // a refusal shown at the version on screen stays until the career moves on
      const changed = version !== get().version
      const draft = held?.draft ? lineupOf(held) : null
      set({ version, candidates: changed ? new Map() : get().candidates, ...(changed ? { error: null } : {}) })
      const [view] = await Promise.all([lineupQuery(draft ?? undefined), readAhead ? null : readRows()])
      if (get().version === version) {
        shown(view)
        if (rowsAt === version) set({ at: version })
      }
    },
    async swap(a, b) {
      const view = get().view
      const lineup = view && lineupOf(view)
      if (!view || !lineup || a === b) return
      const next = swapped(lineup, a, b)
      if (!next) return
      // the pitch and the lists change at once from the candidates and the clones held, before the engine answers (P6)
      const cands = get().candidates
      const entry = (i: number): LineupStarterView | null => {
        const c = cands.get(keyOf(lineup.formation, i))?.candidates.find((x) => x.row.cloneId === next.starters[i])
        if (!c) return null
        return {
          slotIndex: i, slot: cands.get(keyOf(lineup.formation, i))!.slot, cloneId: c.row.cloneId, name: c.row.name, shirt: c.row.shirt,
          level: c.level, learned: c.learned, condition: c.row.condition, injuredFor: c.row.injuredFor,
        }
      }
      const changed = new Set(next.starters.map((id, i) => (id !== lineup.starters[i] ? i : -1)).filter((i) => i >= 0))
      const fresh = [...changed].map(entry)
      if (fresh.every((e) => e !== null)) {
        const starters = [...view.starters.filter((s) => !changed.has(s.slotIndex)), ...(fresh as LineupStarterView[])]
        const rows = new Map([...get().rows, ...view.bench.map((b) => b.row)].map((r) => [r.cloneId, r]))
        const bench = (next.bench ?? []).flatMap((id, benchIndex) => { const row = rows.get(id); return row ? [{ benchIndex, row }] : [] })
        set({ view: { ...view, starters: starters.sort((x, y) => x.slotIndex - y.slotIndex), captains: next.captains ?? [], bench } })
      }
      await apply(next)
    },
    async setFormation(formation) {
      const view = get().view
      // the formation on screen, a choice the engine has not answered yet included, so the saved one picked again after another tap
      // is still sent
      if (!view || formation === (get().formation ?? view.formation)) return
      // the chip answers at once; the pitch takes the new shape when the engine answers
      set({ formation })
      await send({ type: 'set-formation', formation })
      if (get().formation === formation) set({ formation: null })
    },
    async setCaptains(cloneIds) {
      const view = get().view
      const lineup = view && lineupOf(view)
      if (!view || !lineup) return
      set({ view: { ...view, captains: cloneIds } })
      await apply({ ...lineup, captains: cloneIds as CloneId[] })
    },
    async setTakers(kind, cloneIds, names) {
      const view = get().view
      if (!view) return
      const known = new Map([...view.takers.flatMap((l) => l.clones.map((c) => [c.cloneId, c.name] as const)), ...names])
      const takers: TakerList[] = view.takers.map((l) => (l.kind !== kind ? l : {
        kind, clones: cloneIds.flatMap((cloneId) => { const name = known.get(cloneId); return name ? [{ cloneId, name }] : [] }),
      }))
      ++seq
      set({ view: { ...view, takers }, error: null })
      const lists = (l: TakerList[]) => ({ penalty: [] as CloneId[], freeKick: [] as CloneId[], corner: [] as CloneId[], ...Object.fromEntries(l.map((x) => [x.kind, x.clones.map((c) => c.cloneId as CloneId)])) })
      try {
        const r = await held(() => command({ type: 'set-takers', takers: lists(takers) }))
        useCareer.setState({ career: r.career, events: r.events })
        set({ version: r.career.version })
      } catch (e) {
        set({ error: errorOf(e), view: { ...get().view!, takers: view.takers } })
      }
    },
    async autoPick(policy) {
      await send({ type: 'auto-pick-lineup', rotation: policy !== 'best', policy })
    },
    async setSlider(key, level) {
      const view = get().view
      if (!view) return
      const tactics = { ...view.tactics, [key]: level }
      ++seq   // a lineup read still in flight holds the sliders before this change: it is not shown
      set({ view: { ...view, tactics }, error: null })
      try {
        const r = await held(() => command({ type: 'set-tactics', tactics }))
        useCareer.setState({ career: r.career, events: r.events })
        set({ version: r.career.version })
      } catch (e) {
        set({ error: errorOf(e), view: { ...get().view!, tactics: view.tactics } })
      }
    },
    async delegate(part, on, policy) {
      const view = get().view
      if (!view) return null
      const mine = ++seq
      set({ view: { ...view, delegation: { ...view.delegation, [part]: on, ...(part === 'lineup' && policy !== undefined ? { policy } : {}) } }, error: null })
      try {
        await held(async () => reread(mine, await command({ type: 'delegate', part, on, ...(policy !== undefined ? { policy } : {}) })))
        return null
      } catch (e) {
        const now = get().view
        if (mine === seq && now) set({ view: { ...now, delegation: { ...now.delegation, [part]: view.delegation[part], policy: view.delegation.policy } } })
        return errorOf(e)
      }
    },
  }
})
