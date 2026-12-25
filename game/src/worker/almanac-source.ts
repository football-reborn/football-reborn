// where New Career's almanacs come from. The official almanac's pin and the blocklist are files of the build under /data/
// (scripts/game.sh copies them), so they need no network. The community almanacs are GitHub's search for the topic
// `open-football-almanac`, sorted by stars, one request per opening of the list. Versions come from GitHub releases: each listed
// repository's latest published release is asked at every opening of the list (one request of GitHub's 60 an hour without login),
// with the description of the almanac's `manifest.json` at the release's tag, read from raw.githubusercontent.com, which counts
// against no limit. The answer is kept on the device with its ETag: the next request sends the ETag in If-None-Match (GitHub's CORS
// allows that header), and a 304, which GitHub does not count against the hour, reuses the kept release and its description. The
// kept check answers only when GitHub does not (no network, a refusal, the hour's 60 spent), however old it is. At the moment of
// choice the latest release is asked again, fresh and with no ETag, then the commit its tag points to, and the committed
// `build/almanac.json` is downloaded at that commit. A release's asset is never read: GitHub serves assets with no
// Access-Control-Allow-Origin, so a browser cannot. The local almanac, one a developer serves from a folder of their own
// (LOCAL_ALMANAC_DIR), is named by a build flag; it is served by this build's own server and never by GitHub. Every network
// answer goes through `fetch`, which the tests replace with recorded answers.
import { ownFile } from './release.ts'
import { ALMANAC_TOPIC } from './protocol.ts'

/**
 * The official almanac the build ships: game/official-almanac.json, with its release's tag and its manifest's description;
 * `earlier`, the fingerprints of every official build the game pinned before it, whose careers open on this one.
 */
export interface OfficialPin { repo: string; commit: string; fingerprint: string; name: string; version?: string; description?: string; earlier?: string[] }

/** A repository of GitHub's search, as the list shows it. */
export interface AlmanacRepo { repo: string; description: string; stars: number }

/** A repository's latest published release: its tag, its name ('' when it has none), its manifest's description at the tag. */
export interface LatestRelease { tag: string; name: string; description: string }
/** A release check: the latest release, null when the repository has none, or not answered (no network, a refusal). */
export type ReleaseCheck = { ok: true; release: LatestRelease | null } | { ok: false; message: string }

/** Where the release checks are kept on the device: IndexedDB in the worker, a map in the tests. */
export interface CheckStore {
  get(key: string): Promise<string | null>
  set(key: string, value: string): Promise<void>
}
/** The longest description an almanac's manifest may give (the format's limit). */
export const MAX_DESCRIPTION = 2000

export type SearchOutcome =
  | { ok: true; repos: AlmanacRepo[] }
  | { ok: false; reason: 'offline' | 'refused' }

/** Why a chosen almanac's build could not be read; the contract's checks add `format` and `invalid`. */
export type FetchRefusal = 'unreachable' | 'missing' | 'too-large' | 'not-json'

export class AlmanacFetchError extends Error {
  readonly reason: FetchRefusal
  constructor(reason: FetchRefusal, message: string) {
    super(message)
    this.reason = reason
  }
}

export interface AlmanacSource {
  official(): Promise<OfficialPin>
  /** Blocked repositories (`owner/name`) and owners (`owner`), lower case. */
  blocklist(): Promise<string[]>
  search(): Promise<SearchOutcome>
  /** `repo`'s latest published release and its manifest's description asked now; the check kept on the device when GitHub does not answer. */
  checked(repo: string): Promise<ReleaseCheck>
  /** `repo`'s latest published release asked now, without its description; a release gone since is kept as none. */
  latest(repo: string): Promise<ReleaseCheck>
  /** The commit `ref` (a tag) of `repo` points to now. */
  commit(repo: string, ref: string): Promise<string>
  /**
   * `build/almanac.json` of `repo` at `commit`, its bytes as downloaded (kept on the device gzipped; `parseBuild` reads them);
   * `onBytes` hears the bytes received so far.
   */
  build(repo: string, commit: string, onBytes?: (received: number) => void): Promise<Uint8Array>
  /** The local almanac, one a developer serves from a folder of their own (LOCAL_ALMANAC_DIR), parsed; null when the build serves none. */
  localBuild: (() => Promise<unknown>) | null
}

export const SEARCH_URL = `https://api.github.com/search/repositories?q=topic:${ALMANAC_TOPIC}&sort=stars&order=desc&per_page=50`
export const GITHUB_API = 'https://api.github.com'
export const RAW_GITHUB = 'https://raw.githubusercontent.com'
/** The largest build the game downloads: GitHub's limit on a committed file. */
export const MAX_BUILD_BYTES = 100 * 1024 * 1024
const REPO_NAME = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/
const COMMIT = /^[0-9a-f]{40}$/
const API_HEADERS = { Accept: 'application/vnd.github+json' }

export const isRepoName = (s: string): boolean => REPO_NAME.test(s) && !s.includes('..')
export const isCommit = (s: string): boolean => COMMIT.test(s)

/** True when `repo` or its owner is on the blocklist. */
export function blocked(repo: string, list: readonly string[]): boolean {
  const r = repo.toLowerCase()
  return list.includes(r) || list.includes(r.split('/')[0])
}

/** The repositories of a search answer, as the list shows them, in the answer's order (most stars first). */
export function reposOf(answer: unknown): AlmanacRepo[] {
  const items = (answer as { items?: unknown })?.items
  if (!Array.isArray(items)) return []
  return items.flatMap((i) => {
    const full = i?.full_name
    if (typeof full !== 'string' || !isRepoName(full)) return []
    return [{
      repo: full, description: typeof i.description === 'string' ? i.description.slice(0, MAX_DESCRIPTION) : '',
      stars: Number.isSafeInteger(i.stargazers_count) && i.stargazers_count >= 0 ? i.stargazers_count : 0,
    }]
  })
}

/** A body read whole, refused with `too-large` past `limit` bytes, whether or not the server gives its length. */
async function bodyWithin(res: Response, limit: number, onBytes?: (received: number) => void): Promise<Uint8Array> {
  const declared = Number(res.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > limit) throw new AlmanacFetchError('too-large', `the build is ${declared} bytes, the limit ${limit}`)
  if (!res.body) return new Uint8Array(await res.arrayBuffer())
  const reader = res.body.getReader(), parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    onBytes?.(size)
    if (size > limit) {
      await reader.cancel()
      throw new AlmanacFetchError('too-large', `the build is over ${limit} bytes`)
    }
    parts.push(value)
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.byteLength }
  return out
}

/** A build's bytes as JSON, refused with `not-json` when they do not parse. */
export function parseBuild(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    throw new AlmanacFetchError('not-json', 'build/almanac.json is not JSON')
  }
}

/**
 * The device's IndexedDB as a store of release checks (database `football-reborn-almanacs`, one object store `checks`); null where
 * the context has no IndexedDB, so nothing is kept and every opening of the list asks again.
 */
export function indexedDbStore(idb: IDBFactory | undefined = globalThis.indexedDB): CheckStore | null {
  if (!idb) return null
  let db: Promise<IDBDatabase> | null = null
  const open = () => (db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = idb.open('football-reborn-almanacs', 1)
    req.onupgradeneeded = () => { req.result.createObjectStore('checks') }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => { db = null; reject(req.error) }
  }))
  const run = <T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest): Promise<T> => open().then((d) => new Promise<T>((resolve, reject) => {
    const req = act(d.transaction('checks', mode).objectStore('checks'))
    req.onsuccess = () => resolve(req.result as T)
    req.onerror = () => reject(req.error)
  }))
  return {
    get: async (key) => { const v = await run<unknown>('readonly', (s) => s.get(key)); return typeof v === 'string' ? v : null },
    set: async (key, value) => { await run('readwrite', (s) => s.put(value, key)) },
  }
}

/** A release answer's tag and name; null when it is not one. */
export function releaseOf(answer: unknown): { tag: string; name: string } | null {
  const a = answer as { tag_name?: unknown; name?: unknown; draft?: unknown; prerelease?: unknown } | null
  if (!a || typeof a.tag_name !== 'string' || !a.tag_name || a.draft === true || a.prerelease === true) return null
  return { tag: a.tag_name, name: typeof a.name === 'string' ? a.name.trim() : '' }
}

/** A manifest's description, '' when it gives none. */
export function descriptionOf(manifest: unknown): string {
  const d = (manifest as { description?: unknown } | null)?.description
  return typeof d === 'string' ? d.trim().slice(0, MAX_DESCRIPTION) : ''
}

export interface SourceOptions {
  fetch: typeof fetch
  /** Where the build's own files are served: `/data`. */
  base: string
  /** The local almanac's URL (VITE_LOCAL_ALMANAC_URL), else null. */
  localUrl: string | null
  /** Where release checks are kept, to answer when GitHub does not; none keeps nothing. */
  store?: CheckStore | null
  /** The clock, in ms; Date.now by default. */
  now?: () => number
}

export function createAlmanacSource({ fetch: get, base, localUrl, store = null, now = Date.now }: SourceOptions): AlmanacSource {
  const local = async (file: string): Promise<unknown> => {
    const res = await get(ownFile(`${base}/${file}`))
    if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`)
    return res.json()
  }
  const download = async (url: string, what: string, onBytes?: (received: number) => void): Promise<Uint8Array> => {
    let res: Response
    try {
      res = await get(url)
    } catch {
      throw new AlmanacFetchError('unreachable', `${what} could not be reached`)
    }
    if (res.status === 404) throw new AlmanacFetchError('missing', `${what} has no build/almanac.json`)
    if (!res.ok) throw new AlmanacFetchError('unreachable', `${what} answered HTTP ${res.status}`)
    return bodyWithin(res, MAX_BUILD_BYTES, onBytes)
  }
  const keyOf = (repo: string) => `release:${repo.toLowerCase()}`
  const keep = async (repo: string, release: LatestRelease | null, etag?: string | null) => {
    try { await store?.set(keyOf(repo), JSON.stringify({ at: now(), release, ...(etag ? { etag } : {}) })) } catch { /* a check not kept is not there to answer */ }
  }
  /** The check kept on the device, with its ETag; null when there is none or it cannot be read. */
  const kept = async (repo: string): Promise<{ release: LatestRelease | null; etag: string | null } | null> => {
    try {
      const k = JSON.parse((await store?.get(keyOf(repo))) ?? 'null') as { release?: LatestRelease | null; etag?: unknown } | null
      return k && k.release !== undefined ? { release: k.release, etag: typeof k.etag === 'string' && k.etag ? k.etag : null } : null
    } catch {
      return null
    }
  }
  type Asked = { ok: true; unchanged: true } | { ok: true; release: LatestRelease | null; etag: string | null } | { ok: false; message: string }
  /** The latest published release now: 404 is none; 304 (to `etag`) is `unchanged`; no network or another answer is no answer. */
  const ask = async (repo: string, etag: string | null = null): Promise<Asked> => {
    let res: Response
    try {
      res = await get(`${GITHUB_API}/repos/${repo}/releases/latest`, { headers: etag ? { ...API_HEADERS, 'If-None-Match': etag } : API_HEADERS })
    } catch {
      return { ok: false, message: `${repo} could not be reached` }
    }
    if (res.status === 304 && etag) return { ok: true, unchanged: true }
    if (res.status === 404) return { ok: true, release: null, etag: null }
    if (!res.ok) return { ok: false, message: `${repo}'s latest release could not be read (HTTP ${res.status})` }
    try {
      const r = releaseOf(await res.json())
      return r ? { ok: true, release: { ...r, description: '' }, etag: res.headers.get('etag') } : { ok: false, message: `${repo}'s latest release could not be read` }
    } catch {
      return { ok: false, message: `${repo}'s latest release could not be read` }
    }
  }
  /** The manifest's description at the tag, from raw.githubusercontent.com; '' when it cannot be read or gives none. */
  const manifestDescription = async (repo: string, tag: string): Promise<string> => {
    try {
      const res = await get(`${RAW_GITHUB}/${repo}/${encodeURIComponent(tag)}/manifest.json`)
      return res.ok ? descriptionOf(await res.json()) : ''
    } catch {
      return ''
    }
  }
  return {
    official: async () => local('official-almanac.json') as Promise<OfficialPin>,
    async blocklist() {
      const doc = await local('almanac-blocklist.json') as { blocked?: unknown }
      return Array.isArray(doc.blocked) ? doc.blocked.filter((x): x is string => typeof x === 'string').map((x) => x.toLowerCase()) : []
    },
    async search() {
      let res: Response
      try {
        res = await get(SEARCH_URL, { headers: API_HEADERS })
      } catch {
        return { ok: false, reason: 'offline' }
      }
      if (!res.ok) return { ok: false, reason: 'refused' }   // 403 and 429 when the limit of 10 searches a minute is spent
      try {
        return { ok: true, repos: reposOf(await res.json()) }
      } catch {
        return { ok: false, reason: 'refused' }
      }
    },
    async checked(repo) {
      const last = await kept(repo)
      const check = await ask(repo, last?.release ? last.etag : null)
      if ('unchanged' in check) return { ok: true, release: last!.release }
      if (!check.ok) return last ? { ok: true, release: last.release } : check
      const release = check.release && { ...check.release, description: await manifestDescription(repo, check.release.tag) }
      await keep(repo, release, check.etag)
      return { ok: true, release }
    },
    async latest(repo) {
      const check = await ask(repo)
      if ('unchanged' in check) return { ok: false, message: `${repo}'s latest release could not be read` }
      if (check.ok && check.release === null) await keep(repo, null)
      return check
    },
    async commit(repo, ref) {
      let res: Response
      try {
        res = await get(`${GITHUB_API}/repos/${repo}/commits/${encodeURIComponent(ref)}`, { headers: { Accept: 'application/vnd.github.sha' } })
      } catch {
        throw new AlmanacFetchError('unreachable', `${repo} could not be reached`)
      }
      if (res.status === 404 || res.status === 422) throw new AlmanacFetchError('missing', `${repo} has no commit for its release ${ref}`)
      if (!res.ok) throw new AlmanacFetchError('unreachable', `${repo} answered HTTP ${res.status}`)
      const sha = (await res.text()).trim()
      if (!isCommit(sha)) throw new AlmanacFetchError('unreachable', `${repo} gave no commit for ${ref}`)
      return sha
    },
    build: (repo, commit, onBytes) => download(`${RAW_GITHUB}/${repo}/${commit}/build/almanac.json`, `${repo} at ${commit.slice(0, 7)}`, onBytes),
    localBuild: localUrl ? async () => parseBuild(await download(localUrl, 'this build\'s local almanac')) : null,
  }
}
