// Crest (style guide §6): a club's crest from its two colours (its real club's home kit), partition and charge, drawn by crest.ts
// as flat polygons.
import { composeCrest, type CrestClub } from './crest.ts'

/** A crest is composed once per colours, partition and charge; page 300 draws 40 at a time. */
const composed = new Map<string, ReturnType<typeof composeCrest>>()
const crestOf = (club: CrestClub) => {
  const key = `${club.primaryColour}|${club.secondaryColour}|${club.crestPartition}|${club.crestCharge}|${club.kitShirt ?? ''}|${club.kitSecond ?? ''}`
  let c = composed.get(key)
  if (!c) { c = composeCrest(club); composed.set(key, c) }
  return c
}

/** Composes the crests of `clubs` ahead of page 300, ten at a time between tasks, so its 40 rows draw from the cache. */
export function warmCrests(clubs: CrestClub[]): void {
  let i = 0
  const step = () => {
    for (const end = Math.min(clubs.length, i + 10); i < end; i++) crestOf(clubs[i])
    if (i < clubs.length) setTimeout(step, 0)
  }
  setTimeout(step, 0)
}

export function Crest({ club, height = 24 }: { club: CrestClub; height?: number }) {
  const crest = crestOf(club)
  return (
    <svg width={(height * crest.viewBox[2]) / crest.viewBox[3]} height={height} viewBox={crest.viewBox.join(' ')} aria-hidden="true">
      {crest.pieces.map((p, i) => <path key={i} d={p.rings.map(ringPath).join(' ')} fill={p.fill} />)}
    </svg>
  )
}

const ringPath = (ring: number[]): string => {
  let d = ''
  for (let i = 0; i < ring.length; i += 2) d += `${i ? 'L' : 'M'}${ring[i]} ${ring[i + 1]}`
  return `${d}Z`
}
