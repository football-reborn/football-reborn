// AutoPickSheet: the sheet the Auto-pick key under Squad's pitch opens. It says what Auto-pick does and holds its two options, Best
// and Rotation (WM-24, WM-75), each a key with its whole line; a tap on one fills the lineup and closes the sheet. Cancel, a tap
// outside it, Escape and the system Back close it with nothing changed (the Back through the history entry LineupEditor adds on
// opening it). WM-257: under the two options, below a line, the switch that leaves the lineup to the user's manager, who picks it
// before every match; while it is on, Best and Rotation ask to take the lineup back (LineupEditor's TakeBack) instead of filling
// it.
import { useEffect, useRef } from 'react'

import { DelegateSwitch } from './Delegation.tsx'
import { t } from '../i18n/t.ts'

export function AutoPickSheet({ onPick, onClose }: { onPick: (rotation: boolean) => void; onClose: () => void }) {
  const cancel = useRef<HTMLButtonElement>(null)
  useEffect(() => { cancel.current?.focus() }, [])
  return (
    <div className="sheet-backdrop" data-testid="auto-backdrop" onClick={onClose} onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <div
        role="dialog" aria-modal="true" aria-labelledby="auto-title" aria-describedby="auto-line" className="sheet" data-testid="auto-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-center gap-3">
          <h2 id="auto-title" className="t-heading m-0 flex-1">{t('tactics.auto-pick')}</h2>
          <button ref={cancel} type="button" className="btn-text" data-testid="btn-auto-cancel" onClick={onClose}>{t('app.cancel')}</button>
        </div>
        <p id="auto-line" className="m-0 mb-3" data-testid="auto-pick-line">{t('lineup.auto-line')}</p>
        <div className="auto-options" role="group" aria-label={t('tactics.auto-pick')}>
          <button type="button" className="btn auto-option" data-testid="btn-auto-pick" aria-describedby="best-line" onClick={() => onPick(false)}>
            <span className="auto-option-name">{t('tactics.auto-best')}</span>
            <span id="best-line" className="auto-option-line" data-testid="best-line">{t('lineup.best-line')}</span>
          </button>
          <button type="button" className="btn auto-option" data-testid="btn-auto-rotation" aria-describedby="rotation-line" onClick={() => onPick(true)}>
            <span className="auto-option-name">{t('tactics.rotation')}</span>
            <span id="rotation-line" className="auto-option-line" data-testid="rotation-line">{t('lineup.rotation-line')}</span>
          </button>
        </div>
        <div className="auto-delegate"><DelegateSwitch part="lineup" /></div>
      </div>
    </div>
  )
}
