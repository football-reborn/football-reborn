// the reader of an Open Football Almanac's built file (`build/almanac.json`, format 1.x) into the content pack this package
// validates and the Almanac the runtime pack reads. The built file holds what an almanac's author wrote; the pack holds what the
// game needs, so the reader fills each gap with a rule written here, the same file always giving the same pack:
// - ids: every person, club and fictional club takes an integer, 1 upwards, in code point order of its string id; a player, a
// coach and a referee take their person's. The ids hold for one commit of the almanac, which a save names.
// - the game's own values come from its key, `extensions.footballReborn` (docs/almanac-extensions.md): a club's
// `cloneName` and `cloneShortName` and a person's `dnaCode`, read from the built file's kept members or a file's own key. A
// value that is malformed, or held by an earlier club or person in id order, is set aside and listed in the load report;
// - a person's first and last name are `name.given` and `name.family`, else the known name's first word and the rest, a one-word
// name standing for both; a person with no DNA code takes three free letters of the known name's last word;
// - a player's height left out is the median of the almanac's players of his role (180 cm with none), marked estimated;
// - a look names the source `editor`, a coach's formations and characteristics too, because the built file carries no source;
// - stature and a coach's stature become stars (WM-1); a category left out is the mean of its ten sub-attributes rounded to
// its half-star step and stored as the step's midpoint (format decision 5);
// - each club has a fictional counterpart: its clone name and short name, else a Latin place and epithet drawn from its id
// and a short name of the place's letters, each free in the almanac; its colours the nearest of the 14 names to its own or to its current home kit's, the second white (black on
// white) when it has one only (DEC-55), and with none, and for a crest left out, values drawn from its id;
// - the league of the 20-club fixture (DEC-27) holds the 20 clubs with the most players whose main club they are (WM-103);
// - the areas of a format 1.2 almanac are kept when a club that is some player's main club names one, and a club with
// `playable: false` stays out of the league;
// - the format's country codes that differ from the game's are mapped (Nigeria NGA → NGR and six more);
// - a list value of a newer minor version reads as the format's fallback for it (docs/format.md, Versioning).
// The pack passes validateContentPack when the almanac has 20 clubs or more; a smaller one fails `league` until the game
// generates the rest.
import type { AlmanacLegend, AlmanacNationalTeam, AlmanacSeason } from './almanac.ts'
import type { RuntimeAlmanac } from './runtime.ts'
import {
  CATEGORY_GROUPS, COACH_CHARACTERISTICS, COACH_FORMATIONS, COLOURS, CREST_CHARGES, CREST_PARTITIONS, LEAGUE_SIZE, LOOK_CHOICES, SCHEMA_VERSION,
  type Category, type ContentPack,
} from './schema.ts'
import { SOURCE_TYPES } from './sources.ts'
import { starMidpoint, toStars } from './stars.ts'

type Doc = Record<string, any>

/** The format's major version this reader reads; any 1.y passes. */
export const OPEN_ALMANAC_MAJOR = 1

/** The format's codes for countries the game spells otherwise (FIFA's against the game's older ones). */
export const OPEN_ALMANAC_COUNTRIES: Readonly<Record<string, string>> = {
  NGA: 'NGR', LVA: 'LAT', SVN: 'SLO', BHR: 'BRN', BFA: 'BUR', SLV: 'ESA', TRI: 'TTO',
}

/** The hex values of the 14 club colours as the game draws them (game/src/components/crest.ts, CLUB_COLOURS); an exporter writes a named
 * colour as its value here, so `nearestColour` reads it back as the same name. */
export const COLOUR_HEX: Readonly<Record<(typeof COLOURS)[number], string>> = {
  white: '#efe6d4', grey: '#a59c8c', black: '#1b1712', navy: '#2e3d7a', blue: '#3a72c8', sky: '#7fbcdc', purple: '#8054c0',
  red: '#dc3a2c', maroon: '#88282e', orange: '#ec7820', yellow: '#ecc42a', green: '#50b04a', pink: '#ec729c', brown: '#8e5a2e',
}

const ROLES: Readonly<Record<string, string>> = { goalkeeper: 'P', defender: 'D', midfielder: 'M', forward: 'F' }
const CENTRAL: Readonly<Record<string, string>> = { P: 'GK', D: 'CDF', M: 'CMF', F: 'CFW' }
const POSITIONS = ['GK', 'LDF', 'CDF', 'RDF', 'LDM', 'CDM', 'RDM', 'LMF', 'CMF', 'RMF', 'LAM', 'CAM', 'RAM', 'LFW', 'CFW', 'RFW']
const OTHER_POSITIONS = [...POSITIONS, 'LIB']
const FEET = ['right', 'left', 'both']
const PATTERNS = ['plain', 'stripes', 'hoops', 'halves']
const DEFAULT_HEIGHT = 180

/** The game's key under an almanac's `extensions` (docs/almanac-extensions.md): the reader reads this key and no other. */
export const GAME_EXTENSION = 'footballReborn'

/** The Latin place names of invented clone names, a stem and an ending, and their epithets. */
export const LATIN_PLACE_STEMS = ['Alb', 'Arv', 'Bel', 'Calv', 'Cerv', 'Dor', 'Fal', 'Galv', 'Lup', 'Marv', 'Nerv', 'Orv', 'Pal', 'Querc', 'Sab', 'Tarv',
  'Valv', 'Verb', 'Aur', 'Clar', 'Font', 'Lun', 'Sil', 'Sol', 'Ter', 'Vel', 'Vir', 'Cast'] as const
export const LATIN_PLACE_ENDINGS = ['ia', 'um', 'ona', 'entum', 'anum', 'ium', 'ina', 'acum', 'aria', 'etum'] as const
export const LATIN_EPITHETS = ['Leonum', 'Luporum', 'Aquilarum', 'Ursorum', 'Taurorum', 'Equorum', 'Cervorum', 'Draconum', 'Falconum', 'Corvorum',
  'Stellarum', 'Fontium', 'Montium', 'Turrium', 'Navium', 'Rosarum', 'Liliorum', 'Fulminum', 'Gladiorum', 'Coronarum', 'Portuum', 'Pontium', 'Silvarum',
  'Undarum', 'Ventorum', 'Apium', 'Cygnorum', 'Delphinorum'] as const

/** A value of the game's key the reader set aside, because it is malformed or an earlier club or person holds it; `used` took its place. */
export interface OpenAlmanacIssue {
  file: string
  field: 'dnaCode' | 'cloneName' | 'cloneShortName'
  value: unknown
  reason: 'malformed' | 'repeated'
  used: string | null
}

/**
 * What the reader returns: the content pack, the Almanac of each player by id, the integer each string id took, and the load
 * report of the game's values it set aside.
 */
export interface OpenAlmanacRead {
  pack: ContentPack
  almanac: RuntimeAlmanac
  ids: { people: ReadonlyMap<string, number>; clubs: ReadonlyMap<string, number> }
  report: OpenAlmanacIssue[]
}

const byCodePoint = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const isDoc = (v: unknown): v is Doc => typeof v === 'object' && v !== null && !Array.isArray(v)
const onList = (list: readonly string[], v: unknown): v is string => typeof v === 'string' && list.includes(v)
const country = (code: string) => OPEN_ALMANAC_COUNTRIES[code] ?? code
const yearOf = (date: unknown) => Number(String(date).slice(0, 4))
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length ? s[(s.length - 1) >> 1] : null
}

/** A uniform integer in [0, n) from a key: FNV-1a 32-bit. */
function draw(key: string, n: number): number {
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return h % n
}

/** A word's capital letters A–Z, its accents dropped. */
const lettersOf = (word: string) => word.normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase()

/**
 * A free three-letter code from a word: its first three letters, then its first letter with two later ones in order, then any
 * free code from a point its letters choose; null only when all 17,576 are taken.
 */
export function freeCode(word: string, taken: ReadonlySet<string>): string | null {
  const l = lettersOf(word)
  for (let j = 1; j < l.length; j++) {
    for (let k = j + 1; k < l.length; k++) {
      const code = l[0] + l[j] + l[k]
      if (!taken.has(code)) return code
    }
  }
  const start = draw(l || word, 26 ** 3)
  for (let i = 0; i < 26 ** 3; i++) {
    const n = (start + i) % 26 ** 3
    const code = String.fromCharCode(65 + Math.floor(n / 676), 65 + (Math.floor(n / 26) % 26), 65 + (n % 26))
    if (!taken.has(code)) return code
  }
  return null
}

/**
 * A clone name invented from a club's id: a Latin place and an epithet drawn from the id, drawn again while `taken` holds the
 * name, numbered after 200 draws. The same id always gives the same name among the same taken names. Returns the place too.
 */
export function inventCloneName(id: string, taken: ReadonlySet<string>): { name: string; place: string } {
  const at = (i: number) => {
    const key = `${id}:clone-name:${i}`
    const place = LATIN_PLACE_STEMS[draw(`${key}:stem`, LATIN_PLACE_STEMS.length)] + LATIN_PLACE_ENDINGS[draw(`${key}:ending`, LATIN_PLACE_ENDINGS.length)]
    return { name: `${place} ${LATIN_EPITHETS[draw(`${key}:epithet`, LATIN_EPITHETS.length)]}`, place }
  }
  for (let i = 0; i < 200; i++) if (!taken.has(at(i).name)) return at(i)
  const { name, place } = at(0)
  for (let n = 2; ; n++) if (!taken.has(`${name} ${n}`)) return { name: `${name} ${n}`, place }
}

/** The forms the game's values take (docs/almanac-extensions.md). */
const GAME_VALUE: Readonly<Record<OpenAlmanacIssue['field'], (v: unknown) => v is string>> = {
  dnaCode: (v): v is string => typeof v === 'string' && /^[A-Z]{3}$/.test(v),
  cloneName: (v): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= 120,
  cloneShortName: (v): v is string => typeof v === 'string' && /^[A-Z0-9]{2,4}$/.test(v),
}

/**
 * The values of one member of the game's key, by id, for the ids in order: the first holder of a value of the right form keeps
 * it, a later holder and a malformed value go to the report with `used` left for the caller to fill. Also the values kept.
 */
function gameValues(ids: readonly string[], valueOf: (id: string) => unknown, field: OpenAlmanacIssue['field'], folder: string, report: OpenAlmanacIssue[]) {
  const held = new Map<string, string>(), taken = new Set<string>(), issues = new Map<string, OpenAlmanacIssue>()
  for (const id of ids) {
    const value = valueOf(id)
    if (value === undefined) continue
    const reason = !GAME_VALUE[field](value) ? 'malformed' : taken.has(value) ? 'repeated' : null
    if (reason) {
      const issue: OpenAlmanacIssue = { file: `${folder}/${id}.json`, field, value, reason, used: null }
      issues.set(id, issue)
      report.push(issue)
    } else {
      held.set(id, value as string)
      taken.add(value as string)
    }
  }
  return { held, taken, issues }
}

/** The nearest of the 14 club colours to a `#rrggbb` value, by distance in RGB. */
export function nearestColour(hex: string): (typeof COLOURS)[number] {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const [r, g, b] = rgb(hex)
  let best: (typeof COLOURS)[number] = COLOURS[0], bestDistance = Infinity
  for (const name of COLOURS) {
    const [r2, g2, b2] = rgb(COLOUR_HEX[name])
    const d = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2
    if (d < bestDistance) { best = name; bestDistance = d }
  }
  return best
}

/** The kit era of `year`: the one whose years hold it, else the one that ends last (an open end last of all); null with none. */
function kitEraOf(kits: unknown, year: number): Doc | null {
  if (!Array.isArray(kits) || kits.length === 0) return null
  const eras = kits.filter(isDoc)
  const holds = eras.find((e) => (e.from ?? -Infinity) <= year && year <= (e.to ?? Infinity))
  if (holds) return holds
  return [...eras].sort((a, b) => (a.to ?? Infinity) - (b.to ?? Infinity) || (a.from ?? -Infinity) - (b.from ?? -Infinity)).at(-1) ?? null
}

/** A kit as the pack holds it: the trim the shirt's when left out, a pattern off the list plain (its fallback). */
function packKit(kit: unknown): Doc | undefined {
  if (!isDoc(kit)) return undefined
  const pattern = onList(PATTERNS, kit.pattern) ? kit.pattern : 'plain'
  return {
    shirt: kit.shirt, pattern, ...(pattern !== 'plain' && kit.patternColour ? { patternColour: kit.patternColour } : {}),
    trim: kit.trim ?? kit.shirt, shorts: kit.shorts, socks: kit.socks, description: kit.description ?? '', source: 'editor',
  }
}

/** The role of a position's line, wingers forwards; the file's role counts only when the position is off the list. */
function roleOfLine(position: string): string {
  if (position === 'GK') return 'P'
  if (position.endsWith('DF')) return 'D'
  if (position.endsWith('FW')) return 'F'
  return 'M'
}

/** A manifest's area name cleaned: white space and control characters become one space, bidi marks are removed, ends trimmed. */
const cleanAreaName = (name: string) => name.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\s\p{Cc}]+/gu, ' ').trim()

/** The manifest's areas when a club that is some player's main club, and not kept out, names one; else null. */
function areasInUse(manifest: Doc, clubs: [string, Doc][], mainClubs: ReadonlySet<unknown>): { id: string; name: string }[] | null {
  if (!Array.isArray(manifest.areas)) return null
  const areas = manifest.areas.map((a: unknown): { id: string; name: string } => {
    const entry = isDoc(a) ? a : {}
    return {
      id: typeof entry.id === 'string' ? entry.id : '',
      name: cleanAreaName(typeof entry.name === 'string' ? entry.name : ''),
    }
  })
  const ids = new Set(areas.map((a) => a.id))
  return clubs.some(([id, c]) => mainClubs.has(id) && c.playable !== false && typeof c.area === 'string' && ids.has(c.area)) ? areas : null
}

/** A person's first and last name: given and family, else the known name's first word and the rest. */
function namesOf(name: Doc): { firstName: string; lastName: string } {
  const words = String(name.known).trim().split(/\s+/)
  return { firstName: name.given ?? words[0], lastName: name.family ?? (words.length > 1 ? words.slice(1).join(' ') : words[0]) }
}

/** A sources list as the pack holds it, a type off the list `other` (its fallback). */
const sourcesOf = (rows: unknown) => (Array.isArray(rows) ? rows.map((r: Doc) => (onList(SOURCE_TYPES, r.type) ? r : { ...r, type: 'other' })) : undefined)

/** Each competition's count in a list of `{ competition }` honours and `{ name }` awards, in the order first won. */
function palmaresOf(honours: Doc[], awards: Doc[]): { competition: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const name of [...honours.map((h) => h.competition), ...awards.map((a) => a.name)]) counts.set(name, (counts.get(name) ?? 0) + 1)
  return [...counts].map(([competition, count]) => ({ competition, count }))
}

/** Reads a built file of format 1.x; throws on another major version or a file that is no built almanac. */
export function readOpenAlmanac(built: unknown): OpenAlmanacRead {
  if (!isDoc(built) || !isDoc(built.manifest) || !isDoc(built.people) || !isDoc(built.clubs)) throw new Error('not a built almanac: it needs a manifest, people and clubs')
  const version = String(built.formatVersion ?? built.manifest.formatVersion)
  if (!new RegExp(`^${OPEN_ALMANAC_MAJOR}\\.\\d+$`).test(version)) throw new Error(`format ${version}: this reader reads ${OPEN_ALMANAC_MAJOR}.x`)
  const year = Number(built.manifest.year)
  const report: OpenAlmanacIssue[] = []
  // The game's key: the built file keeps its members by kind, member and id; a file's own key is read when the build names no value.
  const ours: Doc = isDoc(built.extensions) && isDoc(built.extensions[GAME_EXTENSION]) ? built.extensions[GAME_EXTENSION] : {}
  const gameValue = (kind: 'people' | 'clubs', file: Doc, id: string, member: OpenAlmanacIssue['field']): unknown => {
    const byId = isDoc(ours[kind]) ? ours[kind][member] : undefined
    if (isDoc(byId) && Object.hasOwn(byId, id)) return byId[id]
    const own = isDoc(file.extensions) ? file.extensions[GAME_EXTENSION] : undefined
    return isDoc(own) ? own[member] : undefined
  }
  const peopleIn = Object.keys(built.people).sort(byCodePoint).map((id) => [id, built.people[id]] as [string, Doc])
  const clubsIn = Object.keys(built.clubs).sort(byCodePoint).map((id) => [id, built.clubs[id]] as [string, Doc])
  const nationsIn = isDoc(built.nations) ? Object.keys(built.nations).sort(byCodePoint).map((code) => [code, built.nations[code]] as [string, Doc]) : []
  const personId = new Map(peopleIn.map(([id], i) => [id, i + 1]))
  const clubId = new Map(clubsIn.map(([id], i) => [id, i + 1]))
  /** A team reference as the pack's spells and trophies hold it: a club's integer, or a nation's code. */
  const team = (ref: string): Doc => (clubId.has(ref) ? { club: clubId.get(ref) } : { nation: country(ref) })

  // Players' roles and main positions first: the heights and the league read them.
  const playerOf = new Map<string, { role: string; mainPosition: string }>()
  for (const [id, p] of peopleIn) {
    if (!isDoc(p.player)) continue
    const known = onList(POSITIONS, p.player.mainPosition) ? p.player.mainPosition : null
    const role = known ? roleOfLine(known) : ROLES[p.player.role] ?? 'M'
    playerOf.set(id, { role, mainPosition: known ?? CENTRAL[role] })
  }
  const heights = new Map<string, number[]>()
  for (const [id, p] of peopleIn) {
    const height = p.appearance?.height
    if (playerOf.has(id) && Number.isInteger(height)) heights.set(playerOf.get(id)!.role, [...(heights.get(playerOf.get(id)!.role) ?? []), height])
  }

  // People, with a DNA code for each: the codes the almanac gives are held first.
  const personFile = new Map(peopleIn)
  const dna = gameValues(peopleIn.map(([id]) => id), (id) => gameValue('people', personFile.get(id)!, id, 'dnaCode'), 'dnaCode', 'people', report)
  const codes = dna.taken
  const people = peopleIn.map(([id, p]): Doc => {
    let dnaCode: string | null = dna.held.get(id) ?? null
    if (!dnaCode) {
      dnaCode = freeCode(String(p.name.known).trim().split(/\s+/).at(-1) ?? '', codes)
      if (dnaCode) codes.add(dnaCode)
      if (dna.issues.has(id)) dna.issues.get(id)!.used = dnaCode
    }
    const a: Doc = isDoc(p.appearance) ? p.appearance : {}
    const look: Doc = {}
    for (const [field, values] of Object.entries(LOOK_CHOICES)) if (onList(values, a[field])) look[field] = a[field]
    if (look.beardColour && (!look.beardStyle || look.beardStyle === 'none')) delete look.beardColour
    const role = playerOf.get(id)?.role
    const height = Number.isInteger(a.height) ? a.height : role ? (median(heights.get(role) ?? []) ?? DEFAULT_HEIGHT) : undefined
    const appearance: Doc = {
      ...(height !== undefined ? { heightCm: height, heightEstimated: !Number.isInteger(a.height) } : {}),
      ...look, ...(Object.keys(look).length ? { lookSource: 'editor' } : {}),
    }
    return {
      id: personId.get(id), knownAs: p.name.known, dnaCode, ...namesOf(p.name), ...(p.name.full ? { fullName: p.name.full } : {}),
      ...(p.name.nickname ? { nickname: p.name.nickname } : {}), nationality: country(p.nationality), birthYear: yearOf(p.born),
      ...(Object.keys(appearance).length ? { appearance } : {}), ...(Array.isArray(p.sources) ? { sources: sourcesOf(p.sources) } : {}),
    }
  })

  const players = peopleIn.filter(([id]) => playerOf.has(id)).map(([id, p]): Doc => {
    const pl: Doc = p.player
    const ratings: Doc = {}
    for (const [category, subs] of Object.entries(CATEGORY_GROUPS) as [Category, readonly string[]][]) {
      const values = subs.map((s) => Number(pl.attributes[category][s]))
      for (const [i, s] of subs.entries()) ratings[s] = values[i]
      ratings[category] = Number.isInteger(pl.categories?.[category]) ? pl.categories[category] : starMidpoint(toStars(values.reduce((x, y) => x + y, 0) / values.length))
    }
    const honours: Doc[] = Array.isArray(pl.honours) ? pl.honours : [], awards: Doc[] = Array.isArray(pl.awards) ? pl.awards : []
    const palmares = palmaresOf(honours, awards)
    return {
      id: personId.get(id), person: personId.get(id), ...playerOf.get(id)!, primeYear: pl.primeYear, club: clubId.get(pl.mainClub),
      otherPositions: (Array.isArray(pl.otherPositions) ? pl.otherPositions : []).filter((o: Doc) => onList(OTHER_POSITIONS, o.position))
        .map((o: Doc) => ({ slot: o.position, proficiency: o.level })),
      footedness: onList(FEET, pl.foot) ? pl.foot : 'right', statureScore: toStars(pl.stature), ...ratings,
      ...(pl.playingStyle ? { playingStyle: pl.playingStyle } : {}), ...(pl.careerSummary ? { career: pl.careerSummary } : {}),
      palmares, ...(palmares.length ? {} : { noHonours: true }),
    }
  })

  const coaches = peopleIn.filter(([, p]) => isDoc(p.coach)).map(([id, p]): Doc => {
    const c: Doc = p.coach
    const formation = onList(COACH_FORMATIONS, c.formation) ? c.formation : null
    const others = (Array.isArray(c.otherFormations) ? c.otherFormations : []).filter((f: unknown) => onList(COACH_FORMATIONS, f) && f !== formation)
    const characteristics = COACH_CHARACTERISTICS.filter((kind) => Number.isInteger(c.characteristics?.[kind]))
      .map((kind) => ({ kind, level: c.characteristics[kind], source: 'editor' }))
    const spells = (Array.isArray(c.spells) ? c.spells : []).map((s: Doc) => ({
      ...(s.team ? team(s.team) : { teamName: s.teamName }), ...(s.from !== undefined ? { from: s.from } : {}), ...(s.to !== undefined ? { to: s.to } : {}),
      ...(s.caretaker ? { caretaker: true } : {}),
    }))
    return {
      id: personId.get(id), person: personId.get(id), stars: toStars(c.stature), spells,
      ...(formation ? { formation, formationSource: 'editor' } : {}),
      ...(others.length ? { otherFormations: others.map((f: string) => ({ formation: f, source: 'editor' })) } : {}),
      ...(characteristics.length ? { characteristics } : {}),
    }
  })

  const referees = peopleIn.filter(([, p]) => isDoc(p.referee)).map(([id]) => ({ id: personId.get(id), person: personId.get(id) }))

  // Trophies: each one a team's file lists, with the players and coaches whose honours point to it.
  const winners = new Map<string, { players: number[]; coaches: number[] }>()
  const keyOf = (teamRef: string, competition: string, season: string) => `${teamRef}\t${competition}\t${season}`
  for (const [id, p] of peopleIn) {
    for (const [kind, list] of [['players', p.player?.honours], ['coaches', p.coach?.honours]] as const) {
      for (const h of Array.isArray(list) ? list : []) {
        const key = keyOf(h.team, h.competition, h.season)
        const entry = winners.get(key) ?? { players: [], coaches: [] }
        entry[kind].push(personId.get(id)!)
        winners.set(key, entry)
      }
    }
  }
  const trophies: Doc[] = []
  for (const [ref, holder] of [...clubsIn, ...nationsIn]) {
    for (const t of Array.isArray(holder.trophies) ? holder.trophies : []) {
      const w = winners.get(keyOf(ref, t.competition, t.season))
      trophies.push({ id: trophies.length + 1, competition: t.competition, season: t.season, ...team(ref), players: w?.players ?? [], ...(w?.coaches.length ? { coaches: w.coaches } : {}) })
    }
  }

  // Clubs and their fictional counterparts; the league takes the 20 with the most players whose main club they are.
  const heritage = new Map<string, number>()
  for (const [, p] of peopleIn) if (isDoc(p.player)) heritage.set(p.player.mainClub, (heritage.get(p.player.mainClub) ?? 0) + 1)
  const areas = areasInUse(built.manifest, clubsIn, new Set(heritage.keys()))
  const league = new Set(clubsIn.filter(([, c]) => c.playable !== false).map(([id]) => id)
    .sort((a, b) => (heritage.get(b) ?? 0) - (heritage.get(a) ?? 0) || byCodePoint(a, b)).slice(0, LEAGUE_SIZE))
  const clubs: Doc[] = [], fictionalClubs: Doc[] = []
  const clubFile = new Map(clubsIn), clubIds = clubsIn.map(([id]) => id)
  const cloneNames = gameValues(clubIds, (id) => gameValue('clubs', clubFile.get(id)!, id, 'cloneName'), 'cloneName', 'clubs', report)
  const cloneShorts = gameValues(clubIds, (id) => gameValue('clubs', clubFile.get(id)!, id, 'cloneShortName'), 'cloneShortName', 'clubs', report)
  const names = cloneNames.taken, shortNames = cloneShorts.taken
  for (const [id, c] of clubsIn) {
    const era = kitEraOf(c.kits, year)
    const homeKit = packKit(era?.home), awayKit = packKit(era?.away)
    const shortName = c.shortName ?? freeCode(c.name, new Set()) ?? 'CLB'
    clubs.push({
      id: clubId.get(id), name: c.name, longName: c.fullName ?? c.name, shortName, country: country(c.country),
      ...(c.founded ? { founded: yearOf(c.founded) } : {}), ...(homeKit ? { homeKit } : {}), ...(awayKit ? { awayKit } : {}),
      ...(Array.isArray(c.sources) ? { sources: sourcesOf(c.sources) } : {}),
    })
    let name = cloneNames.held.get(id), place = name?.trim().split(/\s+/)[0] ?? ''
    if (name === undefined) {
      ({ name, place } = inventCloneName(id, names))
      names.add(name)
      if (cloneNames.issues.has(id)) cloneNames.issues.get(id)!.used = name
    }
    let fictionalShort: string | null = cloneShorts.held.get(id) ?? null
    if (!fictionalShort) {
      fictionalShort = freeCode(place, shortNames)
      if (fictionalShort) shortNames.add(fictionalShort)
      if (cloneShorts.issues.has(id)) cloneShorts.issues.get(id)!.used = fictionalShort
    }
    const kitSecond = homeKit && (homeKit.pattern !== 'plain' ? homeKit.patternColour : [homeKit.trim, homeKit.shorts].find((x) => x !== homeKit.shirt))
    const primaryHex: string | undefined = c.colours?.primary ?? homeKit?.shirt
    const primaryColour = primaryHex ? nearestColour(primaryHex) : COLOURS[draw(`${id}:colour`, COLOURS.length)]
    const secondHex: string | undefined = c.colours?.primary ? c.colours.secondary : kitSecond
    let secondaryColour = secondHex ? nearestColour(secondHex) : null
    if (!secondaryColour || secondaryColour === primaryColour) secondaryColour = primaryColour === 'white' ? 'black' : 'white'
    fictionalClubs.push({
      id: clubId.get(id), name, shortName: fictionalShort, latinCity: name, country: country(c.country), primaryColour, secondaryColour,
      crestPartition: onList(CREST_PARTITIONS, c.crest?.partition) ? c.crest.partition : CREST_PARTITIONS[draw(`${id}:partition`, CREST_PARTITIONS.length)],
      crestCharge: onList(CREST_CHARGES, c.crest?.charge) ? c.crest.charge : CREST_CHARGES[draw(`${id}:charge`, CREST_CHARGES.length)],
      originals: [clubId.get(id)], ...(league.has(id) ? { competition: 1 } : {}),
      ...(areas && c.area !== undefined ? { area: areas.findIndex((a) => a.id === c.area) } : {}),
      ...(c.playable === false ? { playable: false } : {}),
    })
  }
  const countryCount = new Map<string, number>()
  for (const [id, c] of clubsIn) if (league.has(id)) countryCount.set(country(c.country), (countryCount.get(country(c.country)) ?? 0) + 1)
  const leagueCountry = [...countryCount].sort((a, b) => b[1] - a[1] || byCodePoint(a[0], b[0]))[0]?.[0] ?? 'ITA'
  const competitions = [{ id: 1, name: 'Reborn League', country: leagueCountry, tier: 1, format: 'double-round-robin' }]

  const pack: ContentPack = {
    schemaVersion: SCHEMA_VERSION, generatedAt: `${year}-01-01T00:00:00.000Z`,
    generator: `open-football-almanac ${version} ${String(built.fingerprint ?? '')}`.trim(),
    counts: {
      competitions: competitions.length, clubs: clubs.length, fictionalClubs: fictionalClubs.length, people: people.length, players: players.length,
      coaches: coaches.length, referees: referees.length, trophies: trophies.length,
    },
    competitions, clubs, fictionalClubs, people, players, coaches, referees, trophies,
    ...(areas ? { areas } : {}),
  }

  // The Almanac: each player's career rows, national-team spells by year and individual awards.
  const legends = new Map<number, AlmanacLegend>()
  for (const [id, p] of peopleIn) {
    if (!isDoc(p.player)) continue
    const pl: Doc = p.player
    const seasons = (Array.isArray(pl.career) ? pl.career : []).map((r: Doc): AlmanacSeason => {
      const figures = Object.fromEntries((['apps', 'goals', 'conceded'] as const).filter((f) => Number.isInteger(r[f])).map((f) => [f, r[f]]))
      return {
        season: r.season, ...(r.club ? { club: clubId.get(r.club) } : { clubName: r.clubName }), ...figures,
        source: Object.keys(figures).length ? 'editor' : 'period', ...(r.comeback ? { comeback: true as const } : {}),
      }
    })
    const national = (Array.isArray(pl.nationalTeam) ? pl.nationalTeam : []).map((r: Doc): AlmanacNationalTeam => {
      const name = [r.team ? country(r.team) : r.teamName, r.squad].filter(Boolean).join(' ')
      const last = r.to ?? r.from
      return {
        team: name, from: r.from, ...(r.to !== undefined ? { to: r.to } : {}), ...(Number.isInteger(r.caps) ? { apps: r.caps } : {}),
        ...(Number.isInteger(r.goals) ? { goals: r.goals } : {}),
        years: Array.from({ length: Math.max(0, last - r.from + 1) }, (_, i) => ({ year: r.from + i, source: 'period' as const })),
      }
    })
    const awards = (Array.isArray(pl.awards) ? pl.awards : []).map((a: Doc) => ({ name: a.name, season: a.season, source: 'editor' as const }))
    legends.set(personId.get(id)!, { id: personId.get(id)!, seasons, stays: [], national, awards })
  }

  // The load report in the order of the files, then of the fields within a file.
  report.sort((a, b) => byCodePoint(a.file, b.file) || byCodePoint(a.field, b.field))
  return { pack, almanac: { today: year, legends }, ids: { people: personId, clubs: clubId }, report }
}
