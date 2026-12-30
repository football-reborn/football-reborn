// Executor for specs/asking-price.tsv (WM-310): the asking price on a listed clone, an AI club's listed clone's falling
// price, the bargain chance and the bargain bid. The rows live in packages/engine/test/asking-price-rows.ts, shared with
// packages/engine/test/asking-price.test.ts.
import { mkt050, mkt051, mkt052, mkt053, mkt054, mkt055, mkt056, mkt057, mkt058, mkt059, mkt060, mkt061, mkt062, mkt063, mkt064, mkt065, mkt066, mkt080 } from '../../packages/engine/test/asking-price-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = {
  'MKT-050': mkt050, 'MKT-051': mkt051, 'MKT-052': mkt052, 'MKT-053': mkt053, 'MKT-054': mkt054, 'MKT-055': mkt055,
  'MKT-056': mkt056, 'MKT-057': mkt057, 'MKT-058': mkt058, 'MKT-059': mkt059, 'MKT-060': mkt060, 'MKT-061': mkt061, 'MKT-062': mkt062,
  'MKT-063': mkt063, 'MKT-064': mkt064, 'MKT-065': mkt065, 'MKT-066': mkt066, 'MKT-080': mkt080,
}
