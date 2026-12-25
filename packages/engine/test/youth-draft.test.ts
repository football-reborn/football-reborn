import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  WM37, WM38, WM39, applyCommand, buildPackIndex, chooseDraftPick, createWorld, openSession, pendingDecisions, recordSeason,
  rollover, startYouthDraft, youthTurn, type ClubId, type Session,
} from '../src/index.ts'
import { clubsChanged } from '../src/club-index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

// A season-1 world with no match played, its (tiebreak-ordered) table recorded, rolled over to season 2.
function rolled(seed: string, user: ClubId): Session {
  const s = openSession(pack, createWorld(pack, { seed, userClubId: user }))
  s.world.history.seasons.push(recordSeason(s))
  rollover(s)
  return s
}
const draftOf = (s: Session) => {
  const p = s.world.phase
  assert.ok(p.kind === 'season-end' && p.stage.name === 'youth-draft')
  return p.stage.draft
}

test('the youth draft runs the reverse table and stops on the user turn', () => {
  const probe = rolled('yd-order', pack.league.clubIds[0])
  const order = [...probe.world.history.seasons[0].table.map((r) => r.clubId)].reverse()
  const s = rolled('yd-order', order[2])
  const events = startYouthDraft(s).filter((e) => e.type === 'youth-drafted')
  assert.deepEqual(events.map((e) => e.clubId), order.slice(0, 2))
  assert.deepEqual(pendingDecisions(s), [{ kind: 'youth-pick', round: 0, pick: 2 }])
  assert.equal(draftOf(s).prospects.length, WM37.perSeason - 2)
})

test('auto-draft-youth takes the AI choice for the user and the draft ends on summer day 1', () => {
  const s = rolled('yd-auto', pack.league.clubIds[4])
  startYouthDraft(s)
  const draft = draftOf(s)
  const expected = chooseDraftPick(s.world, s.derived, s.world.userClubId!, draft.prospects)
  const r = applyCommand(s, { type: 'auto-draft-youth' })
  assert.ok(r.ok)
  assert.equal(s.world.clones[expected].clubId, s.world.userClubId)
  while (s.world.phase.kind === 'season-end') assert.ok(applyCommand(s, { type: 'auto-draft-youth' }).ok)
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  const academy = (k: ClubId) => Object.values(s.world.clones).filter((c) => c.clubId === k && s.world.season - c.birthSeason === WM37.age)
  for (const k of pack.league.clubIds) assert.equal(academy(k).length, WM38.rounds, `club ${k}`)
})

test('a drafted prospect holds no shirt number while the youth draft waits and one when it ends', () => {
  const probe = rolled('yd-shirt', pack.league.clubIds[0])
  const order = [...probe.world.history.seasons[0].table.map((r) => r.clubId)].reverse()
  const s = rolled('yd-shirt', order[2])
  const picked = startYouthDraft(s).flatMap((e) => (e.type === 'youth-drafted' ? [e.cloneId] : []))
  assert.equal(picked.length, 2)
  for (const id of picked) assert.equal(s.world.clones[id].shirt, null, `prospect ${id}`)
  while (s.world.phase.kind === 'season-end') assert.ok(applyCommand(s, { type: 'auto-draft-youth' }).ok)
  for (const id of picked) assert.ok(Number.isInteger(s.world.clones[id].shirt), `prospect ${id}`)
})

test('youthTurn skips a club whose academy is full', () => {
  const s = rolled('yd-full', pack.league.clubIds[0])
  const order = [...s.world.history.seasons[0].table.map((r) => r.clubId)].reverse()
  const full = order[0]
  const kids = Object.values(s.world.clones).filter((c) => c.clubId === null && s.world.season - c.birthSeason >= 16).slice(0, WM39.max)
  for (const c of kids) { c.clubId = full; c.birthSeason = s.world.season - WM39.to }
  clubsChanged(s.world)   // clones moved by hand
  const t = youthTurn(s.world, { order, round: 0, pick: 0, prospects: [1 as never] })
  assert.equal(t?.clubId, order[1])
  assert.equal(youthTurn(s.world, { order, round: WM38.rounds, pick: 0, prospects: [1 as never] }), null)
  assert.equal(youthTurn(s.world, { order, round: 0, pick: 0, prospects: [] }), null)
})
