// Executor for specs/game-ui-selection.tsv: a suspended clone marked in Squad's lineup and refused a place, the
// pre-match's out list, the mark gone once the suspension is served and the out line clear of the card key
// (game/e2e/suspension.spec.ts); Auto-pick's key under the pitch and its sheet (game/e2e/auto-pick.spec.ts); the Unavailable section
// of the lineup (game/e2e/unavailable.spec.ts); the level on every row of Squad that can be selected (game/e2e/squad.spec.ts);
// The row of Squad's list still on the screen through the tap's redraws (game/e2e/squad-still.spec.ts). Playwright tests read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-404', 'UI-405', 'UI-406', 'UI-410', 'UI-411', 'UI-412', 'UI-431', 'UI-540', 'UI-541', 'UI-871', 'UI-3080', 'UI-3081', 'UI-3082', 'UI-3140', 'UI-3141'].map((id) => [id, passed]))
