import type { AlmanacLegend } from './almanac.ts'
import { careerEnd } from './career-end.ts'
import { careerYear, coachAttributes } from './coach-attributes.ts'
import { coachCharacteristics } from './coach-characteristics.ts'
import {
  LOOK_KEYS, RATING_FIELDS, RUNTIME_VERSION, SCHEMA_VERSION,
  type ContentPack, type KitColours, type RuntimeKit, type RuntimeLook, type RuntimeClub, type RuntimeCoach, type RuntimeCoachHonour, type RuntimeCompetition, type RuntimeFictionalClub, type RuntimePack, type RuntimePerson, type RuntimePlayer, type RuntimeSpell,
} from './schema.ts'

type Doc = Record<string, any>

/** The Almanac as the runtime pack reads it: the year it was built and each legend's entry by player id. */
export interface RuntimeAlmanac { today: number; legends: ReadonlyMap<number, AlmanacLegend> }

// Projects a content pack that passed validateContentPack onto the fields the engine and UI read.
// Dropped on purpose: `avg` (an ability aggregate, P3), `locked`, `confidence`, and of a person
// `sources`, `nickname` and every `appearance` field except heightCm and the look's choices, and of a club its `sources`. With the Almanac, each player
// also carries the end of its legend's playing career (`careerEnd`, `playing`), which the engine reads
// for the longevity shift (WM-189); the Almanac's seasons themselves stay out. A player whose prose names him a libero
// lists the libero's slot (`positionsOf`). A person carries `heightCm` when it has one,
// which every person a player profile references does; a coach carries its id, its person and its stars, and its reason
// and sources stay out; it carries its spells and its honours; from runtime v6 it also carries its developing,
// motivating and the career counts behind them, which read its spells, the pack's trophies and the Almanac (WM-226).
/**
 * the libero's slot (`LIB`, WM-19) is in no player's positions, which hold the 16 slots of the DB; a player's prose names
 * the role. An outfield player whose `playingStyle` or `career` calls him a sweeper or a libero, a sweeper-keeper excluded, lists
 * `LIB` at Natural (4) in the runtime pack after his other positions, unless he lists it already.
 */
export const LIBERO_PROSE = /\b(?:sweeper|libero)\b(?![- ]keeper)/i
const LIBERO_SLOT = 'LIB'
export function isLibero(p: { mainPosition?: unknown; playingStyle?: unknown; career?: unknown }): boolean {
  return p.mainPosition !== 'GK' && [p.playingStyle, p.career].some((t) => typeof t === 'string' && LIBERO_PROSE.test(t))
}
const positionsOf = (p: Doc): { slot: string; proficiency: number }[] => {
  const listed = (p.otherPositions ?? []).map((o: Doc) => ({ slot: o.slot, proficiency: Number(o.proficiency) }))
  return isLibero(p) && p.mainPosition !== LIBERO_SLOT && !listed.some((o: { slot: string }) => o.slot === LIBERO_SLOT)
    ? [...listed, { slot: LIBERO_SLOT, proficiency: 4 }] : listed
}

/**
 * the colours a crest takes from a real club's home kit: the shirt, and the pattern's second colour when the shirt is
 * striped, hooped or halved. A plain shirt takes the trim as its second colour when it differs from the shirt, else the
 * shorts when they differ; with neither, no second colour. Null for a club with no home kit.
 */
export function homeKitColours(club: { homeKit?: unknown } | undefined): KitColours | null {
  const kit = club?.homeKit as Doc | undefined
  if (!kit || typeof kit.shirt !== 'string') return null
  const shirt: string = kit.shirt
  if (kit.pattern && kit.pattern !== 'plain' && typeof kit.patternColour === 'string') return { shirt, second: kit.patternColour }
  const other = [kit.trim, kit.shorts].find((c): c is string => typeof c === 'string' && c.toLowerCase() !== shirt.toLowerCase())
  return other ? { shirt, second: other } : { shirt }
}

/** a fictional club's kit colours, from the first of its originals whose real club has a home kit; null when none has. */
export function fictionalKitColours(f: { originals: readonly number[] }, clubById: ReadonlyMap<number, { homeKit?: unknown }>): KitColours | null {
  for (const id of f.originals) {
    const kit = homeKitColours(clubById.get(id))
    if (kit) return kit
  }
  return null
}

/** a real club's kit as the match draws it, without its sources; null for none. */
export function runtimeKit(kit: unknown): RuntimeKit | null {
  const k = kit as Doc | undefined
  if (!k || typeof k.shirt !== 'string') return null
  return { shirt: k.shirt, pattern: k.pattern ?? 'plain', ...(typeof k.patternColour === 'string' ? { patternColour: k.patternColour } : {}),
    trim: k.trim, shorts: k.shorts, socks: k.socks, description: k.description ?? '' }
}
/** a fictional club's home and away kits, both of the first of its originals whose real club has a home kit (the club `kit` reads). */
export function fictionalKits(f: { originals: readonly number[] }, clubById: ReadonlyMap<number, { homeKit?: unknown; awayKit?: unknown }>): { homeKit?: RuntimeKit; awayKit?: RuntimeKit } {
  for (const id of f.originals) {
    const c = clubById.get(id), home = runtimeKit(c?.homeKit)
    if (!home) continue
    const away = runtimeKit(c?.awayKit)
    return { homeKit: home, ...(away ? { awayKit: away } : {}) }
  }
  return {}
}
/**
 * a person's look, the choices of LOOK_CHOICES the pack holds for him; null when it holds none. With
 * no sourced skin tone, his skin tone is the one `make pack` drew from his nation's legends (`skinToneDrawn`).
 */
export function runtimeLook(appearance: unknown): RuntimeLook | null {
  const a = appearance as Doc | undefined
  if (!a) return null
  const look: RuntimeLook = {}
  for (const k of LOOK_KEYS) if (typeof a[k] === 'string') look[k] = a[k]
  if (look.skinTone === undefined && typeof a.skinToneDrawn === 'string') look.skinTone = a.skinToneDrawn
  return Object.keys(look).length ? look : null
}

/** a coach's spells projected on their six fields, in the pack's order; empty when he has none. */
function runtimeSpells(spells: unknown): RuntimeSpell[] {
  return (Array.isArray(spells) ? spells : []).map((s: Doc): RuntimeSpell => ({
    ...(typeof s.club === 'number' ? { club: s.club } : {}),
    ...(typeof s.nation === 'string' ? { nation: s.nation } : {}),
    ...(typeof s.teamName === 'string' ? { teamName: s.teamName } : {}),
    ...(typeof s.from === 'number' ? { from: s.from } : {}),
    ...(typeof s.to === 'number' ? { to: s.to } : {}),
    ...(s.caretaker === true ? { caretaker: true as const } : {}),
  }))
}
/** every coach's honours from the pack's trophies, by season then trophy id: one entry a competition in the order first won, its seasons in that order. */
function honoursByCoach(trophies: readonly Doc[] | undefined): Map<number, RuntimeCoachHonour[]> {
  const by = new Map<number, RuntimeCoachHonour[]>()
  const sorted = [...(trophies ?? [])].sort((a, b) => {
    const sa = String(a.season), sb = String(b.season)
    return sa < sb ? -1 : sa > sb ? 1 : (a.id as number) - (b.id as number)
  })
  for (const t of sorted) {
    for (const id of (Array.isArray(t.coaches) ? t.coaches : []) as number[]) {
      const list = by.get(id) ?? []
      let entry = list.find((h) => h.competition === t.competition)
      if (!entry) {
        entry = { competition: t.competition, seasons: [] }
        list.push(entry)
      }
      entry.seasons.push(String(t.season))
      by.set(id, list)
    }
  }
  return by
}

export function buildRuntimePack(pack: ContentPack, almanac?: RuntimeAlmanac): RuntimePack {
  const competitions = pack.competitions.map((c: Doc): RuntimeCompetition =>
    ({ id: c.id, name: c.name, country: c.country, tier: c.tier, format: c.format }))
  const clubs = pack.clubs.map((c: Doc): RuntimeClub =>
    ({ id: c.id, name: c.name, longName: c.longName, shortName: c.shortName, country: c.country }))
  const legendsOf = new Map<number, number>()
  for (const p of pack.players as Doc[]) legendsOf.set(p.club, (legendsOf.get(p.club) ?? 0) + 1)
  const clubById = new Map((pack.clubs as Doc[]).map((c) => [c.id as number, c]))
  const fictionalClubs = pack.fictionalClubs.map((f: Doc): RuntimeFictionalClub => {
    const kit = fictionalKitColours(f as { originals: number[] }, clubById)
    return {
      id: f.id, name: f.name, shortName: f.shortName, latinCity: f.latinCity, country: f.country,
      primaryColour: f.primaryColour, secondaryColour: f.secondaryColour, crestPartition: f.crestPartition, crestCharge: f.crestCharge,
      originals: f.originals,
      heritage: f.playable === false ? 0 : f.originals.reduce((sum: number, id: number) => sum + (legendsOf.get(id) ?? 0), 0),
      ...(f.competition != null ? { competition: f.competition } : {}),
      ...(kit ? { kit } : {}),
      ...fictionalKits(f as { originals: number[] }, clubById),
      ...(f.area !== undefined ? { area: f.area } : {}),
      ...(f.playable === false ? { playable: false as const } : {}),
    }
  })
  const people = pack.people.map((p: Doc): RuntimePerson => {
    const look = runtimeLook(p.appearance)
    return {
      id: p.id, knownAs: p.knownAs, dnaCode: p.dnaCode, firstName: p.firstName, lastName: p.lastName, nationality: p.nationality,
      birthYear: p.birthYear, ...(p.fullName ? { fullName: p.fullName } : {}), ...(p.appearance?.heightCm != null ? { heightCm: p.appearance.heightCm } : {}),
      ...(look ? { look } : {}),
    }
  })
  const attributes = coachAttributes(pack, almanac), honours = honoursByCoach(pack.trophies)
  const coaches = (pack.coaches ?? []).map((c: Doc): RuntimeCoach => {
    const year = careerYear(c.spells), spells = runtimeSpells(c.spells), won = honours.get(c.id)
    return { id: c.id, person: c.person, stars: c.stars, ...attributes.get(c.id)!, ...(c.formation ? { formation: c.formation } : {}),
      ...(c.otherFormations?.length ? { otherFormations: c.otherFormations.map((r: Doc) => r.formation) } : {}), ...(year !== null ? { careerYear: year } : {}),
      ...coachCharacteristics(c), ...(spells.length ? { spells } : {}), ...(won?.length ? { honours: won } : {}) }
  })
  // v7: each referee by his person; the engine names his clone (WM-236).
  const referees = (pack.referees ?? []).map((r: Doc) => ({ id: r.id, person: r.person }))
  const players = pack.players.map((p: Doc) => {
    const end = almanac ? careerEnd(almanac.legends.get(p.id), almanac.today) : null
    return {
      id: p.id, person: p.person, role: p.role, primeYear: p.primeYear, club: p.club, mainPosition: p.mainPosition,
      otherPositions: positionsOf(p),
      footedness: p.footedness, statureScore: p.statureScore,
      ...Object.fromEntries(RATING_FIELDS.map((f) => [f, p[f]])),
      ...(p.playingStyle != null ? { playingStyle: p.playingStyle } : {}),
      ...(p.career != null ? { career: p.career } : {}),
      palmares: (p.palmares ?? []).map((h: Doc) => ({ competition: h.competition, count: h.count })),
      ...(p.noHonours != null ? { noHonours: p.noHonours } : {}),
      ...(end ? { careerEnd: end.year, ...(end.playing ? { playing: true } : {}) } : {}),
    } as RuntimePlayer
  })
  return {
    runtimeVersion: RUNTIME_VERSION,
    sourceSchemaVersion: SCHEMA_VERSION,
    sourceGeneratedAt: pack.generatedAt,
    counts: {
      competitions: competitions.length, clubs: clubs.length, fictionalClubs: fictionalClubs.length, people: people.length, players: players.length,
      coaches: coaches.length, referees: referees.length,
    },
    competitions,
    clubs,
    fictionalClubs,
    people,
    players,
    coaches,
    referees,
    ...(pack.areas ? { areas: pack.areas.map((a) => a.name) } : {}),
  }
}

/** The pack as a career begun before the game read areas knows it: no areas, no area or playable, heritage from players. */
export function packByCountry(pack: RuntimePack): RuntimePack {
  if (pack.areas === undefined && !pack.fictionalClubs.some((f) => f.playable === false)) return pack
  const playersOf = new Map<number, number>()
  for (const p of pack.players) playersOf.set(p.club, (playersOf.get(p.club) ?? 0) + 1)
  const { areas: _areas, ...rest } = pack
  return {
    ...rest,
    fictionalClubs: pack.fictionalClubs.map((f) => {
      const { area: _area, playable, ...club } = f
      if (playable !== false) return club
      return { ...club, heritage: f.originals.reduce((sum, id) => sum + (playersOf.get(id) ?? 0), 0) }
    }),
  }
}
