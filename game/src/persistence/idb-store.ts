// The saves' KeyValueStore on IndexedDB (runtime-design §13.2): database `football-reborn`, version 1, the object stores
// `snapshots`, `careers` and `counters` with keys given by the caller. Each call is one transaction, resolved once the transaction
// completes, so a value read after a put is the value stored; `transaction` puts and deletes in one readwrite transaction, which
// IndexedDB applies whole or not at all. It runs in the engine's worker (DEC-15).
import type { KeyValueStore, StoreName, TxOp } from './store.ts'

export const IDB_NAME = 'football-reborn'
export const IDB_VERSION = 1
const STORES: readonly StoreName[] = ['snapshots', 'careers', 'counters']

const done = (tx: IDBTransaction): Promise<void> => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve()
  tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'))
  tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'))
})

const result = <T>(req: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'))
})

/** Opens (and on the first run creates) the database `name`; rejects when IndexedDB is missing or refused. */
export function openIdb(name = IDB_NAME, idb: IDBFactory | undefined = globalThis.indexedDB): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!idb) { reject(new Error('IndexedDB is not available')); return }
    const req = idb.open(name, IDB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s)
    }
    req.onsuccess = () => {
      const db = req.result
      // another tab of a later build asks for a newer version: this one lets go, and its next call fails as a store error
      db.onversionchange = () => db.close()
      resolve(db)
    }
    req.onerror = () => reject(req.error ?? new Error('IndexedDB could not be opened'))
    req.onblocked = () => reject(new Error('IndexedDB is held by another tab'))
  })
}

/** The KeyValueStore on an open database. */
export function idbStore(db: IDBDatabase): KeyValueStore {
  return {
    async get(store, key) {
      const tx = db.transaction(store, 'readonly')
      const value = await result(tx.objectStore(store).get(key))
      await done(tx)
      return value
    },
    async put(store, key, value) {
      const tx = db.transaction(store, 'readwrite')
      tx.objectStore(store).put(value, key)
      await done(tx)
    },
    async delete(store, key) {
      const tx = db.transaction(store, 'readwrite')
      tx.objectStore(store).delete(key)
      await done(tx)
    },
    async keys(store) {
      const tx = db.transaction(store, 'readonly')
      const keys = await result(tx.objectStore(store).getAllKeys())
      await done(tx)
      return keys.map(String).sort()
    },
    async transaction(ops: TxOp[]) {
      if (!ops.length) return
      const tx = db.transaction([...new Set(ops.map((o) => o.store))], 'readwrite')
      for (const o of ops) {
        if (o.op === 'put') tx.objectStore(o.store).put(o.value, o.key)
        else tx.objectStore(o.store).delete(o.key)
      }
      await done(tx)
    },
  }
}

/**
 * The store at once, its database opened on first use: a call waits for the open, and every call fails when the database
 * cannot be opened (a browser that refuses storage), which the host answers as a store error while the career plays on unsaved.
 */
export function openIdbStore(name = IDB_NAME, idb?: IDBFactory): KeyValueStore {
  let opened: Promise<KeyValueStore> | null = null
  const store = () => (opened ??= openIdb(name, idb ?? globalThis.indexedDB).then(idbStore, (e: unknown) => { opened = null; throw e }))
  return {
    get: async (s, k) => (await store()).get(s, k),
    put: async (s, k, v) => (await store()).put(s, k, v),
    delete: async (s, k) => (await store()).delete(s, k),
    keys: async (s) => (await store()).keys(s),
    transaction: async (ops) => (await store()).transaction(ops),
  }
}
