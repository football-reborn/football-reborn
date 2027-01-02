// Executor for specs/game-ui-pre-contract.tsv (WM-253): the renewal notice's pre-contract sentence, the pre-contract on a
// card of another club's clone in his last season from the winter window, and the user's pre-contracted arrivals and departures on
// the Squad and the Market; Playwright tests of game/e2e/pre-contract.spec.ts and
// game/e2e/contract-ending.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passed } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-530', 'UI-531', 'UI-532', 'UI-3488', 'UI-3489', 'UI-533', 'UI-3431', 'UI-3432'].map((id) => [id, passed]))
