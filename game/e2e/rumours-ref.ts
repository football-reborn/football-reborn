// UI-350's reference (WM-246): the career the e2e starts on seed <seed> with the suggested club, its summer window walked as
// rumours.spec.ts walks it (each bid for the user's clones walked away from, a short squad filled by Auto-sign, a friendly day's
// friendly simulated first): the first purchase page 100 reports among its deals, by the window's last day, of a clone rumoured on
// an earlier day, bought by the club his first rumour named. Prints {"cloneId","buyerId","rumoured","reported"}, or `null` with
// none. Seed e2e-1's window had none once changes waited for a stoppage, since every friendly played differently, so the e2e
// searches the seeds. Run with Node: node game/e2e/rumours-ref.ts <seed> <league> <clubId> <coachId> <firstName>
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import { applyCommand, buildPackIndex, createCareer, pendingDecisions, runQuery, type ClubId, type Command, type NewspaperView } from '@football-reborn/engine'

const root = new URL('../../', import.meta.url)
const [seed, league, clubId, coachId, firstName] = process.argv.slice(2)
const json = gunzipSync(readFileSync(new URL('build/runtime-pack.json.gz', root)))
const pack = buildPackIndex(JSON.parse(json.toString('utf8')) as RuntimePack, createHash('sha256').update(json).digest('hex'))
const clubs = JSON.parse(readFileSync(new URL('build/almanac/clubs.json', root), 'utf8')) as AlmanacClubs

const live = createCareer(pack, { seed, league: Number(league), userClubId: Number(clubId) as ClubId, clubs, coach: Number(coachId), firstName })
if ('error' in live) throw new Error(live.error)
const step = (cmd: Command) => { const r = applyCommand(live, cmd); if (!r.ok) throw new Error(`${cmd.type}: ${r.rejection.code}`) }
step({ type: 'auto-complete-draft' })
/** The decisions answered as answerDecisions in flow.ts answers them: each bid walked away from, a short squad filled. */
const answer = () => {
  for (const d of pendingDecisions(live)) {
    if (d.kind === 'negotiation-reply') step({ type: 'walk-away', negotiationId: d.negotiationId })
    else if (d.kind === 'squad-short') step({ type: 'auto-sign-emergency' } as Command)
  }
}

/** Each clone's first rumour: the day it was printed and the buyer it named. */
const rumoured = new Map<number, { day: number; buyerId: number }>()
for (;;) {
  const phase = live.world.phase
  if (phase.kind !== 'summer-window') break
  const paper = runQuery(live, { type: 'newspaper' }) as NewspaperView
  for (const r of paper.rumours) if (!rumoured.has(r.cloneId)) rumoured.set(r.cloneId, { day: phase.day, buyerId: r.buyerId })
  for (const d of paper.deals) {
    const r = d.kind === 'purchase' && d.window === 'summer' ? rumoured.get(d.cloneId) : undefined
    if (r && r.day < phase.day && d.toClubId === r.buyerId) {
      console.log(JSON.stringify({ cloneId: d.cloneId, buyerId: r.buyerId, rumoured: r.day, reported: phase.day }))
      process.exit(0)
    }
  }
  answer()
  if (applyCommand(live, { type: 'play-friendly' }).ok) answer()   // refused off a friendly day, with no change
  step({ type: 'advance-window-day' })
}
console.log('null')
