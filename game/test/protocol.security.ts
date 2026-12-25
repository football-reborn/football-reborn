// T3 (THREATS.md) at the worker's boundary, run through the security flow (scripts/security.ts): hostile messages sent to
// the host are refused before they reach the engine, and the session's world, journal and version stay as they were.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { worldHash, type CloneId, type Session } from '@football-reborn/engine'

import type { Response } from '../src/worker/protocol.ts'
import { fixtureHost, resultOf, syntheticPack } from './fixture.ts'
import { sample, withCase, type Kind } from './samples.ts'
import { testCoach } from '../../packages/engine/test/synthetic-pack.ts'

/** A host whose career is past the draft, on summer-window day 1. */
async function career() {
  const h = fixtureHost()
  resultOf(await h.session({ type: 'new-career', clubId: syntheticPack().league.clubIds[2], seed: 't3-worker', coachId: testCoach(syntheticPack()) }))
  resultOf(await h.command({ type: 'auto-complete-draft' }))
  return h
}

const fingerprint = (s: Session) => [worldHash(s.world), s.journal.length, s.version]

/** Sends each message and checks its refusal; the session is the same object with the same world, journal and version. */
async function refused(messages: unknown[], expect: (r: Response) => string, wanted: string): Promise<void> {
  const h = await career()
  const s = h.host.session()!, before = fingerprint(s)
  for (const m of messages) {
    const r = await h.host.handle(m)
    assert.equal(expect(r), wanted, JSON.stringify(m, (_, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v)))
  }
  assert.equal(h.host.session(), s)
  assert.deepEqual(fingerprint(s), before)
}
const errorOf = (r: Response) => (r.ok ? 'ok' : `${r.error.code}/${r.error.reason}`)
const at = (kind: Kind, type: string, assignment?: string) => (assignment ? withCase(sample(kind, type), assignment) : sample(kind, type))

test('T3: an unknown message kind or type through the host is refused and the world is unchanged', async () => {
  await refused([
    { v: 1, id: 1, kind: 'admin', body: { type: 'advance-window-day' } },
    at('command', 'advance-window-day', 'body.type="set-world"'),
    at('command', 'advance-window-day', 'body.type="pack-status"'),
    at('query', 'standings', 'body.type="play-matchday"'),
    at('session', 'pack-status', 'body.type="advance-window-day"'),
    at('command', 'advance-window-day', 'body.type="__proto__"'),
  ], errorOf, 'protocol/unknown-type')
})

test('T3: a wrong protocol version through the host is refused and the world is unchanged', async () => {
  await refused([0, 2, '1', null, 1.5].map((v) => at('command', 'advance-window-day', `v=${JSON.stringify(v)}`))
    .concat([at('command', 'advance-window-day', 'v=absent')]), errorOf, 'protocol/version')
})

test('T3: extra keys through the host are refused and the world is unchanged', async () => {
  await refused([
    at('command', 'advance-window-day', 'body.world={}'),
    at('command', 'set-tactics', 'body.tactics.tempo2=3'),
    at('command', 'open-negotiation', 'extra=1'),
    at('query', 'squad', 'body.sort.by="age"'),
    at('session', 'new-career', 'body.userClubId=3'),
  ], errorOf, 'protocol/shape')
})

test('T3: non-finite, fractional or unsafe numbers through the host are refused and the world is unchanged', async () => {
  await refused([
    at('command', 'open-negotiation', 'body.feeK=NaN'),
    at('command', 'open-negotiation', 'body.feeK=Infinity'),
    at('command', 'open-negotiation', 'body.cloneId=-Infinity'),
    at('command', 'open-negotiation', 'body.cloneId=2^53'),
    at('command', 'open-negotiation', 'body.feeK=-1'),
    at('command', 'set-tactics', 'body.tactics.tempo=NaN'),
    at('command', 'set-tactics', 'body.tactics.pressing=2.5'),
    at('query', 'fixtures', 'body.matchday=Infinity'),
  ], errorOf, 'protocol/invalid-field')
})

test('T3: a bad club id through the host is refused or rejected and the world is unchanged', async () => {
  await refused([
    at('session', 'new-career', 'body.clubId="3"'),
    at('session', 'new-career', 'body.clubId=0'),
    at('session', 'new-career', 'body.clubId=NaN'),
    at('query', 'squad', 'body.clubId=-3'),
  ], errorOf, 'protocol/invalid-field')
  // the 20-club career: the synthetic pack holds too few clubs for the four-league draw that `league` asks for
  await refused([
    withCase(at('session', 'new-career', 'body.league=absent'), 'body.clubId=999999'),
    at('query', 'squad', 'body.clubId=999999'),
  ], errorOf, 'rejected/unknown-club')
})

test('T3: a set-lineup with an injured, a duplicated or another club\'s clone through the host is rejected and the saved lineup kept', async () => {
  const h = await career()
  resultOf(await h.command({ type: 'auto-pick-lineup', rotation: false }))
  const s = h.host.session()!, user = s.world.userClubId!
  const saved = structuredClone(s.world.clubs[user].lineup!)
  const hurt = saved.starters[4]
  s.world.clones[hurt].injuredFor = 2
  const other = Object.values(s.world.clones).find((c) => c.clubId !== null && c.clubId !== user)!.id
  const before = fingerprint(s)
  const lineups = [
    { ...saved, starters: [...saved.starters] },   // the injured starter
    { ...saved, starters: [saved.starters[0], saved.starters[0], ...saved.starters.slice(2)] },
    { ...saved, starters: [other, ...saved.starters.slice(1)] },
  ]
  for (const lineup of lineups) {
    const m = { ...(sample('command', 'set-lineup') as Record<string, unknown>), body: { type: 'set-lineup', lineup } }
    const r = await h.host.handle(m)
    assert.equal(errorOf(r), 'rejected/lineup-invalid', JSON.stringify(lineup))
  }
  assert.equal(h.host.session(), s)
  assert.deepEqual(fingerprint(s), before)
  assert.deepEqual(s.world.clubs[user].lineup, saved)
})

test('T3: a decision action sent after its decision is resolved through the host is rejected and the world is unchanged', async () => {
  // the season-1 draft is resolved by auto-complete-draft: a pick or an auto-pick after it, and a youth pick in the summer
  await refused([
    sample('command', 'draft-pick'),
    sample('command', 'auto-draft-pick'),
    sample('command', 'auto-complete-draft'),
    sample('command', 'auto-draft-youth'),
  ], errorOf, 'rejected/wrong-phase')
  // a negotiation the user opened and walked away from (or that ended), then accepted
  const h = await career()
  const s0 = h.host.session()!
  const free = Object.values(s0.world.clones).find((c) => c.clubId === null)!.id
  resultOf(await h.command({ type: 'open-negotiation', cloneId: free as CloneId, wageK: 40, years: 2 }))
  const mine = () => h.host.session()!.world.market!.negotiations.find((x) => x.cloneId === free && x.buyerId === h.host.session()!.world.userClubId)!
  for (let day = 0; mine().status === 'open' && day < 5; day++) {
    if (mine().turn === 'buyer') resultOf(await h.command({ type: 'walk-away', negotiationId: mine().id }))
    else { resultOf(await h.command({ type: 'advance-window-day' })) }
  }
  assert.notEqual(mine().status, 'open')
  const s = h.host.session()!, before = fingerprint(s)
  for (const type of ['accept', 'walk-away']) {
    const r = await h.host.handle({ ...(sample('command', type) as Record<string, unknown>), body: { type, negotiationId: mine().id } })
    assert.equal(errorOf(r), 'rejected/negotiation-closed', type)
  }
  assert.equal(h.host.session(), s)
  assert.deepEqual(fingerprint(s), before)
})

test('T3: a fractional or negative fee, an offer on the user\'s own clone or on a clone in talks, a counter out of turn and another club\'s release are refused or rejected, and the world is unchanged', async () => {
  await refused([
    at('command', 'open-negotiation', 'body.feeK=2.5'),
    at('command', 'open-negotiation', 'body.feeK=-100'),
    at('command', 'counter', 'body.feeK=0.5'),
    at('command', 'release-clone', 'body.cloneId=1.5'),
  ], errorOf, 'protocol/invalid-field')
  const h = await career()
  const s = h.host.session()!, user = s.world.userClubId!
  const ofUser = Object.values(s.world.clones).filter((c) => c.clubId === user && c.contract && !c.contract.academy).sort((a, b) => a.id - b.id)
  const later = ofUser.find((c) => c.contract!.untilSeason > s.world.season + 1)!
  const target = Object.values(s.world.clones).filter((c) => c.clubId !== null && c.clubId !== user && !c.contract?.academy && c.marketValueK >= 100)
    .sort((a, b) => a.id - b.id)[0]
  resultOf(await h.command({ type: 'open-negotiation', cloneId: target.id, feeK: target.marketValueK }))
  const n = s.world.market!.negotiations.find((x) => x.cloneId === target.id && x.status === 'open')!
  const before = fingerprint(s)
  const send = (body: Record<string, unknown>) => h.host.handle({ ...(sample('command', body.type as string) as Record<string, unknown>), body })
  const cases: [Record<string, unknown>, string][] = [
    // a renewal of the user's clone whose last season is earlier than his contract's
    [{ type: 'open-negotiation', cloneId: later.id, wageK: 50, years: later.contract!.untilSeason - s.world.season - 1 }, 'rejected/invalid-length'],
    [{ type: 'open-negotiation', cloneId: target.id, feeK: target.marketValueK }, 'rejected/clone-in-talks'],
    [{ type: 'counter', negotiationId: n.id, feeK: target.marketValueK }, 'rejected/not-your-turn'],
    [{ type: 'accept', negotiationId: n.id }, 'rejected/not-your-turn'],
  ]
  for (const [body, wanted] of cases) assert.equal(errorOf(await send(body)), wanted, JSON.stringify(body))
  const other = Object.values(s.world.clones).find((c) => c.clubId !== null && c.clubId !== user)!
  assert.match(errorOf(await send({ type: 'release-clone', cloneId: other.id })), /^rejected\//)
  assert.equal(h.host.session(), s)
  assert.deepEqual(fingerprint(s), before)
})

test('T3: set-listed for another club\'s clone, a free agent or an academy clone, or with a non-integer id or a non-boolean flag, is refused or rejected, and the world is unchanged', async () => {
  await refused([
    at('command', 'set-listed', 'body.cloneId=1.5'),
    at('command', 'set-listed', 'body.cloneId="21"'),
    at('command', 'set-listed', 'body.listed=1'),
  ], errorOf, 'protocol/invalid-field')
  const h = await career()
  const s = h.host.session()!, user = s.world.userClubId!
  const other = Object.values(s.world.clones).filter((c) => c.clubId !== null && c.clubId !== user).sort((a, b) => a.id - b.id)[0]
  const free = Object.values(s.world.clones).filter((c) => c.clubId === null).sort((a, b) => a.id - b.id)[0]
  const academy = Object.values(s.world.clones).filter((c) => c.clubId === user && c.contract?.academy).sort((a, b) => a.id - b.id)[0]
  const before = fingerprint(s)
  const send = (body: Record<string, unknown>) => h.host.handle({ ...(sample('command', 'set-listed') as Record<string, unknown>), body })
  const cases: [Record<string, unknown>, string][] = [
    [{ type: 'set-listed', cloneId: other.id, listed: true }, 'rejected/not-your-clone'],
    [{ type: 'set-listed', cloneId: free.id, listed: true }, 'rejected/not-your-clone'],
    [{ type: 'set-listed', cloneId: academy.id, listed: true }, 'rejected/academy'],
    [{ type: 'set-listed', cloneId: 999999, listed: false }, 'rejected/unknown-clone'],
  ]
  for (const [body, wanted] of cases) assert.equal(errorOf(await send(body)), wanted, JSON.stringify(body))
  assert.equal(h.host.session(), s)
  assert.deepEqual(fingerprint(s), before)
})


// the export and import session requests refuse malformed shapes before the host acts, and the world is unchanged.
test('T3: the export and import requests refuse malformed shapes through the host and the world is unchanged', async () => {
  const h = await career()
  const s = h.host.session()!, before = fingerprint(s)
  const bytes = new Uint8Array([1, 2, 3])
  const msg = (body: Record<string, unknown>) => ({ v: 1, id: 1, kind: 'session', body })
  const cases: [Record<string, unknown>, string][] = [
    [msg({ type: 'export-career' }), 'protocol/shape'],
    [msg({ type: 'export-career', careerId: 'career-0' }), 'protocol/invalid-field'],
    [msg({ type: 'export-career', careerId: 3 }), 'protocol/invalid-field'],
    [msg({ type: 'export-career', careerId: 'career-3', extra: 1 }), 'protocol/shape'],
    [msg({ type: 'import-career', extra: 1 }), 'protocol/shape'],
    [msg({ type: 'drop-import', extra: 1 }), 'protocol/shape'],
    [{ ...msg({ type: 'drop-import' }), extra: 1 }, 'protocol/shape'],
    [msg({ type: 'check-import' }), 'protocol/shape'],
    [msg({ type: 'check-import', bytes: null }), 'protocol/invalid-field'],
    [msg({ type: 'check-import', bytes: 'bytes' }), 'protocol/invalid-field'],
    [msg({ type: 'check-import', bytes: [1, 2, 3] }), 'protocol/invalid-field'],
    [msg({ type: 'check-import', bytes: {} }), 'protocol/invalid-field'],
    [msg({ type: 'check-import', bytes: new ArrayBuffer(3) }), 'protocol/invalid-field'],
    [msg({ type: 'check-import', bytes: new Uint8Array(0) }), 'protocol/invalid-field'],
    [msg({ type: 'check-import', bytes, extra: 1 }), 'protocol/shape'],
  ]
  for (const [m, wanted] of cases) {
    const r = await h.host.handle(m)
    assert.equal(errorOf(r), wanted, JSON.stringify(m, (_, v) => (v instanceof ArrayBuffer ? 'ArrayBuffer' : v instanceof Uint8Array ? [...v] : v)))
  }
  // a Uint8Array of 1 to SAVE_CAPS.compressed bytes passes the decoder; the codec then refuses these bytes as garbled
  assert.equal(errorOf(await h.host.handle(msg({ type: 'check-import', bytes }))), 'save/garbled')
  assert.equal(errorOf(await h.host.handle(msg({ type: 'check-import', bytes: new Uint8Array([1]) }))), 'save/garbled')
  assert.equal(h.host.session(), s)
  assert.deepEqual(fingerprint(s), before)
})
