// Executor for specs/free-signing.tsv: a free agent signed on a matchday joins in the next window. The rows live in
// packages/engine/test/free-signing-rows.ts, shared with free-signing.test.ts.
import { fsg001, fsg002, fsg003, fsg004, fsg005, fsg006, fsg007, fsg008, fsg009, fsg010, fsg011 } from '../../packages/engine/test/free-signing-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = {
  'FSG-001': fsg001, 'FSG-002': fsg002, 'FSG-003': fsg003, 'FSG-004': fsg004, 'FSG-005': fsg005,
  'FSG-006': fsg006, 'FSG-007': fsg007, 'FSG-008': fsg008, 'FSG-009': fsg009, 'FSG-010': fsg010, 'FSG-011': fsg011,
}
