// Executes specs/match-user.tsv: the user's side in a match, its set-piece takers and its named bench, through the
// scenarios of packages/engine/test/bench-rows.ts and the user's match rows beside them; MAT-139 and MAT-140 on the official
// pack's four-league world, whose cups and friendlies the synthetic world lacks.
import assert from 'node:assert/strict'

import { mat050, mat051 } from '../../packages/engine/test/bench-rows.ts'
import { mat131 } from '../../packages/engine/test/end-rows.ts'
import { mat121 } from '../../packages/engine/test/followed-rows.ts'
import { mat132 } from '../../packages/engine/test/report-rows.ts'
import { mat133, mat134 } from '../../packages/engine/test/injury-stop-rows.ts'
import { mat119 } from '../../packages/engine/test/formation-rows.ts'
import { mat122 } from '../../packages/engine/test/match-lineup-rows.ts'
import { mat123, mat124, mat125, mat126, mat127, mat151, mat152 } from '../../packages/engine/test/stoppage-rows.ts'
import { changes, declineAll, managerChanges, mat135, mat136, mat137, mat138 } from '../../packages/engine/test/unfollowed-rows.ts'
import { testUser } from '../../packages/engine/test/synthetic-pack.ts'
import { FIRST_CUP, WM214, applyCommand, careerWorld, createCareer, type ClubId, type Command, type MatchResult, type Session, type Tactics } from '../../packages/engine/src/index.ts'
import type { MatchRecord } from '../../packages/engine/src/report.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { almanacClubs, official } from './draft.ts'
import { atMatchday } from '../../packages/engine/test/followed-rows.ts'
import { bestInGoal, gkPlace, hurtLater, leaveNow } from '../../packages/engine/src/chain.ts'
import { runQuery, type MatchMinuteView } from '../../packages/engine/src/index.ts'

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}
/** The phase now, untouched by what the checker narrowed before a command. */
const phaseNow = (s: Session): Session['world']['phase'] => s.world.phase
/**
 * A four-league career on the official pack, seed g111-cup, the user's club the first of league 0 by heritage (in Calix
 * Victorum, as CUP-009's): every friendly of his played with play-friendly, the pre-match's Result only, then the matchdays with
 * play-matchday, and his cup days with play-cup-day, until two cup matches of his are played. Returns his friendlies' results and his
 * cup matches' records.
 */
interface Unfollowed { friendlies: { r: MatchResult; side: 'home' | 'away' }[]; cups: MatchRecord[]; sliders: Tactics }
let fourLeague: Unfollowed | null = null
function unfollowedCareer(): Unfollowed {
  if (fourLeague) return fourLeague
  const pack = official(), seed = 'g111-cup'
  const heritage = (k: ClubId) => pack.clubById.get(k)!.heritage
  const userClubId = [...careerWorld(pack, seed).leagues[0].clubIds].sort((a, b) => heritage(b) - heritage(a) || a - b)[0]
  const created = createCareer(pack, { seed, league: 0, userClubId, clubs: almanacClubs(), ...testUser(pack) })
  assert.ok(!('error' in created))
  const s = created as Session
  ok(s, { type: 'auto-complete-draft' })
  const user = s.world.userClubId!
  const out: Unfollowed = { friendlies: [], cups: [], sliders: s.world.clubs[user].tactics }
  while (s.world.phase.kind !== 'matchday') {
    declineAll(s)
    const p = s.world.phase
    const i = p.kind === 'summer-window' ? (s.world.seasonState.friendlies ?? []).findIndex((f) => f.day === p.day && f.result === null && (f.homeId === user || f.awayId === user)) : -1
    if (i >= 0) {
      ok(s, { type: 'play-friendly' })
      const f = s.world.seasonState.friendlies![i]
      out.friendlies.push({ r: f.result!, side: f.homeId === user ? 'home' : 'away' })
    }
    ok(s, { type: 'advance-window-day' })
  }
  for (let p = phaseNow(s); out.cups.length < 2 && (p.kind === 'cup-day' || (p.kind === 'matchday' && p.next <= 12)); p = phaseNow(s)) {
    declineAll(s)
    ok(s, { type: p.kind === 'cup-day' ? 'play-cup-day' : 'play-matchday' })
    out.cups.push(...(s.records ?? []).filter((r) => r.competition >= FIRST_CUP && (r.m.ctx.fixture.homeId === user || r.m.ctx.fixture.awayId === user)))
  }
  return (fourLeague = out)
}
/** MAT-139: his cup matches played with Result only make his manager's changes, with his cup lineup, bench and sliders. */
function mat139(): void {
  const { cups, sliders } = unfollowedCareer()
  assert.equal(cups.length, 2, 'two cup matches of his')
  let made = 0
  for (const rec of cups) made += managerChanges(rec, null, sliders).made
  assert.ok(made >= 1, `his manager's changes in his cup matches: ${made}`)
}
/** MAT-140: his friendlies played with Result only make his manager's changes, each substitute from his bench. */
function mat140(): void {
  const { friendlies } = unfollowedCareer()
  assert.equal(friendlies.length, WM214.days.length, 'every friendly of his')
  let made = 0
  for (const { r, side } of friendlies) {
    const subs = r.substitutions.filter((x) => x.side === side)
    assert.ok(subs.length <= 3)
    for (const x of subs) assert.ok(r.lineups[side].bench!.includes(x.inId), `clone ${x.inId} comes on from his bench`)
    made += changes(r, side).length
  }
  assert.ok(made >= friendlies.length, `his manager's changes in ${friendlies.length} friendlies: ${made}`)
}

/**
 * MAT-145 (WM-256): the user's keeper hurt in his followed match: an outfield clone goes in goal at once, the stop names him, the bench
 * keeper brought on for the injured keeper takes the goal back, taking the change back puts the outfield clone in goal again, and play
 * restarts with a clone in the keeper's slot after the injured keeper is played short.
 */
function mat145(): void {
  const s = atMatchday('mat-145')
  ok(s, { type: 'open-match' })
  const f = s.match!.f, m = f.m, S = m.sides[f.side], keeper = S.xi[0]!
  const stop = () => (runQuery(s, { type: 'match-state', from: 0 }) as MatchMinuteView).stop!
  const j = bestInGoal(m, S), mover = S.xi[j]!, was = S.slots[j]
  hurtLater(m, f.side, keeper, 'injNoContact'); leaveNow(m)
  assert.deepEqual([gkPlace(S), S.slots[0], mover.slot, S.xi[0]], [j, was, 'GK', null], 'an outfield clone in goal at once')
  ok(s, { type: 'advance-match', toMinute: 1 })
  assert.equal(stop().cause, 'injury', 'the stop for the injury')
  assert.ok(stop().waits, 'the stop waits for his answer')
  assert.equal(stop().inGoal, mover.id, 'the stop names the clone in goal')
  const benchKeeper = S.bench.find((id) => s.world.clones[id].role === 'P')!
  ok(s, { type: 'substitute', outId: keeper.id, inId: benchKeeper })
  assert.deepEqual([S.xi[0]!.id, S.slots[0], S.xi[j]!.id, S.slots[j], mover.slot], [benchKeeper, 'GK', mover.id, was, was], 'the bench keeper in goal, the clone back in his slot')
  assert.equal(stop().inGoal, null, 'a goalkeeper in goal')
  ok(s, { type: 'take-back-change', cloneId: benchKeeper })
  assert.deepEqual([S.xi[0], S.slots[0], S.slots[j], mover.slot], [null, was, 'GK', 'GK'], 'taken back: the clone in goal again')
  assert.equal(stop().inGoal, mover.id, 'the stop names him again')
  ok(s, { type: 'substitute', outId: keeper.id, inId: null })
  ok(s, { type: 'advance-match', toMinute: 2 })
  assert.ok(S.xi[gkPlace(S)] !== null, 'play restarts with a clone in goal')
}

export const rows: RowExecutors = {
  'MAT-050': mat050,
  'MAT-119': mat119,
  'MAT-121': mat121,   // the slide of a won tackle, from a stream of its own
  'MAT-051': mat051,
  'MAT-122': mat122,   // the user's formation and slots at a stop
  'MAT-123': mat123,   // a change called at the user's stop, made at the next stoppage of play, or withdrawn
  'MAT-124': mat124,   // a change at a stoppage made at once
  'MAT-125': mat125,   // the AI's change waits for a stoppage
  'MAT-126': mat126,   // the followed match with stops and the one with none make the same changes
  'MAT-127': mat127,   // the ball put out at an injury while play runs
  'MAT-151': mat151,   // an injury of the user's stops the match right after the action that hurt him, or before the minute's first action
  'MAT-152': mat152,   // a sending-off of the user's stops the match right after the action of the card
  'MAT-131': mat131,   // End plays on as the simulated match plays
  'MAT-132': mat132,   // the match report's record
  'MAT-133': mat133,   // an injured clone with no substitution left stays on the sheet, and the side plays short at the restart
  'MAT-134': mat134,   // a change made at once at a stop taken back
  'MAT-135': mat135,   // Result only makes the user's manager's changes
  'MAT-136': mat136,   // from his manager's minute of WM-234
  'MAT-137': mat137,   // a followed match makes only the user's changes
  'MAT-138': mat138,   // Simulate to plays his matches as Result only
  'MAT-139': mat139,   // his cup match played with Result only
  'MAT-140': mat140,   // his friendly played with Result only
  'MAT-145': mat145,   // WM-256: the user's keeper hurt, an outfield clone in goal, the bench keeper brought on and taken back
}
