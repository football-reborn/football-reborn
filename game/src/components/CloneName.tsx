// CloneName (runtime-design §10.4): every clone name on screen, through cloneNameText and the switch's mode.
import { cloneNameText, type NameForm } from '../i18n/names.ts'
import { useNames } from '../stores/names.ts'
import type { CloneNameView } from '../worker/protocol.ts'

export function CloneName({ name, form = 'full' }: { name: CloneNameView; form?: NameForm }) {
  const mode = useNames((s) => s.mode)
  return <span>{cloneNameText(name, mode, form)}</span>
}
