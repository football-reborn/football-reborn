// Executes specs/almanac-file.tsv: an almanac opened from a file at the worker's session requests, the online editor's passage and the
// editor's shelf list.
import { prt052, prt053, prt054, prt055, prt056, prt057, prt058, prt059 } from '../../game/test/almanac-file-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = { 'PRT-052': prt052, 'PRT-053': prt053, 'PRT-054': prt054, 'PRT-055': prt055, 'PRT-056': prt056, 'PRT-057': prt057, 'PRT-058': prt058, 'PRT-059': prt059 }
