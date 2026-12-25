// Executor for specs/not-for-sale.tsv (WM-95): a clone the user marks "not for sale" draws AI bids only at or above his
// floor, raises stay at the floor while marked, and AI clubs mark a few of their own clones. The rows live in
// packages/engine/test/not-for-sale-rows.ts, shared with packages/engine/test/not-for-sale.test.ts.
import { mkt070, mkt071, mkt072, mkt073, mkt074, mkt075, mkt076, mkt077, mkt078, mkt079 } from '../../packages/engine/test/not-for-sale-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = {
  'MKT-070': mkt070, 'MKT-071': mkt071, 'MKT-072': mkt072, 'MKT-073': mkt073, 'MKT-074': mkt074, 'MKT-075': mkt075,
  'MKT-076': mkt076, 'MKT-077': mkt077, 'MKT-078': mkt078, 'MKT-079': mkt079,
}
