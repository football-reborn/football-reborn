import assert from 'node:assert/strict'
import { test } from 'node:test'

import { buildPackIndex, replay, type Command } from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

test('replay throws on a journal entry the career rejects and on a club outside the league', () => {
  const journal: Command[] = [{ type: 'auto-complete-draft' }, { type: 'play-matchday' }]
  assert.throws(() => replay(pack, { seed: 'rp', userClubId: pack.league.clubIds[0], ...testUser(pack) }, journal), /entry 1 \(play-matchday\) rejected: wrong-phase/)
  assert.throws(() => replay(pack, { seed: 'rp', userClubId: 424242 as typeof pack.league.clubIds[0], ...testUser(pack) }, []), /unknown-club/)
})
