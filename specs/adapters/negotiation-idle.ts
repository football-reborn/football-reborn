// Executor for specs/negotiation-idle.tsv (WM-97): a club clone's idle factor at winter-window day 1, from his starts share,
// and its place and level parts in his score of a move. The row lives in packages/engine/test/chance-market-rows.ts, shared with
// packages/engine/test/chance-market.test.ts.
import { neg060 } from '../../packages/engine/test/chance-market-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = { 'NEG-060': neg060 }
