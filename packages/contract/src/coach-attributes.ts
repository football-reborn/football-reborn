import type { RuntimeAlmanac } from './runtime.ts'
import type { ContentPack } from './schema.ts'

type Doc = Record<string, any>

/**
 * WM-226: a legend is young in a season starting at most 21 years after his birth; 20 pseudo-seasons at the pack's share; z clamped
 * to ±2; an open spell runs to the season starting in 2025. The developing z the data gives stops at −1 (`developFloor`),
 * because the almanac holds only the young players who became legends, so a low share of them is weak evidence against a coach.
 * the motivating z the data gives stops at −1 too (`motivateFloor`): few trophies is weak evidence against a coach of
 * clubs that rarely win.
 */
export const WM226 = { youngAge: 21, prior: 20, zMax: 2, lastSeason: 2025, developFloor: -1, motivateFloor: -1 } as const

/** The counts of a coach's real career that his two attributes read (WM-226). */
export interface CoachCareer {
  /** Legends of the almanac with a season at his club in a season of his, each once per club and season. */
  legendSeasons: number
  /** Those of them aged 21 or less that season. */
  youngSeasons: number
  /** Trophies of his club or nation in his seasons whose record names him or no coach (U). */
  trophiesUnder: number
  /** Trophies of that club or nation in as many seasons before each spell began (B). */
  trophiesBefore: number
}
export interface CoachAttributes { develop: number; motivate: number; career: CoachCareer }

/** The seasons of a spell by their start year (WM-226): none for a caretaker spell or one without a start year. */
export function spellSeasons(spell: Doc): number[] {
  if (spell.caretaker || spell.from == null) return []
  const end = spell.to ?? WM226.lastSeason + 1
  const out: number[] = []
  for (let y = spell.from; y <= Math.max(spell.from, end - 1); y++) out.push(y)
  return out
}

const startYear = (season: string) => Number(season.slice(0, 4))

/** WM-227: the year a coach's career centres on, the median (the lower of the two middle ones) of his spells' seasons; null with none. */
export function careerYear(spells: readonly Doc[] | undefined): number | null {
  const years = (spells ?? []).flatMap(spellSeasons).sort((a, b) => a - b)
  return years.length ? years[Math.floor((years.length - 1) / 2)] : null
}

/** z over the values that are not null (population sd), clamped to ±zMax; null and a spread of 0 read 0. */
function zScores(xs: (number | null)[]): number[] {
  const have = xs.filter((x): x is number => x !== null)
  const mean = have.reduce((s, x) => s + x, 0) / (have.length || 1)
  const sd = Math.sqrt(have.reduce((s, x) => s + (x - mean) ** 2, 0) / (have.length || 1))
  return xs.map((x) => x === null || sd === 0 ? 0 : Math.max(-WM226.zMax, Math.min(WM226.zMax, (x - mean) / sd)))
}

/**
 * Each coach's developing and motivating (WM-226) by coach id, with the career counts behind them. Without the almanac
 * there are no legend-seasons, so every developing reads 0; motivating reads the pack's trophies alone.
 */
export function coachAttributes(pack: ContentPack, almanac?: RuntimeAlmanac): Map<number, CoachAttributes> {
  const birthOf = new Map<number, number>()
  for (const p of pack.people as Doc[]) if (p.birthYear != null) birthOf.set(p.id, p.birthYear)
  const personOf = new Map<number, number>()
  for (const p of pack.players as Doc[]) personOf.set(p.id, p.person)
  // club:year → each legend's age that season, once per legend
  const legendsAt = new Map<string, Map<number, number>>()
  for (const legend of almanac?.legends.values() ?? []) {
    const born = birthOf.get(personOf.get(legend.id) ?? -1)
    if (born == null) continue
    for (const s of legend.seasons) {
      if (s.club == null) continue
      const year = startYear(s.season)
      const key = `${s.club}:${year}`
      const at = legendsAt.get(key) ?? new Map<number, number>()
      at.set(legend.id, year - born)
      legendsAt.set(key, at)
    }
  }
  // c<club>:year or n<nation>:year → that season's trophies
  const trophiesAt = new Map<string, Doc[]>()
  for (const t of (pack.trophies ?? []) as Doc[]) {
    const team = t.club != null ? `c${t.club}` : t.nation != null ? `n${t.nation}` : null
    if (team === null) continue
    const key = `${team}:${startYear(t.season)}`
    trophiesAt.set(key, [...(trophiesAt.get(key) ?? []), t])
  }
  const careers = (pack.coaches ?? []).map((c: Doc): CoachCareer => {
    const career: CoachCareer = { legendSeasons: 0, youngSeasons: 0, trophiesUnder: 0, trophiesBefore: 0 }
    for (const spell of c.spells ?? []) {
      const years = spellSeasons(spell)
      const team = spell.club != null ? `c${spell.club}` : spell.nation != null ? `n${spell.nation}` : null
      if (!years.length || team === null) continue
      if (spell.club != null) {
        for (const y of years) {
          for (const age of legendsAt.get(`${spell.club}:${y}`)?.values() ?? []) {
            career.legendSeasons++
            if (age <= WM226.youngAge) career.youngSeasons++
          }
        }
      }
      for (const y of years) {
        for (const t of trophiesAt.get(`${team}:${y}`) ?? []) if (!t.coaches?.length || t.coaches.includes(c.id)) career.trophiesUnder++
      }
      for (let y = years[0] - years.length; y < years[0]; y++) career.trophiesBefore += trophiesAt.get(`${team}:${y}`)?.length ?? 0
    }
    return career
  })
  const young = careers.reduce((s, k) => s + k.youngSeasons, 0)
  const seasons = careers.reduce((s, k) => s + k.legendSeasons, 0)
  const share = seasons ? young / seasons : 0
  const develop = zScores(careers.map((k) => k.legendSeasons ? (k.youngSeasons + WM226.prior * share) / (k.legendSeasons + WM226.prior) : null))
    .map((z) => Math.max(WM226.developFloor, z))
  const motivate = zScores(careers.map((k) => {
    const n = k.trophiesUnder + k.trophiesBefore
    return n ? (k.trophiesUnder - k.trophiesBefore) / Math.sqrt(n + 1) : null
  })).map((z) => Math.max(WM226.motivateFloor, z))
  // a stored row of developing or motivating (−2…+2) stands for its z; the pack's z-scores above are computed without it
  const stated = (c: Doc, kind: string): number | undefined => {
    const r = (Array.isArray(c.characteristics) ? c.characteristics : []).find((x: Doc) => x.kind === kind)
    return r ? Number(r.level) : undefined
  }
  return new Map((pack.coaches ?? []).map((c: Doc, i: number) =>
    [c.id, { develop: stated(c, 'developing') ?? develop[i], motivate: stated(c, 'motivating') ?? motivate[i], career: careers[i] }]))
}
