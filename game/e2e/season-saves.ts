// a career on the four-league world played by the engine through season 1 and saved as the game saves it at three points, for the
// specs to place on the device and resume (card-moves.ts plays the same way). Seed e2e-2's first coach and its suggested club, the
// official almanac's pack under its pin's fingerprint, as New Career starts it; every decision of the user's club taken by the AI
// rule (WM-114, the balance harness's policy). `late` is season 1's first matchday after the winter window, when Transfers holds
// the season's deals; `last` is season 1 at matchday 37 before the user's match, decisions answered (`career-904`); `summary` is
// season 1's summary, at the season's end before the rollover (`career-903`); `draft` is season 2's youth draft after season 1's
// end, the user's club on the clock, with what the engine's Auto-pick drafts there and the prospects it leaves at the user's next
// turn, played on a copy of the saved world as the game's worker reads it. The code of the tree that runs it plays and saves the
// career, so the run on main's code places a save main's game opens. One play a seed serves every spec of a run: Playwright's single
// worker keeps the module, and so the promise.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import type { Page } from '@playwright/test'
import {
  applyCommand, buildDerived, buildPackIndex, coachListView, createCareer, harnessAnswer, managerNameView, nextStep, passDeadline, pendingDecisions, runQuery,
  todaysFriendly, worldDrawView, type AlmanacRecord, type ClubId, type Command, type Session, type YouthDraftView,
} from '../../packages/engine/src/index.ts'
import { envelopeText, saveMeta, type CareerStart } from '../src/persistence/envelope.ts'
import { MemoryStore } from '../src/persistence/memory-store.ts'
import { writeSave, type CareerPointer, type SnapshotRecord } from '../src/persistence/slots.ts'

const ROOT = path.resolve(import.meta.dirname, '../..')
// e2e-2: on e2e-1 the board sacks the user at season 1's review, so the youth draft that follows holds no club of his
const DEFAULT_SEED = 'e2e-2'

/** A save as the device's store holds it. */
export interface Saved {
  careerId: string
  snapshotKey: string
  snapshot: Omit<SnapshotRecord, 'bytes'> & { bytes: string }   // the bytes in base64
  pointer: CareerPointer
  /** The store's counters after the save, so the game's next snapshot takes a key of its own. */
  counters: [string, unknown][]
}
/** A prospect of the youth draft: his clone id and role. */
export interface Prospect { cloneId: number; role: 'P' | 'D' | 'M' | 'F' }
export interface DraftSave extends Saved {
  /** The prospects listed with the user's club on the clock. */
  prospects: Prospect[]
  /** The prospect the engine's Auto-pick drafts for the user's club, chosen from every role. */
  autoPick: Prospect
  /** The prospects listed at the user's next turn after that Auto-pick and the AI clubs' picks, and that turn's round as the board
   *  counts it (from 1). */
  afterAuto: Prospect[]
  nextRound: number
}
export interface SeasonSaves {
  userClubId: number
  /** Every club of the career's world, with the names the pack gives it. */
  clubs: { clubId: number; name: string; shortName: string }[]
  late: Saved
  /** Season 1 at matchday 37 before the user's match, decisions answered. */
  last: Saved
  summary: Saved
  /** In the summary, a clone who joined another club this season, in no talks: his id and the text Market's name field finds him by. */
  moved: { cloneId: number; code: string }
  draft: DraftSave
}

function apply(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
}

export async function save(s: Session, careerId: string, start: CareerStart, fingerprint: string): Promise<Saved> {
  const store = new MemoryStore()
  const meta = saveMeta(s, new Date().toISOString())
  const saved = await writeSave(store, careerId, envelopeText(s, meta, start), { meta, fingerprint }, async () => {})
  if (!saved.saved) throw new Error(`the save failed: ${saved.reason}`)
  const snap = store.data.snapshots.get(saved.key) as SnapshotRecord
  return {
    careerId, snapshotKey: saved.key, snapshot: { ...snap, bytes: Buffer.from(snap.bytes).toString('base64') },
    pointer: store.data.careers.get(careerId) as CareerPointer, counters: [...store.data.counters],
  }
}

/** The youth draft's view, null outside the draft. */
const draftOf = (s: Session): YouthDraftView | null =>
  (s.world.phase.kind === 'season-end' && s.world.phase.stage.name === 'youth-draft' ? runQuery(s, { type: 'youth-draft' }) as YouthDraftView : null)
const prospectsOf = (v: YouthDraftView): Prospect[] => v.prospects.map((r) => ({ cloneId: r.cloneId, role: r.role as Prospect['role'] }))

type SeasonOne = Omit<SeasonSaves, 'draft'>

/** Season 1, and season 2's youth draft when `withDraft`: on some seeds the user's club has no turn in it. */
async function play(SEED: string, withDraft: true): Promise<SeasonSaves>
async function play(SEED: string, withDraft: false): Promise<SeasonOne>
async function play(SEED: string, withDraft: boolean): Promise<SeasonSaves | SeasonOne> {
  const runtime = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'build/runtime-pack.json.gz'))).toString('utf8')) as RuntimePack
  const clubs = JSON.parse(fs.readFileSync(path.join(ROOT, 'build/almanac/clubs.json'), 'utf8')) as AlmanacClubs
  const pin = JSON.parse(fs.readFileSync(path.join(ROOT, 'game/official-almanac.json'), 'utf8')) as Record<string, string>
  const almanac: AlmanacRecord = {
    name: pin.name, repo: pin.repo, commit: pin.commit, fingerprint: pin.fingerprint, version: pin.version ?? null, description: pin.description ?? '',
  }
  const pack = buildPackIndex(runtime, pin.fingerprint)
  const coach = coachListView(pack, SEED).coaches[0].coachId
  const firstName = managerNameView(pack, SEED, coach, 0)!.firstName
  const draw = worldDrawView(pack, SEED, [0, 0, 0, 0])
  const start: CareerStart = { seed: SEED, userClubId: draw.suggested, coach, firstName, league: 0, redraws: [0, 0, 0, 0] }
  const s = createCareer(pack, { seed: SEED, league: 0, userClubId: draw.suggested as ClubId, clubs, coach, firstName, redraws: [0, 0, 0, 0], almanac }) as Session
  s.harness = { userAi: true }   // WM-114: the user's club under the AI rule
  const w = s.world
  let late: Saved | null = null, last: Saved | null = null, winter = false
  for (;;) {
    if (w.phase.kind === 'winter-window') winter = true
    if (!late && winter && w.phase.kind === 'matchday') late = await save(s, 'career-901', start, pin.fingerprint)
    if (!last && w.phase.kind === 'matchday' && w.phase.next >= 37 && pendingDecisions(s).length === 0) last = await save(s, 'career-904', start, pin.fingerprint)
    if (w.phase.kind === 'season-end') break
    const step = nextStep(s, 'season-end')
    if ('stop' in step && step.stop !== 'decision') { if ((w.phase.kind as string) === 'season-end') continue; throw new Error(`stopped: ${step.stop}`) }
    if ('stop' in step && passDeadline(s)) continue
    const cmd = 'stop' in step ? harnessAnswer(s) : step
    if (cmd.type === 'advance-window-day' && todaysFriendly(w)) apply(s, { type: 'play-friendly' })
    apply(s, cmd)
  }
  if (!late) throw new Error('season 1 has no matchday after its winter window')
  if (!last) throw new Error('season 1 has no matchday at or after 37 with decisions answered')
  if (w.phase.kind !== 'season-end' || w.phase.stage.name !== 'summary') throw new Error('season 1 did not reach its summary')
  const summary = await save(s, 'career-903', start, pin.fingerprint)
  const mover = Object.values(w.clones).find((c) => c && c.clubId !== null && c.clubId !== w.userClubId && c.joinedSeason === w.season && !c.loan
    && !(w.pendingTransfers ?? []).some((p) => p.cloneId === c.id) && !(w.market?.negotiations ?? []).some((n) => n.status === 'open' && n.cloneId === c.id))
  if (!mover) throw new Error('season 1 moved no clone to another club')
  const moved = { cloneId: Number(mover.id), code: `${mover.name.dnaCode}-${mover.name.generation}` }
  const worldClubs = w.leagues.flatMap((l) => l.clubIds).map((id) => {
    const c = pack.clubById.get(id)!
    return { clubId: Number(id), name: c.name, shortName: c.shortName }
  })
  const seasonOne: SeasonOne = { userClubId: draw.suggested, clubs: worldClubs, late, last, summary, moved }
  if (!withDraft) return seasonOne
  // the season's end: Continue plays the rollover and the youth draft up to the user's club's first turn
  apply(s, { type: 'continue' })
  while (w.phase.kind === 'season-end' && draftOf(s)?.onTheClock !== w.userClubId) apply(s, harnessAnswer(s))
  const view = draftOf(s)
  if (!view) throw new Error('the youth draft ended before the user\'s club picked')
  delete s.harness
  const saved = await save(s, 'career-902', start, pin.fingerprint)
  const prospects = prospectsOf(view)
  // the game's worker reads the saved world and builds its derived data afresh; Auto-pick played there on a copy
  const world = structuredClone(w)
  const copy: Session = { ...s, world, derived: buildDerived(world), journal: [], version: 0 }
  apply(copy, { type: 'auto-draft-youth' })
  const picked = prospects.find((p) => world.clones[p.cloneId as never].clubId === w.userClubId)
  if (!picked) throw new Error('Auto-pick drafted no prospect for the user\'s club')
  const next = draftOf(copy)
  if (next?.onTheClock !== w.userClubId) throw new Error('the user\'s club has no second turn in the youth draft')
  return { ...seasonOne, draft: { ...saved, prospects, autoPick: picked, afterAuto: prospectsOf(next), nextRound: next.round + 1 } }
}

const played = new Map<string, Promise<SeasonSaves>>()
/** The saves of the career on `seed`, played once a run. */
export function seasonSaves(seed = DEFAULT_SEED): Promise<SeasonSaves> {
  if (!played.has(seed)) played.set(seed, play(seed, true))
  return played.get(seed)!
}

/** Season 1's saves alone, for a seed chosen for its table. */
export const seasonOneSaves = (seed: string): Promise<SeasonOne> => play(seed, false)

/**
 * Places the save's records in the device's store, as the game's worker writes them (card-moves.spec.ts places its own alike). A
 * counter only goes up: a save placed after a later one would else give the game's next save the later one's key, and overwrite it.
 */
export async function place(p: Page, c: Saved): Promise<void> {
  await p.evaluate((c) => new Promise<void>((resolve, reject) => {
    const req = indexedDB.open('football-reborn', 1)
    req.onupgradeneeded = () => { for (const s of ['snapshots', 'careers', 'counters']) req.result.createObjectStore(s) }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction(['snapshots', 'careers', 'counters'], 'readwrite')
      const bytes = Uint8Array.from(atob(c.snapshot.bytes), (ch) => ch.charCodeAt(0))
      tx.objectStore('snapshots').put({ ...c.snapshot, bytes }, c.snapshotKey)
      tx.objectStore('careers').put(c.pointer, c.careerId)
      const counters = tx.objectStore('counters')
      for (const [k, v] of c.counters) {
        const held = counters.get(k)
        held.onsuccess = () => { if (!(Number(held.result) >= Number(v))) counters.put(v, k) }
      }
      tx.oncomplete = () => { db.close(); resolve() }
      tx.onerror = () => reject(tx.error)
    }
  }), c)
}
