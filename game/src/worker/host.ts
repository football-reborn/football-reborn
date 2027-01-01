// The engine's host in the worker (runtime-design §11.5). It decodes each message (decode.ts), runs mutations one at a time in
// arrival order, answers queries and `cancel` at once (between simulation steps while `simulate-to` runs) and any other mutation
// `busy` during a simulation, and sends out view models only (P3, DEC-14). An exception inside the engine pushes `fault` and
// reloads the career's last save, or discards the session when there is none. On a window day it computes the next one on a copy
// while the user reads the current one (P6), and takes it when the user advances with nothing changed since. With a store, the
// career is saved after each command that moves the calendar (a window day, a matchday, a season-end stage, the draft's end), once
// when a simulation stops, on going back to the start screen and on `save`, never while a followed match is open (runtime-design
// §13.4). A save holds the worker only for the envelope's JSON text, then compresses and writes between requests; calendar moves
// made while a save is written are saved once, when it ends. No worker global is touched here, so host.test.ts runs it in Node.
import { checkRuntimePack, packByCountry, validateAlmanacClubs, type AlmanacClubs, type AlmanacLegend } from '@football-reborn/contract'
import {
  FULL_WORLD, applyCommand, assertViewShape, autopilotStep, buildPackIndex, coachListView, createCareer, defaultSize, eventViews, exPlayerCandidates, fixtureList, generateWorld, legendCareerView, matchdayOf,
  generatedPartProblem, managerNameView, nextStep, openSession, phaseView, runQuery, sizeFits, sizeNeeds, standings, takePacking, userDivision, withGenerated, worldDrawView, worldFits, worldShortfall, worldSizesView,
  type AlmanacRecord, type CareerView, type ClubId, type Command, type EngineEvent, type GeneratedPart, type MatchdayResultView, type PackIndex, type Rejection, type Session,
  type SimulateTarget, type StandingsView, type World, type WorldSize,
} from '@football-reborn/engine'

import { decodeEnvelope, envelopeText, isSaveError, metaProblem, saveMeta, SAVE_CAPS, sizedFingerprint, type CareerStart, type OpenedSave, type SaveError } from '../persistence/envelope.ts'
import { aboutKey, bankKey, fileKey, filesOf, pruneBanks, type BankStore } from '../persistence/bank-store.ts'
import { base64Of, bytesOfBase64, gunzipCapped, gzip } from '../persistence/gzip.ts'
import { deleteCareer, exportBytes, listCareers, load, newCareerId, saveTo, writeSave, type ListEntry } from '../persistence/slots.ts'
import type { KeyValueStore } from '../persistence/store.ts'
import { readChosen, type ChosenAlmanac } from './almanac-choice.ts'
import { AlmanacFetchError, MAX_BUILD_BYTES, blocked, parseBuild, type AlmanacSource } from './almanac-source.ts'
import { decodeRequest, requestIdOf } from './decode.ts'
import { PackLoadError, type PackProgress } from './pack-loader.ts'
import {
  PROTOCOL_VERSION, isProtocolError,
  type AlmanacChoice, type AlmanacEntryView, type AlmanacRefusal, type CareerBankView, type CommandBody, type DelegationPart, type LineupPolicy, type LiveRoundView, type MatchRecordView, type ProtocolError, type Push, type Request, type Response,
  type ResultView, type SavedCareerView, type SessionRequest,
} from './protocol.ts'

export interface HostDeps {
  /** The runtime pack as the engine's index; throws PackLoadError when it cannot be read or fails its check. */
  loadPack(onProgress: PackProgress): Promise<PackIndex>
  /** packs/almanac/clubs.json, each legend's pack clubs (WM-144), for a career in the four-league world; throws PackLoadError when unreadable. */
  loadClubs(): Promise<AlmanacClubs>
  /** §4.5: a legend's entry of the one almanac block that holds it, null when missing or invalid; never throws. */
  loadAlmanacLegend(legendId: number): Promise<AlmanacLegend | null>
  /** the official almanac's pin, the blocklist, GitHub's search and downloads, the local almanac. */
  almanacs: AlmanacSource
  /** A seed for a career started with `seed: null`. */
  randomSeed(): string
  /** Gives the worker's event loop a turn, so `cancel` and queries are read between simulation steps. */
  yieldToLoop(): Promise<void>
  /**
   * Resolves when the next window day may be computed ahead: after the answer, once the queries the UI sends on it have been
   * served, since the copy blocks the worker for longer than a window day takes.
   */
  beforeLookAhead(): Promise<void>
  /** where careers are saved; without one nothing is saved (the bench, and the tests that do not test saving). */
  store?: KeyValueStore
  /** where community banks downloaded are kept, gzipped; without one none is kept, and a resume asks for its bank. */
  banks?: BankStore | null
  /** the time a save records, as an ISO string. */
  now?(): string
}

export interface Host {
  handle(raw: unknown): Promise<Response>
  onPush(cb: (p: Push) => void): void
  /** The engine's session, for tests: never sent to the UI. */
  session(): Session | null
  /**
   * For tests: resolves once every save taken so far is written or has failed, with the save that a move made during a write takes
   * when it ends; a save still to be taken is not taken.
   */
  saved(): Promise<void>
}

/**
 * The point of the calendar a world stands at; a command that changes it is saved. The season's friendlies played count, since a
 * friendly leaves the window day as it is: kept unsaved, a page killed in the background (a phone's tab) brought the career back
 * before the friendly, to be played again as another match.
 */
const calendarOf = (w: World): string => {
  const p = w.phase, friendlies = w.seasonState.friendlies?.filter((f) => f.result !== null).length ?? 0
  return `${w.season} ${p.kind} ${p.kind === 'matchday' ? p.next : p.kind === 'cup-day' ? p.date : p.kind === 'season-end' ? p.stage.name : p.kind === 'draft' ? '' : p.day} ${friendlies}`
}

class EngineFault extends Error {}

/** why a career's DNA bank cannot be loaded now, as page 140 refuses a bank, with GitHub's or the check's words. */
interface BankRefusal { refused: AlmanacRefusal; message: string }

/** the fingerprint of the almanac `base` with what a size on `seed` generated added, the same at New Career and on opening its save. */
const generatedFingerprint = (base: PackIndex, size: { areas: readonly number[]; secunda: boolean }, seed: string): string =>
  sizedFingerprint(base.fingerprint, size, seed)
/**
 * the user's division as a step of `simulate-to` left it, for the Home's live panel: the standings query, the matchday-result query
 * of its last matchday played (none before the season's first) and each row's places gained over the table of the matchday before
 * it. The same views the two queries answer, read between two steps; none in the draft, which has no season to show.
 */
export function liveRound(s: Session): LiveRoundView | null {
  const w = s.world
  if (w.phase.kind === 'draft') return null
  const table = runQuery(s, { type: 'standings' }) as StandingsView
  const division = userDivision(w), results = w.seasonState.divisions[division].results
  let last = 0
  for (const f of fixtureList(w, division)) if (results[f.index] && f.matchday > last) last = f.matchday
  const played = last > 0 ? runQuery(s, { type: 'matchday-result', matchday: last }) as MatchdayResultView : null
  // the scores alone: the reports the query carries would make each push 40 times larger
  const result = played && {
    matchday: played.matchday, division: played.division,
    fixtures: played.fixtures.map((f) => ({ homeId: f.homeId, awayId: f.awayId, homeGoals: f.homeGoals, awayGoals: f.awayGoals })),
  }
  const before = last > 1 ? new Map(standings(w, last - 1, division).map((r, i) => [r.clubId as number, i + 1])) : null
  return { table, result, moves: table.rows.map((r) => (before ? before.get(r.clubId)! - r.position : 0)) }
}

export function createHost(deps: HostDeps): Host {
  let session: Session | null = null
  let pack: Promise<PackIndex> | null = null
  let simulation: { cancelled: boolean } | null = null
  let queue: Promise<unknown> = Promise.resolve()
  const listeners: ((p: Push) => void)[] = []
  /** The next window day applied to a copy of `base` at `version`; any accepted command or a new session makes it stale. */
  let ahead: { base: Session; version: number; copy: Session; events: EngineEvent[] } | null = null
  /** the held session's saved career: its id on the store and what its journal replays from. */
  let career: { id: string; start: CareerStart } | null = null
  /** an imported file's checked bytes and opened save, held in memory until import-career or drop-import. */
  let staged: { bytes: Uint8Array; save: OpenedSave } | null = null
  /** The saves in order, one at a time, so a career's pointer moves once per save. */
  let saving: Promise<unknown> = Promise.resolve()
  /** saves taken and not yet written; a calendar move meanwhile sets `dirty`, saved once the last of them is written. */
  let writing = 0
  let dirty = false
  /** the session, version and report count last saved, so a save of a career that has not moved since writes nothing. */
  let lastSaved: { s: Session; version: number; reports: number } | null = null
  /** The career's last save is being reloaded after a fault; a request meanwhile waits for it. */
  let reloading: Promise<void> | null = null
  /** The save of the last calendar move, taken before the next mutation or once `beforeLookAhead` resolves, whichever is first. */
  let capture: (() => void) | null = null
  /** one token per pending calendar-move save, so a forced capture or a new move cancels the earlier wait. */
  let captureGen = 0
  /** the reports being gzipped and appended, in order; a save after a date waits for the packing before it. */
  let packing: Promise<void> = Promise.resolve()
  /** how much of a kept report's JSON gunzip may give back (about 350 times a match's ~11.5 KB). */
  const REPORT_CAP = 4 * 1024 * 1024

  const push = (p: Push) => { for (const cb of listeners) cb(p) }
  const ok = (id: number, result: ResultView): Response => ({ v: PROTOCOL_VERSION, id, ok: true, result })
  const fail = (id: number, error: ProtocolError): Response => ({ v: PROTOCOL_VERSION, id, ok: false, error })
  const rejected = (id: number, reason: string, r?: Rejection): Response => {
    const details = { ...(r?.cloneId !== undefined ? { cloneId: r.cloneId } : {}), ...(r?.problems ? { problems: structuredClone(r.problems) } : {}) }
    return fail(id, { code: 'rejected', reason, ...(Object.keys(details).length ? { details } : {}) })
  }

  /** Runs engine code; an exception discards the session, pushes `fault` (§11.5) and reloads the career's last save. */
  function engine<T>(run: () => T): T {
    try {
      return run()
    } catch (e) {
      console.error(`engine exception: ${e instanceof Error ? e.stack ?? e.message : String(e)}`)   // the fault's cause, for the console
      session = null
      ahead = null
      capture = null
      const error: ProtocolError = { code: 'engine-fault', reason: 'exception' }
      push({ v: PROTOCOL_VERSION, push: 'fault', error })
      if (career && deps.store && !reloading) {
        const c = career
        reloading = reload(c.id).then(() => { reloading = null })
      }
      throw new EngineFault((e as Error).message)
    }
  }

  /**
   * saves the held session now, unless there is no store or career or a followed match is open; a save still to be taken gives way
   * to it. The envelope's text is taken at once; its gzip and write run after the saves before it, with a turn of the event loop
   * between slices. Resolves true once written, or when the career has not moved since its last save; false when nothing was saved.
   */
  function autosave(): Promise<boolean> {
    capture = null
    captureGen++
    dirty = false
    const s = session, c = career, store = deps.store
    if (!s || !c || !store || s.match) return Promise.resolve(false)
    const reports = s.reports?.length ?? 0
    if (lastSaved?.s === s && lastSaved.version === s.version && lastSaved.reports === reports) return saving.then(() => lastSaved?.s === s)
    let text: string, meta: ReturnType<typeof saveMeta>
    try {
      meta = saveMeta(s, deps.now?.() ?? new Date().toISOString())
      text = envelopeText(s, meta, c.start)
    } catch {
      return Promise.resolve(false)   // a world that cannot be encoded is not saved; the last save stays
    }
    const version = s.version
    writing++
    return queued(async () => {
      const r = await writeSave(store, c.id, text, { meta, fingerprint: s.pack.fingerprint, almanac: s.world.almanac ?? null }, deps.yieldToLoop)
      if (r.saved && career?.id === c.id) lastSaved = { s, version, reports }
      return r.saved
    }).catch(() => false).finally(() => {
      if (--writing === 0 && dirty) void autosave()
    })
  }
  /** a save after the date's packing, so the records packed meanwhile are in it. */
  async function saveWhenPacked(): Promise<boolean> {
    await packing
    return autosave()
  }
  /**
   * after a date, take the user's club's records waiting in `packing` synchronously (as the `match-record` query gives them), then
   * gzip each as JSON and append it to the held session's `reports` as base64, in order. A session replaced or moved to another
   * season meanwhile gets none of them.
   */
  function packRecords(s: Session): void {
    if (!s.packing?.length) return
    const views = engine(() => takePacking(s))
    if (!views.length) return
    const season = s.world.season, reports = (s.reports ??= [])
    const items = views.map((v) => ({ season, competition: v.competition, fixture: v.fixture, json: JSON.stringify(v) }))
    packing = packing.then(async () => {
      for (const item of items) {
        const gz = await gzip(new TextEncoder().encode(item.json))
        if (session === null || session.reports !== reports || session.world.season !== item.season) continue
        reports.push({ season: item.season, competition: item.competition, fixture: item.fixture, data: base64Of(gz) })
      }
    }).catch(() => {})
  }
  /**
   * The save after a calendar move, taken once the queries the UI sends on the answer are served (`beforeLookAhead`, as the window
   * day computed ahead), or at once when the next mutation comes first, so the answer never waits for the envelope's JSON. The save
   * waits for the date's packing, unless the next mutation forces it first, when it saves without waiting and the packed record
   * goes in the next save. While an earlier save is still being written, the move is only marked, and the save that ends takes the
   * career as it then stands, so moves faster than saves cost one save, not a queue of them.
   */
  function autosaveLater(): void {
    const s = session
    if (!s || !career || !deps.store || s.match) return
    const gen = ++captureGen
    let active = true
    const saveNow = () => {
      if (session !== s) return
      if (writing > 0) dirty = true
      else void autosave()
    }
    const finish = (): boolean => {
      if (!active || gen !== captureGen) return false
      active = false
      capture = null
      return true
    }
    const forced = () => { if (finish()) saveNow() }
    capture = forced
    void deps.beforeLookAhead().then(() => {
      if (!active || gen !== captureGen) return
      const p = packing
      void p.then(() => { if (finish()) saveNow() })
    })
  }
  /** Runs `job` on the store after the saves and deletions before it; `saving` never rejects. */
  function queued<T>(job: () => Promise<T>): Promise<T> {
    const r = saving.then(job)
    saving = r.catch(() => null)
    return r
  }

  /**
   * The session of a career's save on its own DNA bank (§13.7), the four-league world's ex-players recomputed; `bank` the bank
   * loaded for it, null for the official one; `refused` when the bank cannot be loaded now. The official bank and the local almanac
   * are the game's own build, and a career on either plays on that build as it is now, its world's record moved to it.
   */
  async function opened(careerId: string, download = false): Promise<{ session: Session; save: OpenedSave; fellBack: boolean; bank: ChosenAlmanac | null } | SaveError | BankRefusal> {
    const store = deps.store
    if (!store) return { error: 'missing', detail: 'no store' }
    const r = await queued(() => load(store, careerId))
    if (isSaveError(r)) return r
    const { world, envelope } = r.save, c = envelope.career
    const got = await bankFor(world.almanac ?? null, download)
    if ('refused' in got) return got
    let base = got.bank ? got.bank.index : await loaded()
    // WM-124: a career begun before the game read an almanac's own areas keeps the areas by country
    if (!world.ownAreas) {
      const old = packByCountry(base.pack)
      if (old !== base.pack) base = buildPackIndex(old, base.fingerprint)
    }
    let index = base, almanac: AlmanacClubs | null = got.bank ? got.bank.clubs : null
    if (c.generated && c.size) {
      // the smaller world's generated players, coaches and clubs, checked, then added to the career's own bank again
      const official = await loaded(), officialPack = world.ownAreas ? official.pack : packByCountry(official.pack)
      const problem = generatedPartProblem(c.generated, base.pack, officialPack)
      if (problem) return { error: 'format', detail: `career.generated: ${problem}` }
      const rebuilt = withGenerated(base.pack, almanac ?? await clubsLoaded(), c.generated)
      // the one-league rule of the header check is left out, as page 140's check leaves it out of a community bank (openAlmanacGame)
      const problems = [...checkRuntimePack(rebuilt.pack).filter((e) => e.code !== 'league'), ...validateAlmanacClubs(rebuilt.clubs)]
      if (problems.length) return { error: 'format', detail: `career.generated: ${problems[0].message}` }
      index = buildPackIndex(rebuilt.pack, generatedFingerprint(base, c.size, c.generated.seed))
      almanac = rebuilt.clubs
    }
    if (!worldFits(world, index.pack) || (c.size !== undefined && !sizeFits(index.pack, c.size))) return { error: 'format', detail: 'world.areas' }
    const s = openSession(index, world, envelope.journal)
    if (s.world.simulation) applyCommand(s, { type: 'simulation-end' })   // WM-259: a career saved during a run gives the user's choices back
    s.keepOwn = true   // the host packs the user's club's matches after each date
    if (envelope.reports?.length) s.reports = envelope.reports.map((r) => ({ ...r }))
    if (c.league !== undefined) s.exPlayers = exPlayerCandidates(index, almanac ?? await clubsLoaded())
    const now = got.bank ? got.bank.record : packRecord
    if (world.almanac && now && now.fingerprint !== world.almanac.fingerprint) s.world.almanac = { ...now }
    return { session: s, save: r.save, fellBack: r.fellBack, bank: got.bank }
  }

  /** Whether the store holds career `careerId`; false when the store cannot be read. */
  const known = (careerId: string) => queued(() => deps.store!.get('careers', careerId)).then((p) => p !== undefined, () => false)

  /** After a fault: the career's last save becomes the session; when it cannot be opened the session stays discarded. */
  async function reload(careerId: string): Promise<void> {
    try {
      const r = await opened(careerId)
      if (!isSaveError(r) && !('refused' in r) && career?.id === careerId && session === null) session = r.session
    } catch {
      // the session stays discarded
    }
  }
  const careerView = (s: Session): CareerView => engine(() => runQuery(s, { type: 'career' }) as CareerView)   // `career` is never rejected

  /**
   * The official pack, loaded on first use; a failed load stays failed until the page reloads. It carries the official almanac's
   * fingerprint when the pin can be read, as a downloaded almanac's pack carries its build's, so a save's pack and its
   * `world.almanac` name the same almanac (runtime-design §13.7).
   */
  const loaded = () => (pack ??= Promise.all([
    deps.loadPack((stage, done) => push({ v: PROTOCOL_VERSION, push: 'pack-progress', stage, done })),
    officialRecord(),
  ]).then(([index, record]) => {
    packRecord = record
    return record ? { ...index, fingerprint: record.fingerprint } : index
  }))
  /** The official almanac's record the loaded pack carries; null when its pin could not be read, and a career then records none. */
  let packRecord: AlmanacRecord | null = null
  let clubs: Promise<AlmanacClubs> | null = null
  /** clubs.json, loaded on the first career of the four-league world; a failed load is tried again on the next. */
  const clubsLoaded = () => (clubs ??= deps.loadClubs().catch((e: unknown) => { clubs = null; throw e }))
  /**
   * the almanac chosen at New Career when it is not the official one the build ships, which loadPack, loadClubs and
   * loadAlmanacLegend serve. Coaches, the draw, a new career and a legend's page read it; the bench stays on the official one.
   */
  let chosen: ChosenAlmanac | null = null
  /** The official almanac's record, from its pin; null when the pin cannot be read, and a career then records none. */
  let official: Promise<AlmanacRecord | null> | null = null
  /** the fingerprints of the official builds pinned before this one (the pin's `earlier`), read with the pin. */
  let earlier: ReadonlySet<string> = new Set()
  const officialRecord = () => (official ??= deps.almanacs.official()
    .then((p) => {
      earlier = new Set(Array.isArray(p.earlier) ? p.earlier.filter((f): f is string => typeof f === 'string') : [])
      return { name: p.name, repo: p.repo, commit: p.commit, fingerprint: p.fingerprint, version: p.version ?? null, description: p.description ?? '' }
    })
    .catch(() => { official = null; return null }))
  /** The community almanacs of the last list, by repository in lower case: their GitHub description for a build that gives none. */
  const listed = new Map<string, AlmanacEntryView>()
  const current = (): Promise<PackIndex> => (chosen ? Promise.resolve(chosen.index) : loaded())
  const currentClubs = (): Promise<AlmanacClubs> => (chosen ? Promise.resolve(chosen.clubs) : clubsLoaded())
  const refuse = (id: number, reason: AlmanacRefusal, message: string): Response => fail(id, { code: 'almanac', reason, details: { message } })

  /**
   * the kind and name of the DNA bank a career's record names: the official one when it names none or the pin's repository, named
   * by the pin, as the career opens on the bank the game ships now; also when it names a build the game pinned before, whatever
   * repository it was pinned as, so its commit is never fetched; the one opened from a file when it names no repository and its
   * fingerprint as the commit; the local almanac when it names neither; else a community one on GitHub.
   */
  async function bankOf(record: AlmanacRecord | null): Promise<CareerBankView> {
    const pin = await officialRecord()
    if (!record || (pin && record.repo !== null && (record.repo.toLowerCase() === pin.repo?.toLowerCase() || earlier.has(record.fingerprint)))) {
      return { kind: 'official', name: pin?.name || record?.name || '', version: (pin ? pin.version : record?.version) ?? null }
    }
    if (record.repo === null) return { kind: isFile(record) ? 'file' : 'local', name: record.name, version: record.version ?? null }
    return { kind: 'github', name: record.name || record.repo, version: record.version ?? null }
  }
  /**
   * a career's DNA bank: none for the official one, which the game ships; the local almanac from this build; one opened from a file,
   * read from the device by its fingerprint, else refused `no-file`; a community one read
   * from the device, else refused `not-on-device` unless `download`, which fetches it at the commit its record names, keeps it and
   * reports its progress. A build that no longer carries the record's fingerprint is refused `changed`. The bank in force is taken
   * again when it is the one.
   */
  async function bankFor(record: AlmanacRecord | null, download = false): Promise<{ bank: ChosenAlmanac | null } | BankRefusal> {
    const { kind } = await bankOf(record)
    if (kind === 'official' || !record) return { bank: null }
    if (chosen && chosen.record.repo === record.repo && isFile(chosen.record) === (kind === 'file') && (kind === 'local' || chosen.record.fingerprint === record.fingerprint)) return { bank: chosen }
    let built: unknown, keep: { key: string; gz: Uint8Array } | null = null
    try {
      if (kind === 'local') {
        if (!deps.almanacs.localBuild) return { refused: 'local', message: 'this build serves no local almanac' }
        built = await deps.almanacs.localBuild()
      } else if (kind === 'file') {
        built = await deviceBuild(fileKey(record.fingerprint))
        if (built === null) return { refused: 'no-file', message: `${record.fingerprint} is not on this device` }
      } else {
        if (!record.commit) return { refused: 'missing', message: `${record.repo} names no commit` }
        const key = bankKey(record.repo!, record.commit)
        built = await deviceBuild(key)
        if (built === null) {
          if (!download) return { refused: 'not-on-device', message: `${record.repo} at ${record.commit} is not on this device` }
          let next = 0
          bankProgress('download', 0)
          const bytes = await deps.almanacs.build(record.repo!, record.commit, (n) => { if (n >= next) { next = n + (1 << 20); bankProgress('download', n) } })
          bankProgress('check', bytes.byteLength)
          keep = { key, gz: await gzip(bytes) }
          built = parseBuild(bytes)
        }
      }
    } catch (e) {
      return { refused: e instanceof AlmanacFetchError ? e.reason : 'unreachable', message: (e as Error).message }
    }
    await deps.yieldToLoop()
    let read: ReturnType<typeof readChosen>
    try {
      read = readChosen(built, { repo: record.repo, commit: record.commit, version: record.version, description: record.description })
    } catch (e) {
      return { refused: 'invalid', message: (e as Error).message }
    }
    if (!read.ok) return { refused: read.reason, message: read.message }
    const found = read.almanac.record.fingerprint
    if (kind !== 'local' && found !== record.fingerprint) {
      return { refused: 'changed', message: `${record.repo} at ${record.commit} is built with ${found}; the career was played on ${record.fingerprint}` }
    }
    if (keep) await keepBank(keep.key, keep.gz)
    return { bank: read.almanac }
  }
  const bankProgress = (stage: 'download' | 'check', received: number) => push({ v: PROTOCOL_VERSION, push: 'bank-progress', stage, received })
  /** the bytes of the build kept on the device under `key`; null when none is. */
  async function keptBytes(key: string): Promise<Uint8Array | null> {
    const gz = await deps.banks!.get(key)
    if (!gz) return null
    const bytes = await gunzipCapped(gz, MAX_BUILD_BYTES)
    if (typeof bytes === 'string') throw new Error(`the kept build is ${bytes}`)
    return bytes
  }
  /** the build kept on the device under `key`, parsed; null when none is, or when it cannot be read, which then goes. */
  async function deviceBuild(key: string): Promise<unknown> {
    if (!deps.banks) return null
    try {
      const bytes = await keptBytes(key)
      return bytes && parseBuild(bytes)
    } catch {
      await deps.banks.delete(key).catch(() => {})
      return null
    }
  }
  /** the last build kept at New Career, kept with those the saved careers name. */
  let lastKept: string | null = null
  /** keeps a checked build on the device, then drops those no saved career, the bank in force or New Career's last uses. */
  async function keepBank(key: string, gz: Uint8Array): Promise<void> {
    if (!deps.banks) return
    try {
      await deps.banks.put(key, gz)
      lastKept = key
    } catch { return }   // a bank not kept is asked for at the next resume
    await pruneUnused()
  }
  async function pruneUnused(): Promise<void> {
    if (!deps.banks) return
    try {
      const keep = new Set<string>(lastKept ? [lastKept] : [])
      if (chosen?.record.repo && chosen.record.commit) keep.add(bankKey(chosen.record.repo, chosen.record.commit))
      if (deps.store) {
        for (const c of (await queued(() => listCareers(deps.store!))).careers) {
          if (c.almanac?.repo && c.almanac.commit) keep.add(bankKey(c.almanac.repo, c.almanac.commit))
          else if (c.almanac === undefined) return   // a career whose bank cannot be told: nothing goes
        }
      }
      await pruneBanks(deps.banks, keep)
    } catch { /* tried again at the next keep or deletion */ }
  }

  /** whether a record names an almanac opened from a file: no repository, its fingerprint as the commit. */
  const isFile = (r: AlmanacRecord): boolean => r.repo === null && r.commit === r.fingerprint
  /** the fingerprints of the opened files the saved careers play on; null when a career's bank cannot be told, and all count as used. */
  async function filesInUse(): Promise<ReadonlySet<string> | null> {
    if (!deps.store) return new Set()
    try {
      const { careers } = await queued(() => listCareers(deps.store!))
      if (careers.some((c) => c.almanac === undefined)) return null
      return new Set(careers.flatMap((c) => (c.almanac && isFile(c.almanac) ? [c.almanac.fingerprint] : [])))
    } catch {
      return null
    }
  }
  /** the almanacs opened from a file and kept on the device, the last opened first. */
  async function almanacFiles(): Promise<AlmanacEntryView[]> {
    if (!deps.banks) return []
    try {
      const keys = await deps.banks.keys(), used = await filesInUse(), entries: AlmanacEntryView[] = []
      for (const fingerprint of filesOf(keys)) {
        const about = keys.includes(fileKey(fingerprint)) ? await deps.banks.get(aboutKey(fingerprint)) : null
        if (!about) continue
        const { name, description, opened } = JSON.parse(new TextDecoder().decode(about)) as { name: string; description: string; opened: string }
        entries.push({ kind: 'file', name, repo: null, version: null, description, stars: null, file: { fingerprint, opened, used: used?.has(fingerprint) ?? true } })
      }
      return entries.sort((a, b) => (a.file!.opened < b.file!.opened ? 1 : -1))
    } catch {
      return []
    }
  }
  /** an opened file's build and its entry off the device; a career that plays on it keeps both. */
  async function removeFile(fingerprint: string): Promise<void> {
    if (!deps.banks || ((await filesInUse())?.has(fingerprint) ?? true)) return
    await deps.banks.delete(aboutKey(fingerprint)).catch(() => {})
    await deps.banks.delete(fileKey(fingerprint)).catch(() => {})
  }
  /**
   * an almanac opened from a file of the player's, plain or gzipped: checked as a downloaded one, kept on the device and put in
   * force. It takes the place of a kept one with its name that no career plays on. A career finds it by its fingerprint, so a file
   * that carries the fingerprint of one a career plays on and is not that same file is refused `changed`. A refusal leaves the
   * almanac in force as it was.
   */
  async function openAlmanac(id: number, file: Blob, fileName: string): Promise<Response> {
    const progress = (stage: 'fetch' | 'parse' | 'index', done: boolean) => push({ v: PROTOCOL_VERSION, push: 'pack-progress', stage, done })
    if (file.size > MAX_BUILD_BYTES) return refuse(id, 'too-large', `the file is ${file.size} bytes, the limit ${MAX_BUILD_BYTES}`)
    let bytes: Uint8Array, read: ReturnType<typeof readChosen>
    try {
      progress('fetch', false)
      bytes = new Uint8Array(await file.arrayBuffer())
      if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
        const plain = await gunzipCapped(bytes, MAX_BUILD_BYTES)
        if (plain === 'too-large') return refuse(id, 'too-large', `the file unpacks to over ${MAX_BUILD_BYTES} bytes`)
        if (plain === 'garbled') return refuse(id, 'not-json', 'the file is a damaged gzip')
        bytes = plain
      }
      progress('fetch', true)
      progress('parse', false)
      await deps.yieldToLoop()
    } catch {
      return refuse(id, 'not-json', 'the file could not be read')
    }
    try {
      read = readChosen(parseBuild(bytes), { repo: null, commit: null })
    } catch (e) {
      return e instanceof AlmanacFetchError ? refuse(id, e.reason, 'the file is not JSON') : refuse(id, 'invalid', (e as Error).message)
    }
    progress('parse', true)
    if (!read.ok) return refuse(id, read.reason, read.message)
    const { almanac } = read, { fingerprint } = almanac.record
    almanac.record.commit = fingerprint
    almanac.record.name ||= fileName.replace(/(\.json)?(\.gz)?$/i, '')
    const { name, description } = almanac.record
    if (deps.banks) {
      const used = (await filesInUse())?.has(fingerprint) ?? true
      const before = await keptBytes(fileKey(fingerprint)).catch(() => null)
      if (used && before && !(before.length === bytes.length && before.every((b, i) => b === bytes[i]))) {
        return refuse(id, 'changed', `a career plays on another build with the fingerprint ${fingerprint}`)
      }
      try {
        await deps.banks.put(fileKey(fingerprint), await gzip(bytes))
        await deps.banks.put(aboutKey(fingerprint), new TextEncoder().encode(JSON.stringify({ name, description, opened: deps.now?.() ?? new Date().toISOString() })))
      } catch (e) {
        if (!before) await deps.banks.delete(fileKey(fingerprint)).catch(() => {})
        return refuse(id, 'not-kept', (e as Error)?.message ?? 'the device refused the write')
      }
      for (const e of await almanacFiles()) if (e.name === name && e.file!.fingerprint !== fingerprint) await removeFile(e.file!.fingerprint)
    }
    chosen = almanac
    size = null
    sized = null   // drawn on a build this one may stand in for under the same fingerprint
    suggested = null
    return ok(id, { almanac: { ...chosen.record }, files: await almanacFiles() })
  }

  /**
   * the two almanacs the build itself carries, the official bank and the local almanac, read from its own files with no network and no pack load, so page 140 shows them while Start is on screen.
   */
  async function buildAlmanacs(): Promise<AlmanacEntryView[]> {
    const pin = await deps.almanacs.official().catch(() => null)
    return [
      { kind: 'official', name: pin?.name ?? '', repo: pin?.repo ?? null, version: pin?.version ?? null, description: pin?.description ?? '', stars: null },
      ...(deps.almanacs.localBuild ? [{ kind: 'local' as const, name: '', repo: null, version: null, description: '', stars: null }] : []),
    ]
  }

  /** page 140's official group, answered outside the mutation queue with no pack load and no search. */
  async function almanacOfficials(id: number): Promise<Response> {
    return ok(id, { officials: await buildAlmanacs() })
  }

  /**
   * New Career's list: official, local, then GitHub's search by stars less the blocklist and the official repository, each with
   * its latest published release (a repository with none is left out) and its description: the manifest's at the release, else
   * GitHub's. A repository whose release could not be checked is listed with no version; its release is asked at the choice.
   */
  async function almanacList(id: number): Promise<Response> {
    const entries = await buildAlmanacs()
    const pinRepo = entries[0]?.repo ?? null
    const list = await deps.almanacs.blocklist().catch(() => [] as string[])
    const found = await deps.almanacs.search()
    let left = 0, unreleased = 0
    if (found.ok) {
      const repos = found.repos.filter((r) => !(pinRepo && r.repo.toLowerCase() === pinRepo.toLowerCase()))
      const shown = repos.filter((r) => !blocked(r.repo, list))
      left = repos.length - shown.length
      const checks = await Promise.all(shown.map((r) => deps.almanacs.checked(r.repo)))
      listed.clear()
      for (const [i, r] of shown.entries()) {
        const c = checks[i]!
        if (c.ok && c.release === null) { unreleased++; continue }
        const release = c.ok ? c.release : null
        const entry: AlmanacEntryView = {
          kind: 'github', name: r.repo, repo: r.repo, version: release ? release.name || release.tag : null,
          description: release?.description || r.description, stars: r.stars,
        }
        entries.push(entry)
        listed.set(r.repo.toLowerCase(), entry)
      }
    }
    return ok(id, { almanacs: { entries, search: found.ok ? 'ok' : found.reason, blocked: left, unreleased, chosen: chosen?.record ?? await officialRecord() } })
  }

  /**
   * the almanac New Career draws from next: the official one at once; a community one at its latest published release, asked now,
   * downloaded at the commit its tag points to and checked; the local almanac of a build that serves one; one opened from a file, as the
   * device keeps it. A refusal leaves the almanac in
   * force as it was.
   */
  async function useAlmanac(id: number, choice: AlmanacChoice): Promise<Response> {
    if (choice.kind === 'official') {
      chosen = null
      size = null   // the size goes back to the suggested one of the almanac now in force
      const record = await officialRecord()
      return record ? ok(id, { almanac: record }) : packError(id, new PackLoadError('unreadable', 'official-almanac.json could not be read'))
    }
    const progress = (stage: 'fetch' | 'parse' | 'index', done: boolean) => push({ v: PROTOCOL_VERSION, push: 'pack-progress', stage, done })
    let built: unknown, where: { repo: string | null; commit: string | null; version: string | null; description: string }
    let keep: { key: string; gz: Uint8Array } | null = null
    try {
      progress('fetch', false)
      if (choice.kind === 'local') {
        if (!deps.almanacs.localBuild) return refuse(id, 'local', 'this build serves no local almanac')
        built = await deps.almanacs.localBuild()
        where = { repo: null, commit: null, version: null, description: '' }
      } else if (choice.kind === 'file') {
        built = await deviceBuild(fileKey(choice.fingerprint))
        if (built === null) return refuse(id, 'not-on-device', `${choice.fingerprint} is not on this device`)
        where = { repo: null, commit: choice.fingerprint, version: null, description: '' }
      } else {
        const latest = await deps.almanacs.latest(choice.repo)
        if (!latest.ok) return refuse(id, 'unreachable', latest.message)
        if (!latest.release) return refuse(id, 'no-release', `${choice.repo} has no published release`)
        const commit = await deps.almanacs.commit(choice.repo, latest.release.tag)
        const bytes = await deps.almanacs.build(choice.repo, commit)
        keep = { key: bankKey(choice.repo, commit), gz: await gzip(bytes) }   // kept once checked, for the career's resume
        built = parseBuild(bytes)
        where = {
          repo: choice.repo, commit, version: latest.release.name || latest.release.tag,
          description: listed.get(choice.repo.toLowerCase())?.description ?? '',
        }
      }
      progress('fetch', true)
    } catch (e) {
      if (e instanceof AlmanacFetchError) return refuse(id, e.reason, e.message)
      return refuse(id, 'unreachable', (e as Error).message)
    }
    progress('parse', false)
    await deps.yieldToLoop()
    let read: ReturnType<typeof readChosen>
    try {
      read = readChosen(built, where)
    } catch (e) {
      return refuse(id, 'invalid', (e as Error).message)
    }
    progress('parse', true)
    if (!read.ok) return refuse(id, read.reason, read.message)
    chosen = read.almanac
    if (keep) await keepBank(keep.key, keep.gz)
    size = null
    return ok(id, { almanac: { ...chosen.record } })
  }

  /** WM-248: the size the next draw and career take; null until the player chooses one, the almanac's suggested size. */
  let size: WorldSize | null = null
  /** the last seed's pack and clubs.json, with what the size lacks generated; one seed is read at a time. */
  let sized: { key: string; index: PackIndex; clubs: AlmanacClubs | null; added: GeneratedPart | null } | null = null
  /** the size of the community almanac in force before page 145 sets one, by its fingerprint; null when it draws the four-league
   *  world. */
  let suggested: { fingerprint: string; size: WorldSize | null } | null = null
  /**
   * WM-250…WM-252: the almanac in force (the one chosen on page 140) at the size in force on `seed`, with the players, coaches and
   * clubs it lacks generated from the seed, the official almanac giving their profiles; the almanac as it is when it lacks nothing,
   * its clubs.json then read only by a career. Before page 145 sets a size (the boot reads page 150's list and the draw), the
   * four-league world on the official almanac or a community almanac that can draw it (worldShortfall), else the community
   * almanac's suggested size (WM-248), generated where it lacks.
   */
  async function sizedPack(seed: string): Promise<{ index: PackIndex; clubs: AlmanacClubs | null; size: WorldSize; added: GeneratedPart | null }> {
    const base = await current()
    if (chosen && size === null && suggested?.fingerprint !== base.fingerprint) {
      suggested = { fingerprint: base.fingerprint, size: engine(() => (worldShortfall(base) === null ? null : defaultSize(base.pack))) }
    }
    const s = size ?? (chosen ? suggested?.size ?? null : null)
    if (s === null) return { index: base, clubs: null, size: FULL_WORLD, added: null }
    const key = `${base.fingerprint}|${s.areas.join(',')}|${s.secunda ? 's' : ''}|${seed}`
    if (sized?.key === key) return { index: sized.index, clubs: sized.clubs, size: s, added: sized.added }
    const n = sizeNeeds(base.pack, s)
    const lacks = Object.values(n.players).some((r) => r.generated > 0) || n.coaches.generated > 0 || n.clubs.some((c) => c.generated > 0)
    if (!lacks) {
      sized = { key, index: base, clubs: null, added: null }
      return { index: base, clubs: null, size: s, added: null }
    }
    const official = await loaded(), officialClubs = await clubsLoaded(), baseClubs = await currentClubs()
    const g = engine(() => generateWorld({ almanac: base.pack, almanacClubs: baseClubs, official: official.pack, officialClubs, size: s, seed }))
    const index = engine(() => buildPackIndex(g.pack, generatedFingerprint(base, s, seed)))
    sized = { key, index, clubs: g.clubs, added: g.added }
    return { index, clubs: g.clubs, size: s, added: g.added }
  }

  const packError = (id: number, e: unknown): Response => e instanceof PackLoadError
    ? fail(id, { code: 'pack', reason: e.reason, ...(e.problems.length ? { details: { problems: structuredClone(e.problems) } } : {}) })
    : fail(id, { code: 'pack', reason: 'unreadable' })

  /** a legend's real career; the pack names the DNA's player and its clubs, the block its seasons. */
  async function legendCareer(id: number, dnaId: number): Promise<Response> {
    let index: PackIndex
    const from = chosen
    try {
      index = session?.pack ?? (from ? from.index : await loaded())   // a career's pack holds its generated players
    } catch (e) {
      return packError(id, e)
    }
    const player = index.dnaById.get(dnaId as never)
    if (!player) {
      if (!index.coachByPerson.has(dnaId as never)) return rejected(id, 'unknown-legend')
      return ok(id, engine(() => legendCareerView(index, dnaId, null)))
    }
    const legend = from ? from.legends.get(player.id) ?? null : await deps.loadAlmanacLegend(player.id)
    return ok(id, engine(() => legendCareerView(index, dnaId, legend)))
  }

  async function sessionRequest(id: number, body: SessionRequest): Promise<Response> {
    switch (body.type) {
      case 'legend-career': return legendCareer(id, body.dnaId)
      case 'almanac-list': return almanacList(id)
      case 'almanac-officials': return almanacOfficials(id)
      case 'use-almanac': return useAlmanac(id, body.almanac)
      case 'open-almanac': return openAlmanac(id, body.file, body.name)
      case 'almanac-files': return ok(id, { files: await almanacFiles() })
      case 'remove-almanac':
        await removeFile(body.fingerprint)
        return ok(id, { files: await almanacFiles() })
      case 'pack-status':
        try {
          await loaded()
          return ok(id, { pack: 'ready' })
        } catch (e) {
          return packError(id, e)
        }
      case 'new-career': {
        let index: PackIndex, almanac: AlmanacClubs | null = null, world: WorldSize | null = null, added: GeneratedPart | null = null
        const from = chosen
        const seed = body.seed ?? deps.randomSeed()
        try {
          if (body.league !== undefined) {
            // the world of the size in force on the almanac in force, its generated players, coaches and clubs from the seed
            const p = await sizedPack(seed)
            index = p.index
            world = size || p.size !== FULL_WORLD ? p.size : null   // null: the four-league world no size was set for
            added = p.added
            almanac = p.clubs ?? await currentClubs()
          } else index = await current()
        } catch (e) {
          return packError(id, e)
        }
        const record = from ? from.record : packRecord
        const coach = { coach: body.coachId, ...(body.firstName !== undefined ? { firstName: body.firstName } : {}), ...(record ? { almanac: record } : {}) }
        const created = engine(() => createCareer(index, almanac && body.league !== undefined
          ? { seed, league: body.league, userClubId: body.clubId as ClubId, clubs: almanac, ...(body.redraws ? { redraws: body.redraws } : {}), ...(world ? { size: world } : {}), ...coach }
          : { seed, userClubId: body.clubId as ClubId, ...coach }))
        if ('error' in created) return rejected(id, created.error)
        session = created
        created.keepOwn = true   // the host packs the user's club's matches after each date
        career = null
        if (deps.store) {
          const start: CareerStart = {
            seed, userClubId: body.clubId, coach: body.coachId, ...(body.firstName !== undefined ? { firstName: body.firstName } : {}),
            ...(almanac && body.league !== undefined ? { league: body.league, ...(body.redraws ? { redraws: [...body.redraws] } : {}) } : {}),
            // a smaller world's size, and what was generated for it, which the save carries
            ...(almanac && body.league !== undefined && world ? { size: { areas: [...world.areas], secunda: world.secunda } } : {}),
            ...(almanac && body.league !== undefined && added ? { generated: added } : {}),
          }
          try {
            career = { id: await queued(() => newCareerId(deps.store!)), start }
            autosaveLater()
          } catch {
            career = null   // a store that fails leaves the career unsaved; it plays on
          }
        }
        return ok(id, { events: [], career: careerView(created), careerId: career?.id ?? null })
      }
      case 'simulate-to':
        return simulate(id, body.target, body.parts, body.talks, body.policy)
      case 'end-career': {
        // the draft's Restart; the career and its look-ahead copy go, so the next career starts from nothing of this one, and its
        // save with it
        const ended = career
        session = null
        ahead = null
        career = null
        if (ended && deps.store) await queued(() => deleteCareer(deps.store!, ended.id)).catch(() => null)
        return ok(id, { ended: true })
      }
      case 'list-careers': {
        if (!deps.store) return ok(id, { careers: [] })
        try {
          const { careers } = await queued(() => listCareers(deps.store!))
          return ok(id, {
            careers: await Promise.all(careers.map(async ({ careerId, meta, almanac }): Promise<SavedCareerView> => ({
              careerId, ...meta, coach: meta.coach ? { ...meta.coach } : null, bank: almanac === undefined ? null : await bankOf(almanac),
            }))),
          })
        } catch {
          return fail(id, { code: 'save', reason: 'store' })
        }
      }
      case 'resume-career': {
        if (!deps.store || !(await known(body.careerId))) return rejected(id, 'unknown-career')
        let r: Awaited<ReturnType<typeof opened>>
        try {
          r = await opened(body.careerId, body.download === true)
        } catch (e) {
          if (e instanceof PackLoadError) return packError(id, e)
          return fail(id, { code: 'save', reason: 'store' })
        }
        if ('refused' in r) return refuse(id, r.refused, r.message)
        if (isSaveError(r)) return fail(id, { code: 'save', reason: r.error })
        session = r.session
        ahead = null
        chosen = r.bank   // New Career's views and a legend's page read the career's own bank
        const start = r.save.envelope.career
        career = { id: body.careerId, start }
        // the career's size is the size in force when the bank New Career reads can hold it, so its seed draws its world
        const sizePack = chosen ? chosen.index.pack : r.session.pack.pack
        size = start.size && sizeFits(sizePack, start.size) ? { areas: [...start.size.areas], secunda: start.size.secunda } : null
        lastSaved = r.fellBack ? null : { s: r.session, version: r.session.version, reports: r.session.reports?.length ?? 0 }
        const almanac = r.session.world.almanac ?? null
        return ok(id, {
          resumed: {
            careerId: body.careerId, fellBack: r.fellBack, almanac: almanac ? { ...almanac } : null, bank: await bankOf(almanac),
            start: { seed: start.seed, coachId: start.coach, clubId: start.userClubId, firstName: start.firstName ?? null, league: start.league ?? null, redraws: start.redraws ? [...start.redraws] : null },
          },
          career: careerView(r.session),
        })
      }
      case 'delete-career': {
        if (!deps.store || !(await known(body.careerId))) return rejected(id, 'unknown-career')
        if (career?.id === body.careerId) { session = null; ahead = null; career = null }
        try {
          await queued(() => deleteCareer(deps.store!, body.careerId))
          await pruneUnused()   // a bank no saved career names goes with its last career
          return ok(id, { deleted: true })
        } catch {
          return fail(id, { code: 'save', reason: 'store' })
        }
      }
      case 'export-career': {
        // a stored career's snapshot bytes as stored; the open career is saved first as `save` does, so the file holds its latest
        // state
        if (!deps.store || !(await known(body.careerId))) return rejected(id, 'unknown-career')
        if (career?.id === body.careerId) await saveWhenPacked()
        const r = await queued(() => exportBytes(deps.store!, body.careerId))
        if (isSaveError(r)) return fail(id, { code: 'save', reason: r.error })
        const meta = r.save.envelope.meta
        return ok(id, {
          exported: {
            bytes: r.bytes,
            career: {
              careerId: body.careerId, ...meta, coach: meta.coach ? { ...meta.coach } : null,
              bank: await bankOf(r.save.world.almanac ?? null),
            },
          },
        })
      }
      case 'check-import': {
        // the file's checks in decodeEnvelope, then its meta against its world; a refusal leaves nothing staged
        staged = null
        if (body.bytes.length > SAVE_CAPS.compressed) return fail(id, { code: 'save', reason: 'oversized' })
        const opened = await decodeEnvelope(body.bytes)
        if (isSaveError(opened)) return fail(id, { code: 'save', reason: opened.error })
        if (metaProblem(opened.envelope.meta, opened.world)) return fail(id, { code: 'save', reason: 'format' })
        staged = { bytes: body.bytes, save: opened }
        const meta = opened.envelope.meta
        return ok(id, {
          staged: { ...meta, coach: meta.coach ? { ...meta.coach } : null, bank: await bankOf(opened.world.almanac ?? null) },
        })
      }
      case 'import-career': {
        // the staged bytes become a new career through saveTo, in the save queue; a failed write keeps the staging
        const s = staged
        if (!s) return rejected(id, 'nothing-staged')
        if (!deps.store) return fail(id, { code: 'save', reason: 'store' })
        const store = deps.store
        let importedId: string | null = null
        try {
          const r = await queued(async () => {
            const newId = await newCareerId(store)
            importedId = newId
            const entry: ListEntry = { meta: s.save.envelope.meta, fingerprint: s.save.envelope.pack.fingerprint, almanac: s.save.world.almanac ?? null }
            return saveTo(store, newId, s.bytes, entry)
          })
          if (!r.saved) return fail(id, { code: 'save', reason: 'store' })
        } catch {
          return fail(id, { code: 'save', reason: 'store' })
        }
        staged = null
        await pruneUnused()   // the imported career's bank, now named by its pointer, stays
        return ok(id, { imported: { careerId: importedId! } })
      }
      case 'drop-import':
        staged = null
        return ok(id, { dropped: true })
      case 'to-start': {
        // the career is saved and dropped; the start screen lists it
        await packing   // the date's reports are in the save
        const saved = autosave()
        session = null
        ahead = null
        career = null
        return ok(id, { saved: await saved })
      }
      case 'save':
        return ok(id, { saved: await saveWhenPacked() })
      case 'bench': {
        // the bench page's run, on a session of its own; the pack's load is timed when this request makes it
        const fresh = pack === null, t = performance.now()
        let index: PackIndex, almanac: AlmanacClubs, packLoadMs: number | null = null
        try {
          index = await loaded()
          if (fresh) packLoadMs = performance.now() - t
          almanac = await clubsLoaded()
        } catch (e) {
          return packError(id, e)
        }
        const { runBench } = await import('./bench-run.ts')
        const { seed, seasons } = body
        try {
          const result = await runBench(index, almanac, seed, seasons, {
            yieldToLoop: deps.yieldToLoop,
            onSeason: (season, ops) => push({ v: PROTOCOL_VERSION, push: 'bench-progress', season, seasons, packLoadMs, ops }),
          })
          return ok(id, { ...result, packLoadMs })
        } catch {
          return fail(id, { code: 'engine-fault', reason: 'exception' })
        }
      }
      case 'world-sizes':
      case 'use-size': {
        // WM-248: the sizes of the almanac in force; `use-size` sets the size the next draw and career take
        let index: PackIndex
        try {
          index = await current()
        } catch (e) {
          return packError(id, e)
        }
        if (body.type === 'use-size') {
          if (!sizeFits(index.pack, body.size)) return fail(id, { code: 'protocol', reason: 'invalid-field' })
          size = { areas: [...body.size.areas], secunda: body.size.secunda }
        }
        const shown = body.type === 'world-sizes' && body.size ? body.size : null
        return ok(id, engine(() => worldSizesView(index.pack, size, shown)))
      }
      case 'coaches':
      case 'manager-name':
      case 'world-draw': {
        let index: PackIndex, world: WorldSize
        try {
          ({ index, size: world } = await sizedPack(body.seed))
        } catch (e) {
          return packError(id, e)
        }
        if (body.type === 'coaches') return ok(id, engine(() => coachListView(index, body.seed)))
        if (body.type === 'world-draw') return ok(id, engine(() => worldDrawView(index, body.seed, body.redraws, world)))
        const view = engine(() => managerNameView(index, body.seed, body.coachId, body.n))
        return view ? ok(id, view) : rejected(id, 'unknown-coach')
      }
    }
  }

  /**
   * After `beforeLookAhead`, applies `advance-window-day` to a copy of a session on a window day (P6). It gives up
   * when the session or its version moved meanwhile or a simulation runs; an engine exception on the copy is left for the
   * user's own advance to meet.
   */
  function lookAhead(): void {
    const s = session
    ahead = null
    if (!s || (s.world.phase.kind !== 'summer-window' && s.world.phase.kind !== 'winter-window')) return
    const version = s.version
    void deps.beforeLookAhead().then(() => {
      if (session !== s || s.version !== version || simulation) return
      try {
        const { world, derived } = structuredClone({ world: s.world, derived: s.derived })
        const copy: Session = { ...s, world, derived, journal: [...s.journal], packing: [] }   // a fresh packing; reports shared with the career
        const r = applyCommand(copy, { type: 'advance-window-day' })
        if (r.ok) ahead = { base: s, version, copy, events: r.events }
      } catch {
        ahead = null
      }
    })
  }

  function command(id: number, body: CommandBody): Response {
    const s = session
    if (!s) return rejected(id, 'no-session')
    const at = calendarOf(s.world)
    if (body.type === 'advance-window-day' && ahead?.base === s && ahead.version === s.version) {
      const { copy, events } = ahead
      ahead = null
      session = copy
      packRecords(copy)   // the day computed ahead may have played the user's friendly
      const answer = ok(id, { events: engine(() => eventViews(copy, events)), career: careerView(copy) })
      autosaveLater()
      return answer
    }
    const r = engine(() => applyCommand(s, body as Command))
    if (!r.ok) return rejected(id, r.rejection.code, r.rejection)
    packRecords(s)   // after a date, the user's club's records wait for the host's packing
    const answer = ok(id, { events: engine(() => eventViews(s, r.events)), career: careerView(s) })
    if (calendarOf(s.world) !== at) autosaveLater()
    return answer
  }

  /**
   * nextStep → applyCommand until a decision, the target or `cancel`, one progress push per matchday and cup day (§11.5). Next
   * decision stops before each match of the user's club, the first step included, so it never plays one; the pre-match plays it.
   * WM-259: with a user's club a run opens a simulation with the sheet's parts before its first step (none when that is a stop), and
   * closes it before every answer and the save. Talks on follows autopilotStep; off follows nextStep, stopping at each decision.
   */
  async function simulate(id: number, target: SimulateTarget, parts?: DelegationPart[], talks?: boolean, policy?: LineupPolicy): Promise<Response> {
    const s = session
    if (!s) return rejected(id, 'no-session')
    const run = (simulation = { cancelled: false }), at = calendarOf(s.world)
    const withClub = s.world.userClubId !== null
    let first = true   // WM-259: a Season end run's first marked command opens its report
    let started = false
    const endSimulation = (): void => {
      if (withClub && session === s && s.world.simulation) engine(() => applyCommand(s, { type: 'simulation-end' }))
    }
    // a run that stopped while the user had no club (a sacking's job offer) could not close its simulation yet; close it now
    if (s.world.simulation) endSimulation()
    try {
      for (;;) {
        if (run.cancelled) {
          endSimulation()
          return ok(id, { stop: 'cancelled', career: careerView(s) })
        }
        const step = engine(() => withClub && talks === true ? autopilotStep(s, first, target) : nextStep(s, target, target === 'next-decision'))
        if ('stop' in step) {
          endSimulation()
          return ok(id, { stop: step.stop, career: careerView(s) })
        }
        if (withClub && !started) {
          const r = engine(() => applyCommand(s, { type: 'simulation-start', parts: parts ?? [], ...(policy !== undefined ? { policy } : {}) }))
          if (!r.ok) {
            endSimulation()
            return rejected(id, r.rejection.code, r.rejection)
          }
          started = true
        }
        const before = s.world.phase
        const md = matchdayOf(before)
        const r = engine(() => applyCommand(s, step))
        if (!r.ok) {
          endSimulation()
          return rejected(id, r.rejection.code, r.rejection)
        }
        packRecords(s)   // pack each date the simulation plays
        if ('autopilot' in step) first = false
        for (const event of engine(() => eventViews(s, r.events))) push({ v: PROTOCOL_VERSION, push: 'event', event })
        // one push a step, with the day it passed and the user's division as it left it
        const passed = phaseView(before), round = engine(() => liveRound(s))
        if (md !== null) push({ v: PROTOCOL_VERSION, push: 'simulate-progress', matchday: md, phase: phaseView(s.world.phase), passed, round })
        else push({ v: PROTOCOL_VERSION, push: 'simulate-day', passed, round })
        await deps.yieldToLoop()
        if (session !== s) return fail(id, { code: 'engine-fault', reason: 'exception' })
      }
    } finally {
      simulation = null
      endSimulation()
      if (session === s && calendarOf(s.world) !== at) autosaveLater()   // once, where the simulation stopped
    }
  }

  /**
   * `match-record` answers from the session's current record first, else from the kept report of the match, unpacked under a size
   * cap and checked against the view's shape; an entry that cannot be read is dropped and the query rejected no-record.
   */
  async function query(id: number, body: Extract<Request, { kind: 'query' }>['body']): Promise<Response> {
    const s = session
    if (!s) return rejected(id, 'no-session')
    const view = engine(() => runQuery(s, body))
    if (view.kind !== 'query-rejected') return ok(id, view)
    if (body.type === 'match-record' && view.code === 'no-record') {
      await packing   // the date's reports may still be gzipping
      const kept = s.reports?.find((r) => r.season === s.world.season && r.competition === body.competition && r.fixture === body.fixture)
      if (kept) {
        try {
          const gz = bytesOfBase64(kept.data)
          const raw = await gunzipCapped(gz, REPORT_CAP)
          if (typeof raw === 'string') throw new Error(raw)
          const parsed: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw))
          assertViewShape(parsed)
          const record = parsed as MatchRecordView
          if (record.kind !== 'match-record' || record.competition !== body.competition || record.fixture !== body.fixture) throw new Error('wrong record')
          return ok(id, record)
        } catch {
          const at = s.reports?.indexOf(kept) ?? -1
          if (at >= 0) s.reports!.splice(at, 1)
          return rejected(id, 'no-record')
        }
      }
    }
    return rejected(id, view.code)
  }

  async function handle(raw: unknown): Promise<Response> {
    const req = decodeRequest(raw)
    if (isProtocolError(req)) return fail(requestIdOf(raw), req)
    if (reloading) await reloading
    try {
      if (req.kind === 'cancel') {
        if (simulation) simulation.cancelled = true
        return ok(req.id, { cancelled: simulation !== null })
      }
      if (req.kind === 'query') return await query(req.id, req.body)
      // the app went to the background; the career is saved as it stands, between two steps of a simulation too
      if (req.kind === 'session' && req.body.type === 'save') return ok(req.id, { saved: await saveWhenPacked() })
      // a read of the pack and one file, which neither waits for nor blocks a mutation
      if (req.kind === 'session' && req.body.type === 'legend-career') return await legendCareer(req.id, req.body.dnaId)
      // page 140's search of GitHub, which reads no career, so the coach list behind it never waits for GitHub
      if (req.kind === 'session' && req.body.type === 'almanac-list') return await almanacList(req.id)
      // the opened files the device keeps, read beside it
      if (req.kind === 'session' && req.body.type === 'almanac-files') return ok(req.id, { files: await almanacFiles() })
      // the banks the build carries, read from its files with no pack load, so page 140 shows them while Start is on screen
      if (req.kind === 'session' && req.body.type === 'almanac-officials') return await almanacOfficials(req.id)
      if (simulation) return fail(req.id, { code: 'busy', reason: 'simulating' })
      const run = async () => {
        // the last calendar move's save is taken before this request changes anything; to-start and save take their own
        if (req.kind !== 'session' || (req.body.type !== 'to-start' && req.body.type !== 'save' && req.body.type !== 'export-career')) capture?.()
        const before = session, version = session?.version
        const r = await (req.kind === 'session' ? sessionRequest(req.id, req.body) : command(req.id, req.body))
        if (session !== before || session?.version !== version) lookAhead()
        return r
      }
      const answer = queue.then(run)
      queue = answer.catch(() => {})
      return await answer
    } catch (e) {
      if (e instanceof EngineFault) {
        if (reloading) await reloading
        return fail(req.id, { code: 'engine-fault', reason: 'exception' })
      }
      throw e
    }
  }

  /** Every save taken so far written, and the save of the moves marked meanwhile too. */
  async function saved(): Promise<void> {
    for (;;) {
      const at = saving, packAt = packing, genAt = captureGen
      await at
      await packAt
      await new Promise((resolve) => setTimeout(resolve, 0))
      if (saving === at && packing === packAt && writing === 0 && captureGen === genAt) return
    }
  }

  return { handle, onPush: (cb) => { listeners.push(cb) }, session: () => session, saved }
}

/**
 * Throws unless every view a response or push carries passes assertViewShape (DEC-14): the career, the events, a query's view, a
 * pushed event, a progress push's phase and a run's pushes' day passed and live round. Tests run it on every message, the game in
 * development builds.
 */
export function assertOutgoing(message: Response | Push): void {
  if ('push' in message) {
    if (message.push === 'event') assertViewShape(message.event)
    if (message.push === 'simulate-progress') assertViewShape({ type: 'phase-changed', phase: message.phase })
    if (message.push === 'simulate-progress' || message.push === 'simulate-day') {
      assertViewShape({ type: 'phase-changed', phase: message.passed })
      const round = message.round
      if (round) {
        assertViewShape(round.table)
        const int = Number.isSafeInteger
        const r = round.result
        if (r && !(int(r.matchday) && int(r.division) && r.fixtures.every((f) => int(f.homeId) && int(f.awayId) && int(f.homeGoals) && int(f.awayGoals)))) {
          throw new Error('live round: result')
        }
        if (round.moves.length !== round.table.rows.length || !round.moves.every(int)) throw new Error('live round: moves')
      }
    }
    return
  }
  if (!message.ok) return
  const r = message.result
  if ('kind' in r) return assertViewShape(r)
  if ('career' in r) assertViewShape(r.career)
  if ('events' in r) for (const e of r.events) assertViewShape(e)
}
