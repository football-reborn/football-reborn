// Executes specs/contract-trophies.tsv, the trophies of the content pack (DEC-59), with the helpers of the
// contract area; split from specs/contract.tsv, which holds the 40 rows an area may carry.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { rejected } from './contract.ts'

export const rows: RowExecutors = {
  'PCK-050': rejected,
  'PCK-051': rejected,
  'PCK-052': rejected,
  'PCK-053': rejected,
}
