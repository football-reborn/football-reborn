// UI-801…UI-803, WM-148, UI-3492: a career on the four-league world played by the engine into season 2 and saved twice as the game
// saves it, for card-seasons.spec.ts to place on the device and resume: as this build writes it, and as an old save holds it,
// saveVersion 2 with no season row holding an average. Seed e2e-1's first coach and its suggested club, the official almanac's
// pack under its pin's fingerprint, as New Career starts it (card-moves.ts starts it alike); every decision of the user's club
// taken by the AI rule (WM-114) through season 1, its rollover and season 2 to matchday 4. Each target's averages expected on
// screen are the engine's own card and record views of the world saved, the stripped world's for the old save. UI-3492: the same
// career then played on to season 2's summary, saved a third time at the season's end before any answer, with a clone at an AI
// club who has starts in seasons 1 and 2 and his seasons from the engine's view of that world. UI-865: the same career then
// played on through season 2's summary and rollover into season 3's summer window and saved a fourth time, its Almanac holding
// the records of the clones retired after season 1, of one season, and after season 2, of two. The code of the tree that runs it
// plays and saves the career, so the run on main's code places saves main's game opens.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import {
  afterRollover, applyCommand, buildDerived, buildPackIndex, coachListView, createCareer, harnessAnswer, managerNameView, nextStep, passDeadline,
  runQuery, todaysFriendly, worldDrawView, type AlmanacRecord, type ClubId, type Command, type MarketView, type Session, type World,
} from '../../packages/engine/src/index.ts'
import { envelopeText, saveMeta, type CareerStart } from '../src/persistence/envelope.ts'
import { MemoryStore } from '../src/persistence/memory-store.ts'
import { writeSave, type CareerPointer, type SnapshotRecord } from '../src/persistence/slots.ts'

const ROOT = path.resolve(import.meta.dirname, '../..')
const SEED = 'e2e-1'
/** A finished season as the views give it; on a build that kept none its average is undefined. */
export interface Row { season: number; starts: number; averageRating: number | null }
/** A clone to open by Market › Search's Name field, or by the Almanac's search for a retired one, his code and generation. */
export interface Target { cloneId: number; code: string; seasons: Row[]; career: number | null }
/** The targets as one save shows them. */
export interface Shown { rated: Target; idle: Target; retired: Target }
export interface Save {
  careerId: string
  snapshotKey: string
  snapshot: Omit<SnapshotRecord, 'bytes'> & { bytes: string }   // the bytes in base64
  pointer: CareerPointer
}
export interface SeasonsCareer {
  /** The save as this build writes it, and the old save (saveVersion 2, no average on a row). */
  current: Save; old: Save
  /** The store's counters after all the saves, so the game's next snapshot takes a key of its own. */
  counters: [string, unknown][]
  /** On each save: a clone at an AI club with starts in seasons 1 and 2; one with a season-1 row with no start; a retired clone with starts. */
  now: Shown; before: Shown
  /** the save at season 2's summary before any answer, and on it a clone at an AI club with starts in seasons 1 and 2, his seasons from that world. */
  ended: Save; endedTarget: Target
  /** the save in season 3's summer window, and on it a retired clone's record of one season and one of two, each with starts. */
  later: Save; records: { one: Totals; two: Totals }
}
/** a retired clone to open by the Almanac's search, his code and generation, and the totals his record's view gives. */
export interface Totals { cloneId: number; code: string; seasons: number; starts: number; goals: number }

function apply(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
}

type Average = { averageRating: number | null }
const asRow = (x: Row): Row => ({ season: x.season, starts: x.starts, averageRating: x.averageRating })
const codeOf = (n: { dnaCode: string; generation: number }) => `${n.dnaCode}-${n.generation}`

/** a living clone's target from the engine's own card view of the session's world. */
function targetOf(s: Session, id: number): Target {
  const v = runQuery(s, { type: 'clone', cloneId: id as never }) as unknown as { seasons: Row[]; career: Average }
  const n = s.world.clones[id as never].name
  return { cloneId: id, code: codeOf(n), seasons: v.seasons.map(asRow), career: v.career.averageRating }
}

function shown(s: Session, ids: { rated: number; idle: number; retired: number }): Shown {
  const r = s.world.history.retired[ids.retired as never]!
  const v = runQuery(s, { type: 'retired-clone', cloneId: ids.retired as never }) as unknown as { seasons: Row[]; totals: Average }
  return {
    rated: targetOf(s, ids.rated), idle: targetOf(s, ids.idle),
    retired: { cloneId: ids.retired, code: codeOf(r.name), seasons: v.seasons.map(asRow), career: v.totals.averageRating },
  }
}

/** Plays the session's career, the user's club under the AI rule, until `done` holds before a step. */
function playTo(s: Session, done: () => boolean): void {
  const w = s.world
  for (;;) {
    if (done()) return
    if (w.phase.kind === 'season-end') {
      apply(s, { type: 'continue' })
      while (w.phase.kind === 'season-end') apply(s, harnessAnswer(s))
      afterRollover(s)
      continue
    }
    const step = nextStep(s, 'season-end')
    if ('stop' in step && step.stop !== 'decision') { if ((w.phase.kind as string) === 'season-end') continue; throw new Error(`stopped: ${step.stop}`) }
    if ('stop' in step && passDeadline(s)) continue
    const cmd = 'stop' in step ? harnessAnswer(s) : step
    if (cmd.type === 'advance-window-day' && todaysFriendly(w)) apply(s, { type: 'play-friendly' })
    apply(s, cmd)
  }
}

/** the first retired clone, by id, whose record holds `seasons` seasons and a start, with the totals of its view. */
function totals(s: Session, seasons: number): Totals {
  const r = Object.values(s.world.history.retired).sort((a, b) => a.cloneId - b.cloneId)
    .find((x) => x.seasons.length === seasons && x.seasons.some((row) => row.starts > 0))
  if (!r) throw new Error(`no retired clone with starts and a record of ${seasons} seasons`)
  const v = runQuery(s, { type: 'retired-clone', cloneId: r.cloneId }) as unknown as { seasons: unknown[]; totals: { starts: number; goals: number } }
  return { cloneId: r.cloneId as number, code: `${r.name.dnaCode}-${r.name.generation}`, seasons: v.seasons.length, starts: v.totals.starts, goals: v.totals.goals }
}

/** Plays the career, saves it twice in a store of memory, once at season 2's summary and once more in season 3; returns the records the device's store takes. */
export async function seasonsCareer(): Promise<SeasonsCareer> {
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
  playTo(s, () => w.season === 2 && w.phase.kind === 'matchday' && w.phase.next > 3)
  // a clone Market › Search lists (of eligible age, on no academy contract) at an AI club, the youngest first
  const listed = new Set((runQuery(s, { type: 'market', filter: {} }) as MarketView).rows.map((r) => r.cloneId))
  const living = Object.values(w.clones).filter((c) => c.clubId !== null && c.clubId !== w.userClubId && listed.has(c.id))
    .sort((a, b) => b.birthSeason - a.birthSeason || a.id - b.id)
  // at one club through season 1: a season split between two clubs has a row for each
  const rated = living.find((c) => c.seasonStats.starts > 0 && c.seasons.some((r) => r.season === 1 && r.starts > 0 && !r.clubs?.length))
  const idle = living.find((c) => c.seasons.some((r) => r.season === 1 && r.starts === 0))
  const retired = Object.values(w.history.retired).sort((a, b) => a.cloneId - b.cloneId).find((r) => r.seasons.some((x) => x.starts > 0))
  if (!rated || !idle || !retired) throw new Error('no clone with starts in seasons 1 and 2, none with a season 1 of no start, or no retired clone with starts')
  const ids = { rated: rated.id as number, idle: idle.id as number, retired: retired.cloneId as number }

  const store = new MemoryStore()
  let meta = saveMeta(s, new Date().toISOString())
  const write = async (careerId: string, text: string): Promise<Save> => {
    const saved = await writeSave(store, careerId, text, { meta, fingerprint: pin.fingerprint }, async () => {})
    if (!saved.saved) throw new Error(`the save failed: ${saved.reason}`)
    const snap = store.data.snapshots.get(saved.key) as SnapshotRecord
    return { careerId, snapshotKey: saved.key, snapshot: { ...snap, bytes: Buffer.from(snap.bytes).toString('base64') }, pointer: store.data.careers.get(careerId) as CareerPointer }
  }
  const text = envelopeText(s, meta, start)
  const current = await write('career-910', text)
  // the save as an old build wrote it: saveVersion 2, its rows without an average
  const envelope = JSON.parse(text) as { saveVersion: number; world: { clones: Record<string, { seasons: Record<string, unknown>[] }>; history: { retired: Record<string, { seasons: Record<string, unknown>[] }> } } }
  envelope.saveVersion = 2
  for (const holder of [...Object.values(envelope.world.clones), ...Object.values(envelope.world.history.retired)]) {
    for (const r of holder.seasons) delete r.ratingTenths
  }
  const old = await write('career-911', JSON.stringify(envelope))
  const stripped = structuredClone(w) as World
  for (const holder of [...Object.values(stripped.clones), ...Object.values(stripped.history.retired)]) {
    for (const r of holder.seasons) delete r.ratingTenths
  }
  const was: Session = { pack, world: stripped, derived: buildDerived(stripped), journal: [], version: 0 }
  const now = shown(s, ids), before = shown(was, ids)
  // season 2's summary, at the season's end before any answer: each clone's season row is pushed while the season's stats stay
  playTo(s, () => w.season === 2 && w.phase.kind === 'season-end' && w.phase.stage.name === 'summary')
  // a clone at an AI club, listed in the Market, at one club through both seasons: a season split between two clubs has a row for each
  const listedNow = new Set((runQuery(s, { type: 'market', filter: {} }) as MarketView).rows.map((r) => r.cloneId))
  const endedClone = Object.values(w.clones).sort((a, b) => a.id - b.id).find((c) => {
    if (c.clubId === null || c.clubId === w.userClubId || !listedNow.has(c.id)) return false
    const one = c.seasons.find((r) => r.season === 1), two = c.seasons.find((r) => r.season === 2)
    return !!one && !!two && one.starts > 0 && two.starts > 0 && !one.clubs?.length && !two.clubs?.length
  })
  if (!endedClone) throw new Error('no clone at an AI club with starts in seasons 1 and 2 at season 2\'s summary')
  const endedTarget = targetOf(s, endedClone.id as number)
  meta = saveMeta(s, new Date().toISOString())
  const ended = await write('career-913', envelopeText(s, meta, start))
  // on through season 2's summary and rollover, stopping at season 3's first step (its summer window), about a quarter of the time
  // the career took to season 2's matchday 4; the clones retired after season 2 leave records of two seasons
  playTo(s, () => w.season === 3)
  const records = { one: totals(s, 1), two: totals(s, 2) }
  meta = saveMeta(s, new Date().toISOString())
  const later = await write('career-912', envelopeText(s, meta, start))
  return { current, old, counters: [...store.data.counters], now, before, ended, endedTarget, later, records }
}
