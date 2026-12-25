// The draft's reference for game/e2e/draft.spec.ts: the career the suite started, replayed with `replay` from the same createCareer
// options and a journal of commands. `levels` prints the reveal level (DEC-37) of each candidate on the user's turn after the
// journal, read from the pack's stature, so a row can pick a legend of a known level; `squad` prints the user's clone ids after the
// journal, in ascending id. Run with Node: node game/e2e/draft-ref.ts <levels|squad> <seed> <league> <clubId> <coachId> <firstName>
// '<journal JSON>'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import { buildPackIndex, replay, runQuery, type ClubId, type Command } from '@football-reborn/engine'

const root = new URL('../../', import.meta.url)
const [mode, seed, league, clubId, coachId, firstName, journal] = process.argv.slice(2)
const json = gunzipSync(readFileSync(new URL('build/runtime-pack.json.gz', root)))
const pack = buildPackIndex(JSON.parse(json.toString('utf8')) as RuntimePack, createHash('sha256').update(json).digest('hex'))
const clubs = JSON.parse(readFileSync(new URL('build/almanac/clubs.json', root), 'utf8')) as AlmanacClubs
const opts = { seed, league: Number(league), userClubId: Number(clubId) as ClubId, clubs, coach: Number(coachId), firstName }
const session = replay(pack, opts, JSON.parse(journal ?? '[]') as Command[])
const level = (stature: number): number | null => (stature >= 7 ? 3 : stature >= 6.5 ? 2 : stature >= 6 ? 1 : null)

if (mode === 'levels') {
  const view = runQuery(session, { type: 'draft' }) as { candidates: { cloneId: number }[] }
  const out = Object.fromEntries(view.candidates.map((c) => {
    const clone = session.world.clones[c.cloneId as never]
    return [c.cloneId, level(pack.dnaById.get(clone.dnaId)?.statureScore ?? 0)]
  }))
  console.log(JSON.stringify(out))
} else {
  const ids = Object.values(session.world.clones).filter((c) => c.clubId === Number(clubId)).map((c) => c.id).sort((a, b) => a - b)
  console.log(JSON.stringify(ids))
}
