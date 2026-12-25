import type { BankStore } from '../src/persistence/bank-store.ts'

/** A bank store in memory. */
export function memoryBankStore(): BankStore & { builds: Map<string, Uint8Array> } {
  const builds = new Map<string, Uint8Array>()
  return {
    builds,
    get: async (key) => builds.get(key) ?? null,
    put: async (key, gz) => { builds.set(key, gz) },
    delete: async (key) => { builds.delete(key) },
    keys: async () => [...builds.keys()],
  }
}
