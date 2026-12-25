// UI-361…UI-366: on the e2e career, five bids the user places on summer-window day 1 for AI clubs' clones, chosen so that on day 2
// the seller turns one down, the clone refuses one once its fee is agreed, the seller counters two (one counter above the budget,
// one within it, whose clone takes the user's accept to personal terms) and agrees one; that last one's terms, offered on day 2 at
// the clone's demand, are agreed on day 3. Found by playing the career the game's worker plays (one-sale.ts' e2eCareer) with the
// user's moves made as the e2e makes them: the bids in this order, each reply walked away from before Next window day, and on day 2
// the counter within the budget accepted and the terms offered first. Every draw of an answer is keyed by the season, the period,
// the buyer and the clone (WM-93, WM-97), so a bid's answer does not depend on the other bids, and the plan is checked on one more
// play with all five.
import {
  WM39, ageOf, applyCommand, pendingDecisions,
  type CloneId, type Command, type Negotiation, type Session, type World,
} from '../../packages/engine/src/index.ts'
import { committedK } from '../../packages/engine/src/pending.ts'
import { copyOf, e2eCareer } from './one-sale.ts'

/** What a bid gets on day 2. */
export type Want = 'rejected' | 'refused' | 'over' | 'within' | 'agreed'
/** A bid of the plan: the clone, his role and market value (the Market's filters find him by them), the fee, its talks' id. */
export interface PlanBid { want: Want; cloneId: number; role: string; valueK: number; feeK: number; negotiationId: number; sellerId: number }
/** The bids in the order placed; the refused clone's main reason; the agreed one's terms offered on day 2; the day-1 budget. */
export interface AnswersPlan { bids: PlanBid[]; refusal: string; wageK: number; years: number; budgetK: number }

const ORDER: Want[] = ['rejected', 'refused', 'over', 'within', 'agreed']
const LEVELS = [1.3, 1, 0.4, 0.75]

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

/** What day 2 shows of the user's bid for `cloneId`: one of the wants, or null for anything else. */
function outcome(w: World, cloneId: number, spendK: number): Want | null {
  const n = talks(w, cloneId)
  if (!n) return null
  if (n.status === 'closed') return n.end === 'rejected' ? 'rejected' : n.end === 'refused' && n.refusal ? 'refused' : null
  if (n.status !== 'open' || n.turn !== 'buyer') return null
  if (n.stage === 'terms') return 'agreed'
  return n.fee!.counterK! > spendK ? 'over' : 'within'
}

/** Places `bids` on a copy of day 1 and plays to day 2 as the e2e does; `all` false when the engine refused a bid at once. */
function playDay1(base: Session, w0: World, bids: { cloneId: number; feeK: number }[]): { s: Session; all: boolean } | null {
  const s = copyOf(base, w0)
  let all = true
  for (const b of bids) if (!applyCommand(s, { type: 'open-negotiation', cloneId: b.cloneId as CloneId, feeK: b.feeK } as Command).ok) all = false
  settle(s)
  return applyCommand(s, { type: 'advance-window-day' } as Command).ok ? { s, all } : null
}

export function answersPlan(seed: string): AnswersPlan {
  const { s: base } = e2eCareer(seed)
  const w0 = base.world, user = w0.userClubId!
  const spendK = w0.clubs[user].finance.budgetK - committedK(w0, user)
  // the dearest clones within the budget, whose sellers turn down or counter a low bid, and the cheapest, who would not start at
  // the user's club and so are the likeliest to refuse it (WM-97)
  const all = Object.values(w0.clones)
    .filter((c) => c.clubId !== null && c.clubId !== user && c.joinedSeason !== w0.season && c.marketValueK <= spendK && ageOf(c, w0.season) >= WM39.eligibleAge)
    .sort((a, b) => b.marketValueK - a.marketValueK || a.id - b.id)
  const pool = [...all.slice(0, 30), ...all.slice(-48)]
  // each clone's answer at each level of his value, six bids a play
  const found = new Map<Want, { cloneId: number; feeK: number }[]>()
  for (const level of LEVELS) {
    for (let i = 0; i < pool.length; i += 6) {
      const batch = pool.slice(i, i + 6).map((c) => ({ cloneId: c.id, feeK: Math.min(spendK, Math.max(1, Math.round(c.marketValueK * level))) }))
      const r = playDay1(base, w0, batch)
      if (!r) continue
      for (const b of batch) {
        const want = outcome(r.s.world, b.cloneId, spendK)
        if (want) found.set(want, [...(found.get(want) ?? []), b])
      }
    }
    if (ORDER.every((w) => (found.get(w)?.length ?? 0) > 0)) break
  }
  for (const w of ORDER) if (!found.get(w)?.length) throw new Error(`seed ${seed}: no bid on day 1 is ${w} on day 2`)
  // the five together: the counter within the budget accepted on day 2 opens its personal terms, and the agreed one's terms are
  // agreed on day 3
  const distinct = (w: Want, taken: { cloneId: number }[]) => found.get(w)!.find((x) => !taken.some((p) => p.cloneId === x.cloneId))
  for (const agreed of found.get('agreed')!) {
    for (const within of found.get('within')!.filter((x) => x.cloneId !== agreed.cloneId)) {
      const pick = new Map<Want, { cloneId: number; feeK: number }>([['agreed', agreed], ['within', within]])
      for (const w of ['rejected', 'refused', 'over'] as const) {
        const b = distinct(w, [...pick.values()])
        if (b) pick.set(w, b)
      }
      if (pick.size < 5) continue
      const bids = ORDER.map((w) => ({ want: w, ...pick.get(w)! }))
      const r = playDay1(base, w0, bids)
      if (!r || !r.all || bids.some((b) => outcome(r.s.world, b.cloneId, spendK) !== b.want)) continue
      const s = r.s, w = s.world
      // day 2 as the e2e plays it: the counter within the budget accepted, the agreed one's terms offered at his demand, the rest
      // walked away from
      const n = talks(w, within.cloneId)!, d = talks(w, agreed.cloneId)!
      if (!applyCommand(s, { type: 'accept', negotiationId: n.id } as Command).ok) continue
      if (n.status !== 'open' || n.stage !== 'terms') continue   // the clone refused the user once his fee was agreed
      const { demandWageK: wageK, demandYears: years } = d.terms!
      if (!applyCommand(s, { type: 'counter', negotiationId: d.id, wageK, years } as Command).ok) continue
      settle(s)
      if (!applyCommand(s, { type: 'advance-window-day' } as Command).ok) continue
      if (talks(s.world, agreed.cloneId)?.status !== 'completed') continue
      const refused = talks(w, pick.get('refused')!.cloneId)!
      return {
        bids: bids.map((b) => {
          const c = w0.clones[b.cloneId as CloneId], t = talks(w, b.cloneId)!
          return { want: b.want, cloneId: b.cloneId, role: c.role, valueK: c.marketValueK, feeK: b.feeK, negotiationId: t.id, sellerId: t.sellerId! }
        }),
        refusal: refused.refusal!, wageK, years, budgetK: spendK,
      }
    }
  }
  throw new Error(`seed ${seed}: no five bids of day 1 whose day-2 accept opens terms and whose agreed terms complete on day 3`)
}

if (process.argv[1] === import.meta.filename) console.log(JSON.stringify(answersPlan(process.argv[2] ?? 'e2e-1')))
