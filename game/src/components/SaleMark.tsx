// WM-310: a row's For sale mark, with the clone's asking price on the same line when he has one.
import { t } from '../i18n/t.ts'
import { MARK, withNode } from './DealFacts.tsx'
import { Money } from './Money.tsx'

export function SaleMark({ askingK, markId, wordId, priceId }: { askingK: number | null; markId: string; wordId: string; priceId: string }) {
  return (
    <span className="text-accent whitespace-nowrap" data-testid={markId}>
      {askingK === null
        ? <span data-testid={wordId}>{t('squad.listed')}</span>
        : withNode(
          t('squad.listed-asking', { sale: MARK, price: MARK }),
          <span data-testid={wordId}>{t('squad.listed')}</span>,
          <Money k={askingK} testId={priceId} />,
        )}
    </span>
  )
}
