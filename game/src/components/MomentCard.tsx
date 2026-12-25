// MomentCard: a moment of the user's club over the whole screen, in flat polygons of solid colours (P8): a slanted band in the
// colour of what was won holds the season, the headline, the club and when it was decided; shards in two colours come in round it.
// A title adds a crown, a promotion three chevrons up, a continental place the international cup's diamond, a cup won its cup. A
// relegation and leaving the world are sombre: the band in the raised fill, three grey chevrons going down, nothing bright and a
// slower entry. A tap anywhere, Escape or Enter closes it; it never closes by itself. No sound; under reduced motion it shows its
// last frame.
import { useEffect, useRef } from 'react'

import { worldShape } from '../app/world-shape.ts'
import { momentHeadline, momentLine, momentTone, type MomentTone } from '../app/moments.ts'
import { clubNameText } from '../i18n/names.ts'
import { t } from '../i18n/t.ts'
import { useCareer } from '../stores/career.ts'
import { useNames } from '../stores/names.ts'
import type { Moment } from '../worker/protocol.ts'

// The shards round the screen, in a 390 × 844 box that covers it.
const SHARDS = [
  '30,210 140,250 60,320', '330,180 370,300 250,260', '200,610 290,660 160,690',
  '20,560 110,520 90,620', '370,560 300,650 280,540', '110,110 200,160 140,190',
]
/** Three chevrons from y 0, 38 and 76 in a 120-unit box, pointing up or down. */
const chevrons = (up: boolean) => [0, 38, 76].map((y) => (up
  ? `20,${y + 30} 60,${y} 100,${y + 30} 100,${y + 45} 60,${y + 15} 20,${y + 45}`
  : `20,${y} 60,${y + 30} 100,${y} 100,${y + 15} 60,${y + 45} 20,${y + 15}`))
const CUP = ['15,10 105,10 90,70 30,70', '52,70 68,70 68,92 52,92', '30,92 90,92 90,112 30,112']
// Each tone's sign beside the band, in a 120-unit box: over it for a celebration, under it for a fall.
const SIGN: Record<MomentTone, string[]> = {
  title: ['10,105 10,40 35,68 60,15 85,68 110,40 110,105'],
  promoted: chevrons(true),
  qualified: ['60,5 115,60 60,115 5,60'],
  'cup-national': CUP,
  'cup-international': CUP,
  relegated: chevrons(false),
}

export function MomentCard({ moment, onDone }: { moment: Moment; onDone: () => void }) {
  const clubs = useCareer((s) => s.clubs)
  const mode = useNames((s) => s.mode)
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    close.current?.focus()
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onDone() }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [onDone])
  const tone = momentTone(moment)
  const sombre = tone === 'relegated'
  const club = clubs?.clubs.find((c) => c.clubId === moment.clubId) ?? null
  const headline = momentHeadline(moment)
  const sign = (
    <svg className="moment-sign" viewBox="0 0 120 124" aria-hidden="true" data-testid="moment-sign">
      {SIGN[tone].map((p, k) => <polygon key={k} points={p} style={{ ['--k' as string]: k }} />)}
    </svg>
  )
  return (
    <div className={`moment moment-${tone}`} role="dialog" aria-modal="true" aria-label={headline} data-testid="moment" data-kind={moment.kind} data-tone={tone}>
      {!sombre && (
        <svg className="moment-art" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <g className="moment-shards">
            {SHARDS.map((p, k) => <polygon key={k} points={p} className={k % 2 ? 'moment-ink-b' : 'moment-ink-a'} style={{ ['--k' as string]: k }} />)}
          </g>
        </svg>
      )}
      {!sombre && sign}
      <div className="moment-band">
        <p className="t-label m-0" data-testid="moment-season">{t('moment.season', { season: moment.season })}</p>
        {/* an almanac's own league name may hold a word wider than the band */}
        <p className={`t-title m-0${worldShape().names.some((n) => n !== null) ? ' wrap-anywhere!' : ''}`} data-testid="moment-head">{headline}</p>
        {club && <p className="t-data m-0" data-testid="moment-club">{clubNameText(club, mode)}</p>}
        <p className="moment-line m-0" data-testid="moment-line">{momentLine(moment)}</p>
      </div>
      {sombre && sign}
      {/* the whole screen is the key that closes it */}
      <button ref={close} type="button" className="moment-close" data-testid="btn-moment-close" onClick={onDone}>
        <span className="moment-hint t-label">{t('moment.close')}</span>
      </button>
    </div>
  )
}
