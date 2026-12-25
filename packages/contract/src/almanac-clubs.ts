// clubs.json of the bank's almanac folder (DEC-32, WM-144): for every legend of the pack, the pack clubs it played for, which New Career
// reads once to give each club its ex-players and nothing else reads. It is built from the same careers as the blocks.
import { ALMANAC_VERSION, type AlmanacError, type AlmanacLegend } from './almanac.ts'

/** Each legend's id, as a decimal key, with the ids of the pack clubs it played for, ascending; an empty list when none. */
export interface AlmanacClubs { almanacVersion: typeof ALMANAC_VERSION; sourceGeneratedAt: string; legends: Record<string, number[]> }

export const ALMANAC_CLUBS_FILE = 'clubs.json'

/**
 * WM-144: the pack clubs a legend played for, ascending: a season with appearances or a period row at that club, or a
 * stay outside the review list. A row that names a club outside the pack (`clubName`) adds nothing.
 */
export function clubsPlayedFor(legend: AlmanacLegend): number[] {
  const clubs = new Set<number>()
  for (const s of legend.seasons) if (s.club !== undefined && ((s.apps ?? 0) > 0 || s.source === 'period')) clubs.add(s.club)
  for (const s of legend.stays) if (s.club !== undefined && s.review !== true) clubs.add(s.club)
  return [...clubs].sort((a, b) => a - b)
}

/** The clubs file of `legends`, in id order. */
export function almanacClubs(legends: readonly AlmanacLegend[], generatedAt: string): AlmanacClubs {
  const byId = [...legends].sort((a, b) => a.id - b.id)
  return { almanacVersion: ALMANAC_VERSION, sourceGeneratedAt: generatedAt, legends: Object.fromEntries(byId.map((l) => [String(l.id), clubsPlayedFor(l)])) }
}

type Doc = Record<string, unknown>
const isDoc = (v: unknown): v is Doc => typeof v === 'object' && v !== null && !Array.isArray(v)
const isCount = (v: unknown) => Number.isInteger(v) && (v as number) >= 0

/**
 * Every reason the clubs file cannot reach New Career; `legendIds` also requires one entry per legend of the pack and no
 * other, `clubIds` a pack club behind every id.
 */
export function validateAlmanacClubs(input: unknown, legendIds?: ReadonlySet<number>, clubIds?: ReadonlySet<number>): AlmanacError[] {
  const errors: AlmanacError[] = []
  const fail = (message: string) => errors.push({ code: 'almanac', message })
  if (!isDoc(input)) return [{ code: 'almanac', message: 'almanac clubs file is not an object' }]
  if (input.almanacVersion !== ALMANAC_VERSION) fail(`almanacVersion ${String(input.almanacVersion)}, expected ${ALMANAC_VERSION}`)
  if (typeof input.sourceGeneratedAt !== 'string' || !input.sourceGeneratedAt) fail('almanac clubs file needs sourceGeneratedAt')
  if (!isDoc(input.legends)) {
    fail('almanac clubs file needs a legends object')
    return errors
  }
  for (const [key, clubs] of Object.entries(input.legends)) {
    if (!/^(0|[1-9]\d*)$/.test(key)) { fail(`legend key ${key} is not an id`); continue }
    if (legendIds && !legendIds.has(Number(key))) fail(`legend ${key} is not in the pack`)
    if (!Array.isArray(clubs) || !clubs.every(isCount)) { fail(`legend ${key} needs a list of club ids`); continue }
    for (let i = 1; i < clubs.length; i++) if (clubs[i] <= clubs[i - 1]) { fail(`legend ${key} lists its clubs out of order or twice`); break }
    // braced: Rollup 4 drops the `if` of an unbraced body when no caller passes `clubIds` and leaves `for (…) }` (the game's worker build)
    for (const club of clubs) { if (clubIds && !clubIds.has(club)) fail(`legend ${key} names missing club ${club}`) }
  }
  if (legendIds) {
    const missing = [...legendIds].filter((id) => !Object.hasOwn(input.legends as Doc, String(id)))
    if (missing.length) fail(`${missing.length} legend(s) of the pack have no entry, first ${Math.min(...missing)}`)
  }
  return errors
}
