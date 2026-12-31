// Executor for specs/negotiation-young.tsv (WM-97, WM-98): young clones' renewals, the 3-day retry bar, the first contract's
// 0.9 factor, a youth agreement in the contracts ending list and contracts query, and the card's renewalBlock. The rows live
// in packages/engine/test/renewal-young-rows.ts, shared with packages/engine/test/renewal-young.test.ts.
import { neg062, neg063, neg064, neg065, neg066, neg067 } from '../../packages/engine/test/renewal-young-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = { 'NEG-062': neg062, 'NEG-063': neg063, 'NEG-064': neg064, 'NEG-065': neg065, 'NEG-066': neg066, 'NEG-067': neg067 }
