// Executor for specs/market-buy-age.tsv (WM-109): a buyer stronger than a clone's club reads his gain with an age term
// in needs (3) and (4), and with the points at 0 the choice is as before. The rows live in packages/engine/test/buy-age-rows.ts,
// shared with packages/engine/test/buy-age.test.ts.
import { mkt047, mkt048, mkt049 } from '../../packages/engine/test/buy-age-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = { 'MKT-047': mkt047, 'MKT-048': mkt048, 'MKT-049': mkt049 }
