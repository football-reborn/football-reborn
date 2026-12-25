// WM-248…WM-252: the world sizes New Career offers and what an almanac lacks for each, generated from the career's seed.
// The almanac the player picks may hold a few hundred players: the game then plays a smaller world (2 to 4 leagues, with or
// without Liga Secunda) and generates the players, coaches and clubs the almanac lacks. A generated player or coach takes an
// invented name, a first and a last name of two people of one nationality of the official almanac, and copies the whole profile
// of one of its players or coaches no other generated one took, so the engine reads the values it is calibrated on; a generated
// club takes an invented name, colours and crest, and the heritage and country of a club of the official almanac of its area
// (with own areas, the official area most of that area's clubs fall in), with generated players as its ex-players (WM-144).
// The result is a runtime pack and a clubs.json the engine reads as it reads any almanac's; the same almanac, size and seed
// always give the same pack.
import {
  COLOURS, CREST_CHARGES, CREST_PARTITIONS, DNA_CODE_PATTERN, RATING_FIELDS, freeCode, inventCloneName,
  type AlmanacClubs, type RuntimeClub, type RuntimeCoach, type RuntimeFictionalClub, type RuntimePack, type RuntimePerson, type RuntimePlayer,
} from '@football-reborn/contract'

import { cloneFirstName } from './clone.ts'
import { WM14, WM124, WM125, WM128, WM249 } from './constants.ts'
import { stream, type Rng } from './rng.ts'
import type { Role, WorldSize } from './types.ts'
import { areaClubLists, areaCount, areaOf, drawClubs, FULL_WORLD, ROLES } from './world.ts'

/** WM-14: a player of a stature the draws can take; a player of another stature never lives, so he neither fills a need nor is copied. */
const drawable = (p: RuntimePlayer): boolean => p.statureScore >= WM14.minStature && p.statureScore <= WM14.maxStature

/** WM-248: the six sizes in the order New Career lists them, from the smallest world to today's. */
export const WORLD_SIZES: readonly { leagues: number; secunda: boolean }[] = [
  { leagues: 2, secunda: false }, { leagues: 3, secunda: false }, { leagues: 4, secunda: false },
  { leagues: 2, secunda: true }, { leagues: 3, secunda: true }, { leagues: 4, secunda: true },
]

/** WM-249's key of a size: its leagues, and `s` when the leagues keep their Liga Secunda. */
export const sizeKey = (size: { leagues: number; secunda: boolean } | WorldSize): keyof typeof WM249.players =>
  `${'areas' in size ? size.areas.length : size.leagues}${size.secunda ? 's' : ''}` as keyof typeof WM249.players

/** WM-249: the players of each role a size needs, measured with the engine. */
export const playersNeeded = (size: WorldSize): Record<Role, number> => ({ ...WM249.players[sizeKey(size)] })
/** WM-252: the coaches a size needs, measured with the engine. */
export const coachesNeeded = (size: WorldSize): number => WM249.coaches[sizeKey(size)]
/** WM-251: the clubs with a legend each league's area needs: 40 and WM-128's 3 entering with a Liga Secunda, 20 without. */
export const clubsNeeded = (size: WorldSize): number => (size.secunda ? WM125.clubs + WM128.exits : WM125.division)

/** WM-124: the almanac's clubs with a legend in each area. */
export const areaClubCounts = (pack: RuntimePack): number[] => areaClubLists(pack).map((cs) => cs.length)

/** WM-248: the sizes of WORLD_SIZES an almanac can hold: at most areaCount(pack) leagues. */
export const sizesOf = (pack: RuntimePack): readonly { leagues: number; secunda: boolean }[] =>
  WORLD_SIZES.filter((s) => s.leagues <= areaCount(pack))

/** WM-248: whether `size` names only areas the almanac has: its areas below areaCount(pack), at most that many leagues. */
export const sizeFits = (pack: RuntimePack, size: WorldSize): boolean => {
  const n = areaCount(pack)
  return size.areas.length <= n && size.areas.every((a) => Number.isInteger(a) && a >= 0 && a < n)
}

/** WM-248: the areas of a world of `leagues` leagues, those with most of the almanac's clubs with a legend, ties to the lower area, ascending. */
export function defaultAreas(pack: RuntimePack, leagues: number): number[] {
  const counts = areaClubCounts(pack)
  return counts.map((n, area) => ({ n, area })).sort((a, b) => b.n - a.n || a.area - b.area).slice(0, leagues).map((x) => x.area).sort((a, b) => a - b)
}

/** What a size asks of an almanac: each need, what the almanac holds and what the game generates. */
export interface SizeNeeds {
  size: WorldSize
  players: Record<Role, { need: number; have: number; generated: number }>
  coaches: { need: number; have: number; generated: number }
  clubs: { area: number; need: number; have: number; generated: number }[]
}

/** WM-249…WM-252: what `size` asks of the almanac `pack`. */
export function sizeNeeds(pack: RuntimePack, size: WorldSize): SizeNeeds {
  const need = playersNeeded(size), coachNeed = coachesNeeded(size), clubNeed = clubsNeeded(size), areas = areaClubLists(pack)
  const players = Object.fromEntries(ROLES.map((r) => {
    const have = pack.players.filter((p) => p.role === r && drawable(p)).length
    return [r, { need: need[r], have, generated: Math.max(0, need[r] - have) }]
  })) as SizeNeeds['players']
  const haveCoaches = pack.coaches?.length ?? 0
  return {
    size, players,
    coaches: { need: coachNeed, have: haveCoaches, generated: Math.max(0, coachNeed - haveCoaches) },
    clubs: size.areas.map((area) => ({ area, need: clubNeed, have: areas[area].length, generated: Math.max(0, clubNeed - areas[area].length) })),
  }
}

/** WM-248: each size of sizesOf(pack) with its default areas, and what it asks of the almanac. */
export const sizeChoices = (pack: RuntimePack): SizeNeeds[] =>
  sizesOf(pack).map((s) => sizeNeeds(pack, { areas: defaultAreas(pack, s.leagues), secunda: s.secunda }))

/** Whether an almanac fills a size alone: the game generates none of its players and none of its clubs (WM-248). */
export const fillsAlone = (n: SizeNeeds): boolean =>
  ROLES.every((r) => n.players[r].generated === 0) && n.clubs.every((c) => c.generated === 0)

/**
 * WM-248: New Career's default size, the largest of WORLD_SIZES the almanac fills alone, the sizes ranked by the players they
 * need; with none, the smallest. Coaches do not count: the game generates those an almanac lacks at any size.
 */
export function defaultSize(pack: RuntimePack): WorldSize {
  const total = (n: SizeNeeds) => ROLES.reduce((s, r) => s + n.players[r].need, 0)
  const choices = sizeChoices(pack)
  const filled = choices.filter(fillsAlone).sort((a, b) => total(b) - total(a))
  return (filled[0] ?? [...choices].sort((a, b) => total(a) - total(b))[0]).size
}

/** What generateWorld adds: the runtime pack and clubs.json the career reads, and the ids of what it generated. */
export interface GeneratedWorld {
  pack: RuntimePack
  clubs: AlmanacClubs
  generated: { people: number[]; fictionalClubs: number[] }
  /** What the generator added to the almanac, which a save carries so the career reopens on the same world (the codec). */
  added: GeneratedPart
}

/** the players, coaches and clubs a world's generation added to its almanac, from the seed `seed` (WM-250…WM-252). */
export interface GeneratedPart {
  seed: string
  people: RuntimePerson[]; players: RuntimePlayer[]; coaches: RuntimeCoach[]
  clubs: RuntimeClub[]; fictionalClubs: RuntimeFictionalClub[]
  legends: Record<string, number[]>
}

const typeOf = (v: unknown): string => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v)

/**
 * A check of whether a record is shaped as the records `like`: each of its fields is a field some of them hold, of the same type,
 * and it holds every field all of them hold but those of `omits`.
 */
function shapeOf(like: readonly object[], omits: readonly string[] = []): (x: unknown) => boolean {
  const types = new Map<string, Set<string>>(), counts = new Map<string, number>()
  for (const r of like) for (const [k, v] of Object.entries(r)) {
    if (!types.has(k)) types.set(k, new Set())
    types.get(k)!.add(typeOf(v))
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  const required = [...counts].filter(([k, n]) => n === like.length && !omits.includes(k)).map(([k]) => k)
  return (x) => {
    if (typeOf(x) !== 'object' || !like.length) return false
    const o = x as Record<string, unknown>
    return Object.entries(o).every(([k, v]) => types.get(k)?.has(typeOf(v)) === true) && required.every((k) => k in o)
  }
}

/**
 * Runtime-design §13.6: what is wrong with a generated part read from a save, before the worker adds it to `almanac`, or
 * null. Each record is shaped as the official almanac's records of its kind; the ids are new, each once and above the almanac's;
 * every reference stays inside the part; a player's role is a role and his ratings are the pack's bytes, 0–255; a DNA code is three
 * capitals no other person holds.
 */
export function generatedPartProblem(part: GeneratedPart, almanac: RuntimePack, official: RuntimePack): string | null {
  const kinds = [
    ['people', official.people], ['players', official.players], ['coaches', official.coaches ?? []], ['clubs', official.clubs],
    ['fictionalClubs', official.fictionalClubs],
  ] as const
  for (const [k, like] of kinds) {
    // a generated player has no prose of his own (WM-250), and a generated club no real kit, as its palette's colours dress it 
    // the real career belongs to the real coach (WM-252): a generated coach carries no spells and no honours
    const shaped = shapeOf(like, k === 'players' ? ['playingStyle', 'career'] : k === 'coaches' ? ['spells', 'honours'] : k === 'fictionalClubs' ? ['kit', 'homeKit', 'awayKit'] : [])
    let xs = part[k] as readonly unknown[]
    if (k === 'fictionalClubs' && almanac.areas !== undefined) {
      const n = areaCount(almanac)
      const bad = xs.findIndex((x) => {
        if (typeOf(x) !== 'object') return false   // the shape check refuses it
        const area = (x as Record<string, unknown>).area
        return !Number.isInteger(area) || (area as number) < 0 || (area as number) >= n
      })
      if (bad >= 0) return `fictional club ${(xs[bad] as { id: number }).id}'s area`
      xs = xs.map((x) => {
        if (typeOf(x) !== 'object') return x
        const { area: _area, ...rest } = x as Record<string, unknown>
        return rest
      })
    }
    const i = xs.findIndex((x) => !shaped(x) || (k === 'fictionalClubs' && typeOf(x) === 'object' && 'playable' in (x as object)))
    if (i >= 0) return `${k}[${i}] is not shaped as the almanac's ${k}`
  }
  const top = (xs: readonly { id: number }[]) => xs.reduce((m, x) => Math.max(m, x.id), 0)
  const personTop = Math.max(top(almanac.people), top(almanac.players), top(almanac.coaches ?? []), top(almanac.referees ?? []))
  const fresh = (xs: readonly { id: number }[], above: number, what: string): string | null => {
    const seen = new Set<number>()
    for (const x of xs) {
      if (!Number.isSafeInteger(x.id) || x.id <= above || seen.has(x.id)) return `${what} ${x.id} is not a new id`
      seen.add(x.id)
    }
    return null
  }
  const ids = fresh(part.people, personTop, 'person') ?? fresh(part.coaches, personTop, 'coach') ?? fresh(part.clubs, top(almanac.clubs), 'club')
    ?? fresh(part.fictionalClubs, top(almanac.fictionalClubs), 'fictional club')
  if (ids) return ids
  const people = new Set(part.people.map((p) => p.id)), reals = new Set(part.clubs.map((c) => c.id))
  const codes = new Set(almanac.people.map((p) => p.dnaCode))
  for (const p of part.people) {
    if (!DNA_CODE_PATTERN.test(p.dnaCode) || codes.has(p.dnaCode)) return `person ${p.id}'s DNA code ${p.dnaCode}`
    codes.add(p.dnaCode)
  }
  for (const p of part.players) {
    if (p.id !== p.person || !people.has(p.person)) return `player ${p.id} is no generated person`
    if (!(ROLES as readonly string[]).includes(p.role)) return `player ${p.id}'s role ${p.role}`
    if (p.club !== 0 && !reals.has(p.club)) return `player ${p.id}'s club ${p.club}`
    const off = RATING_FIELDS.find((f) => !(Number.isInteger(p[f]) && p[f] >= 0 && p[f] <= 255))
    if (off) return `player ${p.id}'s ${off}`
  }
  for (const c of part.coaches) if (!people.has(c.person)) return `coach ${c.id} is no generated person`
  for (const c of part.fictionalClubs) {
    if (!c.originals.length || !c.originals.every((r) => reals.has(r))) return `fictional club ${c.id}'s originals`
    if (!Number.isSafeInteger(c.heritage) || c.heritage < 0) return `fictional club ${c.id}'s heritage`
  }
  for (const [p, cs] of Object.entries(part.legends)) {
    if (!people.has(Number(p)) || !cs.every((c) => reals.has(c))) return `legends of ${p}`
  }
  return null
}

/**
 * The almanac with a generation's part added, its counts updated, and clubs.json with the generated players' clubs: the pack and
 * clubs.json generateWorld returned, rebuilt from the part a save carries.
 */
export function withGenerated(almanac: RuntimePack, almanacClubs: AlmanacClubs, part: GeneratedPart): { pack: RuntimePack; clubs: AlmanacClubs } {
  if (!part.people.length && !part.fictionalClubs.length) return { pack: almanac, clubs: almanacClubs }
  const pack: RuntimePack = {
    ...almanac,
    clubs: [...almanac.clubs, ...part.clubs],
    fictionalClubs: [...almanac.fictionalClubs, ...part.fictionalClubs],
    people: [...almanac.people, ...part.people],
    players: [...almanac.players, ...part.players],
    coaches: [...(almanac.coaches ?? []), ...part.coaches],
  }
  pack.counts = {
    ...almanac.counts, clubs: pack.clubs.length, fictionalClubs: pack.fictionalClubs.length, people: pack.people.length, players: pack.players.length,
    coaches: pack.coaches.length,
  }
  return { pack, clubs: { ...almanacClubs, legends: { ...almanacClubs.legends, ...part.legends } } }
}

/** A uniform pick of `xs`. */
const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng.next() * xs.length)]

/** `n` of `xs` uniformly without replacement, in draw order; throws pack-too-small when `xs` holds fewer. */
function drawWithout<T>(rng: Rng, xs: readonly T[], n: number, what: string): T[] {
  if (xs.length < n) throw new Error(`pack-too-small: the official almanac has ${xs.length} ${what}, ${n} needed`)
  const left = [...xs]
  return Array.from({ length: n }, () => left.splice(Math.floor(rng.next() * left.length), 1)[0])
}

/** Each fictional club's ex-players in a clubs.json: the players it lists at one of the club's originals, counted once (WM-144). */
function exPlayerCounts(pack: RuntimePack, clubs: AlmanacClubs): Map<number, number> {
  const fictionalOf = new Map<number, number>()
  for (const f of pack.fictionalClubs) for (const o of f.originals) fictionalOf.set(o, f.id)
  const found = new Map<number, Set<string>>()
  for (const [player, reals] of Object.entries(clubs.legends)) {
    for (const real of reals) {
      const f = fictionalOf.get(real)
      if (f === undefined) continue
      if (!found.has(f)) found.set(f, new Set())
      found.get(f)!.add(player)
    }
  }
  return new Map([...found].map(([f, ps]) => [f, ps.size]))
}

/**
 * WM-250, WM-252: an invented name for a person of `nationality`, as the generator draws one: the first word of the first name of one
 * person of the official almanac of that nationality, and the last name of another; with no other of that nationality, any
 * other person of the official almanac.
 */
function inventName(rng: Rng, byNationality: ReadonlyMap<string, RuntimePerson[]>, everyone: readonly RuntimePerson[], nationality: string) {
  const own = byNationality.get(nationality) ?? []
  const first = own.length ? pick(rng, own) : pick(rng, everyone)
  const others = own.filter((p) => p.id !== first.id)
  const second = others.length ? pick(rng, others) : pick(rng, everyone.filter((p) => p.id !== first.id))
  const given = cloneFirstName(first.firstName || first.knownAs), family = second.lastName || second.knownAs
  return { given, family }
}

/**
 * WM-251: the official almanac's area whose clubs are the donors of `area`: `area` itself without own areas; with them the
 * official (country) area most of that own area's clubs fall in, ties to the lower area, 0 when the area has no club.
 */
function donorArea(almanac: RuntimePack, area: number): number {
  if (almanac.areas === undefined) return area
  const counts = Array.from({ length: WM124.leagues }, () => 0)
  for (const club of areaClubLists(almanac)[area] ?? []) counts[areaOf(club.country)]++
  return counts.reduce((best, n, a) => (n > counts[best] ? a : best), 0)
}

/**
 * WM-250…WM-252: the runtime pack and clubs.json of a career that plays `size` with the almanac `almanac` (and its clubs.json),
 * the players, coaches and clubs it lacks generated from `official`, the official almanac's runtime pack (and its clubs.json),
 * from stream(seed, 'generate', …). With nothing to generate it returns the almanac as it is. Ids continue after the almanac's:
 * people, players and coaches share one id, a person's; each generated club has a fictional id and one original of its own.
 */
export function generateWorld(opts: { almanac: RuntimePack; almanacClubs: AlmanacClubs; official: RuntimePack; officialClubs: AlmanacClubs; size?: WorldSize; seed: string }): GeneratedWorld {
  const { almanac, official, seed } = opts, size = opts.size ?? FULL_WORLD
  const needs = sizeNeeds(almanac, size)
  const maxId = (xs: readonly { id: number }[]) => xs.reduce((m, x) => Math.max(m, x.id), 0)
  let nextPerson = Math.max(maxId(almanac.people), maxId(almanac.players), maxId(almanac.coaches ?? []), maxId(almanac.referees ?? [])) + 1
  let nextFictional = maxId(almanac.fictionalClubs) + 1, nextReal = maxId(almanac.clubs) + 1
  const people: RuntimePerson[] = [], players: RuntimePlayer[] = [], coaches: RuntimeCoach[] = []
  const realClubs: RuntimeClub[] = [], fictionalClubs: RuntimeFictionalClub[] = []
  const legends: Record<string, number[]> = {}

  // WM-250, WM-252: names and DNA codes, free among the almanac's
  const officialPeople = [...official.people].sort((a, b) => a.id - b.id)
  const byNationality = new Map<string, RuntimePerson[]>()
  for (const p of officialPeople) byNationality.set(p.nationality, [...(byNationality.get(p.nationality) ?? []), p])
  const codes = new Set(almanac.people.map((p) => p.dnaCode))
  const officialPerson = new Map(officialPeople.map((p) => [p.id, p]))
  const names = stream(seed, 'generate', 'names'), known = new Set(almanac.people.map((p) => p.knownAs))
  const newPerson = (donor: RuntimePerson): RuntimePerson => {
    // a known name no other person holds, in up to 20 draws; past them the last one drawn
    let { given, family } = inventName(names, byNationality, officialPeople, donor.nationality)
    for (let i = 0; i < 20 && known.has(`${given} ${family}`); i++) ({ given, family } = inventName(names, byNationality, officialPeople, donor.nationality))
    known.add(`${given} ${family}`)
    const words = family.split(/\s+/)
    const dnaCode = freeCode(words[words.length - 1], codes) ?? freeCode(given, codes)!
    codes.add(dnaCode)
    return {
      id: nextPerson++, knownAs: `${given} ${family}`, dnaCode, firstName: given, lastName: family, nationality: donor.nationality, birthYear: donor.birthYear,
      ...(donor.heightCm !== undefined ? { heightCm: donor.heightCm } : {}),
    }
  }

  // WM-250: each role's missing players copy official players of that role, drawn without replacement
  for (const role of ROLES) {
    const n = needs.players[role].generated
    if (n === 0) continue
    const donors = drawWithout(stream(seed, 'generate', 'players', role), [...official.players].filter((p) => p.role === role && drawable(p)).sort((a, b) => a.id - b.id), n, `${role} players`)
    for (const d of donors) {
      const person = newPerson(officialPerson.get(d.person)!)
      const { playingStyle: _s, career: _c, palmares: _p, noHonours: _h, ...profile } = d
      people.push(person)
      players.push({ ...profile, id: person.id, person: person.id, club: 0, palmares: [], noHonours: true } as RuntimePlayer)
    }
  }

  // WM-252: the missing coaches copy official coaches, drawn without replacement
  if (needs.coaches.generated > 0) {
    const donors = drawWithout(stream(seed, 'generate', 'coaches'), [...(official.coaches ?? [])].sort((a, b) => a.id - b.id), needs.coaches.generated, 'coaches')
    for (const d of donors) {
      const person = newPerson(officialPerson.get(d.person)!)
      const { heightCm: _h, ...coachPerson } = person
      people.push(coachPerson)
      // the real career belongs to the real coach (WM-252)
      const { spells: _s, honours: _honours, ...profile } = d
      coaches.push({ ...profile, id: person.id, person: person.id })
    }
  }

  // WM-251: each area's missing clubs take the heritage and country of official clubs of its donor area, drawn by WM-125's weights
  const { areas: _officialAreas, ...officialByCountry } = official
  const officialAreas = areaClubLists(officialByCountry), exCounts = exPlayerCounts(official, opts.officialClubs)
  const clubNames = new Set(almanac.fictionalClubs.map((c) => c.name)), shortNames = new Set(almanac.fictionalClubs.map((c) => c.shortName))
  const generatedPlayers = players.map((p) => p.id)
  for (const { area, generated } of needs.clubs) {
    if (generated === 0) continue
    const rng = stream(seed, 'generate', 'clubs', area)
    const officialArea = donorArea(almanac, area), pool = officialAreas[officialArea] ?? []
    if (pool.length < generated) throw new Error(`pack-too-small: the official almanac has ${pool.length} clubs in area ${officialArea}, ${generated} needed`)
    for (const donor of drawClubs(rng, pool, generated)) {
      const id = nextFictional++, real = nextReal++
      const { name, place } = inventCloneName(`${seed}:generated-club:${id}`, clubNames)
      clubNames.add(name)
      const shortName = freeCode(place, shortNames)!
      shortNames.add(shortName)
      const primary = pick(rng, COLOURS), secondary = pick(rng, COLOURS.filter((c) => c !== primary))
      fictionalClubs.push({
        id, name, shortName, latinCity: place, country: donor.country, primaryColour: primary, secondaryColour: secondary,
        crestPartition: pick(rng, CREST_PARTITIONS), crestCharge: pick(rng, CREST_CHARGES), originals: [real], heritage: donor.heritage,
        ...(almanac.areas !== undefined ? { area } : {}),
      })
      realClubs.push({ id: real, name, longName: name, shortName, country: donor.country })
      // WM-251: as many ex-players as the donor has, of the generated players, drawn without replacement
      const k = Math.min(exCounts.get(donor.id) ?? 0, generatedPlayers.length)
      for (const p of drawWithout(stream(seed, 'generate', 'ex-players', id), generatedPlayers, k, 'generated players')) {
        ;(legends[String(p)] ??= []).push(real)
      }
    }
  }
  // a generated player's club is the first generated club he played for (WM-251), else none
  for (const p of players) p.club = legends[String(p.id)]?.[0] ?? 0

  const added: GeneratedPart = { seed, people, players, coaches, clubs: realClubs, fictionalClubs, legends }
  return {
    ...withGenerated(almanac, opts.almanacClubs, added),
    generated: { people: people.map((p) => p.id), fictionalClubs: fictionalClubs.map((c) => c.id) },
    added,
  }
}
