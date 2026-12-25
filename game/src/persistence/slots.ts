// One save per career (runtime-design §13.3, §13.4; T4). A career's pointer names its current snapshot and the one before; each
// save writes a new snapshot, reads it back and compares its length and SHA-256 with what it wrote, and only then moves the pointer
// in one transaction, so a save stopped at any step leaves the career loadable from the snapshot it had. The snapshot two saves
// back is pruned; a snapshot that no pointer names, left by a save stopped after writing it, is swept by the next save.
import type { AlmanacRecord } from '@football-reborn/engine'

import { decodeEnvelope, isSaveError, SAVE_CAPS, type OpenedSave, type SaveError, type SaveMeta } from './envelope.ts'
import { gzipText } from './gzip.ts'
import type { KeyValueStore } from './store.ts'
import { sha256 } from '../worker/sha256.ts'

/** `snapshots[key]`: a save's bytes, and their length and SHA-256 when written. */
export interface SnapshotRecord { careerId: string; bytes: Uint8Array; size: number; sha256: string }
/**
 * `careers[careerId]`: the career's current and previous snapshot keys, and what the start screen lists of the current one: its
 * envelope's meta and the fingerprint of the pack it was played on, and the record of its DNA bank, the world's `almanac`, so the
 * list opens no save. An old pointer has no `almanac`.
 */
export interface CareerPointer { current: string | null; previous: string | null; meta: SaveMeta; fingerprint: string; almanac?: AlmanacRecord | null }
/** What a save puts in its career's pointer beside the keys: the envelope's meta, `pack.fingerprint` and the world's `almanac`. */
export type ListEntry = Pick<CareerPointer, 'meta' | 'fingerprint' | 'almanac'>
/**
 * The careers the start screen lists, the last saved first. `almanac` the career's DNA bank, read from its save when its pointer
 * has none; undefined when no save of the career can be read.
 */
export interface CareerListView { careers: ({ careerId: string; almanac: AlmanacRecord | null | undefined } & Omit<ListEntry, 'almanac'>)[] }

export type SaveResult = { saved: true; key: string; pruned: boolean; size: number } | { saved: false; reason: string }

const hex = (bytes: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
async function digest(bytes: Uint8Array): Promise<string> {
  return hex(globalThis.crypto?.subtle ? await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>) : sha256(bytes))
}

async function next(store: KeyValueStore, counter: 'career' | 'snapshot'): Promise<number> {
  const n = await store.get('counters', counter)
  const value = typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : 1
  await store.put('counters', counter, value + 1)
  return value
}

/** A new career's id, `career-<n>`, never given before on this store. */
export const newCareerId = async (store: KeyValueStore): Promise<string> => `career-${await next(store, 'career')}`

const isPointer = (v: unknown): v is CareerPointer => typeof v === 'object' && v !== null && 'current' in v && 'previous' in v && 'meta' in v

/** The bytes of snapshot `key` when they are the length and SHA-256 its record gives, or why they are not. */
async function snapshotBytes(store: KeyValueStore, key: string): Promise<Uint8Array | SaveError> {
  const rec = await store.get('snapshots', key) as Partial<SnapshotRecord> | undefined
  if (!rec || typeof rec !== 'object') return { error: 'missing', detail: key }
  const { bytes, size } = rec
  if (!(bytes instanceof Uint8Array) || typeof size !== 'number' || typeof rec.sha256 !== 'string') return { error: 'garbled', detail: `${key}: no bytes` }
  if (bytes.length > SAVE_CAPS.compressed) return { error: 'oversized', detail: `${key}: ${bytes.length} bytes` }
  if (bytes.length < size) return { error: 'truncated', detail: `${key}: ${bytes.length} of ${size} bytes` }
  if (bytes.length !== size || await digest(bytes) !== rec.sha256) return { error: 'garbled', detail: `${key}: checksum` }
  return bytes
}

/** The save in snapshot `key`, checked against its record and then opened (§13.6's checks), or why it cannot be. */
export async function readSnapshot(store: KeyValueStore, key: string): Promise<OpenedSave | SaveError> {
  const bytes = await snapshotBytes(store, key)
  return bytes instanceof Uint8Array ? decodeEnvelope(bytes) : bytes
}

/**
 * Saves `bytes` (gzip of the envelope's JSON) as the career's current snapshot: 1. a new key, 2. the snapshot written with its
 * length and SHA-256, 3. read back and compared with them, 4. the pointer moved in one transaction, the old current becoming
 * previous and `entry` the list's, 5. the old previous deleted, then every orphan swept. A failure in 1–4 leaves the pointer as it
 * was; one in 5 leaves an orphan for the next save. The read-back does not open the save: the bytes are those the envelope gave,
 * and opening them is the codec's round trip (SAV-002, SAV-012), checked again by `load` with its fallback.
 */
export async function saveTo(store: KeyValueStore, careerId: string, bytes: Uint8Array, entry: ListEntry): Promise<SaveResult> {
  let key: string, old: CareerPointer | undefined
  try {
    const found = await store.get('careers', careerId)
    old = isPointer(found) ? found : undefined
    key = `snap-${await next(store, 'snapshot')}`
    await store.put('snapshots', key, { careerId, bytes, size: bytes.length, sha256: await digest(bytes) } satisfies SnapshotRecord)
    const back = await snapshotBytes(store, key)
    if (!(back instanceof Uint8Array)) return { saved: false, reason: `read back: ${back.error}${back.detail ? ` (${back.detail})` : ''}` }
    await store.transaction([{ op: 'put', store: 'careers', key: careerId, value: { current: key, previous: old?.current ?? null, ...entry } satisfies CareerPointer }])
  } catch (e) {
    return { saved: false, reason: (e as Error).message }
  }
  try {
    if (old?.previous) await store.delete('snapshots', old.previous)
    await sweepOrphans(store)
    return { saved: true, key, pruned: true, size: bytes.length }
  } catch {
    return { saved: true, key, pruned: false, size: bytes.length }
  }
}

/**
 * A save of the envelope's text (envelopeText's): gzipped a slice at a time with `pause` between slices, then the atomic write. The
 * host's saves and the bench's go through it.
 */
export async function writeSave(store: KeyValueStore, careerId: string, text: string, entry: ListEntry, pause: () => Promise<void>): Promise<SaveResult> {
  let bytes: Uint8Array
  try {
    bytes = await gzipText(text, pause)
  } catch (e) {
    return { saved: false, reason: `gzip: ${(e as Error).message}` }
  }
  return saveTo(store, careerId, bytes, entry)
}

/** The career's current save, or its previous one with `fellBack` when the current fails its checks (SAV-008). */
export async function load(store: KeyValueStore, careerId: string): Promise<{ save: OpenedSave; fellBack: boolean } | SaveError> {
  let pointer: unknown
  try {
    pointer = await store.get('careers', careerId)
    if (!isPointer(pointer)) return { error: 'missing', detail: careerId }
    const current = pointer.current ? await readSnapshot(store, pointer.current) : { error: 'missing' as const }
    if (!isSaveError(current)) return { save: current, fellBack: false }
    const previous = pointer.previous ? await readSnapshot(store, pointer.previous) : null
    if (previous && !isSaveError(previous)) return { save: previous, fellBack: true }
    return current
  } catch (e) {
    return { error: 'store', detail: (e as Error).message }
  }
}

/** The bytes of snapshot `key` when its record's checks pass and it opens (§13.6), or why it cannot be read. */
async function readableSnapshot(store: KeyValueStore, key: string): Promise<{ bytes: Uint8Array; save: OpenedSave } | SaveError> {
  const bytes = await snapshotBytes(store, key)
  if (!(bytes instanceof Uint8Array)) return bytes
  const save = await decodeEnvelope(bytes)
  return isSaveError(save) ? save : { bytes, save }
}

/**
 * the bytes of a career's current snapshot as stored when its record's checks pass and it opens, else the previous one's, else the
 * error the current one gave. Never writes to the store.
 */
export async function exportBytes(store: KeyValueStore, careerId: string): Promise<{ bytes: Uint8Array; save: OpenedSave } | SaveError> {
  try {
    const pointer = await store.get('careers', careerId)
    if (!isPointer(pointer)) return { error: 'missing', detail: careerId }
    const current = pointer.current ? await readableSnapshot(store, pointer.current) : { error: 'missing' as const }
    if (!isSaveError(current)) return current
    const previous = pointer.previous ? await readableSnapshot(store, pointer.previous) : null
    if (previous && !isSaveError(previous)) return previous
    return current
  } catch (e) {
    return { error: 'store', detail: (e as Error).message }
  }
}

/** Deletes the snapshots no career's pointer names; returns how many. */
export async function sweepOrphans(store: KeyValueStore): Promise<number> {
  const named = new Set<string>()
  for (const id of await store.keys('careers')) {
    const p = await store.get('careers', id)
    if (isPointer(p)) for (const k of [p.current, p.previous]) if (k) named.add(k)
  }
  let n = 0
  for (const key of await store.keys('snapshots')) {
    if (named.has(key)) continue
    await store.delete('snapshots', key)
    n++
  }
  return n
}

/** Deletes the career's pointer and its snapshots in one transaction; no other career's records. */
export async function deleteCareer(store: KeyValueStore, careerId: string): Promise<void> {
  const p = await store.get('careers', careerId)
  const snaps = isPointer(p) ? [p.current, p.previous].filter((k): k is string => k !== null) : []
  await store.transaction([{ op: 'delete', store: 'careers', key: careerId }, ...snaps.map((key) => ({ op: 'delete' as const, store: 'snapshots' as const, key }))])
}

/** Every saved career with its meta and its DNA bank, the last saved first; a pointer with no bank has its save read for it. */
export async function listCareers(store: KeyValueStore): Promise<CareerListView> {
  const careers: CareerListView['careers'] = []
  for (const careerId of await store.keys('careers')) {
    const p = await store.get('careers', careerId)
    if (!isPointer(p)) continue
    let almanac: AlmanacRecord | null | undefined = p.almanac
    if (!('almanac' in p)) {
      const r = await load(store, careerId)
      almanac = isSaveError(r) ? undefined : r.save.world.almanac ?? null
    }
    careers.push({ careerId, meta: p.meta, fingerprint: typeof p.fingerprint === 'string' ? p.fingerprint : '', almanac })
  }
  careers.sort((a, b) => b.meta.savedAt.localeCompare(a.meta.savedAt) || a.careerId.localeCompare(b.careerId))
  return { careers }
}
