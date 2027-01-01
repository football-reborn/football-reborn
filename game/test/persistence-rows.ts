// rows on the save envelope and the store (SAV-002…SAV-005, SAV-007…SAV-012; runtime-design §13), on the synthetic 20-club fixture
// of codec-rows.ts and the fault-injecting memory store, and SAV-015 on the binding to the career's almanac (§13.7). Run by
// persistence.test.ts and specs/adapters/save.ts.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'

import {
  WM99, applyCommand, boardOf, buildDerived, buildPackIndex, createCareer, decodeWorld, delegatedParts, divisionOf, draftScore, expectedPoints, fixtureList,
  listingRefusal, openNegotiation, openSession, pendingDecisions, revenueK, runQuery, standings, ticketForm, wageRoomK, worldHash, type AlmanacRecord,
  type ClubId, type Command, type DnaId, type IssueRecord, type LineupView, type NewsItem, type Session, type Tactics, type World, type WorldJson,
} from '@football-reborn/engine'
import { starMidpoint } from '@football-reborn/contract'

import { checkBinding, replaySave } from '../src/persistence/binding.ts'
import {
  CURRENT_SAVE_VERSION, decodeEnvelope, encodeEnvelope, envelopeOf, isSaveError, SAVE_CAPS, saveMeta,
  type CareerStart, type OpenedSave, type SaveErrorReason, type SaveMeta,
} from '../src/persistence/envelope.ts'
import { base64Of, gzip } from '../src/persistence/gzip.ts'
import { MemoryStore } from '../src/persistence/memory-store.ts'
import { MIGRATIONS, migrateToCurrent, type Migration } from '../src/persistence/migrations/index.ts'
import { deleteCareer, listCareers, load, newCareerId, saveTo, sweepOrphans, type CareerPointer, type ListEntry, type SnapshotRecord } from '../src/persistence/slots.ts'
import type { Response, ResumedView } from '../src/worker/protocol.ts'
import { managersOf } from '../../packages/engine/src/coach.ts'
import { at, career, codes, jsonOf, pack, step } from '../../packages/engine/test/codec-rows.ts'
import { OFFICIAL } from '../../packages/engine/test/generate-packs.ts'
import { MOVE_KINDS, moveOf } from '../../packages/engine/test/season-news-rows.ts'
import { syntheticRuntimePack, testCoach } from '../../packages/engine/test/synthetic-pack.ts'
import { playCareer } from '../../packages/engine/harness/long.ts'
import { FIXTURE_PIN, FIXTURE_RECORD, fixtureHost, offlineAlmanacs, resultOf, syntheticPack } from './fixture.ts'

/** The start of codec-rows.ts's careers on `seed`. */
export const startOf = (seed: string): CareerStart => ({ seed, userClubId: pack.league.clubIds[0], coach: testCoach(pack) })
let clock = 0
/** A meta with a savedAt one second after the last one. */
export const metaOf = (s: Session): SaveMeta => saveMeta(s, new Date(Date.UTC(2026, 11, 10) + 1000 * ++clock).toISOString())

export async function opened(bytes: Uint8Array): Promise<OpenedSave> {
  const o = await decodeEnvelope(bytes)
  assert.ok(!isSaveError(o), isSaveError(o) ? `${o.error}: ${o.detail}` : '')
  return o
}

let saved: { session: Session; bytes: Uint8Array } | undefined
/** What saveTo puts in the pointer beside the keys for a save of `s` with `meta`. */
export const entryOf = (s: Session, meta: SaveMeta): ListEntry => ({ meta, fingerprint: s.pack.fingerprint })
/** SAV-002's career saved with a meta of its own, so each save of a test is told apart by its meta. */
export async function saveOf(): Promise<{ bytes: Uint8Array; meta: SaveMeta; entry: ListEntry }> {
  const { session } = await sav002Save(), meta = metaOf(session)
  return { bytes: await encodeEnvelope(session, meta, startOf('sav-002')), meta, entry: entryOf(session, meta) }
}
/** SAV-002's career after matchday 10 of season 1 and its save. */
export async function sav002Save(): Promise<{ session: Session; bytes: Uint8Array }> {
  if (saved) return saved
  const session = career('sav-002', at(1, 'matchday', 11))
  return (saved = { session, bytes: await encodeEnvelope(session, metaOf(session), startOf('sav-002')) })
}

export async function sav002(): Promise<void> {
  const { bytes } = await sav002Save()
  const s = career('sav-002', at(1, 'matchday', 11))   // its own copy: play-matchday below must not move the cached one
  const o = await opened(bytes), back = openSession(pack, o.world, o.envelope.journal)
  if (s.boardKeepsUser) back.boardKeepsUser = true   // the test careers' boards never sack the user, which a save does not hold; on this seed the board would at matchday 11
  assert.equal(worldHash(back.world), worldHash(s.world))
  assert.deepEqual(back.journal, s.journal)
  assert.equal(back.version, s.version)
  for (const x of [s, back]) assert.ok(runQuery(x, { type: 'career' }))
  for (const x of [s, back]) assert.ok(applyCommand(x, { type: 'play-matchday' }).ok)
  assert.equal(worldHash(back.world), worldHash(s.world), 'the same matchday on both')
}

const CACHE_KEYS = ['derived', 'current', 'slotValues', 'phases', 'proficiency', 'scores']
export async function sav003(): Promise<void> {
  const { session, bytes } = await sav002Save()
  const keys = new Set<string>()
  const walk = (v: unknown): void => {
    assert.ok(!ArrayBuffer.isView(v), 'a typed array in the envelope')
    if (Array.isArray(v)) v.forEach(walk)
    else if (typeof v === 'object' && v !== null) for (const [k, x] of Object.entries(v)) { keys.add(k); walk(x) }
  }
  walk(envelopeOf(session, metaOf(session), startOf('sav-002')))
  for (const k of CACHE_KEYS) assert.ok(!keys.has(k), `the envelope holds ${k}`)
  const o = await opened(bytes), d = buildDerived(o.world), { scores, ...rest } = session.derived
  assert.deepEqual({ ...d, scores: undefined }, { ...rest, scores: undefined })
  for (const [id, score] of scores) assert.equal(draftScore(o.world, d, id), score, `draft score of clone ${id}`)   // a lazy cache
}

export function sav004(): void {
  const log: string[] = []
  const step = (from: number): Migration => ({ from, to: from + 1, migrate: (e) => { log.push(`${from}→${from + 1}`); return { ...(e as object), [`v${from + 1}`]: true } } })
  const out = migrateToCurrent({ saveVersion: 1 }, [step(2), step(1)], 3)
  assert.ok('envelope' in out)
  assert.deepEqual(log, ['1→2', '2→3'])
  assert.deepEqual(out.envelope, { saveVersion: 3, v2: true, v3: true })
  assert.deepEqual(migrateToCurrent({ saveVersion: 1 }, [step(1), step(3)], 4), { error: 'gap' })
}

export async function sav005(): Promise<void> {
  const { session } = await sav002Save()
  const e = { ...envelopeOf(session, metaOf(session), startOf('sav-002')), saveVersion: CURRENT_SAVE_VERSION + 1 }
  const r = await decodeEnvelope(await gzip(new TextEncoder().encode(JSON.stringify(e))))
  assert.ok(isSaveError(r))
  assert.equal(`save/${r.error}`, 'save/future-version')
}

const pointerOf = (store: MemoryStore, id: string) => store.data.careers.get(id) as CareerPointer

export async function sav007(): Promise<void> {
  const store = new MemoryStore(), id = await newCareerId(store), keys: string[] = []
  for (let i = 0; i < 3; i++) {
    const { bytes, meta, entry } = await saveOf()
    const r = await saveTo(store, id, bytes, entry)
    assert.ok(r.saved && r.pruned)
    keys.push(r.key)
    const p = pointerOf(store, id)
    assert.deepEqual([p.current, p.previous, p.meta], [keys[i], keys[i - 1] ?? null, meta])
    assert.deepEqual([...store.data.snapshots.keys()].sort(), keys.slice(-2).sort())
  }
  store.data.snapshots.set('snap-orphan', { ...(store.data.snapshots.get(keys[2]) as SnapshotRecord) })
  assert.equal(await sweepOrphans(store), 1)
  assert.deepEqual([...store.data.snapshots.keys()].sort(), keys.slice(-2).sort())
}

export async function sav008(): Promise<void> {
  const store = new MemoryStore(), id = await newCareerId(store), first = await saveOf()
  await saveTo(store, id, first.bytes, first.entry)
  const second = await saveOf()
  await saveTo(store, id, second.bytes, second.entry)
  const rec = store.data.snapshots.get(pointerOf(store, id).current!) as SnapshotRecord
  rec.bytes[rec.bytes.length >> 1] ^= 0xff
  const r = await load(store, id)
  assert.ok(!isSaveError(r))
  assert.equal(r.fellBack, true)
  assert.deepEqual(r.save.envelope.meta, first.meta)
}

export async function sav009(): Promise<void> {
  const store = new MemoryStore(), ids: string[] = [], saves: Awaited<ReturnType<typeof saveOf>>[] = []
  for (let i = 0; i < 3; i++) {
    ids.push(await newCareerId(store))
    saves.push(await saveOf())
    await saveTo(store, ids[i], saves[i].bytes, saves[i].entry)
  }
  await deleteCareer(store, ids[1])
  assert.equal(store.data.careers.has(ids[1]), false)
  assert.ok([...store.data.snapshots.values()].every((s) => (s as SnapshotRecord).careerId !== ids[1]))
  // pointers written without the bank's record have it read from their save, none for a career started on no almanac
  assert.deepEqual((await listCareers(store)).careers, [{ careerId: ids[2], ...saves[2].entry, almanac: null }, { careerId: ids[0], ...saves[0].entry, almanac: null }])
  for (const i of [0, 2]) {
    const r = await load(store, ids[i])
    assert.ok(!isSaveError(r) && !r.fellBack)
    assert.deepEqual(r.save.envelope.meta, saves[i].meta)
    assert.deepEqual((store.data.snapshots.get(pointerOf(store, ids[i]).current!) as SnapshotRecord).bytes, saves[i].bytes)
  }
}

export async function sav010(): Promise<void> {
  const { bytes } = await sav002Save()
  const o = await opened(bytes)
  const replayed = replaySave(o, pack)
  assert.ok(!isSaveError(replayed))
  assert.equal(worldHash(replayed.world), worldHash(o.world))
  const other = replaySave(o, buildPackIndex(pack.pack, 'another-fingerprint'))
  assert.ok(isSaveError(other))
  assert.equal(`save/${other.error}`, 'save/fingerprint')
}

export async function sav011(): Promise<void> {
  const { session, bytes } = await sav002Save()
  const w = session.world, clone = Object.values(w.clones).find((c) => c.clubId !== null && c.clubId !== w.userClubId)!
  const club = Object.keys(w.clubs).map(Number).find((k) => k !== w.userClubId && k !== clone.clubId)!
  const runtime = syntheticRuntimePack()
  const drift = buildPackIndex({
    ...runtime, players: runtime.players.filter((p) => p.person !== clone.dnaId), fictionalClubs: runtime.fictionalClubs.filter((c) => c.id !== club),
  }, 'drift')
  const o = await opened(bytes)
  const s = openSession(drift, o.world, o.envelope.journal)
  assert.ok(runQuery(s, { type: 'career' }))
  assert.deepEqual(checkBinding(o, drift), { fingerprintChanged: true, missingDna: 1, missingClubs: 1, cooldownMissing: 0, almanac: null })
  const kept = s.world.clones[clone.id]
  assert.deepEqual([kept.name, Array.from(kept.potential), kept.seasonStats, kept.careerStats], [clone.name, Array.from(clone.potential), clone.seasonStats, clone.careerStats])
  assert.deepEqual(checkBinding(o, pack), { fingerprintChanged: false, missingDna: 0, missingClubs: 0, cooldownMissing: 0, almanac: null })
}

/** SAV-012: a 30-season harness career's save, its size and the time encodeEnvelope takes; the size is judged against the caps. */
export async function sav012(seed = 'sav-012', seasons = 30): Promise<{ bytes: number; ms: number }> {
  let session: Session | null = null
  playCareer(pack, seed, seasons, 1, (s) => { session = s })
  const s = session as Session | null
  assert.ok(s)
  const t = performance.now()
  const bytes = await encodeEnvelope(s, metaOf(s), { seed, userClubId: s.world.userClubId ?? 0, coach: s.world.userManager?.coachId ?? 0 })
  const ms = performance.now() - t
  assert.ok(bytes.length <= SAVE_CAPS.compressed, `${bytes.length} bytes`)
  assert.equal(worldHash((await opened(bytes)).world), worldHash(s.world))
  return { bytes: bytes.length, ms }
}

/** SAV-015's invented almanac: a repository, the commit it was read at, its build's fingerprint, a release and a description. */
export const SAV015_RECORD: AlmanacRecord = {
  name: 'Invented Almanac', repo: 'invented-org/invented-almanac', commit: 'e'.repeat(40), fingerprint: `sha256:${'d'.repeat(64)}`,
  version: 'v2.0', description: 'An almanac invented for SAV-015.',
}

/** SAV-015 (runtime-design §13.7): a save is bound to the almanac its career plays on. */
export async function sav015(): Promise<void> {
  // a career on the invented almanac, its pack carrying the almanac's fingerprint as the host gives it
  const on = buildPackIndex(syntheticRuntimePack(), SAV015_RECORD.fingerprint)
  const s = createCareer(on, { seed: 'sav-015', userClubId: on.league.clubIds[0], coach: testCoach(on), almanac: SAV015_RECORD })
  assert.ok(!('error' in s))
  const o = await opened(await encodeEnvelope(s, metaOf(s), startOf('sav-015')))
  assert.deepEqual(o.world.almanac, SAV015_RECORD, 'the record survives the save')

  // the validator: each broken record refused with shape at its field; the local almanac's record has no repository and no commit
  const broken: [string, Record<string, unknown>][] = [
    ['commit', { commit: null }], ['commit', { commit: 'main' }], ['fingerprint', { fingerprint: 'd'.repeat(64) }], ['version', { version: 2 }],
    ['extra', { extra: 1 }],
  ]
  for (const [field, change] of broken) {
    const json = jsonOf(s.world) as unknown as { almanac: Record<string, unknown> }
    json.almanac = { ...SAV015_RECORD, ...change }
    const d = decodeWorld(json)
    assert.ok('errors' in d, `${field}: accepted`)
    assert.deepEqual(d.errors.map((e) => [e.code, e.path]), [['shape', `world.almanac.${field}`]], field)
  }
  const priv = jsonOf(s.world)
  priv.almanac = { ...SAV015_RECORD, repo: null, commit: null, version: null }
  assert.ok('world' in decodeWorld(priv), 'the local almanac\'s record loads')

  // the envelope: a world that names another almanac than its pack, as an early resume wrote it, opens with the world's record
  const env = envelopeOf(s, metaOf(s), startOf('sav-015'))
  const elsewhere = { ...SAV015_RECORD, fingerprint: `sha256:${'f'.repeat(64)}` }
  const other = { ...env, world: { ...env.world, almanac: elsewhere } }
  const kept = await decodeEnvelope(await gzip(new TextEncoder().encode(JSON.stringify(other))))
  assert.ok(!isSaveError(kept))
  assert.deepEqual(kept.world.almanac, elsewhere)

  // checkBinding names the save's almanac on another almanac's pack, and none on its own
  assert.deepEqual(checkBinding(o, on), { fingerprintChanged: false, missingDna: 0, missingClubs: 0, cooldownMissing: 0, almanac: null })
  assert.deepEqual(checkBinding(o, pack), { fingerprintChanged: true, missingDna: 0, missingClubs: 0, cooldownMissing: 0, almanac: SAV015_RECORD })

  // the host: the official pack carries its almanac's fingerprint; a career saved on it and resumed on a build whose official
  // almanac moved opens on the official almanac the game ships, its world's record moved to it
  const store = new MemoryStore()
  const h = fixtureHost({ store, beforeLookAhead: () => new Promise<void>(() => {}) })
  resultOf(await h.session({ type: 'new-career', clubId: syntheticPack().league.clubIds[4], seed: 'sav-015', coachId: testCoach(syntheticPack()) }))
  assert.equal(h.host.session()!.pack.fingerprint, FIXTURE_RECORD.fingerprint)
  assert.deepEqual(h.host.session()!.world.almanac, FIXTURE_RECORD)
  assert.equal(resultOf<{ saved: boolean }>(await h.session({ type: 'save' })).saved, true)
  const [careerId] = [...store.data.careers.keys()] as string[]
  const moved = { ...FIXTURE_PIN, commit: 'f'.repeat(40), fingerprint: `sha256:${'c'.repeat(64)}` }
  const later = fixtureHost({ store, almanacs: { ...offlineAlmanacs(), official: async () => moved } })
  const r = resultOf<{ resumed: ResumedView }>(await later.session({ type: 'resume-career', careerId }))
  const { start: _start, ...resumed } = r.resumed
  const now = { name: moved.name, repo: moved.repo, commit: moved.commit, fingerprint: moved.fingerprint, version: moved.version, description: moved.description }
  assert.deepEqual(resumed, { careerId, fellBack: false, almanac: now, bank: { kind: 'official', name: moved.name, version: moved.version ?? null } })
  assert.deepEqual([later.host.session()!.pack.fingerprint, later.host.session()!.world.almanac], [moved.fingerprint, now])
  const same = resultOf<{ resumed: ResumedView }>(await fixtureHost({ store }).session({ type: 'resume-career', careerId }))
  assert.deepEqual([same.resumed.almanac, same.resumed.bank], [FIXTURE_RECORD, { kind: 'official', name: FIXTURE_PIN.name, version: FIXTURE_PIN.version ?? null }])
}

/**
 * SAV-016 ("The engine stopped." on his resume): a career opened on an official build that lacks the legends of its coach clones
 * and the fictional club of one of its clubs, as when the pin moves to such a build (§13.7). Home's newspaper, the squad, the
 * lineup, the talks, the contracts, the clubs and Next decision answer with no fault: a coach clone whose legend is gone manages as
 * a coach without data (develop and motivate 0, no style), and a club whose fictional club is gone is named by its id.
 */
export async function sav016(): Promise<void> {
  const store = new MemoryStore()
  const full = syntheticPack(), userClub = full.league.clubIds[4]
  const h = fixtureHost({ store, beforeLookAhead: () => new Promise<void>(() => {}) })
  resultOf(await h.session({ type: 'new-career', clubId: userClub, seed: 'sav-016', coachId: testCoach(full) }))
  resultOf(await h.command({ type: 'auto-complete-draft' }))
  assert.equal(resultOf<{ saved: boolean }>(await h.session({ type: 'save' })).saved, true)
  const [careerId] = [...store.data.careers.keys()] as string[]
  const world = h.host.session()!.world
  const benches = Object.values(world.coaches ?? {}).filter((c) => c.clubId !== null && c.clubId !== world.userClubId)
  assert.ok(benches.length > 0, 'AI clubs have coach clones')
  // the moved pin's build: the coach profiles of every coach clone on a bench gone, and the fictional club of one AI club
  const gone = new Set<number>(benches.map((c) => c.dnaId))
  const lost = full.league.clubIds.find((k) => k !== userClub)!
  const runtime = structuredClone(syntheticRuntimePack())
  runtime.coaches = runtime.coaches.filter((c) => !gone.has(c.person))
  runtime.fictionalClubs = runtime.fictionalClubs.filter((f) => f.id !== lost)
  const lacking = buildPackIndex(runtime, 'synthetic')
  const moved = { ...FIXTURE_PIN, commit: 'e'.repeat(40), fingerprint: `sha256:${'e'.repeat(64)}` }
  const later = fixtureHost({ store, loadPack: async () => lacking, almanacs: { ...offlineAlmanacs(), official: async () => moved } })
  resultOf(await later.session({ type: 'resume-career', careerId: careerId! }))
  for (const q of [{ type: 'newspaper' }, { type: 'squad', clubId: userClub }, { type: 'lineup' }, { type: 'negotiations' }, { type: 'contracts' }, { type: 'clubs' }]) {
    const r = await later.query(q)
    assert.ok(r.ok, `${q.type}: ${r.ok ? '' : JSON.stringify(r.error)}`)
  }
  const clubs = resultOf<{ clubs: { clubId: number; name: string }[] }>(await later.query({ type: 'clubs' })).clubs
  assert.equal(clubs.find((c) => c.clubId === lost)?.name, `Club #${lost}`)
  const s = later.host.session()!
  const terms = managersOf(s.world, s.pack)(benches[0]!.clubId!)
  assert.deepEqual(terms && [terms.develop, terms.motivate, terms.style, terms.discipline, terms.reading], [0, 0, null, 0, 0])
  resultOf(await later.session({ type: 'simulate-to', target: 'next-decision' }))
  assert.deepEqual(later.pushes.filter((p) => p.push === 'fault'), [], 'no engine fault')
}

/**
 * SAV-017: a save of saveVersion 1 (made at 7728eba2 by encodeEnvelope on codec-rows.ts's career on seed sav-016 at summer-window
 * day 3 of season 3, startOf('sav-016'), savedAt 2026-12-11T00:00:00.000Z), opens with the news of seasons 1 and 2 turned into the
 * transfers, the issues of season 3 still naming their items, and the career goes on.
 */
export const SAV016_FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/save-v1-season3.gz')
export async function sav017(): Promise<void> {
  const bytes = new Uint8Array(fs.readFileSync(SAV016_FIXTURE))
  const old = JSON.parse(gunzipSync(bytes).toString('utf8')) as { saveVersion: number; world: WorldJson }
  const w = old.world, news = w.news ?? [], r = news.filter((n) => n.season < w.season).length
  assert.equal(old.saveVersion, 1)
  assert.ok(news.some((n) => n.season === 1) && news.some((n) => n.season === 2) && r < news.length, 'the fixture holds news of seasons 1, 2 and 3')
  const o = await opened(bytes)
  assert.equal(o.envelope.saveVersion, CURRENT_SAVE_VERSION)
  assert.deepEqual(o.world.news, news.slice(r), 'the news are season 3\'s')
  assert.deepEqual(o.world.transfers, news.slice(0, r).filter((n) => MOVE_KINDS.has(n.kind)).map(moveOf), 'the moves of seasons 1 and 2, oldest first')
  // the issues of season 3 as saved, each transfer item moved back by the items that left
  const back = (i: NewsItem): NewsItem => (i.kind === 'transfer' ? { ...i, index: i.index - r } : i)
  const issues = (w.press?.issues ?? []).filter((x) => x.key.season === w.season)
    .map((x): IssueRecord => ({ ...x, lead: x.lead ? back(x.lead) : null, sections: x.sections.map((sec) => ({ ...sec, items: sec.items.map(back) })) }))
  assert.ok(issues.some((x) => x.sections.some((sec) => sec.items.some((i) => i.kind === 'transfer'))), 'an issue of season 3 with transfer items')
  assert.deepEqual(o.world.press?.issues, issues)
  assert.equal(o.world.press?.newsCursor, (w.press?.newsCursor ?? 0) - r)
  const s = openSession(pack, o.world, o.envelope.journal)
  assert.ok(applyCommand(s, { type: 'advance-window-day' }).ok)
  assert.ok(runQuery(s, { type: 'transfers' }))
}

/**
 * SAV-021: a save of saveVersion 2 (made at 8364041db by encodeEnvelope on codec-rows.ts's career on seed sav-021 at summer-window
 * day 1 of season 2, startOf('sav-021'), savedAt 2026-12-13T00:00:00.000Z), opens with its season rows as saved: no past row shows
 * an average on the card or in the record, nor does a career or a record's totals holding a row with starts; the career goes on,
 * and the rows of season 2 with starts hold their average; an average on a row with no start, or not in whole tenths, is refused.
 */
export const SAV021_FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/save-v2-season2.gz')
export async function sav021(): Promise<void> {
  const bytes = new Uint8Array(fs.readFileSync(SAV021_FIXTURE))
  const old = JSON.parse(gunzipSync(bytes).toString('utf8')) as { saveVersion: number; world: WorldJson }
  const w = old.world, rows = Object.values(w.clones).flatMap((c) => c.seasons)
  assert.equal(old.saveVersion, 2)
  assert.deepEqual([w.season, w.phase], [2, { kind: 'summer-window', day: 1 }])
  assert.ok(rows.some((r) => r.starts > 0) && rows.some((r) => r.starts === 0), 'rows with and without starts')
  assert.deepEqual([...new Set(rows.flatMap((r) => Object.keys(r)))].sort(), ['clubId', 'goals', 'season', 'starts'], 'no row holds an average')
  const o = await opened(bytes)
  assert.equal(o.envelope.saveVersion, CURRENT_SAVE_VERSION)
  for (const [id, c] of Object.entries(w.clones)) assert.deepEqual(o.world.clones[Number(id) as keyof typeof o.world.clones]?.seasons, c.seasons, `clone ${id}: its rows as saved`)
  const s = openSession(pack, o.world, o.envelope.journal)
  type Average = { averageRating: number | null }
  let shown = 0
  for (const c of Object.values(s.world.clones)) {
    if (!c.seasons.length) continue
    const card = runQuery(s, { type: 'clone', cloneId: c.id }) as unknown as { seasons: Average[]; career: Average }
    assert.deepEqual(card.seasons.map((r) => r.averageRating), c.seasons.map(() => null), `clone ${c.id}: its past rows`)
    assert.equal(card.career.averageRating, null, `clone ${c.id}: its career, with no start this season`)
    shown++
  }
  assert.ok(shown > 0)
  const records = Object.values(s.world.history.retired).filter((r) => r.seasons.some((x) => x.starts > 0))
  assert.ok(records.length > 0, 'a retired clone with starts')
  for (const r of records) {
    const v = runQuery(s, { type: 'retired-clone', cloneId: r.cloneId }) as unknown as { seasons: Average[]; totals: Average }
    assert.deepEqual(v.seasons.map((x) => x.averageRating), r.seasons.map(() => null), `record ${r.cloneId}`)
    assert.equal(v.totals.averageRating, null, `record ${r.cloneId}: its totals`)
  }
  // the career goes on: season 2's rows with starts hold their average, the cards show it, and the world saves and loads
  for (let n = 0; !(s.world.phase.kind === 'season-end' && s.world.phase.stage.name === 'summary'); n++) {
    assert.ok(n < 2000, 'season 2\'s summary')
    step(s)
  }
  const added = Object.values(s.world.clones).map((c) => c.seasons.find((r) => r.season === 2)!)
  assert.ok(added.every((r) => r && (r.starts > 0) === (r.ratingTenths !== undefined)), 'an average on each row of season 2 with starts, and on no other')
  assert.ok(added.some((r) => r.starts > 0))
  for (const c of Object.values(s.world.clones)) {
    const card = runQuery(s, { type: 'clone', cloneId: c.id }) as unknown as { seasons: (Average & { season: number })[]; career: Average }
    const row = c.seasons.find((r) => r.season === 2)!
    assert.equal(card.seasons.find((r) => r.season === 2)!.averageRating, row.starts ? row.ratingTenths! / 10 : null, `clone ${c.id}: season 2`)
    if (c.seasons.some((r) => r.season < 2 && r.starts > 0)) assert.equal(card.career.averageRating, null, `clone ${c.id}: a career with a row of an older version`)
  }
  const json = jsonOf(s.world)
  assert.deepEqual(codes(json), [])
  const clone = (starts: boolean) => Object.values(json.clones).find((c) => c.seasons.some((r) => r.season === 2 && (r.starts > 0) === starts))!
  const broken = (starts: boolean, ratingTenths: number) => {
    const b = structuredClone(json), c = clone(starts)
    b.clones[c.id as keyof typeof b.clones].seasons.find((r) => r.season === 2)!.ratingTenths = ratingTenths
    return codes(b)
  }
  assert.deepEqual(broken(false, 60), ['shape'], 'an average on a row with no start')
  assert.deepEqual(broken(true, 65.5), ['shape'], 'an average not in whole tenths')
}

/**
 * SAV-022: game/test/fixtures/save-v3-season2.gz, a save of saveVersion 3 (made at 39f14b131 by encodeEnvelope on codec-rows.ts's
 * career on seed sav-022 at summer-window day 1 of season 2, startOf('sav-022'), savedAt 2026-12-16T00:00:00.000Z), opens at the
 * current saveVersion with no reports and the career goes on. An envelope's `reports` round-trips, is written only when non-empty,
 * and a save with malformed, wrong-season, duplicate, extra or oversized entries opens with only the valid ones of the world's
 * season, no duplicate competition and fixture, the first 120; reports that are not a list open with none.
 */
export const SAV022_FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/save-v3-season2.gz')
export async function sav022(): Promise<void> {
  const bytes = new Uint8Array(fs.readFileSync(SAV022_FIXTURE))
  const old = JSON.parse(gunzipSync(bytes).toString('utf8')) as { saveVersion: number; world: WorldJson; reports?: unknown }
  assert.equal(old.saveVersion, 3)
  assert.deepEqual([old.world.season, old.world.phase], [2, { kind: 'summer-window', day: 1 }])
  assert.equal('reports' in old, false, 'a version-3 save holds no reports')
  const o = await opened(bytes)
  assert.equal(o.envelope.saveVersion, CURRENT_SAVE_VERSION)
  assert.equal(o.envelope.reports, undefined)
  const carried = openSession(pack, o.world, o.envelope.journal)
  assert.ok(runQuery(carried, { type: 'career' }))
  const version = carried.version
  step(carried)
  assert.ok(carried.version > version, 'the career goes on')

  // the round trip: reports written only when non-empty, and kept when the envelope is decoded again
  const data = base64Of(new Uint8Array([31, 139, 8, 0])), s = openSession(pack, o.world, o.envelope.journal)
  assert.equal('reports' in envelopeOf(s, metaOf(s), startOf('sav-022')), false, 'no reports key when there are none')
  const reports = [{ season: 2, competition: 0, fixture: 7, data }]
  s.reports = reports
  const back = await opened(await encodeEnvelope(s, metaOf(s), startOf('sav-022')))
  assert.deepEqual(back.envelope.reports, reports)

  // malformed and oversized entries are dropped, valid entries of the world's season kept, first 120, no duplicate
  const d2 = base64Of(new Uint8Array([31, 139, 8, 1])), long = 'A'.repeat(100_004)
  const raw = envelopeOf(s, metaOf(s), startOf('sav-022')) as unknown as Record<string, unknown>
  raw.reports = [
    { season: 2, competition: 0, fixture: 3, data },
    { season: 2, competition: 0, fixture: 3, data: d2 },   // duplicate: the first stays
    { season: 3, competition: 0, fixture: 4, data },       // another season
    { season: 2, competition: 0, fixture: 5, data: 'not base64!' },
    { season: 2, competition: 0, fixture: 6, data: 'abc' },
    { season: 2, competition: 0, fixture: 7, data: long }, // over 100,000 characters
    { season: 2, competition: -1, fixture: 8, data },
    { season: 2, competition: 0, fixture: 1.5, data },
    { season: 2, competition: 0, fixture: '9', data },
    { season: 2, competition: 0, fixture: 10 },            // no data
    { season: 2, competition: 0, fixture: 11, data, extra: 1 },
    'not an entry', null, [],
    ...Array.from({ length: 121 }, (_, i) => ({ season: 2, competition: 0, fixture: 100 + i, data: d2 })),
  ]
  const cleaned = await opened(await gzip(new TextEncoder().encode(JSON.stringify(raw))))
  const kept = cleaned.envelope.reports ?? []
  assert.equal(kept.length, 120)
  assert.deepEqual(kept[0], { season: 2, competition: 0, fixture: 3, data })
  assert.deepEqual(kept[1], { season: 2, competition: 0, fixture: 100, data: d2 })
  assert.deepEqual(kept[119], { season: 2, competition: 0, fixture: 218, data: d2 })
  assert.equal(kept.some((r) => r.fixture === 219 || r.fixture === 4 || r.fixture === 7), false)
  for (const bad of [{ reports: { season: 2, competition: 0, fixture: 3, data } }, { reports: 'none' }]) {
    const e = await opened(await gzip(new TextEncoder().encode(JSON.stringify({ ...raw, ...bad }))))
    assert.equal(e.envelope.reports, undefined)
  }
}

/**
 * SAV-023 (WM-264): saves of saveVersion 4 written at 5ac45a1d8 by encodeEnvelope on generate-packs.ts's official pack with two
 * leagues (seed a, user club 5014, season 1: game/test/fixtures/save-v4-matchday33.gz before matchday 33, save-v4-matchday34.gz
 * after the league cups' finals of 33, save-v4-summary.gz at the summary) open at the current saveVersion with their world
 * unchanged and their careers go on: opened before 33, no league cup round is played at 33 and the finals are played on 38 and 39;
 * opened before 34, the league cups keep their final of 33 with its clubs, score and date, the continental finals are played on 39
 * and the user's club stops on its cup day of 39, which saves and opens with the same worldHash; a world of matchday 38 saved as
 * version 4 goes on as the career that did not stop; opened at the summary, the finals stay at 33 and 38 and season 2 plays them on
 * 38 and 39; a save this build writes is refused as future-version by a migration chain that ends at version 4.
 */
export async function sav023(): Promise<void> {
  const official = buildPackIndex(OFFICIAL, 'official')
  const fixtureDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures')
  const readRaw = (bytes: Uint8Array) => JSON.parse(gunzipSync(bytes).toString('utf8')) as { saveVersion: number; world: WorldJson }
  const fixtures = [
    ['save-v4-matchday33.gz', { kind: 'matchday', next: 33 }],
    ['save-v4-matchday34.gz', { kind: 'matchday', next: 34 }],
    ['save-v4-summary.gz', { kind: 'season-end', stage: { name: 'summary' } }],
  ] as const
  const loaded = new Map<string, { bytes: Uint8Array; raw: { saveVersion: number; world: WorldJson }; o: OpenedSave }>()
  const read = async (file: string) => {
    const hit = loaded.get(file)
    if (hit) return hit
    const bytes = new Uint8Array(fs.readFileSync(path.join(fixtureDir, file)))
    const raw = readRaw(bytes), o = await opened(bytes)
    const entry = { bytes, raw, o }
    loaded.set(file, entry)
    return entry
  }
  const until = (s: Session, done: (s: Session) => boolean, what: string, each?: (s: Session) => void): void => {
    for (let n = 0; !done(s); n++) {
      assert.ok(n < 5000, what)
      step(s)
      each?.(s)
    }
  }
  const atSummary = (s: Session) => s.world.phase.kind === 'season-end' && s.world.phase.stage.name === 'summary'
  const cups = (s: Session) => s.world.seasonState.cups ?? []
  const roundDates = (s: Session, from: number, to?: number) => cups(s).slice(from, to).map((c) => c.rounds.map((r) => r.date))
  const leagueDates = (s: Session) => roundDates(s, 0, s.world.leagues.length)
  const continentalDates = (s: Session) => roundDates(s, s.world.leagues.length)

  // a save this build writes is refused by a build of version 4
  const first = await read('save-v4-matchday33.gz')
  const firstSession = openSession(official, structuredClone(first.o.world), first.o.envelope.journal)
  const written = readRaw(await encodeEnvelope(firstSession, metaOf(firstSession), first.o.envelope.career))
  assert.deepEqual(migrateToCurrent({ saveVersion: written.saveVersion }, MIGRATIONS, 4), { error: 'future-version' })

  // a. each fixture opens at the current saveVersion with its world unchanged
  for (const [file, phase] of fixtures) {
    const { raw, o } = await read(file)
    assert.equal(raw.saveVersion, 4, `${file}: saveVersion 4`)
    assert.equal(raw.world.season, 1, `${file}: season 1`)
    assert.deepEqual(raw.world.phase, phase, `${file}: its phase`)
    assert.equal(o.envelope.saveVersion, CURRENT_SAVE_VERSION, `${file}: opens at the current saveVersion`)
    // WM-300: the 7 -> 8 step gives every club's tactics the neutral mentality, its only change to a world
    const decoded = decodeWorld((MIGRATIONS.find((x) => x.from === 7)!.migrate({ world: structuredClone(raw.world), journal: [] }) as { world: unknown }).world)
    assert.ok('world' in decoded, `${file}: its world decodes`)
    assert.equal(worldHash(o.world), worldHash(decoded.world), `${file}: its worldHash unchanged`)
    assert.deepEqual(o.world.seasonState.cups, raw.world.seasonState.cups, `${file}: its cups unchanged`)
  }

  // b. opened before matchday 33: no league cup round at 33; the finals are played on 38 and 39
  const b33 = await read('save-v4-matchday33.gz')
  const s33 = openSession(official, b33.o.world, b33.o.envelope.journal)
  until(s33, (s) => s.world.phase.kind === 'matchday' && s.world.phase.next === 34, 'after matchday 33')
  assert.deepEqual(leagueDates(s33), [[2, 11, 17, 24], [2, 11, 17, 24]], 'no league cup round after matchday 33')
  let sawCupDay39 = false
  until(s33, atSummary, 'season 1\'s summary', (s) => { if (s.world.phase.kind === 'cup-day' && s.world.phase.date === 39) sawCupDay39 = true })
  assert.ok(sawCupDay39, 'the cup day of date 39 was passed')
  assert.deepEqual(leagueDates(s33), [[2, 11, 17, 24, 38], [2, 11, 17, 24, 38]], 'the league cups\' finals on 38')
  assert.deepEqual(continentalDates(s33), [[28, 39], [28, 39]], 'the continental finals on 39')
  const winners = s33.world.history.seasons[0]?.cups ?? []
  assert.equal(winners.length, 4, 'four cup winners')
  assert.ok(winners.every((c) => Number.isInteger(c.winnerId)), 'each cup names a winner')

  // c. opened before matchday 34: the league cups keep their finals of 33; the continental finals move to 39
  const c34 = await read('save-v4-matchday34.gz')
  const s34 = openSession(official, c34.o.world, c34.o.envelope.journal)
  const leagueRounds = structuredClone(cups(s34).slice(0, s34.world.leagues.length).map((c) => c.rounds))
  until(s34, (s) => s.world.phase.kind === 'matchday' && s.world.phase.next === 38, 'matchday 38 not played')
  const v4 = readRaw(await encodeEnvelope(s34, metaOf(s34), c34.o.envelope.career)) as unknown as Record<string, unknown>
  v4.saveVersion = 4
  const re = await opened(await gzip(new TextEncoder().encode(JSON.stringify(v4))))
  const s34re = openSession(official, re.world, re.envelope.journal)
  until(s34, (s) => s.world.phase.kind === 'cup-day' && s.world.phase.date === 39, 'the cup day of date 39')
  const cupDay = await opened(await encodeEnvelope(s34, metaOf(s34), c34.o.envelope.career))
  assert.equal(worldHash(cupDay.world), worldHash(s34.world), 'the cup day opens on the same world')
  assert.equal(cupDay.envelope.meta.phase, 'cup-day', 'its meta phase')
  assert.equal(cupDay.envelope.meta.matchday, 38, 'its meta matchday')
  until(s34, atSummary, 'season 1\'s summary')
  until(s34re, atSummary, 'the resaved season 1\'s summary')
  assert.equal(worldHash(s34re.world), worldHash(s34.world), 'the resaved career goes on as the one that did not stop')
  assert.deepEqual(cups(s34).slice(0, s34.world.leagues.length).map((c) => c.rounds), leagueRounds, 'the league cups\' rounds as saved')
  assert.deepEqual(continentalDates(s34), [[28, 39], [28, 39]], 'the continental finals on 39')

  // d. opened at the summary: the finals stay at 33 and 38; season 2 plays them on 38 and 39
  const dsum = await read('save-v4-summary.gz')
  const sSum = openSession(official, dsum.o.world, dsum.o.envelope.journal)
  assert.deepEqual(sSum.world.seasonState.cups, dsum.raw.world.seasonState.cups, 'both finals stay as stored')
  until(sSum, (s) => s.world.season === 2 && atSummary(s), 'season 2\'s summary')
  assert.deepEqual(leagueDates(sSum), [[2, 11, 17, 24, 38], [2, 11, 17, 24, 38]], 'season 2\'s league cup finals on 38')
  assert.deepEqual(continentalDates(sSum), [[28, 39], [28, 39]], 'season 2\'s continental finals on 39')
}

/**
 * SAV-024: game/test/fixtures/save-v5-season2.gz, a save of saveVersion 5 (made at 78ba814b5 by encodeEnvelope on codec-rows.ts's
 * career on seed sav-024 at summer-window day 1 of season 2, startOf('sav-024'), savedAt 2026-12-17T00:00:00.000Z), opens at the
 * current saveVersion with no clone on loan or listed for loan, and the career goes on.
 */
export const SAV024_FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/save-v5-season2.gz')
export async function sav024(): Promise<void> {
  const bytes = new Uint8Array(fs.readFileSync(SAV024_FIXTURE))
  const old = JSON.parse(gunzipSync(bytes).toString('utf8')) as { saveVersion: number; world: WorldJson }
  assert.equal(old.saveVersion, 5)
  assert.deepEqual([old.world.season, old.world.phase], [2, { kind: 'summer-window', day: 1 }])
  const o = await opened(bytes)
  assert.equal(o.envelope.saveVersion, CURRENT_SAVE_VERSION)
  assert.ok(CURRENT_SAVE_VERSION >= 6)
  for (const c of Object.values(o.world.clones)) {
    assert.equal('loan' in c, false, `clone ${c.id}: a loan`)
    assert.equal('loanListed' in c, false, `clone ${c.id}: listed for loan`)
  }
  const carried = openSession(pack, o.world, o.envelope.journal)
  assert.ok(runQuery(carried, { type: 'career' }))
  const version = carried.version
  step(carried)
  assert.ok(carried.version > version, 'the career goes on')
}

/**
 * BRD-021 (WM-280…WM-286): saves made with no boards after matchday 12 of season 1 of codec-rows.ts's career, of saveVersion 4
 * (game/test/fixtures/save-v4-season1.gz, made at 6ff4c3498 on seed sav-023) and of saveVersion 5 (save-v5-matchday12.gz, made at
 * 35199c9beon seed brd-021), each open at the current saveVersion with a board for every club and a reputation for every coach
 * clone and the user manager. The boards move by WM-281 after matchday 13, and no manager is sacked before his club's 10th league
 * match after the load.
 */
export const BRD021_FIXTURES = [['save-v4-season1.gz', 4], ['save-v5-matchday12.gz', 5]] as const
export async function brd021(): Promise<void> {
  for (const [file, version] of BRD021_FIXTURES) await brd021Save(file, version)
}
async function brd021Save(file: string, version: number): Promise<void> {
  const bytes = new Uint8Array(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', file)))
  const old = JSON.parse(gunzipSync(bytes).toString('utf8')) as { saveVersion: number; world: WorldJson }
  assert.equal(old.saveVersion, version, `${file}: saveVersion ${version}`)
  assert.deepEqual([old.world.season, old.world.phase], [1, { kind: 'matchday', next: 13 }])
  assert.equal((old.world as unknown as Record<string, unknown>).boards, undefined, `${file}: a save by an older version holds no boards`)
  const o = await opened(bytes)
  assert.equal(o.envelope.saveVersion, CURRENT_SAVE_VERSION)
  const s = openSession(pack, o.world, o.envelope.journal)
  const { world } = s
  const clubIds = Object.keys(world.clubs).map(Number).sort((a, b) => a - b) as ClubId[]
  for (const k of clubIds) {
    const b = boardOf(world, k)
    assert.ok(b, `${file}: club ${k} has a board after opening`)
    assert.equal(b.objectives.season, 1, `club ${k} objectives of season 1`)
    assert.equal(b.confidence, 160, `club ${k} confidence starts at 160`)
    assert.equal(b.base, 160, `club ${k} base starts at 160`)
    assert.equal(b.form, 0, `club ${k} form starts at 0`)
    assert.equal(b.matches, 0, `club ${k} matches starts at 0`)
  }
  const repOf = (dnaId: DnaId): number => starMidpoint(pack.coachByPerson.get(dnaId)?.stars ?? 0.5)
  for (const c of Object.values(world.coaches ?? {})) {
    assert.equal(c.reputation, repOf(c.dnaId), `${file}: coach ${c.id} reputation after opening`)
  }
  assert.ok(world.userManager, 'the save holds the user manager')
  assert.equal(world.userManager!.reputation, repOf(world.userManager!.dnaId), `${file}: user manager reputation after opening`)

  const before = new Map(clubIds.map((k) => [k, structuredClone(boardOf(world, k)!)]))
  const played = applyCommand(s, { type: 'play-matchday' })
  assert.ok(played.ok, `matchday 13 rejected: ${played.ok ? '' : JSON.stringify(played.rejection)}`)
  assert.deepEqual(world.phase, { kind: 'matchday', next: 14 }, 'matchday 13 is played')
  assert.equal(world.season, 1)
  // WM-281 after matchday 13, recomputed from the pre-matchday boards and the results the engine wrote.
  for (const k of clubIds) {
    const prev = before.get(k)!
    const b = boardOf(world, k)!
    const d = divisionOf(world, k), clubs = world.divisions[d].clubIds.length
    const fx = fixtureList(world, d).find((f) => f.matchday === 13 && (f.homeId === k || f.awayId === k))!
    const res = world.seasonState.divisions[d].results[fx.index]!
    const home = fx.homeId === k, own = home ? res.homeGoals : res.awayGoals, opp = home ? res.awayGoals : res.homeGoals
    const points = own > opp ? 3 : own === opp ? 1 : 0
    const oppBoard = before.get(home ? fx.awayId : fx.homeId)
    const ownS = prev.objectives.strength, oppS = oppBoard?.objectives.strength ?? 0
    const xp = home ? expectedPoints(ownS, oppS)[0] : expectedPoints(oppS, ownS)[1]
    const form = Math.round(0.8 * prev.form + 100 * (points - xp))
    const results = Math.round(12 * form / 100)
    const table = standings(world, 13, d)
    const place = table.findIndex((r) => r.clubId === k) + 1
    const target = [1, 3, clubs / 2, clubs - 3][prev.objectives.league]!
    const g = place - target
    const played = table.find((r) => r.clubId === k)!.played
    const w = played / (2 * (clubs - 1))
    const placeTerm = Math.round(w * (-3 * Math.max(0, g) + 2 * Math.min(5, Math.max(0, -g))))
    const mean = world.divisions[d].clubIds.reduce((t, x) => t + world.clubs[x].popularity, 0) / clubs
    const fans = Math.round(100 * (ticketForm(world.clubs[k].finance) - 1) * world.clubs[k].popularity / mean)
    const money = (world.clubs[k].finance.budgetK < 0 ? -20 : 0) + (wageRoomK(world, k) < 0 ? -10 : 0)
    const confidence = Math.min(255, Math.max(0, prev.base + results + placeTerm + fans + money))
    assert.equal(b.form, form, `club ${k} form after matchday 13`)
    assert.deepEqual(b.terms, { results, place: placeTerm, fans, money }, `club ${k} terms after matchday 13`)
    assert.equal(b.confidence, confidence, `club ${k} confidence after matchday 13`)
    assert.equal(b.matches, 1, `club ${k} matches after matchday 13`)
  }

  // Matchdays 14–23 and the winter window between them: no manager is sacked before his club's 10th league match after the load,
  // which is matchday 22 (WM-282), so no sacking falls after matchdays 13–21.
  for (let n = 0; n < 200 && !(world.phase.kind === 'matchday' && world.phase.next === 24); n++) {
    for (const d of pendingDecisions(s)) {
      if (d.kind === 'job-offer') assert.ok(applyCommand(s, { type: 'decline-offer', offerId: d.offerId }).ok, 'decline a job offer')
    }
    step(s)
  }
  const early = (world.history.sackings ?? []).filter((r) => r.season === 1 && r.matchday !== null && r.matchday < 22)
  assert.deepEqual(early, [], 'no sacking before the 10th league match after the load')
  assert.deepEqual(world.phase, { kind: 'matchday', next: 24 }, 'matchdays 13–23 are played')
}

const OFF = { lineup: false, captains: false, tactics: false }
const SLIDERS: Tactics = { tempo: 2, width: 4, pressing: 2, lineHeight: 4, passingStyle: 2, mentality: 3 }
const answer = (s: Session, cmd: Command) => { const r = applyCommand(s, cmd); return r.ok ? 'ok' : r.rejection.code }

/**
 * SAV-019 (WM-257): codec-rows.ts's career on seed sav-019 at summer-window day 2 of season 1, the lineup and the tactics left to
 * the manager, saved and reopened: the world keeps the two switches and its worldHash, the lineup view shows them, set-lineup and
 * set-tactics are rejected delegated and set-takers accepted, and the next command makes the same choices in the reopened career as
 * in the one that saved; a delegation with a switch false, an unknown part or a value not an object is refused as shape.
 */
export async function sav019(): Promise<void> {
  const s = career('sav-019', at(1, 'summer-window', 2))
  for (const part of ['lineup', 'tactics'] as const) assert.equal(answer(s, { type: 'delegate', part, on: true }), 'ok')
  const o = await opened(await encodeEnvelope(s, metaOf(s), startOf('sav-019')))
  assert.deepEqual(o.world.delegation, { lineup: true, tactics: true })
  assert.equal(worldHash(o.world), worldHash(s.world))
  const back = openSession(pack, o.world, o.envelope.journal)
  assert.deepEqual((runQuery(back, { type: 'lineup' }) as LineupView).delegation, { lineup: true, captains: false, tactics: true, policy: 'balanced' })
  const user = back.world.userClubId!, lineup = structuredClone(back.world.clubs[user].lineup!), takers = structuredClone(back.world.clubs[user].takers!)
  assert.equal(answer(back, { type: 'set-lineup', lineup }), 'delegated')
  assert.equal(answer(back, { type: 'set-tactics', tactics: SLIDERS }), 'delegated')
  assert.equal(answer(back, { type: 'set-takers', takers }), 'ok')
  assert.equal(answer(s, { type: 'set-takers', takers }), 'ok')
  for (const x of [s, back]) step(x)
  assert.equal(worldHash(back.world), worldHash(s.world), 'the same choices after the next command')
  for (const delegation of [{ lineup: false }, { bench: true }, true, { tactics: 1 }]) assert.deepEqual(codes({ ...jsonOf(s.world), delegation }), ['shape'], JSON.stringify(delegation))
}

/**
 * SAV-020 (WM-257): the save of SAV-017's fixture, with no delegation, opens with all three parts off: the lineup view shows none,
 * set-lineup, set-takers and set-tactics are accepted, and the next window day leaves the user's sliders as he set them.
 */
export async function sav020(): Promise<void> {
  const bytes = new Uint8Array(fs.readFileSync(SAV016_FIXTURE))
  const raw = JSON.parse(gunzipSync(bytes).toString('utf8')) as { world: WorldJson }
  assert.ok(!('delegation' in raw.world), 'the fixture holds no delegation')
  const o = await opened(bytes)
  assert.equal(o.world.delegation, undefined)
  const s = openSession(pack, o.world, o.envelope.journal)
  assert.deepEqual(delegatedParts(s), OFF)
  assert.deepEqual((runQuery(s, { type: 'lineup' }) as LineupView).delegation, { ...OFF, policy: 'balanced' })
  const user = s.world.userClubId!, lineup = structuredClone(s.world.clubs[user].lineup!)
  const takers = structuredClone(s.world.clubs[user].takers ?? { penalty: [], freeKick: [], corner: [] })
  for (const cmd of [{ type: 'set-lineup', lineup }, { type: 'set-takers', takers }, { type: 'set-tactics', tactics: SLIDERS }] as Command[]) assert.equal(answer(s, cmd), 'ok', cmd.type)
  step(s)
  assert.deepEqual(s.world.clubs[user].tactics, SLIDERS)
  assert.equal(s.world.delegation, undefined)
}

/**
 * SAV-025 (WM-300): game/test/fixtures/save-v5-matchday3.gz, a save of saveVersion 5 written at 8f22c99f7 by encodeEnvelope on
 * codec-rows.ts's career on seed sav-024 at matchday 3 of season 1, its journal holding the user's set-tactics at tempo 4 and width
 * 2, no club's tactics holding a mentality: opens at the current saveVersion with every club's tactics at mentality 3 and the other
 * sliders as saved, the journal's set-tactics holding mentality 3 and accepted, the career goes on, and a save this build writes is
 * refused as future-version by a migration chain that ends at version 7.
 */
export const SAV025_FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/save-v5-matchday3.gz')
export async function sav025(): Promise<void> {
  const bytes = new Uint8Array(fs.readFileSync(SAV025_FIXTURE))
  const old = JSON.parse(gunzipSync(bytes).toString('utf8')) as { saveVersion: number; world: WorldJson; journal: Command[] }
  assert.equal(old.saveVersion, 5)
  assert.deepEqual([old.world.season, old.world.phase], [1, { kind: 'matchday', next: 3 }])
  type RawClub = { tactics: Record<string, number> }
  const rawClubs = old.world.clubs as unknown as Record<string, RawClub>
  for (const [id, club] of Object.entries(rawClubs)) assert.equal('mentality' in club.tactics, false, `raw club ${id} holds no mentality`)
  const oldSet = old.journal.find((c): c is Extract<Command, { type: 'set-tactics' }> => c.type === 'set-tactics')
  assert.ok(oldSet, 'the journal holds the user\'s set-tactics')
  assert.deepEqual(oldSet.tactics, { tempo: 4, width: 2, pressing: 3, lineHeight: 3, passingStyle: 3 })

  const o = await opened(bytes)
  assert.equal(o.envelope.saveVersion, CURRENT_SAVE_VERSION)
  const user = o.world.userClubId!
  const clubs = o.world.clubs as unknown as Record<string, RawClub>
  assert.equal(Object.keys(clubs).length, Object.keys(rawClubs).length)
  for (const [id, club] of Object.entries(clubs)) {
    assert.equal(club.tactics.mentality, 3, `club ${id}: mentality 3`)
    const { mentality: _m, ...rest } = club.tactics
    assert.deepEqual(rest, rawClubs[id].tactics, `club ${id}: the other sliders as saved`)
  }
  assert.deepEqual([clubs[String(user)].tactics.tempo, clubs[String(user)].tactics.width], [4, 2], 'the user\'s tempo 4 and width 2')

  const cmd = o.envelope.journal.find((c): c is Extract<Command, { type: 'set-tactics' }> => c.type === 'set-tactics')
  assert.ok(cmd, 'the opened journal holds the user\'s set-tactics')
  assert.deepEqual(cmd.tactics, { tempo: 4, width: 2, pressing: 3, lineHeight: 3, passingStyle: 3, mentality: 3 })
  const session = openSession(pack, o.world, o.envelope.journal)
  const accepted = applyCommand(session, cmd)
  assert.ok(accepted.ok, `the journal's set-tactics is accepted: ${accepted.ok ? '' : JSON.stringify(accepted.rejection)}`)
  const version = session.version
  step(session)
  assert.ok(session.version > version, 'the career goes on')

  const written = JSON.parse(gunzipSync(await encodeEnvelope(session, metaOf(session), o.envelope.career)).toString('utf8')) as { saveVersion: number }
  assert.equal(written.saveVersion, CURRENT_SAVE_VERSION)
  assert.deepEqual(migrateToCurrent({ saveVersion: written.saveVersion }, MIGRATIONS.filter((m) => m.to <= 7), 7), { error: 'future-version' })
}

/**
 * SAV-026 (WM-310): game/test/fixtures/save-v5-season2.gz (SAV-024's save of saveVersion 5) opens at the current saveVersion 11
 * with no clone holding askingK or listedWindows and the career goes on; a career on seed sav-026 at summer-window day 1 whose user
 * lists a clone at askingK 400 with listedWindows 2 and an AI club's bargain bid open round-trips through encodeEnvelope and
 * decodeEnvelope, and a migration chain that ends at 8 refuses the save as future-version.
 */
export async function sav026(): Promise<void> {
  assert.equal(CURRENT_SAVE_VERSION, 12)
  const bytes = new Uint8Array(fs.readFileSync(SAV024_FIXTURE))
  const old = JSON.parse(gunzipSync(bytes).toString('utf8')) as { saveVersion: number; world: WorldJson }
  assert.equal(old.saveVersion, 5)
  const openedOld = await opened(bytes)
  assert.equal(openedOld.envelope.saveVersion, CURRENT_SAVE_VERSION)
  for (const c of Object.values(openedOld.world.clones)) {
    assert.equal(c.askingK, undefined, `old clone ${c.id}: an asking price`)
    assert.equal(c.listedWindows, undefined, `old clone ${c.id}: unsold windows`)
  }
  const carried = openSession(pack, openedOld.world, openedOld.envelope.journal)
  assert.ok(runQuery(carried, { type: 'career' }))
  const version = carried.version
  step(carried)
  assert.ok(carried.version > version, 'the old career goes on')

  const s = career('sav-026', at(1, 'summer-window', 1))
  const user = s.world.userClubId!
  const u = Object.values(s.world.clones).filter((c) => listingRefusal(s.world, user, c) === null).sort((a, b) => a.id - b.id)[0]
  assert.ok(u, 'sav-026: a listable clone')
  const listed = applyCommand(s, { type: 'set-listed', cloneId: u.id, listed: true, askingK: 400 })
  assert.ok(listed.ok, `set-listed: ${listed.ok ? '' : JSON.stringify(listed.rejection)}`)
  u.listedWindows = 2
  const buyer = (Object.keys(s.world.clubs).map(Number) as ClubId[]).filter((k) => k !== user).sort((a, b) => a - b)[0]!
  openNegotiation(s, buyer, u.id, { feeK: 100 }, { limitK: 1000, need: { kind: 'bargain', cloneId: u.id } })
  const bid = s.world.market!.negotiations.at(-1)!
  assert.deepEqual(bid.hidden.need, { kind: 'bargain', cloneId: u.id }, 'the new save has a bargain bid open')

  const saved = await encodeEnvelope(s, metaOf(s), startOf('sav-026'))
  const back = await opened(saved)
  assert.equal(back.envelope.saveVersion, CURRENT_SAVE_VERSION)
  const kept = back.world.clones[u.id]
  assert.equal(kept.askingK, 400, 'the asking price round-trips')
  assert.equal(kept.listedWindows, 2, 'the unsold windows round-trip')
  const keptBid = (back.world.market?.negotiations ?? []).find((n) => n.cloneId === u.id)
  assert.ok(keptBid, 'the bargain bid round-trips')
  assert.deepEqual(keptBid.hidden.need, { kind: 'bargain', cloneId: u.id }, 'the bargain need round-trips')
  const written = JSON.parse(gunzipSync(saved).toString('utf8')) as { saveVersion: number }
  assert.equal(written.saveVersion, CURRENT_SAVE_VERSION)
  assert.deepEqual(migrateToCurrent({ saveVersion: written.saveVersion }, MIGRATIONS.filter((m) => m.to <= 8), 8), { error: 'future-version' })
}

/**
 * SAV-027 (WM-95, WM-310 (1)): the 9 -> 10 step gives a listed clone with no asking price his marketValueK clamped to WM-99's fee
 * range, keeps a listed clone's price, leaves an unlisted clone without one, and drops a journal's set-listed askingK null so it
 * replays as listed with no price sent; a world or journal of the wrong shape is left as it is.
 */
export async function sav027(): Promise<void> {
  assert.equal(CURRENT_SAVE_VERSION, 12)
  const s = career('sav-027', at(1, 'summer-window', 1))
  const w = s.world, user = w.userClubId!
  const own = Object.values(w.clones).filter((c) => listingRefusal(w, user, c) === null).sort((a, b) => a.id - b.id)
  const [a, b, c] = own
  assert.ok(a && b && c, 'sav-027: three listable user clones')
  const json = jsonOf(s.world), clones = json.clones
  clones[a.id].listed = true
  delete clones[a.id].askingK
  clones[a.id].marketValueK = WM99.fee.max + 1
  clones[b.id].listed = true
  clones[b.id].askingK = 500
  delete clones[c.id].listed
  delete clones[c.id].askingK
  const nullCmd = { type: 'set-listed', cloneId: a.id, listed: true, askingK: null } as unknown as Command
  const pricedCmd: Command = { type: 'set-listed', cloneId: b.id, listed: true, askingK: 500 }
  const journal = [nullCmd, pricedCmd]
  const env = { ...envelopeOf(s, metaOf(s), startOf('sav-027')), saveVersion: 9, world: json, journal }
  const o = await opened(await gzip(new TextEncoder().encode(JSON.stringify(env))))
  assert.equal(o.envelope.saveVersion, CURRENT_SAVE_VERSION)
  assert.equal(o.world.clones[a.id].askingK, WM99.fee.max, 'a listed clone with no price takes his marketValueK clamped')
  assert.equal(o.world.clones[b.id].askingK, 500, 'a listed clone with a price keeps it')
  assert.equal(o.world.clones[c.id].askingK, undefined, 'an unlisted clone has no price')
  assert.equal(o.world.clones[c.id].listed, undefined, 'an unlisted clone stays unlisted')
  assert.deepEqual(o.envelope.journal[0], { type: 'set-listed', cloneId: a.id, listed: true }, 'the journal\'s null askingK is dropped')
  assert.deepEqual(o.envelope.journal[1], pricedCmd, 'the journal\'s numeric askingK is kept')
  const session = openSession(pack, o.world, o.envelope.journal)
  const replayed = applyCommand(session, o.envelope.journal[0]!)
  assert.ok(replayed.ok, `the journal's set-listed replays: ${replayed.ok ? '' : JSON.stringify(replayed.rejection)}`)
  assert.equal(session.world.clones[a.id].askingK, WM99.fee.max, 'replaying keeps the migrated price')
  const step910 = MIGRATIONS.find((m) => m.from === 9 && m.to === 10)!
  const low = { world: { clones: { 1: { listed: true, marketValueK: 0 } } }, journal: [] }
  assert.equal(step910.migrate(low), low)
  assert.equal((low.world.clones[1] as { askingK?: number }).askingK, WM99.fee.min, 'a listed clone with no price takes WM-99\'s fee minimum')
  const wrong = { world: { clones: 'nope' }, journal: 'nope' }
  assert.equal(step910.migrate(wrong), wrong)
  assert.deepEqual(wrong, { world: { clones: 'nope' }, journal: 'nope' }, 'a world or journal of the wrong shape is left as it is')
  const malformed = { world: { clones: { 1: 'x' } }, journal: [1, { type: 'set-tactics' }] }
  assert.equal(step910.migrate(malformed), malformed)
  assert.deepEqual(malformed, { world: { clones: { 1: 'x' } }, journal: [1, { type: 'set-tactics' }] }, 'malformed clones and commands are left as they are')
}

/**
 * SAV-028 (WM-104, WM-309): SAV-024's save (saveVersion 5, summer-window day 1 of season 2) opens at the current saveVersion with
 * every club's popularity as saved and no rest (read as 0), and no ledger, the season records' included, holding a commercial line
 * (read as 0 by revenueK); the career goes on, and a save this build writes is refused as future-version by a migration chain
 * ending at 10.
 */
export async function sav028(): Promise<void> {
  const bytes = new Uint8Array(fs.readFileSync(SAV024_FIXTURE))
  const old = JSON.parse(gunzipSync(bytes).toString('utf8')) as { saveVersion: number; world: WorldJson }
  assert.equal(old.saveVersion, 5)
  assert.deepEqual([old.world.season, old.world.phase], [2, { kind: 'summer-window', day: 1 }])
  type RawClub = { popularity: number; popularityRest?: number; popularityDue?: number; finance: { season: Record<string, unknown> } }
  const rawClubs = old.world.clubs as unknown as Record<string, RawClub>
  for (const [id, club] of Object.entries(rawClubs)) {
    assert.equal('popularityRest' in club, false, `raw club ${id} holds no popularityRest`)
    assert.equal('popularityDue' in club, false, `raw club ${id} holds no popularityDue`)
    assert.equal('commercialK' in club.finance.season, false, `raw club ${id} ledger holds no commercialK`)
  }
  const rawHistory = (old.world as unknown as { history?: { seasons?: { finances?: { ledger: Record<string, unknown> }[] }[] } }).history?.seasons ?? []
  for (const season of rawHistory) for (const f of season.finances ?? []) assert.equal('commercialK' in f.ledger, false, 'a raw season record ledger holds no commercialK')

  const o = await opened(bytes)
  assert.equal(CURRENT_SAVE_VERSION, 12, 'the current saveVersion is 12')
  assert.equal(o.envelope.saveVersion, CURRENT_SAVE_VERSION)
  const clubs = o.world.clubs as unknown as Record<string, RawClub>
  assert.equal(Object.keys(clubs).length, Object.keys(rawClubs).length)
  for (const [id, club] of Object.entries(clubs)) {
    assert.equal(club.popularity, rawClubs[id].popularity, `club ${id}: popularity as saved`)
    assert.equal(club.popularityRest ?? 0, 0, `club ${id}: no rest, read as 0`)
    assert.equal(club.popularityDue ?? 0, 0, `club ${id}: no due, read as 0`)
  }
  const checkLedger = (l: World['clubs'][ClubId]['finance']['season']) => {
    assert.equal((l as unknown as { commercialK?: number }).commercialK ?? 0, 0, 'a ledger holds no commercial line, read as 0')
    assert.equal(revenueK(l), l.mediaEqualK + l.mediaPopularityK + l.mediaMeritK + l.ticketsK + (l.cupsK ?? 0) + l.sponsorK, 'revenueK reads the commercial line as 0')
  }
  for (const [id, club] of Object.entries(o.world.clubs)) checkLedger(club.finance.season)
  for (const season of o.world.history.seasons) for (const f of season.finances) checkLedger(f.ledger)

  const session = openSession(pack, o.world, o.envelope.journal)
  assert.ok(runQuery(session, { type: 'career' }))
  const version = session.version
  step(session)
  assert.ok(session.version > version, 'the career goes on')

  const written = JSON.parse(gunzipSync(await encodeEnvelope(session, metaOf(session), o.envelope.career)).toString('utf8')) as { saveVersion: number }
  assert.equal(written.saveVersion, CURRENT_SAVE_VERSION)
  assert.deepEqual(migrateToCurrent({ saveVersion: written.saveVersion }, MIGRATIONS.filter((m) => m.to <= 10), 10), { error: 'future-version' })
}

/**
 * SAV-029 (WM-95): SAV-024's save (saveVersion 5, summer-window day 1 of season 2) opens at saveVersion 12 with no clone marked Not
 * for sale and no talks opened on a marked clone; the user marks one, the save written then opens again with the mark, and a
 * migration chain ending at 11 refuses it as future-version.
 */
export async function sav029(): Promise<void> {
  const o = await opened(new Uint8Array(fs.readFileSync(SAV024_FIXTURE)))
  assert.equal(CURRENT_SAVE_VERSION, 12, 'the current saveVersion is 12')
  assert.equal(o.envelope.saveVersion, 12)
  for (const c of Object.values(o.world.clones)) assert.equal('notForSale' in c, false, `clone ${c.id} holds no mark`)
  for (const n of o.world.market?.negotiations ?? []) assert.equal('notForSale' in n.hidden, false, `negotiation ${n.id} holds no mark`)

  const session = openSession(pack, o.world, o.envelope.journal), user = o.world.userClubId!
  const c = Object.values(o.world.clones).find((x) => x.clubId === user && listingRefusal(o.world, user, x) === null)
  assert.ok(c, 'a clone the user may mark')
  const r = applyCommand(session, { type: 'set-not-for-sale', cloneId: c.id, marked: true })
  assert.ok(r.ok, `the mark: ${r.ok ? '' : r.rejection.code}`)
  const bytes = await encodeEnvelope(session, metaOf(session), o.envelope.career)
  const again = await opened(bytes)
  assert.equal(again.world.clones[c.id].notForSale, true, 'the written save keeps the mark')
  assert.deepEqual(again.envelope.journal.at(-1), { type: 'set-not-for-sale', cloneId: c.id, marked: true }, 'and the command in the journal')
  const written = JSON.parse(gunzipSync(bytes).toString('utf8')) as { saveVersion: number }
  assert.deepEqual(migrateToCurrent({ saveVersion: written.saveVersion }, MIGRATIONS.filter((m) => m.to <= 11), 11), { error: 'future-version' })
}


// the import file's checks at the worker's check-import request. A file has no snapshot record to compare a length with, so a
// truncated gzip stream is refused as garbled, as decodeEnvelope refuses any stream that ends early. The helper stages a good file
// first, so a refusal is seen to leave nothing staged, and checks the store's whole content unchanged.
const g105Session = (h: ReturnType<typeof fixtureHost>, body: Record<string, unknown>): Promise<Response> =>
  h.send({ kind: 'session', body } as unknown as Record<string, unknown>)
async function g105StoreWithGood() {
  const { session, bytes } = await sav002Save()
  const store = new MemoryStore(), id = await newCareerId(store), meta = metaOf(session)
  const saved = await saveTo(store, id, bytes, entryOf(session, meta))
  assert.ok(saved.saved)
  return { store, id, bytes, hash: worldHash(session.world) }
}
export async function refusedImportFile(bytes: Uint8Array, reason: SaveErrorReason): Promise<void> {
  const { store, id, bytes: good, hash } = await g105StoreWithGood()
  const h = fixtureHost({ store, beforeLookAhead: () => new Promise<void>(() => {}) })
  const before = structuredClone(store.data)
  const staged = await g105Session(h, { type: 'check-import', bytes: good })
  assert.ok(staged.ok, staged.ok ? '' : `${staged.error.code}/${staged.error.reason}`)
  const r = await g105Session(h, { type: 'check-import', bytes })
  assert.ok(!r.ok, 'the hostile file was accepted')
  assert.equal(r.error.code, 'save')
  assert.equal(r.error.reason, reason)
  const imported = await g105Session(h, { type: 'import-career' })
  assert.ok(!imported.ok)
  assert.equal(imported.error.code, 'rejected')
  assert.equal(imported.error.reason, 'nothing-staged')
  assert.deepEqual(store.data, before, 'the store changed')
  const ok = await load(store, id)
  assert.ok(!isSaveError(ok) && !ok.fellBack)
  assert.equal(worldHash(ok.save.world), hash)
}

/** SAV-030: an imported file that is oversized, garbled, truncated, a bomb, of another format, a future version or an invalid world
 * is refused with its reason, nothing is staged and the store is unchanged. */
export async function sav030(): Promise<void> {
  await refusedImportFile(new Uint8Array(SAVE_CAPS.compressed + 1), 'oversized')
  await refusedImportFile(new Uint8Array([1, 2, 3, 4]), 'garbled')
  const { bytes } = await sav002Save()
  await refusedImportFile(bytes.slice(0, bytes.length - 100), 'garbled')
  const bomb = await gzip(new Uint8Array(SAVE_CAPS.decompressed + 1024))
  assert.ok(bomb.length < SAVE_CAPS.compressed, 'the bomb passes the size cap')
  await refusedImportFile(bomb, 'too-large')
  await refusedImportFile(await gzip(new TextEncoder().encode(JSON.stringify({ format: 'another-game', saveVersion: 1 }))), 'format')
  const { session } = await sav002Save()
  const env = envelopeOf(session, metaOf(session), startOf('sav-002'))
  await refusedImportFile(await gzip(new TextEncoder().encode(JSON.stringify({ ...env, saveVersion: CURRENT_SAVE_VERSION + 1 }))), 'future-version')
  const badWorld = JSON.parse(JSON.stringify(env))
  const clone = Object.values(badWorld.world.clones)[0] as { condition: number }
  clone.condition = 101
  await refusedImportFile(await gzip(new TextEncoder().encode(JSON.stringify(badWorld))), 'invalid-world')
}

/** SAV-031: an imported file whose meta disagrees with its world or breaks a bound (clubName 80, coach names 40, savedAt an ISO
 * date) is refused as format, nothing is staged and the store is unchanged. */
export async function sav031(): Promise<void> {
  const { session } = await sav002Save()
  const env = envelopeOf(session, metaOf(session), startOf('sav-002'))
  const gz = async (meta: Record<string, unknown>) => gzip(new TextEncoder().encode(JSON.stringify({ ...env, meta: { ...env.meta, ...meta } })))
  await refusedImportFile(await gz({ season: env.meta.season + 1 }), 'format')
  await refusedImportFile(await gz({ phase: 'season-end' }), 'format')
  await refusedImportFile(await gz({ clubId: (env.meta.clubId ?? 0) + 1 }), 'format')
  await refusedImportFile(await gz({ clubName: 'A'.repeat(81) }), 'format')
  const coach = env.meta.coach ?? { firstName: 'Ana', dnaCode: 'ABC', generation: 1 }
  await refusedImportFile(await gz({ coach: { ...coach, firstName: 'A'.repeat(41) } }), 'format')
  await refusedImportFile(await gz({ coach: { ...coach, dnaCode: 'A'.repeat(41) } }), 'format')
  await refusedImportFile(await gz({ savedAt: 'not-a-date' }), 'format')
}
