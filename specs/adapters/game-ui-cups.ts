// Executor for specs/game-ui-cups.tsv (DEC-21): the Cups pane, the result screen's cup date and Home's next cup, Playwright
// tests of game/e2e/cups.spec.ts read from the same report as specs/game-ui.tsv. The day of the user's cup match, on the phone
// and on the MatePad, tests of game/e2e/cup-day.spec.ts.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed, passedEach } from './game-ui.ts'

export const rows: RowExecutors = {
  ...Object.fromEntries(['UI-111', 'UI-112', 'UI-113', 'UI-114', 'UI-269', 'UI-874', 'UI-901', 'UI-920'].map((id) => [id, passed])),
  ...Object.fromEntries(['UI-930', 'UI-931', 'UI-932', 'UI-933', 'UI-934', 'UI-935', 'UI-936', 'UI-937', 'UI-938', 'UI-939', 'UI-940', 'UI-941'].map((id) => [id, passedEach])),
}
