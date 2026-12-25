// Canonical JSON and the world hash function (§6.5): sorted keys, shortest round-trip numbers.
import { cyrb128 } from './rng.ts'

export function canonicalJson(value: unknown): string {
  if (value === null) return 'null'
  switch (typeof value) {
    case 'number':
      if (!Number.isFinite(value)) throw new TypeError(`no canonical form for ${value}`)
      return String(value)
    case 'string': return JSON.stringify(value)
    case 'boolean': return value ? 'true' : 'false'
    case 'object': {
      if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
      if (Object.getPrototypeOf(value) !== Object.prototype) throw new TypeError(`no canonical form for ${Object.prototype.toString.call(value)}`)
      const obj = value as Record<string, unknown>
      const keys = Object.keys(obj).sort()
      return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`
    }
    default: throw new TypeError(`no canonical form for ${typeof value}`)
  }
}

/** 32 hex characters; detects differences, not a security hash. */
export const hash128 = (s: string): string => cyrb128(s).map((h) => h.toString(16).padStart(8, '0')).join('')
