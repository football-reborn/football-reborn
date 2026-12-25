// Engine rows of WM-160: the match screen's End plays the followed match on to half-time (`finish-half`) or to its end
// (`finish-match`) as the simulated match plays it, so a match ended with End gives the result and the events of the same match
// simulated. Run by end.test.ts and by specs/adapters/match-user.ts.
import assert from 'node:assert/strict'

import { applyCommand, fixtureList, worldHash, type Command, type MatchEvent, type MatchResult, type Session } from '../src/index.ts'
import { atMatchday } from './followed-rows.ts'

function ok(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : r.rejection.code}`)
  return r.events
}
function refused(s: Session, cmd: Command, code: string) {
  const before = [worldHash(s.world), s.journal.length, s.version]
  const r = applyCommand(s, cmd)
  assert.ok(!r.ok, `accepted: ${JSON.stringify(cmd)}`)
  assert.equal(r.rejection.code, code)
  assert.deepEqual([worldHash(s.world), s.journal.length, s.version], before)
}
const at = (x: { minute: number; plus: number }) => `${x.minute}+${x.plus}`
const SIDE = ['home', 'away'] as const

/** The goals, cards, injuries and changes the record of a followed match tells, each as `kind side clone minute+plus`, in order. */
function told(trace: MatchEvent[]): string[] {
  const out: string[] = []
  for (const e of trace) {
    const when = at(e)
    if (e.act && (e.kind === 'goal' || e.kind === 'own-goal')) {
      // the action's side is the side the goal counts for, own goals included, as the result's scorers 
      out.push(`goal ${e.side} ${e.kind === 'goal' ? (e.shooterId ?? e.cloneId) : 'og'} ${when}`)
    } else if (e.kind === 'yellow' || e.kind === 'second-yellow' || e.kind === 'red') out.push(`${e.kind} ${e.side} ${e.cloneId} ${when}`)
    else if (e.kind === 'injury') out.push(`injury ${e.side} ${e.cloneId} ${when}`)
    else if (e.kind === 'sub' || e.kind === 'injury-sub') out.push(`on ${e.side} ${e.cloneId} for ${e.otherId} ${when}`)
  }
  return out
}
/** The same facts from the result the simulated match stored, in the order of the record's minutes. */
function stored(r: MatchResult): string[] {
  const rows: [string, string][] = []
  r.scorers.forEach((g, k) => rows.push([at(r.goalMinutes[k]), `goal ${g.side} ${g.cloneId ?? 'og'} ${at(r.goalMinutes[k])}`]))
  for (const c of r.cards) rows.push([at(c), `${c.kind} ${c.side} ${c.cloneId} ${at(c)}`])
  for (const x of r.injuries) rows.push([at(x), `injury ${x.side} ${x.cloneId} ${at(x)}`])
  for (const x of r.substitutions) rows.push([at(x), `on ${x.side} ${x.inId} for ${x.outId} ${at(x)}`])
  return rows.map((x) => x[1]).sort()
}

/**
 * MAT-131: on seeds g10k…g10k-4 and the first of g10k-5…g10k-60 whose simulated match hurts a clone of the user's in the first half, the followed match ended with End, from kick-off to half-time and then to full time, and also after
 * five minutes followed, gives the world (result, cards, injuries, changes and every clone after the matchday) of the same match
 * simulated with play-matchday; the record the page plays tells each goal, card, injury and change the simulated result stores, at
 * its minute. To half-time stops at half-time, after the first half's added minutes, with the user's side his again; it is refused
 * once the first half is played, and at an injury stop that waits it brings on the clone WM-162 picks, as finish-match does.
 */
/** The first of g10k-5…g10k-60 whose matchday-1 match, simulated, hurts a clone of the user's in the first half. */
function hurtSeed(): string {
  for (let i = 5; i <= 60; i++) {
    const seed = `g10k-${i}`, s = atMatchday(seed)
    ok(s, { type: 'play-matchday' })
    const user = s.world.userClubId!, d = s.world.seasonState.divisions[0], fixtures = fixtureList(s.world, 0)
    for (const r of d.results) {
      const f = r ? fixtures[r.fixture] : undefined
      if (!r || !f || (f.homeId !== user && f.awayId !== user)) continue
      const side = f.homeId === user ? 'home' : 'away'
      if (r.injuries.some((x) => x.side === side && x.minute <= 45)) return seed
    }
  }
  throw new Error('no seed of g10k-5…g10k-60 hurts a clone of the user\'s in the first half')
}

export function mat131(): void {
  let hurtInRun = 0
  // a seed whose first half hurts a clone of the user's is found again whenever the engine moves the matches
  for (const seed of ['g10k', 'g10k-1', 'g10k-2', 'g10k-3', 'g10k-4', hurtSeed()]) {
    const simulated = atMatchday(seed)
    ok(simulated, { type: 'play-matchday' })
    for (const first of [0, 5]) {
      const s = atMatchday(seed)
      ok(s, { type: 'open-match' })
      const f = s.match!.f, m = f.m, k = m.ctx.fixture.index
      if (first) {
        ok(s, { type: 'advance-match', toMinute: first })
        if (f.stop?.waits) continue   // a choice of the user's at this stop would make another match
      }
      const ev = ok(s, { type: 'finish-half' })
      assert.deepEqual(ev, [{ type: 'match-stopped', competition: m.ctx.competition, fixture: k, minute: 45, plus: m.added[0], cause: 'half-time', cloneId: null }], seed)
      assert.equal(f.stop?.cause, 'half-time')
      assert.equal(m.user, f.side, 'the user\'s side is his again at half-time')
      assert.equal(m.sides[f.side].waits, true)
      const userSide = SIDE[f.side]
      if (m.trace!.some((e) => e.kind === 'injury' && e.side === userSide && e.minute <= 45)) hurtInRun++
      refused(s, { type: 'finish-half' }, 'minute-behind')
      const trace = m.trace!
      ok(s, { type: 'finish-match' })
      assert.equal(worldHash(s.world), worldHash(simulated.world), `${seed}, End from minute ${first}: the world of the simulated match`)
      const r = s.world.seasonState.divisions[0].results[k]!
      assert.deepEqual(told(trace).sort(), stored(r), `${seed}, End from minute ${first}: the record tells the simulated result's events`)
    }
  }
  assert.ok(hurtInRun > 0, 'a clone of the user\'s was hurt within an End run to half-time on some seed')
  // at an injury stop that waits for the user's answer, End brings on the clone WM-162 picks, in the minute of the stop
  const s = atMatchday('g10k')
  ok(s, { type: 'open-match' })
  const f = s.match!.f
  f.m.sides[f.side].xi[4]!.nc = 10   // a clone of the user's sure to be hurt, as in MAT-115
  while (!f.stop?.waits) ok(s, { type: 'advance-match', toMinute: f.m.minute + 1 })
  const hurt = f.stop.cloneId, when = at(f.stop)
  ok(s, { type: 'finish-half' })
  assert.equal(f.stop?.cause, 'half-time')
  assert.equal(f.short.length, 0)
  assert.ok(f.m.trace!.some((e) => e.kind === 'injury-sub' && e.side === SIDE[f.side] && e.otherId === hurt && at(e) === when), 'the hurt clone replaced in the minute of the stop')
}
