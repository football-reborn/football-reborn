// UI-413…UI-415, DEC-37: on the e2e career, what the user does so that day 3 shows each end of a deal the reveal is about. On
// summer-window day 1 he offers a free agent of stature 6 or more his demand, who signs as day 3 begins (WM-97); on day 2 he bids
// for a clone of stature 6 or more (the highest level found first, so the reveal stays longest) and one for a clone below 6, each at
// a fee the seller agrees to on day 3, which opens the personal terms waiting for the user, whose Accept then completes the
// purchase. Found by playing the career the game's worker plays (one-sale.ts' e2eCareer) with the user's moves made as the e2e makes
// them: the offer on day 1, the two bids on day 2, the other clubs' bids walked away from before each Next window day, and on day 3
// the high bid's terms accepted before the low one's, before anything else. The levels are read from the pack's stature with
// DEC-37's thresholds, the names from the transfer-news view of each deal.
import {
  WM39, ageOf, applyCommand, demand, eventView, freeAgents, pendingDecisions,
  type CloneId, type CloneNameView, type Command, type EngineEvent, type Negotiation, type Session, type World,
} from '../../packages/engine/src/index.ts'
import { committedK } from '../../packages/engine/src/pending.ts'
import { copyOf, e2eCareer } from './one-sale.ts'

/** A deal of the plan: the clone, his role and market value (the Market's filters find him by them), what the user offers. */
export interface RevealDeal {
  cloneId: number; role: string; valueK: number; level: number; negotiationId: number
  feeK: number; wageK: number; years: number
  /** The clone's name as the view that reports the deal done gives it. */
  name: CloneNameView
}
export interface RevealPlan { high: RevealDeal; low: RevealDeal; free: RevealDeal }

/** DEC-37: the level of a legend of stature 7, 6.5 and 6; none below. */
const LEVEL = (stature: number): number => (stature >= 7 ? 3 : stature >= 6.5 ? 2 : stature >= 6 ? 1 : 0)
const FEE = 1.3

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
const talks = (w: World, cloneId: number): Negotiation | undefined =>
  (w.market?.negotiations ?? []).find((n) => n.buyerId === w.userClubId && n.cloneId === cloneId)
/** The clone's name as the transfer-news item just before the event that completes the talks `id` gives it, or null. */
function reported(s: Session, events: readonly EngineEvent[], id: number): { name: CloneNameView } | null {
  const i = events.findIndex((e) => e.type === 'negotiation-updated' && e.negotiationId === id && e.status === 'completed')
  const before = events[i - 1]
  if (i < 0 || before?.type !== 'transfer-news') return null
  const view = eventView(s, before)
  return view.type === 'transfer-news' && view.item.name ? { name: view.item.name } : null
}

type Move = { cloneId: number; feeK: number } | { cloneId: number; wageK: number; years: number }

/** Opens `moves` on a copy of day 1, settles, and advances `days` window days; the last day's events, null when refused. */
function run(base: Session, w0: World, moves: Move[], days: number): { s: Session; events: EngineEvent[] } | null {
  const s = copyOf(base, w0)
  for (const m of moves) if (!applyCommand(s, { type: 'open-negotiation', ...m } as Command).ok) return null
  let events: EngineEvent[] = []
  for (let d = 0; d < days; d++) {
    settle(s)
    const r = applyCommand(s, { type: 'advance-window-day' } as Command)
    if (!r.ok) return null
    events = r.events
  }
  return { s, events }
}

export function revealPlan(seed: string): RevealPlan {
  const { s: base } = e2eCareer(seed)
  const w0 = base.world, user = w0.userClubId!
  const spendK = w0.clubs[user].finance.budgetK - committedK(w0, user)
  const stature = (id: number) => base.pack.dnaById.get(w0.clones[id as CloneId].dnaId)!.statureScore
  const level = (id: number) => LEVEL(stature(id))
  const eligible = (id: number) => ageOf(w0.clones[id as CloneId], w0.season) >= WM39.eligibleAge
  // the purchases: clones at other clubs the budget covers at the fee, each half of it at most so that both fit
  const fee = (valueK: number) => Math.max(1, Math.round(valueK * FEE))
  const atClubs = Object.values(w0.clones)
    .filter((c) => c.clubId !== null && c.clubId !== user && c.joinedSeason !== w0.season && eligible(c.id) && fee(c.marketValueK) <= spendK / 2)
    .sort((a, b) => level(b.id) - level(a.id) || stature(b.id) - stature(a.id) || a.id - b.id)
  const highs = atClubs.filter((c) => level(c.id) > 0).slice(0, 40)
  const lows = atClubs.filter((c) => level(c.id) === 0).sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id).slice(0, 40)
  const frees = freeAgents(w0).filter((c) => eligible(c.id) && level(c.id) > 0).sort((a, b) => level(b.id) - level(a.id) || a.id - b.id)
  const offer = (id: number) => { const d = demand(w0, base.derived, id as CloneId); return { cloneId: id, wageK: d.wageK, years: d.years } }
  // each candidate alone: a purchase opened on day 2 whose seller agrees on day 3 (terms open, the user's turn) and whose Accept
  // completes it, a free agent offered on day 1 who signs as day 3 begins
  const agrees = (id: number): boolean => {
    const s = copyOf(base, w0)
    settle(s)
    if (!applyCommand(s, { type: 'advance-window-day' } as Command).ok) return false
    if (!applyCommand(s, { type: 'open-negotiation', cloneId: id, feeK: fee(w0.clones[id as CloneId].marketValueK) } as Command).ok) return false
    settle(s)
    if (!applyCommand(s, { type: 'advance-window-day' } as Command).ok) return false
    const n = talks(s.world, id)
    if (!n || n.status !== 'open' || n.stage !== 'terms' || n.turn !== 'buyer') return false
    return applyCommand(s, { type: 'accept', negotiationId: n.id } as Command).ok && talks(s.world, id)!.status === 'completed'
  }
  const signs = (id: number): boolean => {
    const r = run(base, w0, [offer(id)], 2)
    return !!r && talks(r.s.world, id)?.status === 'completed'
  }
  const hs = highs.filter((c) => agrees(c.id)).slice(0, 4), ls = lows.filter((c) => agrees(c.id)).slice(0, 4), fs = frees.filter((c) => signs(c.id)).slice(0, 4)
  // the three together, as the e2e plays them: the offer on day 1, the two bids on day 2
  for (const h of hs) for (const l of ls) for (const f of fs) {
    const s = copyOf(base, w0)
    const freeMove = offer(f.id)
    if (!applyCommand(s, { type: 'open-negotiation', ...freeMove } as Command).ok) continue
    settle(s)
    if (!applyCommand(s, { type: 'advance-window-day' } as Command).ok) continue
    // the Market filters by the clone's value on the day the browser offers for him (day 2 for the bids, day 1 for the free agent)
    const valueH = s.world.clones[h.id as CloneId].marketValueK, valueL = s.world.clones[l.id as CloneId].marketValueK
    const moves: Move[] = [{ cloneId: h.id, feeK: fee(h.marketValueK) }, { cloneId: l.id, feeK: fee(l.marketValueK) }]
    if (!moves.every((m) => applyCommand(s, { type: 'open-negotiation', ...m } as Command).ok)) continue
    settle(s)
    const adv = applyCommand(s, { type: 'advance-window-day' } as Command)
    if (!adv.ok) continue
    const events = adv.events, w = s.world
    const nf = talks(w, f.id), nh = talks(w, h.id), nl = talks(w, l.id)
    if (nf?.status !== 'completed' || !nh || !nl || [nh, nl].some((n) => n.status !== 'open' || n.stage !== 'terms' || n.turn !== 'buyer')) continue
    const rf = reported(s, events, nf.id)
    // the high bid's terms accepted, then the low one's, with the rest of day 2's decisions left as they are
    const ah = applyCommand(s, { type: 'accept', negotiationId: nh.id } as Command)
    const rh = ah.ok ? reported(s, ah.events, nh.id) : null
    const al = applyCommand(s, { type: 'accept', negotiationId: nl.id } as Command)
    const rl = al.ok ? reported(s, al.events, nl.id) : null
    if (!rf || !rh || !rl) continue
    const deal = (id: number, n: Negotiation, rep: { name: CloneNameView }, m: Move, valueK: number): RevealDeal => {
      const c = w0.clones[id as CloneId]
      return { cloneId: id, role: c.role, valueK, level: level(id), negotiationId: n.id, feeK: 'feeK' in m ? m.feeK : 0, wageK: 'wageK' in m ? m.wageK : 0, years: 'years' in m ? m.years : 0, name: rep.name }
    }
    return { high: deal(h.id, nh, rh, moves[0], valueH), low: deal(l.id, nl, rl, moves[1], valueL), free: deal(f.id, nf, rf, freeMove, w0.clones[f.id as CloneId].marketValueK) }
  }
  throw new Error(`seed ${seed}: no purchase above and below stature 6 and no free agent of stature 6 or more that complete on day 3 together`)
}

if (process.argv[1] === import.meta.filename) console.log(JSON.stringify(revealPlan(process.argv[2] ?? 'e2e-1')))
