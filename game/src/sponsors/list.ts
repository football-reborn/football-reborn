// runtime-design §12.10: the list of shirt sponsors the publisher serves, read as the game reads it. Pure, so Node's tests run it.
// The list names, for a WM-239 brand index 0…47, the name, logo and link the game shows; the engine keeps the index alone.
import { SETTINGS } from '../app/settings.ts'

/** Where the publisher's list lives, from the build settings; '' shows the build's own list alone. */
export const SPONSORS_URL = SETTINGS.sponsorsUrl
/** The address the build's own list is parsed against; its logos are looked up among the build's files and never fetched. */
export const BUILT_IN_LIST = 'https://built-in.invalid/sponsors.json'
/** The Cache Storage cache that keeps the last list read and its logos (the service worker leaves it alone). */
export const SPONSORS_CACHE = 'fr-sponsors-v1'
/** WM-239's brand indices. */
export const SPONSOR_SLOTS = 48
/** A logo larger than this shows the name in its place. */
export const LOGO_MAX_BYTES = 256 * 1024
/** The logo types the game shows. */
export const LOGO_TYPES = ['image/svg+xml', 'image/png'] as const

/** One taken slot: the name, the logo's absolute address on the list's origin, the link; null where the list gives none or a bad one. */
export interface SponsorEntry { slot: number; name: string; logo: string | null; link: string | null }

const NAME_MAX = 40
// control and format characters (a bidirectional override among them) make a name that is not printable
const UNPRINTABLE = /[\p{Cc}\p{Cf}\p{Co}\p{Cs}]/u
const LOGO_PATH = /^\/sponsors\/[A-Za-z0-9._-]+\.(svg|png)$/

const nameOf = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null
  const name = raw.trim()
  return name.length >= 1 && name.length <= NAME_MAX && !UNPRINTABLE.test(name) ? name : null
}

const logoOf = (raw: unknown, origin: string, base: string): string | null => {
  if (typeof raw !== 'string') return null
  try {
    const u = new URL(raw, base)
    return u.origin === origin && !u.search && !u.hash && LOGO_PATH.test(u.pathname) ? u.href : null
  } catch { return null }
}

const linkOf = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : null
  } catch { return null }
}

/**
 * The entries of a list's text, read from `listUrl`; null when the text is not a list of version 1. An entry whose slot is not an
 * integer 0…47, repeats an earlier slot or has no good name is left out; a bad logo or link is dropped from its entry.
 */
export function parseSponsorList(text: string, listUrl: string): SponsorEntry[] | null {
  let list: unknown
  try { list = JSON.parse(text) } catch { return null }
  if (!list || typeof list !== 'object' || Array.isArray(list)) return null
  const { version, sponsors } = list as { version?: unknown; sponsors?: unknown }
  if (version !== 1 || !Array.isArray(sponsors)) return null
  const origin = new URL(listUrl).origin
  const seen = new Set<number>()
  const entries: SponsorEntry[] = []
  for (const raw of sponsors) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const e = raw as { slot?: unknown; name?: unknown; logo?: unknown; link?: unknown }
    const slot = e.slot, name = nameOf(e.name)
    if (typeof slot !== 'number' || !Number.isInteger(slot) || slot < 0 || slot >= SPONSOR_SLOTS || seen.has(slot) || name === null) continue
    seen.add(slot)
    entries.push({ slot, name, logo: logoOf(e.logo, origin, listUrl), link: linkOf(e.link) })
  }
  return entries
}
