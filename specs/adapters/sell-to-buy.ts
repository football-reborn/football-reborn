// Executor for specs/sell-to-buy.tsv (WM-312): an AI club sells to buy a target it wants over its budget. The rows live in
// packages/engine/test/sell-to-buy-rows.ts, shared with packages/engine/test/sell-to-buy.test.ts.
import { money012, money013, money014, money015, money016, money017 } from '../../packages/engine/test/sell-to-buy-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = {
  'MONEY-012': money012,
  'MONEY-013': money013,
  'MONEY-014': money014,
  'MONEY-015': money015,
  'MONEY-016': money016,
  'MONEY-017': money017,
}
