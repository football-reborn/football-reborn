// Executor for specs/loan-choice.tsv (WM-271, WM-273, DEC-159): the user's club's agreed loans wait for the clone's choice and an
// AI owner answers its requests together. The rows live in packages/engine/test/loan-choice-rows.ts, shared with
// packages/engine/test/loan-choice.test.ts.
import { loan043, loan044, loan045, loan046 } from '../../packages/engine/test/loan-choice-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = {
  'LOAN-043': loan043,
  'LOAN-044': loan044,
  'LOAN-045': loan045,
  'LOAN-046': loan046,
}
