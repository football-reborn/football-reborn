// Executor for specs/game-ui-purchase-wait.tsv (WM-311): the purchases that wait for the money, on Home, in the sheets and in
// Market. Each row is one Playwright test of game/e2e/purchase-wait.spec.ts read from the same report as specs/game-ui.tsv.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { passedEach } from './game-ui.ts'

export const rows: RowExecutors = Object.fromEntries(['UI-3473', 'UI-3474', 'UI-3475'].map((id) => [id, passedEach]))
