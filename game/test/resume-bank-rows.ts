// a career resumes on its own DNA bank (specs/protocol.tsv PRT-029…PRT-033; PRT-040 when the bank has published a newer release). A
// career on a community bank, saved and then resumed on a new host over the same device, as after a reload, opens on the bank kept
// on the device at New Career, with no new download; a career on the official bank opens on it after a community bank was chosen; a
// bank missing on the device is asked for, then downloaded at the recorded commit, or refused with the reason while the career
// stays saved; and no text about the bank a career is grown from says "almanac". GitHub never answers: the community bank is the
// official almanac's build served under an invented repository with an invented fingerprint, as rows serve it (almanac-rows.ts),
// and the official bank is the fixture's synthetic pack.
import assert from 'node:assert/strict'
import fs from 'node:fs'

import { buildPackIndex, worldHash, type CareerView, type CoachListView, type LegendCareerView, type WorldDrawView } from '@football-reborn/engine'

import { ensureGameData } from '../../scripts/official-almanac.ts'
import { en } from '../src/i18n/en.ts'
import { LOCAL_EN } from '../src/i18n/local-almanac.ts'
import { bankKey, type BankStore } from '../src/persistence/bank-store.ts'
import { MemoryStore } from '../src/persistence/memory-store.ts'
import { createAlmanacSource } from '../src/worker/almanac-source.ts'
import { assertOutgoing } from '../src/worker/host.ts'
import type { HostDeps } from '../src/worker/host.ts'
import type { AlmanacListView, AlmanacRecord, Response as WorkerResponse, SavedCareerView } from '../src/worker/protocol.ts'
import { testCoach } from '../../packages/engine/test/synthetic-pack.ts'
import { SEARCH_URL } from '../src/worker/almanac-source.ts'
import { COMMIT, COMMIT_URL, LATEST_URL, MANIFEST_URL, PIN, RAW_URL, RELEASES, SEARCH_ANSWER, STANDARD_FIXTURE, files, jsonAnswer, recordedFetch, releases, type Answer } from './almanac-rows.ts'
import { fixtureHost, resultOf, syntheticPack } from './fixture.ts'
import { memoryBankStore } from './memory-bank-store.ts'

/** The invented community bank: its repository in the recorded search, its release's tag, the fingerprint its build carries. */
export const REPO = 'pitchside-archive/amateur-league-almanac'
const TAG = 'v2.1'
export const BANK_FINGERPRINT = `sha256:${'5'.repeat(64)}`

/** The invented community bank's name, its build's manifest's. */
export const BANK_NAME = 'Amateur League Legends'

/** The official almanac's build as the community bank's: its own fingerprint replaced by `fingerprint`, its manifest's name by BANK_NAME. */
function bankBytes(fingerprint = BANK_FINGERPRINT): string {
  const text = fs.readFileSync(ensureGameData().built, 'utf8')
  const named = `"name": ${JSON.stringify(PIN.name)}`
  assert.ok(text.includes(PIN.fingerprint) && text.indexOf(named) < text.indexOf('"people"'), 'the official build names its fingerprint and its manifest its name')
  return text.replace(PIN.fingerprint, fingerprint).replace(named, `"name": ${JSON.stringify(BANK_NAME)}`)
}
let bytes: string | undefined
const bank = () => (bytes ??= bankBytes())

/** A host over `store` and `banks` whose GitHub answers `table`, with the shipped pin; the look-ahead never runs, so only `save` writes. */
function hostOn(store: MemoryStore, table: Record<string, Answer>, banks: BankStore = memoryBankStore(), deps: Partial<HostDeps> = {}, localUrl: string | null = null) {
  const f = recordedFetch(files(table))
  const h = fixtureHost({ ...deps, store, banks, beforeLookAhead: () => new Promise<void>(() => {}), almanacs: createAlmanacSource({ fetch: f.get, base: '/data', localUrl }) })
  return { ...h, calls: f.calls, github: () => f.calls.filter((c) => !c.url.startsWith('/data/')).map((c) => c.url) }
}
/** GitHub as at the moment of choice: the release, its tag's commit and the bank's build at that commit. */
const atChoice = (): Record<string, Answer> => ({ ...releases(), [COMMIT_URL(REPO, TAG)]: new Response(`${COMMIT}\n`), [RAW_URL(REPO, COMMIT)]: new Response(bank()) })
const errorOf = (r: WorkerResponse) => (r.ok ? 'ok' : `${r.error.code}/${r.error.reason}`)
const careersOf = async (h: ReturnType<typeof hostOn>): Promise<SavedCareerView[]> => {
  const r = await h.session({ type: 'list-careers' })
  assertOutgoing(r)
  return resultOf<{ careers: SavedCareerView[] }>(r).careers
}

/** A copy of a store's records, so each row starts from the same saved careers. */
function copyOf(store: MemoryStore): MemoryStore {
  const c = new MemoryStore()
  for (const name of ['snapshots', 'careers', 'counters'] as const) for (const [k, v] of store.data[name]) c.data[name].set(k, structuredClone(v))
  return c
}

/** A copy of a device's kept banks. */
function copyBanks(banks: ReturnType<typeof memoryBankStore>) {
  const c = memoryBankStore()
  for (const [k, v] of banks.builds) c.builds.set(k, v.slice())
  return c
}

interface Saved {
  store: MemoryStore; banks: ReturnType<typeof memoryBankStore>; careerId: string; record: AlmanacRecord; coaches: CoachListView; legend: LegendCareerView; dnaId: number
}
let saved: Promise<Saved> | undefined
/**
 * A career on the community bank, its draft left as created, saved on a memory store; with the bank's coach list on the career's
 * seed and a legend's real career, as the host that started it answers them.
 */
function communityCareer(): Promise<Saved> {
  return (saved ??= (async () => {
    const store = new MemoryStore(), banks = memoryBankStore()
    const h = hostOn(store, atChoice(), banks)
    const record = resultOf<{ almanac: AlmanacRecord }>(await h.session({ type: 'use-almanac', almanac: { kind: 'github', repo: REPO } })).almanac
    assert.deepEqual([record.name, record.fingerprint], [BANK_NAME, BANK_FINGERPRINT])
    const coaches = resultOf<CoachListView>(await h.session({ type: 'coaches', seed: 'prt-029' }))
    const draw = resultOf<WorldDrawView>(await h.session({ type: 'world-draw', seed: 'prt-029' }))
    const clubId = draw.leagues[0]!.divisions[0]!.clubs[0]!.clubId
    resultOf(await h.session({ type: 'new-career', clubId, seed: 'prt-029', coachId: coaches.coaches[0]!.coachId, league: 0 }))
    assert.equal(resultOf<{ saved: boolean }>(await h.session({ type: 'save' })).saved, true)
    const [careerId] = [...store.data.careers.keys()] as string[]
    const dnaId = Object.values(h.host.session()!.world.clones)[0]!.dnaId
    const legend = resultOf<LegendCareerView>(await h.session({ type: 'legend-career', dnaId }))
    return { store, banks, careerId: careerId!, record, coaches, legend, dnaId }
  })())
}

/**
 * PRT-029: a career on a community bank, the page reloaded: the bank downloaded at New Career is on the device, by its repository
 * and commit; the career's row names the bank with its version, and the career resumes on it with nothing asked of GitHub.
 */
export async function prt029(): Promise<void> {
  const { store: kept, banks: keptBanks, careerId, record, coaches, legend, dnaId } = await communityCareer()
  assert.deepEqual([...keptBanks.builds.keys()], [bankKey(REPO, COMMIT)], 'the bank is kept on the device by its repository and commit')
  const store = copyOf(kept), banks = copyBanks(keptBanks)
  // the reload: a new host over the same device, the official pack loaded, GitHub answering nothing
  const h = hostOn(store, {}, banks)
  const [row] = await careersOf(h)
  assert.deepEqual(row!.bank, { kind: 'github', name: record.name, version: record.version }, 'the row names the career\'s bank and its version')
  assert.equal('packChanged' in row!, false, 'no row says the career was played on another bank')
  const r = await h.session({ type: 'resume-career', careerId })
  assertOutgoing(r)
  const resumed = resultOf<{ resumed: { almanac: AlmanacRecord | null; bank: unknown; fellBack: boolean }; career: CareerView }>(r)
  assert.deepEqual(resumed.resumed.almanac, record)
  assert.deepEqual(resumed.resumed.bank, { kind: 'github', name: record.name, version: record.version })
  assert.equal(resumed.resumed.fellBack, false)
  assert.deepEqual(h.github(), [], 'no new download')
  assert.deepEqual(h.pushes.filter((p) => p.push === 'bank-progress'), [], 'no download shown')
  const s = h.host.session()!
  assert.equal(s.pack.fingerprint, BANK_FINGERPRINT, 'the career plays on its bank')
  assert.deepEqual(s.world.almanac, record)
  // what New Career's views and the Almanac read after the resume is the career's bank
  assert.deepEqual(resultOf<CoachListView>(await h.session({ type: 'coaches', seed: 'prt-029' })), coaches)
  assert.deepEqual(resultOf<LegendCareerView>(await h.session({ type: 'legend-career', dnaId })), legend)
  assert.deepEqual(resultOf<{ almanacs: AlmanacListView }>(await h.session({ type: 'almanac-list' })).almanacs.chosen, record)
  // saved again, the career's next load opens on the same bank, from the device
  assert.equal(resultOf<{ saved: boolean }>(await h.session({ type: 'save' })).saved, true)
  const again = hostOn(store, {}, banks)
  resultOf(await again.session({ type: 'resume-career', careerId }))
  assert.equal(again.host.session()!.pack.fingerprint, BANK_FINGERPRINT)
  assert.deepEqual(again.github(), [])
}

/**
 * PRT-033: a career on a community bank too small for the four-league world: its world of the bank's suggested size, the players,
 * coaches and clubs the bank lacks generated from the seed with the official bank's profiles. After the reload it resumes on the
 * bank kept on the device, with nothing asked of GitHub, on the pack it was played on, and plays its next day as before.
 */
export async function prt033(): Promise<void> {
  const game = ensureGameData(), official = buildPackIndex(JSON.parse(fs.readFileSync(game.runtime, 'utf8')), 'official')
  const clubs = JSON.parse(fs.readFileSync(game.clubs, 'utf8'))
  const deps: Partial<HostDeps> = { loadPack: async () => official, loadClubs: async () => clubs }
  const small: Record<string, Answer> = { ...releases(), [COMMIT_URL(REPO, TAG)]: new Response(`${COMMIT}\n`), [RAW_URL(REPO, COMMIT)]: new Response(JSON.stringify(STANDARD_FIXTURE)) }
  const store = new MemoryStore(), banks = memoryBankStore()
  const h = hostOn(store, small, banks, deps)
  const record = resultOf<{ almanac: AlmanacRecord }>(await h.session({ type: 'use-almanac', almanac: { kind: 'github', repo: REPO } })).almanac
  assert.equal(record.fingerprint, STANDARD_FIXTURE.fingerprint)
  const draw = resultOf<WorldDrawView>(await h.session({ type: 'world-draw', seed: 'prt-033' }))
  assert.equal(draw.leagues.length, 2, 'the bank\'s suggested size')
  const coaches = resultOf<CoachListView>(await h.session({ type: 'coaches', seed: 'prt-033' }))
  resultOf(await h.session({ type: 'new-career', clubId: draw.suggested, seed: 'prt-033', coachId: coaches.coaches[0]!.coachId, league: 0 }))
  resultOf(await h.command({ type: 'auto-complete-draft' }))
  assert.equal(resultOf<{ saved: boolean }>(await h.session({ type: 'save' })).saved, true)
  const played = h.host.session()!
  assert.notEqual(played.pack.fingerprint, record.fingerprint, 'the pack holds what the size generated')
  assert.deepEqual([...banks.builds.keys()], [bankKey(REPO, COMMIT)])
  const [careerId] = [...store.data.careers.keys()] as string[]
  // the reload: a new host over the same device, the official pack loaded, GitHub answering nothing
  const fresh = hostOn(copyOf(store), {}, copyBanks(banks), deps)
  const [row] = await careersOf(fresh)
  assert.deepEqual(row!.bank, { kind: 'github', name: record.name, version: record.version })
  const r = await fresh.session({ type: 'resume-career', careerId: careerId! })
  assertOutgoing(r)
  const resumed = resultOf<{ resumed: { almanac: AlmanacRecord | null }; career: CareerView }>(r)
  assert.deepEqual(resumed.resumed.almanac, record)
  assert.deepEqual([resumed.career.areas.length, resumed.career.secunda], [2, false])
  assert.deepEqual(fresh.github(), [], 'no new download')
  assert.deepEqual(fresh.pushes.filter((p) => p.push === 'bank-progress'), [], 'no download shown')
  const s = fresh.host.session()!
  assert.equal(s.pack.fingerprint, played.pack.fingerprint, 'the career plays on the pack it was played on')
  assert.equal(worldHash(s.world), worldHash(played.world))
  for (const x of [h, fresh]) resultOf(await x.command({ type: 'advance-window-day' }))
  assert.equal(worldHash(fresh.host.session()!.world), worldHash(h.host.session()!.world), 'the next day plays as on the first host')
}

/** PRT-030: a career on the official bank resumes on it after a community bank was chosen for another career. */
export async function prt030(): Promise<void> {
  const store = new MemoryStore()
  const h = hostOn(store, atChoice())
  const coachId = testCoach(syntheticPack())
  resultOf(await h.session({ type: 'new-career', clubId: syntheticPack().league.clubIds[3], seed: 'prt-030', coachId }))
  assert.equal(resultOf<{ saved: boolean }>(await h.session({ type: 'save' })).saved, true)
  const [careerId] = [...store.data.careers.keys()] as string[]
  const dnaId = Object.values(h.host.session()!.world.clones)[0]!.dnaId
  const official = h.host.session()!.world.almanac
  assert.equal(official?.repo, PIN.repo)
  // what the official bank answers, on a host that never chose another
  const plain = hostOn(new MemoryStore(), {})
  const coaches = resultOf<CoachListView>(await plain.session({ type: 'coaches', seed: 'prt-030' }))
  const legend = resultOf<LegendCareerView>(await plain.session({ type: 'legend-career', dnaId }))
  // the community bank chosen at New Career, for another career
  resultOf(await h.session({ type: 'use-almanac', almanac: { kind: 'github', repo: REPO } }))
  assert.notDeepEqual(resultOf<CoachListView>(await h.session({ type: 'coaches', seed: 'prt-030' })), coaches, 'the community bank answers its own coaches')
  const before = h.github().length
  const [row] = await careersOf(h)
  assert.deepEqual(row!.bank, { kind: 'official', name: PIN.name, version: PIN.version })
  const r = resultOf<{ resumed: { almanac: AlmanacRecord | null; bank: unknown } }>(await h.session({ type: 'resume-career', careerId: careerId! }))
  assert.deepEqual(r.resumed.almanac, official)
  assert.deepEqual(r.resumed.bank, { kind: 'official', name: PIN.name, version: PIN.version })
  assert.equal(h.github().length, before, 'the official bank is the game\'s own: nothing asked of GitHub')
  assert.equal(h.host.session()!.pack.fingerprint, PIN.fingerprint, 'the career plays on the official bank')
  assert.deepEqual(resultOf<CoachListView>(await h.session({ type: 'coaches', seed: 'prt-030' })), coaches, 'the coaches read on the official bank')
  assert.deepEqual(resultOf<LegendCareerView>(await h.session({ type: 'legend-career', dnaId })), legend, 'the legends read on the official bank')
  assert.equal(resultOf<{ almanacs: AlmanacListView }>(await h.session({ type: 'almanac-list' })).almanacs.chosen?.repo, PIN.repo)
}

/**
 * PRT-031: a career whose bank is not on this device: resume asks for it (`almanac/not-on-device`) and asks GitHub nothing; resumed
 * with `download`, the bank is fetched at the recorded commit, its progress pushed, checked, kept and opened. A download that cannot
 * be done (no network, the repository gone, a build at the commit whose fingerprint is not the save's) is refused with the reason,
 * opens nothing and keeps nothing; the career stays listed with its bank, and Delete removes it.
 */
export async function prt031(): Promise<void> {
  const { store: kept, careerId, record } = await communityCareer()
  const view = { kind: 'github', name: record.name, version: record.version }
  {
    const banks = memoryBankStore()
    const h = hostOn(copyOf(kept), { [RAW_URL(REPO, COMMIT)]: new Response(bank()) }, banks)
    const asked = await h.session({ type: 'resume-career', careerId })
    assertOutgoing(asked)
    assert.equal(errorOf(asked), 'almanac/not-on-device')
    assert.deepEqual([h.github(), h.host.session()], [[], null], 'asked for: nothing downloaded, nothing opened')
    const r = await h.session({ type: 'resume-career', careerId, download: true })
    assertOutgoing(r)
    assert.deepEqual(resultOf<{ resumed: { bank: unknown } }>(r).resumed.bank, view)
    assert.deepEqual(h.github(), [RAW_URL(REPO, COMMIT)], 'downloaded once, at the commit the save records')
    const progress = h.pushes.flatMap((p) => (p.push === 'bank-progress' ? [p] : []))
    assert.deepEqual([...new Set(progress.map((p) => p.stage))], ['download', 'check'], 'the download, then its check')
    assert.equal(progress.at(-1)!.received, Buffer.byteLength(bank()), 'every byte received')
    for (const p of progress) assertOutgoing(p)
    assert.equal(h.host.session()!.pack.fingerprint, BANK_FINGERPRINT, 'the career plays on its bank')
    assert.deepEqual([...banks.builds.keys()], [bankKey(REPO, COMMIT)], 'and the bank is kept')
  }
  const store = copyOf(kept), banks = memoryBankStore()
  const cases: [string, Record<string, Answer>, string, RegExp][] = [
    ['no network', { [RAW_URL(REPO, COMMIT)]: new TypeError('fetch failed') }, 'almanac/unreachable', /could not be reached/],
    ['the repository gone', {}, 'almanac/missing', /has no build\/almanac\.json/],
    ['a build that no longer matches', { [RAW_URL(REPO, COMMIT)]: new Response(bankBytes(PIN.fingerprint)) }, 'almanac/changed', new RegExp(`${PIN.fingerprint}.*${BANK_FINGERPRINT}|${BANK_FINGERPRINT}.*${PIN.fingerprint}`)],
  ]
  let last: ReturnType<typeof hostOn> | undefined
  for (const [what, table, error, message] of cases) {
    const h = (last = hostOn(store, table, banks))
    const r = await h.session({ type: 'resume-career', careerId, download: true })
    assertOutgoing(r)
    assert.equal(errorOf(r), error, what)
    assert.match(r.ok ? '' : r.error.details?.message ?? '', message, what)
    assert.equal(h.host.session(), null, `${what}: no career opened`)
    assert.equal(banks.builds.size, 0, `${what}: nothing kept`)
    const [row] = await careersOf(h)
    assert.deepEqual([row!.careerId, row!.bank], [careerId, view], `${what}: the career stays listed with its bank`)
  }
  resultOf(await last!.session({ type: 'delete-career', careerId }))
  assert.deepEqual(await careersOf(last!), [])
  assert.equal(store.data.snapshots.size, 0, 'its saves are gone')
}

/** the bank's newer release, published after the career was started: its tag and name, its tag's commit, the fingerprint its build
 *  carries. */
const NEWER = { tag: 'v2.2', name: 'Amateur League 2.2', commit: 'd00d1e5e1ec7ed0f0123456789abcdef01234567', fingerprint: `sha256:${'6'.repeat(64)}` }
/** GitHub once the bank has published NEWER: the search, NEWER as its latest release with its manifest at NEWER's tag, NEWER's commit and
 *  build, and the build at the career's commit, still there. */
const afterNewer = (): Record<string, Answer> => ({
  [SEARCH_URL]: jsonAnswer(SEARCH_ANSWER), ...releases(),
  [LATEST_URL(REPO)]: jsonAnswer({ ...RELEASES.latest[REPO], tag_name: NEWER.tag, name: NEWER.name }),
  [MANIFEST_URL(REPO, NEWER.tag)]: new Response(JSON.stringify(RELEASES.manifests[`${REPO}@${TAG}`]), { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } }),
  [COMMIT_URL(REPO, NEWER.tag)]: new Response(`${NEWER.commit}\n`), [RAW_URL(REPO, NEWER.commit)]: new Response(bankBytes(NEWER.fingerprint)),
  [RAW_URL(REPO, COMMIT)]: new Response(bank()),
})

/**
 * PRT-040: the bank has published a newer release since the career was started (another tag, commit and fingerprint). The career
 * resumes on its own release: from the device with nothing asked of GitHub; on a device without it, downloaded at the commit its
 * save records, never at the newer release's; page 140 lists the newer release for New Career, and a new career on it leaves this
 * one on its own.
 */
export async function prt040(): Promise<void> {
  const { store: kept, banks: keptBanks, careerId, record } = await communityCareer()
  const view = { kind: 'github', name: record.name, version: record.version }
  assert.deepEqual([record.version, record.commit], ['Amateur League 2.1', COMMIT])
  {
    const banks = copyBanks(keptBanks), h = hostOn(copyOf(kept), afterNewer(), banks)
    const [row] = await careersOf(h)
    assert.deepEqual(row!.bank, view, 'the row names the career\'s own release')
    const r = resultOf<{ resumed: { almanac: AlmanacRecord | null; bank: unknown } }>(await h.session({ type: 'resume-career', careerId }))
    assert.deepEqual([r.resumed.almanac, r.resumed.bank], [record, view])
    assert.deepEqual(h.github(), [], 'from the device: nothing asked of GitHub, its releases included')
    assert.equal(h.host.session()!.pack.fingerprint, BANK_FINGERPRINT, 'the career plays on its own release')
    assert.deepEqual([...banks.builds.keys()], [bankKey(REPO, COMMIT)])
  }
  const store = copyOf(kept), banks = memoryBankStore(), h = hostOn(store, afterNewer(), banks)
  assert.equal(errorOf(await h.session({ type: 'resume-career', careerId })), 'almanac/not-on-device')
  const r = resultOf<{ resumed: { almanac: AlmanacRecord | null } }>(await h.session({ type: 'resume-career', careerId, download: true }))
  assert.deepEqual(r.resumed.almanac, record)
  assert.deepEqual(h.github(), [RAW_URL(REPO, COMMIT)], 'downloaded once, at the commit the save records, and nothing of the newer release')
  assert.equal(h.host.session()!.pack.fingerprint, BANK_FINGERPRINT, 'the career opens on the save\'s fingerprint')
  assert.deepEqual([...banks.builds.keys()], [bankKey(REPO, COMMIT)])
  // page 140, for New Career: the newer release listed, the bank in force still the career's
  const list = resultOf<{ almanacs: AlmanacListView }>(await h.session({ type: 'almanac-list' })).almanacs
  assert.equal(list.entries.find((e) => e.repo === REPO)?.version, NEWER.name, 'page 140 lists the newer release')
  assert.deepEqual(list.chosen, record)
  // a new career on the newer release, then this career again: each on its own release, both kept on the device
  const newer = resultOf<{ almanac: AlmanacRecord }>(await h.session({ type: 'use-almanac', almanac: { kind: 'github', repo: REPO } })).almanac
  assert.deepEqual([newer.version, newer.commit, newer.fingerprint], [NEWER.name, NEWER.commit, NEWER.fingerprint])
  assert.deepEqual([...banks.builds.keys()].sort(), [bankKey(REPO, COMMIT), bankKey(REPO, NEWER.commit)].sort())
  const again = hostOn(store, {}, banks)
  const back = resultOf<{ resumed: { almanac: AlmanacRecord | null } }>(await again.session({ type: 'resume-career', careerId }))
  assert.deepEqual(back.resumed.almanac, record)
  assert.equal(again.host.session()!.pack.fingerprint, BANK_FINGERPRINT, 'the career still plays on its own release')
  assert.deepEqual(again.github(), [])
}

/** The keys of the texts about the bank a career is grown from: Start, pages 140 and 145, page 140's refusals, the loading lines, Home's notice. */
export const BANK_TEXT = /^(start\.|almanacs\.|size\.|home\.resumed|loading\.|almanac\.(unreachable|no-release|missing|too-large|not-json|format|invalid|local|unlisted|changed|not-on-device)$)/

/** PRT-032: no text about the bank a career is grown from says "almanac"; the Almanac keeps its name. */
export function prt032(): void {
  const copy: Record<string, string> = { ...en, ...LOCAL_EN }   // the local almanac's copy beside the catalogue, as t reads them
  const keys = Object.keys(copy).filter((k) => BANK_TEXT.test(k))
  assert.ok(keys.length > 30, `${keys.length} texts`)
  const said = keys.filter((k) => /almanac/i.test(copy[k].replace(/\{[^}]+\}/g, '')))
  assert.deepEqual(said, [], 'texts that call the bank an almanac')
  for (const gone of ['start.career-pack', 'home.resumed-pack', 'home.resumed-pack-named', 'home.resumed-missing']) assert.equal(gone in en, false, gone)
  assert.equal('almanacs.official-note' in en, false, 'almanacs.official-note')
  assert.deepEqual([en['home.almanac'], en['almanac.title']], ['Almanac', 'Almanac'], 'the Almanac screen keeps its name')
}

/**
 * A career saved on the local almanac, whose record's repository and commit are both null. It resumes on a host that serves the local almanac, and is refused almanac/local on a host
 * that serves none.
 */
export async function localAlmanacCareer(): Promise<void> {
  const build = fs.readFileSync(ensureGameData().built)
  const table = { '/local/almanac.json': new Response(build) }
  const store = new MemoryStore(), banks = memoryBankStore()
  const h = hostOn(store, table, banks, {}, '/local/almanac.json')
  const record = resultOf<{ almanac: AlmanacRecord }>(await h.session({ type: 'use-almanac', almanac: { kind: 'local' } })).almanac
  assert.deepEqual([record.repo, record.commit], [null, null], 'the local almanac names no repository or commit')
  const coaches = resultOf<CoachListView>(await h.session({ type: 'coaches', seed: 'local-almanac' }))
  const draw = resultOf<WorldDrawView>(await h.session({ type: 'world-draw', seed: 'local-almanac' }))
  const clubId = draw.leagues[0]!.divisions[0]!.clubs[0]!.clubId
  resultOf(await h.session({ type: 'new-career', clubId, seed: 'local-almanac', coachId: coaches.coaches[0]!.coachId, league: 0 }))
  assert.equal(resultOf<{ saved: boolean }>(await h.session({ type: 'save' })).saved, true)
  const [careerId] = [...store.data.careers.keys()] as string[]
  assert.deepEqual(h.host.session()!.world.almanac, record)
  // a host that serves the local almanac resumes it as before, asking GitHub nothing
  const served = hostOn(copyOf(store), table, copyBanks(banks), {}, '/local/almanac.json')
  const [row] = await careersOf(served)
  assert.deepEqual(row!.bank, { kind: 'local', name: record.name, version: record.version })
  const resumed = resultOf<{ resumed: { almanac: AlmanacRecord | null; bank: unknown }; career: CareerView }>(await served.session({ type: 'resume-career', careerId: careerId! }))
  assert.deepEqual(resumed.resumed.almanac, record)
  assert.deepEqual(resumed.resumed.bank, { kind: 'local', name: record.name, version: record.version })
  assert.equal(served.host.session()!.pack.fingerprint, record.fingerprint)
  assert.deepEqual(served.github(), ['/local/almanac.json'], 'the local almanac read from this build, nothing asked of GitHub')
  // a host that serves none refuses the career almanac/local and opens nothing
  const unserved = hostOn(copyOf(store), {}, copyBanks(banks))
  const [row2] = await careersOf(unserved)
  assert.deepEqual(row2!.bank, { kind: 'local', name: record.name, version: record.version })
  const refused = await unserved.session({ type: 'resume-career', careerId: careerId! })
  assertOutgoing(refused)
  assert.equal(errorOf(refused), 'almanac/local')
  assert.match(refused.ok ? '' : refused.error.details?.message ?? '', /this build serves no local almanac/)
  assert.equal(unserved.host.session(), null)
  assert.deepEqual(unserved.github(), [])
}

/**
 * Every official release the game has pinned (game/official-almanac.json): its repository, name and version, and its build's
 * fingerprint. Each career's record names an invented commit.
 */
export const EARLIER_RELEASES: readonly { repo: string; name: string; version: string | null; fingerprint: string }[] = [
  { repo: 'football-reborn/official-almanac', name: 'Football Reborn Official Almanac', version: null, fingerprint: 'sha256:d0548b5c3b96d3ce4c4d561075af6ce877ff340d6ff0b5ff8d8e2e9cce590868' },
  { repo: 'football-reborn/official-almanac', name: 'Football Reborn Official Almanac', version: null, fingerprint: 'sha256:df9ec5e353801398fb276a810f0572f55e6971b62b4b83fa9cd4a05e5c863ae1' },
  { repo: 'football-reborn/made-up-legends', name: 'Football Reborn Official Almanac', version: 'v1.0', fingerprint: 'sha256:df9ec5e353801398fb276a810f0572f55e6971b62b4b83fa9cd4a05e5c863ae1' },
  { repo: 'football-reborn/made-up-legends', name: 'Made-Up Legends', version: 'v1.0', fingerprint: 'sha256:6bc881282737267eabb13e37a29edf2fc452839592b331e6413c42838d10e72b' },
  { repo: 'football-reborn/made-up-legends', name: 'Made-Up Legends', version: 'v1.1', fingerprint: 'sha256:d6905c4399d646e3f80bc656d950a423cbee8e00e4ea3194788ee4ef0077e417' },
  { repo: 'football-reborn/made-up-legends', name: 'Made-Up Legends', version: 'v1.2', fingerprint: 'sha256:d4cbc7c85f8ec72c70a399edd4337381efbec43ea4e7a00de54754e4aeaac709' },
  { repo: 'football-reborn/made-up-legends', name: 'Made-Up Legends', version: 'v1.3', fingerprint: 'sha256:d3f303010813141a260ec26b4d1063b8374d846f6db555704a69e87471284c0e' },
  { repo: 'football-reborn/made-up-legends', name: 'Made-Up Legends', version: 'v1.4', fingerprint: 'sha256:e034c27b1545de5500ba2887f6da19164706af54b7af394f7658ffcd7eec44dc' },
  { repo: 'football-reborn/made-up-legends', name: 'Made-Up Legends', version: 'v1.0', fingerprint: 'sha256:2a1e9cc9540b720343a77fff278c2cdcc8bc68288683ad796d71c6de6905e9c1' },
  // its 1.1, pinned until 1.2 shipped with every coach's formations.
  { repo: 'football-reborn/made-up-legends', name: 'Made-Up Legends', version: 'v1.1', fingerprint: 'sha256:25fa637f0c7060967f63ba6cb932efd74e143a8378c9ec844d77f2f9ffc5f9cc' },
  // its 1.2, pinned until 1.3 shipped with every coach's mentality.
  { repo: 'football-reborn/made-up-legends', name: 'Made-Up Legends', version: 'v1.2', fingerprint: 'sha256:3818b6eaf4e13fd2e3253feb7019c135f46bc405254ca02737f40f6e57af0f3e' },
  // its 1.3, pinned until the almanac started again from 1.0 with new values, names and careers.
  { repo: 'football-reborn/made-up-legends', name: 'Made-Up Legends', version: 'v1.3', fingerprint: 'sha256:de4f01ac5949e0791ab30cf7f5bd113da199be5fea0c3af50a357a8197bbc008' },
]

/**
 * PRT-042: a career begun on any earlier official release resumes on the release the game ships now. Each is started on a host
 * whose pin was that release; the host with the shipped pin lists it as the official bank, opens it with nothing asked of GitHub
 * and moves its record to the pin, its clones and club as they were.
 */
export async function prt042(): Promise<void> {
  const pin = PIN
  assert.deepEqual(pin.earlier, [...new Set(EARLIER_RELEASES.map((r) => r.fingerprint))], 'the pin lists every fingerprint pinned before it')
  assert.equal(pin.earlier.includes(pin.fingerprint), false, 'and not its own')
  const record: AlmanacRecord = { name: pin.name, repo: pin.repo, commit: pin.commit, fingerprint: pin.fingerprint, version: pin.version, description: pin.description }
  const official = { kind: 'official', name: pin.name, version: pin.version }
  const store = new MemoryStore(), coachId = testCoach(syntheticPack())
  type Played = { careerId: string; record: AlmanacRecord; clones: [string, number, unknown][]; clubId: unknown; clubs: string[] }
  const played: Played[] = []
  for (const [i, r] of EARLIER_RELEASES.entries()) {
    const then = { repo: r.repo, commit: (i + 1).toString(16).repeat(40), fingerprint: r.fingerprint, name: r.name, ...(r.version === null ? {} : { version: r.version, description: '' }) }
    const h = hostOn(store, { '/data/official-almanac.json': jsonAnswer(then) })
    resultOf(await h.session({ type: 'new-career', clubId: syntheticPack().league.clubIds[i % 4], seed: `prt-042-${i}`, coachId }))
    assert.equal(resultOf<{ saved: boolean }>(await h.session({ type: 'save' })).saved, true)
    const w = h.host.session()!.world
    assert.equal(w.almanac?.fingerprint, r.fingerprint, `${r.repo} ${r.version}: the career records its release`)
    const careerId = [...store.data.careers.keys()].map(String).find((k) => !played.some((p) => p.careerId === k))!
    played.push({ careerId, record: w.almanac!, clones: Object.values(w.clones).map((c) => [String(c.id), c.dnaId as number, structuredClone(c.name)]), clubId: w.userClubId, clubs: Object.keys(w.clubs) })
  }
  const h = hostOn(store, {})
  const rows = await careersOf(h)
  assert.equal(rows.length, EARLIER_RELEASES.length)
  for (const row of rows) assert.deepEqual(row.bank, official, `${row.careerId}: listed on the official bank`)
  for (const p of played) {
    const what = `${p.record.repo} ${p.record.version ?? p.record.fingerprint.slice(0, 15)}`
    const r = await h.session({ type: 'resume-career', careerId: p.careerId })
    assertOutgoing(r)
    assert.equal(errorOf(r), 'ok', what)
    const resumed = resultOf<{ resumed: { almanac: AlmanacRecord | null; bank: unknown } }>(r).resumed
    assert.deepEqual([resumed.almanac, resumed.bank], [record, official], `${what}: opened on the shipped release`)
    const s = h.host.session()!
    assert.equal(s.pack.fingerprint, pin.fingerprint, what)
    assert.deepEqual(s.world.almanac, record, `${what}: the record moved to the pin`)
    assert.deepEqual(Object.values(s.world.clones).map((c) => [String(c.id), c.dnaId as number, c.name]), p.clones, `${what}: the clones keep their DNA ids and names`)
    assert.deepEqual([s.world.userClubId, Object.keys(s.world.clubs)], [p.clubId, p.clubs], `${what}: the user's club and every club keep their ids`)
    assert.equal(resultOf<{ saved: boolean }>(await h.session({ type: 'save' })).saved, true)
  }
  assert.deepEqual(h.github(), [], 'nothing asked of GitHub, no old commit fetched')
  assert.deepEqual(h.pushes.filter((p) => p.push === 'bank-progress'), [], 'no download shown')
  const again = hostOn(store, {})
  for (const p of played) {
    resultOf(await again.session({ type: 'resume-career', careerId: p.careerId }))
    assert.deepEqual([again.host.session()!.pack.fingerprint, again.host.session()!.world.almanac], [pin.fingerprint, record])
  }
  assert.deepEqual(again.github(), [])
}
