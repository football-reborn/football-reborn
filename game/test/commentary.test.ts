// The chronicle's commentary: the English catalogue's size, a line for every event kind and context the engine records, the
// alternatives run through before one repeats, and whole followed matches told one line a minute with every placeholder filled.
import assert from 'node:assert/strict'
import test from 'node:test'

import { applyCommand, createCareer, pendingDecisions, runQuery, type CloneId, type Command, type Session } from '@football-reborn/engine'

import { COMMENTARY_EN, QUIET_KEYS } from '../src/i18n/commentary.en.ts'
import { createCommentary, DRIBBLE_LINES, type CommentaryCtx } from '../src/i18n/commentary.ts'
import { ANIM } from '../src/components/match/record.ts'
import type { MatchEventView, MatchMinuteView } from '../src/worker/protocol.ts'
import { testUser } from '../../packages/engine/test/synthetic-pack.ts'
import { syntheticPack } from './fixture.ts'
import { ui3152 } from './deflected-rows.ts'
import { nextMinute } from '../src/components/match/clock.ts'

const PLACEHOLDERS = new Set(['name', 'other', 'gk', 'team', 'opp', 'lane', 'from', 'n', 'score'])
const ctx: CommentaryCtx = { teams: ['Roma Nova', 'Lugdunum'], name: (id) => (id === null ? null : `C${id}`) }

const event = (over: Partial<MatchEventView>): MatchEventView => ({
  minute: 30, plus: 0, act: true, kind: 'keep', side: 'home', zone: 7, cloneId: 1, otherId: 2, toSide: 'home', toZone: 7,
  shooterId: null, makerId: null, keeperId: null, takerId: null, ownBy: null, setPiece: null, shot: null, freeKick: null, restart: null, injury: null, stop: null,
  woodwork: false, penalty: false, minutes: null, score: [0, 0], ratings: [], place: 0, delivery: null, cause: null, rebound: false,
  afterWoodwork: false, stats: [], freeKickZone: null, slide: false, mistake: null,
  counter: false, oneOnOne: null, rounded: null, mentality: [], ...over,
})

test('the catalogue holds at least 3 lines a key, 8 a quiet key, and only the placeholders the chronicle fills', () => {
  for (const [key, lines] of Object.entries(COMMENTARY_EN)) {
    assert.ok(lines.length >= 3, `${key}: ${lines.length}`)
    assert.equal(new Set(lines).size, lines.length, `${key} repeats a line`)
    for (const l of lines) for (const [, k] of l.matchAll(/\{(\w+)\}/g)) assert.ok(PLACEHOLDERS.has(k), `${key}: {${k}}`)
    assert.ok(lines.every((l) => !l.includes('%')), key)
  }
  for (const key of QUIET_KEYS) assert.ok(COMMENTARY_EN[key].length >= 8, `${key}: ${COMMENTARY_EN[key].length}`)
})

test('every event kind and context the engine records has a line', () => {
  const c = createCommentary('kinds')
  const shots = ['open', 'long', 'header', 'cross', 'corner', 'penalty', 'free-kick']
  const cases: MatchEventView[][] = [
    ...[0, 4, 7, 10, 13, 12, 15].map((zone) => [event({ zone })]),                                       // quiet: back, mid, front, box, flank, keeper
    ...[1, 7, 10, 15].map((toZone) => [event({ kind: 'lost', toSide: 'away', toZone })]),                // won back: back, mid, front, keeper
    [event({ kind: 'lost', toSide: 'away', otherId: null })], [event({ kind: 'distribute', zone: 15 })],
    [event({ kind: 'recycled', takerId: 3 })], [event({ kind: 'cleared', takerId: 3 })],
    ...['save', 'wide'].flatMap((kind) => shots.flatMap((shot) => [7, 13].map((zone) => [event({ kind, shot, zone, shooterId: 5, makerId: kind === 'save' ? 9 : null })]))),
    ...shots.map((shot) => [event({ kind: 'wide', shot, woodwork: true, shooterId: 5, zone: 13 })]),
    [event({ kind: 'blocked', shot: 'free-kick', shooterId: 5 })],
    ...[[1, 0], [1, 1], [2, 1], [3, 1], [1, 2]].map((score, i) => [event({ kind: 'goal', shooterId: 5, makerId: 6, shot: shots[i], score, minute: 20 + i })]),
    [event({ kind: 'goal', shooterId: 5, score: [2, 1], minute: 85 })], [event({ kind: 'own-goal', shooterId: 5, score: [1, 0] })],
    [event({ kind: 'own-goal', shooterId: null, makerId: 6, shot: 'header', ownBy: 5, score: [1, 0] })],   // own-goal.cross
    [event({ kind: 'own-goal', shooterId: null, makerId: 6, shot: 'open', ownBy: 5, score: [1, 0] })],     // own-goal.pass
    ...['foul', 'offside', 'throw-in', 'corner', 'goal-kick', 'yellow', 'second-yellow', 'red', 'injury', 'sub', 'injury-sub', 'short']
      .map((kind) => [event({ act: false, kind, zone: 9 })]),
    [event({ act: false, kind: 'foul', zone: 1 })], [event({ act: false, kind: 'foul', penalty: true, zone: 0 })],
    [event({ kind: 'foul' }), event({ act: false, kind: 'foul' })],
    [event({ kind: 'foul' }), event({ act: false, kind: 'foul', zone: 1 })],
    [event({ kind: 'foul' }), event({ act: false, kind: 'foul', penalty: true })],
    [event({ act: false, kind: 'error' }), event({ kind: 'goal', shooterId: 5, score: [1, 0] })],
    ...['second-half', 'extra-time', 'extra-second'].map((kind) => [event({ act: false, kind, cloneId: null, otherId: null })]),
    ...[0, 1, 4].map((minutes) => [event({ act: false, kind: 'added-time', minutes, cloneId: null, otherId: null })]),
    ...['injury', 'sending-off', 'half-time', 'before-extra-time', 'user'].map((stop) => [event({ act: false, kind: 'stop', stop, otherId: null })]),
  ]
  for (const es of cases) {
    const line = c.line(es, ctx)
    assert.ok(line.length > 0, JSON.stringify(es))
    assert.ok(!/\{|null|undefined/.test(line), line)
  }
  for (const key of ['half-time', 'full-time', 'regular-end', 'extra-half-time', 'extra-end']) assert.match(c.say(key, ctx, { score: 'Roma Nova 1-0 Lugdunum' }), /1-0/)
})

test('a move the engine marked as a mistake is always told, with the clone who made it (WM-247)', () => {
  const c = createCommentary('mistakes')
  for (const mistake of ['back', 'box'] as const) {
    const lines = new Set(COMMENTARY_EN[`mistake.${mistake}`].map((l) => l.replace('{name}', 'C1')))
    for (let i = 0; i < 6; i++) {
      const line = c.line([event({ zone: mistake === 'back' ? 13 : 0, toZone: mistake === 'back' ? 1 : 2, mistake })], ctx)
      assert.ok(lines.has(line), `${mistake}: ${line}`)
    }
  }
})

test('a foul by the clone with the ball is told as the ball lost, then the foul (WM-168)', () => {
  const c = createCommentary('foul-lost')
  const linesOf = (key: string, name: string, other: string) =>
    new Set(COMMENTARY_EN[key].map((l) => l.replaceAll('{name}', name).replaceAll('{other}', other).replaceAll('{opp}', ctx.teams[1])))
  const act = (side: 'home' | 'away') => event({ kind: 'foul', side })
  const foul = (over: Partial<MatchEventView> = {}) => event({ act: false, kind: 'foul', side: 'home', cloneId: 1, otherId: 2, ...over })
  const contexts: [string, string, Partial<MatchEventView>][] = [
    ['foul.lost', 'foul', {}], ['foul.lost.danger', 'foul.danger', { zone: 1 }], ['foul.lost.penalty', 'foul.penalty', { penalty: true }],
  ]
  for (const [lost, plain, over] of contexts) {
    const want = linesOf(lost, 'C1', 'C2'), old = linesOf(plain, 'C1', 'C2')
    for (let i = 0; i < 8; i++) {
      const byBall = c.line([act('home'), foul(over)], ctx)
      assert.ok(want.has(byBall), `${lost}: ${byBall}`)
      const against = c.line([act('away'), foul(over)], ctx)
      assert.ok(old.has(against), `${plain}: ${against}`)
    }
  }
})

test('a shot that wins a corner is told as deflected, never as wide or over (UI-3152)', ui3152)

test('a key runs through all its lines before one repeats, and no line follows itself', () => {
  const c = createCommentary('repeat')
  for (const key of ['quiet.mid', 'goal.opener', 'distribute', 'lost.loose']) {
    const n = COMMENTARY_EN[key].length, vars = { name: 'A', other: 'B', gk: 'K', team: 'T', opp: 'O', lane: 'L', from: 'F', n: '2', score: 'S' }
    const seen: string[] = []
    for (let i = 0; i < 3 * n; i++) seen.push(c.say(key, ctx, vars))
    for (let r = 0; r < 3; r++) assert.equal(new Set(seen.slice(r * n, (r + 1) * n)).size, n, `${key} round ${r}`)
    for (let i = 1; i < seen.length; i++) assert.notEqual(seen[i], seen[i - 1], key)
  }
})

test('a keep from the FW line whose move goes back is never told as a dribble past the clone named, and one that stays on the FW line still can be', () => {
  const expected: Record<string, number[]> = {}
  for (const key of ['quiet.box', 'quiet.flank']) expected[key] = ANIM[key].flatMap((a, i) => (a === 'dribble' ? [i] : []))
  assert.deepEqual(DRIBBLE_LINES, expected)
  const c = createCommentary('g245')
  for (const [zone, toZone, key] of [[13, 7, 'quiet.box'], [12, 4, 'quiet.flank']] as const) {
    for (let i = 0; i < 200; i++) {
      const r = c.told([event({ minute: i + 2, zone, toZone })], ctx)
      if (r.key === key) assert.ok(!DRIBBLE_LINES[key].includes(r.variant), `${key} variant ${r.variant}`)
    }
  }
  const f = createCommentary('g245')
  const seen = Array.from({ length: 200 }, (_, i) => f.told([event({ minute: i + 2, zone: 13, toZone: 13 })], ctx))
  assert.ok(seen.some((r) => r.key === 'quiet.box' && r.variant === 3))
})

/** A followed match of the synthetic career's matchday 1 played minute by minute, each injury stop answered by the first bench clone. */
function followedMinutes(seed: string): MatchEventView[][] {
  const s = createCareer(syntheticPack(), { seed, userClubId: syntheticPack().league.clubIds[2], ...testUser(syntheticPack()) }) as Session
  const ok = (cmd: Command) => { const r = applyCommand(s, cmd); assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : r.rejection.code}`); return r.events }
  ok({ type: 'auto-complete-draft' })
  // AI clubs bid for the user's surplus clones from season 1; the user turns each bid down before the next window day
  while (s.world.phase.kind !== 'matchday') {
    for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') ok({ type: 'walk-away', negotiationId: d.negotiationId })
    ok({ type: 'advance-window-day' })
  }
  ok({ type: 'open-match' })
  const all: MatchEventView[] = []
  let from = 0
  while (s.match) {
    const v = runQuery(s, { type: 'match-state', from }) as MatchMinuteView
    all.push(...v.events); from = v.next
    if (v.stop?.waits) {
      const hurt = v.stop.clones.find((c) => c.place === 'injured')!, bench = v.stop.clones.find((c) => c.place === 'bench')
      ok({ type: 'substitute', outId: hurt.cloneId as CloneId, inId: bench ? bench.cloneId as CloneId : null })
      continue
    }
    if (ok({ type: 'advance-match', toMinute: nextMinute(v) }).some((e) => e.type === 'match-ended')) break
  }
  const groups = new Map<string, MatchEventView[]>()
  for (const e of all) { const k = `${e.minute}+${e.plus}`; groups.set(k, [...(groups.get(k) ?? []), e]) }
  return [...groups.values()]
}

test('a followed match reads one line a minute with every placeholder filled', () => {
  for (const seed of ['g16d-1', 'g16d-2']) {
    const c = createCommentary(seed), minutes = followedMinutes(seed)
    assert.ok(minutes.length >= 90, `${seed}: ${minutes.length} minutes`)
    let told = 0
    for (const es of minutes) {
      const line = c.line(es, ctx)
      assert.ok(!/\{|null|undefined/.test(line), line)
      if (line) told++
      if (process.env.G16D_PRINT && seed === 'g16d-1') console.log(`${es[0].minute}${es[0].plus ? '+' + es[0].plus : ''}' ${line}`)
    }
    assert.ok(told >= minutes.length - 2, `${seed}: ${told} of ${minutes.length} minutes told`)
  }
})
