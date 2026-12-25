// worldHash on the synthetic pack at fixed points of a career (runtime-design §15.4). A behaviour
// change re-records golden.json in the same commit (RECORD_GOLDEN=1) and names the rule it changed.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { applyCommand, buildPackIndex, createCareer, createWorld, pendingDecisions, worldHash, type Command, type Session, type World } from '../src/index.ts'
import { withoutCoachRecords } from './coach-records.ts'
import { withoutLineupFills } from './lineup-fills-strip.ts'
import { withoutLoanPaid } from './paid-strip.ts'
import { withoutPenaltyMarks } from './report-marks.ts'
import { withoutSeasonAverage } from './season-average.ts'
import { syntheticRuntimePack, testCoach } from './synthetic-pack.ts'

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'golden.json')
const SEEDS = ['golden-1', 'golden-2', 'golden-3']
const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

function apply(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`)
}

// After world creation, then through the career API: matchday 1 and the last matchday of season 1, after
// continue (rollover, intake and the youth draft to the user's first pick) and after summer-window day 1 of season 2.
// each point also records the hash of the world without the newspaper (`press`), which publication never touches.
// every point hashes the world without the coaches' records (WM-238), which no draw or result reads, so golden.json still
// pins the results of the world without the records; COA-024, COA-025 and UMG-013 pin the records themselves.
// and without the penalty marks of the results' goals, which only the newspaper's match report reads.
// and without the average rating of the clones' season rows (WM-148), which no draw or result reads.
// WM-280…WM-285 adds the boards and the reputations to the world, and the user may be sacked and take an offer, so every hash moved.
// and without the lineup fills (WM-24), which no draw or result reads.
// and without what a loan's early end cost (`paidK` on its news item), which no draw or result reads.
const hashOf = (w: World): string => worldHash(withoutLoanPaid(withoutLineupFills(withoutSeasonAverage(withoutPenaltyMarks(withoutCoachRecords(w))))))
const withoutPress = (w: World): string => { const { press: _, ...rest } = w; return hashOf(rest as World) }

// AI clubs bid for the user's surplus clones from season 1; the user turns each bid down before the next window day.
// they bid between the windows too, and a bid waiting for him holds the matchday (GQ-9), so he turns each down before
// each matchday as well.
function declineBids(s: Session): void {
  // WM-282, WM-135: the user's board may sack him; he takes the first offer.
  const offer = pendingDecisions(s).find((d) => d.kind === 'job-offer')
  if (offer?.kind === 'job-offer') apply(s, { type: 'accept-offer', offerId: offer.offerId })
  for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') apply(s, { type: 'walk-away', negotiationId: d.negotiationId })
}
function advance(s: Session): void {
  declineBids(s)
  apply(s, { type: 'advance-window-day' })
}
function playMatchday(s: Session): void {
  declineBids(s)
  apply(s, { type: 'play-matchday' })
}

function measure(): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {}
  for (const seed of SEEDS) {
    const userClubId = pack.league.clubIds[0]
    const entry: Record<string, string> = { createWorld: hashOf(createWorld(pack, { seed, userClubId })) }
    const s = createCareer(pack, { seed, userClubId, coach: testCoach(pack) }) as Session
    apply(s, { type: 'auto-complete-draft' })
    while (s.world.phase.kind !== 'season-end') {
      const p = s.world.phase
      if (p.kind === 'matchday') playMatchday(s)
      else advance(s)
      if (p.kind === 'matchday' && p.next === 1) { entry.matchday1 = hashOf(s.world); entry.matchday1WithoutPress = withoutPress(s.world) }
    }
    entry.lastMatchday = hashOf(s.world)
    entry.lastMatchdayWithoutPress = withoutPress(s.world)
    apply(s, { type: 'continue' })
    entry.rollover = hashOf(s.world)
    entry.rolloverWithoutPress = withoutPress(s.world)
    while (s.world.phase.kind === 'season-end') apply(s, { type: 'auto-draft-youth' })
    advance(s)
    entry.season2Day1 = hashOf(s.world)
    entry.season2Day1WithoutPress = withoutPress(s.world)
    out[seed] = entry
  }
  return out
}

test('golden worldHash values match golden.json', () => {
  const actual = measure()
  if (process.env.RECORD_GOLDEN === '1') fs.writeFileSync(FILE, `${JSON.stringify(actual, null, 2)}\n`)
  assert.deepEqual(actual, JSON.parse(fs.readFileSync(FILE, 'utf8')))
})
