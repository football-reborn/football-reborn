// The season-1 draft by role as a step machine (WM-15, WM-16, WM-126, DEC-64; runtime-design §9.7). Every club already holds
// its 18 (WM-144); seven rounds, GK, DEF, DEF, MID, MID, FW, FW, give each club one clone of the round's role a round, picked
// among the free clones of that role. Each step gives the club on the clock one pick through `choose`; the user's turns 
// swap only `choose`. The state holds the rounds' orders and the cursor; the free clones are derived from the world (clubId null).
import { ageOf } from './ageing.ts'
import { WM16, WM39, WM126 } from './constants.ts'
import { leagueDivisions } from './fixtures.ts'
import type { CloneId, ClubId } from './ids.ts'
import { stream } from './rng.ts'
import { setClub } from './shirts.ts'
import type { Role, World } from './types.ts'

export interface DraftState {
  order: ClubId[][]                         // the clubs in pick order, one list per round (WM-16, WM-126)
  cursor: { round: number; turn: number }   // the club on the clock: order[round][turn]
  done: boolean
  redraws?: number                          // WM-220: the user's redraws so far, absent before the first; the first pick drops it
  picks?: CloneId[][]                       // each round's picks so far in pick order, absent before the first pick
}
export type DraftChoice = (clubId: ClubId, options: CloneId[]) => CloneId

/** WM-16: the role a round drafts. */
export const roundRole = (round: number): Role => WM16.rounds[round]

/** WM-126: the clubs of each division tier in ascending id, tier 0 every league's Liga Prima, tier 1 every Liga Secunda; the fixture is one tier. */
export function draftTiers(world: World): ClubId[][] {
  const tiers: ClubId[][] = []
  world.leagues.forEach((_, l) => leagueDivisions(world, l).forEach((d, t) => { (tiers[t] ??= []).push(...world.divisions[d].clubIds) }))
  return tiers.map((t) => [...t].sort((a, b) => a - b))
}

/**
 * WM-16, WM-126: each round's clubs in pick order. stream(seed, 'draft') shuffles each tier once, tier 0 first, then, with more
 * than one tier, every club in ascending id into one order; a round before `tieredRounds` takes the tiers in turn, each in its
 * own order, and a later round the one order of every club; an odd round (the 2nd, 4th, 6th) reverses each order, a snake.
 */
export function draftOrder(world: World, tieredRounds: number = WM126.tieredRounds): ClubId[][] {
  const rng = stream(world.seed, 'draft')
  const tiers = draftTiers(world)
  for (const t of tiers) rng.shuffle(t)
  const all = tiers.flat().sort((a, b) => a - b)
  if (tiers.length > 1) rng.shuffle(all)
  return WM16.rounds.map((_, k) => (k < tieredRounds || tiers.length === 1 ? tiers : [all]).flatMap((o) => (k % 2 === 0 ? o : [...o].reverse())))
}

/** The clones of `role` with no club at an eligible age, the round's candidates, in ascending id (WM-12, WM-16). */
export function freeOfRole(world: World, role: Role): CloneId[] {
  const out: CloneId[] = []
  for (const c of Object.values(world.clones)) if (c.clubId === null && c.role === role && ageOf(c, world.season) >= WM39.eligibleAge) out.push(c.id)
  return out
}

// Moves the cursor to the next turn with a candidate; a round whose role has no free clone left ends at once.
function settle(world: World, s: DraftState): DraftState {
  if (s.done) return s
  let { round, turn } = s.cursor
  const picks = s.picks ? { picks: s.picks } : {}
  while (round < s.order.length) {
    if (turn < s.order[round].length && freeOfRole(world, roundRole(round)).length > 0) return { order: s.order, cursor: { round, turn }, done: false, ...picks }
    round++
    turn = 0
  }
  return { order: s.order, cursor: { round, turn: 0 }, done: true, ...picks }
}

/** The draft at its start: the rounds' orders and the first club on the clock. */
export function startDraft(world: World, tieredRounds: number = WM126.tieredRounds): DraftState {
  return settle(world, { order: draftOrder(world, tieredRounds), cursor: { round: 0, turn: 0 }, done: false })
}

// The club on the clock of a settled, unfinished state, the round's role and its candidates by id.
function clockOf(world: World, s: DraftState): { clubId: ClubId; role: Role; options: CloneId[] } {
  const role = roundRole(s.cursor.round)
  return { clubId: s.order[s.cursor.round][s.cursor.turn], role, options: freeOfRole(world, role) }
}

function pick(world: World, s: DraftState, clock: { clubId: ClubId; options: CloneId[] }, choose: DraftChoice): DraftState {
  const id = choose(clock.clubId, clock.options)
  if (!clock.options.includes(id)) throw new Error(`clone ${id} is not an option for club ${clock.clubId}`)
  setClub(world, world.clones[id], clock.clubId)
  const picks = s.order.map((_, k) => (k === s.cursor.round ? [...(s.picks?.[k] ?? []), id] : s.picks?.[k] ?? []))
  return settle(world, { order: s.order, cursor: { round: s.cursor.round, turn: s.cursor.turn + 1 }, done: false, picks })
}

/** The club on the clock and the free clones of the round's role, by id; null when done. */
export function draftOnClock(world: World, state: DraftState): { clubId: ClubId; options: CloneId[] } | null {
  const s = settle(world, state)
  if (s.done) return null
  const { clubId, options } = clockOf(world, s)
  return { clubId, options }
}

/** The settled state, the club on the clock, the round, its role and its candidates by id; null when done. */
export function draftTurn(world: World, state: DraftState): { state: DraftState; clubId: ClubId; round: number; role: Role; options: CloneId[] } | null {
  const s = settle(world, state)
  if (s.done) return null
  return { state: s, round: s.cursor.round, ...clockOf(world, s) }
}

/** One pick by the club on the clock; returns the state with the next club on the clock. */
export function draftStep(world: World, state: DraftState, choose: DraftChoice): DraftState {
  const s = settle(world, state)
  return s.done ? s : pick(world, s, clockOf(world, s), choose)
}

/** Steps until the draft ends or `stop` holds for the club on the clock, which then keeps its turn. */
export function runDraft(world: World, state: DraftState, choose: DraftChoice, stop?: (clubId: ClubId) => boolean): DraftState {
  let s = settle(world, state)
  while (!s.done) {
    const clock = clockOf(world, s)
    if (stop?.(clock.clubId)) break
    s = pick(world, s, clock, choose)
  }
  return s
}
