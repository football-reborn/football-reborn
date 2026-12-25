// the rows of specs/almanac-file.tsv (PRT-052…PRT-057): an almanac opened from a file at the worker's session requests, and the
// passage of one from the online editor. The small almanac is the standard's fixture; the one a career plays on is the official
// build under an invented fingerprint and name. No row asks the network anything.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { gzipSync } from 'node:zlib'

import { validateWorld, type CoachListView, type WorldDrawView } from '@football-reborn/engine'

import { ensureGameData } from '../../scripts/official-almanac.ts'
import { bankKey, fileKey, type BankStore } from '../src/persistence/bank-store.ts'
import { MemoryStore } from '../src/persistence/memory-store.ts'
import { EDITOR_HASH, listenEditor, type EditorAlmanac, type EditorWindow } from '../src/stores/editor-almanac.ts'
import { createAlmanacSource, MAX_BUILD_BYTES } from '../src/worker/almanac-source.ts'
import { decodeRequest } from '../src/worker/decode.ts'
import { assertOutgoing } from '../src/worker/host.ts'
import type { AlmanacEntryView, AlmanacRecord, Response as WorkerResponse, SavedCareerView } from '../src/worker/protocol.ts'
import { PIN, STANDARD_FIXTURE, files, recordedFetch } from './almanac-rows.ts'
import { fixtureHost, resultOf } from './fixture.ts'
import { memoryBankStore } from './memory-bank-store.ts'

const SMALL = JSON.stringify(STANDARD_FIXTURE)
const SMALL_NAME = (STANDARD_FIXTURE as { manifest: { name: string } }).manifest.name
const SMALL_FINGERPRINT = (STANDARD_FIXTURE as { fingerprint: string }).fingerprint
const CAREER_FINGERPRINT = `sha256:${'7'.repeat(64)}`
const CAREER_NAME = 'Attic Legends'

function hostOn(banks: BankStore = memoryBankStore(), store = new MemoryStore()) {
  const f = recordedFetch(files({}))
  let day = 0
  const h = fixtureHost({
    store, banks, beforeLookAhead: () => new Promise<void>(() => {}), now: () => new Date(Date.UTC(2026, 0, ++day)).toISOString(),
    almanacs: createAlmanacSource({ fetch: f.get, base: '/data', localUrl: null }),
  })
  return { ...h, store, banks, asked: () => f.calls.filter((c) => !c.url.startsWith('/data/')) }
}
type H = ReturnType<typeof hostOn>
interface Opened { almanac: AlmanacRecord; files: AlmanacEntryView[] }
const open = (h: H, file: Blob | string, name = 'almanac.json') => h.session({ type: 'open-almanac', file: typeof file === 'string' ? new Blob([file]) : file, name })
const filesNow = async (h: H) => resultOf<{ files: AlmanacEntryView[] }>(await h.session({ type: 'almanac-files' })).files
const errorOf = (r: WorkerResponse) => (r.ok ? 'ok' : `${r.error.code}/${r.error.reason}`)
const careersOf = async (h: H) => resultOf<{ careers: SavedCareerView[] }>(await h.session({ type: 'list-careers' })).careers
/** The build with another fingerprint and name, both written before its players. */
const variant = (text: string, from: { fingerprint: string; name: string }, fingerprint: string, name: string) => {
  const named = new RegExp(`"name":\\s*${JSON.stringify(from.name)}`)
  assert.ok(text.includes(from.fingerprint) && named.test(text))
  return text.replace(from.fingerprint, fingerprint).replace(named, `"name":${JSON.stringify(name)}`)
}
const small = (digit: string, name = SMALL_NAME) => variant(SMALL, { fingerprint: SMALL_FINGERPRINT, name: SMALL_NAME }, `sha256:${digit.repeat(64)}`, name)

/** PRT-052: a plain and a gzipped file open as the same almanac, kept on the device, and serve again after a reload with no network. */
export async function prt052(): Promise<void> {
  const h = hostOn()
  const plain = resultOf<Opened>(await open(h, SMALL))
  assert.deepEqual([plain.almanac.name, plain.almanac.repo, plain.almanac.commit, plain.almanac.fingerprint, plain.almanac.version], [SMALL_NAME, null, SMALL_FINGERPRINT, SMALL_FINGERPRINT, null])
  assert.deepEqual(plain.files.map((f) => [f.kind, f.name, f.file]), [['file', SMALL_NAME, { fingerprint: SMALL_FINGERPRINT, opened: '2026-01-01T00:00:00.000Z', used: false }]])
  const zipped = resultOf<Opened>(await open(h, new Blob([gzipSync(SMALL)]), 'almanac.json.gz'))
  assert.deepEqual(zipped.almanac, plain.almanac, 'a gzipped file is the same almanac')
  assert.equal(zipped.files.length, 1, 'the same almanac opened twice is kept once')
  const sizes = resultOf(await h.session({ type: 'world-sizes' }))
  // the reload: a new host over the same device
  const again = hostOn(h.banks)
  assert.equal((await filesNow(again)).length, 1)
  resultOf(await again.session({ type: 'use-almanac', almanac: { kind: 'official' } }))
  const used = resultOf<{ almanac: AlmanacRecord }>(await again.session({ type: 'use-almanac', almanac: { kind: 'file', fingerprint: SMALL_FINGERPRINT } }))
  assert.deepEqual(used.almanac, plain.almanac)
  assert.deepEqual(resultOf(await again.session({ type: 'world-sizes' })), sizes)
  assert.equal(errorOf(await again.session({ type: 'use-almanac', almanac: { kind: 'file', fingerprint: CAREER_FINGERPRINT } })), 'almanac/not-on-device')
  assert.deepEqual([h.asked(), again.asked()], [[], []], 'nothing asked of the network')
}

/** PRT-053: a file refused for each reason leaves the almanac in force and nothing on the device. */
export async function prt053(): Promise<void> {
  const h = hostOn()
  resultOf(await h.session({ type: 'use-almanac', almanac: { kind: 'official' } }))
  const official = resultOf<CoachListView>(await h.session({ type: 'coaches', seed: 'prt-053' }))
  const broken = structuredClone(STANDARD_FIXTURE) as { people: Record<string, { player: { attributes: { technical: { ballControl: number } } } }> }
  broken.people['ansel-morrowby-1931']!.player.attributes.technical.ballControl = 999
  const cases: [string, Blob | string][] = [
    ['almanac/too-large', Object.defineProperty(new Blob(['{}']), 'size', { value: MAX_BUILD_BYTES + 1 })],
    ['almanac/not-json', 'an almanac'],
    ['almanac/not-json', ''],
    ['almanac/not-json', new Blob([gzipSync(SMALL).subarray(0, 900)])],
    ['almanac/format', '{"format":"9.0"}'],
    ['almanac/invalid', JSON.stringify(broken)],
  ]
  for (const [wanted, file] of cases) assert.equal(errorOf(await open(h, file)), wanted)
  const full = memoryBankStore()
  full.put = async () => { throw new DOMException('the quota is spent', 'QuotaExceededError') }
  const noRoom = hostOn(full)
  assert.equal(errorOf(await open(noRoom, SMALL)), 'almanac/not-kept')
  assert.deepEqual([await filesNow(h), await filesNow(noRoom), await h.banks.keys()], [[], [], []])
  assert.deepEqual(resultOf<CoachListView>(await h.session({ type: 'coaches', seed: 'prt-053' })), official, 'the official almanac is still in force')
}

let career: Promise<{ h: H; careerId: string; text: string }> | undefined
/** a career on an opened file, its draft left as created, saved. */
const fileCareer = () => (career ??= (async () => {
  const text = variant(fs.readFileSync(ensureGameData().built, 'utf8'), PIN, CAREER_FINGERPRINT, CAREER_NAME)
  const h = hostOn()
  resultOf(await open(h, text))
  const coaches = resultOf<CoachListView>(await h.session({ type: 'coaches', seed: 'prt-054' }))
  const draw = resultOf<WorldDrawView>(await h.session({ type: 'world-draw', seed: 'prt-054' }))
  resultOf(await h.session({ type: 'new-career', clubId: draw.leagues[0]!.divisions[0]!.clubs[0]!.clubId, seed: 'prt-054', coachId: coaches.coaches[0]!.coachId, league: 0 }))
  assert.equal(resultOf<{ saved: boolean }>(await h.session({ type: 'save' })).saved, true)
  return { h, careerId: (await careersOf(h))[0]!.careerId, text }
})())

/**
 * PRT-054: a career's file stays while the career does and the career resumes on it after a reload; an unused file goes when the
 * player deletes it or opens another of its name.
 */
export async function prt054(): Promise<void> {
  const { h: first, careerId, text } = await fileCareer()
  const h = hostOn(first.banks, first.store)
  const [row] = await careersOf(h)
  assert.deepEqual(row!.bank, { kind: 'file', name: CAREER_NAME, version: null })
  const r = await h.session({ type: 'resume-career', careerId })
  assertOutgoing(r)
  const world = h.host.session() ? h.host.session()!.world : assert.fail(errorOf(r))
  assert.deepEqual([world.almanac!.repo, world.almanac!.commit, world.almanac!.fingerprint], [null, CAREER_FINGERPRINT, CAREER_FINGERPRINT])
  assert.throws(() => assert.deepEqual(validateWorld({ ...world, almanac: { ...world.almanac!, commit: `sha256:${'8'.repeat(64)}` } }), []), 'a file\'s record names its own fingerprint')
  resultOf(await h.session({ type: 'to-start' }))
  // deleting it does nothing, and a file that only borrows its fingerprint is refused
  const kept = resultOf<{ files: AlmanacEntryView[] }>(await h.session({ type: 'remove-almanac', fingerprint: CAREER_FINGERPRINT })).files
  assert.deepEqual(kept.map((f) => [f.name, f.file!.used]), [[CAREER_NAME, true]])
  assert.equal(errorOf(await open(h, small('7'))), 'almanac/changed')
  assert.equal(errorOf(await open(h, text)), 'ok', 'the same file opens again')
  // two files of one name, unused: the second takes the first's place, and one of a career's name leaves the career's
  resultOf(await open(h, small('1')))
  resultOf(await open(h, small('2')))
  assert.deepEqual((await filesNow(h)).map((f) => f.file!.fingerprint), [`sha256:${'2'.repeat(64)}`, CAREER_FINGERPRINT])
  resultOf(await open(h, small('3', CAREER_NAME)))
  assert.equal((await filesNow(h)).length, 3)
  // a download's clean-up leaves the files, and the career deleted its file can go
  await h.banks.put(bankKey('some-one/some-bank', 'a'.repeat(40)), new Uint8Array([1]))
  resultOf(await h.session({ type: 'delete-career', careerId }))
  assert.equal((await filesNow(h)).length, 3)
  assert.equal((await h.banks.keys()).some((k) => k.includes('some-bank')), false)
  for (const f of await filesNow(h)) resultOf(await h.session({ type: 'remove-almanac', fingerprint: f.file!.fingerprint }))
  assert.deepEqual(await h.banks.keys(), [])
  assert.deepEqual(h.asked(), [])
  career = undefined
}

/** PRT-055: a career imported on a device without its file is refused `no-file` and stays; the file opened there, it resumes. */
export async function prt055(): Promise<void> {
  const { h, careerId, text } = await fileCareer()
  const { exported } = resultOf<{ exported: { bytes: Uint8Array } }>(await h.session({ type: 'export-career', careerId }))
  const other = hostOn()
  const { staged } = resultOf<{ staged: { bank: unknown } }>(await other.session({ type: 'check-import', bytes: exported.bytes }))
  assert.deepEqual(staged.bank, { kind: 'file', name: CAREER_NAME, version: null })
  const { imported } = resultOf<{ imported: { careerId: string } }>(await other.session({ type: 'import-career' }))
  for (const download of [false, true]) assert.equal(errorOf(await other.session({ type: 'resume-career', careerId: imported.careerId, download })), 'almanac/no-file')
  assert.equal((await careersOf(other)).length, 1)
  resultOf(await open(other, new Blob([gzipSync(text)])))
  assert.deepEqual((await filesNow(other)).map((f) => f.file!.used), [true])
  resultOf(await other.session({ type: 'resume-career', careerId: imported.careerId }))
  assert.equal(await other.banks.get(fileKey(CAREER_FINGERPRINT)) !== null, true)
  assert.deepEqual(other.asked(), [])
}

/** PRT-056: the requests' malformed shapes, refused by the decoder. */
export function prt056(): void {
  const refusal = (body: Record<string, unknown>) => {
    const r = decodeRequest({ v: 1, id: 1, kind: 'session', body })
    return 'code' in r ? `${r.code}/${r.reason}` : 'accepted'
  }
  const file = new Blob(['{}']), fingerprint = SMALL_FINGERPRINT
  const cases: [Record<string, unknown>, string][] = [
    [{ type: 'open-almanac', file, name: '' }, 'accepted'],
    [{ type: 'open-almanac', file }, 'protocol/shape'],
    [{ type: 'open-almanac', file: '{}', name: 'a' }, 'protocol/invalid-field'],
    [{ type: 'open-almanac', file: new Uint8Array(3), name: 'a' }, 'protocol/invalid-field'],
    [{ type: 'open-almanac', file, name: 'a'.repeat(201) }, 'protocol/invalid-field'],
    [{ type: 'open-almanac', file, name: 'a', extra: 1 }, 'protocol/shape'],
    [{ type: 'almanac-files' }, 'accepted'],
    [{ type: 'almanac-files', extra: 1 }, 'protocol/shape'],
    [{ type: 'remove-almanac', fingerprint }, 'accepted'],
    [{ type: 'remove-almanac', fingerprint: 'sha256:1' }, 'protocol/invalid-field'],
    [{ type: 'remove-almanac' }, 'protocol/shape'],
    [{ type: 'use-almanac', almanac: { kind: 'file', fingerprint } }, 'accepted'],
    [{ type: 'use-almanac', almanac: { kind: 'file' } }, 'protocol/shape'],
    [{ type: 'use-almanac', almanac: { kind: 'file', fingerprint: '../x' } }, 'protocol/invalid-field'],
  ]
  for (const [body, wanted] of cases) assert.equal(refusal(body), wanted, `${JSON.stringify(body)}`)
}

/** PRT-057: the passage from the editor hears one origin, its opener and one message, and posts to that origin alone. */
export function prt057(): void {
  const ORIGIN = 'https://editor.example.org'
  const start = (hash: string, origin = ORIGIN, opened = true) => {
    const posted: { message: unknown; origin: string }[] = [], taken: EditorAlmanac[] = [], heard: Record<string, ((e: never) => void)[]> = {}
    const opener = { postMessage: (message: unknown, to: string) => { posted.push({ message, origin: to }) } }
    const win: EditorWindow = {
      opener: opened ? opener : null, location: { hash, pathname: '/', search: '?seed=a' },
      history: { state: null, replaceState: (_s, _u, url) => { assert.equal(url, '/?seed=a'); win.location.hash = '' } },
      addEventListener: (type, f) => { (heard[type] ??= []).push(f) },
    }
    let reply: ((ok: boolean, message?: string) => void) | null = null
    listenEditor((a, r) => { taken.push(a); reply = r }, win, origin)
    const send = (data: unknown, from: { origin?: string; source?: unknown } = {}) => { for (const f of heard.message ?? []) f({ data, origin: ORIGIN, source: opener, ...from } as never) }
    return { posted, taken, win, send, heard, reply: (ok: boolean, m?: string) => reply!(ok, m) }
  }
  const almanac = { type: 'fr-almanac', v: 1, name: ' My bank ', bytes: new TextEncoder().encode('{}').buffer }
  const ready = { message: { type: 'fr-almanac-ready', v: 1 }, origin: ORIGIN }
  const p = start(EDITOR_HASH)
  assert.deepEqual(p.posted, [ready])
  p.send(almanac, { origin: 'https://elsewhere.example.org' })
  p.send(almanac, { source: {} })
  p.send(almanac, { source: null })
  p.send({ ...almanac, type: 'other' })
  p.send(null)
  assert.deepEqual([p.taken.length, p.posted.length], [0, 1], 'another origin, another window and another message are not heard')
  p.send(almanac)
  assert.deepEqual(p.taken.map((a) => a.name), ['My bank'])
  assert.equal(p.win.location.hash, '', 'a reload asks for nothing')
  p.send(almanac)
  assert.equal(p.taken.length, 1, 'one almanac for one opening')
  p.reply(true)
  p.reply(false, 'why')
  assert.deepEqual(p.posted.slice(1), [{ message: { type: 'fr-almanac-received', v: 1, ok: true }, origin: ORIGIN }, { message: { type: 'fr-almanac-received', v: 1, ok: false, message: 'why' }, origin: ORIGIN }])
  p.win.location.hash = EDITOR_HASH
  p.heard.hashchange![0]!(undefined as never)
  assert.deepEqual(p.posted.at(-1), ready, 'the editor points the open game at the address again')
  for (const bad of [{ v: 2 }, { name: 3 }, { name: '  ' }, { bytes: 'text' }, { bytes: new ArrayBuffer(0) }]) {
    const b = start(EDITOR_HASH)
    b.send({ ...almanac, ...bad })
    assert.deepEqual([b.taken.length, b.posted.at(-1)!.message], [0, { type: 'fr-almanac-received', v: 1, ok: false, message: 'malformed message' }])
  }
  for (const off of [start(''), start(EDITOR_HASH, ORIGIN, false)]) {
    off.send(almanac)
    assert.deepEqual([off.posted, off.taken], [[], []], 'with no address or no opener nothing is posted or taken')
  }
  assert.deepEqual(start(EDITOR_HASH, '').heard, {}, 'a build with no editor\'s origin listens to nothing')
}
