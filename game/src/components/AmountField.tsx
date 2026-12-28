// AmountField: a row of a less key, an input in millions and a more key, shared by the fee sheet and the asking-price form on the
// player card. Each key names its step in its aria-label and shows it with the credits glyph.
import { formatMoney } from '../i18n/t.ts'
import { withShown } from '../i18n/row-label.ts'
import { MillionsInput } from './MillionsInput.tsx'
import { Money } from './Money.tsx'

export interface AmountFieldProps {
  id: string
  /** The amount in millions as a plain number's text. */
  value: string
  /** The step of the less and more keys, in k. */
  stepK: number
  busy: boolean
  onText: (text: string) => void
  onStep: (dir: 1 | -1) => void
  testIds: { less: string; input: string; more: string }
  labels: { less: string; more: string }
  describedBy?: string
}

export function AmountField({ id, value, stepK, busy, onText, onStep, testIds, labels, describedBy }: AmountFieldProps) {
  const shown = formatMoney(Math.abs(stepK))
  return (
    <div className="mb-1 mt-1 flex items-center gap-2">
      <button type="button" className="btn" data-testid={testIds.less} data-step={stepK} aria-label={withShown(shown, labels.less)} disabled={busy} onClick={() => onStep(-1)}><Money k={-stepK} /></button>
      <MillionsInput
        id={id} className="field t-data min-w-0 flex-1" data-testid={testIds.input}
        aria-describedby={describedBy}
        value={value}
        onText={onText}
      />
      <button type="button" className="btn" data-testid={testIds.more} data-step={stepK} aria-label={withShown(shown, labels.more)} disabled={busy} onClick={() => onStep(1)}><Money k={stepK} signed /></button>
    </div>
  )
}
