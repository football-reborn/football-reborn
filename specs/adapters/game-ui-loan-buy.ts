// Executor for specs/game-ui-loan-buy.tsv: the loan-buy rows (UI-3130…UI-3134, game/e2e/loan-buy.spec.ts), where the user buys
// a clone he has on loan from his card in the Squad. Playwright tests read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(
  ['UI-3130', 'UI-3131', 'UI-3132', 'UI-3133', 'UI-3134'].map((id) => [id, passed]),
)
