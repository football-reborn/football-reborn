// OwnTalks: on the card of the user's own clone, his open talks (a bid or a loan offer from another club, a renewal), those waiting
// for the user first, each with its stage and the key that opens its sheet, as on Market › Negotiations.
import { stageLine, talkLine, talkingLine } from '../../app/talk-lines.ts'
import { cloneNameText } from '../../i18n/names.ts'
import { t } from '../../i18n/t.ts'
import { useNames } from '../../stores/names.ts'
import type { NegotiationView } from '../../worker/protocol.ts'
import { useClubName } from '../club-name.ts'

export function OwnTalks({ talks, onOpen }: { talks: readonly NegotiationView[]; onOpen: (negotiationId: number) => void }) {
  const clubName = useClubName()
  const mode = useNames((s) => s.mode)
  if (!talks.length) return null
  const yours = (n: NegotiationView) => n.turn === n.side
  return (
    <section className="mt-3" aria-labelledby="card-talks-title" data-testid="card-talks">
      <h3 id="card-talks-title" className="t-label m-0 mb-2 text-muted">{t('market.open')}</h3>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {[...talks.filter(yours), ...talks.filter((n) => !yours(n))].map((n) => {
          const terms = talkingLine(n, clubName)
          return (
            <li key={n.negotiationId} className="panel m-0" data-testid="card-talk" data-negotiation={n.negotiationId} data-kind={n.kind} data-side={n.side}>
              <p className="m-0">{talkLine(n, n.name ? cloneNameText(n.name, mode) : '', clubName)}</p>
              {/* a deal that waits has its line on the card already (WaitsMark) */}
              {n.waits === null && <p className="m-0 text-muted">{stageLine(n, clubName)}</p>}
              {terms !== null && <p className="m-0">{terms}</p>}
              <div className="mt-2 flex justify-end">
                <button type="button" className={`btn ${yours(n) ? 'btn-primary' : ''}`} data-testid={`btn-card-talk-${n.negotiationId}`} onClick={() => onOpen(n.negotiationId)}>
                  {t('decisions.negotiate')}
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
