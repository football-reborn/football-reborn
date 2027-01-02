// the tag and sentence of a deal for a clone who moved this season.
import { nextSeasonNoteKey } from '../app/offer.ts'
import { t } from '../i18n/t.ts'

export function NextSeasonNote({ testId, club, loaned = false, lentTo }: { testId: string; club?: string; loaned?: boolean; lentTo?: string }) {
  const note = nextSeasonNoteKey({ club, loaned, lentTo })
  const line = note.club === undefined ? t(note.key) : t(note.key, { club: note.club })
  return (
    <p className="m-0 mb-3" data-testid={testId} data-next="true"><span className="tag t-label">{t('market.next-season')}</span>{' '}{line}</p>
  )
}
