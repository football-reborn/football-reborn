// UI-005's reference: the career the e2e suite started, replayed with `replay` from the same createCareer options and the journal
// [auto-complete-draft], printed as the user's squad per role and the draft's WM-15 quota. Run with Node: node game/e2e/replay.ts
// <seed> <league> <clubId> <coachId> <firstName>
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import { buildPackIndex, replay, runQuery, type ClubId } from '@football-reborn/engine'

const root = new URL('../../', import.meta.url)
const [seed, league, clubId, coachId, firstName] = process.argv.slice(2)
const json = gunzipSync(readFileSync(new URL('build/runtime-pack.json.gz', root)))
const pack = buildPackIndex(JSON.parse(json.toString('utf8')) as RuntimePack, createHash('sha256').update(json).digest('hex'))
const clubs = JSON.parse(readFileSync(new URL('build/almanac/clubs.json', root), 'utf8')) as AlmanacClubs
const opts = { seed, league: Number(league), userClubId: Number(clubId) as ClubId, clubs, coach: Number(coachId), firstName }

const before = replay(pack, opts, [])
const quota = runQuery(before, { type: 'draft' })
const after = replay(pack, opts, [{ type: 'auto-complete-draft' }])
const squad = runQuery(after, { type: 'squad', clubId: Number(clubId) as ClubId })
const counts = { P: 0, D: 0, M: 0, F: 0 }
for (const r of (squad as { rows: { role: keyof typeof counts }[] }).rows) counts[r.role]++
const need = Object.fromEntries(Object.entries((quota as { quota: Record<string, { need: number }> }).quota).map(([r, q]) => [r, q.need]))
console.log(JSON.stringify({ counts, need }))
