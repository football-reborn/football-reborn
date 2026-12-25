// The almanacs the player keeps in the online editor in the same browser, listed on page 140. The game loads the editor's page
// `/shelf` in a hidden frame, asks it for the list and for the almanac chosen; a message is heard only from the editor's origin
// and from that frame's window, and everything is posted to that origin alone. The build that goes online and a build with
// LOCAL_EDITOR_ORIGIN have the origin; every other build has none and makes no frame.
//   game → shelf  { type: 'fr-shelf-list', v: 1, id }                              → { type: 'fr-shelf', v: 1, id, almanacs }
//   game → shelf  { type: 'fr-shelf-open', v: 1, id, key }                          → { type: 'fr-shelf-almanac', v: 1, id, name, bytes }
//                                                                                   or { type: 'fr-shelf-almanac', v: 1, id, error }
// `almanacs` holds { key, name, changedAt, people, clubs, nations }, changedAt in ms since 1970; `bytes` an ArrayBuffer of
// build/almanac.json; `error` one of 'gone', 'invalid', 'failed'. `id` is a non-negative safe integer, new for each request.
import { create } from 'zustand'

import { MAX_FILE_NAME_LENGTH, type AlmanacEntryView } from '../worker/protocol.ts'
import { SHELF_ORIGIN } from '../worker/release.ts'
import { almanacOf } from './editor-almanac.ts'
import { useSession } from './session.ts'

const LIST_TIMEOUT_MS = 5000
const OPEN_TIMEOUT_MS = 120_000
const MAX_ALMANACS = 200
const MAX_KEY_LENGTH = 64
const MAX_SHELF_NAME_LENGTH = 1000
const SHELF_ERRORS = ['gone', 'invalid', 'failed'] as const

export interface ShelfAlmanac { key: string; name: string; changedAt: number }
export type ShelfOpenError = (typeof SHELF_ERRORS)[number]
export type ShelfOpenResult = { name: string; bytes: ArrayBuffer } | { error: ShelfOpenError }

/** The almanacs of an answer, or null when it is not one: newest change first, bad entries and repeated keys left out. */
export function shelfListOf(data: unknown, id: number): ShelfAlmanac[] | null {
  if (typeof data !== 'object' || data === null) return null
  const d = data as { v?: unknown; type?: unknown; id?: unknown; almanacs?: unknown }
  if (d.v !== 1 || d.type !== 'fr-shelf' || d.id !== id || !Array.isArray(d.almanacs) || d.almanacs.length > MAX_ALMANACS) return null
  const out: ShelfAlmanac[] = []
  const keys = new Set<string>()
  for (const raw of d.almanacs) {
    if (typeof raw !== 'object' || raw === null) continue
    const e = raw as { key?: unknown; name?: unknown; changedAt?: unknown }
    if (typeof e.key !== 'string' || e.key.length < 1 || e.key.length > MAX_KEY_LENGTH || keys.has(e.key)) continue
    if (typeof e.name !== 'string' || e.name.length > MAX_SHELF_NAME_LENGTH) continue
    const name = e.name.trim().slice(0, MAX_FILE_NAME_LENGTH)
    if (!name) continue
    if (typeof e.changedAt !== 'number' || !Number.isFinite(e.changedAt) || e.changedAt < 0) continue
    if (Number.isNaN(new Date(e.changedAt).getTime())) continue
    keys.add(e.key)
    out.push({ key: e.key, name, changedAt: e.changedAt })
  }
  out.sort((a, b) => b.changedAt - a.changedAt)
  return out
}

/** The almanac of an answer, null when it is not one; a malformed almanac or an unknown error reads as `failed`. */
export function shelfAlmanacOf(data: unknown, id: number): ShelfOpenResult | null {
  if (typeof data !== 'object' || data === null) return null
  const d = data as { v?: unknown; type?: unknown; id?: unknown; error?: unknown }
  if (d.v !== 1 || d.type !== 'fr-shelf-almanac' || d.id !== id) return null
  if ('error' in d) return { error: SHELF_ERRORS.includes(d.error as ShelfOpenError) ? d.error as ShelfOpenError : 'failed' }
  return almanacOf(d) ?? { error: 'failed' }
}

/** A message heard on the window, as the connection reads it. */
export interface ShelfMessage { origin: string; source: unknown; data: unknown }

/** The part of the frame the connection uses, so a test can stand in for it. */
export interface ShelfFrame {
  readonly contentWindow: { postMessage(message: unknown, origin: string): void } | null
  addEventListener(type: 'load', heard: () => void): void
  removeEventListener(type: 'load', heard: () => void): void
}

/** The part of the browser the connection uses, so a test can stand in for it. */
export interface ShelfHost {
  createFrame(src: string): ShelfFrame
  removeFrame(frame: ShelfFrame): void
  addMessageListener(heard: (event: ShelfMessage) => void): void
  removeMessageListener(heard: (event: ShelfMessage) => void): void
  setTimeout(run: () => void, ms: number): number
  clearTimeout(id: number): void
}

/** The browser's host: a hidden frame at the editor's `/shelf` page, the window's messages and timers. */
export const browserShelfHost: ShelfHost = {
  createFrame(src) {
    const frame = document.createElement('iframe')
    frame.hidden = true
    frame.setAttribute('aria-hidden', 'true')
    frame.tabIndex = -1
    frame.title = ''
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin')
    frame.referrerPolicy = 'no-referrer'
    frame.src = src
    document.body.append(frame)
    return frame as unknown as ShelfFrame
  },
  removeFrame(frame) {
    (frame as unknown as HTMLIFrameElement).remove()
  },
  addMessageListener(heard) {
    window.addEventListener('message', heard as unknown as EventListener)
  },
  removeMessageListener(heard) {
    window.removeEventListener('message', heard as unknown as EventListener)
  },
  setTimeout(run, ms) {
    return window.setTimeout(run, ms)
  },
  clearTimeout(id) {
    window.clearTimeout(id)
  },
}

export interface ShelfConnection {
  list(): Promise<ShelfAlmanac[]>
  open(key: string): Promise<ShelfOpenResult | null>
  close(): void
}

let lastId = 0
const freshId = (): number => (lastId = lastId >= Number.MAX_SAFE_INTEGER ? 1 : lastId + 1)

interface Pending {
  kind: 'list' | 'open'
  id: number
  message: object
  timer: number | null
  settle(value: unknown): void
}

/** A connection to the editor's shelf page over `host`, hearing only that origin and that frame's window. */
export function connectShelf(host: ShelfHost, origin: string): ShelfConnection {
  const frame = host.createFrame(`${origin}/shelf`)
  let loaded = false
  let closed = false
  const pending = new Map<number, Pending>()
  const queued: Pending[] = []

  const clearTimer = (p: Pending): void => {
    if (p.timer === null) return
    host.clearTimeout(p.timer)
    p.timer = null
  }
  const finish = (p: Pending, value: unknown): void => {
    if (!pending.has(p.id)) return
    pending.delete(p.id)
    const i = queued.indexOf(p)
    if (i >= 0) queued.splice(i, 1)
    clearTimer(p)
    p.settle(value)
  }
  const post = (p: Pending): void => {
    try {
      const win = frame.contentWindow
      if (!win) throw new Error('no frame window')
      win.postMessage(p.message, origin)
    } catch {
      finish(p, p.kind === 'list' ? [] : { error: 'failed' })
    }
  }
  const onLoad = (): void => {
    if (closed) return
    loaded = true
    for (const p of queued.splice(0)) if (pending.has(p.id)) post(p)
  }
  frame.addEventListener('load', onLoad)

  const onMessage = (event: ShelfMessage): void => {
    if (closed || event.origin !== origin) return
    const win = frame.contentWindow
    if (!win || event.source !== win) return
    const data = event.data
    if (typeof data !== 'object' || data === null) return
    const d = data as { type?: unknown; v?: unknown; id?: unknown }
    if (d.v !== 1 || typeof d.id !== 'number' || !Number.isSafeInteger(d.id) || d.id < 0) return
    const p = pending.get(d.id)
    if (!p) return
    if (p.kind === 'list' && d.type === 'fr-shelf') finish(p, shelfListOf(data, d.id) ?? [])
    else if (p.kind === 'open' && d.type === 'fr-shelf-almanac') finish(p, shelfAlmanacOf(data, d.id) ?? { error: 'failed' })
  }
  host.addMessageListener(onMessage)

  const request = <T>(kind: Pending['kind'], id: number, message: object, timeout: number): Promise<T> => new Promise<T>((resolve) => {
    if (closed) { resolve((kind === 'list' ? [] : null) as T); return }
    const p: Pending = { kind, id, message, timer: null, settle: (value) => resolve(value as T) }
    pending.set(id, p)
    p.timer = host.setTimeout(() => { finish(p, kind === 'list' ? [] : { error: 'failed' }) }, timeout)
    if (loaded) post(p)
    else queued.push(p)
  })

  return {
    list() {
      const id = freshId()
      return request<ShelfAlmanac[]>('list', id, { type: 'fr-shelf-list', v: 1, id }, LIST_TIMEOUT_MS)
    },
    open(key) {
      const id = freshId()
      return request<ShelfOpenResult | null>('open', id, { type: 'fr-shelf-open', v: 1, id, key }, OPEN_TIMEOUT_MS)
    },
    close() {
      if (closed) return
      closed = true
      frame.removeEventListener('load', onLoad)
      host.removeMessageListener(onMessage)
      host.removeFrame(frame)
      for (const p of [...pending.values()]) {
        clearTimer(p)
        pending.delete(p.id)
        p.settle(p.kind === 'list' ? [] : null)
      }
      queued.length = 0
    },
  }
}

interface EditorShelf {
  almanacs: ShelfAlmanac[]
  start(): void
  stop(): void
  open(almanac: ShelfAlmanac): Promise<void>
}

let connection: ShelfConnection | null = null
let generation = 0

export const useEditorShelf = create<EditorShelf>((set) => ({
  almanacs: [],
  start() {
    if (SHELF_ORIGIN === '') return
    connection?.close()
    const gen = ++generation
    const next = connectShelf(browserShelfHost, SHELF_ORIGIN)
    connection = next
    void next.list().then((almanacs) => {
      if (gen !== generation || connection !== next) return
      set({ almanacs })
    })
  },
  stop() {
    generation++
    connection?.close()
    connection = null
    set({ almanacs: [] })
  },
  async open(almanac) {
    if (useSession.getState().almanacBusy !== null) return
    const entry: AlmanacEntryView = { kind: 'file', name: almanac.name, repo: null, version: null, description: '', stars: null }
    useSession.setState({ almanacBusy: entry, almanacRefusal: null })
    const current = connection
    const answer = current ? await current.open(almanac.key) : null
    if (answer === null) { useSession.setState({ almanacBusy: null }); return }
    if ('error' in answer) {
      useSession.setState({ almanacBusy: null })
      useSession.getState().refuseAlmanac(entry, { code: 'almanac', reason: answer.error === 'invalid' ? 'invalid' : 'not-on-device' })
      return
    }
    await useSession.getState().openAlmanacFile(new Blob([answer.bytes]), answer.name)
  },
}))
