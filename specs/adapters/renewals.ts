// Executor for specs/renewals.tsv (WM-98, WM-99, WM-111): the user's club renews any of its clones under contract
// or youth agreement at any time, for a length that ends in the contract's last season or later (later); one agreed
// before the last season replaces the contract at once; one in the last season works as before; AI clubs renew only in the last
// season. The rows live in packages/engine/test/renewal-rows.ts, shared with packages/engine/test/renewals.test.ts.
import { ren001, ren002, ren003, ren004, ren005, ren006 } from '../../packages/engine/test/renewal-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = { 'REN-001': ren001, 'REN-002': ren002, 'REN-003': ren003, 'REN-004': ren004, 'REN-005': ren005, 'REN-006': ren006 }
