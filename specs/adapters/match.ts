// Executes specs/match.tsv against packages/engine (lineups, team strength, the seeded match). Values
// come from each row's `when` and from constants.ts; expected numbers are recomputed here from the WM
// formulas, never read back from the engine.
import { clubsChanged } from '../../packages/engine/src/club-index.ts'   // a fixture that moves clones by hand drops the club index
import assert from 'node:assert/strict'
import fs from 'node:fs'

import {
  ATTR_INDEX, WM2, WM18, WM20, WM21, WM22, WM23, WM25, WM254, WM26, WM27, WM28, WM30, WM31, WM32, WM68, WM75, WM78, WM80,
  advanceMatch, buildDerived, buildPackIndex, chainMeans, clubStrength, conditionFactor, injuryConditionMult, createClone, createWorld,
  currentAttributes, deriveClone, finishMatch, FORMATION_IDS, formationLineup, halfRating, inMatchFactor, inMatchLoad, injuryDuration,
  injuryProbability, matchFactorOf, NEUTRAL_TACTICS, offence, managersOf, openingLineups, openMatch, openSession, phaseRatings, pickBench, playMatch,
  proficiency, proficiencyFactor, resistance, settleMatch, slotValue, startSeason, stream, teamPhases, autoLineup, validateLineup, worldHash,
  SLOTS, SLOT_INDEX, WM192, WM193, WM195, learnedLevel, learningNeed, proficiencyBand, proficiencyFactorOf, proficiencyValue,
  WM53, WM54, WM55, WM79, WM159, WM178, WM207, NEUTRAL_FIT, aiTactics, applyCommand, flexMult, goalMultipliers, injuryMultiplier, matchTactics,
  playMatchday, pressingLoad, pressLost, sliderFit, styleKeep,
  type Clone, type CloneId, type ClubId, type Derived, type FitSet, type FormationId, type LeagueMeans, type Lineup, type MatchContext,
  type MatchState, type PhaseRatings, type Slot, type SliderLevel, type SliderMeans, type Tactics, type World,
} from '../../packages/engine/src/index.ts'
import { chainMatch, expectedGoals, formulaOdds } from '../../packages/engine/harness/metrics.ts'
import * as CH from '../../packages/engine/src/chain.ts'
import { slotLine, slotSide } from '../../packages/engine/src/positions.ts'
import { syntheticRuntimePack } from '../../packages/engine/test/synthetic-pack.ts'
import { build as buildChain, synthetic as chainPack } from './chain.ts'
import type { RowExecutors, SpecRow } from '../../scripts/conformance.ts'
import { mat113, mat114, mat115, mat116, mat117, mat117e, mat118 } from '../../packages/engine/test/followed-rows.ts'

const NAME = { firstName: 'Test', dnaCode: 'TST', generation: 1 }

const synthetic = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const CLUBS = synthetic.league.clubIds

function when(row: SpecRow): Map<string, string> {
  return new Map(row.when.split('; ').map((p) => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]))
}
const need = (m: Map<string, string>, k: string) => {
  const v = m.get(k)
  assert.ok(v !== undefined, `when cell has no ${k}=`)
  return v
}
const close = (a: number, b: number, what: string, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${what}: ${a} vs ${b}`)

function setup(seed: string): { w: World; d: Derived; means: LeagueMeans } {
  const w = createWorld(synthetic, { seed, userClubId: CLUBS[0] })
  const d = buildDerived(w)
  return { w, d, means: openingLineups(w, d).means }
}
const squad = (w: World, club: ClubId) => Object.values(w.clones).filter((c) => c.clubId === club && w.season - c.birthSeason >= 16)
const ageIn = (w: World, c: Clone) => w.season - c.birthSeason
const slotsOf = (l: Lineup): readonly Slot[] => WM18.formations[l.formation]

// Σ slot value × match factor (+ the WM-75 bonus) of a lineup as played.
function lineupTotal(w: World, d: Derived, l: Lineup, bonus: boolean): number {
  return l.starters.reduce((s, id, i) => s + slotValue(d, id, slotsOf(l)[i]) * matchFactorOf(w, d, id)
    + (bonus && ageIn(w, w.clones[id]) <= WM75.youthMaxAge ? WM75.bonus : 0), 0)
}

// WM-20: Awkward is a proficiency value below 85, band 1.
const awkward = (c: Clone, slot: Slot): boolean => proficiencyBand(proficiencyValue(c, slot)) === 1

// Lexicographic exhaustive search of an assignment of `ids` to `slots` (dynamic programming over used-clone masks):
// the fewest Awkward fills, and the highest total among assignments with that many.
function exhaustiveLex(
  value: (id: CloneId, slot: Slot) => number,
  isAwkward: (id: CloneId, slot: Slot) => boolean,
  ids: CloneId[],
  slots: readonly Slot[],
): { awkward: number; total: number } {
  let layer = new Map<number, { awkward: number; total: number }>([[0, { awkward: 0, total: 0 }]])
  for (const slot of slots) {
    const next = new Map<number, { awkward: number; total: number }>()
    for (const [mask, state] of layer) {
      ids.forEach((id, j) => {
        if (mask & (1 << j)) return
        const m = mask | (1 << j)
        const awkwardCount = state.awkward + (isAwkward(id, slot) ? 1 : 0)
        const total = state.total + value(id, slot)
        const cur = next.get(m)
        if (!cur || awkwardCount < cur.awkward || (awkwardCount === cur.awkward && total > cur.total)) {
          next.set(m, { awkward: awkwardCount, total })
        }
      })
    }
    layer = next
  }
  let best: { awkward: number; total: number } | null = null
  for (const state of layer.values()) {
    if (!best || state.awkward < best.awkward || (state.awkward === best.awkward && state.total > best.total)) best = state
  }
  return best!
}

// Keep `keep` clones of the club available, injure the rest of its eligible squad.
function keepAvailable(w: World, club: ClubId, keep: (c: Clone, i: number) => boolean): CloneId[] {
  const kept: CloneId[] = []
  squad(w, club).sort((a, b) => a.id - b.id).forEach((c, i) => { if (keep(c, i)) kept.push(c.id); else c.injuredFor = 5 })
  return kept
}

// A league match of the chain between two lineups, benches by the AI rule, means of every club's opening lineup.
function context(w: World, d: Derived, index: number, lineups: Record<ClubId, Lineup>, homeId: ClubId, awayId: ClubId, neutral = false): MatchContext {
  const side = (k: ClubId) => ({ lineup: lineups[k], bench: pickBench(w, d, k, lineups[k], 0), tactics: NEUTRAL_TACTICS, ai: true })
  return {
    seed: w.seed, season: w.season, fixture: { index, matchday: 1 + Math.floor(index / 10), homeId, awayId }, competition: 0, neutral, big: false,
    home: side(homeId), away: side(awayId), means: chainMeans(d, CLUBS.map((k) => lineups[k])), derived: d, world: w,
  }
}

// A clone with every sub-attribute at `value` for its current values in season 1 (R 1, aged 27, devShift 0).
function flatClone(w: World, d: Derived, club: ClubId, slot: Slot, value: number): CloneId {
  const base = createClone(synthetic.pack.players[0], { id: w.nextCloneId++ as CloneId, birthSeason: 1 - 27, clubId: club, seed: w.seed, name: NAME })
  const c: Clone = { ...base, mainPosition: slot, otherPositions: [], realisation: 1, devShift: 0, potential: new Uint8Array(60).fill(value) }
  w.clones[c.id] = c
  clubsChanged(w)
  deriveClone(w, d, c.id)
  return c.id
}

const independentOffence = (p: PhaseRatings) => WM23.offence.attack * p.attack + WM23.offence.midfield * p.midfield
const independentResistance = (p: PhaseRatings) =>
  WM23.resistance.defence * p.defence + WM23.resistance.goalkeeping * p.goalkeeping + WM23.resistance.midfield * p.midfield
// WM-31: z of the resistance score s = (2 × injuryResistance + robustness) / 3 on the clones' scale, the DNA statistics × the
// mean fidelity of WM-2
const F_MEAN = (WM2.min + WM2.mode + WM2.max) / 3
const resistScore = (c: Clone) => (2 * c.potential[ATTR_INDEX.injuryResistance] + c.potential[ATTR_INDEX.robustness]) / 3
const resistMult = (c: Clone) =>
  Math.min(WM31.max, Math.max(WM31.min, 1 - WM31.perZ * (resistScore(c) - F_MEAN * WM31.sMean) / (F_MEAN * WM31.sSd)))


// ── The sliders (WM-53…WM-57, WM-78), computed here from the WM texts' sets and formulas ──────────────────────────
type FitSlider = 'tempo' | 'width' | 'pressing' | 'lineHeight'
const FIT_SLIDERS: readonly FitSlider[] = ['tempo', 'width', 'pressing', 'lineHeight']
// WM-54: which starters each slider reads; the sub-attributes are WM54's.
const READS: Record<FitSlider, (s: Slot) => boolean> = {
  // the libero (LIB) is a DF-line starter in the centre lane (WM-18)
  tempo: (s) => s !== 'GK', width: (s) => s !== 'GK' && s !== 'LIB' && (s[0] === 'L' || s[0] === 'R'), pressing: (s) => s !== 'GK',
  lineHeight: (s) => s.endsWith('DF') || s === 'LIB',
}
function squadOf(d: Derived, l: Lineup, n: FitSlider): number {
  const xs = l.starters.flatMap((id, i) => {
    if (!READS[n](slotsOf(l)[i])) return []
    const cur = d.clones.get(id)!.current
    return [WM54[n].attrs.reduce((t, a) => t + cur[ATTR_INDEX[a]], 0) / WM54[n].attrs.length]
  })
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : Number.NaN
}
function leagueOf(d: Derived, lineups: readonly Lineup[]): SliderMeans {
  const m = (n: FitSlider) => { const xs = lineups.map((l) => squadOf(d, l, n)).filter((x) => !Number.isNaN(x)); return xs.reduce((a, b) => a + b, 0) / xs.length }
  return { tempo: m('tempo'), width: m('width'), pressing: m('pressing'), lineHeight: m('lineHeight') }
}
function fitOf(d: Derived, l: Lineup, means: SliderMeans | null): FitSet {
  const f = (n: FitSlider) => {
    const x = squadOf(d, l, n)
    if (Number.isNaN(x)) return n === 'width' ? -1 : 0
    return means ? Math.min(1, Math.max(-1, (x - means[n]) / 25)) : 0
  }
  return { tempo: f('tempo'), width: f('width'), pressing: f('pressing'), lineHeight: f('lineHeight') }
}
// WM-57: 3 + clamp(round(1.5 × fit), −2, 2), halves away from zero.
const aiLevel = (fit: number, shift = 0): SliderLevel => {
  const x = 1.5 * fit + shift, r = Math.sign(x) * Math.floor(Math.abs(x) + 0.5)
  return (3 + Math.min(2, Math.max(-2, r))) as SliderLevel
}
// WM-234: under a manager's style each slider shifted by his level − 3 before the rounding, passing style and (WM-300) mentality at his level
const expectAi = (f: FitSet, st: Tactics | null = null): Tactics => {
  const sh = (k: FitSlider) => (st ? st[k] - 3 : 0)
  return { tempo: aiLevel(f.tempo, sh('tempo')), width: aiLevel(f.width, sh('width')), pressing: aiLevel(f.pressing, sh('pressing')), lineHeight: aiLevel(f.lineHeight, sh('lineHeight')), passingStyle: st ? st.passingStyle : 3, mentality: st ? st.mentality : 3 }
}
const withLevels = (t: Partial<Tactics>): Tactics => ({ ...NEUTRAL_TACTICS, mentality: 3, ...t })
const uniform = (v: SliderLevel): Tactics => ({ tempo: v, width: v, pressing: v, lineHeight: v, passingStyle: v, mentality: 3 })   // the five sliders of WM-55; mentality neutral (WM-300)
// WM-55: one slider's term on the own side's and on the opponent's λ.
const ownTerm = (n: FitSlider, d: number, fit: number) => 1 + WM55[n].a * d + WM55[n].b * d * fit
const oppTerm = (n: FitSlider, d: number, fit: number) => 1 + WM55[n].a * d - WM55[n].c * d * fit
// A league match with tactics and fits on its sides and the WM-25 reference the harness reads.
function sliderContext(w: World, d: Derived, lineups: Record<ClubId, Lineup>, h: ClubId, a: ClubId, ht: Tactics, at: Tactics, hf?: FitSet, af?: FitSet): MatchContext {
  const ctx = context(w, d, 4, lineups, h, a)
  const means = openingLineups(w, d).means
  return {
    ...ctx, home: { ...ctx.home, tactics: ht, ...(hf ? { fit: hf } : {}) }, away: { ...ctx.away, tactics: at, ...(af ? { fit: af } : {}) },
    reference: { home: teamPhases(w, d, lineups[h]), away: teamPhases(w, d, lineups[a]), ...means },
  }
}
const ageMultOf = (w: World, c: Clone) => 1 + WM31.perYear * Math.max(0, ageIn(w, c) - WM31.ageFrom)

export const rows: RowExecutors = {
  // the followed match's rows run the scenarios of packages/engine/test/followed-rows.ts
  'MAT-113': mat113,
  'MAT-114': mat114,
  'MAT-115': mat115,
  'MAT-116': mat116,
  'MAT-117'() { mat117(); mat117e() },
  'MAT-118': mat118,
  'MAT-001'() {
    assert.deepEqual(FORMATION_IDS, Object.keys(WM18.formations))
    // WM-18's table in docs/world-model.md: one row per formation, its slots after the GK left to right per line
    const doc = fs.readFileSync(new URL('../../docs/world-model.md', import.meta.url), 'utf8')
    const section = doc.slice(doc.indexOf('### WM-18: Formations'), doc.indexOf('### WM-19:'))
    const table = [...section.matchAll(/^ {2}\| ([0-9-]+) \|(?: [^|]+ \|)? ([A-Z ·]+) \|$/gm)].map((m) => [m[1], ['GK', ...m[2].split(/[ ·]+/).filter(Boolean)]] as const)
    assert.equal(table.length, 25, 'the WM-18 table lists 25 formations')
    assert.deepEqual(FORMATION_IDS, table.map(([id]) => id), "FORMATION_IDS in the table's order")
    assert.deepEqual(FORMATION_IDS.slice(0, 6), ['4-4-2', '4-3-3', '4-2-3-1', '4-1-2-1-2', '3-5-2', '5-3-2'], "WM-18's first six first")
    const libero = ['1-3-3-3', '1-3-3-1-2', '1-2-5-2']
    assert.deepEqual(FORMATION_IDS.slice(-3), libero, 'the three libero formations last')
    const types = new Set(['LDF', 'CDF', 'RDF', 'LDM', 'CDM', 'RDM', 'LMF', 'CMF', 'RMF', 'LAM', 'CAM', 'RAM', 'LFW', 'CFW', 'RFW', 'LIB'])
    const shapes = new Set<string>()
    for (const [id, want] of table) {
      const slots = WM18.formations[id as keyof typeof WM18.formations]
      assert.deepEqual([...slots], want, id)
      assert.equal(slots.length, 11, id)
      assert.equal(slots[0], 'GK', id)
      assert.equal(slots.filter((s) => s === 'GK').length, 1, id)
      assert.ok(slots.slice(1).every((s) => types.has(s)), `${id}: 10 outfield slots of the 16 types`)
      assert.equal(slots.filter((s) => s === 'LIB').length, libero.includes(id) ? 1 : 0, `${id}: the libero once in a libero formation, never elsewhere`)
      const shape = [...slots].sort().join()
      assert.ok(!shapes.has(shape), `${id} holds the same slots as another formation`)
      shapes.add(shape)
    }
  },

  'MAT-002'(row) {
    const dna = synthetic.pack.players.find((p) => p.mainPosition === 'CMF')!
    const base = createClone(dna, { id: 1 as CloneId, birthSeason: -25, clubId: null, seed: 'mat-002', name: NAME })
    const clone: Clone = { ...base, foot: 'right', otherPositions: [{ slot: 'RFW', level: 3 }] }
    const expected = [...row.expect.matchAll(/(\d) at ([A-Z]{2,3})/g)]
    assert.equal(expected.length, 7)
    for (const [, level, slot] of expected) assert.equal(proficiency(clone, slot as Slot), Number(level), slot)
  },

  'MAT-003'(row) {
    const factors = /factors ([\d., ]+)/.exec(row.expect)![1].split(', ').map(Number)
    need(when(row), 'levels').split(',').map(Number).forEach((l, i) => {
      assert.equal(proficiencyFactor(l as 1 | 2 | 3 | 4), factors[i])
      assert.equal(WM20.factor[l as 1 | 2 | 3 | 4], factors[i])
    })
  },

  'MAT-004'(row) {
    const clone = createClone(synthetic.pack.players[0], { id: 1 as CloneId, birthSeason: 1 - 27, clubId: null, seed: need(when(row), 'seed'), name: NAME })
    const current = currentAttributes(clone, 1)
    const p = phaseRatings(current)
    for (const [phase, weights] of Object.entries(WM21.weights)) {
      let s = 0, t = 0
      for (const [a, w] of Object.entries(weights)) { s += w * current[ATTR_INDEX[a as keyof typeof ATTR_INDEX]]; t += w }
      close(p[phase as keyof PhaseRatings], s / t, phase)
    }
  },

  'MAT-005'() {
    const { w, d } = setup('mat-005')
    const club = CLUBS[0]
    const phasesOf = (formation: FormationId) => {
      const lineup: Lineup = { formation, starters: WM18.formations[formation].map((slot) => flatClone(w, d, club, slot, 150)) }
      return { lineup, p: teamPhases(w, d, lineup) }
    }
    const w442 = [0, 1, 2, 3].map((i) => WM18.formations['4-4-2'].reduce((s, slot) => s + WM22.slots[slot][i], 0))
    const results = (['4-4-2', '5-3-2'] as const).map((f) => {
      const { lineup, p } = phasesOf(f)
      const mf = matchFactorOf(w, d, lineup.starters[0])
      const keeper = w.clones[lineup.starters[0]].role === 'P'
      // WM-78: a keeper's role term and stamina reference
      const L = (keeper ? 0.45 : 1) * (1 + ((keeper ? 137 : WM78.staminaRef) - 150) / WM78.staminaPer) * (1 + (WM78.gmRef - 150) / WM78.gmPer)
      close(mf, 1 - Math.min(WM78.maxDrop, WM78.drop * L), 'match factor at condition 100')
      const names = ['attack', 'midfield', 'defence', 'goalkeeping'] as const
      names.forEach((name, i) => {
        const t = WM18.formations[f].reduce((s, slot) => s + WM22.slots[slot][i], 0)
        close(p[name], 150 * mf * (t / w442[i]) ** WM22.lineExp, `${f} ${name}`)
      })
      return p
    })
    assert.ok(results[1].defence > results[0].defence, '5-3-2 defends no more than 4-4-2')
  },

  'MAT-006'(row) {
    const p = Object.fromEntries([...need(when(row), 'phases').matchAll(/(\w+) (\d+)/g)].map((m) => [m[1], Number(m[2])])) as unknown as PhaseRatings
    const [o, rs] = [/O = [^;]* = (\d+)/.exec(row.expect)![1], /Rs = [^;]* = (\d+)/.exec(row.expect)![1]].map(Number)
    close(offence(p), o, 'O')
    close(resistance(p), rs, 'Rs')
    close(offence(p), independentOffence(p), 'O formula')
    close(resistance(p), independentResistance(p), 'Rs formula')
  },

  'MAT-007'() {
    const { w, d, means } = setup('mat-007')
    for (const club of CLUBS) {
      const best = squad(w, club).sort((a, b) => slotValue(d, b.id, b.mainPosition) - slotValue(d, a.id, a.mainPosition)).slice(0, 4)
      for (const c of best) c.injuredFor = 3
      for (const rotation of [true, false]) {
        const l = autoLineup(w, d, club, means, { rotation })
        assert.equal(new Set(l.starters).size, 11)
        for (const id of l.starters) {
          const c = w.clones[id]
          assert.equal(c.clubId, club)
          assert.ok(ageIn(w, c) >= 16 && c.injuredFor === 0, `clone ${id} is not available`)
        }
      }
    }
  },

  'MAT-008'() {
    const { w, d, means } = setup('mat-008')
    for (const club of CLUBS.slice(0, 5)) {
      const ids = keepAvailable(w, club, (_, i) => i < 13)
      const value = (id: CloneId, slot: Slot) => slotValue(d, id, slot) * matchFactorOf(w, d, id)
      const isAwkward = (id: CloneId, slot: Slot) => awkward(w.clones[id], slot)
      for (const f of FORMATION_IDS) {
        const slots = WM18.formations[f]
        const l = formationLineup(w, d, club, f, { rotation: false })
        const best = exhaustiveLex(value, isAwkward, ids, slots)
        const awkCount = l.starters.reduce((n, id, i) => n + (isAwkward(id, slots[i]) ? 1 : 0), 0)
        assert.equal(awkCount, best.awkward, `club ${club} ${f}: ${awkCount} Awkward fills against ${best.awkward}`)
        close(lineupTotal(w, d, l, false), best.total, `club ${club} ${f}`, 1e-6)
      }
      const auto = autoLineup(w, d, club, means, { rotation: false })
      assert.deepEqual(auto, formationLineup(w, d, club, auto.formation, { rotation: false }))
    }
  },

  'MAT-009'() {
    const { w, d, means } = setup('mat-009')
    for (const club of CLUBS) {
      // a club with no manager chooses among WM-18's first six (WM-228), each s raised by its squad's familiarity with
      // the formation, choice × F × fam / 255 (WM-254)
      const six: FormationId[] = ['4-4-2', '4-3-3', '4-2-3-1', '4-1-2-1-2', '3-5-2', '5-3-2']
      const LEAST = 38   // WM-254: a formation not stored, or stored under 38, reads 38
      const fam = (f: FormationId) => Math.max(LEAST, (w.clubs[club] as { familiarity?: Partial<Record<FormationId, number>> }).familiarity?.[f] ?? LEAST)
      const s = six.map((f) => clubStrength(teamPhases(w, d, formationLineup(w, d, club, f, { rotation: true })), means) + WM254.choice * WM254.term * fam(f) / WM254.max)
      const first = s.indexOf(Math.max(...s))
      assert.equal(autoLineup(w, d, club, means, { rotation: true }).formation, six[first], `club ${club}`)
    }
  },

  'MAT-010'() {
    const p: PhaseRatings = { attack: 150, midfield: 150, defence: 150, goalkeeping: 150 }
    const means = { offence: independentOffence(p), resistance: independentResistance(p) }
    const equal = expectedGoals(p, p, means)
    close(equal.home, WM25.home, 'home base')
    close(equal.away, WM25.away, 'away base')
    close(equal.home / equal.away, WM26.ratio, 'WM-26 ratio')
    const stronger = { ...p, attack: (1.05 * independentOffence(p) - WM23.offence.midfield * p.midfield) / WM23.offence.attack }
    const raised = expectedGoals(stronger, p, means)
    close(raised.home, WM25.home * 1.05 ** WM25.exponent, 'home λ × 1.05^6')
    close(raised.away, WM25.away, 'away λ unchanged')
  },

  'MAT-011'() {
    const pois = (l: number, k: number) => { let p = Math.exp(-l); for (let i = 1; i <= k; i++) p *= l / i; return p }
    // The shared-count pair of WM-27 summed term by term: X = A + Z, Y = B + Z.
    const brute = (lh: number, la: number) => {
      const z = WM27.shared * Math.min(lh, la)
      let H = 0, D = 0, A = 0
      for (let s = 0; s <= 12; s++) for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) {
        const q = pois(z, s) * pois(lh - z, i) * pois(la - z, j)
        if (i > j) H += q; else if (i === j) D += q; else A += q
      }
      const t = H + D + A
      return [H / t, D / t, A / t]
    }
    for (const [lh, la] of [[1.40, 1.12], [1.70, 1.12], [1.25, 1.25]]) {
      const odds = formulaOdds(lh, la)
      brute(lh, la).forEach((x, i) => close(odds[i], x, `odds ${lh}, ${la} [${i}]`, 1e-6))
      close(odds[0] + odds[1] + odds[2], 1, 'sum')
    }
    const [base, raised, equal] = [formulaOdds(1.40, 1.12), formulaOdds(1.70, 1.12), formulaOdds(1.25, 1.25)]
    assert.ok(raised[0] > base[0] && raised[2] < base[2])
    close(equal[0], equal[2], 'equal λ', 1e-12)
  },

  'MAT-012'() {
    const { w, d } = setup('mat-012')
    const { lineups } = openingLineups(w, d)
    const [x, y] = [CLUBS[3], CLUBS[8]]
    const diff = (neutral: boolean) => {
      let sum = 0, sq = 0
      for (let i = 0; i < 2000; i++) {
        const [h, a] = i % 2 ? [y, x] : [x, y]
        const r = playMatch(context(w, d, i, lineups, h, a, neutral))
        sum += r.homeGoals - r.awayGoals; sq += (r.homeGoals - r.awayGoals) ** 2
      }
      return { sum, sd: Math.sqrt(sq - sum * sum / 2000) }
    }
    const home = diff(false), neutral = diff(true)
    assert.ok(home.sum > 3 * home.sd, `home edge ${home.sum} (sd ${home.sd.toFixed(1)})`)
    assert.ok(Math.abs(neutral.sum) <= 3 * neutral.sd, `neutral venue ${neutral.sum} (sd ${neutral.sd.toFixed(1)})`)
  },

  'MAT-013'() {
    const { w, d, means } = setup('mat-013')
    const { lineups } = openingLineups(w, d)
    const s = CLUBS.map((k) => clubStrength(teamPhases(w, d, lineups[k]), means))
    const strong = CLUBS[s.indexOf(Math.max(...s))], weak = CLUBS[s.indexOf(Math.min(...s))]
    let strongWins = 0, weakWins = 0
    for (let i = 0; i < 2000; i++) {
      const strongHome = i % 2 === 0
      const r = playMatch(context(w, d, i, lineups, strongHome ? strong : weak, strongHome ? weak : strong))
      const [gs, gw] = strongHome ? [r.homeGoals, r.awayGoals] : [r.awayGoals, r.homeGoals]
      if (gs > gw) strongWins++
      else if (gw > gs) weakWins++
    }
    assert.ok(strongWins > weakWins, `strong ${strongWins}, weak ${weakWins}`)
  },

  'MAT-014'() {
    const { w, d } = setup('mat-014')
    const { lineups } = openingLineups(w, d)
    let goals = 0, own = 0, setPieces = 0, forwards = 0, centreBacks = 0
    for (let f = 0; goals < 10000; f++) {
      const homeId = CLUBS[f % 20], awayId = CLUBS[(f + 1 + Math.floor(f / 20)) % 20]
      if (homeId === awayId) continue
      const m = openMatch(context(w, d, f, lineups, homeId, awayId))
      const r = finishMatch(m)
      setPieces += (m.counts['goals-penalty'] ?? 0) + (m.counts['goals-free-kick'] ?? 0)
      for (const g of m.goals) {
        goals++
        if (g.cloneId === null) { own++; continue }
        const app = m.sides[g.side].apps.find((a) => a.id === g.cloneId)!
        if (app.slot === 'GK') {   // WM-256: an outfield clone goes in goal when the keeper leaves, so his goals come before that minute
          const left = Math.max(-1, ...m.sides[g.side].apps.filter((a) => a !== app && a.slot === 'GK').map((a) => a.to))
          assert.ok(w.clones[app.id].role !== 'P' && g.minute <= left, 'a goalkeeper scored')
        }
        if (app.slot === 'CFW' || app.slot === 'LFW' || app.slot === 'RFW') forwards++
        if (app.slot === 'CDF') centreBacks++
      }
      assert.equal(r.scorers.length, m.goals.length)
    }
    assert.ok(Math.abs(own / (goals - setPieces) - WM28.ownGoalPct / 100) <= 0.005, `own-goal share ${own / (goals - setPieces)}`)
    assert.ok(forwards > centreBacks, `forwards ${forwards}, centre-backs ${centreBacks}`)
  },

  'MAT-015'() {
    const { w } = setup('mat-015')
    const clones = Object.values(w.clones).filter((c) => c.clubId !== null).sort((a, b) => a.id - b.id)
    for (const c of clones) c.condition = 40 + ((c.id * 7) % 61)
    let injuries = 0, expected = 0, variance = 0
    for (let n = 0; n < 100000; n++) {
      const c = clones[n % clones.length]
      const p = WM30.base * (1 + WM31.perYear * Math.max(0, ageIn(w, c) - WM31.ageFrom)) * resistMult(c) * (1 + WM80.injury * (1 - c.condition / 100))
      close(injuryProbability(w, c, WM30.base), p, `probability of ${c.id}`, 1e-12)
      if (stream(w.seed, 'training-injury', 1, n, c.id).next() < injuryProbability(w, c, WM30.base)) injuries++
      expected += p
      variance += p * (1 - p)
    }
    assert.ok(Math.abs(injuries - expected) <= 3.5 * Math.sqrt(variance), `${injuries} injuries, ${expected.toFixed(1)} expected`)
  },

  'MAT-016'(row) {
    const seed = need(when(row), 'seed')
    const counts = WM32.durations.map(() => 0)
    let sum = 0
    for (let i = 0; i < 100000; i++) {
      const m = injuryDuration(stream(seed, i))
      const band = WM32.durations.findIndex((b) => m >= b.from && m <= b.to)
      assert.ok(band >= 0, `duration ${m}`)
      counts[band]++
      sum += m
    }
    WM32.durations.forEach((b, i) => assert.ok(Math.abs(counts[i] / 100000 - b.p) <= 0.01, `${b.from}–${b.to}: ${counts[i] / 100000}`))
    assert.ok(Math.abs(sum / 100000 - WM32.mean) <= 0.1, `mean ${sum / 100000}`)
  },

  'MAT-017'() {
    const { w, d } = setup('mat-017')
    const { lineups } = openingLineups(w, d)
    const [h, a] = [CLUBS[2], CLUBS[5]]
    const before = worldHash(w)
    const r = playMatch(context(w, d, 12, lineups, h, a))
    assert.deepEqual(playMatch(context(w, d, 12, lineups, h, a)), r)
    assert.equal(worldHash(w), before)
    const other = playMatch(context(w, d, 13, lineups, h, a))
    assert.notDeepEqual({ ...other, fixture: r.fixture }, r)
    const s = openSession(synthetic, w)
    startSeason(s)
    const m = openMatch(context(w, s.derived, 12, lineups, h, a))
    advanceMatch(m, 90)
    assert.deepEqual(settleMatch(w, m), r)
  },

  'MAT-018'() {
    const { w, d, means } = setup('mat-018')
    const club = CLUBS[0]
    const good = autoLineup(w, d, club, means, { rotation: false })
    assert.deepEqual(validateLineup(w, club, good), [])
    const codes = (l: Lineup) => validateLineup(w, club, l).map((p) => p.code)
    assert.deepEqual(validateLineup(w, club, { ...good, starters: good.starters.slice(0, 10) }), [{ code: 'size', count: 10 }])
    const foreign = Object.values(w.clones).find((c) => c.clubId !== club && c.clubId !== null)!.id
    assert.deepEqual(validateLineup(w, club, { ...good, starters: [...good.starters.slice(0, 10), foreign] }), [{ code: 'not-in-club', cloneId: foreign, slotIndex: 10 }])
    assert.deepEqual(validateLineup(w, club, { ...good, starters: [...good.starters.slice(0, 10), good.starters[3]] }), [{ code: 'duplicate', cloneId: good.starters[3], slotIndex: 10 }])
    const academy = Object.values(w.clones).find((c) => c.clubId === club && ageIn(w, c) < 16)!.id
    assert.deepEqual(validateLineup(w, club, { ...good, starters: [...good.starters.slice(0, 10), academy] }), [{ code: 'academy', cloneId: academy, slotIndex: 10 }])
    assert.deepEqual(validateLineup(w, club, { ...good, starters: [...good.starters.slice(0, 10), academy] }, 0, 'user'), [], 'the user may field him')
    assert.deepEqual(codes({ ...good, formation: '4-4-3' as FormationId }), ['formation'])
    const outfielder = good.starters.find((id, i) => i > 0 && w.clones[id].role !== 'P')!
    const swapped = good.starters.map((id) => (id === outfielder ? good.starters[0] : id === good.starters[0] ? outfielder : id))
    assert.deepEqual(validateLineup(w, club, { ...good, starters: swapped }), [])
    w.clones[good.starters[4]].injuredFor = 2
    assert.deepEqual(validateLineup(w, club, good), [{ code: 'injured', cloneId: good.starters[4], slotIndex: 4 }])
  },

  'MAT-019'() {
    const { w, d } = setup('mat-019')
    const { lineups } = openingLineups(w, d)
    const sides = ['home', 'away'] as const
    for (let f = 0; f < 200; f++) {
      const homeId = CLUBS[f % 20], awayId = CLUBS[(f + 3) % 20]
      const m = openMatch(context(w, d, f, lineups, homeId, awayId))
      const r = finishMatch(m)
      m.sides.forEach((S, s) => {
        const side = sides[s]
        assert.deepEqual(S.apps.map((x) => x.id), [...lineups[s ? awayId : homeId].starters, ...r.substitutions.filter((x) => x.side === side).map((x) => x.inId)])
        S.apps.forEach((x, i) => {
          const rating = r.ratings[side][i]
          assert.equal(rating, Math.min(WM68.max, Math.max(WM68.min, Math.round(x.rating * 2) / 2)), `fixture ${f} ${side} ${i}`)
          assert.equal(rating, halfRating(x.rating))
          assert.ok(Number.isInteger(rating * 2) && rating >= 3 && rating <= 9.5)
        })
      })
      // a goal from the spot carries its penalty mark; an own goal its author
      assert.deepEqual(r.scorers, m.goals.map((g) => ({ side: sides[g.side], cloneId: g.cloneId, ...(g.penalty ? { penalty: true } : {}), ...(g.ownBy !== undefined ? { ownBy: g.ownBy } : {}) })))
      assert.deepEqual(r.goalMinutes, m.goals.map((g) => ({ minute: g.minute, plus: g.plus })))
      assert.deepEqual(r.cards, m.cards.map((c) => ({ ...c, side: sides[c.side] })))
      assert.deepEqual(r.substitutions, m.subs.map((x) => ({ ...x, side: sides[x.side] })))
      assert.deepEqual(r.injuries, m.injured.map((x) => ({ ...x, side: sides[x.side], matchdays: injuryDuration(stream(w.seed, 'match-injury', w.season, f, x.cloneId)) })))
      assert.deepEqual(r.added, m.added)
      assert.equal(r.homeGoals, m.sides[0].goals); assert.equal(r.awayGoals, m.sides[1].goals)
    }
  },

  'MAT-020'() {
    const { w, d, means } = setup('mat-020')
    const club = CLUBS[1]
    const all = squad(w, club).sort((a, b) => a.id - b.id)
    for (const c of all.slice(0, 5)) c.condition = 60
    const rested = autoLineup(w, d, club, means, { rotation: true })
    for (const c of all.slice(0, 5)) assert.ok(!rested.starters.includes(c.id), `tired clone ${c.id} starts`)
    all.slice(0, 15).forEach((c, i) => { c.condition = 55 + (i % 14) })
    const back = all.slice(0, 15).sort((a, b) => b.condition - a.condition || a.id - b.id)[0]
    const short = autoLineup(w, d, club, means, { rotation: true })
    assert.deepEqual([...short.starters].sort((a, b) => a - b), [...all.slice(15).map((c) => c.id), back.id].sort((a, b) => a - b))
    for (const c of all) c.condition = 100
    let decisive = 0
    for (const k of CLUBS) {
      const own = squad(w, k).sort((a, b) => a.id - b.id)
      const youths = own.filter((c) => ageIn(w, c) <= WM75.youthMaxAge).slice(0, 4).map((c) => c.id)
      const keep = new Set([...youths, ...own.filter((c) => !youths.includes(c.id)).slice(0, 13 - youths.length).map((c) => c.id)])
      const ids = keepAvailable(w, k, (c) => keep.has(c.id))
      const plain = (id: CloneId, slot: Slot) => slotValue(d, id, slot) * matchFactorOf(w, d, id)
      const withBonus = (id: CloneId, slot: Slot) => plain(id, slot) + (ageIn(w, w.clones[id]) <= WM75.youthMaxAge ? WM75.bonus : 0)
      const isAwkward = (id: CloneId, slot: Slot) => awkward(w.clones[id], slot)
      for (const f of FORMATION_IDS) {
        const slots = WM18.formations[f]
        const l = formationLineup(w, d, k, f, { rotation: true })
        const best = exhaustiveLex(withBonus, isAwkward, ids, slots)
        const awkCount = l.starters.reduce((n, id, i) => n + (isAwkward(id, slots[i]) ? 1 : 0), 0)
        assert.equal(awkCount, best.awkward, `club ${k} ${f}: ${awkCount} Awkward fills against ${best.awkward}`)
        close(lineupTotal(w, d, l, true), best.total, `club ${k} ${f}`, 1e-6)
        if (lineupTotal(w, d, l, false) < exhaustiveLex(plain, isAwkward, ids, slots).total - 1e-9) decisive++
      }
    }
    assert.ok(decisive > 0, 'the bonus never changed who starts')
  },

  'MAT-021'() {
    const at = (stamina: number, gm: number) => {
      const current = new Uint8Array(60).fill(150)
      current[ATTR_INDEX.stamina] = stamina
      for (const a of WM78.gm) current[ATTR_INDEX[a]] = gm
      return current
    }
    const ref = at(WM78.staminaRef, WM78.gmRef)
    close(inMatchLoad(ref, 25, 'M'), 1, 'reference load')
    close(inMatchLoad(ref, 29, 'M'), 1, 'load at 29')
    close(inMatchLoad(ref, 31, 'M'), 1 + 2 * WM78.agePer, 'load at 31')
    assert.ok(inMatchLoad(at(140, 165), 25, 'M') > 1 && inMatchLoad(at(190, 165), 25, 'M') < 1, 'stamina')
    assert.ok(inMatchLoad(at(165, 140), 25, 'M') > 1 && inMatchLoad(at(165, 190), 25, 'M') < 1, 'game management')
    close(inMatchLoad(at(40, 165), 25, 'M'), WM78.staminaMax, 'stamina clamp high')
    close(inMatchLoad(at(255, 165), 25, 'M'), WM78.staminaMin, 'stamina clamp low')
    close(inMatchLoad(at(165, 40), 25, 'M'), WM78.gmMax, 'gm clamp high')
    close(inMatchLoad(at(165, 255), 25, 'M'), WM78.gmMin, 'gm clamp low')
    for (const role of ['D', 'M', 'F'] as const) close(inMatchLoad(ref, 25, role), 1, `reference load of ${role}`)
    close(inMatchLoad(at(137, 165), 25, 'P'), 0.45, 'keeper at his reference')
    for (const [stamina, gm, age] of [[137, 165, 25], [100, 165, 25], [190, 165, 25], [137, 140, 25], [137, 190, 33], [40, 165, 25], [227, 165, 25], [120, 40, 31]]) {
      close(inMatchLoad(at(stamina, gm), age, 'P'), 0.45 * inMatchLoad(at(stamina + 28, gm), age, 'M'), `keeper at stamina ${stamina}, gm ${gm}, age ${age}`)
    }
    close(inMatchFactor(1), 1 - WM78.drop, 'in-match factor at load 1')
    close(inMatchFactor(5), 1 - WM78.maxDrop, 'in-match factor capped')
  },

  'MAT-022'(row) {
    for (const c of need(when(row), 'conditions').split(', ').map(Number)) {
      close(conditionFactor(c), c >= WM80.threshold ? 1 : 1 - WM80.phase * (WM80.threshold - c) / WM80.threshold, `factor at ${c}`)
      close(injuryConditionMult(c), 1 + WM80.injury * (1 - c / 100), `injury multiplier at ${c}`)
    }
  },

  'MAT-058'() {
    const { w } = setup('mat-058')
    const z = (x: number, mean: number, sd: number) => (x - F_MEAN * mean) / (F_MEAN * sd)
    const clampW = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
    const needOf = (c: Clone) =>
      WM193.matches * WM193.minutes / clampW(1 + WM193.perZ * z(c.potential[ATTR_INDEX.roleLearning], WM193.mean, WM193.sd), WM193.min, WM193.max)
    const versOf = (c: Clone) => clampW(1 - WM192.perZ * z(c.potential[ATTR_INDEX.versatility], WM192.mean, WM192.sd), WM192.min, WM192.max)
    // a level's value 85 × (L − 1); the factor of a value on the straight line through 0, 85, 170, 255 at WM-20's factors.
    const valueOf = (level: number) => 85 * (level - 1)
    const factorAt = (v: number) => {
      const lv = 1 + v / 85, lo = Math.floor(lv) as 1 | 2 | 3 | 4
      return lo >= 4 ? WM20.factor[4] : WM20.factor[lo] + (WM20.factor[(lo + 1) as 2 | 3 | 4] - WM20.factor[lo]) * (lv - lo)
    }
    // A right-footed centre-back of a club who lists CDM at level 2 and RDF at level 3: CMF is level 1 and LDF level 2 by WM-19.
    const back = Object.values(w.clones).find((c) => c.role === 'D' && c.mainPosition === 'CDF' && c.clubId !== null)!
    const learnt = (level: number, k: number) => Math.min(170, valueOf(level) + k)
    const at = (vz: number, k: number) => {
      const c: Clone = { ...back, foot: 'right', otherPositions: [{ slot: 'CDM', level: 2 }, { slot: 'RDF', level: 3 }], potential: Uint8Array.from(back.potential) }
      c.potential[ATTR_INDEX.versatility] = Math.round(F_MEAN * (WM192.mean + vz * WM192.sd))
      c.learned = { CMF: learnt(1, k), RDF: learnt(3, k), CDM: learnt(2, k), LDF: learnt(2, k), GK: learnt(1, k) }
      return c
    }
    assert.deepEqual([1, 2, 3, 4].map(valueOf), [0, 85, 170, 255])
    for (const vz of [-1, 0, 1]) for (const k of [0, 42, 170]) {
      const c = at(vz, k), what = `versatility ${vz} sd, ${k} learned`
      assert.equal(proficiency(c, 'CMF'), 1); assert.equal(proficiency(c, 'LDF'), 2)
      close(proficiencyFactorOf(c, 'CDF'), 1, `${what}: the main slot`)
      close(proficiencyFactorOf(c, 'RDF'), WM20.factor[3], `${what}: a listed slot of level 3`)
      close(proficiencyFactorOf(c, 'CDM'), factorAt(learnt(2, k)), `${what}: a listed slot of level 2 reads no versatility`)
      close(proficiencyFactorOf(c, 'CMF'), 1 - (1 - factorAt(learnt(1, k))) * versOf(c), `${what}: unlisted level 1`)
      close(proficiencyFactorOf(c, 'LDF'), 1 - (1 - factorAt(learnt(2, k))) * versOf(c), `${what}: unlisted level 2`)
      close(proficiencyFactorOf(c, 'GK'), 1 - (1 - WM20.factor[1]) * versOf(c), `${what}: the GK slot learns nothing`)
    }
    // A value learned below the level's own is read as the level's.
    const low = at(0, 0); low.learned = { LDF: 10 }
    close(proficiencyFactorOf(low, 'LDF'), 1 - (1 - WM20.factor[2]) * versOf(low), 'a learned value under the level\'s')
    // roleLearning moves the need: one level each 19 full matches at the mean, fewer above it.
    const mean = at(0, 0)
    mean.potential[ATTR_INDEX.roleLearning] = Math.round(F_MEAN * WM193.mean)
    close(learningNeed(mean), needOf(mean), 'need at the mean')
    assert.ok(Math.abs(needOf(mean) - WM193.matches * WM193.minutes) < 0.02 * WM193.matches * WM193.minutes)
    // A goalkeeper on an outfield slot learns nothing.
    const keeper = Object.values(w.clones).find((c) => c.role === 'P')!
    const gk: Clone = { ...keeper, learned: { CDF: 170 } }
    close(proficiencyFactorOf(gk, 'CDF'), 1 - (1 - WM20.factor[1]) * versOf(gk), 'a goalkeeper on an outfield slot')
    // Derived's slot values and teamPhases read the same factor.
    const learner = w.clones[back.id]
    learner.learned = { CMF: 42 }
    const d = buildDerived(w)
    const cd = d.clones.get(learner.id)!
    for (const slot of SLOTS) {
      close(cd.proficiency[SLOT_INDEX[slot]], proficiencyFactorOf(learner, slot), `Derived factor ${slot}`)
      const wts: readonly number[] = WM22.slots[slot], ph = Object.values(cd.phases)
      close(slotValue(d, learner.id, slot), wts.reduce((t, x, i) => t + x * ph[i], 0) / wts.reduce((t, x) => t + x, 0) * proficiencyFactorOf(learner, slot), `slot value ${slot}`)
    }
    const l = formationLineup(w, d, learner.clubId!, '4-4-2', { rotation: false })
    const starters = [...l.starters]
    starters[6] = learner.id
    if (l.starters.indexOf(learner.id) >= 0 && l.starters.indexOf(learner.id) !== 6) starters[l.starters.indexOf(learner.id)] = l.starters[6]
    const lineup: Lineup = { formation: '4-4-2', starters }
    const tp = teamPhases(w, d, lineup), slots = WM18.formations['4-4-2'], w442 = [0, 1, 2, 3].map((i) => slots.reduce((t, s) => t + WM22.slots[s][i], 0))
    ;(['attack', 'midfield', 'defence', 'goalkeeping'] as const).forEach((phase, i) => {
      let sum = 0, wt = 0
      starters.forEach((id, k) => {
        const wk = WM22.slots[slots[k]][i]
        if (!wk) return
        sum += wk * d.clones.get(id)!.phases[phase] * proficiencyFactorOf(w.clones[id], slots[k]) * matchFactorOf(w, d, id); wt += wk
      })
      close(tp[phase], sum / wt * (wt / w442[i]) ** WM22.lineExp, `teamPhases ${phase}`)
    })
  },

  'MAT-059'() {
    const { w } = setup('mat-059')
    const s = openSession(synthetic, w)
    startSeason(s)
    const d = s.derived
    const { lineups } = openingLineups(w, d)
    const [h, a] = [CLUBS[3], CLUBS[8]]
    // The home lineup puts an outfield starter on an unlisted slot of level 2, beside one on his main slot and the keeper.
    const l = lineups[h], slots = WM18.formations[l.formation]
    const k2 = l.starters.findIndex((id, k) => slots[k] !== 'GK' && proficiency(w.clones[id], slots[k]) === 2
      && !w.clones[id].otherPositions.some((o) => o.slot === slots[k]))
    const k4 = l.starters.findIndex((id, k) => slots[k] !== 'GK' && w.clones[id].mainPosition === slots[k])
    assert.ok(k2 >= 0 && k4 >= 0, 'the opening lineup has a starter at level 2 off his list and one on his main slot')
    const fresh = w.clones[l.starters[k4]], nine = w.clones[lineups[a].starters[3]]
    fresh.clubMatches = 0; nine.clubMatches = WM195.matches - 1
    const before = new Map(Object.values(w.clones).map((c) => [c.id, { learned: { ...c.learned }, n: c.clubMatches }]))
    const m = openMatch(context(w, d, 4, lineups, h, a))
    advanceMatch(m, 90)
    const r = settleMatch(w, m)
    const played = new Map<CloneId, { slot: Slot; minutes: number }[]>()
    for (const S of m.sides) for (const app of S.apps) {
      const list = played.get(app.id) ?? []
      list.push({ slot: app.slot, minutes: app.to - app.from }); played.set(app.id, list)
    }
    assert.ok(r.substitutions.length > 0, 'a substitute played')
    for (const c of Object.values(w.clones)) {
      const was = before.get(c.id)!
      const expected: Partial<Record<Slot, number>> = { ...was.learned }
      for (const p of played.get(c.id) ?? []) {
        if (c.role !== 'P' && p.slot !== 'GK' && proficiency(c, p.slot) < 3 && p.minutes > 0) {
          const need = WM193.matches * WM193.minutes / Math.min(WM193.max, Math.max(WM193.min, 1 + WM193.perZ * (c.potential[ATTR_INDEX.roleLearning] - F_MEAN * WM193.mean) / (F_MEAN * WM193.sd)))
          const from = Math.max(expected[p.slot] ?? 0, 85 * (proficiency(c, p.slot) - 1)), to = Math.min(170, from + Math.round((85 * p.minutes) / need))
          if (to > from) expected[p.slot] = to
        }
      }
      assert.deepEqual(Object.keys(c.learned).sort(), Object.keys(expected).sort(), `learned slots of ${c.id}`)
      for (const [slot, v] of Object.entries(expected)) assert.equal(c.learned[slot as Slot], v, `learned value of ${c.id} on ${slot}`)
      const n = was.n === null ? null : played.has(c.id) ? Math.min(WM195.matches, was.n + 1) : was.n
      assert.equal(c.clubMatches, n, `matches at the club of ${c.id}`)
    }
    assert.ok((w.clones[l.starters[k2]].learned[slots[k2]] ?? 0) > 0, 'the starter at level 2 learned')
    assert.equal(w.clones[l.starters[k4]].learned[slots[k4]], undefined, 'the main slot learns nothing')
    assert.equal(fresh.clubMatches, 1); assert.equal(nine.clubMatches, WM195.matches)
  },
  'MAT-120'() {
    const { w } = setup('mat-120')
    const band = (v: number) => (v >= 255 ? 4 : v >= 170 ? 3 : v >= 85 ? 2 : 1)
    for (const c of Object.values(w.clones)) for (const slot of SLOTS) {
      const base = 85 * (proficiency(c, slot) - 1), learnt = c.learned[slot]
      assert.equal(proficiencyValue(c, slot), learnt === undefined ? base : Math.max(base, learnt), `${c.id} on ${slot}`)
    }
    const back = Object.values(w.clones).find((c) => c.role === 'D' && c.mainPosition === 'CDF')!
    const c: Clone = { ...back, foot: 'right', otherPositions: [] }
    assert.equal(proficiency(c, 'CMF'), 1)
    assert.equal(proficiencyValue(c, 'CDF'), 255); assert.equal(proficiencyBand(proficiencyValue(c, 'CDF')), 4)
    for (const v of [0, 84, 85, 169, 170]) {
      c.learned = { CMF: v }
      assert.equal(proficiencyValue(c, 'CMF'), v)
      assert.equal(proficiencyBand(v), band(v), `band of ${v}`)
      assert.equal(learnedLevel(c, 'CMF'), band(v) > 1 ? band(v) : null, `learnedLevel at ${v}`)
    }
    assert.deepEqual([0, 84, 85, 169, 170, 254, 255].map(proficiencyBand), [1, 1, 2, 2, 3, 3, 4])
  },
  'MAT-101'() {
    const { w, d } = setup('mat-101')
    const { lineups } = openingLineups(w, d)
    const hf: FitSet = { tempo: 0.6, width: -0.6, pressing: 0.3, lineHeight: -1 }, af: FitSet = { tempo: -0.4, width: 1, pressing: 0, lineHeight: 0.2 }
    const g = goalMultipliers(NEUTRAL_TACTICS, hf, NEUTRAL_TACTICS, af)
    assert.equal(g.own, 1); assert.equal(g.opp, 1)
    assert.equal(injuryMultiplier(NEUTRAL_TACTICS), 1); assert.equal(pressingLoad(WM53.neutral), 1); assert.equal(pressLost(WM53.neutral), 1)
    const [h, a] = [CLUBS[2], CLUBS[7]]
    const fitted = openMatch(sliderContext(w, d, lineups, h, a, NEUTRAL_TACTICS, NEUTRAL_TACTICS, hf, af))
    const bare = openMatch(sliderContext(w, d, lineups, h, a, NEUTRAL_TACTICS, NEUTRAL_TACTICS))
    for (const m of [fitted, bare]) for (const S of m.sides) {
      assert.equal(S.gm, 1); assert.equal(S.im, 1); assert.equal(S.kP, 1)
      for (const app of S.apps) {
        const c = w.clones[app.id]
        close(app.nc, (WM178.noContact * WM178.base / WM178.minutes) * ageMultOf(w, c) * flexMult(c), `non-contact probability of ${c.id}`, 1e-15)
        close(app.cm, resistMult(c), `contact multiplier of ${c.id}`, 1e-12)
      }
    }
    advanceMatch(fitted, 90); advanceMatch(bare, 90)
    assert.deepEqual(finishMatch(fitted), finishMatch(bare))
    assert.deepEqual(fitted.counts, bare.counts)
    const x = chainMatch(fitted), ref = fitted.ctx.reference!, l = expectedGoals(ref.home, ref.away, ref)
    assert.deepEqual(x.lambda, [l.home, l.away])
  },

  'MAT-102'() {
    const { w } = setup('mat-102')
    const s = openSession(synthetic, w)
    startSeason(s)
    const d = s.derived
    const { lineups } = openingLineups(w, d, undefined, undefined, managersOf(w, synthetic))
    const means = leagueOf(d, Object.values(lineups))
    const got = w.seasonState.divisions[0].sliderMeans!
    for (const n of FIT_SLIDERS) close(got[n], means[n], `league mean of ${n}`)
    for (const k of CLUBS) {
      const f = fitOf(d, lineups[k], means)
      for (const n of FIT_SLIDERS) close(sliderFit(d, lineups[k], n, got), f[n], `fit of club ${k} on ${n}`)
    }
    const three = Object.values(lineups).find((l) => l.formation === '3-5-2') ?? formationLineup(w, d, CLUBS[0], '3-5-2', { rotation: false })!
    const back: Lineup = { ...three, starters: three.starters.slice(0, 4) }
    assert.deepEqual(back.starters.map((_, i) => slotsOf(back)[i]), ['GK', 'CDF', 'CDF', 'CDF'])
    assert.equal(sliderFit(d, back, 'width', got), WM54.noWide)
    assert.equal(sliderFit(d, back, 'width', null), WM54.noWide)
    assert.equal(WM54.noWide, -1)
    close(sliderFit(d, back, 'lineHeight', got), fitOf(d, back, got).lineHeight, 'the four starters read for line height')
    // One squad 40 points above the league on every sub-attribute: every fit clamps to 1. The squad is the one closest to the
    // league's means on its weakest slider (the managers' shapes, a 4-3-2-1 among them, leave some squads far below on width)
    const gap = (c: ClubId) => Math.min(...FIT_SLIDERS.map((n) => squadOf(d, lineups[c], n) - got[n]))
    const k = [...CLUBS].sort((a, b) => gap(b) - gap(a) || a - b)[0]
    for (const id of lineups[k].starters) { const cur = d.clones.get(id)!.current; for (let i = 0; i < cur.length; i++) cur[i] = Math.min(255, cur[i] + 40) }
    for (const n of FIT_SLIDERS) {
      assert.ok(squadOf(d, lineups[k], n) - got[n] > 25, `${n}: more than 25 points above the league`)
      assert.equal(sliderFit(d, lineups[k], n, got), 1)
      assert.equal(sliderFit(d, lineups[k], n, null), 0)
    }
  },

  'MAT-103'() {
    const { w, d } = setup('mat-103')
    const { lineups } = openingLineups(w, d)
    const [h, a] = [CLUBS[1], CLUBS[6]]
    for (const n of ['tempo', 'width', 'lineHeight'] as const) for (const fit of [-0.5, 0.8]) for (let v = 1; v <= 5; v++) {
      const dd = v - 3, f = { ...NEUTRAL_FIT, [n]: fit }
      const g = goalMultipliers(withLevels({ [n]: v } as Partial<Tactics>), f as FitSet, NEUTRAL_TACTICS, NEUTRAL_FIT)
      close(g.own, ownTerm(n, dd, fit), `${n} ${v} fit ${fit}: own λ`, 1e-12)
      close(g.opp, oppTerm(n, dd, fit), `${n} ${v} fit ${fit}: opponent's λ`, 1e-12)
    }
    for (let v = 1; v <= 5; v++) {
      const g = goalMultipliers(withLevels({ pressing: v as SliderLevel }), { ...NEUTRAL_FIT, pressing: 0.8 }, NEUTRAL_TACTICS, NEUTRAL_FIT)
      assert.equal(g.own, 1, `pressing ${v} leaves the own λ`); assert.equal(g.opp, 1, `pressing ${v} leaves the opponent's λ`)
    }
    const press = [0.956, 0.982, 1, 1.015, 1.042]
    for (let style = 1; style <= 5; style++) for (let p = 1; p <= 5; p++) {
      close(styleKeep(0.6, style, p), 1 - 0.4 * WM207.lost[style - 1] * press[p - 1], `keep at style ${style}, pressing ${p}`, 1e-12)
    }
    const ht = withLevels({ tempo: 5, width: 1 }), at = withLevels({ lineHeight: 4 })
    const hf: FitSet = { ...NEUTRAL_FIT, tempo: 0.4, width: -0.3 }, af: FitSet = { ...NEUTRAL_FIT, lineHeight: 0.5 }
    const own = ownTerm('tempo', 2, 0.4) * ownTerm('width', -2, -0.3) * oppTerm('lineHeight', 1, 0.5)
    const opp = ownTerm('lineHeight', 1, 0.5) * oppTerm('tempo', 2, 0.4) * oppTerm('width', -2, -0.3)
    const g = goalMultipliers(ht, hf, at, af)
    close(g.own, own, 'home λ across sliders', 1e-12); close(g.opp, opp, 'away λ across sliders', 1e-12)
    const m = openMatch(sliderContext(w, d, lineups, h, a, ht, at, hf, af))
    close(m.sides[0].gm, own, 'the home chance rate', 1e-12); close(m.sides[1].gm, opp, 'the away chance rate', 1e-12)
    advanceMatch(m, 90); finishMatch(m)
    const ref = m.ctx.reference!, l = expectedGoals(ref.home, ref.away, ref), x = chainMatch(m)
    close(x.lambda[0], l.home * own, 'harness home λ', 1e-12); close(x.lambda[1], l.away * opp, 'harness away λ', 1e-12)
  },

  'MAT-104'() {
    const { w } = setup('mat-104')
    const s = openSession(synthetic, w)
    startSeason(s)
    const d = s.derived
    const { lineups } = openingLineups(w, d)
    const [h, a] = [CLUBS[4], CLUBS[9]]
    const neutral = openMatch(sliderContext(w, d, lineups, h, a, NEUTRAL_TACTICS, NEUTRAL_TACTICS))
    for (let v = 1; v <= 5; v++) {
      const kP = 1 + 0.15 * (v - 3), m = openMatch(sliderContext(w, d, lineups, h, a, withLevels({ pressing: v as SliderLevel }), NEUTRAL_TACTICS))
      m.sides[0].apps.forEach((app, i) => {
        const L = d.clones.get(app.id)!.load, n = neutral.sides[0].apps[i]
        close(app.perMin, (WM79.load * L * kP) / WM159.minutes, `pressing ${v}: loss per minute of ${app.id}`, 1e-12)
        close(app.drop, Math.min(0.06, 0.02 * L * kP), `pressing ${v}: drop of ${app.id}`, 1e-12)
        assert.equal(app.nc, n.nc); assert.equal(app.cm, n.cm)
      })
      m.sides[1].apps.forEach((app, i) => { assert.equal(app.perMin, neutral.sides[1].apps[i].perMin) })
    }
    for (let v = 1; v <= 5; v++) {
      const k = v > 3 ? 1 + 0.03 * (v - 3) : 1, m = openMatch(sliderContext(w, d, lineups, h, a, withLevels({ tempo: v as SliderLevel }), NEUTRAL_TACTICS))
      m.sides[0].apps.forEach((app, i) => {
        close(app.nc, neutral.sides[0].apps[i].nc * k, `tempo ${v}: non-contact probability of ${app.id}`, 1e-15)
        close(app.cm, neutral.sides[0].apps[i].cm * k, `tempo ${v}: contact multiplier of ${app.id}`, 1e-12)
      })
      m.sides[1].apps.forEach((app, i) => { assert.equal(app.nc, neutral.sides[1].apps[i].nc) })
    }
    const m = openMatch(sliderContext(w, d, lineups, h, a, withLevels({ pressing: 5 }), NEUTRAL_TACTICS))
    advanceMatch(m, 90)
    const before = new Map(m.sides.flatMap((S) => S.apps.map((app) => [app.id, w.clones[app.id].condition] as const)))
    settleMatch(w, m)
    m.sides.forEach((S, side) => {
      for (const app of S.apps) {
        const kP = side === 0 ? 1.3 : 1, L = d.clones.get(app.id)!.load
        close(w.clones[app.id].condition, Math.max(0, before.get(app.id)! - WM79.load * L * kP * (app.to - app.from) / WM159.minutes), `condition of ${app.id}`, 1e-9)
      }
    })
  },

  'MAT-105'(row) {
    const fits = need(when(row), 'fits').split('; ')[0].split(', ').map((x) => (x.includes('/') ? Math.sign(Number.parseFloat(x.replace('−', '-'))) / 3 : Number(x.replace('−', '-'))))
    assert.deepEqual(fits.map((f) => aiLevel(f)), [5, 4, 4, 3, 3, 3, 2, 2, 1])
    for (const f of fits) assert.deepEqual(aiTactics({ tempo: f, width: f, pressing: f, lineHeight: f }), expectAi({ tempo: f, width: f, pressing: f, lineHeight: f }), `fit ${f}`)
    const { w } = setup('mat-105')
    const s = openSession(synthetic, w)
    const own: Tactics = withLevels({ pressing: 5, passingStyle: 1 })
    const set = applyCommand(s, { type: 'set-tactics', tactics: own })
    assert.ok(set.ok, 'set-tactics accepted')
    startSeason(s)
    const means = w.seasonState.divisions[0].sliderMeans!, managers = managersOf(w, synthetic)
    // Each side's fit as WM-54 reads it at kick-off: the clones develop only after the matchday's matches.
    const seen: { md: number; m: MatchState; fits: [FitSet, FitSet] }[] = []
    let md = 0
    s.harness = { observer: (m) => { seen.push({ md, m, fits: [fitOf(s.derived, m.ctx.home.lineup, means), fitOf(s.derived, m.ctx.away.lineup, means)] }) } }
    for (md = 1; md <= 6; md++) playMatchday(s)
    const byClub = new Map<ClubId, { md: number; lineup: Lineup; tactics: Tactics; fit: FitSet }[]>()
    for (const { md: day, m, fits } of seen) for (const side of [m.ctx.home, m.ctx.away]) {
      const k = side === m.ctx.home ? m.ctx.fixture.homeId : m.ctx.fixture.awayId
      const f = fits[side === m.ctx.home ? 0 : 1]
      for (const n of FIT_SLIDERS) close(side.fit![n], f[n], `fit of ${k} on matchday ${day}`)
      assert.deepEqual(side.tactics, k === w.userClubId ? own : expectAi(f, managers(k)?.style ?? null), `sliders of ${k} on matchday ${day}`)
      const list = byClub.get(k) ?? []
      list.push({ md: day, lineup: side.lineup, tactics: side.tactics, fit: f }); byClub.set(k, list)
    }
    const changed = [...byClub].filter(([k, l]) => k !== w.userClubId && l.some((x, i) => i > 0 && JSON.stringify(x.tactics) !== JSON.stringify(l[i - 1].tactics)))
    assert.ok(changed.length > 0, 'some AI club changes its sliders when its fit changes')
    // the fit reads the lineup's clones as they developed, so a club keeping its lineup can still cross a level
    for (const [, l] of changed) l.forEach((x, i) => { if (i > 0 && JSON.stringify(x.tactics) !== JSON.stringify(l[i - 1].tactics)) assert.notDeepEqual(x.fit, l[i - 1].fit) })
  },

  'MAT-106'() {
    const { w } = setup('mat-106')
    const s = openSession(synthetic, w)
    const d = s.derived
    const managers = managersOf(w, synthetic)
    const read = () => {
      const { means, lineups } = openingLineups(w, d, undefined, undefined, managers)
      return {
        means, sliders: leagueOf(d, Object.values(lineups)),
        clubs: CLUBS.map((k) => {
          const auto = autoLineup(w, d, k, means, { rotation: true, competition: 0, manager: managers(k) })
          return { auto, bench: pickBench(w, d, k, auto, 0), phases: teamPhases(w, d, auto), s: clubStrength(teamPhases(w, d, auto), means) }
        }),
      }
    }
    for (const k of CLUBS) w.clubs[k].tactics = uniform(1)
    const low = read()
    for (const k of CLUBS) w.clubs[k].tactics = uniform(5)
    const high = read()
    const { means, lineups } = openingLineups(w, d, undefined, undefined, managers), sm = leagueOf(d, Object.values(lineups))
    for (const k of CLUBS) w.clubs[k].tactics = expectAi(fitOf(d, lineups[k], sm))
    const ai = read()
    assert.deepEqual(high, low); assert.deepEqual(ai, low)
    const hash = worldHash(w)
    for (const k of CLUBS) matchTactics(d, k, lineups[k], sm, true, w.clubs[k].tactics)
    assert.equal(worldHash(w), hash, 'building the sides with AI sliders writes nothing')
    startSeason(s)
    assert.deepEqual(w.seasonState.divisions[0].leagueMeans, means)
    assert.deepEqual(w.seasonState.divisions[0].sliderMeans, sm)
  },
  'MAT-110'() {
    const { w, d, lineups, ctx } = buildChain('mat-110')
    const [h] = chainPack.league.clubIds
    const own = formationLineup(w, d, h, '4-6-0', { rotation: false })
    const slots = WM18.formations['4-6-0'] as readonly Slot[]
    assert.ok(!slots.some((s) => s !== 'GK' && slotLine(s) === 5), 'no FW slot')
    const am = ['LAM', 'CAM', 'RAM'].map((s) => slots.indexOf(s as Slot))
    const means = CH.chainMeans(d, chainPack.league.clubIds.map((k) => (k === h ? own : lineups[k])))
    let shots = 0, goals = 0
    for (let index = 0; index < 20; index++) {
      const base = ctx({ index })
      const m = CH.openMatch({ ...base, means, home: { ...base.home, lineup: own, bench: CH.pickBench(w, d, h, own, 0) } })
      const S = m.sides[0]
      for (let lane = 0; lane < 3; lane++) {
        assert.deepEqual(S.cover[12 + lane], [am[lane]], `FW zone ${lane} covered by its AM slot`)
        assert.equal(S.steps[12 + lane], 1, `FW zone ${lane} at one step`)
      }
      CH.advanceMatch(m, 90)
      assert.ok(m.minute >= 90, `match ${index} plays to 90`)
      assert.ok(Number.isFinite(S.gain), `match ${index}: the lean gain is finite`)
      shots += S.shots; goals += S.goals
      const ids = new Set(S.apps.map((a) => a.id))
      for (const g of m.goals) if (g.side === 0 && g.cloneId !== null) assert.ok(ids.has(g.cloneId), `match ${index}: a goal by one of its clones`)
    }
    assert.ok(shots > 0, 'the 4-6-0 side shoots')
    assert.ok(goals > 0, 'the 4-6-0 side scores')
  },
  'MAT-111'() {
    const dna = (pos: string) => synthetic.pack.players.find((p) => p.mainPosition === pos)!
    const clone = (pos: string, extra: Partial<Clone> = {}): Clone =>
      ({ ...createClone(dna(pos), { id: 1 as CloneId, birthSeason: -25, clubId: null, seed: 'mat-111', name: NAME }), otherPositions: [], ...extra })
    assert.equal(slotLine('LIB'), 1, 'the libero on the DF line')
    assert.equal(slotSide('LIB'), 'C', 'the libero in the centre lane')
    assert.equal(CH.zoneOf('LIB'), CH.zoneOf('CDF'), "the libero in CDF's zone")
    assert.equal(proficiency(clone('CDF', { otherPositions: [{ slot: 'LIB', level: 4 }] }), 'LIB'), 4, 'listed')
    assert.equal(proficiency(clone('GK'), 'LIB'), 1, 'a goalkeeper')
    assert.equal(proficiency(clone('CDF'), 'LIB'), 3, 'a centre-back, one below his CDF level 4')
    assert.equal(proficiency(clone('CDM'), 'LIB'), 1, 'a CDM, one below his CDF level 2')
    assert.equal(proficiency(clone('CFW'), 'LIB'), 1, 'a CFW, never below 1')
    assert.equal(proficiency(clone('CDM', { otherPositions: [{ slot: 'CDF', level: 3 }] }), 'LIB'), 2, 'a CDM listing CDF at 3')
  },

  'MAT-112'() {
    const { w, d, lineups, ctx } = buildChain('mat-112')
    const [h] = chainPack.league.clubIds
    let matches = 0, shots = 0, goals = 0
    for (const f of ['1-3-3-3', '1-3-3-1-2', '1-2-5-2'] as const) {
      const own = formationLineup(w, d, h, f, { rotation: false })
      const slots = WM18.formations[f] as readonly Slot[]
      const lib = slots.indexOf('LIB'), cdf = slots.flatMap((s, i) => (s === 'CDF' ? [i] : []))
      const means = CH.chainMeans(d, chainPack.league.clubIds.map((k) => (k === h ? own : lineups[k])))
      for (let index = 0; index < 6; index++) {
        const base = ctx({ index })
        const m = CH.openMatch({ ...base, means, home: { ...base.home, lineup: own, bench: CH.pickBench(w, d, h, own, 0) } })
        const S = m.sides[0], z = CH.zoneOf('CDF')
        assert.deepEqual([...S.cover[z]].sort((a, b) => a - b), [lib, ...cdf].sort((a, b) => a - b), `${f}: the libero covers the DF centre zone with the CDF slots`)
        const libero = S.xi[lib]!
        if (libero.role === 'D') assert.equal(CH.classOf(libero), 'CB', `${f}: a defender at LIB plays as a centre-back`)
        CH.advanceMatch(m, 90)
        assert.ok(m.minute >= 90, `${f} match ${index} plays to 90`)
        assert.ok(Number.isFinite(S.gain), `${f} match ${index}: the lean gain is finite`)
        shots += S.shots; goals += S.goals; matches++
      }
    }
    assert.equal(matches, 18)
    assert.ok(shots > 0, 'the libero sides shoot')
    assert.ok(goals > 0, 'the libero sides score')
  },
}
