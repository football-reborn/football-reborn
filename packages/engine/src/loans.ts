// Loans (WM-270, WM-276): a club lends an eligible clone to another club until the end of the season; the borrower pays
// his share of the wage each matchday and the owner the rest (finance.ts), and at the rollover every loan ends with his return.
// a borrower may end a loan early, paying the owner its share of the wage for every league matchday left to be paid.
import { clonesLentBy, clonesOfClub, loanMoved } from './club-index.ts'
import { newsItem, publishNews } from './contracts.ts'
import { WM34, WM91 } from './constants.ts'
import { payFee, wagePartK } from './finance.ts'
import { matchdayOf } from './fixtures.ts'
import type { EngineEvent } from './events.ts'
import type { ClubId } from './ids.ts'
import { setClub, signClone } from './shirts.ts'
import type { Clone, LoanShare, TransferNews, World } from './types.ts'

// WM-92, WM-270: ownerOf lives in pending.ts so contracts.ts can read it without a loans cycle; exported here for callers.
export { ownerOf } from './pending.ts'

/** WM-270: lend `c` from his club to `borrowerId` at the borrower's `share` of his wage; his owner and matches at his owner are kept. */
export function lendClone(world: World, c: Clone, borrowerId: ClubId, share: LoanShare): void {
  if (c.clubId === null) throw new Error(`clone ${c.id} has no club to lend him from`)
  if (c.clubId === borrowerId) throw new Error(`clone ${c.id} is already at club ${borrowerId}`)
  if (c.loan) throw new Error(`clone ${c.id} is already on loan`)
  c.loan = { ownerId: c.clubId, share, ownerMatches: c.clubMatches }
  c.lentSeason = world.season   // one loan a season
  loanMoved(world, c, c.clubId, true)   // the index lists the clones lent out
  signClone(world, c, borrowerId)
}

/** WM-270: club `k`'s clones lent out, ascending id. */
export function loansOut(world: World, k: ClubId): readonly Clone[] {
  return clonesLentBy(world, k)
}

/** WM-270: the clones club `k` holds on loan, ascending id. */
export function loansIn(world: World, k: ClubId): Clone[] {
  return clonesOfClub(world, k).filter((c) => c.loan !== undefined)
}

/**
 * the league matchdays still to be paid from `world.phase`: the whole season in either window, the matchdays from the
 * next one on a matchday or a cup day (a cup day pays the matchday before it), and none at the draft or the summary.
 */
function matchdaysLeft(phase: World['phase']): number {
  if (phase.kind === 'summer-window') return WM34.matchdays
  if (phase.kind === 'winter-window') return WM34.matchdays - WM91.winterAfterMatchday
  if (phase.kind === 'matchday' || phase.kind === 'cup-day') {
    const md = matchdayOf(phase)
    return md === null ? 0 : Math.max(0, WM34.matchdays + 1 - md)
  }
  return 0
}

/**
 * WM-87: what the borrower of `c` pays his owner to end the loan now: the borrower's share of the wage for every
 * league matchday left, 0 for a clone not on loan or at a phase that pays nothing.
 */
export function endLoanCostK(world: World, c: Clone): number {
  if (!c.loan || c.clubId === null) return 0
  return wagePartK(c, c.clubId) * matchdaysLeft(world.phase)
}

/**
 * WM-270, WM-87, WM-276: end `c`'s loan now, at window `when` on `day`: he returns to his owner with his matches there
 * as they stood when he left, no loan and a `loan-return` item from the borrower to the owner with the share. `arrival` gives
 * him a shirt at his owner (a mid-season return, where no window assigns shirts); the rollover leaves him without one.
 */
export function returnLoan(world: World, c: Clone, when: TransferNews['window'], day: number, arrival = false): TransferNews {
  if (!c.loan || c.clubId === null) throw new Error(`clone ${c.id} is not on loan`)
  const loan = c.loan, from = c.clubId
  setClub(world, c, loan.ownerId, arrival ? { arrival: true } : {})
  c.clubMatches = loan.ownerMatches
  delete c.loan
  loanMoved(world, c, loan.ownerId, false)
  return { ...newsItem(world, 'loan-return', c, from, loan.ownerId, c.contract?.wageK ?? 0, 0), window: when, day, share: loan.share as LoanShare }
}

/**
 * WM-270, WM-276: at the rollover every loan ends: the clone returns to his owner with his matches there as they stood
 * when he left, no shirt, no loan, and a `loan-return` item of the rollover from the borrower to the owner with the share.
 */
export function returnLoans(world: World): TransferNews[] {
  return Object.values(world.clones)
    .filter((x) => x.loan !== undefined)
    .sort((a, b) => a.id - b.id)
    .map((c) => returnLoan(world, c, 'rollover', 0))
}


/**
 * WM-270, WM-87, WM-276: end `c`'s loan early at window `when` on `day`: the borrower pays its owner the rest of its
 * share on the fees ledger lines (`payFee`), the clone returns at once with a shirt (`returnLoan`) and the news tells it. The
 * `end-loan` command and an AI borrower on the winter window's first day share this step. The item carries `paidK` when
 * the borrower paid something.
 */
export function endLoanNow(world: World, c: Clone, when: TransferNews['window'], day: number): EngineEvent[] {
  if (!c.loan || c.clubId === null) throw new Error(`clone ${c.id} is not on loan`)
  const costK = endLoanCostK(world, c)
  if (costK > 0) payFee(world, c.clubId, c.loan.ownerId, costK)
  const item = returnLoan(world, c, when, day, true)
  if (costK > 0) item.paidK = costK   // what the borrower paid the owner; absent when nothing
  return publishNews(world, [item])
}
