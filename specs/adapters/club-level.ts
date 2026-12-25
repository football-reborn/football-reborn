// Executor for specs/club-level.tsv (WM-97): the level term of a clone's score of a move reads the two clubs' lineups and
// divisions as well as their popularity, and a club's chance that he joins counts it. The rows live in
// packages/engine/test/club-level-rows.ts, shared with packages/engine/test/club-level.test.ts.
import { lvl001, lvl002 } from '../../packages/engine/test/club-level-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = { 'LVL-001': lvl001, 'LVL-002': lvl002 }
