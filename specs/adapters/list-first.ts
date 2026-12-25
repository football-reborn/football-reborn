// Executor for specs/list-first.tsv (WM-109): a clone on a transfer list comes first only when he clears the need's own test;
// needs (0), (1) and (2) still sign a free agent before they buy a club's clone. The rows live in packages/engine/test/list-first-rows.ts,
// shared with packages/engine/test/list-first.test.ts.
import { mkt043, mkt044, mkt045 } from '../../packages/engine/test/list-first-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = { 'MKT-043': mkt043, 'MKT-044': mkt044, 'MKT-045': mkt045 }
