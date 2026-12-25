// SuspendedTag (WM-179): a suspended clone marked by a red card and the matches he still owes, never by colour alone, drawn as
// InjuryTag draws an injury. `plain` draws it in the type of the line it stands on (a table row's extra line), not as a label in
// capitals.
import { t } from '../i18n/t.ts'

export function SuspendedTag({ matches, plain = false }: { matches: number; plain?: boolean }) {
  if (matches <= 0) return null
  return (
    <span className={plain ? 'suspension' : 'suspension t-label'} data-testid="suspended-tag" data-matches={matches}>
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
        <polygon points="7,3 18,4.5 16,21 5,19.5" />
      </svg>
      {t('suspension.out', { count: matches })}
    </span>
  )
}
