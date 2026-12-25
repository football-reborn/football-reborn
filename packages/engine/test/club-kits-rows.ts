// Row VIS-043 (runtime-design §12.10, §8.6): the club-kits query gives a club's home and away kits as the match page's head
// reads them, without changing the session. Run by club-kits.test.ts and by specs/adapters/views.ts.
import assert from 'node:assert/strict'

import { applyCommand, assertViewShape, runQuery, worldHash, type ClubId, type Command, type Session } from '../src/index.ts'
import { atMatchday } from './followed-rows.ts'

function ok(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : r.rejection.code}`)
}
const frozen = (s: Session) => [worldHash(s.world), s.version, s.journal.length]

export function vis043(): void {
  const s = atMatchday('g190')
  const career = runQuery(s, { type: 'career' })
  assert.equal(career.kind, 'career')
  if (career.kind !== 'career') return
  const user = s.world.userClubId!
  const opponent = career.nextFixture!.opponentId as ClubId
  // the user's club wears a home kit and an away kit from the pack; its next opponent neither
  const clubs = new Map(s.pack.clubById)
  clubs.set(user, {
    ...clubs.get(user)!,
    homeKit: { shirt: '#aa1122', pattern: 'plain', trim: '#ffffff', shorts: '#ffffff', socks: '#aa1122', description: 'Red home kit' },
    awayKit: { shirt: '#1122aa', pattern: 'stripes', patternColour: '#ffffff', trim: '#1122aa', shorts: '#1122aa', socks: '#ffffff', description: 'Blue away kit' },
  })
  const other = { ...clubs.get(opponent)! }
  delete other.homeKit
  delete other.awayKit
  clubs.set(opponent, other)
  s.pack = { ...s.pack, clubById: clubs }
  const before = frozen(s)
  const views: Record<number, { home: unknown; away: unknown }> = {}
  for (const clubId of [user, opponent]) {
    const view = runQuery(s, { type: 'club-kits', clubId })
    assert.deepEqual(frozen(s), before, 'club-kits changed the session')
    assertViewShape(view)
    assert.equal(view.kind, 'club-kits')
    if (view.kind !== 'club-kits') return
    assert.equal(view.clubId, clubId)
    views[clubId] = { home: view.home, away: view.away }
  }
  assert.ok(views[user].home !== null && views[user].away !== null, 'the user club holds both kits')
  assert.equal(views[opponent].home, null)
  assert.equal(views[opponent].away, null)
  // the open match's view gives each club the same home and away kits
  ok(s, { type: 'open-match' })
  const match = runQuery(s, { type: 'match-state' })
  assert.equal(match.kind, 'match-state')
  if (match.kind !== 'match-state') return
  const homeId = match.homeId
  const kits = match.kits
  for (const clubId of [user, opponent]) {
    const side = clubId === homeId ? kits[0] : kits[1]
    assert.deepEqual(views[clubId], side, `club ${clubId}`)
  }
  assert.deepEqual(runQuery(s, { type: 'club-kits', clubId: -1 as ClubId }), { kind: 'query-rejected', code: 'unknown-club' })
}
