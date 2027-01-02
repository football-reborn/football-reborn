// Executor for specs/loan-choice.tsv (WM-271, WM-273, DEC-159): the user's club's agreed loans wait for the clone's choice and an
// AI owner answers its requests together. The rows live in packages/engine/test/loan-choice-rows.ts, shared with
// packages/engine/test/loan-choice.test.ts.
import { loan043, loan044, loan045, loan046, loan047, loan048, loan049, loan050, loan051 } from '../../packages/engine/test/loan-choice-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = {
  'LOAN-043': loan043,
  'LOAN-044': loan044,
  'LOAN-045': loan045,
  'LOAN-046': loan046,
  'LOAN-047': loan047,
  'LOAN-048': loan048,
  'LOAN-049': loan049,
  'LOAN-050': loan050,
  'LOAN-051': loan051,
}
