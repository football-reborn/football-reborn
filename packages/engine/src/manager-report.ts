// WM-259: the report a Season end run on autopilot keeps in the world: the matches the user's manager picked the side for,
// the bids he accepted, refused or asked more for, the contracts agreed or not, the loans he lent or borrowed, the youth
// picks, the signings and the forced sales. Each writer does nothing unless the session runs a marked command and the world holds
// a report; a new run opens one. WM-259: a simulation's run opens one too, and its matches count only with the lineup part.
import { delegatedParts } from './delegation.ts'
import { ownerOf } from './loans.ts'
import type { LoanShare, ManagerReportLine, Negotiation, PendingWindow, Session, World } from './types.ts'

/** WM-259: a new run starts its report: the season it runs in, no matches and no lines yet. */
export function openReport(world: World): void {
  world.managerReport = { season: world.season, matches: 0, lines: [] }
}

/** WM-259: whether the user's manager is running the club: the autopilot, or a simulation open with at least one part. */
export function reporting(session: Session): boolean {
  if (session.autopilot === true) return true
  const sim = session.world.simulation
  return sim !== undefined && (sim.parts.lineup === true || sim.parts.captains === true || sim.parts.tactics === true)
}

type ReportLineInput = Pick<ManagerReportLine, 'kind' | 'cloneId'>
  & Partial<Pick<ManagerReportLine, 'clubId' | 'outcome' | 'offerK' | 'askK' | 'feeK' | 'wageK' | 'years' | 'joins' | 'share' | 'refusal'>>

/** WM-259: one line of the run's report; nullable fields default to null and the outcome to `done`; a loan's `share` is kept only when given. */
export function reportLine(session: Session, line: ReportLineInput): void {
  const report = session.autopilot === true ? session.world.managerReport : undefined
  if (!report) return
  const out: ManagerReportLine = {
    kind: line.kind, cloneId: line.cloneId, clubId: line.clubId ?? null, outcome: line.outcome ?? 'done',
    offerK: line.offerK ?? null, askK: line.askK ?? null, feeK: line.feeK ?? null, wageK: line.wageK ?? null, years: line.years ?? null,
  }
  if (line.joins) out.joins = { window: line.joins.window, season: line.joins.season }
  if (line.share !== undefined) out.share = line.share
  if (line.refusal !== undefined) out.refusal = line.refusal
  report.lines.push(out)
}

/** WM-259: one match the user's manager picked the side for: his friendlies, league and cup matches. */
export function reportMatch(session: Session): void {
  if (!reporting(session) || !delegatedParts(session).lineup) return
  const report = session.world.managerReport
  if (report) report.matches++
}

/** WM-259: a completed talk's agreed contract, and the window a pending transfer joins in. */
export interface ReportAgreed { wageK: number; years: number; joins?: PendingWindow }

/**
 * WM-259: one of the user's own talks, listed when it ends: as the seller a `bid` with the buyer (none ended `outbid`,
 * `taken-over` or `chose-other`), as the buyer a line of its kind (`free-agent` a `signing`); a fee agreed and not completed is
 * `fell-through`, a bid ended `rejected` with no counter of the club's `refused`, anything else not completed `no-deal`.
 * WM-259, WM-276: a loan is a `loan-out` as the owner or a `loan-in` as the borrower; `done` when the loan completed,
 * `fell-through` when a share was agreed and the loan did not happen, `refused` as the owner when the talks ended `rejected` or
 * `seller-minimum` with no share agreed, else `no-deal`; its `share` is the share agreed, else the borrower's last offer.
 */
export function reportTalks(session: Session, n: Negotiation, agreed?: ReportAgreed, share?: LoanShare): void {
  if (session.autopilot !== true) return
  const report = session.world.managerReport
  if (!report) return
  const user = session.world.userClubId
  if (user === null) return
  if (n.kind === 'loan') {
    const asOwner = n.sellerId === user, asBorrower = n.buyerId === user
    if (!asOwner && !asBorrower) return
    if (asOwner && (n.end === 'lent' || n.end === 'sold')) return   // the deal that ended them has its own line
    const outcome: ManagerReportLine['outcome'] = n.status === 'completed' ? 'done'
      : share !== undefined ? 'fell-through'
      : asOwner && (n.end === 'rejected' || n.end === 'seller-minimum') ? 'refused'
      : 'no-deal'
    reportLine(session, {
      kind: asOwner ? 'loan-out' : 'loan-in', cloneId: n.cloneId, clubId: asOwner ? n.buyerId : n.sellerId, outcome, share: share ?? n.loan!.offer,
    })
    return
  }
  const asSeller = n.kind === 'purchase' && n.sellerId === user
  const asBuyer = n.buyerId === user
  if (!asSeller && !asBuyer) return
  if (asSeller && (n.end === 'outbid' || n.end === 'taken-over' || n.end === 'chose-other' || n.end === 'lent' || n.end === 'signed-elsewhere')) return
  const clone = session.world.clones[n.cloneId]
  const feeK = n.fee?.agreedK ?? null
  const joins = agreed?.joins
  if (asSeller) {
    const offerK = n.fee?.offerK ?? null, askK = n.fee?.counterK ?? null
    const outcome: ManagerReportLine['outcome'] = agreed ? 'done' : feeK !== null ? 'fell-through' : n.end === 'rejected' && askK === null ? 'refused' : 'no-deal'
    reportLine(session, { kind: 'bid', cloneId: n.cloneId, clubId: n.buyerId, outcome, offerK, askK, feeK, ...(joins ? { joins } : {}) })
    return
  }
  const kind: ManagerReportLine['kind'] = n.kind === 'free-agent' ? 'signing' : n.kind
  // WM-253, WM-270: a pre-contract's club is the clone's owner while he is on loan
  const clubId = n.kind === 'pre-contract' ? (clone ? ownerOf(clone) : null) : n.sellerId
  const offerK = n.kind === 'purchase' ? n.fee?.offerK ?? null : n.terms?.offerWageK ?? null
  const askK = n.kind === 'purchase' ? n.fee?.counterK ?? null : n.terms?.askWageK ?? null
  const outcome: ManagerReportLine['outcome'] = agreed ? 'done' : n.kind === 'purchase' && feeK !== null ? 'fell-through' : 'no-deal'
  reportLine(session, {
    kind, cloneId: n.cloneId, clubId, outcome, offerK, askK, feeK,
    ...(agreed ? { wageK: agreed.wageK, years: agreed.years } : {}), ...(joins ? { joins } : {}),
    ...(n.kind === 'renewal' && n.refusal ? { refusal: n.refusal } : {}),
  })
}
