// The lineup's problems as text (runtime-design §5.4, §12.1): each names the clone through cloneNameText and the reason, so Home
// and Tactics say who keeps the eleven from playing and why. WM-41: the squad's problems as text, the numbers read from the
// protocol's WM41.
import type { Key } from '../i18n/en.ts'
import { cloneNameText, type NameMode } from '../i18n/names.ts'
import { t } from '../i18n/t.ts'
import { WM41, type CloneNameView, type LineupProblem, type SquadProblem } from '../worker/protocol.ts'

export function problemText(p: LineupProblem, nameOf: (cloneId: number) => CloneNameView | null, mode: NameMode): string {
  if (p.code === 'size') return t('lineup.problem.size', { count: p.count })
  if (p.code === 'formation') return t('lineup.problem.formation', { formation: p.formation })
  if (p.code === 'bench-size') return t('lineup.problem.bench-size', { count: p.count })
  const name = nameOf(p.cloneId)
  const key = p.code === 'bench' ? `lineup.problem.bench.${p.reason}` : `lineup.problem.${p.code}`
  return t(key as Key, { name: name ? cloneNameText(name, mode) : t('lineup.someone') })
}

/** WM-41: a squad problem in words: the squad's size against WM-41's range, or a role short of its minimum. */
export const squadProblemText = (p: SquadProblem): string => (p.code === 'squad-size'
  ? t('squad-problem.squad-size', { count: p.count, min: WM41.min, max: WM41.max })
  : t('squad-problem.role-minimum', { role: t(`role.${p.role}` as Key), count: p.count, need: WM41.roleMin[p.role] }))
