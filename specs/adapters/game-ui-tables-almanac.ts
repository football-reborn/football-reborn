// Executor for specs/game-ui-tables-almanac.tsv: Tables' one selector on the phone,
// the zone legend above the table, Season complete's media shares table, the Almanac's one row of tabs and its count, and Tactics'
// formation groups; each row one or more Playwright tests of game/e2e/tables-almanac.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passedEach } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(
  ['UI-3030', 'UI-3031', 'UI-3032', 'UI-3033', 'UI-3034', 'UI-3035', 'UI-3036', 'UI-3037'].map((id) => [id, passedEach]),
)
