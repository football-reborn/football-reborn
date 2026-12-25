// the community DNA banks kept on the device, so a career resumes on its own bank with no new download. Each build is kept as
// downloaded, gzipped (All-Time Legends v0.2: 63 MB of JSON, 8.3 MB gzipped), under its repository and commit, in IndexedDB's
// database `football-reborn-banks`, apart from the careers' database so its version and its stores stay as they are. The device
// keeps the builds its saved careers name and the last one downloaded at New Career (`pruneBanks`). A build the player opened from a
// file is kept under its fingerprint, with a small entry that names it for page 140's list, until the player deletes it.

export interface BankStore {
  /** The gzipped build kept under `key`, null when none is. */
  get(key: string): Promise<Uint8Array | null>
  put(key: string, gz: Uint8Array): Promise<void>
  delete(key: string): Promise<void>
  keys(): Promise<string[]>
}

/** The key of a build: its repository in lower case and its commit. */
export const bankKey = (repo: string, commit: string): string => `${repo.toLowerCase()}@${commit}`

/** The key of a build opened from a file, by its fingerprint, and of the entry that names it. */
export const fileKey = (fingerprint: string): string => `file@${fingerprint}`
export const aboutKey = (fingerprint: string): string => `${fileKey(fingerprint)}#about`
/** The fingerprints of the builds opened from a file that the device names. */
export const filesOf = (keys: readonly string[]): string[] =>
  keys.filter((k) => k.startsWith('file@') && k.endsWith('#about')).map((k) => k.slice('file@'.length, -'#about'.length))

export const BANK_DB = 'football-reborn-banks'
const BUILDS = 'builds'

/** The device's IndexedDB as the bank store; null where the context has none, so nothing is kept and resume asks for the bank. */
export function idbBankStore(idb: IDBFactory | undefined = globalThis.indexedDB): BankStore | null {
  if (!idb) return null
  let db: Promise<IDBDatabase> | null = null
  const open = () => (db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = idb.open(BANK_DB, 1)
    req.onupgradeneeded = () => { req.result.createObjectStore(BUILDS) }
    req.onsuccess = () => {
      req.result.onversionchange = () => { req.result.close(); db = null }   // another tab deleting or upgrading it
      resolve(req.result)
    }
    req.onerror = () => { db = null; reject(req.error) }
  }))
  const run = <T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest): Promise<T> => open().then((d) => new Promise<T>((resolve, reject) => {
    const tx = d.transaction(BUILDS, mode), req = act(tx.objectStore(BUILDS))
    let value: T
    req.onsuccess = () => { value = req.result as T }
    tx.oncomplete = () => resolve(value)
    tx.onabort = tx.onerror = () => reject(tx.error ?? req.error)
  }))
  return {
    get: async (key) => { const v = await run<unknown>('readonly', (s) => s.get(key)); return v instanceof Uint8Array ? v : null },
    put: async (key, gz) => { await run('readwrite', (s) => s.put(gz, key)) },
    delete: async (key) => { await run('readwrite', (s) => s.delete(key)) },
    keys: async () => (await run<IDBValidKey[]>('readonly', (s) => s.getAllKeys())).map(String),
  }
}

/** Removes every kept build whose key is not in `keep`, less those opened from a file, which only the player deletes; a build that cannot be removed stays until the next pass. */
export async function pruneBanks(store: BankStore, keep: ReadonlySet<string>): Promise<void> {
  for (const key of await store.keys()) if (!keep.has(key) && !key.startsWith('file@')) await store.delete(key).catch(() => {})
}
