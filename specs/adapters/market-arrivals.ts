// Executor for specs/market-arrivals.tsv (WM-95): an AI club never lists a clone who joined it this season, so the market
// shows no clone for sale that WM-99 forbids anyone to buy; at the rollover he is judged by WM-95's conditions as every other clone;
// the user's own list is unchanged; the row (MKT-046) tests WM-95's dear-starter test against the free budget. The rows live in
// packages/engine/test/arrival-listing-rows.ts and wage-line-rows.ts, shared with their engine tests.
import { mkt040, mkt041, mkt042 } from '../../packages/engine/test/arrival-listing-rows.ts'
import { mkt046 } from '../../packages/engine/test/wage-line-rows.ts'
import { loan041 } from '../../packages/engine/test/loans-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = { 'MKT-040': mkt040, 'MKT-041': mkt041, 'MKT-042': mkt042, 'MKT-046': mkt046, 'LOAN-041': loan041 }
