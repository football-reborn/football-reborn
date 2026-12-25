// Executor for specs/moments.tsv (WM-35, WM-127, WM-128, WM-131, WM-136, WM-248): the season's moments of the user's club,
// each decided on the league matchday its division's table makes it certain, a cup won on its final's date; the `moment` event
// and the career's `moments`. The rows live in packages/engine/test/moments-rows.ts, shared with packages/engine/test/moments.test.ts.
import { mom001, mom002, mom003, mom004, mom005, mom006, mom007, mom008, mom009, mom010 } from '../../packages/engine/test/moments-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = {
  'MOM-001': mom001, 'MOM-002': mom002, 'MOM-003': mom003, 'MOM-004': mom004, 'MOM-005': mom005,
  'MOM-006': mom006, 'MOM-007': mom007, 'MOM-008': mom008, 'MOM-009': mom009, 'MOM-010': mom010,
}
