// WM-92, WM-97, WM-99, WM-109, WM-245: the plans of the free-signing spec (free-signing.spec.ts), played in Node with the game's own
// engine and pack. `early` is season 1's matchday 5, about to be played, where the spec signs a free agent: on a copy it finds the
// first free agent (highest market value, then lowest id) whose signing at twice his demand, opened on matchday 5, stays open as
// matchday 5 is played and completes into a pending signing for the winter window as matchday 6 is played, against the other clubs
// that may talk to him too. `late` is the same career played on to season 1's matchday 20 (after the winter window), where a
// signing agreed on the matchday joins next summer. Both saves are career-950 and career-951, placed on the device by the spec.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import {
  WM39, WM41, ageOf, applyCommand, buildPackIndex, coachListView, createCareer, demand, freeAgents, harnessAnswer, inTalks,
  managerNameView, nextStep, passDeadline, pendingArrivals, pendingDecisions, pendingOf, todaysFriendly, worldDrawView,
  type AlmanacRecord, type CloneId, type ClubId, type Command, type Session,
} from '../../packages/engine/src/index.ts'
import { envelopeText, saveMeta, type CareerStart } from '../src/persistence/envelope.ts'
import { MemoryStore } from '../src/persistence/memory-store.ts'
import { writeSave, type CareerPointer, type SnapshotRecord } from '../src/persistence/slots.ts'
import { copyOf } from './one-sale.ts'
import type { Saved } from './season-saves.ts'

const ROOT = path.resolve(import.meta.dirname, '../..')
const SEED = 'e2e-1'

/** The two saves and the free agent the spec signs on matchday 5, with his offer. */
export interface FreeSigningSaves {
  early: Saved
  late: Saved
  userClubId: number
  cloneId: number
  wageK: number
  years: number
}

function apply(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
}

/** The same save as season-saves' (the device's store records under `careerId`). */
async function save(s: Session, careerId: string, start: CareerStart, fingerprint: string): Promise<Saved> {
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

/** Plays the harness career (WM-114) to the phase of matchday `next` of season 1, about to be played. */
function toMatchday(s: Session, next: number): void {
  const w = s.world
  for (;;) {
    if (w.phase.kind === 'matchday' && w.phase.next === next) return
    if (w.phase.kind === 'season-end') throw new Error(`season 1 ended before matchday ${next}`)
    const step = nextStep(s, 'season-end')
    if ('stop' in step && step.stop !== 'decision') throw new Error(`stopped: ${step.stop} at ${w.phase.kind}`)
    if ('stop' in step && passDeadline(s)) continue
    const cmd = 'stop' in step ? harnessAnswer(s) : step
    if (cmd.type === 'advance-window-day' && todaysFriendly(w)) apply(s, { type: 'play-friendly' })
    apply(s, cmd)
  }
}

/** The save with the harness removed and no decision pending: answers them as the harness does, then checks again. */
async function saveSettled(s: Session, careerId: string, start: CareerStart, fingerprint: string): Promise<Saved> {
  const c = copyOf(s)   // no harness: the spec plays the user's club by hand
  for (let i = 0; i < 20 && pendingDecisions(c).length > 0; i++) apply(c, harnessAnswer(c))
  if (pendingDecisions(c).length) throw new Error(`decisions remain before saving ${careerId}: ${JSON.stringify(pendingDecisions(c))}`)
  return save(c, careerId, start, fingerprint)
}

/** The user's eligible squad plus his pending arrivals, WM-41's count. */
const squadCount = (s: Session, user: ClubId): number =>
  Object.values(s.world.clones).filter((c) => c.clubId === user && ageOf(c, s.world.season) >= WM39.eligibleAge).length
  + pendingArrivals(s.world, user).length

/** Answers only a lineup the fill cannot mend and the kept negotiation `keep`, and walks away from every other reply. */
function settleCopy(s: Session, keep?: number): void {
  for (;;) {
    const d = pendingDecisions(s)[0]
    if (!d) return
    if (d.kind === 'lineup-invalid') apply(s, { type: 'auto-pick-lineup', rotation: false })
    else if (d.kind === 'negotiation-reply' && d.negotiationId === keep) apply(s, { type: 'accept', negotiationId: keep } as Command)
    else if (d.kind === 'negotiation-reply') apply(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else return
  }
}

/** Plays matchday 5 on a copy of `base` for free agent `id`, offering twice his demand; returns his outcome and the offer. */
function trySigning(base: Session, id: CloneId): { ok: boolean; outcome: string; wageK: number; years: number } {
  const s = copyOf(base), w = s.world, user = w.userClubId!
  const dem = demand(w, s.derived, id)
  const wageK = 2 * dem.wageK, years = dem.years
  const opened = applyCommand(s, { type: 'open-negotiation', cloneId: id, wageK, years } as Command)
  if (!opened.ok) return { ok: false, outcome: `open ${opened.rejection.code}`, wageK, years }
  const n = (w.market?.negotiations ?? []).filter((x) => x.kind === 'free-agent' && x.cloneId === id && x.buyerId === user).at(-1)
  if (!n) return { ok: false, outcome: 'no talks', wageK, years }
  settleCopy(s, n.id)
  // a signing opened on matchday 5 is answered as matchday 6 is played; a matchday in a cup week stops at its cup day first
  for (const matchday of [5, 6]) {
    const played = applyCommand(s, { type: 'play-matchday' } as Command)
    if (!played.ok) return { ok: false, outcome: `play-matchday ${played.rejection.code}`, wageK, years }
    settleCopy(s, n.id)
    if (w.phase.kind === 'cup-day') {
      const cup = applyCommand(s, { type: 'play-cup-day' } as Command)
      if (!cup.ok) return { ok: false, outcome: `play-cup-day ${cup.rejection.code}`, wageK, years }
      settleCopy(s, n.id)
    }
    const now = (w.market?.negotiations ?? []).find((x) => x.id === n.id)
    if (matchday === 5 && (!now || now.status !== 'open' || pendingOf(w, id))) {
      return { ok: false, outcome: `after matchday 5: ${now ? `${now.status}${now.end ? `/${now.end}` : ''}` : 'no talks'}; pending ${pendingOf(w, id) ? 'yes' : 'none'}`, wageK, years }
    }
  }
  const after = (w.market?.negotiations ?? []).find((x) => x.id === n.id)
  const p = pendingOf(w, id)
  const ok = !!after && after.status === 'completed' && p?.window === 'winter' && p?.season === 1
  return {
    ok, wageK, years,
    outcome: `${after ? `${after.status}${after.end ? `/${after.end}` : ''}` : 'no talks'}; pending ${p ? `${p.window}/${p.season}` : 'none'}`,
  }
}

async function play(): Promise<FreeSigningSaves> {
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

  toMatchday(s, 5)
  const user = s.world.userClubId!
  const count = squadCount(s, user)
  if (count >= WM41.max) throw new Error(`the user's eligible squad plus pending arrivals is ${count} (WM-41's maximum is ${WM41.max})`)
  const early = await saveSettled(s, 'career-950', start, pin.fingerprint)

  const base = copyOf(s)
  const w = base.world
  const candidates = freeAgents(w)
    .filter((c) => !inTalks(w, c.id))
    .sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)
    .slice(0, 15)
  const tried: string[] = []
  let found: { cloneId: number; wageK: number; years: number } | null = null
  for (const c of candidates) {
    const r = trySigning(base, c.id)
    if (r.ok) { found = { cloneId: c.id, wageK: r.wageK, years: r.years }; break }
    tried.push(`${c.id} (value ${c.marketValueK}k): ${r.outcome}`)
  }
  if (!found) throw new Error(`freeSigningSaves: no free agent's signing completed on matchday 5; tried:\n${tried.join('\n')}`)

  toMatchday(s, 20)
  const late = await saveSettled(s, 'career-951', start, pin.fingerprint)
  return { early, late, userClubId: user, cloneId: found.cloneId, wageK: found.wageK, years: found.years }
}

let played: Promise<FreeSigningSaves> | null = null
/** The two saves and the signing's plan, played once a run. */
export const freeSigningSaves = (): Promise<FreeSigningSaves> => (played ??= play())

if (process.argv[1] === import.meta.filename) {
  const plan = await freeSigningSaves()
  console.log(JSON.stringify({
    early: { careerId: plan.early.careerId, snapshotKey: plan.early.snapshotKey },
    late: { careerId: plan.late.careerId, snapshotKey: plan.late.snapshotKey },
    userClubId: plan.userClubId, cloneId: plan.cloneId, wageK: plan.wageK, years: plan.years,
  }))
}
