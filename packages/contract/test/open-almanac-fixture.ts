// a built file of an Open Football Almanac (format 1.x) for the contract reader's tests and spec rows: 22 invented clubs,
// one invented player for each but the last, a coach, a referee and a nation's trophy. Each call returns a fresh copy to mutate.
// The game's own values sit in the built file's `extensions.footballReborn`, by kind, member and id: the first club's
// clone names and the first legend's DNA code; every other club and person has none, for the reader to invent.
import { CATEGORY_GROUPS } from '../src/index.ts'

export type Json = Record<string, any>

const PLACES = [
  'Ashmere', 'Brackwater', 'Cindervale', 'Dunmarrow', 'Elmsreach', 'Fallowmere', 'Greywater', 'Hollinsby', 'Ironmoor', 'Juniper Bay', 'Kestrelford',
  'Larkspire', 'Mossbank', 'Northolm', 'Oakhurst', 'Pellbrook', 'Quarrytown', 'Ravenmere', 'Saltmarsh', 'Thornwick', 'Umberlee', 'Valdenza',
]
const attributes = (value: number) => Object.fromEntries(Object.entries(CATEGORY_GROUPS).map(([category, subs]) =>
  [category, Object.fromEntries(subs.map((s, i) => [s, value + (i % 3)]))]))

/** A built file of format `version`: 22 clubs, one player for each but the last, a coach, a referee and a nation. */
export function builtFixture(version = '1.0'): Json {
  const clubs: Json = {}
  PLACES.forEach((place, i) => {
    const id = `${place.toLowerCase().replace(' ', '-')}-${1880 + i}`
    clubs[id] = { name: `${place} FC`, country: i === 21 ? 'NGA' : i % 2 ? 'ENG' : 'POR', founded: String(1880 + i) }
  })
  clubs['ashmere-1880'] = {
    ...clubs['ashmere-1880'], shortName: 'ASH', colours: { primary: '#d01010', secondary: '#ffffff' }, crest: { partition: 'per-pale', charge: 'leo' },
    kits: [
      { from: 1880, to: 1990, home: { shirt: '#ffffff', shorts: '#000000', socks: '#000000' } },
      { from: 1991, home: { shirt: '#d01010', pattern: 'stripes', patternColour: '#ffffff', shorts: '#ffffff', socks: '#d01010' }, away: { shirt: '#101010', shorts: '#101010', socks: '#101010' } },
    ],
    trophies: [{ competition: 'Atlantic League', season: '2003/04' }, { competition: 'Atlantic League', season: '2004/05' }],
    sources: [{ type: 'wikidata', reference: 'Q900000000101' }],
  }
  // Two clubs share a name; their clone names are invented from their ids, so they differ.
  clubs['brackwater-1881'].name = 'Greywater FC'
  clubs['brackwater-1881'].kits = [{ home: { shirt: '#f0f0f0', shorts: '#f0f0f0', socks: '#f0f0f0' } }]

  const clubIds = Object.keys(clubs).sort()
  const roles = ['goalkeeper', 'defender', 'midfielder', 'forward']
  const positions = ['GK', 'CDF', 'CMF', 'RFW']
  const people: Json = {}
  clubIds.slice(0, 21).forEach((club, i) => {
    const role = roles[i % 4]
    people[`orrin-tavel${String.fromCharCode(97 + i)}-${1960 + i}`] = {
      name: { known: `Orrin Tavel${String.fromCharCode(97 + i)}` }, born: `${1960 + i}`, nationality: 'POR',
      appearance: { height: 170 + i },
      player: {
        role, mainPosition: positions[i % 4], foot: 'right', stature: 100 + i, primeYear: 1988 + i, mainClub: club,
        attributes: attributes(80 + i),
      },
    }
  })
  // The first club's legend in full: names, a look, positions, a career, national caps, honours and an award; his DNA code is
  // in the game's key below.
  const legend = people['orrin-tavela-1960']
  Object.assign(legend, {
    name: { known: 'Brannoc Velloway', given: 'Brannoc Aldo', family: 'Velloway', full: 'Brannoc Aldo Velloway' }, nationality: 'NGA',
    appearance: { height: 184, hairStyle: 'curls', hairColour: 'black', beardStyle: 'none', skinTone: 'dark' },
    sources: [{ type: 'wikidata', reference: 'Q900000000001' }],
  })
  Object.assign(legend.player, {
    role: 'midfielder', mainPosition: 'CMF', otherPositions: [{ position: 'CAM', level: 4 }, { position: 'LIB', level: 2 }], foot: 'left',
    stature: 175, categories: { technical: 200 }, playingStyle: 'Dictates the tempo from deep.', careerSummary: 'Captains his only club for a decade.',
    career: [
      { season: '2003/04', club: 'ashmere-1880', apps: 33, goals: 9 }, { season: '2004/05', club: 'ashmere-1880' },
      { season: '2009', clubName: 'Harbour Lights', apps: 12, comeback: true },
    ],
    nationalTeam: [{ team: 'NGA', from: 1999, to: 2002, caps: 31, goals: 4 }, { teamName: 'Atlantic Select', squad: 'U21', from: 1996 }],
    honours: [
      { team: 'ashmere-1880', competition: 'Atlantic League', season: '2003/04' }, { team: 'ashmere-1880', competition: 'Atlantic League', season: '2004/05' },
      { team: 'NGA', competition: 'Southern Nations Cup', season: '2000' },
    ],
    awards: [{ name: 'Player of the Year', season: '2004' }],
  })
  delete people['orrin-tavelb-1961'].appearance
  people['lazlo-mirrend-1948'] = {
    name: { known: 'Lazlo Mirrend' }, born: '1948-03-02', nationality: 'ENG',
    coach: {
      stature: 160, formation: '4-3-3', otherFormations: ['4-4-2'], characteristics: { tempo: 4, discipline: -1 },
      spells: [{ team: 'ashmere-1880', from: 2001, to: 2006 }, { team: 'NGA', from: 2008, caretaker: true }, { teamName: 'Old Harbour', from: 1990, to: 1995 }],
      honours: [{ team: 'ashmere-1880', competition: 'Atlantic League', season: '2004/05' }],
    },
  }
  people['mirela-vantoor-1975'] = { name: { known: 'Mirela Vantoor' }, born: '1975', nationality: 'POR', referee: {} }
  return {
    formatVersion: version, fingerprint: 'sha256:0000',
    manifest: { formatVersion: version, kind: 'almanac', name: 'Test Almanac', year: 2026 },
    people, clubs,
    nations: { NGA: { trophies: [{ competition: 'Southern Nations Cup', season: '2000' }] } },
    extensions: {
      footballReborn: {
        clubs: { cloneName: { 'ashmere-1880': 'Cinis Maris' }, cloneShortName: { 'ashmere-1880': 'CMA' } },
        people: { dnaCode: { 'orrin-tavela-1960': 'BVW' } },
      },
    },
  }
}

/** The built fixture's game values: `extensions.footballReborn` of the built file, to change in a test. */
export const gameValues = (built: Json): Json => built.extensions.footballReborn

/** The built fixture cut to its first `clubs` clubs, with the players of those clubs only. */
export function smallBuiltFixture(clubs: number): Json {
  const built = builtFixture()
  for (const id of Object.keys(built.clubs).slice(clubs)) delete built.clubs[id]
  for (const [id, p] of Object.entries(built.people) as [string, Json][]) if (p.player && !built.clubs[p.player.mainClub]) delete built.people[id]
  built.people['lazlo-mirrend-1948'].coach.spells = []
  return built
}
