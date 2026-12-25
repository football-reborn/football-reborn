// WM-92, WM-245: the plans of the next-season spec (next-season.spec.ts), played in Node with the game's own engine and pack.
// `buyPlan` plays the e2e career's summer-window days as the spec's UI does until an AI club holds a clone who joined his club this
// season, then buys one for next season and checks it is a pending transfer for summer season 2 marked nextSeason; `sellerSave`
// plays season-saves' career to season 1's first matchday after the winter window, has an AI club bid for one of the user's clones
// who moved this season, and saves it as career-943 for the spec to place and resume.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import {
  WM39, ageOf, applyCommand, buildPackIndex, coachListView, committedK, createCareer, harnessAnswer, inTalks,
  managerNameView, marketDay, nextStep, openNegotiation, passDeadline, pendingDecisions, pendingOf, runQuery, todaysFriendly,
  worldDrawView,
  type AlmanacRecord, type ClubId, type CloneId, type Command, type MarketView, type Role, type Session, type Slot,
} from '../../packages/engine/src/index.ts'
import { envelopeText, saveMeta, type CareerStart } from '../src/persistence/envelope.ts'
import { MemoryStore } from '../src/persistence/memory-store.ts'
import { writeSave, type CareerPointer, type SnapshotRecord } from '../src/persistence/slots.ts'
import { copyOf, e2eCareer, settle } from './one-sale.ts'
import type { Saved } from './season-saves.ts'

const ROOT = path.resolve(import.meta.dirname, '../..')
const SEED = 'e2e-1'

/** The plan the buy spec replays: the user's club, the clone bought and his seller, the window day the offer opens, the fee, the
 *  day the deal completes, a control clone whose row keeps Offer, and the bought clone's role, position and market value (for the
 *  spec's Search filter). */
export interface BuyPlan {
  user: number
  cloneId: number
  sellerId: number
  day: number
  feeK: number
  doneDay: number
  control: number
  role: Role
  position: Slot
  valueK: number
  /** The tries skipped before the plan was found, with their reasons. */
  tried: string[]
}

/** The fee multipliers tried for a moved clone, of his market value. */
const MULTIPLIERS = [1.25, 1.5, 2, 3] as const

/** Plays one summer-window day as the spec's UI does (settled, the day's friendly, then the next day); the day loop and the tries share it. */
function playWindowDay(s: Session): { ok: true } | { ok: false; reason: string } {
  const w = s.world
  if (w.phase.kind !== 'summer-window') return { ok: false, reason: `not a summer window day: ${JSON.stringify(w.phase)}` }
  settle(s)
  if (todaysFriendly(w)) {
    const friendly = applyCommand(s, { type: 'play-friendly' } as Command)
    if (!friendly.ok) return { ok: false, reason: `play-friendly ${friendly.rejection.code}` }
  }
  const adv = applyCommand(s, { type: 'advance-window-day' } as Command)
  return adv.ok ? { ok: true } : { ok: false, reason: `advance-window-day ${adv.rejection.code}` }
}

/** The AI club's clones who joined a club this season, eligible, not academy, not in talks and not on loan, highest market value first. */
function movedCandidates(s: Session, user: ClubId): { id: CloneId; clubId: ClubId }[] {
  const w = s.world
  return Object.values(w.clones)
    .filter((c) => c.clubId !== null && c.clubId !== user && c.joinedSeason === w.season && ageOf(c, w.season) >= WM39.eligibleAge
      && !c.contract?.academy && !inTalks(w, c.id) && !c.loan)
    .sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)
    .slice(0, 30)
    .map((c) => ({ id: c.id, clubId: c.clubId! }))
}

/**
 * plays the e2e career's summer-window days as the spec's UI does (each day every reply walked away from and the emergency signing
 * made, the day's friendly played, then the next window day) until a window day 2..6 whose market holds an AI club's clone who
 * joined his club this season. On a copy of that day, opens a purchase of each such clone at the fee multipliers, walks away from
 * the day's replies, advances a day (playing a friendly when the day has one), and requires the fee agreed with the personal terms
 * waiting on the buyer; accepts the clone's ask and requires the talks completed with him still at his seller and a pending
 * transfer for summer season 2 marked nextSeason. Returns the first that works and a control clone on that day's market whose row
 * keeps Offer; throws with every try's reason otherwise.
 */
export function buyPlan(seed: string): BuyPlan {
  const { s: base0 } = e2eCareer(seed)
  const user = base0.world.userClubId!
  const base = copyOf(base0)
  const w = base.world
  const tried: string[] = []
  for (let d = 1; d < 6; d++) {
    const stepped = playWindowDay(base)
    if (!stepped.ok) { tried.push(`day ${d}: ${stepped.reason}`); break }
    if (w.phase.kind !== 'summer-window') break
    const day = w.phase.day
    if (day < 2 || day > 6) break
    const moved = movedCandidates(base, user)
    if (!moved.length) continue
    const spendK = w.clubs[user].finance.budgetK - committedK(w, user)
    for (const candidate of moved) {
      const c = w.clones[candidate.id]
      for (const mult of MULTIPLIERS) {
        const feeK = Math.round(c.marketValueK * mult)
        if (feeK > spendK) { tried.push(`${c.id} x${mult}: fee ${feeK} over budget ${spendK}`); continue }
        const s = copyOf(base), sw = s.world
        const opened = applyCommand(s, { type: 'open-negotiation', cloneId: c.id, feeK } as Command)
        if (!opened.ok) { tried.push(`${c.id} x${mult}: open ${opened.rejection.code}`); continue }
        const advanced = playWindowDay(s)
        if (!advanced.ok) { tried.push(`${c.id} x${mult}: ${advanced.reason}`); continue }
        const n = (sw.market?.negotiations ?? []).filter((x) => x.kind === 'purchase' && x.cloneId === c.id && x.buyerId === user).at(-1)
        if (!n || n.status !== 'open' || n.stage !== 'terms' || n.turn !== 'buyer' || n.fee?.agreedK == null) {
          tried.push(`${c.id} x${mult}: after day ${n ? `${n.status}/${n.stage}/${n.turn}${n.end ? `/${n.end}` : ''}` : 'no talks'}`)
          continue
        }
        const accepted = applyCommand(s, { type: 'accept', negotiationId: n.id } as Command)
        if (!accepted.ok) { tried.push(`${c.id} x${mult}: accept ${accepted.rejection.code}`); continue }
        const n2 = (sw.market?.negotiations ?? []).find((x) => x.id === n.id)
        const p = pendingOf(sw, c.id)
        if (!n2 || n2.status !== 'completed' || sw.clones[c.id].clubId !== candidate.clubId || !p || p.window !== 'summer' || p.season !== 2 || p.nextSeason !== true) {
          tried.push(`${c.id} x${mult}: end ${n2 ? `${n2.status}/${n2.end ?? ''}` : 'no talks'}, club ${sw.clones[c.id].clubId}, pending ${p ? `${p.window}/${p.season}/${p.nextSeason ?? false}` : 'none'}`)
          continue
        }
        const doneDay = sw.phase.kind === 'summer-window' ? sw.phase.day : day + 1
        const control = controlOn(base, user, c.mainPosition, c.marketValueK)
        if (control === null) { tried.push(`${c.id} x${mult}: no control clone on day ${day}'s market`); continue }
        return { user, cloneId: c.id, sellerId: candidate.clubId, day, feeK, doneDay, control, role: c.role, position: c.mainPosition, valueK: c.marketValueK, tried }
      }
    }
  }
  throw new Error(`buyPlan: no next-season plan on seed ${seed}; tried:\n${tried.join('\n')}`)
}

/** Another AI club's eligible clone, not moved, on `s`'s market whose row keeps Offer, of `position` and worth at most `maxValueK` (so
 *  the spec's position and highest-value filter shows him beside the plan's clone), highest value first. */
function controlOn(s: Session, user: ClubId, position: Slot, maxValueK: number): number | null {
  const w = s.world
  const market = runQuery(s, { type: 'market', filter: {} })
  if (market.kind !== 'market') return null
  const mv = market as MarketView
  const marks = new Map(mv.talks.map((m) => [m.cloneId, m]))
  const openMine = (w.market?.negotiations ?? []).filter((n) => n.status === 'open' && n.buyerId === user && n.kind !== 'renewal').length
  if (openMine >= 6) return null
  const rows = mv.rows
    .filter((r) => r.clubId !== null && r.clubId !== user && !r.academy && r.mainPosition === position && r.age >= WM39.eligibleAge
      && r.marketValueK <= maxValueK && !inTalks(w, r.cloneId as CloneId) && !pendingOf(w, r.cloneId as CloneId)
      && !w.clones[r.cloneId as CloneId].loan && w.clones[r.cloneId as CloneId].joinedSeason !== w.season
      && !marks.get(r.cloneId)?.bar && marks.get(r.cloneId)?.nextSeason !== true)
    .sort((a, b) => b.marketValueK - a.marketValueK || a.cloneId - b.cloneId)
  return rows[0]?.cloneId ?? null
}

/** The save of the seller's career: the records the device's store takes and the parties of the bid. */
export interface SellerSave {
  saved: Saved
  userClubId: number
  cloneId: number
  buyerId: number
  buyerName: string
  feeK: number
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

/** The AI clubs, lowest id first (the bidder is the first with a budget of 0 or more, as NXT-004 finds one). */
const aiClubs = (w: Session['world'], user: ClubId): ClubId[] =>
  (Object.keys(w.clubs).map(Number) as ClubId[]).filter((k) => k !== user).sort((a, b) => a - b)

async function playSeller(): Promise<SellerSave> {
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
  let winter = false
  for (;;) {
    if (w.phase.kind === 'winter-window') winter = true
    if (winter && w.phase.kind === 'matchday') break
    if (w.phase.kind === 'season-end') throw new Error('season 1 ended before its first matchday after the winter window')
    const step = nextStep(s, 'season-end')
    if ('stop' in step && step.stop !== 'decision') throw new Error(`stopped: ${step.stop} at ${w.phase.kind}`)
    if ('stop' in step && passDeadline(s)) continue
    const cmd = 'stop' in step ? harnessAnswer(s) : step
    if (cmd.type === 'advance-window-day' && todaysFriendly(w)) apply(s, { type: 'play-friendly' })
    apply(s, cmd)
  }
  const user = w.userClubId!
  const owned = Object.values(w.clones)
    .filter((c) => c.clubId === user && !c.loan && ageOf(c, w.season) >= WM39.eligibleAge && !c.contract?.academy && !inTalks(w, c.id))
    .sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)
  // the club may have signed nobody of its own this season (a clone on loan is his owner's to sell): its most valuable clone then
  // counts as this season's signing
  const u = owned.find((c) => c.joinedSeason === w.season) ?? owned[0]
  if (!u) throw new Error('no eligible non-academy clone the user\'s club owns at season 1\'s first matchday after the winter window')
  u.joinedSeason = w.season
  const k = aiClubs(w, user).find((j) => w.clubs[j].finance.budgetK >= 0)
  if (k === undefined) throw new Error('no AI club with a budget of 0 or more')
  openNegotiation(s, k, u.id, { feeK: u.marketValueK }, { limitK: 10 * u.marketValueK, need: { kind: 'bench', cloneId: u.id } }, marketDay(w, s.derived))
  const n = (w.market?.negotiations ?? []).filter((x) => x.kind === 'purchase' && x.cloneId === u.id && x.buyerId === k).at(-1)
  if (!n) throw new Error('the AI club\'s bid was not opened')
  delete s.harness
  const decisions = pendingDecisions(s)
  if (!decisions.some((d) => d.kind === 'negotiation-reply' && d.negotiationId === n.id)) {
    throw new Error(`pendingDecisions does not hold the bid ${n.id}: ${JSON.stringify(decisions)}`)
  }
  const saved = await save(s, 'career-943', start, pin.fingerprint)
  return { saved, userClubId: user, cloneId: u.id, buyerId: k, buyerName: pack.clubById.get(k)?.name ?? '', feeK: u.marketValueK }
}

let played: Promise<SellerSave> | null = null
/** The seller's save, played once a run. */
export const sellerSave = (): Promise<SellerSave> => (played ??= playSeller())

if (process.argv[1] === import.meta.filename) {
  const plan = buyPlan(SEED)
  const seller = await sellerSave()
  console.log(JSON.stringify({
    plan,
    seller: { careerId: seller.saved.careerId, snapshotKey: seller.saved.snapshotKey, userClubId: seller.userClubId, cloneId: seller.cloneId, buyerId: seller.buyerId, buyerName: seller.buyerName, feeK: seller.feeK },
  }))
}
