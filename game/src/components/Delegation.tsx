// Delegation (WM-257): the switch for one part of the user's club he may leave to his manager (the lineup, the captains and takers,
// the tactics), the line a screen shows while that part is the manager's, and the question its controls ask then. The switch is the
// sentence of what it does beside the game's toggle chip, which reads On in accent while on and Off on the raised plate; a tap
// sends `delegate` at once, either way, with no question. WM-313: the lineup's switch also sends the policy chosen beside it when
// it is turned on, so the manager picks the lineup that way. While a part is the manager's, the screen shows his choice and a tap on
// any of its controls opens TakeBack (ConfirmDialog, C-PREVENT) instead of acting: Take it back turns the switch off and keeps the
// manager's last choice, and the control works again from then on; Cancel leaves both as they were. The line is a told line, a
// panel with its strip in rust (style guide §4).
import { useState } from 'react'

import { t } from '../i18n/t.ts'
import { useTactics } from '../stores/tactics.ts'
import type { DelegationPart, LineupPolicy } from '../worker/protocol.ts'
import { ConfirmDialog } from './ConfirmDialog.tsx'
import { errorText } from './ErrorPanel.tsx'

/** Whether the user's manager chooses `part`, as the lineup view on screen holds it. */
export const useDelegated = (part: DelegationPart): boolean => useTactics((s) => s.view?.delegation[part] ?? false)

export function DelegateSwitch({ part, policy }: { part: DelegationPart; policy?: LineupPolicy }) {
  const on = useDelegated(part)
  const delegate = useTactics((s) => s.delegate)
  return (
    <div className="delegate-switch" data-testid={`delegate-${part}`} data-on={on}>
      <span className="delegate-switch-label">{t(`delegation.switch.${part}` as const)}</span>
      <button
        type="button" role="switch" aria-checked={on} aria-label={`${t(`delegation.switch.${part}` as const)}, ${t(on ? 'delegation.on' : 'delegation.off')}`} className="btn chip delegate-key" data-testid={`switch-delegate-${part}`}
        onClick={() => {
          const next = !on
          void delegate(part, next, next && part === 'lineup' ? policy : undefined).then((refused) => { if (refused) useTactics.setState({ error: refused }) })
        }}
      >{t(on ? 'delegation.on' : 'delegation.off')}</button>
    </div>
  )
}

/** The line that says the manager chooses `part` before every match, while he does. */
export function DelegateLine({ part }: { part: DelegationPart }) {
  return useDelegated(part)
    ? <p className="panel panel-told m-0 delegate-line" data-testid={`delegated-${part}`}>{t(`delegation.line.${part}` as const)}</p>
    : null
}

/** The question a control of `part` asks while the manager chooses it; it closes once the switch is off, or on Cancel. */
export function TakeBack({ part, onClose }: { part: DelegationPart; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const confirm = async () => {
    setBusy(true)
    const refused = await useTactics.getState().delegate(part, false)
    setBusy(false)
    if (refused) setError(errorText(refused))
    else onClose()
  }
  return (
    <ConfirmDialog
      id="take-back" title={t(`delegation.take-back.${part}` as const)} text={t('delegation.take-back-text')} confirm={t('delegation.take-back')}
      busy={busy} error={error} onConfirm={() => void confirm()} onCancel={onClose}
    />
  )
}
