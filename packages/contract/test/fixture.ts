// A minimal content pack in the schemaVersion 14 shape: 21 real clubs, a fictional counterpart for each
// with ids of their own, 20 of them in the Italian test league, two people each with a fully rated
// player profile, and one trophy the first holds. The first person carries a look read from a photo
//; the second has none. Each person and each real club holds its Wikidata QID as a row of its sources. Two coach
// profiles: one on the first legend's person, one on a third person who is only a coach and has no height, and the
// trophy names the first as its manager. Each call returns a fresh copy to mutate.
import { RATING_FIELDS, type AlmanacLegend, type RuntimeAlmanac } from '../src/index.ts'

export type Json = Record<string, any>

export function contentPackFixture(): Json {
  const clubs = Array.from({ length: 21 }, (_, i) => ({
    id: i + 1, name: `Club ${i + 1}`, longName: `Club ${i + 1} Football Club`, shortName: `C${String(i + 1).padStart(2, '0')}`,
    country: 'ITA', sources: [{ type: 'wikidata', reference: `Q${1000 + i}` }],
  }))
  const fictionalClubs = clubs.map((c, i) => ({
    id: 101 + i, name: `Fictum ${i + 1}`, shortName: `F${String(i + 1).padStart(2, '0')}`, latinCity: 'Fictum', latinCitySource: 'latinized',
    country: 'ITA', primaryColour: 'white', secondaryColour: 'black', crestPartition: 'plain', crestCharge: 'aquila',
    originals: [c.id], ...(i < 20 ? { competition: 1 } : {}),
  }))
  const ratings = Object.fromEntries(RATING_FIELDS.map((f) => [f, 175]))
  const look = {
    hairStyle: 'crop', hairColour: 'dark-brown', beardStyle: 'stubble', skinTone: 'light',
    lookSource: 'https://commons.wikimedia.org/wiki/File:Legend_1_in_1994.jpg', lookPhotoDate: '1994-05-18',
  }
  const person = (id: number) => ({
    id, knownAs: `Legend ${id}`, dnaCode: `LG${String.fromCharCode(64 + id)}`, firstName: 'First', lastName: `Legend${id}`, nickname: 'Nick',
    nationality: 'ITA', birthYear: 1970, appearance: { heightCm: 180, heightEstimated: false, build: 'lean', ...(id === 1 ? look : {}) },
    sources: [{ type: 'wikidata', reference: `Q${id}` }],
  })
  const player = (id: number, club: number) => ({
    id, person: id, statureScore: 5, avg: 5, locked: true, ...ratings,
    footedness: 'right', role: 'M', club, primeYear: 1995, mainPosition: 'CMF', otherPositions: [],
    playingStyle: 'Plays between the lines.', career: 'Rises through the academy and captains the first team.',
    palmares: [], noHonours: true, confidence: 'high',
  })
  const coachOnly = {
    id: 3, knownAs: 'Coach 3', dnaCode: 'LGC', firstName: 'First', lastName: 'Coach', nationality: 'ITA', birthYear: 1940,
    sources: [{ type: 'wikidata', reference: 'Q3' }],
  }
  const coaches = [
    {
      id: 1, person: 1, stars: 5.5, starsReason: 'Wins the league twice with his first club.',
      spells: [{ club: 1, from: 2005, to: 2009 }, { nation: 'ITA', from: 2010, to: 2012, caretaker: true }],
      sources: [{ type: 'wikidata', reference: 'Q1' }, { type: 'wikipedia', reference: 'https://en.wikipedia.org/wiki/Legend_1' }],
    },
    {
      id: 2, person: 3, stars: 5, starsReason: 'Keeps a small club in the top flight for a decade.',
      spells: [{ teamName: 'Old Boys', from: 1975, to: 1985 }], sources: [{ type: 'wikidata', reference: 'Q3' }],
    },
  ]
  return {
    schemaVersion: 15, generatedAt: '2026-11-03T00:00:00.000Z', generator: 'fixture',
    counts: { competitions: 1, clubs: clubs.length, fictionalClubs: fictionalClubs.length, people: 3, players: 2, coaches: 2, referees: 1, trophies: 1 },
    competitions: [{ id: 1, name: 'Reborn League', country: 'ITA', tier: 1, format: 'double-round-robin' }],
    clubs,
    fictionalClubs,
    people: [person(1), person(2), coachOnly],
    players: [player(1, 1), player(2, 21)],
    coaches,
    // legend 2 refereed too, so his person holds a referee profile beside his player profile.
    referees: [{ id: 1, person: 2, pages: 20 }],
    trophies: [{ id: 1, competition: 'Serie A', season: '1994/95', club: 1, players: [1], coaches: [1] }],
  }
}

// Applies `<path>=<json>` assignments separated by `; ` (the `when` cells of specs/contract.tsv),
// where <path> is dot-separated object keys and array indexes.
export function applyAssignments(pack: Json, assignments: string): Json {
  for (const part of assignments.split('; ')) {
    const eq = part.indexOf('=')
    const keys = part.slice(0, eq).split('.')
    const target = keys.slice(0, -1).reduce((node, k) => node[k], pack)
    target[keys[keys.length - 1]] = JSON.parse(part.slice(eq + 1))
  }
  return pack
}

// Two hand-built packs and almanacs for WM-226 (PCK-083…PCK-085) on the fixture: `z`, seven coaches whose
// legend-seasons and trophies give known z values (coaches 1–6 one season each at clubs 2–7 with one legend there, young
// only under coach 6; U and B of 2 and 1 under coach 1, 0 and 1 under coach 2, 1 and 0 under coach 3 at a nation; coach 7
// with no spell), and `counting`, a first coach whose spells exercise each counting rule beside the fixture's second.
export function coachFixture(kind: 'z' | 'counting'): { pack: Json; almanac: RuntimeAlmanac } {
  const pack = contentPackFixture()
  const legend = (id: number, birthYear: number, seasons: [number, string][]): AlmanacLegend => {
    pack.people.push({ ...pack.people[1], id, dnaCode: `LZ${id}`, knownAs: `Legend ${id}`, birthYear })
    pack.players.push({ ...pack.players[1], id, person: id })
    return { id, seasons: seasons.map(([club, season]) => ({ club, season, source: 'table' })), stays: [], national: [], awards: [] }
  }
  const coach = (id: number, spells: Json[]) => {
    pack.people.push({ ...pack.people[2], id: 40 + id, dnaCode: `CZ${id}`, knownAs: `Coach ${40 + id}` })
    return { id, person: 40 + id, stars: 5, starsReason: 'A coach of the fixture.', spells, sources: [] }
  }
  const trophy = (id: number, team: Json, season: string, coaches?: number[]) =>
    ({ id, competition: 'Serie A', season, ...team, players: [], ...(coaches ? { coaches } : {}) })
  let legends: AlmanacLegend[]
  if (kind === 'z') {
    legends = [1, 2, 3, 4, 5, 6].map((k) => legend(30 + k, k === 6 ? 1985 : 1970, [[k + 1, '2005/06']]))
    pack.coaches = [1, 2, 3, 4, 5, 6, 7].map((k) => coach(k, k === 7 ? [] : [
      { club: k + 1, from: 2005, to: 2006 }, ...(k === 3 ? [{ nation: 'ITA', from: 2010, to: 2011 }] : []),
    ]))
    pack.trophies = [
      trophy(1, { club: 2 }, '2005/06'), trophy(2, { club: 2 }, '2005/06', [1]), trophy(3, { club: 2 }, '2004/05'),
      trophy(4, { club: 3 }, '2004/05'), trophy(5, { nation: 'ITA' }, '2010'),
    ]
  } else {
    legends = [
      legend(31, 1985, [[1, '2005/06'], [1, '2005/06'], [1, '2006/07'], [1, '2007/08'], [21, '2025/26'], [21, '2026/27']]),
      legend(32, 1970, [[1, '2003/04'], [21, '1999/00'], [11, '2015']]),
    ]
    pack.coaches = [coach(1, [
      { club: 1, from: 2005, to: 2009 }, { club: 1, from: 2003, to: 2004, caretaker: true }, { club: 21, to: 2000 },
      { club: 21, from: 2024 }, { club: 11, from: 2015, to: 2015 },
    ]), pack.coaches[1]]
    pack.trophies = [
      trophy(1, { club: 1 }, '2006/07', [1]), trophy(2, { club: 1 }, '2007/08'), trophy(3, { club: 1 }, '2007/08', [2]),
      trophy(4, { club: 1 }, '2002/03'), trophy(5, { club: 1 }, '2003/04'), trophy(6, { club: 1 }, '2000/01'),
      trophy(7, { club: 21 }, '2022/23'), trophy(8, { club: 21 }, '2025/26'), trophy(9, { club: 21 }, '2026/27'),
      trophy(10, { club: 21 }, '1999/00'),
    ]
  }
  return { pack, almanac: { today: 2026, legends: new Map(legends.map((l) => [l.id, l])) } }
}
