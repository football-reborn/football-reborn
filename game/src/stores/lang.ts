// the language switch's store (runtime-design §12.2, §12.4): the language in force, a preference of the app kept in localStorage
// under `fr-lang` and never sent to the worker. Reading and writing are each in try/catch, so a storage that throws leaves the
// default, English. `setLang` loads the language's texts before it keeps the choice and puts them in force, so a chunk that cannot
// be loaded leaves the language as it is; `boot` puts the first language in force without keeping it. On the shared domain and its
// subdomains the choice is the cookie `fr-lang`, which the website reads and writes too, and localStorage holds its copy for the
// framed pages (game/pages/shared/lang-pages.js).
import { create } from 'zustand'

import { cookieOf, liveHostname, onSharedDomain, type ConsentCookie } from '../app/count.ts'
import { CONSENT_COOKIE_ATTRS } from '../app/publisher.ts'
import { applyTexts, LANGS, LANG_KEY, loadTexts, loadedTexts, type Lang, type Texts } from '../i18n/lang.ts'

/** The kept language, or null when none is kept or the storage refuses. */
export function readLang(storage: Pick<Storage, 'getItem'> | undefined): string | null {
  try {
    return storage?.getItem(LANG_KEY) ?? null
  } catch {
    return null
  }
}

/** Keeps the language under `fr-lang`; a storage that refuses leaves it for this page only. */
export function writeLang(storage: Pick<Storage, 'setItem'> | undefined, lang: Lang): void {
  try {
    storage?.setItem(LANG_KEY, lang)
  } catch { /* storage refused */ }
}

const storage = (): Storage | undefined => {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

export interface LangKeep {
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined
  /** The cookies shared with the website; undefined in the app, in tests and in local builds. */
  cookie: ConsentCookie | undefined
}

const liveKeep = (): LangKeep => ({ storage: storage(), cookie: onSharedDomain(liveHostname()) ? cookieOf() : undefined })

/** keeps a choice in the shared cookie, for a year from now, and in localStorage. */
export function keepLang(lang: Lang, keep: LangKeep = liveKeep()): void {
  try {
    keep.cookie?.set(LANG_KEY, lang, CONSENT_COOKIE_ATTRS)
  } catch { /* cookies refused */ }
  writeLang(keep.storage, lang)
}

/** The language chosen on this device, or null. The shared cookie wins over localStorage, and a choice read is kept again. */
export function keptLang(keep: LangKeep = liveKeep()): Lang | null {
  let shared: string | null = null
  try {
    shared = keep.cookie?.get(LANG_KEY) ?? null
  } catch { /* cookies refused */ }
  const known = (id: string | null): Lang | undefined => LANGS.find((l) => l.id === id)?.id
  const lang = known(shared) ?? known(readLang(keep.storage)) ?? null
  if (lang) keepLang(lang, keep)
  return lang
}

export interface LangState {
  lang: Lang
  /** Loads the language's texts, then keeps the choice and puts it in force; false when the chunk cannot be loaded. */
  setLang(lang: Lang): Promise<boolean>
  /** Puts the first language in force, without keeping it; an unloadable chunk leaves English in force. */
  boot(lang: Lang): Promise<boolean>
}

export const useLang = create<LangState>((set) => {
  const put = (lang: Lang, texts: Texts) => {
    applyTexts(lang, texts)
    set({ lang })
  }
  return {
    lang: 'en',
    setLang: (lang) => {
      const ready = loadedTexts(lang)
      if (ready) {
        keepLang(lang)
        put(lang, ready)
        return Promise.resolve(true)
      }
      return loadTexts(lang).then((texts) => {
        keepLang(lang)
        put(lang, texts)
        return true
      }, () => false)
    },
    boot: (lang) => {
      const ready = loadedTexts(lang)
      if (ready) {
        put(lang, ready)
        return Promise.resolve(true)
      }
      return loadTexts(lang).then((texts) => {
        put(lang, texts)
        return true
      }, () => {
        const fallback = loadedTexts('en')
        if (fallback) put('en', fallback)
        return false
      })
    },
  }
})
