// WM-97's level term reads the two clubs' lineups and divisions as well as their popularity, so a step down a division
// costs a young clone more than a veteran and a club's chance of his joining counts it. The rows live in club-level-rows.ts,
// shared with specs/adapters/club-level.ts.
import { test } from 'node:test'

import { lvl001, lvl002 } from './club-level-rows.ts'

test('LVL-001: the level part reads the lineups and the division, falls with age, and refuses a young clone more often than a veteran', lvl001)
test('LVL-002: a move down a division lowers the level part, the score and the joining chance by the age-weighted amount', lvl002)
