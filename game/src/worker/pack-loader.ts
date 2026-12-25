// loadPack (runtime-design §4.4, T1): the gzip runtime pack fetched, decompressed, fingerprinted, parsed, checked by
// checkRuntimePack and indexed, with a progress call at each stage. A pack that cannot be read or fails the check throws
// PackLoadError, which the host answers as a `pack` error.
import { checkRuntimePack, validateAlmanacClubs, type AlmanacClubs, type RuntimePack } from '@football-reborn/contract'
import { buildPackIndex, type PackIndex } from '@football-reborn/engine'

import type { PackStage } from './protocol.ts'
import { sha256 } from './sha256.ts'

export type PackProgress = (stage: PackStage, done: boolean) => void

export class PackLoadError extends Error {
  reason: 'unreadable' | 'invalid'
  problems: unknown[]
  constructor(reason: 'unreadable' | 'invalid', message: string, problems: unknown[] = []) {
    super(message)
    this.reason = reason
    this.problems = problems
  }
}

const isGzip = (bytes: ArrayBuffer) => { const b = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength)); return b[0] === 0x1f && b[1] === 0x8b }
const hex = (bytes: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')

/** Runs `step`, turning any failure into an `unreadable` PackLoadError that names the stage. */
async function stage<T>(name: PackStage, onProgress: PackProgress, step: () => Promise<T> | T): Promise<T> {
  onProgress(name, false)
  let value: T
  try {
    value = await step()
  } catch (e) {
    if (e instanceof PackLoadError) throw e
    throw new PackLoadError('unreadable', `${name}: ${(e as Error).message}`)
  }
  onProgress(name, true)
  return value
}

/** The runtime pack at `url` as the engine's index, its fingerprint the SHA-256 of the decompressed JSON. */
export async function loadPack(url: string, onProgress: PackProgress = () => {}): Promise<PackIndex> {
  const gzip = await stage('fetch', onProgress, async () => {
    const res = await fetch(url)
    if (!res.ok || !res.body) throw new PackLoadError('unreadable', `fetch: HTTP ${res.status}`)
    return res.arrayBuffer()
  })
  // A server that sends the .gz file with `Content-Encoding: gzip` (Vite's does) hands over the JSON already decompressed;
  // the gzip magic bytes tell the two apart.
  const json = await stage('decompress', onProgress, () => isGzip(gzip)
    ? new Response(new Blob([gzip]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : gzip)
  const { pack, fingerprint } = await stage('parse', onProgress, async () => {
    // `crypto.subtle` exists only in a secure context; plain http on another address than localhost is not one.
    const fingerprint = hex(globalThis.crypto?.subtle ? await crypto.subtle.digest('SHA-256', json) : sha256(json))
    const parsed: unknown = JSON.parse(new TextDecoder().decode(json))
    const problems = checkRuntimePack(parsed)
    if (problems.length) throw new PackLoadError('invalid', `the runtime pack fails its header check: ${problems[0].message}`, problems)
    return { pack: parsed as RuntimePack, fingerprint }
  })
  return stage('index', onProgress, () => buildPackIndex(pack, fingerprint))
}

/** packs/almanac/clubs.json at `url`, checked by validateAlmanacClubs: `unreadable` when it cannot be fetched or parsed, `invalid`
 *  when it fails. */
export async function loadClubs(url: string): Promise<AlmanacClubs> {
  let parsed: unknown
  try {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    parsed = await res.json()
  } catch (e) {
    throw new PackLoadError('unreadable', `clubs: ${(e as Error).message}`)
  }
  const errors = validateAlmanacClubs(parsed)
  if (errors.length) throw new PackLoadError('invalid', `clubs.json fails its check: ${errors[0].message}`, errors)
  return parsed as AlmanacClubs
}
