// the loan-buy career of the e2e spec (loan-buy.spec.ts), played in Node with the game's own engine and pack. On summer-window day
// 1 the user asks a loan-listed clone on loan at one of the five shares; the owner answers on day 2 (agrees or counters, the
// counter accepted), and the loan completes. On that same day the user opens a purchase of him from his owner at a fee; the next
// window day the owner agrees the fee and the clone's personal terms wait for the buyer, whose accept completes the talks with a
// pending transfer for summer season 2 marked nextSeason and the loan still running. The plan is found on a copy of the e2e career,
// never hard-coded.
import { applyCommand, buildDerived, harnessAnswer, nextStep, passDeadline, pendingDecisions, runQuery, todaysFriendly, type Clone, type CloneId, type Command, type MarketView, type Session } from '../../packages/engine/src/index.ts'
import { careerOn } from './boards-saves.ts'
import { copyOf, e2eCareer } from './one-sale.ts'
import { save, type Saved } from './season-saves.ts'

/** The plan the spec replays: the clubs, the clone asked on loan, the share asked and the owner's counter (if any), the share the
 *  loan completes at, the window days the loan is asked, the purchase opens and it completes, the fee, and a control clone of the
 *  user's not on loan. */
export interface LoanBuyPlan {
  user: number
  ask: number
  owner: number
  askShare: number
  counter: number | null
  share: number
  loanDay: number
  day: number
  doneDay: number
  feeK: number
  control: number
  /** The tries skipped before the plan was found, with their reasons. */
  tried: string[]
}

/** The five shares of a loanee's wage a borrower may pay (WM-270). */
const SHARES = [0, 25, 50, 75, 100] as const
/** The fee multipliers tried for the loanee, of his market value on the day the purchase opens. */
const MULTIPLIERS = [1, 1.25, 1.5, 2, 3] as const

/** Walks away from every reply waiting for the user and signs the emergency fill, as the spec's `settle` does through
 *  answerDecisions with nothing kept. */
function settleAll(s: Session, keep: ReadonlySet<number> = new Set()): void {
  for (let i = 0; i < 50; i++) {
    const ds = pendingDecisions(s)
    const walk = ds.find((d) => d.kind === 'negotiation-reply' && !keep.has(d.negotiationId))
    if (walk && walk.kind === 'negotiation-reply') {
      applyCommand(s, { type: 'walk-away', negotiationId: walk.negotiationId } as Command)
      continue
    }
    if (ds.some((d) => d.kind === 'squad-short')) {
      applyCommand(s, { type: 'auto-sign-emergency' } as Command)
      continue
    }
    return
  }
}

/** The next window day as the spec's `nextDay` plays it: the day's friendly played when it has one, then Next day. */
function advanceDay(s: Session): { ok: true } | { ok: false; reason: string } {
  const w = s.world
  if (w.phase.kind !== 'summer-window') return { ok: false, reason: `not a summer window day: ${JSON.stringify(w.phase)}` }
  if (todaysFriendly(w)) {
    const friendly = applyCommand(s, { type: 'play-friendly' } as Command)
    if (!friendly.ok) return { ok: false, reason: `play-friendly ${friendly.rejection.code}` }
  }
  const adv = applyCommand(s, { type: 'advance-window-day' } as Command)
  return adv.ok ? { ok: true } : { ok: false, reason: `advance-window-day ${adv.rejection.code}` }
}

export function loanBuyPlan(seed: string): LoanBuyPlan {
  const { s: base } = e2eCareer(seed)
  const w0 = base.world
  const user = w0.userClubId!
  const market = runQuery(base, { type: 'market', filter: {} })
  if (market.kind !== 'market') throw new Error(`seed ${seed}: market query rejected: ${JSON.stringify(market)}`)
  const mv = market as MarketView
  // the Market's For loan list, in the order the Search shows it: the clones within the budget less the fees committed first, each
  // part by value from the highest (ties to the lower id)
  const room = mv.counters ? mv.counters.budgetK - mv.counters.committedK : Infinity
  const over = (k: number): number => (k <= room ? 0 : 1)
  const asks = mv.rows
    .filter((r) => r.loanListed === true && r.clubId !== null)
    .sort((a, b) => over(a.marketValueK) - over(b.marketValueK) || b.marketValueK - a.marketValueK || a.cloneId - b.cloneId)
  const tried: string[] = []
  for (const row of asks) {
    const ask = row.cloneId as CloneId, owner = row.clubId!
    for (const askShare of SHARES) {
      const s = copyOf(base), w = s.world
      const opened = applyCommand(s, { type: 'open-negotiation', cloneId: ask, loanShare: askShare } as Command)
      if (!opened.ok) { tried.push(`${ask}/${askShare}: open loan ${opened.rejection.code}`); continue }
      // the rest of day 1's replies walked away from, as the spec's settle does before Next day
      settleAll(s)
      const d2 = advanceDay(s)
      if (!d2.ok) { tried.push(`${ask}/${askShare}: day 2 ${d2.reason}`); continue }
      if (w.phase.kind !== 'summer-window' || w.phase.day !== 2) { tried.push(`${ask}/${askShare}: day 2 phase ${JSON.stringify(w.phase)}`); continue }
      const loanNeg = (w.market?.negotiations ?? []).find((n) => n.kind === 'loan' && n.buyerId === user && n.cloneId === ask)
      let counter: number | null = null
      let share: number
      if (loanNeg && loanNeg.status === 'completed') {
        share = askShare
      } else if (loanNeg && loanNeg.status === 'open' && loanNeg.turn === 'buyer' && loanNeg.loan?.counter != null) {
        counter = loanNeg.loan.counter
        share = counter
        const accepted = applyCommand(s, { type: 'accept', negotiationId: loanNeg.id } as Command)
        const done = (w.market?.negotiations ?? []).find((n) => n.id === loanNeg.id)
        if (!accepted.ok || done?.status !== 'completed') {
          tried.push(`${ask}/${askShare}: day 2 accept counter ${counter} ${accepted.ok ? `${done?.status}/${done?.end ?? ''}` : accepted.rejection.code}`)
          continue
        }
      } else {
        tried.push(`${ask}/${askShare}: day 2 loan ${loanNeg ? `${loanNeg.status}/${loanNeg.end ?? ''}/turn ${loanNeg.turn}` : 'no talks'}`)
        continue
      }
      const loaned = w.clones[ask]
      if (!loaned || loaned.clubId !== user || loaned.loan?.ownerId !== owner || loaned.loan.share !== share) {
        tried.push(`${ask}/${askShare}: loan not in place (${loaned?.clubId}, ${JSON.stringify(loaned?.loan)})`)
        continue
      }
      // the rest of day 2's replies walked away from, as the spec's settle does before opening his card
      settleAll(s)
      const feeBaseK = w.clones[ask].marketValueK
      for (const mult of MULTIPLIERS) {
        const feeK = Math.round(feeBaseK * mult)
        const t = copyOf(s), tw = t.world
        const spendK = tw.clubs[user].finance.budgetK - ((runQuery(t, { type: 'market', filter: {} }) as MarketView).counters?.committedK ?? 0)
        if (feeK > spendK) { tried.push(`${ask}/${askShare} x${mult}: fee ${feeK} over budget ${spendK}`); continue }
        const purchase = applyCommand(t, { type: 'open-negotiation', cloneId: ask, feeK } as Command)
        if (!purchase.ok) { tried.push(`${ask}/${askShare} x${mult}: open purchase ${purchase.rejection.code}`); continue }
        // the rest of day 2's replies walked away from, as the spec's settle does before Next day
        settleAll(t)
        const d3 = advanceDay(t)
        if (!d3.ok) { tried.push(`${ask}/${askShare} x${mult}: day 3 ${d3.reason}`); continue }
        if (tw.phase.kind !== 'summer-window' || tw.phase.day !== 3) { tried.push(`${ask}/${askShare} x${mult}: day 3 phase ${JSON.stringify(tw.phase)}`); continue }
        const n = (tw.market?.negotiations ?? []).filter((x) => x.kind === 'purchase' && x.cloneId === ask && x.buyerId === user).at(-1)
        if (!n || n.status !== 'open' || n.stage !== 'terms' || n.turn !== 'buyer' || n.fee?.agreedK == null) {
          tried.push(`${ask}/${askShare} x${mult}: day 3 ${n ? `${n.status}/${n.stage}/${n.turn}${n.end ? `/${n.end}` : ''}` : 'no talks'}`)
          continue
        }
        // the rest of day 3's replies walked away from, keeping the purchase's reply as the spec does
        settleAll(t, new Set([n.id]))
        const accepted = applyCommand(t, { type: 'accept', negotiationId: n.id } as Command)
        if (!accepted.ok) { tried.push(`${ask}/${askShare} x${mult}: accept ${accepted.rejection.code}`); continue }
        const n2 = (tw.market?.negotiations ?? []).find((x) => x.id === n.id)
        const p = (tw.pendingTransfers ?? []).find((x) => x.cloneId === ask)
        const cx = tw.clones[ask]
        const ok = n2?.status === 'completed' && p !== undefined
          && p.sellerId === owner && p.buyerId === user && p.nextSeason === true && p.window === 'summer' && p.season === 2
          && cx.clubId === user && cx.loan?.ownerId === owner && cx.loan.share === share
        if (!ok) {
          tried.push(`${ask}/${askShare} x${mult}: end ${n2 ? `${n2.status}/${n2.end ?? ''}` : 'no talks'}, pending ${p ? JSON.stringify(p) : 'none'}, loan ${JSON.stringify(cx.loan)}, club ${cx.clubId}`)
          continue
        }
        const control = Object.values(tw.clones)
          .filter((c) => c.clubId === user && !c.loan && c.id !== ask)
          .sort((a, b) => a.id - b.id)[0]?.id
        if (control === undefined) { tried.push(`${ask}/${askShare} x${mult}: no control clone of the user's not on loan`); continue }
        return {
          user, ask, owner, askShare, counter, share, loanDay: 1, day: 2, doneDay: 3, feeK, control, tried,
        }
      }
    }
  }
  throw new Error(`loanBuyPlan: no loan-buy plan on seed ${seed} among ${asks.length} loan-listed clones; tried:\n${tried.join('\n')}`)
}

/** A clone on loan at a third club, not the user's, for the UI-3493 and UI-3494 saves. */
export interface ThirdClubTarget {
  cloneId: number
  /** The code and generation the Market's Name field finds, as the other prepared saves search it. */
  code: string
  owner: number
  ownerName: string
  borrower: number
  borrowerName: string
  season: number
  day: number
}
export interface ThirdClubLoanPlan extends Saved, ThirdClubTarget { user: number; feeK: number }
export interface ThirdClubPreContractPlan extends Saved, ThirdClubTarget { user: number }

function apply(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
}

/** The career played by the engine, the user's club by the AI rule, to the first day of the winter window. */
function playToWinter(s: Session): void {
  const w = s.world, own = s.harness
  s.harness = { userAi: true }
  for (let n = 0; w.phase.kind !== 'winter-window'; n++) {
    if (n > 2000 || w.phase.kind === 'season-end') throw new Error('season 1 did not reach its winter window')
    const next = nextStep(s, 'season-end')
    if ('stop' in next && next.stop !== 'decision') throw new Error(`stopped: ${next.stop}`)
    if ('stop' in next && passDeadline(s)) continue
    const cmd = 'stop' in next ? harnessAnswer(s) : next
    if (cmd.type === 'advance-window-day' && todaysFriendly(w)) apply(s, { type: 'play-friendly' })
    apply(s, cmd)
  }
  s.harness = own
}

/** A clone on loan at a club other than the user's, owned by another club, with a contract the user could sign. */
function thirdClubLoans(s: Session, user: number): Clone[] {
  return Object.values(s.world.clones)
    .filter((c) => c && c.loan && c.clubId !== null && c.clubId !== user && c.loan.ownerId !== user && c.contract && !c.contract.academy)
    .sort((a, b) => a.id - b.id)
}

function thirdClubTarget(s: Session, c: Clone): ThirdClubTarget {
  const n = c.name, owner = c.loan!.ownerId, borrower = c.clubId!
  return {
    cloneId: c.id, code: `${n.dnaCode}-${n.generation}`, owner,
    ownerName: s.pack.clubById.get(owner)?.name ?? '', borrower,
    borrowerName: s.pack.clubById.get(borrower)?.name ?? '',
    season: s.world.season, day: s.world.phase.kind === 'summer-window' || s.world.phase.kind === 'winter-window' ? s.world.phase.day : 0,
  }
}

/** UI-3493: summer-window day 2 after the AI clubs' day-1 loans, a third-club loanee the user can open a next-season purchase fee with. */
export async function thirdClubLoanPlan(seed = 'e2e-1'): Promise<ThirdClubLoanPlan> {
  const { s, start, fingerprint } = careerOn(seed)
  apply(s, { type: 'auto-complete-draft' })
  s.harness = { userAi: true }
  apply(s, { type: 'advance-window-day' })
  delete s.harness
  const w = s.world, user = w.userClubId!
  if (w.phase.kind !== 'summer-window' || w.phase.day !== 2) throw new Error(`seed ${seed}: not on summer-window day 2: ${JSON.stringify(w.phase)}`)
  const market = runQuery(s, { type: 'market', filter: {} }) as MarketView
  const room = market.counters ? market.counters.budgetK - market.counters.committedK : 0
  for (const c of thirdClubLoans(s, user)) {
    const card = runQuery(s, { type: 'clone', cloneId: c.id })
    if (card.kind !== 'clone-card' || card.talks?.bar != null || card.talks?.nextSeason !== true || card.preContract !== null || card.preContractBlock !== null) continue
    if (c.marketValueK <= 0 || c.marketValueK > room) continue
    const feeK = c.marketValueK
    if (!applyCommand(copyOf(s), { type: 'open-negotiation', cloneId: c.id, feeK } as Command).ok) continue
    const saved = await save(s, 'career-3493', start, fingerprint)
    return { ...saved, user, ...thirdClubTarget(s, c), feeK }
  }
  throw new Error(`thirdClubLoanPlan: no third-club loanee the user can buy on seed ${seed}`)
}

/** UI-3494: winter-window day 1, a third-club loanee in his contract's last season with an offerable pre-contract. */
export async function thirdClubPreContractPlan(seed = 'e2e-1'): Promise<ThirdClubPreContractPlan> {
  const { s, start, fingerprint } = careerOn(seed)
  apply(s, { type: 'auto-complete-draft' })
  playToWinter(s)
  const w = s.world, user = w.userClubId!
  if (w.phase.kind !== 'winter-window' || w.phase.day !== 1) throw new Error(`seed ${seed}: not on winter-window day 1: ${JSON.stringify(w.phase)}`)
  for (const c of thirdClubLoans(s, user)) {
    const before = runQuery(s, { type: 'clone', cloneId: c.id })
    if (before.kind !== 'clone-card' || before.talks?.bar != null) continue
    const until = c.contract!.untilSeason
    c.contract!.untilSeason = w.season
    s.derived = buildDerived(w)
    const card = runQuery(s, { type: 'clone', cloneId: c.id })
    const ok = card.kind === 'clone-card' && card.preContract !== null && card.preContractBlock === null
      && applyCommand(copyOf(s), { type: 'open-negotiation', cloneId: c.id, wageK: card.preContract.demandWageK, years: card.preContract.demandYears, preContract: true } as Command).ok
    if (!ok) {
      c.contract!.untilSeason = until
      s.derived = buildDerived(w)
      continue
    }
    const saved = await save(s, 'career-3494', start, fingerprint)
    return { ...saved, user, ...thirdClubTarget(s, c) }
  }
  throw new Error(`thirdClubPreContractPlan: no third-club loanee with a pre-contract on seed ${seed}`)
}

if (process.argv[1] === import.meta.filename) console.log(JSON.stringify(loanBuyPlan(process.argv[2] ?? 'e2e-1')))
