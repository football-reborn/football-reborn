// Executes specs/counter.tsv (WM-302…WM-306): counter-attacks, one-on-ones, rounded finishes and their record.
import { ctr001, ctr002, ctr003, ctr004, ctr005 } from '../../packages/engine/test/counter-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = {
  'CTR-001': ctr001,
  'CTR-002': ctr002,
  'CTR-003': ctr003,
  'CTR-004': ctr004,
  'CTR-005': ctr005,
}
