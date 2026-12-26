// useCareers (runtime-design §12.2, §13.4): the careers saved on the device as Start lists them, newest first, and the three things
// done with them: resume one, delete one after its confirmation, and go back to Start from a career, which the worker saves first.
// A career that cannot be opened keeps its row, with the reason in plain words, and the others still resume. A career whose DNA
// bank this device does not hold asks first whether to download it; the download's progress is useSession's. A career is exported
// as a.frsave file, and an imported file is checked before a confirmation and written as a new career.
import { create } from 'zustand'

import { MAX_SAVE_BYTES, careerFileName, saveFile } from '../app/career-file.ts'
import { countBank } from '../app/count.ts'
import { request } from '../app/engine.ts'
import { forgetCareer } from '../app/restart.ts'
import { useNav } from '../app/screens.ts'
import { EngineError } from '../worker/client.ts'
import type { CareerView, ProtocolError, ResumedView, SavedCareerView } from '../worker/protocol.ts'
import { useCareer } from './career.ts'
import { forgetEndedTalks, useEndedTalks } from './ended-talks.ts'
import { useSession } from './session.ts'

const errorOf = (e: unknown): ProtocolError => (e instanceof EngineError ? e.error : { code: 'engine-fault', reason: 'exception' })

/** a checked file's career, as the worker stages it before it has an id on the device. */
export type StagedCareer = Omit<SavedCareerView, 'careerId'>

export interface Careers {
  /** The saved careers, the last saved first; null until read. */
  list: SavedCareerView[] | null
  /** Why the list could not be read. */
  error: ProtocolError | null
  /** The career whose row was tapped, while it opens. */
  resuming: string | null
  /** Why a career could not be resumed or exported, by its id, as its row shows it. */
  failed: Record<string, ProtocolError>
  /** the career whose DNA bank is not on this device, while the question to download it is open. */
  asking: string | null
  /** The career a Delete was tapped on, while its confirmation is open; `deleting` once confirmed. */
  confirm: string | null
  deleting: boolean
  /** A resumed career whose last save could not be read, so the one before opened, said once on its Home; null otherwise. */
  resumed: ResumedView | null
  /** The way back to Start, while the worker saves the career. */
  leaving: boolean
  /** the career whose file is being written, while it exports. */
  exporting: string | null
  /** reading the chosen file, or writing the staged career. */
  importing: 'reading' | 'writing' | null
  /** the checked file's career, while the confirmation to import it is open. */
  staged: StagedCareer | null
  /** why the chosen file was refused or the import failed, in the worker's words. */
  importError: ProtocolError | null
  /** the career just imported, whose row says so until the next action on Start. */
  imported: string | null
  load(): Promise<void>
  /** `download` once the player agreed to download the career's DNA bank. */
  resume(careerId: string, download?: boolean): Promise<boolean>
  /** closes the question to download a career's DNA bank. */
  cancelDownload(): void
  askDelete(careerId: string | null): void
  remove(): Promise<boolean>
  toStart(): Promise<boolean>
  seenResumed(): void
  /** writes the career's save as `<club>-season-<n>.frsave`; a refusal stays in its row. */
  exportCareer(careerId: string): Promise<boolean>
  /** checks a chosen file, refusing an oversized or empty one before reading it; a refusal is not a storage error. */
  checkFile(file: File): Promise<void>
  /** writes the checked file as a new career, reading the list again; a failed write keeps the dialog open. */
  confirmImport(): Promise<boolean>
  /** closes the confirmation and drops the staged file in the worker. */
  cancelImport(): Promise<void>
  /** clears the Imported mark on Start after another action there. */
  clearImported(): void
}

export const useCareers = create<Careers>((set, get) => ({
  list: null, error: null, resuming: null, failed: {}, asking: null, confirm: null, deleting: false, resumed: null, leaving: false,
  exporting: null, importing: null, staged: null, importError: null, imported: null,

  async load() {
    try {
      const { careers } = await request<{ careers: SavedCareerView[] }>({ kind: 'session', body: { type: 'list-careers' } })
      set({ list: careers, error: null })
    } catch (e) {
      set({ list: [], error: errorOf(e) })
    }
  },

  async resume(careerId, download = false) {
    if (get().resuming) return false
    set({ resuming: careerId, asking: null, imported: null })
    useSession.setState({ bankProgress: null })
    let r: { resumed: ResumedView; career: CareerView }
    try {
      r = await request({ kind: 'session', body: { type: 'resume-career', careerId, ...(download ? { download: true } : {}) } })
    } catch (e) {
      const error = errorOf(e)
      useSession.setState({ bankProgress: null })
      if (error.code === 'almanac' && error.reason === 'not-on-device') {
        const { [careerId]: _, ...failed } = get().failed
        set({ resuming: null, asking: careerId, failed })
        return false
      }
      set({ resuming: null, failed: { ...get().failed, [careerId]: error } })
      if (error.code === 'rejected') void get().load()   // gone since the list was read
      return false
    }
    useSession.setState({ bankProgress: null })
    forgetCareer()
    useEndedTalks.getState().open(careerId)   // the resumed career's kept ended talks
    const { start } = r.resumed
    countBank(r.resumed.bank.kind, r.resumed.almanac?.repo ?? null)
    // New Career's views read again on the career's seed and its own DNA bank, now the one in force: the coach's formation on Home,
    // the drawn world in the draft
    useSession.setState({
      seed: start.seed, coachId: start.coachId, typedName: start.firstName, nameDraw: null, coaches: null, draw: null,
      redraws: start.redraws ?? [0, 0, 0, 0], league: start.league ?? 0, clubId: start.clubId, drawn: true,
      almanac: r.resumed.almanac, almanacKind: r.resumed.bank.kind,
    })
    void useSession.getState().loadCoaches()
    void useSession.getState().loadDraw()
    useCareer.setState({ career: r.career, events: [] })
    const { [careerId]: _, ...failed } = get().failed
    set({ resuming: null, failed, resumed: r.resumed.fellBack ? r.resumed : null })
    useNav.getState().reset({ name: r.career.phase.name === 'draft' ? 'draft' : 'home' })
    return true
  },

  cancelDownload: () => set({ asking: null }),

  askDelete: (careerId) => set({ confirm: careerId, imported: null }),

  async remove() {
    const careerId = get().confirm
    if (!careerId) return false
    set({ deleting: true })
    try {
      await request({ kind: 'session', body: { type: 'delete-career', careerId } })
    } catch (e) {
      const error = errorOf(e)
      set({ deleting: false, confirm: null, failed: { ...get().failed, [careerId]: error } })
      return false
    }
    const { [careerId]: _, ...failed } = get().failed
    forgetEndedTalks(careerId)   // a removed career's ended talks go with it
    set({ deleting: false, confirm: null, failed, imported: null, list: (get().list ?? []).filter((c) => c.careerId !== careerId) })
    return true
  },

  async toStart() {
    if (get().leaving) return false
    set({ leaving: true })
    try {
      await request({ kind: 'session', body: { type: 'to-start' } })
    } catch {
      set({ leaving: false })
      return false
    }
    forgetCareer()
    set({ leaving: false, resumed: null, imported: null })
    useNav.getState().reset({ name: 'start' })
    void useSession.getState().restart()   // a new seed for the next New career
    void get().load()
    return true
  },

  seenResumed: () => set({ resumed: null }),

  async exportCareer(careerId) {
    if (get().exporting || get().resuming) return false
    const { [careerId]: _, ...failed } = get().failed
    set({ exporting: careerId, failed, imported: null })
    try {
      const { exported } = await request<{ exported: { bytes: Uint8Array; career: SavedCareerView } }>({ kind: 'session', body: { type: 'export-career', careerId } })
      await saveFile(careerFileName(exported.career.clubName, exported.career.season), exported.bytes)
      set({ exporting: null })
      return true
    } catch (e) {
      set({ exporting: null, failed: { ...get().failed, [careerId]: errorOf(e) } })
      return false
    }
  },

  async checkFile(file) {
    if (get().importing) return
    set({ staged: null, importError: null, imported: null })
    if (file.size > MAX_SAVE_BYTES) {
      set({ importError: { code: 'save', reason: 'oversized' } })
      return
    }
    if (file.size === 0) {
      set({ importError: { code: 'save', reason: 'garbled' } })
      return
    }
    set({ importing: 'reading' })
    let bytes: Uint8Array
    try {
      bytes = new Uint8Array(await file.arrayBuffer())
    } catch {
      set({ importing: null, importError: { code: 'save', reason: 'garbled' } })
      return
    }
    if (bytes.length === 0) {
      set({ importing: null, importError: { code: 'save', reason: 'garbled' } })
      return
    }
    if (bytes.length > MAX_SAVE_BYTES) {
      set({ importing: null, importError: { code: 'save', reason: 'oversized' } })
      return
    }
    try {
      const { staged } = await request<{ staged: StagedCareer }>({ kind: 'session', body: { type: 'check-import', bytes } })
      set({ importing: null, staged, importError: null })
    } catch (e) {
      set({ importing: null, staged: null, importError: errorOf(e) })
    }
  },

  async confirmImport() {
    if (get().importing || !get().staged) return false
    set({ importing: 'writing', importError: null, imported: null })
    try {
      const { imported } = await request<{ imported: { careerId: string } }>({ kind: 'session', body: { type: 'import-career' } })
      await get().load()
      set({ importing: null, staged: null, importError: null, imported: imported.careerId })
      return true
    } catch (e) {
      set({ importing: null, importError: errorOf(e) })
      return false
    }
  },

  async cancelImport() {
    set({ staged: null, importError: null, imported: null })
    try {
      await request({ kind: 'session', body: { type: 'drop-import' } })
    } catch {
      // the next check replaces whatever the worker still holds
    }
  },

  clearImported: () => set({ imported: null }),
}))
