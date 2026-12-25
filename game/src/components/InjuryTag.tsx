// InjuryTag (§12.6, UI-014): an injured clone marked by an icon and the text, never by colour alone. `plain` draws it in the type
// of the line it stands on (a table row's extra line), not as a label in capitals.
import { t } from '../i18n/t.ts'

export function InjuryTag({ matchdays, plain = false }: { matchdays: number; plain?: boolean }) {
  if (matchdays <= 0) return null
  return (
    <span className={plain ? 'injury' : 'injury t-label'} data-testid="injury-tag">
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
        <polygon points="9,2 15,2 15,9 22,9 22,15 15,15 15,22 9,22 9,15 2,15 2,9 9,9" />
      </svg>
      {t('injury.out', { count: matchdays })}
    </span>
  )
}
