// FilterFold: below the desktop width a screen's filter panel folds behind one Filters button that shows how many of its filters
// are set, with a one-line summary of them and Reset beside it; the screen keeps its role chips above. The panel stays mounted
// while folded, so what was set in it stays set; it opens below the bar, so the bar and the screen above it keep their place. From
// 1000 px the bar is hidden and the panel shows whole. The summary shows only while the panel is folded; open, the panel's fields
// say the same. A screen that keeps its search across a screen pushed over it holds the fold itself (`open`, `onOpen`). The
// Market's panel opens in a sheet at every width.
import { useEffect, useState, type ReactNode } from 'react'

import { t } from '../i18n/t.ts'
import type { Filters } from '../app/filters.ts'
import { ReadAs } from './PositionCode.tsx'

export function FilterFold({ id, filters, onReset, open: held, onOpen, sheet, children }: {
  id: string; filters: Filters; onReset: () => void; open?: boolean; onOpen?: (open: boolean) => void
  sheet?: { title: string; done: string }; children: ReactNode
}) {
  const [own, setOwn] = useState(false)
  const open = held ?? own
  const setOpen = onOpen ?? setOwn
  const close = () => setOpen(false)
  const { count, summary, said } = filters
  const isSheet = sheet !== undefined
  useEffect(() => {
    if (!isSheet || !open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isSheet, open, setOpen])
  if (sheet) {
    return (
      <div className="filter-fold filter-fold-sheet" data-open={open} data-testid={`${id}-filters`}>
        <button
          type="button" className="btn filter-fold-toggle" data-testid={`btn-${id}-filters`} aria-expanded={open} aria-controls={`${id}-filters-panel`}
          aria-haspopup="dialog" aria-label={count ? `${t('filters.open')}, ${t('filters.count', { count })}` : t('filters.open')}
          onClick={() => setOpen(!open)}
        >
          {t('filters.open')}
          {count > 0 && <span className="filter-count t-data" data-testid={`${id}-filters-count`} aria-hidden="true">{count}</span>}
        </button>
        {!open && count > 0 && <p className="filter-fold-summary m-0" data-testid={`${id}-filters-summary`}>{summary !== said ? <ReadAs shown={summary} said={said} /> : summary}</p>}
        {open && (
          <div className="sheet-backdrop" onClick={close}>
            <div
              className="sheet filter-sheet" role="dialog" aria-modal="true" aria-labelledby={`${id}-filters-title`}
              data-testid={`${id}-filters-sheet`} onClick={(e) => e.stopPropagation()}
            >
              <h2 id={`${id}-filters-title`} className="t-heading m-0 mb-3">{sheet.title}</h2>
              <div id={`${id}-filters-panel`} className="filter-fold-panel" data-testid={`${id}-filters-panel`}>{children}</div>
              <div className="sheet-foot filter-sheet-foot">
                {count > 0 && <button type="button" className="btn-text" data-testid={`btn-${id}-filters-reset`} onClick={onReset}>{t('filters.reset')}</button>}
                <button type="button" className="btn btn-primary" data-testid={`btn-${id}-filters-done`} onClick={close}>{sheet.done}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }
  return (
    <div className="filter-fold" data-open={open} data-testid={`${id}-filters`}>
      <div className="filter-fold-bar">
        <button
          type="button" className="btn filter-fold-toggle" data-testid={`btn-${id}-filters`} aria-expanded={open} aria-controls={`${id}-filters-panel`}
          aria-label={count ? `${t('filters.open')}, ${t('filters.count', { count })}` : t('filters.open')} onClick={() => setOpen(!open)}
        >
          {t('filters.open')}
          {count > 0 && <span className="filter-count t-data" data-testid={`${id}-filters-count`} aria-hidden="true">{count}</span>}
        </button>
        {!open && <p className="filter-fold-summary m-0" data-testid={`${id}-filters-summary`}>{summary !== said ? <ReadAs shown={summary} said={said} /> : summary}</p>}
        {count > 0 && <button type="button" className="btn-text" data-testid={`btn-${id}-filters-reset`} onClick={onReset}>{t('filters.reset')}</button>}
      </div>
      <div id={`${id}-filters-panel`} className="filter-fold-panel" data-testid={`${id}-filters-panel`}>{children}</div>
    </div>
  )
}
