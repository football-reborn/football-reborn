// useSession (runtime-design §12.2): the boot state, the pack's progress, the fault notice, and the choices of New Career before
// the career exists (the almanac; the seed, the coach, the clone's first name, the drawn world with each league's Redraws, the
// league and the club). It holds views and UI state only; the engine computes every outcome (P1).
import { create } from 'zustand'

import { request, engine } from '../app/engine.ts'
import { EngineError } from '../worker/client.ts'
import {
  MAX_FILE_NAME_LENGTH,
  type AlmanacChoice, type AlmanacEntryView, type AlmanacListView, type AlmanacRecord, type CoachListView, type ManagerNameView, type PackStage, type ProtocolError,
  type WorldDrawView, type WorldSizesView, type WorldSizeView,
} from '../worker/protocol.ts'

export type BootState = 'booting' | 'pack-error' | 'ready'

export interface Session {
  boot: BootState
  stage: PackStage | null
  packError: ProtocolError | null
  fault: ProtocolError | null
  seed: string
  coaches: CoachListView | null
  coachId: number | null
  nameDraw: ManagerNameView | null
  /** The seed `nameDraw` was drawn on: a Restart keeps the old career's name on a new seed. */
  nameSeed: string | null
  /** The first name as typed, or null while the drawn one stands. */
  typedName: string | null
  draw: WorldDrawView | null
  /** Each league's Redraws on the seed (WM-125); the drawn world and the career read them. */
  redraws: number[]
  /** True once Draw all has opened page 300: Back from it returns to this draw, shown whole. */
  drawn: boolean
  league: number
  clubId: number | null
  /** WM-248: the world sizes of the almanac in force, with the size the worker holds in force. */
  sizes: WorldSizesView | null
  /** the almanac New Career draws from, its record, and whether it is the official one, a community one or the local almanac. */
  almanac: AlmanacRecord | null
  almanacKind: AlmanacEntryView['kind']
  /** the list of almanacs read at the list's last opening, null while it is read. */
  almanacs: AlmanacListView | null
  /** the banks the build carries, the official one and the local almanac of a build that serves one, read at the boot before the pack,
   *  null while read. */
  officials: AlmanacEntryView[] | null
  /** the almanacs opened from a file and kept on the device, the last opened first; null until read. */
  files: AlmanacEntryView[] | null
  /** the fingerprint of the file just opened, which page 140 selects and clears. */
  opened: string | null
  /** the almanac being downloaded and checked, while it is. */
  almanacBusy: AlmanacEntryView | null
  /** the last almanac refused and why. */
  almanacRefusal: { entry: AlmanacEntryView; error: ProtocolError } | null
  /** a career's DNA bank downloaded at its resume: the bytes received so far, then its check; null otherwise. */
  bankProgress: { stage: 'download' | 'check'; received: number } | null
  start(): void
  /** the list read again (one search of GitHub's), on each opening of the list; an earlier refusal is cleared. */
  loadAlmanacs(): Promise<void>
  /** a refusal page 140 finds itself, before any download: the last choice gone from the list, or a local almanac no longer served. */
  refuseAlmanac(entry: AlmanacEntryView, error: ProtocolError): void
  /** the almanac chosen; once the worker accepts it, the coaches and the draw are read on it. */
  chooseAlmanac(entry: AlmanacEntryView): Promise<boolean>
  /** an almanac opened from a file: checked, kept on the device and put in force; the refusal otherwise, null once in force. */
  openAlmanacFile(file: Blob, name: string): Promise<ProtocolError | null>
  /** an opened file deleted from the device, which does nothing while a career plays on it. */
  removeAlmanacFile(fingerprint: string): Promise<void>
  loadCoaches(): Promise<void>
  chooseCoach(coachId: number): Promise<void>
  anotherName(): Promise<void>
  typeName(name: string): void
  loadDraw(): Promise<void>
  /** league `league` drawn again on the same seed, the other three kept; the draw's view is read again at once. */
  redrawLeague(league: number): Promise<void>
  /** the draw seen, so that Back from page 300 shows it whole. */
  markDrawn(): void
  /** a new seed and the four blocs drawn again; the coach's list is read again on it. The coach and the first name stay. */
  newDraw(): Promise<void>
  /** a new seed and none of the old career's choices (back to Start); the coach's list and the world are read on it. */
  restart(): Promise<void>
  /**
   * the draft's Restart: a new seed and a new world on it, the DNA bank, the size, the coach and the first name (drawn or typed)
   * kept, as the user chose them; the coach's list and the world are read on the new seed. The state is set before the first wait,
   * so the draw opened after the call plays the new world.
   */
  restartDraw(): Promise<void>
  chooseLeague(league: number): void
  chooseClub(clubId: number): void
  /** the sizes of the almanac in force, read again at each opening of page 145. */
  loadSizes(): Promise<void>
  /**
   * the size the draw and the career take. A size other than the one in force drops the coach list, the manager's name and the
   * draw, which the generated players and coaches change, and reads them again on the seed.
   */
  chooseSize(size: WorldSizeView): Promise<boolean>
  /** the sizes with the rows of `size`'s league count on its areas, the size in force unchanged; null when refused. */
  previewSizes(size: WorldSizeView): Promise<WorldSizesView | null>
}

/** `?seed=` in the address when given (the e2e suite's `e2e-1`), cut to the protocol's 64 characters; else a random seed. */
function freshSeed(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(2)), (n) => n.toString(36)).join('').slice(0, 12)
}
function firstSeed(): string {
  try {
    const given = new URLSearchParams(location.search).get('seed')
    if (given) return given.slice(0, 64)
  } catch { /* no location */ }
  return freshSeed()
}
const sameRedraws = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((n, i) => n === b[i])
const sameSize = (a: WorldSizeView, b: WorldSizeView): boolean => a.secunda === b.secunda && sameRedraws(a.areas, b.areas)
/** No Redraw yet in each league of the size in force (four leagues before the sizes are read). */
const noRedraws = (sizes: WorldSizesView | null): number[] => (sizes?.chosen.areas ?? [0, 1, 2, 3]).map(() => 0)

const packErrorOf = (e: unknown): ProtocolError | null => (e instanceof EngineError && e.error.code === 'pack' ? e.error : null)

export const useSession = create<Session>((set, get) => {
  /** The opened files the device keeps, read again; a failed read leaves them as they were. */
  const loadFiles = () => request<{ files: AlmanacEntryView[] }>({ kind: 'session', body: { type: 'almanac-files' } }).then((r) => set({ files: r.files }), () => {})
  /**
   * `use` puts `entry`'s almanac in force in the worker; the coaches and the world are then read again on it, from a career's first
   * choice, its sizes first, the worker holding its suggested size, so page 145 opens on it and the draw asks for as many leagues as
   * it holds. The refusal, which the store keeps too, or null.
   */
  async function inForce(entry: AlmanacEntryView, use: () => Promise<{ almanac: AlmanacRecord; files?: AlmanacEntryView[] }>): Promise<ProtocolError | null> {
    set({ almanacBusy: entry, almanacRefusal: null, stage: null })
    try {
      const r = await use()
      set({
        almanac: r.almanac, almanacKind: entry.kind, ...(r.files ? { files: r.files } : {}),
        sizes: null, coaches: null, coachId: null, nameDraw: null, typedName: null, draw: null, redraws: noRedraws(null), drawn: false, league: 0, clubId: null,
      })
      await get().loadSizes()
      await Promise.all([get().loadCoaches(), get().loadDraw()])
      return null
    } catch (e) {
      if (e instanceof EngineError) { set({ almanacRefusal: { entry, error: e.error } }); return e.error }
      throw e
    } finally {
      set({ almanacBusy: null })
    }
  }
  /** A request that turns a pack error into the PackError screen. */
  async function guarded<T>(run: () => Promise<T>): Promise<T | null> {
    try {
      return await run()
    } catch (e) {
      const pe = packErrorOf(e)
      if (pe) { set({ boot: 'pack-error', packError: pe }); return null }
      throw e
    }
  }
  return {
    boot: 'booting', stage: null, packError: null, fault: null, seed: firstSeed(),
    coaches: null, coachId: null, nameDraw: null, nameSeed: null, typedName: null, draw: null, redraws: [0, 0, 0, 0], drawn: false, league: 0, clubId: null,
    almanac: null, almanacKind: 'official', almanacs: null, officials: null, files: null, opened: null, almanacBusy: null, almanacRefusal: null, bankProgress: null, sizes: null,

    start() {
      engine().onPush((p) => {
        if (p.push === 'pack-progress') set({ stage: p.stage })
        if (p.push === 'bank-progress') set({ bankProgress: { stage: p.stage, received: p.received } })
        if (p.push === 'fault') set({ fault: p.error })
      })
      // the banks the build carries, read once from the build's files before the pack, so page 140 shows them while Start is on
      // screen
      void request<{ officials: AlmanacEntryView[] }>({ kind: 'session', body: { type: 'almanac-officials' } })
        .then((r) => set({ officials: r.officials }), () => {})
      void loadFiles()
      void guarded(() => request({ kind: 'session', body: { type: 'pack-status' } })).then(async (r) => {
        if (!r) return
        // the official almanac in force, named on Start; its pin is a file of the build, so no network is asked
        const named = await request<{ almanac: AlmanacRecord }>({ kind: 'session', body: { type: 'use-almanac', almanac: { kind: 'official' } } }).catch(() => null)
        if (named) set({ almanac: named.almanac, almanacKind: 'official' })
        // page 150's list and the seed's world are read while Start is on screen, so their pages open with no wait (P6); the sizes
        // first, so the draw asks for as many leagues as the size in force holds
        await get().loadSizes()
        await get().loadCoaches()
        await get().loadDraw()
        set({ boot: 'ready' })
      })
    },
    async loadAlmanacs() {
      set({ almanacs: null, almanacRefusal: null })
      void loadFiles()   // which of them a career plays on may have changed
      const r = await guarded(() => request<{ almanacs: AlmanacListView }>({ kind: 'session', body: { type: 'almanac-list' } }))
      if (r) set({ almanacs: r.almanacs })
    },
    refuseAlmanac: (entry, error) => set({ almanacRefusal: { entry, error } }),
    async chooseAlmanac(entry) {
      const almanac: AlmanacChoice = entry.kind === 'github' ? { kind: 'github', repo: entry.repo! } : entry.kind === 'file' ? { kind: 'file', fingerprint: entry.file!.fingerprint } : { kind: entry.kind }
      return await inForce(entry, () => request<{ almanac: AlmanacRecord }>({ kind: 'session', body: { type: 'use-almanac', almanac } })) === null
    },
    async openAlmanacFile(file, name) {
      const entry: AlmanacEntryView = { kind: 'file', name, repo: null, version: null, description: '', stars: null }
      set({ almanacBusy: entry, almanacRefusal: null })
      await booted()   // the boot puts the official almanac in force at its end
      const error = await inForce(entry, () => request<{ almanac: AlmanacRecord; files: AlmanacEntryView[] }>({ kind: 'session', body: { type: 'open-almanac', file, name: name.slice(0, MAX_FILE_NAME_LENGTH) } }))
      if (error === null) set({ opened: get().almanac?.fingerprint ?? null })
      return error
    },
    async removeAlmanacFile(fingerprint) {
      const { files } = await request<{ files: AlmanacEntryView[] }>({ kind: 'session', body: { type: 'remove-almanac', fingerprint } })
      set({ files })
    },
    async loadCoaches() {
      const { seed } = get()
      if (get().coaches?.seed === seed) return
      // each coach's formation is the one his clone plays on the career's seed
      const coaches = await guarded(() => request<CoachListView>({ kind: 'session', body: { type: 'coaches', seed } }))
      if (coaches && get().seed === seed) set({ coaches })
    },
    async chooseCoach(coachId) {
      const { seed, nameDraw, nameSeed } = get()
      // a name drawn on another seed (the one a Restart kept) leaves at once: page 151 waits for this seed's
      const kept = nameDraw !== null && nameSeed === seed
      set(kept ? { coachId } : { coachId, nameDraw: null })
      const n = kept ? nameDraw.n : 0
      const view = await guarded(() => request<ManagerNameView>({ kind: 'session', body: { type: 'manager-name', seed, coachId, n } }))
      if (view && get().coachId === coachId && get().seed === seed) set({ nameDraw: view, nameSeed: seed })
    },
    async anotherName() {
      const { seed, coachId, nameDraw } = get()
      if (coachId === null) return
      const view = await guarded(() => request<ManagerNameView>({ kind: 'session', body: { type: 'manager-name', seed, coachId, n: (nameDraw?.n ?? 0) + 1 } }))
      if (view && get().seed === seed) set({ nameDraw: view, nameSeed: seed, typedName: null })
    },
    typeName: (name) => set({ typedName: name }),
    async loadDraw() {
      const { seed, draw, redraws } = get()
      if (draw?.seed === seed && sameRedraws(draw.redraws, redraws)) return
      const view = await guarded(() => request<WorldDrawView>({ kind: 'session', body: { type: 'world-draw', seed, redraws } }))
      // a Redraw tapped while this one was asked for leaves it out
      if (view && get().seed === seed && sameRedraws(view.redraws, get().redraws)) set({ draw: view, league: 0, clubId: view.suggested })
    },
    async redrawLeague(league) {
      set({ redraws: get().redraws.map((n, l) => (l === league ? n + 1 : n)) })
      await get().loadDraw()
    },
    markDrawn: () => set({ drawn: true }),
    async newDraw() {
      let seed = freshSeed()
      while (seed === get().seed) seed = freshSeed()
      // the old world stays on screen until the new one is in; `ready` on the draw page waits for its seed. The coach and the first
      // name page 151 showed, drawn or typed, stay, as the draft's Restart keeps them; only Start draws a new name
      set({ seed, redraws: noRedraws(get().sizes), drawn: false })
      await Promise.all([get().loadDraw(), get().loadCoaches()])
    },
    async restart() {
      let seed = freshSeed()
      while (seed === get().seed) seed = freshSeed()
      set({ seed, coaches: null, coachId: null, nameDraw: null, typedName: null, draw: null, redraws: noRedraws(get().sizes), drawn: false, league: 0, clubId: null })
      await Promise.all([get().loadCoaches(), get().loadDraw()])
    },
    async restartDraw() {
      let seed = freshSeed()
      while (seed === get().seed) seed = freshSeed()
      set({ seed, draw: null, redraws: noRedraws(get().sizes), drawn: false, league: 0, clubId: null })
      await Promise.all([get().loadCoaches(), get().loadDraw()])
    },
    chooseLeague: (league) => set({ league }),
    chooseClub: (clubId) => set({ clubId }),
    async loadSizes() {
      const sizes = await guarded(() => request<WorldSizesView>({ kind: 'session', body: { type: 'world-sizes' } }))
      if (!sizes) return
      const before = get().sizes
      set({ sizes, ...(before ? {} : { redraws: noRedraws(sizes) }) })
      // the worker's size in force moved (another almanac): what it drew on the old one goes
      if (before && !sameSize(before.chosen, sizes.chosen)) set({ coaches: null, coachId: null, nameDraw: null, draw: null, redraws: noRedraws(sizes), drawn: false, league: 0, clubId: null })
    },
    previewSizes: (size) => guarded(() => request<WorldSizesView>({ kind: 'session', body: { type: 'world-sizes', size } })).catch(() => null),
    async chooseSize(size) {
      const before = get().sizes
      const sizes = await guarded(() => request<WorldSizesView>({ kind: 'session', body: { type: 'use-size', size } }))
      if (!sizes) return false
      set({ sizes })
      if (before && sameSize(before.chosen, sizes.chosen) && get().draw) return true
      set({ coaches: null, coachId: null, nameDraw: null, draw: null, redraws: noRedraws(sizes), drawn: false, league: 0, clubId: null })
      await Promise.all([get().loadCoaches(), get().loadDraw()])
      return true
    },
  }
})

/** Resolves once the boot has ended, the pack read or refused. */
export const booted = (): Promise<void> => new Promise((resolve) => {
  if (useSession.getState().boot !== 'booting') { resolve(); return }
  const off = useSession.subscribe((s) => { if (s.boot !== 'booting') { off(); resolve() } })
})

/** The manager's first name in force: the typed one, else the drawn one. */
export const firstNameOf = (s: Session): string => s.typedName ?? s.nameDraw?.firstName ?? ''
