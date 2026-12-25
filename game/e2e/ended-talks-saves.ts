// two careers of the four-league world on the e2e seed, played by the engine in Node and saved as the game saves them, on a window
// day whose Next day ends talks of the user's own without a deal. `one`: a clone on loan at the user's club, asked for next season,
// refuses. `many`: seven talks end on one day, a clone of another club refusing after his club took the fee, fees turned down and a
// renewal the clone turns down among them. The offers are found on copies of the career, never hard-coded; every other reply is
// walked away from. One play serves every spec of a run.
import {
  applyCommand, eventViews, pendingDecisions, runQuery, todaysFriendly,
  type Command, type EngineEvent, type MarketView, type Negotiation, type NegotiationView, type Session,
} from '../../packages/engine/src/index.ts'
import { careerOn } from './boards-saves.ts'
import { copyOf, settle } from './one-sale.ts'
import { save, type Saved } from './season-saves.ts'

const SEED = 'e2e-1'
/** How many talks `many` ends on its day, and the window day the search stops at. */
const MANY = 7
const LAST_DAY = 14

/** A save and the user's talks its Next day ends, as the closed updates carry them. */
export interface EndedSave extends Saved { talks: NegotiationView[] }
export interface EndedSaves { one: EndedSave; many: EndedSave }

const must = (s: Session, cmd: Command): EngineEvent[] => {
  const r = applyCommand(s, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
  return r.events
}
const tries = (s: Session, cmd: Command): boolean => applyCommand(s, cmd).ok
const buy = (s: Session, cloneId: number, times: number): boolean =>
  tries(s, { type: 'open-negotiation', cloneId, feeK: Math.max(1, Math.round(s.world.clones[cloneId as never].marketValueK * times)) } as Command)
const last = (s: Session): Negotiation => s.world.market!.negotiations.at(-1)!

/** Next day as Home's NEXT plays it, the day's friendly first; the user's own talks it ended. */
function nextDay(s: Session): NegotiationView[] {
  const events = todaysFriendly(s.world) ? must(s, { type: 'play-friendly' }) : []
  events.push(...must(s, { type: 'advance-window-day' }))
  return eventViews(s, events).flatMap((e) => (e.type === 'negotiation-updated' && e.talk && e.talk.side === 'buyer' && e.talk.end !== 'walked-away' ? [e.talk] : []))
}

/** What the next day does with the user's bids at `times` their values, all opened on one copy: the talks it ends, by clone. */
function endsOf(s: Session, cloneIds: readonly number[], times: number): NegotiationView[] {
  const copy = copyOf(s)
  for (const id of cloneIds) buy(copy, id, times)
  return nextDay(copy)
}

async function play(): Promise<EndedSaves> {
  const { s, start, fingerprint } = careerOn(SEED)
  must(s, { type: 'auto-complete-draft' })
  const w = s.world, user = w.userClubId!
  // the user is rich, so no talk ends on his budget; the money is in the season's opening line, so the ledger still adds up
  const finance = w.clubs[user].finance
  finance.budgetK += 1_000_000
  finance.season.startK += 1_000_000
  const market = () => (runQuery(s, { type: 'market', filter: {} }) as MarketView).rows
  // six loans at most, which leaves free places in his squad: the clones of the highest value, who see a small club as a step down
  const lent = market().filter((r) => r.loanListed).sort((a, b) => b.marketValueK - a.marketValueK || a.cloneId - b.cloneId)
  for (const r of lent.slice(0, 6)) tries(s, { type: 'open-negotiation', cloneId: r.cloneId, loanShare: 100 } as Command)
  nextDay(s)
  for (const d of pendingDecisions(s)) {
    if (d.kind === 'negotiation-reply' && w.market!.negotiations.find((n) => n.id === d.negotiationId)?.kind === 'loan') tries(s, { type: 'accept', negotiationId: d.negotiationId } as Command)
  }
  settle(s)
  // the club loses its popularity once they are his, so clones who came on loan see it as a step down (WM-97)
  w.clubs[user].popularity = 0
  const loanees = () => Object.values(w.clones).filter((c) => c.clubId === user && c.loan)
  let one: EndedSave | null = null, many: EndedSave | null = null
  while (w.phase.kind === 'summer-window' && w.phase.day <= LAST_DAY && !(one && many)) {
    if (!one) {
      const no = endsOf(s, loanees().map((c) => c.id), 2).find((n) => n.end === 'refused' && n.refusal !== null)
      const copy = copyOf(s)
      if (no && buy(copy, no.cloneId, 2)) {
        const saved = await save(copy, 'career-921', start, fingerprint)
        const talks = nextDay(copy)
        if (talks.length === 1 && talks[0].end === 'refused') one = { ...saved, talks }
      }
    }
    if (!many) {
      const others = market().filter((r) => r.clubId !== null && r.clubId !== user && !r.loanListed).map((r) => r.cloneId)
      const refused = endsOf(s, others.slice(0, 11), 1.5).filter((n) => n.end === 'refused')
      const rejected = [0, 1].flatMap((i) => endsOf(s, others.slice(11 + 11 * i, 22 + 11 * i), 0.3).filter((n) => n.end === 'rejected'))
      const copy = copyOf(s)
      for (const n of refused.slice(0, 2)) buy(copy, n.cloneId, 1.5)
      for (const n of rejected.slice(0, MANY - 1 - Math.min(2, refused.length))) buy(copy, n.cloneId, 0.3)
      const mine = Object.values(copy.world.clones).filter((c) => c.clubId === user && !c.loan && c.contract && !c.contract.academy).sort((x, y) => y.contract!.wageK - x.contract!.wageK || x.id - y.id)
      for (const c of mine) if (tries(copy, { type: 'open-negotiation', cloneId: c.id, wageK: 3, years: 3 } as Command)) break
      const saved = await save(copy, 'career-922', start, fingerprint)
      const talks = nextDay(copy)
      const has = (f: (n: NegotiationView) => boolean) => talks.some(f)
      if (talks.length === MANY && has((n) => n.end === 'refused' && n.kind === 'purchase') && has((n) => n.end === 'rejected') && has((n) => n.kind === 'renewal')) many = { ...saved, talks }
    }
    settle(s)
    nextDay(s)
    settle(s)
  }
  if (!one) throw new Error(`${SEED}: no clone on loan at the user's club refuses him by window day ${LAST_DAY}`)
  if (!many) throw new Error(`${SEED}: no window day by ${LAST_DAY} ends ${MANY} talks of the user's`)
  return { one, many }
}

let played: Promise<EndedSaves> | null = null
export const endedSaves = (): Promise<EndedSaves> => (played ??= play())
