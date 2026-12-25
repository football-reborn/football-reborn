// the match report's caches (the record read from the engine, the Summary's assists, the tabs' statistics and commentary) are keyed
// `${version}:${competition}:${fixture}` (useMatchRecord's recordKey). A key of an earlier career version is never asked again, so
// each cache holds one version's values: a value set under a later version drops the others, and one set under an earlier version
// is not kept. A long career so holds the records of one date, as the engine does, in place of one per match opened.

// every cache made, so the way back to Start empties them all: the next career's versions start again from its journal's length.
const caches = new Set<{ clear(): void }>()

export class VersionCache<T> {
  private version = -Infinity
  private readonly values = new Map<string, T>()

  constructor() { caches.add(this) }

  get size(): number { return this.values.size }
  get(key: string): T | undefined { return this.values.get(key) }
  has(key: string): boolean { return this.values.has(key) }

  set(key: string, value: T): void {
    const version = Number(key.slice(0, key.indexOf(':')))
    if (version < this.version) return
    if (version > this.version) { this.values.clear(); this.version = version }
    this.values.set(key, value)
  }

  /** No value and no version kept. */
  clear(): void { this.values.clear(); this.version = -Infinity }
}

/**
 * every cache emptied when a career is left. Kept, a lower version than the last career's last read was refused, so the next
 * career's reports stayed loading, and one at the same version and match read the last career's record.
 */
export function forgetVersionCaches(): void {
  for (const c of caches) c.clear()
}
