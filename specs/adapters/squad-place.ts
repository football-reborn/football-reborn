// Executor for specs/squad-place.tsv (WM-41, WM-99, WM-271): a full squad blocks no talks, the agreed deal waits for a
// free place. The rows live in packages/engine/test/squad-place-rows.ts, shared with packages/engine/test/squad-place.test.ts.
import { neg050, neg051, neg052, neg053, neg054, neg055, neg056, neg057, neg058, neg069, neg070, neg071, neg072 } from '../../packages/engine/test/squad-place-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = {
  'NEG-050': neg050, 'NEG-051': neg051, 'NEG-052': neg052, 'NEG-053': neg053,
  'NEG-054': neg054, 'NEG-055': neg055, 'NEG-056': neg056, 'NEG-057': neg057, 'NEG-058': neg058,
  'NEG-069': neg069, 'NEG-070': neg070, 'NEG-071': neg071, 'NEG-072': neg072,
}
