// Rows of WM-160, WM-24: the user's formation and slots changed at a stop of his followed match. Run by match-lineup.test.ts and
// specs/adapters/match-user.ts.
import assert from 'node:assert/strict'

import {
  FORMATION_IDS, WM18, applyCommand, assertViewShape, buildPackIndex, carryLineup, matchSheet, replay, runQuery, worldHash,
  type Command, type FormationId, type MatchMinuteView, type MatchState, type Session, type Slot,
} from '../src/index.ts'
import { gkPlace, keeperTerm } from '../src/chain.ts'
import { atMatchday } from './followed-rows.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const SEED = 'g10k-1'   // no injury stop by minute 30 (MAT-114)
function ok(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : r.rejection.code}`)
}
function refused(s: Session, cmd: unknown, code: string) {
  const before = [worldHash(s.world), s.journal.length, s.version, JSON.stringify(s.match?.f.m.sides[s.match.f.side].slots ?? null)]
  const r = applyCommand(s, cmd as Command)
  assert.ok(!r.ok, `accepted: ${JSON.stringify(cmd)}`)
  assert.equal(r.rejection.code, code)
  assert.deepEqual([worldHash(s.world), s.journal.length, s.version, JSON.stringify(s.match?.f.m.sides[s.match.f.side].slots ?? null)], before)
}
/** The numbers the match's streams give from now on. */
function draws(m: MatchState): number[] {
  const out: number[] = []
  let r = m.rng
  Object.defineProperty(m, 'rng', { configurable: true, get: () => r, set: (x) => { const n = x.next; r = { ...x, next: () => { const u = n(); out.push(u); return u } } } })
  return out
}
function stoppedAt20(): Session {
  const s = atMatchday(SEED)
  ok(s, { type: 'open-match' })
  ok(s, { type: 'advance-match', toMinute: 20 })
  if (!s.match!.f.stop) ok(s, { type: 'stop-match' })
  assert.ok(!s.match!.f.stop!.waits, `seed ${SEED} has no injury stop by minute 20`)
  return s
}

export function mat122(): void {
  const s = atMatchday(SEED)
  refused(s, { type: 'set-match-lineup', formation: '4-4-2' }, 'no-open-match')
  ok(s, { type: 'open-match' })
  refused(s, { type: 'set-match-lineup', formation: '4-4-2' }, 'not-in-a-stop')
  ok(s, { type: 'advance-match', toMinute: 20 })
  if (!s.match!.f.stop) ok(s, { type: 'stop-match' })
  const f = s.match!.f, S = f.m.sides[f.side], side = f.side
  const formation = matchSheet(f.m).formations[side] as FormationId
  assert.deepEqual(S.slots, [...WM18.formations[formation]], 'the user side plays its lineup\'s slots')
  const slots = [...S.slots]
  // refused, changing nothing: an unknown formation, slots that are not the formation's (the keeper's slot may stand on any place)
  refused(s, { type: 'set-match-lineup', formation: '9-9-9' }, 'match-lineup-invalid')
  refused(s, { type: 'set-match-lineup', formation, slots: slots.slice(0, 10) }, 'match-lineup-invalid')
  const other = FORMATION_IDS.find((k) => WM18.formations[k].some((x) => !slots.includes(x)))!
  refused(s, { type: 'set-match-lineup', formation, slots: [...WM18.formations[other]] }, 'match-lineup-invalid')

  // a formation picked with no slots: the eleven carried onto it as WM-24 carries a lineup, from the next minute, the sheet naming it
  const twin = stoppedAt20(), tf = twin.match!.f
  const ids = S.xi.map((a) => a!.id), trace = JSON.stringify(f.m.trace)
  const to = FORMATION_IDS.find((k) => k !== formation && WM18.formations[k].some((x, k2) => x !== slots[k2]))! as FormationId
  const carried = carryLineup({ formation, starters: ids }, to)
  ok(s, { type: 'set-match-lineup', formation: to })
  const want = ids.map((id) => WM18.formations[to][carried.starters.indexOf(id)])
  assert.deepEqual(S.slots, want, 'the places carried by WM-24\'s rule')
  assert.deepEqual(S.xi.map((a) => a!.id), ids, 'each clone keeps his place')
  assert.deepEqual(S.xi.map((a) => a!.slot), want)
  assert.equal(matchSheet(f.m).formations[side], to)
  // a swap of two outfield places of the new formation
  const i = want.findIndex((x, k) => k > 1 && x !== want[1]), j = 1
  const swapped = [...want]; [swapped[i], swapped[j]] = [swapped[j], swapped[i]]
  // the stop lists the eleven on the pitch in the formation's slot order, keeper first, ties by place
  const pitchOrder = (slots: readonly Slot[]) => {
    const order = WM18.formations[to] as readonly Slot[], at = (k: number) => { const p = order.indexOf(slots[k]); return p < 0 ? order.length : p }
    return S.xi.flatMap((a, k) => (a ? [k] : [])).sort((a, b) => at(a) - at(b) || a - b)
  }
  const stopPitch = () => {
    const view = runQuery(s, { type: 'match-state', from: 0 }) as MatchMinuteView
    assert.deepEqual(view.sheet[side].formationSlots, [...WM18.formations[to]], 'the sheet carries the formation\'s slots in order')
    return view.stop!.clones.filter((c) => c.place === 'pitch').map((c) => c.slotIndex!)
  }
  const beforeOrder = pitchOrder(want)
  assert.deepEqual(stopPitch(), beforeOrder, 'the pitch clones stand in the formation\'s slot order')
  ok(s, { type: 'set-match-lineup', formation: to, slots: swapped })
  assert.deepEqual(S.slots, swapped)
  assert.equal(S.xi[i]!.slot, swapped[i]); assert.equal(S.xi[j]!.slot, swapped[j])
  assert.deepEqual(matchSheet(f.m).slots[side], swapped)
  const afterOrder = pitchOrder(swapped)
  assert.notDeepEqual(afterOrder, beforeOrder, 'the swap reorders the pitch clones')
  assert.deepEqual(stopPitch(), afterOrder, 'the stop follows the new places\' slots')
  // the keeper's place swapped with an outfield place: the keeper's slot on that place, and the chain's keeper the clone there
  const g = swapped.indexOf('GK'), o = swapped.findIndex((x, k) => k !== i && k !== j && x !== 'GK')
  const final = [...swapped]; [final[g], final[o]] = [final[o], final[g]]
  ok(s, { type: 'set-match-lineup', formation: to, slots: final })
  assert.deepEqual(S.slots, final)
  assert.equal(S.xi[o]!.slot, 'GK'); assert.equal(S.xi[g]!.slot, swapped[o])
  assert.equal(gkPlace(S), o, 'the chain finds the keeper on his new place')
  assert.equal(keeperTerm(S), S.off[o] + S.lf[o], 'the keeper term reads the clone on the keeper\'s slot')
  assert.equal(JSON.stringify(f.m.trace), trace, 'nothing played before the stop moves')
  const view = runQuery(s, { type: 'match-state', from: 0 }) as MatchMinuteView
  assertViewShape(view)
  const stop = view.stop as unknown as { formation: string; slots: Slot[]; clones: { cloneId: number; slotIndex: number | null; proficiency: unknown[] }[] }
  assert.equal(stop.formation, to)
  assert.deepEqual(stop.slots, final)
  for (const c of stop.clones) {
    assert.equal(c.proficiency.length, 17)
    if (c.slotIndex !== null) assert.equal(S.xi[c.slotIndex]!.id, c.cloneId)
  }
  // no stream moves: the next minute draws the numbers of the copy without the changes
  const da = draws(f.m), db = draws(tf.m)
  ok(s, { type: 'advance-match', toMinute: 21 }); ok(twin, { type: 'advance-match', toMinute: 21 })
  const n = Math.min(da.length, db.length)
  assert.ok(n > 0)
  assert.deepEqual(da.slice(0, n), db.slice(0, n), 'the next minute draws as the copy without the change')
  ok(s, { type: 'advance-match', toMinute: 30 })
  assert.deepEqual(S.slots, final, 'the user side keeps the places through the minutes')
  while (s.match) ok(s, { type: 'finish-match' })
  const r = replay(pack, { seed: SEED, userClubId: pack.league.clubIds[2], ...testUser(pack) }, s.journal)
  assert.equal(worldHash(r.world), worldHash(s.world))
}
