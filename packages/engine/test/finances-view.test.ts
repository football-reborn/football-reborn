// the finances view carries last season's money from the history (none in season 1) and, for the user's own club only,
// the wage room by WM-108's rule; another club's wage room is an AI limit and stays hidden (WM-9). The sponsor line of
// both ledgers and the club's shirt sponsor contract (WM-239).
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { answer } from '../harness/metrics.ts'
import {
  applyCommand, buildPackIndex, createCareer, pendingDecisions, runQuery, wageRoomK,
  type ClubId, type Command, type FinancesView, type Session,
} from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'
import { toStars } from '@football-reborn/contract'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

function must(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}
function summer(seed: string): Session {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s))
  must(s, { type: 'auto-complete-draft' })
  return s
}
/** Answers what the engine waits on, then moves one day of the calendar. */
function step(s: Session): void {
  for (let d = pendingDecisions(s)[0]; d; d = pendingDecisions(s)[0]) {
    if (d.kind === 'negotiation-reply') must(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else must(s, answer(s))
  }
  const p = s.world.phase
  if (p.kind === 'summer-window' || p.kind === 'winter-window') must(s, { type: 'advance-window-day' })
  else if (p.kind === 'matchday') must(s, { type: 'play-matchday' })
  else must(s, { type: 'continue' })
}
const finances = (s: Session, clubId?: ClubId) => runQuery(s, { type: 'finances', ...(clubId === undefined ? {} : { clubId }) }) as FinancesView

test('in season 1 the finances view has no last season, and the wage room only for the user\'s club', () => {
  const s = summer('g17b-fin-1')
  const user = s.world.userClubId!, other = pack.league.clubIds[1]
  const own = finances(s)
  assert.equal(own.last, null)
  assert.equal(own.wageRoomK, Math.round(wageRoomK(s.world, user)))
  assert.equal(finances(s, other).wageRoomK, null)
  assert.equal(finances(s, other).last, null)
})

test('from season 2 the finances view carries last season\'s ledger, budget and popularity from the history', () => {
  const s = summer('g17b-fin-2')
  for (let n = 0; s.world.season === 1; n++) { assert.ok(n < 400); step(s) }
  const record = s.world.history.seasons.find((r) => r.season === 1)!
  for (const clubId of [s.world.userClubId!, pack.league.clubIds[3]]) {
    const v = finances(s, clubId), f = record.finances.find((x) => x.clubId === clubId)!
    const l = f.ledger
    assert.deepEqual(v.last, {
      season: 1, budgetK: f.budgetK, popularity: toStars(f.popularity), attendance: l.attendance, homeMatches: l.homeMatches,
      ledger: {
        startK: l.startK, mediaEqualK: l.mediaEqualK, mediaPopularityK: l.mediaPopularityK, mediaMeritK: l.mediaMeritK, ticketsK: l.ticketsK, cupsK: l.cupsK ?? 0,
        sponsorK: l.sponsorK, commercialK: l.commercialK ?? 0, runningK: l.runningK, wagesK: l.wagesK, feesInK: l.feesInK, feesOutK: l.feesOutK, releaseK: l.releaseK,
      },
    })
    assert.ok(l.ticketsK > 0 && l.wagesK > 0 && l.sponsorK > 0 && (l.commercialK ?? 0) > 0)
    // WM-239: this season's sponsor line and the contract the club holds now
    const club = s.world.clubs[clubId]
    assert.equal(v.ledger.sponsorK, club.finance.season.sponsorK)
    assert.equal(v.ledger.commercialK, club.finance.season.commercialK ?? 0)
    assert.deepEqual(v.sponsor, { brand: club.sponsor.brand, feeK: club.sponsor.feeK, until: club.sponsor.until })
  }
})
