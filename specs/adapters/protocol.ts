// Executes specs/protocol.tsv against the worker's decoder and host (runtime-design §11). A `<kind> <type> sample with
// <case> | <case> …` row applies each case of game/test/samples.ts's syntax to that type's valid sample; its `expect` is one
// `<code>/<reason>` for every case or one per case, in order.
import assert from 'node:assert/strict'

import { MESSAGE_TYPES, decodeRequest } from '../../game/src/worker/decode.ts'
import { prt006, prt007, prt008, prt009, prt010, prt011, prt014, prt017, prt018, prt019, prt020 } from '../../game/test/host-rows.ts'
import { prt021, prt022, prt023, prt024, prt025, prt026, prt027, prt028, prt034, prt035, prt041 } from '../../game/test/almanac-rows.ts'
import { prt029, prt030, prt031, prt032, prt033, prt040, prt042 } from '../../game/test/resume-bank-rows.ts'
import { prt043 } from '../../game/test/cup-day-host-rows.ts'
import { prt044 } from '../../game/test/friendly-save-rows.ts'
import { sample, withCase, type Kind } from '../../game/test/samples.ts'
import type { RowExecutors, SpecRow } from '../../scripts/conformance.ts'

const outcome = (raw: unknown) => {
  const r = decodeRequest(raw)
  return 'code' in r ? `${r.code}/${r.reason}` : 'accepted'
}

function refusedCases(row: SpecRow) {
  const m = /^(session|command|query) (\S+) sample with (.+)$/.exec(row.when)
  assert.ok(m, `unrecognised when: ${row.when}`)
  const cases = m[3].split(' | '), expects = row.expect.split(' | ')
  assert.ok(expects.length === 1 || expects.length === cases.length, `expect has ${expects.length} outcomes for ${cases.length} cases`)
  cases.forEach((c, i) => assert.equal(outcome(withCase(sample(m[1] as Kind, m[2]), c)), expects[expects.length === 1 ? 0 : i], c))
}

export const rows: RowExecutors = {
  'PRT-001': (row) => {
    assert.equal(row.expect, 'decoded unchanged')
    for (const kind of Object.keys(MESSAGE_TYPES) as Kind[]) {
      for (const type of MESSAGE_TYPES[kind]) assert.deepEqual(decodeRequest(sample(kind, type)), sample(kind, type), `${kind} ${type}`)
    }
  },
  'PRT-002': refusedCases,
  'PRT-003': refusedCases,
  'PRT-004': refusedCases,
  'PRT-005': refusedCases,
  // The host's rows run the scenarios of game/test/host-rows.ts, which assert what each row's expect cell states.
  'PRT-006': prt006,
  'PRT-007': prt007,
  'PRT-008': prt008,
  'PRT-009': prt009,
  'PRT-010': prt010,
  'PRT-011': prt011,
  'PRT-012': refusedCases,
  'PRT-013': refusedCases,
  'PRT-014': prt014,
  'PRT-015': refusedCases,
  'PRT-016': refusedCases,
  'PRT-018': prt018,
  'PRT-019': prt019,
  'PRT-020': prt020,
  'PRT-017': prt017,
  // New Career's almanacs
  'PRT-021': prt021,
  'PRT-022': prt022,
  'PRT-023': prt023,
  'PRT-024': prt024,
  'PRT-025': prt025,
  'PRT-026': prt026,
  'PRT-027': prt027,
  'PRT-028': prt028,
  'PRT-034': prt034,
  'PRT-035': prt035,
  'PRT-029': prt029, 
  'PRT-030': prt030,
  'PRT-031': prt031,
  'PRT-032': prt032,
  'PRT-033': prt033,
  'PRT-040': prt040, 
  'PRT-041': prt041, 
  'PRT-042': prt042, 
  'PRT-043': prt043, 
  'PRT-044': prt044, 
}
