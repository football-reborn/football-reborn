// Clone creation from DNA (WM-2, WM-3, WM-6, WM-7, WM-8, WM-188, WM-189; DEC-3, DEC-12) and the clone's name (WM-145,
// WM-146). The DNA is read, never written.
import type { RuntimePlayer } from '@football-reborn/contract'
import { ATTRS, ATTR_INDEX, clampByte } from './attrs.ts'
import { WM2, WM3, WM6, WM7, WM8, WM31, WM188, WM189 } from './constants.ts'
import type { CloneId, ClubId, CoachId, DnaId, Season } from './ids.ts'
import { clamp } from './math.ts'
import type { PackIndex } from './pack-index.ts'
import { stream } from './rng.ts'
import type { Clone, CloneName, Foot, Level, Role, Slot, World } from './types.ts'


/** WM-2: the mean fidelity, (min + mode + max) / 3, the scale of a clone's potential against its DNA. */
export const FIDELITY_MEAN = (WM2.min + WM2.mode + WM2.max) / 3
/** z of a clone's potential value on the clones' scale: the DNA mean and sd × the mean fidelity. */
export const cloneZ = (x: number, mean: number, sd: number): number => (x - FIDELITY_MEAN * mean) / (FIDELITY_MEAN * sd)
/** z of the WM-6 growth score G = (professionalism + ambition) / 2, from the clone's own potential, on the clones' scale. */
export const growthZ = (potential: Uint8Array) =>
  cloneZ((potential[ATTR_INDEX.professionalism] + potential[ATTR_INDEX.ambition]) / 2, WM6.gMean, WM6.gSd)
/** WM-8: z of naturalFitness on the clones' scale. */
export const fitnessZ = (potential: Uint8Array) => cloneZ(potential[ATTR_INDEX.naturalFitness], WM8.nfMean, WM8.nfSd)
/** WM-8: z of professionalism on the clones' scale. */
export const professionalismZ = (potential: Uint8Array) => cloneZ(potential[ATTR_INDEX.professionalism], WM8.profMean, WM8.profSd)
/** WM-31: z of the resistance score s = (2 × injuryResistance + 1 × robustness) / 3 on the clones' scale. */
export const resistanceZ = (potential: Uint8Array) => cloneZ(
  (WM31.irWeight * potential[ATTR_INDEX.injuryResistance] + WM31.robWeight * potential[ATTR_INDEX.robustness]) / (WM31.irWeight + WM31.robWeight),
  WM31.sMean, WM31.sSd)
/** WM-8: the multiplier on every WM-5 decline rate, from natural fitness and professionalism. */
export const declineMultOf = (potential: Uint8Array): number =>
  clamp(1 - WM8.perZ * fitnessZ(potential) - WM8.profPerZ * professionalismZ(potential), WM8.min, WM8.max)

/** WM-188: years later the rising curves read, half the legend's prime age past 26, within ±2. */
export const primeShiftOf = (dna: RuntimePlayer, birthYear: number): number =>
  clamp(WM188.perYear * (dna.primeYear - birthYear - WM188.pivot), -WM188.max, WM188.max)

/** WM-189: half the legend's age at the end of its career past its role's mean, within ±3, at least 0 while it plays; 0 with no known end. */
export function longevityShiftOf(dna: RuntimePlayer, birthYear: number): number {
  if (dna.careerEnd === undefined) return 0
  const mean = dna.role === 'P' ? WM189.goalkeeperMean : WM189.outfieldMean
  const shift = clamp(WM189.perYear * (dna.careerEnd - birthYear - mean), -WM189.max, WM189.max)
  return dna.playing ? Math.max(0, shift) : shift
}

/** WM-145: the first word of a first name; when that word is exactly "El", the word after it too (DEC-44). */
export function cloneFirstName(firstName: string): string {
  const words = firstName.trim().split(/\s+/)
  return words[0] === 'El' && words.length > 1 ? `${words[0]} ${words[1]}` : words[0]
}

/**
 * WM-145, WM-146: the first word of the first name of a legend drawn uniformly from every DNA of the
 * pack, the clone's own included, from stream(seed, 'clone-name', id), split on whitespace so a
 * hyphenated name stays whole and "El" keeps the word after it (DEC-44); the DNA's code; the
 * generation, raised in `bank.generations`. The draw has its own stream, so it shifts no other draw.
 * The first name and the code are the people's, and the draw runs over the people with a player profile.
 */
export function nameClone(world: World, pack: PackIndex, dna: RuntimePlayer, id: CloneId): CloneName {
  const donor = pack.dnaIds[stream(world.seed, 'clone-name', id).int(0, pack.dnaIds.length - 1)]
  const dnaId = dna.person as DnaId
  const generation = (world.bank.generations[dnaId] ?? 0) + 1
  world.bank.generations[dnaId] = generation
  return { firstName: cloneFirstName(pack.personById.get(donor)!.firstName), dnaCode: pack.personById.get(dnaId)!.dnaCode, generation }
}

/**
 * WM-145, WM-146 for a coach clone: the first word of the first name of a legend drawn uniformly from every DNA with a
 * player profile, from stream(seed, 'coach-name', coachId); the code of the coach's person; the generation from the same
 * `bank.generations` a player clone of that DNA raises, so a coach clone and a player clone of one person never share a name.
 */
export function nameCoach(world: World, pack: PackIndex, dnaId: DnaId, id: CoachId): CloneName {
  const donor = pack.dnaIds[stream(world.seed, 'coach-name', id).int(0, pack.dnaIds.length - 1)]
  const generation = (world.bank.generations[dnaId] ?? 0) + 1
  world.bank.generations[dnaId] = generation
  return { firstName: cloneFirstName(pack.personById.get(donor)!.firstName), dnaCode: pack.personById.get(dnaId)!.dnaCode, generation }
}

/** WM-236: a referee clone's name, as a coach clone's (WM-145, WM-146), the donor drawn by stream(seed, 'referee-name', person). */
export function nameReferee(world: World, pack: PackIndex, dnaId: DnaId): CloneName {
  const donor = pack.dnaIds[stream(world.seed, 'referee-name', dnaId).int(0, pack.dnaIds.length - 1)]
  const generation = (world.bank.generations[dnaId] ?? 0) + 1
  world.bank.generations[dnaId] = generation
  return { firstName: cloneFirstName(pack.personById.get(donor)!.firstName), dnaCode: pack.personById.get(dnaId)!.dnaCode, generation }
}

/**
 * WM-236: the referee of the match of fixture index `fixture` in `competition`: with n referee clones, the clone at place
 * P[fixture mod n] of 0…n − 1 shuffled by stream(seed, 'referee', season, competition); null in a world with none.
 */
export function refereeOf(world: World, season: Season, competition: number, fixture: number): CloneName | null {
  const refs = world.referees
  if (!refs?.length) return null
  const order = Array.from({ length: refs.length }, (_, i) => i)
  stream(world.seed, 'referee', season, competition).shuffle(order)
  return refs[order[fixture % refs.length]].name
}

/**
 * A clone of `dna`. `birthYear` is its legend's (the person's): WM-188 and WM-189 read the legend's timeline from it, and a
 * clone made without it takes neither shift.
 */
export function createClone(
  dna: RuntimePlayer, args: { id: CloneId; birthSeason: Season; clubId: ClubId | null; seed: string; name: CloneName; birthYear?: number },
): Clone {
  const rng = stream(args.seed, 'clone', args.id)
  const fidelity = rng.triangular(WM2.min, WM2.mode, WM2.max)
  const potential = new Uint8Array(ATTRS.length)
  const values = dna as unknown as Record<string, number>
  ATTRS.forEach((a, k) => {
    const v = values[a]
    if (typeof v !== 'number') throw new Error(`DNA ${dna.person} has no ${a}`)
    potential[k] = clampByte(Math.round(v * fidelity * (1 + WM3.noise * (2 * rng.next() - 1))))
  })
  const zG = growthZ(potential)
  return {
    id: args.id,
    dnaId: dna.person as DnaId,
    name: { ...args.name },
    shirt: null,
    clubId: args.clubId,
    contract: null,
    marketValueK: 0,
    birthSeason: args.birthSeason,
    role: dna.role as Role,
    mainPosition: dna.mainPosition as Slot,
    otherPositions: dna.otherPositions.map((o) => ({ slot: o.slot as Slot, level: o.proficiency as Level })),
    foot: dna.footedness as Foot,
    fidelity,
    realisation: clamp(WM6.base + WM6.perZ * zG + WM6.sd * rng.normal(), WM6.min, WM6.max),
    devShift: clamp(WM7.perZ * zG, -WM7.max, WM7.max),
    declineMult: declineMultOf(potential),
    primeShift: args.birthYear === undefined ? 0 : primeShiftOf(dna, args.birthYear),
    longevityShift: args.birthYear === undefined ? 0 : longevityShiftOf(dna, args.birthYear),
    potential,
    injuredFor: 0,
    freeSeasons: 0,
    joinedSeason: null,
    condition: 100,
    development: { growthYears: 0, declineDelay: 0, e30: 0, spared: { technical: 0, mental: 0, tactical: 0 } },
    seasonStats: { starts: 0, goals: 0, ratingHalves: 0, won: 0, drawn: 0, lost: 0 },
    lastSeason: { starts: 0, ratingHalves: 0 },
    careerStats: { starts: 0, goals: 0 },
    seasons: [],
    trophies: [],
    form: 0,
    lastRatings: [],
    cards: {},
    learned: {},
    clubMatches: null,
    popularity: 0,
  }
}
