// Executes specs/chain-matchup.tsv against packages/engine/src/chain.ts: WM-232's matchup term, each side's lean gain in the contest of
// the AM and FW lines, and the career played with the later rules at their neutral values. It reuses the helpers of the chain area's adapter; expected
// values are recomputed from WM-152, WM-154, WM-232 and constants.ts.
import assert from 'node:assert/strict'

import { WM151, WM152, WM154, applyCommand, createCareer, createWorld, pendingDecisions, worldHash, type Command, type Session, type World } from '../../packages/engine/src/index.ts'
import * as C from '../../packages/engine/src/chain.ts'
import * as K from '../../packages/engine/src/constants.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'
import { buildPackIndex } from '../../packages/engine/src/index.ts'
import { syntheticRuntimePack, testUser } from '../../packages/engine/test/synthetic-pack.ts'
import { withoutCoachRecords } from '../../packages/engine/test/coach-records.ts'
import { withoutLineupFills } from '../../packages/engine/test/lineup-fills-strip.ts'
import { withoutPenaltyMarks } from '../../packages/engine/test/report-marks.ts'
import { withoutSeasonAverage } from '../../packages/engine/test/season-average.ts'
import { GKZ, build, close, contestOf, line } from './chain.ts'

const logit = (p: number) => Math.log(p / (1 - p))

// The golden-1 career of golden.test.ts on the synthetic pack with no coach formation, so every coach draws his by WM-227, played with
// the constants MAT-109 sets to their neutral values. The hashes pin what no constant switches off: a rule that changes a world
// from createWorld on, or a window's deals, moves them and they are recorded again.
const synthetic = buildPackIndex(syntheticRuntimePack({ formations: false }), 'synthetic')
const MAIN_GOLDEN_1 = {
  // what makes the world at createWorld: the clubs' revenue, popularity and starting budgets (WM-43, WM-46, WM-104, WM-309), the academies' intakes (WM-37),
  // the boards and the coaches' reputations (WM-280–WM-285), and each AI club's stored eleven, the fewest clones Awkward and then the
  // highest total (WM-24)
  createWorld: '3c00b0068adbc1676a6ac223e524e97c',   // the AI's draft score with no drawn projection (WM-10, WM-11)
  // the summer window's deals: purchases on matchdays and pre-agreements (WM-109, WM-245), the summer upkeep (WM-42), a sale that waits
  // for the seller's replacement (WM-99, DEC-103), no approach to a clone who would refuse it (WM-97, DEC-106), the answers' draws
  // (WM-93, WM-94, WM-97, WM-109, WM-110, DEC-107), rival talks for one clone (WM-92), withdrawn offers (WM-258), listed clones
  // approached first (WM-109), open bench bids counted in the bench cover, asking prices the sellers hold to
  // (WM-93, WM-310), and the value a long injury lowers (WM-106)
  // the numbers of arrivals (WM-147), and in the matches the changes made only when play is stopped (WM-160, WM-161, WM-162)
  matchday1: '35952dd1918f6d17030428b54db970b1',
  // the AI clubs also open purchases of clones who joined their club this season on the matchdays after the winter window (WM-109)
  // a clone who never plays reads the level of the move lower (WM-97), and the boards' objectives read the last three seasons (WM-280)
  // a veteran asks 5% less for each year past 31 (WM-96)
  // the user's captains keep their places when one of them is left out of the eleven (WM-194)
  lastMatchday: 'c4ef4e339c6df3ced193e623e9c3ce58',
  // a season with starts for two clubs keeps its split (WM-148)
  // the rollover drops the ended season's news and keeps its moves in `World.transfers` (WM-113)
  rollover: '8e655cc91109d6d1bac5f86d1f535e49',      // a DNA cools down 3 seasons (WM-40)
  // WM-97's hearsDays and WM-108's savedFee are set back to 1 and 0, as before DEC-160; a free agent still hears several clubs
  // and chooses (WM-92, WM-97), a rule no constant switches off, so the hash moves with that rule (DEC-160)
  season2Day1: 'dc4c3ffb3930d4bf3112f6ff1bb1cae8',
}

/**
 * The hash of a world without its newspaper: publication changes nothing else (NWS-007), and createWorld has no press.
 * without each season record's `champions` either, which no result reads.
 * without the coaches' rows and records (WM-238), which no draw or result reads.
 * without each club's adaptation to its manager (WM-240), which MAT-109 holds at 255 so the coach term is WM-229's alone.
 * without the penalty marks of the results' goals, which only the newspaper's match report reads.
 * without each club's familiarity with the formations (WM-254), which MAT-109 holds out of the match and of the choice.
 * without the average rating of the clones' season rows (WM-148), which no draw or result reads.
 * MAT-109 holds the AI's pre-contracts out (WM-253); the user's career opens none.
 * and WM-255's terms, so an AI club's formation is WM-228's.
 * MAT-109 holds the AI's loans out (WM-275); the user's career opens none.
 * without the window day a renewal ended and why the clone refused it (WM-97, WM-98), which the world gained and no draw reads here.
 * without each club's mentality (WM-300), a key the world gained, which MAT-109 holds out of the match.
 * without the user's captain places (WM-194), kept beside the lineup's captains, which are the ones a match reads.
 */
const hashOf = (w: World): string => {
  // without the lineup fills (WM-24), which no draw or result reads.
  const { press: _, history, clubs, clones, ...rest } = withoutLineupFills(withoutSeasonAverage(withoutPenaltyMarks(withoutCoachRecords(w))))
  const seasons = history.seasons.map(({ champions: _c, ...s }) => s)
  const bare = Object.fromEntries(Object.entries(clubs).map(([k, { adaptation: _a, familiarity: _f, tactics: { mentality: _m, ...tactics }, captainPlaces: _p, ...c }]) => [k, { ...c, tactics }]))
  const plain = Object.fromEntries(Object.entries(clones).map(([k, { popularity: _p, ...c }]) => [k, c]))   // without the clones' popularity (WM-242)
  const market = rest.market && { ...rest.market, negotiations: rest.market.negotiations.map(({ endedDay: _d, refusal, ...n }) => (n.kind === 'renewal' || refusal === undefined ? n : { ...n, refusal })) }
  return worldHash({ ...rest, ...(market ? { market } : {}), clones: plain, clubs: bare, history: { ...history, seasons } } as World)
}

// golden.test.ts's career on one seed: the hashes after world creation, at matchday 1 and the last matchday of season 1, after the
// rollover and after day 1 of season 2's summer window.
function goldenCareer(seed: string, prepare: (s: Session) => void = () => {}): Record<string, string> {
  const apply = (s: Session, cmd: Command) => { const r = applyCommand(s, cmd); if (!r.ok) throw new Error(`${cmd.type} rejected: ${r.rejection.code}`) }
  // AI clubs bid for the user's surplus clones from season 1; as in golden.test.ts the user turns each bid down before the next window day,
  // and before each matchday, since they bid between the windows too
  const decline = (s: Session) => { for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') apply(s, { type: 'walk-away', negotiationId: d.negotiationId }) }
  const advance = (s: Session) => { decline(s); apply(s, { type: 'advance-window-day' }) }
  const userClubId = synthetic.league.clubIds[0]
  const out: Record<string, string> = { createWorld: hashOf(createWorld(synthetic, { seed, userClubId })) }
  const s = createCareer(synthetic, { seed, userClubId, ...testUser(synthetic) }) as Session
  prepare(s)
  apply(s, { type: 'auto-complete-draft' })
  while (s.world.phase.kind !== 'season-end') {
    const p = s.world.phase
    if (p.kind === 'matchday') { decline(s); apply(s, { type: 'play-matchday' }) }
    else advance(s)
    if (p.kind === 'matchday' && p.next === 1) out.matchday1 = hashOf(s.world)
  }
  out.lastMatchday = hashOf(s.world)
  apply(s, { type: 'continue' })
  out.rollover = hashOf(s.world)
  while (s.world.phase.kind === 'season-end') apply(s, { type: 'auto-draft-youth' })
  advance(s)
  out.season2Day1 = hashOf(s.world)
  return out
}

export const rows: RowExecutors = {
  'MAT-107'() {
    const b = build('mat-107'), m = C.openMatch(b.ctx())
    const expectGain = (what: string) => {
      for (let s = 0; s < 2; s++) {
        const S = m.sides[s], O = m.sides[1 - s]
        let g = 0
        for (let l = 0; l < 5; l++) {
          const adv = [0, 1, 2].map((k) => {
            const z = 3 * l + k, fz = C.FACE[z]
            return S.cover[z].reduce((t, i) => t + S.on[i] + S.lf[i], 0) / S.cover[z].length - WM151.cover * S.steps[z]
              - O.cover[fz].reduce((t, j) => t + O.off[j] + O.lf[j], 0) / O.cover[fz].length + WM151.cover * O.steps[fz]
          })
          const e = adv.map((a) => Math.exp(WM154.lean * a)), sum = e[0] + e[1] + e[2]
          for (let k = 0; k < 3; k++) g += (e[k] / sum - 1 / 3) * adv[k]
        }
        close(S.gain, g / 5, `${what}: side ${s}'s lean gain`, 1e-12)
      }
    }
    expectGain('kick-off')
    assert.ok(m.sides.every((S) => Math.abs(S.gain) > 1e-6), 'the lineups of the row lean somewhere')
    const fill = () => { for (const S of m.sides) S.gain = 7 }
    fill(); m.minute = 15; C.startMinute(m)
    assert.ok(m.sides.every((S) => S.gain === 7), 'no lean, no new gain at minute 15')
    m.minute = 16; C.startMinute(m); expectGain('minute 16')
    fill(); C.substitute(m, 0, 6, m.sides[0].bench[0], 'sub'); expectGain('after a substitution')
  },

  'MAT-108'() {
    const b = build('mat-108'), m = C.openMatch(b.ctx()), gains = [0.031, -0.012]
    close(K.WM232.size, 3.5, "WM-232's size"); close(WM152.gradient, 13, "WM-152's gradient")
    for (let s = 0; s < 2; s++) {
      for (let z = 0; z < GKZ; z++) {
        m.ball = s as 0 | 1; m.zone = z
        const S = m.sides[s], O = m.sides[1 - s], i = S.cover[z][0], j = O.cover[C.FACE[z]][0]
        S.gain = 0; O.gain = 0
        const flat = logit(C.contest(m, i, j))
        S.gain = gains[s]; O.gain = gains[1 - s]
        const want = line(z) >= 4 ? WM152.gradient * K.WM232.size * (gains[s] - gains[1 - s]) : 0
        close(logit(C.contest(m, i, j)) - flat, want, `side ${s}, zone ${z}: the term`)
        close(C.contest(m, i, j), contestOf(m, i, j), `side ${s}, zone ${z}: WM-152's formula with the term`)
      }
    }
  },

  'MAT-109'() {
    const W232 = K.WM232 as { size: number }, W152 = WM152 as { gradient: number }, W175 = K.WM175 as { kScale: number }
    const was = [W232.size, W152.gradient, W175.kScale] as const, wasC = [...C.CONV]
    const W108 = K.WM108 as unknown as { savedFee: number }, was108 = W108.savedFee
    W108.savedFee = 0   // WM-108's saved fee for a free agent adds nothing to the wage room
    const W97h = K.WM97 as unknown as { hearsDays: number }, was97h = W97h.hearsDays
    W97h.hearsDays = 1   // a free agent answers the day after his offer opened, as before DEC-160 (WM-97)
    // WM-174's lane factors at 1, so a lost contest's throw-in rate is its line's alone
    const W174 = K.WM174 as unknown as { centre: number[]; wide: number[]; shared: number }, was174 = { centre: W174.centre, wide: W174.wide, shared: W174.shared }
    W174.centre = [1, 1, 1, 1, 1]; W174.wide = [1, 1, 1, 1, 1]
    W174.shared = 1   // WM-174's throw-ins read WM-152's shared balance half again
    const W171 = K.WM171 as unknown as { scale: number }, was171 = W171.scale
    W171.scale = 0.80   // WM-171's penalty scale
    const W234 = K.WM234 as unknown as Record<'style' | 'card' | 'matchup' | 'subStep' | 'shift', number>, was234 = { ...W234 }
    W232.size = 0; W152.gradient = 11.75; W175.kScale = 1.76
    C.CONV.forEach((c, i) => { if (c !== 0) C.CONV[i] = Math.round((c + 0.035 - 0.07 + (i >= 12 ? 0.25 : 0)) * 1000) / 1000 }) // each cell's c without DEC-142's rise, the FW line's 0.25 higher
    Object.assign(W234, { style: 0, card: 0, matchup: 0, subStep: 0, shift: 0 })   // WM-234's terms off
    const W106 = K.WM106 as unknown as { exp: number; max: number; line: readonly number[] }, was106 = { exp: W106.exp, max: W106.max, line: W106.line }
    Object.assign(W106, { exp: 6, max: Infinity, line: [1, 1, 1, 1, 1, 1] })   // WM-106's curve without the value bands; one scale for every line (WM-106, WM-84)
    const W240 = K.WM240 as unknown as { start: number; arrival: number }, was240 = { ...W240 }
    Object.assign(W240, { start: 255, arrival: 255 })   // every club fully adapted, so WM-229's knowledge term is whole
    const W244 = K.WM244 as unknown as { base: number; per: number; club: number }, was244 = { ...W244 }
    Object.assign(W244, { base: 1, per: 0, club: 0 })   // WM-244's popularity factor 1 and no signing step
    const W41 = K.WM41 as unknown as { max: number }, was41 = W41.max
    W41.max = 30   // WM-41's maximum at 30 (WM-41, WM-67, WM-109)
    const W109 = K.WM109 as unknown as { joinLead: number; buyAge: { at: readonly number[]; points: readonly number[]; per: number } }, was109 = W109.joinLead, wasBuyAge = W109.buyAge
    W109.buyAge = { ...wasBuyAge, points: [0, 0, 0] }   // a stronger club's gain reads no age (WM-109, DEC-153)
    W109.joinLead = 8   // an upgrade joins another club's talks 8 points ahead (WM-109)
    const W254 = K.WM254 as unknown as { term: number; choice: number }, was254 = { ...W254 }
    Object.assign(W254, { term: 0, choice: 0 })   // the squad's familiarity out of the coach term and of WM-228's choice (WM-254)
    const W184 = K.WM184 as unknown as { header: number }, was184 = W184.header
    W184.header = 0.185   // a wide chance a header at 0.185 (WM-184)
    const W253 = K.WM253 as unknown as { weakest: number }, was253 = W253.weakest
    W253.weakest = 0   // the AI reads no slot for a pre-contract, so it signs none (WM-253)
    const W255 = K.WM255 as unknown as { cover: number; matchup: number; preferred: number }, was255 = { ...W255 }
    Object.assign(W255, { cover: 0, matchup: 0, preferred: 0 })   // an AI club's kick-off formation is WM-228's, its opponent out of it (WM-255)
    const W275 = K.WM275 as unknown as { joinStarter: number; joinCover: number; joinReserve: number }, was275 = { ...W275 }
    Object.assign(W275, { joinStarter: 2, joinCover: 2, joinReserve: 2 })   // no chance of joining reaches 2, so the AI borrows no clone (WM-275)
    const W79 = K.WM79 as unknown as { load: number }, was79 = W79.load
    W79.load = 14   // a whole match at 14 condition points (WM-79, WM-159)
    const W78 = K.WM78.keeper as unknown as { load: number; staminaRef: number }, was78 = { ...W78 }
    Object.assign(W78, { load: 1, staminaRef: 165 })   // a keeper's load as an outfield clone's, no role term and the reference of 165 (WM-78)
    const W173 = K.WM173 as unknown as { offset: Record<'penalty' | 'freeKickShot' | 'corner', Record<'CB' | 'FB' | 'MF' | 'FW', number>> }, was173 = W173.offset
    W173.offset = { penalty: { CB: 0, FB: 0, MF: 0, FW: 0 }, freeKickShot: { CB: 0, FB: 0, MF: 0, FW: 0 }, corner: { CB: 0, FB: 0, MF: 0, FW: 0 } }   // the user's auto-pick ranks takers by the attribute alone (WM-173)
    // WM-300's terms at 0, no break (WM-302) and no one-on-one among the ordinary chances (WM-304), WM-171's scale at
    // 0.80 (set above) and the FW line's c 0.25 higher with the headers' lift at 0 (WM-155, WM-184)
    const W300 = K.WM300 as unknown as Record<'own' | 'header' | 'corner' | 'conceded', number>, was300 = { ...W300 }
    Object.assign(W300, { own: 0, header: 0, corner: 0, conceded: 0 })
    const W302 = (K.WM302 as unknown as { p: Record<'MF' | 'AM' | 'FW', number> }).p, was302 = { ...W302 }
    Object.assign(W302, { MF: 0, AM: 0, FW: 0 })
    const W304 = K.WM304 as unknown as { share: number }, was304 = W304.share
    W304.share = 0
    const W184l = K.WM184 as unknown as { lift: number }, was184l = W184l.lift
    W184l.lift = 0
    const W199 = K.WM199 as unknown as { lead: number; max: number }, was199 = { lead: W199.lead, max: W199.max }
    Object.assign(W199, { lead: 0.3, max: 2 })   // two goals ahead cut twice, 0.3 a goal (WM-199)
    const W97 = K.WM97 as unknown as { strengthPer: number; division: number; levelAge: { at: readonly number[]; w: readonly number[] } }
    const was97 = { strengthPer: W97.strengthPer, division: W97.division, levelAge: W97.levelAge }
    // WM-97's level by popularity alone, its age weight 0.8 up to 23, 1 between, 0.6 from 30 (whole ages)
    Object.assign(W97, { strengthPer: Infinity, division: 0, levelAge: { at: [23, 24, 29, 30], w: [0.8, 1, 1, 0.6] } })
    const W95 = K.WM95 as unknown as { reservePct: number }, was95 = W95.reservePct
    // WM-95's line with no free budget
    W95.reservePct = Infinity
    const W100 = K.WM100 as unknown as { equalPct: number; popularityPct: number; meritPct: number }, was100 = { equalPct: W100.equalPct, popularityPct: W100.popularityPct, meritPct: W100.meritPct }
    Object.assign(W100, { equalPct: 85, popularityPct: 5, meritPct: 10 })   // WM-100's split at 85, 5 and 10
    const W198 = K.WM198 as { score: number }, was198 = W198.score
    W198.score = 0.03   // WM-198's term at 0.03
    const WY = K.WM97 as unknown as { unsettledFrom: number; firstContract: number }, wasY = { unsettledFrom: WY.unsettledFrom, firstContract: WY.firstContract }
    Object.assign(WY, { unsettledFrom: 0, firstContract: 1 })   // a clone of any age may refuse for his place, and a first contract asks no less (WM-97)
    const W98 = K.WM98 as unknown as { retryDays: number }, was98 = W98.retryDays
    W98.retryDays = Infinity   // a failed renewal opens no more in its window (WM-98)
    const WR = K.WM97 as unknown as { placeRefusal: { most: number; least: number } }, wasR = WR.placeRefusal
    WR.placeRefusal = { most: 1, least: 1 }   // a clone who plays too little always refuses (WM-97)
    const fwMove = K.PRIORS.fwMove as unknown as { centre: readonly number[]; wide: readonly number[] }, wasMove = { ...fwMove }
    Object.assign(fwMove, { centre: K.PRIORS.lineMove[5], wide: K.PRIORS.lineMove[5] })   // WM-153's one FW row for the three zones
    // WM-233: the user's manager reads developing and motivating 0 here, not his legend's
    const before90 = (s: Session) => { s.world.userManager!.develop = 0; s.world.userManager!.motivate = 0 }
    try { assert.deepEqual(goldenCareer('golden-1', before90), MAIN_GOLDEN_1) } finally { Object.assign(WY, wasY); WR.placeRefusal = wasR; W98.retryDays = was98; W232.size = was[0]; W152.gradient = was[1]; W175.kScale = was[2]; wasC.forEach((c, i) => { C.CONV[i] = c }); Object.assign(W174, was174); W171.scale = was171; Object.assign(W234, was234); Object.assign(W106, was106); Object.assign(W240, was240); Object.assign(W244, was244); W41.max = was41; W109.joinLead = was109; W109.buyAge = wasBuyAge; Object.assign(W254, was254); W184.header = was184; W253.weakest = was253; Object.assign(W255, was255); W79.load = was79; Object.assign(W78, was78); W173.offset = was173; Object.assign(W97, was97); W95.reservePct = was95; Object.assign(W275, was275); Object.assign(W300, was300); Object.assign(W302, was302); W304.share = was304; W184l.lift = was184l; Object.assign(W199, was199); Object.assign(W100, was100); Object.assign(fwMove, wasMove); W198.score = was198; W108.savedFee = was108; W97h.hearsDays = was97h }
  },
}
