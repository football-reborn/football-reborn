// UI-457's and UI-458's reference: the career the e2e started, its journal built as the Home's sixth tab builds it (auto-complete-
// draft; each summer window day, the user's friendly of the day played first as Result only plays it, every bid for his clones
// walked away from; then `n` matchdays), replayed with `replay`. It prints, from the results the world stores and the WM rules
// (never from the newspaper's view): the last friendly day's report of the user's friendly, the band's other friendlies (the next
// league opponent's first, then the division's clubs by last season's ranking, WM-127, at most four) and the count of the day's
// friendlies of the user's league; and the report of the user's match on each of matchdays 1…n. Run with Node: node
// game/e2e/news-ref.ts <seed> <league> <clubId> <coachId> <firstName> <friendlyDay> <n>
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

import type { AlmanacClubs, RuntimePack } from '@football-reborn/contract'
import {
  applyCommand, buildPackIndex, createCareer, pendingDecisions, replay, runQuery, type ClubId, type CloneId, type Command, type FixturesView, type MatchResult,
  type Session,
} from '@football-reborn/engine'

const root = new URL('../../', import.meta.url)
const [seed, league, clubId, coachId, firstName, lastDay, n] = process.argv.slice(2)
const json = gunzipSync(readFileSync(new URL('build/runtime-pack.json.gz', root)))
const pack = buildPackIndex(JSON.parse(json.toString('utf8')) as RuntimePack, createHash('sha256').update(json).digest('hex'))
const clubs = JSON.parse(readFileSync(new URL('build/almanac/clubs.json', root), 'utf8')) as AlmanacClubs
const user = Number(clubId) as ClubId
const opts = { seed, league: Number(league), userClubId: user, clubs, coach: Number(coachId), firstName }

const live = createCareer(pack, opts)
if ('error' in live) throw new Error(live.error)
const journal: Command[] = []
const step = (cmd: Command) => { const r = applyCommand(live, cmd); if (!r.ok) throw new Error(`${cmd.type}: ${r.rejection.code}`); journal.push(cmd) }
const declineBids = () => { for (const d of pendingDecisions(live)) if (d.kind === 'negotiation-reply') step({ type: 'walk-away', negotiationId: d.negotiationId }) }
// the cup day after a matchday of a cup week is played on, the bids declined before it
const playCupDay = () => { if (live.world.phase.kind === 'cup-day') { declineBids(); step({ type: 'play-cup-day' }) } }
const unplayed = (s: Session) => {
  const p = s.world.phase
  return p.kind === 'summer-window' && (s.world.seasonState.friendlies ?? []).some((f) => f.day === p.day && f.result === null && (f.homeId === user || f.awayId === user))
}
step({ type: 'auto-complete-draft' })
let report: unknown = null
while (live.world.phase.kind === 'summer-window') {
  declineBids()
  if (unplayed(live)) step({ type: 'play-friendly' })
  // the band as the Home shows it the day after the friendly day `lastDay`
  if (live.world.phase.day === Number(lastDay) + 1 && report === null) report = friendlyBand(live, Number(lastDay))
  step({ type: 'advance-window-day' })
}
for (let i = 0; i < Number(n); i++) { declineBids(); step({ type: 'play-matchday' }); playCupDay() }

const s = replay(pack, opts, journal)
const division = s.world.divisions.findIndex((d) => d.clubIds.includes(user))
const results = s.world.seasonState.divisions[division].results
const matchdays = []
for (let md = 1; md <= Number(n); md++) {
  const f = (runQuery(s, { type: 'fixtures', matchday: md }) as FixturesView).fixtures.find((x) => x.homeId === user || x.awayId === user)!
  matchdays.push({ matchday: md, report: reportOf(s, f.homeId as ClubId, f.awayId as ClubId, results.find((r) => r && r.fixture === f.index)!) })
}
console.log(JSON.stringify({ friendly: report, league: matchdays }))

/** A club's whole name and a clone's name as the newspaper writes them under Clones: the code, the first name and the DNA code. */
function clubName(k: ClubId): string { return pack.clubById.get(k)!.name }
function name(s: Session, id: CloneId | null): string | null {
  const c = id === null ? null : s.world.clones[id] ?? s.world.history.retired[id]
  return c ? `${c.name.firstName} ${c.name.dnaCode}` : null
}
function at(minute: number, plus: number): string { return plus ? `${minute}+${plus}'` : `${minute}'` }
function byMinute<T extends { minute: number; plus: number }>(rows: readonly T[]): T[] { return [...rows].sort((x, y) => x.minute - y.minute || x.plus - y.plus) }

function reportOf(s: Session, homeId: ClubId, awayId: ClubId, r: MatchResult) {
  const club = (side: 'home' | 'away') => clubName(side === 'home' ? homeId : awayId)
  return {
    homeId, awayId, homeGoals: r.homeGoals, awayGoals: r.awayGoals,
    goals: r.scorers.map((g, i) => {
      const ownBy = (g as { ownBy?: CloneId }).ownBy ?? null
      return { at: at(r.goalMinutes[i].minute, r.goalMinutes[i].plus), club: club(g.side), name: name(s, g.cloneId ?? ownBy ?? null), pen: g.penalty === true, og: ownBy !== null }
    }),
    // the report's events: the sendings-off (a red card, a second yellow) and the injuries; the yellow cards and the changes are
    // not in it
    off: byMinute(r.cards.filter((c) => c.kind !== 'yellow')).map((c) => ({ at: at(c.minute, c.plus), club: club(c.side), name: name(s, c.cloneId), kind: c.kind })),
    injuries: byMinute(r.injuries).map((i) => ({ at: at(i.minute, i.plus), club: club(i.side), name: name(s, i.cloneId) })),
  }
}

function friendlyBand(s: Session, day: number) {
  const played = (s.world.seasonState.friendlies ?? []).filter((f) => f.day === day && f.result !== null)
  const own = played.find((f) => f.homeId === user || f.awayId === user)
  const division = s.world.divisions.findIndex((d) => d.clubIds.includes(user))
  const next = (runQuery(s, { type: 'fixtures', matchday: 1 }) as FixturesView).fixtures.find((x) => x.homeId === user || x.awayId === user)!
  const opponent = next.homeId === user ? next.awayId : next.homeId
  const order = [opponent, ...[...s.world.divisions[division].clubIds].sort((a, b) => s.world.rank[a] - s.world.rank[b])]
  const band: string[] = []
  for (const k of order) {
    const f = played.find((x) => x !== own && (x.homeId === k || x.awayId === k))
    if (f && !band.includes(`${f.homeId}-${f.awayId}`) && band.length < 4) band.push(`${f.homeId}-${f.awayId}`)
  }
  const leagueClubs = new Set(s.world.leagues[Number(league)].clubIds)
  return {
    day, opponent, band, count: played.filter((f) => leagueClubs.has(f.homeId) || leagueClubs.has(f.awayId)).length,
    report: own ? reportOf(s, own.homeId, own.awayId, own.result!) : null,
  }
}
