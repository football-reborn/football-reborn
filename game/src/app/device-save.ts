// runtime-design §13.4: the careers' saves on the device. The page asks the browser to keep the game's storage
// (`navigator.storage.persist`, offered in a secure context: https and localhost), so the careers are not evicted under storage
// pressure; and it sends `save` when the app goes to the background or the page is closed, so a career left there resumes where it
// was. The worker saves nothing while a followed match is open, nor a career that has not moved since its last save.
import { request } from './engine.ts'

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
