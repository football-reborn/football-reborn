// Executor for specs/several-bids.tsv (WM-92, WM-93, WM-97): the user's club may agree the fee with several clubs that bid for
// one of its clones; the clone talks personal terms with each and chooses. The rows live in packages/engine/test/several-bids-rows.ts,
// shared with packages/engine/test/several-bids.test.ts.
import { neg044, neg045, neg046, neg047, neg048, neg049 } from '../../packages/engine/test/several-bids-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = { 'NEG-044': neg044, 'NEG-045': neg045, 'NEG-046': neg046, 'NEG-047': neg047, 'NEG-048': neg048, 'NEG-049': neg049 }
