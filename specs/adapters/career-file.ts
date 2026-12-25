// Executes specs/career-file.tsv: exporting a saved career as a file and importing one at the worker's session
// requests, through host-rows.ts (PRT-045…PRT-051) and persistence-rows.ts (SAV-030, SAV-031).
import { prt045, prt046, prt047, prt048, prt049, prt050, prt051 } from '../../game/test/host-rows.ts'
import { sav030, sav031 } from '../../game/test/persistence-rows.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

export const rows: RowExecutors = {
  'PRT-045': prt045,   // export/import round trip
  'PRT-046': prt046,   // import beside existing careers
  'PRT-047': prt047,   // export with a garbled current snapshot gives the previous
  'PRT-048': prt048,   // import twice gives two careers
  'PRT-049': prt049,   // export-career's unknown id, unreadable save and open career
  'PRT-050': prt050,   // staging, dropping, refusing, importing and store failure
  'PRT-051': prt051,   // the new requests' malformed shapes
  'SAV-030': sav030,   // an imported file refused for its reason, nothing staged, the store unchanged
  'SAV-031': sav031,   // an imported file whose meta disagrees with its world is refused as format
}
