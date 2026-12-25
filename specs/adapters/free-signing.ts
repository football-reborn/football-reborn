// Executor for specs/free-signing.tsv: a free agent signed on a matchday joins in the next window. The rows live in
// packages/engine/test/free-signing-rows.ts, shared with free-signing.test.ts.
import { fsg001, fsg002, fsg003, fsg004 } from '../../packages/engine/test/free-signing-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = { 'FSG-001': fsg001, 'FSG-002': fsg002, 'FSG-003': fsg003, 'FSG-004': fsg004 }
