// The KeyValueStore of the Node tests (runtime-design §13.2): every store a Map of copies, and faults planted on an operation, so
// the T4 tests can stop a save after any of its steps.
import type { KeyValueStore, StoreName, TxOp } from './store.ts'

/**
 * A planted fault: the matching operation (`store` and `key` when given) throws once the `after` matching ones before it have
 * run; it fires once. A transaction matches when one of its operations does, and rolls back whole.
 */
export interface Fault { op: 'get' | 'put' | 'delete' | 'keys' | 'transaction'; store?: StoreName; key?: string; after?: number }

export class StoreFault extends Error {}

export class MemoryStore implements KeyValueStore {
  readonly data: Record<StoreName, Map<string, unknown>> = { snapshots: new Map(), careers: new Map(), counters: new Map() }
  private faults: { fault: Fault; seen: number }[] = []

  /** Plants `fault`. */
  failOn(fault: Fault): void { this.faults.push({ fault, seen: 0 }) }

  private trip(op: Fault['op'], targets: { store: StoreName; key?: string }[]): void {
    for (const f of this.faults) {
      const { fault } = f
      if (fault.op !== op || !targets.some((t) => (fault.store === undefined || fault.store === t.store) && (fault.key === undefined || fault.key === t.key))) continue
      if (f.seen++ < (fault.after ?? 0)) continue
      this.faults.splice(this.faults.indexOf(f), 1)
      throw new StoreFault(`planted fault on ${op} ${fault.store ?? ''} ${fault.key ?? ''}`)
    }
  }

  async get(store: StoreName, key: string): Promise<unknown | undefined> {
    this.trip('get', [{ store, key }])
    const v = this.data[store].get(key)
    return v === undefined ? undefined : structuredClone(v)
  }
  async put(store: StoreName, key: string, value: unknown): Promise<void> {
    this.trip('put', [{ store, key }])
    this.data[store].set(key, structuredClone(value))
  }
  async delete(store: StoreName, key: string): Promise<void> {
    this.trip('delete', [{ store, key }])
    this.data[store].delete(key)
  }
  async keys(store: StoreName): Promise<string[]> {
    this.trip('keys', [{ store }])
    return [...this.data[store].keys()].sort()
  }
  async transaction(ops: TxOp[]): Promise<void> {
    this.trip('transaction', ops)
    for (const o of ops) {
      if (o.op === 'put') this.data[o.store].set(o.key, structuredClone(o.value))
      else this.data[o.store].delete(o.key)
    }
  }
}
