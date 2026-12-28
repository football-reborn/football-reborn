// ConfirmDialog (C-PREVENT): one line that says what an action that cannot be undone does, with Cancel and the action. Drawn on the
// body above the player's card it is opened from; Cancel, Escape and a tap outside keep things as they were.
import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { t } from '../i18n/t.ts'

export function ConfirmDialog({ id, title, text, confirm, busy, error, onConfirm, onCancel }: {
  id: string; title: ReactNode; text: string; confirm: string; busy: boolean; error: string | null; onConfirm: () => void; onCancel: () => void
}) {
  const cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => { cancel.current?.focus() }, [])
  return createPortal(
    <div className="sheet-backdrop sheet-over-card" onClick={onCancel} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel() } }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`} className="sheet" data-testid={`dialog-${id}`} onClick={(e) => e.stopPropagation()}>
        <h2 id={`${id}-title`} className="t-heading m-0 mb-3">{title}</h2>
        <p id={`${id}-text`} className="m-0 mb-3" data-testid={`${id}-text`}>{text}</p>
        <div role="alert" aria-live="assertive" aria-atomic="true" data-testid={`${id}-error-live`}>
          {error && <p className="m-0 mb-2 text-danger" data-testid={`${id}-error`}>{error}</p>}
        </div>
        <div className="sheet-foot flex flex-wrap justify-end gap-2">
          <button ref={cancel} type="button" className="btn btn-back" data-testid={`btn-${id}-cancel`} onClick={onCancel}>{t('app.cancel')}</button>
          <button type="button" className="btn btn-primary" data-testid={`btn-${id}-confirm`} disabled={busy} onClick={onConfirm}>{confirm}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
