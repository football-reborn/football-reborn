// the tag and sentence of a deal for a clone who moved this season.
import type { Key } from '../i18n/en.ts'
import { t } from '../i18n/t.ts'

export function NextSeasonNote({ testId, club, loaned = false }: { testId: string; club?: string; loaned?: boolean }) {
  const key: Key = club === undefined
    ? (loaned ? 'deal.next-season.buy-loan' : 'deal.next-season.buy')
    : (loaned ? 'deal.next-season.sell-loan' : 'deal.next-season.sell')
  const line = club === undefined ? t(key) : t(key, { club })
  return (
    <p className="m-0 mb-3" data-testid={testId} data-next="true"><span className="tag t-label">{t('market.next-season')}</span>{' '}{line}</p>
  )
}
