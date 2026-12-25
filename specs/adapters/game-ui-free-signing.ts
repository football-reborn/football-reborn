// Executor for specs/game-ui-free-signing.tsv: the free-signing rows (UI-2650…UI-2654, game/e2e/free-signing.spec.ts), where a
// free agent's signing opens on a matchday and, agreed there, joins as the next window opens.
// Playwright tests read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(
  ['UI-2650', 'UI-2651', 'UI-2652', 'UI-2653', 'UI-2654'].map((id) => [id, passed]),
)
