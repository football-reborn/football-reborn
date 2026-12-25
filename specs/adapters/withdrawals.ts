// Executor for specs/withdrawals.tsv (WM-99, WM-258): an offer can be withdrawn while the other side decides, the user's by
// a walk-away on the other side's turn and an AI buyer's once a signing of the role has filled its need or its budget no longer
// covers the fee. The rows live in packages/engine/test/withdrawal-rows.ts, shared with packages/engine/test/withdrawals.test.ts.
import { wdr001, wdr002, wdr003, wdr004, wdr005 } from '../../packages/engine/test/withdrawal-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = { 'WDR-001': wdr001, 'WDR-002': wdr002, 'WDR-003': wdr003, 'WDR-004': wdr004, 'WDR-005': wdr005 }
