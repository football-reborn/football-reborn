// The content pack shape this contract accepts (schemaVersion 13, written by the editor's
// `make pack`) and the runtime pack it emits. v10: each real person once, in `people`, and each
// player a profile pointing at its person. v11: a real club may carry `founded` and `foundedSource`, and
// `trophies` holds each team's title once, with its winners; the runtime pack reads neither. v12: a person's
// `appearance` drops the free `hair` text and may carry the look of LOOK_CHOICES with its source; the runtime pack does not
// read it yet. v13: a person and a club may carry `sources`, a list of `type` (SOURCE_TYPES), `reference` and an optional
// `note`, in place of a person's `provenance` and a club's `wikidataQid`; the runtime pack does not read them. v14: `coaches`,
// a coach profile of a person (`person`, `stars` on the legends' grid, `starsReason`, `spells`, `sources`), with `counts.coaches`, and
// a trophy's managers in `coaches`; `people` holds every person, one only a coach holds included, and a person needs a height only
// when a player profile references it. Runtime v5 carries each coach's `id`, `person` and `stars`, and a person's `heightCm` only
// when it has one. Runtime v6 adds each coach's `develop` and `motivate`, derived from the pack's trophies and the Almanac
// (WM-226), and the career counts behind them in `career`; the content pack is unchanged. At the same versions: a coach may
// store `formation`, one of COACH_FORMATIONS, with `formationSource` (the page that states it, or `editor`) and `formationQuote`
// (the page's sentence); the runtime coach carries `formation` alone, and only when one is stored. An older reader ignores the
// three and draws the coach's formation (WM-227), which is the rule's fallback. At the same versions: the runtime coach
// carries `careerYear`, the median start year of his spells' seasons, when he has a dated spell; WM-227 draws by its era. At the same
// versions: a coach may store `otherFormations`, rows { formation, source, quote } held to the formation's rule; the runtime coach
// carries their formations as `otherFormations`, and an older reader ignores them. At the same versions: a coach may store
// `characteristics`, rows { kind, level, source, quote }; the runtime coach carries `style`, `discipline` and `reading` (WM-234).
// v15 (DEC-85): `referees`, a referee profile of a person (`person`, `pages`), with `counts.referees`; `people` holds the persons
// only a referee holds too. Runtime v7 carries each referee's `id` and `person`; the engine draws referee clones from them (WM-236).
// At the same versions: a runtime fictional club carries `kit`, the colours of its first original's home kit (`homeKitColours`);
// an older reader ignores it and colours the crest from the palette.
// At the same versions: a runtime fictional club carries `homeKit` and `awayKit`, the kits of that same original without their
// sources, and a runtime person `look`, the choices of LOOK_CHOICES his appearance holds; the followed match draws both, and an older
// reader ignores them.
// At the same versions: a runtime coach carries `spells`, his real career, and `honours`, the competitions he won with their seasons,
// when the pack holds them; the Almanac's page of a coach reads both, and an older reader ignores them.

import type { CoachCareer } from './coach-attributes.ts'

export const SCHEMA_VERSION = 15
/** The earliest founding year a club may carry; the latest is the year the pack was generated. */
export const MIN_FOUNDED = 1800
export const RUNTIME_VERSION = 7
export const LEAGUE_SIZE = 20
/** WM-18's 25 formations (DEC-86) in the engine's order (`FORMATION_IDS`), the formations a coach may store. PCK-090 pins
 * them to the engine's. */
/** a coach's stored characteristics, the five sliders of WM-53 then discipline and game reading (WM-234), and his
 * developing and motivating, whose row's level (−2…+2) stands for WM-226's z; WM-300 appends mentality, a slider 1–5 of
 * Open Football Almanac 1.1. */
export const COACH_CHARACTERISTICS = ['tempo', 'width', 'pressing', 'lineHeight', 'passingStyle', 'discipline', 'reading', 'developing', 'motivating', 'mentality'] as const
export const COACH_FORMATIONS = ['4-4-2', '4-3-3', '4-2-3-1', '4-1-2-1-2', '3-5-2', '5-3-2', '4-4-1-1', '4-1-4-1', '4-5-1', '4-3-1-2', '4-3-2-1', '4-2-2-2', '4-6-0',
  '3-4-3', '3-4-2-1', '3-4-1-2', '3-3-1-3', '5-4-1', '2-3-5', '3-2-2-3', '2-3-2-3', '4-2-4', '1-3-3-3', '1-3-3-1-2', '1-2-5-2'] as const

// The look of a fictional club: names from these lists, drawn at New Career. The editor keeps its own copy
// (DEC-4); both are pinned by row PCK-030 of specs/contract.tsv.
export const COLOURS = [
  'white', 'black', 'grey', 'red', 'maroon', 'orange', 'yellow', 'green', 'sky', 'blue', 'navy', 'purple', 'pink', 'brown',
] as const
export const CREST_PARTITIONS = [
  'plain', 'per-pale', 'per-fess', 'per-bend', 'per-bend-sinister', 'per-saltire', 'per-chevron', 'quarterly', 'chief', 'bordure',
] as const
export const CREST_CHARGES = [
  'aquila', 'falco', 'corvus', 'noctua', 'cygnus', 'gallus', 'leo', 'lupa', 'ursus', 'taurus',
  'equus', 'cervus', 'aper', 'draco', 'serpens', 'delphinus', 'piscis', 'apis', 'stella', 'luna',
  'sol', 'fulmen', 'flamma', 'corona', 'gladius', 'hasta', 'ancora', 'clavis', 'rota', 'navis',
  'turris', 'porta', 'pons', 'mons', 'fons', 'arbor', 'quercus', 'lilium', 'rosa', 'spica',
] as const

// The 6 categories and their 10 sub-attributes each, every one shipped as an integer 0–255.
export const CATEGORY_GROUPS = {
  technical: ['ballControl', 'dribbling', 'finishing', 'longShots', 'shortPassing', 'longPassing', 'crossing', 'heading', 'tackling', 'sliding'],
  physical: ['pace', 'acceleration', 'agility', 'balance', 'strength', 'stamina', 'elevation', 'reactions', 'flexibility', 'robustness'],
  mental: ['composure', 'workRate', 'leadership', 'flair', 'determination', 'aggression', 'bravery', 'stability', 'concentration', 'thinkingSpeed'],
  tactical: ['positioning', 'marking', 'offTheBall', 'anticipation', 'vision', 'decisions', 'communication', 'gameReading', 'tacticalDiscipline', 'gameManagement'],
  goalkeeping: ['reflexes', 'shotStopping', 'handling', 'parrying', 'aerialCommand', 'oneOnOnes', 'gkPositioning', 'distribution', 'sweeping', 'penaltySaving'],
  intangibles: ['naturalFitness', 'professionalism', 'versatility', 'adaptability', 'injuryResistance', 'sportsmanship', 'roleLearning', 'consistency', 'ambition', 'bigGameTemperament'],
} as const satisfies Record<string, readonly string[]>

export type Category = keyof typeof CATEGORY_GROUPS
export type SubAttribute = (typeof CATEGORY_GROUPS)[Category][number]
export const CATEGORIES = Object.keys(CATEGORY_GROUPS) as Category[]
export const RATING_FIELDS: readonly (Category | SubAttribute)[] = [...CATEGORIES, ...Object.values(CATEGORY_GROUPS).flat()]

// how a person looks, from the open format's appearance block. The beard's colours are the hair's, and an absent beard colour means the hair's.
const HAIR_COLOURS = ['black', 'dark-brown', 'brown', 'blond', 'red', 'grey', 'white'] as const
export const LOOK_CHOICES = {
  hairStyle: ['crop', 'long', 'ponytail', 'curls', 'shaved', 'crest', 'bald'],
  hairColour: HAIR_COLOURS,
  beardStyle: ['none', 'stubble', 'moustache', 'goatee', 'full'],
  beardColour: HAIR_COLOURS,
  skinTone: ['very-light', 'light', 'medium', 'dark', 'very-dark'],
} as const satisfies Record<string, readonly string[]>
/** A look names its source: the Commons file page of the photo it was read from, a Wikipedia revision, or `editor`. */
export const LOOK_SOURCE_PATTERN = /^https:\/\/commons\.wikimedia\.org\/wiki\/File:\S+$/
/** a Wikipedia page at a revision, whose text describes the hair (a look with no photo, so no photo date). */
export const LOOK_PAGE_PATTERN = /^https:\/\/[a-z-]+\.wikipedia\.org\/w\/index\.php\?title=\S+&oldid=\d+$/
export const LOOK_PHOTO_DATE_PATTERN = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/

// A legend's code, as clones carry it in their names (DEC-25).
export const DNA_CODE_PATTERN = /^[A-Z]{3}$/

// The fields a person and a player must hold; a person's heightCm is checked under `appearance`.
export const PERSON_REQUIRED = ['knownAs', 'dnaCode', 'firstName', 'lastName', 'nationality', 'birthYear'] as const
export const PLAYER_REQUIRED = ['person', 'role', 'primeYear', 'club', 'mainPosition', 'footedness', 'statureScore'] as const

type Doc = Record<string, unknown>
export interface ContentPack {
  schemaVersion: number
  generatedAt: string
  generator: string
  counts: { competitions: number; clubs: number; fictionalClubs: number; people: number; players: number; coaches?: number; referees?: number; trophies?: number }
  competitions: Doc[]
  clubs: Doc[]
  fictionalClubs: Doc[]
  people: Doc[]
  players: Doc[]
  coaches?: Doc[]
  referees?: Doc[]
  trophies?: Doc[]
  /** the almanac's areas, present only when a main club names one. */
  areas?: { id: string; name: string }[]
}

export type ContractErrorCode =
  | 'not-json' | 'shape' | 'schema-version' | 'counts' | 'missing-field'
  | 'rating-range' | 'proficiency' | 'dangling-ref' | 'league' | 'fictional-club' | 'dna-code' | 'duplicate-qid' | 'almanac'
  | 'dangling-person' | 'shared-person' | 'founded' | 'trophy' | 'look' | 'source'
  | 'dangling-coach-person' | 'shared-coach-person' | 'coach-stars' | 'coach-formation' | 'coach-characteristics'
  | 'dangling-referee-person' | 'shared-referee-person' | 'kit' | 'area'
export interface ContractError { code: ContractErrorCode; message: string }

export interface RuntimeCompetition { id: number; name: string; country: string; tier: number; format: string }
export interface RuntimeClub { id: number; name: string; longName: string; shortName: string; country: string }
/** A club of 7863. World and save club ids are these ids; `heritage` counts the legends of its originals. */
export interface RuntimeFictionalClub {
  id: number
  name: string
  shortName: string
  latinCity: string
  country: string
  primaryColour: string
  secondaryColour: string
  crestPartition: string
  crestCharge: string
  originals: number[]
  heritage: number
  competition?: number
  /** the home kit of its first original that has one: the shirt and, on a striped, hooped or halved shirt, the second colour, as #rrggbb. */
  kit?: KitColours
  /** the home and away kits of that same original, as the followed match draws them; absent with `kit`, and the away kit when the original has none. */
  homeKit?: RuntimeKit
  awayKit?: RuntimeKit
  /** index into the pack's areas; absent when the almanac has none in use or the club names none. */
  area?: number
  /** false keeps the club out of every world; absent otherwise. */
  playable?: false
}
/** a real club's kit without its sources: colours as #rrggbb, the pattern plain, stripes, hoops, halves or sash. */
export interface RuntimeKit { shirt: string; pattern: string; patternColour?: string; trim: string; shorts: string; socks: string; description: string }
/** the look choices a person's appearance holds (LOOK_CHOICES), each absent when the pack has none. */
export const LOOK_KEYS = ['hairStyle', 'hairColour', 'beardStyle', 'beardColour', 'skinTone'] as const
export type RuntimeLook = Partial<Record<(typeof LOOK_KEYS)[number], string>>
/** a kit's colours as a crest takes them. */
export interface KitColours { shirt: string; second?: string }
/** A real person. A legend's DNA is its person: `DnaId` is the person id. */
export interface RuntimePerson {
  id: number
  knownAs: string
  dnaCode: string
  firstName: string
  lastName: string
  /** the full name his Wikipedia page gives; absent when the DB holds none. */
  fullName?: string
  nationality: string
  birthYear: number
  /** Present on every person a player profile references; a person who is only a coach may have none. */
  heightCm?: number
  /** his look, the choices his appearance holds; absent when it holds none. */
  look?: RuntimeLook
}
/** a spell of a coach's real career: one of `club` (a pack club's id), `nation` (a country code) and `teamName`; its years where the bank holds them. */
export interface RuntimeSpell { club?: number; nation?: string; teamName?: string; from?: number; to?: number; caretaker?: true }
/** a competition a coach won and the seasons he won it in. */
export interface RuntimeCoachHonour { competition: string; seasons: string[] }
/** A coach profile of a person: the engine draws coach clones from these from step 8 on. */
export interface RuntimeCoach {
  id: number
  person: number
  /** 0.5 to 7.0 in half-steps, the legends' grid. */
  stars: number
  /** Developing, a z over the pack's coaches clamped to −2…+2 (WM-226); 0 without data or without the Almanac. */
  develop: number
  /** Motivating, a z over the pack's coaches clamped to −2…+2 (WM-226); 0 without data. */
  motivate: number
  /** The counts of the real career the two attributes read. */
  career: CoachCareer
  /** The formation the content pack stores for him, one of COACH_FORMATIONS; absent, the engine draws one (WM-227). */
  formation?: string
  /** the other formations the content pack stores for him, each one of COACH_FORMATIONS; the engine draws the rest (WM-227). */
  otherFormations?: string[]
  /** The year his career centres on, the median start year of his spells' seasons (WM-227); absent with no dated spell. */
  careerYear?: number
  /** WM-53, WM-300: WM-53's six sliders (tempo, width, pressing, line height, passing style, mentality), each 1–5. */
  style?: [number, number, number, number, number, number]
  /** WM-234: his discipline, 0–255. */
  discipline?: number
  /** WM-234: his game reading, 0–255. buildRuntimePack writes the three for every coach; a reader without them plays them neutral. */
  reading?: number
  /** his real career, the content pack's spells in its order; absent when he has none. */
  spells?: RuntimeSpell[]
  /** the competitions he won and the seasons he won them in, in the order first won; absent when no trophy names him. */
  honours?: RuntimeCoachHonour[]
}
/** A referee profile of a person (DEC-85): the engine draws referee clones from these (WM-236). */
export interface RuntimeReferee {
  id: number
  person: number
}
/** A person's player profile: the role, the positions and the 60 ratings a clone grows from. */
export type RuntimePlayer = {
  id: number
  person: number
  role: string
  primeYear: number
  club: number
  mainPosition: string
  otherPositions: { slot: string; proficiency: number }[]
  footedness: string
  statureScore: number
  playingStyle?: string
  career?: string
  palmares: { competition: string; count: number }[]
  noHonours?: boolean
  /** The end year of the legend's last season played, or the Almanac's year while it still plays (WM-189); absent when unknown. */
  careerEnd?: number
  /** Present when the legend still plays (WM-189). */
  playing?: true
} & Record<Category | SubAttribute, number>

export interface RuntimePack {
  runtimeVersion: typeof RUNTIME_VERSION
  sourceSchemaVersion: typeof SCHEMA_VERSION
  sourceGeneratedAt: string
  counts: { competitions: number; clubs: number; fictionalClubs: number; people: number; players: number; coaches: number; referees?: number }
  competitions: RuntimeCompetition[]
  clubs: RuntimeClub[]
  fictionalClubs: RuntimeFictionalClub[]
  people: RuntimePerson[]
  players: RuntimePlayer[]
  coaches: RuntimeCoach[]
  /** absent in a pack built before runtime v7, which then has no referee. */
  referees?: RuntimeReferee[]
  /** the almanac's area names in its order; absent when the almanac has none in use. */
  areas?: string[]
}
