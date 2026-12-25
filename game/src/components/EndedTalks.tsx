// the panel over Home's decisions for the user's own talks that the other side or the engine ended without a deal: one line per
// talk, newest first, up to five, the rest behind a key to Market › Negotiations › Ended: the clone, his club or that it was a
// renewal, and the reason in the Ended list's words. It stays across days, a Simulate and a reload until Close. A name follows the
// names switch; a tap anywhere on its line opens his card (or his Almanac page when he is gone).
import { openClone } from '../app/open-clone.ts'
import { useNav } from '../app/screens.ts'
import { cloneNameText } from '../i18n/names.ts'
import { useClubName } from './club-name.ts'
import { t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useEndedTalks } from '../stores/ended-talks.ts'
import { MARKET_KEPT, useKept } from '../stores/kept.ts'
import { useNames } from '../stores/names.ts'
import { CardName } from './CardName.tsx'
import { withNode, MARK } from './DealFacts.tsx'
import { endText } from './ended-end.tsx'

const SHOWN = 5

export function EndedTalks() {
  const talks = useEndedTalks((s) => s.talks)
  const close = useEndedTalks((s) => s.close)
  const career = useCareer((s) => s.career)
  const club = useClubName()
  const mode = useNames((s) => s.mode)
  const push = useNav((n) => n.push)
  const user = career?.userClubId ?? null
  const mine = user === null ? [] : talks.filter((x) => x.talk.buyerId === user)
  if (!career || user === null || !mine.length) return null
  const shown = mine.slice(0, SHOWN)
  const rest = mine.length - shown.length
  const openEnded = () => {
    useKept.getState().keep(MARKET_KEPT, { pane: 'negotiations', negotiationsView: 'ended' })
    push({ name: 'market' })
  }
  return (
    <section className="panel m-0" data-testid="ended-talks" aria-labelledby="ended-talks-title">
      <div className="flex items-center justify-between gap-2">
        <h2 id="ended-talks-title" className="t-heading m-0">{t('home.ended-talks.title')}</h2>
        <button type="button" className="btn-text" data-testid="btn-ended-talks-close" onClick={close}>{t('app.close')}</button>
      </div>
      <ul className="m-0 list-none p-0">
        {shown.map(({ season, talk: n }) => {
          const seller = club(n.sellerId)
          const name = n.name ? cloneNameText(n.name, mode) : ''
          const key = <CardName cloneId={n.cloneId} name={name} className="btn-text name-link row-link" open={openClone} />
          const who = n.kind === 'renewal' ? withNode(t('home.ended-talks.renewal', { name: MARK }), key)
            : seller ? withNode(t('home.ended-talks.club', { name: MARK, club: seller }), key) : key
          return (
            <li
              key={`${season}-${n.openedDay}-${n.negotiationId}-${n.cloneId}`} data-testid="ended-talk" data-clone={n.cloneId}
              data-end={n.end ?? n.status} className="ended-talk"
            >
              <p className="m-0">{who}{' · '}<span data-testid="ended-talk-end">{endText(n, club)}</span></p>
            </li>
          )
        })}
      </ul>
      {rest > 0 && (
        <button type="button" className="btn-text ended-more" data-testid="btn-ended-talks-more" data-count={rest} onClick={openEnded}>
          {t('home.ended-talks.more', { count: rest })}
        </button>
      )}
    </section>
  )
}
