// Executes specs/boards.tsv against packages/engine (the boards of the clubs, their objectives and
// confidence, sackings, season reviews, reputations and bench rounds). The executors live in
// packages/engine/test/board-rows.ts; BRD-021's, the saves made before the boards, in game/test/persistence-rows.ts.
import type { RowExecutors } from '../../scripts/conformance.ts'
import * as game from '../../game/test/persistence-rows.ts'
import * as boardRows from '../../packages/engine/test/board-rows.ts'

export const rows: RowExecutors = {
  'BRD-001': () => boardRows.brd001(),
  'BRD-002': () => boardRows.brd002(),
  'BRD-003': () => boardRows.brd003(),
  'BRD-004': () => boardRows.brd004(),
  'BRD-005': () => boardRows.brd005(),
  'BRD-006': () => boardRows.brd006(),
  'BRD-007': () => boardRows.brd007(),
  'BRD-008': () => boardRows.brd008(),
  'BRD-009': () => boardRows.brd009(),
  'BRD-010': () => boardRows.brd010(),
  'BRD-011': () => boardRows.brd011(),
  'BRD-012': () => boardRows.brd012(),
  'BRD-013': () => boardRows.brd013(),
  'BRD-014': () => boardRows.brd014(),
  'BRD-015': () => boardRows.brd015(),
  'BRD-016': () => boardRows.brd016(),
  'BRD-017': () => boardRows.brd017(),
  'BRD-018': () => boardRows.brd018(),
  'BRD-019': () => boardRows.brd019(),
  'BRD-020': () => boardRows.brd020(),
  'BRD-021': () => game.brd021(),
  'BRD-022': () => boardRows.brd022(),
  'BRD-023': () => boardRows.brd023(),
  'BRD-024': () => boardRows.brd024(),
  'BRD-025': () => boardRows.brd025(),
  'BRD-026': () => boardRows.brd026(),
  'BRD-027': () => boardRows.brd027(),
  'BRD-028': () => boardRows.brd028(),
  'BRD-029': () => boardRows.brd029(),
  'BRD-030': () => boardRows.brd030(),
  'BRD-031': () => boardRows.brd031(),
  'BRD-032': () => boardRows.brd032(),
  'BRD-033': () => boardRows.brd033(),
  'BRD-034': () => boardRows.brd034(),
  'BRD-035': () => boardRows.brd035(),
  'BRD-036': () => boardRows.brd036(),
  'BRD-037': () => boardRows.brd037(),
  'BRD-038': () => boardRows.brd038(),
  'BRD-039': () => boardRows.brd039(),
}
