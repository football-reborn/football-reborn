// Executor for specs/game-ui-fouls.tsv: how the match page draws a foul until its free kick, over seeded matches, a Playwright
// test of game/e2e/match-fouls.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passedEach } from './game-ui.ts'

export const rows: RowExecutors = { 'UI-3280': passedEach }
