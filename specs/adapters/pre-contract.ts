// Executes specs/pre-contract.tsv against packages/engine (pre-contracts with another club's clone in his last season;
// WM-253, with WM-89, WM-97, WM-98, WM-109, WM-111, WM-113 and WM-245). The rows live in packages/engine/test/pre-contract-rows.ts,
// shared with packages/engine/test/pre-contract.test.ts.
import { prc001, prc002, prc003, prc004, prc005, prc006, prc007, prc008, prc009, prc010, prc011, prc012, prc013, prc014, prc015, prc016, prc017, prc018, prc019, prc020, prc021 } from '../../packages/engine/test/pre-contract-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = {
  'PRC-001': prc001,
  'PRC-002': prc002,
  'PRC-003': prc003,
  'PRC-004': prc004,
  'PRC-005': prc005,
  'PRC-006': prc006,
  'PRC-007': prc007,
  'PRC-008': prc008,
  'PRC-009': prc009,
  'PRC-010': prc010,
  'PRC-011': prc011,
  'PRC-012': prc012,
  'PRC-013': prc013,
  'PRC-014': prc014,
  'PRC-015': prc015,
  'PRC-016': prc016,
  'PRC-017': prc017,
  'PRC-018': prc018,
  'PRC-019': prc019,
  'PRC-020': prc020,
  'PRC-021': prc021,
}
