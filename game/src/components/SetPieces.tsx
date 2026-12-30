// SetPieces (WM-173, WM-194): the user's ordered lists of 3, the captains and the penalty, free-kick and corner takers. Each place
// shows its clone; a tap opens the sheet that puts another clone there, one already listed swapping places. The engine keeps every
// list full (WM-24), so there is no empty place, no automatic choice and nothing to remove. WM-257: under the heading, a switch
// leaves the captains and the takers to the user's manager, who chooses them before every match; while it is on, a line says so
// under the switch and the places show his choice (a tap on one asks to take them back, LineupEditor's TakeBack).
import { DelegateLine, DelegateSwitch } from './Delegation.tsx'
import { cloneNameText } from '../i18n/names.ts'
import { t } from '../i18n/t.ts'
import { useNames } from '../stores/names.ts'
import type { CloneNameView, TakerKind, TakerList } from '../worker/protocol.ts'
import { CloneName } from './CloneName.tsx'

/** One ordered list: its label and a button for each place. */
export function ListPlaces({ id, label, clones, onOpen, disabled = false }: {
  id: string; label: string; clones: { cloneId: number; name: CloneNameView }[]; onOpen: (index: number) => void; disabled?: boolean
}) {
  const mode = useNames((s) => s.mode)
  return (
    <div className="list-places" data-testid={`list-${id}`}>
      <span className="t-label text-muted">{label}</span>
      <ol className="m-0 flex list-none flex-wrap gap-2 p-0">
        {clones.map((c, i) => (
          <li key={c.cloneId}>
            <button
              type="button" className="btn chip" data-testid={`${id}-${i}`} data-clone={c.cloneId} disabled={disabled}
              aria-label={t('tactics.list-place-label', { list: label, n: i + 1, name: cloneNameText(c.name, mode) })} onClick={() => onOpen(i)}
            ><span className="t-data text-muted">{i + 1}</span> <CloneName name={c.name} /></button>
          </li>
        ))}
      </ol>
    </div>
  )
}

export function SetPieces({ captains, lists, onCaptain, onOpen, disabled = false }: {
  captains: { cloneId: number; name: CloneNameView }[]; lists: TakerList[]
  onCaptain: (index: number) => void; onOpen: (kind: TakerKind, index: number) => void; disabled?: boolean
}) {
  return (
    <section className="flex flex-col gap-3" aria-label={t('tactics.set-pieces')} data-testid="set-pieces">
      <h2 className="t-heading m-0">{t('tactics.set-pieces')}</h2>
      <DelegateSwitch part="captains" />
      <DelegateLine part="captains" />
      <ListPlaces id="captain" label={t('tactics.captains')} clones={captains} onOpen={onCaptain} disabled={disabled} />
      {lists.map(({ kind, clones }) => (
        <ListPlaces key={kind} id={`taker-${kind}`} label={t(`tactics.taker.${kind}` as const)} clones={clones} onOpen={(i) => onOpen(kind, i)} disabled={disabled} />
      ))}
    </section>
  )
}
