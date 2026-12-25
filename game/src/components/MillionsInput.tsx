// the input of an amount in millions. A text input, since a number input takes only the decimal mark of the phone's language.
import { useState, type InputHTMLAttributes } from 'react'

import { decimalMark } from '../i18n/t.ts'
import { plainMillions, shownMillions } from './millions-text.ts'

export function MillionsInput({ value, onText, ...rest }: {
  /** The amount as a plain number's text, `8.3`, or empty. */
  value: string
  onText: (text: string) => void
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'inputMode'>) {
  const [draft, setDraft] = useState(value)
  return (
    <input
      {...rest} type="text" inputMode="decimal" autoComplete="off" value={shownMillions(draft, value).replace('.', decimalMark())}
      onChange={(e) => { const text = plainMillions(e.target.value); setDraft(text); onText(text) }}
    />
  )
}
