// CAR-077, CAR-078 (WM-194, WM-257): auto-pick leaves the user's captains by place and his takers alone; a captain left out
// of the eleven keeps his place and takes it again when he starts, through the save envelope too, and loses it when he leaves.
import assert from 'node:assert/strict'

import {
  ATTR_INDEX, LINEUP_POLICIES, WM194, applyCommand, bestCaptains, bestTakers, buildPackIndex, createCareer, delegatedParts, openSession,
  type CloneId, type Command, type Session,
} from '../src/index.ts'
import { clubsChanged } from '../src/club-index.ts'
import { decodeEnvelope, encodeEnvelope, isSaveError, saveMeta } from '../../../game/src/persistence/envelope.ts'
import { syntheticRuntimePack, testCoach } from './synthetic-pack.ts'

function ok(s: Session, cmd: Command): void {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
}
const userOf = (s: Session) => s.world.userClubId!
const held = (s: Session) => s.world.clubs[userOf(s)].lineup!

export function car077(): void {
  const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
  const created = createCareer(pack, { seed: 'car-077', userClubId: pack.league.clubIds[0], coach: testCoach(pack) })
  assert.ok(!('error' in created), JSON.stringify(created))
  const s = created as Session
  ok(s, { type: 'auto-complete-draft' })
  const k = userOf(s), lead = (id: CloneId) => s.derived.clones.get(id)!.current[ATTR_INDEX.leadership]
  const starters = [...held(s).starters]
  const own = starters.slice(1).sort((a, b) => lead(a) - lead(b) || a - b).slice(0, WM194.list)
  assert.notDeepEqual(own, bestCaptains(s.derived, starters), 'the user names captains who are not the best leaders')
  ok(s, { type: 'set-lineup', lineup: { ...held(s), captains: own } })
  assert.deepEqual(held(s).captains, own)
  assert.equal(s.world.clubs[k].captainPlaces, undefined, 'a list of starting captains needs no stored places')
  const takers = structuredClone(s.world.clubs[k].takers!)
  const reversed = { penalty: [...takers.penalty].reverse(), freeKick: [...takers.freeKick].reverse(), corner: [...takers.corner].reverse() }
  assert.notDeepEqual(reversed, takers, 'the user reverses the takers lists')
  ok(s, { type: 'set-takers', takers: reversed })
  assert.deepEqual(s.world.clubs[k].takers, reversed)
  const check = (when: string): void => {
    const l = held(s)
    assert.equal(l.captains!.length, WM194.list, when)
    assert.equal(new Set(l.captains).size, WM194.list, `${when}: no duplicate captain`)
    for (const id of l.captains!) assert.ok(l.starters.includes(id), `${when}: a captain starts`)
    for (let i = 0; i < WM194.list; i++) {
      const id = own[i]
      if (l.starters.includes(id)) assert.equal(l.captains![i], id, `${when}: captain ${i} keeps his place`)
    }
  }
  for (const policy of LINEUP_POLICIES) {
    ok(s, { type: 'auto-pick-lineup', rotation: false, policy })
    assert.deepEqual(s.world.clubs[k].takers, reversed, `the takers stay as the user set them under ${policy}`)
    check(`auto-pick under ${policy}`)
    assert.equal(s.world.lineupPolicy, policy === 'balanced' ? undefined : policy, `the policy ${policy} is stored with the career`)
  }
  ok(s, { type: 'delegate', part: 'captains', on: true })
  assert.equal(s.world.clubs[k].captainPlaces, undefined, 'delegating the captains drops the stored places')
  for (const policy of LINEUP_POLICIES) {
    ok(s, { type: 'auto-pick-lineup', rotation: false, policy })
    const l = held(s)
    assert.deepEqual(l.captains, bestCaptains(s.derived, l.starters), `the manager's captains under ${policy}`)
    assert.deepEqual(s.world.clubs[k].takers, bestTakers(s.derived, l), `the manager's takers under ${policy}`)
  }
}

async function reopened(s: Session, seed: string, userClubId: number, coach: number): Promise<Session> {
  const bytes = await encodeEnvelope(s, saveMeta(s, '2027-01-01T00:00:00.000Z'), { seed, userClubId, coach })
  const o = await decodeEnvelope(bytes)
  assert.ok(!isSaveError(o), isSaveError(o) ? `${o.error}: ${o.detail}` : '')
  const back = openSession(s.pack, o.world, o.envelope.journal)
  back.boardKeepsUser = true
  return back
}

export async function car078(): Promise<void> {
  const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
  const seed = 'car-078', userClubId = pack.league.clubIds[0], coach = testCoach(pack)
  const created = createCareer(pack, { seed, userClubId, coach })
  assert.ok(!('error' in created), JSON.stringify(created))
  const s = created as Session
  s.boardKeepsUser = true
  ok(s, { type: 'auto-complete-draft' })
  ok(s, { type: 'delegate', part: 'lineup', on: true, policy: 'turnover' })
  const k = userOf(s), starters = [...held(s).starters]
  const caps = [starters[1], starters[3], starters[5]]
  ok(s, { type: 'set-lineup', lineup: { ...held(s), captains: caps } })
  assert.deepEqual(held(s).captains, caps)
  assert.equal(s.world.clubs[k].captainPlaces, undefined)
  // the first captain is rested: another stands in at his place, the others keep theirs
  s.world.clones[caps[0]].condition = 60
  ok(s, { type: 'set-tactics', tactics: s.world.clubs[k].tactics })
  let l = held(s)
  assert.ok(!l.starters.includes(caps[0]), 'the first captain is rested')
  assert.deepEqual(s.world.clubs[k].captainPlaces, caps, 'his place is kept while he is out')
  assert.notEqual(l.captains![0], caps[0], 'another stands in at his place')
  assert.ok(l.starters.includes(l.captains![0]), 'the stand-in starts')
  assert.equal(l.captains![1], caps[1], 'the second keeps his place')
  assert.equal(l.captains![2], caps[2], 'the third keeps his place')
  // the same through the save envelope: his condition restored, he is first captain again
  const back = await reopened(s, seed, userClubId, coach)
  assert.deepEqual(back.world.clubs[k].captainPlaces, caps, 'the stored places survive encodeEnvelope/decodeEnvelope')
  back.world.clones[caps[0]].condition = 100
  ok(back, { type: 'set-tactics', tactics: back.world.clubs[k].tactics })
  l = held(back)
  assert.ok(l.starters.includes(caps[0]), 'the first captain starts again')
  assert.equal(l.captains![0], caps[0], 'he is first captain again')
  assert.equal(l.captains![1], caps[1])
  assert.equal(l.captains![2], caps[2])
  assert.equal(back.world.clubs[k].captainPlaces, undefined, 'a list of starting captains stores no places')
  s.world.clones[caps[0]].condition = 100
  ok(s, { type: 'set-tactics', tactics: s.world.clubs[k].tactics })
  assert.equal(held(s).captains![0], caps[0], 'he is first captain again on the original career')
  assert.equal(s.world.clubs[k].captainPlaces, undefined)
  // a captain who leaves the club loses his place, which goes to who stands there now
  s.world.clones[caps[0]].condition = 60
  ok(s, { type: 'set-tactics', tactics: s.world.clubs[k].tactics })
  assert.deepEqual(s.world.clubs[k].captainPlaces, caps)
  const standIn = held(s).captains![0], other = pack.league.clubIds.find((id) => id !== k)!
  s.world.clones[caps[0]].clubId = other
  clubsChanged(s.world)
  ok(s, { type: 'set-tactics', tactics: s.world.clubs[k].tactics })
  assert.equal(s.world.clubs[k].captainPlaces, undefined, 'the captain who left loses his place')
  assert.equal(held(s).captains![0], standIn, 'the place goes to who stands there now')
  assert.equal(held(s).captains![1], caps[1])
  assert.equal(held(s).captains![2], caps[2])
  // delegating the captains drops the stored places
  s.world.clones[caps[1]].condition = 60
  ok(s, { type: 'set-tactics', tactics: s.world.clubs[k].tactics })
  assert.deepEqual(s.world.clubs[k].captainPlaces, [standIn, caps[1], caps[2]])
  ok(s, { type: 'delegate', part: 'captains', on: true })
  assert.equal(s.world.clubs[k].captainPlaces, undefined, 'delegate captains on drops the stored places')
  assert.equal(delegatedParts(s).captains, true)
}
