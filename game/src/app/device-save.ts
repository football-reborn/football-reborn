// runtime-design §13.4: the careers' saves on the device. The page asks the browser to keep the game's storage
// (`navigator.storage.persist`, offered in a secure context: https and localhost), so the careers are not evicted under storage
// pressure; and it sends `save` when the app goes to the background or the page is closed, so a career left there resumes where it
// was. The worker saves nothing while a followed match is open, nor a career that has not moved since its last save. The desktop
// shell's close asks window.frClose first: with a followed match open and not ended it gets the question's words, otherwise it
// saves and lets the window close.
import { request } from './engine.ts'
import { appFile, type AppFile } from './shell.ts'
import { t } from '../i18n/t.ts'
import { useMatch } from '../stores/match.ts'

export interface CloseQuestion { title: string; text: string; stay: string; leave: string }

export interface CloseDeps {
  /** the app's file kind; absent reads shell.ts. */
  file?: () => AppFile | null
  /** whether a followed match is open and not ended; absent reads the match store. */
  matchOpen?: () => boolean
  /** sends `save` and waits for the answer; absent asks the worker. */
  save?: () => Promise<unknown>
  /** where window.frClose is set; absent is the page's window. */
  window?: { frClose?: () => Promise<CloseQuestion | null> }
}

/** Whether the browser keeps the game's storage; null where it cannot be asked (an insecure origin, an older browser). */
export async function persistStorage(nav: Pick<Navigator, 'storage'> | undefined = globalThis.navigator): Promise<boolean | null> {
  try {
    const storage = nav?.storage
    if (!storage?.persist) return null
    return (await storage.persisted?.()) ? true : await storage.persist()
  } catch {
    return null
  }
}

/** Sends `save` each time the page is hidden or closed; returns a function that stops it. */
export function saveWhenHidden(doc: Document = document, win: Window = window): () => void {
  const save = () => { void request({ kind: 'session', body: { type: 'save' } }).catch(() => {}) }
  const hidden = () => { if (doc.visibilityState === 'hidden') save() }
  doc.addEventListener('visibilitychange', hidden)
  win.addEventListener('pagehide', save)
  return () => { doc.removeEventListener('visibilitychange', hidden); win.removeEventListener('pagehide', save) }
}

const matchOpen = (): boolean => {
  const m = useMatch.getState()
  return m.view !== null && m.ended === null
}

/** the desktop close question or save: with a followed match open and not ended the words of the question, else save and null. */
export function closeHandler(deps: CloseDeps = {}): () => Promise<CloseQuestion | null> {
  const open = deps.matchOpen ?? matchOpen
  const save = deps.save ?? (() => request({ kind: 'session', body: { type: 'save' } }))
  return async () => {
    if (open()) return { title: t('close.title'), text: t('close.text'), stay: t('close.stay'), leave: t('close.leave') }
    await save().catch(() => {})
    return null
  }
}

/** sets window.frClose on the desktop shell's windows and linux apps; the web build and Android are unchanged. */
export function startClose(deps: CloseDeps = {}): void {
  const file = (deps.file ?? appFile)()
  if (file !== 'windows' && file !== 'deb' && file !== 'appimage') return
  const win = deps.window ?? (typeof window === 'undefined' ? undefined : window)
  if (win) win.frClose = closeHandler(deps)
}
