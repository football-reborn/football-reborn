// Executes specs/contract-founded.tsv, the founding years of the content pack's clubs, with the helpers of the
// contract area: a year from 1800 to the year the pack was made (the fixture's is 2026).
import type { RowExecutors } from '../../scripts/conformance.ts'
import { accepted, rejected } from './contract.ts'

export const rows: RowExecutors = {
  'PCK-047': accepted,
  'PCK-048': rejected,
  'PCK-049': rejected,
}
