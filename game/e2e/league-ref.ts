// UI-030's reference: the career the e2e suite started, its journal built as the Home's pacing button builds it
// (auto-complete-draft, each summer window day, then `n` matchdays), replayed with `replay`; prints the division's table and the
// scores of matchdays 1…n. With `fixed`, the user's eleven is fixed by Tactics' Auto-pick before matchday 1 and again before any
// matchday its lineup is illegal, as matchdays.spec.ts does. With `window`, simulates the live career on to the next window as the
// game's worker does and adds `kept`: whether one run reaches the window, with no decision on the way, the user still at his club. Run with Node: node
// game/e2e/league-ref.ts <seed> <league> <clubId> <coachId> <firstName> <n> [fixed] [window]
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import { applyCommand, buildPackIndex, createCareer, nextStep, pendingDecisions, replay, runQuery, type ClubId, type Command, type FixturesView, type StandingsView } from '@football-reborn/engine'

const root = new URL('../../', import.meta.url)
const [seed, league, clubId, coachId, firstName, n, fixed, window] = process.argv.slice(2)
const json = gunzipSync(readFileSync(new URL('build/runtime-pack.json.gz', root)))
const pack = buildPackIndex(JSON.parse(json.toString('utf8')) as RuntimePack, createHash('sha256').update(json).digest('hex'))
const clubs = JSON.parse(readFileSync(new URL('build/almanac/clubs.json', root), 'utf8')) as AlmanacClubs
const opts = { seed, league: Number(league), userClubId: Number(clubId) as ClubId, clubs, coach: Number(coachId), firstName }

const live = createCareer(pack, opts)
if ('error' in live) throw new Error(live.error)
const journal: Command[] = []
const step = (cmd: Command) => { const r = applyCommand(live, cmd); if (!r.ok) throw new Error(`${cmd.type}: ${r.rejection.code}`); journal.push(cmd) }
step({ type: 'auto-complete-draft' })
// AI clubs bid for the user's surplus clones from season 1 and a bid holds the advance; the UI career declines each (Walk away,
// Decline all) before the next window day, and so does the reference. They bid between the windows too and a bid holds the
// matchday, so the reference declines them before each matchday as well
const declineBids = () => { for (const d of pendingDecisions(live)) if (d.kind === 'negotiation-reply') step({ type: 'walk-away', negotiationId: d.negotiationId }) }
// the cup day after a matchday of a cup week is played on, the bids declined before it
const playCupDay = () => { if (live.world.phase.kind === 'cup-day') { declineBids(); step({ type: 'play-cup-day' }) } }
while (live.world.phase.kind === 'summer-window') {
  declineBids()
  step({ type: 'advance-window-day' })
}
for (let i = 0; i < Number(n); i++) {
  declineBids()
  if (fixed === 'fixed' && (i === 0 || pendingDecisions(live).some((d) => d.kind === 'lineup-invalid'))) step({ type: 'auto-pick-lineup', rotation: false, policy: 'best' })   // as Squad's sheet sends it: the policy stays for the run on (WM-313)
  step({ type: 'play-matchday' })
  playCupDay()
}

const s = replay(pack, opts, journal)
const table = runQuery(s, { type: 'standings' }) as StandingsView
const scores: Record<string, string> = {}
for (let md = 1; md <= Number(n); md++) {
  for (const f of (runQuery(s, { type: 'fixtures', matchday: md }) as FixturesView).fixtures) scores[`${f.homeId}-${f.awayId}`] = `${f.homeGoals}-${f.awayGoals}`
}
// the run on to the next window, ended by any decision
if (window) {
  // one run, as the browser test makes it: its bids declined before it, and the manager given the lineup, the captains and the
  // tactics, as the sheet's switches stand at first (WM-259)
  declineBids()
  if (live.world.userClubId !== null) {
    if (pendingDecisions(live).some((d) => d.kind === 'lineup-invalid')) step({ type: 'auto-pick-lineup', rotation: false, policy: 'best' })
    step({ type: 'simulation-start', parts: ['lineup', 'captains', 'tactics'] })
  }
  for (let i = 0; i < 5000; i++) {
    const next = nextStep(live, 'next-window', false)
    if ('stop' in next) break
    step(next)
  }
}
const out: { table: { clubId: number; played: number; points: number }[]; scores: Record<string, string>; kept?: boolean } = {
  table: table.rows.map((r) => ({ clubId: r.clubId, played: r.played, points: r.points })), scores,
}
// kept: one run reached the winter window with the user still at his club
if (window) out.kept = live.world.phase.kind === 'winter-window' && live.world.userClubId === Number(clubId)
console.log(JSON.stringify(out))
