// checkRuntimePack (runtime-design §4.4, T1): the cheap checks the worker runs on a parsed runtime pack before it builds the
// index. The pack was validated whole when it was written (validateContentPack); these catch a stale, truncated or foreign
// file: its versions, its counts against its arrays, the one league of LEAGUE_SIZE clubs and the 60 sub-attributes of the
// first and last player. Pure, so it runs in the worker.
import { CATEGORY_GROUPS, LEAGUE_SIZE, RUNTIME_VERSION, SCHEMA_VERSION, type ContractError, type RuntimePack } from './schema.ts'

const ARRAYS = ['competitions', 'clubs', 'fictionalClubs', 'people', 'players', 'coaches'] as const
const SUB_ATTRIBUTES: readonly string[] = Object.values(CATEGORY_GROUPS).flat()

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

/** The header problems of a parsed runtime pack; empty when the worker may build its index. */
export function checkRuntimePack(pack: unknown): ContractError[] {
  if (!isObject(pack) || !ARRAYS.every((k) => Array.isArray(pack[k])) || !isObject(pack.counts)) {
    return [{ code: 'shape', message: `not a runtime pack: an object with counts and ${ARRAYS.join(', ')} arrays` }]
  }
  const p = pack as unknown as RuntimePack
  if (p.runtimeVersion !== RUNTIME_VERSION || p.sourceSchemaVersion !== SCHEMA_VERSION) {
    return [{ code: 'schema-version', message: `runtime pack v${String(p.runtimeVersion)} of schema ${String(p.sourceSchemaVersion)}, this build reads v${RUNTIME_VERSION} of schema ${SCHEMA_VERSION}` }]
  }
  const errors: ContractError[] = []
  const wrong = ARRAYS.filter((k) => p.counts[k] !== p[k].length)
  if (wrong.length) errors.push({ code: 'counts', message: `counts differ from the arrays: ${wrong.map((k) => `${k} ${String(p.counts[k])} vs ${p[k].length}`).join(', ')}` })
  const league = p.competitions.length === 1 ? p.fictionalClubs.filter((c) => c.competition === p.competitions[0].id).length : 0
  if (p.competitions.length !== 1 || league !== LEAGUE_SIZE) {
    errors.push({ code: 'league', message: `${p.competitions.length} competition(s) with ${league} clubs; the game needs one of ${LEAGUE_SIZE}` })
  }
  for (const at of [0, p.players.length - 1]) {
    const player: unknown = p.players[at]
    const missing = SUB_ATTRIBUTES.filter((k) => !isObject(player) || !Number.isFinite(player[k]))
    if (missing.length) {
      errors.push({ code: 'missing-field', message: `players[${at}] lacks ${missing.length} sub-attribute(s), first ${missing[0]}` })
      break
    }
  }
  return errors
}
