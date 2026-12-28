// NameSwitch (runtime-design §10.4, DEC-25): Clones or Legends for every name on screen, beside a switch icon. It changes the
// useNames store only; the screen re-renders with no worker request. As on the mockups (game/pages/shared/names-switch.js), every name
// on screen scrambles through teletext glyphs into the other in 500 ms (at once under reduced motion), and the first flip on the
// device tells the story in a teletext row: the screen's text is taken before the re-render, which runs at once (flushSync), and
// each text the switch changed morphs from the old to the new (`app/names-switch.ts`).
import { flushSync } from 'react-dom'

import { begin, morphChanged, snapshot, tell } from '../app/names-switch.ts'
import { withShown } from '../i18n/row-label.ts'
import { t } from '../i18n/t.ts'
import { Icon } from './Icon.tsx'
import { useNames } from '../stores/names.ts'

export function NameSwitch() {
  const { mode, setMode } = useNames()
  const flip = () => {
    const before = snapshot()
    begin()
    flushSync(() => setMode(mode === 'dna' ? 'clone' : 'dna'))
    morphChanged(before)
    tell()
  }
  return (
    <button
      type="button" data-testid="btn-name-switch" data-names-still="" className="btn btn-back t-label inline-flex items-center gap-2" aria-pressed={mode === 'dna'}
      aria-label={withShown(t(mode === 'dna' ? 'names.dna' : 'names.clone'), t(mode === 'dna' ? 'names.label.dna' : 'names.label.clone'))}
      onClick={flip}
    >
      <Icon name="switch" size={16} />
      {t(mode === 'dna' ? 'names.dna' : 'names.clone')}
    </button>
  )
}
