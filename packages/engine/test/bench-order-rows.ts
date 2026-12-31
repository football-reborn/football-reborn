// CAR-076 (WM-180): the automatic bench stands by position, a bench in that order stays in it when a place is filled, and a bench the
// user rearranged keeps his order.
import assert from 'node:assert/strict'

import { SLOT_INDEX, WM180, applyCommand, buildPackIndex, createCareer, type CloneId, type Command, type Session } from '../src/index.ts'
import { syntheticRuntimePack, testCoach } from './synthetic-pack.ts'

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}
const benchOf = (s: Session): CloneId[] => s.world.clubs[s.world.userClubId!].lineup!.bench!
const keys = (s: Session, ids: readonly CloneId[]): number[] =>
  ids.map((id) => 'PDMF'.indexOf(s.world.clones[id].role) * 100 + SLOT_INDEX[s.world.clones[id].mainPosition])
function assertByPosition(s: Session, when: string): void {
  const k = keys(s, benchOf(s))
  assert.equal(k.length, WM180.bench, when)
  assert.equal(s.world.clones[benchOf(s)[0]].role, 'P', `${when}: the goalkeeper first`)
  assert.deepEqual(k, [...k].sort((a, b) => a - b), `${when}: by position`)
}

export function car076(): void {
  const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
  const created = createCareer(pack, { seed: 'car-076', userClubId: pack.league.clubIds[0], coach: testCoach(pack) })
  assert.ok(!('error' in created), JSON.stringify(created))
  const s: Session = created
  ok(s, { type: 'auto-complete-draft' })
  ok(s, { type: 'auto-pick-lineup', rotation: false })
  assertByPosition(s, 'the auto-pick')

  // an injured clone of an ordered bench: the 7 stand by position again
  const hurt = benchOf(s)[3]
  s.world.clones[hurt].injuredFor = 5
  ok(s, { type: 'set-tactics', tactics: s.world.clubs[s.world.userClubId!].tactics })
  assert.ok(!benchOf(s).includes(hurt), 'the injured clone left the bench')
  assertByPosition(s, 'after a fill')

  // the user's own order: the others keep their places and the new clone comes last
  const k = s.world.userClubId!, own = [...benchOf(s)].reverse()
  ok(s, { type: 'set-lineup', lineup: { ...s.world.clubs[k].lineup!, bench: own } })
  assert.deepEqual(benchOf(s), own)
  s.world.clones[own[1]].injuredFor = 5
  ok(s, { type: 'set-tactics', tactics: s.world.clubs[k].tactics })
  assert.deepEqual(benchOf(s).slice(0, -1), own.filter((id) => id !== own[1]), 'his order holds')

  // left to the manager, the bench stands by position again
  ok(s, { type: 'delegate', part: 'lineup', on: true })
  assertByPosition(s, 'the manager\'s choice')
}
