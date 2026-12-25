// Executor for specs/game-ui-match-screens.tsv: the match summary, the round's results
// and the pre-match at the phone and at the MatePad in landscape, where the summary and the results stand in two columns; each row
// one or more Playwright tests of game/e2e/match-screens.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passedEach } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(
  ['UI-2990', 'UI-2991', 'UI-2992', 'UI-2993', 'UI-2994', 'UI-2995', 'UI-2996', 'UI-2997'].map((id) => [id, passedEach]),
)
