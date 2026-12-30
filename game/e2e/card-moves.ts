// UI-520, WM-113: a career on the four-league world played by the engine into season 2, saved as the game saves it, for
// card-moves.spec.ts to place on the device and resume. Seed e2e-1's first coach and its suggested club, the official almanac's
// pack under its pin's fingerprint, as New Career starts it; then every decision of the user's club taken by the AI rule (WM-114,
// the balance harness's policy) through season 1, its rollover and summer-window days of season 2 until a clone at an AI club has
// two moves in season 2. Every transfer-news event of the play is kept, so each clone's moves expected on his card come from the
// feed as the engine published it, never from the world's own record; every clone with a move the rollover recorded without an item
// (WM-128), the one who joined a club the rollover then took out of the world included, and every clone who went out on loan or came back (WM-276) is never a target. The code of the tree
// that runs it plays and saves the career, so the run on main's code places a save main's game opens.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import {
  afterRollover, applyCommand, buildPackIndex, coachListView, createCareer, harnessAnswer, managerNameView, nextStep, passDeadline, runQuery,
  todaysFriendly, worldDrawView, type AlmanacRecord, type ClubId, type Command, type MarketView, type Session, type TransferNews,
} from '../../packages/engine/src/index.ts'
import { envelopeText, saveMeta, type CareerStart } from '../src/persistence/envelope.ts'
import { MemoryStore } from '../src/persistence/memory-store.ts'
import { writeSave, type CareerPointer, type SnapshotRecord } from '../src/persistence/slots.ts'

const ROOT = path.resolve(import.meta.dirname, '../..')
const SEED = 'e2e-1'
/** The kinds of item where a clone changes club (WM-113). */
const MOVES = new Set<TransferNews['kind']>(['purchase', 'free-agent', 'upkeep', 'release', 'expiry'])

/** One move as the card shows it. */
export interface Move { season: number; from: number | null; to: number | null; feeK: number }
/** A clone to open by Market › Search's Name field, his code and generation, with the moves his card shows. */
export interface Target { cloneId: number; code: string; moves: Move[] }
/** A clone whose season 1 was played for two clubs or more, with the club rows his card shows, the row's club first. */
export interface SplitTarget { cloneId: number; code: string; starts: number; goals: number; clubs: { clubId: number; starts: number; goals: number }[] }
export interface MovesCareer {
  careerId: string
  snapshotKey: string
  snapshot: Omit<SnapshotRecord, 'bytes'> & { bytes: string }   // the bytes in base64
  pointer: CareerPointer
  /** The store's counters after the save, so the game's next snapshot takes a key of its own. */
  counters: [string, unknown][]
  /** A clone at an AI club with a purchase in season 1 and no move in season 2. */
  past: Target
  /** A clone at an AI club with two moves or more in season 2. */
  two: Target
  /** A clone at an AI club who never moved, with a row of season 1 at the club he is at. */
  none: Target
  /** A clone at an AI club who started league matches of season 1 for two clubs (WM-148). */
  split: SplitTarget
}

/** The clones of the rollover's moves that publish no item: those the clubs leaving the world freed and the entry-draft picks. */
interface Unpublished { left: Set<number>; picked: Set<number> }

function apply(s: Session, cmd: Command, feed: TransferNews[], wm128: Unpublished = { left: new Set(), picked: new Set() }): void {
  const r = applyCommand(s, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
  for (const e of r.events) {
    if (e.type === 'transfer-news') feed.push(e.item)
    if (e.type === 'club-left') wm128.left.add(e.clubId)
    if (e.type === 'entry-drafted') wm128.picked.add(e.cloneId)
  }
}

/** Plays the career and saves it under `careerId` in a store of memory; returns the records the device's store takes. */
export async function movesCareer(careerId = 'career-900'): Promise<MovesCareer> {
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
  const feed: TransferNews[] = []
  const w = s.world
  // a clone Market › Search lists (of eligible age, on no academy contract) at an AI club
  const searchable = () => new Set((runQuery(s, { type: 'market', filter: {} }) as MarketView).rows.map((r) => r.cloneId))
  const wm128: Unpublished = { left: new Set(), picked: new Set() }, touched = new Set<number>()
  const lent = (id: number) => feed.some((n) => n.cloneId === id && (n.kind === 'loan' || n.kind === 'loan-return'))
  const atAiClub = (id: number, listed = searchable()) => { const c = w.clones[id as never]; return c && c.clubId !== null && listed.has(id) && !touched.has(id) && !lent(id) }
  const movesBy = () => {
    const by = new Map<number, Move[]>()
    for (const n of feed) {
      if (MOVES.has(n.kind)) by.set(n.cloneId, [...(by.get(n.cloneId) ?? []), { season: n.season, from: n.fromClubId, to: n.toClubId, feeK: n.kind === 'purchase' ? n.feeK : 0 }])
    }
    return by
  }
  const two = () => { const listed = searchable(); return [...movesBy()].find(([id, m]) => atAiClub(id, listed) && m.filter((x) => x.season === 2).length >= 2) }
  for (;;) {
    if (w.season === 2 && w.phase.kind === 'summer-window' && two()) break
    if (w.season === 2 && w.phase.kind !== 'summer-window') throw new Error('no clone at an AI club has two moves in season 2\'s summer window')
    if (w.phase.kind === 'season-end') {
      const clubAt = new Map(Object.values(w.clones).map((c) => [c.id as number, c.clubId]))
      apply(s, { type: 'continue' }, feed, wm128)
      while (w.phase.kind === 'season-end') apply(s, harnessAnswer(s), feed, wm128)
      afterRollover(s)
      for (const [id, k] of clubAt) if (k !== null && wm128.left.has(k)) touched.add(id)
      for (const id of wm128.picked) touched.add(id)
      // the moves recorded at the rollover publish no item, a clone who joined at the rollover a club that then left the world included
      for (const m of w.transfers ?? []) if (m[0] === w.season) touched.add(m[3])
      continue
    }
    const step = nextStep(s, 'season-end')
    // the season's end is reached: the next turn of the loop plays the rollover
    if ('stop' in step && step.stop !== 'decision') { if ((w.phase.kind as string) === 'season-end') continue; throw new Error(`stopped: ${step.stop}`) }
    if ('stop' in step && passDeadline(s)) continue
    const cmd = 'stop' in step ? harnessAnswer(s) : step
    if (cmd.type === 'advance-window-day' && todaysFriendly(w)) apply(s, { type: 'play-friendly' }, feed)
    apply(s, cmd, feed)
  }
  const by = movesBy()
  const target = (id: number): Target => {
    const n = w.clones[id as never].name
    return { cloneId: id, code: `${n.dnaCode}-${n.generation}`, moves: by.get(id) ?? [] }
  }
  // the youngest first, so none of them is near retirement
  const listed = searchable()
  const living = Object.values(w.clones).filter((c) => atAiClub(c.id, listed)).sort((a, b) => b.birthSeason - a.birthSeason || a.id - b.id)
  const past = living.find((c) => { const m = by.get(c.id) ?? []; return m.some((x) => x.season === 1 && x.feeK > 0) && m.every((x) => x.season === 1) })
  const none = living.find((c) => !by.has(c.id) && c.seasons.some((r) => r.season === 1 && r.clubId === c.clubId))
  if (!past || !none) throw new Error('no clone with a purchase in season 1 alone, or none who never moved')
  const row1 = (id: number) => w.clones[id as never].seasons.find((r) => r.season === 1)
  const split = Object.values(w.clones).filter((c) => c.clubId !== null && c.clubId !== w.userClubId && listed.has(c.id))
    .sort((a, b) => b.birthSeason - a.birthSeason || a.id - b.id).find((c) => (row1(c.id)?.clubs ?? []).filter((x) => x.starts > 0).length >= 2)
  if (!split) throw new Error('no clone started league matches of season 1 for two clubs')
  const splitRow = row1(split.id)!
  const store = new MemoryStore()
  const meta = saveMeta(s, new Date().toISOString())
  const saved = await writeSave(store, careerId, envelopeText(s, meta, start), { meta, fingerprint: pin.fingerprint }, async () => {})
  if (!saved.saved) throw new Error(`the save failed: ${saved.reason}`)
  const snap = store.data.snapshots.get(saved.key) as SnapshotRecord
  return {
    careerId, snapshotKey: saved.key,
    snapshot: { ...snap, bytes: Buffer.from(snap.bytes).toString('base64') },
    pointer: store.data.careers.get(careerId) as CareerPointer, counters: [...store.data.counters],
    past: target(past.id), two: target(two()![0]), none: target(none.id),
    split: {
      cloneId: split.id, code: target(split.id).code, starts: splitRow.starts, goals: splitRow.goals,
      clubs: splitRow.clubs!.map(({ clubId, starts, goals }) => ({ clubId, starts, goals })),
    },
  }
}
