// Executor for specs/game-ui-almanac-file.tsv: an almanac opened from a file on page 140 and one handed over by the online editor,
// read from the same report as specs/game-ui.tsv. UI-3437 and UI-3438 are one test of game/e2e/almanac-file.spec.ts, the career of
// the first exported for the second; UI-3442 and UI-3443 are the editor's shelf list in game/e2e/editor-shelf.spec.ts.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed, passedEach } from './game-ui.ts'

export const rows: RowExecutors = {
  'UI-3436': passed, 'UI-3437': passedEach, 'UI-3438': passedEach, 'UI-3439': passed, 'UI-3440': passedEach, 'UI-3441': passedEach,
  'UI-3442': passed, 'UI-3443': passed,
}
