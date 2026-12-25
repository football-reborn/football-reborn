// UI-2785: each open negotiation's facts carry `wageRoomAfterK`, the WM-108 annual wage room of the user's club with its
// budget and wage bill set to what the deal leaves: the fee agreed, else the other side's last move, else the user's, in or out; the
// wage he asks in, his wage out, a renewal's swap, a loan's share. One career on the synthetic pack is walked with the user's club
// under the AI rule from New Career through season 1's summer window; the negotiations view is read after every command, and the
// expected room is recomputed here from the world, never from the engine's own helper for the feature.
import assert from 'node:assert/strict'

import {
  WM34, WM91, WM108, afterRollover, applyCommand, createCareer, harnessAnswer, nextStep, passDeadline, reserveK, runQuery, todaysFriendly,
  wageBillK, type Command, type NegotiationFactsView, type NegotiationsView, type Session, type World,
} from '../src/index.ts'
import { pack } from './codec-rows.ts'
import { testCoach } from './synthetic-pack.ts'

const SEED = 'ui-2785'

type Facts = NegotiationFactsView & { wageRoomAfterK?: number }

/** The WM-108 annual wage room after `item`'s deal, from the world alone. */
function expectedRoom(w: World, item: NegotiationsView['items'][number]): number {
  const user = w.userClubId!
  const n = (w.market?.negotiations ?? []).find((x) => x.id === item.negotiationId)
  assert.ok(n, `negotiation ${item.negotiationId} of the view is in the world`)
  const seller = n.buyerId !== user
  const fee = n.kind === 'purchase' && n.fee ? (n.fee.agreedK ?? (seller ? n.fee.offerK : n.fee.counterK) ?? n.fee.offerK) : 0
  const budgetAfter = w.clubs[user].finance.budgetK + (seller ? fee : -fee)
  const wage = w.clones[n.cloneId].contract?.wageK ?? 0
  const asked = n.stage === 'terms' && n.terms ? n.terms.askWageK : item.facts!.demandWageK
  const bill = wageBillK(w, user)
  let billAfter: number
  if (n.kind === 'loan') {
    const loan = n.loan!
    const share = seller ? (loan.offer ?? loan.counter) : (loan.counter ?? loan.offer)
    const part = Math.round((wage * (share ?? 0)) / 100)
    billAfter = seller ? bill - part : bill + part
  } else if (n.kind === 'renewal') {
    billAfter = bill - wage + asked
  } else if (seller) {
    billAfter = bill - wage
  } else {
    billAfter = bill + asked
  }
  const f = w.clubs[user].finance
  return Math.round(WM108.wageShare * f.expectedRevenueK + WM108.fromBudget * Math.max(0, budgetAfter - reserveK(w, user)) - WM34.matchdays * billAfter)
}

export function ui2785(): void {
  const s = createCareer(pack, { seed: SEED, userClubId: pack.league.clubIds[0], coach: testCoach(pack) }) as Session
  s.harness = { userAi: true }
  const w = s.world
  let buys = 0, sells = 0

  const check = (what: string): void => {
    const view = runQuery(s, { type: 'negotiations' }) as NegotiationsView
    const user = s.world.userClubId
    if (user === null) { assert.equal(view.items.filter((x) => x.facts !== null).length, 0); return }
    for (const item of view.items) {
      if (item.facts === null) continue
      const n = (s.world.market?.negotiations ?? []).find((x) => x.id === item.negotiationId)
      assert.ok(n, `${what}: negotiation ${item.negotiationId} in the world`)
      const expected = expectedRoom(s.world, item)
      const got = (item.facts as Facts).wageRoomAfterK
      assert.equal(got, expected, `${what}: negotiation ${item.negotiationId} (${n.kind}, ${item.side}, ${n.stage}) at season ${s.world.season} ${JSON.stringify(s.world.phase)}`)
      if (n.buyerId === user) buys++
      else sells++
    }
  }

  const apply = (cmd: Command): void => {
    const r = applyCommand(s, cmd)
    assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
    check(cmd.type)
  }

  const walkUntil = (until: (session: Session) => boolean): void => {
    for (let n = 0; !until(s); n++) {
      assert.ok(n < 5000, 'no stop in 5000 commands')
      if (w.phase.kind === 'season-end') {
        apply({ type: 'continue' })
        while (w.phase.kind === 'season-end') apply(harnessAnswer(s))
        afterRollover(s)
        check('afterRollover')
        continue
      }
      const step = nextStep(s, 'season-end')
      if ('stop' in step && step.stop !== 'decision') { if ((w.phase.kind as string) === 'season-end') continue; throw new Error(`stopped: ${step.stop}`) }
      if ('stop' in step && passDeadline(s)) { check('passDeadline'); continue }
      const cmd = 'stop' in step ? harnessAnswer(s) : step
      if (cmd.type === 'advance-window-day' && todaysFriendly(w)) apply({ type: 'play-friendly' })
      apply(cmd)
    }
  }

  // New Career through season 1's summer window, stopping at its first matchday phase.
  walkUntil((session) => session.world.season === 1 && session.world.phase.kind === 'matchday')
  // If the summer window never reached a sale, walk on to the winter window's end before asserting.
  if (sells === 0) walkUntil((session) => session.world.season !== 1 || (session.world.phase.kind === 'matchday' && session.world.phase.next >= WM91.winterAfterMatchday + 1))

  console.log(`UI-2785: checked ${buys} negotiations where the user buys and ${sells} where he sells`)
  assert.ok(buys > 0, `the walk checks a negotiation where the user buys (${buys})`)
  assert.ok(sells > 0, `the walk checks a negotiation where the user sells (${sells})`)
}
