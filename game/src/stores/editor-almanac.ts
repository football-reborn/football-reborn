// an almanac handed over by the online editor, the page that opened the game at `#almanac-from-editor`. The game tells its opener it
// is ready, takes one almanac from it and asks the player; once the player agrees, the almanac is opened as a file chosen on page
// 140 is, with the same checks, and the editor is told how it went. Only the editor's origin and only the opener are heard, and
// nothing is posted to any other origin. The app build has no editor's origin, so nothing listens there.
//   game → editor  { type: 'fr-almanac-ready', v: 1 }
//   editor → game  { type: 'fr-almanac', v: 1, name, bytes }   bytes: an ArrayBuffer of build/almanac.json
//   game → editor  { type: 'fr-almanac-received', v: 1, ok, message? }
import { create } from 'zustand'

import { useNav } from '../app/screens.ts'
import { EDITOR_ORIGIN } from '../worker/release.ts'
import { MAX_FILE_NAME_LENGTH } from '../worker/protocol.ts'
import { useCareer } from './career.ts'
import { useCareers } from './careers.ts'
import { useSession } from './session.ts'

export const EDITOR_HASH = '#almanac-from-editor'

/** The part of the window the passage uses, so a test can stand in for it. */
export interface EditorWindow {
  opener: { postMessage(message: unknown, origin: string): void } | null
  location: { hash: string; pathname: string; search: string }
  history: { state: unknown; replaceState(state: unknown, unused: string, url: string): void }
  addEventListener(type: 'message' | 'hashchange', heard: (e: never) => void): void
}
export interface EditorAlmanac { name: string; bytes: ArrayBuffer }

/** The almanac a message carries, null when it is not one of the passage's. */
export function almanacOf(data: unknown): EditorAlmanac | null {
  const d = data as { v?: unknown; name?: unknown; bytes?: unknown }
  if (d.v !== 1 || typeof d.name !== 'string' || !(d.bytes instanceof ArrayBuffer) || d.bytes.byteLength === 0) return null
  const name = d.name.trim().slice(0, MAX_FILE_NAME_LENGTH)
  return name ? { name, bytes: d.bytes } : null
}

/** Tells the opener the game is ready while the address asks for its almanac, and hands `take` the first one it sends. */
export function listenEditor(take: (almanac: EditorAlmanac, reply: (ok: boolean, message?: string) => void) => void, win: EditorWindow, origin: string): void {
  if (origin === '') return
  const post = (message: object) => win.opener?.postMessage({ ...message, v: 1 }, origin)
  const ready = () => { if (win.location.hash === EDITOR_HASH) post({ type: 'fr-almanac-ready' }) }
  win.addEventListener('message', (e: MessageEvent<{ type?: unknown } | null>) => {
    if (e.origin !== origin || !win.opener || e.source as unknown !== win.opener || win.location.hash !== EDITOR_HASH || e.data?.type !== 'fr-almanac') return
    win.history.replaceState(win.history.state, '', win.location.pathname + win.location.search)   // asked once: a reload asks for nothing
    const reply = (ok: boolean, message?: string) => { post({ type: 'fr-almanac-received', ok, ...(message ? { message } : {}) }) }
    const almanac = almanacOf(e.data)
    if (almanac) take(almanac, reply)
    else reply(false, 'malformed message')
  })
  win.addEventListener('hashchange', ready)
  ready()
}

interface EditorOffer {
  /** the almanac waiting for the player's answer. */
  offer: (EditorAlmanac & { reply(ok: boolean, message?: string): void }) | null
  listen(): void
  accept(): Promise<void>
  decline(): void
}

export const useEditorAlmanac = create<EditorOffer>((set, get) => ({
  offer: null,
  listen() {
    listenEditor((almanac, reply) => {
      get().decline()   // one still unanswered gives way to the newer one
      set({ offer: { ...almanac, reply } })
    }, window as unknown as EditorWindow, EDITOR_ORIGIN)
  },
  async accept() {
    const { offer } = get()
    if (!offer) return
    set({ offer: null })
    try {
      // a career being played is saved and closed first, as Home's way back to Start does
      if (useCareer.getState().career && !(await useCareers.getState().toStart())) return offer.reply(false, 'the career could not be closed')
      useNav.getState().reset({ name: 'start' })
      useNav.getState().push({ name: 'almanacs' })
      const error = await useSession.getState().openAlmanacFile(new Blob([offer.bytes]), offer.name)
      offer.reply(error === null, error ? `${error.reason}: ${error.details?.message ?? ''}` : undefined)
    } catch {
      offer.reply(false, 'the game could not open it')
    }
  },
  decline() {
    get().offer?.reply(false, 'declined')
    set({ offer: null })
  },
}))
