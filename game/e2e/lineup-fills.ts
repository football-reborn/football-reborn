// UI-2800…UI-2803; WM-24: the lineup fills the user's eleven records when a starter left, is injured or is suspended. A career on
// the four-league world of seed e2e-1, its first coach and suggested club, the official almanac's pack under its pin's fingerprint,
// as New Career starts it, WITHOUT the AI harness: the user's club plays by the user's commands, so the engine records the fills.
// The draft is auto-completed, then the walk reaches each league matchday 1…30, settling decisions as settle does. Two points are
// saved as the game saves them, for the spec to place on the device and resume: `none` is the first matchday phase with no fill in
// either the newspaper or the lineup (`career-2803`); `fills` is the first matchday phase whose newspaper lists a fill with both
// names (`career-2800`), with the lines of its next matchday and, played on a copy of it through the matchday, the lines the
// newspaper lists on the day after it, a cup day included. The code of the tree that runs it plays and saves the career, so the run
// on main's code places a save main's game opens. One play serves every spec of a run: Playwright's single worker keeps the module,
// and so the promise.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import {
  applyCommand, buildPackIndex, coachListView, createCareer, managerNameView, runQuery, worldDrawView,
  type AlmanacRecord, type ClubId, type Command, type LineupFillView, type Session,
} from '../../packages/engine/src/index.ts'
import { envelopeText, saveMeta, type CareerStart } from '../src/persistence/envelope.ts'
import { MemoryStore } from '../src/persistence/memory-store.ts'
import { writeSave, type CareerPointer, type SnapshotRecord } from '../src/persistence/slots.ts'
import { copyOf, settle } from './one-sale.ts'
import { simulateTo } from './one-suspension.ts'
import type { Saved } from './season-saves.ts'

const ROOT = path.resolve(import.meta.dirname, '../..')
const SEED = 'e2e-1'

/** One line of the Home's lineup fills: the reason and both clone ids. */
export interface FillLine { reason: string; outId: number; inId: number }
export interface LineupFills {
  none: Saved
  fills: Saved & { lines: FillLine[]; after: FillLine[]; matchday: number }
}

function apply(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
}

/** Saves the career under `careerId` in the shared store of memory; returns the records the device's store takes. */
async function save(store: MemoryStore, s: Session, careerId: string, start: CareerStart, fingerprint: string): Promise<Saved> {
  const meta = saveMeta(s, new Date().toISOString())
  const saved = await writeSave(store, careerId, envelopeText(s, meta, start), { meta, fingerprint }, async () => {})
  if (!saved.saved) throw new Error(`the save failed: ${saved.reason}`)
  const snap = store.data.snapshots.get(saved.key) as SnapshotRecord
  return {
    careerId, snapshotKey: saved.key, snapshot: { ...snap, bytes: Buffer.from(snap.bytes).toString('base64') },
    pointer: store.data.careers.get(careerId) as CareerPointer, counters: [...store.data.counters],
  }
}

function newspaperFills(s: Session): LineupFillView[] {
  const news = runQuery(s, { type: 'newspaper' })
  if (news.kind !== 'newspaper') throw new Error(`newspaper query rejected: ${news.code}`)
  return news.lineupFills
}

function lineupFillsOf(s: Session): LineupFillView[] {
  const lineup = runQuery(s, { type: 'lineup' })
  if (lineup.kind !== 'lineup') throw new Error(`lineup query rejected: ${lineup.code}`)
  return lineup.fills
}

const fillLine = (f: LineupFillView): FillLine => ({ reason: f.reason, outId: Number(f.outId), inId: Number(f.inId) })

async function play(): Promise<LineupFills> {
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
  apply(s, { type: 'auto-complete-draft' } as Command)
  const store = new MemoryStore()
  let none: Saved | null = null
  let fills: LineupFills['fills'] | null = null
  for (let md = 1; md <= 30; md++) {
    simulateTo(s, { matchday: md })
    if (s.world.phase.kind !== 'matchday' || s.world.phase.next !== md) {
      throw new Error(`expected matchday ${md}, got ${JSON.stringify(s.world.phase)}`)
    }
    const news = newspaperFills(s)
    const lineup = lineupFillsOf(s)
    if (!none && news.length === 0 && lineup.length === 0) {
      none = await save(store, s, 'career-2803', start, pin.fingerprint)
    }
    if (!fills && news.length > 0 && news.every((l) => l.outName !== null && l.inName !== null)) {
      const lines = news.map(fillLine)
      const copy = copyOf(s)
      settle(copy)
      apply(copy, { type: 'play-matchday' } as Command)
      settle(copy)
      const after = newspaperFills(copy).map(fillLine)
      fills = { ...(await save(store, s, 'career-2800', start, pin.fingerprint)), lines, after, matchday: md }
    }
    if (none && fills) break
  }
  if (!none) throw new Error('no matchday by matchday 30 has no lineup fill in the newspaper and the lineup')
  if (!fills) throw new Error('no matchday by matchday 30 has a lineup fill with both names in the newspaper')
  return { none, fills }
}

let played: Promise<LineupFills> | null = null
/** The career's two saves, played once a run. */
export const lineupFills = (): Promise<LineupFills> => (played ??= play())

if (process.argv[1] === import.meta.filename) {
  void lineupFills().then((f) => console.log(JSON.stringify({ matchday: f.fills.matchday, lines: f.fills.lines, after: f.fills.after })))
}
