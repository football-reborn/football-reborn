// The views New Career shows before a career exists: the world sizes an almanac offers (page 145, WM-248), the pack's
// coaches for the choice of the user's manager (page 150, WM-233), the first names offered for his clone (page 151) and the world a
// seed draws (pages 200–204 and 300, WM-124, WM-125). They read the pack and the seed only; the career that follows is createCareer's on the same seed.
import { coachValue, toStars, type RuntimePack } from '@football-reborn/contract'

import { careerWorld } from './career.ts'
import { areaClubCounts, defaultAreas, defaultSize, fillsAlone, sizeFits, sizeNeeds, sizesOf } from './generate.ts'
import type { WorldSize } from './types.ts'
import { FULL_WORLD, ROLES } from './world.ts'
import { WM18, WM125 } from './constants.ts'
import { capacityOf, startBudgetK, startPopularity, weightedHeritage } from './finance.ts'
import type { ClubId, DnaId } from './ids.ts'
import type { PackIndex } from './pack-index.ts'
import { userCoachFirstName, userManagerFormations } from './user-manager.ts'
import type { CoachListView, CoachRowView, DrawClubView, ManagerNameView, WorldDrawView, WorldSizesView } from './views.ts'
import { realNameOf } from './views.ts'

/** A WM-226 z in stars on the card (P7), around the coach's base on his stars (WM-234's `coachValue`). */
const valueStars = (z: number, stars: number): number => toStars(coachValue(z, stars))

/** WM-300: a coach's six sliders as the card shows them (WM-234); a five-level style (in a save from an older version) reads mentality 3, and the middle where the pack lacks them. */
const styleView = (st: readonly number[] | undefined) => {
  const [tempo, width, pressing, lineHeight, passingStyle, mentality] =
    st?.length === 6 ? st : st?.length === 5 ? [...st, 3] : [3, 3, 3, 3, 3, 3]
  return { tempo, width, pressing, lineHeight, passingStyle, mentality }
}

/**
 * Every coach of the pack, most stars first, ties to the lower id; the stars order the list and are not sent (page 150). Each
 * row carries the formations his clone knows as the user's manager on `seed`, the preferred first, and the
 * legend's own developing and motivating, which the clone does not inherit (WM-233).
 */
export function coachListView(pack: PackIndex, seed: string): CoachListView {
  const coaches: CoachRowView[] = [...pack.pack.coaches]
    .sort((a, b) => b.stars - a.stars || a.id - b.id)
    .map((c) => {
      const p = pack.personById.get(c.person as DnaId)!
      const formations = userManagerFormations(c, seed)
      return {
        coachId: c.id, knownAs: p.knownAs, fullName: p.fullName ?? `${p.firstName} ${p.lastName}`.trim(), nationality: p.nationality,
        birthYear: p.birthYear, dnaCode: p.dnaCode, formations, careerYear: c.careerYear ?? null,
        legend: {
          developing: valueStars(c.develop, c.stars), motivating: valueStars(c.motivate, c.stars),
          discipline: c.discipline === undefined ? valueStars(0, c.stars) : toStars(c.discipline),
          reading: c.reading === undefined ? valueStars(0, c.stars) : toStars(c.reading),
          style: styleView(c.style),
        },
      }
    })
  const formationSlots = Object.entries(WM18.formations).map(([formation, slots]) => ({ formation, slots: [...slots] }))
  return { kind: 'coach-list', seed, coaches, formationSlots, free: null }
}

/** The n-th first name offered for the clone of `coachId` on `seed` (WM-233), with the DNA code he carries; null for a coach the pack lacks. */
export function managerNameView(pack: PackIndex, seed: string, coachId: number, n: number): ManagerNameView | null {
  const coach = pack.pack.coaches.find((c) => c.id === coachId)
  if (!coach) return null
  return { kind: 'manager-name', coachId, n, firstName: userCoachFirstName(pack, seed, n), dnaCode: pack.personById.get(coach.person as DnaId)!.dnaCode, generation: 1 }
}

/**
 * The world `seed` draws (careerWorld): each league's Liga Prima and Liga Secunda, each club with its heritage, most heritage
 * first and ties to the lower id, with the popularity, seats and starting budget it enters the world with (WM-46, WM-104, WM-105), the popularity in stars of its 0–255 (P7); `suggested` is the Mare Nostrum club with the most heritage (WM-114), the club New Career
 * holds selected until the user picks another. `redraws` counts each league's Redraws, and the view gives them back.
 */
export function worldDrawView(pack: PackIndex, seed: string, redraws: readonly number[] = [], size: WorldSize = FULL_WORLD): WorldDrawView {
  const shape = careerWorld(pack, seed, redraws, size)
  const row = (clubId: ClubId, tier: number): DrawClubView => {
    const fc = pack.clubById.get(clubId)!, weighted = weightedHeritage(fc.heritage, shape.heritagePct)
    return {
      clubId, name: fc.name, shortName: fc.shortName, realName: realNameOf(pack, clubId), heritage: fc.heritage,
      popularity: toStars(startPopularity(weighted)), seats: capacityOf(weighted), budgetK: startBudgetK(seed, clubId, weighted, tier),
      primaryColour: fc.primaryColour, secondaryColour: fc.secondaryColour, crestPartition: fc.crestPartition, crestCharge: fc.crestCharge,
      kitShirt: fc.kit?.shirt ?? null, kitSecond: fc.kit?.second ?? null,
    }
  }
  const byHeritage = (ids: readonly ClubId[]) => [...ids].sort((a, b) => pack.clubById.get(b)!.heritage - pack.clubById.get(a)!.heritage || a - b)
  const tiers = size.secunda ? [0, 1] : [0]
  const leagues = shape.leagues.map((_, league) => ({
    league, area: size.areas[league], name: pack.pack.areas?.[size.areas[league]] ?? null,
    divisions: tiers.map((tier) => ({ division: league * tiers.length + tier, clubs: byHeritage(shape.divisions[league * tiers.length + tier].clubIds).map((k) => row(k, tier)) })),
  }))
  return { kind: 'world-draw', seed, redraws: leagues.map((l) => redraws[l.league] ?? 0), suggested: byHeritage(shape.leagues[0].clubIds)[0], leagues }
}

/**
 * WM-248, WM-249: New Career's world sizes for the almanac `pack`, `chosen` the size in force (null: the suggested one). A
 * size of `shown`'s league count takes its areas (`shown` the size in force unless New Career shows another); another takes the
 * areas with most of the almanac's clubs (defaultAreas).
 */
export function worldSizesView(pack: RuntimePack, chosen: WorldSize | null, shown: WorldSize | null = null): WorldSizesView {
  const fits = (s: WorldSize | null): s is WorldSize => s !== null && sizeFits(pack, s)
  const suggested = defaultSize(pack), inForce = fits(chosen) ? chosen : suggested, rows = fits(shown) ? shown : inForce
  const sum = (xs: readonly { need: number; have: number; generated: number }[]) =>
    xs.reduce((t, x) => ({ need: t.need + x.need, have: t.have + x.have, generated: t.generated + x.generated }), { need: 0, have: 0, generated: 0 })
  return {
    kind: 'world-sizes',
    chosen: { areas: [...inForce.areas], secunda: inForce.secunda },
    suggested: { areas: [...suggested.areas], secunda: suggested.secunda },
    areas: areaClubCounts(pack).map((clubs, area) => ({ area, clubs, name: pack.areas?.[area] ?? null })),
    sizes: sizesOf(pack).map((s) => {
      const areas = rows.areas.length === s.leagues ? [...rows.areas] : defaultAreas(pack, s.leagues)
      const n = sizeNeeds(pack, { areas, secunda: s.secunda })
      return {
        leagues: s.leagues, secunda: s.secunda, areas, clubs: s.leagues * (s.secunda ? WM125.clubs : WM125.division), alone: fillsAlone(n),
        players: sum(ROLES.map((r) => n.players[r])), coaches: { ...n.coaches }, generatedClubs: n.clubs.reduce((t, c) => t + c.generated, 0),
      }
    }),
  }
}
