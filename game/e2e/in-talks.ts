// UI-445…UI-447, WM-92, WM-93, WM-109: on the e2e career, the user's bid for an AI club's clone placed in the summer window's first days whose
// fee the seller agrees, and whose personal terms the user keeps open with a counter each day until the clone agrees another club's
// terms and ends them (`chose-other`, the seller agrees every bid and the clone chooses); on the day that shows, a clone in another
// club's personal terms whom the user can bid for, and a clone the Market bars. Found by playing the career the game's worker plays
// (one-sale.ts' e2eCareer) with the user's moves made as the e2e makes them: the bid a few days before the
// day the clone signs for an AI club when the user stays out; each day the seller's counter
// accepted or the clone's ask countered with the same wage, every other reply walked away from, and Next window day.
import {
  WM39, ageOf, applyCommand, pendingDecisions,
  type CloneId, type Command, type Negotiation, type Session, type World,
} from '../../packages/engine/src/index.ts'
import { committedK } from '../../packages/engine/src/pending.ts'
import { talksMarks } from '../../packages/engine/src/views.ts'
import { copyOf, e2eCareer } from './one-sale.ts'

/** A clone as the Market's filters find him: his role and market value. */
export interface Found { cloneId: number; role: string; valueK: number }
/** One window day of the talks: the user's move on it, before Next window day. */
export type Move = { day: number; move: 'open'; feeK: number } | { day: number; move: 'accept' } | { day: number; move: 'terms'; wageK: number; years: number }
export interface InTalksPlan {
  /** The clone who chooses another club, the user's moves day by day, and the day the Home says so. */
  taken: Found & { moves: Move[]; day: number; negotiationId: number; sellerId: number }
  /** On that day: a clone in another club's personal terms, how many other clubs' talks he is in, and the fee the user offers. */
  inTalks: Found & { others: number; feeK: number }
  /** On that day: a clone the Market bars, and why. */
  barred: Found & { bar: string }
}

/** Walks away from every reply waiting for the user and signs the emergency fill, as answerDecisions does. */
function settle(s: Session): void {
  for (let i = 0; i < 50; i++) {
    const d = pendingDecisions(s)[0]
    if (!d) return
    if (d.kind === 'negotiation-reply') applyCommand(s, { type: 'walk-away', negotiationId: d.negotiationId } as Command)
    else if (d.kind === 'squad-short') applyCommand(s, { type: 'auto-sign-emergency' } as Command)
    else return
  }
}

const mineFor = (w: World, cloneId: number): Negotiation | undefined =>
  (w.market?.negotiations ?? []).find((n) => n.buyerId === w.userClubId && n.cloneId === cloneId && n.kind === 'purchase')
const spendOf = (w: World): number => w.clubs[w.userClubId!].finance.budgetK - committedK(w, w.userClubId!)
const LAST_DAY = 10
const FEES = [0.95, 0.85, 0.75]
const WAGES = [0.75, 0.85, 0.95]
/** How many days before the clone signs elsewhere the user's bid is placed: his personal terms last a few days, so a bid of day 1
 *  is over before most of the other clubs come. */
const LEADS = [3, 2, 4]
/** How long the search plays candidates before it gives the seed up: a seed that holds the moment gives it in the first dozens. */
const SEARCH_MS = 8 * 60_000

/** Plays the bid for `cloneId` at `feeK` from `w0`'s day; the moves and the day the clone chooses another club, or null. */
function playTaken(base: Session, w0: World, cloneId: number, feeK: number, wageShare: number): { moves: Move[]; s: Session } | null {
  const s = copyOf(base, w0), w = s.world
  const moves: Move[] = [{ day: w0.phase.kind === 'summer-window' ? w0.phase.day : -1, move: 'open', feeK }]
  if (!applyCommand(s, { type: 'open-negotiation', cloneId, feeK } as Command).ok) return null
  let wageK: number | null = null
  while (w.phase.kind === 'summer-window' && w.phase.day <= LAST_DAY) {
    const n = mineFor(w, cloneId)!
    if (n.status !== 'open') return n.end === 'chose-other' ? { moves, s } : null
    const day = w.phase.day
    if (n.turn === 'buyer' && n.stage === 'fee') {
      if (n.fee!.counterK! > spendOf(w) || !applyCommand(s, { type: 'accept', negotiationId: n.id } as Command).ok) return null
      moves.push({ day, move: 'accept' })
    } else if (n.turn === 'buyer' && n.stage === 'terms') {
      // the same wage each day, a share of his first demand: high enough that he counters, low enough that he does not agree
      wageK ??= Math.max(1, Math.floor(n.terms!.demandWageK * wageShare))
      const years = n.terms!.demandYears
      if (!applyCommand(s, { type: 'counter', negotiationId: n.id, wageK, years } as Command).ok) return null
      moves.push({ day, move: 'terms', wageK, years })
    }
    if (n.status !== 'open') return null
    settle(s)
    if (!applyCommand(s, { type: 'advance-window-day' } as Command).ok) return null
  }
  return null
}

export function inTalksPlan(seed: string): InTalksPlan {
  const { s: base } = e2eCareer(seed)
  const w0 = base.world, user = w0.userClubId!, spend = spendOf(w0)
  // the window played with no bid of the user's: the world of each day, the AI clubs' clones whose fee an AI club agrees, and the
  // day each signs for that club; with the user in personal terms that bid is answered against his agreed fee (WM-93)
  const days = new Map<number, World>(), agreed = new Map<number, number>(), signed = new Map<number, number>()
  const b = copyOf(base, w0)
  while (b.world.phase.kind === 'summer-window' && b.world.phase.day <= LAST_DAY) {
    const day = b.world.phase.day
    for (const n of b.world.market?.negotiations ?? []) {
      if (n.kind !== 'purchase' || n.stage !== 'terms' || n.sellerId === user || n.buyerId === user) continue
      if (!agreed.has(n.cloneId) && n.fee!.agreedK! <= spend) agreed.set(n.cloneId, n.fee!.agreedK!)
      if (n.status === 'completed' && !signed.has(n.cloneId)) signed.set(n.cloneId, day)
    }
    settle(b)
    days.set(day, structuredClone(b.world))
    if (!applyCommand(b, { type: 'advance-window-day' } as Command).ok) break
  }
  const pool = [...signed.entries()].filter(([id]) => {
    const c = w0.clones[id as CloneId]
    return agreed.has(id) && c.clubId !== null && c.clubId !== user && c.joinedSeason !== w0.season && ageOf(c, w0.season) >= WM39.eligibleAge
  })
  if (process.env.IN_TALKS_LOG) console.error(`candidates: ${pool.length}`)
  const until = Date.now() + SEARCH_MS
  for (const share of WAGES) for (const level of FEES) for (const lead of LEADS) {
      for (const [id, day] of pool) {
        const c = w0.clones[id as CloneId], from = days.get(day - lead)
        if (!from) continue
        if (Date.now() > until) throw new Error(`seed ${seed}: no take-over found in ${SEARCH_MS / 60_000} minutes; choose another seed`)
        // a fee under the AI club's, so its bid can still be agreed against the user's
        const feeK = Math.max(1, Math.min(spend, Math.round(agreed.get(id)! * level)))
        const r = playTaken(base, from, c.id, feeK, share)
        if (process.env.IN_TALKS_LOG) console.error(`clone ${c.id} fee ${feeK} wage ${share} lead ${lead}: ${r ? 'chose another club' : 'no'}`)
        if (!r) continue
        const w = r.s.world, n = mineFor(w, c.id)!
        const other = pickInTalks(r.s, c.id)
        const barred = pickBarred(w)
        if (!other || !barred) continue
        return {
          taken: { cloneId: c.id, role: c.role, valueK: c.marketValueK, moves: r.moves, day: w.phase.kind === 'summer-window' ? w.phase.day : -1, negotiationId: n.id, sellerId: n.sellerId! },
          inTalks: other, barred,
        }
      }
  }
  throw new Error(`seed ${seed}: no bid of the user's ends with the clone choosing another club by day ${LAST_DAY}`)
}

/** A clone of an AI club in another club's personal terms that the user can open talks for at his market value. */
function pickInTalks(s: Session, skip: number): (Found & { others: number; feeK: number }) | null {
  const w = s.world, spend = spendOf(w)
  const marks = talksMarks(w, Object.values(w.clones))
  const ids = [...marks.entries()].filter(([id, m]) => m.agreed && m.bar === null && id !== skip).map(([id]) => id)
    .sort((a, b) => w.clones[b].marketValueK - w.clones[a].marketValueK || a - b)
  for (const id of ids) {
    const c = w.clones[id], feeK = c.marketValueK
    if (c.clubId === null || feeK > spend) continue
    if (!applyCommand(copyOf(s), { type: 'open-negotiation', cloneId: id, feeK } as Command).ok) continue
    return { cloneId: id, role: c.role, valueK: c.marketValueK, others: marks.get(id)!.others, feeK }
  }
  return null
}

/** A clone the Market bars: a move agreed first, then a renewal, then the user's own clone on loan at another club. */
function pickBarred(w: World): (Found & { bar: string }) | null {
  const marks = talksMarks(w, Object.values(w.clones).filter((c) => c.clubId !== null))
  for (const bar of ['move-agreed', 'renewing', 'on-loan'] as const) {
    const ids = [...marks.entries()].filter(([, m]) => m.bar === bar).map(([id]) => id as CloneId).sort((a, b) => a - b)
    if (ids.length) {
      const c = w.clones[ids[0]]
      return { cloneId: c.id, role: c.role, valueK: c.marketValueK, bar }
    }
  }
  return null
}

if (process.argv[1] === import.meta.filename) console.log(JSON.stringify(inTalksPlan(process.argv[2] ?? 'e2e-3')))
