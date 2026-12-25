// Executes specs/career-academy.tsv: academy clones in the user's lineup, from packages/engine/test/academy-rows.ts. The rows
// sit in an area of their own because specs/career.tsv holds the index's 40 rows.
import { car048, car049 } from '../../packages/engine/test/academy-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = {
  'CAR-048': car048,
  'CAR-049': car049,
}
