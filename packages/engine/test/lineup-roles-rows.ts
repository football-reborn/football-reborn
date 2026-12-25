// Rows of WM-24 and WM-20: an automatic lineup first fields the fewest clones Awkward, then the highest
// Σ slot value × match factor (+ the youth bonus with rotation). MAT-170…MAT-173; run by lineup-roles.test.ts and
// specs/adapters/lineup-roles.ts.
import assert from 'node:assert/strict'

import {
  WM18, WM39, WM75, buildDerived, buildPackIndex, createWorld, deriveClone, formationLineup, formationLineups,
  matchFactorOf, openingLineups, proficiencyBand, proficiencyValue, slotLine, slotValue, validateLineup,
  type Clone, type CloneId, type ClubId, type Derived, type Lineup, type Slot, type World,
} from '../src/index.ts'
import { fillLineup } from '../src/lineup.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const synthetic = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const CLUBS = [...synthetic.league.clubIds].sort((a, b) => a - b)
const SLOTS_442 = WM18.formations['4-4-2']

function fresh(seed: string): { w: World; d: Derived } {
  const w = createWorld(synthetic, { seed, userClubId: synthetic.league.clubIds[0] })
  return { w, d: buildDerived(w) }
}

// WM-20: Awkward is a proficiency value below 85, band 1.
const awkward = (c: Clone, slot: Slot): boolean => proficiencyBand(proficiencyValue(c, slot)) === 1
const ageIn = (w: World, c: Clone): number => w.season - c.birthSeason
const clonesOf = (w: World, club: ClubId): Clone[] =>
  Object.values(w.clones).filter((c) => c.clubId === club).sort((a, b) => a.id - b.id)
const fitOf = (w: World, club: ClubId): Clone[] =>
  clonesOf(w, club).filter((c) => c.injuredFor === 0 && ageIn(w, c) >= WM39.eligibleAge)
const lineClones = (fit: readonly Clone[], role: Clone['role'], line: number, n: number): Clone[] =>
  fit.filter((c) => c.role === role && slotLine(c.mainPosition) === line).slice(0, n)

const valueOf = (w: World, d: Derived) => (id: CloneId, slot: Slot): number =>
  slotValue(d, id, slot) * matchFactorOf(w, d, id)
const isAwkwardOf = (w: World) => (id: CloneId, slot: Slot): boolean => awkward(w.clones[id], slot)

// Lexicographic exhaustive search over assignments of `ids` to `slots` (dynamic programming over used-clone masks):
// the fewest Awkward fills, and the highest total among assignments with that many.
function exhaustiveLex(
  value: (id: CloneId, slot: Slot) => number,
  isAwkward: (id: CloneId, slot: Slot) => boolean,
  ids: readonly CloneId[],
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
  if (!best) throw new Error('exhaustiveLex: no assignment')
  return best
}

// Plain exhaustive maximum of Σ value, with the assignment it chooses.
function exhaustiveMaxAssignment(
  value: (id: CloneId, slot: Slot) => number,
  ids: readonly CloneId[],
  slots: readonly Slot[],
): { total: number; starters: CloneId[] } {
  let layer = new Map<number, { total: number; starters: CloneId[] }>([[0, { total: 0, starters: [] }]])
  for (const slot of slots) {
    const next = new Map<number, { total: number; starters: CloneId[] }>()
    for (const [mask, state] of layer) {
      ids.forEach((id, j) => {
        if (mask & (1 << j)) return
        const m = mask | (1 << j), total = state.total + value(id, slot)
        const cur = next.get(m)
        if (!cur || total > cur.total) next.set(m, { total, starters: [...state.starters, id] })
      })
    }
    layer = next
  }
  let best: { total: number; starters: CloneId[] } | null = null
  for (const state of layer.values()) if (!best || state.total > best.total) best = state
  if (!best) throw new Error('exhaustiveMaxAssignment: no assignment')
  return best
}

// Σ slot value × match factor (+ the WM-75 youth bonus with rotation) of a lineup.
function lineupTotal(w: World, d: Derived, lineup: Lineup, rotation: boolean): number {
  const slots = WM18.formations[lineup.formation]
  return lineup.starters.reduce((sum, id, i) => sum
    + slotValue(d, id, slots[i]) * matchFactorOf(w, d, id)
    + (rotation && ageIn(w, w.clones[id]) <= WM75.youthMaxAge ? WM75.bonus : 0), 0)
}

/**
 * MAT-170: the plain maximum fields the strong forward Awkward in a DF slot and leaves the weak defender out; the
 * 4-4-2 assignment, rotation off and on, fields no clone Awkward with the goalkeeper in goal, the four defenders in the
 * DF slots and the strong forward in a FW slot, with the highest total among the assignments with no Awkward fill.
 */
export function mat170(): void {
  let found: {
    w: World; d: Derived; club: ClubId; chosen: Clone[]; zero: { awkward: number; total: number }
    strong: Clone; weak: Clone; plain: { total: number; starters: CloneId[] }
  } | null = null
  for (const k of CLUBS) {
    const { w, d } = fresh('mat-170')
    const fit = fitOf(w, k)
    const gk = lineClones(fit, 'P', 0, 1)
    const defs = lineClones(fit, 'D', 1, 4)
    const mids = lineClones(fit, 'M', 3, 4)
    const fwds = lineClones(fit, 'F', 5, 3)
    if (gk.length < 1 || defs.length < 4 || mids.length < 4 || fwds.length < 3) continue
    const twelve = [...gk, ...defs, ...mids, ...fwds]
    const ids = twelve.map((c) => c.id)
    const zero = exhaustiveLex(() => 0, isAwkwardOf(w), ids, SLOTS_442)
    if (zero.awkward !== 0) continue   // this club's twelve cannot fill 4-4-2 with no Awkward fill
    for (const c of clonesOf(w, k)) if (!ids.includes(c.id)) c.injuredFor = 5
    for (const c of twelve) c.condition = 100
    const defenders = twelve.filter((c) => c.role === 'D')
    const forwards = twelve.filter((c) => c.role === 'F')
    const original = new Map(twelve.map((c) => [c.id, Uint8Array.from(c.potential)]))
    const value = valueOf(w, d)
    let strong: Clone | null = null
    let weak: Clone | null = null
    let plain: { total: number; starters: CloneId[] } | null = null
    for (const f of forwards) {
      for (const df of defenders) {
        for (const c of twelve) {
          c.potential.set(original.get(c.id)!)
          deriveClone(w, d, c.id)
        }
        f.potential.fill(230)
        df.potential.fill(40)
        deriveClone(w, d, f.id)
        deriveClone(w, d, df.id)
        const assignment = exhaustiveMaxAssignment(value, ids, SLOTS_442)
        const strongSlot = assignment.starters.indexOf(f.id)
        if (strongSlot >= 0 && slotLine(SLOTS_442[strongSlot]) === 1 && awkward(f, SLOTS_442[strongSlot])
          && !assignment.starters.includes(df.id)) {
          strong = f; weak = df; plain = assignment
          break
        }
      }
      if (strong) break
    }
    if (strong && weak && plain) { found = { w, d, club: k, chosen: twelve, zero, strong, weak, plain }; break }
  }
  assert.ok(found !== null,
    'MAT-170 precondition: no club has a goalkeeper, 4 defenders, 4 midfielders and 3 forwards whose plain maximum fields a strong forward Awkward in a DF slot and leaves a weak defender out')
  const { w, d, club, chosen, zero, strong, weak, plain } = found
  assert.equal(zero.awkward, 0, `MAT-170 precondition: club ${club} has ${zero.awkward} Awkward fills in every 4-4-2 assignment`)
  const ids = chosen.map((c) => c.id)
  const keeper = chosen.find((c) => c.role === 'P')!
  const defenders = chosen.filter((c) => c.role === 'D')
  const strongIdx = plain.starters.indexOf(strong.id)
  assert.ok(strongIdx >= 0 && slotLine(SLOTS_442[strongIdx]) === 1 && awkward(strong, SLOTS_442[strongIdx]),
    `MAT-170 precondition: the plain maximum does not field the strong forward ${strong.id} Awkward in a DF slot`)
  assert.ok(!plain.starters.includes(weak.id),
    `MAT-170 precondition: the plain maximum keeps the weak defender ${weak.id}`)

  const defIds = new Set(defenders.map((c) => c.id))
  const dfIndices = SLOTS_442.flatMap((s, i) => (slotLine(s) === 1 ? [i] : []))
  const fwIndices = SLOTS_442.flatMap((s, i) => (slotLine(s) === 5 ? [i] : []))
  for (const rotation of [false, true]) {
    const lineup = formationLineup(w, d, club, '4-4-2', { rotation })
    const awk = lineup.starters.reduce((n, id, i) => n + (awkward(w.clones[id], SLOTS_442[i]) ? 1 : 0), 0)
    assert.equal(awk, 0, `MAT-170 rotation ${rotation}: the lineup fields ${awk} clones Awkward`)
    assert.equal(lineup.starters[0], keeper.id, `MAT-170 rotation ${rotation}: the goalkeeper is not in goal`)
    assert.ok(dfIndices.every((i) => defIds.has(lineup.starters[i])),
      `MAT-170 rotation ${rotation}: the 4 defenders are not in the DF slots`)
    assert.ok(lineup.starters.includes(weak.id), `MAT-170 rotation ${rotation}: the weak defender is left out`)
    assert.ok(fwIndices.some((i) => lineup.starters[i] === strong.id),
      `MAT-170 rotation ${rotation}: the strong forward is not in a FW slot`)
    const search = exhaustiveLex(
      (id, slot) => slotValue(d, id, slot) * matchFactorOf(w, d, id)
        + (rotation && ageIn(w, w.clones[id]) <= WM75.youthMaxAge ? WM75.bonus : 0),
      isAwkwardOf(w), ids, SLOTS_442)
    assert.equal(search.awkward, 0, `MAT-170 rotation ${rotation}: the lexicographic search finds ${search.awkward} Awkward fills`)
    const total = lineupTotal(w, d, lineup, rotation)
    assert.ok(Math.abs(total - search.total) < 1e-6, `MAT-170 rotation ${rotation}: total ${total} against ${search.total}`)
  }
}

/**
 * MAT-171: with a goalkeeper, 3 defenders and 8 midfielders/forwards Awkward at every DF slot, 4-4-2 fields exactly one
 * clone Awkward, in a DF slot, the fewest and highest-total assignment with one Awkward fill; 11 distinct fit clones of the
 * club, and validateLineup finds no problem.
 */
export function mat171(): void {
  const { w, d } = fresh('mat-171')
  const dfSlots = SLOTS_442.filter((s) => slotLine(s) === 1)
  let club: ClubId | null = null
  let chosen: Clone[] | null = null
  for (const k of CLUBS) {
    const fit = fitOf(w, k)
    const gk = lineClones(fit, 'P', 0, 1)
    const defs = lineClones(fit, 'D', 1, 3)
    const mids = fit.filter((c) => c.role === 'M' && slotLine(c.mainPosition) !== 2
      && dfSlots.every((s) => awkward(c, s))).slice(0, 4)
    const fwds = fit.filter((c) => c.role === 'F' && dfSlots.every((s) => awkward(c, s))).slice(0, 4)
    if (gk.length < 1 || defs.length < 3 || mids.length < 4 || fwds.length < 4) continue
    const twelve = [...gk, ...defs, ...mids, ...fwds]
    const search = exhaustiveLex(valueOf(w, d), isAwkwardOf(w), twelve.map((c) => c.id), SLOTS_442)
    if (search.awkward !== 1) continue
    club = k; chosen = twelve
    break
  }
  assert.ok(club !== null && chosen !== null,
    'MAT-171 precondition: no club has a goalkeeper, 3 defenders, 4 midfielders and 4 forwards whose 4-4-2 assignment needs exactly one Awkward fill')

  const ids = chosen.map((c) => c.id)
  for (const c of clonesOf(w, club)) if (!ids.includes(c.id)) c.injuredFor = 5
  for (const c of chosen) c.condition = 100
  const search = exhaustiveLex(valueOf(w, d), isAwkwardOf(w), ids, SLOTS_442)
  assert.equal(search.awkward, 1, `MAT-171 precondition: the fewest Awkward fills is ${search.awkward}, not 1`)
  const lineup = formationLineup(w, d, club, '4-4-2', { rotation: false })
  const awkIndices = lineup.starters.flatMap((id, i) => (awkward(w.clones[id], SLOTS_442[i]) ? [i] : []))
  assert.equal(awkIndices.length, 1, `MAT-171: the lineup fields ${awkIndices.length} clones Awkward, not 1`)
  const awkIndex = awkIndices[0]
  assert.equal(slotLine(SLOTS_442[awkIndex]), 1, `MAT-171: the Awkward fill is in ${SLOTS_442[awkIndex]}, not a DF slot`)
  const keeper = chosen.find((c) => c.role === 'P')!
  const defenders = chosen.filter((c) => c.role === 'D')
  assert.equal(lineup.starters[0], keeper.id, 'MAT-171: the goalkeeper is not in goal')
  const dfIndices = SLOTS_442.flatMap((s, i) => (slotLine(s) === 1 ? [i] : []))
  const otherDf = dfIndices.filter((i) => i !== awkIndex)
  const defIds = new Set(defenders.map((c) => c.id))
  assert.equal(otherDf.length, 3)
  assert.ok(otherDf.every((i) => defIds.has(lineup.starters[i])),
    'MAT-171: the 3 defenders are not in the other DF slots')
  const total = lineupTotal(w, d, lineup, false)
  assert.ok(Math.abs(total - search.total) < 1e-6, `MAT-171: total ${total} against ${search.total}`)
  assert.equal(new Set(lineup.starters).size, 11, 'MAT-171: the eleven does not hold 11 distinct clones')
  for (const id of lineup.starters) {
    const c = w.clones[id]
    assert.equal(c.clubId, club, `MAT-171: clone ${id} is not of club ${club}`)
    assert.equal(c.injuredFor, 0, `MAT-171: clone ${id} is injured`)
  }
  assert.deepEqual(validateLineup(w, club, lineup), [], 'MAT-171: validateLineup finds a problem')
}

/**
 * MAT-172: fillLineup gives an injured DF slot to the best Competent clone outside the eleven, though the strong forward
 * outside it is higher; with every Competent clone injured, the forward takes it, Awkward; the other ten keep their slots.
 */
export function mat172(): void {
  let found: { w: World; d: Derived; club: ClubId; held: Lineup; slotIndex: number; forward: Clone; expected: Clone } | null = null
  for (const club of CLUBS) {
    const { w, d } = fresh('mat-172')
    const held = formationLineup(w, d, club, '4-4-2', { rotation: false })
    const eleven = new Set(held.starters)
    const dfIndices = SLOTS_442.flatMap((s, i) => (slotLine(s) === 1 ? [i] : []))
    const forwards = fitOf(w, club).filter((c) => !eleven.has(c.id) && c.role === 'F')
    const saved = new Map(forwards.map((c) => [c.id, Uint8Array.from(c.potential)]))
    for (const slotIndex of dfIndices) {
      const slot = SLOTS_442[slotIndex]
      const starter = w.clones[held.starters[slotIndex]]
      for (const f of forwards) {
        starter.injuredFor = 5
        f.potential.fill(230)
        deriveClone(w, d, f.id)
        const fv = slotValue(d, f.id, slot) * matchFactorOf(w, d, f.id)
        const nonAwkward = fitOf(w, club).filter((c) => c.id !== f.id && !eleven.has(c.id) && !awkward(c, slot))
        const ok = awkward(f, slot) && nonAwkward.length > 0
          && nonAwkward.every((c) => fv > slotValue(d, c.id, slot) * matchFactorOf(w, d, c.id))
        if (ok) {
          const expected = [...nonAwkward].sort((a, b) =>
            slotValue(d, b.id, slot) * matchFactorOf(w, d, b.id)
            - slotValue(d, a.id, slot) * matchFactorOf(w, d, a.id) || a.id - b.id)[0]
          found = { w, d, club, held, slotIndex, forward: f, expected }
          break
        }
        f.potential.set(saved.get(f.id)!)
        deriveClone(w, d, f.id)
        starter.injuredFor = 0
      }
      if (found) break
    }
    if (found) break
  }
  assert.ok(found !== null,
    'MAT-172 precondition: no club, DF slot and forward outside the eleven satisfy the precondition')
  const { w, d, club, held, slotIndex, forward, expected } = found
  const slot = SLOTS_442[slotIndex]
  assert.ok(awkward(forward, slot), `MAT-172 precondition: forward ${forward.id} is not Awkward at ${slot}`)
  const forwardValue = slotValue(d, forward.id, slot) * matchFactorOf(w, d, forward.id)
  const eleven = new Set(held.starters)
  for (const c of fitOf(w, club)) {
    if (c.id === forward.id || eleven.has(c.id) || awkward(c, slot)) continue
    const cv = slotValue(d, c.id, slot) * matchFactorOf(w, d, c.id)
    assert.ok(forwardValue > cv, `MAT-172 precondition: forward value ${forwardValue} is not above ${c.id}'s ${cv}`)
  }

  const got = fillLineup(w, d, club, held, 0, 'user')
  assert.equal(got.starters[slotIndex], expected.id,
    `MAT-172: fillLineup gives ${slot} to ${got.starters[slotIndex]} (Awkward: ${awkward(w.clones[got.starters[slotIndex]], slot)}) instead of the best Competent clone ${expected.id}`)
  assert.ok(got.starters.every((id, i) => i === slotIndex || id === held.starters[i]),
    'MAT-172: fillLineup changed a slot other than the injured DF slot')

  for (const c of clonesOf(w, club)) {
    if (c.injuredFor === 0 && !eleven.has(c.id) && !awkward(c, slot)) c.injuredFor = 5
  }
  const got2 = fillLineup(w, d, club, held, 0, 'user')
  assert.equal(got2.starters[slotIndex], forward.id,
    `MAT-172: with every Competent candidate injured, fillLineup gives ${slot} to ${got2.starters[slotIndex]}, not the forward ${forward.id}`)
  assert.ok(got2.starters.every((id, i) => i === slotIndex || id === held.starters[i]),
    'MAT-172: fillLineup changed a slot other than the injured DF slot')
}

/**
 * MAT-173: on seeds mat-173-1…mat-173-5, every club's formation lineups (rotation off and on) and matchday-1 opening
 * lineup field no clone Awkward in a slot that a candidate outside the eleven fills Competent or better.
 */
export function mat173(): void {
  const violations: string[] = []
  for (let n = 1; n <= 5; n++) {
    const seed = `mat-173-${n}`
    const { w, d } = fresh(seed)
    const opening = openingLineups(w, d).lineups
    const check = (club: ClubId, lineup: Lineup, rotation: boolean) => {
      const slots = WM18.formations[lineup.formation]
      const eleven = new Set(lineup.starters)
      const candidates = clonesOf(w, club).filter((c) => c.injuredFor === 0 && ageIn(w, c) >= WM39.eligibleAge
        && (!rotation || c.condition >= WM75.rest))
      lineup.starters.forEach((id, i) => {
        const slot = slots[i]
        if (!awkward(w.clones[id], slot)) return
        const better = candidates.filter((c) => !eleven.has(c.id) && !awkward(c, slot))
        if (better.length > 0) {
          violations.push(`${seed} club ${club} ${lineup.formation} slot ${slot}: starter ${id} Awkward, candidates ${better.map((c) => c.id).join(',')} fill it Competent or better`)
        }
      })
    }
    for (const club of CLUBS) {
      for (const rotation of [false, true]) {
        for (const lineup of formationLineups(w, d, club, { rotation })) check(club, lineup, rotation)
      }
      check(club, opening[club], true)
    }
  }
  assert.deepEqual(violations, [],
    `MAT-173: lineups field a clone Awkward where a candidate outside the eleven fills the slot Competent or better:\n${violations.slice(0, 20).join('\n')}`)
}
