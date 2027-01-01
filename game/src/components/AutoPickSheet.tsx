// AutoPickSheet: the sheet the Auto-pick key under Squad's pitch opens. It says what Auto-pick does and offers the four ways to
// pick the lineup (WM-313: balanced, best, turnover and youth), each with its whole line, then the switch that leaves the lineup
// to the user's manager before every match (WM-257), then Pick now. Opening it, the policy chosen is the stored one. With the
// switch off, choosing an option only selects it and Pick now fills the eleven and the bench with it; the engine stores it. With
// the switch on, the lineup follows at once the policy chosen, when the switch is turned on and at every choice, so Pick now only
// closes the sheet on it. The captains and takers are never this sheet's: SetPieces holds their own switch. Close, a tap outside
// it, Escape and the system Back close it, what the switch already did staying (the Back through the history entry LineupEditor
// adds on opening it).
import { useEffect, useRef, useState } from 'react'

import { DelegateSwitch, useDelegated } from './Delegation.tsx'
import { PolicyChoice } from './PolicyChoice.tsx'
import { t } from '../i18n/t.ts'
import { useTactics } from '../stores/tactics.ts'
import type { LineupPolicy } from '../worker/protocol.ts'

export function AutoPickSheet({ onClose }: { onClose: () => void }) {
  const cancel = useRef<HTMLButtonElement>(null)
  const delegated = useDelegated('lineup')
  const stored = useTactics((s) => s.view?.delegation.policy ?? 'balanced')
  const [policy, setPolicy] = useState<LineupPolicy>(stored)
  const delegate = useTactics((s) => s.delegate)
  const autoPick = useTactics((s) => s.autoPick)
  useEffect(() => { cancel.current?.focus() }, [])
  const choose = (next: LineupPolicy) => {
    setPolicy(next)
    if (!delegated || next === policy) return
    void delegate('lineup', true, next).then((refused) => {
      if (!refused) return
      useTactics.setState({ error: refused })
      setPolicy(useTactics.getState().view?.delegation.policy ?? 'balanced')
    })
  }
  const pickNow = () => {
    onClose()
    if (!delegated) void autoPick(policy)
  }
  return (
    <div className="sheet-backdrop" data-testid="auto-backdrop" onClick={onClose} onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <div
        role="dialog" aria-modal="true" aria-labelledby="auto-title" aria-describedby="auto-line" className="sheet" data-testid="auto-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-center gap-3">
          <h2 id="auto-title" className="t-heading m-0 flex-1">{t('tactics.auto-pick')}</h2>
          <button ref={cancel} type="button" className="btn-text" data-testid="btn-auto-cancel" onClick={onClose}>{t('app.close')}</button>
        </div>
        <p id="auto-line" className="m-0 mb-3" data-testid="auto-pick-line">{t('lineup.auto-line')}</p>
        <PolicyChoice value={policy} onChange={choose} lines label={t('tactics.auto-pick')} />
        <div className="auto-delegate"><DelegateSwitch part="lineup" policy={policy} /></div>
        <button type="button" className="btn btn-primary mt-3 w-full" data-testid="btn-auto-now" onClick={pickNow}>{t('lineup.auto-now')}</button>
      </div>
    </div>
  )
}
