// Row VIS-038 (WM-179): the squad and lineup views give each clone of the user's club the matches he still owes in the competition of his
// club's next match, so the lineup screens mark him and refuse him; the newspaper's list of the clones out of the next league match
// gives a banned clone's count, which the pre-match shows. Run by suspension.test.ts and by specs/adapters/views.ts.
import assert from 'node:assert/strict'

import {
  FIRST_CUP, LEAGUE, applyCommand, assertViewShape, pendingDecisions, runQuery, validateLineup, worldHash,
  type Clone, type ClubId, type Command, type CloneRowView, type Session,
} from '../src/index.ts'
import { atMatchday } from './followed-rows.ts'

function ok(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : r.rejection.code}`)
}
/** Walks away from every reply waiting for the user and signs WM-185's emergency fill, as the e2e's answerDecisions does. */
function settle(s: Session): void {
  for (let i = 0; i < 50; i++) {
    const d = pendingDecisions(s)[0]
    if (!d) return
    if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else if (d.kind === 'squad-short') ok(s, { type: 'auto-sign-emergency' } as Command)
    else return
  }
}
const frozen = (s: Session) => [worldHash(s.world), s.version, s.journal.length]
const leagueBans = (c: Clone) => c.cards[LEAGUE]?.bans ?? 0

/** The user's squad rows and lineup view, read twice to show the queries change nothing. */
function views(s: Session): { rows: Map<number, CloneRowView>; bench: CloneRowView[]; starters: number[] } {
  const user = s.world.userClubId as ClubId
  const before = frozen(s)
  const squad = runQuery(s, { type: 'squad', clubId: user })
  const lineup = runQuery(s, { type: 'lineup' })
  assert.deepEqual(frozen(s), before, 'the squad or lineup query changed the session')
  assertViewShape(squad)
  assertViewShape(lineup)
  assert.ok(squad.kind === 'squad' && lineup.kind === 'lineup')
  return { rows: new Map(squad.rows.map((r) => [r.cloneId, r])), bench: lineup.bench.map((b) => b.row), starters: lineup.starters.map((x) => x.cloneId) }
}

/** Every row of the user's club owes, in the views, what the engine holds for the league; returns the clones that owe. */
function expectLeagueBans(s: Session, when: string): Clone[] {
  const user = s.world.userClubId as ClubId
  const { rows, bench, starters } = views(s)
  const mine = Object.values(s.world.clones).filter((c) => c.clubId === user)
  for (const c of mine) assert.equal(rows.get(c.id)?.suspendedFor, leagueBans(c), `${when}: clone ${c.id}'s row`)
  for (const r of bench) assert.equal(r.suspendedFor, leagueBans(s.world.clones[r.cloneId as Clone['id']]), `${when}: bench row ${r.cloneId}`)
  const owing = mine.filter((c) => leagueBans(c) > 0)
  // the newspaper's list of the clones out of the next league match, which the pre-match shows, gives the same count
  const paper = runQuery(s, { type: 'newspaper' })
  assertViewShape(paper)
  assert.ok(paper.kind === 'newspaper')
  if (paper.kickoff) {
    const out = new Map(paper.kickoff.ownMissing.map((m) => [m.cloneId, m]))
    for (const c of owing) assert.equal(out.get(c.id)?.suspendedFor, leagueBans(c), `${when}: clone ${c.id} in the pre-match's out list`)
    for (const m of paper.kickoff.ownMissing) assert.equal(m.suspendedFor, m.suspended ? leagueBans(s.world.clones[m.cloneId as Clone['id']]) : 0)
  }
  // the engine keeps the user's eleven and bench clear of a clone suspended for the next match (WM-24)
  for (const c of owing) {
    assert.ok(!starters.includes(c.id), `${when}: suspended clone ${c.id} among the starters`)
    assert.ok(!bench.some((r) => r.cloneId === c.id), `${when}: suspended clone ${c.id} on the bench`)
  }
  return owing
}

export function vis038(): void {
  const s = atMatchday('g13ae')
  const user = s.world.userClubId as ClubId
  // no clone owes a match before the first matchday
  assert.deepEqual(expectLeagueBans(s, 'matchday 1').map((c) => c.id), [])
  // league matchdays until one of the user's clones is suspended for the next (a sending-off, or WM-179's yellows) and fit: an
  // injured one's lineup problem reads injured, not suspended (whose results suspend an injured clone first)
  let owing: Clone[] = []
  for (let md = 0; md < 38 && owing.length === 0 && s.world.phase.kind === 'matchday'; md++) {
    settle(s)
    ok(s, { type: 'play-matchday' })
    owing = expectLeagueBans(s, `after matchday ${md + 1}`).filter((c) => c.injuredFor === 0)
  }
  assert.ok(owing.length > 0, 'no fit clone of the user\'s club was suspended in 38 matchdays')
  const banned = owing[0]
  const owed = leagueBans(banned)
  assert.ok(views(s).rows.get(banned.id)!.suspendedFor >= 1)

  // a clone suspended only in a cup owes no league match: his row says 0, and a league lineup with him in it has no suspension
  const cupOnly = Object.values(s.world.clones).find((c) => c.clubId === user && leagueBans(c) === 0 && c.injuredFor === 0 && (s.world.clubs[user].lineup?.starters ?? []).includes(c.id))!
  const had = cupOnly.cards[FIRST_CUP]
  cupOnly.cards[FIRST_CUP] = { yellows: 0, bans: 1 }
  assert.equal(views(s).rows.get(cupOnly.id)!.suspendedFor, 0, 'a cup suspension counted before a league match')
  const held = s.world.clubs[user].lineup!
  assert.ok(!validateLineup(s.world, user, held, LEAGUE, 'user').some((p) => p.code === 'suspended' && p.cloneId === cupOnly.id))
  if (had) cupOnly.cards[FIRST_CUP] = had; else delete cupOnly.cards[FIRST_CUP]
  // the league's suspended clone may play a cup match: a cup lineup with him in the eleven has no suspension of his
  const withHim = { ...held, starters: held.starters.map((id, i) => (i === held.starters.length - 1 ? banned.id : id)) }
  assert.ok(validateLineup(s.world, user, withHim, LEAGUE, 'user').some((p) => p.code === 'suspended' && p.cloneId === banned.id), 'the league lineup takes him')
  assert.ok(!validateLineup(s.world, user, withHim, FIRST_CUP, 'user').some((p) => p.code === 'suspended' && p.cloneId === banned.id), 'a cup lineup refuses him')

  // each league match served takes one off, and the mark goes when he owes none
  for (let left = owed; left > 0 && s.world.phase.kind === 'matchday'; left--) {
    settle(s)
    ok(s, { type: 'play-matchday' })
    const now = views(s).rows.get(banned.id)
    if (!now) return   // sold or released on the way: nothing left to read
    assert.ok(now.suspendedFor < left, `the suspension did not go down after a match served (${left} → ${now.suspendedFor})`)
    assert.equal(now.suspendedFor, leagueBans(s.world.clones[banned.id]))
  }
  assert.equal(views(s).rows.get(banned.id)?.suspendedFor ?? 0, leagueBans(s.world.clones[banned.id]))
}
