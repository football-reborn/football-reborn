// The only storage interface the saves use (runtime-design §13.2): IndexedDB in the worker (idb-store.ts) and the fault-injecting
// memory store of the Node tests implement it. A value is stored as a copy, as IndexedDB's structured clone stores it; a
// transaction applies all of its operations or none.

/** `snapshots`: `snap-<n>` → SnapshotRecord; `careers`: `career-<n>` → CareerPointer; `counters`: a name → the next number. */
export type StoreName = 'snapshots' | 'careers' | 'counters'
export type TxOp = { op: 'put'; store: StoreName; key: string; value: unknown } | { op: 'delete'; store: StoreName; key: string }

export interface KeyValueStore {
  get(store: StoreName, key: string): Promise<unknown | undefined>
  put(store: StoreName, key: string, value: unknown): Promise<void>
  delete(store: StoreName, key: string): Promise<void>
  /** Every key of `store`, ascending. */
  keys(store: StoreName): Promise<string[]>
  /** All of `ops` or none, in order (an IndexedDB readwrite transaction). */
  transaction(ops: TxOp[]): Promise<void>
}
