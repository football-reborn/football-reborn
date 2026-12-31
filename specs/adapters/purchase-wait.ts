// Executor for specs/purchase-wait.tsv (WM-311): the user's purchases over his budget wait for the money, the seller may hold
// them, and an AI buyer asks the user the same. The rows live in packages/engine/test/purchase-wait-rows.ts, shared with
// packages/engine/test/purchase-wait.test.ts.
import { money001, money002, money003, money004, money005, money006, money007, money008, money009, money010, money011 } from '../../packages/engine/test/purchase-wait-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = {
  'MONEY-001': money001,
  'MONEY-002': money002,
  'MONEY-003': money003,
  'MONEY-004': money004,
  'MONEY-005': money005,
  'MONEY-006': money006,
  'MONEY-007': money007,
  'MONEY-008': money008,
  'MONEY-009': money009,
  'MONEY-010': money010,
  'MONEY-011': money011,
}
