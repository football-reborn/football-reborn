// the packs the generator's tests and specs/world-sizes.tsv read: an official almanac with 50 clubs in each WM-124 area and
// players and coaches enough for two leagues of one division, its clubs.json, and a small almanac cut from it.
import assert from 'node:assert/strict'

import { type AlmanacClubs, type RuntimeFictionalClub, type RuntimePack } from '@football-reborn/contract'
import type { Role } from '../src/index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const ROLES: Role[] = ['P', 'D', 'M', 'F']
const AREA_COUNTRIES = [['ITA', 'ESP'], ['ENG', 'FRA'], ['GER', 'SWE'], ['BRA', 'ARG']]
export const CLUBS: AlmanacClubs = { almanacVersion: 1 as AlmanacClubs['almanacVersion'], sourceGeneratedAt: '2026-12-10', legends: {} }

// The official almanac of the tests: 50 clubs an area with heritage 1…5, players enough for two leagues of one division, and
// 180 coaches, the synthetic pack's 60 three times over on people of their own (`perRole` and `copies` give a larger one); the people take
// two nationalities and 16 first names. The synthetic pack's own 21 clubs keep its league and hold no legend, so they belong to no area.
export function officialPack(perRole: Record<Role, number> = { P: 230, D: 580, M: 580, F: 440 }, copies = 2): RuntimePack {
  const base = syntheticRuntimePack({ perRole })
  const template = base.fictionalClubs[0]
  const fictionalClubs: RuntimeFictionalClub[] = AREA_COUNTRIES.flatMap((countries, area) => Array.from({ length: 50 }, (_, i) => {
    const id = 5000 + area * 100 + i
    return { ...template, id, name: `Area ${area} club ${i}`, shortName: `A${area}${String.fromCharCode(65 + (i % 26))}`, country: countries[i % 2], originals: [id - 4000], heritage: 1 + (i % 5), competition: undefined }
  }))
  const clubs = fictionalClubs.map((c) => ({ id: c.originals[0], name: c.name, longName: c.name, shortName: c.shortName, country: c.country }))
  const maxPerson = Math.max(...base.people.map((p) => p.id))
  const extra = Array.from({ length: copies }, (_, i) => i + 1).flatMap((k) => base.coaches.map((c) => ({ ...c, id: c.id + k * 100_000, person: c.person + k * 100_000 })))
  const people = [
    ...base.people.map((p, i) => ({ ...p, firstName: `Given${i % 16}`, nationality: i % 3 === 0 ? 'ESP' : 'ITA' })),
    ...extra.map((c) => ({ ...base.people.find((p) => p.id === c.person - Math.floor(c.person / 100_000) * 100_000)!, id: c.person, dnaCode: `Q${String.fromCharCode(65 + (c.person % 26))}${String.fromCharCode(65 + Math.floor(c.person / 26) % 26)}` })),
  ]
  assert.ok(maxPerson < 100_000)
  return { ...base, clubs: [...base.clubs, ...clubs], fictionalClubs: [...base.fictionalClubs.map((c) => ({ ...c, heritage: 0 })), ...fictionalClubs], people, coaches: [...base.coaches, ...extra] }
}
export const OFFICIAL = officialPack()
// The official clubs.json of `pack`: each club's first k players by id as its ex-players, k its heritage.
export function officialClubs(pack: RuntimePack): AlmanacClubs {
  const legends: Record<string, number[]> = {}
  const ids = pack.players.map((p) => p.id).sort((a, b) => a - b)
  pack.fictionalClubs.filter((c) => c.id >= 5000).forEach((c, i) => {
    for (let k = 0; k < c.heritage; k++) (legends[String(ids[(i * 7 + k) % ids.length])] ??= []).push(c.originals[0])
  })
  return { ...CLUBS, legends }
}
export const OFFICIAL_CLUBS = officialClubs(OFFICIAL)

// A small almanac: 12 clubs in area 0 and 25 in area 2, 30 players of each role and 20 coaches of the official one.
function smallAlmanac(): RuntimePack {
  const clubs = OFFICIAL.fictionalClubs.filter((c) => (c.id >= 5000 && c.id < 5012) || (c.id >= 5200 && c.id < 5225) || c.competition === 1)
  const players = ROLES.flatMap((r) => OFFICIAL.players.filter((p) => p.role === r).slice(0, 30))
  const coaches = OFFICIAL.coaches.slice(0, 20)
  const keep = new Set([...players.map((p) => p.person), ...coaches.map((c) => c.person)])
  const reals = new Set(clubs.flatMap((c) => c.originals))
  return { ...OFFICIAL, fictionalClubs: clubs, clubs: OFFICIAL.clubs.filter((c) => reals.has(c.id)), players, coaches, people: OFFICIAL.people.filter((p) => keep.has(p.id)) }
}
export const SMALL = smallAlmanac()
export const TWO: { areas: number[]; secunda: boolean } = { areas: [0, 2], secunda: false }

// An almanac with two areas of its own: area 0 holds 20 clubs of WM-124's area 2 and 10 of area 1 (most in 2), area 1 holds
// 12 clubs of area 0 (Italian and Spanish), enough for a league in area 0 and too few in area 1; and one club it keeps out
// (playable false, heritage 0) whose original has ex-players in the official clubs.json.
function ownAlmanac(): RuntimePack {
  const ofIds = (from: number, to: number) => OFFICIAL.fictionalClubs.filter((c) => c.id >= from && c.id < to)
  const keptOut = OFFICIAL.fictionalClubs.find((c) => c.id === 5020)!
  const fictionalClubs: RuntimeFictionalClub[] = [
    ...ofIds(5200, 5220).map((c) => ({ ...c, area: 0 })),
    ...ofIds(5100, 5110).map((c) => ({ ...c, area: 0 })),
    ...ofIds(5000, 5012).map((c) => ({ ...c, area: 1 })),
    { ...keptOut, area: 0, heritage: 0, playable: false as const },
  ]
  return { ...OFFICIAL, areas: ['Northern League', 'Southern League'], fictionalClubs }
}
export const OWN = ownAlmanac()

