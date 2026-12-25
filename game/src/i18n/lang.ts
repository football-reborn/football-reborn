// the game's language (runtime-design §12.4). A preference of the app kept in localStorage under `fr-lang` and never sent to
// the worker: 'en' or 'it'. The language in force carries its texts (`table`, `commentary`, `countries`); English's are built in
// and any other's are loaded as a chunk of their own (`it.ts`) and remembered. `applyTexts` puts them in force synchronously, so
// t(), the commentary and the country names read the language in force; a key a language lacks falls back to English.
// the game speaks nine languages, each other language loaded from its own chunk.
import { COMMENTARY_EN } from './commentary.en.ts'
import { COUNTRY_NAMES } from './countries.ts'
import { en, type Key } from './en.ts'
import { LOCAL_EN } from './local-almanac.ts'

export type Lang = 'en' | 'it' | 'es' | 'pt' | 'fr' | 'de' | 'tr' | 'pl' | 'nl'

/** the keys of a plural's few form, one for each `.other` key. */
export type FewKey = { [K in Key]: K extends `${infer B}.other` ? `${B}.few` : never }[Key]

/** The languages the game speaks, each in its own name. */
export const LANGS: readonly { id: Lang; name: string }[] = [
  { id: 'en', name: 'English' },
  { id: 'it', name: 'Italiano' },
  { id: 'es', name: 'Español' },
  { id: 'pt', name: 'Português' },
  { id: 'fr', name: 'Français' },
  { id: 'de', name: 'Deutsch' },
  { id: 'tr', name: 'Türkçe' },
  { id: 'pl', name: 'Polski' },
  { id: 'nl', name: 'Nederlands' },
]

export const LANG_KEY = 'fr-lang'
export const DEFAULT_LANG: Lang = 'en'

/** One language's texts: its copy table (a key it lacks falls back to English), its commentary and its country names. */
export interface Texts {
  table: Partial<Record<string, string>>
  commentary: Record<string, readonly string[]>
  countries: Readonly<Record<string, string>>
}

/** The kept language when it is one of LANGS, else the first device language whose primary subtag is one of LANGS, else English. */
export function pickLang(kept: string | null, device: readonly string[]): Lang {
  if (kept !== null && LANGS.some((l) => l.id === kept)) return kept as Lang
  for (const d of device) {
    const primary = d.toLowerCase().split(/[-_]/)[0]
    const hit = LANGS.find((l) => l.id === primary)
    if (hit) return hit.id
  }
  return 'en'
}

/** English's texts: en.ts and the local almanac's copy, the English commentary and the country names. */
const EN_TEXTS: Texts = {
  table: { ...en, ...LOCAL_EN },
  commentary: COMMENTARY_EN,
  // a getter: countries.ts reads the language in force, so reading the table here at load would be a cycle
  get countries() { return COUNTRY_NAMES },
}

const loaded: Partial<Record<Lang, Texts>> = {}

/** each language's loader, one literal import each so Vite makes a chunk for every language. */
const LOADERS: Record<Exclude<Lang, 'en'>, () => Promise<Texts>> = {
  it: async () => {
    const m = await import('./it.ts')
    return { table: m.it, commentary: m.COMMENTARY_IT, countries: m.COUNTRY_NAMES_IT }
  },
  es: async () => {
    const m = await import('./es.ts')
    return { table: m.es, commentary: m.COMMENTARY_ES, countries: m.COUNTRY_NAMES_ES }
  },
  pt: async () => {
    const m = await import('./pt.ts')
    return { table: m.pt, commentary: m.COMMENTARY_PT, countries: m.COUNTRY_NAMES_PT }
  },
  fr: async () => {
    const m = await import('./fr.ts')
    return { table: m.fr, commentary: m.COMMENTARY_FR, countries: m.COUNTRY_NAMES_FR }
  },
  de: async () => {
    const m = await import('./de.ts')
    return { table: m.de, commentary: m.COMMENTARY_DE, countries: m.COUNTRY_NAMES_DE }
  },
  tr: async () => {
    const m = await import('./tr.ts')
    return { table: m.tr, commentary: m.COMMENTARY_TR, countries: m.COUNTRY_NAMES_TR }
  },
  pl: async () => {
    const m = await import('./pl.ts')
    return { table: m.pl, commentary: m.COMMENTARY_PL, countries: m.COUNTRY_NAMES_PL }
  },
  nl: async () => {
    const m = await import('./nl.ts')
    return { table: m.nl, commentary: m.COMMENTARY_NL, countries: m.COUNTRY_NAMES_NL }
  },
}

/** The texts of a language already loaded; English's are always loaded. */
export const loadedTexts = (lang: Lang): Texts | undefined => (lang === 'en' ? EN_TEXTS : loaded[lang])

/** The texts of `lang`, its chunk loaded on first use and remembered; English needs no load. */
export async function loadTexts(lang: Lang): Promise<Texts> {
  const ready = loadedTexts(lang)
  if (ready) return ready
  if (lang === 'en') return EN_TEXTS
  const texts = await LOADERS[lang]()
  loaded[lang] = texts
  return texts
}

let currentLang: Lang = DEFAULT_LANG
let currentTexts: Texts = EN_TEXTS

/** The language in force, which t(), the commentary and the country names read. */
export const getLang = (): Lang => currentLang
/** The texts in force. */
export const getTexts = (): Texts => currentTexts

/** Puts a language's texts in force synchronously; in a browser `document.documentElement.lang` follows it. */
export function applyTexts(lang: Lang, texts: Texts): void {
  currentLang = lang
  currentTexts = texts
  if (typeof document !== 'undefined') document.documentElement.lang = lang
}
