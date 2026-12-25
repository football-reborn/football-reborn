import assert from 'node:assert/strict'
import { test } from 'node:test'

import { NEUTRAL_TACTICS, applyCommand, buildPackIndex, createCareer, type Command, type Session } from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

test('the journal keeps a copy of each accepted command, so changing the command afterwards changes nothing', () => {
  const s = createCareer(pack, { seed: 'api-copy', userClubId: pack.league.clubIds[0], ...testUser(pack) }) as Session
  applyCommand(s, { type: 'auto-complete-draft' })
  const cmd: Command = { type: 'set-tactics', tactics: { ...NEUTRAL_TACTICS, tempo: 4 } }
  assert.ok(applyCommand(s, cmd).ok)
  cmd.tactics.tempo = 1
  assert.deepEqual(s.journal.at(-1), { type: 'set-tactics', tactics: { ...NEUTRAL_TACTICS, tempo: 4 } })
  assert.equal(s.world.clubs[s.world.userClubId!].tactics.tempo, 4)
})

test('a command without a known type or with a malformed payload is rejected, not thrown', () => {
  const s = createCareer(pack, { seed: 'api-bad', userClubId: pack.league.clubIds[0], ...testUser(pack) }) as Session
  for (const bad of [null, {}, { type: 'nope' }, { type: 'draft-pick' }, { type: 'set-lineup' }, { type: 'set-lineup', lineup: { formation: '4-4-2', starters: 'x' } }]) {
    const r = applyCommand(s, bad as unknown as Command)
    assert.ok(!r.ok)
  }
  assert.equal(s.version, 0)
})
