// PolicyChoice (WM-313): the four ways the user's club picks its lineup — balanced, best, turnover and youth — in that order, as
// one radio group with an accessible name. Each option shows its name and, with `lines`, its line under it; every shown text is
// in the option's accessible name. A radio group is one tab stop: the chosen option alone is tabbable, the arrow keys move and
// choose, and Home and End go to the first and last. The chosen option wears the accent plate of a pressed chip and a tick, so it
// does not read by colour alone.
import { useRef, type KeyboardEvent } from 'react'

import { Icon } from './Icon.tsx'
import { t } from '../i18n/t.ts'
import type { LineupPolicy } from '../worker/protocol.ts'

/** The order the screens list the four lineup policies in. */
export const POLICY_ORDER: readonly LineupPolicy[] = ['balanced', 'best', 'turnover', 'youth']

export function PolicyChoice({ value, onChange, lines = false, label }: {
  value: LineupPolicy; onChange: (policy: LineupPolicy) => void; lines?: boolean; label: string
}) {
  const refs = useRef<Partial<Record<LineupPolicy, HTMLButtonElement | null>>>({})
  const choose = (policy: LineupPolicy) => {
    onChange(policy)
    refs.current[policy]?.focus()
  }
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, policy: LineupPolicy) => {
    const at = POLICY_ORDER.indexOf(policy)
    let next: LineupPolicy | null = null
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = POLICY_ORDER[(at + 1) % POLICY_ORDER.length]!
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = POLICY_ORDER[(at + POLICY_ORDER.length - 1) % POLICY_ORDER.length]!
    else if (e.key === 'Home') next = POLICY_ORDER[0]!
    else if (e.key === 'End') next = POLICY_ORDER[POLICY_ORDER.length - 1]!
    if (!next) return
    e.preventDefault()
    choose(next)
  }
  return (
    <div className="auto-options" data-lines={lines} role="radiogroup" aria-label={label}>
      {POLICY_ORDER.map((policy) => {
        const checked = value === policy
        return (
          <button
            key={policy} ref={(el) => { refs.current[policy] = el }} type="button" role="radio"
            aria-checked={checked} tabIndex={checked ? 0 : -1} className="btn auto-option"
            data-testid={`auto-policy-${policy}`} onClick={() => onChange(policy)} onKeyDown={(e) => onKeyDown(e, policy)}
            aria-describedby={lines ? `policy-line-${policy}` : undefined}
          >
            <span className="auto-option-name">
              {t(`lineup.policy.${policy}` as const)}
              {checked && <Icon name="tick" size={16} />}
            </span>
            {lines && <span id={`policy-line-${policy}`} className="auto-option-line" data-testid={`policy-line-${policy}`}>{t(`lineup.policy-line.${policy}` as const)}</span>}
          </button>
        )
      })}
    </div>
  )
}
