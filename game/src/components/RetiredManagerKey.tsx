// the user's retired manager's name is a key to his Almanac page. The retired coach row of the coach Almanac is the user's, with
// the greatest retired season; no row of the user's leaves the key with nothing to open.
import { request } from '../app/engine.ts'
import { useNav } from '../app/screens.ts'
import { cloneNameText } from '../i18n/names.ts'
import { useNames } from '../stores/names.ts'
import type { CloneNameView, CoachAlmanacView } from '../worker/protocol.ts'
import { NameKeySpan } from './NameKey.tsx'

/**
 * opens the user's retired manager's Almanac page, the coach-almanac row with `user` true whose first name, DNA code and generation
 * are his and the greatest retired season; true when it pushed the page.
 */
export async function openRetiredManager(name: CloneNameView): Promise<boolean> {
  try {
    const view = await request<CoachAlmanacView>({ kind: 'query', body: { type: 'coach-almanac', text: '' } })
    const row = view.rows
      .filter((r) => r.user && r.name.firstName === name.firstName && r.name.dnaCode === name.dnaCode && r.name.generation === name.generation)
      .reduce<CoachAlmanacView['rows'][number] | null>(
        (best, r) => (best === null || r.retiredSeason > best.retiredSeason ? r : best), null)
    if (!row) return false
    useNav.getState().push({ name: 'almanac-coach', record: row.record })
    return true
  } catch {
    return false
  }
}

export function RetiredManagerKey({ name }: { name: CloneNameView }) {
  const mode = useNames((s) => s.mode)
  const text = cloneNameText(name, mode)
  const open = () => { void openRetiredManager(name) }
  return <NameKeySpan text={text} onOpen={open} />
}
