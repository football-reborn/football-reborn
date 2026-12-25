// runtime-design §12.10: the app's side of the sponsors list. At the opening the build's own list shows at once; when the build
// names a publisher's list, the list kept in Cache Storage replaces it, then the list read from that address, read again every
// hour while the app stays open. Each read is one GET for the list and one for each logo it names, with no credentials, no
// referrer and no query; the worker never reads it. A list read is kept with the logos that could be read, and the logos it no
// longer names are deleted. Browser only.
import { LIST_TEXT, LOGOS } from './bundled.ts'
import { BUILT_IN_LIST, LOGO_MAX_BYTES, LOGO_TYPES, parseSponsorList, SPONSORS_CACHE, SPONSORS_URL, type SponsorEntry } from './list.ts'
import { applySponsorList } from './store.ts'

const HOUR = 3_600_000
const GET: RequestInit = { method: 'GET', mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-cache' }

let started = false
let reading = false
/** The object URLs the list in force shows its logos from; a later list's take their place and they are revoked a minute after. */
let inUse: string[] = []

/** The build's list, its logos the build's own files. */
function showDefault(): void {
  const entries = parseSponsorList(LIST_TEXT, BUILT_IN_LIST) ?? []
  const images: Record<string, string> = {}
  for (const e of entries) {
    const file = e.logo && LOGOS[new URL(e.logo).pathname.slice('/sponsors/'.length)]
    if (e.logo && file) images[e.logo] = file
  }
  applySponsorList(entries, images)
}

function show(entries: SponsorEntry[], logos: Map<string, Blob>): void {
  const images: Record<string, string> = {}
  const urls: string[] = []
  for (const [logo, blob] of logos) { const url = URL.createObjectURL(blob); images[logo] = url; urls.push(url) }
  const old = inUse
  inUse = urls
  applySponsorList(entries, images)
  if (old.length) setTimeout(() => { for (const url of old) URL.revokeObjectURL(url) }, 60_000)
}

/** A logo's answer as an image the app shows: SVG or PNG, at most 256 KB; null otherwise. */
async function logoOf(r: Response | undefined): Promise<Blob | null> {
  if (!r?.ok) return null
  const type = (r.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  if (!(LOGO_TYPES as readonly string[]).includes(type)) return null
  const blob = await r.blob()
  if (blob.size > LOGO_MAX_BYTES) return null
  return blob.type === type ? blob : new Blob([blob], { type })
}

const logosOf = (entries: SponsorEntry[]) => [...new Set(entries.flatMap((e) => (e.logo ? [e.logo] : [])))]

async function openCache(): Promise<Cache | null> {
  try { return 'caches' in globalThis ? await caches.open(SPONSORS_CACHE) : null } catch { return null }
}

/** The kept list and its kept logos, when a list is kept. */
async function showKept(cache: Cache): Promise<void> {
  const kept = await cache.match(SPONSORS_URL)
  const entries = kept ? parseSponsorList(await kept.text(), SPONSORS_URL) : null
  if (!entries) return
  const logos = new Map<string, Blob>()
  for (const logo of logosOf(entries)) {
    const blob = await logoOf(await cache.match(logo))
    if (blob) logos.set(logo, blob)
  }
  show(entries, logos)
}

/** The list read from the website and its logos, kept and shown; nothing changes when the list cannot be read or is not a list. */
async function read(cache: Cache | null): Promise<void> {
  if (reading) return
  reading = true
  try {
    let text: string
    try {
      const r = await fetch(SPONSORS_URL, GET)
      if (!r.ok) return
      text = await r.text()
    } catch { return }
    const entries = parseSponsorList(text, SPONSORS_URL)
    if (!entries) return
    const logos = new Map<string, Blob>()
    await Promise.all(logosOf(entries).map(async (logo) => {
      try {
        const blob = await logoOf(await fetch(logo, GET))
        if (blob) logos.set(logo, blob)
      } catch { /* the name shows in its place */ }
    }))
    if (cache) {
      try {
        await cache.put(SPONSORS_URL, new Response(text, { headers: { 'content-type': 'application/json' } }))
        for (const [logo, blob] of logos) await cache.put(logo, new Response(blob, { headers: { 'content-type': blob.type } }))
        for (const key of await cache.keys()) if (key.url !== SPONSORS_URL && !logos.has(key.url)) await cache.delete(key)
      } catch { /* storage full or refused: the list shows for this session */ }
    }
    show(entries, logos)
  } finally {
    reading = false
  }
}

/** Once, before the app's first render: the build's list at once, then, when a list address is set, the kept one and the
 *  publisher's, again every hour. */
export function startSponsors(): void {
  if (started) return
  started = true
  showDefault()
  if (SPONSORS_URL === '') return
  const opening = (async () => {
    const cache = await openCache()
    if (cache) await showKept(cache).catch(() => undefined)
    await read(cache)
    return cache
  })()
  setInterval(() => { void opening.then((cache) => read(cache)) }, HOUR)
}
