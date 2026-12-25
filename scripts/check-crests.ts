// Every fictional club's crest, composed by game/src/components/crest.ts from its stored values (DEC-22, docs/style-guide.md §6).
// Fails on:
// - a colour, partition or charge of packages/contract with no drawing;
// - a fictional club whose crest cannot be composed;
// - a charge that lies outside the shield;
// - a charge under 3:1 (WCAG 2.2 SC 1.4.11) against a field colour it lies on, measured on the painted crest;
// - a charge smaller than AREA_MIN_PX px² on a crest 24 px high, the table-row size.
// The crest is painted on a grid of one shield unit (the shield is 100 units wide) and each sample takes the colour of the topmost
// piece over it, so the measure is of what the screen shows.
//   node scripts/check-crests.ts [pack.json]      exit 1 with one line per failure
import fs from 'node:fs'

import { COLOURS, CREST_CHARGES, CREST_PARTITIONS, fictionalKitColours } from '../packages/contract/src/index.ts'
import { ensureGameData } from './official-almanac.ts'
import { CHARGE_CONTRAST, CREST, SHIELD, composeCrest, contrast, type CrestClub, type CrestDrawing, type Ring } from '../game/src/components/crest.ts'

/** Table-row size: a crest 24 px high. */
export const ROW_PX = 24
/** The least area of a charge on a crest ROW_PX high, about a 4.5 × 4.5 px patch. */
export const AREA_MIN_PX = 20

export interface CrestFailure { what: 'colour' | 'partition' | 'charge' | 'club' | 'outside' | 'contrast' | 'area'; name: string; detail: string }
export interface ClubResult {
  composed: number
  counterchanged: number
  failures: CrestFailure[]
  /** The lowest contrast of a charge against a field under it, and the smallest charge, with their clubs. */
  lowest: { ratio: number; club: string } | null
  smallest: { px: number; club: string } | null
}

/** Each fictional club of a pack with its kit's colours, else its first original's home-kit colours, as the runtime pack gives them to the game. */
export function crestClubsOf(pack: { clubs: { id: number; homeKit?: unknown }[]; fictionalClubs: (CrestClub & { name: string; originals: number[]; kit?: { shirt?: string; second?: string } })[] }): (CrestClub & { name: string })[] {
  const clubById = new Map(pack.clubs.map((c) => [c.id, c]))
  return pack.fictionalClubs.map((f) => {
    const kit = f.kit ?? fictionalKitColours(f, clubById)
    return { ...f, kitShirt: kit?.shirt ?? null, kitSecond: kit?.second ?? null }
  })
}

export function checkDrawing(drawing: CrestDrawing): CrestFailure[] {
  const out: CrestFailure[] = []
  for (const c of COLOURS) if (!/^#[0-9a-f]{6}$/.test(drawing.colours[c] ?? '')) out.push({ what: 'colour', name: c, detail: 'no #rrggbb value' })
  for (const p of CREST_PARTITIONS) if (!drawing.partitions[p]) out.push({ what: 'partition', name: p, detail: 'no drawing' })
  for (const c of CREST_CHARGES) if (!drawing.charges[c]?.solid.length) out.push({ what: 'charge', name: c, detail: 'no drawing' })
  return out
}

function winding(rings: Ring[], x: number, y: number): number {
  let w = 0
  for (const r of rings) {
    for (let i = 0, n = r.length / 2; i < n; i++) {
      const j = (i + 1) % n, x1 = r[2 * i], y1 = r[2 * i + 1], x2 = r[2 * j], y2 = r[2 * j + 1]
      const cross = (x2 - x1) * (y - y1) - (x - x1) * (y2 - y1)
      if (y1 <= y) { if (y2 > y && cross > 0) w++ } else if (y2 <= y && cross < 0) w--
    }
  }
  return w
}

interface Sampled { buckets: Map<string, number>; outside: number; charge: number }
/** The charge's samples by the index of the charge piece on top and of the field piece under it. */
function sample(pieces: ReturnType<typeof composeCrest>['pieces']): Sampled {
  const charges = pieces.map((p, i) => [p, i] as const).filter(([p]) => p.part === 'charge')
  const fields = pieces.map((p, i) => [p, i] as const).filter(([p]) => p.part !== 'charge')
  const all = charges.flatMap(([p]) => p.rings).flat()
  const xs = all.filter((_, i) => i % 2 === 0), ys = all.filter((_, i) => i % 2 === 1)
  const buckets = new Map<string, number>()
  let outside = 0, charge = 0
  for (let y = Math.floor(Math.min(...ys)) + 0.5; y < Math.max(...ys); y++) {
    for (let x = Math.floor(Math.min(...xs)) + 0.5; x < Math.max(...xs); x++) {
      let top = -1
      for (const [p, i] of charges) if (winding(p.rings, x, y) !== 0) top = i
      if (top < 0) continue
      charge++
      if (winding([SHIELD], x, y) === 0) { outside++; continue }
      let under = -1
      for (const [p, i] of fields) if (winding(p.rings, x, y) !== 0) under = i
      const k = `${top}|${under}`
      buckets.set(k, (buckets.get(k) ?? 0) + 1)
    }
  }
  return { buckets, outside, charge }
}

export function checkClubs(clubs: (CrestClub & { name: string })[], drawing: CrestDrawing): ClubResult {
  const res: ClubResult = { composed: 0, counterchanged: 0, failures: [], lowest: null, smallest: null }
  const cache = new Map<string, Sampled>()
  for (const club of clubs) {
    let crest
    try { crest = composeCrest(club, drawing) } catch (e) {
      res.failures.push({ what: 'club', name: club.name, detail: (e as Error).message })
      continue
    }
    res.composed++
    if (crest.counterchanged) res.counterchanged++
    // the geometry depends on the partition, the charge and the way the charge is coloured, not on the colours
    const key = `${club.crestPartition}|${club.crestCharge}|${crest.counterchanged}`
    let s = cache.get(key)
    if (!s) { s = sample(crest.pieces); cache.set(key, s) }
    const fields = crest.pieces.filter((q) => q.part === 'field').map((q) => q.fill)
    const look = `${club.kitShirt ? fields.join('/') : `${club.primaryColour}/${club.secondaryColour}`} ${club.crestPartition} ${club.crestCharge}`
    if (s.outside) res.failures.push({ what: 'outside', name: club.name, detail: `${look}: ${s.outside} unit² of the charge outside the shield` })
    for (const k of s.buckets.keys()) {
      const [top, under] = k.split('|').map(Number), on = crest.pieces[top].fill, field = crest.pieces[under].fill
      const r = contrast(on, field)
      if (!res.lowest || r < res.lowest.ratio) res.lowest = { ratio: r, club: `${club.name} (${look})` }
      if (r < CHARGE_CONTRAST) res.failures.push({ what: 'contrast', name: club.name, detail: `${look}: charge ${on} on field ${field} at ${r.toFixed(2)}:1, under ${CHARGE_CONTRAST}:1` })
    }
    const px = s.charge * (ROW_PX / crest.viewBox[3]) ** 2
    if (!res.smallest || px < res.smallest.px) res.smallest = { px, club: `${club.name} (${look})` }
    if (px < AREA_MIN_PX) res.failures.push({ what: 'area', name: club.name, detail: `${look}: charge ${px.toFixed(1)} px² at ${ROW_PX} px high, under ${AREA_MIN_PX}` })
  }
  return res
}

if (import.meta.main) {
  const file = process.argv[2] ?? ensureGameData().runtime
  const clubs = crestClubsOf(JSON.parse(fs.readFileSync(file, 'utf8')))
  const drawn = checkDrawing(CREST)
  const res = checkClubs(clubs, CREST)
  const failures = [...drawn, ...res.failures]
  for (const f of failures) console.error(`${f.what} ${f.name}: ${f.detail}`)
  console.log(`check-crests: ${Object.keys(CREST.partitions).length} partitions, ${Object.keys(CREST.charges).length} charges, ${Object.keys(CREST.colours).length} colours drawn`)
  console.log(`  ${res.composed} of ${clubs.length} fictional clubs composed; ${res.counterchanged} charges in the clubs' own colours, ${res.composed - res.counterchanged} in white or black`)
  const shirt = clubs.filter((c) => c.kitShirt).length, second = clubs.filter((c) => c.kitSecond)
  const kept = second.filter((c) => composeCrest(c, CREST).pieces.some((q) => q.part !== 'rim' && q.fill === c.kitSecond)).length
  console.log(`  ${shirt} in their kit's shirt; of the ${second.length} kits with a second colour, ${kept} keep it and ${second.length - kept} take another so the charge reads; ${clubs.length - shirt} in the palette's colours`)
  if (res.lowest) console.log(`  lowest charge contrast ${res.lowest.ratio.toFixed(2)}:1, ${res.lowest.club}`)
  if (res.smallest) console.log(`  smallest charge ${res.smallest.px.toFixed(1)} px² at ${ROW_PX} px high, ${res.smallest.club}`)
  console.log(`check-crests: ${failures.length} failure(s)`)
  process.exitCode = failures.length ? 1 : 0
}
