// UI-2800, UI-2801; WM-24: the notice on the Home for the places the user's lineup fill gave in the next match, one line per fill,
// read from the newspaper's lineupFills: an injured, suspended or departed starter and the clone who took his place, each name
// opening his card (the taker first, as every English line names him first). A fill missing a name is left out, and nothing shows
// with no line left. The newspaper keeps its lines until the next league matchday is played.
import { useEffect } from 'react'

import { cloneNameText } from '../i18n/names.ts'
import { t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useNames } from '../stores/names.ts'
import { useSquad } from '../stores/squad.ts'
import type { LineupFillView } from '../worker/protocol.ts'
import { CardName } from './CardName.tsx'
import { MARK, withNode } from './DealFacts.tsx'

export function LineupFillsNotice({ fills }: { fills: LineupFillView[] }) {
  const mode = useNames((s) => s.mode)
  const version = useCareer((s) => s.career?.version ?? -1)
  const lines = fills.flatMap((f) => (f.inName !== null && f.outName !== null ? [{ f, inName: f.inName, outName: f.outName }] : []))
  const named = [...new Set(lines.flatMap(({ f }) => [f.inId, f.outId]))].join(',')
  useEffect(() => { if (version >= 0 && named) void useSquad.getState().readAhead(named.split(',').map(Number), version) }, [named, version])
  if (!lines.length) return null
  return (
    <section className="panel" data-testid="lineup-fills" aria-labelledby="lineup-fills-title">
      <h2 id="lineup-fills-title" className="t-heading m-0 mb-2">{t('home.fills.title')}</h2>
      <ul className="fill-lines m-0 list-none p-0">
        {lines.map(({ f, inName, outName }) => (
          <li
            key={`${f.season}-${f.matchday}-${f.outId}-${f.inId}`} data-testid="lineup-fill" data-reason={f.reason}
            data-out={f.outId} data-in={f.inId}
          >
            {withNode(
              t(`home.fills.${f.reason}`, { in: MARK, out: MARK }),
              <CardName cloneId={f.inId} name={cloneNameText(inName, mode)} />,
              <CardName cloneId={f.outId} name={cloneNameText(outName, mode)} />,
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
