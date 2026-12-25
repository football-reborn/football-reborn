// MEN-004, MEN-005 (WM-300, WM-301): the sixth slider's effect on the match chain and the AI's in-match mentality.
import assert from 'node:assert/strict'

import {
  NEUTRAL_TACTICS, followMatch, matchTactics, setMatchTactics, stopFollowed, worldHash,
  type MatchState,
} from '../src/index.ts'
import * as C from '../src/chain.ts'
import * as K from '../src/constants.ts'
import * as AI from '../src/ai/sliders.ts'
import { build, close, cur, EPS, lane, line, script } from '../../../specs/adapters/chain.ts'

const tactics = (mentality: number) => ({ ...NEUTRAL_TACTICS, mentality } as any)

function matchFor(seed: string, homeLevel: number, awayLevel: number, opts: { homeAi?: boolean; awayAi?: boolean; homeMentAi?: boolean; awayMentAi?: boolean } = {}) {
  const b = build(seed)
  const base = b.ctx()
  const home = { ...base.home, ai: opts.homeAi ?? false, aiMentality: opts.homeMentAi ?? false, tactics: tactics(homeLevel) } as any
  const away = { ...base.away, ai: opts.awayAi ?? false, aiMentality: opts.awayMentAi ?? false, tactics: tactics(awayLevel) } as any
  const ctx = { ...base, home, away } as any
  const m = C.openMatch(ctx)
  m.koAct = -1
  m.minute = 10
  m.plus = 0
  m.acts = 0
  for (const S of m.sides) for (const a of S.xi) if (a) { a.nc = 0; a.cm = 0; a.foulMult = 1 }
  return { b, m }
}

function coverDraws(m: any, zz: number): number[] {
  const S = m.sides[m.ball], O = m.sides[1 - m.ball]
  return [...(S.cover[zz].length > 1 ? [0] : []), ...(O.cover[C.FACE[zz]].length > 1 ? [0] : [])]
}

function chanceP(m: any, b: any, zz: number, dS: number): number {
  const S = m.sides[m.ball], O = m.sides[1 - m.ball]
  const a = S.xi[S.cover[zz][0]]
  const l = line(zz)
  const flair = l === 4 ? Math.log(cur(b.d, a.id, 'flair') / b.means.flair) : 0
  return C.chanceP(zz, m.tempo * S.gm * (1 + K.WM300.own * dS), C.clockFactor(m.minute, m.plus), O.goals - S.goals, S.det, flair, S.men - O.men)
}

function runChance(m: any, zz: number, v: number, wide: boolean, headerDraw = 0.999): void {
  m.ball = 0
  m.zone = zz
  m.sides[0].goals = 0
  m.sides[1].goals = 0
  const draws = [...coverDraws(m, zz), 0, 0, 0, 0.999999, v, ...(wide ? [headerDraw] : [])]
  script(m, draws, 0.5)
  C.action(m)
}

/** MEN-004 (WM-300): the home side's chance rate, header share and corner threshold move with its mentality; the contest,
 * foul and throw-in thresholds and the away side's chances do not. */
export function men004(): void {
  assert.deepEqual(K.WM300, { own: 0.07, header: 0.07, corner: 0.07, conceded: 0.47 })
  const b = build('men-004')
  const zones = ['CFW', 'LFW', 'CAM', 'LMF'] as const

  // The home side's chance probability: WM-155 and WM-177 both move by 1 + 0.07 × (level − 3).
  for (const level of [1, 2, 3, 4, 5]) {
    for (const slot of zones) {
      const { m } = matchFor('men-004', level, 3)
      m.ball = 0
      const zz = C.zoneOf(slot)
      m.zone = zz
      const p = chanceP(m, b, zz, level - 3)
      runChance(m, zz, p - EPS, lane(zz) !== 1)
      assert.equal(m.sides[0].shots, 1, `zone ${slot}, level ${level}: a chance just below p`)
      const { m: m2 } = matchFor('men-004', level, 3)
      runChance(m2, zz, p + EPS, lane(zz) !== 1)
      assert.equal(m2.sides[0].shots, 0, `zone ${slot}, level ${level}: no chance just above p`)
    }
  }

  // The wide header share is 0.218 × the same factor.
  const lfw = C.zoneOf('LFW')
  for (const level of [1, 2, 3, 4, 5]) {
    const { m } = matchFor('men-004', level, 3)
    const p = chanceP(m, b, lfw, level - 3)
    const h = K.WM184.header * (1 + K.WM300.header * (level - 3))
    const { m: below } = matchFor('men-004', level, 3)
    runChance(below, lfw, p - EPS, true, h - EPS)
    assert.equal(below.counts.headersOpen, 1, `level ${level}: header just below the share`)
    const { m: above } = matchFor('men-004', level, 3)
    runChance(above, lfw, p - EPS, true, h + EPS)
    assert.equal(above.counts.headersOpen, undefined, `level ${level}: no header just above the share`)
    assert.equal(above.sides[0].shots, 1, `level ${level}: the chance is still an open shot`)
  }

  // The corner term of a won contest moves, while its foul and throw-in thresholds do not.
  for (let l = 1; l <= 5; l++) {
    const base = C.wonRates(l, 1, null)
    const baseLost = C.lostRates(l, 1, null, true)
    for (const level of [1, 2, 3, 4, 5]) {
      const cornerM = 1 + K.WM300.corner * (level - 3)
      const r = C.wonRates(l, 1, null, cornerM)
      close(r[0], base[0], `line ${l}, level ${level}: foul threshold`)
      close(r[1], base[1], `line ${l}, level ${level}: throw-in threshold`)
      close(r[2], base[1] + (base[2] - base[1]) * cornerM, `line ${l}, level ${level}: corner threshold`)
      assert.deepEqual(C.lostRates(l, 1, null, true), baseLost, `line ${l}, level ${level}: lost thresholds`)
    }
  }

  // The contest itself does not move with mentality.
  const contestAt = (level: number) => {
    const { m } = matchFor('men-004', level, 3)
    const zz = C.zoneOf('CFW')
    m.ball = 0
    m.zone = zz
    const S = m.sides[0], O = m.sides[1]
    return C.contest(m, S.cover[zz][0], O.cover[C.FACE[zz]][0])
  }
  const c3 = contestAt(3)
  for (const level of [1, 2, 4, 5]) assert.equal(contestAt(level), c3, `level ${level}: contest`)

  // The away side's chances stay at its own level 3 whatever the home level.
  const awayP = (homeLevel: number) => {
    const { m } = matchFor('men-004', homeLevel, 3)
    m.ball = 1
    const zz = C.zoneOf('CFW')
    m.zone = zz
    return chanceP(m, b, zz, 0)
  }
  const awayBase = awayP(3)
  for (const homeLevel of [1, 2, 4, 5]) close(awayP(homeLevel), awayBase, `home level ${homeLevel}: away chance`)
  const { m: awayBelow } = matchFor('men-004', 5, 3)
  awayBelow.ball = 1
  awayBelow.zone = C.zoneOf('CFW')
  const zzAway = awayBelow.zone
  script(awayBelow, [...coverDraws(awayBelow, zzAway), 0, 0, 0, 0.999999, awayBase - EPS, 0.999], 0.5)
  C.action(awayBelow)
  assert.equal(awayBelow.sides[1].shots, 1, 'the away side takes its chance just below its p')
}

function freshMinute(seed: string, home: any, away: any, minute: number, awayGoals = 1): MatchState {
  const b = build(seed)
  const base = b.ctx()
  const mk = (side: any, o: any) => ({ ...side, ...o, aiMentality: o.mentAi, tactics: tactics(o.level ?? 4) } as any)
  const ctx = { ...base, home: mk(base.home, home), away: mk(base.away, away) } as any
  const m = C.openMatch(ctx)
  m.minute = minute
  m.plus = 0
  m.trace = []
  m.user = -1
  m.place = 0
  m.koAct = -1
  m.sides[0].goals = 0
  m.sides[1].goals = awayGoals
  for (const S of m.sides) {
    S.autoSubs = false
    S.gm = 0
    for (const a of S.xi) if (a) { a.nc = 0; a.cm = 0; a.foulMult = 0 }
  }
  return m
}

function levelsOf(m: MatchState, home: any, away: any): void {
  const expect = [
    home.mentAi ? AI.aiMentality(home.level ?? 4, m.sides[1].goals - m.sides[0].goals, m.minute) : (home.level ?? 4),
    away.mentAi ? AI.aiMentality(away.level ?? 4, m.sides[0].goals - m.sides[1].goals, m.minute) : (away.level ?? 4),
  ]
  assert.equal(C.mentalityLevel(m, 0), expect[0], 'home mentality in play')
  assert.equal(C.mentalityLevel(m, 1), expect[1], 'away mentality in play')
  C.startMinute(m)
  C.playMinute(m)
  const actions = m.trace!.filter((e) => e.act)
  assert.ok(actions.length > 0, 'the minute played actions')
  for (const e of actions) assert.deepEqual((e as any).mentality, expect, `action mentality at minute ${m.minute}`)
}

/** MEN-005 (WM-301): aiMentality's score/minute table, and the side's fixed, manager-led, delegated and fixed-by-harness levels in a match. */
export function men005(): void {
  assert.deepEqual(K.WM301, { bands: [60, 75], behind2: [0, 0, 1], behind1: [0, 1, 2], level: [0, 0, 0], ahead1: [-1, -1, -2], ahead2: [-1, -1, -1] })
  const minutes = [1, 45, 60, 61, 75, 76, 90, 120]
  for (const base of [1, 3, 5]) for (let behind = -3; behind <= 3; behind++) for (const minute of minutes) {
    const band = minute <= K.WM301.bands[0] ? 0 : minute <= K.WM301.bands[1] ? 1 : 2
    const row = behind >= 2 ? K.WM301.behind2 : behind === 1 ? K.WM301.behind1 : behind === 0 ? K.WM301.level : behind === -1 ? K.WM301.ahead1 : K.WM301.ahead2
    const want = Math.min(5, Math.max(1, base + row[band]))
    assert.equal(AI.aiMentality(base, behind, minute), want, `aiMentality(${base}, ${behind}, ${minute})`)
  }

  const b = build('men-005')
  const [homeId, awayId] = [b.ctx().fixture.homeId, b.ctx().fixture.awayId]
  const stored = JSON.stringify([b.w.clubs[homeId].tactics, b.w.clubs[awayId].tactics])
  const h0 = worldHash(b.w)

  // matchTactics carries aiMentality: AI, the user's own, delegated, and the harness's fixed tactics.
  const own = tactics(4), style = tactics(4)
  const ai = matchTactics(b.d, homeId, b.lineups[homeId], b.means as any, true, own, undefined, style, false) as any
  assert.equal(ai.aiMentality, true, 'an AI side plays its manager\'s rule')
  assert.equal(ai.tactics.mentality, 4)
  const userOwn = matchTactics(b.d, homeId, b.lineups[homeId], b.means as any, false, own, undefined, null, false) as any
  assert.equal(userOwn.aiMentality, false, 'the user\'s own sliders are fixed')
  assert.equal(userOwn.tactics.mentality, 4)
  const delegated = matchTactics(b.d, homeId, b.lineups[homeId], b.means as any, false, own, undefined, style, true) as any
  assert.equal(delegated.aiMentality, true, 'the user\'s side left to his manager plays the rule')
  const fixed = matchTactics(b.d, homeId, b.lineups[homeId], b.means as any, true, own, { clubId: homeId, tactics: own }, style, false) as any
  assert.equal(fixed.aiMentality, false, 'the harness\'s fixed tactics do not play the rule')
  assert.equal(fixed.tactics.mentality, 4)

  // An AI side at 4 behind 1 at minute 70 plays 5; its opponent ahead plays 3.
  const aiMatch = freshMinute('men-005', { level: 4, ai: true, mentAi: true }, { level: 4, ai: true, mentAi: true }, 70)
  levelsOf(aiMatch, { level: 4, mentAi: true }, { level: 4, mentAi: true })

  // The user's side at 4 with its own tactics plays 4 throughout.
  const userMatch = freshMinute('men-005', { level: 4, ai: false, mentAi: false }, { level: 4, ai: false, mentAi: false }, 70)
  levelsOf(userMatch, { level: 4, mentAi: false }, { level: 4, mentAi: false })

  // The user's side with its tactics left to its manager at 4 plays the rule.
  const delegatedMatch = freshMinute('men-005', { level: 4, ai: false, mentAi: true }, { level: 4, ai: true, mentAi: true }, 70)
  levelsOf(delegatedMatch, { level: 4, mentAi: true }, { level: 4, mentAi: true })

  // The harness's fixed tactics at 4 stay 4.
  const fixedMatch = freshMinute('men-005', { level: 4, ai: true, mentAi: false }, { level: 4, ai: true, mentAi: true }, 70)
  levelsOf(fixedMatch, { level: 4, mentAi: false }, { level: 4, mentAi: true })

  // A delegated side, after set-tactics at a stop at minute 72, plays the level set for the rest of the match.
  const { m: dm } = matchFor('men-005', 4, 4, { homeMentAi: true, awayMentAi: true })
  dm.minute = 72
  dm.plus = 0
  dm.sides[0].goals = 0
  dm.sides[1].goals = 1
  for (const S of dm.sides) { S.autoSubs = false; S.gm = 0; for (const a of S.xi) if (a) { a.nc = 0; a.cm = 0; a.foulMult = 0 } }
  const f = followMatch(dm, 0, false)
  assert.equal(C.mentalityLevel(dm, 0), 5, 'the delegated side behind 1 at minute 72 plays 5 before the stop')
  stopFollowed(f)
  setMatchTactics(f, tactics(2))
  assert.equal(C.mentalityLevel(dm, 0), 2, 'set-tactics fixes the level at the stop')
  assert.equal((dm.sides[0] as any).mentAi, false, 'the user\'s side no longer plays the manager\'s rule')
  dm.trace = []
  dm.place = 0
  C.startMinute(dm)
  C.playMinute(dm)
  const acts = dm.trace!.filter((e) => e.act)
  assert.ok(acts.length > 0, 'actions after the stop')
  for (const e of acts) assert.equal((e as any).mentality[0], 2, 'the fixed level for the rest of the match')

  // No stored club tactics moved.
  assert.equal(JSON.stringify([b.w.clubs[homeId].tactics, b.w.clubs[awayId].tactics]), stored, 'stored tactics')
  assert.equal(worldHash(b.w), h0, 'the world did not move')
}
