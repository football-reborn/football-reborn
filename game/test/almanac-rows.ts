// The almanac rows PRT-021…PRT-028 and PRT-041, run by almanac.test.ts and specs/adapters/protocol.ts: New Career's list, its
// labels and the blocklist; the list with no network or a refused search; the local almanac; the download at the latest release's
// commit; each refusal with its reason; the career's record; each almanac's version and description in the list, asked at every
// opening, the kept check answering only when GitHub does not; the choice at the latest release asked fresh. GitHub never answers:
// game/test/fixtures/github-search.json is the search's answer in GitHub's shape, its items replaced by invented repositories;
// game/test/fixtures/github-releases.json holds the latest-release answers and the manifests at their tags, in GitHub's shape, with
// invented values; game/test/fixtures/standard-fixture-almanac.json is the build of the standard's fixture (open-football-almanac
// 0a4a3b6, the commit scripts/open-football-almanac.commit pins; fixtures/valid/build/almanac.json), and the official almanac's
// build plays a community almanac.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { buildPackIndex, worldShortfall, type CareerView, type CoachListView, type WorldDrawView } from '@football-reborn/engine'

import { ensureGameData } from '../../scripts/official-almanac.ts'
import { MAX_BUILD_BYTES, SEARCH_URL, createAlmanacSource, type CheckStore } from '../src/worker/almanac-source.ts'
import { assertOutgoing } from '../src/worker/host.ts'
import { LOCAL_COPY, LOCAL_EN } from '../src/i18n/local-almanac.ts'
import * as online from '../src/i18n/local-almanac.online.ts'
import { LAST_ALMANAC_KEY, OFFICIAL_CHOICE, readLastAlmanac, writeLastAlmanac } from '../src/stores/last-almanac.ts'
import type { AlmanacListView, AlmanacRecord, Response as WorkerResponse } from '../src/worker/protocol.ts'
import { testCoach } from '../../packages/engine/test/synthetic-pack.ts'
import { fixtureHost, resultOf, syntheticPack } from './fixture.ts'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const json = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'))
/** The search's recorded answer, the shipped pin, the standard's fixture build. */
export const SEARCH_ANSWER = json(path.join(HERE, 'fixtures/github-search.json'))
export const PIN = json(path.join(ROOT, 'game/official-almanac.json')) as { repo: string; commit: string; fingerprint: string; name: string; version: string; description: string; earlier: string[] }
/** The recorded latest-release answers, GitHub's 404 for a repository with none, and each manifest at its release's tag. */
export const RELEASES = json(path.join(HERE, 'fixtures/github-releases.json')) as {
  latest: Record<string, { tag_name: string; name: string }>; notFound: unknown; manifests: Record<string, unknown>
}
export const STANDARD_FIXTURE = json(path.join(HERE, 'fixtures/standard-fixture-almanac.json'))
/** The broken copies of the standard's fixture: a value off the format's range, and a format version this reader does not read. */
export function brokenCopy(kind: 'value' | 'version'): unknown {
  const d = structuredClone(STANDARD_FIXTURE)
  if (kind === 'value') d.people['ansel-morrowby-1931'].player.attributes.technical.ballControl = 999
  else d.formatVersion = '2.0'
  return d
}
export const BLOCKLIST = { blocked: ['blocked-author', 'Doodle-FC/Old-Almanac'] }
export const COMMIT = 'c0ffee5e1ec7ed0f0123456789abcdef01234567'
export const LATEST_URL = (repo: string) => `https://api.github.com/repos/${repo}/releases/latest`
export const COMMIT_URL = (repo: string, ref: string) => `https://api.github.com/repos/${repo}/commits/${encodeURIComponent(ref)}`
export const MANIFEST_URL = (repo: string, tag: string) => `https://raw.githubusercontent.com/${repo}/${tag}/manifest.json`
export const RAW_URL = (repo: string, commit: string) => `https://raw.githubusercontent.com/${repo}/${commit}/build/almanac.json`
const UNRELEASED = 'stray-boots/unreleased-almanac'

export type Answer = Response | Error | ((init?: RequestInit) => Response)
/** A fetch over a table of answers (a Response, a thrown Error, or a function of the request), recording each URL and its headers. */
export function recordedFetch(table: Record<string, Answer>) {
  const calls: { url: string; accept: string | null; ifNoneMatch?: string }[] = []
  const get = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input)
    const ifNoneMatch = new Headers(init?.headers).get('if-none-match')
    calls.push({ url, accept: new Headers(init?.headers).get('accept'), ...(ifNoneMatch === null ? {} : { ifNoneMatch }) })
    const a = table[url]
    if (a === undefined) return new Response('not found', { status: 404 })
    if (a instanceof Error) throw a
    return typeof a === 'function' ? a(init) : a.clone()
  }
  return { get: get as unknown as typeof fetch, calls }
}
export const jsonAnswer = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' }, ...init })
export const files = (extra: Record<string, Answer> = {}): Record<string, Answer> => ({
  '/data/official-almanac.json': jsonAnswer(PIN), '/data/almanac-blocklist.json': jsonAnswer(BLOCKLIST), ...extra,
})
const offline = () => new TypeError('fetch failed')
/** GitHub's answers to each recorded repository's latest release (404 for the one with none) and to its manifest at the tag. */
export const releases = (): Record<string, Answer> => ({
  ...Object.fromEntries(Object.entries(RELEASES.latest).map(([repo, r]) => [LATEST_URL(repo), jsonAnswer(r)])),
  [LATEST_URL(UNRELEASED)]: jsonAnswer(RELEASES.notFound, { status: 404 }),
  ...Object.fromEntries(Object.entries(RELEASES.manifests).map(([at, m]) => {
    const [repo, tag] = at.split('@') as [string, string]
    return [MANIFEST_URL(repo, tag), new Response(JSON.stringify(m), { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } })]
  })),
})
/** A store of release checks in memory, as IndexedDB keeps them in the worker. */
export function memoryStore(): CheckStore & { kept: Map<string, string> } {
  const kept = new Map<string, string>()
  return { kept, get: async (k) => kept.get(k) ?? null, set: async (k, v) => { kept.set(k, v) } }
}

function hostOver(table: Record<string, Answer>, localUrl: string | null = null, keep: { store?: CheckStore; now?: () => number } = {}) {
  const f = recordedFetch(table)
  return { ...fixtureHost({ almanacs: createAlmanacSource({ fetch: f.get, base: '/data', localUrl, ...keep }) }), calls: f.calls }
}
const listOf = async (h: ReturnType<typeof hostOver>): Promise<AlmanacListView> => {
  const r = await h.session({ type: 'almanac-list' })
  assertOutgoing(r)
  return resultOf<{ almanacs: AlmanacListView }>(r).almanacs
}
const errorOf = (r: WorkerResponse) => (r.ok ? 'ok' : `${r.error.code}/${r.error.reason}`)
const messageOf = (r: WorkerResponse) => (r.ok ? '' : r.error.details?.message ?? '')
const officialRecord: AlmanacRecord = {
  name: PIN.name, repo: PIN.repo, commit: PIN.commit, fingerprint: PIN.fingerprint, version: PIN.version, description: PIN.description,
}
const brief = (l: AlmanacListView) => l.entries.map((e) => [e.kind, e.repo, e.version, e.stars])
const searchCalls = (h: ReturnType<typeof hostOver>) => h.calls.filter((c) => c.url === SEARCH_URL).length

export async function prt021(): Promise<void> {
  const h = hostOver(files({ [SEARCH_URL]: jsonAnswer(SEARCH_ANSWER), ...releases() }))
  const list = await listOf(h)
  assert.deepEqual(brief(list), [
    ['official', PIN.repo, PIN.version, null],
    ['github', 'pitchside-archive/amateur-league-almanac', 'Amateur League 2.1', 27],
    ['github', 'doodle-fc/cartoon-cup-almanac', 'v0.3', 12],
    ['github', 'quiet-keeper/broken-almanac', 'First draft', 2],
  ])
  assert.equal(list.entries[0]!.name, PIN.name)
  assert.equal(list.search, 'ok')
  assert.equal(list.blocked, 2)
  assert.equal(list.unreleased, 1)
  assert.deepEqual(list.chosen, officialRecord)
  assert.deepEqual(h.calls.filter((c) => c.url === SEARCH_URL), [{ url: SEARCH_URL, accept: 'application/vnd.github+json' }])
  assert.ok(h.calls.every((c) => !c.url.includes('blocked-author') && !c.url.includes('old-almanac')), 'nothing asked of a blocked repository')
  await listOf(h)
  assert.equal(searchCalls(h), 2, 'one search per opening of the list')
}

export async function prt022(): Promise<void> {
  const rateLimit = { message: 'API rate limit exceeded for 203.0.113.7. (But here\'s the good news: Authenticated requests get a higher rate limit. Check out the documentation for more details.)', documentation_url: 'https://docs.github.com/rest/overview/resources-in-the-rest-api#rate-limiting' }
  const cases: [string, Answer, 'offline' | 'refused'][] = [
    ['no network', offline(), 'offline'],
    ['403 rate limit', jsonAnswer(rateLimit, { status: 403, headers: { 'x-ratelimit-remaining': '0' } }), 'refused'],
    ['429', jsonAnswer(rateLimit, { status: 429 }), 'refused'],
    ['200 not JSON', new Response('<html>', { status: 200 }), 'refused'],
  ]
  for (const [what, answer, search] of cases) {
    const list = await listOf(hostOver(files({ [SEARCH_URL]: answer })))
    assert.deepEqual(brief(list), [['official', PIN.repo, PIN.version, null]], what)
    assert.equal(list.search, search, what)
    assert.equal(list.blocked, 0, what)
  }
}

export async function prt023(): Promise<void> {
  const local = await listOf(hostOver(files({ [SEARCH_URL]: jsonAnswer(SEARCH_ANSWER), ...releases() }), '/local/almanac.json'))
  assert.deepEqual(local.entries.slice(0, 3).map((e) => e.kind), ['official', 'local', 'github'])
  assert.equal(local.entries[1]!.repo, null)
  const h = hostOver(files({ [SEARCH_URL]: jsonAnswer(SEARCH_ANSWER) }))
  const pub = await listOf(h)
  assert.ok(pub.entries.every((e) => e.kind !== 'local'), 'a build that serves no local almanac lists none')
  const r = await h.session({ type: 'use-almanac', almanac: { kind: 'local' } })
  assert.equal(errorOf(r), 'almanac/local')
  assert.ok(h.calls.every((c) => !c.url.includes('local')), 'a build that serves no local almanac asks for none')
}

/** The answers for `repo` at its latest release `tag`: the release, the tag's commit COMMIT, and the build at COMMIT, `build`. */
function released(repo: string, tag: string, build?: Answer): Record<string, Answer> {
  return {
    [LATEST_URL(repo)]: jsonAnswer({ ...RELEASES.latest['quiet-keeper/broken-almanac'], tag_name: tag, name: '' }),
    [COMMIT_URL(repo, tag)]: new Response(`${COMMIT}\n`, { status: 200 }),
    ...(build ? { [RAW_URL(repo, COMMIT)]: build } : {}),
  }
}
const bytesOf = (doc: unknown) => new Response(JSON.stringify(doc), { status: 200 })

export async function prt024(): Promise<void> {
  const repo = 'pitchside-archive/amateur-league-almanac'
  const official = ensureGameData()
  const h = hostOver(files({ ...releases(), [COMMIT_URL(repo, 'v2.1')]: new Response(`${COMMIT}\n`), [RAW_URL(repo, COMMIT)]: new Response(fs.readFileSync(official.built)) }))
  const used = await h.session({ type: 'use-almanac', almanac: { kind: 'github', repo } })
  assertOutgoing(used)
  const record = resultOf<{ almanac: AlmanacRecord }>(used).almanac
  // the name and description are the build manifest's, the version the release's name
  assert.deepEqual(record, { name: PIN.name, repo, commit: COMMIT, fingerprint: PIN.fingerprint, version: 'Amateur League 2.1', description: PIN.description })
  assert.deepEqual(h.calls.filter((c) => !c.url.startsWith('/data/')), [
    { url: LATEST_URL(repo), accept: 'application/vnd.github+json' },
    { url: COMMIT_URL(repo, 'v2.1'), accept: 'application/vnd.github.sha' },
    { url: RAW_URL(repo, COMMIT), accept: null },
  ])
  // coaches, the draw and the career are read on the chosen almanac
  const coaches = resultOf<CoachListView>(await h.session({ type: 'coaches', seed: 'prt-024' }))
  assert.ok(coaches.coaches.length > syntheticPack().pack.coaches.length, 'the coaches of the chosen almanac')
  const draw = resultOf<WorldDrawView>(await h.session({ type: 'world-draw', seed: 'prt-024' }))
  const clubId = draw.leagues[0]!.divisions[0]!.clubs[0]!.clubId
  const r = await h.session({ type: 'new-career', clubId, seed: 'prt-024', coachId: coaches.coaches[0]!.coachId, league: 0 })
  assertOutgoing(r)
  assert.deepEqual(resultOf<{ career: CareerView }>(r).career.almanac, record)
  assert.deepEqual(h.host.session()!.world.almanac, record)
}

export async function prt025(): Promise<void> {
  const repo = 'quiet-keeper/broken-almanac'
  const at = (build?: Answer) => released(repo, 'v1.0', build)
  const cases: [string, Record<string, Answer>, string, RegExp][] = [
    ['a value off its range', at(bytesOf(brokenCopy('value'))), 'almanac/invalid', /ballControl=999 is not an integer 0–255/],
    ['format 2.0', at(bytesOf(brokenCopy('version'))), 'almanac/format', /format 2\.0/],
    ['not JSON', at(new Response('{"formatVersion": "1.0", ')), 'almanac/not-json', /not JSON/],
    ['no build at the commit', at(), 'almanac/missing', /has no build\/almanac\.json/],
    ['no commit for the release\'s tag', { [LATEST_URL(repo)]: jsonAnswer(RELEASES.latest[repo]) }, 'almanac/missing', /has no commit for its release v1\.0/],
    ['a declared size over the limit', at(new Response('{}', { status: 200, headers: { 'content-length': String(MAX_BUILD_BYTES + 1) } })), 'almanac/too-large', /the build is 104857601 bytes/],
    ['a streamed size over the limit', at(() => new Response(oversize())), 'almanac/too-large', /over 104857600 bytes/],
    ['GitHub unreachable', { [LATEST_URL(repo)]: offline() }, 'almanac/unreachable', /could not be reached/],
  ]
  for (const [what, table, error, message] of cases) {
    const h = hostOver(files(table))
    const r = await h.session({ type: 'use-almanac', almanac: { kind: 'github', repo } })
    assertOutgoing(r)
    assert.equal(errorOf(r), error, what)
    assert.match(messageOf(r), message, what)
    // the almanac in force stays the official one: a new career records it
    const career = resultOf<{ career: CareerView }>(await h.session({ type: 'new-career', clubId: syntheticPack().league.clubIds[2], seed: 'prt-025', coachId: testCoach(syntheticPack()) }))
    assert.deepEqual(career.career.almanac, officialRecord, what)
  }
  // the standard's fixture, too small for the four-league world, is taken; page 145 then offers the sizes it fills or generates,
  // the official almanac giving the generated players', coaches' and clubs' profiles
  const game = ensureGameData(), officialIndex = buildPackIndex(json(game.runtime), 'official')
  const small = fixtureHost({
    almanacs: createAlmanacSource({ fetch: recordedFetch(files(at(bytesOf(STANDARD_FIXTURE)))).get, base: '/data', localUrl: null }),
    loadPack: async () => officialIndex, loadClubs: async () => json(game.clubs),
  })
  const taken = await small.session({ type: 'use-almanac', almanac: { kind: 'github', repo } })
  assertOutgoing(taken)
  assert.equal(resultOf<{ almanac: { repo: string | null } }>(taken).almanac.repo, repo)
  // before page 145 sets a size, page 150's list and the draw read the almanac's suggested size when the four-league world
  // cannot be drawn on it, generated where it lacks
  const smallDraw = resultOf<WorldDrawView>(await small.session({ type: 'world-draw', seed: 'prt-025' }))
  assert.equal(smallDraw.leagues.length, 2)
  assert.ok(resultOf<CoachListView>(await small.session({ type: 'coaches', seed: 'prt-025' })).coaches.length > 0)
  const smallCoach = resultOf<CoachListView>(await small.session({ type: 'coaches', seed: 'prt-025' })).coaches[0].coachId
  const smallCareer = resultOf<{ career: CareerView }>(await small.session({ type: 'new-career', clubId: smallDraw.suggested, seed: 'prt-025', coachId: smallCoach, league: 0 }))
  assert.deepEqual([smallCareer.career.areas.length, smallCareer.career.secunda], [2, false])
  // the engine's count still names what the four-league world lacks in a pack
  assert.match(worldShortfall(syntheticPack()) ?? '', /clubs|players|coaches/)
  assert.equal(worldShortfall(buildPackIndex(json(ensureGameData().runtime), 'official')), null)
}

/** A body of 8 MiB chunks with no declared length, past MAX_BUILD_BYTES. */
function oversize(): ReadableStream<Uint8Array> {
  const chunk = new Uint8Array(8 * 1024 * 1024).fill(0x20)
  let sent = 0
  return new ReadableStream({
    pull(c) {
      if (sent > MAX_BUILD_BYTES + chunk.byteLength) { c.close(); return }
      sent += chunk.byteLength
      c.enqueue(chunk)
    },
  })
}

export async function prt026(): Promise<void> {
  const h = hostOver(files({ [SEARCH_URL]: offline() }))
  const club = syntheticPack().league.clubIds[2]!, coachId = testCoach(syntheticPack())
  const r = await h.session({ type: 'new-career', clubId: club, seed: 'prt-026', coachId })
  assertOutgoing(r)
  assert.deepEqual(resultOf<{ career: CareerView }>(r).career.almanac, officialRecord)
  assert.deepEqual(h.host.session()!.world.almanac, officialRecord)
  // use-almanac official answers the pin's record and keeps it in force
  assert.deepEqual(resultOf<{ almanac: AlmanacRecord }>(await h.session({ type: 'use-almanac', almanac: { kind: 'official' } })).almanac, officialRecord)
  // with the pin unreadable a career still starts and records no almanac
  const bare = hostOver({ [SEARCH_URL]: offline() })
  const career = resultOf<{ career: CareerView }>(await bare.session({ type: 'new-career', clubId: club, seed: 'prt-026', coachId })).career
  assert.equal(career.almanac, null)
}

const PITCHSIDE = 'pitchside-archive/amateur-league-almanac', CARTOON = 'doodle-fc/cartoon-cup-almanac', BROKEN = 'quiet-keeper/broken-almanac'
const releaseCalls = (h: ReturnType<typeof hostOver>) => h.calls.filter((c) => c.url.endsWith('/releases/latest')).map((c) => c.url)
const manifestCalls = (h: ReturnType<typeof hostOver>) => h.calls.filter((c) => c.url.endsWith('/manifest.json')).map((c) => c.url)

export async function prt027(): Promise<void> {
  // the official almanac's version and description come from its pin, with no network
  const alone = hostOver(files({ [SEARCH_URL]: offline() }))
  const off = (await listOf(alone)).entries[0]!
  assert.deepEqual([off.kind, off.name, off.version, off.description], ['official', PIN.name, PIN.version, PIN.description])
  assert.ok(alone.calls.every((c) => c.url === SEARCH_URL || c.url.startsWith('/data/')), 'the official entry asks nothing of the network')
  // each listed repository's latest release asked once, its manifest read at the tag; one with no published release left out
  const store = memoryStore()
  const h = hostOver(files({ [SEARCH_URL]: jsonAnswer(SEARCH_ANSWER), ...releases() }), null, { store })
  const list = await listOf(h)
  const github = list.entries.filter((e) => e.kind === 'github')
  assert.deepEqual(github.map((e) => [e.repo, e.version, e.description]), [
    [PITCHSIDE, 'Amateur League 2.1', (RELEASES.manifests[`${PITCHSIDE}@v2.1`] as { description: string }).description],
    [CARTOON, 'v0.3', 'Cartoon players of a schoolyard cup.'],
    [BROKEN, 'First draft', 'A build whose people break the format.'],
  ], 'the release\'s name, else its tag; the manifest\'s description, else GitHub\'s')
  assert.equal(list.unreleased, 1)
  assert.ok(!list.entries.some((e) => e.repo === UNRELEASED), 'a repository with no published release is not listed')
  assert.deepEqual(releaseCalls(h), [PITCHSIDE, CARTOON, UNRELEASED, BROKEN].map(LATEST_URL))
  assert.ok(h.calls.filter((c) => c.url.endsWith('/releases/latest')).every((c) => c.accept === 'application/vnd.github+json'))
  assert.deepEqual(manifestCalls(h), [MANIFEST_URL(PITCHSIDE, 'v2.1'), MANIFEST_URL(CARTOON, 'v0.3'), MANIFEST_URL(BROKEN, 'v1.0')])
  // asked again at every opening, the release and its manifest
  assert.deepEqual(brief(await listOf(h)), brief(list))
  assert.equal(releaseCalls(h).length, 8, 'every release asked again at the next opening')
  assert.equal(manifestCalls(h).length, 6)
  assert.equal(searchCalls(h), 2)
  // a check that GitHub refuses or that finds no network is listed with no version and GitHub's description, and is not kept
  const rateLimit = jsonAnswer({ message: 'API rate limit exceeded' }, { status: 403, headers: { 'x-ratelimit-remaining': '0' } })
  const failing = hostOver(files({ [SEARCH_URL]: jsonAnswer(SEARCH_ANSWER), ...releases(), [LATEST_URL(CARTOON)]: rateLimit, [LATEST_URL(BROKEN)]: offline() }), null, { store: memoryStore() })
  const partial = await listOf(failing)
  assert.deepEqual(brief(partial).slice(1), [['github', PITCHSIDE, 'Amateur League 2.1', 27], ['github', CARTOON, null, 12], ['github', BROKEN, null, 2]])
  assert.equal(partial.entries[2]!.description, 'Cartoon players of a schoolyard cup.')
  await listOf(failing)
  assert.deepEqual(releaseCalls(failing).filter((u) => u !== LATEST_URL(PITCHSIDE) && u !== LATEST_URL(UNRELEASED)), [CARTOON, BROKEN, CARTOON, BROKEN].map(LATEST_URL), 'a failed check is asked again')
}

export async function prt028(): Promise<void> {
  const store = memoryStore()
  const listed = files({ [SEARCH_URL]: jsonAnswer(SEARCH_ANSWER), ...releases() })
  // the list showed BROKEN's release; at the choice GitHub says it has none any more
  let asked = 0
  const unpublished = () => (asked++ === 0 ? jsonAnswer(RELEASES.latest[BROKEN]) : jsonAnswer(RELEASES.notFound, { status: 404 }))
  const gone = hostOver({ ...listed, [LATEST_URL(BROKEN)]: unpublished }, null, { store })
  assert.ok((await listOf(gone)).entries.some((e) => e.repo === BROKEN), 'listed at its release')
  assert.equal(releaseCalls(gone).filter((u) => u === LATEST_URL(BROKEN)).length, 1)
  const r = await gone.session({ type: 'use-almanac', almanac: { kind: 'github', repo: BROKEN } })
  assertOutgoing(r)
  assert.equal(errorOf(r), 'almanac/no-release')
  assert.match(messageOf(r), /quiet-keeper\/broken-almanac has no published release/)
  assert.deepEqual(gone.calls.filter((c) => c.url.includes(BROKEN) && !c.url.endsWith('/manifest.json')).map((c) => c.url), [LATEST_URL(BROKEN), LATEST_URL(BROKEN)], 'the release asked fresh, and no commit or build')
  assert.ok(!(await listOf(gone)).entries.some((e) => e.repo === BROKEN), 'the next opening leaves it out')
  // the choice asks the latest release fresh even when a check is kept, and downloads at the commit of its tag
  const fresh = hostOver({ ...listed, ...released(BROKEN, 'v1.1', bytesOf(brokenCopy('value'))) }, null, { store: memoryStore() })
  await listOf(fresh)
  const used = await fresh.session({ type: 'use-almanac', almanac: { kind: 'github', repo: BROKEN } })
  assert.equal(errorOf(used), 'almanac/invalid')
  assert.deepEqual(fresh.calls.filter((c) => c.url.includes(BROKEN)).map((c) => c.url).slice(-3), [LATEST_URL(BROKEN), COMMIT_URL(BROKEN, 'v1.1'), RAW_URL(BROKEN, COMMIT)])
  // a branch is no longer part of the choice
  const old = await fresh.session({ type: 'use-almanac', almanac: { kind: 'github', repo: BROKEN, branch: 'main' } as never })
  assert.equal(errorOf(old), 'protocol/shape')
}

/** A kept release check of `repo`, as the device holds it: its tag, its name, its manifest's description and, where GitHub gave one, its ETag. */
const keptCheck = (tag: string, name: string, description: string, etag?: string, at = Date.UTC(2026, 11, 1)) => JSON.stringify({ at, release: { tag, name, description }, ...(etag ? { etag } : {}) })

export async function prt034(): Promise<void> {
  // BROKEN's v1.0 was kept (with its ETag) a moment ago; GitHub now has a v1.1: the next opening shows it, whatever the kept check says
  const store = memoryStore()
  await store.set(`release:${BROKEN}`, keptCheck('v1.0', 'First draft', 'Kept description.', 'W/"v10"', Date.now()))
  const v11 = jsonAnswer({ ...RELEASES.latest[BROKEN], tag_name: 'v1.1', name: 'Second draft' }, { headers: { etag: 'W/"v11"' } })
  const newer = hostOver(files({ [SEARCH_URL]: jsonAnswer(SEARCH_ANSWER), ...releases(), [LATEST_URL(BROKEN)]: v11 }), null, { store })
  const entry = (await listOf(newer)).entries.find((e) => e.repo === BROKEN)!
  assert.equal(entry.version, 'Second draft', 'the release published after the kept check')
  assert.deepEqual(newer.calls.filter((c) => c.url === LATEST_URL(BROKEN)).map((c) => c.ifNoneMatch), ['W/"v10"'], 'the kept ETag sent')
  assert.deepEqual(JSON.parse(store.kept.get(`release:${BROKEN}`)!).release.tag, 'v1.1', 'the new release kept')
  // GitHub answers 304 to the ETag now kept: the kept release is the answer, and its manifest is not read again
  const same = hostOver(files({
    [SEARCH_URL]: jsonAnswer(SEARCH_ANSWER), ...releases(),
    [LATEST_URL(BROKEN)]: (init) => (new Headers(init?.headers).get('if-none-match') === 'W/"v11"' ? new Response(null, { status: 304 }) : v11.clone()),
  }), null, { store })
  const again = (await listOf(same)).entries.find((e) => e.repo === BROKEN)!
  assert.equal(again.version, 'Second draft')
  assert.deepEqual(same.calls.filter((c) => c.url === LATEST_URL(BROKEN)).map((c) => c.ifNoneMatch), ['W/"v11"'])
  assert.equal(manifestCalls(same).filter((u) => u === MANIFEST_URL(BROKEN, 'v1.1')).length, 0, 'no manifest asked for a release GitHub says is unchanged')
  // no ETag kept: the request carries none
  const bare = hostOver(files({ [SEARCH_URL]: jsonAnswer(SEARCH_ANSWER), ...releases() }), null, { store: memoryStore() })
  await listOf(bare)
  assert.ok(bare.calls.filter((c) => c.url.endsWith('/releases/latest')).every((c) => c.ifNoneMatch === undefined))
}

export async function prt035(): Promise<void> {
  // the kept check, however old, answers when GitHub does not: no network, a refusal, the rate limit spent
  const rateLimit = jsonAnswer({ message: 'API rate limit exceeded' }, { status: 403, headers: { 'x-ratelimit-remaining': '0' } })
  const answers: [string, Answer][] = [['no network', offline()], ['403 rate limit', rateLimit], ['500', new Response('', { status: 500 })]]
  for (const [what, answer] of answers) {
    const store = memoryStore()
    await store.set(`release:${BROKEN}`, keptCheck('v1.0', 'First draft', 'Kept description.'))
    await store.set(`release:${CARTOON}`, keptCheck('v0.2', '', ''))
    const h = hostOver(files({ [SEARCH_URL]: jsonAnswer(SEARCH_ANSWER), ...releases(), [LATEST_URL(BROKEN)]: answer, [LATEST_URL(CARTOON)]: answer }), null, { store })
    const github = (await listOf(h)).entries.filter((e) => e.kind === 'github')
    assert.deepEqual(github.map((e) => [e.repo, e.version, e.description]), [
      [PITCHSIDE, 'Amateur League 2.1', (RELEASES.manifests[`${PITCHSIDE}@v2.1`] as { description: string }).description],
      [CARTOON, 'v0.2', 'Cartoon players of a schoolyard cup.'],
      [BROKEN, 'First draft', 'Kept description.'],
    ], what)
    assert.equal(releaseCalls(h).filter((u) => u === LATEST_URL(BROKEN)).length, 1, `${what}: asked first`)
    assert.ok(JSON.parse(store.kept.get(`release:${BROKEN}`)!).release.tag === 'v1.0', `${what}: the kept check stays`)
  }
  // a repository GitHub now says has no release is not listed, whatever was kept
  const store = memoryStore()
  await store.set(`release:${UNRELEASED}`, keptCheck('v1.0', '', ''))
  const none = await listOf(hostOver(files({ [SEARCH_URL]: jsonAnswer(SEARCH_ANSWER), ...releases() }), null, { store }))
  assert.ok(!none.entries.some((e) => e.repo === UNRELEASED))
}

/**
 * PRT-041: the local almanac kept as the last choice on the device, read by a build that bundles the local almanac's copy and by the build that goes online, which bundles
 * local-almanac.online.ts in place of local-almanac.ts (game/vite.config.ts) and so passes no copy. A choice saved as `private`
 * reads as the local almanac, and a write keeps `local`.
 */
export function prt041(): void {
  const kept = (choice: unknown): Pick<Storage, 'getItem'> => ({ getItem: (key) => (key === LAST_ALMANAC_KEY ? JSON.stringify(choice) : null) })
  assert.equal(LOCAL_COPY, true)
  assert.ok(Object.keys(LOCAL_EN).length > 0)
  assert.equal(online.LOCAL_COPY, false)
  assert.deepEqual(online.LOCAL_EN, {})
  assert.deepEqual(readLastAlmanac(kept({ kind: 'local' })), { kind: 'local' })
  assert.deepEqual(readLastAlmanac(kept({ kind: 'private' })), { kind: 'local' })
  assert.deepEqual(readLastAlmanac(kept({ kind: 'local' }), online.LOCAL_COPY), OFFICIAL_CHOICE)
  assert.deepEqual(readLastAlmanac(kept({ kind: 'private' }), online.LOCAL_COPY), OFFICIAL_CHOICE)
  assert.deepEqual(readLastAlmanac(kept({ kind: 'github', repo: 'quiet-keeper/broken-almanac' }), online.LOCAL_COPY), { kind: 'github', repo: 'quiet-keeper/broken-almanac' })
  assert.deepEqual(readLastAlmanac(kept({ kind: 'official' }), online.LOCAL_COPY), OFFICIAL_CHOICE)
  const written = new Map<string, string>()
  writeLastAlmanac({ setItem: (key, value) => written.set(key, value) }, readLastAlmanac(kept({ kind: 'private' })))
  assert.equal(written.get(LAST_ALMANAC_KEY), JSON.stringify({ kind: 'local' }))
}
