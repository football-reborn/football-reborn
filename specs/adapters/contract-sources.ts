// Executes specs/contract-sources.tsv, a person's and a club's sources in the content pack, with the helpers of the
// contract area: the four types and the reference each takes, an optional list, one Wikidata row at most, no QID two people
// or two clubs hold, and none of the fields v13 replaced.
import type { RowExecutors } from '../../scripts/conformance.ts'
import { accepted, rejected } from './contract.ts'

export const rows: RowExecutors = {
  'PCK-066': accepted,
  'PCK-067': accepted,
  'PCK-068': rejected,
  'PCK-069': rejected,
  'PCK-070': rejected,
  'PCK-071': rejected,
  'PCK-072': rejected,
  'PCK-073': rejected,
  'PCK-074': accepted,
  'PCK-075': rejected,
}
