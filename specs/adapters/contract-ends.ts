// Executor for specs/contract-ends.tsv: an invariant audit of every clone's contract end over a played
// 20-club synthetic career, and the Home's list of contracts ending. The rows live in
// packages/engine/test/contract-ends-rows.ts, shared with packages/engine/test/contract-ends.test.ts.
import { cen001, cen002, cen003, cen004 } from '../../packages/engine/test/contract-ends-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = { 'CEN-001': cen001, 'CEN-002': cen002, 'CEN-003': cen003, 'CEN-004': cen004 }
