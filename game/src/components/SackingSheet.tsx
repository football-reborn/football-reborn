// WM-282, WM-283, WM-286: the sheet that tells the user his board sacked him: the club, the matchday and its date or the season's
// review, the confidence and the place at the sacking, and the reasons the board weighed in the engine record's order. It says
// whether offers wait on the Home. Close, Escape and a tap outside close it.
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

import { clubNameText } from '../i18n/names.ts'
import { formatDate, matchdayDate, t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useNames } from '../stores/names.ts'
import type { UserSackingView } from '../worker/protocol.ts'
import { confidenceText, reasonText } from './board-text.ts'

export function SackingSheet({ sacking, onClose }: { sacking: UserSackingView; onClose: () => void }) {
  // the store's list itself: a fresh [] from the selector, while the clubs load, would render without end (zustand 5)
  const clubs = useCareer((s) => s.clubs)?.clubs ?? []
  const offers = useCareer((s) => s.career?.offers.length ?? 0)
  const mode = useNames((s) => s.mode)
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => { close.current?.focus() }, [])
  const club = clubs.find((c) => c.clubId === sacking.clubId) ?? null
  const name = club ? clubNameText(club, mode) : ''
  const division = club?.division ?? 0
  const count = clubs.filter((c) => c.division === division).length || 20
  const confidence = confidenceText(sacking.confidenceOutOf100)
  const when = sacking.matchday === null
    ? t('sacking.review', { club: name, season: sacking.season })
    : t('sacking.matchday', { club: name, matchday: sacking.matchday, date: formatDate(matchdayDate(sacking.season, sacking.matchday)) })
  return createPortal(
    <div className="sheet-backdrop" onClick={onClose} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <div
        role="dialog" aria-modal="true" aria-labelledby="sacking-title" className="sheet" data-testid="sacking-sheet"
        data-club={sacking.clubId} data-matchday={sacking.matchday === null ? 'review' : sacking.matchday} onClick={(e) => e.stopPropagation()}
      >
        <h2 id="sacking-title" className="t-heading m-0 mb-3">{t('sacking.title')}</h2>
        <p className="m-0 mb-3" data-testid="sacking-when">{when}</p>
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
          <div className="contents">
            <dt className="t-label text-muted">{t('sacking.confidence')}</dt>
            <dd className="m-0" data-testid="sacking-confidence" data-confidence={sacking.confidenceOutOf100} aria-label={confidence.label}>{confidence.text}</dd>
          </div>
          <div className="contents">
            <dt className="t-label text-muted">{t('sacking.place')}</dt>
            <dd className="m-0" data-testid="sacking-place" data-place={sacking.place}>{sacking.place}</dd>
          </div>
        </dl>
        <h3 className="t-label m-0 mt-4 text-muted">{t('sacking.reasons')}</h3>
        <ol className="m-0 mt-1 list-none p-0" data-testid="sacking-reasons">
          {sacking.reasons.map((r, i) => (
            <li key={i} data-testid="sacking-reason" data-kind={r.kind}>{reasonText(r, division, count)}</li>
          ))}
        </ol>
        <p className="m-0 mt-3" data-testid="sacking-offers" data-count={offers}>{offers > 0 ? t('sacking.offers') : t('sacking.no-offers')}</p>
        <div className="sheet-foot mt-4 flex justify-end">
          <button ref={close} type="button" className="btn" data-testid="btn-sacking-close" onClick={onClose}>{t('app.close')}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
