// A deterministic runtime pack for engine unit tests. It is written as a schemaVersion 14 content
// pack and passed through validateContentPack() and buildRuntimePack(), so it cannot drift from the
// contract. Unit tests never read the official pack. Each legend is a person with one player profile;
// the person takes the player's id, or that id plus `personOffset` (CLN-021). It holds 60 coaches on people with no
// player profile (DEC-77: the fixture draws a coach clone for each AI club), each with one club spell of three seasons and
// trophies under him and before him, so their motivating spreads (WM-226); without an almanac every developing is 0. Every
// third coach stores a formation with its page and sentence, so the fixture holds coach clones that know a stored
// formation and clones that draw one (WM-227); every sixth stores also two other formations.
import {
  CATEGORY_GROUPS, COACH_FORMATIONS, buildRuntimePack, starMidpoint, validateContentPack,
  type ContentPack, type RuntimePack,
} from '@football-reborn/contract'
import type { DnaId } from '../src/ids.ts'
import type { PackIndex } from '../src/pack-index.ts'
import { stream, type Rng } from '../src/rng.ts'
import type { Role } from '../src/types.ts'

// Default size: the WM-12 pool, the WM-15 academy seed and ten seasons of WM-37 intakes, with margin.
const DEFAULT_PER_ROLE: Record<Role, number> = { P: 140, D: 360, M: 360, F: 260 }
const MAIN: Record<Role, string[]> = {
  P: ['GK'],
  D: ['CDF', 'CDF', 'CDF', 'CDF', 'LDF', 'RDF'],
  M: ['CMF', 'CMF', 'CDM', 'CAM', 'LMF', 'RMF'],
  F: ['CFW', 'CFW', 'CFW', 'LFW', 'RFW'],
}
const OTHER_SLOTS = ['LDF', 'CDF', 'RDF', 'LDM', 'CDM', 'RDM', 'LMF', 'CMF', 'RMF', 'LAM', 'CAM', 'RAM', 'LFW', 'CFW', 'RFW']

const FIRST_FICTIONAL_ID = 101
const COACHES = 60
const COACH_STARS = [4, 4.5, 5, 5.5, 6, 6.5]
const codeOf = (id: number) => [id / 676, id / 26, id].map((n) => String.fromCharCode(65 + Math.floor(n) % 26)).join('')

const cache = new Map<string, RuntimePack>()

// Half-step stars clamped to the ladder, stored as the rubric §2 midpoint.
const rated = (stars: number) => starMidpoint(Math.min(7, Math.max(0.5, Math.round(stars * 2) / 2)))

function ratingsFor(role: Role, stature: number, r: Rng): Record<string, number> {
  const out: Record<string, number> = {}
  const base: Record<string, number> = role === 'P'
    ? { technical: 1.5, physical: stature - 1, mental: stature - 0.5, tactical: stature - 1, goalkeeping: stature, intangibles: 5 }
    : { technical: stature - 0.5, physical: stature - 0.5, mental: stature - 0.5, tactical: stature - 0.5, goalkeeping: 1, intangibles: 5 }
  for (const [category, attrs] of Object.entries(CATEGORY_GROUPS)) {
    const spread = category === 'intangibles' ? 3 : 2
    const values = attrs.map((a) => (out[a] = rated(base[category] + 0.5 * r.int(-spread, spread))))
    out[category] = Math.round(values.reduce((s, v) => s + v, 0) / values.length)
  }
  return out
}

export function syntheticRuntimePack(opts: { perRole?: Partial<Record<Role, number>>; seed?: number; personOffset?: number; formations?: boolean; coaches?: number } = {}): RuntimePack {
  const perRole = { ...DEFAULT_PER_ROLE, ...opts.perRole }
  const seed = opts.seed ?? 1
  const personOffset = opts.personOffset ?? 0
  const formations = opts.formations !== false
  const coachCount = opts.coaches ?? COACHES
  const key = JSON.stringify([perRole, seed, personOffset, formations, coachCount])
  const hit = cache.get(key)
  if (hit) return hit

  const clubs = Array.from({ length: 21 }, (_, i) => ({
    id: i + 1, name: `Club ${i + 1}`, longName: `Club ${i + 1} FC`, shortName: `C${String(i + 1).padStart(2, '0')}`,
    country: 'ITA',
  }))
  // Ids of their own, so a test cannot pass by reading a real club's id as a league team's.
  const fictionalClubs = clubs.map((c, i) => ({
    id: FIRST_FICTIONAL_ID + i, name: `Fictum ${i + 1}`, shortName: `F${String(i + 1).padStart(2, '0')}`, latinCity: 'Fictum',
    latinCitySource: 'latinized', country: 'ITA', primaryColour: 'white', secondaryColour: 'black', crestPartition: 'plain',
    crestCharge: 'aquila', originals: [c.id], ...(i < 20 ? { competition: 1 } : {}),
  }))
  const people: Record<string, unknown>[] = []
  const players: Record<string, unknown>[] = []
  for (const role of ['P', 'D', 'M', 'F'] as const) {
    for (let k = 0; k < perRole[role]; k++) {
      const id = players.length + 1
      const r = stream(`synthetic-${seed}`, id)
      const stature = 4 + 0.5 * r.int(0, 6)
      const mainPosition = MAIN[role][r.int(0, MAIN[role].length - 1)]
      const u = r.next()
      const footedness = u < 0.85 ? 'right' : u < 0.95 ? 'left' : 'both'
      const others = role !== 'P' && r.next() < 0.3
        ? [{ id: `o${id}`, slot: OTHER_SLOTS.filter((s) => s !== mainPosition)[r.int(0, OTHER_SLOTS.length - 2)], proficiency: String(r.int(1, 4)) }]
        : []
      const birthYear = 1940 + r.int(0, 60)
      const person = id + personOffset
      people.push({
        id: person, knownAs: `Synthetic ${id}`, dnaCode: codeOf(id), firstName: 'Synthetic', lastName: `Legend${id}`, nationality: 'ITA',
        birthYear, appearance: { heightCm: 170 + r.int(0, 25) },
      })
      players.push({
        id, person, role, primeYear: birthYear + 26, club: 1 + (id % 21), mainPosition, otherPositions: others,
        footedness, statureScore: stature,
        ...ratingsFor(role, stature, r),
        playingStyle: 'Plays a synthetic game.', career: 'Exists for unit tests.', palmares: [], noHonours: true,
      })
    }
  }
  // Coach i on person 50000 + i, his DNA code counted down from ZZZ so that no legend's repeats it: a spell at club 1 + i % 21
  // over the seasons 1900 + 4i…1902 + 4i, i % 5 trophies in its first season (the first naming him) and 7i % 4 in the season
  // before it.
  const coaches: Record<string, unknown>[] = [], trophies: Record<string, unknown>[] = []
  for (let i = 1; i <= coachCount; i++) {
    const person = 50000 + i, club = 1 + (i % 21), from = 1900 + 4 * i
    people.push({ id: person, knownAs: `Coach ${i}`, dnaCode: codeOf(26 ** 3 - i), firstName: 'Synthetic', lastName: `Coach${i}`, nationality: 'ITA', birthYear: 1860 + 4 * i })
    const formation = formations && i % 3 === 0 ? COACH_FORMATIONS[(i / 3) % COACH_FORMATIONS.length] : null
    const others = formation && i % 6 === 0 ? [1, 2].map((k) => COACH_FORMATIONS[(i / 3 + k) % COACH_FORMATIONS.length]) : []
    coaches.push({
      ...(others.length ? { otherFormations: others.map((f) => ({ formation: f, source: `https://example.org/coach-${i}`, quote: `Coach ${i} also played a ${f}.` })) } : {}),
      id: i, person, stars: COACH_STARS[i % COACH_STARS.length], spells: [{ club, from, to: from + 3 }],
      ...(formation ? { formation, formationSource: `https://example.org/coach-${i}`, formationQuote: `Coach ${i} played a ${formation}.` } : {}),
    })
    const won = (n: number, season: number, under: boolean) => {
      for (let t = 0; t < n; t++) {
        trophies.push({
          id: trophies.length + 1, competition: `Synthetic Cup ${t}`, season: String(season), club, players: [],
          ...(under && t === 0 ? { coaches: [i] } : {}),
        })
      }
    }
    won(i % 5, from, true)
    won((7 * i) % 4, from - 1, false)
  }
  const content: ContentPack = {
    schemaVersion: 15, generatedAt: '2026-11-03T00:00:00.000Z', generator: 'synthetic',
    counts: { competitions: 1, clubs: clubs.length, fictionalClubs: fictionalClubs.length, people: people.length, players: players.length, coaches: coaches.length, trophies: trophies.length },
    competitions: [{ id: 1, name: 'Synthetic League', country: 'ITA', tier: 1, format: 'double-round-robin' }],
    clubs,
    fictionalClubs,
    people,
    players,
    coaches,
    trophies,
  }
  const errors = validateContentPack(content)
  if (errors.length) throw new Error(`synthetic pack breaks the contract: ${errors.slice(0, 3).map((e) => e.message).join('; ')}`)
  const pack = buildRuntimePack(content)
  cache.set(key, pack)
  return pack
}

/**
 * the coach a test's career gives the user, since createCareer requires one (WM-233): the pack coach of lowest id whose person
 * has no player profile, so the players' draws are those of the same seed without him; the coach clones' draws leave his DNA out.
 */
export function testCoach(pack: PackIndex): number {
  const coaches = [...pack.pack.coaches].sort((a, b) => a.id - b.id)
  return (coaches.find((c) => !pack.dnaById.has(c.person as DnaId)) ?? coaches[0]).id
}

/**
 * a test career's user options, testCoach's coach and `boardKeepsUser`, so that his board never sacks the user and a row about
 * the market, the news or a loan is not ended by a sacking. A row whose subject is the board, the sacking, the job offers, the career
 * without a club or their press takes `coach: testCoach(pack)` alone.
 */
export const testUser = (pack: PackIndex): { coach: number; boardKeepsUser: true } => ({ coach: testCoach(pack), boardKeepsUser: true })
