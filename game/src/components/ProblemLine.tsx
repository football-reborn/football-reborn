// a lineup problem's line with the clone it names as a key to his card. The plain text stays in lineup-text.ts for the callers that
// need a string; here the same copy carries a NameKey when the problem names a clone the caller knows.
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'
import { useNames } from '../stores/names.ts'
import type { CloneNameView, LineupProblem } from '../worker/protocol.ts'
import { problemText } from './lineup-text.ts'
import { lineWithKeys } from './NameKey.tsx'

export function ProblemLine({ p, nameOf }: { p: LineupProblem; nameOf: (cloneId: number) => CloneNameView | null }) {
  const mode = useNames((s) => s.mode)
  // a clone who left the club may have no card (a retired clone has none), so both not-in-club problems show plain text
  if (p.code === 'not-in-club' || (p.code === 'bench' && p.reason === 'not-in-club') || !('cloneId' in p)) return problemText(p, nameOf, mode)
  const name = nameOf(p.cloneId)
  if (!name) return problemText(p, nameOf, mode)
  const key = p.code === 'bench' ? `lineup.problem.bench.${p.reason}` : `lineup.problem.${p.code}`
  return lineWithKeys((mark) => t(key as Key, { name: mark }), [{ cloneId: p.cloneId, name }])
}
