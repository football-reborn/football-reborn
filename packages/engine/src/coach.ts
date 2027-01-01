// what a club's manager brings to the AI's choices and to its matches (WM-227…WM-230). His developing and motivating
// come from the pack (WM-226); his formations are those his coach profile stores (DEC-116), drawn per coach clone when it stores none.
// The user's manager counts as any other (WM-233); at a club with no manager every rule reads its neutral value.
import { WM18, WM53, WM75, WM162, WM227, WM228, WM229, WM230, WM234, WM240 } from './constants.ts'
import { familiarityGain, familiarityTerm } from './familiarity.ts'
import type { ClubId, CoachId } from './ids.ts'
import type { PackIndex } from './pack-index.ts'
import { stream } from './rng.ts'
import type { FormationId, Tactics, World } from './types.ts'

/**
 * A manager as the AI reads him: the formations he knows, his preferred first (WM-227), his two z values (WM-226), and (
 * WM-234) his style on WM-53's six sliders (null: none, the user's manager), his discipline and his reading as z.
 */
export interface ManagerTerms {
  formations: readonly FormationId[]; develop: number; motivate: number
  style?: Tactics | null; discipline?: number; reading?: number
}
/** A club's manager terms by club id: null at the user's club and at a club with no manager. */
export type Managers = (clubId: ClubId) => ManagerTerms | null
/** No club has a manager: every rule reads its neutral value. */
export const NO_MANAGERS: Managers = () => null

const FORMATIONS = Object.keys(WM18.formations) as FormationId[]

/** WM-227: the formations a coach whose career centres on `year` can know, in FORMATION_IDS order; undefined reads WM227.undated. */
export function eraFormations(year: number | undefined): FormationId[] {
  return [...eraOf(year)]
}
const ERAS = new Map<number, readonly FormationId[]>()
/** eraFormations, kept per year: the coach list reads it for 756 coaches at once (P6). */
function eraOf(year: number | undefined): readonly FormationId[] {
  const y = year ?? WM227.undated
  let era = ERAS.get(y)
  if (!era) {
    const open = new Set<string>(WM227.eras.filter((e) => (e.from ?? -Infinity) <= y && y < (e.before ?? Infinity)).flatMap((e) => e.formations))
    era = FORMATIONS.filter((f) => open.has(f))
    ERAS.set(y, era)
  }
  return era
}

/** A coach profile as WM-227 reads it: his stored preferred formation, his other stored ones and his career's year. */
export interface FormationProfile { formation?: string; otherFormations?: readonly string[]; careerYear?: number }

/** WM-227: how many formations a coach knows, 1 + the place of u ∈ [0, 1) in WM227.counts' cumulative shares. */
export function formationCount(u: number): number {
  const total = WM227.counts.reduce((a, b) => a + b, 0)
  let acc = 0
  for (let i = 0; i < WM227.counts.length; i++) { acc += WM227.counts[i]; if (u * total < acc) return i + 1 }
  return WM227.counts.length
}

/**
 * WM-227: the formations a profile knows, the preferred first. The stored ones and no other (`formation`, then
 * `otherFormations`, on WM-18's list, no repeat). With none stored the preferred is E[⌊|E| u⌋] over his era, then his count n = formationCount(u),
 * and while he knows fewer than n, one more drawn E'[⌊|E'| u⌋] from E', his era's formations he does not know yet, until E' is
 * empty. Each u is the next draw of `u` in that order.
 */
export function profileFormations(profile: FormationProfile | undefined, u: () => number): FormationId[] {
  const known: FormationId[] = []
  for (const f of [profile?.formation, ...(profile?.otherFormations ?? [])]) if (f && (FORMATIONS as string[]).includes(f) && !known.includes(f as FormationId)) known.push(f as FormationId)
  if (known.length) return known
  const era = eraOf(profile?.careerYear)
  known.push(era[Math.floor(era.length * u())])
  const n = formationCount(u())
  const left = era.filter((f) => !known.includes(f))
  while (known.length < n && left.length) known.push(left.splice(Math.floor(left.length * u()), 1)[0])
  return known
}

/**
 * WM-227: the formations a coach clone knows for life, his preferred first: his coach profile's stored ones, or with none
 * stored those drawn among his career's era from stream(seed, 'coach-formation', coachId), as profileFormations draws them.
 */
export function coachFormations(world: World, pack: PackIndex, coachId: CoachId): FormationId[] {
  const clone = world.coaches?.[coachId]
  const profile = clone ? pack.coachByPerson.get(clone.dnaId) : undefined
  const r = stream(world.seed, 'coach-formation', coachId)
  return profileFormations(profile, () => r.next())
}

/** WM-227: a coach clone's preferred formation, the first of coachFormations. */
export const coachFormation = (world: World, pack: PackIndex, coachId: CoachId): FormationId => coachFormations(world, pack, coachId)[0]

/** WM-228: the formations a club chooses among: its manager's (all he knows), else WM-18's first six. */
export const knownFormations = (m: ManagerTerms | null): readonly FormationId[] => m ? m.formations : WM228.unmanaged

/**
 * Every club's manager terms at once: each AI club's from its coach clone and the pack's coach profile, the user's club's from
 * the user's manager, his formations and his legend's values (WM-233); none at the user's club in a world without one.
 */
export function managersOf(world: World, pack: PackIndex): Managers {
  const byClub = new Map<ClubId, ManagerTerms>()
  for (const c of Object.values(world.coaches ?? {})) {
    if (c.clubId === null || c.clubId === world.userClubId) continue
    // §13.7: a coach clone whose legend the pack no longer holds manages as a coach without data, 0 and no style
    const profile = pack.coachByPerson.get(c.dnaId)
    byClub.set(c.clubId, { formations: coachFormations(world, pack, c.id), develop: profile?.develop ?? 0, motivate: profile?.motivate ?? 0, ...coachStyle(profile ?? {}) })
  }
  const um = world.userManager
  // WM-233: the user's manager carries his legend's values, his style, discipline and reading too (DEC-81 amended)
  if (um && world.userClubId !== null) {
    byClub.set(world.userClubId, { formations: um.formations, develop: um.develop, motivate: um.motivate, ...coachStyle(pack.coachByPerson.get(um.dnaId) ?? {}) })
  }
  return (clubId) => byClub.get(clubId) ?? null
}

/** One club's manager terms; null at a club with no manager, and at the user's club in a world without a user manager (WM-233). */
export const managerTerms = (world: World, pack: PackIndex, clubId: ClubId): ManagerTerms | null => managersOf(world, pack)(clubId)

/** WM-230: WM-75's youth bonus, 6 × clamp(1 + 0.5 × z_D, 0, 2) under a manager and 6 with none. */
export const youthBonus = (m: ManagerTerms | null): number =>
  m ? WM75.bonus * Math.min(WM230.maxFactor, Math.max(0, 1 + WM230.perZ * m.develop)) : WM75.bonus

/** WM-229 (DEC-82): the knowledge term a side reads on `formation`: 0.006 when he knows it alone, 0.004 on his preferred and 0.003 on each other when he knows several, 0 off them. */
export function knowledgeTerm(m: ManagerTerms, formation: FormationId): number {
  const i = m.formations.indexOf(formation)
  return i < 0 ? 0 : m.formations.length === 1 ? WM229.knowledge : i === 0 ? WM229.preferred : WM229.other
}

/**
 * WM-229: a side's coach term in the live factor, knowledgeTerm × the club's adaptation to him / 255 (WM-240) plus 0.002 × z_M;
 * 0 with no manager. `adaptation` reads 255 when not given.
 */
export const coachTerm = (m: ManagerTerms | null, formation: FormationId, adaptation: number = WM240.max): number =>
  m ? knowledgeTerm(m, formation) * adaptation / WM240.max + WM229.motivate * m.motivate : 0

/** WM-234: a 0–255 discipline or reading as a z around its centre (the pack's middle), `star` (1.5 stars) a standard deviation, within ±zMax. */
export const characteristicZ = (x: number, kind: 'discipline' | 'reading'): number =>
  Math.min(WM234.zMax, Math.max(-WM234.zMax, (x - WM234.centre[kind]) / WM234.star))

/**
 * WM-234, WM-300: a coach profile's style as WM-53's six sliders and his discipline and reading as z; neutral where the
 * profile lacks them. A five-level style (a runtime pack of an older version) gives the five sliders with mentality 3; anything
 * else null.
 */
export function coachStyle(profile: { style?: readonly number[]; discipline?: number; reading?: number }): Pick<ManagerTerms, 'style' | 'discipline' | 'reading'> {
  const st = profile.style
  const style = st && (st.length === 6 || st.length === 5)
    ? { tempo: st[0], width: st[1], pressing: st[2], lineHeight: st[3], passingStyle: st[4], mentality: st.length === 6 ? st[5] : WM53.neutral } as Tactics
    : null
  return {
    style,
    discipline: profile.discipline === undefined ? 0 : characteristicZ(profile.discipline, 'discipline'),
    reading: profile.reading === undefined ? 0 : characteristicZ(profile.reading, 'reading'),
  }
}

const SLIDER_KEYS = ['tempo', 'width', 'pressing', 'lineHeight', 'passingStyle'] as const
/** WM-234: the style term, `style` × the share of the five sliders `tactics` plays at the manager's levels (mentality, is not counted); 0 with no style. */
export const styleTerm = (m: ManagerTerms | null, tactics: Tactics): number =>
  m?.style ? WM234.style * SLIDER_KEYS.filter((k) => tactics[k] === m.style![k]).length / 5 : 0

/**
 * What a side's manager brings to its match (WM-229, WM-234): the coach term, the card factor, the matchup factor and the first substitution
 * minute. WM-254: the coach term also holds the squad's familiarity term, F × `familiarity` / 255, at every club, with or without
 * a manager; `familiarity` reads 0 when not given.
 */
export interface SideCoach { coach: number; cardMult: number; readMult: number; subFrom: number }
export function sideCoach(m: ManagerTerms | null, formation: FormationId, tactics: Tactics, adaptation: number = WM240.max, familiarity = 0): SideCoach {
  const read = m?.reading ?? 0
  return {
    coach: coachTerm(m, formation, adaptation) + styleTerm(m, tactics) + familiarityTerm(familiarity),
    cardMult: 1 - WM234.card * (m?.discipline ?? 0),
    readMult: 1 + WM234.matchup * read,
    subFrom: WM162.from - WM234.subStep * Math.min(1, Math.max(-1, Math.round(read))),
  }
}


/**
 * WM-229, WM-234, WM-240: a side's tactics and fit with what its manager brings to the match at the club's adaptation to him, for a
 * MatchSide. WM-254: with the club's `familiarity` with the formation in the coach term, and the rise the match leaves on it.
 */
export const withCoach = <T extends { tactics: Tactics }>(m: ManagerTerms | null, formation: FormationId, t: T, adaptation: number = WM240.max, familiarity = 0): T & SideCoach & { familiarityGain: number } =>
  ({ ...t, ...sideCoach(m, formation, t.tactics, adaptation, familiarity), familiarityGain: familiarityGain(m, formation) })
