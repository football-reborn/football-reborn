// Executor for specs/game-ui-matchdays.tsv (DEC-16): the matchday, Tables and simulate-to rows, each a Playwright test
// of game/e2e/matchdays.spec.ts, and of game/e2e/summary.spec.ts (the match report, UI-467 and UI-468), read from
// the same report as specs/game-ui.tsv. The ratings after the match, UI-721 and UI-722 run here from game/test/ratings-rows.ts, UI-723
// a test of game/e2e/summary.spec.ts.
// The live panel during a run, UI-1280…UI-1284, tests of game/e2e/live-run.spec.ts.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { ui721, ui722 } from '../../game/test/ratings-rows.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = {
  ...Object.fromEntries([...Array.from({ length: 9 }, (_, i) => `UI-03${i}`), 'UI-145', 'UI-272', 'UI-287', 'UI-299', 'UI-3170', 'UI-3411', 'UI-3446', ...Array.from({ length: 6 }, (_, i) => `UI-39${i + 3}`), 'UI-467', 'UI-468', 'UI-723', 'UI-1280', 'UI-1281', 'UI-1282', 'UI-1283', 'UI-1284'].map((id) => [id, passed])),
  'UI-721': ui721,
  'UI-722': ui722,
}
