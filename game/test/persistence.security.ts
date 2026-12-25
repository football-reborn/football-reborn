// T2 and T4 (THREATS.md) at the store, run through the security flow (scripts/security.ts). T2: a stored save that is
// oversized, garbled, truncated, a decompression bomb, of another format, of a later version or with an invalid world is
// refused with its reason, and the other career on the store loads as it was. T4: a save stopped after the new snapshot is
// written, during the pointer's move or during pruning leaves the career loadable from the snapshot it had.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { test } from 'node:test'

import { worldHash } from '@football-reborn/engine'

import { CURRENT_SAVE_VERSION, decodeEnvelope, envelopeOf, isSaveError, SAVE_CAPS, type SaveErrorReason } from '../src/persistence/envelope.ts'
import { gzip } from '../src/persistence/gzip.ts'
import { MemoryStore, type Fault } from '../src/persistence/memory-store.ts'
import { load, newCareerId, saveTo, type CareerPointer, type SnapshotRecord } from '../src/persistence/slots.ts'
import { entryOf, metaOf, refusedImportFile, sav002Save, saveOf, startOf } from './persistence-rows.ts'

const sha = (b: Uint8Array) => crypto.createHash('sha256').update(b).digest('hex')
const gz = async (v: unknown) => gzip(new TextEncoder().encode(typeof v === 'string' ? v : JSON.stringify(v)))

/** A store with a good career and a career whose only snapshot holds `bytes` (its record `size` long). */
async function storeWith(bytes: Uint8Array, size = bytes.length) {
  const { session, bytes: good } = await sav002Save()
  const store = new MemoryStore(), other = await newCareerId(store), hostile = await newCareerId(store)
  const meta = metaOf(session)
  const saved = await saveTo(store, other, good, entryOf(session, meta))
  assert.ok(saved.saved)
  store.data.snapshots.set('snap-hostile', { careerId: hostile, bytes, size, sha256: sha(bytes) } satisfies SnapshotRecord)
  store.data.careers.set(hostile, { current: 'snap-hostile', previous: null, ...entryOf(session, meta) } satisfies CareerPointer)
  return { store, other, hostile, good, hash: worldHash(session.world) }
}

async function refused(bytes: Uint8Array, reason: SaveErrorReason, size?: number): Promise<void> {
  const { store, other, hostile, good, hash } = await storeWith(bytes, size)
  const r = await load(store, hostile)
  assert.ok(isSaveError(r), 'the hostile save loaded')
  assert.equal(r.error, reason)
  assert.ok(r.detail, 'a refusal names what it found')
  const ok = await load(store, other)
  assert.ok(!isSaveError(ok) && !ok.fellBack)
  assert.equal(worldHash(ok.save.world), hash)
  const p = store.data.careers.get(other) as CareerPointer
  assert.deepEqual((store.data.snapshots.get(p.current!) as SnapshotRecord).bytes, good)
}

const envelope = async () => { const { session } = await sav002Save(); return envelopeOf(session, metaOf(session), startOf('sav-002')) }

test('T2: an oversized stored save is refused as oversized and the other career still loads', async () => {
  await refused(new Uint8Array(SAVE_CAPS.compressed + 1), 'oversized')
})

test('T2: a garbled stored save is refused as garbled and the other career still loads', async () => {
  const { bytes } = await sav002Save()
  const flipped = bytes.slice()
  flipped[flipped.length >> 1] ^= 0xff
  const { store, hostile } = await storeWith(bytes)
  ;(store.data.snapshots.get('snap-hostile') as SnapshotRecord).bytes = flipped   // the checksum of the bytes written
  const r = await load(store, hostile)
  assert.ok(isSaveError(r) && r.error === 'garbled')
  await refused(crypto.randomBytes(4096), 'garbled')   // not gzip
  await refused(await gz('{"format": "football-reborn-save", '), 'garbled')   // gzip of what is not JSON
  const r2 = await decodeEnvelope(flipped)
  assert.ok(isSaveError(r2) && r2.error === 'garbled')
})

test('T2: a truncated stored save is refused as truncated and the other career still loads', async () => {
  const { bytes } = await sav002Save()
  const cut = bytes.slice(0, bytes.length - 100)
  await refused(cut, 'truncated', bytes.length)
  const r = await decodeEnvelope(cut)   // with no record to compare with, the gzip stream ends early
  assert.ok(isSaveError(r) && r.error === 'garbled')
})

test('T2: a decompression bomb is refused as too-large after the cap and the other career still loads', async () => {
  const bomb = await gzip(new Uint8Array(SAVE_CAPS.decompressed + 1024))
  assert.ok(bomb.length < SAVE_CAPS.compressed, 'the bomb passes the size cap')
  await refused(bomb, 'too-large')
})

test('T2: a save of another format is refused as format and the other career still loads', async () => {
  await refused(await gz({ format: 'another-game', saveVersion: 1 }), 'format')
  await refused(await gz([1, 2, 3]), 'format')
  const { career: _, ...noCareer } = await envelope()
  await refused(await gz(noCareer), 'format')
  // a size off WM-248's, and a generated part with no size
  const e = await envelope()
  await refused(await gz({ ...e, career: { ...e.career, size: { areas: [2, 0], secunda: false } } }), 'format')
  const part = { seed: 'g42b', people: [], players: [], coaches: [], clubs: [], fictionalClubs: [], legends: {} }
  await refused(await gz({ ...e, career: { ...e.career, generated: part } }), 'format')
  await refused(await gz({ ...e, career: { ...e.career, size: { areas: [0, 2], secunda: false }, generated: { ...part, legends: { 7: ['x'] } } } }), 'format')
})

test('T2: a save of a later version is refused as future-version and the other career still loads', async () => {
  await refused(await gz({ ...(await envelope()), saveVersion: CURRENT_SAVE_VERSION + 1 }), 'future-version')
})

test('T2: a save with an invalid world is refused as invalid-world with its codes and the other career still loads', async () => {
  const e = JSON.parse(JSON.stringify(await envelope()))
  const clone = Object.values(e.world.clones)[0] as { condition: number }
  clone.condition = 101
  await refused(await gz(e), 'invalid-world')
  const r = await decodeEnvelope(await gz(e))
  assert.ok(isSaveError(r) && r.worldErrors?.some((x) => x.code === 'range'))
})

/** A career saved twice (current `second`, previous `first`), then a third save run with `fault` planted. */
async function interrupted(fault: Fault) {
  const { session } = await sav002Save()
  const store = new MemoryStore(), id = await newCareerId(store)
  const first = await saveOf()
  await saveTo(store, id, first.bytes, first.entry)
  const { bytes, meta: second, entry } = await saveOf()
  await saveTo(store, id, bytes, entry)
  const before = structuredClone(store.data.careers.get(id)) as CareerPointer
  store.failOn(fault)
  const third = await saveOf()
  const r = await saveTo(store, id, third.bytes, third.entry)
  return { store, id, before, second, r, hash: worldHash(session.world) }
}

async function loadsAsBefore(store: MemoryStore, id: string, meta: unknown, hash: string) {
  const r = await load(store, id)
  assert.ok(!isSaveError(r) && !r.fellBack)
  assert.deepEqual(r.save.envelope.meta, meta)
  assert.equal(worldHash(r.save.world), hash)
}

test('T4: a write that fails after the new key is taken leaves the pointer and the previous snapshot as they were', async () => {
  for (const fault of [{ op: 'put', store: 'snapshots' }, { op: 'get', store: 'snapshots' }] satisfies Fault[]) {
    const { store, id, before, second, r, hash } = await interrupted(fault)
    assert.equal(r.saved, false, fault.op)
    assert.deepEqual(store.data.careers.get(id), before)
    await loadsAsBefore(store, id, second, hash)
  }
})

test('T4: a fault during the pointer swap leaves the pointer as it was, and the next save sweeps the orphan', async () => {
  const { store, id, before, second, r, hash } = await interrupted({ op: 'transaction', store: 'careers' })
  assert.equal(r.saved, false)
  assert.deepEqual(store.data.careers.get(id), before)
  assert.equal(store.data.snapshots.size, 3, 'the snapshot written is left without a pointer')
  await loadsAsBefore(store, id, second, hash)
  const n = await saveOf()
  const next = await saveTo(store, id, n.bytes, n.entry)
  assert.ok(next.saved && next.pruned)
  assert.deepEqual([...store.data.snapshots.keys()].sort(), [next.key, before.current].sort())
})

test('T4: a fault during pruning keeps the new save and the previous one loadable, and the next save prunes', async () => {
  const { store, id, before, r, hash } = await interrupted({ op: 'delete', store: 'snapshots' })
  assert.ok(r.saved && !r.pruned)
  const p = store.data.careers.get(id) as CareerPointer
  assert.deepEqual([p.current, p.previous], [r.key, before.current])
  assert.ok(!isSaveError(await load(store, id)))
  assert.ok(store.data.snapshots.has(before.current!), 'the previous snapshot is still there')
  const n = await saveOf()
  const next = await saveTo(store, id, n.bytes, n.entry)
  assert.ok(next.saved && next.pruned)
  assert.equal(store.data.snapshots.size, 2)
  const r2 = await load(store, id)
  assert.ok(!isSaveError(r2) && worldHash(r2.save.world) === hash)
})


// T2 on an imported file, through the host's check-import and import-career. Each file is refused with its reason, a good file
// staged before it is cleared, the store's whole content is unchanged and the existing career still loads.
test('T2: an oversized import file is refused as oversized, nothing is staged and the store is unchanged', async () => {
  await refusedImportFile(new Uint8Array(SAVE_CAPS.compressed + 1), 'oversized')
})

test('T2: a garbled import file is refused as garbled, nothing is staged and the store is unchanged', async () => {
  await refusedImportFile(crypto.randomBytes(4096), 'garbled')
  await refusedImportFile(await gz('{"format": "football-reborn-save", '), 'garbled')
})

test('T2: a truncated import file is refused as garbled, nothing is staged and the store is unchanged', async () => {
  const { bytes } = await sav002Save()
  await refusedImportFile(bytes.slice(0, bytes.length - 100), 'garbled')
})

test('T2: a decompression bomb import file is refused as too-large, nothing is staged and the store is unchanged', async () => {
  const bomb = await gzip(new Uint8Array(SAVE_CAPS.decompressed + 1024))
  assert.ok(bomb.length < SAVE_CAPS.compressed, 'the bomb passes the size cap')
  await refusedImportFile(bomb, 'too-large')
})

test('T2: an import file of another format is refused as format, nothing is staged and the store is unchanged', async () => {
  await refusedImportFile(await gz({ format: 'another-game', saveVersion: 1 }), 'format')
  await refusedImportFile(await gz([1, 2, 3]), 'format')
})

test('T2: an import file of a later version is refused as future-version, nothing is staged and the store is unchanged', async () => {
  await refusedImportFile(await gz({ ...(await envelope()), saveVersion: CURRENT_SAVE_VERSION + 1 }), 'future-version')
})

test('T2: an import file with an invalid world is refused as invalid-world, nothing is staged and the store is unchanged', async () => {
  const e = JSON.parse(JSON.stringify(await envelope()))
  const clone = Object.values(e.world.clones)[0] as { condition: number }
  clone.condition = 101
  await refusedImportFile(await gz(e), 'invalid-world')
})

test('T2: an import file whose meta disagrees with its world is refused as format, nothing is staged and the store is unchanged', async () => {
  const e = await envelope()
  const g = async (meta: Record<string, unknown>) => gz({ ...e, meta: { ...e.meta, ...meta } })
  await refusedImportFile(await g({ season: e.meta.season + 1 }), 'format')
  await refusedImportFile(await g({ phase: 'season-end' }), 'format')
  await refusedImportFile(await g({ clubId: (e.meta.clubId ?? 0) + 1 }), 'format')
  await refusedImportFile(await g({ clubName: 'A'.repeat(81) }), 'format')
  const coach = e.meta.coach ?? { firstName: 'Ana', dnaCode: 'ABC', generation: 1 }
  await refusedImportFile(await g({ coach: { ...coach, firstName: 'A'.repeat(41) } }), 'format')
  await refusedImportFile(await g({ coach: { ...coach, dnaCode: 'A'.repeat(41) } }), 'format')
  await refusedImportFile(await g({ savedAt: 'not-a-date' }), 'format')
})
