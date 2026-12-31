// Executor for specs/game-ui-next-season.tsv: the next-season rows (UI-2643…UI-2648, game/e2e/next-season.spec.ts; UI-3467, market-season-end.spec.ts), where a
// clone who moved this season is bought for next season and an AI club's bid for the user's moved clone is marked next season.
// Playwright tests read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(
  ['UI-2643', 'UI-2644', 'UI-2645', 'UI-2646', 'UI-2647', 'UI-2648', 'UI-3467'].map((id) => [id, passed]),
)
