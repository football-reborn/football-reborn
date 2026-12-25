// DraftReveal (DEC-37): after the user takes a legend of stature 6, 6.5 or 7, a plate of flat polygons in solid colours (P8) at one
// of three levels of growing impact: level 1 three shards and a band, level 2 six more shards in a second colour, level 3 a burst
// of twelve rays behind them. The legend's name and the clone's name come in on the band. A tap or a key skips it; it ends by
// itself after its level's time. Under reduced motion it shows its last frame.
import { useEffect, useLayoutEffect, useRef } from 'react'

import type { Key } from '../i18n/en.ts'
import { cloneNameText } from '../i18n/names.ts'
import { t } from '../i18n/t.ts'
import type { CloneNameView } from '../worker/protocol.ts'

/** Each level's time on screen in ms. */
export const REVEAL_MS: Record<1 | 2 | 3, number> = { 1: 1600, 2: 2400, 3: 3200 }

// The shards round the band, in a 390 × 844 box: level 1 the first three, level 2 all nine.
const SHARDS = [
  '40,250 150,300 70,360', '320,220 360,330 250,300', '190,560 270,620 150,640',
  '20,470 110,430 90,540', '370,470 300,560 280,450', '120,150 210,200 150,230',
  '260,140 340,170 280,210', '60,640 130,700 30,720', '330,640 380,700 290,730',
]
// Level 3's rays from the band's centre (195, 422), twelve triangles of 15° every 30°.
const RAYS = Array.from({ length: 12 }, (_, k) => {
  const a = (k * 30 * Math.PI) / 180, b = ((k * 30 + 15) * Math.PI) / 180, r = 900
  return `195,422 ${195 + r * Math.cos(a)},${422 + r * Math.sin(a)} ${195 + r * Math.cos(b)},${422 + r * Math.sin(b)}`
})

export function DraftReveal({ level, name, onDone }: { level: 1 | 2 | 3; name: CloneNameView; onDone: () => void }) {
  useEffect(() => {
    const id = setTimeout(onDone, REVEAL_MS[level])
    const key = () => onDone()
    addEventListener('keydown', key)
    return () => { clearTimeout(id); removeEventListener('keydown', key) }
  }, [level, onDone])
  const shards = SHARDS.slice(0, level === 1 ? 3 : 9)
  // a name holding a word wider than the screen takes a smaller size, down to the label's, and wraps only between its words
  const title = useRef<HTMLParagraphElement>(null)
  useLayoutEffect(() => {
    const e = title.current
    if (!e) return
    e.style.fontSize = ''
    const label = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--text-label')) || 12
    for (let size = parseFloat(getComputedStyle(e).fontSize); e.scrollWidth > e.clientWidth + 1 && size > label;) {
      size = Math.max(label, size - 2)
      e.style.fontSize = `${size}px`
    }
  }, [name, level])
  return (
    <div
      className={`reveal reveal-${level}`} role="dialog" aria-modal="true" aria-label={t('reveal.label')} data-testid="draft-reveal" data-level={level}
      onClick={onDone}
    >
      <svg className="reveal-art" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {level === 3 && <g className="reveal-rays">{RAYS.map((p, k) => <polygon key={k} points={p} className={k % 2 ? 'reveal-ink-rust' : 'reveal-ink-ochre'} />)}</g>}
        <g className="reveal-shards">
          {shards.map((p, k) => <polygon key={k} points={p} className={k < 3 ? 'reveal-ink-accent' : 'reveal-ink-own'} style={{ ['--k' as string]: k }} />)}
        </g>
        <polygon className="reveal-band reveal-ink-accent" points="0,372 390,342 390,482 0,512" />
      </svg>
      <div className="reveal-text">
        <p className="t-label m-0" data-testid="reveal-level">{t(`reveal.level.${level}` as Key)}</p>
        <p ref={title} className="t-title m-0" data-testid="reveal-name">{cloneNameText(name, 'dna')}</p>
        <p className="t-data m-0">{cloneNameText(name, 'clone')}</p>
      </div>
      <p className="reveal-skip t-label m-0">{t('reveal.skip')}</p>
    </div>
  )
}
