// UI-022's reference: the career the Tactics spec started, replayed with `replay` from the same createCareer options and the
// journal [auto-complete-draft, then each auto-pick-lineup asked], printed as the lineup the last auto-pick stored, with `clones`,
// the ids of every clone of the club, academy included, ascending. Run with Node: node game/e2e/replay-lineup.ts <seed> <league>
// <clubId> <coachId> <firstName> <rotation>…
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import { buildPackIndex, replay, type ClubId, type Command } from '@football-reborn/engine'

const root = new URL('../../', import.meta.url)
const [seed, league, clubId, coachId, firstName, ...rotations] = process.argv.slice(2)
const json = gunzipSync(readFileSync(new URL('build/runtime-pack.json.gz', root)))
const pack = buildPackIndex(JSON.parse(json.toString('utf8')) as RuntimePack, createHash('sha256').update(json).digest('hex'))
const clubs = JSON.parse(readFileSync(new URL('build/almanac/clubs.json', root), 'utf8')) as AlmanacClubs
const opts = { seed, league: Number(league), userClubId: Number(clubId) as ClubId, clubs, coach: Number(coachId), firstName }
const journal: Command[] = [{ type: 'auto-complete-draft' }, ...rotations.map((r) => ({ type: 'auto-pick-lineup', rotation: r === 'true' }) as Command)]
const s = replay(pack, opts, journal)
const clones = Object.values(s.world.clones).filter((c) => c.clubId === Number(clubId)).map((c) => c.id).sort((a, b) => a - b)
console.log(JSON.stringify({ ...s.world.clubs[Number(clubId) as ClubId].lineup, clones }))
