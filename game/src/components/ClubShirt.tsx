// runtime-design §12.10: a club's shirt in the pre-match, drawn front on in flat polygons in the kit it wears on the match page.
// The whole outline is the sleeves' colour, the torso over it the shirt's, the pattern clipped to the torso, a V collar and two
// cuffs the trim's, and the thin outline KitChip draws. The club's sponsor, when its brand is read, is printed across the chest in
// printColours(kit); on a striped shirt, and on a halved or sashed one where no single colour reads on both colours, a band in the
// shirt colour covers the pattern behind the print; on a hooped shirt the print lies inside the middle hoop. The sponsor's logo
// printed from its shape in the print colour or in its own colours, cut to its ink, the name as the fallback; the print is a link
// laid over it, beside the shirt's image so the keyboard and a screen reader reach it.
import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import type { Kit } from '../../pages/match/kits.mjs'
import { clubNameText } from '../i18n/names.ts'
import { t } from '../i18n/t.ts'
import { sponsorShown, useSponsors } from '../sponsors/store.ts'
import { useBrand } from '../stores/brands.ts'
import { useNames } from '../stores/names.ts'
import type { ClubRowView } from '../worker/protocol.ts'
import { type Box, logoPlace, PRINT_LINE_HEIGHT, printColours, printLines } from './shirt-print.ts'
import { useLogoRead } from './shirt-logo.ts'

/** The shirt in its 120 × 104 viewBox: the sleeves and body outline, the torso, the V collar and the two cuffs. */
const SLEEVES = '28,14 92,14 116,32 106,48 92,40 92,100 28,100 28,40 14,48 4,32'
const TORSO = '28,14 92,14 92,100 28,100'
const COLLAR = '50,14 70,14 60,27'
const CUFF_LEFT = '4,32 14,48 19,45 9,29'
const CUFF_RIGHT = '116,32 106,48 101,45 111,29'
/** The chest the sponsor's name is printed in: 60 × 26 units, centred a little below the collar. */
const CHEST = { cx: 60, cy: 45, width: 60, height: 26 }
/** On a hooped shirt, the middle hoop of patternShapes (48.4…65.6), the shirt's own colour. */
const HOOP = { cx: 60, cy: 57, width: 60, height: 15.2 }
/** The band behind the name: as wide as the torso, with this margin over and under the name. */
const BAND = { x: 28, width: 64, margin: 1.5 }

/** The pattern's shapes inside the torso's box (28…92 × 14…100), built once: drawn in p2 and used as the pattern clip. */
function patternShapes(kit: Kit) {
  if (kit.pat === 'plain') return null
  const n = Math.max(1, kit.n || 3)
  const x0 = 28, x1 = 92, y0 = 14, y1 = 100
  const w = (x1 - x0) / (2 * n)
  const h = (y1 - y0) / 5
  if (kit.pat === 'stripes') return Array.from({ length: n }, (_, i) => (
    <rect key={i} x={x0 + w * (2 * i + 1)} y={y0} width={w} height={y1 - y0} />
  ))
  if (kit.pat === 'hoops') return [1, 3].map((k) => (
    <rect key={k} x={x0} y={y0 + h * k} width={x1 - x0} height={h} />
  ))
  if (kit.pat === 'halves') return <rect x={x0} y={y0} width={(x1 - x0) / 2} height={y1 - y0} />
  return <polygon points={`${x0},${y0} ${x0 + 14},${y0} ${x1},${y1} ${x1 - 14},${y1}`} />
}

/** A club's pre-match shirt in its kit, with its sponsor's logo or name printed across the chest when it has one. */
export function ClubShirt({ club, kit, home }: { club: ClubRowView; kit: Kit; home: boolean }) {
  const mode = useNames((s) => s.mode)
  const brand = useBrand(club.clubId)
  useSponsors((s) => s.version)   // drawn again when a list is read
  const shown = typeof brand === 'number' ? sponsorShown(brand) : null
  const sponsor = shown ? shown.name : null
  const logoUrl = shown?.logo ?? null
  const logo = useLogoRead(logoUrl)
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const torsoClipId = `pm-shirt-torso-${uid}`
  const shapes = patternShapes(kit)
  const svgRef = useRef<SVGSVGElement>(null)
  const [fontFamily, setFontFamily] = useState('sans-serif')
  useLayoutEffect(() => {
    const family = svgRef.current ? getComputedStyle(svgRef.current).fontFamily : ''
    if (family && family !== fontFamily) setFontFamily(family)
  }, [fontFamily])
  const measure = useMemo(() => {
    const ctx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
    return (text: string) => {
      if (!ctx) return text.length * 0.55
      ctx.font = `700 100px ${fontFamily}`
      return ctx.measureText(text).width / 100
    }
  }, [fontFamily])
  const chest = kit.pat === 'hoops' ? HOOP : CHEST
  const { print, band } = printColours(kit)
  let printBox: Box | null = null
  let printNode: ReactNode = null
  if (typeof brand === 'number' && sponsor && logo !== 'pending') {
    if (logo) {
      const place = logoPlace({ x: 0, y: 0, width: logo.width, height: logo.height }, chest)
      const bandHeight = place.height + 2 * BAND.margin
      const filterId = `pm-shirt-ink-${uid}`
      printBox = { x: BAND.x, width: BAND.width, y: chest.cy - bandHeight / 2, height: bandHeight }
      printNode = (
        <g
          data-testid="prematch-shirt-print" aria-hidden="true" data-print={print}
          {...(band !== null ? { 'data-band': band } : {})} data-logo={logo.mask ? 'mask' : 'own'}
        >
          {band !== null && <rect x={BAND.x} y={printBox.y} width={BAND.width} height={bandHeight} fill={band} />}
          {logo.mask && (
            <filter id={filterId} colorInterpolationFilters="sRGB">
              <feFlood floodColor={print} />
              <feComposite in2="SourceAlpha" operator="in" />
            </filter>
          )}
          <image
            data-testid="prematch-shirt-logo" href={logo.href} x={place.x} y={place.y} width={place.width} height={place.height}
            preserveAspectRatio="none" {...(logo.mask ? { filter: `url(#${filterId})` } : {})}
          />
        </g>
      )
    } else {
      const { lines, size } = printLines(sponsor, measure, chest)
      const bandHeight = lines.length * size * PRINT_LINE_HEIGHT + 2 * BAND.margin
      printBox = { x: BAND.x, width: BAND.width, y: chest.cy - bandHeight / 2, height: bandHeight }
      printNode = (
        <g data-testid="prematch-shirt-print" aria-hidden="true" data-print={print} {...(band !== null ? { 'data-band': band } : {})}>
          {band !== null && <rect x={BAND.x} y={printBox.y} width={BAND.width} height={bandHeight} fill={band} />}
          <g fill={print}>
            {lines.map((line, i) => {
              const tooWide = measure(line) * size > chest.width
              const y = chest.cy + (i - (lines.length - 1) / 2) * size * PRINT_LINE_HEIGHT
              return (
                <text
                  key={i} x={chest.cx} y={y} textAnchor="middle" dominantBaseline="central" fontSize={size} fontWeight={700}
                  fontFamily="inherit" {...(tooWide ? { textLength: chest.width, lengthAdjust: 'spacingAndGlyphs' } : {})}
                >{line}</text>
              )
            })}
          </g>
        </g>
      )
    }
  }
  const clubName = clubNameText(club, mode)
  const label = typeof brand === 'number' && sponsor ? t('prematch.shirt-print', { club: clubName, sponsor }) : t('prematch.shirt', { club: clubName })
  return (
    <div
      className="pm-shirt" data-testid="prematch-shirt" data-home={home ? 'true' : 'false'} data-shirt={kit.shirt} data-pattern={kit.pat}
      {...(typeof brand === 'number' ? { 'data-brand': brand, 'data-name': sponsor ?? '' } : {})}
    >
      <svg ref={svgRef} viewBox="0 0 120 104" role="img" aria-label={label}>
        <defs>
          <clipPath id={torsoClipId}><polygon points={TORSO} /></clipPath>
        </defs>
        <polygon points={SLEEVES} fill={kit.sleeve} />
        <polygon points={TORSO} fill={kit.shirt} />
        {shapes && <g clipPath={`url(#${torsoClipId})`} fill={kit.p2}>{shapes}</g>}
        <polygon points={COLLAR} fill={kit.trim} />
        <polygon points={CUFF_LEFT} fill={kit.trim} />
        <polygon points={CUFF_RIGHT} fill={kit.trim} />
        {printNode}
        <polygon points={SLEEVES} fill="none" stroke="var(--color-text)" strokeOpacity={0.75} strokeWidth={1} vectorEffect="non-scaling-stroke" />
      </svg>
      {shown?.link && printBox ? (
        <a
          data-testid="prematch-shirt-link" className="pm-shirt-link" href={shown.link} target="_blank" rel="sponsored noopener noreferrer"
          aria-label={t('sponsor.link', { name: sponsor ?? '' })}
          style={{
            left: `${printBox.x / 120 * 100}%`, width: `${printBox.width / 120 * 100}%`,
            top: `${(printBox.y + printBox.height / 2) / 104 * 100}%`, height: `${printBox.height / 104 * 100}%`,
          }}
        />
      ) : null}
    </div>
  )
}
