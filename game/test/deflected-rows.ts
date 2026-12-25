// UI-3152: how the commentary tells a shot that wins a corner, the ball touched last by the other side. The events are hand-built,
// a shot of each kind that the engine ends with a corner. Run by commentary.test.ts and by specs/adapters/game-ui-matchpage.ts.
import assert from 'node:assert/strict'

import { COMMENTARY_EN } from '../src/i18n/commentary.en.ts'
import { createCommentary, type CommentaryCtx } from '../src/i18n/commentary.ts'
import type { MatchEventView } from '../src/worker/protocol.ts'

const event = (over: Partial<MatchEventView>): MatchEventView => ({
  minute: 30, plus: 0, act: true, kind: 'keep', side: 'home', zone: 7, cloneId: 1, otherId: 2, toSide: 'home', toZone: 7,
  shooterId: null, makerId: null, keeperId: null, takerId: null, ownBy: null, setPiece: null, shot: null, freeKick: null, restart: null, injury: null, stop: null,
  woodwork: false, penalty: false, minutes: null, score: [0, 0], ratings: [], place: 0, delivery: null, cause: null, rebound: false,
  afterWoodwork: false, stats: [], freeKickZone: null, slide: false, mistake: null,
  counter: false, oneOnOne: null, rounded: null, mentality: [],
  ...over,
})
const ctx: CommentaryCtx = { teams: ['Roma Nova', 'Lugdunum'], name: (id) => (id === null ? null : `C${id}`) }

/** UI-3152: a shot that wins a corner has its own line, by the kind of shot, which never says it goes wide or over and names no defender. */
export function ui3152(): void {
  const c = createCommentary('g295')
  const base = { kind: 'wide', shooterId: 5 }
  const cases: { name: string; ev: MatchEventView; key: string; old: string }[] = [
    { name: 'open', ev: event({ ...base, shot: 'open', zone: 13, restart: 'corner' }), key: 'deflected.near', old: 'wide.near' },
    { name: 'long', ev: event({ ...base, shot: 'long', zone: 7, restart: 'corner' }), key: 'deflected.far', old: 'wide.far' },
    { name: 'header', ev: event({ ...base, shot: 'header', zone: 13, restart: 'corner' }), key: 'deflected.header', old: 'wide.header' },
    { name: 'free kick', ev: event({ ...base, shot: 'free-kick', zone: 13, restart: 'corner' }), key: 'deflected.free-kick', old: 'wide.free-kick' },
    { name: 'penalty', ev: event({ ...base, shot: 'penalty', zone: 13, keeperId: 9, restart: 'corner' }), key: 'deflected.penalty', old: 'wide.penalty' },
    { name: 'penalty without keeper', ev: event({ ...base, shot: 'penalty', zone: 13, keeperId: null, restart: 'corner' }), key: 'deflected.near', old: 'wide.penalty' },
    { name: 'one-on-one shot', ev: event({ ...base, shot: 'open', zone: 13, oneOnOne: 'shot', keeperId: 9, restart: 'corner' }), key: 'one-on-one.deflected', old: 'one-on-one.wide' },
    { name: 'rounded shot', ev: event({ ...base, shot: 'open', zone: 13, oneOnOne: 'round', rounded: 'shot', keeperId: 9, restart: 'corner' }), key: 'rounded.deflected', old: 'rounded.shot' },
    { name: 'woodwork', ev: event({ ...base, shot: 'open', zone: 13, woodwork: true, restart: 'corner' }), key: 'woodwork.corner', old: 'woodwork.near' },
  ]
  for (const x of cases) {
    const lines = COMMENTARY_EN[x.key]
    assert.ok(lines && lines.length >= 3, `${x.name}: ${x.key} has ${lines ? lines.length : 0} lines`)
    for (const l of lines) {
      assert.doesNotMatch(l, /\bwide\b|\bover\b|no danger|off target|the stand/i, `${x.key}: ${l}`)
      assert.ok(!l.includes('{other}'), `${x.key} names a defender: ${l}`)
    }
    assert.equal(c.told([x.ev], ctx).key, x.key, x.name)
    for (let i = 0; i < 6; i++) {
      const r = c.told([x.ev], ctx)
      assert.equal(r.key, x.key, `${x.name} telling ${i}`)
      assert.ok(!/\{|null|undefined/.test(r.text), `${x.name}: ${r.text}`)
    }
    // the engine reports the corner while the action is played and the shot at its end: the line tells the shot first
    const line = c.told([event({ act: false, kind: 'corner' }), x.ev], ctx).text, at = line.search(/corner/i)
    assert.ok(at > 0 && line.indexOf('C5') < at, `${x.name}: the corner is told before its shot: ${line}`)
    assert.equal(c.told([{ ...x.ev, restart: 'goal-kick' }], ctx).key, x.old, `${x.name} goal kick`)
  }
  for (const key of ['deflected.near', 'deflected.far', 'deflected.header', 'deflected.free-kick']) {
    for (const l of COMMENTARY_EN[key] ?? []) assert.ok(!l.includes('{gk}'), `${key} names the keeper: ${l}`)
  }
  for (const l of COMMENTARY_EN['rounded.deflected'] ?? []) assert.ok(!l.includes('{other}'), `rounded.deflected names a defender: ${l}`)
}
