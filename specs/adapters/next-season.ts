// Executor for specs/next-season.tsv: a clone who moved this season can be bought for next season; the borrower of
// a clone on loan can buy him for next summer. The rows live in packages/engine/test/next-season-rows.ts, shared with next-season.test.ts.
import { nxt001, nxt002, nxt003, nxt004, nxt005, nxt006, nxt007, nxt008, nxt009, nxt010 } from '../../packages/engine/test/next-season-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = {
  'NXT-001': nxt001, 'NXT-002': nxt002, 'NXT-003': nxt003, 'NXT-004': nxt004, 'NXT-005': nxt005, 'NXT-006': nxt006, 'NXT-007': nxt007, 'NXT-008': nxt008, 'NXT-009': nxt009, 'NXT-010': nxt010,
}
